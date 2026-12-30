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

const CHAT_BG_DIR = path.join(CHAT_STORAGE_ROOT, 'backgrounds');
const chatBgUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.mkdirSync(CHAT_BG_DIR, { recursive: true });
      cb(null, CHAT_BG_DIR);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      cb(null, `bg-${crypto.randomUUID()}${GROUP_AVATAR_EXTS.has(ext) ? ext : '.png'}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!GROUP_AVATAR_EXTS.has(ext)) {
      return cb(new Error('Only JPG, PNG, WEBP, or GIF images are allowed for chat backgrounds.'));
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
// ---------- CHAT MESSAGE TRANSLATION (SEPARATE FROM APP LANGUAGE) ----------
const CHAT_TRANSLATE_LANGUAGES = [
  { code: 'en', name: 'English', nativeName: 'English' },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी' },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు' },
  { code: 'ml', name: 'Malayalam', nativeName: 'മലയാളം' },
  { code: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ' },
  { code: 'mr', name: 'Marathi', nativeName: 'मराठी' },
  { code: 'gu', name: 'Gujarati', nativeName: 'ગુજરાતી' },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা' },
  { code: 'pa', name: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ' },
  { code: 'ur', name: 'Urdu', nativeName: 'اردو' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية' },
  { code: 'fr', name: 'French', nativeName: 'Français' },
  { code: 'de', name: 'German', nativeName: 'Deutsch' },
  { code: 'es', name: 'Spanish', nativeName: 'Español' },
  { code: 'ja', name: 'Japanese', nativeName: '日本語' },
  { code: 'ko', name: 'Korean', nativeName: '한국어' },
  { code: 'zh-CN', name: 'Chinese', nativeName: '中文' },
];
const VALID_TRANSLATE_CODES = new Set(CHAT_TRANSLATE_LANGUAGES.map((l) => l.code));
const translationCache = new Map();
const TRANSLATION_CACHE_MAX = 500;

function getCachedTranslation(key) {
  if (!translationCache.has(key)) return null;
  const val = translationCache.get(key);
  translationCache.delete(key);
  translationCache.set(key, val);
  return val;
}

function setCachedTranslation(key, val) {
  if (translationCache.size >= TRANSLATION_CACHE_MAX) {
    const oldestKey = translationCache.keys().next().value;
    if (oldestKey) translationCache.delete(oldestKey);
  }
  translationCache.set(key, val);
}

router.get('/translate/languages', requireAuth, requirePasswordChanged, (_req, res) => {
  res.json({ languages: CHAT_TRANSLATE_LANGUAGES });
});

router.post('/translate', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const rawText = String(req.body?.text || '').trim();
    const targetLang = String(req.body?.target_lang || '').trim();
    if (!rawText) {
      return res.status(400).json({ error: 'Text is required for translation.' });
    }
    if (rawText.length > 5000) {
      return res.status(400).json({ error: 'Message is too long to translate (max 5000 characters).' });
    }
    if (!VALID_TRANSLATE_CODES.has(targetLang)) {
      return res.status(400).json({ error: 'Unsupported target translation language.' });
    }

    const cacheKey = `${targetLang}::${rawText}`;
    const cached = getCachedTranslation(cacheKey);
    if (cached) {
      return res.json({ ...cached, cached: true });
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    let data;
    try {
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(rawText)}`;
      const resp = await fetch(url, {
        method: 'GET',
        signal: controller.signal,
        headers: { 'User-Agent': 'AttendFlow/1.0' },
      });
      if (!resp.ok) {
        throw new Error(`Translation service returned status ${resp.status}.`);
      }
      data = await resp.json();
    } finally {
      clearTimeout(timeoutId);
    }

    const segments = Array.isArray(data?.[0]) ? data[0] : [];
    const translatedText = segments.map((seg) => (Array.isArray(seg) ? String(seg[0] || '') : '')).join('').trim();
    const detectedSourceLang = typeof data?.[2] === 'string' ? data[2] : 'auto';

    if (!translatedText) {
      throw new Error('Translation provider returned an empty result.');
    }

    const result = {
      translated_text: translatedText,
      detected_source_lang: detectedSourceLang,
      target_lang: targetLang,
    };
    setCachedTranslation(cacheKey, result);
    res.json({ ...result, cached: false });
  } catch (err) {
    const isAbort = err?.name === 'AbortError';
    res.status(502).json({
      error: isAbort
        ? 'Translation request timed out. Please try again.'
        : 'Unable to translate message right now. Please check network connectivity and try again.',
    });
  }
});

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
              g.owner_user_id, g.group_avatar_path, g.updated_at AS group_updated_at,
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

      // Also check latest call and task activity so calls, tasks & notes surface in Recent Chats
      const [[lastCall]] =
        c.conversation_type === 'PRIVATE'
          ? await getPool().query(
              `SELECT cc.id, cc.call_type, cc.call_status, cc.initiator_user_id, cc.started_at AS created_at
               FROM chat_calls cc
               WHERE cc.conversation_id = ?
               ORDER BY cc.id DESC
               LIMIT 1`,
              [c.id]
            )
          : [[]];

      const [[lastTask]] =
        c.conversation_type === 'PRIVATE'
          ? await getPool().query(
              `SELECT t.id, t.title, t.created_by, t.created_at
               FROM chat_tasks t
               WHERE t.conversation_id = ?
               ORDER BY t.id DESC
               LIMIT 1`,
              [c.id]
            )
          : [[]];

      // Show PRIVATE conversation if it has ANY message, call, task, note, favorite or pin
      if (
        c.conversation_type === 'PRIVATE' &&
        !lastMsg &&
        !lastCall &&
        !lastTask &&
        Number(c.is_favorite) === 0 &&
        Number(c.is_pinned) === 0
      ) {
        continue;
      }

      // Pick the newest activity preview without inflating unread text message counts
      let effectiveLastMsg = lastMsg || null;
      let latestActivityAt = lastMsg?.created_at || null;
      const considerActivity = (ts, syntheticMsg) => {
        if (!ts) return;
        const tMs = new Date(ts).getTime();
        const curMs = latestActivityAt ? new Date(latestActivityAt).getTime() : 0;
        if (tMs > curMs) {
          latestActivityAt = ts;
          effectiveLastMsg = syntheticMsg;
        }
      };

      if (lastCall?.created_at) {
        const preview =
          lastCall.call_status === 'MISSED' || lastCall.call_status === 'NO_ANSWER'
            ? 'Missed Call'
            : lastCall.call_type === 'VIDEO'
              ? 'Video Call'
              : 'Audio Call';
        considerActivity(lastCall.created_at, {
          id: `call-${lastCall.id}`,
          sender_id: lastCall.initiator_user_id,
          message_type: 'CALL_ACTIVITY',
          message_text: preview,
          created_at: lastCall.created_at,
          sender_name: '',
        });
      }
      if (lastTask?.created_at) {
        considerActivity(lastTask.created_at, {
          id: `task-${lastTask.id}`,
          sender_id: lastTask.created_by,
          message_type: 'TASK_ACTIVITY',
          message_text: `Task Assigned: ${lastTask.title || 'Task'}`,
          created_at: lastTask.created_at,
          sender_name: '',
        });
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
          c.conversation_type === 'GROUP'
            ? c.group_avatar_path
              ? `/api/communication/groups/${c.group_id}/avatar?v=${encodeURIComponent(c.group_updated_at || '')}`
              : ''
            : primaryPartner?.profile_image_url || '',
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
        last_message: effectiveLastMsg,
        unread_count: isSelf ? 0 : Math.max(Number(unreadRow?.cnt || 0), c.mark_unread ? 1 : 0),
        updated_at: latestActivityAt || c.updated_at || c.created_at,
      });
    }

    results.sort((a, b) => {
      if (Boolean(a.is_pinned) !== Boolean(b.is_pinned)) {
        return a.is_pinned ? -1 : 1;
      }
      return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
    });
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

    if (bg_value !== undefined && bg_value !== null && String(bg_value).length > 4096) {
      return res.status(400).json({
        error: 'Background value is too large. Please upload the image file instead of pasting Base64 data.',
      });
    }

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

// Upload chat background image file (stores short URL in MySQL instead of giant Base64!)
router.post(
  '/settings/background/upload',
  requireAuth,
  requirePasswordChanged,
  chatBgUpload.single('background'),
  (req, res) => {
    if (!req.file) {
      return res.status(400).json({ error: 'Background image file is required.' });
    }
    res.status(201).json({
      ok: true,
      url: `/communication/backgrounds/${req.file.filename}`,
    });
  }
);

router.get('/backgrounds/:filename', (req, res) => {
  const safeName = path.basename(String(req.params.filename || ''));
  if (!safeName) return res.status(404).end();
  const fullPath = path.resolve(CHAT_BG_DIR, safeName);
  if (!fullPath.startsWith(CHAT_BG_DIR) || !fs.existsSync(fullPath)) {
    return res.status(404).end();
  }
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(fullPath);
});

// Global chat background preference
router.patch('/settings/background', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const val = req.body?.global_bg_value ? String(req.body.global_bg_value) : null;
    if (val && val.length > 4096) {
      return res.status(400).json({
        error: 'Background value is too large. Please upload the image file instead of pasting Base64 data.',
      });
    }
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

async function getGroupAccess(groupId, user) {
  const uid = Number(user?.id || 0);
  const [[group]] = await getPool().query(
    'SELECT id, conversation_id, owner_user_id, group_name, description, group_avatar_path, created_at, updated_at FROM chat_groups WHERE id = ? AND deleted_at IS NULL LIMIT 1',
    [Number(groupId)]
  );
  if (!group) return { group: null, isCreator: false, isGroupAdmin: false, canManage: false, memberRole: 'MEMBER' };
  const isCreator = Number(group.owner_user_id) === uid;
  const [[gm]] = await getPool().query(
    'SELECT group_role FROM chat_group_members WHERE group_id = ? AND user_id = ? AND left_at IS NULL LIMIT 1',
    [group.id, uid]
  );
  const memberRole = isCreator ? 'CREATOR' : String(gm?.group_role || 'MEMBER').toUpperCase();
  const isGroupAdmin = isCreator || memberRole === 'ADMIN';
  const canManage = isGroupAdmin || isAdminRole(user);
  return { group, isCreator, isGroupAdmin, canManage, memberRole };
}

// ---------- 5B. GET GROUP DETAILS & MEMBER LIST ----------
router.get('/groups/:groupId', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const groupId = Number(req.params.groupId);
    if (!Number.isInteger(groupId) || groupId <= 0) {
      return res.status(400).json({ error: 'Invalid group ID.' });
    }
    const admin = isAdminRole(req.user);
    const access = await getGroupAccess(groupId, req.user);
    const group = access.group;
    if (!group) return res.status(404).json({ error: 'Group not found.' });

    const isMember = await assertParticipant(group.conversation_id, userId);
    if (!isMember && !admin) {
      return res.status(403).json({ error: 'Access denied to this group.' });
    }

    const [members] = await getPool().query(
      `SELECT DISTINCT u.Id AS id, u.EmployeeName AS employee_name, u.PSNumber AS ps_number,
              u.Designation AS designation, u.ProfileImageUrl AS profile_image_url,
              r.RoleName AS role_name,
              gm.group_role AS group_role
       FROM chat_group_members gm
       INNER JOIN users u ON u.Id = gm.user_id
       LEFT JOIN roles r ON r.Id = u.RoleId
       WHERE gm.group_id = ? AND gm.left_at IS NULL AND u.IsDeleted = 0
       ORDER BY (u.Id = ?) DESC, (gm.group_role = 'ADMIN') DESC, u.EmployeeName ASC`,
      [groupId, group.owner_user_id]
    );

    const membersWithPresence = members.map((m) => {
      const role = Number(m.id) === Number(group.owner_user_id)
        ? 'CREATOR'
        : String(m.group_role || 'MEMBER').toUpperCase();
      return {
        ...m,
        group_role: role,
        is_creator: role === 'CREATOR',
        is_group_admin: role === 'CREATOR' || role === 'ADMIN',
        presence: getUserPresence(m.id),
      };
    });

    res.json({
      isAdmin: access.canManage,
      canManageGroup: access.canManage,
      isCreator: access.isCreator,
      isGroupAdmin: access.isGroupAdmin,
      group: {
        id: group.id,
        conversation_id: group.conversation_id,
        group_name: group.group_name,
        description: group.description || '',
        owner_user_id: group.owner_user_id,
        group_avatar_url: group.group_avatar_path
          ? `/api/communication/groups/${group.id}/avatar?v=${encodeURIComponent(group.updated_at || Date.now())}`
          : '',
        total_members: membersWithPresence.length,
        created_at: group.created_at,
      },
      members: membersWithPresence,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- 5B-2. GRANT / REVOKE GROUP ADMIN ROLE (GROUP CREATOR ONLY) ----------
router.patch('/groups/:groupId/members/:memberId/role', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const groupId = Number(req.params.groupId);
    const memberId = Number(req.params.memberId);
    const nextRole = String(req.body?.role || '').trim().toUpperCase();

    if (!['ADMIN', 'MEMBER'].includes(nextRole)) {
      return res.status(400).json({ error: "Role must be 'ADMIN' or 'MEMBER'." });
    }

    const access = await getGroupAccess(groupId, req.user);
    if (!access.group) return res.status(404).json({ error: 'Group not found.' });
    if (!access.isCreator) {
      return res.status(403).json({ error: 'Only the original Group Creator can grant or revoke Group Admin access.' });
    }
    if (memberId === Number(access.group.owner_user_id)) {
      return res.status(403).json({ error: "Cannot change the original Group Creator's role." });
    }

    const [[gm]] = await getPool().query(
      'SELECT id, group_role FROM chat_group_members WHERE group_id = ? AND user_id = ? AND left_at IS NULL LIMIT 1',
      [groupId, memberId]
    );
    if (!gm) return res.status(404).json({ error: 'Member not found in this group.' });

    await getPool().query(
      'UPDATE chat_group_members SET group_role = ? WHERE id = ?',
      [nextRole, gm.id]
    );

    const groupName = access.group.group_name || 'Group';
    emitToConversation(access.group.conversation_id, 'comm:group_updated', {
      groupId,
      conversationId: access.group.conversation_id,
    });
    emitToUser(memberId, 'comm:notification', {
      id: `grp-role-${groupId}-${memberId}-${Date.now()}`,
      kind: 'message',
      title: nextRole === 'ADMIN' ? 'Promoted to Group Admin' : 'Group Admin Access Removed',
      body:
        nextRole === 'ADMIN'
          ? `You are now a Group Admin of "${groupName}".`
          : `Your Group Admin access for "${groupName}" was removed.`,
      conversationId: access.group.conversation_id,
      groupId,
    });

    res.json({ ok: true, memberId, group_role: nextRole });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- 5C. EDIT GROUP DETAILS (CREATOR / GROUP ADMIN / APP ADMIN) ----------
router.patch('/groups/:groupId', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const groupId = Number(req.params.groupId);
    const access = await getGroupAccess(groupId, req.user);
    if (!access.group) return res.status(404).json({ error: 'Group not found.' });
    if (!access.canManage) {
      return res.status(403).json({ error: 'Only Group Admins can edit group details.' });
    }
    const group = access.group;
    const groupName = req.body?.group_name !== undefined ? String(req.body.group_name).trim() : null;
    const description = req.body?.description !== undefined ? String(req.body.description).trim() || null : undefined;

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

// ---------- 5D. GROUP PICTURE UPLOAD & SERVE (CREATOR / GROUP ADMIN / APP ADMIN) ----------
router.post(
  '/groups/:groupId/avatar',
  requireAuth,
  requirePasswordChanged,
  groupAvatarUpload.single('avatar'),
  async (req, res) => {
    try {
      const groupId = Number(req.params.groupId);
      const access = await getGroupAccess(groupId, req.user);
      if (!access.group) {
        if (req.file?.path) fs.unlink(req.file.path, () => {});
        return res.status(404).json({ error: 'Group not found.' });
      }
      if (!access.canManage) {
        if (req.file?.path) fs.unlink(req.file.path, () => {});
        return res.status(403).json({ error: 'Only Group Admins can change the group picture.' });
      }
      const group = access.group;
      if (!req.file) return res.status(400).json({ error: 'Image file is required.' });

      await getPool().query(
        'UPDATE chat_groups SET group_avatar_path = ?, updated_at = NOW(3) WHERE id = ?',
        [req.file.filename, groupId]
      );
      const url = `/api/communication/groups/${groupId}/avatar?v=${Date.now()}`;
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

router.delete('/groups/:groupId/avatar', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const groupId = Number(req.params.groupId);
    const access = await getGroupAccess(groupId, req.user);
    if (!access.group) return res.status(404).json({ error: 'Group not found.' });
    if (!access.canManage) {
      return res.status(403).json({ error: 'Only Group Admins can remove the group picture.' });
    }
    const group = access.group;

    if (group.group_avatar_path) {
      const oldPath = path.resolve(GROUP_AVATAR_DIR, path.basename(group.group_avatar_path));
      if (oldPath.startsWith(GROUP_AVATAR_DIR) && fs.existsSync(oldPath)) {
        fs.unlink(oldPath, () => {});
      }
    }
    await getPool().query(
      'UPDATE chat_groups SET group_avatar_path = NULL, updated_at = NOW(3) WHERE id = ?',
      [groupId]
    );
    emitToConversation(group.conversation_id, 'comm:group_updated', {
      groupId,
      conversationId: group.conversation_id,
      group_avatar_url: '',
    });
    res.json({ ok: true, group_avatar_url: '' });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to remove group picture.' });
  }
});

// Served without Bearer header so HTML <img> tags load cleanly (filename guarded with path.basename)
router.get('/groups/:groupId/avatar', async (req, res) => {
  try {
    const groupId = Number(req.params.groupId);
    if (!Number.isInteger(groupId) || groupId <= 0) return res.status(400).end();
    const [[group]] = await getPool().query(
      'SELECT id, group_avatar_path FROM chat_groups WHERE id = ? AND deleted_at IS NULL LIMIT 1',
      [groupId]
    );
    if (!group || !group.group_avatar_path) return res.status(404).end();
    const fullPath = path.resolve(GROUP_AVATAR_DIR, path.basename(group.group_avatar_path));
    if (!fullPath.startsWith(GROUP_AVATAR_DIR) || !fs.existsSync(fullPath)) return res.status(404).end();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(fullPath);
  } catch {
    res.status(500).end();
  }
});

// ---------- 5E. ADD GROUP MEMBERS (CREATOR / GROUP ADMIN / APP ADMIN) ----------
router.post('/groups/:groupId/members', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const groupId = Number(req.params.groupId);
    const access = await getGroupAccess(groupId, req.user);
    if (!access.group) return res.status(404).json({ error: 'Group not found.' });
    if (!access.canManage) {
      return res.status(403).json({ error: 'Only Group Admins can add group members.' });
    }
    const group = access.group;
    const memberIds = Array.isArray(req.body?.member_ids)
      ? [...new Set(req.body.member_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))]
      : [];
    if (memberIds.length === 0) return res.status(400).json({ error: 'Select at least one employee.' });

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
            "UPDATE chat_group_members SET left_at = NULL, removed_by = NULL, group_role = 'MEMBER' WHERE id = ?",
            [existing.id]
          );
        } else {
          await conn.query(
            "INSERT INTO chat_group_members (group_id, user_id, group_role) VALUES (?, ?, 'MEMBER')",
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

// ---------- 5F. REMOVE GROUP MEMBER (CREATOR / GROUP ADMIN — cannot remove Creator!) ----------
router.delete('/groups/:groupId/members/:memberId', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const adminId = Number(req.user.id);
    const groupId = Number(req.params.groupId);
    const memberId = Number(req.params.memberId);

    const access = await getGroupAccess(groupId, req.user);
    if (!access.group) return res.status(404).json({ error: 'Group not found.' });
    if (!access.canManage) {
      return res.status(403).json({ error: 'Only Group Admins can remove group members.' });
    }
    const group = access.group;

    if (memberId === Number(group.owner_user_id)) {
      return res.status(403).json({ error: 'The original Group Creator cannot be removed from the group.' });
    }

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

// ---------- 5G. DELETE GROUP (ORIGINAL GROUP CREATOR ONLY!) ----------
router.delete('/groups/:groupId', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const groupId = Number(req.params.groupId);
    const access = await getGroupAccess(groupId, req.user);
    if (!access.group) return res.status(404).json({ error: 'Group not found.' });
    if (!access.isCreator) {
      return res.status(403).json({ error: 'Only the original Group Creator can delete this group.' });
    }
    const group = access.group;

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

function getServerNowInTz(timezone = 'Asia/Kolkata') {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
      hour12: false,
    }).formatToParts(new Date());
    const g = (t) => parts.find((p) => p.type === t)?.value || '00';
    const hh = g('hour') === '24' ? '00' : g('hour');
    return {
      dateStr: `${g('year')}-${g('month')}-${g('day')}`,
      timeStr: `${hh}:${g('minute')}:${g('second')}`,
      nowMs: Date.now(),
    };
  } catch {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return {
      dateStr: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
      timeStr: `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`,
      nowMs: d.getTime(),
    };
  }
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
       WHERE (m.organizer_id = ? OR p.user_id = ?)
       ORDER BY m.meeting_date DESC, m.start_time DESC`,
      [userId, userId]
    );
    const meetingIds = rows.map((r) => Number(r.id));
    const partsByMeeting = new Map();
    const namesByMeeting = new Map();
    if (meetingIds.length > 0) {
      const [partRows] = await getPool().query(
        `SELECT mp.meeting_id, mp.user_id, u.EmployeeName AS employee_name
         FROM chat_meeting_participants mp
         INNER JOIN users u ON u.Id = mp.user_id
         WHERE mp.meeting_id IN (?)`,
        [meetingIds]
      );
      for (const pr of partRows) {
        const mid = Number(pr.meeting_id);
        if (!partsByMeeting.has(mid)) partsByMeeting.set(mid, []);
        if (!namesByMeeting.has(mid)) namesByMeeting.set(mid, []);
        partsByMeeting.get(mid).push(Number(pr.user_id));
        namesByMeeting.get(mid).push(pr.employee_name);
      }
    }
    const serverClock = getServerNowInTz('Asia/Kolkata');
    const formatted = rows.map((r) => ({
      ...r,
      meeting_date: r.meeting_date instanceof Date
        ? `${r.meeting_date.getFullYear()}-${String(r.meeting_date.getMonth() + 1).padStart(2, '0')}-${String(r.meeting_date.getDate()).padStart(2, '0')}`
        : String(r.meeting_date || '').slice(0, 10),
      end_time: r.end_time || null,
      participant_ids: partsByMeeting.get(Number(r.id)) || [],
      participant_names: namesByMeeting.get(Number(r.id)) || [],
      can_manage: Number(r.organizer_id) === userId,
    }));

    const upcoming = formatted
      .filter((r) => r.status === 'SCHEDULED' || r.status === 'ACTIVE')
      .sort((a, b) => `${a.meeting_date} ${a.start_time}`.localeCompare(`${b.meeting_date} ${b.start_time}`));
    const history = formatted
      .filter((r) => r.status === 'COMPLETED' || r.status === 'CANCELLED');

    res.json({
      server_date: serverClock.dateStr,
      server_time: serverClock.timeStr,
      server_now_ms: serverClock.nowMs,
      meetings: upcoming,
      meeting_history: history,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/meetings', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const { title, description, meeting_date, start_time, end_time, meeting_type, participant_ids = [], conversation_id } = req.body || {};
    if (!title || !meeting_date || !start_time) {
      return res.status(400).json({ error: 'Title, date, and start time are required.' });
    }
    const cleanEnd = end_time && String(end_time).trim() ? String(end_time).trim() : null;
    if (cleanEnd && String(cleanEnd).slice(0, 5) <= String(start_time).slice(0, 5)) {
      return res.status(400).json({ error: 'End time must be after start time.' });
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
        cleanEnd,
        meeting_type === 'VIDEO' ? 'VIDEO' : 'AUDIO',
        userId,
        conversation_id ? Number(conversation_id) : null,
      ]
    );
    const creatorName = req.user.full_name || req.user.employee_name || 'Organizer';
    for (const pid of ids) {
      await getPool().query(
        'INSERT IGNORE INTO chat_meeting_participants (meeting_id, user_id) VALUES (?, ?)',
        [ins.insertId, pid]
      );
      if (pid !== userId) {
        emitToUser(pid, 'comm:meeting_invited', { meetingId: ins.insertId, title });
        emitToUser(pid, 'comm:notification', {
          id: `mtg-new-${ins.insertId}-${pid}`,
          kind: 'call',
          title: `New Meeting: ${String(title).trim()}`,
          body: `By ${creatorName} · ${meeting_date} at ${String(start_time).slice(0, 5)} · ${ids.length} participants`,
          meetingId: ins.insertId,
          conversationId: conversation_id ? Number(conversation_id) : null,
        });
      }
    }
    res.status(201).json({ id: ins.insertId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/meetings/:id', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const meetingId = Number(req.params.id);
    const [[existing]] = await getPool().query(
      'SELECT * FROM chat_meetings WHERE id = ? LIMIT 1',
      [meetingId]
    );
    if (!existing) return res.status(404).json({ error: 'Meeting not found.' });
    if (Number(existing.organizer_id) !== userId) {
      return res.status(403).json({ error: 'Only the original meeting creator can edit this meeting.' });
    }

    const { title, description, meeting_date, start_time, end_time, meeting_type, participant_ids, status } = req.body || {};
    const nextTitle = title !== undefined ? String(title).trim() : existing.title;
    const nextDesc = description !== undefined ? (String(description).trim() || null) : existing.description;
    const nextDate = meeting_date || existing.meeting_date;
    const nextStart = start_time || existing.start_time;
    const nextEnd = end_time !== undefined ? (String(end_time || '').trim() || null) : existing.end_time;
    const nextType = meeting_type ? (meeting_type === 'VIDEO' ? 'VIDEO' : 'AUDIO') : existing.meeting_type;
    const nextStatus = status ? String(status).toUpperCase() : existing.status;

    if (!nextTitle) return res.status(400).json({ error: 'Meeting title cannot be empty.' });
    if (!['SCHEDULED', 'ACTIVE', 'COMPLETED', 'CANCELLED'].includes(nextStatus)) {
      return res.status(400).json({ error: 'Invalid meeting status.' });
    }
    if (nextEnd && String(nextEnd).slice(0, 5) <= String(nextStart).slice(0, 5)) {
      return res.status(400).json({ error: 'End time must be after start time.' });
    }

    await getPool().query(
      `UPDATE chat_meetings
       SET title = ?, description = ?, meeting_date = ?, start_time = ?, end_time = ?, meeting_type = ?, status = ?
       WHERE id = ?`,
      [nextTitle, nextDesc, nextDate, nextStart, nextEnd, nextType, nextStatus, meetingId]
    );

    const [oldParts] = await getPool().query(
      'SELECT user_id FROM chat_meeting_participants WHERE meeting_id = ?',
      [meetingId]
    );
    const oldSet = new Set(oldParts.map((p) => Number(p.user_id)));
    const addedIds = [];
    const removedIds = [];
    const keptIds = new Set(oldSet);

    if (Array.isArray(participant_ids)) {
      const nextIds = [...new Set([...participant_ids.map(Number).filter(Boolean), Number(existing.organizer_id)])];
      const nextSet = new Set(nextIds);
      for (const id of nextIds) {
        if (!oldSet.has(id)) addedIds.push(id);
      }
      for (const id of oldSet) {
        if (!nextSet.has(id) && id !== Number(existing.organizer_id)) {
          removedIds.push(id);
          keptIds.delete(id);
        }
      }
      await getPool().query('DELETE FROM chat_meeting_participants WHERE meeting_id = ?', [meetingId]);
      for (const pid of nextIds) {
        await getPool().query(
          'INSERT IGNORE INTO chat_meeting_participants (meeting_id, user_id) VALUES (?, ?)',
          [meetingId, pid]
        );
      }
    }

    // Notify added members
    for (const pid of addedIds) {
      emitToUser(pid, 'comm:meeting_invited', { meetingId, title: nextTitle, added: true });
      emitToUser(pid, 'comm:notification', {
        id: `mtg-add-${meetingId}-${pid}-${Date.now()}`,
        kind: 'call',
        title: `Added to Meeting: ${nextTitle}`,
        body: `${String(nextDate).slice(0, 10)} · ${String(nextStart).slice(0, 5)}–${String(nextEnd).slice(0, 5)}`,
        conversationId: existing.conversation_id || null,
      });
    }
    // Notify removed members (they lose access immediately)
    for (const pid of removedIds) {
      emitToUser(pid, 'comm:meeting_invited', { meetingId, title: nextTitle, removed: true });
      emitToUser(pid, 'comm:notification', {
        id: `mtg-rem-${meetingId}-${pid}-${Date.now()}`,
        kind: 'call',
        title: `Removed from Meeting: ${nextTitle}`,
        body: 'You were removed from this scheduled meeting.',
        conversationId: null,
      });
    }
    // Notify remaining existing members about updates
    for (const pid of keptIds) {
      emitToUser(pid, 'comm:meeting_invited', { meetingId, title: nextTitle, updated: true });
      if (pid !== userId) {
        emitToUser(pid, 'comm:notification', {
          id: `mtg-upd-${meetingId}-${pid}-${Date.now()}`,
          kind: 'call',
          title: nextStatus === 'CANCELLED' ? `Meeting Cancelled: ${nextTitle}` : `Meeting Updated: ${nextTitle}`,
          body: `${String(nextDate).slice(0, 10)} · ${String(nextStart).slice(0, 5)}–${String(nextEnd).slice(0, 5)}`,
          conversationId: existing.conversation_id || null,
        });
      }
    }
    res.json({ ok: true, id: meetingId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/meetings/:id', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const meetingId = Number(req.params.id);
    const [[existing]] = await getPool().query(
      'SELECT * FROM chat_meetings WHERE id = ? LIMIT 1',
      [meetingId]
    );
    if (!existing) return res.status(404).json({ error: 'Meeting not found.' });
    if (Number(existing.organizer_id) !== userId) {
      return res.status(403).json({ error: 'Only the original meeting creator can delete/cancel this meeting.' });
    }

    await getPool().query("UPDATE chat_meetings SET status = 'CANCELLED' WHERE id = ?", [meetingId]);

    const [parts] = await getPool().query(
      'SELECT user_id FROM chat_meeting_participants WHERE meeting_id = ?',
      [meetingId]
    );
    for (const p of parts) {
      const pid = Number(p.user_id);
      emitToUser(pid, 'comm:meeting_invited', { meetingId, title: existing.title, cancelled: true });
      if (pid !== userId) {
        emitToUser(pid, 'comm:notification', {
          id: `mtg-del-${meetingId}-${Date.now()}`,
          kind: 'call',
          title: `Meeting Cancelled: ${existing.title}`,
          body: `${String(existing.meeting_date).slice(0, 10)} · ${String(existing.start_time).slice(0, 5)}`,
          conversationId: existing.conversation_id || null,
        });
      }
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Start scheduled meeting call (STRICT CREATOR-ONLY + SERVER-TIME WINDOW VALIDATED)
router.post('/meetings/:id/start', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const meetingId = Number(req.params.id);
    const [[meeting]] = await getPool().query(
      'SELECT * FROM chat_meetings WHERE id = ? LIMIT 1',
      [meetingId]
    );
    if (!meeting) return res.status(404).json({ error: 'Meeting not found.' });
    if (meeting.status === 'CANCELLED' || meeting.status === 'COMPLETED') {
      return res.status(400).json({ error: `Cannot start a ${meeting.status.toLowerCase()} meeting.` });
    }
    if (Number(meeting.organizer_id) !== userId) {
      return res.status(403).json({ error: 'Only the original meeting creator can start this meeting.' });
    }

    const nowClock = getServerNowInTz('Asia/Kolkata');
    const meetingDateStr = meeting.meeting_date instanceof Date
      ? `${meeting.meeting_date.getFullYear()}-${String(meeting.meeting_date.getMonth() + 1).padStart(2, '0')}-${String(meeting.meeting_date.getDate()).padStart(2, '0')}`
      : String(meeting.meeting_date || '').slice(0, 10);
    const startStr = String(meeting.start_time || '00:00:00').slice(0, 8);
    const endStr = meeting.end_time ? String(meeting.end_time).slice(0, 8) : null;

    const nowKey = `${nowClock.dateStr} ${nowClock.timeStr}`;
    const startKey = `${meetingDateStr} ${startStr}`;
    const endKey = endStr ? `${meetingDateStr} ${endStr}` : null;

    if (nowKey < startKey) {
      return res.status(400).json({
        error: `Meeting Not Started Yet. Scheduled start: ${meetingDateStr} ${startStr.slice(0, 5)}.`,
      });
    }
    if (endKey && nowKey >= endKey && meeting.status !== 'ACTIVE') {
      return res.status(400).json({ error: 'Meeting Ended. Cannot start a new session.' });
    }

    const isAlreadyActive = meeting.status === 'ACTIVE';
    if (!isAlreadyActive) {
      await getPool().query(
        "UPDATE chat_meetings SET status = 'ACTIVE', actual_started_at = COALESCE(actual_started_at, NOW()) WHERE id = ?",
        [meetingId]
      );
    }

    // Fetch latest participants strictly from MySQL & notify EVERY invited participant (excluding creator!)
    const [parts] = await getPool().query(
      'SELECT user_id FROM chat_meeting_participants WHERE meeting_id = ?',
      [meetingId]
    );
    const participantIds = [...new Set(parts.map((p) => Number(p.user_id)))].filter((id) => id !== userId);
    const creatorName = req.user.full_name || req.user.employee_name || 'Organizer';

    if (!isAlreadyActive) {
      const callType = meeting.meeting_type === 'AUDIO' ? 'AUDIO' : 'VIDEO';
      for (const pid of participantIds) {
        emitToUser(pid, 'comm:meeting_invited', { meetingId, title: meeting.title, started: true });
        // Send actual incoming meeting call ringtone + Accept/Decline overlay!
        emitToUser(pid, 'call:incoming', {
          callId: `mtg-${meetingId}-${Date.now()}`,
          meetingId,
          isGroup: true,
          groupName: meeting.title,
          callType,
          conversationId: meeting.conversation_id || null,
          fromUser: {
            id: userId,
            employee_name: creatorName,
            ps_number: req.user.ps_number || '',
            designation: req.user.designation || '',
            profile_image_url: req.user.profile_image_url || '',
          },
        });
        emitToUser(pid, 'comm:notification', {
          id: `mtg-start-${meetingId}-${pid}`,
          kind: 'call',
          title: `Meeting Started: ${meeting.title}`,
          body: `${creatorName} started the meeting. Click to join.`,
          conversationId: meeting.conversation_id || null,
          meetingId,
        });
      }
    }

    res.json({
      ok: true,
      meetingId,
      conversation_id: meeting.conversation_id || null,
      meeting_type: meeting.meeting_type || 'VIDEO',
      title: meeting.title,
      participant_ids: participantIds,
      alreadyActive: isAlreadyActive,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// End scheduled meeting for everyone (moves to Meeting History, preserves ID & actual duration)
router.post('/meetings/:id/end', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const meetingId = Number(req.params.id);
    const [[meeting]] = await getPool().query('SELECT * FROM chat_meetings WHERE id = ? LIMIT 1', [meetingId]);
    if (!meeting) return res.status(404).json({ error: 'Meeting not found.' });
    if (Number(meeting.organizer_id) !== userId) {
      return res.status(403).json({ error: 'Only the original meeting creator can end this meeting for everyone.' });
    }
    const startedAt = meeting.actual_started_at ? new Date(meeting.actual_started_at) : null;
    const durationSec = startedAt && !Number.isNaN(startedAt.getTime())
      ? Math.max(0, Math.round((Date.now() - startedAt.getTime()) / 1000))
      : null;

    await getPool().query(
      "UPDATE chat_meetings SET status = 'COMPLETED', actual_ended_at = NOW(), duration_seconds = COALESCE(?, duration_seconds) WHERE id = ?",
      [durationSec, meetingId]
    );
    const [parts] = await getPool().query('SELECT user_id FROM chat_meeting_participants WHERE meeting_id = ?', [meetingId]);
    for (const p of parts) {
      emitToUser(Number(p.user_id), 'comm:meeting_invited', { meetingId, title: meeting.title, ended: true });
    }
    res.json({ ok: true, status: 'COMPLETED', duration_seconds: durationSec });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- 12. CALL HISTORY & STATUS (USER-SPECIFIC HIDE/DELETE) ----------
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
       LEFT JOIN chat_call_hides ch ON ch.call_id = cc.id AND ch.user_id = ?
       WHERE ch.id IS NULL
       ORDER BY cc.id DESC
       LIMIT 100`,
      [userId, userId]
    );
    res.json({ calls: rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// User-specific delete single call history entry (NEVER deletes shared call record!)
router.delete('/calls/:id', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    const callId = Number(req.params.id);
    if (!Number.isInteger(callId) || callId <= 0) {
      return res.status(400).json({ error: 'Invalid call ID.' });
    }
    await getPool().query(
      'INSERT IGNORE INTO chat_call_hides (user_id, call_id) VALUES (?, ?)',
      [userId, callId]
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// User-specific Clear All Call History (NEVER deletes other users' call history!)
router.delete('/calls', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    await getPool().query(
      `INSERT IGNORE INTO chat_call_hides (user_id, call_id)
       SELECT ?, cc.id
       FROM chat_calls cc
       INNER JOIN chat_participants cp ON cp.conversation_id = cc.conversation_id AND cp.user_id = ?`,
      [userId, userId]
    );
    res.json({ ok: true });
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
