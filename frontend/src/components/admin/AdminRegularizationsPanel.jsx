import React, { useCallback, useEffect, useState } from 'react';
import { Check, X, Clock, RefreshCw } from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { formatHoursMinutes } from '../../utils/formatDuration.js';
import StatusBadge from '../common/StatusBadge.jsx';
import PaginationBar from '../common/PaginationBar.jsx';
import EmptyState from '../common/EmptyState.jsx';

const PAGE_SIZE = 10;

export default function AdminRegularizationsPanel({ onReviewed }) {
  const { showToast } = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [remarksMap, setRemarksMap] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [page, setPage] = useState(1);

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/regularizations/admin');
      setItems(res.regularizations || []);
    } catch (err) {
      showToast(err.message || 'Unable to load regularization requests.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadItems();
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
            <Clock className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Missed Punch Requests
              </h2>
              <span className="text-xs font-semibold text-[#64748B] bg-slate-100 px-2.5 py-0.5 rounded-full">
                {items.length}
              </span>
            </div>
            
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
          subtext="No regularization requests from your assigned employees."
        />
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-label="Missed punch requests"
          className="table-scroll-region"
        >
          <table className="saas-table min-w-[920px]">
            <thead>
              <tr>
                <th>Employee</th>
                <th>Attendance Date</th>
                <th>Existing Punch</th>
                <th>Requested Punch</th>
                <th className="text-center">Working Hours</th>
                <th>Employee Remarks</th>
                <th className="text-center">Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {pagedItems.map((r) => (
                <tr key={r.id}>
                  <td>
                    <div className="font-semibold text-xs text-[#0F172A]">
                      {r.employee_name}
                    </div>
                    <div className="text-[11px] text-[#64748B]">{r.ps_number}</div>
                  </td>
                  <td className="tabular-nums text-xs text-[#0F172A] whitespace-nowrap">
                    {r.attendance_date}
                  </td>
                  <td className="tabular-nums text-[11px] text-[#64748B] whitespace-nowrap">
                    In: {r.original_punch_in?.slice(0, 5) || '—'} · Out:{' '}
                    {r.original_punch_out?.slice(0, 5) || '—'}
                  </td>
                  <td className="tabular-nums text-[11px] font-semibold text-[#0F172A] whitespace-nowrap">
                    In: {r.requested_punch_in?.slice(0, 5) || '—'} · Out:{' '}
                    {r.requested_punch_out?.slice(0, 5) || '—'}
                  </td>
                  <td className="text-center tabular-nums font-semibold text-xs text-[#0F172A]">
                    {formatHoursMinutes(r.total_working_hours)}
                  </td>
                  <td className="text-xs text-[#64748B] max-w-[180px] truncate" title={r.remarks}>
                    {r.remarks}
                  </td>
                  <td className="text-center">
                    <StatusBadge status={r.status} />
                  </td>
                  <td>
                    {r.status === 'Pending' ? (
                      <div className="flex flex-col gap-1.5 min-w-[168px]">
                        <input
                          type="text"
                          placeholder="Manager remarks..."
                          value={remarksMap[r.id] || ''}
                          onChange={(e) =>
                            setRemarksMap((m) => ({ ...m, [r.id]: e.target.value }))
                          }
                          className="h-7 px-2 rounded-[8px] border border-[#CBD5E1] dark:border-[#304363] bg-white dark:bg-[#111B30] text-[11px]"
                        />
                        <div className="flex gap-1.5">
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
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs text-[#64748B]">{r.manager_remarks || '—'}</span>
                    )}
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
    </div>
  );
}
