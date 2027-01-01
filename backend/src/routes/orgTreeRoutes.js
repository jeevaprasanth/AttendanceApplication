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

// Resolve the single shared global Organization Tree owner ID (so all Admins view & edit the same tree!)
async function resolveCanonicalTreeOwnerId(executor, fallbackAdminId) {
  const [[nodeOwner]] = await executor.query(
    `SELECT ManagerUserId, COUNT(*) AS cnt
     FROM org_reporting_tree_nodes
     GROUP BY ManagerUserId
     ORDER BY cnt DESC, MAX(UpdatedAt) DESC
     LIMIT 1`
  );
  if (nodeOwner?.ManagerUserId) return Number(nodeOwner.ManagerUserId);
  const [[treeOwner]] = await executor.query(
    `SELECT ManagerUserId
     FROM org_reporting_trees
     ORDER BY (RootUserId IS NOT NULL) DESC, UpdatedAt DESC
     LIMIT 1`
  );
  if (treeOwner?.ManagerUserId) return Number(treeOwner.ManagerUserId);
  return Number(fallbackAdminId);
}

// Update flexible Organization Tree Root (shared globally across all authorized Admins!)
router.put('/root', requireAuth, requireRole('ADMIN'), async (req, res) => {
  try {
    const authAdminId = Number(req.user.id);
    const managerId = await resolveCanonicalTreeOwnerId(getPool(), authAdminId);
    const rawRoot = req.body?.root_user_id;
    const [[prevCfg]] = await getPool().query(
      'SELECT RootUserId FROM org_reporting_trees WHERE ManagerUserId = ? LIMIT 1',
      [managerId]
    );
    const prevRootId = prevCfg?.RootUserId ? Number(prevCfg.RootUserId) : null;

    if (rawRoot === null || rawRoot === '' || rawRoot === undefined) {
      await getPool().query(
        `INSERT INTO org_reporting_trees (ManagerUserId, NodesJson, RootUserId)
         VALUES (?, '[]', NULL)
         ON DUPLICATE KEY UPDATE RootUserId = NULL`,
        [managerId]
      );
      emitAppSync({ scope: 'org-tree' });
      return res.json({ ok: true, root_user_id: null, root_name: null });
    }

    const rootUserId = Number(rawRoot);
    if (!Number.isInteger(rootUserId) || rootUserId <= 0) {
      return res.status(400).json({ error: 'Invalid root employee ID.' });
    }
    const [[target]] = await getPool().query(
      "SELECT Id, EmployeeName FROM users WHERE Id = ? AND IsDeleted = 0 AND UPPER(COALESCE(Status, 'ACTIVE')) = 'ACTIVE' LIMIT 1",
      [rootUserId]
    );
    if (!target) return res.status(404).json({ error: 'Selected root employee not found or inactive.' });

    await withTransaction(async (conn) => {
      await conn.query(
        `INSERT INTO org_reporting_trees (ManagerUserId, NodesJson, RootUserId)
         VALUES (?, '[]', ?)
         ON DUPLICATE KEY UPDATE RootUserId = VALUES(RootUserId)`,
        [managerId, rootUserId]
      );
      // Preserve existing subordinates when changing root:
      // 1) If new root was previously a child node, promote its direct children to keep tree connected.
      // 2) Reparent direct children of the previous root to the new root.
      if (prevRootId && prevRootId !== rootUserId) {
        await conn.query(
          'UPDATE org_reporting_tree_nodes SET ParentUserId = ? WHERE ManagerUserId = ? AND ParentUserId = ?',
          [rootUserId, managerId, prevRootId]
        );
      }
      await conn.query(
        'UPDATE org_reporting_tree_nodes SET ParentUserId = ? WHERE ManagerUserId = ? AND ParentUserId = ?',
        [rootUserId, managerId, rootUserId]
      );
      await conn.query(
        'DELETE FROM org_reporting_tree_nodes WHERE ManagerUserId = ? AND EmployeeUserId = ?',
        [managerId, rootUserId]
      );
      const [relRows] = await conn.query(
        `SELECT EmployeeUserId, ParentUserId, OrderIndex
         FROM org_reporting_tree_nodes
         WHERE ManagerUserId = ?
         ORDER BY ParentUserId ASC, OrderIndex ASC, Id ASC`,
        [managerId]
      );
      const mirrored = relRows.map((r) => ({
        user_id: Number(r.EmployeeUserId),
        parent_user_id: Number(r.ParentUserId),
        order_index: Number(r.OrderIndex || 0),
      }));
      await conn.query(
        'UPDATE org_reporting_trees SET NodesJson = ? WHERE ManagerUserId = ?',
        [JSON.stringify(mirrored), managerId]
      );
    });
    emitAppSync({ scope: 'org-tree' });
    res.json({ ok: true, root_user_id: rootUserId, root_name: target.EmployeeName });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Fetch SHARED Organization Reporting Tree (ADMIN-ONLY, task hover STRICTLY private per authenticated Admin!)
router.get('/my-tree', requireAuth, requireRole('ADMIN'), async (req, res) => {
  try {
    const authAdminId = Number(req.user.id);
    const managerId = await resolveCanonicalTreeOwnerId(getPool(), authAdminId);

    // Read explicitly saved root ONLY — never auto-assign logged-in Admin as root!
    const [[rootCfg]] = await getPool().query(
      'SELECT RootUserId FROM org_reporting_trees WHERE ManagerUserId = ? LIMIT 1',
      [managerId]
    );
    const effectiveRootId = rootCfg?.RootUserId ? Number(rootCfg.RootUserId) : null;

    let managerRow = null;
    if (effectiveRootId) {
      const [[r]] = await getPool().query(
        `SELECT Id, EmployeeName, PSNumber, Designation, ProfileImageUrl
         FROM users
         WHERE Id = ? AND IsDeleted = 0 AND UPPER(COALESCE(Status, 'ACTIVE')) = 'ACTIVE'
         LIMIT 1`,
        [effectiveRootId]
      );
      managerRow = r || null;
    }

    // Include ALL active eligible accounts (Admins, Managers, Users, and logged-in Admin!)
    const [empRows] = await getPool().query(
      `SELECT u.Id, u.EmployeeName, u.PSNumber, u.Designation, u.ProfileImageUrl, r.RoleName
       FROM users u
       LEFT JOIN roles r ON r.Id = u.RoleId
       WHERE u.IsDeleted = 0 AND UPPER(COALESCE(u.Status, 'ACTIVE')) = 'ACTIVE'
       ORDER BY u.EmployeeName ASC`
    );

    const eligibleRoots = empRows.map((u) => ({
      id: Number(u.Id),
      employee_name: u.EmployeeName,
      ps_number: u.PSNumber || '',
      designation: u.Designation || '',
      role_name: u.RoleName || 'USER',
    }));

    // Fetch dynamic project assignments for all employees (multi-project safe)
    const allIds = [...new Set(empRows.map((r) => Number(r.Id)))];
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
           WHERE dt.dpr_id IN (?) AND t.created_by = ?
           ORDER BY t.title ASC`,
          [chosenIds, authAdminId]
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

      // Fetch active assigned tasks strictly created by the CURRENT authenticated Admin only!
      const activeTasksByUser = new Map();
      const [taskAssignRows] = await getPool().query(
        `SELECT a.assignee_user_id AS user_id, t.id AS task_id, t.title, t.due_date,
                a.status AS assignment_status, t.priority, g.group_name
         FROM chat_task_assignments a
         INNER JOIN chat_tasks t ON t.id = a.task_id
         LEFT JOIN chat_groups g ON g.id = t.group_id
         WHERE a.assignee_user_id IN (?) AND t.created_by = ?
         ORDER BY (a.status = 'Completed') ASC, t.due_date IS NULL ASC, t.due_date ASC, t.created_at DESC`,
        [empIdList, authAdminId]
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

        // Compute prioritized pulsing task indicator (Red > Orange <24h > Yellow > Cyan > Blue > Green)
        let taskIndicator = null;
        const nowMs = Date.now();
        for (const t of assignedTasksList) {
          const st = String(t.status || 'Not Started');
          if (st === 'Completed') {
            if (!taskIndicator) taskIndicator = { color: 'bg-emerald-500', label: 'Task Completed', priority: 1 };
            continue;
          }
          if (t.due_date) {
            const dueMs = new Date(`${t.due_date}T23:59:59+05:30`).getTime();
            const diffMs = dueMs - nowMs;
            if (diffMs < 0) {
              taskIndicator = { color: 'bg-rose-500', label: `Overdue: ${t.title}`, priority: 6 };
              break;
            }
            if (diffMs <= 24 * 60 * 60 * 1000 && (!taskIndicator || taskIndicator.priority < 5)) {
              taskIndicator = { color: 'bg-orange-500', label: `Due within 24h: ${t.title}`, priority: 5 };
              continue;
            }
          }
          if (st === 'In Progress' && (!taskIndicator || taskIndicator.priority < 4)) {
            taskIndicator = { color: 'bg-amber-400', label: `In Progress: ${t.title}`, priority: 4 };
          } else if (st === 'Accepted' && (!taskIndicator || taskIndicator.priority < 3)) {
            taskIndicator = { color: 'bg-cyan-500', label: `Accepted: ${t.title}`, priority: 3 };
          } else if (!taskIndicator || taskIndicator.priority < 2) {
            taskIndicator = { color: 'bg-blue-500', label: `Assigned (Not Accepted): ${t.title}`, priority: 2 };
          }
        }

        dprHoverMap.set(uid, {
          current_working_project: best?.project_name || formatProjectDisplay(uid),
          assigned_task: dprTaskTitles || (assignedTasksList.length ? assignedTasksList.map((t) => t.title).join(', ') : '-'),
          assigned_tasks: assignedTasksList.slice(0, 5),
          total_assigned_tasks: assignedTasksList.length,
          task_indicator: taskIndicator,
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
      ps_number: r.PSNumber || '',
      role_name: r.RoleName || 'USER',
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
        if (!validIds.has(uid) || seen.has(uid) || (effectiveRootId && uid === effectiveRootId)) continue;
        seen.add(uid);
        const parentId = Number(r.ParentUserId);
        const fallbackParent = effectiveRootId || parentId;
        savedNodes.push({
          user_id: uid,
          parent_user_id: (effectiveRootId && parentId === effectiveRootId) || validIds.has(parentId) ? parentId : fallbackParent,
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
        if (!validIds.has(uid) || seen.has(uid) || (effectiveRootId && uid === effectiveRootId)) continue;
        seen.add(uid);
        const parentId = n?.parent_user_id ? Number(n.parent_user_id) : effectiveRootId;
        savedNodes.push({
          user_id: uid,
          parent_user_id: (effectiveRootId && parentId === effectiveRootId) || validIds.has(parentId) ? parentId : effectiveRootId,
          order_index: Number.isFinite(Number(n?.order_index)) ? Number(n.order_index) : savedNodes.length,
        });
      }
    }

    res.json({
      root_user_id: managerRow ? Number(managerRow.Id) : null,
      eligible_roots: eligibleRoots,
      manager: managerRow
        ? {
            id: Number(managerRow.Id),
            employee_name: managerRow.EmployeeName,
            ps_number: managerRow.PSNumber || '',
            designation: managerRow.Designation || 'Root',
            project_names: projectMap.get(Number(managerRow.Id)) || [],
            assigned_project_display: formatProjectDisplay(managerRow.Id),
            profile_image_url: managerRow.ProfileImageUrl || '',
          }
        : null,
      assigned_employees: assignedEmployees,
      saved_nodes: savedNodes,
      updated_at: updatedAt,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Save SHARED global Organization Reporting Tree (transactional, any authorized Admin)
router.put('/my-tree', requireAuth, requireRole('ADMIN'), async (req, res) => {
  try {
    const authAdminId = Number(req.user.id);
    const managerId = await resolveCanonicalTreeOwnerId(getPool(), authAdminId);
    const rawNodes = Array.isArray(req.body?.nodes) ? req.body.nodes : null;
    if (!rawNodes) {
      return res.status(400).json({ error: 'Tree nodes array is required.' });
    }

    const [[actorRow]] = await getPool().query(
      'SELECT Id, EmployeeName FROM users WHERE Id = ? AND IsDeleted = 0',
      [authAdminId]
    );
    if (!actorRow) {
      return res.status(404).json({ error: 'Admin account not found.' });
    }

    const [[rootCfg]] = await getPool().query(
      'SELECT RootUserId FROM org_reporting_trees WHERE ManagerUserId = ? LIMIT 1',
      [managerId]
    );
    const effectiveRootId = rootCfg?.RootUserId ? Number(rootCfg.RootUserId) : null;
    if (!effectiveRootId && rawNodes.length > 0) {
      return res.status(400).json({ error: 'Please select a root employee before saving the Organization Tree.' });
    }

    const [empRows] = await getPool().query(
      `SELECT Id FROM users
       WHERE IsDeleted = 0 AND UPPER(COALESCE(Status, 'ACTIVE')) = 'ACTIVE'`
    );
    const validIds = new Set(empRows.map((r) => Number(r.Id)));

    const seen = new Set();
    const cleaned = [];
    for (let idx = 0; idx < rawNodes.length; idx += 1) {
      const n = rawNodes[idx];
      const uid = Number(n?.user_id);
      if (effectiveRootId && uid === effectiveRootId) {
        return res.status(400).json({ error: 'The root employee node cannot be placed as a child.' });
      }
      if (!validIds.has(uid)) {
        return res.status(403).json({
          error: 'One or more selected employees are invalid or inactive.',
        });
      }
      if (seen.has(uid)) {
        return res.status(400).json({ error: 'Duplicate employee nodes are not allowed.' });
      }
      seen.add(uid);
      const parentId = n?.parent_user_id ? Number(n.parent_user_id) : effectiveRootId;
      if (parentId === uid) {
        return res.status(400).json({ error: 'An employee cannot be their own parent.' });
      }
      if (parentId !== effectiveRootId && !validIds.has(parentId)) {
        return res.status(400).json({ error: 'Invalid parent relationship in reporting tree.' });
      }
      cleaned.push({
        user_id: uid,
        parent_user_id: parentId,
        order_index: Number.isFinite(Number(n?.order_index)) ? Number(n.order_index) : idx,
      });
    }

    // Ensure every non-root parent is actually present in the tree
    const treeIdSet = new Set(cleaned.map((n) => n.user_id));
    for (const n of cleaned) {
      if (effectiveRootId && n.parent_user_id !== effectiveRootId && !treeIdSet.has(n.parent_user_id)) {
        n.parent_user_id = effectiveRootId;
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
      actorUserId: authAdminId,
      actorName: actorRow.EmployeeName,
      category: 'ADMIN_CHANGE',
      actionType: 'SAVE_ORG_TREE',
      targetType: 'org_reporting_tree_nodes',
      targetId: String(managerId),
      summary: `Saved shared Organization Tree (${cleaned.length} employee node(s)).`,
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
