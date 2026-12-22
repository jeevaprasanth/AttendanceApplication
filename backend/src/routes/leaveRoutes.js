import express from 'express';
import { store } from '../db/dataStore.js';
import { requireAuth, requirePasswordChanged, requireRole } from '../middleware/auth.js';
import { sanitizeUser } from '../services/authService.js';

const router = express.Router();

router.get('/', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const isAdmin = req.user.role_name === 'ADMIN';
    const leaves = await store.getLeaveRequests({
      userId: isAdmin ? req.query.userId || undefined : req.user.id,
      status: req.query.status || undefined,
    });

    let balances = [];
    if (isAdmin) {
      const users = await store.getUsers();
      balances = users.filter((u) => u.role_name === 'USER').map(sanitizeUser);
    }

    res.json({
      leaves,
      myBalance: {
        casual: req.user.leave_balance_casual,
        sick: req.user.leave_balance_sick,
        earned: req.user.leave_balance_earned,
      },
      balances,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const { leave_type, start_date, end_date, reason } = req.body || {};
    const validTypes = ['Casual Leave', 'Sick Leave', 'Optional Leave', 'Unpaid Leave'];
    if (!validTypes.includes(leave_type) || !start_date || !end_date || !reason) {
      return res.status(400).json({ error: 'Valid leave type, start date, end date, and reason are required.' });
    }
    const s = new Date(`${start_date}T00:00:00`);
    const e = new Date(`${end_date}T00:00:00`);
    if (e < s) {
      return res.status(400).json({ error: 'End date cannot be earlier than start date.' });
    }
    const days_count = Math.round((e - s) / 86400000) + 1;

    const created = await store.createLeaveRequest({
      user_id: req.user.id,
      leave_type,
      start_date,
      end_date,
      days_count,
      reason,
    });

    res.status(201).json({ leave: created });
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
