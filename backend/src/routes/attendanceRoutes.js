import express from 'express';
import { store } from '../db/dataStore.js';
import { requireAuth, requirePasswordChanged } from '../middleware/auth.js';
import { emitAppSync } from '../socket/communicationSocket.js';
import {
  isAttendedStatus,
  normalizeAttendanceStatus,
  timeToMinutes,
  formatLocalDate,
  formatLocalTime,
  buildMonthlyCalendarAndStats,
  buildAllUsersMonthlyCalendar,
} from '../utils/attendanceCalendar.js';
import { getGujaratHolidaysForYear } from '../config/gujaratHolidays.js';
import {
  DPR_EFFECTIVE_DATE,
  toDateKey,
  getDprRuntimeConfig,
  loadDprLookupByDate,
  countMonthlyWorkingDays,
  computeFullMonthAttendancePct,
} from './dprAttendanceService.js';

const router = express.Router();
const punchIdempotencyCache = new Map(); // key: `${userId}:${action}:${dateStr}:${clientRequestId}` -> record

function rememberPunchResult(cacheKey, record) {
  if (!cacheKey || !record) return;
  if (punchIdempotencyCache.size >= 500) {
    const oldest = punchIdempotencyCache.keys().next().value;
    if (oldest) punchIdempotencyCache.delete(oldest);
  }
  punchIdempotencyCache.set(cacheKey, record);
}

router.get('/', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const isAdmin = req.user.role_name === 'ADMIN';
    const { date, userId, projectId, departmentId, status, filterMode } = req.query;

    const effectiveUserId = isAdmin ? userId : req.user.id;
    const todayStr = formatLocalDate(new Date());
    const rawRecords = await store.getAttendance({
      userId: effectiveUserId,
      date: filterMode === 'today' ? todayStr : date,
      projectId: isAdmin ? projectId : undefined,
      departmentId: isAdmin ? departmentId : undefined,
      status: status && isAttendedStatus(status) ? undefined : status,
    });

    let records = rawRecords.map((r) => ({
      ...r,
      attendance_status: normalizeAttendanceStatus(r.attendance_status),
      is_late: 0,
      is_early_logout: 0,
      early_exit: 0,
      late_reason: null,
      early_exit_reason: null,
    }));

    if (status && isAttendedStatus(status)) {
      records = records.filter((r) => r.attendance_status === 'Present');
    }

    if (isAdmin && filterMode === 'absent') {
      const targetDate = date || todayStr;
      const users = await store.getUsers();
      const employees = users.filter((u) => {
        if (u.role_name !== 'USER' || u.user_status !== 'Active') return false;
        if (userId && u.id !== Number(userId)) return false;
        if (departmentId && u.department_id !== Number(departmentId)) return false;
        if (projectId && u.assigned_project_id !== Number(projectId)) return false;
        return true;
      });
      const dayRows = await store.getAttendance({ date: targetDate });
      const byUser = new Map(dayRows.map((r) => [r.user_id, r]));
      const absentList = [];
      for (const emp of employees) {
        const rec = byUser.get(emp.id);
        if (!rec) {
          absentList.push({
            id: `abs-${emp.id}-${targetDate}`,
            user_id: emp.id,
            employee_name: emp.employee_name,
            ps_number: emp.ps_number,
            department_name: emp.department_name,
            project_name: emp.project_name,
            attendance_date: targetDate,
            punch_in_time: null,
            punch_out_time: null,
            total_working_hours: 0,
            attendance_status: 'Absent',
            is_late: 0,
            early_exit: 0,
            late_reason: null,
            early_exit_reason: null,
          });
        } else if (rec.attendance_status === 'Absent') {
          absentList.push(rec);
        }
      }
      return res.json({ records: absentList });
    }

    res.json({ records });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/calendar', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const isAdmin = req.user.role_name === 'ADMIN';
    const todayStr = formatLocalDate(new Date());
    const monthStr = /^\d{4}-\d{2}$/.test(String(req.query.month || ''))
      ? String(req.query.month)
      : todayStr.slice(0, 7);
    const targetYear = Number(monthStr.slice(0, 4));
    const gujaratHolidays = getGujaratHolidaysForYear(targetYear);

    const [holidays, users] = await Promise.all([
      store.getHolidays(),
      isAdmin ? store.getUsers() : Promise.resolve([]),
    ]);

    let adminEmployees = [];
    if (isAdmin) {
      adminEmployees = users
        .filter((u) => u.role_name === 'USER')
        .map((u) => ({
          id: u.id,
          ps_number: u.ps_number,
          employee_name: u.employee_name,
          full_name: u.full_name || u.employee_name,
          department_name: u.department_name,
          designation: u.designation,
          joining_date: u.joining_date,
          user_status: u.user_status,
        }));

      const requestedUserId = String(req.query.userId || 'ALL').trim();
      if (!requestedUserId || requestedUserId.toUpperCase() === 'ALL') {
        const [leaveRequests, dprByDate, dprCfg] = await Promise.all([
          store.getLeaveRequests({}),
          loadDprLookupByDate(DPR_EFFECTIVE_DATE),
          getDprRuntimeConfig(),
        ]);
        // Build DPR-only synthetic attendance rows (NO old Punch In/Out rows!)
        const dprRows = [];
        for (const [dk, uidSet] of dprByDate.entries()) {
          for (const uid of uidSet) {
            dprRows.push({
              id: `dpr-${uid}-${dk}`,
              user_id: uid,
              attendance_date: dk,
              attendance_status: 'Present',
              total_working_hours: 0,
            });
          }
        }
        const allCal = buildAllUsersMonthlyCalendar({
          monthStr,
          employees: users,
          attendanceRecords: dprRows,
          leaveRequests,
          holidays,
          gujaratHolidays: gujaratHolidays.holidays,
          todayStr: dprCfg.todayStr,
        });
        // Zero out pre-migration dates (< 2026-12-29) and pending today before cutoff
        if (Array.isArray(allCal.days)) {
          for (const day of allCal.days) {
            if (day.date < DPR_EFFECTIVE_DATE) {
              day.presentCount = 0;
              day.absentCount = 0;
              day.leaveCount = 0;
              day.attendancePercentage = 0;
            } else if (day.date === dprCfg.todayStr && !dprCfg.isPastCutoff) {
              day.pendingCount = day.absentCount || 0;
              day.absentCount = 0;
            }
          }
        }

        return res.json({
          mode: 'all',
          month: allCal.month,
          daysInMonth: allCal.daysInMonth,
          dprEffectiveDate: DPR_EFFECTIVE_DATE,
          employee: null,
          employees: adminEmployees,
          holidays,
          gujaratHolidays,
          summary: allCal.summary,
          days: allCal.days,
        });
      }
    }

    let targetEmployee = req.user;
    if (isAdmin && req.query.userId) {
      const picked = users.find((u) => u.id === Number(req.query.userId));
      if (!picked) {
        return res.status(404).json({ error: 'Selected employee not found.' });
      }
      targetEmployee = picked;
    }

    const [leaveRequests, dprByDate, dprCfg] = await Promise.all([
      store.getLeaveRequests({ userId: targetEmployee.id }),
      loadDprLookupByDate(DPR_EFFECTIVE_DATE),
      getDprRuntimeConfig(),
    ]);

    const dprRows = [];
    for (const [dk, uidSet] of dprByDate.entries()) {
      if (uidSet.has(Number(targetEmployee.id))) {
        dprRows.push({
          id: `dpr-${targetEmployee.id}-${dk}`,
          user_id: Number(targetEmployee.id),
          attendance_date: dk,
          attendance_status: 'Present',
          total_working_hours: 0,
        });
      }
    }

    const calendar = buildMonthlyCalendarAndStats({
      monthStr,
      employee: targetEmployee,
      attendanceRecords: dprRows,
      leaveRequests,
      holidays,
      gujaratHolidays: gujaratHolidays.holidays,
      todayStr: dprCfg.todayStr,
    });

    if (Array.isArray(calendar.days)) {
      let present = 0;
      let absent = 0;
      let leave = 0;
      for (const day of calendar.days) {
        if (day.date < DPR_EFFECTIVE_DATE) {
          if (day.category === 'present' || day.category === 'absent') {
            day.category = 'pre-migration';
            day.statusLabel = '-';
          }
        } else if (day.date === dprCfg.todayStr && !dprCfg.isPastCutoff && day.category === 'absent') {
          day.category = 'upcoming';
          day.statusLabel = 'Pending';
        }
        if (day.category === 'present') present += 1;
        else if (day.category === 'absent') absent += 1;
        else if (day.category === 'leave') leave += 1;
      }
      const holidaySet = new Set(holidays.map((h) => toDateKey(h.holiday_date)).filter(Boolean));
      const totalMonthlyWorkingDays = countMonthlyWorkingDays({ monthStr: calendar.month, holidaySet });
      calendar.summary.presentDays = present;
      calendar.summary.absentDays = absent;
      calendar.summary.leaveDays = leave;
      calendar.summary.totalWorkingDays = totalMonthlyWorkingDays;
      calendar.summary.attendancePercentage = computeFullMonthAttendancePct(present, totalMonthlyWorkingDays);
    }

    res.json({
      mode: 'single',
      month: calendar.month,
      daysInMonth: calendar.daysInMonth,
      employee: {
        id: targetEmployee.id,
        ps_number: targetEmployee.ps_number,
        employee_name: targetEmployee.employee_name,
        full_name: targetEmployee.full_name || targetEmployee.employee_name,
        department_name: targetEmployee.department_name,
        designation: targetEmployee.designation,
      },
      employees: isAdmin ? adminEmployees : [],
      holidays,
      gujaratHolidays,
      summary: calendar.summary,
      days: calendar.days,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/authorized-projects', requireAuth, requirePasswordChanged, async (_req, res) => {
  try {
    const result = await store.getAuthorizedPunchProjects();
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/punch-in', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const now = new Date();
    const dateStr = formatLocalDate(now);
    const timeStr = formatLocalTime(now);
    const clientRequestId = String(req.body?.clientRequestId || '').trim().slice(0, 80);
    const cacheKey = clientRequestId ? `${req.user.id}:in:${dateStr}:${clientRequestId}` : null;

    if (cacheKey && punchIdempotencyCache.has(cacheKey)) {
      return res.json({
        record: punchIdempotencyCache.get(cacheKey),
        deduplicated: true,
        serverTimestamp: Date.now(),
      });
    }

    const existing = await store.getAttendance({ userId: req.user.id, date: dateStr });
    if (existing.length > 0) {
      return res.status(400).json({
        error: 'Only one Punch In per day is allowed. You already have an attendance entry for today.',
      });
    }

    let record;
    try {
      record = await store.createPunchIn({
        user_id: req.user.id,
        project_id: null,
        attendance_date: dateStr,
        punch_in_time: timeStr,
        attendance_status: 'Present',
        is_late: false,
        late_reason: null,
      });
    } catch (dupErr) {
      if (dupErr?.code === 'ER_DUP_ENTRY') {
        const raced = await store.getAttendance({ userId: req.user.id, date: dateStr });
        if (raced.length > 0) {
          rememberPunchResult(cacheKey, raced[0]);
          return res.json({ record: raced[0], deduplicated: true });
        }
      }
      throw dupErr;
    }

    rememberPunchResult(cacheKey, record);
    emitAppSync({ scope: 'attendance', userIds: [req.user.id] });
    res.status(201).json({ record, serverTimestamp: Date.now() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/punch-out', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const now = new Date();
    const dateStr = formatLocalDate(now);
    const timeStr = formatLocalTime(now);
    const clientRequestId = String(req.body?.clientRequestId || '').trim().slice(0, 80);
    const cacheKey = clientRequestId ? `${req.user.id}:out:${dateStr}:${clientRequestId}` : null;

    if (String(req.user?.user_status || 'Active').toUpperCase() !== 'ACTIVE') {
      return res.status(403).json({ error: 'Your account is inactive and cannot record attendance.' });
    }

    // Project selection is no longer mandatory during Punch Out; use provided project or employee's assigned project
    const rawProjectId = req.body?.projectId ?? req.body?.project_id;
    let resolvedProjectId =
      rawProjectId !== undefined && rawProjectId !== null && String(rawProjectId).trim() !== ''
        ? Number(rawProjectId)
        : req.user?.assigned_project_id
          ? Number(req.user.assigned_project_id)
          : Array.isArray(req.user?.assigned_project_ids) && req.user.assigned_project_ids[0]
            ? Number(req.user.assigned_project_ids[0])
            : null;
    if (resolvedProjectId !== null && (!Number.isInteger(resolvedProjectId) || resolvedProjectId <= 0)) {
      resolvedProjectId = null;
    }

    if (cacheKey && punchIdempotencyCache.has(cacheKey)) {
      const cached = punchIdempotencyCache.get(cacheKey);
      return res.json({ record: cached, deduplicated: true, serverTimestamp: Date.now() });
    }

    const existingList = await store.getAttendance({ userId: req.user.id, date: dateStr });
    const existing = existingList[0];
    if (!existing || !existing.punch_in_time) {
      return res.status(400).json({ error: 'Punch Out is allowed only after Punch In.' });
    }

    const inMin = timeToMinutes(existing.punch_in_time);
    const outMin = timeToMinutes(timeStr);
    if (outMin < inMin) {
      return res.status(400).json({ error: 'Punch Out time cannot be earlier than Punch In time.' });
    }
    const totalHours = Number(Math.max(0.01, (outMin - inMin) / 60).toFixed(2));

    const record = await store.updatePunchOut({
      user_id: req.user.id,
      attendance_date: dateStr,
      punch_out_time: timeStr,
      total_working_hours: totalHours,
      attendance_status: 'Present',
      project_id: resolvedProjectId ?? existing.project_id ?? null,
      is_early_logout: false,
      early_exit: false,
      early_exit_reason: null,
    });

    rememberPunchResult(cacheKey, record);
    emitAppSync({ scope: 'attendance', userIds: [req.user.id] });
    res.json({ record, serverTimestamp: Date.now() });
  } catch (err) {
    res.status(err?.statusCode || 500).json({ error: err.message });
  }
});

export default router;
