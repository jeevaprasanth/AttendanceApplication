import express from 'express';
import multer from 'multer';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getPool, withTransaction } from '../config/db.js';
import { requireAuth, requirePasswordChanged } from '../middleware/auth.js';
import {
  emitToConversation,
  emitToUser,
  getBusyUserIds,
  getOnlineUserIds,
  getUserPresence,
  isUserOnline,
} from '../socket/communicationSocket.js';

const router = express.Router();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CHAT_STORAGE_ROOT = path.resolve(__dirname, '../../storage/chat_uploads');

const MAX_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB
const ALLOWED_EXTS = new Set([
  '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.csv', '.txt', '.ppt', '.pptx',
  '.png', '.jpg', '.jpeg', '.webp', '.gif', '.zip', '.rar',
]);

function getMonthFolder() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    const dir = path.join(CHAT_STORAGE_ROOT, getMonthFolder());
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

function isAdminRole(user) {
  return String(user?.role_name || '').trim().toUpperCase() === 'ADMIN';
}

const GROUP_AVATAR_DIR = path.join(CHAT_STORAGE_ROOT, 'group_avatars');
const GROUP_AVATAR_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);
const groupAvatarUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.mkdirSync(GROUP_AVATAR_DIR, { recursive: true });
      cb(null, GROUP_AVATAR_DIR);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      cb(null, `grp-${crypto.randomUUID()}${GROUP_AVATAR_EXTS.has(ext) ? ext : '.png'}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!GROUP_AVATAR_EXTS.has(ext)) {
      return cb(new Error('Only JPG, PNG, WEBP, or GIF images are allowed for group pictures.'));
    }
    return cb(null, true);
  },
});

async function assertParticipant(conversationId, userId) {
  const [[row]] = await getPool().query(
    'SELECT id FROM chat_participants WHERE conversation_id = ? AND user_id = ? LIMIT 1',
    [Number(conversationId), Number(userId)]
  );
  return Boolean(row);
}

async function ensureSelfConversation(userId) {
  const uid = Number(userId);
  const pairKey = `${uid}_${uid}`;
  const [[existing]] = await getPool().query(
    'SELECT id FROM chat_conversations WHERE pair_key = ? LIMIT 1',
    [pairKey]
  );
  if (existing?.id) return existing.id;

  return withTransaction(async (conn) => {
    const [[again]] = await conn.query(
      'SELECT id FROM chat_conversations WHERE pair_key = ? LIMIT 1',
      [pairKey]
    );
    if (again?.id) return again.id;
    const [ins] = await conn.query(
      "INSERT INTO chat_conversations (conversation_type, pair_key) VALUES ('SELF', ?)",
      [pairKey]
    );
    await conn.query(
      'INSERT IGNORE INTO chat_participants (conversation_id, user_id) VALUES (?, ?)',
      [ins.insertId, uid]
    );
    return ins.insertId;
  });
}

async function insertMessageAndReceipts(connOrPool, { conversationId, senderId, messageType = 'TEXT', text = null }) {
  const [ins] = await connOrPool.query(
    `INSERT INTO chat_messages (conversation_id, sender_id, message_type, message_text)
     VALUES (?, ?, ?, ?)`,
    [Number(conversationId), Number(senderId), messageType, text]
  );
  const messageId = ins.insertId;

  await connOrPool.query('UPDATE chat_conversations SET updated_at = NOW() WHERE id = ?', [
    Number(conversationId),
  ]);

  // Unhide conversation if previously deleted by any participant
  await connOrPool.query(
    'UPDATE chat_conversation_preferences SET is_hidden = 0 WHERE conversation_id = ?',
    [Number(conversationId)]
  );

  // Create per-recipient delivery receipts
  const [parts] = await connOrPool.query(
    'SELECT user_id FROM chat_participants WHERE conversation_id = ? AND user_id <> ?',
    [Number(conversationId), Number(senderId)]
  );
  for (const p of parts) {
    const rid = Number(p.user_id);
    const delivered = isUserOnline(rid);
    await connOrPool.query(
      `INSERT IGNORE INTO chat_message_receipts (message_id, recipient_id, delivered_at)
       VALUES (?, ?, ${delivered ? 'NOW(3)' : 'NULL'})`,
      [messageId, rid]
    );
  }
  return messageId;
}

// ---------- 1. SEARCH EMPLOYEES (never dumped by default in sidebar) ----------
router.get('/employees', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const q = String(req.query.q || '').trim().toLowerCase();
    const params = [Number(req.user.id)];
    let searchSql = '';
    if (q) {
      searchSql = ' AND (LOWER(u.EmployeeName) LIKE ? OR LOWER(u.PSNumber) LIKE ? OR LOWER(u.Designation) LIKE ?)';
      const like = `%${q}%`;
      params.push(like, like, like);
    }
    const [rows] = await getPool().query(
      `SELECT u.Id AS id, u.EmployeeName AS employee_name, u.PSNumber AS ps_number,
              u.Designation AS designation, u.ProfileImageUrl AS profile_image_url,
              d.DepartmentName AS department_name, r.RoleName AS role_name
       FROM users u
       INNER JOIN departments d ON d.Id = u.DepartmentId
       INNER JOIN roles r ON r.Id = u.RoleId
       WHERE u.IsDeleted = 0 AND u.Status = 'Active' AND u.Id <> ?${searchSql}
       ORDER BY u.EmployeeName ASC`,
      params
    );
    res.json({
      employees: rows.map((e) => ({
        ...e,
        presence: getUserPresence(e.id),
        online: isUserOnline(e.id),
      })),
      onlineUserIds: getOnlineUserIds(),
      busyUserIds: getBusyUserIds(),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- 2. CONVERSATIONS (auto-includes "You" self-chat + prefs) ----------
router.get('/conversations', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    await ensureSelfConversation(userId);

    const [[userSettings]] = await getPool().query(
      'SELECT global_bg_value FROM chat_user_settings WHERE user_id = ?',
      [userId]
    );

    const [convRows] = await getPool().query(
      `SELECT c.id, c.conversation_type, c.pair_key, c.created_at, c.updated_at,
              cp.last_read_message_id,
              g.id AS group_id, g.group_name, g.description AS group_description,
              g.owner_user_id,
              COALESCE(pref.is_pinned, 0) AS is_pinned,
              COALESCE(pref.is_favorite, 0) AS is_favorite,
              COALESCE(pref.is_hidden, 0) AS is_hidden,
              COALESCE(pref.mark_unread, 0) AS mark_unread,
              pref.bg_value
       FROM chat_conversations c
       INNER JOIN chat_participants cp ON cp.conversation_id = c.id AND cp.user_id = ?
       LEFT JOIN chat_groups g ON g.conversation_id = c.id AND g.deleted_at IS NULL
       LEFT JOIN chat_conversation_preferences pref
              ON pref.conversation_id = c.id AND pref.user_id = ?
       WHERE COALESCE(pref.is_hidden, 0) = 0
       ORDER BY c.updated_at DESC, c.id DESC`,
      [userId, userId]
    );

    const results = [];
    for (const c of convRows) {
      const [partRows] = await getPool().query(
        `SELECT u.Id AS id, u.EmployeeName AS employee_name, u.PSNumber AS ps_number,
                u.Designation AS designation, u.ProfileImageUrl AS profile_image_url
         FROM chat_participants cp
         INNER JOIN users u ON u.Id = cp.user_id
         WHERE cp.conversation_id = ? AND u.IsDeleted = 0`,
        [c.id]
      );
      const otherUsers = partRows.filter((p) => Number(p.id) !== userId);
      const primaryPartner = otherUsers[0] || partRows[0] || null;

      const [[lastMsg]] = await getPool().query(
        `SELECT m.id, m.sender_id, m.message_type, m.message_text, m.created_at,
                u.EmployeeName AS sender_name
         FROM chat_messages m
         INNER JOIN users u ON u.Id = m.sender_id
         LEFT JOIN chat_message_hides h ON h.message_id = m.id AND h.user_id = ?
         WHERE m.conversation_id = ? AND m.deleted_at IS NULL AND h.id IS NULL
         ORDER BY m.id DESC
         LIMIT 1`,
        [userId, c.id]
      );

      if (c.conversation_type === 'GROUP' && !c.group_id) {
        continue;
      }
      // Show PRIVATE conversation only if self/group OR has at least 1 message
      if (c.conversation_type === 'PRIVATE' && !lastMsg && Number(c.is_favorite) === 0 && Number(c.is_pinned) === 0) {
        // Still allow viewing if opened via search; just keep clean list
        continue;
      }

      const [[unreadRow]] = await getPool().query(
        `SELECT COUNT(*) AS cnt
         FROM chat_messages
         WHERE conversation_id = ?
           AND deleted_at IS NULL
           AND sender_id <> ?
           AND id > COALESCE(?, 0)`,
        [c.id, userId, c.last_read_message_id || 0]
      );

      const isSelf = c.conversation_type === 'SELF';
      const partnerPresence = isSelf
        ? getUserPresence(userId)
        : c.conversation_type === 'GROUP'
        ? otherUsers.some((u) => getUserPresence(u.id) === 'BUSY')
          ? 'BUSY'
          : otherUsers.some((u) => isUserOnline(u.id))
          ? 'ONLINE'
          : 'OFFLINE'
        : primaryPartner
        ? getUserPresence(primaryPartner.id)
        : 'OFFLINE';

      results.push({
        id: c.id,
        conversation_type: c.conversation_type,
        group_id: c.group_id || null,
        group_name: c.group_name || null,
        group_description: c.group_description || null,
        owner_user_id: c.owner_user_id || null,
        display_name:
          c.conversation_type === 'GROUP'
            ? c.group_name || 'Group'
            : isSelf
            ? 'You'
            : primaryPartner?.employee_name || 'Employee',
        subtitle:
          c.conversation_type === 'GROUP'
            ? `${partRows.length} members`
            : isSelf
            ? 'Personal notes & files'
            : primaryPartner?.designation || '',
        avatar_url:
          c.conversation_type === 'GROUP' ? '' : primaryPartner?.profile_image_url || '',
        presence: partnerPresence,
        online: partnerPresence !== 'OFFLINE',
        is_pinned: Boolean(c.is_pinned),
        is_favorite: Boolean(c.is_favorite),
        mark_unread: Boolean(c.mark_unread),
        bg_value: c.bg_value || null,
        participants: partRows.map((p) => ({
          ...p,
          presence: getUserPresence(p.id),
          online: isUserOnline(p.id),
        })),
        last_message: lastMsg || null,
        unread_count: isSelf ? 0 : Math.max(Number(unreadRow?.cnt || 0), c.mark_unread ? 1 : 0),
        updated_at: lastMsg?.created_at || c.updated_at || c.created_at,
      });
    }

    results.sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
    res.json({
      conversations: results,
      global_bg_value: userSettings?.global_bg_value || null,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- 3. FIND OR CREATE 1:1 CONVERSATION ----------
router.post('/conversations/private', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const targetId = Number(req.body?.targetUserId);
    if (!targetId) return res.status(400).json({ error: 'targetUserId is required.' });

    if (targetId === userId) {
      const selfId = await ensureSelfConversation(userId);
      return res.status(200).json({ conversationId: selfId });
    }

    const pairKey = `${Math.min(userId, targetId)}_${Math.max(userId, targetId)}`;
    const convId = await withTransaction(async (conn) => {
      const [[existing]] = await conn.query(
        'SELECT id FROM chat_conversations WHERE pair_key = ? LIMIT 1',
        [pairKey]
      );
      if (existing?.id) {
        await conn.query(
          'UPDATE chat_conversation_preferences SET is_hidden = 0 WHERE conversation_id = ? AND user_id = ?',
          [existing.id, userId]
        );
        return existing.id;
      }
      const [ins] = await conn.query(
        "INSERT INTO chat_conversations (conversation_type, pair_key) VALUES ('PRIVATE', ?)",
        [pairKey]
      );
      await conn.query(
        'INSERT IGNORE INTO chat_participants (conversation_id, user_id) VALUES (?, ?), (?, ?)',
        [ins.insertId, userId, ins.insertId, targetId]
      );
      return ins.insertId;
    });

    const [[partner]] = await getPool().query(
      'SELECT Id AS id, EmployeeName AS employee_name, Designation AS designation, ProfileImageUrl AS profile_image_url FROM users WHERE Id = ?',
      [targetId]
    );
    res.status(201).json({
      conversationId: convId,
      conversation: {
        id: convId,
        conversation_type: 'PRIVATE',
        display_name: partner?.employee_name || 'Employee',
        subtitle: partner?.designation || '',
        avatar_url: partner?.profile_image_url || '',
        presence: getUserPresence(targetId),
        participants: [
          { id: userId, employee_name: req.user.full_name || req.user.employee_name },
          { ...(partner || { id: targetId }), presence: getUserPresence(targetId) },
        ],
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- 4. THREE-DOT CONVERSATION PREFERENCES ----------
router.patch('/conversations/:id/preferences', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const convId = Number(req.params.id);
    if (!(await assertParticipant(convId, userId))) {
      return res.status(403).json({ error: 'Access denied.' });
    }
    const { is_pinned, is_favorite, is_hidden, mark_unread, bg_value } = req.body || {};

    await getPool().query(
      `INSERT INTO chat_conversation_preferences (user_id, conversation_id, is_pinned, is_favorite, is_hidden, mark_unread, bg_value)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         is_pinned   = IF(? IS NOT NULL, ?, is_pinned),
         pinned_at   = IF(? = 1, NOW(3), pinned_at),
         is_favorite = IF(? IS NOT NULL, ?, is_favorite),
         is_hidden   = IF(? IS NOT NULL, ?, is_hidden),
         mark_unread = IF(? IS NOT NULL, ?, mark_unread),
         bg_value    = IF(? IS NOT NULL, NULLIF(?, ''), bg_value)`,
      [
        userId, convId,
        is_pinned ? 1 : 0, is_favorite ? 1 : 0, is_hidden ? 1 : 0, mark_unread ? 1 : 0, bg_value || null,
        is_pinned !== undefined ? 1 : null, is_pinned ? 1 : 0,
        is_pinned ? 1 : 0,
        is_favorite !== undefined ? 1 : null, is_favorite ? 1 : 0,
        is_hidden !== undefined ? 1 : null, is_hidden ? 1 : 0,
        mark_unread !== undefined ? 1 : null, mark_unread ? 1 : 0,
        bg_value !== undefined ? 1 : null, bg_value === null ? '' : String(bg_value),
      ]
    );

    if (mark_unread === false) {
      const [[maxRow]] = await getPool().query(
        'SELECT MAX(id) AS maxId FROM chat_messages WHERE conversation_id = ?',
        [convId]
      );
      if (maxRow?.maxId) {
        await getPool().query(
          'UPDATE chat_participants SET last_read_message_id = GREATEST(COALESCE(last_read_message_id, 0), ?) WHERE conversation_id = ? AND user_id = ?',
          [maxRow.maxId, convId, userId]
        );
      }
    }

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Global chat background preference
router.patch('/settings/background', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const val = req.body?.global_bg_value ? String(req.body.global_bg_value) : null;
    await getPool().query(
      `INSERT INTO chat_user_settings (user_id, global_bg_value) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE global_bg_value = VALUES(global_bg_value)`,
      [userId, val]
    );
    res.json({ ok: true, global_bg_value: val });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- 5. CREATE GROUP (ADMIN ONLY) ----------
router.post('/groups', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    if (!isAdminRole(req.user)) {
      return res.status(403).json({ error: 'Only Admin users can create groups.' });
    }
    const userId = Number(req.user.id);
    const groupName = String(req.body?.group_name || '').trim();
    const description = String(req.body?.description || '').trim() || null;
    const memberIds = Array.isArray(req.body?.member_ids)
      ? [...new Set(req.body.member_ids.map(Number).filter(Boolean))]
      : [];
    if (!groupName) return res.status(400).json({ error: 'Group name is required.' });
    if (!memberIds.includes(userId)) memberIds.push(userId);

    const created = await withTransaction(async (conn) => {
      const [convIns] = await conn.query(
        "INSERT INTO chat_conversations (conversation_type, pair_key) VALUES ('GROUP', NULL)"
      );
      const convId = convIns.insertId;
      const [grpIns] = await conn.query(
        'INSERT INTO chat_groups (conversation_id, group_name, description, owner_user_id) VALUES (?, ?, ?, ?)',
        [convId, groupName, description, userId]
      );
      const grpId = grpIns.insertId;
      for (const mid of memberIds) {
        await conn.query('INSERT IGNORE INTO chat_participants (conversation_id, user_id) VALUES (?, ?)', [convId, mid]);
        await conn.query('INSERT IGNORE INTO chat_group_members (group_id, user_id) VALUES (?, ?)', [grpId, mid]);
      }
      return { conversationId: convId, groupId: grpId };
    });

    for (const mid of memberIds) {
      emitToUser(mid, 'comm:conversation_created', { conversationId: created.conversationId });
    }
    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- 5B. GET GROUP DETAILS & MEMBER LIST (READ-ONLY FOR MEMBERS, MANAGE FOR ADMIN) ----------
router.get('/groups/:groupId', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const groupId = Number(req.params.groupId);
    if (!Number.isInteger(groupId) || groupId <= 0) {
      return res.status(400).json({ error: 'Invalid group ID.' });
    }
    const admin = isAdminRole(req.user);

    const [[group]] = await getPool().query(
      `SELECT id, conversation_id, group_name, description, owner_user_id, group_avatar_path, created_at
       FROM chat_groups
       WHERE id = ? AND deleted_at IS NULL
       LIMIT 1`,
      [groupId]
    );
    if (!group) return res.status(404).json({ error: 'Group not found.' });

    const isMember = await assertParticipant(group.conversation_id, userId);
    if (!isMember && !admin) {
      return res.status(403).json({ error: 'Access denied to this group.' });
    }

    const [members] = await getPool().query(
      `SELECT DISTINCT u.Id AS id, u.EmployeeName AS employee_name, u.PSNumber AS ps_number,
              u.Designation AS designation, u.ProfileImageUrl AS profile_image_url,
              r.RoleName AS role_name
       FROM chat_group_members gm
       INNER JOIN users u ON u.Id = gm.user_id
       LEFT JOIN roles r ON r.Id = u.RoleId
       WHERE gm.group_id = ? AND gm.left_at IS NULL AND u.IsDeleted = 0
       ORDER BY u.EmployeeName ASC`,
      [groupId]
    );

    const membersWithPresence = members.map((m) => ({
      ...m,
      presence: getUserPresence(m.id),
    }));

    res.json({
      isAdmin: admin,
      group: {
        id: group.id,
        conversation_id: group.conversation_id,
        group_name: group.group_name,
        description: group.description || '',
        owner_user_id: group.owner_user_id,
        group_avatar_url: group.group_avatar_path ? `/communication/groups/${group.id}/avatar` : '',
        total_members: membersWithPresence.length,
        created_at: group.created_at,
      },
      members: membersWithPresence,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- 5C. EDIT GROUP DETAILS (ADMIN ONLY) ----------
router.patch('/groups/:groupId', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    if (!isAdminRole(req.user)) {
      return res.status(403).json({ error: 'Only Admin users can edit groups.' });
    }
    const groupId = Number(req.params.groupId);
    const groupName = req.body?.group_name !== undefined ? String(req.body.group_name).trim() : null;
    const description = req.body?.description !== undefined ? String(req.body.description).trim() || null : undefined;

    const [[group]] = await getPool().query(
      'SELECT id, conversation_id, group_name, description FROM chat_groups WHERE id = ? AND deleted_at IS NULL LIMIT 1',
      [groupId]
    );
    if (!group) return res.status(404).json({ error: 'Group not found.' });

    const nextName = groupName !== null ? groupName : group.group_name;
    if (!nextName) return res.status(400).json({ error: 'Group name cannot be empty.' });
    const nextDesc = description !== undefined ? description : group.description;

    await getPool().query(
      'UPDATE chat_groups SET group_name = ?, description = ?, updated_at = NOW(3) WHERE id = ?',
      [nextName, nextDesc, groupId]
    );

    const payload = { groupId, conversationId: group.conversation_id, group_name: nextName, description: nextDesc || '' };
    emitToConversation(group.conversation_id, 'comm:group_updated', payload);
    res.json({ ok: true, ...payload });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- 5D. GROUP PICTURE UPLOAD & SERVE (UPLOAD: ADMIN ONLY) ----------
router.post(
  '/groups/:groupId/avatar',
  requireAuth,
  requirePasswordChanged,
  groupAvatarUpload.single('avatar'),
  async (req, res) => {
    try {
      if (!isAdminRole(req.user)) {
        if (req.file?.path) fs.unlink(req.file.path, () => {});
        return res.status(403).json({ error: 'Only Admin users can change the group picture.' });
      }
      const groupId = Number(req.params.groupId);
      const [[group]] = await getPool().query(
        'SELECT id, conversation_id FROM chat_groups WHERE id = ? AND deleted_at IS NULL LIMIT 1',
        [groupId]
      );
      if (!group) {
        if (req.file?.path) fs.unlink(req.file.path, () => {});
        return res.status(404).json({ error: 'Group not found.' });
      }
      if (!req.file) return res.status(400).json({ error: 'Image file is required.' });

      await getPool().query(
        'UPDATE chat_groups SET group_avatar_path = ?, updated_at = NOW(3) WHERE id = ?',
        [req.file.filename, groupId]
      );
      const url = `/communication/groups/${groupId}/avatar?v=${Date.now()}`;
      emitToConversation(group.conversation_id, 'comm:group_updated', {
        groupId,
        conversationId: group.conversation_id,
        group_avatar_url: url,
      });
      res.json({ ok: true, group_avatar_url: url });
    } catch (err) {
      if (req.file?.path) fs.unlink(req.file.path, () => {});
      res.status(400).json({ error: err.message });
    }
  }
);

router.get('/groups/:groupId/avatar', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const groupId = Number(req.params.groupId);
    const [[group]] = await getPool().query(
      'SELECT id, conversation_id, group_avatar_path FROM chat_groups WHERE id = ? LIMIT 1',
      [groupId]
    );
    if (!group || !group.group_avatar_path) return res.status(404).end();
    if (!(await assertParticipant(group.conversation_id, userId)) && !isAdminRole(req.user)) {
      return res.status(403).end();
    }
    const fullPath = path.resolve(GROUP_AVATAR_DIR, path.basename(group.group_avatar_path));
    if (!fullPath.startsWith(GROUP_AVATAR_DIR) || !fs.existsSync(fullPath)) return res.status(404).end();
    res.sendFile(fullPath);
  } catch {
    res.status(500).end();
  }
});

// ---------- 5E. ADD GROUP MEMBERS (ADMIN ONLY) ----------
router.post('/groups/:groupId/members', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    if (!isAdminRole(req.user)) {
      return res.status(403).json({ error: 'Only Admin users can add group members.' });
    }
    const groupId = Number(req.params.groupId);
    const memberIds = Array.isArray(req.body?.member_ids)
      ? [...new Set(req.body.member_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))]
      : [];
    if (memberIds.length === 0) return res.status(400).json({ error: 'Select at least one employee.' });

    const [[group]] = await getPool().query(
      'SELECT id, conversation_id FROM chat_groups WHERE id = ? AND deleted_at IS NULL LIMIT 1',
      [groupId]
    );
    if (!group) return res.status(404).json({ error: 'Group not found.' });

    await withTransaction(async (conn) => {
      for (const mid of memberIds) {
        await conn.query(
          'INSERT IGNORE INTO chat_participants (conversation_id, user_id) VALUES (?, ?)',
          [group.conversation_id, mid]
        );
        const [[existing]] = await conn.query(
          'SELECT id FROM chat_group_members WHERE group_id = ? AND user_id = ? LIMIT 1',
          [groupId, mid]
        );
        if (existing) {
          await conn.query(
            'UPDATE chat_group_members SET left_at = NULL, removed_by = NULL WHERE id = ?',
            [existing.id]
          );
        } else {
          await conn.query(
            'INSERT INTO chat_group_members (group_id, user_id) VALUES (?, ?)',
            [groupId, mid]
          );
        }
      }
    });

    for (const mid of memberIds) {
      emitToUser(mid, 'comm:conversation_created', { conversationId: group.conversation_id });
    }
    emitToConversation(group.conversation_id, 'comm:group_updated', {
      groupId,
      conversationId: group.conversation_id,
    });
    res.json({ ok: true, added: memberIds.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- 5F. REMOVE GROUP MEMBER (ADMIN ONLY — preserves user account & messages) ----------
router.delete('/groups/:groupId/members/:memberId', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    if (!isAdminRole(req.user)) {
      return res.status(403).json({ error: 'Only Admin users can remove group members.' });
    }
    const adminId = Number(req.user.id);
    const groupId = Number(req.params.groupId);
    const memberId = Number(req.params.memberId);

    const [[group]] = await getPool().query(
      'SELECT id, conversation_id FROM chat_groups WHERE id = ? AND deleted_at IS NULL LIMIT 1',
      [groupId]
    );
    if (!group) return res.status(404).json({ error: 'Group not found.' });

    await withTransaction(async (conn) => {
      await conn.query(
        'UPDATE chat_group_members SET left_at = NOW(3), removed_by = ? WHERE group_id = ? AND user_id = ?',
        [adminId, groupId, memberId]
      );
      await conn.query(
        'DELETE FROM chat_participants WHERE conversation_id = ? AND user_id = ?',
        [group.conversation_id, memberId]
      );
    });

    emitToUser(memberId, 'comm:group_deleted', { groupId, conversationId: group.conversation_id });
    emitToConversation(group.conversation_id, 'comm:group_updated', {
      groupId,
      conversationId: group.conversation_id,
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- 5G. DELETE GROUP (ADMIN ONLY — soft deletes group, retains history) ----------
router.delete('/groups/:groupId', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    if (!isAdminRole(req.user)) {
      return res.status(403).json({ error: 'Only Admin users can delete groups.' });
    }
    const groupId = Number(req.params.groupId);
    const [[group]] = await getPool().query(
      'SELECT id, conversation_id FROM chat_groups WHERE id = ? AND deleted_at IS NULL LIMIT 1',
      [groupId]
    );
    if (!group) return res.status(404).json({ error: 'Group not found.' });

    const [parts] = await getPool().query(
      'SELECT user_id FROM chat_participants WHERE conversation_id = ?',
      [group.conversation_id]
    );

    await withTransaction(async (conn) => {
      await conn.query('UPDATE chat_groups SET deleted_at = NOW(3) WHERE id = ?', [groupId]);
      await conn.query(
        'UPDATE chat_group_members SET left_at = COALESCE(left_at, NOW(3)), removed_by = ? WHERE group_id = ?',
        [Number(req.user.id), groupId]
      );
      await conn.query('DELETE FROM chat_participants WHERE conversation_id = ?', [group.conversation_id]);
    });

    for (const p of parts) {
      emitToUser(Number(p.user_id), 'comm:group_deleted', {
        groupId,
        conversationId: group.conversation_id,
      });
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- 6. GET MESSAGES WITH RECEIPTS, REACTIONS, REPLY & CALL HISTORY ----------
router.get('/conversations/:id/messages', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const convId = Number(req.params.id);
    if (!(await assertParticipant(convId, userId))) {
      return res.status(403).json({ error: 'Access denied to this conversation.' });
    }

    const [msgs] = await getPool().query(
      `SELECT m.id, m.conversation_id, m.sender_id, m.message_type, m.message_text,
              m.reply_to_message_id, m.created_at, m.updated_at, m.edited_at,
              u.EmployeeName AS sender_name, u.ProfileImageUrl AS sender_avatar_url,
              rm.message_text AS reply_text, rm.sender_id AS reply_sender_id,
              ru.EmployeeName AS reply_sender_name
       FROM chat_messages m
       INNER JOIN users u ON u.Id = m.sender_id
       LEFT JOIN chat_message_hides h ON h.message_id = m.id AND h.user_id = ?
       LEFT JOIN chat_messages rm ON rm.id = m.reply_to_message_id
       LEFT JOIN users ru ON ru.Id = rm.sender_id
       WHERE m.conversation_id = ? AND m.deleted_at IS NULL AND h.id IS NULL
       ORDER BY m.id ASC
       LIMIT 300`,
      [userId, convId]
    );

    const msgIds = msgs.map((m) => m.id);
    const attachMap = new Map();
    const receiptMap = new Map();
    const reactionMap = new Map();

    if (msgIds.length > 0) {
      const [atts] = await getPool().query(
        'SELECT id, message_id, original_filename, mime_type, file_size, created_at FROM chat_attachments WHERE message_id IN (?)',
        [msgIds]
      );
      for (const a of atts) {
        if (!attachMap.has(a.message_id)) attachMap.set(a.message_id, []);
        attachMap.get(a.message_id).push(a);
      }

      const [recs] = await getPool().query(
        'SELECT message_id, recipient_id, delivered_at, read_at FROM chat_message_receipts WHERE message_id IN (?)',
        [msgIds]
      );
      for (const r of recs) {
        if (!receiptMap.has(r.message_id)) receiptMap.set(r.message_id, []);
        receiptMap.get(r.message_id).push(r);
      }

      const [reacts] = await getPool().query(
        `SELECT r.id, r.message_id, r.user_id, r.emoji, u.EmployeeName AS user_name
         FROM chat_message_reactions r
         INNER JOIN users u ON u.Id = r.user_id
         WHERE r.message_id IN (?)`,
        [msgIds]
      );
      for (const r of reacts) {
        if (!reactionMap.has(r.message_id)) reactionMap.set(r.message_id, []);
        reactionMap.get(r.message_id).push(r);
      }
    }

    // Call history entries inside this conversation
    const [callRows] = await getPool().query(
      `SELECT cc.id, cc.conversation_id, cc.initiator_user_id, cc.call_type,
              cc.call_status, cc.started_at, cc.ended_at, cc.created_at,
              iu.EmployeeName AS initiator_name
       FROM chat_calls cc
       INNER JOIN users iu ON iu.Id = cc.initiator_user_id
       WHERE cc.conversation_id = ?
       ORDER BY cc.id ASC
       LIMIT 100`,
      [convId]
    );

    // Mark incoming unread messages as read for this user
    const unreadIncomingIds = msgs
      .filter((m) => Number(m.sender_id) !== userId)
      .map((m) => m.id);
    if (unreadIncomingIds.length > 0) {
      const maxId = msgs[msgs.length - 1].id;
      for (const mid of unreadIncomingIds) {
        await getPool().query(
          `INSERT INTO chat_message_receipts (message_id, recipient_id, delivered_at, read_at)
           VALUES (?, ?, NOW(3), NOW(3))
           ON DUPLICATE KEY UPDATE
             delivered_at = COALESCE(delivered_at, NOW(3)),
             read_at = COALESCE(read_at, NOW(3))`,
          [mid, userId]
        );
      }
      await getPool().query(
        'UPDATE chat_participants SET last_read_message_id = GREATEST(COALESCE(last_read_message_id, 0), ?) WHERE conversation_id = ? AND user_id = ?',
        [maxId, convId, userId]
      );
      await getPool().query(
        'UPDATE chat_conversation_preferences SET mark_unread = 0 WHERE conversation_id = ? AND user_id = ?',
        [convId, userId]
      );
      emitToConversation(convId, 'comm:receipt', {
        conversationId: convId,
        messageIds: unreadIncomingIds,
        recipientId: userId,
        read: true,
        readAt: new Date().toISOString(),
      });
    }

    res.json({
      messages: msgs.map((m) => ({
        ...m,
        attachments: attachMap.get(m.id) || [],
        receipts: receiptMap.get(m.id) || [],
        reactions: reactionMap.get(m.id) || [],
      })),
      calls: callRows,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- 7. SEND TEXT MESSAGE (supports reply_to_message_id) ----------
router.post('/conversations/:id/messages', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const convId = Number(req.params.id);
    const text = String(req.body?.message_text || '').trim();
    const replyToId = req.body?.reply_to_message_id ? Number(req.body.reply_to_message_id) : null;
    if (!text) return res.status(400).json({ error: 'Message text cannot be empty.' });
    if (!(await assertParticipant(convId, userId))) {
      return res.status(403).json({ error: 'Access denied.' });
    }

    const messageId = await insertMessageAndReceipts(getPool(), {
      conversationId: convId,
      senderId: userId,
      messageType: 'TEXT',
      text,
    });
    if (replyToId) {
      await getPool().query('UPDATE chat_messages SET reply_to_message_id = ? WHERE id = ?', [
        replyToId,
        messageId,
      ]);
    }

    let replyMeta = {};
    if (replyToId) {
      const [[rm]] = await getPool().query(
        'SELECT m.message_text, m.sender_id, u.EmployeeName AS sender_name FROM chat_messages m INNER JOIN users u ON u.Id = m.sender_id WHERE m.id = ?',
        [replyToId]
      );
      if (rm) {
        replyMeta = {
          reply_to_message_id: replyToId,
          reply_text: rm.message_text,
          reply_sender_id: rm.sender_id,
          reply_sender_name: rm.sender_name,
        };
      }
    }

    const [recs] = await getPool().query(
      'SELECT message_id, recipient_id, delivered_at, read_at FROM chat_message_receipts WHERE message_id = ?',
      [messageId]
    );
    const [[convMeta]] = await getPool().query(
      'SELECT conversation_type FROM chat_conversations WHERE id = ?',
      [convId]
    );

    const msg = {
      id: messageId,
      conversation_id: convId,
      conversation_type: convMeta?.conversation_type || 'PRIVATE',
      sender_id: userId,
      sender_name: req.user.full_name || req.user.employee_name,
      sender_avatar_url: req.user.profile_image_url || '',
      message_type: 'TEXT',
      message_text: text,
      created_at: new Date().toISOString(),
      attachments: [],
      receipts: recs,
      reactions: [],
      ...replyMeta,
    };
    emitToConversation(convId, 'comm:message', msg);
    res.status(201).json({ message: msg });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- 7B. UNREAD COUNT, REACTIONS, MESSAGE INFO, FORWARD, READ-ONLY PROFILE ----------
router.get('/unread-count', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const [[row]] = await getPool().query(
      `SELECT COUNT(*) AS total
       FROM chat_messages m
       INNER JOIN chat_conversations c ON c.id = m.conversation_id
       INNER JOIN chat_participants cp ON cp.conversation_id = c.id AND cp.user_id = ?
       LEFT JOIN chat_conversation_preferences pref ON pref.conversation_id = c.id AND pref.user_id = ?
       LEFT JOIN chat_message_hides h ON h.message_id = m.id AND h.user_id = ?
       WHERE c.conversation_type <> 'SELF'
         AND COALESCE(pref.is_hidden, 0) = 0
         AND m.deleted_at IS NULL
         AND h.id IS NULL
         AND m.sender_id <> ?
         AND m.id > COALESCE(cp.last_read_message_id, 0)`,
      [userId, userId, userId, userId]
    );
    res.json({ totalUnread: Number(row?.total || 0) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/messages/:id/reactions', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const msgId = Number(req.params.id);
    const emoji = String(req.body?.emoji || '').trim();
    if (!emoji) return res.status(400).json({ error: 'Emoji is required.' });

    const [[msg]] = await getPool().query(
      'SELECT id, conversation_id FROM chat_messages WHERE id = ? AND deleted_at IS NULL',
      [msgId]
    );
    if (!msg) return res.status(404).json({ error: 'Message not found.' });
    if (!(await assertParticipant(msg.conversation_id, userId))) {
      return res.status(403).json({ error: 'Access denied.' });
    }

    const [[existing]] = await getPool().query(
      'SELECT id, emoji FROM chat_message_reactions WHERE message_id = ? AND user_id = ? LIMIT 1',
      [msgId, userId]
    );
    if (existing) {
      if (existing.emoji === emoji) {
        await getPool().query('DELETE FROM chat_message_reactions WHERE id = ?', [existing.id]);
      } else {
        await getPool().query('UPDATE chat_message_reactions SET emoji = ?, created_at = NOW(3) WHERE id = ?', [
          emoji,
          existing.id,
        ]);
      }
    } else {
      await getPool().query(
        'INSERT INTO chat_message_reactions (message_id, user_id, emoji) VALUES (?, ?, ?)',
        [msgId, userId, emoji]
      );
    }

    const [reacts] = await getPool().query(
      `SELECT r.id, r.message_id, r.user_id, r.emoji, u.EmployeeName AS user_name
       FROM chat_message_reactions r
       INNER JOIN users u ON u.Id = r.user_id
       WHERE r.message_id = ?`,
      [msgId]
    );
    emitToConversation(msg.conversation_id, 'comm:reaction', {
      conversationId: msg.conversation_id,
      messageId: msgId,
      reactions: reacts,
    });
    res.json({ ok: true, reactions: reacts });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/messages/:id/info', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const msgId = Number(req.params.id);
    const [[msg]] = await getPool().query(
      `SELECT m.id, m.conversation_id, m.sender_id, m.message_type, m.created_at, m.edited_at,
              u.EmployeeName AS sender_name
       FROM chat_messages m
       INNER JOIN users u ON u.Id = m.sender_id
       WHERE m.id = ?`,
      [msgId]
    );
    if (!msg) return res.status(404).json({ error: 'Message not found.' });
    if (!(await assertParticipant(msg.conversation_id, userId))) {
      return res.status(403).json({ error: 'Access denied.' });
    }
    const [receipts] = await getPool().query(
      `SELECT r.recipient_id, r.delivered_at, r.read_at,
              u.EmployeeName AS recipient_name, u.ProfileImageUrl AS avatar_url
       FROM chat_message_receipts r
       INNER JOIN users u ON u.Id = r.recipient_id
       WHERE r.message_id = ?`,
      [msgId]
    );
    res.json({ message: msg, receipts });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/messages/:id/forward', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const msgId = Number(req.params.id);
    const targetConvId = Number(req.body?.target_conversation_id);
    if (!targetConvId) return res.status(400).json({ error: 'Target conversation is required.' });

    const [[src]] = await getPool().query(
      'SELECT id, conversation_id, message_type, message_text FROM chat_messages WHERE id = ? AND deleted_at IS NULL',
      [msgId]
    );
    if (!src) return res.status(404).json({ error: 'Message not found.' });
    if (!(await assertParticipant(src.conversation_id, userId)) || !(await assertParticipant(targetConvId, userId))) {
      return res.status(403).json({ error: 'Access denied.' });
    }

    const fwdText = src.message_text || 'Forwarded message';
    const newId = await insertMessageAndReceipts(getPool(), {
      conversationId: targetConvId,
      senderId: userId,
      messageType: 'TEXT',
      text: fwdText,
    });
    const newMsg = {
      id: newId,
      conversation_id: targetConvId,
      sender_id: userId,
      sender_name: req.user.full_name || req.user.employee_name,
      sender_avatar_url: req.user.profile_image_url || '',
      message_type: 'TEXT',
      message_text: fwdText,
      created_at: new Date().toISOString(),
      attachments: [],
      receipts: [],
      reactions: [],
    };
    emitToConversation(targetConvId, 'comm:message', newMsg);
    res.status(201).json({ ok: true, message: newMsg });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Read-only Employee Profile for viewing ANOTHER employee (Contractor Name strictly HIDDEN on backend!)
router.get('/employees/:id/profile', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const targetId = Number(req.params.id);
    const [[row]] = await getPool().query(
      `SELECT u.Id AS id, u.EmployeeName AS employee_name, u.PSNumber AS ps_number,
              u.Designation AS designation, u.ProfileImageUrl AS profile_image_url,
              u.ReportingManager AS reporting_manager,
              u.ReportingManagerDesignation AS reporting_manager_designation,
              u.Status AS user_status,
              d.DepartmentName AS department_name,
              r.RoleName AS role_name,
              p.ProjectName AS project_name,
              p.ProjectCode AS project_code
       FROM users u
       INNER JOIN departments d ON d.Id = u.DepartmentId
       INNER JOIN roles r ON r.Id = u.RoleId
       LEFT JOIN projects p ON p.Id = u.ProjectId AND p.IsDeleted = 0
       WHERE u.Id = ? AND u.IsDeleted = 0`,
      [targetId]
    );
    if (!row) return res.status(404).json({ error: 'Employee not found.' });
    // Note: ContractorName is intentionally NOT selected or returned when viewing another employee's profile.
    res.json({
      profile: {
        ...row,
        presence: getUserPresence(targetId),
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- 8. EDIT & DELETE MESSAGE ----------
router.patch('/messages/:id', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const msgId = Number(req.params.id);
    const text = String(req.body?.message_text || '').trim();
    if (!text) return res.status(400).json({ error: 'Message text cannot be empty.' });

    const [[row]] = await getPool().query(
      'SELECT id, conversation_id, sender_id, deleted_at FROM chat_messages WHERE id = ?',
      [msgId]
    );
    if (!row || row.deleted_at) return res.status(404).json({ error: 'Message not found.' });
    if (Number(row.sender_id) !== userId) {
      return res.status(403).json({ error: 'You can only edit your own messages.' });
    }

    await getPool().query(
      'UPDATE chat_messages SET message_text = ?, edited_at = NOW(3), updated_at = NOW(3) WHERE id = ?',
      [text, msgId]
    );
    const payload = {
      messageId: msgId,
      conversationId: row.conversation_id,
      message_text: text,
      edited_at: new Date().toISOString(),
    };
    emitToConversation(row.conversation_id, 'comm:message_edited', payload);
    res.json({ ok: true, ...payload });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/messages/:id', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const msgId = Number(req.params.id);
    const scope = String(req.query.scope || req.body?.scope || 'me'); // 'me' | 'everyone'

    const [[row]] = await getPool().query(
      'SELECT id, conversation_id, sender_id FROM chat_messages WHERE id = ?',
      [msgId]
    );
    if (!row) return res.status(404).json({ error: 'Message not found.' });
    if (!(await assertParticipant(row.conversation_id, userId))) {
      return res.status(403).json({ error: 'Access denied.' });
    }

    if (scope === 'everyone') {
      if (Number(row.sender_id) !== userId) {
        return res.status(403).json({ error: 'You can only delete your own messages for everyone.' });
      }
      await getPool().query('UPDATE chat_messages SET deleted_at = NOW(3) WHERE id = ?', [msgId]);
      emitToConversation(row.conversation_id, 'comm:message_deleted', {
        messageId: msgId,
        conversationId: row.conversation_id,
        scope: 'everyone',
      });
    } else {
      await getPool().query(
        'INSERT IGNORE INTO chat_message_hides (user_id, message_id) VALUES (?, ?)',
        [userId, msgId]
      );
    }
    res.json({ ok: true, scope });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- 9. UPLOAD ATTACHMENT (MAX 100 MB) ----------
router.post(
  '/conversations/:id/attachments',
  requireAuth,
  requirePasswordChanged,
  upload.single('file'),
  async (req, res) => {
    try {
      const userId = Number(req.user.id);
      const convId = Number(req.params.id);
      if (!(await assertParticipant(convId, userId))) {
        if (req.file?.path) fs.unlink(req.file.path, () => {});
        return res.status(403).json({ error: 'Access denied.' });
      }
      if (!req.file) return res.status(400).json({ error: 'File is required.' });

      const caption = String(req.body?.message_text || '').trim() || null;
      const mime = req.file.mimetype || 'application/octet-stream';
      const isImage = mime.startsWith('image/');
      const msgType = caption ? 'MIXED' : isImage ? 'IMAGE' : 'FILE';
      const relPath = path.relative(CHAT_STORAGE_ROOT, req.file.path).replace(/\\/g, '/');

      const messageId = await insertMessageAndReceipts(getPool(), {
        conversationId: convId,
        senderId: userId,
        messageType: msgType,
        text: caption,
      });
      const [attIns] = await getPool().query(
        `INSERT INTO chat_attachments (message_id, original_filename, stored_filename, mime_type, file_size, storage_path)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [messageId, req.file.originalname, req.file.filename, mime, req.file.size, relPath]
      );

      const [recs] = await getPool().query(
        'SELECT message_id, recipient_id, delivered_at, read_at FROM chat_message_receipts WHERE message_id = ?',
        [messageId]
      );

      const msg = {
        id: messageId,
        conversation_id: convId,
        sender_id: userId,
        sender_name: req.user.full_name || req.user.employee_name,
        sender_avatar_url: req.user.profile_image_url || '',
        message_type: msgType,
        message_text: caption,
        created_at: new Date().toISOString(),
        attachments: [
          {
            id: attIns.insertId,
            message_id: messageId,
            original_filename: req.file.originalname,
            mime_type: mime,
            file_size: req.file.size,
          },
        ],
        receipts: recs,
      };
      emitToConversation(convId, 'comm:message', msg);
      res.status(201).json({ message: msg });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  }
);

// Authorized download
router.get('/attachments/:id/download', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const attId = Number(req.params.id);
    const [[row]] = await getPool().query(
      `SELECT a.id, a.original_filename, a.mime_type, a.storage_path, m.conversation_id
       FROM chat_attachments a
       INNER JOIN chat_messages m ON m.id = a.message_id
       WHERE a.id = ? LIMIT 1`,
      [attId]
    );
    if (!row) return res.status(404).json({ error: 'Attachment not found.' });
    if (!(await assertParticipant(row.conversation_id, userId))) {
      return res.status(403).json({ error: 'Access denied.' });
    }
    const fullPath = path.resolve(CHAT_STORAGE_ROOT, row.storage_path);
    if (!fullPath.startsWith(CHAT_STORAGE_ROOT) || !fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'Attachment file missing.' });
    }
    res.setHeader('Content-Type', row.mime_type || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `${req.query.inline === '1' ? 'inline' : 'attachment'}; filename="${String(row.original_filename || 'file').replace(/"/g, '')}"`
    );
    fs.createReadStream(fullPath).pipe(res);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- 10. SCHEDULED MESSAGES (Backend Cron every 15s) ----------
router.get('/scheduled-messages', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const [rows] = await getPool().query(
      `SELECT s.*, g.group_name, c.conversation_type
       FROM chat_scheduled_messages s
       INNER JOIN chat_conversations c ON c.id = s.conversation_id
       LEFT JOIN chat_groups g ON g.conversation_id = s.conversation_id
       WHERE s.sender_id = ? AND s.status = 'PENDING'
       ORDER BY s.scheduled_at ASC`,
      [Number(req.user.id)]
    );
    res.json({ scheduled: rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/scheduled-messages', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const convId = Number(req.body?.conversation_id);
    const text = String(req.body?.message_text || '').trim();
    const scheduledAt = String(req.body?.scheduled_at || '').trim();
    if (!convId || !text || !scheduledAt) {
      return res.status(400).json({ error: 'Conversation, message text, and scheduled time are required.' });
    }
    if (!(await assertParticipant(convId, userId))) {
      return res.status(403).json({ error: 'Access denied.' });
    }
    const [ins] = await getPool().query(
      `INSERT INTO chat_scheduled_messages (conversation_id, sender_id, message_text, scheduled_at, status)
       VALUES (?, ?, ?, ?, 'PENDING')`,
      [convId, userId, text, scheduledAt.replace('T', ' ').slice(0, 19)]
    );
    res.status(201).json({ id: ins.insertId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/scheduled-messages/:id', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    await getPool().query(
      "UPDATE chat_scheduled_messages SET status = 'CANCELLED' WHERE id = ? AND sender_id = ? AND status = 'PENDING'",
      [Number(req.params.id), Number(req.user.id)]
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Backend scheduler loop (independent of Electron window)
let schedulerStarted = false;
export function startScheduledMessageWorker() {
  if (schedulerStarted) return;
  schedulerStarted = true;
  setInterval(async () => {
    try {
      const [due] = await getPool().query(
        `SELECT s.id, s.conversation_id, s.sender_id, s.message_text,
                u.EmployeeName AS sender_name, u.ProfileImageUrl AS sender_avatar_url
         FROM chat_scheduled_messages s
         INNER JOIN users u ON u.Id = s.sender_id
         WHERE s.status = 'PENDING' AND s.scheduled_at <= NOW()
         LIMIT 20`
      );
      for (const row of due) {
        const [claim] = await getPool().query(
          "UPDATE chat_scheduled_messages SET status = 'SENT' WHERE id = ? AND status = 'PENDING'",
          [row.id]
        );
        if (!claim.affectedRows) continue;
        const msgId = await insertMessageAndReceipts(getPool(), {
          conversationId: row.conversation_id,
          senderId: row.sender_id,
          messageType: 'TEXT',
          text: row.message_text,
        });
        await getPool().query(
          'UPDATE chat_scheduled_messages SET sent_message_id = ? WHERE id = ?',
          [msgId, row.id]
        );
        emitToConversation(row.conversation_id, 'comm:message', {
          id: msgId,
          conversation_id: row.conversation_id,
          sender_id: row.sender_id,
          sender_name: row.sender_name,
          sender_avatar_url: row.sender_avatar_url || '',
          message_type: 'TEXT',
          message_text: row.message_text,
          created_at: new Date().toISOString(),
          attachments: [],
          receipts: [],
        });
      }
    } catch {
      // non-blocking
    }
  }, 15000);
}

// ---------- 11. SCHEDULED MEETINGS ----------
router.get('/meetings', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const [rows] = await getPool().query(
      `SELECT DISTINCT m.*, u.EmployeeName AS organizer_name
       FROM chat_meetings m
       INNER JOIN users u ON u.Id = m.organizer_id
       LEFT JOIN chat_meeting_participants p ON p.meeting_id = m.id
       WHERE m.organizer_id = ? OR p.user_id = ?
       ORDER BY m.meeting_date ASC, m.start_time ASC`,
      [userId, userId]
    );
    res.json({ meetings: rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/meetings', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const { title, description, meeting_date, start_time, end_time, meeting_type, participant_ids = [], conversation_id } = req.body || {};
    if (!title || !meeting_date || !start_time || !end_time) {
      return res.status(400).json({ error: 'Title, date, start time, and end time are required.' });
    }
    const ids = [...new Set([...participant_ids.map(Number).filter(Boolean), userId])];
    const [ins] = await getPool().query(
      `INSERT INTO chat_meetings (title, description, meeting_date, start_time, end_time, meeting_type, organizer_id, conversation_id, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'SCHEDULED')`,
      [
        String(title).trim(),
        description ? String(description).trim() : null,
        meeting_date,
        start_time,
        end_time,
        meeting_type === 'VIDEO' ? 'VIDEO' : 'AUDIO',
        userId,
        conversation_id ? Number(conversation_id) : null,
      ]
    );
    for (const pid of ids) {
      await getPool().query(
        'INSERT IGNORE INTO chat_meeting_participants (meeting_id, user_id) VALUES (?, ?)',
        [ins.insertId, pid]
      );
      if (pid !== userId) {
        emitToUser(pid, 'comm:meeting_invited', { meetingId: ins.insertId, title });
      }
    }
    res.status(201).json({ id: ins.insertId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/meetings/:id', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const status = String(req.body?.status || '').toUpperCase();
    if (!['SCHEDULED', 'ACTIVE', 'COMPLETED', 'CANCELLED'].includes(status)) {
      return res.status(400).json({ error: 'Invalid meeting status.' });
    }
    await getPool().query('UPDATE chat_meetings SET status = ? WHERE id = ?', [
      status,
      Number(req.params.id),
    ]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- 12. CALL HISTORY & STATUS ----------
router.get('/calls', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const [rows] = await getPool().query(
      `SELECT DISTINCT cc.id, cc.conversation_id, cc.initiator_user_id, cc.call_type,
              cc.call_status, cc.started_at, cc.ended_at, cc.created_at,
              iu.EmployeeName AS initiator_name,
              c.conversation_type, g.group_name
       FROM chat_calls cc
       INNER JOIN chat_participants cp ON cp.conversation_id = cc.conversation_id AND cp.user_id = ?
       INNER JOIN chat_conversations c ON c.id = cc.conversation_id
       INNER JOIN users iu ON iu.Id = cc.initiator_user_id
       LEFT JOIN chat_groups g ON g.conversation_id = cc.conversation_id
       ORDER BY cc.id DESC
       LIMIT 100`,
      [userId]
    );
    res.json({ calls: rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/calls', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const convId = Number(req.body?.conversation_id);
    const callType = req.body?.call_type === 'VIDEO' ? 'VIDEO' : 'AUDIO';
    if (!convId || !(await assertParticipant(convId, userId))) {
      return res.status(403).json({ error: 'Access denied.' });
    }
    const [ins] = await getPool().query(
      "INSERT INTO chat_calls (conversation_id, initiator_user_id, call_type, call_status, started_at) VALUES (?, ?, ?, 'RINGING', NOW())",
      [convId, userId, callType]
    );
    await getPool().query(
      "INSERT INTO chat_call_participants (call_id, user_id, participant_status, joined_at) VALUES (?, ?, 'JOINED', NOW())",
      [ins.insertId, userId]
    );
    res.status(201).json({ callId: ins.insertId, call_type: callType, call_status: 'RINGING' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/calls/:id', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const callId = Number(req.params.id);
    const status = String(req.body?.call_status || '').toUpperCase();
    const valid = ['RINGING', 'ACTIVE', 'ENDED', 'DECLINED', 'MISSED', 'CANCELLED', 'FAILED'];
    if (!valid.includes(status)) return res.status(400).json({ error: 'Invalid call status.' });
    const endedSql = ['ENDED', 'DECLINED', 'MISSED', 'CANCELLED', 'FAILED'].includes(status)
      ? ', ended_at = NOW()'
      : '';
    await getPool().query(`UPDATE chat_calls SET call_status = ?${endedSql} WHERE id = ?`, [status, callId]);
    res.json({ ok: true, call_status: status });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
