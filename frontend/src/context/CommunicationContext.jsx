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
  const [heldCall, setHeldCall] = useState(null); // Secondary call placed On Hold during switch
  const [remoteOnHold, setRemoteOnHold] = useState(false);
  const [callMinimized, setCallMinimized] = useState(false);
  const [callMaximized, setCallMaximized] = useState(false);
  const [callSeconds, setCallSeconds] = useState(0);
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);

  // Permission-based Remote Control signaling state
  const [rcIncomingRequest, setRcIncomingRequest] = useState(null); // { callId, fromUser }
  const [rcPendingRequest, setRcPendingRequest] = useState(false);
  const [rcActiveOwner, setRcActiveOwner] = useState(false);
  const [rcActiveViewer, setRcActiveViewer] = useState(false);

  // Unanswered announcement guard ref
  const announcedCallIdsRef = useRef(new Set());
  const heldPcRef = useRef(null);

  // Audio device selection & hot-swap state (System Default by default — NO headset required!)
  const [audioInputDevices, setAudioInputDevices] = useState([]);
  const [audioOutputDevices, setAudioOutputDevices] = useState([]);
  const [selectedMicId, setSelectedMicId] = useState(() => {
    try { return localStorage.getItem('attendflow_audio_mic') || ''; } catch { return ''; }
  });
  const [selectedSpeakerId, setSelectedSpeakerId] = useState(() => {
    try { return localStorage.getItem('attendflow_audio_speaker') || ''; } catch { return ''; }
  });
  const [audioSettingsOpen, setAudioSettingsOpen] = useState(false);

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

  const cancelVoiceAnnouncement = useCallback(() => {
    try {
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // ignore
    }
  }, []);

  const speakUnavailableAnnouncement = useCallback((calleeName, onDone) => {
    const safeName = String(calleeName || 'The employee').trim();
    const message = `${safeName} is currently unavailable. Please try again later.`;
    try {
      if (typeof window === 'undefined' || !window.speechSynthesis) {
        setTimeout(() => onDone?.(), 2600);
        return;
      }
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(message);
      utter.lang = 'en-IN';
      utter.rate = 0.96;
      utter.pitch = 1.04;
      const voices = window.speechSynthesis.getVoices?.() || [];
      const femaleVoice =
        voices.find((v) => /zira|aria|jenny|samantha|victoria|karen|google uk english female|female/i.test(v.name) && /^en/i.test(v.lang)) ||
        voices.find((v) => /zira|aria|jenny|samantha|victoria|karen|female/i.test(v.name)) ||
        voices.find((v) => /^en/i.test(v.lang));
      if (femaleVoice) utter.voice = femaleVoice;
      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        onDone?.();
      };
      utter.onend = done;
      utter.onerror = done;
      window.speechSynthesis.speak(utter);
      // Safety fallback if browser speech engine never fires onend
      setTimeout(done, 8000);
    } catch {
      setTimeout(() => onDone?.(), 2600);
    }
  }, []);

  const clearRemoteControlState = useCallback(() => {
    setRcIncomingRequest(null);
    setRcPendingRequest(false);
    setRcActiveOwner(false);
    setRcActiveViewer(false);
  }, []);

  const stopScreenShare = useCallback(async (notifyPeer = true) => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    setIsScreenSharing(false);
    clearRemoteControlState();
    // Restore camera video track if active (or null for audio-only call)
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
    if (notifyPeer && activeCall?.callId && activeCall?.peerUser?.id) {
      socketRef.current?.emit('screen:stopped', {
        callId: activeCall.callId,
        toUserId: activeCall.peerUser.id,
      });
    }
  }, [activeCall, clearRemoteControlState]);

  const cleanupMedia = useCallback(() => {
    stopRingtone();
    cancelVoiceAnnouncement();
    clearRemoteControlState();
    setRemoteOnHold(false);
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
  }, [stopRingtone, cancelVoiceAnnouncement, clearRemoteControlState]);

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

  const refreshAudioDevices = useCallback(async () => {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) return { inputs: [], outputs: [] };
      const all = await navigator.mediaDevices.enumerateDevices();
      const inputs = all
        .filter((d) => d.kind === 'audioinput')
        .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Microphone ${i + 1}` }));
      const outputs = all
        .filter((d) => d.kind === 'audiooutput')
        .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Speaker ${i + 1}` }));
      setAudioInputDevices(inputs);
      setAudioOutputDevices(outputs);
      // Clear stale saved device IDs when a headset is unplugged
      setSelectedMicId((cur) => {
        if (cur && !inputs.some((d) => d.deviceId === cur)) {
          try { localStorage.removeItem('attendflow_audio_mic'); } catch {}
          return '';
        }
        return cur;
      });
      setSelectedSpeakerId((cur) => {
        if (cur && !outputs.some((d) => d.deviceId === cur)) {
          try { localStorage.removeItem('attendflow_audio_speaker'); } catch {}
          return '';
        }
        return cur;
      });
      return { inputs, outputs };
    } catch {
      return { inputs: [], outputs: [] };
    }
  }, []);

  const applySpeakerSink = useCallback(async (sinkId) => {
    const el = remoteAudioRef.current;
    if (!el || typeof el.setSinkId !== 'function') return;
    try {
      await el.setSinkId(sinkId || '');
    } catch {
      try { await el.setSinkId(''); } catch {}
    }
  }, []);

  const acquireMediaStream = useCallback(async (wantVideo = false) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Audio/video calling is not supported on this device or browser.');
    }

    const attempt = async (constraints) => navigator.mediaDevices.getUserMedia(constraints);

    let stream = null;
    let lastErr = null;

    // 1. Try selected mic with { ideal } (NEVER { exact }) only if user selected one
    if (selectedMicId) {
      try {
        stream = await attempt({
          audio: { deviceId: { ideal: selectedMicId } },
          video: Boolean(wantVideo),
        });
      } catch (err) {
        lastErr = err;
        // Clear unavailable headset selection & fall back cleanly to System Default below
        setSelectedMicId('');
        try { localStorage.removeItem('attendflow_audio_mic'); } catch {}
      }
    }

    // 2. System Default microphone fallback (pure audio: true — NO exact deviceId, NO restrictive constraints!)
    if (!stream) {
      try {
        stream = await attempt({ audio: true, video: Boolean(wantVideo) });
      } catch (err) {
        lastErr = err;
        // If video failed (e.g. camera busy/missing), retry audio-only once
        if (wantVideo && err?.name !== 'NotAllowedError' && err?.name !== 'PermissionDeniedError') {
          try {
            stream = await attempt({ audio: true, video: false });
          } catch (err2) {
            lastErr = err2;
          }
        }
      }
    }

    if (stream) {
      refreshAudioDevices();
      return stream;
    }

    const name = lastErr?.name || '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      throw new Error('Microphone access is blocked. Please enable microphone permission in Windows Settings.');
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      throw new Error('No microphone is available. Please connect or enable a microphone.');
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      throw new Error('Microphone exists but cannot be accessed. It may be in use by another application.');
    }
    if (name === 'OverconstrainedError') {
      throw new Error('The selected microphone constraints cannot be satisfied.');
    }
    throw new Error(lastErr?.message || 'Unable to access microphone.');
  }, [selectedMicId, refreshAudioDevices]);

  const selectMicDevice = useCallback(async (deviceId) => {
    const id = deviceId || '';
    setSelectedMicId(id);
    try {
      if (id) localStorage.setItem('attendflow_audio_mic', id);
      else localStorage.removeItem('attendflow_audio_mic');
    } catch {}
    // Hot-swap microphone inside active call without disconnecting!
    if (pcRef.current && localStreamRef.current) {
      try {
        const nextStream = await navigator.mediaDevices.getUserMedia({
          audio: id ? { deviceId: { ideal: id } } : true,
          video: false,
        });
        const nextTrack = nextStream.getAudioTracks()[0];
        if (!nextTrack) return;
        nextTrack.enabled = !micMuted;
        const sender = pcRef.current.getSenders().find((s) => s.track?.kind === 'audio');
        if (sender) await sender.replaceTrack(nextTrack);
        localStreamRef.current.getAudioTracks().forEach((t) => t.stop());
        const videoTracks = localStreamRef.current.getVideoTracks();
        localStreamRef.current = new MediaStream([nextTrack, ...videoTracks]);
      } catch (err) {
        showToast(err?.message || 'Unable to switch microphone.', 'error');
      }
    }
  }, [micMuted, showToast]);

  const selectSpeakerDevice = useCallback(async (deviceId) => {
    const id = deviceId || '';
    setSelectedSpeakerId(id);
    try {
      if (id) localStorage.setItem('attendflow_audio_speaker', id);
      else localStorage.removeItem('attendflow_audio_speaker');
    } catch {}
    await applySpeakerSink(id);
  }, [applySpeakerSink]);

  const testSpeaker = useCallback(() => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, ctx.currentTime);
      osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.14);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.36);
    } catch {
      showToast('Unable to play speaker test tone.', 'error');
    }
  }, [showToast]);

  // Listen for headset plug/unplug events & recover audio track during active call
  useEffect(() => {
    refreshAudioDevices();
    const onDeviceChange = async () => {
      await refreshAudioDevices();
      if (pcRef.current && localStreamRef.current) {
        const curTrack = localStreamRef.current.getAudioTracks()[0];
        if (!curTrack || curTrack.readyState === 'ended') {
          try {
            const fallback = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
            const nextTrack = fallback.getAudioTracks()[0];
            if (nextTrack) {
              nextTrack.enabled = !micMuted;
              const sender = pcRef.current.getSenders().find((s) => s.track?.kind === 'audio');
              if (sender) await sender.replaceTrack(nextTrack);
              const videoTracks = localStreamRef.current.getVideoTracks();
              localStreamRef.current = new MediaStream([nextTrack, ...videoTracks]);
              showToast('Switched to default microphone.', 'info');
            }
          } catch {
            // keep call alive; user can manually pick another device
          }
        }
      }
    };
    navigator.mediaDevices?.addEventListener?.('devicechange', onDeviceChange);
    return () => navigator.mediaDevices?.removeEventListener?.('devicechange', onDeviceChange);
  }, [refreshAudioDevices, micMuted, showToast]);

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
      loadConversations?.();
    });
    sock.on('comm:task_updated', (payload) => {
      showToast(`Task updated: ${payload?.title || 'Task'}`, 'info');
      window.dispatchEvent(new CustomEvent('attendflow:comm-task', { detail: payload }));
    });
    sock.on('comm:notification', (payload) => {
      const nid = payload?.id ? String(payload.id) : null;
      if (nid && notifiedTaskIdsRef.current.has(nid)) return;
      if (nid) notifiedTaskIdsRef.current.add(nid);
      const title = payload?.title || 'AttendFlow Notification';
      const body = payload?.body || '';
      showToast(`${title}${body ? ` — ${body}` : ''}`, payload?.kind === 'regularization_decision' && payload?.status === 'Rejected' ? 'warning' : 'info');
      playMessageChime();
      if (window.electronAPI?.sendDesktopNotification) {
        window.electronAPI.sendDesktopNotification(title, body, payload || {});
      }
      window.dispatchEvent(new CustomEvent('attendflow:notification', { detail: payload }));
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
      cancelVoiceAnnouncement();
      showToast('Call declined.', 'info');
      cleanupMedia();
      setActiveCall(null);
    });

    sock.on('call:busy', ({ message }) => {
      stopRingtone();
      cancelVoiceAnnouncement();
      showToast(message || 'User is Busy', 'warning');
      cleanupMedia();
      setActiveCall(null);
    });

    sock.on('call:offline', ({ message }) => {
      stopRingtone();
      cancelVoiceAnnouncement();
      showToast(message || 'Employee is Offline', 'info');
      cleanupMedia();
      setActiveCall(null);
    });

    sock.on('call:duplicate', ({ message }) => {
      stopRingtone();
      setCallMinimized(false);
      showToast(message || 'Already in a call with this employee.', 'info');
    });

    sock.on('call:no_answer', ({ callId, calleeName }) => {
      stopRingtone();
      const key = String(callId || 'na');
      if (announcedCallIdsRef.current.has(key)) return;
      announcedCallIdsRef.current.add(key);
      const name = calleeName || 'The employee';
      setActiveCall((prev) =>
        prev
          ? { ...prev, status: 'NO_ANSWER', statusText: `${name} is currently unavailable.` }
          : {
              callId,
              callType: 'AUDIO',
              peerUser: { employee_name: name },
              status: 'NO_ANSWER',
              statusText: `${name} is currently unavailable.`,
            }
      );
      setCallMinimized(false);
      speakUnavailableAnnouncement(name, () => {
        cleanupMedia();
        setActiveCall(null);
        window.dispatchEvent(new CustomEvent('attendflow:comm-call-ended'));
      });
    });

    sock.on('call:hold', ({ onHold }) => {
      setRemoteOnHold(Boolean(onHold));
      if (remoteAudioRef.current) {
        remoteAudioRef.current.muted = Boolean(onHold);
      }
    });

    sock.on('screen:stopped', () => {
      setHasRemoteVideo(false);
      clearRemoteControlState();
      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = null;
      }
      showToast('Screen sharing stopped.', 'info');
    });

    // Remote Control Permission Signaling
    sock.on('rc:request', (payload) => {
      setRcIncomingRequest(payload);
    });
    sock.on('rc:allow', () => {
      setRcPendingRequest(false);
      setRcActiveViewer(true);
      showToast('Remote control approved (note: native OS input addon required for live cursor injection).', 'info');
    });
    sock.on('rc:deny', () => {
      setRcPendingRequest(false);
      setRcActiveViewer(false);
      showToast('Remote control request denied.', 'info');
    });
    sock.on('rc:revoke', () => {
      setRcActiveViewer(false);
      setRcPendingRequest(false);
      showToast('Remote control revoked by screen owner.', 'info');
    });
    sock.on('rc:release', () => {
      setRcActiveOwner(false);
      setRcIncomingRequest(null);
      showToast('Remote participant released control.', 'info');
    });

    sock.on('call:ended', () => {
      stopRingtone();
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

  // Windows Taskbar Unread Message Count Badge (Electron overlay icon)
  useEffect(() => {
    if (!window.electronAPI?.setUnreadBadge) return;
    const count = Math.max(0, Number(totalUnread || 0));
    if (count === 0) {
      window.electronAPI.setUnreadBadge(0, null).catch(() => {});
      return;
    }
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 32;
      canvas.height = 32;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.beginPath();
      ctx.arc(16, 16, 15, 0, Math.PI * 2);
      ctx.fillStyle = '#EF4444';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();
      const label = count > 99 ? '99+' : String(count);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `bold ${label.length >= 3 ? 11 : label.length === 2 ? 14 : 18}px Segoe UI, Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 16, 17);
      const dataUrl = canvas.toDataURL('image/png');
      window.electronAPI.setUnreadBadge(count, dataUrl).catch(() => {});
    } catch {
      // ignore canvas errors
    }
  }, [totalUnread]);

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
      if (!targetUserIds?.length) return;
      // Prevent duplicate call to the same employee
      if (activeCall && Number(activeCall.peerUser?.id) === Number(targetUserIds[0])) {
        setCallMinimized(false);
        showToast('Already in a call with this employee.', 'info');
        return;
      }
      // If calling a DIFFERENT employee while already in a call, place current call On Hold!
      if (activeCall && activeCall.status === 'CONNECTED' && !heldCall) {
        if (pcRef.current) {
          heldPcRef.current = pcRef.current;
          pcRef.current = null;
        }
        socketRef.current?.emit('call:hold', {
          callId: activeCall.callId,
          toUserId: activeCall.peerUser?.id,
          onHold: true,
        });
        setHeldCall({ ...activeCall, status: 'ON_HOLD' });
      } else if (activeCall) {
        setCallMinimized(false);
        showToast('Already handling two calls. End one call before starting another.', 'warning');
        return;
      }
      if (callType === 'VIDEO' && !hasCamera) {
        showToast('Camera not available.', 'error');
        return;
      }
      cancelVoiceAnnouncement();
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
        startRingtone();
        setTimeout(() => {
          if (localVideoRef.current) localVideoRef.current.srcObject = stream;
        }, 80);
        socketRef.current?.emit('call:invite', {
          callId: created.callId,
          conversationId,
          targetUserIds,
          callType,
          isGroup,
          calleeName: displayName || '',
        });
      } catch (err) {
        cleanupMedia();
        showToast(err.message || 'Unable to start call.', 'error');
      }
    },
    [activeCall, heldCall, hasCamera, acquireMediaStream, createPeerConnection, cleanupMedia, startRingtone, cancelVoiceAnnouncement, showToast]
  );

  const switchCalls = useCallback(() => {
    if (!activeCall || !heldCall) return;
    const prevActive = activeCall;
    const prevHeld = heldCall;
    const prevActivePc = pcRef.current;
    const prevHeldPc = heldPcRef.current;

    // Put active on hold & resume held
    socketRef.current?.emit('call:hold', {
      callId: prevActive.callId,
      toUserId: prevActive.peerUser?.id,
      onHold: true,
    });
    socketRef.current?.emit('call:hold', {
      callId: prevHeld.callId,
      toUserId: prevHeld.peerUser?.id,
      onHold: false,
    });

    pcRef.current = prevHeldPc;
    heldPcRef.current = prevActivePc;
    setActiveCall({ ...prevHeld, status: 'CONNECTED' });
    setHeldCall({ ...prevActive, status: 'ON_HOLD' });
  }, [activeCall, heldCall]);

  const requestRemoteControl = useCallback(() => {
    if (!activeCall?.callId || !activeCall?.peerUser?.id) return;
    setRcPendingRequest(true);
    socketRef.current?.emit('rc:request', {
      callId: activeCall.callId,
      toUserId: activeCall.peerUser.id,
    });
  }, [activeCall]);

  const allowRemoteControl = useCallback(() => {
    if (!rcIncomingRequest) return;
    setRcActiveOwner(true);
    socketRef.current?.emit('rc:allow', {
      callId: rcIncomingRequest.callId,
      toUserId: rcIncomingRequest.fromUser?.id,
    });
    setRcIncomingRequest(null);
  }, [rcIncomingRequest]);

  const denyRemoteControl = useCallback(() => {
    if (!rcIncomingRequest) return;
    socketRef.current?.emit('rc:deny', {
      callId: rcIncomingRequest.callId,
      toUserId: rcIncomingRequest.fromUser?.id,
    });
    setRcIncomingRequest(null);
  }, [rcIncomingRequest]);

  const revokeRemoteControl = useCallback(() => {
    setRcActiveOwner(false);
    if (activeCall?.callId && activeCall?.peerUser?.id) {
      socketRef.current?.emit('rc:revoke', {
        callId: activeCall.callId,
        toUserId: activeCall.peerUser.id,
      });
    }
  }, [activeCall]);

  const releaseRemoteControl = useCallback(() => {
    setRcActiveViewer(false);
    setRcPendingRequest(false);
    if (activeCall?.callId && activeCall?.peerUser?.id) {
      socketRef.current?.emit('rc:release', {
        callId: activeCall.callId,
        toUserId: activeCall.peerUser.id,
      });
    }
  }, [activeCall]);

  const dismissNoAnswer = useCallback(() => {
    cancelVoiceAnnouncement();
    cleanupMedia();
    setActiveCall(null);
  }, [cancelVoiceAnnouncement, cleanupMedia]);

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
        heldCall,
        remoteOnHold,
        switchCalls,
        dismissNoAnswer,
        rcIncomingRequest,
        rcPendingRequest,
        rcActiveOwner,
        rcActiveViewer,
        requestRemoteControl,
        allowRemoteControl,
        denyRemoteControl,
        revokeRemoteControl,
        releaseRemoteControl,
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
        audioInputDevices,
        audioOutputDevices,
        selectedMicId,
        selectedSpeakerId,
        audioSettingsOpen,
        setAudioSettingsOpen,
        refreshAudioDevices,
        selectMicDevice,
        selectSpeakerDevice,
        testSpeaker,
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
