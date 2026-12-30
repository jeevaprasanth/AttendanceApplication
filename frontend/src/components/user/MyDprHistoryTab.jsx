import React, { useCallback, useEffect, useState } from 'react';
import { FileText, Loader2, RefreshCw } from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import StatusBadge from '../common/StatusBadge.jsx';
import EmptyState from '../common/EmptyState.jsx';

function fmtTime(ts) {
  if (!ts) return '-';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function MyDprHistoryTab() {
  const { showToast } = useToast();
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [reports, setReports] = useState([]);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const qs = month ? `?month=${encodeURIComponent(month)}` : '';
      const res = await apiRequest(`/dpr/my-history${qs}`);
      setReports(res?.reports || []);
    } catch (err) {
      showToast(err?.message || 'Failed to load DPR history.', 'error');
    } finally {
      setLoading(false);
    }
  }, [month, showToast]);

  useEffect(() => {
    loadHistory();
    let timer = null;
    const onSync = (e) => {
      if (!['dpr', 'attendance', 'leaves', 'reconnect'].includes(e.detail?.scope)) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(loadHistory, 350);
    };
    window.addEventListener('attendflow:data-changed', onSync);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('attendflow:data-changed', onSync);
    };
  }, [loadHistory]);

  const filtered = reports.filter((r) => statusFilter === 'ALL' || r.attendance_status === statusFilter);

  return (
    <div className="space-y-4">
      <div className="app-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            aria-label="Filter DPR history by month"
            className="saas-input h-9 text-xs w-44"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter DPR history by status"
            className="saas-input h-9 text-xs w-44"
          >
            <option value="ALL">All Statuses</option>
            <option value="Present">Present</option>
            <option value="Pending">Pending</option>
            <option value="Absent">Absent</option>
            <option value="On Leave">On Leave</option>
            <option value="Holiday">Holiday</option>
            <option value="WOFF">WOFF</option>
          </select>
        </div>
        <button type="button" onClick={loadHistory} className="btn-secondary h-8 px-3 text-xs inline-flex items-center gap-1.5">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <div className="app-card overflow-hidden">
        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs text-[#64748B]">
            <Loader2 className="w-4 h-4 animate-spin text-[#2563EB]" />
            Loading MY DPR HISTORY...
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-8">
            <EmptyState message="No DPR Records" subtext="Your Daily Progress Report history will appear here." />
          </div>
        ) : (
          <div className="table-scroll-region max-h-[600px]">
            <table className="saas-table min-w-[920px] text-xs">
              <thead>
                <tr>
                  <th className="text-left">Date</th>
                  <th className="text-left">Project</th>
                  <th className="text-left">Assigned Task</th>
                  <th className="text-left">Work Description</th>
                  <th className="text-left">Project Status</th>
                  <th className="text-left">Submitted Time</th>
                  <th className="text-right">Attendance Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#24344F]">
                {filtered.map((r) => (
                  <tr key={r.id}>
                    <td className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] tabular-nums whitespace-nowrap">{r.report_date}</td>
                    <td className="text-[#475569] dark:text-[#CBD5E1]">{r.project_name || '-'}</td>
                    <td className="max-w-[200px]">
                      {r.tasks?.length ? (
                        <div className="flex flex-wrap gap-1">
                          {r.tasks.map((t) => (
                            <span
                              key={t.task_id}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/50 text-[#2563EB] dark:text-[#93C5FD] text-[10px] font-semibold"
                            >
                              <FileText className="w-2.5 h-2.5" />
                              {t.title}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-[#94A3B8]">-</span>
                      )}
                    </td>
                    <td className="max-w-[300px] whitespace-pre-wrap text-[#334155] dark:text-[#E2E8F0]">
                      {r.work_description || '-'}
                    </td>
                    <td className="font-medium text-[#475569] dark:text-[#CBD5E1] whitespace-nowrap">
                      {r.project_status || '-'}
                    </td>
                    <td className="tabular-nums text-[#64748B] whitespace-nowrap">{fmtTime(r.submitted_at)}</td>
                    <td className="text-right whitespace-nowrap">
                      <StatusBadge status={r.attendance_status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
