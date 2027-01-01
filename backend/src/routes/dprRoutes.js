import express from 'express';
import { getPool, withTransaction } from '../config/db.js';
import { requireAuth, requirePasswordChanged, requireRole } from '../middleware/auth.js';
import { emitAppSync, emitToUser } from '../socket/communicationSocket.js';
import { getWeeklyOffInfo, formatLocalDate } from '../utils/attendanceCalendar.js';

const router = express.Router();

const ALLOWED_PROJECT_STATUSES = ['Not Started', 'In Progress', 'Completed', 'On Hold'];
const ALLOWED_TODAY_TASK_STATUSES = ['Not Started', 'Accepted', 'In Progress', 'On Hold', 'Completed'];

function isAdminUser(user) {
  return String(user?.role_name || '').trim().toUpperCase() === 'ADMIN';
}

async function isManagerOrAdmin(user) {
  if (isAdminUser(user)) return true;
  const uid = Number(user?.id || 0);
  if (!uid) return false;
  const [[row]] = await getPool().query(
    `SELECT Id FROM users
     WHERE IsDeleted = 0 AND UPPER(COALESCE(Status, 'ACTIVE')) = 'ACTIVE'
       AND ReportingManagerId = ?
     LIMIT 1`,
    [uid]
  );
  return Boolean(row);
}

function getNowInTimezone(timezone = 'Asia/Kolkata') {
  try {
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const get = (t) => parts.find((p) => p.type === t)?.value || '00';
    const hh = get('hour') === '24' ? '00' : get('hour');
    return {
      dateStr: `${get('year')}-${get('month')}-${get('day')}`,
      timeStr: `${hh}:${get('minute')}:${get('second')}`,
    };
  } catch {
    const now = new Date();
    return {
      dateStr: formatLocalDate(now),
      timeStr: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`,
    };
  }
}

async function getDprSettings() {
  const [[row]] = await getPool().query('SELECT cutoff_time, timezone FROM dpr_settings WHERE id = 1 LIMIT 1');
  const cutoffTime = row?.cutoff_time ? String(row.cutoff_time).slice(0, 8) : '21:00:00';
  const timezone = row?.timezone || 'Asia/Kolkata';
  const nowTz = getNowInTimezone(timezone);
  const isPastCutoff = nowTz.timeStr > cutoffTime;
  return {
    cutoff_time: cutoffTime,
    timezone,
    current_date: nowTz.dateStr,
    current_time: nowTz.timeStr,
    is_past_cutoff: isPastCutoff,
  };
}

async function getHolidayMap(startDate, endDate) {
  const [rows] = await getPool().query(
    'SELECT HolidayDate, HolidayName FROM holidays WHERE HolidayDate >= ? AND HolidayDate <= ?',
    [startDate, endDate]
  );
  const map = new Map();
  for (const r of rows) {
    const d = r.HolidayDate instanceof Date ? formatLocalDate(r.HolidayDate) : String(r.HolidayDate).slice(0, 10);
    map.set(d, r.HolidayName);
  }
  return map;
}

async function isHolidayDate(dateStr) {
  const [[row]] = await getPool().query(
    'SELECT HolidayName FROM holidays WHERE HolidayDate = ? LIMIT 1',
    [dateStr]
  );
  return row ? row.HolidayName : null;
}

async function getApprovedLeaveForDate(userId, dateStr) {
  const [[row]] = await getPool().query(
    `SELECT Id, LeaveType FROM leave_requests
     WHERE UserId = ? AND Status = 'Approved'
       AND StartDate <= ? AND EndDate >= ?
     LIMIT 1`,
    [Number(userId), dateStr, dateStr]
  );
  return row || null;
}

async function getAllActiveProjects() {
  const [rows] = await getPool().query(
    `SELECT p.Id AS id, p.ProjectName AS project_name, p.ProjectCode AS project_code, p.Status AS project_status
     FROM projects p
     WHERE p.IsDeleted = 0 AND UPPER(COALESCE(p.Status, 'Active')) NOT IN ('DELETED', 'ARCHIVED')
     ORDER BY p.ProjectName ASC`
  );
  return rows.map((r) => ({
    id: Number(r.id),
    project_name: r.project_name,
    project_code: r.project_code || '',
    project_status: r.project_status || 'Active',
  }));
}

async function getActiveActivities() {
  const [rows] = await getPool().query(
    'SELECT id, name FROM dpr_activities WHERE is_active = 1 ORDER BY name ASC'
  );
  return rows.map((r) => ({ id: Number(r.id), name: r.name }));
}

async function getTasksForDprIds(dprIds) {
  if (!dprIds.length) return new Map();
  const [rows] = await getPool().query(
    `SELECT dt.dpr_id, t.id AS task_id, t.title, t.due_date, t.priority, t.status
     FROM daily_progress_report_tasks dt
     INNER JOIN chat_tasks t ON t.id = dt.task_id
     WHERE dt.dpr_id IN (?)
     ORDER BY t.title ASC`,
    [dprIds]
  );
  const map = new Map();
  for (const r of rows) {
    if (!map.has(r.dpr_id)) map.set(r.dpr_id, []);
    map.get(r.dpr_id).push({
      task_id: r.task_id,
      title: r.title,
      due_date: r.due_date,
      priority: r.priority,
      status: r.status,
    });
  }
  return map;
}

function normalizeProjectStatus(val) {
  const s = String(val || '').trim();
  const match = ALLOWED_PROJECT_STATUSES.find((opt) => opt.toLowerCase() === s.toLowerCase());
  return match || 'In Progress';
}

router.use(requireAuth, requirePasswordChanged);

// GET /api/dpr/config
router.get('/config', async (_req, res, next) => {
  try {
    res.json(await getDprSettings());
  } catch (err) {
    next(err);
  }
});

// PUT /api/dpr/config (Admin only)
router.put('/config', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const cutoffRaw = String(req.body?.cutoff_time || '21:00:00').trim();
    const cutoff = /^\d{2}:\d{2}(:\d{2})?$/.test(cutoffRaw)
      ? cutoffRaw.length === 5
        ? `${cutoffRaw}:00`
        : cutoffRaw
      : '21:00:00';
    const timezone = String(req.body?.timezone || 'Asia/Kolkata').trim() || 'Asia/Kolkata';

    await getPool().query(
      `INSERT INTO dpr_settings (id, cutoff_time, timezone)
       VALUES (1, ?, ?)
       ON DUPLICATE KEY UPDATE cutoff_time = VALUES(cutoff_time), timezone = VALUES(timezone)`,
      [cutoff, timezone]
    );
    const updated = await getDprSettings();
    emitAppSync({ scope: 'dpr', broadcastAll: true });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

// GET /api/dpr/my-today
router.get('/my-today', async (req, res, next) => {
  try {
    const uid = Number(req.user.id);
    const cfg = await getDprSettings();
    const dateStr = cfg.current_date;

    const [y, m, d] = dateStr.split('-').map(Number);
    const weeklyOff = getWeeklyOffInfo(y, m, d);
    const holidayName = await isHolidayDate(dateStr);
    const leaveRow = await getApprovedLeaveForDate(uid, dateStr);
    const assignedProjects = await getAllActiveProjects();
    const activities = await getActiveActivities();

    // Fetch active tasks assigned strictly to THIS employee
    const [assignedTasks] = await getPool().query(
      `SELECT t.id AS task_id, t.title, t.description, t.priority,
              t.start_date, t.due_date, a.status AS assignment_status,
              g.group_name, u.EmployeeName AS assigned_by_name
       FROM chat_task_assignments a
       INNER JOIN chat_tasks t ON t.id = a.task_id
       LEFT JOIN chat_groups g ON g.id = t.group_id
       LEFT JOIN users u ON u.Id = t.created_by
       WHERE a.assignee_user_id = ?
         AND (a.status <> 'Completed' OR t.due_date >= ? OR t.due_date IS NULL)
       ORDER BY (a.status = 'Completed') ASC, t.due_date IS NULL ASC, t.due_date ASC, t.created_at DESC`,
      [uid, dateStr]
    );

    const [[todayDpr]] = await getPool().query(
      `SELECT d.id, d.user_id, d.report_date, d.project_id, d.activity_id, d.work_description,
              d.project_status, d.submitted_at, d.attendance_id,
              p.ProjectName AS project_name, p.ProjectCode AS project_code,
              a.name AS activity_name
       FROM daily_progress_reports d
       LEFT JOIN projects p ON p.Id = d.project_id
       LEFT JOIN dpr_activities a ON a.id = d.activity_id
       WHERE d.user_id = ? AND d.report_date = ?
       LIMIT 1`,
      [uid, dateStr]
    );

    let linkedTasks = [];
    if (todayDpr) {
      const tMap = await getTasksForDprIds([todayDpr.id]);
      linkedTasks = tMap.get(todayDpr.id) || [];
    }

    // Current working project: from users.CurrentProjectId (validated against assignedProjects) or fallback
    const rawCurrentId = Number(req.user.current_working_project_id || 0);
    const validCurrentProject =
      assignedProjects.find((p) => p.id === rawCurrentId) ||
      (assignedProjects.length === 1 ? assignedProjects[0] : assignedProjects[0] || null);

    let status = 'PENDING';
    if (todayDpr) status = 'SUBMITTED';
    else if (leaveRow) status = 'ON_LEAVE';
    else if (holidayName) status = 'HOLIDAY';
    else if (weeklyOff.isWeeklyOff) status = 'WOFF';
    else if (cfg.is_past_cutoff) status = 'ABSENT';

    res.json({
      ...cfg,
      report_date: dateStr,
      status,
      status_reason: holidayName || (weeklyOff.isWeeklyOff ? weeklyOff.reason : leaveRow ? leaveRow.LeaveType : null),
      assigned_projects: assignedProjects,
      activities,
      current_working_project_id: todayDpr?.project_id || validCurrentProject?.id || null,
      current_working_project_name: todayDpr?.project_name || validCurrentProject?.project_name || 'No Project Assigned',
      current_working_project_code: todayDpr?.project_code || validCurrentProject?.project_code || '',
      project_status_options: ALLOWED_PROJECT_STATUSES,
      assigned_tasks: assignedTasks,
      today_dpr: todayDpr
        ? {
            ...todayDpr,
            project_status: todayDpr.project_status || 'In Progress',
            tasks: linkedTasks,
          }
        : null,
      employee: {
        id: uid,
        employee_name: req.user.full_name || req.user.employee_name,
        ps_number: req.user.ps_number,
        project_id: validCurrentProject?.id || null,
        project_name: validCurrentProject?.project_name || 'No Project Assigned',
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/dpr  (submit ONLY own daily DPR, validates assigned project, saves project_status, updates CurrentProjectId)
router.post('/', async (req, res, next) => {
  try {
    const uid = Number(req.user.id);
    const workDescription = String(req.body?.work_description || '').trim();
    const projectStatus = normalizeProjectStatus(req.body?.project_status);
    const requestedTaskIds = Array.isArray(req.body?.task_ids)
      ? [...new Set(req.body.task_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))]
      : [];
    const requestedProjectId = req.body?.project_id ? Number(req.body.project_id) : null;
    const requestedActivityId = req.body?.activity_id ? Number(req.body.activity_id) : null;
    const todayTaskStatusRaw = String(req.body?.today_task_status || '').trim();
    const todayTaskStatus = ALLOWED_TODAY_TASK_STATUSES.find(
      (s) => s.toLowerCase() === todayTaskStatusRaw.toLowerCase()
    ) || null;

    if (workDescription.length < 5) {
      return res.status(400).json({ error: 'Please enter a meaningful daily work description (at least 5 characters).' });
    }

    const allProjects = await getAllActiveProjects();
    let selectedProject = null;

    if (allProjects.length > 0) {
      if (!requestedProjectId) {
        return res.status(400).json({ error: 'Please select a project for this DPR.' });
      }
      selectedProject = allProjects.find((p) => p.id === requestedProjectId) || null;
      if (!selectedProject) {
        return res.status(400).json({ error: 'Selected project is invalid or inactive.' });
      }
    }

    let selectedActivityId = null;
    if (requestedActivityId) {
      const [[actRow]] = await getPool().query(
        'SELECT id FROM dpr_activities WHERE id = ? AND is_active = 1 LIMIT 1',
        [requestedActivityId]
      );
      if (!actRow) {
        return res.status(400).json({ error: 'Selected activity is invalid or inactive.' });
      }
      selectedActivityId = Number(actRow.id);
    }

    const selectedProjectId = selectedProject ? selectedProject.id : null;

    const cfg = await getDprSettings();
    const reportDate = cfg.current_date;

    const [[existing]] = await getPool().query(
      'SELECT id FROM daily_progress_reports WHERE user_id = ? AND report_date = ? LIMIT 1',
      [uid, reportDate]
    );
    if (existing) {
      return res.status(409).json({ error: 'You have already submitted your Daily Progress Report for today.' });
    }

    // Validate selected tasks strictly belong to THIS employee
    let validTaskIds = [];
    if (requestedTaskIds.length > 0) {
      const [rows] = await getPool().query(
        'SELECT task_id FROM chat_task_assignments WHERE assignee_user_id = ? AND task_id IN (?)',
        [uid, requestedTaskIds]
      );
      validTaskIds = rows.map((r) => Number(r.task_id));
    }

    const created = await withTransaction(async (conn) => {
      // Create or update attendance record for today as Present (preserves historical records!)
      const [[attRow]] = await conn.query(
        'SELECT Id FROM attendance WHERE UserId = ? AND AttendanceDate = ? LIMIT 1',
        [uid, reportDate]
      );
      let attendanceId = attRow?.Id || null;
      if (attendanceId) {
        await conn.query(
          "UPDATE attendance SET AttendanceStatus = 'Present', ProjectId = COALESCE(?, ProjectId) WHERE Id = ?",
          [selectedProjectId, attendanceId]
        );
      } else {
        const [attIns] = await conn.query(
          `INSERT INTO attendance (UserId, ProjectId, AttendanceDate, AttendanceStatus, Remarks)
           VALUES (?, ?, ?, 'Present', 'DPR Submitted')`,
          [uid, selectedProjectId, reportDate]
        );
        attendanceId = attIns.insertId;
      }

      const [dprIns] = await conn.query(
        `INSERT INTO daily_progress_reports (user_id, report_date, project_id, activity_id, work_description, project_status, today_task_status, submitted_at, attendance_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), ?)`,
        [uid, reportDate, selectedProjectId, selectedActivityId, workDescription, projectStatus, todayTaskStatus, attendanceId]
      );
      const dprId = dprIns.insertId;

      for (const tid of validTaskIds) {
        await conn.query(
          'INSERT IGNORE INTO daily_progress_report_tasks (dpr_id, task_id) VALUES (?, ?)',
          [dprId, tid]
        );
      }

      // Automatically update ONLY users.CurrentProjectId (NEVER overwrite permanent user_projects or users.ProjectId!)
      if (selectedProjectId) {
        await conn.query(
          'UPDATE users SET CurrentProjectId = ? WHERE Id = ?',
          [selectedProjectId, uid]
        );
      }

      return { dprId, attendanceId, reportDate };
    });

    // Real-time sync to Employee Dashboard, Profile, Admin Dashboard, My Attendance, Org Tree, and Manager DPR Monitor
    emitAppSync({ scope: 'attendance', userIds: [uid], extra: { dprId: created.dprId } });
    emitAppSync({ scope: 'dpr', userIds: [uid], extra: { dprId: created.dprId } });
    emitAppSync({ scope: 'users', userIds: [uid], extra: { currentProjectId: selectedProjectId } });
    emitAppSync({ scope: 'org-tree', userIds: [uid] });

    // Real-time DPR submission notification to assigned Manager + authorized Admins (deduplicated!)
    try {
      const recipients = new Set();
      const [[empRow]] = await getPool().query(
        'SELECT ReportingManagerId FROM users WHERE Id = ? LIMIT 1',
        [uid]
      );
      if (empRow?.ReportingManagerId) recipients.add(Number(empRow.ReportingManagerId));
      const [adminRows] = await getPool().query(
        `SELECT u.Id FROM users u
         INNER JOIN roles r ON r.Id = u.RoleId
         WHERE u.IsDeleted = 0 AND UPPER(COALESCE(u.Status, 'ACTIVE')) = 'ACTIVE'
           AND UPPER(r.RoleName) = 'ADMIN'`
      );
      for (const a of adminRows) recipients.add(Number(a.Id));
      recipients.delete(uid);

      const notifPayload = {
        id: `dpr-${created.dprId}`,
        kind: 'dpr',
        title: `DPR Submitted: ${req.user.full_name || req.user.employee_name}`,
        body: `${req.user.ps_number || ''} · ${created.reportDate} · ${selectedProject?.project_name || 'No Project Assigned'}`,
        dprId: created.dprId,
        employeeId: uid,
        employeeName: req.user.full_name || req.user.employee_name,
        psNumber: req.user.ps_number || '',
        reportDate: created.reportDate,
        projectName: selectedProject?.project_name || 'No Project Assigned',
        submittedAt: new Date().toISOString(),
      };
      for (const rid of recipients) {
        emitToUser(rid, 'comm:notification', notifPayload);
      }
    } catch {
      // non-fatal notification error
    }

    res.status(201).json({
      ok: true,
      message: 'DPR Submitted Successfully',
      dprId: created.dprId,
      report_date: created.reportDate,
      project_id: selectedProjectId,
      project_name: selectedProject?.project_name || 'No Project Assigned',
      project_code: selectedProject?.project_code || '',
      project_status: projectStatus,
      attendance_status: 'Present',
      submitted_at: new Date().toISOString(),
    });
  } catch (err) {
    if (err?.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'You have already submitted your Daily Progress Report for today.' });
    }
    next(err);
  }
});

// GET /api/dpr/my-history  (Complete date-wise MY DPR HISTORY for logged-in employee, latest first!)
router.get('/my-history', async (req, res, next) => {
  try {
    const uid = Number(req.user.id);
    const { month, from, to } = req.query;
    const cfg = await getDprSettings();
    const todayStr = cfg.current_date;

    let startDate = '';
    let endDate = '';

    if (month && /^\d{4}-\d{2}$/.test(String(month))) {
      const [yy, mm] = String(month).split('-').map(Number);
      startDate = `${yy}-${String(mm).padStart(2, '0')}-01`;
      const lastDay = new Date(yy, mm, 0).getDate();
      const monthEnd = `${yy}-${String(mm).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
      endDate = monthEnd > todayStr ? todayStr : monthEnd;
    } else if (from && /^\d{4}-\d{2}-\d{2}$/.test(String(from)) && to && /^\d{4}-\d{2}-\d{2}$/.test(String(to))) {
      startDate = String(from);
      endDate = String(to) > todayStr ? todayStr : String(to);
    } else {
      const [ty, tm] = todayStr.split('-').map(Number);
      startDate = `${ty}-${String(tm).padStart(2, '0')}-01`;
      endDate = todayStr;
    }

    if (startDate > endDate) {
      return res.json({ reports: [], range: { startDate, endDate } });
    }

      const [dprs] = await getPool().query(
      `SELECT d.id, d.user_id, d.report_date, d.project_id, d.activity_id, d.work_description,
              d.project_status, d.today_task_status, d.submitted_at, d.attendance_id,
              p.ProjectName AS project_name, p.ProjectCode AS project_code,
              a.name AS activity_name
       FROM daily_progress_reports d
       LEFT JOIN projects p ON p.Id = d.project_id
       LEFT JOIN dpr_activities a ON a.id = d.activity_id
       WHERE d.user_id = ? AND d.report_date >= ? AND d.report_date <= ?
       ORDER BY d.report_date DESC`,
      [uid, startDate, endDate]
    );

    const dprByDate = new Map();
    for (const r of dprs) {
      const dk = r.report_date instanceof Date ? formatLocalDate(r.report_date) : String(r.report_date).slice(0, 10);
      if (!dprByDate.has(dk)) dprByDate.set(dk, r);
    }

    const taskMap = await getTasksForDprIds(dprs.map((r) => r.id));

    const [leaves] = await getPool().query(
      `SELECT StartDate, EndDate, LeaveType FROM leave_requests
       WHERE UserId = ? AND Status = 'Approved' AND StartDate <= ? AND EndDate >= ?`,
      [uid, endDate, startDate]
    );
    const leaveRanges = leaves.map((l) => ({
      start: l.StartDate instanceof Date ? formatLocalDate(l.StartDate) : String(l.StartDate).slice(0, 10),
      end: l.EndDate instanceof Date ? formatLocalDate(l.EndDate) : String(l.EndDate).slice(0, 10),
      type: l.LeaveType,
    }));

    const holidayMap = await getHolidayMap(startDate, endDate);

    // Load historical Punch In/Out attendance records so My DPR History matches User Calendar 100%!
    const [attRows] = await getPool().query(
      `SELECT Id AS id, UserId AS user_id, AttendanceDate AS attendance_date,
              AttendanceStatus AS attendance_status, PunchInTime AS punch_in_time,
              PunchOutTime AS punch_out_time, Remarks AS remarks
       FROM attendance
       WHERE UserId = ? AND AttendanceDate >= ? AND AttendanceDate <= ?`,
      [uid, startDate, endDate]
    );
    const attByDate = new Map();
    for (const a of attRows || []) {
      const dk = a.attendance_date instanceof Date ? formatLocalDate(a.attendance_date) : String(a.attendance_date).slice(0, 10);
      if (!attByDate.has(dk)) attByDate.set(dk, a);
    }

    // Build complete date list from endDate down to startDate (latest first)
    const reports = [];
    const [sy, sm, sd] = startDate.split('-').map(Number);
    const [ey, em, ed] = endDate.split('-').map(Number);
    const cursor = new Date(ey, em - 1, ed);
    const startObj = new Date(sy, sm - 1, sd);

    while (cursor >= startObj) {
      const dk = formatLocalDate(cursor);
      const dpr = dprByDate.get(dk);

      if (dpr) {
        reports.push({
          id: `dpr-${dpr.id}`,
          dpr_id: dpr.id,
          report_date: dk,
          project_id: dpr.project_id,
          project_name: dpr.project_name || '-',
          project_code: dpr.project_code || '',
          activity_id: dpr.activity_id || null,
          activity_name: dpr.activity_name || '-',
          tasks: taskMap.get(dpr.id) || [],
          work_description: dpr.work_description || '-',
          project_status: dpr.project_status || 'In Progress',
          submitted_at: dpr.submitted_at,
          attendance_status: 'Present',
        });
      } else {
        const leaveHit = leaveRanges.find((l) => l.start <= dk && l.end >= dk);
        const holidayName = holidayMap.get(dk);
        const weeklyOff = getWeeklyOffInfo(cursor.getFullYear(), cursor.getMonth() + 1, cursor.getDate());
        const histAtt = attByDate.get(dk);
        const hasHistPresent = Boolean(
          histAtt &&
          ['On Time', 'Present', 'Late', 'Early Exit', 'Early Logout'].includes(histAtt.attendance_status) &&
          (
            (histAtt.punch_in_time && histAtt.punch_out_time) ||
            histAtt.remarks === 'DPR Submitted'
          )
        );

        let attStatus = 'Absent';
        let note = '-';
        if (hasHistPresent) {
          attStatus = 'Present';
        } else if (leaveHit) {
          attStatus = 'On Leave';
          note = leaveHit.type || 'Approved Leave';
        } else if (holidayName) {
          attStatus = 'Holiday';
          note = holidayName;
        } else if (weeklyOff.isWeeklyOff) {
          attStatus = 'WOFF';
          note = weeklyOff.reason || 'Weekly Off';
        } else if (dk === todayStr && !cfg.is_past_cutoff) {
          attStatus = 'Pending';
        }

        reports.push({
          id: `day-${dk}`,
          dpr_id: null,
          report_date: dk,
          project_id: null,
          project_name: '-',
          project_code: '',
          tasks: [],
          work_description: note !== '-' ? note : '-',
          project_status: '-',
          submitted_at: null,
          attendance_status: attStatus,
        });
      }

      cursor.setDate(cursor.getDate() - 1);
    }

    res.json({
      reports,
      cutoff_time: cfg.cutoff_time,
      timezone: cfg.timezone,
      range: { startDate, endDate },
    });
  } catch (err) {
    next(err);
  }
});

// Shared helper for Admin/Manager DPR monitor (supports single date OR full month!)
async function queryAdminDprRecords(query) {
  const { date, from, to, month, employeeId, departmentId, projectId, taskId, status } = query;
  const cfg = await getDprSettings();
  const todayStr = cfg.current_date;

  const isMonthly = Boolean(month && /^\d{4}-\d{2}$/.test(String(month)));
  const hasRange = Boolean(
    from && /^\d{4}-\d{2}-\d{2}$/.test(String(from)) &&
    to && /^\d{4}-\d{2}-\d{2}$/.test(String(to))
  );

  let startDate;
  let endDate;
  if (isMonthly) {
    const [yy, mm] = String(month).split('-').map(Number);
    startDate = `${yy}-${String(mm).padStart(2, '0')}-01`;
    const lastDay = new Date(yy, mm, 0).getDate();
    const monthEnd = `${yy}-${String(mm).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    endDate = monthEnd > todayStr ? todayStr : monthEnd;
  } else if (hasRange) {
    startDate = String(from);
    endDate = String(to);
    if (startDate > endDate) {
      return {
        date: null,
        from: startDate,
        to: endDate,
        month: null,
        cutoff_time: cfg.cutoff_time,
        timezone: cfg.timezone,
        is_past_cutoff: cfg.is_past_cutoff,
        records: [],
      };
    }
  } else {
    const targetDate = date && /^\d{4}-\d{2}-\d{2}$/.test(String(date)) ? String(date) : todayStr;
    startDate = targetDate;
    endDate = targetDate;
  }

  const empWhere = [
    'u.IsDeleted = 0',
    "UPPER(COALESCE(u.Status, 'ACTIVE')) = 'ACTIVE'",
    "UPPER(COALESCE(r.RoleName, 'USER')) = 'USER'",
  ];
  const empParams = [];
  if (employeeId && Number(employeeId)) {
    empWhere.push('u.Id = ?');
    empParams.push(Number(employeeId));
  }
  if (departmentId && Number(departmentId)) {
    empWhere.push('u.DepartmentId = ?');
    empParams.push(Number(departmentId));
  }
  if (projectId && Number(projectId)) {
    empWhere.push(
      '(u.ProjectId = ? OR u.CurrentProjectId = ? OR EXISTS (SELECT 1 FROM user_projects up WHERE up.UserId = u.Id AND up.ProjectId = ?))'
    );
    empParams.push(Number(projectId), Number(projectId), Number(projectId));
  }

  const [employees] = await getPool().query(
    `SELECT u.Id AS user_id, u.EmployeeName AS employee_name, u.PSNumber AS ps_number,
            d.DepartmentName AS department_name,
            COALESCE(cp.ProjectName, p.ProjectName) AS project_name,
            COALESCE(cp.ProjectCode, p.ProjectCode) AS project_code
     FROM users u
     LEFT JOIN roles r ON r.Id = u.RoleId
     LEFT JOIN departments d ON d.Id = u.DepartmentId
     LEFT JOIN projects p ON p.Id = u.ProjectId AND p.IsDeleted = 0
     LEFT JOIN projects cp ON cp.Id = u.CurrentProjectId AND cp.IsDeleted = 0
     WHERE ${empWhere.join(' AND ')}
     ORDER BY u.EmployeeName ASC`,
    empParams
  );

  const [dprs] = await getPool().query(
    `SELECT d.id, d.user_id, d.report_date, d.project_id, d.activity_id, d.work_description,
            d.project_status, d.today_task_status, d.submitted_at,
            p.ProjectName AS project_name, p.ProjectCode AS project_code,
            a.name AS activity_name
     FROM daily_progress_reports d
     LEFT JOIN projects p ON p.Id = d.project_id
     LEFT JOIN dpr_activities a ON a.id = d.activity_id
     WHERE d.report_date >= ? AND d.report_date <= ?
     ORDER BY d.report_date DESC, d.submitted_at DESC`,
    [startDate, endDate]
  );

  // Deduplicate by (user_id, report_date)
  const dprMap = new Map();
  for (const r of dprs) {
    const dk = r.report_date instanceof Date ? formatLocalDate(r.report_date) : String(r.report_date).slice(0, 10);
    const key = `${r.user_id}|${dk}`;
    if (!dprMap.has(key)) dprMap.set(key, { ...r, report_date: dk });
  }
  const taskMap = await getTasksForDprIds(dprs.map((r) => r.id));

  const [leaves] = await getPool().query(
    `SELECT UserId, StartDate, EndDate, LeaveType FROM leave_requests
     WHERE Status = 'Approved' AND StartDate <= ? AND EndDate >= ?`,
    [endDate, startDate]
  );
  const leaveByUser = new Map();
  for (const l of leaves) {
    const uid = Number(l.UserId);
    if (!leaveByUser.has(uid)) leaveByUser.set(uid, []);
    leaveByUser.get(uid).push({
      start: l.StartDate instanceof Date ? formatLocalDate(l.StartDate) : String(l.StartDate).slice(0, 10),
      end: l.EndDate instanceof Date ? formatLocalDate(l.EndDate) : String(l.EndDate).slice(0, 10),
      type: l.LeaveType,
    });
  }

  const holidayMap = await getHolidayMap(startDate, endDate);

  const dates = [];
  if (startDate <= endDate) {
    const [sy, sm, sd] = startDate.split('-').map(Number);
    const [ey, em, ed] = endDate.split('-').map(Number);
    const cursor = new Date(ey, em - 1, ed);
    const startObj = new Date(sy, sm - 1, sd);
    while (cursor >= startObj) {
      dates.push(formatLocalDate(cursor));
      cursor.setDate(cursor.getDate() - 1);
    }
  }

  let rows = [];
  for (const dk of dates) {
    const [y, m, d] = dk.split('-').map(Number);
    const isHoliday = holidayMap.has(dk);
    const isWeeklyOff = getWeeklyOffInfo(y, m, d).isWeeklyOff;
    const isOffDay = isHoliday || isWeeklyOff;

    for (const emp of employees) {
      const uid = Number(emp.user_id);
      const dpr = dprMap.get(`${uid}|${dk}`) || null;
      const tasks = dpr ? taskMap.get(dpr.id) || [] : [];
      const userLeaves = leaveByUser.get(uid) || [];
      const onLeave = userLeaves.some((l) => l.start <= dk && l.end >= dk);

      let attStatus = 'Pending';
      if (dpr) attStatus = 'Present';
      else if (onLeave) attStatus = 'On Leave';
      else if (isHoliday) attStatus = 'Holiday';
      else if (isWeeklyOff) attStatus = 'WOFF';
      else if (dk < todayStr || (dk === todayStr && cfg.is_past_cutoff)) {
        attStatus = 'Absent';
      }

      if (isMonthly && !dpr && isOffDay && !onLeave) {
        // Keep monthly table focused on actionable working days / DPRs / leaves
        continue;
      }

      rows.push({
        user_id: uid,
        employee_name: emp.employee_name,
        ps_number: emp.ps_number,
        department_name: emp.department_name || '-',
        report_date: dk,
        project_id: dpr?.project_id || null,
        project_name: dpr?.project_name || (dpr ? '-' : emp.project_name || '-'),
        project_code: dpr?.project_code || (dpr ? '' : emp.project_code || ''),
        activity_id: dpr?.activity_id || null,
        activity_name: dpr?.activity_name || '-',
        dpr_id: dpr?.id || null,
        work_description: dpr?.work_description || '-',
        project_status: dpr?.project_status || '-',
        today_task_status: dpr?.today_task_status || '-',
        submitted_at: dpr?.submitted_at || null,
        tasks,
        attendance_status: attStatus,
      });
    }
  }

  if (projectId && Number(projectId)) {
    const pid = Number(projectId);
    rows = rows.filter((r) => !r.dpr_id || Number(r.project_id) === pid);
  }
  if (taskId && Number(taskId)) {
    rows = rows.filter((r) => r.tasks.some((t) => Number(t.task_id) === Number(taskId)));
  }
  if (status && String(status) !== 'ALL') {
    rows = rows.filter((r) => r.attendance_status === String(status));
  }

  return {
    date: isMonthly ? null : startDate,
    month: isMonthly ? String(month) : null,
    cutoff_time: cfg.cutoff_time,
    timezone: cfg.timezone,
    is_past_cutoff: cfg.is_past_cutoff,
    records: rows,
  };
}

// GET /api/dpr/monitor  (Admin & Manager single-date or monthly DPR monitoring!)
router.get('/monitor', async (req, res, next) => {
  try {
    const allowed = await isManagerOrAdmin(req.user);
    if (!allowed) {
      return res.status(403).json({ error: 'Only Admins and Managers can view employee DPR submissions.' });
    }
    res.json(await queryAdminDprRecords(req.query));
  } catch (err) {
    next(err);
  }
});

// GET /api/dpr/day-details?date=YYYY-MM-DD&userId= (Calendar popup DPR details!)
router.get('/day-details', async (req, res, next) => {
  try {
    const dateStr = String(req.query.date || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return res.status(400).json({ error: 'Valid YYYY-MM-DD date is required.' });
    }
    const targetUserId =
      isAdminUser(req.user) && req.query.userId && Number(req.query.userId)
        ? Number(req.query.userId)
        : Number(req.user.id);

    const cfg = await getDprSettings();
    const [[dpr]] = await getPool().query(
      `SELECT d.id, d.user_id, d.report_date, d.project_id, d.work_description,
              d.project_status, d.submitted_at,
              p.ProjectName AS project_name, p.ProjectCode AS project_code
       FROM daily_progress_reports d
       LEFT JOIN projects p ON p.Id = d.project_id
       WHERE d.user_id = ? AND d.report_date = ?
       LIMIT 1`,
      [targetUserId, dateStr]
    );

    let tasks = [];
    if (dpr) {
      const tMap = await getTasksForDprIds([dpr.id]);
      tasks = tMap.get(dpr.id) || [];
    }

    const [y, m, d] = dateStr.split('-').map(Number);
    const weeklyOff = getWeeklyOffInfo(y, m, d);
    const holidayName = await isHolidayDate(dateStr);
    const leaveRow = await getApprovedLeaveForDate(targetUserId, dateStr);

    let attendanceStatus = 'Pending';
    if (dpr) attendanceStatus = 'Present';
    else if (leaveRow) attendanceStatus = 'On Leave';
    else if (holidayName) attendanceStatus = 'Holiday';
    else if (weeklyOff.isWeeklyOff) attendanceStatus = 'WOFF';
    else if (dateStr < cfg.current_date || (dateStr === cfg.current_date && cfg.is_past_cutoff)) {
      attendanceStatus = 'Absent';
    } else if (dateStr > cfg.current_date) {
      attendanceStatus = 'Upcoming';
    }

    res.json({
      date: dateStr,
      attendance_status: attendanceStatus,
      submitted_at: dpr?.submitted_at || null,
      project_name: dpr?.project_name || '-',
      project_status: dpr?.project_status || '-',
      tasks,
      assigned_task: tasks.length ? tasks.map((t) => t.title).join(', ') : '-',
      work_description: dpr?.work_description || '-',
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/dpr/monthly  (Admin & Manager monthly DPR attendance records!)
router.get('/monthly', async (req, res, next) => {
  try {
    const allowed = await isManagerOrAdmin(req.user);
    if (!allowed) {
      return res.status(403).json({ error: 'Only Admins and Managers can view monthly DPR records.' });
    }
    const cfg = await getDprSettings();
    const month = req.query.month && /^\d{4}-\d{2}$/.test(String(req.query.month))
      ? String(req.query.month)
      : cfg.current_date.slice(0, 7);
    res.json(await queryAdminDprRecords({ ...req.query, month }));
  } catch (err) {
    next(err);
  }
});

export default router;
