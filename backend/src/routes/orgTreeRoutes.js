import express from 'express';
import { getPool, withTransaction } from '../config/db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { recordAuditLog } from './settingsRoutes.js';
import { emitAppSync } from '../socket/communicationSocket.js';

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

    const assignedEmployees = empRows.map((r) => ({
      id: Number(r.Id),
      employee_name: r.EmployeeName,
      designation: r.Designation || 'Employee',
      project_names: projectMap.get(Number(r.Id)) || [],
      assigned_project_display: formatProjectDisplay(r.Id),
      profile_image_url: r.ProfileImageUrl || '',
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
