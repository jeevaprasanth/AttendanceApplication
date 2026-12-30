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
    const [users, projects, departments, attendance, leaves, holidays] = await Promise.all([
      store.getUsers(),
      store.getProjects(),
      store.getDepartments(),
      store.getAttendance(),
      store.getLeaveRequests(),
      store.getHolidays(),
    ]);

    const employees = users.filter((u) => u.role_name === 'USER' && u.user_status === 'Active');
    const todayStr = formatLocalDate(new Date());
    const attByDate = buildAttendanceLookup(attendance);
    const approvedLeaveMap = buildApprovedLeaveMap(leaves);
    const holidaySet = new Set(holidays.map((h) => toDateKey(h.holiday_date)).filter(Boolean));

    const isWorkingDate = (dateStr) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
      if (holidaySet.has(dateStr)) return false;
      const [y, m, d] = dateStr.split('-').map(Number);
      return !getWeeklyOffInfo(y, m, d).isWeeklyOff;
    };

    const recordedDates = [...attByDate.keys()].sort();
    const activeDate = recordedDates.includes(todayStr)
      ? todayStr
      : recordedDates[recordedDates.length - 1] || todayStr;
    const todayRows = attendance.filter((a) => toDateKey(a.attendance_date) === activeDate);

    // Unified classification for activeDate (KPIs + Breakdown + Department stats ALL use this!)
    const dayStats = classifyEmployeesForDate(activeDate, employees, attByDate, approvedLeaveMap);
    const totalEmployees = dayStats.total;
    const presentToday = dayStats.present;
    const absentToday = dayStats.absent;
    const onLeave = dayStats.onLeave;
    const attendancePercentage = dayStats.presentPct;

    // 7-day trend (last 7 working/recorded dates up to activeDate)
    const trendDateSet = new Set(recordedDates.filter((d) => d <= activeDate));
    const [ay, am, ad] = activeDate.split('-').map(Number);
    for (let offset = 0; offset < 14; offset += 1) {
      const dt = new Date(ay, am - 1, ad - offset);
      const dk = formatLocalDate(dt);
      if (isWorkingDate(dk)) trendDateSet.add(dk);
    }
    const recentDates = [...trendDateSet].sort().slice(-7);
    const trend = recentDates.map((d) => {
      const st = classifyEmployeesForDate(d, employees, attByDate, approvedLeaveMap);
      return {
        date: d,
        present: st.present,
        absent: st.absent,
        onLeave: st.onLeave,
        total: st.total,
        presentPct: st.presentPct,
      };
    });

    // Accurate Monthly Attendance Summary (counts every eligible working day per employee!)
    const monthSet = new Set([activeDate.slice(0, 7)]);
    for (const d of recordedDates) monthSet.add(d.slice(0, 7));
    const monthsSorted = [...monthSet].sort().slice(-12);
    const monthlyTrend = monthsSorted.map((ym) => {
      const [y, m] = ym.split('-').map(Number);
      const daysInMonth = new Date(y, m, 0).getDate();
      let present = 0;
      let absent = 0;
      let onLeaveM = 0;
      let hours = 0;
      let workingDays = 0;

      for (let day = 1; day <= daysInMonth; day += 1) {
        const dk = `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        if (dk > activeDate) break;
        const hasLog = attByDate.has(dk);
        if (!isWorkingDate(dk) && !hasLog) continue;
        workingDays += 1;
        const st = classifyEmployeesForDate(dk, employees, attByDate, approvedLeaveMap);
        present += st.present;
        absent += st.absent;
        onLeaveM += st.onLeave;
        hours += st.hours;
      }

      const totalSlots = present + absent + onLeaveM;
      return {
        month: ym,
        present,
        absent,
        onLeave: onLeaveM,
        totalSlots,
        workingDays,
        hours: Number(hours.toFixed(1)),
        attendancePct: roundPct(present, totalSlots),
      };
    });

    const currentMonth = activeDate.slice(0, 7);
    const currentMonthEntry = monthlyTrend.find((m) => m.month === currentMonth) || {
      attendancePct: 0,
      hours: 0,
      present: 0,
      absent: 0,
      onLeave: 0,
      totalSlots: 0,
    };

    // Attendance Breakdown strictly matches activeDate KPIs!
    const statusBreakdown = [
      { name: 'Present', value: presentToday, pct: dayStats.presentPct },
      { name: 'Absent', value: absentToday, pct: dayStats.absentPct },
      { name: 'On Leave', value: onLeave, pct: dayStats.leavePct },
    ];

    // Department Attendance for activeDate (consistent denominator = dept applicable employees)
    const departmentStats = departments
      .filter((dept) => employees.some((e) => e.department_id === dept.id))
      .map((dept) => {
        const deptEmps = employees.filter((e) => e.department_id === dept.id);
        const st = classifyEmployeesForDate(activeDate, deptEmps, attByDate, approvedLeaveMap);
        return {
          department: dept.name,
          employees: st.total,
          present: st.present,
          absent: st.absent,
          onLeave: st.onLeave,
          attendancePct: st.presentPct,
          absentPct: st.absentPct,
          leavePct: st.leavePct,
        };
      })
      .sort((a, b) => b.employees - a.employees || a.department.localeCompare(b.department));

    // Project-wise Staffing (supports multi-project assignments, deduplicated per project!)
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

    // Company-wide recent activity feed
    const recentActivity = [
      ...attendance.slice(0, 6).map((a) => ({
        id: `att-${a.id}`,
        date: a.attendance_date,
        title: `${a.employee_name} (${a.ps_number})`,
        detail: a.punch_out_time
          ? `Checked out at ${a.punch_out_time} (${Number(a.total_working_hours || 0).toFixed(2)}h)`
          : a.punch_in_time
          ? `Checked in at ${a.punch_in_time}`
          : `Status: ${a.attendance_status}`,
        status: normalizeAttendanceStatus(a.attendance_status),
      })),
      ...leaves.slice(0, 4).map((l) => ({
        id: `lv-${l.id}`,
        date: l.start_date,
        title: `${l.employee_name} — ${l.leave_type}`,
        detail: `${l.start_date} → ${l.end_date} (${l.days_count}d)`,
        status: l.status,
      })),
    ]
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
      .slice(0, 6);

    res.json({
      activeDate,
      currentMonth,
      summary: {
        totalEmployees,
        presentToday,
        absentToday,
        onLeave,
        totalProjects: projects.length,
        attendancePercentage,
        monthlyAttendancePct: currentMonthEntry.attendancePct,
        monthlyHours: currentMonthEntry.hours,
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
      todayAttendance: todayRows.map(sanitizeDashboardAttendanceRow),
      recentAttendance: attendance.slice(0, 12).map(sanitizeDashboardAttendanceRow),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/user', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const todayStr = formatLocalDate(new Date());
    const requestedMonth = String(req.query?.month || '').trim();
    const selectedMonth = /^\d{4}-\d{2}$/.test(requestedMonth)
      ? requestedMonth
      : todayStr.slice(0, 7);

    const [myAttendance, myLeaves, holidays, authorizedProjectInfo] = await Promise.all([
      store.getAttendance({ userId: req.user.id }),
      store.getLeaveRequests({ userId: req.user.id }),
      store.getHolidays(),
      store.getAuthorizedPunchProjects(),
    ]);

    const todayRecord = myAttendance.find((a) => a.attendance_date === todayStr) || null;
    const upcomingHolidays = holidays.filter((h) => h.holiday_date >= todayStr).slice(0, 5);

    const presentDays = myAttendance.filter((a) => isAttendedStatus(a.attendance_status)).length;
    const totalHours = Number(
      myAttendance.reduce((s, a) => s + Number(a.total_working_hours || 0), 0).toFixed(2)
    );

    const currentMonth = todayStr.slice(0, 7);
    const monthCalendar = buildMonthlyCalendarAndStats({
      monthStr: currentMonth,
      employee: req.user,
      attendanceRecords: myAttendance,
      leaveRequests: myLeaves,
      holidays,
      todayStr,
    });
    const monthlyAttendancePct = monthCalendar.summary.attendancePercentage;
    const attendancePercentage =
      monthCalendar.summary.totalWorkingDays > 0
        ? monthlyAttendancePct
        : myAttendance.length > 0
        ? Number(((presentDays / myAttendance.length) * 100).toFixed(1))
        : 0;
    const monthlyHours = monthCalendar.summary.totalHours;

    // Consistent month-wise data for BOTH Personal Attendance Analytics & My Status Breakdown
    const selectedCalendar =
      selectedMonth === currentMonth
        ? monthCalendar
        : buildMonthlyCalendarAndStats({
            monthStr: selectedMonth,
            employee: req.user,
            attendanceRecords: myAttendance,
            leaveRequests: myLeaves,
            holidays,
            todayStr,
          });

    // Only include completed/eligible working days (present | absent | leave); excludes weekends, holidays, future dates & pre-joining dates
    const eligibleDays = (selectedCalendar.days || []).filter(
      (d) => d.category === 'present' || d.category === 'absent' || d.category === 'leave'
    );

    const personalMonthTrend = eligibleDays.map((d) => ({
      date: d.date,
      label: d.date.slice(5),
      present: d.category === 'present' ? 1 : 0,
      absent: d.category === 'absent' ? 1 : 0,
      onLeave: d.category === 'leave' ? 1 : 0,
      status: d.statusLabel,
    }));

    let monthPresentCount = 0;
    let monthAbsentCount = 0;
    let monthLeaveCount = 0;
    for (const d of eligibleDays) {
      if (d.category === 'present') monthPresentCount += 1;
      else if (d.category === 'absent') monthAbsentCount += 1;
      else if (d.category === 'leave') monthLeaveCount += 1;
    }
    const totalApplicableDays = monthPresentCount + monthAbsentCount + monthLeaveCount;

    const statusBreakdown = [
      { name: 'Present', value: monthPresentCount, pct: roundPct(monthPresentCount, totalApplicableDays) },
      { name: 'Absent', value: monthAbsentCount, pct: roundPct(monthAbsentCount, totalApplicableDays) },
      { name: 'On Leave', value: monthLeaveCount, pct: roundPct(monthLeaveCount, totalApplicableDays) },
    ];

    const trend = [...myAttendance]
      .sort((a, b) => String(a.attendance_date).localeCompare(String(b.attendance_date)))
      .slice(-10)
      .map((a) => ({
        date: String(a.attendance_date).slice(5),
        hours: Number(Number(a.total_working_hours || 0).toFixed(2)),
        present: isAttendedStatus(a.attendance_status) ? 1 : 0,
      }));

    const monthlyTrend = buildMonthlySummary(myAttendance);

    const recentActivity = [
      ...myAttendance.slice(0, 6).map((r) => ({
        id: `att-${r.id}`,
        date: r.attendance_date,
        title: r.punch_out_time
          ? `Shift logged (${Number(r.total_working_hours || 0).toFixed(2)}h)`
          : r.punch_in_time
          ? `Punched in at ${r.punch_in_time}`
          : `Status: ${r.attendance_status}`,
        detail: r.punch_in_time
          ? `${r.punch_in_time}${r.punch_out_time ? ` → ${r.punch_out_time}` : ''}`
          : r.attendance_date,
        status: normalizeAttendanceStatus(r.attendance_status),
      })),
      ...myLeaves.slice(0, 4).map((l) => ({
        id: `lv-${l.id}`,
        date: l.start_date,
        title: `${l.leave_type} (${l.days_count}d)`,
        detail: `${l.start_date} → ${l.end_date}`,
        status: l.status,
      })),
    ]
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
      .slice(0, 6);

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
      serverTimestamp: Date.now(),
      todayAttendance: sanitizeDashboardAttendanceRow(todayRecord),
      authorizedProjects: authorizedProjectInfo.projects,
      authorizedProjectsMode: authorizedProjectInfo.mode,
      stats: {
        presentDays,
        absentDays: monthAbsentCount,
        totalHours,
        totalRecords: myAttendance.length,
        attendancePercentage,
        monthlyAttendancePct,
        monthlyHours,
        pendingLeaves: myLeaves.filter((l) => l.status === 'Pending').length,
        approvedLeaves: myLeaves.filter((l) => l.status === 'Approved').length,
      },
      charts: {
        trend,
        monthlyTrend,
        personalMonthTrend,
        statusBreakdown,
        selectedMonth,
        totalApplicableDays,
      },
      recentActivity,
      leaveHistory,
      recentAttendance: myAttendance.slice(0, 10).map(sanitizeDashboardAttendanceRow),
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
