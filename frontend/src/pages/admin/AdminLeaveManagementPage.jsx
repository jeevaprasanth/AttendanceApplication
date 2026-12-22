import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  X,
  Sliders,
  Search,
  CalendarClock,
  CheckCircle2,
  XCircle,
  ClipboardList,
} from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import ModalDialog from '../../components/common/ModalDialog.jsx';
import PaginationBar from '../../components/common/PaginationBar.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import { useSearchDeepLink } from '../../utils/useSearchDeepLink.js';

const PAGE_SIZE = 10;

export default function AdminLeaveManagementPage({ navContext }) {
  const { showToast } = useToast();
  const [leaves, setLeaves] = useState([]);
  const [balances, setBalances] = useState([]);
  const [tab, setTab] = useState('requests');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [balPage, setBalPage] = useState(1);
  const [balanceTarget, setBalanceTarget] = useState(null);
  const [balForm, setBalForm] = useState({
    casual: 0,
    sick: 0,
    earned: 0,
    monthlyEntitlement: 2,
    carryForward: false,
  });
  const [busyId, setBusyId] = useState(null);

  const loadData = async () => {
    const res = await apiRequest('/leaves');
    setLeaves(res.leaves || []);
    setBalances(res.balances || []);
  };

  useEffect(() => {
    loadData().catch((err) => showToast(err.message || 'Failed to load leave records', 'error'));
  }, []);

  useSearchDeepLink(navContext, (ctx) => {
    if (ctx.tab) setTab(ctx.tab);
    if (ctx.statusFilter) setStatusFilter(ctx.statusFilter);
    if (ctx.search !== undefined) setSearch(ctx.search);
    setPage(1);
  });

  const handleReview = async (leave, status) => {
    setBusyId(leave.id);
    try {
      await apiRequest(`/leaves/${leave.id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          review_comment: status === 'Approved' ? 'Approved by Admin' : 'Rejected by Admin',
        }),
      });
      await loadData();
      showToast(
        `Leave request for ${leave.employee_name} ${status.toLowerCase()}.`,
        status === 'Approved' ? 'success' : 'info'
      );
    } catch (err) {
      showToast(err.message || 'Failed to review leave request', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveBalance = async (e) => {
    e.preventDefault();
    try {
      await apiRequest(`/leaves/balances/${balanceTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          leave_balance_casual: balForm.casual,
          leave_balance_sick: balForm.sick,
          leave_balance_earned: balForm.earned,
          monthly_leave_entitlement: balForm.monthlyEntitlement,
          carry_forward_leave: balForm.carryForward,
        }),
      });
      const updatedName = balanceTarget.employee_name;
      setBalanceTarget(null);
      await loadData();
      showToast(`Leave balances updated for ${updatedName}.`, 'success');
    } catch (err) {
      showToast(err.message || 'Failed to update leave balances', 'error');
    }
  };

  const counts = useMemo(
    () => ({
      total: leaves.length,
      pending: leaves.filter((l) => l.status === 'Pending').length,
      approved: leaves.filter((l) => l.status === 'Approved').length,
      rejected: leaves.filter((l) => l.status === 'Rejected').length,
    }),
    [leaves]
  );

  const filteredLeaves = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leaves.filter((l) => {
      const matchesStatus = statusFilter === 'ALL' || l.status === statusFilter;
      const matchesSearch =
        !q ||
        (l.employee_name || '').toLowerCase().includes(q) ||
        (l.ps_number || '').toLowerCase().includes(q) ||
        (l.leave_type || '').toLowerCase().includes(q) ||
        (l.department_name || '').toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [leaves, statusFilter, search]);

  const filteredBalances = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return balances;
    return balances.filter(
      (u) =>
        (u.employee_name || '').toLowerCase().includes(q) ||
        (u.ps_number || '').toLowerCase().includes(q)
    );
  }, [balances, search]);

  useEffect(() => {
    setPage(1);
    setBalPage(1);
  }, [statusFilter, search, tab]);

  const totalLeavePages = Math.max(1, Math.ceil(filteredLeaves.length / PAGE_SIZE));
  const pagedLeaves = filteredLeaves.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const totalBalPages = Math.max(1, Math.ceil(filteredBalances.length / PAGE_SIZE));
  const pagedBalances = filteredBalances.slice((balPage - 1) * PAGE_SIZE, balPage * PAGE_SIZE);

  return (
    <div className="space-y-6 animate-page-enter">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A] tracking-tight">Leave Management</h1>
         
        </div>

        <div className="grid grid-cols-2 sm:inline-flex rounded-[12px] border border-[#E2E8F0] bg-white p-1 w-full sm:w-auto shadow-xs">
          <button
            type="button"
            onClick={() => setTab('requests')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-[8px] transition-all cursor-pointer ${
              tab === 'requests'
                ? 'bg-[#2563EB] text-white shadow-xs'
                : 'text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            Requests &amp; History
          </button>
          <button
            type="button"
            onClick={() => setTab('balances')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-[8px] transition-all cursor-pointer ${
              tab === 'balances'
                ? 'bg-[#2563EB] text-white shadow-xs'
                : 'text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            Configure Balances
          </button>
        </div>
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'Total Requests',
            value: counts.total,
            icon: ClipboardList,
            tone: 'bg-blue-50 text-[#2563EB] border-blue-100',
          },
          {
            label: 'Pending Approval',
            value: counts.pending,
            icon: CalendarClock,
            tone: 'bg-amber-50 text-[#F59E0B] border-amber-100',
          },
          {
            label: 'Approved Leaves',
            value: counts.approved,
            icon: CheckCircle2,
            tone: 'bg-emerald-50 text-[#10B981] border-emerald-100',
          },
          {
            label: 'Rejected Leaves',
            value: counts.rejected,
            icon: XCircle,
            tone: 'bg-rose-50 text-[#EF4444] border-rose-100',
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.label} className="app-card app-card-lift p-4 sm:p-5 h-full flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-[#64748B]">{item.label}</p>
                <p className="text-2xl font-bold text-[#0F172A] mt-1 tabular-nums">{item.value}</p>
              </div>
              <div className={`w-11 h-11 icon-3d-badge border flex items-center justify-center shrink-0 ${item.tone}`}>
                <Icon className="w-5 h-5" />
              </div>
            </div>
          );
        })}
      </div>

      {tab === 'requests' ? (
        <div className="app-card overflow-hidden min-w-0">
          <div className="p-4 border-b border-[#E2E8F0] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-[#0F172A] mr-2">
                Leave Requests ({filteredLeaves.length})
              </span>
              <div className="flex flex-wrap gap-1.5">
                {['ALL', 'Pending', 'Approved', 'Rejected'].map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStatusFilter(s)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-all cursor-pointer ${
                      statusFilter === s
                        ? 'bg-[#2563EB] text-white border-[#2563EB] shadow-xs'
                        : 'bg-white text-[#64748B] border-[#E2E8F0] hover:border-slate-300 hover:text-[#0F172A]'
                    }`}
                  >
                    {s === 'ALL' ? 'All' : s}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative w-full lg:w-72">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search employee, PS number, type..."
                className="saas-input pl-9"
              />
            </div>
          </div>

          {pagedLeaves.length === 0 ? (
            <EmptyState
              plain
              compact
              message="No Records Found"
              subtext="Employee leave applications matching your filters will appear here."
            />
          ) : (
            <div tabIndex={0} role="region" aria-label="Leave requests table" className="table-scroll-region">
              <table className="saas-table min-w-[960px]">
                <thead>
                  <tr>
                    <th>PS Number</th>
                    <th>Employee</th>
                    <th>Leave Type</th>
                    <th>Duration</th>
                    <th className="text-center">Days</th>
                    <th>Reason</th>
                    <th>Status</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedLeaves.map((l) => (
                    <tr key={l.id} data-search-row={`leave-${l.id}`}>
                      <td>
                        <span className="font-semibold text-xs text-[#2563EB] bg-blue-50 border border-blue-100 px-2 py-0.5 rounded-md">
                          {l.ps_number}
                        </span>
                      </td>
                      <td>
                        <div className="font-semibold text-[#0F172A]">{l.employee_name}</div>
                        <div className="text-[11px] text-[#64748B]">{l.department_name || '—'}</div>
                      </td>
                      <td className="font-medium text-[#0F172A]">{l.leave_type}</td>
                      <td className="text-xs text-[#64748B] whitespace-nowrap font-medium">
                        {l.start_date} → {l.end_date}
                      </td>
                      <td className="text-center font-bold text-[#0F172A] tabular-nums">{l.days_count}</td>
                      <td className="text-xs text-[#64748B] max-w-xs truncate" title={l.reason}>
                        {l.reason}
                      </td>
                      <td>
                        <StatusBadge status={l.status} />
                      </td>
                      <td className="text-right whitespace-nowrap">
                        {l.status === 'Pending' ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busyId === l.id}
                              onClick={() => handleReview(l, 'Approved')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#10B981] hover:bg-emerald-600 text-white text-xs font-semibold transition-all cursor-pointer disabled:opacity-60"
                            >
                              <Check className="w-3.5 h-3.5" /> Approve
                            </button>
                            <button
                              type="button"
                              disabled={busyId === l.id}
                              onClick={() => handleReview(l, 'Rejected')}
                              className="btn-danger-soft min-h-[32px] text-xs py-1.5 px-2.5 disabled:opacity-60"
                            >
                              <X className="w-3.5 h-3.5" /> Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-[#64748B] font-medium">
                            {l.reviewer_name || 'Reviewed'}
                          </span>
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
            totalPages={totalLeavePages}
            totalItems={filteredLeaves.length}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
          />
        </div>
      ) : (
        <div className="app-card overflow-hidden min-w-0">
          <div className="p-4 border-b border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">Employee Leave Balances</h2>
             
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search employee or PS number..."
                className="saas-input pl-9"
              />
            </div>
          </div>

          {pagedBalances.length === 0 ? (
            <EmptyState
              plain
              compact
              message="No Records Found"
              subtext="Create active user accounts first to configure leave balances."
            />
          ) : (
            <div className="table-scroll-region">
              <table className="saas-table min-w-[760px]">
                <thead>
                  <tr>
                    <th>PS Number</th>
                    <th>Employee</th>
                    <th className="text-center">Casual Leave</th>
                    <th className="text-center">Sick Leave</th>
                    <th className="text-center">Optional Leave</th>
                    <th className="text-center">Monthly PO (X)</th>
                    <th className="text-right">Configure</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedBalances.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <span className="font-semibold text-xs text-[#2563EB] bg-blue-50 border border-blue-100 px-2 py-0.5 rounded-md">
                          {u.ps_number}
                        </span>
                      </td>
                      <td className="font-semibold text-[#0F172A]">{u.employee_name}</td>
                      <td className="text-center font-bold text-[#0F172A] tabular-nums">
                        {u.leave_balance_casual}d
                      </td>
                      <td className="text-center font-bold text-[#0F172A] tabular-nums">
                        {u.leave_balance_sick}d
                      </td>
                      <td className="text-center font-bold text-[#0F172A] tabular-nums">
                        {u.leave_balance_earned}d
                      </td>
                      <td className="text-center text-xs font-semibold text-[#2563EB] tabular-nums">
                        {u.monthly_leave_entitlement ?? 2} / mo {u.carry_forward_leave ? '(C/F)' : '(Reset)'}
                      </td>
                      <td className="text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setBalanceTarget(u);
                            setBalForm({
                              casual: u.leave_balance_casual,
                              sick: u.leave_balance_sick,
                              earned: u.leave_balance_earned,
                              monthlyEntitlement: u.monthly_leave_entitlement ?? 2,
                              carryForward: Boolean(u.carry_forward_leave),
                            });
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 text-[#2563EB] border border-blue-100 text-xs font-semibold hover:bg-blue-100 transition-colors cursor-pointer"
                        >
                          <Sliders className="w-3.5 h-3.5" /> Configure
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <PaginationBar
            page={balPage}
            totalPages={totalBalPages}
            totalItems={filteredBalances.length}
            pageSize={PAGE_SIZE}
            onPageChange={setBalPage}
          />
        </div>
      )}

      <ModalDialog
        open={Boolean(balanceTarget)}
        onClose={() => setBalanceTarget(null)}
        title="Configure Leave Balances"
        subtitle={balanceTarget ? `${balanceTarget.employee_name} (${balanceTarget.ps_number})` : ''}
      >
        <form onSubmit={handleSaveBalance} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">Casual Leave (days)</label>
              <input
                type="number"
                min={0}
                value={balForm.casual}
                onChange={(e) => setBalForm({ ...balForm, casual: Number(e.target.value) })}
                className="saas-input"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">Sick Leave (days)</label>
              <input
                type="number"
                min={0}
                value={balForm.sick}
                onChange={(e) => setBalForm({ ...balForm, sick: Number(e.target.value) })}
                className="saas-input"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">Optional Leave (days)</label>
              <input
                type="number"
                min={0}
                value={balForm.earned}
                onChange={(e) => setBalForm({ ...balForm, earned: Number(e.target.value) })}
                className="saas-input"
              />
            </div>
          </div>
          <div className="pt-2 border-t border-[#E2E8F0] grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                Paid Leave
              </label>
              <input
                type="number"
                min={0}
                step="0.5"
                value={balForm.monthlyEntitlement}
                onChange={(e) => setBalForm({ ...balForm, monthlyEntitlement: Number(e.target.value) })}
                className="saas-input"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#0F172A] cursor-pointer sm:mt-5">
              <input
                type="checkbox"
                checked={Boolean(balForm.carryForward)}
                onChange={(e) => setBalForm({ ...balForm, carryForward: e.target.checked })}
                className="accent-[#2563EB] w-4 h-4 rounded"
              />
              <span>Enable Carry Forward across months</span>
            </label>
          </div>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-4 border-t border-[#E2E8F0]">
            <button type="button" onClick={() => setBalanceTarget(null)} className="btn-secondary w-full sm:w-auto">
              Cancel
            </button>
            <button type="submit" className="btn-primary w-full sm:w-auto">
              Save Balances
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
