import express from 'express';
import { store } from '../db/dataStore.js';
import { requireAuth, requirePasswordChanged } from '../middleware/auth.js';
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
        const [attendanceRecords, leaveRequests] = await Promise.all([
          store.getAttendance({}),
          store.getLeaveRequests({}),
        ]);
        const allCal = buildAllUsersMonthlyCalendar({
          monthStr,
          employees: users,
          attendanceRecords,
          leaveRequests,
          holidays,
          gujaratHolidays: gujaratHolidays.holidays,
          todayStr,
        });

        return res.json({
          mode: 'all',
          month: allCal.month,
          daysInMonth: allCal.daysInMonth,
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

    const [attendanceRecords, leaveRequests] = await Promise.all([
      store.getAttendance({ userId: targetEmployee.id }),
      store.getLeaveRequests({ userId: targetEmployee.id }),
    ]);

    const calendar = buildMonthlyCalendarAndStats({
      monthStr,
      employee: targetEmployee,
      attendanceRecords,
      leaveRequests,
      holidays,
      gujaratHolidays: gujaratHolidays.holidays,
      todayStr,
    });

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

    const rawProjectId = req.body?.projectId ?? req.body?.project_id;
    if (rawProjectId === undefined || rawProjectId === null || String(rawProjectId).trim() === '') {
      return res.status(400).json({
        error: 'Project selection is mandatory. Please select the project you worked on today before punching out.',
      });
    }

    const parsedProjectId = Number(rawProjectId);
    if (!Number.isInteger(parsedProjectId) || parsedProjectId <= 0) {
      return res.status(400).json({ error: 'Invalid project selected. Please choose a valid authorized project.' });
    }

    if (String(req.user?.user_status || 'Active').toUpperCase() !== 'ACTIVE') {
      return res.status(403).json({ error: 'Your account is inactive and cannot record attendance.' });
    }

    const authorizedInfo = await store.getAuthorizedPunchProjects();
    const authorizedProject = authorizedInfo.projects.find((p) => Number(p.id) === parsedProjectId);
    if (!authorizedProject) {
      return res.status(400).json({
        error: 'Selected project does not exist or is not Active.',
      });
    }

    if (cacheKey && punchIdempotencyCache.has(cacheKey)) {
      const cached = punchIdempotencyCache.get(cacheKey);
      if (Number(cached?.project_id) === parsedProjectId) {
        return res.json({ record: cached, deduplicated: true, serverTimestamp: Date.now() });
      }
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
      project_id: authorizedProject.id,
      is_early_logout: false,
      early_exit: false,
      early_exit_reason: null,
    });

    rememberPunchResult(cacheKey, record);
    res.json({ record, serverTimestamp: Date.now() });
  } catch (err) {
    res.status(err?.statusCode || 500).json({ error: err.message });
  }
});

export default router;
