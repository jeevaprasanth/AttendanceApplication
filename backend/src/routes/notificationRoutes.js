import express from 'express';
import { getPool } from '../config/db.js';
import { requireAuth, requirePasswordChanged } from '../middleware/auth.js';

const router = express.Router();

router.use(requireAuth, requirePasswordChanged);

/**
 * GET /api/notifications/summary
 * Centralized, backend-verified unread/actionable badge counts per sidebar module
 * for the currently authenticated user. Never leaks other users' counts.
 */
router.get('/summary', async (req, res, next) => {
  try {
    const uid = Number(req.user.id);
    const isAdmin = String(req.user?.role_name || '').trim().toUpperCase() === 'ADMIN';
    const pool = getPool();

    // 1. Communication: unread chat messages (excluding self & hidden/deleted)
    const [[msgRow]] = await pool.query(
      `SELECT COUNT(*) AS cnt
       FROM chat_messages m
       INNER JOIN chat_participants cp ON cp.conversation_id = m.conversation_id AND cp.user_id = ?
       INNER JOIN chat_conversations c ON c.id = m.conversation_id
       LEFT JOIN chat_message_hides h ON h.message_id = m.id AND h.user_id = ?
       WHERE c.conversation_type <> 'SELF'
         AND m.deleted_at IS NULL
         AND h.id IS NULL
         AND m.sender_id <> ?
         AND m.id > COALESCE(cp.last_read_message_id, 0)`,
      [uid, uid, uid]
    );

    // 1b. Communication: active/scheduled meeting invitations where user is participant (not organizer)
    const [[mtgRow]] = await pool.query(
      `SELECT COUNT(DISTINCT m.id) AS cnt
       FROM chat_meetings m
       INNER JOIN chat_meeting_participants mp ON mp.meeting_id = m.id
       WHERE mp.user_id = ?
         AND m.organizer_id <> ?
         AND m.status = 'ACTIVE'`,
      [uid, uid]
    );

    // 1c. Communication: incomplete assigned tasks for THIS user
    const [[taskRow]] = await pool.query(
      `SELECT COUNT(*) AS cnt
       FROM chat_task_assignments a
       INNER JOIN chat_tasks t ON t.id = a.task_id
       WHERE a.assignee_user_id = ?
         AND a.status <> 'Completed'`,
      [uid]
    );

    // Count ONLY genuine unread messages + active started meeting invitations
    // (Do NOT inflate the unread badge with every ongoing incomplete task!)
    const communicationCount =
      Number(msgRow?.cnt || 0) + Number(mtgRow?.cnt || 0);

    // 2. Leaves badge
    let leavesCount = 0;
    if (isAdmin) {
      const [[lvAdmin]] = await pool.query(
        `SELECT COUNT(*) AS cnt
         FROM leave_requests
         WHERE Status = 'Pending'
           AND (ManagerUserId = ? OR ManagerUserId IS NULL)`,
        [uid]
      );
      leavesCount = Number(lvAdmin?.cnt || 0);
    } else {
      // Employee: recently decided leave requests (last 3 days)
      const [[lvEmp]] = await pool.query(
        `SELECT COUNT(*) AS cnt
         FROM leave_requests
         WHERE UserId = ?
           AND Status IN ('Approved', 'Rejected')
           AND ApprovedDate IS NOT NULL
           AND ApprovedDate >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 3 DAY)`,
        [uid]
      );
      leavesCount = Number(lvEmp?.cnt || 0);
    }

    // 3. Attendance / DPR / Missed Report badge
    let attendanceCount = 0;
    if (isAdmin) {
      const [[regAdmin]] = await pool.query(
        `SELECT COUNT(*) AS cnt
         FROM attendance_regularizations
         WHERE Status = 'Pending'
           AND ManagerUserId = ?`,
        [uid]
      );
      attendanceCount = Number(regAdmin?.cnt || 0);
    } else {
      const [[regEmp]] = await pool.query(
        `SELECT COUNT(*) AS cnt
         FROM attendance_regularizations
         WHERE UserId = ?
           AND Status IN ('Approved', 'Rejected')
           AND ReviewedAt IS NOT NULL
           AND ReviewedAt >= DATE_SUB(NOW(), INTERVAL 3 DAY)`,
        [uid]
      );
      attendanceCount = Number(regEmp?.cnt || 0);
    }

    const total = communicationCount + leavesCount + attendanceCount;

    res.json({
      communication: communicationCount,
      unread_messages: Number(msgRow?.cnt || 0),
      active_meetings: Number(mtgRow?.cnt || 0),
      pending_tasks: Number(taskRow?.cnt || 0),
      leaves: leavesCount,
      attendance: attendanceCount,
      total,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
