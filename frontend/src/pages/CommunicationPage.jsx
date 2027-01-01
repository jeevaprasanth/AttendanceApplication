import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import JSZip from 'jszip';
import {
  MessageSquare,
  Users,
  Phone,
  Video,
  Search,
  Send,
  Paperclip,
  FolderUp,
  Download,
  FileText,
  Plus,
  X,
  Check,
  CheckCheck,
  Clock,
  AlertCircle,
  MoreVertical,
  Star,
  Pin,
  Trash2,
  MailOpen,
  Mail,
  Edit3,
  CalendarClock,
  CalendarPlus,
  Image as ImageIcon,
  UserPlus,
  RotateCcw,
  Reply,
  Smile,
  Copy,
  Forward,
  Info,
  ClipboardList,
  Languages,
  Loader2,
  Settings,
} from 'lucide-react';
import { apiRequest, getToken, getApiBase } from '../utils/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useConfirm } from '../context/ConfirmContext.jsx';
import { useCommunication } from '../context/CommunicationContext.jsx';
import { useSettings } from '../context/SettingsContext.jsx';
import UserAvatar from '../components/common/UserAvatar.jsx';
import TasksPanel from '../components/communication/TasksPanel.jsx';
import EmployeeProfilePanel from '../components/communication/EmployeeProfilePanel.jsx';
import GroupInfoPanel from '../components/communication/GroupInfoPanel.jsx';

const MAX_BYTES = 100 * 1024 * 1024;
const REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '👏'];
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
const COMPOSER_EMOJIS = [
  '😀', '😁', '😂', '🤣', '😊', '😍', '🥰', '😎', '🤩', '🥳',
  '🙂', '😉', '😇', '🤔', '🤨', '😐', '😑', '🙄', '😮', '😯',
  '😢', '😭', '😤', '😡', '🤯', '😴', '🤗', '🤝', '🙏', '👏',
  '👍', '👎', '👌', '✌️', '🤞', '💪', '🎉', '🎊', '🔥', '⭐',
  '✨', '❤️', '💙', '💚', '💛', '💜', '💯', '✅', '❌', '⚠️',
  '📌', '📎', '📁', '📄', '📊', '📈', '🕒', '📅', '📞', '💻',
];

const PRESET_BACKGROUNDS = [
  { id: 'default', label: 'Default Subtle', css: '' },
  {
    id: 'midnight',
    label: 'Deep Navy',
    css: 'linear-gradient(135deg, rgba(15,23,42,0.92), rgba(30,58,138,0.45))',
  },
  {
    id: 'slate',
    label: 'Soft Slate',
    css: 'linear-gradient(160deg, rgba(30,41,59,0.22), rgba(51,65,85,0.14))',
  },
  {
    id: 'cobalt',
    label: 'Enterprise Blue',
    css: 'radial-gradient(circle at 20% 20%, rgba(37,99,235,0.14), transparent 55%), radial-gradient(circle at 80% 80%, rgba(56,189,248,0.12), transparent 55%)',
  },
  {
    id: 'emerald',
    label: 'Calm Teal',
    css: 'radial-gradient(circle at 80% 20%, rgba(16,185,129,0.13), transparent 55%)',
  },
];

function formatBytes(b) {
  const n = Number(b || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function formatTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatCallDuration(startedAt, endedAt) {
  if (!startedAt || !endedAt) return '';
  const ms = new Date(endedAt).getTime() - new Date(startedAt).getTime();
  if (Number.isNaN(ms) || ms <= 0) return '';
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}m ${s % 60}s`;
}

function PresenceDot({ presence, className = 'w-2.5 h-2.5' }) {
  const color =
    presence === 'BUSY'
      ? 'bg-rose-500'
      : presence === 'ONLINE'
        ? 'bg-emerald-500'
        : 'bg-slate-400';
  const title =
    presence === 'BUSY' ? 'Busy / In Call' : presence === 'ONLINE' ? 'Online' : 'Offline';
  return (
    <span
      title={title}
      className={`rounded-full ring-2 ring-white dark:ring-[#162238] ${color} ${className}`}
    />
  );
}

function MessageTick({ msg, myId, isSelf }) {
  if (Number(msg.sender_id) !== myId) return null;
  if (msg._status === 'sending') return <Clock className="w-3 h-3 opacity-80" title="Sending..." />;
  if (msg._status === 'failed') return <AlertCircle className="w-3 h-3 text-rose-300" title="Failed" />;
  if (isSelf) return <Check className="w-3 h-3 text-blue-100" title="Saved" />;
  const recs = Array.isArray(msg.receipts) ? msg.receipts : [];
  const allRead = recs.length > 0 && recs.every((r) => Boolean(r.read_at));
  const anyDelivered = recs.some((r) => Boolean(r.delivered_at));
  if (allRead) return <CheckCheck className="w-3.5 h-3.5 text-sky-300" title="Read" />;
  if (anyDelivered) return <CheckCheck className="w-3.5 h-3.5 text-blue-100/80" title="Delivered" />;
  return <Check className="w-3 h-3 text-blue-100/80" title="Sent" />;
}

export default function CommunicationPage() {
  const { user, isAdmin } = useAuth();
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const comm = useCommunication();
  const { t } = useSettings();
  const myId = Number(user?.id);
  const [groupPanelOpen, setGroupPanelOpen] = useState(false);
  const [profileFromGroup, setProfileFromGroup] = useState(false);

  // Independent Chat Translation state (completely separate from Application Language!)
  const [translateTargetLang, setTranslateTargetLang] = useState(() => {
    try {
      return localStorage.getItem(`attendflow_chat_translate_lang_${user?.id || 'default'}`) || 'ta';
    } catch {
      return 'ta';
    }
  });
  const [translateMenuOpen, setTranslateMenuOpen] = useState(false);
  const [translateSubmenuOpen, setTranslateSubmenuOpen] = useState(false);
  const [translateSearch, setTranslateSearch] = useState('');
  const [msgTranslations, setMsgTranslations] = useState({}); // { [msgId]: { translatedText, detectedLang, targetLang, showTranslated, loading } }
  const [draftTranslation, setDraftTranslation] = useState(null); // { translatedText, targetLang, loading }
  const translateMenuRef = useRef(null);
  const translateSubmenuTimerRef = useRef(null);

  const [activeTab, setActiveTab] = useState('chats');
  const [conversations, setConversations] = useState([]);
  const [globalBg, setGlobalBg] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [allEmployees, setAllEmployees] = useState([]);
  const [callsHistory, setCallsHistory] = useState([]);
  const [scheduledMsgs, setScheduledMsgs] = useState([]);
  const [meetings, setMeetings] = useState([]);
  const [meetingHistory, setMeetingHistory] = useState([]);
  const [editMeeting, setEditMeeting] = useState(null);
  const [savingMeeting, setSavingMeeting] = useState(false);
  const [editMemberSearch, setEditMemberSearch] = useState('');
  const [serverNowClock, setServerNowClock] = useState({ dateStr: '', timeStr: '', fetchedAt: 0 });
  const [meetingTick, setMeetingTick] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setMeetingTick((t) => t + 1), 10000);
    return () => clearInterval(id);
  }, []);

  const getEffectiveNowKey = () => {
    void meetingTick;
    if (serverNowClock.dateStr && serverNowClock.timeStr && serverNowClock.fetchedAt) {
      const [y, m, d] = serverNowClock.dateStr.split('-').map(Number);
      const [hh, mm, ss] = serverNowClock.timeStr.split(':').map(Number);
      const base = new Date(y, m - 1, d, hh, mm, ss).getTime();
      const elapsed = Math.max(0, Date.now() - serverNowClock.fetchedAt);
      const cur = new Date(base + elapsed);
      const p = (n) => String(n).padStart(2, '0');
      return `${cur.getFullYear()}-${p(cur.getMonth() + 1)}-${p(cur.getDate())} ${p(cur.getHours())}:${p(cur.getMinutes())}:${p(cur.getSeconds())}`;
    }
    const cur = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${cur.getFullYear()}-${p(cur.getMonth() + 1)}-${p(cur.getDate())} ${p(cur.getHours())}:${p(cur.getMinutes())}:${p(cur.getSeconds())}`;
  };

  const [selectedConvId, setSelectedConvId] = useState(null);
  const [transientConv, setTransientConv] = useState(null);
  const [messages, setMessages] = useState([]);
  const [convCalls, setConvCalls] = useState([]);
  const [msgLoading, setMsgLoading] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [sending, setSending] = useState(false);

  // Reply & Staged attachment
  const [replyTo, setReplyTo] = useState(null);
  const [stagedFile, setStagedFile] = useState(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploading, setUploading] = useState(false);

  // Typing & editing & menus
  const [typingUser, setTypingUser] = useState(null);
  const [openMenuConvId, setOpenMenuConvId] = useState(null);
  const [editingMsgId, setEditingMsgId] = useState(null);
  const [editingMsgText, setEditingMsgText] = useState('');

  // Right-click message context menu + reaction picker
  const [ctxMenu, setCtxMenu] = useState(null); // { x, y, msg }
  const [reactPickerMsg, setReactPickerMsg] = useState(null); // { x, y, msg }

  // Composer emoji picker, drag-drop indicator & Tasks panel
  const [composerEmojiOpen, setComposerEmojiOpen] = useState(false);
  const [chatSettingsOpen, setChatSettingsOpen] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [tasksPanelOpen, setTasksPanelOpen] = useState(false);
  const [tasksPanelMode, setTasksPanelMode] = useState('all'); // 'all' | 'conversation'
  const chatSettingsRef = useRef(null);

  // Forward & Message Info modals
  const [forwardMsg, setForwardMsg] = useState(null);
  const [infoModal, setInfoModal] = useState(null); // { message, receipts }

  // Group / Schedule / Meeting / BG modals
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [selectedMembers, setSelectedMembers] = useState([]);
  const [groupMemberSearch, setGroupMemberSearch] = useState('');
  const [bgModalOpen, setBgModalOpen] = useState(false);
  const [bgScope, setBgScope] = useState('all');
  const [schedModalOpen, setSchedModalOpen] = useState(false);
  const [schedText, setSchedText] = useState('');
  const [schedAt, setSchedAt] = useState('');
  const [meetModalOpen, setMeetModalOpen] = useState(false);
  const [meetForm, setMeetForm] = useState({
    title: '',
    meeting_date: new Date().toISOString().slice(0, 10),
    start_time: '10:00',
    end_time: '',
    meeting_type: 'AUDIO',
    description: '',
    participant_ids: [],
  });

  const selectedConvIdRef = useRef(null);
  const typingThrottleRef = useRef(0);
  const typingClearRef = useRef(null);
  const messagesEndRef = useRef(null);
  const fileInputRef = useRef(null);
  const folderInputRef = useRef(null);
  const bgFileRef = useRef(null);
  const composerInputRef = useRef(null);
  const composerEmojiRef = useRef(null);
  const dragCounterRef = useRef(0);

  // Close sidebar three-dot menu & chat settings menu on outside click / Escape
  useEffect(() => {
    if (!openMenuConvId && !chatSettingsOpen) return undefined;
    const onDown = (e) => {
      if (openMenuConvId && !e.target.closest?.('[data-conv-menu-container]')) {
        setOpenMenuConvId(null);
      }
      if (chatSettingsOpen && chatSettingsRef.current && !chatSettingsRef.current.contains(e.target)) {
        setChatSettingsOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setOpenMenuConvId(null);
        setChatSettingsOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [openMenuConvId, chatSettingsOpen]);

  // Close composer emoji picker on outside click
  useEffect(() => {
    if (!composerEmojiOpen) return undefined;
    const onDown = (e) => {
      if (composerEmojiRef.current && !composerEmojiRef.current.contains(e.target)) {
        setComposerEmojiOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [composerEmojiOpen]);

  // Clean up object URL previews when stagedFile changes
  useEffect(() => {
    return () => {
      if (stagedFile?.previewUrl) {
        URL.revokeObjectURL(stagedFile.previewUrl);
      }
    };
  }, [stagedFile?.previewUrl]);

  useEffect(() => {
    selectedConvIdRef.current = selectedConvId;
    comm?.setActiveConversationId?.(selectedConvId);
    return () => {
      comm?.setActiveConversationId?.(null);
    };
  }, [selectedConvId, comm]);

  // Close context menu on outside click / Escape
  useEffect(() => {
    if (!ctxMenu && !reactPickerMsg) return undefined;
    const onClose = () => {
      setCtxMenu(null);
      setReactPickerMsg(null);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('click', onClose);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', onClose);
      window.removeEventListener('keydown', onKey);
    };
  }, [ctxMenu, reactPickerMsg]);

  const loadConversations = useCallback(async () => {
    try {
      const res = await apiRequest('/communication/conversations');
      setConversations(res.conversations || []);
      if (res.global_bg_value !== undefined) setGlobalBg(res.global_bg_value);
    } catch {
      // non-blocking
    }
  }, []);

  const loadCalls = useCallback(async () => {
    try {
      const res = await apiRequest('/communication/calls');
      setCallsHistory(res.calls || []);
    } catch {
      // ignore
    }
  }, []);

  const loadScheduledAndMeetings = useCallback(async () => {
    try {
      const [sRes, mRes] = await Promise.all([
        apiRequest('/communication/scheduled-messages'),
        apiRequest('/communication/meetings'),
      ]);
      setScheduledMsgs(sRes.scheduled || []);
      setMeetings(mRes.meetings || []);
      setMeetingHistory(mRes.meeting_history || []);
      if (mRes?.server_date && mRes?.server_time) {
        setServerNowClock({
          dateStr: mRes.server_date,
          timeStr: mRes.server_time,
          fetchedAt: Date.now(),
        });
      }
    } catch {
      // ignore
    }
  }, []);

  const loadEmployeesForModal = useCallback(async () => {
    try {
      const res = await apiRequest('/communication/employees');
      setAllEmployees(res.employees || []);
    } catch {
      // ignore
    }
  }, []);

  const loadMessages = useCallback(
    async (convId) => {
      if (!convId) return;
      setMsgLoading(true);
      setTypingUser(null);
      try {
        const res = await apiRequest(`/communication/conversations/${convId}/messages`);
        setMessages(res.messages || []);
        setConvCalls(res.calls || []);
        comm?.socketRef?.current?.emit('comm:join', convId);
        comm?.refreshUnreadCount?.();
        setConversations((prev) =>
          prev.map((c) => (Number(c.id) === Number(convId) ? { ...c, unread_count: 0, mark_unread: false } : c))
        );
      } catch (err) {
        showToast(err.message || 'Unable to load messages.', 'error');
      } finally {
        setMsgLoading(false);
      }
    },
    [showToast, comm]
  );

  useEffect(() => {
    loadConversations();
    loadCalls();
    loadScheduledAndMeetings();
    loadEmployeesForModal();
  }, [loadConversations, loadCalls, loadScheduledAndMeetings, loadEmployeesForModal]);

  // Debounced employee search (never dumped by default)
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      return undefined;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await apiRequest(`/communication/employees?q=${encodeURIComponent(q)}`);
        setSearchResults(res.employees || []);
      } catch {
        setSearchResults([]);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Subscribe to global Socket.IO events dispatched by CommunicationContext
  useEffect(() => {
    const onMsg = (e) => {
      const msg = e.detail;
      if (!msg) return;
      if (Number(msg.conversation_id) === Number(selectedConvIdRef.current)) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        if (Number(msg.sender_id) !== myId) {
          comm?.socketRef?.current?.emit('comm:read', {
            conversationId: msg.conversation_id,
            messageIds: [msg.id],
          });
        }
      }
      loadConversations();
    };
    const onReceipt = (e) => {
      const { messageId, messageIds, recipientId, delivered, read, deliveredAt, readAt } = e.detail || {};
      const targetIds = new Set((messageIds || [messageId]).filter(Boolean).map(Number));
      setMessages((prev) =>
        prev.map((m) => {
          if (!targetIds.has(Number(m.id))) return m;
          const next = Array.isArray(m.receipts) ? [...m.receipts] : [];
          const idx = next.findIndex((r) => Number(r.recipient_id) === Number(recipientId));
          const updated = {
            recipient_id: Number(recipientId),
            delivered_at: delivered || read ? next[idx]?.delivered_at || deliveredAt || new Date().toISOString() : next[idx]?.delivered_at,
            read_at: read ? next[idx]?.read_at || readAt || new Date().toISOString() : next[idx]?.read_at,
          };
          if (idx >= 0) next[idx] = updated;
          else next.push(updated);
          return { ...m, receipts: next };
        })
      );
    };
    const onReaction = (e) => {
      const { messageId, reactions } = e.detail || {};
      setMessages((prev) =>
        prev.map((m) => (Number(m.id) === Number(messageId) ? { ...m, reactions: reactions || [] } : m))
      );
    };
    const onEdited = (e) => {
      const { messageId, message_text, edited_at } = e.detail || {};
      setMessages((prev) =>
        prev.map((m) => (Number(m.id) === Number(messageId) ? { ...m, message_text, edited_at } : m))
      );
      loadConversations();
    };
    const onDeleted = (e) => {
      const { messageId } = e.detail || {};
      setMessages((prev) => prev.filter((m) => Number(m.id) !== Number(messageId)));
      loadConversations();
    };
    const onTyping = (e) => {
      const { conversationId, userId, userName, isTyping } = e.detail || {};
      if (Number(conversationId) !== Number(selectedConvIdRef.current) || Number(userId) === myId) return;
      setTypingUser(isTyping ? userName : null);
      if (typingClearRef.current) clearTimeout(typingClearRef.current);
      if (isTyping) typingClearRef.current = setTimeout(() => setTypingUser(null), 2600);
    };
    const onConvCreated = () => loadConversations();
    const onCallEnded = () => {
      loadCalls();
      if (selectedConvIdRef.current) loadMessages(selectedConvIdRef.current);
    };
    const onMeeting = () => loadScheduledAndMeetings();

    window.addEventListener('attendflow:comm-message', onMsg);
    window.addEventListener('attendflow:comm-receipt', onReceipt);
    window.addEventListener('attendflow:comm-reaction', onReaction);
    window.addEventListener('attendflow:comm-edited', onEdited);
    window.addEventListener('attendflow:comm-deleted', onDeleted);
    window.addEventListener('attendflow:comm-typing', onTyping);
    const onGroupUpdated = () => {
      loadConversations();
    };
    const onGroupDeleted = (e) => {
      const cid = Number(e.detail?.conversationId || 0);
      if (cid && Number(selectedConvIdRef.current) === cid) {
        setSelectedConvId(null);
        setGroupPanelOpen(false);
        comm?.closeEmployeeProfile?.();
      }
      loadConversations();
    };
    window.addEventListener('attendflow:comm-conv-created', onConvCreated);
    window.addEventListener('attendflow:comm-group-updated', onGroupUpdated);
    window.addEventListener('attendflow:comm-group-deleted', onGroupDeleted);
    window.addEventListener('attendflow:comm-call-ended', onCallEnded);
    window.addEventListener('attendflow:comm-meeting', onMeeting);
    return () => {
      window.removeEventListener('attendflow:comm-message', onMsg);
      window.removeEventListener('attendflow:comm-receipt', onReceipt);
      window.removeEventListener('attendflow:comm-reaction', onReaction);
      window.removeEventListener('attendflow:comm-edited', onEdited);
      window.removeEventListener('attendflow:comm-deleted', onDeleted);
      window.removeEventListener('attendflow:comm-typing', onTyping);
      window.removeEventListener('attendflow:comm-conv-created', onConvCreated);
      window.removeEventListener('attendflow:comm-group-updated', onGroupUpdated);
      window.removeEventListener('attendflow:comm-group-deleted', onGroupDeleted);
      window.removeEventListener('attendflow:comm-call-ended', onCallEnded);
      window.removeEventListener('attendflow:comm-meeting', onMeeting);
    };
  }, [myId, comm, loadConversations, loadCalls, loadMessages, loadScheduledAndMeetings]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, convCalls]);

  const selectedConv = useMemo(() => {
    return (
      conversations.find((c) => Number(c.id) === Number(selectedConvId)) ||
      (transientConv && Number(transientConv.id) === Number(selectedConvId) ? transientConv : null)
    );
  }, [conversations, transientConv, selectedConvId]);

  const isSelfConv = selectedConv?.conversation_type === 'SELF';
  const getPresence = (uid) => comm?.getPresence?.(uid) || 'OFFLINE';

  // Combine messages and call history entries chronologically
  const timeline = useMemo(() => {
    const items = [
      ...messages.map((m) => ({ kind: 'msg', ts: new Date(m.created_at).getTime() || 0, data: m })),
      ...convCalls.map((c) => ({ kind: 'call', ts: new Date(c.created_at).getTime() || 0, data: c })),
    ];
    items.sort((a, b) => a.ts - b.ts);
    return items;
  }, [messages, convCalls]);

  const handleSelectConv = (convId) => {
    if (selectedConvId) {
      comm?.socketRef?.current?.emit('comm:typing', { conversationId: selectedConvId, isTyping: false });
    }
    setOpenMenuConvId(null);
    setReplyTo(null);
    setStagedFile(null);
    setSelectedConvId(convId);
    loadMessages(convId);
  };

  const handleOpenEmployeeSearchResult = async (emp) => {
    try {
      const res = await apiRequest('/communication/conversations/private', {
        method: 'POST',
        body: { targetUserId: emp.id },
      });
      setSearchQuery('');
      setSearchResults([]);
      setTransientConv(res.conversation || null);
      setActiveTab('chats');
      handleSelectConv(res.conversationId);
    } catch (err) {
      showToast(err.message || 'Unable to open chat.', 'error');
    }
  };

  const updatePref = async (convId, partial) => {
    setOpenMenuConvId(null);
    try {
      await apiRequest(`/communication/conversations/${convId}/preferences`, {
        method: 'PATCH',
        body: partial,
      });
      if (partial.is_hidden && Number(selectedConvId) === Number(convId)) {
        setSelectedConvId(null);
        setMessages([]);
      }
      await loadConversations();
      comm?.refreshUnreadCount?.();
      return true;
    } catch (err) {
      showToast(err.message || 'Failed to update chat preference.', 'error');
      return false;
    }
  };

  const handleDeleteChat = async (conv) => {
    setOpenMenuConvId(null);
    const ok = await confirm({
      title: 'Delete Chat',
      message: `Remove "${conv.display_name}" from your chat list? Messages belonging to other participants will not be deleted.`,
      confirmText: 'Delete Chat',
      cancelText: 'Cancel',
      variant: 'danger',
    });
    if (!ok) return;
    await updatePref(conv.id, { is_hidden: true });
    showToast('Chat removed from your list.', 'info');
  };

  const handleStageFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_BYTES) {
      showToast('Maximum attachment size is 100 MB.', 'error');
      return;
    }
    setStagedFile({ file, name: file.name, size: file.size, type: file.type || 'application/octet-stream' });
  };

  const handleStageFolder = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    try {
      const zip = new JSZip();
      const rootName = (files[0].webkitRelativePath || 'folder').split('/')[0] || 'folder';
      for (const f of files) zip.file(f.webkitRelativePath || f.name, f);
      const blob = await zip.generateAsync({ type: 'blob' });
      if (blob.size > MAX_BYTES) {
        showToast('Zipped folder exceeds 100 MB limit.', 'error');
        return;
      }
      const zipFile = new File([blob], `${rootName}.zip`, { type: 'application/zip' });
      setStagedFile({ file: zipFile, name: zipFile.name, size: zipFile.size, type: 'application/zip (folder)' });
    } catch {
      showToast('Unable to package folder into ZIP.', 'error');
    }
  };

  const stageSingleFile = (file) => {
    if (!file) return;
    if (file.size > MAX_BYTES) {
      showToast(`File exceeds the 100 MB limit (${formatBytes(file.size)}).`, 'error');
      return;
    }
    const isImage = /^image\//i.test(file.type || '');
    setStagedFile({
      file,
      name: file.name || `attachment-${Date.now()}`,
      size: file.size,
      type: file.type || 'application/octet-stream',
      previewUrl: isImage ? URL.createObjectURL(file) : null,
    });
  };

  const handleComposerPaste = (e) => {
    const items = Array.from(e.clipboardData?.items || []);
    const fileItem = items.find((it) => it.kind === 'file');
    if (fileItem) {
      const f = fileItem.getAsFile();
      if (f) {
        e.preventDefault();
        stageSingleFile(f);
        showToast('File pasted as pending attachment. Click Send to upload.', 'info');
      }
    }
  };

  const handleDragEnter = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current += 1;
    if (e.dataTransfer?.types?.includes('Files')) {
      setIsDraggingFile(true);
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current -= 1;
    if (dragCounterRef.current <= 0) {
      dragCounterRef.current = 0;
      setIsDraggingFile(false);
    }
  };

  const handleFileDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current = 0;
    setIsDraggingFile(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      stageSingleFile(file);
    }
  };

  const insertEmojiAtCursor = (emoji) => {
    const el = composerInputRef.current;
    if (!el) {
      setDraftText((prev) => prev + emoji);
      return;
    }
    const start = el.selectionStart ?? draftText.length;
    const end = el.selectionEnd ?? draftText.length;
    const next = draftText.slice(0, start) + emoji + draftText.slice(end);
    setDraftText(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + emoji.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const handleCallHistoryClick = async (callRow) => {
    if (!selectedConv || isSelfConv) return;
    const targetIds = (selectedConv.participants || [])
      .filter((p) => Number(p.id) !== myId)
      .map((p) => Number(p.id));
    if (targetIds.length === 0) return;
    const ok = await confirm({
      title: 'Start Call',
      message: 'Do you want to call this employee?',
      confirmText: 'Call',
      cancelText: 'Cancel',
    });
    if (!ok) return;
    comm?.startCall?.({
      conversationId: selectedConv.id,
      displayName: selectedConv.display_name,
      avatarUrl: selectedConv.avatar_url,
      targetUserIds: targetIds,
      callType: callRow.call_type === 'VIDEO' && comm?.hasCamera ? 'VIDEO' : 'AUDIO',
      isGroup: selectedConv.conversation_type === 'GROUP',
    });
  };

  const handleSend = async (e) => {
    e?.preventDefault();
    if (!selectedConvId || sending || uploading) return;
    const text = draftText.trim();
    if (!text && !stagedFile) return;

    comm?.socketRef?.current?.emit('comm:typing', { conversationId: selectedConvId, isTyping: false });

    if (stagedFile) {
      setUploading(true);
      setUploadProgress(0);
      try {
        await new Promise((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open('POST', `${getApiBase()}/communication/conversations/${selectedConvId}/attachments`);
          const token = getToken();
          if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
          xhr.upload.onprogress = (ev) => {
            if (ev.lengthComputable) setUploadProgress(Math.round((ev.loaded / ev.total) * 100));
          };
          xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) resolve();
            else reject(new Error('Upload failed.'));
          };
          xhr.onerror = () => reject(new Error('Network error during upload.'));
          const fd = new FormData();
          fd.append('file', stagedFile.file);
          if (text) fd.append('message_text', text);
          xhr.send(fd);
        });
        setStagedFile(null);
        setDraftText('');
        setReplyTo(null);
        setTransientConv(null);
        await loadConversations();
      } catch (err) {
        showToast(err.message || 'Upload failed.', 'error');
      } finally {
        setUploading(false);
        setUploadProgress(0);
      }
      return;
    }

    setSending(true);
    try {
      await apiRequest(`/communication/conversations/${selectedConvId}/messages`, {
        method: 'POST',
        body: {
          message_text: text,
          reply_to_message_id: replyTo?.id || null,
        },
      });
      setDraftText('');
      setReplyTo(null);
      setTransientConv(null);
      await loadConversations();
    } catch (err) {
      showToast(err.message || 'Failed to send message.', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleDownload = async (att) => {
    try {
      const token = getToken();
      const resp = await fetch(`${getApiBase()}/communication/attachments/${att.id}/download`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!resp.ok) throw new Error('Download failed.');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = att.original_filename || 'file';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      showToast(err.message || 'Download failed.', 'error');
    }
  };

  // Close translate language dropdown on outside click
  useEffect(() => {
    if (!translateMenuOpen) return undefined;
    const onDown = (e) => {
      if (translateMenuRef.current && !translateMenuRef.current.contains(e.target)) {
        setTranslateMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [translateMenuOpen]);

  const handleSelectTranslateLang = (code) => {
    setTranslateTargetLang(code);
    setTranslateMenuOpen(false);
    setTranslateSearch('');
    try {
      localStorage.setItem(`attendflow_chat_translate_lang_${myId || 'default'}`, code);
    } catch {
      // ignore storage quota errors
    }
  };

  const getTranslateLangMeta = (code) =>
    CHAT_TRANSLATE_LANGUAGES.find((l) => l.code === code) || CHAT_TRANSLATE_LANGUAGES[0];

  const handleTranslateMessage = async (msg, targetLangOverride) => {
    if (!msg?.id || !msg?.message_text?.trim()) return;
    const langCode = targetLangOverride || translateTargetLang;
    const existing = msgTranslations[msg.id];
    if (existing?.loading) return;
    if (targetLangOverride) {
      handleSelectTranslateLang(targetLangOverride);
    }
    // Toggle back to translation immediately if already translated in the SAME target language
    if (existing && existing.targetLang === langCode && existing.translatedText) {
      setMsgTranslations((prev) => ({
        ...prev,
        [msg.id]: { ...prev[msg.id], showTranslated: !prev[msg.id].showTranslated },
      }));
      return;
    }
    setMsgTranslations((prev) => ({
      ...prev,
      [msg.id]: { ...(prev[msg.id] || {}), loading: true, targetLang: langCode },
    }));
    try {
      const res = await apiRequest('/communication/translate', {
        method: 'POST',
        body: { text: msg.message_text, target_lang: langCode },
      });
      setMsgTranslations((prev) => ({
        ...prev,
        [msg.id]: {
          translatedText: res.translated_text,
          detectedLang: res.detected_source_lang,
          targetLang: langCode,
          showTranslated: true,
          loading: false,
        },
      }));
    } catch (err) {
      setMsgTranslations((prev) => {
        const next = { ...prev };
        delete next[msg.id];
        return next;
      });
      showToast(err?.message || 'Unable to translate message.', 'error');
    }
  };

  const handleTranslateDraft = async () => {
    if (!draftText.trim() || draftTranslation?.loading) return;
    setDraftTranslation({ translatedText: '', targetLang: translateTargetLang, loading: true });
    try {
      const res = await apiRequest('/communication/translate', {
        method: 'POST',
        body: { text: draftText.trim(), target_lang: translateTargetLang },
      });
      setDraftTranslation({
        translatedText: res.translated_text,
        targetLang: translateTargetLang,
        loading: false,
      });
    } catch (err) {
      setDraftTranslation(null);
      showToast(err?.message || 'Unable to translate draft.', 'error');
    }
  };

  const handleReact = async (msgId, emoji) => {
    setReactPickerMsg(null);
    setCtxMenu(null);
    try {
      await apiRequest(`/communication/messages/${msgId}/reactions`, {
        method: 'POST',
        body: { emoji },
      });
    } catch (err) {
      showToast(err.message || 'Unable to update reaction.', 'error');
    }
  };

  const handleSaveEditMessage = async (msgId) => {
    if (!editingMsgText.trim()) return;
    try {
      await apiRequest(`/communication/messages/${msgId}`, {
        method: 'PATCH',
        body: { message_text: editingMsgText.trim() },
      });
      setEditingMsgId(null);
      setEditingMsgText('');
    } catch (err) {
      showToast(err.message || 'Unable to edit message.', 'error');
    }
  };

  const handleDeleteMessage = async (msgId, scope) => {
    setCtxMenu(null);
    try {
      await apiRequest(`/communication/messages/${msgId}?scope=${scope}`, { method: 'DELETE' });
      setMessages((prev) => prev.filter((m) => Number(m.id) !== Number(msgId)));
    } catch (err) {
      showToast(err.message || 'Unable to delete message.', 'error');
    }
  };

  const handleOpenMessageInfo = async (msgId) => {
    setCtxMenu(null);
    try {
      const res = await apiRequest(`/communication/messages/${msgId}/info`);
      setInfoModal(res);
    } catch (err) {
      showToast(err.message || 'Unable to load message info.', 'error');
    }
  };

  const handleForwardTo = async (targetConvId) => {
    if (!forwardMsg) return;
    try {
      await apiRequest(`/communication/messages/${forwardMsg.id}/forward`, {
        method: 'POST',
        body: { target_conversation_id: targetConvId },
      });
      setForwardMsg(null);
      showToast('Message forwarded.', 'success');
    } catch (err) {
      showToast(err.message || 'Forward failed.', 'error');
    }
  };

  const openContextMenu = (e, msg) => {
    e.preventDefault();
    e.stopPropagation();
    const menuW = 190;
    const menuH = 290;
    const x = Math.min(e.clientX, window.innerWidth - menuW - 12);
    const y = Math.min(e.clientY, window.innerHeight - menuH - 12);
    setReactPickerMsg(null);
    setCtxMenu({ x: Math.max(8, x), y: Math.max(8, y), msg });
  };

  const handleCreateGroup = async (e) => {
    e.preventDefault();
    if (!groupName.trim()) return;
    try {
      const res = await apiRequest('/communication/groups', {
        method: 'POST',
        body: { group_name: groupName.trim(), description: groupDesc.trim(), member_ids: selectedMembers },
      });
      setGroupModalOpen(false);
      setGroupName('');
      setGroupDesc('');
      setSelectedMembers([]);
      setGroupMemberSearch('');
      await loadConversations();
      setActiveTab('groups');
      handleSelectConv(res.conversationId);
    } catch (err) {
      showToast(err.message || 'Failed to create group.', 'error');
    }
  };

  const handleScheduleMsg = async (e) => {
    e.preventDefault();
    if (!selectedConvId || !schedText.trim() || !schedAt) return;
    try {
      await apiRequest('/communication/scheduled-messages', {
        method: 'POST',
        body: { conversation_id: selectedConvId, message_text: schedText.trim(), scheduled_at: schedAt },
      });
      setSchedModalOpen(false);
      setSchedText('');
      setSchedAt('');
      showToast('Message scheduled.', 'success');
      loadScheduledAndMeetings();
    } catch (err) {
      showToast(err.message || 'Failed to schedule message.', 'error');
    }
  };

  const handleScheduleMeeting = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/communication/meetings', {
        method: 'POST',
        body: { ...meetForm, conversation_id: selectedConvId || null },
      });
      setMeetModalOpen(false);
      setMeetForm({ ...meetForm, title: '', description: '', participant_ids: [] });
      showToast('Meeting scheduled & invites sent.', 'success');
      loadScheduledAndMeetings();
    } catch (err) {
      showToast(err.message || 'Failed to schedule meeting.', 'error');
    }
  };

  const handleApplyBackground = async (cssOrUrl) => {
    try {
      if (bgScope === 'current' && selectedConvId) {
        const ok = await updatePref(selectedConvId, { bg_value: cssOrUrl || '' });
        if (!ok) return;
      } else {
        await apiRequest('/communication/settings/background', {
          method: 'PATCH',
          body: { global_bg_value: cssOrUrl || null },
        });
        setGlobalBg(cssOrUrl || null);
      }
      setBgModalOpen(false);
      showToast('Chat background updated.', 'success');
    } catch (err) {
      showToast(err.message || 'Failed to update chat background.', 'error');
    }
  };

  const handleCustomBgFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast('Background image must be 5 MB or smaller.', 'error');
      return;
    }
    try {
      const fd = new FormData();
      fd.append('background', file);
      const token = getToken();
      const resp = await fetch(`${getApiBase()}/communication/settings/background/upload`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: fd,
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.url) {
        throw new Error(data?.error || 'Failed to upload background image.');
      }
      await handleApplyBackground(`url(${getApiBase()}${data.url}) center/cover no-repeat`);
    } catch (err) {
      showToast(err.message || 'Failed to upload background image.', 'error');
    }
  };

  const organizedChats = useMemo(() => {
    const base = conversations.filter((c) =>
      activeTab === 'groups' ? c.conversation_type === 'GROUP' : c.conversation_type !== 'GROUP'
    );
    return {
      pinned: base.filter((c) => c.is_pinned),
      favorites: base.filter((c) => !c.is_pinned && c.is_favorite),
      recent: base.filter((c) => !c.is_pinned && !c.is_favorite),
    };
  }, [conversations, activeTab]);

  const activeBgStyle = selectedConv?.bg_value || globalBg || '';

  const partnerUser =
    selectedConv && !isSelfConv && selectedConv.conversation_type === 'PRIVATE'
      ? selectedConv.participants?.find((p) => Number(p.id) !== myId)
      : null;

  const renderConvItem = (conv) => {
    const isSel = Number(conv.id) === Number(selectedConvId);
    const otherUser =
      conv.conversation_type === 'SELF'
        ? { id: myId }
        : conv.participants?.find((p) => Number(p.id) !== myId);
    const pres = otherUser ? getPresence(otherUser.id) : conv.presence || 'OFFLINE';

    return (
      <div
        key={conv.id}
        className={`group relative px-3.5 py-2.5 flex items-center gap-3 transition-colors ${
          isSel ? 'bg-[#EFF6FF] dark:bg-[#1E3A8A]/35' : 'hover:bg-slate-50 dark:hover:bg-[#1E2E4A]/55'
        }`}
      >
        <button
          type="button"
          onClick={() => handleSelectConv(conv.id)}
          className="flex-1 flex items-center gap-3 text-left min-w-0 cursor-pointer"
        >
          <div className="relative shrink-0">
            <UserAvatar
              src={conv.avatar_url}
              name={conv.display_name}
              className="w-10 h-10"
              textClassName="text-xs"
            />
            <PresenceDot presence={pres} className="absolute bottom-0 right-0 w-2.5 h-2.5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-xs font-bold text-[#0F172A] dark:text-[#F8FAFC] truncate flex items-center gap-1">
                {conv.display_name}
                {conv.is_pinned && <Pin className="w-3 h-3 text-[#2563EB] shrink-0" />}
                {conv.is_favorite && <Star className="w-3 h-3 text-amber-500 fill-amber-500 shrink-0" />}
              </span>
              <span className="text-[10px] text-[#64748B] shrink-0">
                {formatTime(conv.updated_at)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 mt-0.5">
              <span className="text-[11px] text-[#64748B] truncate">
                {conv.last_message?.message_text ||
                  (conv.last_message?.message_type === 'FILE'
                    ? 'Attachment'
                    : conv.last_message?.message_type === 'IMAGE'
                      ? 'Image'
                      : conv.subtitle || 'No messages yet')}
              </span>
              {conv.unread_count > 0 && (
                <span className="px-1.5 py-0.5 min-w-[18px] text-center rounded-full bg-[#2563EB] text-white text-[10px] font-bold">
                  {conv.unread_count}
                </span>
              )}
            </div>
          </div>
        </button>

        {/* Three-dot Conversation Sidebar Menu (KEPT!) */}
        <div className="relative shrink-0" data-conv-menu-container="true">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setOpenMenuConvId((cur) => (cur === conv.id ? null : conv.id));
            }}
            className="p-1.5 rounded-lg text-[#64748B] hover:bg-slate-200/70 dark:hover:bg-[#24344F] cursor-pointer"
          >
            <MoreVertical className="w-3.5 h-3.5" />
          </button>
          {openMenuConvId === conv.id && (
            <div className="absolute right-0 top-8 z-50 w-48 rounded-[12px] bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#2A3B59] shadow-xl py-1 text-xs font-medium">
              <button
                type="button"
                onClick={() => updatePref(conv.id, { is_pinned: !conv.is_pinned })}
                className="w-full px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-[#1E2E4A] flex items-center gap-2 cursor-pointer"
              >
                <Pin className="w-3.5 h-3.5" /> {conv.is_pinned ? 'Unpin Chat' : 'Pin Chat'}
              </button>
              <button
                type="button"
                onClick={() => updatePref(conv.id, { is_favorite: !conv.is_favorite })}
                className="w-full px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-[#1E2E4A] flex items-center gap-2 cursor-pointer"
              >
                <Star className="w-3.5 h-3.5" /> {conv.is_favorite ? 'Remove from Favorites' : 'Move to Favorites'}
              </button>
              <button
                type="button"
                onClick={() => updatePref(conv.id, { mark_unread: conv.unread_count === 0 })}
                className="w-full px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-[#1E2E4A] flex items-center gap-2 cursor-pointer"
              >
                {conv.unread_count > 0 ? <MailOpen className="w-3.5 h-3.5" /> : <Mail className="w-3.5 h-3.5" />}
                {conv.unread_count > 0 ? 'Mark as Read' : 'Mark as Unread'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenMenuConvId(null);
                  setSelectedConvId(conv.id);
                  setBgScope('current');
                  setBgModalOpen(true);
                }}
                className="w-full px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-[#1E2E4A] flex items-center gap-2 cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5" /> Chat Background
              </button>
              {conv.conversation_type !== 'SELF' && (
                <button
                  type="button"
                  onClick={() => handleDeleteChat(conv)}
                  className="w-full px-3 py-2 text-left text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center gap-2 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete Chat
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="w-full h-full flex-1 flex flex-col lg:flex-row overflow-hidden bg-white dark:bg-[#0F172A] min-w-0 min-h-0">
      {/* Left Sidebar */}
      <aside className="w-full lg:w-[320px] xl:w-[350px] border-b lg:border-b-0 lg:border-r border-[#E2E8F0] dark:border-[#24344F] flex flex-col shrink-0 bg-white dark:bg-[#162238] min-h-0">
        <div className="p-3 xl:p-3.5 border-b border-[#E2E8F0] dark:border-[#24344F] space-y-2.5 shrink-0 min-w-0">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <h1 className="!text-[15px] xl:!text-base font-bold text-[#0F172A] dark:text-[#F8FAFC] truncate min-w-0 leading-tight">
              Communication
            </h1>
            <div className="flex items-center gap-1 xl:gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setBgScope('all');
                  setBgModalOpen(true);
                }}
                title="Chat Background Settings"
                className="h-7 w-7 xl:h-8 xl:w-8 rounded-[8px] xl:rounded-[9px] border border-[#E2E8F0] dark:border-[#304363] text-[#475569] dark:text-[#CBD5E1] hover:text-[#2563EB] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setMeetModalOpen(true)}
                title="Schedule Meeting"
                className="h-7 w-7 xl:h-8 xl:w-8 rounded-[8px] xl:rounded-[9px] border border-[#E2E8F0] dark:border-[#304363] text-[#475569] dark:text-[#CBD5E1] hover:text-[#2563EB] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setGroupModalOpen(true)}
                  className="h-7 px-2 xl:h-8 xl:px-2.5 rounded-[8px] xl:rounded-[9px] bg-[#EFF6FF] dark:bg-[#1E3A8A]/35 text-[#2563EB] dark:text-[#93C5FD] hover:bg-[#2563EB] hover:text-white text-[11px] xl:text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>Group</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 items-center gap-1 p-1 rounded-[10px] bg-slate-100 dark:bg-[#0F172A]/60 w-full min-w-0">
            {[
              { id: 'chats', label: 'Chats', icon: MessageSquare },
              { id: 'groups', label: 'Groups', icon: Users },
              { id: 'calls', label: 'Calls', icon: Phone },
            ].map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`w-full min-w-0 h-8 px-2 rounded-[8px] text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                    activeTab === tab.id
                      ? 'bg-[#2563EB] text-white shadow-xs'
                      : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {activeTab !== 'calls' && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search employees to chat..."
                className="saas-input h-9 pl-8 pr-8 text-xs"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSearchResults([]);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain min-h-0">
          {searchQuery.trim() ? (
            <div className="divide-y divide-slate-100 dark:divide-[#24344F]">
              <div className="px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                Employee Search Results
              </div>
              {searchResults.length === 0 ? (
                <div className="p-5 text-center text-xs text-[#64748B]">No matching employees.</div>
              ) : (
                searchResults.map((emp) => (
                  <button
                    key={emp.id}
                    type="button"
                    onClick={() => handleOpenEmployeeSearchResult(emp)}
                    className="w-full px-3.5 py-2.5 flex items-center gap-3 hover:bg-slate-50 dark:hover:bg-[#1E2E4A] text-left cursor-pointer"
                  >
                    <div className="relative shrink-0">
                      <UserAvatar
                        src={emp.profile_image_url}
                        name={emp.employee_name}
                        className="w-9 h-9"
                        textClassName="text-xs"
                      />
                      <PresenceDot presence={getPresence(emp.id)} className="absolute bottom-0 right-0 w-2.5 h-2.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                        {emp.employee_name}
                      </div>
                      <div className="text-[11px] text-[#64748B] truncate">{emp.designation}</div>
                    </div>
                  </button>
                ))
              )}
            </div>
          ) : activeTab === 'calls' ? (
            <div className="divide-y divide-slate-100 dark:divide-[#24344F]">
              {meetings.length > 0 && (
                <div>
                  <div className="px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                    Upcoming Meetings
                  </div>
                  {meetings.map((mt) => {
                    const mDate = String(mt.meeting_date || '').slice(0, 10);
                    const mStart = String(mt.start_time || '00:00:00').slice(0, 8);
                    const mEnd = mt.end_time ? String(mt.end_time).slice(0, 8) : null;
                    const nowKey = getEffectiveNowKey();
                    const startKey = `${mDate} ${mStart}`;
                    const endKey = mEnd ? `${mDate} ${mEnd}` : null;
                    const isBefore = nowKey < startKey;
                    const isAfter = Boolean(endKey && nowKey >= endKey && mt.status !== 'ACTIVE');
                    const isWindowOpen = !isBefore && !isAfter;
                    return (
                    <div key={mt.id} className="px-3.5 py-2.5 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                            {mt.title}
                          </div>
                          <div className="text-[10.5px] text-[#64748B]">
                            {mDate} · {mStart.slice(0, 5)}{mEnd ? `–${mEnd.slice(0, 5)}` : ''} ({mt.status})
                          </div>
                          <div className="text-[10px] text-[#64748B]">
                            By: {mt.organizer_name} · {(mt.participant_ids || []).length || 1} participant(s)
                          </div>
                        </div>
                        {mt.can_manage && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              title="Edit meeting & participants"
                              onClick={() => {
                                setEditMemberSearch('');
                                setEditMeeting({
                                  id: mt.id,
                                  organizer_id: Number(mt.organizer_id),
                                  title: mt.title || '',
                                  description: mt.description || '',
                                  meeting_date: mDate,
                                  start_time: mStart.slice(0, 5),
                                  end_time: mEnd ? mEnd.slice(0, 5) : '',
                                  participant_ids: Array.isArray(mt.participant_ids) ? mt.participant_ids.map(Number) : [Number(mt.organizer_id)],
                                });
                              }}
                              className="p-1 rounded hover:bg-blue-50 dark:hover:bg-blue-950/40 text-[#2563EB] cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Cancel / Delete meeting"
                              onClick={async () => {
                                const ok = await confirm({
                                  title: 'Delete Meeting',
                                  message: `Cancel and remove "${mt.title}" from Upcoming Meetings? Participants will be notified.`,
                                  confirmText: 'Delete',
                                  cancelText: 'Cancel',
                                  variant: 'danger',
                                });
                                if (!ok) return;
                                try {
                                  await apiRequest(`/communication/meetings/${mt.id}`, { method: 'DELETE' });
                                  showToast('Meeting cancelled.', 'info');
                                  loadScheduledAndMeetings();
                                } catch (err) {
                                  showToast(err?.message || 'Failed to delete meeting.', 'error');
                                }
                              }}
                              className="p-1 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-500 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                      {mt.can_manage && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={!isWindowOpen}
                            onClick={async () => {
                              try {
                                const res = await apiRequest(`/communication/meetings/${mt.id}/start`, { method: 'POST' });
                                showToast(
                                  res?.alreadyActive
                                    ? `Meeting "${mt.title}" is already active.`
                                    : `Meeting "${mt.title}" started. All invited participants called.`,
                                  'success'
                                );
                                loadScheduledAndMeetings();
                                if (res?.conversation_id) {
                                  setSelectedConvId(Number(res.conversation_id));
                                }
                              } catch (err) {
                                showToast(err?.message || 'Unable to start meeting.', 'error');
                              }
                            }}
                            className={`flex-1 h-7 rounded-[8px] text-[10.5px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                              isWindowOpen
                                ? 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white cursor-pointer'
                                : 'bg-slate-100 dark:bg-[#1C2B45] text-[#64748B] cursor-not-allowed'
                            }`}
                          >
                            <Phone className="w-3 h-3" />
                            <span>
                              {isBefore
                                ? `Not Started (${mStart.slice(0, 5)})`
                                : isAfter
                                  ? 'Meeting Ended'
                                  : mt.status === 'ACTIVE'
                                    ? 'Rejoin Meeting'
                                    : 'Start Meeting'}
                            </span>
                          </button>
                          {mt.status === 'ACTIVE' && (
                            <button
                              type="button"
                              onClick={async () => {
                                const ok = await confirm({
                                  title: 'End Meeting',
                                  message: `End "${mt.title}" for everyone and move it to Meeting History?`,
                                  confirmText: 'End Meeting',
                                  cancelText: 'Cancel',
                                  variant: 'danger',
                                });
                                if (!ok) return;
                                try {
                                  await apiRequest(`/communication/meetings/${mt.id}/end`, { method: 'POST' });
                                  showToast('Meeting completed and moved to Meeting History.', 'info');
                                  loadScheduledAndMeetings();
                                } catch (err) {
                                  showToast(err?.message || 'Failed to end meeting.', 'error');
                                }
                              }}
                              className="h-7 px-2.5 rounded-[8px] bg-rose-600 hover:bg-rose-700 text-white text-[10.5px] font-semibold cursor-pointer shrink-0"
                            >
                              End
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                    );
                  })}
                </div>
              )}
              <div className="px-3.5 py-1.5 flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                  Call History
                </span>
                {callsHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await confirm({
                        title: 'Clear Call History',
                        message: 'Clear all call history from your view? Other employees will still keep their own call history.',
                        confirmText: 'Clear All',
                        cancelText: 'Cancel',
                        variant: 'danger',
                      });
                      if (!ok) return;
                      try {
                        await apiRequest('/communication/calls', { method: 'DELETE' });
                        setCallsHistory([]);
                        showToast('Call history cleared.', 'info');
                      } catch (err) {
                        showToast(err?.message || 'Failed to clear call history.', 'error');
                      }
                    }}
                    className="text-[10.5px] font-semibold text-rose-600 hover:underline cursor-pointer"
                  >
                    Clear Call History
                  </button>
                )}
              </div>
              {callsHistory.length === 0 ? (
                <div className="p-5 text-center text-xs text-[#64748B]">No call history yet.</div>
              ) : (
                callsHistory.map((c) => (
                  <div key={c.id} className="px-3.5 py-2.5 flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-blue-50 dark:bg-[#1E3A8A]/35 text-[#2563EB] flex items-center justify-center shrink-0">
                      {c.call_type === 'VIDEO' ? <Video className="w-3.5 h-3.5" /> : <Phone className="w-3.5 h-3.5" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                        {c.group_name || c.initiator_name}
                      </div>
                      <div className="text-[10.5px] text-[#64748B]">
                        {c.call_status} · {c.created_at ? new Date(c.created_at).toLocaleString() : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      title="Delete Call History"
                      onClick={async () => {
                        const ok = await confirm({
                          title: 'Delete Call History',
                          message: 'Remove this call entry from your Call History? Other participants keep their copy.',
                          confirmText: 'Delete',
                          cancelText: 'Cancel',
                          variant: 'danger',
                        });
                        if (!ok) return;
                        try {
                          await apiRequest(`/communication/calls/${c.id}`, { method: 'DELETE' });
                          setCallsHistory((prev) => prev.filter((x) => x.id !== c.id));
                          showToast('Call history entry deleted.', 'info');
                        } catch (err) {
                          showToast(err?.message || 'Failed to delete call history.', 'error');
                        }
                      }}
                      className="p-1.5 rounded-lg text-[#64748B] hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}

              {meetingHistory.length > 0 && (
                <div>
                  <div className="px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                    Meeting History
                  </div>
                  {meetingHistory.map((mh) => {
                    const durSec = Number(mh.duration_seconds || 0);
                    const durLabel = durSec > 0
                      ? `${Math.floor(durSec / 60)}m ${durSec % 60}s`
                      : '';
                    return (
                      <div key={`hist-${mh.id}`} className="px-3.5 py-2.5 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                            {mh.title}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold shrink-0 ${
                              mh.status === 'COMPLETED'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {mh.status}
                          </span>
                        </div>
                        <div className="text-[10.5px] text-[#64748B]">
                          {String(mh.meeting_date || '').slice(0, 10)} · {String(mh.start_time || '').slice(0, 5)}
                          {mh.end_time ? `–${String(mh.end_time).slice(0, 5)}` : ''}
                          {durLabel ? ` · ${durLabel}` : ''}
                        </div>
                        <div className="text-[10px] text-[#64748B] truncate">
                          By: {mh.organizer_name} · {(mh.participant_ids || []).length || 1} participant(s)
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#24344F]">
              {organizedChats.pinned.length > 0 && (
                <div>
                  <div className="px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                    Pinned Chats
                  </div>
                  {organizedChats.pinned.map(renderConvItem)}
                </div>
              )}
              {organizedChats.favorites.length > 0 && (
                <div>
                  <div className="px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                    Favorites
                  </div>
                  {organizedChats.favorites.map(renderConvItem)}
                </div>
              )}
              {(organizedChats.recent.length > 0 ||
                (organizedChats.pinned.length === 0 && organizedChats.favorites.length === 0)) && (
                <div>
                  <div className="px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                    {activeTab === 'groups' ? 'Groups' : 'Recent Chats'}
                  </div>
                  {organizedChats.recent.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-[#64748B]">
                      {activeTab === 'groups'
                        ? 'No groups yet.'
                        : 'No conversations yet. Search above to start chatting.'}
                    </div>
                  ) : (
                    organizedChats.recent.map(renderConvItem)
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </aside>

      {/* Right Active Conversation Panel */}
      <main className="flex-1 flex flex-col min-w-0 min-h-0">
        {!selectedConv ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-slate-50/50 dark:bg-[#0F172A]/60">
            <div className="w-14 h-14 rounded-[18px] bg-[#EFF6FF] dark:bg-[#1E3A8A]/35 text-[#2563EB] flex items-center justify-center mb-3">
              <MessageSquare className="w-7 h-7" />
            </div>
            <h2 className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]">
              AttendFlow Communication
            </h2>
            <p className="text-xs text-[#64748B] mt-1 max-w-sm">
              Select a conversation, search for an employee, or right-click any message for Reply, React, Edit, Forward, and Info.
            </p>
          </div>
        ) : (
          <>
            {/* Fixed Header (clicking name/photo opens read-only Employee Profile without Contractor Name) */}
            <div className="px-4 sm:px-5 py-3 bg-white dark:bg-[#162238] border-b border-[#E2E8F0] dark:border-[#24344F] flex items-center justify-between gap-3 shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (selectedConv.conversation_type === 'GROUP' && selectedConv.group_id) {
                    comm?.closeEmployeeProfile?.();
                    setProfileFromGroup(false);
                    setGroupPanelOpen(true);
                  } else if (partnerUser?.id) {
                    setGroupPanelOpen(false);
                    setProfileFromGroup(false);
                    comm?.openEmployeeProfile?.(partnerUser.id);
                  }
                }}
                className={`flex items-center gap-3 min-w-0 text-left ${
                  partnerUser || (selectedConv.conversation_type === 'GROUP' && selectedConv.group_id)
                    ? 'cursor-pointer hover:opacity-85'
                    : 'cursor-default'
                }`}
              >
                <div className="relative shrink-0">
                  <UserAvatar
                    src={selectedConv.avatar_url}
                    name={selectedConv.display_name}
                    className="w-9 h-9"
                    textClassName="text-xs"
                  />
                  {partnerUser && (
                    <PresenceDot presence={getPresence(partnerUser.id)} className="absolute bottom-0 right-0 w-2.5 h-2.5" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                    {selectedConv.display_name}
                  </div>
                  <div className="text-[11px] text-[#64748B] truncate">
                    {typingUser
                      ? `${typingUser} is typing...`
                      : selectedConv.subtitle || `${selectedConv.participants?.length || 0} members`}
                  </div>
                </div>
              </button>

              <div className="flex items-center gap-2 shrink-0">
                {/* Consolidated Chat Settings Dropdown (Tasks, Schedule Message, Chat Background, Delete Chat) */}
                <div ref={chatSettingsRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setChatSettingsOpen((v) => !v)}
                    title="Chat Settings"
                    aria-label="Chat Settings"
                    className={`h-9 w-9 rounded-[10px] border flex items-center justify-center cursor-pointer transition-colors ${
                      chatSettingsOpen
                        ? 'border-[#2563EB] bg-blue-50 dark:bg-blue-950/50 text-[#2563EB]'
                        : 'border-[#E2E8F0] dark:border-[#304363] text-[#475569] dark:text-[#CBD5E1] hover:text-[#2563EB]'
                    }`}
                  >
                    <Settings className="w-4 h-4" />
                  </button>
                  {chatSettingsOpen && (
                    <div className="absolute right-0 top-11 z-50 w-52 rounded-[12px] bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#2A3B59] shadow-2xl py-1.5 text-xs font-medium">
                      <button
                        type="button"
                        onClick={() => {
                          setChatSettingsOpen(false);
                          setTasksPanelMode('conversation');
                          setTasksPanelOpen(true);
                        }}
                        className="w-full px-3.5 py-2 text-left hover:bg-slate-50 dark:hover:bg-[#1E2E4A] flex items-center gap-2.5 text-[#0F172A] dark:text-[#F8FAFC] cursor-pointer"
                      >
                        <ClipboardList className="w-4 h-4 text-[#2563EB]" />
                        <span>{isAdmin ? 'Assign Task / Tasks' : t('nav.tasks', 'Tasks')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setChatSettingsOpen(false);
                          setSchedModalOpen(true);
                        }}
                        className="w-full px-3.5 py-2 text-left hover:bg-slate-50 dark:hover:bg-[#1E2E4A] flex items-center gap-2.5 text-[#0F172A] dark:text-[#F8FAFC] cursor-pointer"
                      >
                        <CalendarClock className="w-4 h-4 text-[#2563EB]" />
                        <span>Schedule Message</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setChatSettingsOpen(false);
                          setBgScope('current');
                          setBgModalOpen(true);
                        }}
                        className="w-full px-3.5 py-2 text-left hover:bg-slate-50 dark:hover:bg-[#1E2E4A] flex items-center gap-2.5 text-[#0F172A] dark:text-[#F8FAFC] cursor-pointer"
                      >
                        <ImageIcon className="w-4 h-4 text-[#2563EB]" />
                        <span>Chat Background</span>
                      </button>
                      {!isSelfConv && (
                        <>
                          <div className="my-1 border-t border-slate-100 dark:border-[#24344F]" />
                          <button
                            type="button"
                            onClick={() => {
                              setChatSettingsOpen(false);
                              handleDeleteChat(selectedConv);
                            }}
                            className="w-full px-3.5 py-2 text-left text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center gap-2.5 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                            <span>Delete Chat</span>
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
                {!isSelfConv && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        comm?.startCall?.({
                          conversationId: selectedConv.id,
                          displayName: selectedConv.display_name,
                          avatarUrl: selectedConv.avatar_url,
                          targetUserIds: (selectedConv.participants || [])
                            .filter((p) => Number(p.id) !== myId)
                            .map((p) => Number(p.id)),
                          callType: 'AUDIO',
                          isGroup: selectedConv.conversation_type === 'GROUP',
                        })
                      }
                      title="Start audio call"
                      className="h-9 px-3 rounded-[10px] border border-[#E2E8F0] dark:border-[#304363] bg-white dark:bg-[#1A2942] hover:bg-blue-50 text-[#2563EB] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Phone className="w-4 h-4" /> <span className="hidden sm:inline">Audio</span>
                    </button>
                    <button
                      type="button"
                      disabled={!comm?.hasCamera}
                      onClick={() =>
                        comm?.startCall?.({
                          conversationId: selectedConv.id,
                          displayName: selectedConv.display_name,
                          avatarUrl: selectedConv.avatar_url,
                          targetUserIds: (selectedConv.participants || [])
                            .filter((p) => Number(p.id) !== myId)
                            .map((p) => Number(p.id)),
                          callType: 'VIDEO',
                          isGroup: selectedConv.conversation_type === 'GROUP',
                        })
                      }
                      title={comm?.hasCamera ? 'Start video call' : 'Camera not available'}
                      className="h-9 px-3 rounded-[10px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <Video className="w-4 h-4" />
                      <span className="hidden sm:inline">{comm?.hasCamera ? 'Video' : 'No Camera'}</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Scrollable Message + Call History Timeline (with Drag & Drop staging + NO three-dot button!) */}
            <div
              onDragEnter={handleDragEnter}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleFileDrop}
              className="relative flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-3 min-h-0"
              style={activeBgStyle ? { background: activeBgStyle } : undefined}
            >
              {isDraggingFile && (
                <div className="sticky inset-0 z-30 h-full min-h-[220px] rounded-[16px] border-2 border-dashed border-[#2563EB] bg-blue-50/90 dark:bg-blue-950/85 flex flex-col items-center justify-center gap-2 pointer-events-none">
                  <Paperclip className="w-8 h-8 text-[#2563EB]" />
                  <div className="text-sm font-bold text-[#1D4ED8] dark:text-blue-200">
                    Drop file to attach
                  </div>
                  <div className="text-xs text-[#475569] dark:text-blue-300">
                    Max 100 MB · File will be staged before sending
                  </div>
                </div>
              )}
              {msgLoading ? (
                <div className="text-center text-xs text-[#64748B] py-8">Loading messages...</div>
              ) : timeline.length === 0 ? (
                <div className="text-center text-xs text-[#64748B] py-8">No messages yet. Say hello!</div>
              ) : (
                timeline.map((item, itemIdx) => {
                  const rawTs = item.kind === 'call' ? item.data?.created_at : item.data?.created_at;
                  const itemDateObj = rawTs ? new Date(String(rawTs).replace(' ', 'T')) : null;
                  const dateKey =
                    itemDateObj && !Number.isNaN(itemDateObj.getTime())
                      ? `${itemDateObj.getFullYear()}-${String(itemDateObj.getMonth() + 1).padStart(2, '0')}-${String(itemDateObj.getDate()).padStart(2, '0')}`
                      : '';
                  const prevItem = itemIdx > 0 ? timeline[itemIdx - 1] : null;
                  const prevRawTs = prevItem ? prevItem.data?.created_at : null;
                  const prevDateObj = prevRawTs ? new Date(String(prevRawTs).replace(' ', 'T')) : null;
                  const prevDateKey =
                    prevDateObj && !Number.isNaN(prevDateObj.getTime())
                      ? `${prevDateObj.getFullYear()}-${String(prevDateObj.getMonth() + 1).padStart(2, '0')}-${String(prevDateObj.getDate()).padStart(2, '0')}`
                      : '';
                  const showDateSep = Boolean(dateKey && dateKey !== prevDateKey);
                  let dateSepLabel = '';
                  if (showDateSep && itemDateObj) {
                    const now = new Date();
                    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
                    const yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
                    const yestKey = `${yest.getFullYear()}-${String(yest.getMonth() + 1).padStart(2, '0')}-${String(yest.getDate()).padStart(2, '0')}`;
                    if (dateKey === todayKey) dateSepLabel = 'Today';
                    else if (dateKey === yestKey) dateSepLabel = 'Yesterday';
                    else {
                      dateSepLabel = itemDateObj.toLocaleDateString('en-US', {
                        month: 'long',
                        day: 'numeric',
                        year: 'numeric',
                      });
                    }
                  }
                  const dateSeparatorNode = showDateSep ? (
                    <div key={`date-${dateKey}`} className="flex items-center justify-center my-2 select-none">
                      <span className="px-3 py-0.5 rounded-full text-[10.5px] font-semibold bg-slate-100/95 dark:bg-[#1E2E4A] text-[#475569] dark:text-[#CBD5E1] border border-[#E2E8F0] dark:border-[#304363] shadow-xs">
                        {dateSepLabel}
                      </span>
                    </div>
                  ) : null;

                  if (item.kind === 'call') {
                    const c = item.data;
                    const isOutgoing = Number(c.initiator_user_id) === myId;
                    const dur = formatCallDuration(c.started_at, c.ended_at);
                    return (
                      <React.Fragment key={`call-${c.id}`}>
                        {dateSeparatorNode}
                        <div className={`flex ${isOutgoing ? 'justify-end' : 'justify-start'}`}>
                        <button
                          type="button"
                          onClick={() => handleCallHistoryClick(c)}
                          title="Click to call back"
                          className={`inline-flex flex-col gap-0.5 max-w-[82%] sm:max-w-[68%] px-3.5 py-2 rounded-[14px] border text-left transition-colors cursor-pointer ${
                            isOutgoing
                              ? 'bg-blue-50 dark:bg-[#1E3A8A]/40 border-blue-200 dark:border-blue-700/60 hover:border-[#2563EB] rounded-br-sm text-[#0F172A] dark:text-[#F8FAFC]'
                              : 'bg-white dark:bg-[#1C2B45] border-[#E2E8F0] dark:border-[#304363] hover:border-[#2563EB] rounded-bl-sm text-[#0F172A] dark:text-[#F8FAFC]'
                          }`}
                        >
                          <div className="flex items-center gap-2 text-xs font-semibold">
                            {c.call_type === 'VIDEO' ? (
                              <Video className={`w-3.5 h-3.5 shrink-0 ${isOutgoing ? 'text-[#2563EB]' : 'text-emerald-600'}`} />
                            ) : (
                              <Phone className={`w-3.5 h-3.5 shrink-0 ${isOutgoing ? 'text-[#2563EB]' : 'text-emerald-600'}`} />
                            )}
                            <span>
                              {isOutgoing ? 'Outgoing' : 'Incoming'} {c.call_type === 'VIDEO' ? 'Video' : 'Audio'} Call
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 text-[10.5px] text-[#64748B] dark:text-[#94A3B8]">
                            <span className="font-semibold">{c.call_status}</span>
                            {dur && <span>· {dur}</span>}
                            <span>· {formatTime(c.created_at)}</span>
                          </div>
                        </button>
                      </div>
                      </React.Fragment>
                    );
                  }

                  const m = item.data;
                  const isMine = Number(m.sender_id) === myId;
                  const isEditing = editingMsgId === m.id;
                  // Group reactions by emoji
                  const groupedReacts = [];
                  for (const r of m.reactions || []) {
                    const ex = groupedReacts.find((g) => g.emoji === r.emoji);
                    if (ex) {
                      ex.count += 1;
                      if (Number(r.user_id) === myId) ex.mine = true;
                    } else {
                      groupedReacts.push({ emoji: r.emoji, count: 1, mine: Number(r.user_id) === myId });
                    }
                  }

                  return (
                    <React.Fragment key={`msg-${m.id}`}>
                      {dateSeparatorNode}
                      <div className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                      {!isMine && selectedConv.conversation_type === 'GROUP' && (
                        <button
                          type="button"
                          onClick={() => comm?.openEmployeeProfile?.(m.sender_id)}
                          className="text-[10.5px] font-semibold text-[#2563EB] hover:underline mb-0.5 px-1 cursor-pointer"
                        >
                          {m.sender_name}
                        </button>
                      )}

                      <div className={`group/msg flex items-center gap-1.5 max-w-[88%] sm:max-w-[74%] ${isMine ? 'flex-row-reverse' : 'flex-row'}`}>
                      <div
                        onContextMenu={(e) => openContextMenu(e, m)}
                        title="Right-click for message options"
                        className={`rounded-[16px] px-3.5 py-2.5 text-xs shadow-xs select-text cursor-context-menu ${
                          isMine
                            ? 'bg-[#2563EB] text-white rounded-br-sm'
                            : 'bg-white dark:bg-[#162238] text-[#0F172A] dark:text-[#F8FAFC] border border-[#E2E8F0] dark:border-[#2A3B59] rounded-bl-sm'
                        }`}
                      >
                        {m.reply_text && (
                          <div
                            className={`mb-1.5 px-2.5 py-1.5 rounded-[8px] border-l-2 text-[11px] ${
                              isMine
                                ? 'bg-white/15 border-white/70 text-blue-50'
                                : 'bg-slate-100 dark:bg-[#111B30] border-[#2563EB] text-[#475569] dark:text-[#CBD5E1]'
                            }`}
                          >
                            <div className="font-semibold text-[10px]">{m.reply_sender_name}</div>
                            <div className="truncate">{m.reply_text}</div>
                          </div>
                        )}

                        {isEditing ? (
                          <div className="space-y-2 min-w-[200px]">
                            <input
                              autoFocus
                              value={editingMsgText}
                              onChange={(e) => setEditingMsgText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.shiftKey) {
                                  e.preventDefault();
                                  handleSaveEditMessage(m.id);
                                } else if (e.key === 'Escape') {
                                  setEditingMsgId(null);
                                  setEditingMsgText('');
                                }
                              }}
                              className="w-full px-2 py-1 rounded bg-white text-black text-xs"
                            />
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingMsgId(null)}
                                className="text-[11px] underline cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSaveEditMessage(m.id)}
                                className="px-2 py-0.5 rounded bg-white text-[#2563EB] font-semibold text-[11px] cursor-pointer"
                              >
                                Save
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            {m.message_text && (
                              <p className="whitespace-pre-wrap break-words leading-relaxed">
                                {m.message_text}
                              </p>
                            )}
                            {Array.isArray(m.attachments) &&
                              m.attachments.map((att) => (
                                <div
                                  key={att.id}
                                  className={`mt-1.5 flex items-center gap-2 rounded-[10px] px-2.5 py-2 ${
                                    isMine
                                      ? 'bg-white/15 text-white'
                                      : 'bg-slate-50 dark:bg-[#111B30] border border-[#E2E8F0] dark:border-[#2A3B59]'
                                  }`}
                                >
                                  <FileText className="w-4 h-4 shrink-0" />
                                  <div className="min-w-0 flex-1">
                                    <div className="text-[11px] font-semibold truncate">{att.original_filename}</div>
                                    <div className="text-[10px] opacity-80">{formatBytes(att.file_size)}</div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => handleDownload(att)}
                                    className="p-1.5 rounded-lg hover:bg-black/10 cursor-pointer"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ))}
                            <div
                              className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
                                isMine ? 'text-blue-100' : 'text-[#64748B]'
                              }`}
                            >
                              {m.edited_at && <span className="italic opacity-85">(Edited)</span>}
                              <span>{formatTime(m.created_at)}</span>
                              <MessageTick msg={m} myId={myId} isSelf={isSelfConv} />
                            </div>
                          </>
                        )}
                        {/* Inline Translated Message Preview (never overwrites original!) */}
                        {m.message_text && msgTranslations[m.id] && (
                          <div
                            className={`mt-1.5 pt-1.5 border-t text-[11.5px] leading-relaxed break-words ${
                              isMine ? 'border-white/25 text-blue-50' : 'border-slate-200 dark:border-[#2A3B59] text-[#334155] dark:text-[#E2E8F0]'
                            }`}
                          >
                            {msgTranslations[m.id].loading ? (
                              <span className="inline-flex items-center gap-1.5 opacity-80">
                                <Loader2 className="w-3 h-3 animate-spin" />
                                {t('comm.translating', 'Translating...')}
                              </span>
                            ) : msgTranslations[m.id].showTranslated ? (
                              <>
                                <div className="whitespace-pre-wrap">{msgTranslations[m.id].translatedText}</div>
                                <div className="mt-1 flex items-center justify-between gap-2 text-[10px] opacity-80">
                                  <span>Translated · {getTranslateLangMeta(msgTranslations[m.id].targetLang).name}</span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setMsgTranslations((prev) => ({
                                        ...prev,
                                        [m.id]: { ...prev[m.id], showTranslated: false },
                                      }))
                                    }
                                    className="underline font-semibold cursor-pointer"
                                  >
                                    {t('comm.showOriginal', 'Show Original')}
                                  </button>
                                </div>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  setMsgTranslations((prev) => ({
                                    ...prev,
                                    [m.id]: { ...prev[m.id], showTranslated: true },
                                  }))
                                }
                                className="text-[10px] underline font-semibold opacity-85 cursor-pointer"
                              >
                                {t('comm.showTranslation', 'Show Translation')} ({getTranslateLangMeta(msgTranslations[m.id].targetLang).name})
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const r = e.currentTarget.getBoundingClientRect();
                            setReactPickerMsg({
                              x: Math.min(Math.max(12, r.left - 80), window.innerWidth - 250),
                              y: Math.max(12, r.top - 48),
                              msg: m,
                            });
                          }}
                          title={t('comm.react', 'React')}
                          className="opacity-0 group-hover/msg:opacity-100 focus:opacity-100 p-1.5 rounded-full bg-white dark:bg-[#1C2B45] border border-[#E2E8F0] dark:border-[#304363] text-[#64748B] hover:text-[#2563EB] shadow-xs transition-opacity shrink-0 cursor-pointer"
                        >
                          <Smile className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Reactions below message bubble */}
                      {groupedReacts.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1 px-1">
                          {groupedReacts.map((g) => (
                            <button
                              key={g.emoji}
                              type="button"
                              onClick={() => handleReact(m.id, g.emoji)}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] border cursor-pointer ${
                                g.mine
                                  ? 'bg-[#EFF6FF] dark:bg-[#1E3A8A]/45 border-[#2563EB] text-[#2563EB] dark:text-[#93C5FD]'
                                  : 'bg-white dark:bg-[#1C2B45] border-[#E2E8F0] dark:border-[#304363] text-[#0F172A] dark:text-[#F8FAFC]'
                              }`}
                            >
                              <span>{g.emoji}</span>
                              <span className="font-semibold tabular-nums">{g.count}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    </React.Fragment>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Reply Preview Bar */}
            {replyTo && (
              <div className="px-4 py-2 bg-slate-100 dark:bg-[#1C2B45] border-t border-[#E2E8F0] dark:border-[#304363] flex items-center justify-between gap-3 shrink-0">
                <div className="min-w-0 border-l-2 border-[#2563EB] pl-2.5 text-xs">
                  <div className="font-semibold text-[#2563EB]">Replying to {replyTo.sender_name}</div>
                  <div className="truncate text-[#64748B]">{replyTo.message_text || 'Attachment'}</div>
                </div>
                <button type="button" onClick={() => setReplyTo(null)} className="text-[#64748B] cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Staged Attachment Preview */}
            {stagedFile && (
              <div className="px-4 py-2 bg-blue-50/90 dark:bg-[#1E2E4A] border-t border-blue-200 dark:border-[#304363] flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  {stagedFile.previewUrl ? (
                    <img
                      src={stagedFile.previewUrl}
                      alt={stagedFile.name}
                      className="w-10 h-10 rounded-[8px] object-cover border border-blue-200 dark:border-[#304363] shrink-0"
                    />
                  ) : (
                    <FileText className="w-4 h-4 text-[#2563EB] shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{stagedFile.name}</div>
                    <div className="text-[10.5px] text-[#64748B]">
                      {formatBytes(stagedFile.size)} · {stagedFile.type}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {uploading && <span className="text-xs font-semibold text-[#2563EB]">{uploadProgress}%</span>}
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => setStagedFile(null)}
                    className="p-1 rounded hover:bg-rose-100 text-rose-600 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Optional Draft Translation Preview (never auto-sends!) */}
            {draftTranslation && (
              <div className="px-4 py-2 bg-indigo-50/80 dark:bg-[#1A2942] border-t border-indigo-200/70 dark:border-[#304363] flex items-start justify-between gap-3 shrink-0 text-xs">
                <div className="min-w-0 flex-1">
                  <div className="text-[10.5px] font-bold text-[#2563EB] mb-0.5">
                    {t('comm.translateDraft', 'Translate Draft')} · {getTranslateLangMeta(draftTranslation.targetLang).name}
                  </div>
                  {draftTranslation.loading ? (
                    <span className="inline-flex items-center gap-1.5 text-[#64748B]">
                      <Loader2 className="w-3 h-3 animate-spin" /> {t('comm.translating', 'Translating...')}
                    </span>
                  ) : (
                    <div className="text-[#0F172A] dark:text-[#F8FAFC] break-words">{draftTranslation.translatedText}</div>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {!draftTranslation.loading && draftTranslation.translatedText && (
                    <button
                      type="button"
                      onClick={() => {
                        setDraftText(draftTranslation.translatedText);
                        setDraftTranslation(null);
                      }}
                      className="h-7 px-2.5 rounded-[7px] bg-[#2563EB] text-white text-[11px] font-semibold cursor-pointer"
                    >
                      Use
                    </button>
                  )}
                  <button type="button" onClick={() => setDraftTranslation(null)} className="p-1 text-[#64748B] cursor-pointer">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* Fixed Bottom Composer */}
            <form
              onSubmit={handleSend}
              onDragEnter={handleDragEnter}
              onDragOver={handleDragOver}
              onDrop={handleFileDrop}
              className="relative p-3 bg-white dark:bg-[#162238] border-t border-[#E2E8F0] dark:border-[#24344F] flex items-center gap-2 shrink-0"
            >
              <input ref={fileInputRef} type="file" className="hidden" onChange={handleStageFile} />
              <input
                ref={folderInputRef}
                type="file"
                webkitdirectory="true"
                directory="true"
                multiple
                className="hidden"
                onChange={handleStageFolder}
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                title="Attach file (max 100 MB)"
                className="h-10 w-10 rounded-[11px] border border-[#E2E8F0] dark:border-[#304363] bg-slate-50 dark:bg-[#1A2942] text-[#475569] dark:text-[#CBD5E1] hover:text-[#2563EB] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <Paperclip className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={uploading}
                onClick={() => folderInputRef.current?.click()}
                title="Attach folder (auto-zipped, max 100 MB)"
                className="h-10 w-10 rounded-[11px] border border-[#E2E8F0] dark:border-[#304363] bg-slate-50 dark:bg-[#1A2942] text-[#475569] dark:text-[#CBD5E1] hover:text-[#2563EB] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <FolderUp className="w-4 h-4" />
              </button>
              <div ref={composerEmojiRef} className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setComposerEmojiOpen((v) => !v)}
                  title="Insert emoji"
                  className="h-10 w-10 rounded-[11px] border border-[#E2E8F0] dark:border-[#304363] bg-slate-50 dark:bg-[#1A2942] text-[#475569] dark:text-[#CBD5E1] hover:text-[#2563EB] flex items-center justify-center cursor-pointer"
                >
                  <Smile className="w-4 h-4" />
                </button>
                {composerEmojiOpen && (
                  <div className="absolute bottom-12 left-0 z-50 w-72 max-h-56 overflow-y-auto rounded-[14px] bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#304363] shadow-2xl p-2.5 grid grid-cols-8 gap-1">
                    {COMPOSER_EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => insertEmojiAtCursor(em)}
                        className="h-7 w-7 rounded-[7px] hover:bg-slate-100 dark:hover:bg-[#1E2E4A] text-base flex items-center justify-center cursor-pointer"
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <input
                ref={composerInputRef}
                type="text"
                value={draftText}
                onPaste={handleComposerPaste}
                onChange={(e) => {
                  setDraftText(e.target.value);
                  const now = Date.now();
                  if (now - typingThrottleRef.current > 1200) {
                    typingThrottleRef.current = now;
                    comm?.socketRef?.current?.emit('comm:typing', {
                      conversationId: selectedConvId,
                      isTyping: Boolean(e.target.value),
                    });
                  }
                }}
                placeholder={stagedFile ? 'Add an optional caption and click Send...' : t('comm.typeMessage', 'Type a message...')}
                className="saas-input flex-1 h-10 text-xs"
              />
              {draftText.trim() && (
                <button
                  type="button"
                  onClick={handleTranslateDraft}
                  title={`${t('comm.translateDraft', 'Translate Draft')} → ${getTranslateLangMeta(translateTargetLang).name}`}
                  className="h-10 w-10 rounded-[11px] border border-[#E2E8F0] dark:border-[#304363] bg-slate-50 dark:bg-[#1A2942] text-[#2563EB] hover:bg-blue-50 flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <Languages className="w-4 h-4" />
                </button>
              )}
              <button
                type="submit"
                disabled={(!draftText.trim() && !stagedFile) || sending || uploading}
                className="h-10 px-4 rounded-[11px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" /> {uploading ? `${uploadProgress}%` : t('comm.send', 'Send')}
              </button>
            </form>
          </>
        )}
      </main>

      {/* RIGHT-SIDE EMPLOYEE PROFILE PANEL (replaces centered modal!) */}
      {comm?.viewingProfileId && (
        <EmployeeProfilePanel
          userId={comm.viewingProfileId}
          onBackToGroup={
            profileFromGroup && selectedConv?.group_id
              ? () => {
                  comm.closeEmployeeProfile();
                  setProfileFromGroup(false);
                  setGroupPanelOpen(true);
                }
              : null
          }
          onClose={() => {
            comm.closeEmployeeProfile();
            setProfileFromGroup(false);
          }}
        />
      )}

      {/* RIGHT-SIDE GROUP INFO & MEMBERS PANEL */}
      {!comm?.viewingProfileId && groupPanelOpen && selectedConv?.conversation_type === 'GROUP' && selectedConv?.group_id && (
        <GroupInfoPanel
          groupId={selectedConv.group_id}
          employees={allEmployees}
          onClose={() => setGroupPanelOpen(false)}
          onSelectMember={(memberId) => {
            setGroupPanelOpen(false);
            setProfileFromGroup(true);
            comm?.openEmployeeProfile?.(memberId);
          }}
          onGroupChanged={() => loadConversations()}
          onGroupDeleted={() => {
            setGroupPanelOpen(false);
            setSelectedConvId(null);
            loadConversations();
          }}
        />
      )}

      {/* RIGHT-CLICK MESSAGE CONTEXT MENU */}
      {ctxMenu &&
        createPortal(
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ top: ctxMenu.y, left: ctxMenu.x }}
            className="fixed z-[10080] w-48 rounded-[12px] bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#2A3B59] shadow-2xl py-1 text-xs font-medium"
          >
            <button
              type="button"
              onClick={() => {
                setReplyTo(ctxMenu.msg);
                setCtxMenu(null);
              }}
              className="w-full px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-[#1E2E4A] flex items-center gap-2 cursor-pointer"
            >
              <Reply className="w-3.5 h-3.5" /> Reply
            </button>
            <button
              type="button"
              onClick={() => {
                setReactPickerMsg({ x: ctxMenu.x, y: ctxMenu.y, msg: ctxMenu.msg });
                setCtxMenu(null);
              }}
              className="w-full px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-[#1E2E4A] flex items-center gap-2 cursor-pointer"
            >
              <Smile className="w-3.5 h-3.5" /> {t('comm.react', 'React')}
            </button>
            {ctxMenu.msg.message_text && (
              <div
                className="relative"
                onMouseEnter={() => {
                  if (translateSubmenuTimerRef.current) clearTimeout(translateSubmenuTimerRef.current);
                  setTranslateSubmenuOpen(true);
                }}
                onMouseLeave={() => {
                  translateSubmenuTimerRef.current = setTimeout(() => {
                    setTranslateSubmenuOpen(false);
                  }, 160);
                }}
              >
                <button
                  type="button"
                  onClick={() => setTranslateSubmenuOpen((v) => !v)}
                  className="w-full px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-[#1E2E4A] flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <Languages className="w-3.5 h-3.5 text-[#2563EB]" />
                    {t('comm.translate', 'Translate')}
                  </span>
                  <span className="text-[10px] opacity-60">▸</span>
                </button>

                {translateSubmenuOpen && (
                  <div
                    onMouseEnter={() => {
                      if (translateSubmenuTimerRef.current) clearTimeout(translateSubmenuTimerRef.current);
                    }}
                    onMouseLeave={() => {
                      translateSubmenuTimerRef.current = setTimeout(() => {
                        setTranslateSubmenuOpen(false);
                      }, 160);
                    }}
                    className={`absolute z-[10085] w-56 rounded-[12px] bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#2A3B59] shadow-2xl p-2 space-y-1.5 ${
                      ctxMenu.x + 192 + 232 > window.innerWidth ? 'right-full mr-1' : 'left-full ml-1'
                    } ${
                      ctxMenu.y + 280 > window.innerHeight ? 'bottom-0' : 'top-0'
                    }`}
                  >
                    <input
                      type="search"
                      autoFocus
                      value={translateSearch}
                      onChange={(e) => setTranslateSearch(e.target.value)}
                      onClick={(e) => e.stopPropagation()}
                      placeholder={t('comm.searchLanguage', 'Search language...')}
                      className="w-full h-7 px-2.5 rounded-[7px] bg-[#F8FAFC] dark:bg-[#0D1626] border border-[#CBD5E1] dark:border-[#334155] text-[11.5px] focus:outline-none focus:border-[#2563EB]"
                    />
                    <div className="max-h-56 overflow-y-auto space-y-0.5">
                      {CHAT_TRANSLATE_LANGUAGES.filter((l) => {
                        const q = translateSearch.trim().toLowerCase();
                        if (!q) return true;
                        return (
                          l.name.toLowerCase().includes(q) ||
                          l.nativeName.toLowerCase().includes(q) ||
                          l.code.toLowerCase().includes(q)
                        );
                      }).map((l) => (
                        <button
                          key={l.code}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const targetMsg = ctxMenu.msg;
                            setTranslateSubmenuOpen(false);
                            setTranslateSearch('');
                            setCtxMenu(null);
                            handleTranslateMessage(targetMsg, l.code);
                          }}
                          className={`w-full px-2.5 py-1.5 rounded-[7px] text-left text-[11.5px] flex items-center justify-between cursor-pointer ${
                            translateTargetLang === l.code
                              ? 'bg-blue-50 dark:bg-blue-950/50 text-[#2563EB] font-semibold'
                              : 'hover:bg-slate-50 dark:hover:bg-[#1E2E4A] text-[#0F172A] dark:text-[#F8FAFC]'
                          }`}
                        >
                          <span>{l.name}</span>
                          <span className="text-[10.5px] opacity-75">{l.nativeName}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
            {ctxMenu.msg.message_text && (
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(ctxMenu.msg.message_text || '');
                  showToast('Copied to clipboard.', 'success');
                  setCtxMenu(null);
                }}
                className="w-full px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-[#1E2E4A] flex items-center gap-2 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" /> Copy
              </button>
            )}
            {Number(ctxMenu.msg.sender_id) === myId &&
              (ctxMenu.msg.message_type === 'TEXT' || Boolean(ctxMenu.msg.message_text?.trim())) && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingMsgId(ctxMenu.msg.id);
                    setEditingMsgText(ctxMenu.msg.message_text || '');
                    setCtxMenu(null);
                  }}
                  className="w-full px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-[#1E2E4A] flex items-center gap-2 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" /> Edit
                </button>
              )}
            <button
              type="button"
              onClick={() => {
                setForwardMsg(ctxMenu.msg);
                setCtxMenu(null);
              }}
              className="w-full px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-[#1E2E4A] flex items-center gap-2 cursor-pointer"
            >
              <Forward className="w-3.5 h-3.5" /> Forward
            </button>
            <button
              type="button"
              onClick={() => handleOpenMessageInfo(ctxMenu.msg.id)}
              className="w-full px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-[#1E2E4A] flex items-center gap-2 cursor-pointer"
            >
              <Info className="w-3.5 h-3.5" /> Message Info
            </button>
            <div className="my-1 border-t border-slate-100 dark:border-[#24344F]" />
            <button
              type="button"
              onClick={() => handleDeleteMessage(ctxMenu.msg.id, 'me')}
              className="w-full px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-[#1E2E4A] flex items-center gap-2 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete for Me
            </button>
            {Number(ctxMenu.msg.sender_id) === myId && (
              <button
                type="button"
                onClick={() => handleDeleteMessage(ctxMenu.msg.id, 'everyone')}
                className="w-full px-3 py-2 text-left text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center gap-2 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete for Everyone
              </button>
            )}
          </div>,
          document.body
        )}

      {/* EMOJI REACTION PICKER */}
      {reactPickerMsg &&
        createPortal(
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ top: reactPickerMsg.y, left: Math.max(8, Math.min(reactPickerMsg.x, window.innerWidth - 260)) }}
            className="fixed z-[10085] flex items-center gap-1 px-2 py-1.5 rounded-full bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#2A3B59] shadow-2xl"
          >
            {REACTION_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => handleReact(reactPickerMsg.msg.id, emoji)}
                className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-[#1E2E4A] text-base flex items-center justify-center cursor-pointer transition-transform hover:scale-125"
              >
                {emoji}
              </button>
            ))}
          </div>,
          document.body
        )}

      {/* Forward Modal */}
      {forwardMsg &&
        createPortal(
          <div className="fixed inset-0 z-[10060] bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4">
            <div className="w-full max-w-sm rounded-[20px] bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#2A3B59] p-5 space-y-3 shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">Forward Message</h3>
                <button type="button" onClick={() => setForwardMsg(null)} className="cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-[#24344F]">
                {conversations.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleForwardTo(c.id)}
                    className="w-full py-2.5 px-2 text-left text-xs font-semibold hover:bg-slate-50 dark:hover:bg-[#1E2E4A] flex items-center gap-2.5 cursor-pointer"
                  >
                    <UserAvatar src={c.avatar_url} name={c.display_name} className="w-7 h-7" textClassName="text-[10px]" />
                    <span className="truncate">{c.display_name}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Message Info Modal */}
      {infoModal &&
        createPortal(
          <div className="fixed inset-0 z-[10060] bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4">
            <div className="w-full max-w-sm rounded-[20px] bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#2A3B59] p-5 space-y-3 shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">Message Info</h3>
                <button type="button" onClick={() => setInfoModal(null)} className="cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="text-[11px] text-[#64748B]">
                Sent: {infoModal.message?.created_at ? new Date(infoModal.message.created_at).toLocaleString() : '—'}
                {infoModal.message?.edited_at && (
                  <div>Edited: {new Date(infoModal.message.edited_at).toLocaleString()}</div>
                )}
              </div>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {(infoModal.receipts || []).length === 0 ? (
                  <div className="text-xs text-[#64748B]">No delivery receipts yet.</div>
                ) : (
                  infoModal.receipts.map((r) => (
                    <div key={r.recipient_id} className="p-2.5 rounded-[10px] bg-slate-50 dark:bg-[#111B30] text-xs">
                      <div className="font-semibold">{r.recipient_name}</div>
                      <div className="text-[10.5px] text-[#64748B]">
                        Delivered: {r.delivered_at ? new Date(r.delivered_at).toLocaleString() : 'Pending'}
                      </div>
                      <div className="text-[10.5px] text-sky-600 dark:text-sky-400">
                        Read: {r.read_at ? new Date(r.read_at).toLocaleString() : 'Not yet'}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Create Group Modal */}
      {groupModalOpen &&
        createPortal(
          <div className="fixed inset-0 z-[10050] bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4">
            <form
              onSubmit={handleCreateGroup}
              className="w-full max-w-md rounded-[20px] bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#2A3B59] p-6 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-[#2563EB]" /> Create Group
                </h3>
                <button type="button" onClick={() => setGroupModalOpen(false)} className="cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <input required value={groupName} onChange={(e) => setGroupName(e.target.value)} placeholder="Group Name *" className="saas-input text-xs" />
              <input value={groupDesc} onChange={(e) => setGroupDesc(e.target.value)} placeholder="Description (optional)" className="saas-input text-xs" />
              <div className="space-y-2">
                <div className="relative flex items-center">
                  <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 pointer-events-none" />
                  <input
                    type="text"
                    value={groupMemberSearch}
                    onChange={(e) => setGroupMemberSearch(e.target.value)}
                    placeholder="Search employees by name or employee ID..."
                    className="saas-input text-xs !pl-9 !pr-8"
                  />
                  {groupMemberSearch && (
                    <button
                      type="button"
                      onClick={() => setGroupMemberSearch('')}
                      aria-label="Clear search"
                      className="absolute right-2.5 text-[#64748B] hover:text-[#0F172A] dark:hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {selectedMembers.length > 0 && (
                  <div className="text-[11px] font-medium text-[#2563EB] dark:text-[#93C5FD]">
                    {selectedMembers.length} employee{selectedMembers.length === 1 ? '' : 's'} selected
                  </div>
                )}
              </div>
              <div className="max-h-44 overflow-y-auto rounded-[10px] border border-[#E2E8F0] dark:border-[#2A3B59] divide-y divide-slate-100 dark:divide-[#24344F]">
                {(() => {
                  const q = groupMemberSearch.trim().toLowerCase();
                  const filtered = q
                    ? allEmployees.filter((emp) => {
                        const name = String(emp.employee_name || '').toLowerCase();
                        const ps = String(emp.ps_number || '').toLowerCase();
                        const idStr = String(emp.id || '').toLowerCase();
                        return name.includes(q) || ps.includes(q) || idStr.includes(q);
                      })
                    : allEmployees;
                  if (filtered.length === 0) {
                    return (
                      <div className="px-3 py-4 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
                        No matching employees found.
                      </div>
                    );
                  }
                  return filtered.map((emp) => {
                    const checked = selectedMembers.includes(emp.id);
                    return (
                      <label key={emp.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-[#1E2E4A]">
                        <span className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedMembers((p) =>
                                checked ? p.filter((id) => id !== emp.id) : p.includes(emp.id) ? p : [...p, emp.id]
                              )
                            }
                            className="accent-[#2563EB] shrink-0"
                          />
                          <span className="truncate">{emp.employee_name}</span>
                        </span>
                        {emp.ps_number && (
                          <span className="text-[10.5px] text-[#64748B] dark:text-[#94A3B8] tabular-nums shrink-0">
                            {emp.ps_number}
                          </span>
                        )}
                      </label>
                    );
                  });
                })()}
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setGroupModalOpen(false)} className="btn-secondary text-xs px-4">Cancel</button>
                <button type="submit" className="btn-primary text-xs px-4">Create Group</button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* Schedule Message Modal */}
      {schedModalOpen &&
        createPortal(
          <div className="fixed inset-0 z-[10050] bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4">
            <form
              onSubmit={handleScheduleMsg}
              className="w-full max-w-md rounded-[20px] bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#2A3B59] p-6 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold">Schedule Message</h3>
                <button type="button" onClick={() => setSchedModalOpen(false)} className="cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <textarea required rows={3} value={schedText} onChange={(e) => setSchedText(e.target.value)} placeholder="Message to send automatically..." className="saas-input text-xs py-2" />
              <input type="datetime-local" required value={schedAt} onChange={(e) => setSchedAt(e.target.value)} className="saas-input text-xs" />
              {scheduledMsgs.length > 0 && (
                <div className="max-h-28 overflow-y-auto text-xs space-y-1">
                  {scheduledMsgs.map((sm) => (
                    <div key={sm.id} className="flex items-center justify-between gap-2 bg-slate-50 dark:bg-[#111B30] px-2.5 py-1.5 rounded">
                      <span className="truncate">{sm.message_text} ({sm.scheduled_at})</span>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/communication/scheduled-messages/${sm.id}`, { method: 'DELETE' });
                          loadScheduledAndMeetings();
                        }}
                        className="text-rose-600 font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setSchedModalOpen(false)} className="btn-secondary text-xs px-4">Close</button>
                <button type="submit" className="btn-primary text-xs px-4">Schedule</button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* Schedule Meeting Modal */}
      {meetModalOpen &&
        createPortal(
          <div className="fixed inset-0 z-[10050] bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4">
            <form
              onSubmit={handleScheduleMeeting}
              className="w-full max-w-md rounded-[20px] bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#2A3B59] p-6 space-y-3 shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold">Schedule Meeting</h3>
                <button type="button" onClick={() => setMeetModalOpen(false)} className="cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <input required value={meetForm.title} onChange={(e) => setMeetForm({ ...meetForm, title: e.target.value })} placeholder="Meeting Title *" className="saas-input text-xs" />
              <div className="grid grid-cols-3 gap-2">
                <input type="date" required value={meetForm.meeting_date} onChange={(e) => setMeetForm({ ...meetForm, meeting_date: e.target.value })} className="saas-input text-xs" />
                <input type="time" required value={meetForm.start_time} onChange={(e) => setMeetForm({ ...meetForm, start_time: e.target.value })} className="saas-input text-xs" />
                <input type="time" value={meetForm.end_time} onChange={(e) => setMeetForm({ ...meetForm, end_time: e.target.value })} title="Optional End Time" className="saas-input text-xs" />
              </div>
              <select value={meetForm.meeting_type} onChange={(e) => setMeetForm({ ...meetForm, meeting_type: e.target.value })} className="saas-input text-xs">
                <option value="AUDIO">Audio Meeting</option>
                <option value="VIDEO">Video Meeting</option>
              </select>
              <textarea rows={2} value={meetForm.description} onChange={(e) => setMeetForm({ ...meetForm, description: e.target.value })} placeholder="Description (optional)" className="saas-input text-xs py-2" />
              <div className="max-h-28 overflow-y-auto rounded border border-[#E2E8F0] dark:border-[#2A3B59] divide-y divide-slate-100 dark:divide-[#24344F]">
                {allEmployees.map((emp) => {
                  const checked = meetForm.participant_ids.includes(emp.id);
                  return (
                    <label key={emp.id} className="flex items-center gap-2 px-3 py-1.5 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setMeetForm((p) => ({
                            ...p,
                            participant_ids: checked
                              ? p.participant_ids.filter((id) => id !== emp.id)
                              : [...p.participant_ids, emp.id],
                          }))
                        }
                        className="accent-[#2563EB]"
                      />
                      <span>{emp.employee_name}</span>
                    </label>
                  );
                })}
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setMeetModalOpen(false)} className="btn-secondary text-xs px-4">Cancel</button>
                <button type="submit" className="btn-primary text-xs px-4">Schedule Meeting</button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* Background Customization Modal */}
      {bgModalOpen &&
        createPortal(
          <div className="fixed inset-0 z-[10050] bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-[20px] bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#2A3B59] p-6 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold">
                  {bgScope === 'current' ? 'Chat Background (This Chat)' : 'Chat Background (All Chats)'}
                </h3>
                <button type="button" onClick={() => setBgModalOpen(false)} className="cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {PRESET_BACKGROUNDS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleApplyBackground(preset.css)}
                    className="p-3 rounded-[12px] border border-[#E2E8F0] dark:border-[#2A3B59] text-xs font-semibold text-left hover:border-[#2563EB] cursor-pointer"
                  >
                    <div
                      className="h-10 rounded-[8px] mb-1.5 bg-slate-100 dark:bg-[#0F172A] border border-slate-200 dark:border-[#24344F]"
                      style={preset.css ? { background: preset.css } : undefined}
                    />
                    {preset.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-[#24344F]">
                <input ref={bgFileRef} type="file" accept="image/*" className="hidden" onChange={handleCustomBgFile} />
                <button type="button" onClick={() => bgFileRef.current?.click()} className="btn-secondary text-xs px-3">
                  Upload Custom Image
                </button>
                <button type="button" onClick={() => handleApplyBackground('')} className="btn-secondary text-xs px-3 inline-flex items-center gap-1">
                  <RotateCcw className="w-3.5 h-3.5" /> Reset
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Group & Private Task Management Modal */}
      {tasksPanelOpen &&
        createPortal(
          <TasksPanel
            mode={tasksPanelMode}
            conversation={tasksPanelMode === 'conversation' ? selectedConv : null}
            groupMembers={selectedConv?.participants || []}
            onClose={() => setTasksPanelOpen(false)}
          />,
          document.body
        )}
      {/* Edit Meeting Modal */}
      {editMeeting &&
        createPortal(
          <div className="fixed inset-0 z-[10060] flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!editMeeting.title.trim()) {
                  showToast('Meeting title is required.', 'error');
                  return;
                }
                if (editMeeting.end_time && editMeeting.end_time <= editMeeting.start_time) {
                  showToast('End time must be after start time.', 'error');
                  return;
                }
                setSavingMeeting(true);
                try {
                  await apiRequest(`/communication/meetings/${editMeeting.id}`, {
                    method: 'PATCH',
                    body: editMeeting,
                  });
                  showToast('Meeting updated.', 'success');
                  setEditMeeting(null);
                  loadScheduledAndMeetings();
                } catch (err) {
                  showToast(err?.message || 'Failed to update meeting.', 'error');
                } finally {
                  setSavingMeeting(false);
                }
              }}
              className="w-full max-w-md rounded-[20px] bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#2A3B59] shadow-2xl p-5 space-y-3.5 text-xs"
            >
              <div className="flex items-center justify-between border-b border-[#E2E8F0] dark:border-[#2A3B59] pb-2.5">
                <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">Edit Scheduled Meeting</h3>
                <button type="button" onClick={() => setEditMeeting(null)} className="p-1 text-[#64748B] hover:text-[#0F172A] cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div>
                <label className="block font-semibold mb-1">Meeting Title *</label>
                <input
                  required
                  value={editMeeting.title}
                  onChange={(e) => setEditMeeting((m) => ({ ...m, title: e.target.value }))}
                  className="saas-input w-full h-9 text-xs"
                />
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-semibold mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    value={editMeeting.meeting_date}
                    onChange={(e) => setEditMeeting((m) => ({ ...m, meeting_date: e.target.value }))}
                    className="saas-input w-full h-9 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Start *</label>
                  <input
                    type="time"
                    required
                    value={editMeeting.start_time}
                    onChange={(e) => setEditMeeting((m) => ({ ...m, start_time: e.target.value }))}
                    className="saas-input w-full h-9 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">End (Optional)</label>
                  <input
                    type="time"
                    value={editMeeting.end_time}
                    onChange={(e) => setEditMeeting((m) => ({ ...m, end_time: e.target.value }))}
                    className="saas-input w-full h-9 text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Description</label>
                <textarea
                  rows={2}
                  value={editMeeting.description}
                  onChange={(e) => setEditMeeting((m) => ({ ...m, description: e.target.value }))}
                  className="saas-input w-full py-2 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block font-semibold">
                  Meeting Participants ({(editMeeting.participant_ids || []).length})
                </label>
                <input
                  type="search"
                  value={editMemberSearch}
                  onChange={(e) => setEditMemberSearch(e.target.value)}
                  placeholder="Search employees to add/remove..."
                  className="saas-input w-full h-8 text-xs"
                />
                <div className="max-h-36 overflow-y-auto rounded-[10px] border border-[#E2E8F0] dark:border-[#2A3B59] divide-y divide-slate-100 dark:divide-[#24344F]">
                  {allEmployees
                    .filter((emp) => {
                      const q = editMemberSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        String(emp.employee_name || '').toLowerCase().includes(q) ||
                        String(emp.ps_number || '').toLowerCase().includes(q)
                      );
                    })
                    .map((emp) => {
                      const eid = Number(emp.id);
                      const isCreatorRow = eid === Number(editMeeting.organizer_id);
                      const checked = (editMeeting.participant_ids || []).includes(eid) || isCreatorRow;
                      return (
                        <label
                          key={eid}
                          className={`flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs ${
                            isCreatorRow ? 'bg-slate-50/70 dark:bg-[#0F1A30]/50 cursor-not-allowed' : 'cursor-pointer hover:bg-slate-50 dark:hover:bg-[#1E2E4A]'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={isCreatorRow}
                              onChange={() => {
                                if (isCreatorRow) return;
                                setEditMeeting((m) => {
                                  const cur = Array.isArray(m.participant_ids) ? m.participant_ids : [];
                                  const next = cur.includes(eid) ? cur.filter((x) => x !== eid) : [...cur, eid];
                                  return { ...m, participant_ids: next };
                                });
                              }}
                              className="accent-[#2563EB]"
                            />
                            <span className="truncate font-medium">{emp.employee_name}</span>
                          </div>
                          {isCreatorRow && (
                            <span className="text-[10px] font-semibold text-[#2563EB] shrink-0">Creator</span>
                          )}
                        </label>
                      );
                    })}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[#E2E8F0] dark:border-[#2A3B59]">
                <button type="button" onClick={() => setEditMeeting(null)} className="btn-secondary text-xs px-3.5 h-8">
                  Cancel
                </button>
                <button type="submit" disabled={savingMeeting} className="btn-primary text-xs px-4 h-8 disabled:opacity-50">
                  {savingMeeting ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
}
