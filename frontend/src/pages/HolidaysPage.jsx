import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  Plus,
  Edit2,
  Trash2,
  Search,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  CalendarOff,
  FileCheck2,
} from 'lucide-react';
import { apiRequest } from '../utils/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useConfirm } from '../context/ConfirmContext.jsx';
import ModalDialog from '../components/common/ModalDialog.jsx';
import PaginationBar from '../components/common/PaginationBar.jsx';
import EmptyState from '../components/common/EmptyState.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';
import { useSearchDeepLink } from '../utils/useSearchDeepLink.js';

const PAGE_SIZE = 10;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function getCurrentMonthStr() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function shiftMonth(monthStr, delta) {
  const [y, m] = monthStr.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export default function HolidaysPage({ navContext }) {
  const { isAdmin } = useAuth();
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const [holidays, setHolidays] = useState([]);
  const [approvedLeaves, setApprovedLeaves] = useState([]);
  const [calendarData, setCalendarData] = useState(null);
  const [month, setMonth] = useState(getCurrentMonthStr);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({ holiday_name: '', holiday_date: '', description: '' });

  const loadHolidaysAndLeaves = async () => {
    const [holRes, lvRes] = await Promise.all([
      apiRequest('/holidays'),
      apiRequest('/leaves?status=Approved'),
    ]);
    setHolidays(holRes.holidays || []);
    setApprovedLeaves(lvRes.leaves || []);
  };

  useEffect(() => {
    loadHolidaysAndLeaves().catch((err) =>
      showToast(err.message || 'Failed to load holidays', 'error')
    );
  }, []);

  useSearchDeepLink(navContext, (ctx) => {
    if (ctx.action === 'create' && isAdmin) {
      setEditingId(null);
      setForm({ holiday_name: '', holiday_date: '', description: '' });
      setModalOpen(true);
    }
    if (ctx.month) setMonth(ctx.month);
    if (ctx.search !== undefined) setSearch(ctx.search);
    setPage(1);
  });

  useEffect(() => {
    const qs = new URLSearchParams({ month });
    if (isAdmin && selectedUserId) {
      qs.set('userId', selectedUserId);
    }
    apiRequest(`/attendance/calendar?${qs.toString()}`)
      .then((res) => {
        setCalendarData(res);
        if (isAdmin && !selectedUserId && res.employee?.id && res.employees?.length) {
          setSelectedUserId(String(res.employee.id));
        }
      })
      .catch((err) => showToast(err.message || 'Failed to load monthly holiday calendar', 'error'));
  }, [month, selectedUserId, isAdmin, holidays.length]);

  const nowDate = new Date();
  const todayStr = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, '0')}-${String(nowDate.getDate()).padStart(2, '0')}`;
  const upcoming = useMemo(
    () => holidays.filter((h) => h.holiday_date >= todayStr),
    [holidays, todayStr]
  );

  const filteredHolidays = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return holidays;
    return holidays.filter(
      (h) =>
        (h.holiday_name || '').toLowerCase().includes(q) ||
        (h.holiday_date || '').toLowerCase().includes(q) ||
        (h.description || '').toLowerCase().includes(q)
    );
  }, [holidays, search]);

  useEffect(() => {
    setPage(1);
  }, [search]);

  const totalPages = Math.max(1, Math.ceil(filteredHolidays.length / PAGE_SIZE));
  const pagedHolidays = filteredHolidays.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const calendarDays = calendarData?.days || [];
  const leadingBlanks = calendarDays.length > 0 ? calendarDays[0].weekday : 0;
  const employees = calendarData?.employees || [];

  const weeklyOffBreakdown = useMemo(() => {
    const sundays = calendarDays.filter((d) => d.weekday === 0).length;
    const secondSat = calendarDays.find((d) => d.weeklyOffReason === '2nd Saturday Weekly Off');
    const fourthSat = calendarDays.find((d) => d.weeklyOffReason === '4th Saturday Weekly Off');
    const compHolidays = calendarDays.filter((d) => Boolean(d.officialHoliday)).length;
    const approvedMonthLeaves = calendarDays.filter((d) => d.category === 'leave').length;
    return {
      sundays,
      secondSatDate: secondSat?.date || '—',
      fourthSatDate: fourthSat?.date || '—',
      compHolidays,
      approvedMonthLeaves,
    };
  }, [calendarDays]);

  const [yrNum, moNum] = month.split('-').map(Number);
  const monthHeading = new Date(yrNum, moNum - 1, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      if (editingId) {
        await apiRequest(`/holidays/${editingId}`, { method: 'PATCH', body: JSON.stringify(form) });
        showToast(`Holiday "${form.holiday_name}" updated.`, 'success');
      } else {
        await apiRequest('/holidays', { method: 'POST', body: JSON.stringify(form) });
        showToast(`Holiday "${form.holiday_name}" added to calendar.`, 'success');
      }
      setModalOpen(false);
      await loadHolidaysAndLeaves();
    } catch (err) {
      showToast(err.message || 'Failed to save holiday', 'error');
    }
  };

  const handleDelete = async (h) => {
    const ok = await confirm({
      title: 'Confirm Action',
      message: `Are you sure you want to delete holiday "${h.holiday_name}"? This action cannot be undone.`,
      confirmText: 'Confirm',
      cancelText: 'Cancel',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await apiRequest(`/holidays/${h.id}`, { method: 'DELETE' });
      await loadHolidaysAndLeaves();
      showToast(`Holiday "${h.holiday_name}" removed.`, 'info');
    } catch (err) {
      showToast(err.message || 'Failed to delete holiday', 'error');
    }
  };

  return (
    <div className="space-y-6 animate-page-enter">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A] tracking-tight">Holiday Calendar</h1>
          <p className="text-xs sm:text-sm text-[#64748B] mt-0.5">
            Company holidays, 2nd/4th Saturday &amp; Sunday weekly offs, and approved leave schedules.
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={() => {
              setEditingId(null);
              setForm({ holiday_name: '', holiday_date: '', description: '' });
              setModalOpen(true);
            }}
            className="btn-primary w-full sm:w-auto self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            <span>Add Holiday</span>
          </button>
        )}
      </div>

      {/* Weekly Off & Holiday Policy Summary Cards */}
      <div data-search-section="weekly-off-summary" className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="app-card app-card-lift p-4">
          <div className="text-[11px] font-medium text-[#64748B]">All Sundays ({monthHeading})</div>
          <div className="text-xl font-bold text-[#0F172A] mt-1 tabular-nums">
            {weeklyOffBreakdown.sundays} Off Days
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Every Sunday is a holiday</div>
        </div>
        <div className="app-card app-card-lift p-4">
          <div className="text-[11px] font-medium text-[#64748B]">2nd Saturday Holiday</div>
          <div className="text-base font-bold text-[#2563EB] mt-1 tabular-nums">
            {weeklyOffBreakdown.secondSatDate}
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Weekly Off</div>
        </div>
        <div className="app-card app-card-lift p-4">
          <div className="text-[11px] font-medium text-[#64748B]">4th Saturday Holiday</div>
          <div className="text-base font-bold text-[#2563EB] mt-1 tabular-nums">
            {weeklyOffBreakdown.fourthSatDate}
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Weekly Off</div>
        </div>
        <div className="app-card app-card-lift p-4">
          <div className="text-[11px] font-medium text-[#64748B]">Official / Approved Leave</div>
          <div className="text-xl font-bold text-[#10B981] mt-1 tabular-nums">
            {weeklyOffBreakdown.compHolidays} / {weeklyOffBreakdown.approvedMonthLeaves}
          </div>
          <div className="text-[11px] text-[#64748B] mt-0.5">Company Holidays / Leave days</div>
        </div>
      </div>

      {/* Monthly Calendar View (Company Holidays + Weekly Offs + Approved Leaves) */}
      <div className="app-card p-4 sm:p-6 space-y-4 min-w-0">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-100 text-[#2563EB] flex items-center justify-center shrink-0">
              <CalendarOff className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">
                Monthly Holiday &amp; Leave Calendar — {monthHeading}
              </h2>
              
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            {isAdmin && (
              <select
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
                aria-label="Select Employee Leave Overlay"
                className="saas-input sm:w-60 text-xs font-semibold"
              >
                {employees.length === 0 ? (
                  <option value="">Company Holidays Only</option>
                ) : (
                  employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.ps_number} — {emp.full_name || emp.employee_name}
                    </option>
                  ))
                )}
              </select>
            )}

            <div className="inline-flex items-center gap-1 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-1">
              <button
                type="button"
                onClick={() => setMonth((m) => shiftMonth(m, -1))}
                aria-label="Previous month"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#64748B] hover:text-[#0F172A] hover:bg-white transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <input
                type="month"
                value={month}
                onChange={(e) => e.target.value && setMonth(e.target.value)}
                aria-label="Select Calendar Month"
                className="text-xs font-semibold text-[#0F172A] bg-transparent px-2 py-1 focus:outline-none cursor-pointer"
              />
              <button
                type="button"
                onClick={() => setMonth((m) => shiftMonth(m, 1))}
                aria-label="Next month"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#64748B] hover:text-[#0F172A] hover:bg-white transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-[11px] font-medium text-[#64748B]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-slate-400" />
            Weekly Off (Sun, 2nd &amp; 4th Sat)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#10B981]" />
            Company Holiday
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#2563EB]" />
            Approved Leave
          </span>
        </div>

        <div className="overflow-x-auto">
          <div className="min-w-[600px]">
            <div className="grid grid-cols-7 gap-2 mb-2">
              {WEEKDAYS.map((wd) => (
                <div
                  key={wd}
                  className="text-center text-[11px] font-bold uppercase tracking-wider py-1.5 rounded-lg bg-[#F8FAFC] text-[#64748B]"
                >
                  {wd}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-2">
              {Array.from({ length: leadingBlanks }).map((_, i) => (
                <div key={`blank-${i}`} className="min-h-[68px]" />
              ))}
              {calendarDays.map((dayObj) => {
                const isOfficialHoliday = Boolean(dayObj.officialHoliday);
                const isApprovedLeave = dayObj.category === 'leave';
                const isWeeklyOff = dayObj.isWeeklyOff;

                let tileStyle = 'border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B] dark:border-[#2A3B59] dark:bg-[#1A2942] dark:text-[#A8B6CC]';
                let dotColor = 'bg-slate-300 dark:bg-[#475569]';
                let badgeLabel = 'Working Day';

                if (isOfficialHoliday) {
                  tileStyle = 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-500/12 dark:text-[#34D399]';
                  dotColor = 'bg-[#10B981] dark:bg-[#34D399]';
                  badgeLabel = dayObj.officialHoliday.holiday_name;
                } else if (isApprovedLeave) {
                  tileStyle = 'border-blue-300 bg-blue-50 text-[#1D4ED8] dark:border-[#5B7CFA]/40 dark:bg-[#5B7CFA]/15 dark:text-[#7290FF]';
                  dotColor = 'bg-[#2563EB] dark:bg-[#5B7CFA]';
                  badgeLabel = dayObj.leaveDetails?.leave_type || 'Approved Leave';
                } else if (isWeeklyOff) {
                  tileStyle = 'border-slate-200 bg-slate-100 text-slate-600 dark:border-[#304363] dark:bg-[#1C2B45] dark:text-[#A8B6CC]';
                  dotColor = 'bg-slate-400 dark:bg-[#94A3B8]';
                  badgeLabel = dayObj.weeklyOffReason;
                }

                return (
                  <div
                    key={dayObj.date}
                    className={`min-h-[72px] p-2 rounded-xl border flex flex-col justify-between ${tileStyle}`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#0F172A] tabular-nums">{dayObj.day}</span>
                      <span className={`w-2 h-2 rounded-full ${dotColor}`} />
                    </div>
                    <div className="text-[10px] font-semibold leading-tight line-clamp-2 mt-1">
                      {badgeLabel}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Upcoming Holidays Highlight */}
      <div data-search-section="upcoming-holidays" className="app-card p-4 sm:p-6 min-w-0">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-100 text-[#2563EB] flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">
                Upcoming Company Holidays ({upcoming.length})
              </h2>
              
            </div>
          </div>
        </div>

        {upcoming.length === 0 ? (
          <EmptyState
            compact
            message="No Data Available"
            subtext="Upcoming company holidays will appear here once added to the calendar."
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
            {upcoming.map((h) => (
              <div
                key={h.id}
                className="app-subcard app-card-lift p-4 h-full flex items-start gap-3.5"
              >
                <div className="w-11 h-11 icon-3d-badge bg-blue-50 border border-blue-100 text-[#2563EB] flex items-center justify-center shrink-0">
                  <CalendarDays className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-[#0F172A] truncate">
                    {h.holiday_name}
                  </div>
                  <div className="inline-flex items-center mt-1 px-2 py-0.5 rounded-md bg-blue-50 border border-blue-100 text-[11px] font-semibold text-[#2563EB]">
                    {h.holiday_date}
                  </div>
                  {h.description && (
                    <p className="text-xs text-[#64748B] mt-1.5 line-clamp-2">{h.description}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Approved Leave Calendar List */}
      <div data-search-section="approved-leaves" className="app-card overflow-hidden min-w-0">
        <div className="p-4 border-b border-[#E2E8F0] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-100 text-[#2563EB] flex items-center justify-center">
              <FileCheck2 className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">
                Approved Leave Calendar ({approvedLeaves.length})
              </h2>
              
            </div>
          </div>
        </div>

        {approvedLeaves.length === 0 ? (
          <EmptyState
            plain
            compact
            message="No Records Found"
            subtext="Approved leave dates will appear here automatically."
          />
        ) : (
          <div className="table-scroll-region max-h-72">
            <table className="saas-table min-w-[680px]">
              <thead>
                <tr>
                  {isAdmin && <th>Employee</th>}
                  <th>Leave Type</th>
                  <th>Start Date</th>
                  <th>End Date</th>
                  <th className="text-center">Days</th>
                  <th>Reason</th>
                  <th className="text-right">Status</th>
                </tr>
              </thead>
              <tbody>
                {approvedLeaves.map((l) => (
                  <tr key={l.id}>
                    {isAdmin && (
                      <td className="font-semibold text-[#0F172A]">
                        {l.employee_name} <span className="text-xs text-[#2563EB]">({l.ps_number})</span>
                      </td>
                    )}
                    <td className="font-medium text-[#0F172A]">{l.leave_type}</td>
                    <td className="text-xs tabular-nums text-[#64748B]">{l.start_date}</td>
                    <td className="text-xs tabular-nums text-[#64748B]">{l.end_date}</td>
                    <td className="text-center font-semibold tabular-nums">{l.days_count}</td>
                    <td className="text-xs text-[#64748B] max-w-[240px] truncate">{l.reason}</td>
                    <td className="text-right">
                      <StatusBadge status={l.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Full Holiday List Table */}
      <div className="app-card overflow-hidden min-w-0">
        <div className="p-4 border-b border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">
              Holiday List Table ({filteredHolidays.length})
            </h2>
            
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search holiday name or date..."
              className="saas-input pl-9"
            />
          </div>
        </div>

        {pagedHolidays.length === 0 ? (
          <EmptyState
            plain
            compact
            message="No Records Found"
            subtext="No holidays match your current filter criteria."
          />
        ) : (
          <div className="table-scroll-region">
            <table className="saas-table min-w-[640px]">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Holiday Name</th>
                  <th>Description</th>
                  {isAdmin && <th className="text-right">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {pagedHolidays.map((h) => (
                  <tr key={h.id} data-search-row={`holiday-${h.id}`}>
                    <td className="whitespace-nowrap">
                      <span className="font-semibold text-xs text-[#2563EB] bg-blue-50 border border-blue-100 px-2 py-0.5 rounded-md">
                        {h.holiday_date}
                      </span>
                    </td>
                    <td className="font-semibold text-[#0F172A]">{h.holiday_name}</td>
                    <td className="text-xs text-[#64748B]">{h.description || '—'}</td>
                    {isAdmin && (
                      <td className="text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            title="Edit holiday"
                            onClick={() => {
                              setEditingId(h.id);
                              setForm({
                                holiday_name: h.holiday_name,
                                holiday_date: h.holiday_date,
                                description: h.description || '',
                              });
                              setModalOpen(true);
                            }}
                            className="btn-icon hover:text-[#2563EB] hover:bg-blue-50"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            title="Delete holiday"
                            onClick={() => handleDelete(h)}
                            className="btn-icon hover:text-[#EF4444] hover:bg-rose-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <PaginationBar
          page={page}
          totalPages={totalPages}
          totalItems={filteredHolidays.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
        />
      </div>

      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Holiday' : 'Add Holiday'}
        
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">Holiday Name *</label>
            <input
              required
              value={form.holiday_name}
              onChange={(e) => setForm({ ...form, holiday_name: e.target.value })}
              placeholder="e.g., Independence Day"
              className="saas-input"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">Holiday Date *</label>
            <input
              type="date"
              required
              value={form.holiday_date}
              onChange={(e) => setForm({ ...form, holiday_date: e.target.value })}
              className="saas-input"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">Description</label>
            <input
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Optional note about this holiday"
              className="saas-input"
            />
          </div>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-4 border-t border-[#E2E8F0]">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary w-full sm:w-auto">
              Cancel
            </button>
            <button type="submit" className="btn-primary w-full sm:w-auto">
              Save Holiday
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
