import express from 'express';
import multer from 'multer';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getPool, withTransaction } from '../config/db.js';
import { requireAuth, requirePasswordChanged } from '../middleware/auth.js';
import { emitToUser, emitAppSync } from '../socket/communicationSocket.js';

const router = express.Router();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TASK_STORAGE_ROOT = path.resolve(__dirname, '../../storage/task_uploads');

const MAX_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB
const ALLOWED_EXTS = new Set([
  '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.csv', '.txt', '.ppt', '.pptx',
  '.png', '.jpg', '.jpeg', '.webp', '.gif', '.zip', '.rar',
]);

const VALID_PRIORITIES = new Set(['Low', 'Medium', 'High', 'Urgent']);
const VALID_STATUSES = new Set(['Not Started', 'Accepted', 'In Progress', 'Completed', 'On Hold']);

function getMonthFolder() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    const dir = path.join(TASK_STORAGE_ROOT, getMonthFolder());
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = ALLOWED_EXTS.has(ext) ? ext : '';
    cb(null, `${crypto.randomUUID()}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_BYTES },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_EXTS.has(ext)) {
      return cb(new Error(`Unsupported file type (${ext || 'unknown'}).`));
    }
    return cb(null, true);
  },
});

function isAdminUser(user) {
  return String(user?.role_name || '').trim().toUpperCase() === 'ADMIN';
}

async function getManagedEmployees(user) {
  const uid = Number(user.id);
  const pool = getPool();
  if (isAdminUser(user)) {
    const [rows] = await pool.query(
      `SELECT Id AS id, EmployeeName AS employee_name, PSNumber AS ps_number,
              Designation AS designation, ProfileImageUrl AS profile_image_url
       FROM users
       WHERE IsDeleted = 0 AND UPPER(Status) = 'ACTIVE' AND Id <> ?
       ORDER BY EmployeeName ASC`,
      [uid]
    );
    return rows;
  }

  // Recursive direct + indirect reports under ReportingManagerId
  const [allUsers] = await pool.query(
    `SELECT Id AS id, EmployeeName AS employee_name, PSNumber AS ps_number,
            Designation AS designation, ProfileImageUrl AS profile_image_url,
            ReportingManagerId AS reporting_manager_id, ReportingManager AS reporting_manager
     FROM users
     WHERE IsDeleted = 0 AND UPPER(Status) = 'ACTIVE'`
  );
  const myName = String(user.employee_name || '').trim().toLowerCase();
  const byManager = new Map();
  for (const u of allUsers) {
    let mid = u.reporting_manager_id ? Number(u.reporting_manager_id) : 0;
    if (!mid && u.reporting_manager && myName && String(u.reporting_manager).trim().toLowerCase() === myName) {
      mid = uid;
    }
    if (!byManager.has(mid)) byManager.set(mid, []);
    byManager.get(mid).push(u);
  }
  const visited = new Set([uid]);
  const result = [];
  const queue = [...(byManager.get(uid) || [])];
  while (queue.length > 0) {
    const cur = queue.shift();
    if (!cur || visited.has(Number(cur.id))) continue;
    visited.add(Number(cur.id));
    result.push({
      id: cur.id,
      employee_name: cur.employee_name,
      ps_number: cur.ps_number,
      designation: cur.designation,
      profile_image_url: cur.profile_image_url,
    });
    const children = byManager.get(Number(cur.id)) || [];
    for (const ch of children) queue.push(ch);
  }
  return result.sort((a, b) => String(a.employee_name || '').localeCompare(String(b.employee_name || '')));
}

async function canUserManageTasks(user) {
  if (isAdminUser(user)) return true;
  const reports = await getManagedEmployees(user);
  return reports.length > 0;
}

function isOverdueDate(dueDate, status) {
  if (!dueDate || status === 'Completed') return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(`${String(dueDate).slice(0, 10)}T00:00:00`);
  return !Number.isNaN(due.getTime()) && due < today;
}

async function attachDetails(rows) {
  if (!rows.length) return [];
  const pool = getPool();
  const taskIds = [...new Set(rows.map((r) => Number(r.task_id)))];
  const assignIds = [...new Set(rows.map((r) => Number(r.assignment_id)))];

  const [atts] = await pool.query(
    `SELECT id, task_id, original_filename, mime_type, file_size, created_at
     FROM chat_task_attachments
     WHERE task_id IN (?)`,
    [taskIds]
  );
  const attMap = new Map();
  for (const a of atts) {
    if (!attMap.has(a.task_id)) attMap.set(a.task_id, []);
    attMap.get(a.task_id).push(a);
  }

  const [comments] = await pool.query(
    `SELECT c.id, c.task_assignment_id, c.user_id, c.comment_text, c.created_at,
            u.EmployeeName AS user_name, u.ProfileImageUrl AS user_avatar
     FROM chat_task_comments c
     JOIN users u ON u.Id = c.user_id
     WHERE c.task_assignment_id IN (?)
     ORDER BY c.created_at ASC`,
    [assignIds]
  );
  const comMap = new Map();
  for (const c of comments) {
    if (!comMap.has(c.task_assignment_id)) comMap.set(c.task_assignment_id, []);
    comMap.get(c.task_assignment_id).push(c);
  }

  return rows.map((r) => ({
    ...r,
    is_overdue: isOverdueDate(r.due_date, r.assignment_status),
    attachments: attMap.get(r.task_id) || [],
    comments: comMap.get(r.assignment_id) || [],
  }));
}

function computeKpis(items) {
  let total = items.length;
  let pending = 0;
  let inProgress = 0;
  let completed = 0;
  let onHold = 0;
  let overdue = 0;
  for (const it of items) {
    const st = it.assignment_status;
    if (st === 'Not Started') pending += 1;
    else if (st === 'In Progress') inProgress += 1;
    else if (st === 'Completed') completed += 1;
    else if (st === 'On Hold') onHold += 1;
    if (it.is_overdue) overdue += 1;
  }
  return { total, pending, inProgress, completed, onHold, overdue };
}

router.use(requireAuth, requirePasswordChanged);

// GET /api/communication/tasks/permissions
router.get('/permissions', async (req, res, next) => {
  try {
    const admin = isAdminUser(req.user);
    const managedEmployees = await getManagedEmployees(req.user);
    res.json({
      isAdmin: admin,
      canManage: admin || managedEmployees.length > 0,
      managedEmployees,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/communication/tasks/my  (STRICTLY own assigned tasks only!)
router.get('/my', async (req, res, next) => {
  try {
    const uid = Number(req.user.id);
    const { status, due } = req.query;
    const where = ['a.assignee_user_id = ?'];
    const params = [uid];

    if (status && VALID_STATUSES.has(String(status))) {
      where.push('a.status = ?');
      params.push(String(status));
    }
    if (due === 'overdue') {
      where.push("t.due_date IS NOT NULL AND t.due_date < CURDATE() AND a.status <> 'Completed'");
    } else if (due === 'today') {
      where.push('t.due_date = CURDATE()');
    } else if (due === 'upcoming') {
      where.push('t.due_date > CURDATE()');
    }

    const [rows] = await getPool().query(
      `SELECT a.id AS assignment_id, a.task_id, a.assignee_user_id,
              a.status AS assignment_status, a.updated_at AS assignment_updated_at,
              t.conversation_id, t.group_id, t.title, t.description, t.priority,
              t.start_date, t.due_date, t.created_by, t.created_at,
              creator.EmployeeName AS created_by_name,
              creator.ProfileImageUrl AS created_by_avatar,
              g.group_name AS group_name
       FROM chat_task_assignments a
       JOIN chat_tasks t ON t.id = a.task_id
       JOIN users creator ON creator.Id = t.created_by
       LEFT JOIN chat_groups g ON g.id = t.group_id
       WHERE ${where.join(' AND ')}
       ORDER BY (a.status = 'Completed') ASC, t.due_date IS NULL ASC, t.due_date ASC, t.created_at DESC`,
      params
    );

    const items = await attachDetails(rows);
    res.json({ tasks: items, kpis: computeKpis(items) });
  } catch (err) {
    next(err);
  }
});

// GET /api/communication/tasks/manage  (Admin / Manager only)
router.get('/manage', async (req, res, next) => {
  try {
    const uid = Number(req.user.id);
    const admin = isAdminUser(req.user);
    const canManage = await canUserManageTasks(req.user);
    if (!canManage) {
      return res.status(403).json({ error: 'Only Admin or Reporting Managers can view managed tasks.' });
    }

    const { employeeId, groupId, status } = req.query;
    const where = [];
    const params = [];

    if (!admin) {
      const managed = await getManagedEmployees(req.user);
      const managedIds = managed.map((m) => Number(m.id));
      if (managedIds.length > 0) {
        where.push('(t.created_by = ? OR a.assignee_user_id IN (?))');
        params.push(uid, managedIds);
      } else {
        where.push('t.created_by = ?');
        params.push(uid);
      }
    }
    if (employeeId && Number(employeeId)) {
      where.push('a.assignee_user_id = ?');
      params.push(Number(employeeId));
    }
    if (groupId && Number(groupId)) {
      where.push('t.group_id = ?');
      params.push(Number(groupId));
    }
    if (status && VALID_STATUSES.has(String(status))) {
      where.push('a.status = ?');
      params.push(String(status));
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [rows] = await getPool().query(
      `SELECT a.id AS assignment_id, a.task_id, a.assignee_user_id,
              a.status AS assignment_status, a.updated_at AS assignment_updated_at,
              t.conversation_id, t.group_id, t.title, t.description, t.priority,
              t.start_date, t.due_date, t.created_by, t.created_at,
              assignee.EmployeeName AS assignee_name,
              assignee.PSNumber AS assignee_ps_number,
              assignee.ProfileImageUrl AS assignee_avatar,
              creator.EmployeeName AS created_by_name,
              g.group_name AS group_name
       FROM chat_task_assignments a
       JOIN chat_tasks t ON t.id = a.task_id
       JOIN users assignee ON assignee.Id = a.assignee_user_id
       JOIN users creator ON creator.Id = t.created_by
       LEFT JOIN chat_groups g ON g.id = t.group_id
       ${whereSql}
       ORDER BY (a.status = 'Completed') ASC, t.due_date IS NULL ASC, t.due_date ASC, t.created_at DESC`,
      params
    );

    const items = await attachDetails(rows);
    res.json({ tasks: items, kpis: computeKpis(items) });
  } catch (err) {
    next(err);
  }
});

// GET /api/communication/tasks/conversation/:conversationId  (STRICT PRIVACY!)
router.get('/conversation/:conversationId', async (req, res, next) => {
  try {
    const uid = Number(req.user.id);
    const convId = Number(req.params.conversationId);
    if (!convId) return res.status(400).json({ error: 'Invalid conversation ID.' });

    const [[part]] = await getPool().query(
      'SELECT id FROM chat_participants WHERE conversation_id = ? AND user_id = ? LIMIT 1',
      [convId, uid]
    );
    if (!part && !isAdminUser(req.user)) {
      return res.status(403).json({ error: 'Access denied to this conversation.' });
    }

    // ALWAYS return ONLY the requesting user's own assigned tasks in myTasks
    const [myRows] = await getPool().query(
      `SELECT a.id AS assignment_id, a.task_id, a.assignee_user_id,
              a.status AS assignment_status, a.updated_at AS assignment_updated_at,
              t.conversation_id, t.group_id, t.title, t.description, t.priority,
              t.start_date, t.due_date, t.created_by, t.created_at,
              creator.EmployeeName AS created_by_name
       FROM chat_task_assignments a
       JOIN chat_tasks t ON t.id = a.task_id
       JOIN users creator ON creator.Id = t.created_by
       WHERE t.conversation_id = ? AND a.assignee_user_id = ?
       ORDER BY (a.status = 'Completed') ASC, t.due_date IS NULL ASC, t.due_date ASC, t.created_at DESC`,
      [convId, uid]
    );
    const myTasks = await attachDetails(myRows);

    // Only Admin or Manager receives managedTasks created by them (never exposed to regular employees)
    const canManage = await canUserManageTasks(req.user);
    let managedTasks = [];
    if (canManage) {
      const admin = isAdminUser(req.user);
      const [mRows] = await getPool().query(
        `SELECT a.id AS assignment_id, a.task_id, a.assignee_user_id,
                a.status AS assignment_status, a.updated_at AS assignment_updated_at,
                t.conversation_id, t.group_id, t.title, t.description, t.priority,
                t.start_date, t.due_date, t.created_by, t.created_at,
                assignee.EmployeeName AS assignee_name,
                assignee.PSNumber AS assignee_ps_number,
                assignee.ProfileImageUrl AS assignee_avatar,
                creator.EmployeeName AS created_by_name
         FROM chat_task_assignments a
         JOIN chat_tasks t ON t.id = a.task_id
         JOIN users assignee ON assignee.Id = a.assignee_user_id
         JOIN users creator ON creator.Id = t.created_by
         WHERE t.conversation_id = ? ${admin ? '' : 'AND t.created_by = ?'}
         ORDER BY (a.status = 'Completed') ASC, t.due_date IS NULL ASC, t.due_date ASC, t.created_at DESC`,
        admin ? [convId] : [convId, uid]
      );
      managedTasks = await attachDetails(mRows);
    }

    res.json({ canManage, myTasks, managedTasks });
  } catch (err) {
    next(err);
  }
});

// GET /api/communication/tasks/group/:groupId  (STRICT PRIVACY!)
router.get('/group/:groupId', async (req, res, next) => {
  try {
    const uid = Number(req.user.id);
    const groupId = Number(req.params.groupId);
    if (!groupId) return res.status(400).json({ error: 'Invalid group ID.' });

    const [[mem]] = await getPool().query(
      'SELECT id FROM chat_group_members WHERE group_id = ? AND user_id = ? LIMIT 1',
      [groupId, uid]
    );
    if (!mem && !isAdminUser(req.user)) {
      return res.status(403).json({ error: 'Access denied to this group.' });
    }

    const [myRows] = await getPool().query(
      `SELECT a.id AS assignment_id, a.task_id, a.assignee_user_id,
              a.status AS assignment_status, a.updated_at AS assignment_updated_at,
              t.conversation_id, t.group_id, t.title, t.description, t.priority,
              t.start_date, t.due_date, t.created_by, t.created_at,
              creator.EmployeeName AS created_by_name
       FROM chat_task_assignments a
       JOIN chat_tasks t ON t.id = a.task_id
       JOIN users creator ON creator.Id = t.created_by
       WHERE t.group_id = ? AND a.assignee_user_id = ?
       ORDER BY (a.status = 'Completed') ASC, t.due_date IS NULL ASC, t.due_date ASC, t.created_at DESC`,
      [groupId, uid]
    );
    const myTasks = await attachDetails(myRows);

    const canManage = await canUserManageTasks(req.user);
    let managedTasks = [];
    if (canManage) {
      const admin = isAdminUser(req.user);
      const [mRows] = await getPool().query(
        `SELECT a.id AS assignment_id, a.task_id, a.assignee_user_id,
                a.status AS assignment_status, a.updated_at AS assignment_updated_at,
                t.conversation_id, t.group_id, t.title, t.description, t.priority,
                t.start_date, t.due_date, t.created_by, t.created_at,
                assignee.EmployeeName AS assignee_name,
                assignee.PSNumber AS assignee_ps_number,
                assignee.ProfileImageUrl AS assignee_avatar,
                creator.EmployeeName AS created_by_name
         FROM chat_task_assignments a
         JOIN chat_tasks t ON t.id = a.task_id
         JOIN users assignee ON assignee.Id = a.assignee_user_id
         JOIN users creator ON creator.Id = t.created_by
         WHERE t.group_id = ? ${admin ? '' : 'AND t.created_by = ?'}
         ORDER BY (a.status = 'Completed') ASC, t.due_date IS NULL ASC, t.due_date ASC, t.created_at DESC`,
        admin ? [groupId] : [groupId, uid]
      );
      managedTasks = await attachDetails(mRows);
    }

    res.json({ canManage, myTasks, managedTasks });
  } catch (err) {
    next(err);
  }
});

// POST /api/communication/tasks  (Admin / Manager only, optional attachment)
router.post('/', upload.single('attachment'), async (req, res, next) => {
  try {
    const uid = Number(req.user.id);
    const canManage = await canUserManageTasks(req.user);
    if (!canManage) {
      if (req.file?.path) fs.unlink(req.file.path, () => {});
      return res.status(403).json({ error: 'Only Admin or Reporting Managers can create and assign tasks.' });
    }

    const conversationId = Number(req.body.conversation_id || 0);
    const groupId = req.body.group_id ? Number(req.body.group_id) : null;
    const title = String(req.body.title || '').trim();
    const description = req.body.description ? String(req.body.description).trim() : null;
    const priority = VALID_PRIORITIES.has(String(req.body.priority)) ? String(req.body.priority) : 'Medium';
    const status = VALID_STATUSES.has(String(req.body.status)) ? String(req.body.status) : 'Not Started';
    const startDate = req.body.start_date ? String(req.body.start_date).slice(0, 10) : null;
    const dueDate = req.body.due_date ? String(req.body.due_date).slice(0, 10) : null;

    let assigneeIds = [];
    if (Array.isArray(req.body.assignee_user_ids)) {
      assigneeIds = req.body.assignee_user_ids.map(Number);
    } else if (typeof req.body.assignee_user_ids === 'string') {
      try {
        const parsed = JSON.parse(req.body.assignee_user_ids);
        assigneeIds = Array.isArray(parsed) ? parsed.map(Number) : [Number(req.body.assignee_user_ids)];
      } catch {
        assigneeIds = req.body.assignee_user_ids.split(',').map(Number);
      }
    }
    assigneeIds = [...new Set(assigneeIds.filter((id) => Number.isInteger(id) && id > 0))];

    if (!conversationId || !title || assigneeIds.length === 0) {
      if (req.file?.path) fs.unlink(req.file.path, () => {});
      return res.status(400).json({ error: 'Conversation, task title, and at least one assignee are required.' });
    }

    // Verify conversation access
    const [[part]] = await getPool().query(
      'SELECT id FROM chat_participants WHERE conversation_id = ? AND user_id = ? LIMIT 1',
      [conversationId, uid]
    );
    if (!part && !isAdminUser(req.user)) {
      if (req.file?.path) fs.unlink(req.file.path, () => {});
      return res.status(403).json({ error: 'You are not a participant of this conversation.' });
    }

    // Managers may only assign to employees they manage (Admins can assign to any active user)
    if (!isAdminUser(req.user)) {
      const managed = await getManagedEmployees(req.user);
      const allowedSet = new Set(managed.map((m) => Number(m.id)));
      const unauthorized = assigneeIds.filter((id) => !allowedSet.has(id));
      if (unauthorized.length > 0) {
        if (req.file?.path) fs.unlink(req.file.path, () => {});
        return res.status(403).json({ error: 'You can only assign tasks to employees reporting to you.' });
      }
    }

    const result = await withTransaction(async (conn) => {
      const [ins] = await conn.query(
        `INSERT INTO chat_tasks
           (conversation_id, group_id, title, description, priority, start_date, due_date, status, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [conversationId, groupId, title, description, priority, startDate, dueDate, status, uid]
      );
      const taskId = ins.insertId;

      for (const aid of assigneeIds) {
        await conn.query(
          `INSERT INTO chat_task_assignments (task_id, assignee_user_id, status)
           VALUES (?, ?, ?)`,
          [taskId, aid, status]
        );
      }

      if (req.file) {
        const relPath = path.relative(TASK_STORAGE_ROOT, req.file.path).replace(/\\/g, '/');
        await conn.query(
          `INSERT INTO chat_task_attachments
             (task_id, original_filename, stored_filename, mime_type, file_size, storage_path)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [taskId, req.file.originalname, req.file.filename, req.file.mimetype || 'application/octet-stream', req.file.size || 0, relPath]
        );
      }

      return { taskId };
    });

    // Touch conversation updated_at so Recent Chats includes task assignments immediately
    if (conversationId) {
      await getPool().query('UPDATE chat_conversations SET updated_at = NOW() WHERE id = ?', [conversationId]).catch(() => {});
    }

    // STRICT PRIVACY: notify ONLY each individual assigned employee via user room (never broadcast to group!)
    for (const aid of assigneeIds) {
      emitToUser(aid, 'comm:task_assigned', {
        taskId: result.taskId,
        conversationId,
        groupId,
        title,
        priority,
        dueDate,
        assignedBy: req.user.employee_name,
      });
    }
    emitAppSync({ scope: 'org-tree', userIds: [...assigneeIds, Number(req.user.id)] });
    emitAppSync({ scope: 'dpr', userIds: assigneeIds });

    res.status(201).json({ ok: true, taskId: result.taskId, assignedCount: assigneeIds.length });
  } catch (err) {
    if (req.file?.path) fs.unlink(req.file.path, () => {});
    next(err);
  }
});

// PATCH /api/communication/tasks/:taskId  (STRICT CREATOR-ONLY edit)
router.patch('/:taskId', async (req, res, next) => {
  try {
    const uid = Number(req.user.id);
    const taskId = Number(req.params.taskId);
    const [[task]] = await getPool().query('SELECT * FROM chat_tasks WHERE id = ? LIMIT 1', [taskId]);
    if (!task) return res.status(404).json({ error: 'Task not found.' });
    if (Number(task.created_by) !== uid) {
      return res.status(403).json({ error: 'Only the original task creator can edit this task.' });
    }

    const title = req.body.title !== undefined ? String(req.body.title).trim() : task.title;
    if (!title) return res.status(400).json({ error: 'Task title is required.' });
    const description = req.body.description !== undefined ? String(req.body.description).trim() || null : task.description;
    const priority = req.body.priority && VALID_PRIORITIES.has(String(req.body.priority)) ? String(req.body.priority) : task.priority;
    const status = req.body.status && VALID_STATUSES.has(String(req.body.status)) ? String(req.body.status) : task.status;
    const startDate = req.body.start_date !== undefined ? (req.body.start_date ? String(req.body.start_date).slice(0, 10) : null) : task.start_date;
    const dueDate = req.body.due_date !== undefined ? (req.body.due_date ? String(req.body.due_date).slice(0, 10) : null) : task.due_date;

    await getPool().query(
      `UPDATE chat_tasks SET title = ?, description = ?, priority = ?, status = ?, start_date = ?, due_date = ? WHERE id = ?`,
      [title, description, priority, status, startDate, dueDate, taskId]
    );

    // Optionally synchronize assigned employees without duplicating or losing existing assignment data
    if (Array.isArray(req.body.assignee_user_ids)) {
      const desiredIds = [...new Set(req.body.assignee_user_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
      const [existingAssign] = await getPool().query(
        'SELECT id, assignee_user_id FROM chat_task_assignments WHERE task_id = ?',
        [taskId]
      );
      const existingSet = new Set(existingAssign.map((a) => Number(a.assignee_user_id)));
      const desiredSet = new Set(desiredIds);

      for (const idToAdd of desiredIds) {
        if (!existingSet.has(idToAdd)) {
          await getPool().query(
            `INSERT INTO chat_task_assignments (task_id, assignee_user_id, status)
             VALUES (?, ?, ?)`,
            [taskId, idToAdd, status]
          );
        }
      }
      if (desiredIds.length > 0) {
        for (const row of existingAssign) {
          if (!desiredSet.has(Number(row.assignee_user_id))) {
            await getPool().query('DELETE FROM chat_task_assignments WHERE id = ?', [row.id]);
          }
        }
      }
    }

    if (req.body.status && VALID_STATUSES.has(String(req.body.status))) {
      await getPool().query(
        'UPDATE chat_task_assignments SET status = ? WHERE task_id = ?',
        [status, taskId]
      );
    }

    const [assignees] = await getPool().query('SELECT assignee_user_id FROM chat_task_assignments WHERE task_id = ?', [taskId]);
    for (const a of assignees) {
      emitToUser(Number(a.assignee_user_id), 'comm:task_updated', {
        taskId, title, updatedBy: req.user.employee_name,
      });
    }
    emitAppSync({ scope: 'org-tree', userIds: [uid, ...assignees.map((a) => Number(a.assignee_user_id))] });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/communication/tasks/:taskId (STRICT CREATOR-ONLY delete; preserves historical DPR records)
router.delete('/:taskId', async (req, res, next) => {
  try {
    const uid = Number(req.user.id);
    const taskId = Number(req.params.taskId);
    const [[task]] = await getPool().query('SELECT * FROM chat_tasks WHERE id = ? LIMIT 1', [taskId]);
    if (!task) return res.status(404).json({ error: 'Task not found.' });
    if (Number(task.created_by) !== uid) {
      return res.status(403).json({ error: 'Only the original task creator can delete this task.' });
    }

    const [assignees] = await getPool().query('SELECT assignee_user_id FROM chat_task_assignments WHERE task_id = ?', [taskId]);
    const assigneeIds = assignees.map((a) => Number(a.assignee_user_id));

    await getPool().query('DELETE FROM chat_task_assignments WHERE task_id = ?', [taskId]);
    await getPool().query('DELETE FROM chat_tasks WHERE id = ?', [taskId]);

    for (const aid of assigneeIds) {
      emitToUser(aid, 'comm:task_updated', {
        taskId, title: task.title, deleted: true, updatedBy: req.user.employee_name,
      });
    }
    emitAppSync({ scope: 'org-tree', userIds: [uid, ...assigneeIds] });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// POST /api/communication/tasks/assignments/:assignmentId/accept (ASSIGNEE-ONLY acceptance workflow)
router.post('/assignments/:assignmentId/accept', async (req, res, next) => {
  try {
    const uid = Number(req.user.id);
    const assignmentId = Number(req.params.assignmentId);
    const [[row]] = await getPool().query(
      `SELECT a.*, t.created_by, t.title
       FROM chat_task_assignments a
       JOIN chat_tasks t ON t.id = a.task_id
       WHERE a.id = ? LIMIT 1`,
      [assignmentId]
    );
    if (!row) return res.status(404).json({ error: 'Task assignment not found.' });
    if (Number(row.assignee_user_id) !== uid) {
      return res.status(403).json({ error: 'Only the assigned employee can accept this task.' });
    }
    if (row.accepted_at || row.status === 'Accepted') {
      return res.json({ ok: true, status: row.status, alreadyAccepted: true });
    }

    await getPool().query(
      "UPDATE chat_task_assignments SET status = 'Accepted', accepted_at = NOW() WHERE id = ?",
      [assignmentId]
    );
    emitToUser(Number(row.created_by), 'comm:notification', {
      id: `task-acc-${assignmentId}`,
      kind: 'task',
      title: `Task Accepted: ${row.title}`,
      body: `${req.user.employee_name || 'Employee'} accepted the assigned task.`,
      taskId: row.task_id,
    });
    emitToUser(Number(row.created_by), 'comm:task_updated', {
      taskId: row.task_id, assignmentId, title: row.title, status: 'Accepted', updatedBy: req.user.employee_name,
    });
    emitAppSync({ scope: 'org-tree', userIds: [uid, Number(row.created_by)] });
    res.json({ ok: true, status: 'Accepted', accepted_at: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/communication/tasks/assignments/:assignmentId/status
router.patch('/assignments/:assignmentId/status', async (req, res, next) => {
  try {
    const uid = Number(req.user.id);
    const assignmentId = Number(req.params.assignmentId);
    const status = String(req.body.status || '');
    if (!VALID_STATUSES.has(status)) {
      return res.status(400).json({ error: 'Invalid task status.' });
    }

    const [[row]] = await getPool().query(
      `SELECT a.*, t.created_by, t.title
       FROM chat_task_assignments a
       JOIN chat_tasks t ON t.id = a.task_id
       WHERE a.id = ? LIMIT 1`,
      [assignmentId]
    );
    if (!row) return res.status(404).json({ error: 'Task assignment not found.' });

    const allowed =
      Number(row.assignee_user_id) === uid ||
      Number(row.created_by) === uid ||
      isAdminUser(req.user);
    if (!allowed) return res.status(403).json({ error: 'Access denied to update this task.' });

    await getPool().query('UPDATE chat_task_assignments SET status = ? WHERE id = ?', [status, assignmentId]);

    // Roll up task status if all completed
    const [[pendingCnt]] = await getPool().query(
      "SELECT COUNT(*) AS cnt FROM chat_task_assignments WHERE task_id = ? AND status <> 'Completed'",
      [row.task_id]
    );
    if (Number(pendingCnt?.cnt || 0) === 0) {
      await getPool().query("UPDATE chat_tasks SET status = 'Completed' WHERE id = ?", [row.task_id]);
    } else if (status === 'In Progress') {
      await getPool().query("UPDATE chat_tasks SET status = 'In Progress' WHERE id = ?", [row.task_id]);
    }

    // Targeted notification to creator when employee updates, or to assignee when manager updates
    const notifyTarget = Number(row.assignee_user_id) === uid ? Number(row.created_by) : Number(row.assignee_user_id);
    if (notifyTarget && notifyTarget !== uid) {
      emitToUser(notifyTarget, 'comm:task_updated', {
        taskId: row.task_id,
        assignmentId,
        title: row.title,
        status,
        updatedBy: req.user.employee_name,
      });
    }
    emitAppSync({ scope: 'org-tree', userIds: [uid, notifyTarget].filter(Boolean) });

    res.json({ ok: true, status });
  } catch (err) {
    next(err);
  }
});

// POST /api/communication/tasks/assignments/:assignmentId/comments
router.post('/assignments/:assignmentId/comments', async (req, res, next) => {
  try {
    const uid = Number(req.user.id);
    const assignmentId = Number(req.params.assignmentId);
    const commentText = String(req.body.comment_text || '').trim();
    if (!commentText) return res.status(400).json({ error: 'Comment text is required.' });

    const [[row]] = await getPool().query(
      `SELECT a.*, t.created_by, t.title
       FROM chat_task_assignments a
       JOIN chat_tasks t ON t.id = a.task_id
       WHERE a.id = ? LIMIT 1`,
      [assignmentId]
    );
    if (!row) return res.status(404).json({ error: 'Task assignment not found.' });

    const allowed =
      Number(row.assignee_user_id) === uid ||
      Number(row.created_by) === uid ||
      isAdminUser(req.user);
    if (!allowed) return res.status(403).json({ error: 'Access denied to comment on this task.' });

    const [ins] = await getPool().query(
      'INSERT INTO chat_task_comments (task_assignment_id, user_id, comment_text) VALUES (?, ?, ?)',
      [assignmentId, uid, commentText]
    );
    const notifyTarget = Number(row.assignee_user_id) === uid ? Number(row.created_by) : Number(row.assignee_user_id);
    if (notifyTarget && notifyTarget !== uid) {
      emitToUser(notifyTarget, 'comm:task_updated', {
        taskId: row.task_id,
        assignmentId,
        title: row.title,
        comment: commentText,
        updatedBy: req.user.employee_name,
      });
    }

    res.status(201).json({
      id: ins.insertId,
      task_assignment_id: assignmentId,
      user_id: uid,
      user_name: req.user.employee_name,
      comment_text: commentText,
      created_at: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/communication/tasks/attachments/:attachmentId/download
router.get('/attachments/:attachmentId/download', async (req, res, next) => {
  try {
    const uid = Number(req.user.id);
    const attId = Number(req.params.attachmentId);
    const [[att]] = await getPool().query(
      `SELECT att.*, t.created_by
       FROM chat_task_attachments att
       JOIN chat_tasks t ON t.id = att.task_id
       WHERE att.id = ? LIMIT 1`,
      [attId]
    );
    if (!att) return res.status(404).json({ error: 'Attachment not found.' });

    const [[assigned]] = await getPool().query(
      'SELECT id FROM chat_task_assignments WHERE task_id = ? AND assignee_user_id = ? LIMIT 1',
      [att.task_id, uid]
    );
    if (!assigned && Number(att.created_by) !== uid && !isAdminUser(req.user)) {
      return res.status(403).json({ error: 'Access denied to this attachment.' });
    }

    const fullPath = path.resolve(TASK_STORAGE_ROOT, att.storage_path);
    if (!fullPath.startsWith(TASK_STORAGE_ROOT) || !fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'File missing on server.' });
    }
    res.download(fullPath, att.original_filename);
  } catch (err) {
    next(err);
  }
});

export default router;
