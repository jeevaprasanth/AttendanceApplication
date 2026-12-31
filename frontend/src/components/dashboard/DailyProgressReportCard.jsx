import React, { useCallback, useEffect, useState } from 'react';
import {
  FileText,
  CheckCircle2,
  Clock,
  AlertCircle,
  CalendarDays,
  Send,
  Loader2,
  Briefcase,
  ClipboardCheck,
  Activity,
  ListChecks,
} from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';

const STATUS_BADGE = {
  SUBMITTED: {
    label: 'DPR Submitted · Present',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-700/50',
    icon: CheckCircle2,
  },
  PENDING: {
    label: 'Pending DPR',
    cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-700/50',
    icon: Clock,
  },
  ABSENT: {
    label: 'Absent (Cutoff Passed)',
    cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-700/50',
    icon: AlertCircle,
  },
  ON_LEAVE: {
    label: 'On Leave',
    cls: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-700/50',
    icon: CalendarDays,
  },
  HOLIDAY: {
    label: 'Holiday',
    cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-700/50',
    icon: CalendarDays,
  },
  WOFF: {
    label: 'WOFF',
    cls: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    icon: CalendarDays,
  },
};

const DEFAULT_PROJECT_STATUSES = ['Not Started', 'In Progress', 'Completed', 'On Hold'];
const TODAY_TASK_STATUSES = ['Not Started', 'Accepted', 'In Progress', 'On Hold', 'Completed'];

const PROJECT_STATUS_STYLES = {
  'Not Started': 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  'In Progress': 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-700/50',
  Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-700/50',
  'On Hold': 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-700/50',
};

function fmtTime(ts) {
  if (!ts) return '-';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function DailyProgressReportCard({ onSubmitted }) {
  const { showToast } = useToast();
  const { refreshUser } = useAuth();
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [dprState, setDprState] = useState(null);
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [projectStatus, setProjectStatus] = useState('');
  const [selectedActivityId, setSelectedActivityId] = useState('');
  const [todayTaskStatus, setTodayTaskStatus] = useState('');
  const [selectedTaskIds, setSelectedTaskIds] = useState([]);
  const [description, setDescription] = useState('');

  const loadToday = useCallback(async () => {
    try {
      const res = await apiRequest('/dpr/my-today');
      setDprState(res);
    } catch (err) {
      showToast(err?.message || 'Failed to load DPR details.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadToday();
    let timer = null;
    const onSync = (e) => {
      const scope = e.detail?.scope;
      if (!['dpr', 'attendance', 'projects', 'users', 'reconnect'].includes(scope)) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(loadToday, 350);
    };
    window.addEventListener('attendflow:data-changed', onSync);
    window.addEventListener('attendflow:comm-task', loadToday);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('attendflow:data-changed', onSync);
      window.removeEventListener('attendflow:comm-task', loadToday);
    };
  }, [loadToday]);

  const toggleTask = (taskId) => {
    const id = Number(taskId);
    setSelectedTaskIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const allProjects = Array.isArray(dprState?.assigned_projects) ? dprState.assigned_projects : [];
    const text = description.trim();
    if (allProjects.length > 0 && !selectedProjectId) {
      showToast('Please select a project from the dropdown.', 'error');
      return;
    }
    if (!projectStatus) {
      showToast('Please select a project status.', 'error');
      return;
    }
    if (text.length < 5) {
      showToast('Please enter a meaningful daily work description (at least 5 characters).', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest('/dpr', {
        method: 'POST',
        body: {
          work_description: text,
          task_ids: selectedTaskIds,
          project_id: selectedProjectId ? Number(selectedProjectId) : null,
          activity_id: selectedActivityId ? Number(selectedActivityId) : null,
          project_status: projectStatus,
          today_task_status: todayTaskStatus || null,
        },
      });
      showToast(res?.message || 'DPR Submitted Successfully', 'success');
      setDescription('');
      setSelectedTaskIds([]);
      setSelectedProjectId('');
      setProjectStatus('');
      setSelectedActivityId('');
      setTodayTaskStatus('');
      await loadToday();
      await refreshUser?.().catch(() => {});
      onSubmitted?.();
    } catch (err) {
      showToast(err?.message || 'Failed to submit DPR.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading || !dprState) {
    return (
      <div className="app-card p-6 flex items-center justify-center gap-2 text-xs text-[#64748B]">
        <Loader2 className="w-4 h-4 animate-spin text-[#2563EB]" />
        Loading Daily Progress Report...
      </div>
    );
  }

  const badge = STATUS_BADGE[dprState.status] || STATUS_BADGE.PENDING;
  const BadgeIcon = badge.icon;
  const todayDpr = dprState.today_dpr;
  const assignedTasks = dprState.assigned_tasks || [];
  const allProjects = Array.isArray(dprState.assigned_projects) ? dprState.assigned_projects : [];
  const activities = Array.isArray(dprState.activities) ? dprState.activities : [];
  const statusOptions = Array.isArray(dprState.project_status_options) && dprState.project_status_options.length
    ? dprState.project_status_options
    : DEFAULT_PROJECT_STATUSES;
  const canSubmit = !todayDpr && dprState.status !== 'ON_LEAVE';

  const currentProjectDisplay = todayDpr?.project_name
    ? `${todayDpr.project_name}${todayDpr.project_code ? ` (${todayDpr.project_code})` : ''}`
    : dprState.current_working_project_name && dprState.current_working_project_name !== 'No Project Assigned'
      ? `${dprState.current_working_project_name}${dprState.current_working_project_code ? ` (${dprState.current_working_project_code})` : ''}`
      : 'No Project Assigned';

  return (
    <div className="app-card p-5 sm:p-6 space-y-5 min-w-0 w-full">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-[12px] bg-blue-50 dark:bg-blue-950/50 border border-blue-200/70 dark:border-blue-800/40 text-[#2563EB] flex items-center justify-center shrink-0">
            <FileText className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-[#0F172A] dark:text-[#F8FAFC]">
              Daily Progress Report (DPR)
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>Date: <strong className="text-[#0F172A] dark:text-white">{dprState.report_date}</strong></span>
              <span>Cutoff: <strong className="text-[#0F172A] dark:text-white">{String(dprState.cutoff_time || '21:00:00').slice(0, 5)}</strong> ({dprState.timezone})</span>
              {dprState.status_reason && <span>· {dprState.status_reason}</span>}
            </p>
          </div>
        </div>
        <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-semibold shrink-0 ${badge.cls}`}>
          <BadgeIcon className="w-3.5 h-3.5" />
          {badge.label}
        </span>
      </div>

      {/* Employee & Current Working Project Summary Strip (full width, balanced 3 columns) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 w-full text-xs">
        <div className="app-subcard px-4 py-3">
          <div className="text-[11px] text-[#64748B]">Employee</div>
          <div className="font-bold text-[#0F172A] dark:text-white mt-0.5 truncate">
            {dprState.employee?.employee_name} ({dprState.employee?.ps_number})
          </div>
        </div>
        <div className="app-subcard px-4 py-3">
          <div className="text-[11px] text-[#64748B] inline-flex items-center gap-1">
            <Briefcase className="w-3 h-3" /> Current Working Project
          </div>
          <div className="font-bold text-[#0F172A] dark:text-white mt-0.5 truncate" title={currentProjectDisplay}>
            {currentProjectDisplay}
          </div>
        </div>
        <div className="app-subcard px-4 py-3">
          <div className="text-[11px] text-[#64748B] inline-flex items-center gap-1">
            <Clock className="w-3 h-3" /> Submission Time
          </div>
          <div className="font-bold text-[#0F172A] dark:text-white mt-0.5 tabular-nums">
            {todayDpr ? fmtTime(todayDpr.submitted_at) : '-'}
          </div>
        </div>
      </div>

      {/* Already Submitted Summary OR Full-Width Form */}
      {todayDpr ? (
        <div className="rounded-[14px] border border-emerald-200 dark:border-emerald-800/50 bg-emerald-50/50 dark:bg-emerald-950/25 p-4 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4" />
              DPR Submitted Successfully — Marked Present
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {todayDpr.activity_name && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-blue-200 dark:border-blue-700/50 bg-white dark:bg-[#162238] text-[11px] font-semibold text-[#2563EB] dark:text-[#93C5FD]">
                  <ListChecks className="w-3 h-3" />
                  {todayDpr.activity_name}
                </span>
              )}
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${
                  PROJECT_STATUS_STYLES[todayDpr.project_status] || PROJECT_STATUS_STYLES['In Progress']
                }`}
              >
                <Activity className="w-3 h-3" />
                {todayDpr.project_status || 'In Progress'}
              </span>
            </div>
          </div>
          {todayDpr.tasks?.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {todayDpr.tasks.map((t) => (
                <span key={t.task_id} className="px-2 py-0.5 rounded-md bg-white dark:bg-[#162238] border border-emerald-200 dark:border-emerald-800/50 font-semibold text-[#0F172A] dark:text-white">
                  {t.title}
                </span>
              ))}
            </div>
          )}
          <div className="text-[#334155] dark:text-[#E2E8F0] whitespace-pre-wrap leading-relaxed bg-white dark:bg-[#162238] rounded-[10px] p-3 border border-emerald-100 dark:border-emerald-900/40">
            {todayDpr.work_description}
          </div>
        </div>
      ) : canSubmit ? (
        <form onSubmit={handleSubmit} className="space-y-4 w-full">
          {/* Balanced 4-Column Row: Project | Project Status | Activity | Today's Task Status */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 w-full">
            <div className="space-y-1.5">
              <label htmlFor="dpr-project" className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-1.5">
                <Briefcase className="w-3.5 h-3.5 text-[#2563EB]" />
                Project *
              </label>
              {allProjects.length === 0 ? (
                <div className="saas-input h-10 flex items-center text-xs text-[#64748B] bg-slate-50 dark:bg-[#0F172A]/40">
                  No Active Projects
                </div>
              ) : (
                <select
                  id="dpr-project"
                  value={selectedProjectId}
                  onChange={(e) => setSelectedProjectId(e.target.value)}
                  required
                  className="saas-input w-full h-10 text-xs font-medium"
                >
                  <option value="">-- Select Project --</option>
                  {allProjects.map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      {p.project_code ? `${p.project_code} — ` : ''}
                      {p.project_name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="dpr-project-status" className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-[#2563EB]" />
                Project Status *
              </label>
              <select
                id="dpr-project-status"
                value={projectStatus}
                onChange={(e) => setProjectStatus(e.target.value)}
                required
                className="saas-input w-full h-10 text-xs font-medium"
              >
                <option value="">-- Select Project Status --</option>
                {statusOptions.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="dpr-activity" className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-1.5">
                <ListChecks className="w-3.5 h-3.5 text-[#2563EB]" />
                Activity
              </label>
              <select
                id="dpr-activity"
                value={selectedActivityId}
                onChange={(e) => setSelectedActivityId(e.target.value)}
                className="saas-input w-full h-10 text-xs font-medium"
              >
                <option value="">-- Select Activity --</option>
                {activities.map((a) => (
                  <option key={a.id} value={String(a.id)}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="dpr-today-task-status" className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-1.5">
                <ClipboardCheck className="w-3.5 h-3.5 text-[#2563EB]" />
                Today&apos;s Task Status
              </label>
              <select
                id="dpr-today-task-status"
                value={todayTaskStatus}
                onChange={(e) => setTodayTaskStatus(e.target.value)}
                className="saas-input w-full h-10 text-xs font-medium"
              >
                <option value="">-- Select Task Status --</option>
                {TODAY_TASK_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Assigned Tasks Multi-Select (full width) */}
          <div className="space-y-2 w-full">
            <label className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-1.5">
              <ClipboardCheck className="w-3.5 h-3.5 text-[#2563EB]" />
              Select Assigned Task(s) ({selectedTaskIds.length} selected)
            </label>
            {assignedTasks.length === 0 ? (
              <div className="text-xs text-[#64748B] bg-[#F8FAFC] dark:bg-[#0F172A]/40 border border-dashed border-[#CBD5E1] dark:border-[#304363] rounded-[10px] px-3.5 py-2.5">
                No active assigned tasks yet — you can still submit your daily work description.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-40 overflow-y-auto">
                {assignedTasks.map((t) => {
                  const checked = selectedTaskIds.includes(Number(t.task_id));
                  return (
                    <label
                      key={t.task_id}
                      className={`flex items-start gap-2.5 p-2.5 rounded-[10px] border text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'border-[#2563EB] bg-blue-50/70 dark:bg-blue-950/40'
                          : 'border-[#E2E8F0] dark:border-[#304363] bg-white dark:bg-[#162238] hover:border-[#94A3B8]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleTask(t.task_id)}
                        className="mt-0.5 accent-[#2563EB]"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                          {t.title}
                        </div>
                        <div className="text-[10.5px] text-[#64748B] mt-0.5">
                          {t.due_date ? `Due: ${String(t.due_date).slice(0, 10)}` : 'No deadline'}
                          {t.group_name ? ` · ${t.group_name}` : ''}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {/* Daily Work Description (full width) */}
          <div className="space-y-1.5 w-full">
            <label htmlFor="dpr-description" className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
              Daily Work Description *
            </label>
            <textarea
              id="dpr-description"
              rows={3}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Enter work completed today..."
              className="saas-input w-full py-2.5 text-xs leading-relaxed"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-[11px] text-[#64748B]">
              Submitting your DPR marks attendance as <strong>Present</strong> and updates your <strong>Current Working Project</strong>.
            </p>
            <button
              type="submit"
              disabled={submitting || description.trim().length < 5 || !projectStatus || (allProjects.length > 0 && !selectedProjectId)}
              className="btn-primary text-xs px-6 inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              <span>{submitting ? 'Submitting...' : 'Submit DPR'}</span>
            </button>
          </div>
        </form>
      ) : (
        <div className="p-4 rounded-[12px] bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 text-xs text-blue-700 dark:text-blue-300 font-medium">
          You have an Approved Leave recorded for today. DPR submission is not required.
        </div>
      )}
    </div>
  );
}
