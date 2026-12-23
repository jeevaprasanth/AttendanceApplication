import React, { useEffect, useMemo, useState } from 'react';
import { CalendarPlus, Briefcase, HeartPulse, Award, AlertCircle } from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import ModalDialog from '../../components/common/ModalDialog.jsx';
import PaginationBar from '../../components/common/PaginationBar.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import { useSearchDeepLink } from '../../utils/useSearchDeepLink.js';

const PAGE_SIZE = 10;

export default function UserLeavePage({ navContext }) {
  const { showToast } = useToast();
  const [leaves, setLeaves] = useState([]);
  const [balance, setBalance] = useState(null);
  const [filter, setFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    leave_type: 'Casual Leave',
    start_date: new Date().toISOString().slice(0, 10),
    end_date: new Date().toISOString().slice(0, 10),
    reason: '',
  });

  const loadData = async () => {
    const res = await apiRequest('/leaves');
    setLeaves(res.leaves || []);
    if (res.myBalance) setBalance(res.myBalance);
  };

  useEffect(() => {
    loadData().catch((err) => showToast(err.message || 'Failed to load leave records', 'error'));
  }, []);

  useSearchDeepLink(navContext, (ctx) => {
    if (ctx.action === 'apply') {
      setError('');
      setOpen(true);
    }
    if (ctx.statusFilter) setFilter(ctx.statusFilter);
    setPage(1);
  });

  const handleApply = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await apiRequest('/leaves', { method: 'POST', body: JSON.stringify(form) });
      setOpen(false);
      setForm({ ...form, reason: '' });
      await loadData();
      showToast('Leave application submitted for approval.', 'success');
    } catch (err) {
      setError(err.message);
      showToast(err.message || 'Failed to submit leave request', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const filtered = useMemo(
    () => leaves.filter((l) => filter === 'ALL' || l.status === filter),
    [leaves, filter]
  );

  useEffect(() => {
    setPage(1);
  }, [filter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pagedLeaves = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="space-y-6 page-enter">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A] tracking-tight">My Leave</h1>
         
        </div>
        <button
          type="button"
          onClick={() => {
            setError('');
            setOpen(true);
          }}
          className="btn-primary w-full sm:w-auto self-start sm:self-auto"
        >
          <CalendarPlus className="w-4 h-4" />
          <span>Apply Leave</span>
        </button>
      </div>

      {/* Balances */}
      {balance === null ? (
        <div className="app-card p-6">
          <EmptyState
            compact
            message="No Data Available"
            subtext="Your leave quotas will appear here once configured."
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
          <div className="app-card app-card-lift p-5 h-full flex items-center gap-4">
            <div className="w-12 h-12 icon-3d-badge bg-blue-50 border border-blue-200/70 text-[#2563EB] flex items-center justify-center shrink-0">
              <Briefcase className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-medium text-[#64748B]">Casual Leave Balance</div>
              <div className="text-2xl font-bold text-[#0F172A] mt-0.5 tabular-nums">
                {balance.casual} Days
              </div>
            </div>
          </div>

          <div className="app-card app-card-lift p-5 h-full flex items-center gap-4">
            <div className="w-12 h-12 icon-3d-badge bg-emerald-50 border border-emerald-200/70 text-[#10B981] flex items-center justify-center shrink-0">
              <HeartPulse className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-medium text-[#64748B]">Sick Leave Balance</div>
              <div className="text-2xl font-bold text-[#0F172A] mt-0.5 tabular-nums">
                {balance.sick} Days
              </div>
            </div>
          </div>

          <div className="app-card app-card-lift p-5 h-full flex items-center gap-4">
            <div className="w-12 h-12 icon-3d-badge bg-violet-50 border border-violet-200/70 text-violet-600 flex items-center justify-center shrink-0">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-medium text-[#64748B]">Optional Leave Balance</div>
              <div className="text-2xl font-bold text-[#0F172A] mt-0.5 tabular-nums">
                {balance.earned} Days
              </div>
            </div>
          </div>

          <div className="app-card app-card-lift p-5 h-full flex items-center gap-4">
            <div className="w-12 h-12 icon-3d-badge bg-amber-50 border border-amber-200/70 text-amber-600 flex items-center justify-center shrink-0">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-medium text-[#64748B]">Paid Leave Balance</div>
              <div className="text-2xl font-bold text-[#0F172A] mt-0.5 tabular-nums">
                {balance.paid ?? 2} Days
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Leave History & Status Filter */}
      <div data-search-section="leave-history" className="app-card overflow-hidden min-w-0">
        <div className="p-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm font-semibold text-[#0F172A]">
            My Leave Requests ({filtered.length})
          </span>
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'ALL', label: 'All' },
              { id: 'Pending', label: 'Pending' },
              { id: 'Approved', label: 'Approved Leaves' },
              { id: 'Rejected', label: 'Rejected Leaves' },
            ].map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setFilter(s.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-[10px] border transition-all cursor-pointer ${
                  filter === s.id
                    ? 'bg-[#2563EB] text-white border-[#2563EB] shadow-xs'
                    : 'bg-white text-[#64748B] border-[#E2E8F0] hover:border-slate-300 hover:text-[#0F172A]'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {pagedLeaves.length === 0 ? (
          <EmptyState
            plain
            compact
            message="No Records Found"
            subtext="You have not submitted any leave applications matching this filter."
          />
        ) : (
          <div className="table-scroll-region">
            <table className="saas-table min-w-[680px]">
              <thead>
                <tr>
                  <th>Leave Type</th>
                  <th>Dates</th>
                  <th className="text-center">Days</th>
                  <th>Reason</th>
                  <th>Reviewer Comment</th>
                  <th className="text-right">Status</th>
                </tr>
              </thead>
              <tbody>
                {pagedLeaves.map((l) => (
                  <tr key={l.id} data-search-row={`leave-${l.id}`}>
                    <td className="font-semibold text-[#0F172A]">{l.leave_type}</td>
                    <td className="text-xs text-[#64748B] whitespace-nowrap font-medium">
                      {l.start_date} → {l.end_date}
                    </td>
                    <td className="text-center font-bold text-[#0F172A] tabular-nums">
                      {l.days_count}
                    </td>
                    <td className="text-xs text-[#64748B] max-w-xs truncate" title={l.reason}>
                      {l.reason}
                    </td>
                    <td className="text-xs text-[#64748B]">{l.review_comment || '—'}</td>
                    <td className="text-right">
                      <StatusBadge status={l.status} />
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
          totalItems={filtered.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
        />
      </div>

      <ModalDialog
        open={open}
        onClose={() => setOpen(false)}
        title="Apply for Leave"
        
      >
        <form onSubmit={handleApply} className="space-y-4">
          {error && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">Leave Type</label>
            <select
              value={form.leave_type}
              onChange={(e) => setForm({ ...form, leave_type: e.target.value })}
              className="saas-input"
            >
              <option value="Casual Leave">Casual Leave</option>
              <option value="Sick Leave">Sick Leave</option>
              <option value="Optional Leave">Optional Leave</option>
              <option value="Paid Leave">Paid Leave</option>
              <option value="LOP - Loss of Pay">LOP - Loss of Pay</option>
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">Start Date</label>
              <input
                type="date"
                required
                value={form.start_date}
                onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                className="saas-input"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">End Date</label>
              <input
                type="date"
                required
                value={form.end_date}
                onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                className="saas-input"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">Reason</label>
            <textarea
              required
              rows={3}
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
              placeholder="Briefly describe the reason for leave..."
              className="saas-input"
            />
          </div>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-4 border-t border-[#E2E8F0]">
            <button type="button" onClick={() => setOpen(false)} className="btn-secondary w-full sm:w-auto">
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="btn-primary w-full sm:w-auto">
              {submitting ? 'Submitting...' : 'Submit Application'}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
