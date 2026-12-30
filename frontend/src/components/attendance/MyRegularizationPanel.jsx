import React, { useCallback, useEffect, useState } from 'react';
import { Send, FileText, CalendarCheck2, AlertCircle } from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import StatusBadge from '../common/StatusBadge.jsx';
import PaginationBar from '../common/PaginationBar.jsx';
import EmptyState from '../common/EmptyState.jsx';

const PAGE_SIZE = 10;

function getTodayLocal() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

function fmtDateTime(ts) {
  if (!ts) return '-';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts);
  return d.toLocaleString([], {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function MyRegularizationPanel({ onSubmitted }) {
  const { showToast } = useToast();
  const maxDate = getTodayLocal();

  const [date, setDate] = useState('');
  const [dateCheck, setDateCheck] = useState(null);
  const [projectId, setProjectId] = useState('');
  const [selectedTaskId, setSelectedTaskId] = useState('');
  const [workDescription, setWorkDescription] = useState('');
  const [projects, setProjects] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [page, setPage] = useState(1);

  const loadOptions = useCallback(async () => {
    try {
      const res = await apiRequest('/regularizations/options');
      setProjects(res?.projects || []);
      setTasks(res?.tasks || []);
    } catch {
      setProjects([]);
      setTasks([]);
    }
  }, []);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const res = await apiRequest('/regularizations/my');
      setHistory(res.regularizations || []);
    } catch {
      setHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  const checkDateEligibility = useCallback(async (targetDate) => {
    if (!targetDate) {
      setDateCheck(null);
      return;
    }
    setLookupBusy(true);
    try {
      const res = await apiRequest(
        `/regularizations/lookup-date?date=${encodeURIComponent(targetDate)}`
      );
      setDateCheck(res);
    } catch (err) {
      setDateCheck({ eligible: false, reason: err?.message || 'Unable to verify date eligibility.' });
    } finally {
      setLookupBusy(false);
    }
  }, []);

  useEffect(() => {
    loadOptions();
    loadHistory();
    let timer = null;
    const onSync = (e) => {
      if (!['regularizations', 'dpr', 'attendance', 'projects', 'reconnect'].includes(e.detail?.scope)) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        loadHistory();
        loadOptions();
      }, 300);
    };
    window.addEventListener('attendflow:data-changed', onSync);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('attendflow:data-changed', onSync);
    };
  }, [loadHistory, loadOptions]);

  useEffect(() => {
    const maxPages = Math.max(1, Math.ceil(history.length / PAGE_SIZE));
    if (page > maxPages) setPage(maxPages);
  }, [history.length, page]);

  const totalPages = Math.max(1, Math.ceil(history.length / PAGE_SIZE));
  const pagedHistory = history.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!date) {
      showToast('Please select a missed reporting date.', 'error');
      return;
    }
    if (date > maxDate) {
      showToast('Future dates are not allowed.', 'error');
      return;
    }
    if (dateCheck && !dateCheck.eligible) {
      showToast(dateCheck.reason || 'Selected date is not eligible for Missed Report.', 'error');
      return;
    }
    if (projects.length > 0 && !projectId) {
      showToast('Please select the project worked on.', 'error');
      return;
    }
    if (workDescription.trim().length < 5) {
      showToast('Please enter a meaningful work description (at least 5 characters).', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest('/regularizations', {
        method: 'POST',
        body: {
          regularization_type: 'Missed Report',
          attendance_date: date,
          project_id: projectId ? Number(projectId) : null,
          task_ids: selectedTaskId ? [Number(selectedTaskId)] : [],
          work_description: workDescription.trim(),
        },
      });
      showToast(res.message || 'Missed Report request submitted.', 'success');
      setDate('');
      setDateCheck(null);
      setProjectId('');
      setSelectedTaskId('');
      setWorkDescription('');
      setPage(1);
      await loadHistory();
      onSubmitted?.();
    } catch (err) {
      showToast(err.message || 'Failed to submit Missed Report request.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Section 1: Missed Report Regularization Request Form */}
      <div className="app-card overflow-hidden min-w-0">
        <div className="px-4 py-3.5 sm:px-5 sm:py-4 border-b border-[#E2E8F0] flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-[10px] bg-blue-50 border border-blue-200/70 text-[#2563EB] flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Missed Report Regularization Request
            </h2>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                Request Type
              </label>
              <input
                type="text"
                readOnly
                value="Missed Report"
                className="saas-input bg-slate-50 dark:bg-[#0F172A]/40 font-semibold"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                Missed Reporting Date *
              </label>
              <input
                type="date"
                max={maxDate}
                required
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  checkDateEligibility(e.target.value);
                }}
                className="saas-input"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                Project *
              </label>
              <select
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                required={projects.length > 0}
                className="saas-input"
              >
                <option value="">-- Select Project --</option>
                {projects.map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.project_name}
                    {p.project_code ? ` (${p.project_code})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                Assigned Task
              </label>
              <select
                value={selectedTaskId}
                onChange={(e) => setSelectedTaskId(e.target.value)}
                className="saas-input"
              >
                <option value="">-- Select Assigned Task --</option>
                {tasks.map((t) => (
                  <option key={t.task_id} value={String(t.task_id)}>
                    {t.title}
                    {t.group_name ? ` (${t.group_name})` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {dateCheck && !dateCheck.eligible && (
            <div className="flex items-center gap-2 rounded-[10px] border border-amber-200 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-700/50 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300 font-medium">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{dateCheck.reason}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
              Work Description *
            </label>
            <textarea
              rows={3}
              required
              value={workDescription}
              onChange={(e) => setWorkDescription(e.target.value)}
              placeholder="Explain the work completed on the missed reporting date..."
              className="saas-input min-h-[88px] py-2"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <p className="text-[11px] text-[#64748B]">
              Actual submission time is recorded automatically when you submit this request.
            </p>
            <button
              type="submit"
              disabled={submitting || lookupBusy || (dateCheck && !dateCheck.eligible)}
              className="btn-primary text-xs px-5 py-2.5 inline-flex items-center gap-2 disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {submitting ? 'Submitting...' : 'Submit Missed Report'}
            </button>
          </div>
        </form>
      </div>

      {/* Section 2: My Regularization History */}
      <div className="app-card overflow-hidden min-w-0">
        <div className="px-4 py-3.5 sm:px-5 sm:py-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-[10px] bg-blue-50 border border-blue-200/70 text-[#2563EB] flex items-center justify-center shrink-0">
              <CalendarCheck2 className="w-4 h-4" />
            </div>
            <span className="text-sm font-semibold text-[#0F172A]">
              My Regularization History
            </span>
            <span className="text-xs font-semibold text-[#64748B] bg-slate-100 px-2.5 py-0.5 rounded-full">
              {history.length}
            </span>
          </div>
        </div>

        {historyLoading ? (
          <div className="p-8 text-center text-xs text-[#64748B]">Loading requests...</div>
        ) : pagedHistory.length === 0 ? (
          <EmptyState
            plain
            compact
            message="No Records Found"
            subtext="No Missed Report requests submitted yet."
          />
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-label="My regularization history"
            className="table-scroll-region"
          >
            <table className="saas-table min-w-[920px] text-xs">
              <thead>
                <tr>
                  <th className="text-left">Missed Reporting Date</th>
                  <th className="text-left">Project</th>
                  <th className="text-left">Assigned Task</th>
                  <th className="text-left">Work Description</th>
                  <th className="text-left">Submitted Time</th>
                  <th className="text-center">Request Status</th>
                  <th className="text-right">Attendance Status</th>
                </tr>
              </thead>
              <tbody>
                {pagedHistory.map((r) => (
                  <tr key={r.id}>
                    <td className="font-semibold text-[#0F172A] tabular-nums whitespace-nowrap">
                      {r.attendance_date}
                    </td>
                    <td className="text-[#334155] dark:text-[#CBD5E1]">
                      {r.project_name || '-'}
                    </td>
                    <td className="text-[#334155] dark:text-[#CBD5E1] max-w-[160px] truncate" title={r.task_titles}>
                      {r.task_titles || '-'}
                    </td>
                    <td className="text-[#334155] dark:text-[#E2E8F0] max-w-[260px] whitespace-pre-wrap">
                      {r.work_description || '-'}
                    </td>
                    <td className="tabular-nums text-[#64748B] whitespace-nowrap">
                      {fmtDateTime(r.submitted_at)}
                    </td>
                    <td className="text-center whitespace-nowrap">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="text-right whitespace-nowrap">
                      <StatusBadge status={r.attendance_status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <PaginationBar
          page={page}
          totalPages={totalPages}
          totalItems={history.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
        />
      </div>
    </div>
  );
}
