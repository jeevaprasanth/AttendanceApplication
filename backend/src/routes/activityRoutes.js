import express from 'express';
import { getPool } from '../config/db.js';
import { requireAuth, requirePasswordChanged, requireRole } from '../middleware/auth.js';
import { emitAppSync } from '../socket/communicationSocket.js';

const router = express.Router();

router.use(requireAuth, requirePasswordChanged);

// GET /api/activities — Employees get active only; Admins can pass ?includeInactive=1
router.get('/', async (req, res, next) => {
  try {
    const isAdmin = String(req.user?.role_name || '').toUpperCase() === 'ADMIN';
    const includeInactive = isAdmin && String(req.query.includeInactive || '') === '1';

    const where = includeInactive ? '' : 'WHERE a.is_active = 1';
    const [rows] = await getPool().query(
      `SELECT a.id, a.name, a.is_active, a.created_at, a.updated_at,
              (SELECT COUNT(*) FROM daily_progress_reports d WHERE d.activity_id = a.id) AS usage_count
       FROM dpr_activities a
       ${where}
       ORDER BY a.is_active DESC, a.name ASC`
    );
    res.json({
      activities: rows.map((r) => ({
        id: Number(r.id),
        name: r.name,
        is_active: Boolean(r.is_active),
        usage_count: Number(r.usage_count || 0),
        created_at: r.created_at,
        updated_at: r.updated_at,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/activities (Admin only)
router.post('/', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Activity name must be at least 2 characters.' });
    }
    if (name.length > 120) {
      return res.status(400).json({ error: 'Activity name must not exceed 120 characters.' });
    }

    const [[dup]] = await getPool().query(
      'SELECT id FROM dpr_activities WHERE LOWER(TRIM(name)) = LOWER(?) LIMIT 1',
      [name]
    );
    if (dup) {
      return res.status(409).json({ error: 'An activity with this name already exists.' });
    }

    const [ins] = await getPool().query(
      'INSERT INTO dpr_activities (name, is_active, created_by) VALUES (?, 1, ?)',
      [name, Number(req.user.id)]
    );

    emitAppSync({ scope: 'dpr', broadcastAll: true });
    res.status(201).json({
      activity: { id: Number(ins.insertId), name, is_active: true, usage_count: 0 },
      message: 'Activity created successfully.',
    });
  } catch (err) {
    if (err?.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'An activity with this name already exists.' });
    }
    next(err);
  }
});

// PATCH /api/activities/:id (Admin only — rename or activate/deactivate)
router.patch('/:id', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid activity ID.' });
    }

    const [[existing]] = await getPool().query(
      'SELECT id, name, is_active FROM dpr_activities WHERE id = ? LIMIT 1',
      [id]
    );
    if (!existing) {
      return res.status(404).json({ error: 'Activity not found.' });
    }

    const nextName = req.body?.name !== undefined ? String(req.body.name).trim() : existing.name;
    if (!nextName || nextName.length < 2) {
      return res.status(400).json({ error: 'Activity name must be at least 2 characters.' });
    }
    const nextActive = req.body?.is_active !== undefined ? (req.body.is_active ? 1 : 0) : existing.is_active;

    if (nextName.toLowerCase() !== String(existing.name).toLowerCase()) {
      const [[dup]] = await getPool().query(
        'SELECT id FROM dpr_activities WHERE LOWER(TRIM(name)) = LOWER(?) AND id <> ? LIMIT 1',
        [nextName, id]
      );
      if (dup) {
        return res.status(409).json({ error: 'Another activity with this name already exists.' });
      }
    }

    await getPool().query(
      'UPDATE dpr_activities SET name = ?, is_active = ? WHERE id = ?',
      [nextName, nextActive, id]
    );

    emitAppSync({ scope: 'dpr', broadcastAll: true });
    res.json({
      activity: { id, name: nextName, is_active: Boolean(nextActive) },
      message: 'Activity updated successfully.',
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/activities/:id (Admin only — safe delete: blocked if referenced by DPRs!)
router.delete('/:id', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid activity ID.' });
    }
    const [[used]] = await getPool().query(
      'SELECT COUNT(*) AS cnt FROM daily_progress_reports WHERE activity_id = ?',
      [id]
    );
    if (Number(used?.cnt || 0) > 0) {
      return res.status(409).json({
        error: 'This activity is referenced by existing DPR records. Deactivate it instead of deleting.',
      });
    }
    await getPool().query('DELETE FROM dpr_activities WHERE id = ?', [id]);
    emitAppSync({ scope: 'dpr', broadcastAll: true });
    res.json({ ok: true, message: 'Activity deleted successfully.' });
  } catch (err) {
    next(err);
  }
});

export default router;
