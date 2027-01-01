import express from 'express';
import { store } from '../db/dataStore.js';
import { requireAuth, requirePasswordChanged, requireRole } from '../middleware/auth.js';
import {
  isAttendedStatus,
  normalizeAttendanceStatus,
  formatLocalDate,
  getWeeklyOffInfo,
  buildMonthlyCalendarAndStats,
} from '../utils/attendanceCalendar.js';
import {
  DPR_EFFECTIVE_DATE,
  getDprRuntimeConfig,
  loadDprLookupByDate,
  classifyEmployeeDprStatus,
  classifyAllEmployeesForDate,
  countMonthlyWorkingDays,
  computeFullMonthAttendancePct,
} from './dprAttendanceService.js';

const router = express.Router();

function sanitizeDashboardAttendanceRow(r) {
  if (!r) return null;
  return {
    ...r,
    attendance_status: normalizeAttendanceStatus(r.attendance_status),
    is_late: 0,
    is_early_logout: 0,
    early_exit: 0,
    late_reason: null,
    early_exit_reason: null,
  };
}

function toDateKey(v) {
  return v instanceof Date ? formatLocalDate(v) : String(v || '').slice(0, 10);
}

function roundPct(part, whole) {
  const num = Number(part || 0);
  const den = Number(whole || 0);
  if (den <= 0) return 0;
  return Number(((num / den) * 100).toFixed(2));
}

function isEmployeeApplicableOnDate(emp, dateStr) {
  const jd = emp?.joining_date ? toDateKey(emp.joining_date) : '';
  if (jd && /^\d{4}-\d{2}-\d{2}$/.test(jd) && jd > dateStr) {
    return false;
  }
  return true;
}

/**
 * Builds deduplicated attendance lookup: Map<YYYY-MM-DD, Map<userId, row>>.
 * If duplicate records exist for the same (date, user), prefer an attended/present row.
 */
function buildAttendanceLookup(attendance) {
  const byDate = new Map();
  for (const row of attendance) {
    const d = toDateKey(row.attendance_date);
    const uid = Number(row.user_id);
    if (!d || !uid) continue;
    if (!byDate.has(d)) byDate.set(d, new Map());
    const userMap = byDate.get(d);
    const existing = userMap.get(uid);
    if (!existing) {
      userMap.set(uid, row);
    } else if (!isAttendedStatus(existing.attendance_status) && isAttendedStatus(row.attendance_status)) {
      userMap.set(uid, row);
    }
  }
  return byDate;
}

function buildApprovedLeaveMap(leaves) {
  const map = new Map();
  for (const l of leaves) {
    if (String(l.status || '').toUpperCase() !== 'APPROVED') continue;
    const uid = Number(l.user_id);
    const start = toDateKey(l.start_date);
    const end = toDateKey(l.end_date);
    if (!uid || !start || !end) continue;
    if (!map.has(uid)) map.set(uid, []);
    map.get(uid).push({ start, end });
  }
  return map;
}

function hasApprovedLeave(approvedLeaveMap, userId, dateStr) {
  const ranges = approvedLeaveMap.get(Number(userId));
  if (!ranges) return false;
  return ranges.some((r) => r.start <= dateStr && r.end >= dateStr);
}

/**
 * Classifies every applicable active employee into EXACTLY ONE category for dateStr:
 * Present | On Leave | Absent (includes missing submissions!)
 * Guarantees: present + absent + onLeave === total
 */
function classifyEmployeesForDate(dateStr, employees, attByDate, approvedLeaveMap) {
  const dayMap = attByDate.get(dateStr);
  let present = 0;
  let onLeave = 0;
  let absent = 0;
  let hours = 0;

  for (const emp of employees) {
    if (!isEmployeeApplicableOnDate(emp, dateStr)) continue;
    const uid = Number(emp.id);
    const rec = dayMap?.get(uid);

    if (rec && isAttendedStatus(rec.attendance_status)) {
      present += 1;
      hours += Number(rec.total_working_hours || 0);
    } else if (rec && rec.attendance_status === 'On Leave') {
      onLeave += 1;
    } else if (hasApprovedLeave(approvedLeaveMap, uid, dateStr)) {
      onLeave += 1;
    } else {
      absent += 1;
    }
  }

  const total = present + onLeave + absent;
  return {
    present,
    onLeave,
    absent,
    total,
    hours: Number(hours.toFixed(2)),
    presentPct: roundPct(present, total),
    absentPct: roundPct(absent, total),
    leavePct: roundPct(onLeave, total),
  };
}

function buildStatusBreakdown(records) {
  const counts = { Present: 0, 'On Leave': 0, Absent: 0 };
  for (const r of records) {
    const norm = normalizeAttendanceStatus(r.attendance_status);
    if (counts[norm] !== undefined) counts[norm] += 1;
  }
  return Object.entries(counts)
    .filter(([, value]) => value > 0)
    .map(([name, value]) => ({ name, value }));
}

function buildMonthlySummary(records) {
  const groups = new Map();
  for (const r of records) {
    const ym = String(r.attendance_date).slice(0, 7);
    if (!groups.has(ym)) {
      groups.set(ym, { month: ym, present: 0, absent: 0, onLeave: 0, hours: 0 });
    }
    const g = groups.get(ym);
    if (isAttendedStatus(r.attendance_status)) g.present += 1;
    if (r.attendance_status === 'Absent') g.absent += 1;
    if (r.attendance_status === 'On Leave') g.onLeave += 1;
    g.hours = Number((g.hours + Number(r.total_working_hours || 0)).toFixed(2));
  }
  return [...groups.values()].sort((a, b) => a.month.localeCompare(b.month)).slice(-12);
}

router.get('/admin', requireAuth, requirePasswordChanged, requireRole('ADMIN'), async (_req, res) => {
  try {
    const [users, projects, departments, leaves, holidays, dprCfg, dprByDate] = await Promise.all([
      store.getUsers(),
      store.getProjects(),
      store.getDepartments(),
      store.getLeaveRequests(),
      store.getHolidays(),
      getDprRuntimeConfig(),
      loadDprLookupByDate(DPR_EFFECTIVE_DATE),
    ]);

    const employees = users.filter((u) => u.role_name === 'USER' && u.user_status === 'Active');
    const todayStr = dprCfg.todayStr;
    const isPastCutoff = dprCfg.isPastCutoff;
    const approvedLeaveMap = buildApprovedLeaveMap(leaves);
    const holidaySet = new Set(holidays.map((h) => toDateKey(h.holiday_date)).filter(Boolean));

    const isWorkingDate = (dateStr) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
      if (holidaySet.has(dateStr)) return false;
      const [y, m, d] = dateStr.split('-').map(Number);
      return !getWeeklyOffInfo(y, m, d).isWeeklyOff;
    };

    const activeDate = todayStr;

    // Unified DPR-ONLY classification for activeDate (effective 2026-12-29)
    const dayStats = classifyAllEmployeesForDate({
      dateStr: activeDate,
      employees,
      dprByDate,
      approvedLeaveMap,
      holidaySet,
      todayStr,
      isPastCutoff,
    });
    const totalEmployees = employees.length;
    const presentToday = dayStats.present;
    const absentToday = dayStats.absent;
    const pendingToday = dayStats.pending;
    const onLeave = dayStats.onLeave;
    const attendancePercentage = dayStats.presentPct;

    // DPR-only trend from DPR_EFFECTIVE_DATE up to todayStr
    const trendDates = [];
    if (DPR_EFFECTIVE_DATE <= todayStr) {
      const [sy, sm, sd] = DPR_EFFECTIVE_DATE.split('-').map(Number);
      const [ey, em, ed] = todayStr.split('-').map(Number);
      const cursor = new Date(sy, sm - 1, sd);
      const endObj = new Date(ey, em - 1, ed);
      while (cursor <= endObj) {
        const dk = formatLocalDate(cursor);
        if (isWorkingDate(dk) || dprByDate.has(dk)) trendDates.push(dk);
        cursor.setDate(cursor.getDate() + 1);
      }
    }
    const recentDates = trendDates.slice(-14);
    const trend = recentDates.map((d) => {
      const st = classifyAllEmployeesForDate({
        dateStr: d,
        employees,
        dprByDate,
        approvedLeaveMap,
        holidaySet,
        todayStr,
        isPastCutoff,
      });
      return {
        date: d,
        present: st.present,
        absent: st.absent,
        pending: st.pending,
        onLeave: st.onLeave,
        total: totalEmployees,
        presentPct: st.presentPct,
      };
    });

    // Monthly Attendance Summary strictly from DPR_EFFECTIVE_DATE (2026-12-29) onwards!
    const monthSet = new Set([activeDate.slice(0, 7)]);
    for (const d of dprByDate.keys()) monthSet.add(d.slice(0, 7));
    const monthsSorted = [...monthSet].filter((ym) => ym >= DPR_EFFECTIVE_DATE.slice(0, 7)).sort().slice(-12);
    const monthlyTrend = monthsSorted.map((ym) => {
      const [y, m] = ym.split('-').map(Number);
      const daysInMonth = new Date(y, m, 0).getDate();
      let present = 0;
      let absent = 0;
      let pendingM = 0;
      let onLeaveM = 0;
      const workingDays = countMonthlyWorkingDays({ monthStr: ym, holidaySet });

      for (let day = 1; day <= daysInMonth; day += 1) {
        const dk = `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        if (dk < DPR_EFFECTIVE_DATE) continue;
        if (dk > activeDate) break;
        if (!isWorkingDate(dk) && !dprByDate.has(dk)) continue;
        const st = classifyAllEmployeesForDate({
          dateStr: dk,
          employees,
          dprByDate,
          approvedLeaveMap,
          holidaySet,
          todayStr,
          isPastCutoff,
        });
        present += st.present;
        absent += st.absent;
        pendingM += st.pending;
        onLeaveM += st.onLeave;
      }

      const finalizedSlots = present + absent + onLeaveM;
      const totalMonthlySlots = employees.length * workingDays;
      return {
        month: ym,
        present,
        absent,
        pending: pendingM,
        onLeave: onLeaveM,
        totalSlots: finalizedSlots,
        totalMonthlySlots,
        workingDays,
        hours: 0,
        attendancePct: computeFullMonthAttendancePct(present, totalMonthlySlots),
      };
    });

    const currentMonth = activeDate.slice(0, 7);
    const currentMonthEntry = monthlyTrend.find((m) => m.month === currentMonth) || {
      attendancePct: 0,
      workingDays: countMonthlyWorkingDays({ monthStr: currentMonth, holidaySet }),
      hours: 0,
      present: 0,
      absent: 0,
      pending: 0,
      onLeave: 0,
      totalSlots: 0,
    };

    const statusBreakdown = [
      { name: 'Present', value: presentToday, pct: dayStats.presentPct },
      { name: 'Pending', value: pendingToday, pct: dayStats.pendingPct },
      { name: 'Absent', value: absentToday, pct: dayStats.absentPct },
      { name: 'On Leave', value: onLeave, pct: dayStats.leavePct },
    ];

    const departmentStats = departments
      .filter((dept) => employees.some((e) => e.department_id === dept.id))
      .map((dept) => {
        const seen = new Set();
        const deptEmps = employees.filter((e) => {
          if (e.department_id !== dept.id) return false;
          const uid = Number(e.id);
          if (seen.has(uid)) return false;
          seen.add(uid);
          return true;
        });
        const st = classifyAllEmployeesForDate({
          dateStr: activeDate,
          employees: deptEmps,
          dprByDate,
          approvedLeaveMap,
          holidaySet,
          todayStr,
          isPastCutoff,
        });
        return {
          department: dept.name,
          employees: deptEmps.length,
          totalApplicable: st.total,
          present: st.present,
          absent: st.absent,
          pending: st.pending,
          onLeave: st.onLeave,
          attendancePct: st.presentPct,
          absentPct: st.absentPct,
          pendingPct: st.pendingPct,
          leavePct: st.leavePct,
        };
      })
      .sort((a, b) => b.employees - a.employees || a.department.localeCompare(b.department));

    const projectStats = projects
      .map((p) => {
        const pid = Number(p.id);
        const uniqueMemberIds = new Set();
        for (const e of employees) {
          const assignedIds = Array.isArray(e.assigned_project_ids)
            ? e.assigned_project_ids.map(Number)
            : [];
          if (Number(e.assigned_project_id) === pid || assignedIds.includes(pid)) {
            uniqueMemberIds.add(Number(e.id));
          }
        }
        return {
          id: pid,
          name: p.project_code,
          fullName: p.project_name,
          members: uniqueMemberIds.size,
          status: p.project_status,
        };
      })
      .sort((a, b) => b.members - a.members || String(a.name).localeCompare(String(b.name)));

    const recentActivity = leaves
      .slice(0, 6)
      .map((l) => ({
        id: `lv-${l.id}`,
        date: l.start_date,
        title: `${l.employee_name} — ${l.leave_type}`,
        detail: `${l.start_date} → ${l.end_date} (${l.days_count}d)`,
        status: l.status,
      }));

    res.json({
      activeDate,
      currentMonth,
      dprEffectiveDate: DPR_EFFECTIVE_DATE,
      summary: {
        totalEmployees,
        presentToday,
        absentToday,
        pendingToday,
        onLeave,
        totalProjects: projects.length,
        totalWorkingDays: currentMonthEntry.workingDays,
        attendancePercentage,
        monthlyAttendancePct: currentMonthEntry.attendancePct,
        monthlyHours: 0,
      },
      charts: {
        trend,
        monthlyTrend,
        statusBreakdown,
        departmentStats,
        projectStats,
      },
      pendingLeaves: leaves.filter((l) => l.status === 'Pending').slice(0, 6),
      recentActivity,
      todayAttendance: [],
      recentAttendance: [],
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/user', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const uid = Number(req.user.id);
    const [myLeaves, holidays, dprCfg, dprByDate] = await Promise.all([
      store.getLeaveRequests({ userId: uid }),
      store.getHolidays(),
      getDprRuntimeConfig(),
      loadDprLookupByDate(DPR_EFFECTIVE_DATE),
    ]);

    const todayStr = dprCfg.todayStr;
    const isPastCutoff = dprCfg.isPastCutoff;
    const requestedMonth = String(req.query?.month || '').trim();
    const selectedMonth = /^\d{4}-\d{2}$/.test(requestedMonth)
      ? requestedMonth
      : todayStr.slice(0, 7);

    const upcomingHolidays = holidays.filter((h) => h.holiday_date >= todayStr).slice(0, 5);
    const holidaySet = new Set(holidays.map((h) => toDateKey(h.holiday_date)).filter(Boolean));

    const computeMonthStats = async (monthStr) => {
      const [yy, mm] = monthStr.split('-').map(Number);
      const lastDay = new Date(yy, mm, 0).getDate();
      const startDate = `${monthStr}-01`;
      const endDate = `${monthStr}-${String(lastDay).padStart(2, '0')}`;

      const histRows = await store.getAttendance({ userId: uid, startDate, endDate });
      const mergedMap = new Map();
      for (const r of histRows || []) {
        const dk = toDateKey(r.attendance_date);
        if (!dk) continue;
        const key = `${uid}:${dk}`;
        if (!mergedMap.has(key)) mergedMap.set(key, r);
      }
      for (const [dk, uidSet] of dprByDate.entries()) {
        if (dk < startDate || dk > endDate) continue;
        if (uidSet.has(uid)) {
          const key = `${uid}:${dk}`;
          const existing = mergedMap.get(key);
          mergedMap.set(key, {
            ...(existing || {}),
            id: existing?.id || `dpr-${uid}-${dk}`,
            user_id: uid,
            attendance_date: dk,
            attendance_status: 'Present',
            total_working_hours: existing?.total_working_hours || 0,
            is_dpr: true,
          });
        }
      }

      const cal = buildMonthlyCalendarAndStats({
        monthStr,
        employee: req.user,
        attendanceRecords: [...mergedMap.values()],
        leaveRequests: myLeaves,
        holidays,
        gujaratHolidays: [],
        todayStr,
      });

      const trendRows = [];
      let present = 0;
      let absent = 0;
      let onLeave = 0;
      let pending = 0;

      for (const day of cal.days || []) {
        if (day.date === todayStr && !isPastCutoff && day.category === 'absent') {
          pending += 1;
          continue;
        }
        if (day.category === 'present') {
          present += 1;
          trendRows.push({ date: day.date, label: day.date.slice(5), present: 1, absent: 0, onLeave: 0, status: 'Present' });
        } else if (day.category === 'absent') {
          absent += 1;
          trendRows.push({ date: day.date, label: day.date.slice(5), present: 0, absent: 1, onLeave: 0, status: 'Absent' });
        } else if (day.category === 'leave') {
          onLeave += 1;
          trendRows.push({ date: day.date, label: day.date.slice(5), present: 0, absent: 0, onLeave: 1, status: 'On Leave' });
        }
      }

      const finalized = present + absent + onLeave;
      const totalWorkingDays = countMonthlyWorkingDays({ monthStr, holidaySet });
      const pct = computeFullMonthAttendancePct(present, totalWorkingDays);
      return { present, absent, onLeave, pending, finalized, totalWorkingDays, pct, trendRows };
    };

    const selStats = await computeMonthStats(selectedMonth);

    const statusBreakdown = [
      { name: 'Present', value: selStats.present, pct: roundPct(selStats.present, selStats.finalized) },
      { name: 'Absent', value: selStats.absent, pct: roundPct(selStats.absent, selStats.finalized) },
      { name: 'On Leave', value: selStats.onLeave, pct: roundPct(selStats.onLeave, selStats.finalized) },
    ];

    const leaveHistory = myLeaves
      .map((l) => ({
        id: l.id,
        leave_type: l.leave_type,
        start_date: toDateKey(l.start_date),
        end_date: toDateKey(l.end_date),
        days_count: Number(l.days_count || 0),
        status: l.status,
        reason: l.reason || '',
        reviewed_at: l.reviewed_at || l.updated_at || null,
        created_at: l.created_at || null,
      }))
      .sort((a, b) => String(b.start_date).localeCompare(String(a.start_date)) || Number(b.id) - Number(a.id));

    res.json({
      employee: req.user,
      todayDate: todayStr,
      dprEffectiveDate: DPR_EFFECTIVE_DATE,
      serverTimestamp: Date.now(),
      todayAttendance: null,
      authorizedProjects: [],
      authorizedProjectsMode: 'all',
      stats: {
        presentDays: selStats.present,
        absentDays: selStats.absent,
        pendingDays: selStats.pending,
        totalHours: 0,
        totalRecords: selStats.finalized,
        totalWorkingDays: selStats.totalWorkingDays,
        attendancePercentage: selStats.pct,
        monthlyAttendancePct: selStats.pct,
        monthlyHours: 0,
        pendingLeaves: myLeaves.filter((l) => l.status === 'Pending').length,
        approvedLeaves: myLeaves.filter((l) => l.status === 'Approved').length,
      },
      charts: {
        trend: selStats.trendRows,
        monthlyTrend: [],
        personalMonthTrend: selStats.trendRows,
        statusBreakdown,
        selectedMonth,
        totalApplicableDays: selStats.finalized,
        totalWorkingDays: selStats.totalWorkingDays,
        selectedMonthPct: selStats.pct,
      },
      recentActivity: [],
      leaveHistory,
      recentAttendance: [],
      leaveBalance: {
        casual: req.user.leave_balance_casual,
        sick: req.user.leave_balance_sick,
        earned: req.user.leave_balance_earned,
      },
      upcomingHolidays,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
