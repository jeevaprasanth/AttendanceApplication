import express from 'express';
import { getPool } from '../config/db.js';
import { store } from '../db/dataStore.js';
import { requireAuth, requirePasswordChanged, requireRole } from '../middleware/auth.js';
import { emitAppSync } from '../socket/communicationSocket.js';

const router = express.Router();

router.get('/', requireAuth, requirePasswordChanged, async (_req, res) => {
  try {
    const projects = await store.getProjects();
    res.json({ projects });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Fetch unique active employees assigned to a specific project (reuses user_projects & users.ProjectId)
// Does NOT select or return ContractorName.
router.get('/:id/employees', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const projectId = Number(req.params.id);
    if (!Number.isInteger(projectId) || projectId <= 0) {
      return res.status(400).json({ error: 'Invalid project ID.' });
    }

    const pool = getPool();
    const [[projectRow]] = await pool.query(
      `SELECT Id AS id, ProjectName AS project_name, ProjectCode AS project_code, Status AS project_status
       FROM projects
       WHERE Id = ? AND IsDeleted = 0
       LIMIT 1`,
      [projectId]
    );
    if (!projectRow) {
      return res.status(404).json({ error: 'Project not found.' });
    }

    const [rows] = await pool.query(
      `SELECT DISTINCT
         u.Id AS id,
         u.EmployeeName AS employee_name,
         u.PSNumber AS ps_number,
         u.Designation AS designation,
         u.ProfileImageUrl AS profile_image_url,
         COALESCE(NULLIF(TRIM(d.DepartmentName), ''), '') AS department_name,
         COALESCE(NULLIF(TRIM(m.EmployeeName), ''), NULLIF(TRIM(u.ReportingManager), ''), '') AS reporting_manager
       FROM users u
       LEFT JOIN departments d ON d.Id = u.DepartmentId
       LEFT JOIN users m ON m.Id = u.ReportingManagerId
       WHERE u.IsDeleted = 0
         AND UPPER(COALESCE(u.Status, 'ACTIVE')) = 'ACTIVE'
         AND (
           u.ProjectId = ?
           OR EXISTS (
             SELECT 1 FROM user_projects up
             WHERE up.UserId = u.Id AND up.ProjectId = ?
           )
         )
       ORDER BY u.EmployeeName ASC, u.Id ASC`,
      [projectId, projectId]
    );

    const departments = [...new Set(rows.map((r) => r.department_name).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b)
    );

    res.json({
      project: projectRow,
      total_assigned_employees: rows.length,
      departments,
      employees: rows,
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to load assigned employees.' });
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

    emitAppSync({ scope: 'projects', broadcastAll: true });
    res.status(201).json({ project: created });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.patch('/:id', requireAuth, requirePasswordChanged, requireRole('ADMIN'), async (req, res) => {
  try {
    const updated = await store.updateProject(req.params.id, req.body);
    if (!updated) return res.status(404).json({ error: 'Project not found' });
    emitAppSync({ scope: 'projects', broadcastAll: true });
    res.json({ project: updated });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.delete('/:id', requireAuth, requirePasswordChanged, requireRole('ADMIN'), async (req, res) => {
  try {
    await store.deleteProject(req.params.id);
    emitAppSync({ scope: 'projects', broadcastAll: true });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
