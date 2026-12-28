import express from 'express';
import { getPool, withTransaction } from '../config/db.js';
import { store } from '../db/dataStore.js';
import { requireAuth, requirePasswordChanged, requireRole } from '../middleware/auth.js';
import { sanitizeUser } from '../services/authService.js';
import { emitAppSync } from '../socket/communicationSocket.js';

const router = express.Router();

const LEAVE_COL_BY_TYPE = {
  'Casual Leave': 'CasualLeaveBalance',
  'Sick Leave': 'SickLeaveBalance',
  'Menstrual Leave': 'MenstrualLeaveBalance',
  'Optional Leave': 'OptionalLeaveBalance',
  'Paid Leave': 'MonthlyLeaveEntitlement',
  'Earned Leave': 'EarnedLeaveBalance',
};

const isUnlimitedType = (t) => t === 'LOP - Loss of Pay' || t === 'Unpaid Leave';

async function getPendingReservedByType(connOrPool, userId) {
  const [rows] = await connOrPool.query(
    `SELECT COALESCE(lta.LeaveType, lr.LeaveType) AS leave_type,
            SUM(COALESCE(lta.AllocatedDays, lr.TotalDays)) AS pending_days
     FROM leave_requests lr
     LEFT JOIN leave_type_allocations lta ON lta.LeaveRequestId = lr.Id
     WHERE lr.UserId = ? AND lr.Status = 'Pending'
     GROUP BY COALESCE(lta.LeaveType, lr.LeaveType)`,
    [Number(userId)]
  );
  const map = {
    'Casual Leave': 0,
    'Sick Leave': 0,
    'Menstrual Leave': 0,
    'Optional Leave': 0,
    'Paid Leave': 0,
    'Earned Leave': 0,
  };
  for (const r of rows) {
    if (map[r.leave_type] !== undefined) {
      map[r.leave_type] = Number(Number(r.pending_days || 0).toFixed(1));
    }
  }
  return map;
}

function buildBalanceBundle(userRow, pendingMap) {
  const stored = {
    casual: Number(userRow.CasualLeaveBalance ?? userRow.leave_balance_casual ?? 0),
    sick: Number(userRow.SickLeaveBalance ?? userRow.leave_balance_sick ?? 0),
    earned: Number(userRow.EarnedLeaveBalance ?? userRow.leave_balance_earned ?? 0),
    optional: Number(userRow.OptionalLeaveBalance ?? userRow.optional_leave_balance ?? 0),
    menstrual: Number(userRow.MenstrualLeaveBalance ?? userRow.menstrual_leave_balance ?? 0),
    paid: Number(userRow.MonthlyLeaveEntitlement ?? userRow.monthly_leave_entitlement ?? 2),
  };
  const pending = {
    casual: pendingMap['Casual Leave'] || 0,
    sick: pendingMap['Sick Leave'] || 0,
    earned: pendingMap['Earned Leave'] || 0,
    optional: pendingMap['Optional Leave'] || 0,
    menstrual: pendingMap['Menstrual Leave'] || 0,
    paid: pendingMap['Paid Leave'] || 0,
  };
  const available = {
    casual: Math.max(0, Number((stored.casual - pending.casual).toFixed(1))),
    sick: Math.max(0, Number((stored.sick - pending.sick).toFixed(1))),
    earned: Math.max(0, Number((stored.earned - pending.earned).toFixed(1))),
    optional: Math.max(0, Number((stored.optional - pending.optional).toFixed(1))),
    menstrual: Math.max(0, Number((stored.menstrual - pending.menstrual).toFixed(1))),
    paid: Math.max(0, Number((stored.paid - pending.paid).toFixed(1))),
  };
  return { stored, pending, available };
}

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

    const pendingMap = await getPendingReservedByType(getPool(), req.user.id);
    const bundle = buildBalanceBundle(req.user, pendingMap);

    res.json({
      leaves,
      myBalance: bundle.stored,
      myPendingReserved: bundle.pending,
      myAvailableBalance: bundle.available,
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
      'Menstrual Leave',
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

    // Validate available balance (stored - pending reservations) with row-level locking
    // LOP - Loss of Pay & Unpaid Leave are unlimited.
    const createdLeave = await withTransaction(async (conn) => {
      const [uRows] = await conn.query(
        `SELECT Id, ReportingManagerId, ReportingManager,
                CasualLeaveBalance, SickLeaveBalance, EarnedLeaveBalance,
                MenstrualLeaveBalance, OptionalLeaveBalance, MonthlyLeaveEntitlement
         FROM users WHERE Id = ? AND IsDeleted = 0 FOR UPDATE`,
        [Number(req.user.id)]
      );
      const empRow = uRows[0];
      if (!empRow) {
        throw Object.assign(new Error('Employee record not found.'), { statusCode: 404 });
      }

      let assignedManagerId = empRow.ReportingManagerId ? Number(empRow.ReportingManagerId) : null;
      if (!assignedManagerId && empRow.ReportingManager) {
        const [matches] = await conn.query(
          'SELECT Id FROM users WHERE IsDeleted = 0 AND Id <> ? AND LOWER(TRIM(EmployeeName)) = LOWER(TRIM(?)) LIMIT 2',
          [Number(req.user.id), empRow.ReportingManager]
        );
        if (matches.length === 1) {
          assignedManagerId = Number(matches[0].Id);
        }
      }
      if (!assignedManagerId) {
        throw Object.assign(
          new Error(
            'No reporting manager is assigned to your account. Please ask your administrator to assign your reporting manager before submitting a leave request.'
          ),
          { statusCode: 400 }
        );
      }

      const pendingMap = await getPendingReservedByType(conn, req.user.id);
      const requestedByType = new Map();
      for (const alloc of cleanAllocations) {
        if (isUnlimitedType(alloc.leave_type)) continue;
        requestedByType.set(
          alloc.leave_type,
          Number(((requestedByType.get(alloc.leave_type) || 0) + Number(alloc.days)).toFixed(1))
        );
      }

      for (const [lt, reqDays] of requestedByType.entries()) {
        const col = LEAVE_COL_BY_TYPE[lt];
        if (!col) continue;
        const storedBal = Number(empRow[col] ?? 0);
        const pendingBal = Number(pendingMap[lt] ?? 0);
        const availBal = Math.max(0, Number((storedBal - pendingBal).toFixed(1)));
        if (reqDays > availBal + 0.001) {
          throw Object.assign(
            new Error(
              `Insufficient ${lt} balance. Available: ${availBal} days. Requested: ${reqDays} days.`
            ),
            { statusCode: 400 }
          );
        }
      }

      const [ins] = await conn.query(
        `INSERT INTO leave_requests (UserId, ManagerUserId, LeaveType, StartDate, EndDate, TotalDays, Reason, Status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'Pending')`,
        [
          Number(req.user.id),
          assignedManagerId,
          leave_type,
          start_date,
          end_date,
          Number(days_count),
          reason,
        ]
      );
      const createdId = ins.insertId;

      for (const alloc of cleanAllocations) {
        await conn.query(
          'INSERT INTO leave_type_allocations (LeaveRequestId, LeaveType, AllocatedDays) VALUES (?, ?, ?)',
          [Number(createdId), alloc.leave_type, Number(alloc.days)]
        );
      }

      return { id: createdId, manager_user_id: assignedManagerId };
    });

    const allLeaves = await store.getLeaveRequests({ userId: req.user.id });
    const fullCreated = allLeaves.find((l) => Number(l.id) === Number(createdLeave.id));
    emitAppSync({ scope: 'leaves', userIds: [req.user.id] });

    res.status(201).json({
      leave: {
        ...(fullCreated || createdLeave),
        manager_user_id: createdLeave.manager_user_id,
        allocations: cleanAllocations,
      },
    });
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message });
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
    emitAppSync({ scope: 'leaves', userIds: [updated.user_id] });

    res.json({ leave: updated });
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message });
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
