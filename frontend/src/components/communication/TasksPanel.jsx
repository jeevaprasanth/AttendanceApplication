import React, { useCallback, useEffect, useState } from 'react';
import {
  X,
  Plus,
  ClipboardList,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Paperclip,
  MessageSquare,
  Send,
  Download,
  Loader2,
  UserCheck,
} from 'lucide-react';
import { apiRequest, getApiBase, getToken } from '../../utils/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';

const STATUS_OPTIONS = ['Not Started', 'Accepted', 'In Progress', 'Completed', 'On Hold'];
const PRIORITY_OPTIONS = ['Low', 'Medium', 'High', 'Urgent'];

const PRIORITY_STYLE = {
  Low: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  Medium: 'bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300',
  High: 'bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300',
  Urgent: 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300',
};

const STATUS_STYLE = {
  'Not Started': 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  'In Progress': 'bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300',
  Completed: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300',
  'On Hold': 'bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300',
};

function fmtDate(d) {
  if (!d) return '—';
  const dt = new Date(`${String(d).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return String(d).slice(0, 10);
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export default function TasksPanel({
  mode = 'all', // 'all' | 'conversation'
  conversation = null,
  groupMembers = [],
  onClose,
}) {
  const { showToast } = useToast();
  const { user } = useAuth();
  const [canManage, setCanManage] = useState(false);
  const [managedEmployees, setManagedEmployees] = useState([]);
  const [tab, setTab] = useState('my'); // 'my' | 'manage'
  const [loading, setLoading] = useState(false);
  const [myTasks, setMyTasks] = useState([]);
  const [managedTasks, setManagedTasks] = useState([]);
  const [kpis, setKpis] = useState({ total: 0, pending: 0, inProgress: 0, completed: 0, overdue: 0 });

  // Filters
  const [statusFilter, setStatusFilter] = useState('');
  const [dueFilter, setDueFilter] = useState('');
  const [empFilter, setEmpFilter] = useState('');

  // Comment draft
  const [openCommentsId, setOpenCommentsId] = useState(null);
  const [commentText, setCommentText] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);

  // Create / Edit modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState(null);
  const [creating, setCreating] = useState(false);
  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formPriority, setFormPriority] = useState('Medium');
  const [formStatus, setFormStatus] = useState('Not Started');
  const [formStart, setFormStart] = useState('');
  const [formDue, setFormDue] = useState('');
  const [formAssignees, setFormAssignees] = useState([]);
  const [assigneeSearch, setAssigneeSearch] = useState('');
  const [pendingDeleteTask, setPendingDeleteTask] = useState(null);
  const [deletingTask, setDeletingTask] = useState(false);

  const isGroup = conversation?.conversation_type === 'GROUP';

  const loadPermissions = useCallback(async () => {
    try {
      const res = await apiRequest('/communication/tasks/permissions');
      setCanManage(Boolean(res?.canManage));
      setManagedEmployees(res?.managedEmployees || []);
    } catch {
      setCanManage(false);
    }
  }, []);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    try {
      if (mode === 'conversation' && conversation?.id) {
        const res = await apiRequest(`/communication/tasks/conversation/${conversation.id}`);
        setCanManage(Boolean(res?.canManage));
        setMyTasks(res?.myTasks || []);
        setManagedTasks(res?.managedTasks || []);
        const list = tab === 'manage' && res?.canManage ? res.managedTasks || [] : res?.myTasks || [];
        setKpis({
          total: list.length,
          pending: list.filter((t) => t.assignment_status === 'Not Started').length,
          inProgress: list.filter((t) => t.assignment_status === 'In Progress').length,
          completed: list.filter((t) => t.assignment_status === 'Completed').length,
          overdue: list.filter((t) => t.is_overdue).length,
        });
      } else {
        const q = new URLSearchParams();
        if (statusFilter) q.set('status', statusFilter);
        if (dueFilter) q.set('due', dueFilter);
        const myRes = await apiRequest(`/communication/tasks/my?${q.toString()}`);
        setMyTasks(myRes?.tasks || []);
        if (tab === 'my') setKpis(myRes?.kpis || { total: 0, pending: 0, inProgress: 0, completed: 0, overdue: 0 });

        if (canManage) {
          const mq = new URLSearchParams();
          if (statusFilter) mq.set('status', statusFilter);
          if (empFilter) mq.set('employeeId', empFilter);
          const mRes = await apiRequest(`/communication/tasks/manage?${mq.toString()}`);
          setManagedTasks(mRes?.tasks || []);
          if (tab === 'manage') setKpis(mRes?.kpis || { total: 0, pending: 0, inProgress: 0, completed: 0, overdue: 0 });
        }
      }
    } catch (err) {
      showToast(err?.message || 'Failed to load tasks.', 'error');
    } finally {
      setLoading(false);
    }
  }, [mode, conversation?.id, statusFilter, dueFilter, empFilter, tab, canManage, showToast]);

  useEffect(() => {
    loadPermissions();
  }, [loadPermissions]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  useEffect(() => {
    const onTaskEvent = () => loadTasks();
    window.addEventListener('attendflow:comm-task', onTaskEvent);
    return () => window.removeEventListener('attendflow:comm-task', onTaskEvent);
  }, [loadTasks]);

  const openCreateModal = () => {
    setFormTitle('');
    setFormDesc('');
    setFormPriority('Medium');
    setFormStatus('Not Started');
    setFormStart('');
    setFormDue('');
    setEditingTaskId(null);
    setAssigneeSearch('');
    if (conversation && !isGroup && conversation.other_user_id) {
      setFormAssignees([Number(conversation.other_user_id)]);
    } else {
      setFormAssignees([]);
    }
    setCreateOpen(true);
  };

  const openEditModal = (t) => {
    setEditingTaskId(Number(t.task_id));
    setFormTitle(t.title || '');
    setFormDesc(t.description || '');
    setFormPriority(t.priority || 'Medium');
    setFormStatus(t.status || t.task_status || 'Not Started');
    setFormStart(t.start_date ? String(t.start_date).slice(0, 10) : '');
    setFormDue(t.due_date ? String(t.due_date).slice(0, 10) : '');
    setAssigneeSearch('');
    // Pre-fill all employees currently assigned to this same task_id
    const relatedIds = [...new Set(
      tasks
        .filter((row) => Number(row.task_id) === Number(t.task_id) && row.assignee_user_id)
        .map((row) => Number(row.assignee_user_id))
    )];
    if (relatedIds.length > 0) {
      setFormAssignees(relatedIds);
    } else if (t.assignee_user_id) {
      setFormAssignees([Number(t.assignee_user_id)]);
    } else {
      setFormAssignees([]);
    }
    setCreateOpen(true);
  };

  const handleToggleAssignee = (uid) => {
    const id = Number(uid);
    setFormAssignees((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleCreateTask = async (e) => {
    e.preventDefault();
    if (!formTitle.trim()) {
      showToast('Task title is required.', 'error');
      return;
    }
    if (!editingTaskId && !conversation?.id) {
      showToast('Open a Group or Private Chat to assign a task.', 'error');
      return;
    }
    if (formAssignees.length === 0) {
      showToast('Select at least one employee.', 'error');
      return;
    }
    setCreating(true);
    try {
      if (editingTaskId) {
        await apiRequest(`/communication/tasks/${editingTaskId}`, {
          method: 'PATCH',
          body: {
            title: formTitle.trim(),
            description: formDesc.trim(),
            priority: formPriority,
            status: formStatus,
            start_date: formStart || null,
            due_date: formDue || null,
            assignee_user_ids: formAssignees,
          },
        });
        showToast('Task updated successfully.', 'success');
        setCreateOpen(false);
        setEditingTaskId(null);
        loadTasks();
        return;
      }

      const fd = new FormData();
      fd.append('conversation_id', String(conversation.id));
      if (conversation.group_id) fd.append('group_id', String(conversation.group_id));
      fd.append('title', formTitle.trim());
      if (formDesc.trim()) fd.append('description', formDesc.trim());
      fd.append('priority', formPriority);
      fd.append('status', formStatus);
      if (formStart) fd.append('start_date', formStart);
      if (formDue) fd.append('due_date', formDue);
      fd.append('assignee_user_ids', JSON.stringify(formAssignees));

      const res = await fetch(`${getApiBase()}/communication/tasks`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${getToken()}` },
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Failed to create task.');

      showToast(`Task assigned to ${data.assignedCount} employee(s).`, 'success');
      setCreateOpen(false);
      setTab('manage');
      loadTasks();
    } catch (err) {
      showToast(err?.message || (editingTaskId ? 'Failed to update task.' : 'Failed to create task.'), 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleAcceptTask = async (assignmentId) => {
    try {
      await apiRequest(`/communication/tasks/assignments/${assignmentId}/accept`, {
        method: 'POST',
      });
      showToast('Task accepted.', 'success');
      loadTasks();
    } catch (err) {
      showToast(err?.message || 'Failed to accept task.', 'error');
    }
  };

  const handleDeleteTask = (taskId, title) => {
    setPendingDeleteTask({ taskId, title });
  };

  const confirmDeleteTask = async () => {
    if (!pendingDeleteTask || deletingTask) return;
    setDeletingTask(true);
    try {
      await apiRequest(`/communication/tasks/${pendingDeleteTask.taskId}`, {
        method: 'DELETE',
      });
      showToast('Task deleted successfully.', 'success');
      setPendingDeleteTask(null);
      loadTasks();
    } catch (err) {
      showToast(err?.message || 'Failed to delete task.', 'error');
    } finally {
      setDeletingTask(false);
    }
  };

  const handleStatusChange = async (assignmentId, nextStatus) => {
    try {
      await apiRequest(`/communication/tasks/assignments/${assignmentId}/status`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      showToast(`Status updated to ${nextStatus}.`, 'success');
      loadTasks();
    } catch (err) {
      showToast(err?.message || 'Failed to update status.', 'error');
    }
  };

  const handleAddComment = async (assignmentId) => {
    if (!commentText.trim()) return;
    setSubmittingComment(true);
    try {
      await apiRequest(`/communication/tasks/assignments/${assignmentId}/comments`, {
        method: 'POST',
        body: { comment_text: commentText.trim() },
      });
      setCommentText('');
      loadTasks();
    } catch (err) {
      showToast(err?.message || 'Failed to add comment.', 'error');
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleDownloadAttachment = async (att) => {
    try {
      const res = await fetch(`${getApiBase()}/communication/tasks/attachments/${att.id}/download`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (!res.ok) throw new Error('Unable to download file.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = att.original_filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      showToast(err?.message || 'Download failed.', 'error');
    }
  };

  // Candidate employees for assignment inside a group or private chat
  const assignableList = isGroup && groupMembers.length > 0
    ? managedEmployees.filter((m) => groupMembers.some((gm) => Number(gm.user_id || gm.id) === Number(m.id)))
    : managedEmployees;

  const activeList = (tab === 'manage' && canManage ? managedTasks : myTasks).filter((t) => {
    if (mode === 'conversation') {
      if (statusFilter && t.assignment_status !== statusFilter) return false;
      if (dueFilter === 'overdue' && !t.is_overdue) return false;
      if (empFilter && Number(t.assignee_user_id) !== Number(empFilter)) return false;
    }
    return true;
  });

  return (
    <div className="fixed inset-0 z-[10060] bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="w-full max-w-4xl max-h-[90vh] rounded-[20px] bg-white dark:bg-[#111C30] border border-[#E2E8F0] dark:border-[#26354F] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#E2E8F0] dark:border-[#26354F] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-[10px] bg-blue-50 dark:bg-blue-950/60 text-[#2563EB] flex items-center justify-center shrink-0">
              <ClipboardList className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                {mode === 'conversation'
                  ? `Tasks · ${conversation?.display_name || 'Conversation'}`
                  : 'Task Management'}
              </h2>
              <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                Private per-employee task tracking · Employees see only their own assigned tasks
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {canManage && conversation?.id && (
              <button
                type="button"
                onClick={openCreateModal}
                className="h-8.5 px-3 rounded-[9px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {isGroup ? 'Create Task' : 'Assign Task'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg hover:bg-[#F1F5F9] dark:hover:bg-[#1E2E4A] text-[#475569] dark:text-[#CBD5E1] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tabs + KPIs */}
        <div className="px-5 pt-3 pb-2.5 border-b border-[#E2E8F0] dark:border-[#26354F] bg-[#F8FAFC] dark:bg-[#0D1626] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-[10px] bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#26354F] p-0.5">
              <button
                type="button"
                onClick={() => setTab('my')}
                className={`px-3 py-1.5 rounded-[8px] text-xs font-semibold cursor-pointer transition-colors ${
                  tab === 'my'
                    ? 'bg-[#2563EB] text-white'
                    : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-[#F1F5F9] dark:hover:bg-[#1E2E4A]'
                }`}
              >
                My Tasks
              </button>
              {canManage && (
                <button
                  type="button"
                  onClick={() => setTab('manage')}
                  className={`px-3 py-1.5 rounded-[8px] text-xs font-semibold cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
                    tab === 'manage'
                      ? 'bg-[#2563EB] text-white'
                      : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-[#F1F5F9] dark:hover:bg-[#1E2E4A]'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  Manage Team Tasks
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="h-8 px-2.5 rounded-[8px] bg-white dark:bg-[#162238] border border-[#CBD5E1] dark:border-[#334155] text-xs text-[#0F172A] dark:text-[#F8FAFC]"
              >
                <option value="">All Statuses</option>
                {STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
              {tab === 'my' ? (
                <select
                  value={dueFilter}
                  onChange={(e) => setDueFilter(e.target.value)}
                  className="h-8 px-2.5 rounded-[8px] bg-white dark:bg-[#162238] border border-[#CBD5E1] dark:border-[#334155] text-xs text-[#0F172A] dark:text-[#F8FAFC]"
                >
                  <option value="">All Due Dates</option>
                  <option value="overdue">Overdue</option>
                  <option value="today">Due Today</option>
                  <option value="upcoming">Upcoming</option>
                </select>
              ) : (
                <select
                  value={empFilter}
                  onChange={(e) => setEmpFilter(e.target.value)}
                  className="h-8 px-2.5 rounded-[8px] bg-white dark:bg-[#162238] border border-[#CBD5E1] dark:border-[#334155] text-xs text-[#0F172A] dark:text-[#F8FAFC]"
                >
                  <option value="">All Employees</option>
                  {managedEmployees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.employee_name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {[
              { label: 'Total', val: kpis.total, cls: 'text-[#0F172A] dark:text-white' },
              { label: 'Pending', val: kpis.pending, cls: 'text-slate-600 dark:text-slate-300' },
              { label: 'In Progress', val: kpis.inProgress, cls: 'text-blue-600 dark:text-blue-400' },
              { label: 'Completed', val: kpis.completed, cls: 'text-emerald-600 dark:text-emerald-400' },
              { label: 'Overdue', val: kpis.overdue, cls: 'text-rose-600 dark:text-rose-400' },
            ].map((k) => (
              <div
                key={k.label}
                className="rounded-[10px] bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#26354F] px-3 py-2"
              >
                <div className="text-[10.5px] font-medium text-[#64748B] dark:text-[#94A3B8]">{k.label}</div>
                <div className={`text-base font-bold tabular-nums ${k.cls}`}>{k.val ?? 0}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Task List */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
          {loading ? (
            <div className="h-44 flex items-center justify-center gap-2 text-xs text-[#64748B]">
              <Loader2 className="w-5 h-5 animate-spin text-[#2563EB]" />
              Loading tasks...
            </div>
          ) : activeList.length === 0 ? (
            <div className="h-44 flex flex-col items-center justify-center gap-2 text-center">
              <CheckCircle2 className="w-8 h-8 text-slate-300 dark:text-slate-600" />
              <div className="text-xs font-semibold text-[#475569] dark:text-[#CBD5E1]">
                {tab === 'manage' ? 'No assigned tasks found.' : 'No tasks assigned to you yet.'}
              </div>
            </div>
          ) : (
            activeList.map((t) => {
              const showComments = openCommentsId === t.assignment_id;
              return (
                <div
                  key={t.assignment_id}
                  className="rounded-[14px] border border-[#E2E8F0] dark:border-[#26354F] bg-white dark:bg-[#162238] p-3.5 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                          {t.title}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${PRIORITY_STYLE[t.priority] || PRIORITY_STYLE.Medium}`}>
                          {t.priority}
                        </span>
                        {t.is_overdue && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-600 text-white inline-flex items-center gap-1">
                            <AlertTriangle className="w-2.5 h-2.5" />
                            Overdue
                          </span>
                        )}
                      </div>
                      {t.description && (
                        <p className="text-xs text-[#475569] dark:text-[#CBD5E1] mt-1 whitespace-pre-wrap">
                          {t.description}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-2 mt-2">
                        {tab !== 'manage' && t.assignment_status === 'Not Started' && (
                          <button
                            type="button"
                            onClick={() => handleAcceptTask(t.assignment_id)}
                            className="h-7 px-3 rounded-[8px] bg-cyan-600 hover:bg-cyan-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            Accept Task
                          </button>
                        )}
                        {Number(t.created_by) === Number(user?.id) && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditModal(t)}
                              className="h-7 px-2.5 rounded-[8px] bg-blue-50 dark:bg-blue-950/40 text-[#2563EB] dark:text-[#93C5FD] hover:bg-blue-100 text-[11px] font-semibold cursor-pointer"
                            >
                              Edit Task
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteTask(t.task_id, t.title)}
                              className="h-7 px-2.5 rounded-[8px] bg-rose-50 dark:bg-rose-950/40 text-rose-600 hover:bg-rose-100 text-[11px] font-semibold cursor-pointer"
                            >
                              Delete Task
                            </button>
                          </>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                        {tab === 'manage' && t.assignee_name && (
                          <span>
                            Assigned to: <strong className="text-[#0F172A] dark:text-white">{t.assignee_name}</strong>
                          </span>
                        )}
                        {tab === 'my' && t.created_by_name && (
                          <span>
                            From: <strong className="text-[#0F172A] dark:text-white">{t.created_by_name}</strong>
                          </span>
                        )}
                        {t.group_name && <span>Group: {t.group_name}</span>}
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {t.start_date ? `${fmtDate(t.start_date)} → ` : 'Due: '}
                          {fmtDate(t.due_date)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <select
                        value={t.assignment_status}
                        onChange={(e) => handleStatusChange(t.assignment_id, e.target.value)}
                        className={`h-8 px-2.5 rounded-[8px] border border-transparent text-[11px] font-bold cursor-pointer ${
                          STATUS_STYLE[t.assignment_status] || STATUS_STYLE['Not Started']
                        }`}
                      >
                        {STATUS_OPTIONS.map((st) => (
                          <option key={st} value={st} className="bg-white text-slate-900">
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Attachments & Comments bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F1F5F9] dark:border-[#1E2E4A]">
                    <div className="flex flex-wrap items-center gap-2">
                      {(t.attachments || []).map((att) => (
                        <button
                          key={att.id}
                          type="button"
                          onClick={() => handleDownloadAttachment(att)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[7px] bg-[#F1F5F9] dark:bg-[#1E2E4A] hover:bg-[#E2E8F0] dark:hover:bg-[#26354F] text-[11px] font-medium text-[#334155] dark:text-[#E2E8F0] cursor-pointer"
                        >
                          <Paperclip className="w-3 h-3" />
                          <span className="max-w-[160px] truncate">{att.original_filename}</span>
                          <Download className="w-3 h-3 opacity-70" />
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenCommentsId(showComments ? null : t.assignment_id);
                        setCommentText('');
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2563EB] hover:underline cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      Progress Notes ({(t.comments || []).length})
                    </button>
                  </div>

                  {showComments && (
                    <div className="rounded-[10px] bg-[#F8FAFC] dark:bg-[#0D1626] p-3 space-y-2">
                      {(t.comments || []).length === 0 ? (
                        <div className="text-[11px] text-[#64748B]">No progress notes yet.</div>
                      ) : (
                        <div className="space-y-1.5 max-h-40 overflow-y-auto">
                          {t.comments.map((c) => (
                            <div key={c.id} className="text-xs bg-white dark:bg-[#162238] rounded-[8px] px-2.5 py-1.5 border border-[#E2E8F0] dark:border-[#26354F]">
                              <div className="flex items-center justify-between text-[10px] text-[#64748B] mb-0.5">
                                <span className="font-semibold text-[#0F172A] dark:text-white">{c.user_name}</span>
                                <span>{new Date(c.created_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                              </div>
                              <div className="text-[#334155] dark:text-[#E2E8F0]">{c.comment_text}</div>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="flex items-center gap-2 pt-1">
                        <input
                          type="text"
                          value={commentText}
                          onChange={(e) => setCommentText(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && handleAddComment(t.assignment_id)}
                          placeholder="Add progress update..."
                          className="flex-1 h-8 px-2.5 rounded-[8px] bg-white dark:bg-[#162238] border border-[#CBD5E1] dark:border-[#334155] text-xs text-[#0F172A] dark:text-[#F8FAFC]"
                        />
                        <button
                          type="button"
                          disabled={submittingComment || !commentText.trim()}
                          onClick={() => handleAddComment(t.assignment_id)}
                          className="h-8 px-3 rounded-[8px] bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Send className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Create / Assign Task Sub-Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-[10075] bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateTask}
            className="w-full max-w-lg max-h-[88vh] rounded-[18px] bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#304363] shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-[#E2E8F0] dark:border-[#26354F] flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                {editingTaskId ? 'Edit Task' : isGroup ? 'Create Group Task (Private per Employee)' : 'Assign Task'}
              </h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[#F1F5F9] dark:hover:bg-[#1E2E4A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1">Title *</label>
                <input
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="Enter task title"
                  className="w-full h-9 px-3 rounded-[9px] bg-white dark:bg-[#0D1626] border border-[#CBD5E1] dark:border-[#334155] text-[#0F172A] dark:text-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1">Description</label>
                <textarea
                  rows={3}
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  placeholder="Optional instructions or deliverables..."
                  className="w-full p-2.5 rounded-[9px] bg-white dark:bg-[#0D1626] border border-[#CBD5E1] dark:border-[#334155] text-[#0F172A] dark:text-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1">
                  Assign Employees * ({formAssignees.length} selected)
                </label>
                <div className="relative mb-2">
                  <input
                    type="text"
                    value={assigneeSearch}
                    onChange={(e) => setAssigneeSearch(e.target.value)}
                    placeholder="Search employees by name or ID..."
                    className="w-full h-8 pl-3 pr-8 rounded-[8px] bg-white dark:bg-[#0D1626] border border-[#CBD5E1] dark:border-[#334155] text-xs text-[#0F172A] dark:text-[#F8FAFC]"
                  />
                  {assigneeSearch && (
                    <button
                      type="button"
                      onClick={() => setAssigneeSearch('')}
                      aria-label="Clear employee search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0F172A] dark:hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="max-h-32 overflow-y-auto rounded-[9px] border border-[#CBD5E1] dark:border-[#334155] p-2 space-y-1 bg-[#F8FAFC] dark:bg-[#0D1626]">
                  {(() => {
                    const q = assigneeSearch.trim().toLowerCase();
                    const list = q
                      ? assignableList.filter((emp) => {
                          const nm = String(emp.employee_name || '').toLowerCase();
                          const ps = String(emp.ps_number || '').toLowerCase();
                          const idStr = String(emp.id || '').toLowerCase();
                          return nm.includes(q) || ps.includes(q) || idStr.includes(q);
                        })
                      : assignableList;
                    if (list.length === 0) {
                      return (
                        <div className="text-[#64748B] px-1 py-1 text-center">
                          No employees found
                        </div>
                      );
                    }
                    return list.map((emp) => (
                      <label key={emp.id} className="flex items-center gap-2 px-1.5 py-1 rounded hover:bg-white dark:hover:bg-[#162238] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={formAssignees.includes(Number(emp.id))}
                          onChange={() => handleToggleAssignee(emp.id)}
                          className="accent-[#2563EB]"
                        />
                        <span className="font-medium text-[#0F172A] dark:text-[#F8FAFC]">{emp.employee_name}</span>
                        <span className="text-[10.5px] text-[#64748B]">{emp.ps_number}</span>
                      </label>
                    ));
                  })()}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1">Priority</label>
                  <select
                    value={formPriority}
                    onChange={(e) => setFormPriority(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-[9px] bg-white dark:bg-[#0D1626] border border-[#CBD5E1] dark:border-[#334155] text-[#0F172A] dark:text-[#F8FAFC]"
                  >
                    {PRIORITY_OPTIONS.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1">Status</label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-[9px] bg-white dark:bg-[#0D1626] border border-[#CBD5E1] dark:border-[#334155] text-[#0F172A] dark:text-[#F8FAFC]"
                  >
                    {STATUS_OPTIONS.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1">Start Date</label>
                  <input
                    type="date"
                    value={formStart}
                    onChange={(e) => setFormStart(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-[9px] bg-white dark:bg-[#0D1626] border border-[#CBD5E1] dark:border-[#334155] text-[#0F172A] dark:text-[#F8FAFC]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1">Due Date</label>
                  <input
                    type="date"
                    value={formDue}
                    onChange={(e) => setFormDue(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-[9px] bg-white dark:bg-[#0D1626] border border-[#CBD5E1] dark:border-[#334155] text-[#0F172A] dark:text-[#F8FAFC]"
                  />
                </div>
              </div>
            </div>
            <div className="px-5 py-3 border-t border-[#E2E8F0] dark:border-[#26354F] flex items-center justify-end gap-2 bg-[#F8FAFC] dark:bg-[#0D1626]">
              <button
                type="button"
                onClick={() => {
                  setCreateOpen(false);
                  setEditingTaskId(null);
                }}
                className="h-9 px-4 rounded-[9px] border border-[#CBD5E1] dark:border-[#334155] text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="h-9 px-4 rounded-[9px] bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {editingTaskId ? 'Save Changes' : 'Assign Task'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Task Confirmation Modal */}
      {pendingDeleteTask && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-task-title"
          className="fixed inset-0 z-[10090] bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-[18px] bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#304363] shadow-2xl p-6 space-y-4">
            <h3
              id="delete-task-title"
              className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]"
            >
              Delete Task?
            </h3>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
              Are you sure you want to delete this task? This action cannot be undone.
            </p>
            <div className="rounded-[10px] bg-slate-50 dark:bg-[#0D1626] border border-[#E2E8F0] dark:border-[#26354F] px-3 py-2 text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
              {pendingDeleteTask.title}
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deletingTask}
                onClick={() => setPendingDeleteTask(null)}
                className="h-9 px-4 rounded-[9px] border border-[#CBD5E1] dark:border-[#334155] text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] hover:bg-slate-50 dark:hover:bg-[#1E2E4A] cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingTask}
                onClick={confirmDeleteTask}
                className="h-9 px-4 rounded-[9px] bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {deletingTask && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Delete Task
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
