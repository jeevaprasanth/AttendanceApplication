import express from 'express';
import { getPool, withTransaction } from '../config/db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { recordAuditLog } from './settingsRoutes.js';
import { emitAppSync } from '../socket/communicationSocket.js';
import { formatLocalDate, getWeeklyOffInfo } from '../utils/attendanceCalendar.js';

const router = express.Router();

function safeParseNodes(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function hasCycle(nodes) {
  const parentMap = new Map();
  for (const n of nodes) {
    parentMap.set(Number(n.user_id), n.parent_user_id ? Number(n.parent_user_id) : null);
  }
  for (const nodeId of parentMap.keys()) {
    const seen = new Set();
    let cur = nodeId;
    while (cur !== null && cur !== undefined) {
      if (seen.has(cur)) return true;
      seen.add(cur);
      cur = parentMap.has(cur) ? parentMap.get(cur) : null;
    }
  }
  return false;
}

// Fetch logged-in Admin's PRIVATE unlimited-depth Organization Reporting Tree
router.get('/my-tree', requireAuth, requireRole('ADMIN'), async (req, res) => {
  try {
    const managerId = Number(req.user.id);

    const [[managerRow]] = await getPool().query(
      `SELECT Id, EmployeeName, Designation, ProfileImageUrl
       FROM users
       WHERE Id = ? AND IsDeleted = 0`,
      [managerId]
    );
    if (!managerRow) {
      return res.status(404).json({ error: 'Manager account not found.' });
    }

    // Strict ID-based backend filtering: ONLY employees assigned to THIS Admin
    const [empRows] = await getPool().query(
      `SELECT Id, EmployeeName, Designation, ProfileImageUrl
       FROM users
       WHERE IsDeleted = 0
         AND Id <> ?
         AND (
           ReportingManagerId = ?
           OR (ReportingManagerId IS NULL AND ReportingManager IS NOT NULL AND LOWER(TRIM(ReportingManager)) = LOWER(TRIM(?)))
         )
       ORDER BY EmployeeName ASC`,
      [managerId, managerId, managerRow.EmployeeName]
    );

    // Fetch dynamic project assignments for manager + all assigned employees (multi-project safe)
    const allIds = [managerId, ...empRows.map((r) => Number(r.Id))];
    const projectMap = new Map();
    if (allIds.length > 0) {
      const [projRows] = await getPool().query(
        `SELECT DISTINCT u.Id AS user_id, p.ProjectName AS project_name
         FROM users u
         INNER JOIN projects p ON p.IsDeleted = 0
         WHERE u.Id IN (?)
           AND (
             u.ProjectId = p.Id
             OR EXISTS (
               SELECT 1 FROM user_projects up
               WHERE up.UserId = u.Id AND up.ProjectId = p.Id
             )
           )
         ORDER BY p.ProjectName ASC`,
        [allIds]
      );
      for (const pr of projRows) {
        const uid = Number(pr.user_id);
        const pname = String(pr.project_name || '').trim();
        if (!pname) continue;
        if (!projectMap.has(uid)) projectMap.set(uid, []);
        if (!projectMap.get(uid).includes(pname)) projectMap.get(uid).push(pname);
      }
    }

    const formatProjectDisplay = (uid) => {
      const list = projectMap.get(Number(uid)) || [];
      return list.length > 0 ? list.join(', ') : 'No Project Assigned';
    };

    // Fetch live DPR hover tooltip info for each assigned employee
    const dprHoverMap = new Map();
    const [[cfgRow]] = await getPool().query('SELECT cutoff_time, timezone FROM dpr_settings WHERE id = 1 LIMIT 1');
    const cutoffTime = cfgRow?.cutoff_time ? String(cfgRow.cutoff_time).slice(0, 8) : '21:00:00';
    const tz = cfgRow?.timezone || 'Asia/Kolkata';
    let todayStr = formatLocalDate(new Date());
    let currentTimeStr = '00:00:00';
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: tz,
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
      }).formatToParts(new Date());
      const g = (t) => parts.find((p) => p.type === t)?.value || '00';
      todayStr = `${g('year')}-${g('month')}-${g('day')}`;
      currentTimeStr = `${g('hour') === '24' ? '00' : g('hour')}:${g('minute')}:${g('second')}`;
    } catch {
      // keep local fallback
    }
    const isPastCutoff = currentTimeStr > cutoffTime;
    const [ty, tm, td] = todayStr.split('-').map(Number);
    const todayWoff = getWeeklyOffInfo(ty, tm, td).isWeeklyOff;
    const [[todayHol]] = await getPool().query('SELECT HolidayName FROM holidays WHERE HolidayDate = ? LIMIT 1', [todayStr]);

    const empIdList = empRows.map((r) => Number(r.Id));
    if (empIdList.length > 0) {
      const [allDprs] = await getPool().query(
        `SELECT d.id, d.user_id, d.report_date, d.work_description, d.submitted_at,
                p.ProjectName AS project_name
         FROM daily_progress_reports d
         LEFT JOIN projects p ON p.Id = d.project_id
         WHERE d.user_id IN (?) AND d.report_date <= ?
         ORDER BY d.report_date DESC, d.submitted_at DESC`,
        [empIdList, todayStr]
      );

      // Prefer today's DPR; otherwise most recent previous DPR (yesterday preferred automatically via DESC order)
      const bestByUser = new Map();
      const chosenIds = [];
      for (const d of allDprs) {
        const uid = Number(d.user_id);
        if (bestByUser.has(uid)) continue;
        const dk = d.report_date instanceof Date ? formatLocalDate(d.report_date) : String(d.report_date).slice(0, 10);
        bestByUser.set(uid, { ...d, report_date: dk });
        chosenIds.push(d.id);
      }

      const taskTitlesByDpr = new Map();
      if (chosenIds.length > 0) {
        const [tRows] = await getPool().query(
          `SELECT dt.dpr_id, t.title
           FROM daily_progress_report_tasks dt
           INNER JOIN chat_tasks t ON t.id = dt.task_id
           WHERE dt.dpr_id IN (?)
           ORDER BY t.title ASC`,
          [chosenIds]
        );
        for (const tr of tRows) {
          if (!taskTitlesByDpr.has(tr.dpr_id)) taskTitlesByDpr.set(tr.dpr_id, []);
          taskTitlesByDpr.get(tr.dpr_id).push(tr.title);
        }
      }

      const [todayLeaves] = await getPool().query(
        `SELECT UserId FROM leave_requests WHERE Status = 'Approved' AND StartDate <= ? AND EndDate >= ?`,
        [todayStr, todayStr]
      );
      const leaveSet = new Set(todayLeaves.map((l) => Number(l.UserId)));

      // Fetch active assigned tasks (BOTH individual & group) for each employee even if today's DPR is missing
      const activeTasksByUser = new Map();
      const [taskAssignRows] = await getPool().query(
        `SELECT a.assignee_user_id AS user_id, t.id AS task_id, t.title, t.due_date,
                a.status AS assignment_status, t.priority, g.group_name
         FROM chat_task_assignments a
         INNER JOIN chat_tasks t ON t.id = a.task_id
         LEFT JOIN chat_groups g ON g.id = t.group_id
         WHERE a.assignee_user_id IN (?)
         ORDER BY (a.status = 'Completed') ASC, t.due_date IS NULL ASC, t.due_date ASC, t.created_at DESC`,
        [empIdList]
      );
      for (const tr of taskAssignRows) {
        const uid = Number(tr.user_id);
        if (!activeTasksByUser.has(uid)) activeTasksByUser.set(uid, []);
        activeTasksByUser.get(uid).push({
          task_id: Number(tr.task_id),
          title: tr.title,
          due_date: tr.due_date ? String(tr.due_date).slice(0, 10) : null,
          status: tr.assignment_status || 'Not Started',
          priority: tr.priority || 'Medium',
          group_name: tr.group_name || null,
        });
      }

      for (const uid of empIdList) {
        const best = bestByUser.get(uid) || null;
        const hasToday = Boolean(best && best.report_date === todayStr);
        let todayStatus = 'Pending';
        if (hasToday) todayStatus = 'Present (Submitted Today)';
        else if (leaveSet.has(uid)) todayStatus = 'On Leave';
        else if (todayHol) todayStatus = 'Holiday';
        else if (todayWoff) todayStatus = 'WOFF';
        else if (isPastCutoff) todayStatus = 'Absent (Today DPR Missing)';
        else todayStatus = 'Pending (Today DPR Not Submitted)';

        const assignedTasksList = activeTasksByUser.get(uid) || [];
        const dprTaskTitles = best ? (taskTitlesByDpr.get(best.id) || []).join(', ') : '';

        dprHoverMap.set(uid, {
          current_working_project: best?.project_name || formatProjectDisplay(uid),
          assigned_task: dprTaskTitles || (assignedTasksList.length ? assignedTasksList.map((t) => t.title).join(', ') : '-'),
          assigned_tasks: assignedTasksList.slice(0, 5),
          total_assigned_tasks: assignedTasksList.length,
          latest_work_description: best?.work_description || '-',
          reporting_date: best?.report_date || '-',
          dpr_status: todayStatus,
          is_today: hasToday,
        });
      }
    }

    const assignedEmployees = empRows.map((r) => ({
      id: Number(r.Id),
      employee_name: r.EmployeeName,
      designation: r.Designation || 'Employee',
      project_names: projectMap.get(Number(r.Id)) || [],
      assigned_project_display: formatProjectDisplay(r.Id),
      profile_image_url: r.ProfileImageUrl || '',
      dpr_hover: dprHoverMap.get(Number(r.Id)) || {
        current_working_project: formatProjectDisplay(r.Id),
        assigned_task: '-',
        latest_work_description: '-',
        reporting_date: '-',
        dpr_status: 'Pending',
        is_today: false,
      },
    }));
    const validIds = new Set(assignedEmployees.map((e) => e.id));

    // Read from relational org_reporting_tree_nodes first
    const [relRows] = await getPool().query(
      `SELECT EmployeeUserId, ParentUserId, OrderIndex, UpdatedAt
       FROM org_reporting_tree_nodes
       WHERE ManagerUserId = ?
       ORDER BY ParentUserId ASC, OrderIndex ASC, Id ASC`,
      [managerId]
    );

    let savedNodes = [];
    let updatedAt = null;

    if (relRows.length > 0) {
      const seen = new Set();
      for (const r of relRows) {
        const uid = Number(r.EmployeeUserId);
        if (!validIds.has(uid) || seen.has(uid)) continue;
        seen.add(uid);
        const parentId = Number(r.ParentUserId);
        savedNodes.push({
          user_id: uid,
          parent_user_id: parentId === managerId || validIds.has(parentId) ? parentId : managerId,
          order_index: Number(r.OrderIndex || 0),
        });
        if (!updatedAt || (r.UpdatedAt && r.UpdatedAt > updatedAt)) {
          updatedAt = r.UpdatedAt;
        }
      }
    } else {
      // Backward-compatible fallback read from legacy org_reporting_trees.NodesJson
      const [[treeRow]] = await getPool().query(
        'SELECT NodesJson, UpdatedAt FROM org_reporting_trees WHERE ManagerUserId = ?',
        [managerId]
      );
      updatedAt = treeRow?.UpdatedAt || null;
      const rawNodes = safeParseNodes(treeRow?.NodesJson);
      const seen = new Set();
      for (const n of rawNodes) {
        const uid = Number(n?.user_id);
        if (!validIds.has(uid) || seen.has(uid)) continue;
        seen.add(uid);
        const parentId = n?.parent_user_id ? Number(n.parent_user_id) : managerId;
        savedNodes.push({
          user_id: uid,
          parent_user_id: parentId === managerId || validIds.has(parentId) ? parentId : managerId,
          order_index: Number.isFinite(Number(n?.order_index)) ? Number(n.order_index) : savedNodes.length,
        });
      }
    }

    res.json({
      manager: {
        id: Number(managerRow.Id),
        employee_name: managerRow.EmployeeName,
        designation: managerRow.Designation || 'Manager',
        project_names: projectMap.get(managerId) || [],
        assigned_project_display: formatProjectDisplay(managerId),
        profile_image_url: managerRow.ProfileImageUrl || '',
      },
      assigned_employees: assignedEmployees,
      saved_nodes: savedNodes,
      updated_at: updatedAt,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Save logged-in Admin's PRIVATE unlimited-depth Organization Reporting Tree (transactional)
router.put('/my-tree', requireAuth, requireRole('ADMIN'), async (req, res) => {
  try {
    const managerId = Number(req.user.id);
    const rawNodes = Array.isArray(req.body?.nodes) ? req.body.nodes : null;
    if (!rawNodes) {
      return res.status(400).json({ error: 'Tree nodes array is required.' });
    }

    const [[managerRow]] = await getPool().query(
      'SELECT Id, EmployeeName FROM users WHERE Id = ? AND IsDeleted = 0',
      [managerId]
    );
    if (!managerRow) {
      return res.status(404).json({ error: 'Manager account not found.' });
    }

    const [empRows] = await getPool().query(
      `SELECT Id FROM users
       WHERE IsDeleted = 0
         AND Id <> ?
         AND (
           ReportingManagerId = ?
           OR (ReportingManagerId IS NULL AND ReportingManager IS NOT NULL AND LOWER(TRIM(ReportingManager)) = LOWER(TRIM(?)))
         )`,
      [managerId, managerId, managerRow.EmployeeName]
    );
    const validIds = new Set(empRows.map((r) => Number(r.Id)));

    const seen = new Set();
    const cleaned = [];
    for (let idx = 0; idx < rawNodes.length; idx += 1) {
      const n = rawNodes[idx];
      const uid = Number(n?.user_id);
      if (uid === managerId) {
        return res.status(400).json({ error: 'The manager root node cannot be placed as a child.' });
      }
      if (!validIds.has(uid)) {
        return res.status(403).json({
          error: 'One or more employees are not assigned to your reporting tree.',
        });
      }
      if (seen.has(uid)) {
        return res.status(400).json({ error: 'Duplicate employee nodes are not allowed.' });
      }
      seen.add(uid);
      const parentId = n?.parent_user_id ? Number(n.parent_user_id) : managerId;
      if (parentId === uid) {
        return res.status(400).json({ error: 'An employee cannot be their own parent.' });
      }
      if (parentId !== managerId && !validIds.has(parentId)) {
        return res.status(400).json({ error: 'Invalid parent relationship in reporting tree.' });
      }
      cleaned.push({
        user_id: uid,
        parent_user_id: parentId,
        order_index: Number.isFinite(Number(n?.order_index)) ? Number(n.order_index) : idx,
      });
    }

    // Ensure every non-manager parent is actually present in the tree
    const treeIdSet = new Set(cleaned.map((n) => n.user_id));
    for (const n of cleaned) {
      if (n.parent_user_id !== managerId && !treeIdSet.has(n.parent_user_id)) {
        n.parent_user_id = managerId;
      }
    }

    if (hasCycle(cleaned)) {
      return res.status(400).json({ error: 'Circular reporting relationships are not allowed.' });
    }

    await withTransaction(async (conn) => {
      await conn.query('DELETE FROM org_reporting_tree_nodes WHERE ManagerUserId = ?', [managerId]);
      if (cleaned.length > 0) {
        const placeholders = cleaned.map(() => '(?, ?, ?, ?)').join(', ');
        const values = [];
        for (const n of cleaned) {
          values.push(managerId, n.user_id, n.parent_user_id, n.order_index);
        }
        await conn.query(
          `INSERT INTO org_reporting_tree_nodes (ManagerUserId, EmployeeUserId, ParentUserId, OrderIndex)
           VALUES ${placeholders}`,
          values
        );
      }
      // Keep legacy table mirrored for backward compatibility
      await conn.query(
        `INSERT INTO org_reporting_trees (ManagerUserId, NodesJson)
         VALUES (?, ?)
         ON DUPLICATE KEY UPDATE NodesJson = VALUES(NodesJson)`,
        [managerId, JSON.stringify(cleaned)]
      );
    });

    await recordAuditLog({
      actorUserId: managerId,
      actorName: managerRow.EmployeeName,
      category: 'ADMIN_CHANGE',
      actionType: 'SAVE_ORG_TREE',
      targetType: 'org_reporting_tree_nodes',
      targetId: String(managerId),
      summary: `Saved multi-level Organization Tree (${cleaned.length} employee node(s)).`,
    });

    emitAppSync({ scope: 'org-tree' });
    res.json({
      ok: true,
      saved_nodes: cleaned,
      updated_at: new Date().toISOString(),
      message: 'Organization Tree saved successfully.',
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
