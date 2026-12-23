import express from 'express';
import { getPool, withTransaction } from '../config/db.js';
import { requireAuth, requirePasswordChanged, requireRole } from '../middleware/auth.js';
import { recordAuditLog } from './settingsRoutes.js';

const router = express.Router();

function timeToMinutes(t) {
  if (!t) return null;
  const parts = String(t).trim().split(':');
  const h = Number(parts[0]);
  const m = Number(parts[1] || 0);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

function normalizeTime(t) {
  if (!t) return null;
  const clean = String(t).trim();
  const match = clean.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return null;
  const h = String(Number(match[1])).padStart(2, '0');
  const m = match[2];
  const s = match[3] || '00';
  if (Number(h) > 23 || Number(m) > 59 || Number(s) > 59) return null;
  return `${h}:${m}:${s}`;
}

function formatTodayLocal() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function calcWorkingHours(inTime, outTime) {
  const inMin = timeToMinutes(inTime);
  const outMin = timeToMinutes(outTime);
  if (inMin === null || outMin === null) return 0;
  let diff = outMin - inMin;
  if (diff < 0) diff += 24 * 60; // overnight shift support
  return Number((diff / 60).toFixed(2));
}

function mapRegRow(r) {
  return {
    id: Number(r.Id),
    user_id: Number(r.UserId),
    employee_name: r.EmployeeName || null,
    ps_number: r.PSNumber || null,
    manager_user_id: Number(r.ManagerUserId),
    attendance_date: String(r.AttendanceDate || '').slice(0, 10),
    regularization_type: r.RegularizationType || 'Missed Punch',
    original_punch_in: r.OriginalPunchIn ? String(r.OriginalPunchIn).slice(0, 8) : null,
    original_punch_out: r.OriginalPunchOut ? String(r.OriginalPunchOut).slice(0, 8) : null,
    requested_punch_in: r.RequestedPunchIn ? String(r.RequestedPunchIn).slice(0, 8) : null,
    requested_punch_out: r.RequestedPunchOut ? String(r.RequestedPunchOut).slice(0, 8) : null,
    total_working_hours: Number(r.TotalWorkingHours || 0),
    remarks: r.Remarks || '',
    status: r.Status || 'Pending',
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

// Look up existing punches for a past date (no future dates)
router.get('/lookup-date', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const dateStr = String(req.query.date || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return res.status(400).json({ error: 'Valid YYYY-MM-DD date is required.' });
    }
    if (dateStr > formatTodayLocal()) {
      return res.status(400).json({ error: 'Future dates are not allowed for regularization.' });
    }
    const [[att]] = await getPool().query(
      `SELECT PunchInTime, PunchOutTime, TotalWorkingHours, AttendanceStatus
       FROM attendance WHERE UserId = ? AND AttendanceDate = ?`,
      [Number(req.user.id), dateStr]
    );
    res.json({
      attendance_date: dateStr,
      punch_in_time: att?.PunchInTime ? String(att.PunchInTime).slice(0, 5) : null,
      punch_out_time: att?.PunchOutTime ? String(att.PunchOutTime).slice(0, 5) : null,
      total_working_hours: att ? Number(att.TotalWorkingHours || 0) : 0,
      attendance_status: att?.AttendanceStatus || null,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Logged-in user's own regularization history + approved MP dates
router.get('/my', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const [rows] = await getPool().query(
      `SELECT ar.*, u.EmployeeName, u.PSNumber
       FROM attendance_regularizations ar
       INNER JOIN users u ON u.Id = ar.UserId
       WHERE ar.UserId = ?
       ORDER BY ar.CreatedAt DESC, ar.Id DESC`,
      [Number(req.user.id)]
    );
    const mpDates = rows
      .filter((r) => r.Status === 'Approved')
      .map((r) => String(r.AttendanceDate).slice(0, 10));
    res.json({
      regularizations: rows.map(mapRegRow),
      mp_dates: [...new Set(mpDates)],
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Submit a Missed Punch regularization request (routed ONLY to assigned manager)
router.post('/', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const body = req.body || {};
    const dateStr = String(body.attendance_date || '').slice(0, 10);
    const regType = String(body.regularization_type || 'Missed Punch').trim();
    const remarks = String(body.remarks || '').trim();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return res.status(400).json({ error: 'Please select a valid attendance date.' });
    }
    if (dateStr > formatTodayLocal()) {
      return res.status(400).json({ error: 'Future dates are not allowed for regularization.' });
    }
    if (!remarks) {
      return res.status(400).json({ error: 'Remarks are required explaining the missed punch.' });
    }

    const managerId = await resolveManagerId(userId);
    if (!managerId) {
      return res.status(400).json({
        error: 'No reporting manager is assigned to your account. Contact your administrator before submitting a regularization request.',
      });
    }

    // Prevent duplicate Pending requests for the same date
    const [pendingRows] = await getPool().query(
      `SELECT Id FROM attendance_regularizations
       WHERE UserId = ? AND AttendanceDate = ? AND Status = 'Pending' LIMIT 1`,
      [userId, dateStr]
    );
    if (pendingRows.length > 0) {
      return res.status(409).json({
        error: 'You already have a pending regularization request for this date.',
      });
    }

    const [[existing]] = await getPool().query(
      'SELECT PunchInTime, PunchOutTime FROM attendance WHERE UserId = ? AND AttendanceDate = ?',
      [userId, dateStr]
    );
    const origIn = existing?.PunchInTime ? String(existing.PunchInTime).slice(0, 8) : null;
    const origOut = existing?.PunchOutTime ? String(existing.PunchOutTime).slice(0, 8) : null;

    if (origIn && origOut) {
      return res.status(400).json({
        error: 'Both Punch In and Punch Out are already recorded for this date.',
      });
    }

    // Preserve existing genuine timestamps; allow editing only missing punch(es)
    const reqIn = origIn ? origIn : normalizeTime(body.requested_punch_in);
    const reqOut = origOut ? origOut : normalizeTime(body.requested_punch_out);

    if (!reqIn || !reqOut) {
      return res.status(400).json({
        error: 'Please enter valid Punch In and Punch Out times for the missing punch(es).',
      });
    }

    const totalHours = calcWorkingHours(reqIn, reqOut);
    if (totalHours <= 0) {
      return res.status(400).json({ error: 'Total working hours must be greater than zero.' });
    }

    const [insertRes] = await getPool().query(
      `INSERT INTO attendance_regularizations (
         UserId, ManagerUserId, AttendanceDate, RegularizationType,
         OriginalPunchIn, OriginalPunchOut, RequestedPunchIn, RequestedPunchOut,
         TotalWorkingHours, Remarks, Status
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')`,
      [
        userId,
        managerId,
        dateStr,
        regType.slice(0, 40),
        origIn,
        origOut,
        reqIn,
        reqOut,
        totalHours,
        remarks.slice(0, 1000),
      ]
    );

    const [[created]] = await getPool().query(
      `SELECT ar.*, u.EmployeeName, u.PSNumber
       FROM attendance_regularizations ar
       INNER JOIN users u ON u.Id = ar.UserId
       WHERE ar.Id = ?`,
      [insertRes.insertId]
    );

    res.status(201).json({
      regularization: mapRegRow(created),
      message: 'Missed Punch regularization request submitted to your reporting manager.',
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin view: STRICT manager-based isolation (ONLY requests assigned to THIS Admin)
router.get('/admin', requireAuth, requirePasswordChanged, requireRole('ADMIN'), async (req, res) => {
  try {
    const managerId = Number(req.user.id);
    const [rows] = await getPool().query(
      `SELECT ar.*, u.EmployeeName, u.PSNumber
       FROM attendance_regularizations ar
       INNER JOIN users u ON u.Id = ar.UserId
       WHERE ar.ManagerUserId = ?
       ORDER BY FIELD(ar.Status, 'Pending', 'Approved', 'Rejected'), ar.CreatedAt DESC`,
      [managerId]
    );
    const mpKeys = rows
      .filter((r) => r.Status === 'Approved')
      .map((r) => `${r.UserId}:${String(r.AttendanceDate).slice(0, 10)}`);
    res.json({
      regularizations: rows.map(mapRegRow),
      mp_keys: [...new Set(mpKeys)],
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin Approve / Reject (transactional attendance update on approval)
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
    if (!reg) return res.status(404).json({ error: 'Regularization request not found.' });
    if (Number(reg.ManagerUserId) !== managerId) {
      return res.status(403).json({
        error: 'Forbidden: you can only review regularization requests from your assigned employees.',
      });
    }
    if (reg.Status !== 'Pending') {
      return res.status(400).json({ error: 'This regularization request has already been processed.' });
    }

    await withTransaction(async (conn) => {
      if (status === 'Approved') {
        const [[existing]] = await conn.query(
          'SELECT Id, PunchInTime, PunchOutTime, ProjectId FROM attendance WHERE UserId = ? AND AttendanceDate = ?',
          [reg.UserId, reg.AttendanceDate]
        );
        const [[emp]] = await conn.query(
          'SELECT ProjectId FROM users WHERE Id = ?',
          [reg.UserId]
        );
        const finalIn = existing?.PunchInTime || reg.RequestedPunchIn;
        const finalOut = existing?.PunchOutTime || reg.RequestedPunchOut;
        const finalHours = calcWorkingHours(finalIn, finalOut);
        const finalProjectId = existing?.ProjectId || emp?.ProjectId || null;

        if (existing) {
          await conn.query(
            `UPDATE attendance
             SET PunchInTime = ?, PunchOutTime = ?, TotalWorkingHours = ?,
                 AttendanceStatus = 'Present', ProjectId = COALESCE(ProjectId, ?)
             WHERE Id = ?`,
            [finalIn, finalOut, finalHours, finalProjectId, existing.Id]
          );
        } else {
          await conn.query(
            `INSERT INTO attendance
             (UserId, ProjectId, AttendanceDate, PunchInTime, PunchOutTime, TotalWorkingHours, AttendanceStatus)
             VALUES (?, ?, ?, ?, ?, ?, 'Present')`,
            [reg.UserId, finalProjectId, reg.AttendanceDate, finalIn, finalOut, finalHours]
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
      actionType: status === 'Approved' ? 'APPROVE_REGULARIZATION' : 'REJECT_REGULARIZATION',
      targetType: 'attendance_regularizations',
      targetId: String(regId),
      summary: `${status} Missed Punch regularization for user #${reg.UserId} on ${String(reg.AttendanceDate).slice(0, 10)}.`,
    });

    const [[updated]] = await getPool().query(
      `SELECT ar.*, u.EmployeeName, u.PSNumber
       FROM attendance_regularizations ar
       INNER JOIN users u ON u.Id = ar.UserId
       WHERE ar.Id = ?`,
      [regId]
    );
    res.json({ regularization: mapRegRow(updated), message: `Request ${status.toLowerCase()} successfully.` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
