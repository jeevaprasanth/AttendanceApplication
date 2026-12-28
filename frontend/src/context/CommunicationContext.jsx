import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { apiRequest, getSocketOrigin, getToken } from '../utils/api.js';
import { useAuth } from './AuthContext.jsx';
import { useToast } from './ToastContext.jsx';

const CommunicationContext = createContext(null);
const RTC_CONFIG = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

export function playMessageChime() {
  try {
    if (window.electronAPI?.playNotificationSound) {
      window.electronAPI.playNotificationSound({ volume: 0.45 }).catch(() => {});
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.075, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.3);
  } catch {
    // ignore autoplay restriction
  }
}

export function CommunicationProvider({ children }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const myId = Number(user?.id || 0);

  const [onlineIds, setOnlineIds] = useState(new Set());
  const [busyIds, setBusyIds] = useState(new Set());
  const [totalUnread, setTotalUnread] = useState(0);
  const [socketConnected, setSocketConnected] = useState(false);
  const [hasCamera, setHasCamera] = useState(true);

  // Global call state (works across EVERY page!)
  const [incomingCall, setIncomingCall] = useState(null);
  const [activeCall, setActiveCall] = useState(null);
  const [callMinimized, setCallMinimized] = useState(false);
  const [callMaximized, setCallMaximized] = useState(false);
  const [callSeconds, setCallSeconds] = useState(0);
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);

  // Electron screen/window picker state
  const [screenPickerOpen, setScreenPickerOpen] = useState(false);
  const [screenPickerLoading, setScreenPickerLoading] = useState(false);
  const [screenPickerError, setScreenPickerError] = useState(null);
  const [displaySources, setDisplaySources] = useState([]);

  // Read-only Employee Profile viewer
  const [viewingProfileId, setViewingProfileId] = useState(null);

  const socketRef = useRef(null);
  const pcRef = useRef(null);
  const localStreamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const localVideoRef = useRef(null);
  const ringtoneTimerRef = useRef(null);
  const activeConvIdRef = useRef(null);
  const notifiedMsgIdsRef = useRef(new Set());
  const notifiedTaskIdsRef = useRef(new Set());
  const notifiedCallIdsRef = useRef(new Set());

  const setActiveConversationId = useCallback((convId) => {
    activeConvIdRef.current = convId ? Number(convId) : null;
  }, []);

  const refreshUnreadCount = useCallback(async () => {
    if (!myId) {
      setTotalUnread(0);
      return;
    }
    try {
      const res = await apiRequest('/communication/unread-count');
      setTotalUnread(Number(res?.totalUnread || 0));
    } catch {
      // non-blocking
    }
  }, [myId]);

  const stopRingtone = useCallback(() => {
    if (ringtoneTimerRef.current) {
      clearInterval(ringtoneTimerRef.current);
      ringtoneTimerRef.current = null;
    }
  }, []);

  const startRingtone = useCallback(() => {
    stopRingtone();
    const beep = () => {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(523.25, ctx.currentTime);
        osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.16);
        gain.gain.setValueAtTime(0.07, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.58);
      } catch {
        // ignore
      }
    };
    beep();
    ringtoneTimerRef.current = setInterval(beep, 1900);
  }, [stopRingtone]);

  // Camera availability detection
  useEffect(() => {
    const check = async () => {
      try {
        if (!navigator.mediaDevices?.enumerateDevices) return;
        const list = await navigator.mediaDevices.enumerateDevices();
        setHasCamera(list.some((d) => d.kind === 'videoinput'));
      } catch {
        setHasCamera(false);
      }
    };
    check();
    navigator.mediaDevices?.addEventListener?.('devicechange', check);
    return () => navigator.mediaDevices?.removeEventListener?.('devicechange', check);
  }, []);

  // Call duration timer
  useEffect(() => {
    if (!activeCall || activeCall.status !== 'CONNECTED') {
      setCallSeconds(0);
      return undefined;
    }
    const id = setInterval(() => setCallSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [activeCall?.status, activeCall?.callId]);

  const stopScreenShare = useCallback(async () => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    setIsScreenSharing(false);
    // Restore camera video track if active
    const camTrack = localStreamRef.current?.getVideoTracks()?.[0] || null;
    if (pcRef.current) {
      const sender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) {
        try {
          await sender.replaceTrack(camTrack);
        } catch {
          // ignore
        }
      }
    }
  }, []);

  const cleanupMedia = useCallback(() => {
    stopRingtone();
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    setIsScreenSharing(false);
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;
    setMicMuted(false);
    setCamOff(false);
    setCallMinimized(false);
    setCallMaximized(false);
    setHasRemoteVideo(false);
    setScreenPickerOpen(false);
  }, [stopRingtone]);

  const createPeerConnection = useCallback((callId, peerUserId) => {
    const pc = new RTCPeerConnection(RTC_CONFIG);
    pc.onicecandidate = (e) => {
      if (e.candidate) {
        socketRef.current?.emit('call:ice', { callId, toUserId: peerUserId, candidate: e.candidate });
      }
    };
    pc.ontrack = (e) => {
      if (e.streams[0]) {
        const hasVid = e.streams[0].getVideoTracks().some((t) => t.readyState === 'live');
        setHasRemoteVideo(hasVid);
        if (e.track?.kind === 'video') {
          e.track.onended = () => setHasRemoteVideo(false);
          e.track.onmute = () => setHasRemoteVideo(false);
          e.track.onunmute = () => setHasRemoteVideo(true);
        }
        if (remoteVideoRef.current) remoteVideoRef.current.srcObject = e.streams[0];
        if (remoteAudioRef.current) {
          remoteAudioRef.current.srcObject = e.streams[0];
          remoteAudioRef.current.play?.().catch(() => {});
        }
      }
    };
    pcRef.current = pc;
    return pc;
  }, []);

  const acquireMediaStream = useCallback(async (wantVideo = false) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Audio/video calling is not supported on this device or browser.');
    }
    if (typeof navigator.mediaDevices.enumerateDevices === 'function') {
      const devices = await navigator.mediaDevices.enumerateDevices();
      if (!devices.some((d) => d.kind === 'audioinput')) {
        throw new Error('No microphone detected. Please connect a microphone and try again.');
      }
      if (wantVideo && !devices.some((d) => d.kind === 'videoinput')) {
        throw new Error('No camera detected. Please connect a camera or start an audio call.');
      }
    }
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: true, video: Boolean(wantVideo) });
    } catch (err) {
      const name = err?.name || '';
      if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        throw new Error('No microphone detected. Please connect a microphone and try again.');
      }
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        throw new Error('Microphone permission denied. Please allow microphone access and try again.');
      }
      if (name === 'NotReadableError' || name === 'TrackStartError') {
        throw new Error('Microphone is unavailable or currently being used by another application.');
      }
      if (name === 'OverconstrainedError') {
        return navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      }
      throw new Error(err?.message || 'Unable to access microphone/camera.');
    }
  }, []);

  // Global persistent Socket.IO connection (NEVER disconnects on page switch or minimize!)
  useEffect(() => {
    if (!myId) {
      setSocketConnected(false);
      setOnlineIds(new Set());
      setBusyIds(new Set());
      setTotalUnread(0);
      return undefined;
    }

    const token = getToken();
    if (!token) return undefined;

    refreshUnreadCount();

    const sock = io(getSocketOrigin(), {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 1500,
    });
    socketRef.current = sock;

    sock.on('connect', () => {
      setSocketConnected(true);
      refreshUnreadCount();
      // Recover any missed updates after reconnect
      window.dispatchEvent(new CustomEvent('attendflow:data-changed', { detail: { scope: 'reconnect' } }));
    });
    sock.on('disconnect', () => setSocketConnected(false));

    // Role-scoped real-time app data synchronization (attendance, leaves, users, projects, org-tree)
    sock.on('app:data_changed', (payload) => {
      window.dispatchEvent(new CustomEvent('attendflow:data-changed', { detail: payload }));
    });

    sock.on('comm:presence', ({ onlineUserIds, busyUserIds }) => {
      if (Array.isArray(onlineUserIds)) setOnlineIds(new Set(onlineUserIds.map(Number)));
      if (Array.isArray(busyUserIds)) setBusyIds(new Set(busyUserIds.map(Number)));
    });

    sock.on('comm:message', (msg) => {
      if (!msg) return;
      const isMine = Number(msg.sender_id) === myId;
      const isSelf = msg.conversation_type === 'SELF';
      const inCurrent = Number(msg.conversation_id) === Number(activeConvIdRef.current);

      if (!isMine && !isSelf) {
        if (!inCurrent) {
          sock.emit('comm:delivered', { messageId: msg.id, conversationId: msg.conversation_id });
          refreshUnreadCount();
          if (!notifiedMsgIdsRef.current.has(msg.id)) {
            notifiedMsgIdsRef.current.add(msg.id);
            playMessageChime();
            const preview = String(msg.message_text || 'Sent an attachment').slice(0, 90);
            const sender = msg.sender_name || 'New message';
            if (!document.hidden) {
              showToast(`${sender}: ${preview}`, 'info');
            }
            if (window.electronAPI?.sendDesktopNotification) {
              window.electronAPI.sendDesktopNotification(sender, preview, {
                conversationId: msg.conversation_id,
                messageId: msg.id,
                kind: 'message',
              });
            } else if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.hidden) {
              new Notification(sender, { body: preview });
            }
          }
        }
      }
      window.dispatchEvent(new CustomEvent('attendflow:comm-message', { detail: msg }));
    });

    sock.on('comm:receipt', (payload) => {
      refreshUnreadCount();
      window.dispatchEvent(new CustomEvent('attendflow:comm-receipt', { detail: payload }));
    });
    sock.on('comm:reaction', (payload) => {
      window.dispatchEvent(new CustomEvent('attendflow:comm-reaction', { detail: payload }));
    });
    sock.on('comm:message_edited', (payload) => {
      window.dispatchEvent(new CustomEvent('attendflow:comm-edited', { detail: payload }));
    });
    sock.on('comm:message_deleted', (payload) => {
      window.dispatchEvent(new CustomEvent('attendflow:comm-deleted', { detail: payload }));
    });
    sock.on('comm:typing', (payload) => {
      window.dispatchEvent(new CustomEvent('attendflow:comm-typing', { detail: payload }));
    });
    sock.on('comm:conversation_created', (payload) => {
      window.dispatchEvent(new CustomEvent('attendflow:comm-conv-created', { detail: payload }));
    });
    sock.on('comm:group_updated', (payload) => {
      window.dispatchEvent(new CustomEvent('attendflow:comm-group-updated', { detail: payload }));
    });
    sock.on('comm:group_deleted', (payload) => {
      window.dispatchEvent(new CustomEvent('attendflow:comm-group-deleted', { detail: payload }));
    });
    sock.on('comm:meeting_invited', ({ title }) => {
      showToast(`Meeting invitation: ${title}`, 'info');
      window.dispatchEvent(new CustomEvent('attendflow:comm-meeting'));
    });

    sock.on('comm:task_assigned', (payload) => {
      const tid = payload?.taskId ? `assign-${payload.taskId}` : null;
      if (tid && notifiedTaskIdsRef.current.has(tid)) return;
      if (tid) notifiedTaskIdsRef.current.add(tid);
      const taskTitle = payload?.title || 'New Task';
      const by = payload?.assignedBy ? ` by ${payload.assignedBy}` : '';
      const due = payload?.dueDate ? ` · Due ${String(payload.dueDate).slice(0, 10)}` : '';
      showToast(`Task assigned${by}: ${taskTitle}${due}`, 'info');
      playMessageChime();
      if (window.electronAPI?.sendDesktopNotification) {
        window.electronAPI.sendDesktopNotification(
          `New Task Assigned${by}`,
          `${taskTitle}${due}`,
          { conversationId: payload?.conversationId || null, kind: 'task' }
        );
      }
      window.dispatchEvent(new CustomEvent('attendflow:comm-task', { detail: payload }));
    });
    sock.on('comm:task_updated', (payload) => {
      showToast(`Task updated: ${payload?.title || 'Task'}`, 'info');
      window.dispatchEvent(new CustomEvent('attendflow:comm-task', { detail: payload }));
    });

    // Global incoming call (shows bottom-right on ANY page, deduplicated!)
    sock.on('call:incoming', (payload) => {
      const cid = payload?.callId ? String(payload.callId) : null;
      if (cid && notifiedCallIdsRef.current.has(cid)) return;
      if (cid) notifiedCallIdsRef.current.add(cid);
      setIncomingCall(payload);
      startRingtone();
      if (window.electronAPI?.sendDesktopNotification) {
        window.electronAPI.sendDesktopNotification(
          `Incoming ${payload.callType === 'VIDEO' ? 'Video' : 'Audio'} Call`,
          payload.fromUser?.employee_name || 'Employee is calling...',
          { callId: payload.callId, callType: payload.callType, kind: 'call' }
        );
      }
    });

    sock.on('call:accepted', async ({ callId, fromUser }) => {
      stopRingtone();
      setActiveCall((prev) => (prev ? { ...prev, status: 'CONNECTED', peerUser: fromUser } : prev));
      try {
        const pc = pcRef.current || createPeerConnection(callId, fromUser.id);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        sock.emit('call:offer', { callId, toUserId: fromUser.id, sdp: offer });
      } catch {
        // ignore
      }
    });

    sock.on('call:rejected', () => {
      stopRingtone();
      showToast('Call declined.', 'info');
      cleanupMedia();
      setActiveCall(null);
    });

    sock.on('call:ended', () => {
      cleanupMedia();
      setActiveCall(null);
      setIncomingCall(null);
      window.dispatchEvent(new CustomEvent('attendflow:comm-call-ended'));
    });

    sock.on('call:offer', async ({ callId, fromUserId, sdp }) => {
      try {
        const pc = pcRef.current || createPeerConnection(callId, fromUserId);
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        sock.emit('call:answer', { callId, toUserId: fromUserId, sdp: answer });
      } catch {
        // ignore
      }
    });

    sock.on('call:answer', async ({ sdp }) => {
      try {
        if (pcRef.current) await pcRef.current.setRemoteDescription(new RTCSessionDescription(sdp));
      } catch {
        // ignore
      }
    });

    sock.on('call:ice', async ({ candidate }) => {
      try {
        if (pcRef.current && candidate) await pcRef.current.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // ignore
      }
    });

    return () => {
      sock.disconnect();
      socketRef.current = null;
      cleanupMedia();
    };
  }, [myId, refreshUnreadCount, startRingtone, stopRingtone, cleanupMedia, createPeerConnection, showToast]);

  // Clicking native Electron notification restores/focuses app and routes target
  useEffect(() => {
    if (!window.electronAPI?.onNotificationClick) return undefined;
    return window.electronAPI.onNotificationClick((payload) => {
      window.electronAPI?.focusWindow?.();
      if (payload) {
        window.dispatchEvent(new CustomEvent('attendflow:notification-open', { detail: payload }));
      }
    });
  }, []);

  const startCall = useCallback(
    async ({ conversationId, displayName, avatarUrl, targetUserIds, callType = 'AUDIO', isGroup = false }) => {
      if (activeCall) return;
      if (callType === 'VIDEO' && !hasCamera) {
        showToast('Camera not available.', 'error');
        return;
      }
      if (!targetUserIds?.length) return;
      try {
        const stream = await acquireMediaStream(callType === 'VIDEO');
        localStreamRef.current = stream;
        const created = await apiRequest('/communication/calls', {
          method: 'POST',
          body: { conversation_id: conversationId, call_type: callType },
        });
        const pc = createPeerConnection(created.callId, targetUserIds[0]);
        stream.getTracks().forEach((t) => pc.addTrack(t, stream));
        setActiveCall({
          callId: created.callId,
          conversationId,
          callType,
          peerUser: { id: targetUserIds[0], employee_name: displayName, profile_image_url: avatarUrl || '' },
          targetUserIds,
          status: 'CALLING',
        });
        setCallMinimized(false);
        setTimeout(() => {
          if (localVideoRef.current) localVideoRef.current.srcObject = stream;
        }, 80);
        socketRef.current?.emit('call:invite', {
          callId: created.callId,
          conversationId,
          targetUserIds,
          callType,
          isGroup,
        });
      } catch (err) {
        cleanupMedia();
        showToast(err.message || 'Unable to start call.', 'error');
      }
    },
    [activeCall, hasCamera, acquireMediaStream, createPeerConnection, cleanupMedia, showToast]
  );

  const acceptIncomingCall = useCallback(async () => {
    if (!incomingCall) return;
    stopRingtone();
    try {
      const stream = await acquireMediaStream(incomingCall.callType === 'VIDEO' && hasCamera);
      localStreamRef.current = stream;
      const pc = createPeerConnection(incomingCall.callId, incomingCall.fromUser.id);
      stream.getTracks().forEach((t) => pc.addTrack(t, stream));
      await apiRequest(`/communication/calls/${incomingCall.callId}`, {
        method: 'PATCH',
        body: { call_status: 'ACTIVE' },
      });
      socketRef.current?.emit('call:accept', {
        callId: incomingCall.callId,
        conversationId: incomingCall.conversationId,
        toUserId: incomingCall.fromUser.id,
      });
      setActiveCall({
        callId: incomingCall.callId,
        conversationId: incomingCall.conversationId,
        callType: incomingCall.callType,
        peerUser: incomingCall.fromUser,
        targetUserIds: [incomingCall.fromUser.id],
        status: 'CONNECTED',
      });
      setCallMinimized(false);
      setIncomingCall(null);
      setTimeout(() => {
        if (localVideoRef.current) localVideoRef.current.srcObject = stream;
      }, 80);
    } catch (err) {
      cleanupMedia();
      showToast(err.message || 'Unable to accept call.', 'error');
    }
  }, [incomingCall, hasCamera, stopRingtone, acquireMediaStream, createPeerConnection, cleanupMedia, showToast]);

  const rejectIncomingCall = useCallback(async () => {
    if (!incomingCall) return;
    stopRingtone();
    socketRef.current?.emit('call:reject', {
      callId: incomingCall.callId,
      conversationId: incomingCall.conversationId,
      toUserId: incomingCall.fromUser.id,
    });
    apiRequest(`/communication/calls/${incomingCall.callId}`, {
      method: 'PATCH',
      body: { call_status: 'DECLINED' },
    }).catch(() => {});
    setIncomingCall(null);
  }, [incomingCall, stopRingtone]);

  const endActiveCall = useCallback(async () => {
    if (!activeCall) return;
    socketRef.current?.emit('call:end', {
      callId: activeCall.callId,
      conversationId: activeCall.conversationId,
      targetUserIds: activeCall.targetUserIds || [],
    });
    apiRequest(`/communication/calls/${activeCall.callId}`, {
      method: 'PATCH',
      body: { call_status: 'ENDED' },
    }).catch(() => {});
    cleanupMedia();
    setActiveCall(null);
    window.dispatchEvent(new CustomEvent('attendflow:comm-call-ended'));
  }, [activeCall, cleanupMedia]);

  const attachScreenStream = useCallback(
    async (screenStream) => {
      const screenTrack = screenStream.getVideoTracks()[0];
      if (!screenTrack) return;
      screenStreamRef.current = screenStream;
      setIsScreenSharing(true);

      const pc = pcRef.current;
      if (pc) {
        const videoSender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (videoSender) {
          await videoSender.replaceTrack(screenTrack);
        } else {
          pc.addTrack(screenTrack, screenStream);
          // Renegotiate SDP so remote peer receives the new screen track (crucial for audio->screen share!)
          const peerId = activeCall?.peerUser?.id;
          if (peerId && activeCall?.callId) {
            try {
              const offer = await pc.createOffer();
              await pc.setLocalDescription(offer);
              socketRef.current?.emit('call:offer', {
                callId: activeCall.callId,
                toUserId: peerId,
                sdp: offer,
              });
            } catch {
              // ignore renegotiation error
            }
          }
        }
      }
      screenTrack.onended = () => {
        stopScreenShare();
      };
    },
    [activeCall, stopScreenShare]
  );

  const openScreenPicker = useCallback(async () => {
    setScreenPickerOpen(true);
    setScreenPickerLoading(true);
    setScreenPickerError(null);
    setDisplaySources([]);
    try {
      const res = await window.electronAPI.getDisplaySources();
      if (res?.error && (!res.sources || res.sources.length === 0)) {
        setScreenPickerError(res.error);
      } else {
        setDisplaySources(res?.sources || []);
      }
    } catch (err) {
      setScreenPickerError(err?.message || 'Unable to list screens and application windows.');
    } finally {
      setScreenPickerLoading(false);
    }
  }, []);

  const closeScreenPicker = useCallback(() => {
    setScreenPickerOpen(false);
    setScreenPickerError(null);
  }, []);

  const selectAndStartScreenShare = useCallback(
    async (sourceId) => {
      if (!sourceId) return;
      try {
        await window.electronAPI.selectDisplaySource(sourceId);
        setScreenPickerOpen(false);
        const screenStream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: false,
        });
        await attachScreenStream(screenStream);
      } catch (err) {
        if (err?.name !== 'NotAllowedError') {
          showToast(err?.message || 'Unable to start screen sharing.', 'error');
        }
      }
    },
    [attachScreenStream, showToast]
  );

  const toggleScreenShare = useCallback(async () => {
    if (isScreenSharing) {
      await stopScreenShare();
      return;
    }
    if (window.electronAPI?.getDisplaySources && window.electronAPI?.selectDisplaySource) {
      await openScreenPicker();
      return;
    }
    try {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        throw new Error('Screen sharing is not supported on this device.');
      }
      const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      await attachScreenStream(screenStream);
    } catch (err) {
      if (err?.name !== 'NotAllowedError') {
        showToast(err.message || 'Unable to start screen sharing.', 'error');
      }
    }
  }, [isScreenSharing, stopScreenShare, openScreenPicker, attachScreenStream, showToast]);

  const toggleMic = useCallback(() => {
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !t.enabled;
    });
    setMicMuted((m) => !m);
  }, []);

  const toggleCam = useCallback(() => {
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = !t.enabled;
    });
    setCamOff((c) => !c);
  }, []);

  const getPresence = useCallback(
    (uid) => {
      const id = Number(uid);
      if (busyIds.has(id)) return 'BUSY';
      if (onlineIds.has(id)) return 'ONLINE';
      return 'OFFLINE';
    },
    [onlineIds, busyIds]
  );

  return (
    <CommunicationContext.Provider
      value={{
        socketRef,
        socketConnected,
        onlineIds,
        busyIds,
        getPresence,
        totalUnread,
        refreshUnreadCount,
        setActiveConversationId,
        hasCamera,
        incomingCall,
        activeCall,
        callMinimized,
        setCallMinimized,
        callMaximized,
        setCallMaximized,
        callSeconds,
        micMuted,
        camOff,
        isScreenSharing,
        hasRemoteVideo,
        screenPickerOpen,
        screenPickerLoading,
        screenPickerError,
        displaySources,
        openScreenPicker,
        closeScreenPicker,
        selectAndStartScreenShare,
        startCall,
        acceptIncomingCall,
        rejectIncomingCall,
        endActiveCall,
        toggleMic,
        toggleCam,
        toggleScreenShare,
        remoteVideoRef,
        remoteAudioRef,
        localVideoRef,
        viewingProfileId,
        openEmployeeProfile: (id) => setViewingProfileId(Number(id)),
        closeEmployeeProfile: () => setViewingProfileId(null),
      }}
    >
      {children}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />
    </CommunicationContext.Provider>
  );
}

export function useCommunication() {
  return useContext(CommunicationContext);
}
