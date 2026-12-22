import express from 'express';
import { store } from '../db/dataStore.js';
import { requireAuth, requirePasswordChanged, requireRole } from '../middleware/auth.js';
import {
  isAttendedStatus,
  normalizeAttendanceStatus,
  formatLocalDate,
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

function buildStatusBreakdown(records) {
  const counts = {
    Present: 0,
    'On Leave': 0,
    Absent: 0,
  };
  for (const r of records) {
    const norm = normalizeAttendanceStatus(r.attendance_status);
    if (counts[norm] !== undefined) {
      counts[norm] += 1;
    }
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
    const [users, projects, departments, attendance, leaves] = await Promise.all([
      store.getUsers(),
      store.getProjects(),
      store.getDepartments(),
      store.getAttendance(),
      store.getLeaveRequests(),
    ]);

    const employees = users.filter((u) => u.role_name === 'USER' && u.user_status === 'Active');
    const todayStr = formatLocalDate(new Date());
    const toDateKey = (v) =>
      v instanceof Date ? formatLocalDate(v) : String(v || '').slice(0, 10);
    const dates = [...new Set(attendance.map((a) => toDateKey(a.attendance_date)).filter(Boolean))].sort();
    const activeDate = dates.includes(todayStr) ? todayStr : dates[dates.length - 1] || todayStr;
    const todayRows = attendance.filter((a) => toDateKey(a.attendance_date) === activeDate);

    const presentToday = todayRows.filter((r) => isAttendedStatus(r.attendance_status)).length;
    const onLeave = todayRows.filter((r) => r.attendance_status === 'On Leave').length;
    const explicitAbsent = todayRows.filter((r) => r.attendance_status === 'Absent').length;
    const recordedIds = new Set(todayRows.map((r) => r.user_id));
    const unrecordedCount = employees.filter((e) => !recordedIds.has(e.id)).length;
    const absentToday = explicitAbsent + unrecordedCount;

    const totalEmployees = employees.length;
    const attendancePercentage =
      totalEmployees > 0 ? Number(((presentToday / totalEmployees) * 100).toFixed(1)) : 0;

    // 7-day trend
    const recentDates = dates.slice(-7);
    const trend = recentDates.map((d) => {
      const dayRows = attendance.filter((a) => toDateKey(a.attendance_date) === d);
      const present = dayRows.filter((r) => isAttendedStatus(r.attendance_status)).length;
      const absent = dayRows.filter((r) => r.attendance_status === 'Absent').length;
      const leave = dayRows.filter((r) => r.attendance_status === 'On Leave').length;
      return { date: d, present, absent, onLeave: leave };
    });

    const monthlyTrend = buildMonthlySummary(attendance);
    const statusBreakdown = buildStatusBreakdown(attendance);

    const currentMonth = String(activeDate).slice(0, 7);
    const monthRows = attendance.filter((a) => toDateKey(a.attendance_date).startsWith(currentMonth));
    const monthPresent = monthRows.filter((r) => isAttendedStatus(r.attendance_status)).length;
    const monthlyAttendancePct =
      monthRows.length > 0 ? Number(((monthPresent / monthRows.length) * 100).toFixed(1)) : 0;
    const monthlyHours = Number(
      monthRows.reduce((s, r) => s + Number(r.total_working_hours || 0), 0).toFixed(1)
    );

    // Department stats (only departments that have employees)
    const departmentStats = departments
      .filter((dept) => employees.some((e) => e.department_id === dept.id))
      .map((dept) => {
        const deptEmpIds = new Set(
          employees.filter((e) => e.department_id === dept.id).map((e) => e.id)
        );
        const deptAtt = attendance.filter((a) => deptEmpIds.has(a.user_id));
        const present = deptAtt.filter((r) => isAttendedStatus(r.attendance_status)).length;
        const pct = deptAtt.length ? Number(((present / deptAtt.length) * 100).toFixed(1)) : 0;
        return {
          department: dept.name,
          employees: deptEmpIds.size,
          attendancePct: pct,
        };
      });

    // Project distribution
    const projectStats = projects.map((p) => ({
      name: p.project_code,
      fullName: p.project_name,
      members: employees.filter((e) => e.assigned_project_id === p.id).length,
      status: p.project_status,
    }));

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
      summary: {
        totalEmployees,
        presentToday,
        absentToday,
        onLeave,
        totalProjects: projects.length,
        attendancePercentage,
        monthlyAttendancePct,
        monthlyHours,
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

    const trend = [...myAttendance]
      .sort((a, b) => String(a.attendance_date).localeCompare(String(b.attendance_date)))
      .slice(-10)
      .map((a) => ({
        date: String(a.attendance_date).slice(5),
        hours: Number(Number(a.total_working_hours || 0).toFixed(2)),
        present: isAttendedStatus(a.attendance_status) ? 1 : 0,
      }));

    const monthlyTrend = buildMonthlySummary(myAttendance);
    const statusBreakdown = buildStatusBreakdown(myAttendance);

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

    res.json({
      employee: req.user,
      todayDate: todayStr,
      serverTimestamp: Date.now(),
      todayAttendance: sanitizeDashboardAttendanceRow(todayRecord),
      authorizedProjects: authorizedProjectInfo.projects,
      authorizedProjectsMode: authorizedProjectInfo.mode,
      stats: {
        presentDays,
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
        statusBreakdown,
      },
      recentActivity,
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
