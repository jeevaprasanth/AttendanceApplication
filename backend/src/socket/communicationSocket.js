import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import { getPool } from '../config/db.js';

const JWT_SECRET = process.env.JWT_SECRET || 'cpsc-enterprise-attendance-jwt-secret-2026';

let ioInstance = null;
// Map<userId, Set<socketId>>
const onlineSockets = new Map();
// Map<userId, Set<callOrMeetingKey>>
const busyReasons = new Map();

export function getOnlineUserIds() {
  return [...onlineSockets.keys()];
}

export function getBusyUserIds() {
  return [...busyReasons.keys()].filter((uid) => (busyReasons.get(uid)?.size || 0) > 0);
}

export function isUserOnline(userId) {
  const set = onlineSockets.get(Number(userId));
  return Boolean(set && set.size > 0);
}

export function isUserBusy(userId) {
  const set = busyReasons.get(Number(userId));
  return Boolean(set && set.size > 0);
}

export function getUserPresence(userId) {
  if (isUserBusy(userId)) return 'BUSY';
  if (isUserOnline(userId)) return 'ONLINE';
  return 'OFFLINE';
}

export function broadcastPresence() {
  if (!ioInstance) return;
  ioInstance.emit('comm:presence', {
    onlineUserIds: getOnlineUserIds(),
    busyUserIds: getBusyUserIds(),
  });
}

export function setUserBusy(userId, reasonKey, active) {
  const uid = Number(userId);
  if (!uid) return;
  if (active) {
    if (!busyReasons.has(uid)) busyReasons.set(uid, new Set());
    busyReasons.get(uid).add(String(reasonKey));
  } else {
    const set = busyReasons.get(uid);
    if (set) {
      set.delete(String(reasonKey));
      if (set.size === 0) busyReasons.delete(uid);
    }
  }
  broadcastPresence();
}

export function emitToUser(userId, eventName, payload) {
  if (!ioInstance) return;
  ioInstance.to(`user:${Number(userId)}`).emit(eventName, payload);
}

export function emitToConversation(conversationId, eventName, payload) {
  if (!ioInstance) return;
  ioInstance.to(`conv:${Number(conversationId)}`).emit(eventName, payload);
}

export function emitToAdmins(eventName, payload) {
  if (!ioInstance) return;
  ioInstance.to('admins').emit(eventName, payload);
}

/**
 * Role-aware real-time data synchronization helper.
 * Emits ONLY to authorized rooms (admins and/or targeted user IDs) after DB commit.
 */
export function emitAppSync({ scope, userIds = [], notifyAdmins = true, broadcastAll = false, extra = {} } = {}) {
  if (!ioInstance || !scope) return;
  const payload = { scope: String(scope), ts: Date.now(), ...extra };
  if (broadcastAll) {
    ioInstance.emit('app:data_changed', payload);
    return;
  }
  if (notifyAdmins) {
    ioInstance.to('admins').emit('app:data_changed', payload);
  }
  const uniqueIds = [...new Set((userIds || []).map(Number).filter((id) => Number.isInteger(id) && id > 0))];
  for (const uid of uniqueIds) {
    ioInstance.to(`user:${uid}`).emit('app:data_changed', payload);
  }
}

export function initCommunicationSocket(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: true,
      credentials: true,
      methods: ['GET', 'POST'],
    },
    transports: ['websocket', 'polling'],
  });

  io.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        String(socket.handshake.headers?.authorization || '').replace(/^Bearer\s+/i, '');
      if (!token) return next(new Error('Authentication required'));
      const decoded = jwt.verify(token, JWT_SECRET);
      const userId = Number(decoded.sub);
      if (!userId) return next(new Error('Invalid token'));

      const [[userRow]] = await getPool().query(
        `SELECT u.Id, u.EmployeeName, u.PSNumber, u.Designation, u.ProfileImageUrl, u.Status,
                r.RoleName
         FROM users u
         LEFT JOIN roles r ON r.Id = u.RoleId
         WHERE u.Id = ? AND u.IsDeleted = 0`,
        [userId]
      );
      if (!userRow || String(userRow.Status).toUpperCase() !== 'ACTIVE') {
        return next(new Error('Account inactive'));
      }

      socket.user = {
        id: userRow.Id,
        employee_name: userRow.EmployeeName,
        ps_number: userRow.PSNumber,
        designation: userRow.Designation,
        profile_image_url: userRow.ProfileImageUrl || '',
        role_name: userRow.RoleName || 'USER',
      };
      return next();
    } catch {
      return next(new Error('Invalid authentication token'));
    }
  });

  io.on('connection', async (socket) => {
    const userId = Number(socket.user.id);
    socket.join(`user:${userId}`);
    if (String(socket.user.role_name || '').toUpperCase() === 'ADMIN') {
      socket.join('admins');
    }

    if (!onlineSockets.has(userId)) onlineSockets.set(userId, new Set());
    onlineSockets.get(userId).add(socket.id);

    // Join all conversations user participates in & mark any undelivered messages as delivered
    try {
      const [rows] = await getPool().query(
        'SELECT conversation_id FROM chat_participants WHERE user_id = ?',
        [userId]
      );
      for (const r of rows) {
        socket.join(`conv:${Number(r.conversation_id)}`);
      }
      // Mark pending receipts for this recipient as delivered now that they're online
      await getPool().query(
        `UPDATE chat_message_receipts
         SET delivered_at = COALESCE(delivered_at, NOW(3))
         WHERE recipient_id = ? AND delivered_at IS NULL`,
        [userId]
      );
    } catch {
      // non-blocking
    }

    broadcastPresence();

    socket.on('comm:join', async (conversationId) => {
      const cid = Number(conversationId);
      if (!cid) return;
      try {
        const [[part]] = await getPool().query(
          'SELECT id FROM chat_participants WHERE conversation_id = ? AND user_id = ? LIMIT 1',
          [cid, userId]
        );
        if (part) socket.join(`conv:${cid}`);
      } catch {
        // ignore
      }
    });

    socket.on('comm:typing', ({ conversationId, isTyping }) => {
      const cid = Number(conversationId);
      if (!cid) return;
      socket.to(`conv:${cid}`).emit('comm:typing', {
        conversationId: cid,
        userId,
        userName: socket.user.employee_name,
        isTyping: Boolean(isTyping),
      });
    });

    // Recipient confirms delivery of a message
    socket.on('comm:delivered', async ({ messageId, conversationId }) => {
      const mid = Number(messageId);
      const cid = Number(conversationId);
      if (!mid || !cid) return;
      try {
        await getPool().query(
          `INSERT INTO chat_message_receipts (message_id, recipient_id, delivered_at)
           VALUES (?, ?, NOW(3))
           ON DUPLICATE KEY UPDATE delivered_at = COALESCE(delivered_at, NOW(3))`,
          [mid, userId]
        );
        emitToConversation(cid, 'comm:receipt', {
          conversationId: cid,
          messageId: mid,
          recipientId: userId,
          delivered: true,
          deliveredAt: new Date().toISOString(),
        });
      } catch {
        // ignore
      }
    });

    // Recipient explicitly marks conversation messages as read (blue ticks)
    socket.on('comm:read', async ({ conversationId, messageIds = [] }) => {
      const cid = Number(conversationId);
      if (!cid) return;
      try {
        const ids = Array.isArray(messageIds)
          ? [...new Set(messageIds.map(Number).filter(Boolean))]
          : [];
        if (ids.length > 0) {
          for (const mid of ids) {
            await getPool().query(
              `INSERT INTO chat_message_receipts (message_id, recipient_id, delivered_at, read_at)
               VALUES (?, ?, NOW(3), NOW(3))
               ON DUPLICATE KEY UPDATE
                 delivered_at = COALESCE(delivered_at, NOW(3)),
                 read_at = COALESCE(read_at, NOW(3))`,
              [mid, userId]
            );
          }
          const maxId = Math.max(...ids);
          await getPool().query(
            `UPDATE chat_participants
             SET last_read_message_id = GREATEST(COALESCE(last_read_message_id, 0), ?)
             WHERE conversation_id = ? AND user_id = ?`,
            [maxId, cid, userId]
          );
          emitToConversation(cid, 'comm:receipt', {
            conversationId: cid,
            messageIds: ids,
            recipientId: userId,
            read: true,
            readAt: new Date().toISOString(),
          });
        }
      } catch {
        // ignore
      }
    });

    // ---- 1:1 & Group WebRTC Call Signaling + Busy Status ----
    socket.on('call:invite', ({ callId, conversationId, targetUserIds = [], callType = 'AUDIO', isGroup = false }) => {
      const targets = [...new Set(targetUserIds.map(Number).filter((id) => id && id !== userId))];
      setUserBusy(userId, `call:${callId}`, true);
      for (const tid of targets) {
        emitToUser(tid, 'call:incoming', {
          callId,
          conversationId: Number(conversationId),
          callType,
          isGroup: Boolean(isGroup),
          fromUser: socket.user,
          participants: [userId, ...targets],
        });
      }
    });

    socket.on('call:accept', ({ callId, conversationId, toUserId }) => {
      setUserBusy(userId, `call:${callId}`, true);
      emitToUser(toUserId, 'call:accepted', {
        callId,
        conversationId: Number(conversationId),
        fromUser: socket.user,
      });
    });

    socket.on('call:reject', ({ callId, conversationId, toUserId }) => {
      emitToUser(toUserId, 'call:rejected', {
        callId,
        conversationId: Number(conversationId),
        fromUser: socket.user,
      });
    });

    socket.on('call:end', ({ callId, conversationId, targetUserIds = [] }) => {
      setUserBusy(userId, `call:${callId}`, false);
      for (const tid of targetUserIds) {
        setUserBusy(tid, `call:${callId}`, false);
        emitToUser(tid, 'call:ended', {
          callId,
          conversationId: Number(conversationId),
          fromUser: socket.user,
        });
      }
    });

    socket.on('call:offer', ({ callId, toUserId, sdp }) => {
      emitToUser(toUserId, 'call:offer', { callId, fromUserId: userId, sdp });
    });

    socket.on('call:answer', ({ callId, toUserId, sdp }) => {
      emitToUser(toUserId, 'call:answer', { callId, fromUserId: userId, sdp });
    });

    socket.on('call:ice', ({ callId, toUserId, candidate }) => {
      emitToUser(toUserId, 'call:ice', { callId, fromUserId: userId, candidate });
    });

    // Meeting busy status
    socket.on('meeting:join', ({ meetingId }) => {
      setUserBusy(userId, `meeting:${meetingId}`, true);
    });
    socket.on('meeting:leave', ({ meetingId }) => {
      setUserBusy(userId, `meeting:${meetingId}`, false);
    });

    socket.on('disconnect', () => {
      const set = onlineSockets.get(userId);
      if (set) {
        set.delete(socket.id);
        if (set.size === 0) {
          onlineSockets.delete(userId);
          // Clear busy markers only if user has zero active sockets left
          busyReasons.delete(userId);
        }
      }
      broadcastPresence();
    });
  });

  ioInstance = io;
  return io;
}
