import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  CheckCircle2,
  Percent,
  CalendarClock,
  CalendarX2,
  ArrowRight,
  ArrowRightCircle,
  PieChart as PieChartIcon,
  CalendarDays,
  Briefcase,
  Building2,
  UserCheck,
} from 'lucide-react';
import {
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { apiRequest } from '../../utils/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useTheme } from '../../context/ThemeContext.jsx';
import AnimatedCounter from '../../components/common/AnimatedCounter.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import ChartContainer from '../../components/common/ChartContainer.jsx';
import { useSearchDeepLink } from '../../utils/useSearchDeepLink.js';
import { EASE_PREMIUM } from '../../components/common/MotionPrimitives.jsx';
import DailyProgressReportCard from '../../components/dashboard/DailyProgressReportCard.jsx';

const CHART_TOOLTIP_STYLE = {
  borderRadius: '12px',
  border: '1px solid var(--border-soft)',
  backgroundColor: 'var(--bg-surface)',
  color: 'var(--text-primary)',
  fontSize: '12px',
  boxShadow: 'var(--shadow-card-hover)',
};

const STATUS_COLORS = {
  Present: '#10B981',
  'On Leave': '#2563EB',
  Absent: '#EF4444',
};

function getInitials(name) {
  const parts = String(name || 'U').trim().split(/\s+/);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || 'U';
}

export default function UserDashboardPage({ onNavigate, navContext }) {
  const { showToast } = useToast();
  const { scheme } = useTheme();
  const isDark = scheme === 'dark';
  const [data, setData] = useState(null);
  const [dprHistory, setDprHistory] = useState([]);
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const selectedMonthRef = useRef(selectedMonth);
  selectedMonthRef.current = selectedMonth;

  useSearchDeepLink(navContext);

  const loadDashboard = async (monthOverride) => {
    const monthParam = monthOverride || selectedMonthRef.current;
    const qs = monthParam ? `?month=${encodeURIComponent(monthParam)}` : '';
    const [dashRes, dprRes] = await Promise.all([
      apiRequest(`/dashboard/user${qs}`),
      apiRequest(`/dpr/my-history${qs}`).catch(() => ({ reports: [] })),
    ]);
    setData(dashRes);
    setDprHistory(dprRes?.reports || []);
  };

  useEffect(() => {
    loadDashboard(selectedMonth).catch((err) => showToast(err.message || 'Failed to load dashboard', 'error'));

    let timer = null;
    const onDataChanged = (e) => {
      const scope = e.detail?.scope;
      if (!['dpr', 'attendance', 'leaves', 'projects', 'users', 'reconnect'].includes(scope)) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        loadDashboard(selectedMonthRef.current).catch(() => {});
      }, 350);
    };
    window.addEventListener('attendflow:data-changed', onDataChanged);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('attendflow:data-changed', onDataChanged);
    };
  }, [selectedMonth]);

  if (!data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-24 bg-slate-200/70 rounded-[14px]" />
        <div className="h-96 bg-slate-200/70 rounded-[20px]" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-28 bg-slate-200/70 rounded-[14px]" />
          ))}
        </div>
        <div className="h-80 bg-slate-200/70 rounded-[14px]" />
      </div>
    );
  }

  const {
    employee = {},
    stats = {},
    charts = {},
    leaveHistory = [],
    leaveBalance = { casual: 0, sick: 0, earned: 0 },
    upcomingHolidays = [],
  } = data;

  const displayName = employee.full_name || employee.employee_name || 'Employee';

  const personalMonthTrend = charts.personalMonthTrend || [];
  const statusBreakdown = charts.statusBreakdown || [];
  const totalApplicableDays = Number(charts.totalApplicableDays ?? statusBreakdown.reduce((acc, item) => acc + Number(item.value || 0), 0));
  const totalMonthlyWorkingDays = Number(charts.totalWorkingDays ?? stats.totalWorkingDays ?? 0);
  const selectedMonthPct = Math.min(100, Math.max(0, Number(Number(charts.selectedMonthPct ?? stats.monthlyAttendancePct ?? 0).toFixed(2))));
  const activeMonthLabel = (() => {
    const m = charts.selectedMonth || selectedMonth;
    const [yy, mm] = String(m || '').split('-').map(Number);
    if (!yy || !mm) return m;
    return new Date(yy, mm - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  })();

  const monthlyPct = Math.min(100, Math.max(0, Number(Number(stats.monthlyAttendancePct || 0).toFixed(2))));
  const radialData = [
    { name: 'Attendance', value: monthlyPct },
    { name: 'Remaining', value: Math.max(0, Number((100 - monthlyPct).toFixed(2))) },
  ];

  const kpiCards = [
    {
      label: 'Attendance %',
      value: Number(Number(stats.attendancePercentage || 0).toFixed(2)),
      decimals: 2,
      suffix: '%',
      icon: Percent,
      iconBg: 'bg-blue-50 text-[#2563EB] border-blue-200/70',
    },
    {
      label: 'Present Days',
      value: stats.presentDays || 0,
      icon: CheckCircle2,
      iconBg: 'bg-emerald-50 text-[#10B981] border-emerald-200/70',
    },
    {
      label: 'Absent Days',
      value: stats.absentDays || 0,
      icon: CalendarX2,
      iconBg: 'bg-rose-50 text-[#EF4444] border-rose-200/70',
    },
    {
      label: 'Pending Leaves',
      value: stats.pendingLeaves || 0,
      icon: CalendarClock,
      iconBg: 'bg-violet-50 text-violet-600 border-violet-200/70',
    },
  ];

  const chartPalette = {
    blue: isDark ? '#60A5FA' : '#2563EB',
    green: isDark ? '#34D399' : '#10B981',
    amber: isDark ? '#FBBF24' : '#F59E0B',
    red: isDark ? '#FB7185' : '#EF4444',
    purple: isDark ? '#38BDF8' : '#0EA5E9',
    grid: isDark ? '#1E3A40' : '#D5E4E2',
    axis: isDark ? '#A8B6CC' : '#64748B',
    track: isDark ? '#2A3B59' : '#E2E8F0',
  };

  const tooltipStyle = {
    ...CHART_TOOLTIP_STYLE,
    backgroundColor: isDark ? '#162238' : '#FFFFFF',
    border: `1px solid ${isDark ? '#304363' : '#E2E8F0'}`,
    color: isDark ? '#F8FAFC' : '#111827',
  };

  const activeStatusColors = {
    Present: chartPalette.green,
    'On Leave': chartPalette.blue,
    Absent: chartPalette.red,
  };

  const leaveBars = [
    { label: 'Casual Leave', value: Number(leaveBalance.casual || 0), max: 12, color: chartPalette.blue },
    { label: 'Sick Leave', value: Number(leaveBalance.sick || 0), max: 10, color: chartPalette.green },
    { label: 'Optional Leave', value: Number(leaveBalance.earned || 0), max: 18, color: chartPalette.amber },
  ];

  const currentWorkingProjectDisplay = employee.current_working_project_name
    ? `${employee.current_working_project_name}${employee.current_working_project_code ? ` (${employee.current_working_project_code})` : ''}`
    : employee.project_name || 'No Project Assigned';

  return (
    <div className="space-y-6 animate-page-enter">
      {/* Top Employee Header Banner */}
      <div data-search-section="dashboard-header" className="app-card p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 relative overflow-hidden">
        <div aria-hidden="true" className="hidden lg:block absolute -right-8 -top-12 w-44 h-44 rounded-full bg-[#4F6DF5]/[0.06] pointer-events-none" />
        <div className="flex items-center gap-4 min-w-0 relative z-10">
          <div className="w-12 h-12 sm:w-14 sm:h-14 icon-3d-badge bg-gradient-to-br from-[#4F6DF5] to-[#1E40AF] text-white font-bold text-base sm:text-lg flex items-center justify-center shrink-0">
            {getInitials(displayName)}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-bold text-[#0F172A] truncate">
                Welcome Back, {displayName}
              </h1>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-[#2563EB] border border-blue-200/70">
                PS {employee.ps_number}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#64748B] mt-1.5">
              <span className="inline-flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-[#2563EB]" />
                {employee.department_name || 'No Department'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Briefcase className="w-3.5 h-3.5 text-[#2563EB]" />
                {currentWorkingProjectDisplay}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-[#2563EB]" />
                Manager: {employee.reporting_manager || 'Not Specified'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('calendar')}
            className="btn-secondary text-xs px-3.5"
          >
            <CalendarDays className="w-3.5 h-3.5 text-[#2563EB]" />
            <span>Calendar</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('user-leaves')}
            className="btn-secondary text-xs px-3.5"
          >
            Apply Leave
          </button>
          <button
            type="button"
            onClick={() => onNavigate('user-reports')}
            className="btn-outline text-xs px-3.5"
          >
            My Reports
          </button>
        </div>
      </div>

      {/* Row 1A: Daily Progress Report (DPR) Attendance Submission Card */}
      <DailyProgressReportCard onSubmitted={() => loadDashboard(selectedMonthRef.current)} />

      {/* Row 1B: 4 Personal KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpiCards.map((c, idx) => {
          const Icon = c.icon;
          return (
            <motion.div
              key={c.label}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24, delay: idx * 0.05, ease: EASE_PREMIUM }}
              className="app-card app-card-lift p-5 flex items-center justify-between gap-3 min-w-0"
            >
              <div className="min-w-0">
                <div className="text-xs font-medium text-[#64748B] truncate">{c.label}</div>
                <div className="text-2xl sm:text-3xl font-bold text-[#0F172A] mt-1.5 tabular-nums">
                  <AnimatedCounter value={c.value} suffix={c.suffix || ''} decimals={c.decimals || 0} />
                </div>
              </div>
              <div
                className={`w-12 h-12 icon-3d-badge border flex items-center justify-center shrink-0 ${c.iconBg}`}
              >
                <Icon className="w-5 h-5" strokeWidth={1.9} />
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Row 2 (12-Col): Personal Attendance Analytics (8) + Monthly Summary Gauge (4) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 sm:gap-6 items-stretch">
        <div data-search-section="personal-analytics" className="xl:col-span-8 app-card p-5 sm:p-6 flex flex-col min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[#0F172A]">Personal Attendance Analytics</h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                {activeMonthLabel} · {totalMonthlyWorkingDays} working day{totalMonthlyWorkingDays === 1 ? '' : 's'} · Coverage: {selectedMonthPct.toFixed(2)}%
              </p>
            </div>
            <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => {
                  if (e.target.value) setSelectedMonth(e.target.value);
                }}
                aria-label="Select month for Personal Attendance Analytics and Status Breakdown"
                className="saas-input h-9 px-3 text-xs font-semibold w-[160px]"
              />
            </div>
          </div>

          <div className="h-64 sm:h-72 flex-1 flex flex-col justify-center min-w-0">
            {personalMonthTrend.length === 0 ? (
              <EmptyState
                message="No Data Available"
                subtext={`No completed working-day records exist yet for ${activeMonthLabel}.`}
              />
            ) : (
              <ChartContainer className="h-64 sm:h-72">
                <AreaChart data={personalMonthTrend} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="userPresentGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={chartPalette.blue} stopOpacity={isDark ? 0.3 : 0.22} />
                      <stop offset="95%" stopColor={chartPalette.blue} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartPalette.grid} vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 11, fill: chartPalette.axis }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    domain={[0, 1]}
                    ticks={[0, 1]}
                    tick={{ fontSize: 11, fill: chartPalette.axis }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const row = payload[0]?.payload;
                      if (!row) return null;
                      return (
                        <div style={tooltipStyle} className="p-2.5 space-y-1 text-xs shadow-lg">
                          <div className="font-bold text-[#0F172A] dark:text-[#F8FAFC]">{row.date}</div>
                          <div className="text-[#2563EB] font-semibold">Present: {row.present}</div>
                          <div className="text-[#EF4444] font-semibold">Absent: {row.absent}</div>
                          <div className="text-[#0EA5E9] font-semibold">On Leave: {row.onLeave}</div>
                        </div>
                      );
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '10px', color: chartPalette.axis }} />
                  <Area
                    type="monotone"
                    dataKey="present"
                    name="Present"
                    stroke={chartPalette.blue}
                    strokeWidth={2.2}
                    fillOpacity={1}
                    fill="url(#userPresentGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="absent"
                    name="Absent"
                    stroke={chartPalette.red}
                    strokeWidth={1.8}
                    fillOpacity={0}
                  />
                </AreaChart>
              </ChartContainer>
            )}
          </div>
        </div>

        {/* Monthly Attendance Summary Card */}
        <div className="xl:col-span-4 app-card p-5 sm:p-6 flex flex-col justify-between min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">Monthly Summary</h2>
              
            </div>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-[#2563EB] border border-blue-200/70">
              {stats.approvedLeaves || 0} Approved Leaves
            </span>
          </div>

          <div className="h-44 relative my-2 min-w-0">
            <ChartContainer className="h-44">
              <PieChart>
                <Pie
                  data={radialData}
                  dataKey="value"
                  cx="50%"
                  cy="55%"
                  startAngle={210}
                  endAngle={-30}
                  innerRadius={48}
                  outerRadius={66}
                  stroke="none"
                  paddingAngle={2}
                >
                  <Cell fill={chartPalette.blue} />
                  <Cell fill={chartPalette.track} />
                </Pie>
              </PieChart>
            </ChartContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pt-3 pointer-events-none">
              <span className="text-2xl font-bold text-[#0F172A] tabular-nums">{monthlyPct.toFixed(2)}%</span>
              <span className="text-[11px] text-[#64748B]">
                {stats.presentDays || 0} / {stats.totalWorkingDays || 0} Working Days
              </span>
            </div>
          </div>

          <div className="space-y-3 pt-3 border-t border-[#E2E8F0]">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#64748B]">Hours This Month</span>
              <span className="font-bold text-[#0F172A] tabular-nums">
                {Number(stats.monthlyHours || 0).toFixed(1)} hrs
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#64748B]">Total Career Hours</span>
              <span className="font-bold text-[#0F172A] tabular-nums">
                {Number(stats.totalHours || 0).toFixed(1)} hrs
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('user-history')}
              className="btn-primary w-full text-xs"
            >
              <span>View Attendance History</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Row 3 (12-Col): My Status Breakdown | Personal Activity | Leave Balances & Holidays */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-stretch">
        <div className="lg:col-span-4 app-card p-5 sm:p-6 flex flex-col min-w-0">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-[#0F172A]">My Status Breakdown</h3>
              <p className="text-[11px] text-[#64748B] mt-0.5">
                {activeMonthLabel} · {totalApplicableDays} applicable day{totalApplicableDays === 1 ? '' : 's'}
              </p>
            </div>
            <div className="w-9 h-9 icon-3d-badge bg-blue-50 border border-blue-200/70 text-[#2563EB] flex items-center justify-center shrink-0">
              <PieChartIcon className="w-4 h-4" />
            </div>
          </div>

          {totalApplicableDays === 0 ? (
            <div className="flex-1 flex items-center justify-center min-h-[220px]">
              <EmptyState message="No Data Available" subtext={`No applicable days recorded for ${activeMonthLabel}.`} compact />
            </div>
          ) : (
            <div className="flex-1 flex flex-col justify-between">
              <ChartContainer className="h-44">
                <PieChart>
                  <Pie
                    data={statusBreakdown.filter((item) => Number(item.value || 0) > 0)}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={42}
                    outerRadius={66}
                    paddingAngle={3}
                  >
                    {statusBreakdown
                      .filter((item) => Number(item.value || 0) > 0)
                      .map((entry) => (
                        <Cell
                          key={entry.name}
                          fill={activeStatusColors[entry.name] || chartPalette.blue}
                        />
                      ))}
                  </Pie>
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(val, name, entry) => [
                      `${val} day(s) (${entry?.payload?.pct ?? 0}%)`,
                      name,
                    ]}
                  />
                </PieChart>
              </ChartContainer>

              <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[#E2E8F0]">
                {statusBreakdown.map((item) => (
                  <div key={item.name} className="text-center min-w-0">
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#64748B] truncate max-w-full">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: activeStatusColors[item.name] || chartPalette.blue }}
                      />
                      <span className="truncate">{item.name}</span>
                    </div>
                    <div className="text-sm font-bold text-[#0F172A] mt-0.5 tabular-nums">
                      {item.value}
                      <span className="text-[10px] font-normal text-[#64748B] ml-1">
                        ({item.pct !== undefined ? item.pct : totalApplicableDays ? Number(((item.value / totalApplicableDays) * 100).toFixed(2)) : 0}%)
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 app-card p-5 sm:p-6 flex flex-col min-w-0">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-base font-semibold text-[#0F172A]">Personal Activity</h3>
              <p className="text-[11px] text-[#64748B] mt-0.5">Leave history &amp; approval status</p>
            </div>
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-blue-50 text-[#2563EB] border border-blue-200/70 tabular-nums">
              {leaveHistory.length} Record{leaveHistory.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className={`flex-1 space-y-2.5 overflow-y-auto max-h-64 pr-1 ${leaveHistory.length === 0 ? 'flex flex-col justify-center' : ''}`}>
            {leaveHistory.length === 0 ? (
              <EmptyState message="No Leave Records" subtext="Your applied and approved leaves will appear here." compact />
            ) : (
              leaveHistory.slice(0, 8).map((lv) => {
                const reviewedDate = lv.reviewed_at ? String(lv.reviewed_at).slice(0, 10) : '';
                return (
                  <div
                    key={lv.id}
                    className="p-2.5 rounded-[10px] bg-[#F8FAFC] dark:bg-[#0F172A]/40 border border-[#E2E8F0] dark:border-[#2A3B59] space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                        {lv.leave_type} ({lv.days_count} day{Number(lv.days_count) === 1 ? '' : 's'})
                      </span>
                      <StatusBadge status={lv.status} />
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#64748B] tabular-nums">
                      <span>{lv.start_date} → {lv.end_date}</span>
                      {reviewedDate && (lv.status === 'Approved' || lv.status === 'Rejected') && (
                        <span>{lv.status}: {reviewedDate}</span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="pt-3 mt-3 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => onNavigate('user-leaves')}
              className="btn-primary w-full text-xs"
            >
              <span>Manage My Leaves</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div data-search-section="leave-balances" className="lg:col-span-4 app-card p-5 sm:p-6 flex flex-col justify-between min-w-0">
          <div>
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-base font-semibold text-[#0F172A]">Leave Balances &amp; Holidays</h3>
               
              </div>
              <div className="w-9 h-9 icon-3d-badge bg-blue-50 border border-blue-200/70 text-[#2563EB] flex items-center justify-center shrink-0">
                <CalendarDays className="w-4 h-4" />
              </div>
            </div>

            <div className="space-y-3">
              {leaveBars.map((b) => {
                const pct = Math.min(100, Math.round((b.value / b.max) * 100));
                return (
                  <div key={b.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#0F172A]">{b.label}</span>
                      <span className="font-bold text-[#0F172A] tabular-nums">{b.value} days</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-[#2A3B59] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{ width: `${pct}%`, backgroundColor: b.color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-[#E2E8F0]">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-[#0F172A]">Upcoming Holidays</span>
              <button
                type="button"
                onClick={() => onNavigate('calendar')}
                className="text-[11px] font-semibold text-[#2563EB] hover:text-[#1D4ED8] cursor-pointer"
              >
                Calendar →
              </button>
            </div>
            {upcomingHolidays.length === 0 ? (
              <p className="text-xs text-[#64748B]">No upcoming company holidays scheduled.</p>
            ) : (
              <div className="space-y-1.5">
                {upcomingHolidays.slice(0, 2).map((h) => (
                  <div
                    key={h.id}
                    className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0]"
                  >
                    <span className="font-medium text-[#0F172A] truncate pr-2">{h.holiday_name}</span>
                    <span className="text-[11px] font-semibold text-[#2563EB] shrink-0 tabular-nums">
                      {h.holiday_date}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Full-Width MY DPR HISTORY Table */}
      <div className="app-card overflow-hidden min-w-0">
        <div className="px-5 py-4 sm:px-6 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#0F172A] uppercase tracking-wide">MY DPR HISTORY</h2>
            <p className="text-[11px] text-[#64748B] mt-0.5">{activeMonthLabel} · Daily Progress Reports &amp; attendance status</p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('calendar')}
              className="btn-secondary text-xs px-3.5"
            >
              Calendar
            </button>
            <button
              type="button"
              onClick={() => onNavigate('user-history', { view: 'reports', nonce: Date.now() })}
              className="btn-secondary text-xs px-3.5"
            >
              My Reports
            </button>
            <button
              type="button"
              onClick={() => onNavigate('user-history', { view: 'dpr', nonce: Date.now() })}
              className="text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] transition-colors cursor-pointer shrink-0"
            >
              Full DPR History →
            </button>
          </div>
        </div>

        {dprHistory.length === 0 ? (
          <EmptyState
            plain
            compact
            message="No Records Found"
            subtext="Your Daily Progress Report history will appear here."
          />
        ) : (
          <div tabIndex={0} role="region" aria-label="My DPR history" className="table-scroll-region max-h-96">
            <table className="w-full min-w-[920px] text-xs saas-table">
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
                {dprHistory.map((r) => {
                  const subTime = r.submitted_at
                    ? new Date(r.submitted_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                    : '-';
                  const tasksLabel = Array.isArray(r.tasks) && r.tasks.length > 0
                    ? r.tasks.map((t) => t.title).join(', ')
                    : '-';
                  return (
                    <tr key={r.id}>
                      <td className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] tabular-nums whitespace-nowrap">{r.report_date}</td>
                      <td className="font-medium text-[#334155] dark:text-[#CBD5E1]">{r.project_name || '-'}</td>
                      <td className="max-w-[180px] text-[#334155] dark:text-[#CBD5E1]">{tasksLabel}</td>
                      <td className="max-w-[260px] whitespace-pre-wrap text-[#334155] dark:text-[#E2E8F0]">{r.work_description || '-'}</td>
                      <td className="font-medium text-[#334155] dark:text-[#CBD5E1] whitespace-nowrap">{r.project_status || '-'}</td>
                      <td className="tabular-nums text-[#64748B] whitespace-nowrap">{subTime}</td>
                      <td className="text-right whitespace-nowrap">
                        <StatusBadge status={r.attendance_status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
