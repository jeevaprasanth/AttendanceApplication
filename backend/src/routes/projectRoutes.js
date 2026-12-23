import express from 'express';
import { store } from '../db/dataStore.js';
import { requireAuth, requirePasswordChanged, requireRole } from '../middleware/auth.js';

const router = express.Router();

router.get('/', requireAuth, requirePasswordChanged, async (_req, res) => {
  try {
    const projects = await store.getProjects();
    res.json({ projects });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', requireAuth, requirePasswordChanged, requireRole('ADMIN'), async (req, res) => {
  try {
    const { project_name, project_code, project_description, start_date, end_date, project_status } = req.body || {};
    if (!project_name || !start_date) {
      return res.status(400).json({ error: 'Project Name and Start Date are required.' });
    }
    const cleanCode = String(project_code || '').trim().toUpperCase();
    const generatedCode =
      cleanCode || `PRJ-${Date.now().toString(36).toUpperCase().slice(-6)}`;
    const created = await store.createProject({
      project_name,
      project_code: generatedCode,
      project_description,
      start_date,
      end_date,
      project_status: project_status || 'Active',
    });

    res.status(201).json({ project: created });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.patch('/:id', requireAuth, requirePasswordChanged, requireRole('ADMIN'), async (req, res) => {
  try {
    const updated = await store.updateProject(req.params.id, req.body);
    if (!updated) return res.status(404).json({ error: 'Project not found' });
    res.json({ project: updated });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.delete('/:id', requireAuth, requirePasswordChanged, requireRole('ADMIN'), async (req, res) => {
  try {
    await store.deleteProject(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
