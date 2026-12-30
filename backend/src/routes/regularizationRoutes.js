import express from 'express';
import { getPool, withTransaction } from '../config/db.js';
import { requireAuth, requirePasswordChanged, requireRole } from '../middleware/auth.js';
import { recordAuditLog } from './settingsRoutes.js';
import { emitAppSync, emitToUser } from '../socket/communicationSocket.js';
import { getWeeklyOffInfo, formatLocalDate } from '../utils/attendanceCalendar.js';

const router = express.Router();

function formatTodayLocal() {
  return formatLocalDate(new Date());
}

function toDateStr(val) {
  if (!val) return '';
  return val instanceof Date ? formatLocalDate(val) : String(val).slice(0, 10);
}

function safeParseJsonArray(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const p = JSON.parse(raw);
    return Array.isArray(p) ? p : [];
  } catch {
    return [];
  }
}

function mapRegRow(r) {
  const attendanceDate = toDateStr(r.AttendanceDate);
  const status = r.Status || 'Pending';
  const attendanceStatus =
    status === 'Approved'
      ? 'Present'
      : r.LiveAttendanceStatus || (status === 'Rejected' ? 'Absent' : 'Pending');

  return {
    id: Number(r.Id),
    user_id: Number(r.UserId),
    employee_name: r.EmployeeName || null,
    ps_number: r.PSNumber || null,
    department_name: r.DepartmentName || '-',
    manager_user_id: Number(r.ManagerUserId),
    attendance_date: attendanceDate,
    regularization_type:
      !r.RegularizationType || r.RegularizationType === 'Missed Punch'
        ? 'Missed Report'
        : r.RegularizationType,
    project_id: r.ProjectId ? Number(r.ProjectId) : null,
    project_name: r.ProjectName || '-',
    project_code: r.ProjectCode || '',
    project_status: r.ProjectStatus || '-',
    task_ids: safeParseJsonArray(r.TaskIdsJson),
    task_titles: r.TaskTitles || '-',
    work_description: r.WorkDescription || r.Remarks || '-',
    remarks: r.Remarks || '',
    submitted_at: r.SubmittedAt || r.CreatedAt || null,
    status,
    attendance_status: attendanceStatus,
    manager_remarks: r.ManagerRemarks || '',
    reviewed_by: r.ReviewedBy ? Number(r.ReviewedBy) : null,
    reviewed_at: r.ReviewedAt || null,
    created_at: r.CreatedAt || null,
  };
}

async function resolveManagerId(userId) {
  const [[emp]] = await getPool().query(
    'SELECT ReportingManagerId, ReportingManager FROM users WHERE Id = ? AND IsDeleted = 0',
    [Number(userId)]
  );
  if (!emp) return null;
  if (emp.ReportingManagerId) return Number(emp.ReportingManagerId);
  if (emp.ReportingManager && String(emp.ReportingManager).trim()) {
    const [matches] = await getPool().query(
      'SELECT Id FROM users WHERE IsDeleted = 0 AND Id <> ? AND LOWER(TRIM(EmployeeName)) = LOWER(TRIM(?)) LIMIT 2',
      [Number(userId), emp.ReportingManager]
    );
    if (matches.length === 1) return Number(matches[0].Id);
  }
  return null;
}

async function getEmployeeAssignedProjects(userId) {
  const uid = Number(userId);
  const [rows] = await getPool().query(
    `SELECT DISTINCT p.Id AS id, p.ProjectName AS project_name, p.ProjectCode AS project_code
     FROM (
       SELECT ProjectId AS pid FROM user_projects WHERE UserId = ?
       UNION
       SELECT ProjectId AS pid FROM users WHERE Id = ? AND ProjectId IS NOT NULL
     ) src
     INNER JOIN projects p ON p.Id = src.pid AND p.IsDeleted = 0
     ORDER BY p.ProjectName ASC`,
    [uid, uid]
  );
  return rows.map((r) => ({
    id: Number(r.id),
    project_name: r.project_name,
    project_code: r.project_code || '',
  }));
}

// GET /api/regularizations/options — dynamic assigned projects & tasks for logged-in employee
router.get('/options', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const uid = Number(req.user.id);
    const assignedProjects = await getEmployeeAssignedProjects(uid);
    const [assignedTasks] = await getPool().query(
      `SELECT t.id AS task_id, t.title, t.due_date, t.priority, a.status AS assignment_status,
              g.group_name
       FROM chat_task_assignments a
       INNER JOIN chat_tasks t ON t.id = a.task_id
       LEFT JOIN chat_groups g ON g.id = t.group_id
       WHERE a.assignee_user_id = ?
       ORDER BY t.due_date IS NULL ASC, t.due_date ASC, t.created_at DESC`,
      [uid]
    );
    res.json({
      projects: assignedProjects,
      tasks: assignedTasks,
      today: formatTodayLocal(),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Check date eligibility for Missed Report regularization
router.get('/lookup-date', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const uid = Number(req.user.id);
    const dateStr = String(req.query.date || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return res.status(400).json({ error: 'Valid YYYY-MM-DD date is required.' });
    }
    const todayStr = formatTodayLocal();
    if (dateStr > todayStr) {
      return res.json({ attendance_date: dateStr, eligible: false, reason: 'Future dates are not allowed.' });
    }

    const [y, m, d] = dateStr.split('-').map(Number);
    const weeklyOff = getWeeklyOffInfo(y, m, d);
    if (weeklyOff.isWeeklyOff) {
      return res.json({ attendance_date: dateStr, eligible: false, status: 'WOFF', reason: `${weeklyOff.reason || 'Weekly Off'} (WOFF)` });
    }

    const [[hol]] = await getPool().query('SELECT HolidayName FROM holidays WHERE HolidayDate = ? LIMIT 1', [dateStr]);
    if (hol) {
      return res.json({ attendance_date: dateStr, eligible: false, status: 'Holiday', reason: `Official Holiday: ${hol.HolidayName}` });
    }

    const [[lv]] = await getPool().query(
      `SELECT LeaveType FROM leave_requests WHERE UserId = ? AND Status = 'Approved' AND StartDate <= ? AND EndDate >= ? LIMIT 1`,
      [uid, dateStr, dateStr]
    );
    if (lv) {
      return res.json({ attendance_date: dateStr, eligible: false, status: 'On Leave', reason: `Approved Leave (${lv.LeaveType})` });
    }

    const [[dpr]] = await getPool().query(
      'SELECT id FROM daily_progress_reports WHERE user_id = ? AND report_date = ? LIMIT 1',
      [uid, dateStr]
    );
    if (dpr) {
      return res.json({ attendance_date: dateStr, eligible: false, status: 'Present', reason: 'A valid DPR is already submitted for this date.' });
    }

    res.json({ attendance_date: dateStr, eligible: true, status: 'Absent', reason: null });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Logged-in employee's own Missed Report regularization history (latest first)
router.get('/my', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const [rows] = await getPool().query(
      `SELECT ar.*, u.EmployeeName, u.PSNumber,
              d.DepartmentName,
              p.ProjectName, p.ProjectCode,
              a.AttendanceStatus AS LiveAttendanceStatus
       FROM attendance_regularizations ar
       INNER JOIN users u ON u.Id = ar.UserId
       LEFT JOIN departments d ON d.Id = u.DepartmentId
       LEFT JOIN projects p ON p.Id = ar.ProjectId
       LEFT JOIN attendance a ON a.UserId = ar.UserId AND a.AttendanceDate = ar.AttendanceDate
       WHERE ar.UserId = ?
       ORDER BY ar.CreatedAt DESC, ar.Id DESC`,
      [Number(req.user.id)]
    );
    const mpDates = rows
      .filter((r) => r.Status === 'Approved')
      .map((r) => toDateStr(r.AttendanceDate));
    res.json({
      regularizations: rows.map(mapRegRow),
      mp_dates: [...new Set(mpDates)],
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Submit a DPR-based Missed Report regularization request
router.post('/', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const body = req.body || {};
    const dateStr = String(body.attendance_date || '').slice(0, 10);
    const workDescription = String(body.work_description ?? body.remarks ?? '').trim();
    const requestedProjectId = body.project_id ? Number(body.project_id) : null;
    const rawTaskIds = Array.isArray(body.task_ids)
      ? body.task_ids
      : body.task_id
        ? [body.task_id]
        : [];
    const requestedTaskIds = [...new Set(rawTaskIds.map(Number).filter((n) => Number.isInteger(n) && n > 0))];

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return res.status(400).json({ error: 'Please select a valid missed reporting date.' });
    }
    if (dateStr > formatTodayLocal()) {
      return res.status(400).json({ error: 'Future dates are not allowed for Missed Report regularization.' });
    }
    if (workDescription.length < 5) {
      return res.status(400).json({ error: 'Please enter a meaningful work description (at least 5 characters).' });
    }

    const [y, m, d] = dateStr.split('-').map(Number);
    const weeklyOff = getWeeklyOffInfo(y, m, d);
    if (weeklyOff.isWeeklyOff) {
      return res.status(400).json({ error: 'Selected date is a Weekly Off (WOFF). Regularization is not needed.' });
    }
    const [[hol]] = await getPool().query('SELECT HolidayName FROM holidays WHERE HolidayDate = ? LIMIT 1', [dateStr]);
    if (hol) {
      return res.status(400).json({ error: `Selected date is an official Holiday (${hol.HolidayName}).` });
    }
    const [[lv]] = await getPool().query(
      `SELECT LeaveType FROM leave_requests WHERE UserId = ? AND Status = 'Approved' AND StartDate <= ? AND EndDate >= ? LIMIT 1`,
      [userId, dateStr, dateStr]
    );
    if (lv) {
      return res.status(400).json({ error: `You have an Approved Leave (${lv.LeaveType}) on this date.` });
    }

    const [[existingDpr]] = await getPool().query(
      'SELECT id FROM daily_progress_reports WHERE user_id = ? AND report_date = ? LIMIT 1',
      [userId, dateStr]
    );
    if (existingDpr) {
      return res.status(409).json({ error: 'A valid DPR is already submitted for this date.' });
    }

    const managerId = await resolveManagerId(userId);
    if (!managerId) {
      return res.status(400).json({
        error: 'No reporting manager is assigned to your account. Contact your administrator.',
      });
    }

    // Prevent duplicate Pending or Approved request for same employee and date
    const [dupRows] = await getPool().query(
      `SELECT Id, Status FROM attendance_regularizations
       WHERE UserId = ? AND AttendanceDate = ? AND Status IN ('Pending', 'Approved') LIMIT 1`,
      [userId, dateStr]
    );
    if (dupRows.length > 0) {
      return res.status(409).json({
        error: `A ${dupRows[0].Status.toLowerCase()} Missed Report request already exists for this date.`,
      });
    }

    // Validate project belongs to employee's assigned projects
    const assignedProjects = await getEmployeeAssignedProjects(userId);
    if (assignedProjects.length > 0) {
      if (!requestedProjectId || !assignedProjects.some((p) => p.id === requestedProjectId)) {
        return res.status(400).json({ error: 'Please select a valid project assigned to your account.' });
      }
    }

    // Validate tasks strictly belong to THIS employee
    let validTaskIds = [];
    let taskTitles = '';
    if (requestedTaskIds.length > 0) {
      const [tRows] = await getPool().query(
        `SELECT t.id, t.title
         FROM chat_task_assignments a
         INNER JOIN chat_tasks t ON t.id = a.task_id
         WHERE a.assignee_user_id = ? AND a.task_id IN (?)
         ORDER BY t.title ASC`,
        [userId, requestedTaskIds]
      );
      validTaskIds = tRows.map((r) => Number(r.id));
      taskTitles = tRows.map((r) => r.title).join(', ');
    }

    const [insertRes] = await getPool().query(
      `INSERT INTO attendance_regularizations (
         UserId, ManagerUserId, AttendanceDate, RegularizationType,
         ProjectId, TaskIdsJson, TaskTitles, WorkDescription, Remarks,
         SubmittedAt, Status
       ) VALUES (?, ?, ?, 'Missed Report', ?, ?, ?, ?, ?, NOW(), 'Pending')`,
      [
        userId,
        managerId,
        dateStr,
        requestedProjectId,
        JSON.stringify(validTaskIds),
        taskTitles || null,
        workDescription.slice(0, 2000),
        workDescription.slice(0, 1000),
      ]
    );

    const [[created]] = await getPool().query(
      `SELECT ar.*, u.EmployeeName, u.PSNumber, d.DepartmentName, p.ProjectName, p.ProjectCode
       FROM attendance_regularizations ar
       INNER JOIN users u ON u.Id = ar.UserId
       LEFT JOIN departments d ON d.Id = u.DepartmentId
       LEFT JOIN projects p ON p.Id = ar.ProjectId
       WHERE ar.Id = ?`,
      [insertRes.insertId]
    );

    // Real-time notify Admin & Employee
    emitAppSync({ scope: 'regularizations', userIds: [userId, managerId] });
    emitToUser(managerId, 'comm:notification', {
      id: `reg-new-${insertRes.insertId}`,
      kind: 'regularization',
      title: `Missed Report Request: ${req.user.full_name || req.user.employee_name}`,
      body: `Date: ${dateStr} · ${created?.ProjectName || 'No Project'}`,
      requestId: Number(insertRes.insertId),
      employeeId: userId,
      reportDate: dateStr,
    });

    res.status(201).json({
      regularization: mapRegRow(created),
      message: 'Missed Report request submitted for Admin approval.',
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin view: ONLY requests assigned to THIS Admin/Manager
router.get('/admin', requireAuth, requirePasswordChanged, requireRole('ADMIN'), async (req, res) => {
  try {
    const managerId = Number(req.user.id);
    const [rows] = await getPool().query(
      `SELECT ar.*, u.EmployeeName, u.PSNumber,
              d.DepartmentName,
              p.ProjectName, p.ProjectCode,
              a.AttendanceStatus AS LiveAttendanceStatus
       FROM attendance_regularizations ar
       INNER JOIN users u ON u.Id = ar.UserId
       LEFT JOIN departments d ON d.Id = u.DepartmentId
       LEFT JOIN projects p ON p.Id = ar.ProjectId
       LEFT JOIN attendance a ON a.UserId = ar.UserId AND a.AttendanceDate = ar.AttendanceDate
       WHERE ar.ManagerUserId = ?
       ORDER BY FIELD(ar.Status, 'Pending', 'Approved', 'Rejected'), ar.CreatedAt DESC, ar.Id DESC`,
      [managerId]
    );
    const mpKeys = rows
      .filter((r) => r.Status === 'Approved')
      .map((r) => `${r.UserId}:${toDateStr(r.AttendanceDate)}`);
    res.json({
      regularizations: rows.map(mapRegRow),
      mp_keys: [...new Set(mpKeys)],
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin Approve / Reject Missed Report request
router.patch('/:id/review', requireAuth, requirePasswordChanged, requireRole('ADMIN'), async (req, res) => {
  try {
    const regId = Number(req.params.id);
    const managerId = Number(req.user.id);
    const { status, manager_remarks } = req.body || {};
    if (!['Approved', 'Rejected'].includes(status)) {
      return res.status(400).json({ error: 'Status must be Approved or Rejected.' });
    }

    const [[reg]] = await getPool().query(
      'SELECT * FROM attendance_regularizations WHERE Id = ?',
      [regId]
    );
    if (!reg) return res.status(404).json({ error: 'Missed Report request not found.' });
    if (Number(reg.ManagerUserId) !== managerId) {
      return res.status(403).json({
        error: 'Forbidden: you can only review requests from your assigned employees.',
      });
    }
    if (reg.Status !== 'Pending') {
      return res.status(400).json({ error: 'This request has already been processed.' });
    }

    const reportDate = toDateStr(reg.AttendanceDate);
    const actualSubmittedAt = reg.SubmittedAt || reg.CreatedAt || new Date();
    const taskIds = safeParseJsonArray(reg.TaskIdsJson).map(Number).filter((n) => Number.isInteger(n) && n > 0);
    const workDesc = reg.WorkDescription || reg.Remarks || '';

    await withTransaction(async (conn) => {
      if (status === 'Approved') {
        const [[existingAtt]] = await conn.query(
          'SELECT Id FROM attendance WHERE UserId = ? AND AttendanceDate = ? LIMIT 1',
          [reg.UserId, reportDate]
        );
        let attendanceId = existingAtt?.Id || null;
        if (attendanceId) {
          await conn.query(
            `UPDATE attendance
             SET AttendanceStatus = 'Present', ProjectId = COALESCE(?, ProjectId), Remarks = 'Missed Report Approved'
             WHERE Id = ?`,
            [reg.ProjectId || null, attendanceId]
          );
        } else {
          const [attIns] = await conn.query(
            `INSERT INTO attendance (UserId, ProjectId, AttendanceDate, AttendanceStatus, Remarks)
             VALUES (?, ?, ?, 'Present', 'Missed Report Approved')`,
            [reg.UserId, reg.ProjectId || null, reportDate]
          );
          attendanceId = attIns.insertId;
        }

        // Create or validate DPR record for the missed date preserving the actual late submission timestamp
        const [[existingDpr]] = await conn.query(
          'SELECT id FROM daily_progress_reports WHERE user_id = ? AND report_date = ? LIMIT 1',
          [reg.UserId, reportDate]
        );
        let dprId = existingDpr?.id || null;
        if (!dprId) {
          const [dprIns] = await conn.query(
            `INSERT INTO daily_progress_reports (user_id, report_date, project_id, work_description, project_status, submitted_at, attendance_id)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [reg.UserId, reportDate, reg.ProjectId || null, workDesc, reg.ProjectStatus || 'In Progress', actualSubmittedAt, attendanceId]
          );
          dprId = dprIns.insertId;
        }

        for (const tid of taskIds) {
          await conn.query(
            'INSERT IGNORE INTO daily_progress_report_tasks (dpr_id, task_id) VALUES (?, ?)',
            [dprId, tid]
          );
        }
      }

      await conn.query(
        `UPDATE attendance_regularizations
         SET Status = ?, ManagerRemarks = ?, ReviewedBy = ?, ReviewedAt = NOW()
         WHERE Id = ?`,
        [status, manager_remarks ? String(manager_remarks).trim().slice(0, 500) : null, managerId, regId]
      );
    });

    await recordAuditLog({
      actorUserId: managerId,
      actorName: req.user.full_name || req.user.employee_name || 'Admin',
      category: 'ATTENDANCE_CORRECTION',
      actionType: status === 'Approved' ? 'APPROVE_MISSED_REPORT' : 'REJECT_MISSED_REPORT',
      targetType: 'attendance_regularizations',
      targetId: String(regId),
      summary: `${status} Missed Report regularization for user #${reg.UserId} on ${reportDate}.`,
    });

    // Live sync both Admin and Employee across dashboards, calendars, DPR history & regularization views
    emitAppSync({ scope: 'regularizations', userIds: [Number(reg.UserId), managerId] });
    emitAppSync({ scope: 'dpr', userIds: [Number(reg.UserId), managerId] });
    emitAppSync({ scope: 'attendance', userIds: [Number(reg.UserId), managerId] });
    emitToUser(Number(reg.UserId), 'comm:notification', {
      id: `reg-dec-${regId}-${status}`,
      kind: 'regularization_decision',
      title: `Missed Report ${status}`,
      body: `Your Missed Report request for ${reportDate} was ${status.toLowerCase()}.`,
      requestId: regId,
      status,
      reportDate,
    });

    const [[updated]] = await getPool().query(
      `SELECT ar.*, u.EmployeeName, u.PSNumber, d.DepartmentName, p.ProjectName, p.ProjectCode,
              a.AttendanceStatus AS LiveAttendanceStatus
       FROM attendance_regularizations ar
       INNER JOIN users u ON u.Id = ar.UserId
       LEFT JOIN departments d ON d.Id = u.DepartmentId
       LEFT JOIN projects p ON p.Id = ar.ProjectId
       LEFT JOIN attendance a ON a.UserId = ar.UserId AND a.AttendanceDate = ar.AttendanceDate
       WHERE ar.Id = ?`,
      [regId]
    );
    res.json({ regularization: mapRegRow(updated), message: `Missed Report request ${status.toLowerCase()} successfully.` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
