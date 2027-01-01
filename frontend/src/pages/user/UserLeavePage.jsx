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
  const [availableBalance, setAvailableBalance] = useState(null);
  const [pendingReserved, setPendingReserved] = useState(null);
  const [filter, setFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [paidCycle, setPaidCycle] = useState(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [splitMode, setSplitMode] = useState(false);
  const [allocations, setAllocations] = useState([
    { leave_type: 'Casual Leave', days: 1 },
  ]);
  const [form, setForm] = useState({
    leave_type: 'Casual Leave',
    start_date: new Date().toISOString().slice(0, 10),
    end_date: new Date().toISOString().slice(0, 10),
    reason: '',
  });

  const LEAVE_TYPE_KEY = {
    'Casual Leave': 'casual',
    'Sick Leave': 'sick',
    'Menstrual Leave': 'menstrual',
    'Optional Leave': 'optional',
    'Paid Leave': 'paid',
  };

  const isUnlimited = (t) => t === 'LOP - Loss of Pay' || t === 'Unpaid Leave';

  const getAvailForType = (type) => {
    if (isUnlimited(type)) return null;
    const key = LEAVE_TYPE_KEY[type];
    if (!key) return 0;
    if (availableBalance && availableBalance[key] !== undefined) {
      return Number(availableBalance[key]);
    }
    if (balance && balance[key] !== undefined) {
      return Number(balance[key]);
    }
    return 0;
  };

  const requestedDays = useMemo(() => {
    if (!form.start_date || !form.end_date) return 0;
    const s = new Date(`${form.start_date}T00:00:00`);
    const e = new Date(`${form.end_date}T00:00:00`);
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e < s) return 0;
    return Math.round((e - s) / 86400000) + 1;
  }, [form.start_date, form.end_date]);

  const validationIssue = useMemo(() => {
    if (!form.start_date || !form.end_date) return 'Please select both Start Date and End Date.';
    if (form.end_date < form.start_date) return 'End date cannot be earlier than start date.';
    if (requestedDays <= 0) return 'Please select a valid date range.';

    if (!splitMode) {
      if (isUnlimited(form.leave_type)) return '';
      const avail = getAvailForType(form.leave_type);
      if (requestedDays > avail + 0.001) {
        return `Insufficient ${form.leave_type} balance. Available: ${avail} days. Requested: ${requestedDays} days.`;
      }
      return '';
    }

    // Multi-type allocation validation
    if (!allocations.length) return 'Add at least one leave type allocation.';
    let sum = 0;
    const byType = new Map();
    for (const a of allocations) {
      const d = Number(a.days || 0);
      if (d <= 0) return 'Each leave allocation must be greater than 0 days.';
      sum += d;
      if (!isUnlimited(a.leave_type)) {
        byType.set(a.leave_type, Number(((byType.get(a.leave_type) || 0) + d).toFixed(1)));
      }
    }
    for (const [lt, days] of byType.entries()) {
      const avail = getAvailForType(lt);
      if (days > avail + 0.001) {
        return `Insufficient ${lt} balance. Available: ${avail} days. Requested: ${days} days.`;
      }
    }
    if (Math.abs(sum - requestedDays) > 0.01) {
      return `Allocated leave days (${sum}) must equal total requested days (${requestedDays}).`;
    }
    return '';
  }, [form.start_date, form.end_date, form.leave_type, requestedDays, splitMode, allocations, availableBalance, balance]);

  const loadData = async () => {
    const res = await apiRequest('/leaves');
    setLeaves(res.leaves || []);
    if (res.myBalance) setBalance(res.myBalance);
    if (res.paidLeaveCycle) setPaidCycle(res.paidLeaveCycle);
    if (res.myAvailableBalance) setAvailableBalance(res.myAvailableBalance);
    if (res.myPendingReserved) setPendingReserved(res.myPendingReserved);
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
    if (validationIssue) {
      setError(validationIssue);
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const payload = splitMode
        ? {
            ...form,
            leave_type: allocations[0]?.leave_type || form.leave_type,
            allocations: allocations.map((a) => ({
              leave_type: a.leave_type,
              days: Number(a.days),
            })),
          }
        : form;
      await apiRequest('/leaves', { method: 'POST', body: JSON.stringify(payload) });
      setOpen(false);
      setSplitMode(false);
      setAllocations([{ leave_type: 'Casual Leave', days: 1 }]);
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
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-stretch">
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
            <div className="w-12 h-12 icon-3d-badge bg-rose-50 border border-rose-200/70 text-rose-600 flex items-center justify-center shrink-0">
              <HeartPulse className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-medium text-[#64748B]">Menstrual Leave Balance</div>
              <div className="text-2xl font-bold text-[#0F172A] mt-0.5 tabular-nums">
                {balance.menstrual ?? 0} Days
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
                {balance.optional ?? balance.earned ?? 0} Days
              </div>
            </div>
          </div>

          <div className="app-card app-card-lift p-5 h-full flex items-center gap-4">
            <div className="w-12 h-12 icon-3d-badge bg-amber-50 border border-amber-200/70 text-amber-600 flex items-center justify-center shrink-0">
              <Award className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-medium text-[#64748B]">Paid Leave Balance</div>
              <div className="text-2xl font-bold text-[#0F172A] mt-0.5 tabular-nums">
                {balance.paid ?? 2} Days
              </div>
              {paidCycle && (
                <div className="text-[10.5px] text-[#64748B] mt-1 leading-snug">
                  <div>{paidCycle.cycleLabel}</div>
                  <div>
                    Open: {paidCycle.openingBalance} · +{paidCycle.credited} · Used: {paidCycle.used}
                  </div>
                </div>
              )}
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
                      <div className="inline-flex flex-col items-end gap-0.5">
                        <StatusBadge status={l.status} />
                        {l.status === 'Approved' && (
                          <span className="text-[10.5px] font-medium text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
                            Approved By: {l.reviewer_name || 'Reviewer unavailable'}
                          </span>
                        )}
                        {l.status === 'Rejected' && (
                          <span className="text-[10.5px] font-medium text-rose-700 dark:text-rose-300 whitespace-nowrap">
                            Rejected By: {l.reviewer_name || 'Reviewer unavailable'}
                          </span>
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
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-[#0F172A]">Leave Type</label>
              <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#2563EB] cursor-pointer">
                <input
                  type="checkbox"
                  checked={splitMode}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setSplitMode(checked);
                    if (checked) {
                      setAllocations([{ leave_type: form.leave_type, days: requestedDays || 1 }]);
                    }
                  }}
                  className="accent-[#2563EB]"
                />
                <span>Split across multiple leave types</span>
              </label>
            </div>
            {!splitMode ? (
              <select
                value={form.leave_type}
                onChange={(e) => setForm({ ...form, leave_type: e.target.value })}
                className="saas-input"
              >
                <option value="Casual Leave">Casual Leave (Available: {getAvailForType('Casual Leave')} days)</option>
                <option value="Sick Leave">Sick Leave (Available: {getAvailForType('Sick Leave')} days)</option>
                <option value="Menstrual Leave">Menstrual Leave (Available: {getAvailForType('Menstrual Leave')} days)</option>
                <option value="Optional Leave">Optional Leave (Available: {getAvailForType('Optional Leave')} days)</option>
                <option value="Paid Leave">Paid Leave (Available: {getAvailForType('Paid Leave')} days)</option>
                <option value="LOP - Loss of Pay">LOP - Loss of Pay (No balance limit)</option>
              </select>
            ) : (
              <div className="space-y-2 rounded-xl border border-[#E2E8F0] bg-slate-50/70 dark:bg-[#111B30] dark:border-[#304363] p-3">
                {allocations.map((alloc, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <select
                      value={alloc.leave_type}
                      onChange={(e) =>
                        setAllocations((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, leave_type: e.target.value } : row))
                        )
                      }
                      className="saas-input flex-1 text-xs"
                    >
                      <option value="Casual Leave">Casual Leave ({getAvailForType('Casual Leave')} avail)</option>
                      <option value="Sick Leave">Sick Leave ({getAvailForType('Sick Leave')} avail)</option>
                      <option value="Menstrual Leave">Menstrual Leave ({getAvailForType('Menstrual Leave')} avail)</option>
                      <option value="Optional Leave">Optional Leave ({getAvailForType('Optional Leave')} avail)</option>
                      <option value="Paid Leave">Paid Leave ({getAvailForType('Paid Leave')} avail)</option>
                      <option value="LOP - Loss of Pay">LOP - Loss of Pay (Unlimited)</option>
                    </select>
                    <input
                      type="number"
                      min={0.5}
                      step="0.5"
                      value={alloc.days}
                      onChange={(e) =>
                        setAllocations((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, days: e.target.value === '' ? '' : Number(e.target.value) } : row
                          )
                        )
                      }
                      className="saas-input w-20 text-xs text-center"
                    />
                    {allocations.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setAllocations((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-xs font-semibold text-rose-600 hover:underline px-1 cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    setAllocations((prev) => [...prev, { leave_type: 'LOP - Loss of Pay', days: 1 }])
                  }
                  className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                >
                  + Add leave type
                </button>
              </div>
            )}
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

          {/* Live Requested Days & Balance Check */}
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 ${
              validationIssue
                ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/35 dark:bg-rose-950/35 dark:text-rose-300'
                : 'border-blue-200 bg-blue-50/70 text-[#1E3A8A] dark:border-[#304363] dark:bg-[#111B30] dark:text-[#93C5FD]'
            }`}
          >
            <span className="font-semibold">
              Requested Days: <strong className="tabular-nums">{requestedDays}</strong>
            </span>
            {!splitMode && !isUnlimited(form.leave_type) && (
              <span className="font-medium tabular-nums">
                Available {form.leave_type}: <strong>{getAvailForType(form.leave_type)} days</strong>
                {pendingReserved?.[LEAVE_TYPE_KEY[form.leave_type]] > 0 && (
                  <span className="opacity-80">
                    {' '}
                    ({pendingReserved[LEAVE_TYPE_KEY[form.leave_type]]} pending reserved)
                  </span>
                )}
              </span>
            )}
            {!splitMode && isUnlimited(form.leave_type) && (
              <span className="font-medium">No balance limit (Loss of Pay)</span>
            )}
            {validationIssue && (
              <div className="w-full flex items-center gap-1.5 font-semibold pt-0.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{validationIssue}</span>
              </div>
            )}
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
            <button
              type="submit"
              disabled={submitting || Boolean(validationIssue)}
              className="btn-primary w-full sm:w-auto disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {submitting ? 'Submitting...' : 'Submit Application'}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
