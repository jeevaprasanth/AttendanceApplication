import React, { useCallback, useEffect, useState } from 'react';
import { Check, X, FileText, RefreshCw, Eye } from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import StatusBadge from '../common/StatusBadge.jsx';
import PaginationBar from '../common/PaginationBar.jsx';
import EmptyState from '../common/EmptyState.jsx';
import CenteredModal from '../common/CenteredModal.jsx';

const PAGE_SIZE = 10;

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

export default function AdminRegularizationsPanel({ onReviewed }) {
  const { showToast } = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [remarksMap, setRemarksMap] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [page, setPage] = useState(1);
  const [selectedReq, setSelectedReq] = useState(null);

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/regularizations/admin');
      setItems(res.regularizations || []);
    } catch (err) {
      showToast(err.message || 'Unable to load Missed Report requests.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadItems();
    let timer = null;
    const onSync = (e) => {
      if (!['regularizations', 'dpr', 'attendance', 'reconnect'].includes(e.detail?.scope)) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(loadItems, 300);
    };
    window.addEventListener('attendflow:data-changed', onSync);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('attendflow:data-changed', onSync);
    };
  }, [loadItems]);

  useEffect(() => {
    const maxPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
    if (page > maxPages) setPage(maxPages);
  }, [items.length, page]);

  const handleReview = async (id, status) => {
    setBusyId(id);
    try {
      const res = await apiRequest(`/regularizations/${id}/review`, {
        method: 'PATCH',
        body: {
          status,
          manager_remarks: remarksMap[id] || '',
        },
      });
      showToast(res.message || `Request ${status.toLowerCase()}.`, 'success');
      if (selectedReq?.id === id) setSelectedReq(null);
      await loadItems();
      onReviewed?.();
    } catch (err) {
      showToast(err.message || 'Failed to review request.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const pagedItems = items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="app-card overflow-hidden min-w-0">
      <div className="px-4 py-3.5 sm:px-5 sm:py-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-[10px] bg-blue-50 border border-blue-200/70 text-[#2563EB] flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex items-center gap-2 flex-wrap">
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Missed Report Requests
            </h2>
            <span className="text-xs font-semibold text-[#64748B] bg-slate-100 px-2.5 py-0.5 rounded-full">
              {items.length}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={loadItems}
          className="btn-secondary text-xs px-3 py-1.5 inline-flex items-center gap-1.5 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {loading ? (
        <div className="p-8 text-center text-xs text-[#64748B]">Loading requests...</div>
      ) : pagedItems.length === 0 ? (
        <EmptyState
          plain
          compact
          message="No Records Found"
          subtext="No Missed Report requests from your assigned employees."
        />
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-label="Missed report requests"
          className="table-scroll-region"
        >
          <table className="saas-table min-w-[1200px] text-xs">
            <thead>
              <tr>
                <th className="text-left">PS Number</th>
                <th className="text-left">Employee Name</th>
                <th className="text-left">Department</th>
                <th className="text-left">Missed Reporting Date</th>
                <th className="text-left">Project</th>
                <th className="text-left">Assigned Task</th>
                <th className="text-left">Work Description</th>
                <th className="text-left">Submitted Time</th>
                <th className="text-center">Request Status</th>
                <th className="text-left">Actions</th>
              </tr>
            </thead>
            <tbody>
              {pagedItems.map((r) => (
                <tr key={r.id}>
                  <td className="font-bold text-[#2563EB] tabular-nums whitespace-nowrap">{r.ps_number || '-'}</td>
                  <td className="font-semibold text-[#0F172A] whitespace-nowrap">{r.employee_name || '-'}</td>
                  <td className="text-[#475569] dark:text-[#CBD5E1]">{r.department_name || '-'}</td>
                  <td className="tabular-nums text-[#0F172A] whitespace-nowrap">{r.attendance_date}</td>
                  <td className="text-[#475569] dark:text-[#CBD5E1]">{r.project_name || '-'}</td>
                  <td className="text-[#475569] dark:text-[#CBD5E1] max-w-[160px] truncate" title={r.task_titles}>
                    {r.task_titles || '-'}
                  </td>
                  <td className="text-[#334155] dark:text-[#E2E8F0] max-w-[220px] truncate" title={r.work_description}>
                    {r.work_description || '-'}
                  </td>
                  <td className="tabular-nums text-[#64748B] whitespace-nowrap">
                    {fmtDateTime(r.submitted_at)}
                  </td>
                  <td className="text-center whitespace-nowrap">
                    <StatusBadge status={r.status} />
                  </td>
                  <td>
                    <div className="flex flex-col gap-1.5 min-w-[190px]">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedReq(r)}
                          className="h-7 px-2 rounded-[8px] border border-[#CBD5E1] dark:border-[#304363] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-slate-50 dark:hover:bg-[#1E2E4A]"
                        >
                          <Eye className="w-3 h-3" />
                          View
                        </button>
                        {r.status === 'Pending' && (
                          <>
                            <button
                              type="button"
                              disabled={busyId === r.id}
                              onClick={() => handleReview(r.id, 'Approved')}
                              className="flex-1 h-7 px-2 rounded-[8px] bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <Check className="w-3 h-3" />
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={busyId === r.id}
                              onClick={() => handleReview(r.id, 'Rejected')}
                              className="flex-1 h-7 px-2 rounded-[8px] bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <X className="w-3 h-3" />
                              Reject
                            </button>
                          </>
                        )}
                      </div>
                      {r.status === 'Pending' && (
                        <input
                          type="text"
                          placeholder="Admin remarks..."
                          value={remarksMap[r.id] || ''}
                          onChange={(e) =>
                            setRemarksMap((m) => ({ ...m, [r.id]: e.target.value }))
                          }
                          className="h-7 px-2 rounded-[8px] border border-[#CBD5E1] dark:border-[#304363] bg-white dark:bg-[#111B30] text-[11px]"
                        />
                      )}
                    </div>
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
        totalItems={items.length}
        pageSize={PAGE_SIZE}
        onPageChange={setPage}
      />

      {/* Detail View Modal */}
      <CenteredModal
        open={Boolean(selectedReq)}
        onClose={() => setSelectedReq(null)}
        title="Missed Report Request Details"
        maxWidthClass="max-w-lg"
      >
        {selectedReq && (
          <div className="p-5 space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="app-subcard p-3">
                <div className="text-[#64748B]">Employee</div>
                <div className="font-bold text-[#0F172A] dark:text-white mt-0.5">
                  {selectedReq.employee_name} ({selectedReq.ps_number})
                </div>
              </div>
              <div className="app-subcard p-3">
                <div className="text-[#64748B]">Missed Reporting Date</div>
                <div className="font-bold text-[#0F172A] dark:text-white mt-0.5 tabular-nums">
                  {selectedReq.attendance_date}
                </div>
              </div>
              <div className="app-subcard p-3">
                <div className="text-[#64748B]">Project</div>
                <div className="font-semibold text-[#0F172A] dark:text-white mt-0.5">
                  {selectedReq.project_name || '-'}
                </div>
              </div>
              <div className="app-subcard p-3">
                <div className="text-[#64748B]">Submitted Time</div>
                <div className="font-semibold text-[#0F172A] dark:text-white mt-0.5 tabular-nums">
                  {fmtDateTime(selectedReq.submitted_at)}
                </div>
              </div>
            </div>
            <div className="app-subcard p-3">
              <div className="text-[#64748B]">Assigned Task</div>
              <div className="font-semibold text-[#0F172A] dark:text-white mt-0.5">
                {selectedReq.task_titles || '-'}
              </div>
            </div>
            <div className="app-subcard p-3">
              <div className="text-[#64748B]">Work Description</div>
              <div className="text-[#334155] dark:text-[#E2E8F0] whitespace-pre-wrap mt-1 leading-relaxed">
                {selectedReq.work_description || '-'}
              </div>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-[#E2E8F0] dark:border-[#304363]">
              <StatusBadge status={selectedReq.status} />
              <button
                type="button"
                onClick={() => setSelectedReq(null)}
                className="btn-secondary text-xs px-4 py-1.5"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </CenteredModal>
    </div>
  );
}
