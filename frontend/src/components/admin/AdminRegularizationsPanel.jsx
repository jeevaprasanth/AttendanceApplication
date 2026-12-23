import React, { useCallback, useEffect, useState } from 'react';
import { Check, X, Clock, RefreshCw } from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { formatHoursMinutes } from '../../utils/formatDuration.js';

export default function AdminRegularizationsPanel({ onReviewed }) {
  const { showToast } = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [remarksMap, setRemarksMap] = useState({});
  const [busyId, setBusyId] = useState(null);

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

  return (
    <div className="saas-card overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100 dark:border-[#24344F] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-[10px] bg-[#EFF6FF] dark:bg-[#1E3A8A]/35 text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center">
            <Clock className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
              Missed Punch Regularization Requests (My Team)
            </h2>
            <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
              Only requests from employees assigned to you are shown here.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={loadItems}
          className="btn-secondary text-xs px-3 py-1.5 inline-flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {loading ? (
        <div className="p-6 text-center text-xs text-[#64748B]">Loading requests...</div>
      ) : items.length === 0 ? (
        <div className="p-6 text-center text-xs text-[#64748B]">
          No regularization requests from your assigned employees.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full saas-table">
            <thead>
              <tr>
                <th>Employee</th>
                <th>Date</th>
                <th>Existing</th>
                <th>Requested</th>
                <th className="text-center">Hours</th>
                <th>Employee Remarks</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#24344F]">
              {items.map((r) => (
                <tr key={r.id}>
                  <td>
                    <div className="font-semibold text-xs text-[#0F172A] dark:text-[#F8FAFC]">
                      {r.employee_name}
                    </div>
                    <div className="text-[11px] text-[#64748B]">{r.ps_number}</div>
                  </td>
                  <td className="tabular-nums text-xs whitespace-nowrap">{r.attendance_date}</td>
                  <td className="tabular-nums text-[11px] text-[#64748B]">
                    In: {r.original_punch_in?.slice(0, 5) || '—'} · Out:{' '}
                    {r.original_punch_out?.slice(0, 5) || '—'}
                  </td>
                  <td className="tabular-nums text-[11px] font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                    In: {r.requested_punch_in?.slice(0, 5) || '—'} · Out:{' '}
                    {r.requested_punch_out?.slice(0, 5) || '—'}
                  </td>
                  <td className="text-center tabular-nums font-semibold text-xs">
                    {formatHoursMinutes(r.total_working_hours)}
                  </td>
                  <td className="text-xs max-w-[180px] truncate" title={r.remarks}>
                    {r.remarks}
                  </td>
                  <td>
                    <span
                      className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                        r.status === 'Approved'
                          ? 'bg-emerald-100 text-emerald-700'
                          : r.status === 'Rejected'
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-amber-100 text-amber-700'
                      }`}
                    >
                      {r.status}
                    </span>
                  </td>
                  <td>
                    {r.status === 'Pending' ? (
                      <div className="flex flex-col gap-1.5 min-w-[160px]">
                        <input
                          type="text"
                          placeholder="Manager remarks..."
                          value={remarksMap[r.id] || ''}
                          onChange={(e) =>
                            setRemarksMap((m) => ({ ...m, [r.id]: e.target.value }))
                          }
                          className="h-7 px-2 rounded border border-[#CBD5E1] dark:border-[#304363] bg-white dark:bg-[#111B30] text-[11px]"
                        />
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === r.id}
                            onClick={() => handleReview(r.id, 'Approved')}
                            className="flex-1 h-7 px-2 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <Check className="w-3 h-3" />
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={busyId === r.id}
                            onClick={() => handleReview(r.id, 'Rejected')}
                            className="flex-1 h-7 px-2 rounded bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <X className="w-3 h-3" />
                            Reject
                          </button>
                        </div>
                      </div>
                    ) : (
                      <span className="text-[11px] text-[#64748B]">{r.manager_remarks || '—'}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
