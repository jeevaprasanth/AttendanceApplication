import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarCheck2, Clock, CheckCircle2, AlertTriangle, Filter } from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import PaginationBar from '../../components/common/PaginationBar.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import UserContractorReportsView from '../../components/reports/UserContractorReportsView.jsx';
import MyRegularizationPanel from '../../components/attendance/MyRegularizationPanel.jsx';
import { formatHoursMinutes } from '../../utils/formatDuration.js';
import { useSearchDeepLink } from '../../utils/useSearchDeepLink.js';

const PAGE_SIZE = 10;

function getCurrentMonthStr() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function getTodayIsoStr() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export default function UserHistoryPage({ navContext }) {
  const { showToast } = useToast();
  const defaultMonth = useMemo(() => getCurrentMonthStr(), []);
  const todayStr = useMemo(() => getTodayIsoStr(), []);
  const [records, setRecords] = useState([]);
  const [calendarDays, setCalendarDays] = useState([]);
  const [view, setView] = useState('daily');
  const [monthFilter, setMonthFilter] = useState(defaultMonth);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);

  useEffect(() => {
    apiRequest('/attendance')
      .then((res) => setRecords(res.records || []))
      .catch((err) => showToast(err.message || 'Failed to load attendance history', 'error'));
  }, []);

  useEffect(() => {
    const targetMonth = monthFilter || defaultMonth;
    apiRequest(`/attendance/calendar?month=${encodeURIComponent(targetMonth)}`)
      .then((res) => setCalendarDays(res.days || []))
      .catch((err) => showToast(err.message || 'Failed to load daily calendar records', 'error'));
  }, [monthFilter, defaultMonth]);

  useSearchDeepLink(navContext, (ctx) => {
    if (ctx.view) setView(ctx.view);
    if (ctx.month) setMonthFilter(ctx.month);
    if (ctx.statusFilter) setStatusFilter(ctx.statusFilter);
    setPage(1);
  });

  const dailyCalendarRows = useMemo(() => {
    return [...calendarDays]
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
      .map((d) => {
        const hasAtt = Boolean(d.hasAttendanceRecord || d.punchInTime);
        let status = 'Upcoming';
        if (d.category === 'present') {
          status = 'Present';
        } else if (d.punchInTime && !d.punchOutTime) {
          status = 'Present';
        } else if (d.isWeeklyOff) {
          status = 'Weekly Off';
        } else if (d.officialHoliday) {
          status = 'Company Holiday';
        } else if (d.gujaratHoliday) {
          status = 'Government Holiday';
        } else if (d.leaveDetails) {
          status = 'Approved Leave';
        } else if (d.date >= todayStr) {
          status = 'Upcoming';
        } else {
          status = 'Absent';
        }

        return {
          id: `day-${d.date}`,
          attendance_date: d.date,
          project_name_display: hasAtt ? d.recordedProjectName || 'Not Assigned' : '—',
          punch_in_time: hasAtt ? d.punchInTime || '—' : '—',
          punch_out_time: hasAtt ? d.punchOutTime || '—' : '—',
          total_working_hours: hasAtt ? Number(d.workingHours || 0) : 0,
          attendance_status: status,
        };
      });
  }, [calendarDays, todayStr]);

  const [mpDates, setMpDates] = useState(new Set());

  const loadMpDates = useCallback(async () => {
    try {
      const res = await apiRequest('/regularizations/my');
      setMpDates(new Set(res.mp_dates || []));
    } catch {
      setMpDates(new Set());
    }
  }, []);

  useEffect(() => {
    loadMpDates();
  }, [loadMpDates]);

  const monthlySummary = useMemo(() => {
    const groups = new Map();
    for (const r of records) {
      const ym = String(r.attendance_date).slice(0, 7);
      if (!groups.has(ym)) {
        groups.set(ym, {
          month: ym,
          present: 0,
          absent: 0,
          leave: 0,
          hours: 0,
        });
      }
      const g = groups.get(ym);
      if (['On Time', 'Present', 'Late', 'Early Exit', 'Early Logout'].includes(r.attendance_status)) g.present += 1;
      if (r.attendance_status === 'Absent') g.absent += 1;
      if (r.attendance_status === 'On Leave') g.leave += 1;
      g.hours += Number(r.total_working_hours || 0);
    }
    return [...groups.values()];
  }, [records]);

  const filteredDailyRecords = useMemo(() => {
    return dailyCalendarRows.filter((r) => {
      const matchStatus = statusFilter === 'ALL' || r.attendance_status === statusFilter;
      return matchStatus;
    });
  }, [dailyCalendarRows, statusFilter]);

  const totals = useMemo(() => {
    if (view === 'daily') {
      let present = 0;
      let hours = 0;
      for (const r of filteredDailyRecords) {
        if (r.attendance_status === 'Present') present += 1;
        hours += Number(r.total_working_hours || 0);
      }
      return { total: filteredDailyRecords.length, present, hours };
    }
    let present = 0;
    let hours = 0;
    for (const r of records) {
      if (['On Time', 'Present', 'Late', 'Early Exit', 'Early Logout'].includes(r.attendance_status)) present += 1;
      hours += Number(r.total_working_hours || 0);
    }
    return { total: records.length, present, hours };
  }, [view, filteredDailyRecords, records]);

  useEffect(() => {
    setPage(1);
  }, [view, monthFilter, statusFilter]);

  const activeRows = view === 'daily' ? filteredDailyRecords : monthlySummary;
  const totalPages = Math.max(1, Math.ceil(activeRows.length / PAGE_SIZE));
  const pagedRows = activeRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="space-y-6 animate-page-enter">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A] tracking-tight">My Attendance</h1>
          
        </div>

        <div className="grid grid-cols-2 sm:inline-flex rounded-[12px] border border-[#E2E8F0] dark:border-[#304363] bg-white dark:bg-[#162238] p-1 w-full sm:w-auto shadow-xs gap-1">
          <button
            type="button"
            onClick={() => setView('daily')}
            className={`px-3 sm:px-4 py-1.5 text-xs font-semibold rounded-[8px] transition-all cursor-pointer ${
              view === 'daily'
                ? 'bg-[#2563EB] text-white shadow-xs'
                : 'text-[#64748B] dark:text-[#A8B6CC] hover:text-[#0F172A] dark:hover:text-white'
            }`}
          >
            Daily Records
          </button>
          <button
            type="button"
            onClick={() => setView('regularization')}
            className={`px-3 sm:px-4 py-1.5 text-xs font-semibold rounded-[8px] transition-all cursor-pointer ${
              view === 'regularization'
                ? 'bg-[#2563EB] text-white shadow-xs'
                : 'text-[#64748B] dark:text-[#A8B6CC] hover:text-[#0F172A] dark:hover:text-white'
            }`}
          >
            My Regularization
          </button>
          <button
            type="button"
            onClick={() => setView('monthly')}
            className={`px-3 sm:px-4 py-1.5 text-xs font-semibold rounded-[8px] transition-all cursor-pointer ${
              view === 'monthly'
                ? 'bg-[#2563EB] text-white shadow-xs'
                : 'text-[#64748B] dark:text-[#A8B6CC] hover:text-[#0F172A] dark:hover:text-white'
            }`}
          >
            Monthly Summary
          </button>
          <button
            type="button"
            onClick={() => setView('reports')}
            className={`px-3 sm:px-4 py-1.5 text-xs font-semibold rounded-[8px] transition-all cursor-pointer ${
              view === 'reports'
                ? 'bg-[#2563EB] text-white shadow-xs'
                : 'text-[#64748B] dark:text-[#A8B6CC] hover:text-[#0F172A] dark:hover:text-white'
            }`}
          >
            My Reports
          </button>
        </div>
      </div>

      {view === 'reports' ? (
        <UserContractorReportsView embedded />
      ) : view === 'regularization' ? (
        <MyRegularizationPanel onSubmitted={loadMpDates} />
      ) : (
        <>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-stretch">
        <div className="app-card app-card-lift p-5 h-full flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-[#64748B]">Present Days</p>
            <p className="text-2xl font-bold text-[#0F172A] mt-1 tabular-nums">{totals.present}</p>
          </div>
          <div className="w-11 h-11 icon-3d-badge bg-emerald-50 border border-emerald-100 text-[#10B981] flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="app-card app-card-lift p-5 h-full flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-[#64748B]">Total Records</p>
            <p className="text-2xl font-bold text-[#0F172A] mt-1 tabular-nums">{totals.total}</p>
          </div>
          <div className="w-11 h-11 icon-3d-badge bg-indigo-50 border border-indigo-100 text-[#2563EB] flex items-center justify-center">
            <CalendarCheck2 className="w-5 h-5" />
          </div>
        </div>

        <div className="app-card app-card-lift p-5 h-full flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-[#64748B]">Total Hours Logged</p>
            <p className="text-2xl font-bold text-[#2563EB] mt-1 tabular-nums">
              {totals.hours.toFixed(2)}h
            </p>
          </div>
          <div className="w-11 h-11 icon-3d-badge bg-blue-50 border border-blue-100 text-[#2563EB] flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Table Card */}
      <div className="app-card overflow-hidden min-w-0">
        <div className="px-4 py-3.5 sm:px-5 sm:py-4 border-b border-[#E2E8F0] flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-[10px] bg-blue-50 border border-blue-200/70 text-[#2563EB] flex items-center justify-center">
              <CalendarCheck2 className="w-4 h-4" />
            </div>
            <span className="text-sm font-semibold text-[#0F172A]">
              {view === 'daily' ? 'Daily Attendance Records' : 'Monthly Attendance Records'}
            </span>
            <span className="text-xs font-semibold text-[#64748B] bg-slate-100 px-2.5 py-0.5 rounded-full">
              {activeRows.length}
            </span>
          </div>

          {view === 'daily' && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs text-[#64748B]">
                <Filter className="w-3.5 h-3.5" />
              </div>
              <input
                type="month"
                value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value || defaultMonth)}
                aria-label="Filter attendance by month"
                className="saas-input w-auto text-xs font-medium"
              />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter attendance by status"
                className="saas-input w-auto text-xs font-medium"
              >
                <option value="ALL">All Statuses</option>
                <option value="Present">Present</option>
                <option value="Absent">Absent</option>
                <option value="Approved Leave">Approved Leave</option>
                <option value="Company Holiday">Company Holiday</option>
                <option value="Government Holiday">Government Holiday</option>
                <option value="Weekly Off">Weekly Off</option>
                <option value="Upcoming">Upcoming</option>
              </select>
              {(monthFilter !== defaultMonth || statusFilter !== 'ALL') && (
                <button
                  type="button"
                  onClick={() => {
                    setMonthFilter(defaultMonth);
                    setStatusFilter('ALL');
                  }}
                  className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer px-1"
                >
                  Clear
                </button>
              )}
            </div>
          )}
        </div>

        {view === 'daily' ? (
          pagedRows.length === 0 ? (
            <EmptyState
              plain
              compact
              message="No Records Found"
              subtext="Your daily attendance records will appear here after you punch in."
            />
          ) : (
            <div tabIndex={0} role="region" aria-label="My daily attendance" className="table-scroll-region">
              <table className="saas-table min-w-[760px]">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Project Name</th>
                    <th>Punch In</th>
                    <th>Punch Out</th>
                    <th className="text-center">Working Hours</th>
                    <th className="text-right">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedRows.map((r) => (
                    <tr key={r.id} data-search-row={`att-${r.id}`}>
                      <td className="font-semibold text-[#0F172A] whitespace-nowrap">
                        <span>{r.attendance_date}</span>
                        {mpDates.has(r.attendance_date) && (
                          <span
                            title="Missed Punch Regularized"
                            className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-100 text-indigo-700 dark:bg-indigo-500/25 dark:text-indigo-300"
                          >
                            MP
                          </span>
                        )}
                      </td>
                      <td className="text-xs font-medium text-[#0F172A] dark:text-[#E2E8F0]">
                        {r.project_name_display}
                      </td>
                      <td className="text-[#64748B] tabular-nums">{r.punch_in_time || '—'}</td>
                      <td className="text-[#64748B] tabular-nums">{r.punch_out_time || '—'}</td>
                      <td className="text-center font-semibold text-[#2563EB] tabular-nums">
                        {formatHoursMinutes(r.total_working_hours)}
                      </td>
                      <td className="text-right">
                        <StatusBadge status={r.attendance_status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : pagedRows.length === 0 ? (
          <EmptyState
            plain
            compact
            message="No Records Found"
            subtext="Monthly summaries are generated automatically from your daily records."
          />
        ) : (
          <div className="table-scroll-region">
            <table className="saas-table min-w-[600px]">
              <thead>
                <tr>
                  <th>Month</th>
                  <th className="text-center">Present Days</th>
                  <th className="text-center">On Leave</th>
                  <th className="text-center">Absent</th>
                  <th className="text-right">Total Hours</th>
                </tr>
              </thead>
              <tbody>
                {pagedRows.map((m) => (
                  <tr key={m.month}>
                    <td className="font-semibold text-[#0F172A]">{m.month}</td>
                    <td className="text-center font-semibold text-[#10B981] tabular-nums">{m.present}</td>
                    <td className="text-center font-semibold text-violet-600 tabular-nums">{m.leave}</td>
                    <td className="text-center font-semibold text-[#EF4444] tabular-nums">{m.absent}</td>
                    <td className="text-right font-bold text-[#2563EB] tabular-nums">
                      {m.hours.toFixed(2)}h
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
          totalItems={activeRows.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
        />
      </div>
        </>
      )}
    </div>
  );
}
