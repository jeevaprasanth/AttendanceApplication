import express from 'express';
import { getPool } from '../config/db.js';
import { store } from '../db/dataStore.js';
import { requireAuth, requirePasswordChanged, requireRole } from '../middleware/auth.js';
import { sanitizeUser } from '../services/authService.js';

const router = express.Router();

async function getAssignedUserIdsForManager(managerId, managerName) {
  const [rows] = await getPool().query(
    `SELECT Id FROM users
     WHERE IsDeleted = 0
       AND Id <> ?
       AND (
         ReportingManagerId = ?
         OR (ReportingManagerId IS NULL AND ReportingManager IS NOT NULL AND LOWER(TRIM(ReportingManager)) = LOWER(TRIM(?)))
       )`,
    [Number(managerId), Number(managerId), String(managerName || '')]
  );
  return new Set(rows.map((r) => Number(r.Id)));
}

router.get('/', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const isAdmin = req.user.role_name === 'ADMIN';
    let leaves = await store.getLeaveRequests({
      userId: isAdmin ? req.query.userId || undefined : req.user.id,
      status: req.query.status || undefined,
    });

    let balances = [];
    if (isAdmin) {
      const assignedIds = await getAssignedUserIdsForManager(
        req.user.id,
        req.user.full_name || req.user.employee_name
      );
      // Strict manager-based isolation: show ONLY this manager's assigned team requests & balances
      leaves = leaves.filter((l) => assignedIds.has(Number(l.user_id)));
      const users = await store.getUsers();
      balances = users
        .filter((u) => u.role_name === 'USER' && assignedIds.has(Number(u.id)))
        .map(sanitizeUser);
    }

    res.json({
      leaves,
      myBalance: {
        casual: req.user.leave_balance_casual,
        sick: req.user.leave_balance_sick,
        earned: req.user.leave_balance_earned,
        paid: Number(req.user.monthly_leave_entitlement ?? 2),
      },
      balances,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const { leave_type, start_date, end_date, reason, allocations } = req.body || {};
    const validTypes = [
      'Casual Leave',
      'Sick Leave',
      'Optional Leave',
      'Paid Leave',
      'LOP - Loss of Pay',
      'Unpaid Leave',
    ];
    if (!validTypes.includes(leave_type) || !start_date || !end_date || !reason) {
      return res.status(400).json({ error: 'Valid leave type, start date, end date, and reason are required.' });
    }
    const s = new Date(`${start_date}T00:00:00`);
    const e = new Date(`${end_date}T00:00:00`);
    if (e < s) {
      return res.status(400).json({ error: 'End date cannot be earlier than start date.' });
    }
    const days_count = Math.round((e - s) / 86400000) + 1;

    // Optional multi-type leave allocation validation
    let cleanAllocations = [];
    if (Array.isArray(allocations) && allocations.length > 0) {
      let sum = 0;
      for (const a of allocations) {
        const lt = String(a?.leave_type || '').trim();
        const d = Number(a?.days || 0);
        if (!validTypes.includes(lt) || d <= 0) {
          return res.status(400).json({ error: 'Invalid leave type allocation provided.' });
        }
        sum += d;
        cleanAllocations.push({ leave_type: lt, days: d });
      }
      if (Math.abs(sum - days_count) > 0.01) {
        return res.status(400).json({
          error: `Allocated leave days (${sum}) must equal total requested days (${days_count}).`,
        });
      }
    } else {
      cleanAllocations = [{ leave_type, days: days_count }];
    }

    // Resolve the employee's assigned reporting manager ID for strict routing
    const [[empRow]] = await getPool().query(
      'SELECT ReportingManagerId, ReportingManager FROM users WHERE Id = ? AND IsDeleted = 0',
      [Number(req.user.id)]
    );
    let assignedManagerId = empRow?.ReportingManagerId ? Number(empRow.ReportingManagerId) : null;
    if (!assignedManagerId && empRow?.ReportingManager) {
      const [matches] = await getPool().query(
        'SELECT Id FROM users WHERE IsDeleted = 0 AND Id <> ? AND LOWER(TRIM(EmployeeName)) = LOWER(TRIM(?)) LIMIT 2',
        [Number(req.user.id), empRow.ReportingManager]
      );
      if (matches.length === 1) {
        assignedManagerId = Number(matches[0].Id);
      }
    }
    if (!assignedManagerId) {
      return res.status(400).json({
        error: 'No reporting manager is assigned to your account. Please ask your administrator to assign your reporting manager before submitting a leave request.',
      });
    }

    const created = await store.createLeaveRequest({
      user_id: req.user.id,
      leave_type,
      start_date,
      end_date,
      days_count,
      reason,
    });

    if (created?.id) {
      await getPool().query(
        'UPDATE leave_requests SET ManagerUserId = ? WHERE Id = ?',
        [assignedManagerId, Number(created.id)]
      );
      for (const alloc of cleanAllocations) {
        await getPool().query(
          'INSERT INTO leave_type_allocations (LeaveRequestId, LeaveType, AllocatedDays) VALUES (?, ?, ?)',
          [Number(created.id), alloc.leave_type, Number(alloc.days)]
        );
      }
    }

    res.status(201).json({
      leave: { ...created, manager_user_id: assignedManagerId, allocations: cleanAllocations },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/:id/review', requireAuth, requirePasswordChanged, requireRole('ADMIN'), async (req, res) => {
  try {
    const { status, review_comment } = req.body || {};
    if (!['Approved', 'Rejected'].includes(status)) {
      return res.status(400).json({ error: 'Status must be Approved or Rejected.' });
    }

    // Strict backend authorization: verify this leave request belongs to the logged-in manager
    const [[lvRow]] = await getPool().query(
      'SELECT Id, UserId, ManagerUserId FROM leave_requests WHERE Id = ?',
      [Number(req.params.id)]
    );
    if (!lvRow) return res.status(404).json({ error: 'Leave request not found' });

    const assignedIds = await getAssignedUserIdsForManager(
      req.user.id,
      req.user.full_name || req.user.employee_name
    );
    const isOwner =
      Number(lvRow.ManagerUserId) === Number(req.user.id) ||
      assignedIds.has(Number(lvRow.UserId));
    if (!isOwner) {
      return res.status(403).json({
        error: 'Forbidden: you can only review leave requests from your assigned employees.',
      });
    }

    const updated = await store.reviewLeaveRequest(req.params.id, {
      status,
      reviewed_by: req.user.id,
      review_comment,
    });
    if (!updated) return res.status(404).json({ error: 'Leave request not found' });

    res.json({ leave: updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/balances/:userId', requireAuth, requirePasswordChanged, requireRole('ADMIN'), async (req, res) => {
  try {
    const {
      leave_balance_casual,
      leave_balance_sick,
      leave_balance_earned,
      monthly_leave_entitlement,
      carry_forward_leave,
    } = req.body || {};
    const updates = {
      leave_balance_casual: Number(leave_balance_casual),
      leave_balance_sick: Number(leave_balance_sick),
      leave_balance_earned: Number(leave_balance_earned),
    };
    if (monthly_leave_entitlement !== undefined) {
      updates.monthly_leave_entitlement = Number(monthly_leave_entitlement);
    }
    if (carry_forward_leave !== undefined) {
      updates.carry_forward_leave = Boolean(carry_forward_leave);
    }
    const updated = await store.updateUser(req.params.userId, updates);
    if (!updated) return res.status(404).json({ error: 'User not found' });

    res.json({ user: sanitizeUser(updated) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
