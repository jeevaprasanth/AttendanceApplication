import express from 'express';
import bcrypt from 'bcryptjs';
import { store } from '../db/dataStore.js';
import { requireAuth, requirePasswordChanged, requireRole } from '../middleware/auth.js';
import { sanitizeUser } from '../services/authService.js';
import { emitAppSync } from '../socket/communicationSocket.js';

const router = express.Router();

router.get('/', requireAuth, requirePasswordChanged, requireRole('ADMIN'), async (_req, res) => {
  try {
    const [users, roles, departments, projects, contractors] = await Promise.all([
      store.getUsers(),
      store.getRoles(),
      store.getDepartments(),
      store.getProjects(),
      store.getContractors(),
    ]);
    res.json({
      users: users.map(sanitizeUser),
      roles,
      departments,
      projects,
      contractors,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', requireAuth, requirePasswordChanged, requireRole('ADMIN'), async (req, res) => {
  try {
    const {
      employee_name,
      ps_number,
      username,
      password,
      designation,
      department_id,
      department_name,
      assigned_project_id,
      assigned_project_ids,
      contractor_name,
      reporting_manager,
      reporting_manager_designation,
      email,
      mobile_number,
      joining_date,
      employment_type,
      work_location,
      user_status,
      role_id,
      monthly_leave_entitlement,
      menstrual_leave_balance,
      optional_leave_balance,
      carry_forward_leave,
    } = req.body || {};

    const cleanMenstrualLeave =
      menstrual_leave_balance !== undefined && menstrual_leave_balance !== '' && menstrual_leave_balance !== null
        ? Number(menstrual_leave_balance)
        : 0;
    const cleanOptionalLeave =
      optional_leave_balance !== undefined && optional_leave_balance !== '' && optional_leave_balance !== null
        ? Number(optional_leave_balance)
        : 0;
    if (Number.isNaN(cleanMenstrualLeave) || cleanMenstrualLeave < 0) {
      return res.status(400).json({ error: 'Menstrual Leave entitlement must be a non-negative number.' });
    }
    if (Number.isNaN(cleanOptionalLeave) || cleanOptionalLeave < 0) {
      return res.status(400).json({ error: 'Optional Leave entitlement must be a non-negative number.' });
    }

    const cleanContractor = String(contractor_name || '').trim();
    const cleanDepartment = String(department_name || '').trim();
    if (
      !employee_name ||
      !ps_number ||
      !password ||
      !designation ||
      (!cleanDepartment && !department_id) ||
      !cleanContractor
    ) {
      return res.status(400).json({
        error: 'All mandatory user fields (including Department and Contractor Name) must be completed.',
      });
    }

    const password_hash = await bcrypt.hash(password, 10);
    const normalizedPs = ps_number.trim().toUpperCase();
    const normalizedUsername = (username || normalizedPs).trim().toLowerCase();
    const cleanEmail = email && String(email).trim() ? String(email).trim() : null;
    const cleanMobile = mobile_number && String(mobile_number).trim() ? String(mobile_number).trim() : null;
    const cleanJoiningDate = joining_date && String(joining_date).trim() ? String(joining_date).trim() : null;
    const cleanEmploymentType = employment_type && String(employment_type).trim() ? String(employment_type).trim() : null;
    const cleanWorkLocation = work_location && String(work_location).trim() ? String(work_location).trim() : null;
    const created = await store.createUser({
      employee_name: String(employee_name).trim(),
      ps_number: normalizedPs,
      username: normalizedUsername,
      password_hash,
      must_change_password: 0,
      role_id: Number(role_id || 2),
      designation: String(designation).trim(),
      department_id: department_id ? Number(department_id) : null,
      department_name: cleanDepartment || undefined,
      assigned_project_id: assigned_project_id ? Number(assigned_project_id) : null,
      assigned_project_ids: Array.isArray(assigned_project_ids) ? assigned_project_ids : [],
      contractor_name: cleanContractor,
      reporting_manager,
      reporting_manager_designation,
      email: cleanEmail,
      mobile_number: cleanMobile,
      joining_date: cleanJoiningDate,
      employment_type: cleanEmploymentType,
      work_location: cleanWorkLocation,
      user_status: user_status || 'Active',
      monthly_leave_entitlement: monthly_leave_entitlement !== undefined ? Number(monthly_leave_entitlement) : 2,
      menstrual_leave_balance: cleanMenstrualLeave,
      optional_leave_balance: cleanOptionalLeave,
      carry_forward_leave: Boolean(carry_forward_leave),
    });

    emitAppSync({ scope: 'users', userIds: [created?.id] });
    res.status(201).json({ user: sanitizeUser(created) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.patch('/:id', requireAuth, requirePasswordChanged, requireRole('ADMIN'), async (req, res) => {
  try {
    const updates = { ...req.body };
    delete updates.password;
    delete updates.password_hash;
    if (!String(updates.username || '').trim()) {
      delete updates.username;
    }
    if (updates.department_name !== undefined) {
      const cleanDept = String(updates.department_name || '').trim();
      if (!cleanDept) {
        return res.status(400).json({ error: 'Department is required.' });
      }
      updates.department_name = cleanDept;
    }
    if (updates.contractor_name !== undefined && !String(updates.contractor_name || '').trim()) {
      return res.status(400).json({ error: 'Contractor Name is required.' });
    }
    if (updates.menstrual_leave_balance !== undefined) {
      const val =
        updates.menstrual_leave_balance === '' || updates.menstrual_leave_balance === null
          ? 0
          : Number(updates.menstrual_leave_balance);
      if (Number.isNaN(val) || val < 0) {
        return res.status(400).json({ error: 'Menstrual Leave entitlement must be a non-negative number.' });
      }
      updates.menstrual_leave_balance = val;
    }
    if (updates.optional_leave_balance !== undefined) {
      const val =
        updates.optional_leave_balance === '' || updates.optional_leave_balance === null
          ? 0
          : Number(updates.optional_leave_balance);
      if (Number.isNaN(val) || val < 0) {
        return res.status(400).json({ error: 'Optional Leave entitlement must be a non-negative number.' });
      }
      updates.optional_leave_balance = val;
    }

    const updated = await store.updateUser(req.params.id, updates);
    if (!updated) return res.status(404).json({ error: 'User not found' });

    if (updates.user_status === 'Inactive') {
      await store.revokeAllUserSessions(req.params.id);
    }

    emitAppSync({ scope: 'users', userIds: [updated?.id] });
    res.json({ user: sanitizeUser(updated) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.patch('/:id/status', requireAuth, requirePasswordChanged, requireRole('ADMIN'), async (req, res) => {
  try {
    const { user_status } = req.body;
    if (!['Active', 'Inactive'].includes(user_status)) {
      return res.status(400).json({ error: 'Status must be Active or Inactive' });
    }
    const target = await store.getUserById(req.params.id);
    if (!target) return res.status(404).json({ error: 'User not found' });
    if (target.id === req.user.id && user_status === 'Inactive') {
      return res.status(400).json({ error: 'You cannot disable your own active Admin account.' });
    }

    const updated = await store.updateUser(req.params.id, { user_status });
    if (user_status === 'Inactive') {
      await store.revokeAllUserSessions(req.params.id);
    }
    emitAppSync({ scope: 'users', userIds: [updated?.id] });
    res.json({ user: sanitizeUser(updated) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/:id/reset-password', requireAuth, requirePasswordChanged, requireRole('ADMIN'), async (req, res) => {
  try {
    const { new_password } = req.body;
    if (!new_password || new_password.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters.' });
    }
    const hash = await bcrypt.hash(new_password, 10);
    const updated = await store.updateUser(req.params.id, { password_hash: hash });
    if (!updated) return res.status(404).json({ error: 'User not found' });

    res.json({ ok: true, message: `Password reset for ${updated.employee_name}` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', requireAuth, requirePasswordChanged, requireRole('ADMIN'), async (req, res) => {
  try {
    const target = await store.getUserById(req.params.id);
    if (!target) return res.status(404).json({ error: 'User not found' });
    if (target.ps_number === '450590' || target.ps_number === 'ADMIN001' || target.id === req.user.id) {
      return res.status(400).json({ error: 'Primary Admin account cannot be deleted.' });
    }
    await store.deleteUser(req.params.id);
    await store.revokeAllUserSessions(req.params.id);
    emitAppSync({ scope: 'users', userIds: [Number(req.params.id)] });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
