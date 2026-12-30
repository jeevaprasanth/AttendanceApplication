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

    // ---- 1:1 & Group WebRTC Call Signaling + Busy/Offline/Duplicate + 30s No-Answer Timeout ----
    const RING_TIMEOUT_MS = 30000;

    // Shared helper attached at module scope via global Map so all sockets share atomic state
    if (!globalThis.__attendflowActiveCalls) {
      globalThis.__attendflowActiveCalls = new Map();
    }
    const activeCallSessions = globalThis.__attendflowActiveCalls;

    const clearCallSession = (callId) => {
      const key = Number(callId);
      const sess = activeCallSessions.get(key);
      if (!sess) return null;
      if (sess.timer) {
        clearTimeout(sess.timer);
        sess.timer = null;
      }
      activeCallSessions.delete(key);
      setUserBusy(sess.callerId, `call:${key}`, false);
      for (const tid of sess.targetIds) {
        setUserBusy(tid, `call:${key}`, false);
      }
      return sess;
    };

    const findDuplicateSession = (callerId, targetId) => {
      const a = Number(callerId);
      const b = Number(targetId);
      for (const sess of activeCallSessions.values()) {
        if (sess.isGroup) continue;
        const involvesA = sess.callerId === a || sess.targetIds.includes(a);
        const involvesB = sess.callerId === b || sess.targetIds.includes(b);
        if (involvesA && involvesB) return sess;
      }
      return null;
    };

    const updateCallStatusDb = async (callId, status) => {
      try {
        await getPool().query(
          `UPDATE chat_calls
           SET call_status = ?, ended_at = COALESCE(ended_at, NOW(3))
           WHERE id = ?`,
          [String(status), Number(callId)]
        );
      } catch {
        // non-blocking
      }
    };

    socket.on('call:invite', async ({ callId, conversationId, targetUserIds = [], callType = 'AUDIO', isGroup = false, calleeName = '' }) => {
      const cid = Number(callId);
      const targets = [...new Set(targetUserIds.map(Number).filter((id) => id && id !== userId))];
      if (!cid || targets.length === 0) return;

      if (!isGroup && targets.length === 1) {
        const tid = targets[0];
        // 1. Duplicate call check (already ringing or active between same two users)
        const dup = findDuplicateSession(userId, tid);
        if (dup) {
          emitToUser(userId, 'call:duplicate', {
            callId: cid,
            existingCallId: dup.callId,
            conversationId: Number(conversationId),
            message: 'Already in a call with this employee.',
          });
          await updateCallStatusDb(cid, 'CANCELLED');
          return;
        }
        // 2. Offline check (never wait 30s or play unanswered voice for offline users)
        if (!isUserOnline(tid)) {
          await updateCallStatusDb(cid, 'OFFLINE');
          emitToUser(userId, 'call:offline', {
            callId: cid,
            conversationId: Number(conversationId),
            calleeName: calleeName || 'Employee',
            message: 'Employee is Offline',
          });
          return;
        }
        // 3. Busy check (do NOT disturb recipient's existing call, do NOT ring!)
        if (isUserBusy(tid)) {
          await updateCallStatusDb(cid, 'BUSY');
          emitToUser(userId, 'call:busy', {
            callId: cid,
            conversationId: Number(conversationId),
            calleeName: calleeName || 'Employee',
            message: 'User is Busy',
          });
          return;
        }
      }

      // Resolve callee display name for unanswered voice announcement (server authoritative)
      let resolvedCalleeName = String(calleeName || '').trim();
      if (!isGroup && targets.length === 1 && !resolvedCalleeName) {
        try {
          const [[row]] = await getPool().query('SELECT EmployeeName FROM users WHERE Id = ? LIMIT 1', [targets[0]]);
          if (row?.EmployeeName) resolvedCalleeName = row.EmployeeName;
        } catch {
          // ignore
        }
      }

      const session = {
        callId: cid,
        conversationId: Number(conversationId),
        callerId: userId,
        callerName: socket.user.employee_name,
        targetIds: targets,
        calleeName: resolvedCalleeName || 'Employee',
        callType,
        isGroup: Boolean(isGroup),
        status: 'RINGING',
        timer: null,
      };
      activeCallSessions.set(cid, session);
      setUserBusy(userId, `call:${cid}`, true);

      // Atomic 30-second unanswered ringing timeout
      session.timer = setTimeout(async () => {
        const cur = activeCallSessions.get(cid);
        if (!cur || cur.status !== 'RINGING') return;
        cur.status = 'NO_ANSWER';
        clearCallSession(cid);
        await updateCallStatusDb(cid, 'NO ANSWER');
        emitToUser(cur.callerId, 'call:no_answer', {
          callId: cid,
          conversationId: cur.conversationId,
          calleeName: cur.calleeName,
        });
        for (const tid of cur.targetIds) {
          emitToUser(tid, 'call:ended', {
            callId: cid,
            conversationId: cur.conversationId,
            reason: 'NO_ANSWER',
          });
        }
      }, RING_TIMEOUT_MS);

      for (const tid of targets) {
        emitToUser(tid, 'call:incoming', {
          callId: cid,
          conversationId: Number(conversationId),
          callType,
          isGroup: Boolean(isGroup),
          fromUser: socket.user,
          participants: [userId, ...targets],
        });
      }
    });

    socket.on('call:accept', ({ callId, conversationId, toUserId }) => {
      const cid = Number(callId);
      const sess = activeCallSessions.get(cid);
      if (sess && sess.status !== 'RINGING') {
        emitToUser(userId, 'call:ended', { callId: cid, conversationId: Number(conversationId), reason: 'EXPIRED' });
        return;
      }
      if (sess) {
        if (sess.timer) {
          clearTimeout(sess.timer);
          sess.timer = null;
        }
        sess.status = 'ACTIVE';
      }
      setUserBusy(userId, `call:${cid}`, true);
      emitToUser(toUserId, 'call:accepted', {
        callId: cid,
        conversationId: Number(conversationId),
        fromUser: socket.user,
      });
    });

    socket.on('call:reject', async ({ callId, conversationId, toUserId }) => {
      const cid = Number(callId);
      clearCallSession(cid);
      await updateCallStatusDb(cid, 'DECLINED');
      emitToUser(toUserId, 'call:rejected', {
        callId: cid,
        conversationId: Number(conversationId),
        fromUser: socket.user,
      });
    });

    socket.on('call:end', ({ callId, conversationId, targetUserIds = [] }) => {
      const cid = Number(callId);
      const sess = clearCallSession(cid);
      const notifyIds = sess
        ? [...new Set([sess.callerId, ...sess.targetIds, ...targetUserIds.map(Number)])].filter((id) => id && id !== userId)
        : targetUserIds.map(Number).filter((id) => id && id !== userId);
      for (const tid of notifyIds) {
        setUserBusy(tid, `call:${cid}`, false);
        emitToUser(tid, 'call:ended', {
          callId: cid,
          conversationId: Number(conversationId),
          fromUser: socket.user,
        });
      }
    });

    // Hold / Resume notification
    socket.on('call:hold', ({ callId, toUserId, onHold }) => {
      if (!toUserId) return;
      emitToUser(toUserId, 'call:hold', {
        callId: Number(callId),
        fromUserId: userId,
        onHold: Boolean(onHold),
      });
    });

    // Immediate Stop Screen Share sync (clears stale frames & revokes remote control)
    socket.on('screen:stopped', ({ callId, toUserId }) => {
      if (!toUserId) return;
      emitToUser(toUserId, 'screen:stopped', {
        callId: Number(callId),
        fromUserId: userId,
      });
    });

    // Permission-based Remote Screen Control signaling (explicit owner approval required)
    socket.on('rc:request', ({ callId, toUserId }) => {
      if (!toUserId) return;
      emitToUser(toUserId, 'rc:request', {
        callId: Number(callId),
        fromUser: socket.user,
      });
    });
    socket.on('rc:allow', ({ callId, toUserId }) => {
      if (!toUserId) return;
      emitToUser(toUserId, 'rc:allow', {
        callId: Number(callId),
        fromUserId: userId,
      });
    });
    socket.on('rc:deny', ({ callId, toUserId }) => {
      if (!toUserId) return;
      emitToUser(toUserId, 'rc:deny', {
        callId: Number(callId),
        fromUserId: userId,
      });
    });
    socket.on('rc:revoke', ({ callId, toUserId }) => {
      if (!toUserId) return;
      emitToUser(toUserId, 'rc:revoke', {
        callId: Number(callId),
        fromUserId: userId,
      });
    });
    socket.on('rc:release', ({ callId, toUserId }) => {
      if (!toUserId) return;
      emitToUser(toUserId, 'rc:release', {
        callId: Number(callId),
        fromUserId: userId,
      });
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
          // Clean up any active/ringing calls involving this user so Busy never gets stuck
          for (const [cid, sess] of [...activeCallSessions.entries()]) {
            if (sess.callerId === userId || sess.targetIds.includes(userId)) {
              clearCallSession(cid);
              const others = [sess.callerId, ...sess.targetIds].filter((id) => id && id !== userId);
              for (const oid of others) {
                emitToUser(oid, 'call:ended', {
                  callId: cid,
                  conversationId: sess.conversationId,
                  reason: 'DISCONNECTED',
                });
              }
            }
          }
          busyReasons.delete(userId);
        }
      }
      broadcastPresence();
    });
  });

  ioInstance = io;
  return io;
}
