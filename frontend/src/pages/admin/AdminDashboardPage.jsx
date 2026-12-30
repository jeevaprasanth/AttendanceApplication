import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Users,
  CheckCircle2,
  UserX,
  Clock3,
  FolderKanban,
  CalendarOff,
  ArrowRight,
  ArrowRightCircle,
  Building2,
  PieChart as PieChartIcon,
  CalendarClock,
  UserPlus,
  FileCheck2,
  BarChart3,
  CalendarDays,
  Briefcase,
} from 'lucide-react';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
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
import { useAuth } from '../../context/AuthContext.jsx';
import { useTheme } from '../../context/ThemeContext.jsx';
import AnimatedCounter from '../../components/common/AnimatedCounter.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import ChartContainer from '../../components/common/ChartContainer.jsx';
import { useSearchDeepLink } from '../../utils/useSearchDeepLink.js';
import { EASE_PREMIUM } from '../../components/common/MotionPrimitives.jsx';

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

const BAR_TRACK_COLORS = ['#2563EB', '#10B981', '#F59E0B', '#0EA5E9', '#06B6D4'];

export default function AdminDashboardPage({ onNavigate, navContext }) {
  const { user } = useAuth();
  const { scheme } = useTheme();
  const isDark = scheme === 'dark';
  const [data, setData] = useState(null);
  const [latestDpr, setLatestDpr] = useState([]);
  const [loading, setLoading] = useState(true);

  const chartPalette = {
    blue: isDark ? '#60A5FA' : '#2563EB',
    green: isDark ? '#34D399' : '#10B981',
    amber: isDark ? '#FBBF24' : '#F59E0B',
    red: isDark ? '#FB7185' : '#EF4444',
    purple: isDark ? '#38BDF8' : '#0EA5E9',
    grid: isDark ? '#2A3B59' : '#E2E8F0',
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

  const activeBarTrackColors = [
    chartPalette.blue,
    chartPalette.green,
    chartPalette.amber,
    chartPalette.purple,
    '#06B6D4',
  ];

  useSearchDeepLink(navContext);

  useEffect(() => {
    const fetchDash = () =>
      Promise.all([
        apiRequest('/dashboard/admin'),
        apiRequest('/dpr/monitor').catch(() => ({ records: [] })),
      ])
        .then(([dashRes, dprRes]) => {
          setData(dashRes);
          setLatestDpr(dprRes?.records || []);
        })
        .catch(console.error)
        .finally(() => setLoading(false));

    fetchDash();

    let timer = null;
    const onDataChanged = (e) => {
      const scope = e.detail?.scope;
      if (!['dpr', 'attendance', 'leaves', 'users', 'projects', 'reconnect'].includes(scope)) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        Promise.all([
          apiRequest('/dashboard/admin'),
          apiRequest('/dpr/monitor').catch(() => ({ records: [] })),
        ])
          .then(([dashRes, dprRes]) => {
            setData(dashRes);
            setLatestDpr(dprRes?.records || []);
          })
          .catch(() => {});
      }, 350);
    };
    window.addEventListener('attendflow:data-changed', onDataChanged);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('attendflow:data-changed', onDataChanged);
    };
  }, []);

  if (loading || !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-14 bg-slate-200/70 rounded-[14px]" />
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="h-24 bg-slate-200/70 rounded-[14px]" />
          ))}
        </div>
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <div className="xl:col-span-6 h-80 bg-slate-200/70 rounded-[14px]" />
          <div className="xl:col-span-6 h-80 bg-slate-200/70 rounded-[14px]" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 h-72 bg-slate-200/70 rounded-[14px]" />
          <div className="lg:col-span-4 h-72 bg-slate-200/70 rounded-[14px]" />
          <div className="lg:col-span-4 h-72 bg-slate-200/70 rounded-[14px]" />
        </div>
      </div>
    );
  }

  const s = data.summary || {};
  const displayName = user?.full_name || user?.employee_name || 'Administrator';
  const trend = data.charts?.trend || [];
  const monthlyTrend = data.charts?.monthlyTrend || [];
  const statusBreakdown = data.charts?.statusBreakdown || [];
  const departmentStats = data.charts?.departmentStats || [];
  const projectStats = data.charts?.projectStats || [];
  const pendingLeaves = data.pendingLeaves || [];
  const recentActivity = data.recentActivity || [];
  const recentLogs =
    (data.recentAttendance && data.recentAttendance.length > 0
      ? data.recentAttendance
      : data.todayAttendance) || [];

  const monthlyPct = Number(Number(s.monthlyAttendancePct || 0).toFixed(2));
  const radialData = [
    { name: 'Attendance', value: Math.max(0, monthlyPct) },
    { name: 'Remaining', value: Math.max(0, 100 - monthlyPct) },
  ];
  const maxProjectMembers = Math.max(1, ...projectStats.map((p) => Number(p.members || 0)));

  const kpiCards = [
    {
      label: 'Total Employees',
      value: s.totalEmployees || 0,
      icon: Users,
      iconBg: 'bg-blue-50 text-[#2563EB] border-blue-200/70',
    },
    {
      label: 'Present Today',
      value: s.presentToday || 0,
      icon: CheckCircle2,
      iconBg: 'bg-emerald-50 text-[#10B981] border-emerald-200/70',
    },
    {
      label: 'Absent Today',
      value: s.absentToday || 0,
      icon: UserX,
      iconBg: 'bg-rose-50 text-[#EF4444] border-rose-200/70',
    },
    {
      label: 'On Leave',
      value: s.onLeave || 0,
      icon: CalendarOff,
      iconBg: 'bg-indigo-50 text-[#2563EB] border-indigo-200/70',
    },
    {
      label: 'Total Projects',
      value: s.totalProjects || 0,
      icon: FolderKanban,
      iconBg: 'bg-violet-50 text-violet-600 border-violet-200/70',
    },
  ];

  const totalStatusCount = statusBreakdown.reduce((acc, item) => acc + Number(item.value || 0), 0);

  return (
    <div className="space-y-6 animate-page-enter">
      {/* Header & Quick Actions Strip */}
      <div data-search-section="dashboard-header" className="app-card p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 relative overflow-hidden">
        <div aria-hidden="true" className="hidden lg:block absolute -right-10 -top-12 w-44 h-44 rounded-full bg-[#4F6DF5]/[0.06] pointer-events-none" />
        <div className="min-w-0 relative z-10">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A] tracking-tight">
              Admin Overview
            </h1>
            {/* <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-[#2563EB] border border-blue-200/70">
              <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB]" />
              {data.activeDate}
            </span>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-[#10B981] border border-emerald-200/70 tabular-nums">
              Today Rate: {s.attendancePercentage || 0}%
            </span> */}
          </div>
          <p className="text-xs sm:text-sm text-[#64748B] mt-1">
            Signed in as <span className="font-semibold text-[#0F172A]">{displayName}</span> 
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 relative z-10">
          <button
            type="button"
            onClick={() => onNavigate('admin-users')}
            className="btn-primary text-xs px-3.5"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Add User</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('admin-leaves')}
            className="btn-secondary text-xs px-3.5"
          >
            <FileCheck2 className="w-3.5 h-3.5 text-[#2563EB]" />
            <span>Manage Leaves</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('admin-reports')}
            className="btn-secondary text-xs px-3.5"
          >
            <BarChart3 className="w-3.5 h-3.5 text-[#10B981]" />
            <span>Reports &amp; Export</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('calendar')}
            className="btn-outline text-xs px-3.5"
          >
            <CalendarDays className="w-3.5 h-3.5 text-[#64748B]" />
            <span>Calendar</span>
          </button>
        </div>
      </div>

      {/* Row 1: 5 Enterprise KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4">
        {kpiCards.map((c, idx) => {
          const Icon = c.icon;
          return (
            <motion.div
              key={c.label}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24, delay: idx * 0.04, ease: EASE_PREMIUM }}
              className="app-card app-card-lift p-4 sm:p-5 flex items-center justify-between gap-3 min-w-0"
            >
              <div className="min-w-0">
                <div className="text-xs font-medium text-[#64748B] truncate">{c.label}</div>
                <div className="text-2xl font-bold text-[#0F172A] mt-1 tabular-nums">
                  <AnimatedCounter value={c.value} />
                </div>
              </div>
              <div
                className={`w-11 h-11 icon-3d-badge border flex items-center justify-center shrink-0 ${c.iconBg}`}
              >
                <Icon className="w-5 h-5" strokeWidth={1.9} />
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Row 2 (12-Col): Daily Attendance Trend (6) + Monthly Attendance Summary & Rate (6) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 sm:gap-6 items-stretch">
        {/* Chart 1: Attendance Trends */}
        <div data-search-section="attendance-trends" className="xl:col-span-6 app-card p-5 sm:p-6 flex flex-col min-w-0">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">Attendance Trends</h2>
              
            </div>
            <button
              type="button"
              onClick={() => onNavigate('admin-attendance')}
              className="text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] cursor-pointer shrink-0"
            >
              Logs →
            </button>
          </div>

          <div className="h-64 sm:h-72 flex-1 flex flex-col justify-center min-w-0">
            {trend.length === 0 ? (
              <EmptyState
                message="No Data Available"
                subtext="Daily attendance trend charts will populate once punch logs exist."
              />
            ) : (
              <ChartContainer className="h-64 sm:h-72">
                <AreaChart data={trend} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="adminPresentGrad" x1="0" y1="0" x2="0" y2="1">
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
                    tick={{ fontSize: 11, fill: chartPalette.axis }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '10px', color: chartPalette.axis }} />
                  <Area
                    type="monotone"
                    dataKey="present"
                    name="Present"
                    stroke={chartPalette.green}
                    strokeWidth={2.2}
                    fillOpacity={1}
                    fill="url(#adminPresentGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="absent"
                    name="Absent"
                    stroke={chartPalette.red}
                    strokeWidth={2}
                    fillOpacity={0}
                  />
                </AreaChart>
              </ChartContainer>
            )}
          </div>
        </div>

        {/* Chart 2: Monthly Attendance Summary */}
        <div className="xl:col-span-6 app-card p-5 sm:p-6 flex flex-col min-w-0">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">Monthly Attendance Summary</h2>
             
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <div className="px-2.5 py-1 rounded-[10px] bg-[#F8FAFC] dark:bg-[#1C2B45] border border-[#E2E8F0] dark:border-[#304363] text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] tabular-nums">
                {data.currentMonth || String(data.activeDate || '').slice(0, 7)} · {monthlyPct}% Rate
              </div>
              <div className="px-2.5 py-1 rounded-[10px] bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200/70 dark:border-blue-800/40 text-xs font-semibold text-[#2563EB] dark:text-[#93C5FD] tabular-nums">
                {Number(s.monthlyHours || 0).toFixed(1)} hrs
              </div>
            </div>
          </div>

          <div className="h-64 sm:h-72 flex-1 flex flex-col justify-center min-w-0">
            {monthlyTrend.length === 0 ? (
              <EmptyState
                message="No Data Available"
                subtext="Monthly summary bars will appear once monthly attendance records are captured."
              />
            ) : (
              <ChartContainer className="h-64 sm:h-72">
                <BarChart data={monthlyTrend} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartPalette.grid} vertical={false} />
                  <XAxis
                    dataKey="month"
                    tick={{ fontSize: 11, fill: chartPalette.axis }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: chartPalette.axis }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '10px', color: chartPalette.axis }} />
                  <Bar dataKey="present" name="Present" stackId="a" fill={chartPalette.green} barSize={22} />
                  <Bar dataKey="onLeave" name="On Leave" stackId="a" fill={chartPalette.blue} barSize={22} />
                  <Bar dataKey="absent" name="Absent" stackId="a" fill={chartPalette.red} barSize={22} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ChartContainer>
            )}
          </div>
        </div>
      </div>

      {/* Row 3 (12-Col): Attendance Breakdown (4) + Department Attendance (4) + Project-wise Attendance (4) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-stretch">
        {/* Chart 3: Attendance Breakdown Donut */}
        <div data-search-section="attendance-breakdown" className="lg:col-span-4 app-card p-5 sm:p-6 flex flex-col min-w-0">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-[#0F172A]">Attendance Breakdown</h3>
              <p className="text-[11px] text-[#64748B] mt-0.5">{data.activeDate} · {totalStatusCount} applicable staff</p>
            </div>
            <div className="w-9 h-9 icon-3d-badge bg-blue-50 border border-blue-200/70 text-[#2563EB] flex items-center justify-center shrink-0">
              <PieChartIcon className="w-4 h-4" />
            </div>
          </div>

          {totalStatusCount === 0 ? (
            <div className="flex-1 flex items-center justify-center min-h-[220px]">
              <EmptyState message="No Data Available" compact />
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
                    innerRadius={44}
                    outerRadius={68}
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
                      `${val} (${entry?.payload?.pct ?? 0}%)`,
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
                        ({item.pct !== undefined ? item.pct : totalStatusCount ? Number(((item.value / totalStatusCount) * 100).toFixed(2)) : 0}%)
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Chart 4: Department Attendance — Horizontal Stacked Bar Chart */}
        <div className="lg:col-span-4 app-card p-5 sm:p-6 flex flex-col min-w-0">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-[#0F172A]">Department Attendance</h3>
              <p className="text-[11px] text-[#64748B] mt-0.5">{data.activeDate} · Present / Absent / On Leave</p>
            </div>
            <div className="w-9 h-9 icon-3d-badge bg-blue-50 border border-blue-200/70 text-[#2563EB] flex items-center justify-center shrink-0">
              <Building2 className="w-4 h-4" />
            </div>
          </div>

          {departmentStats.length === 0 ? (
            <div className="flex-1 flex items-center justify-center min-h-[220px]">
              <EmptyState message="No Data Available" compact />
            </div>
          ) : (
            <div className="flex-1 flex flex-col justify-between gap-3">
              <ChartContainer className="h-44">
                <BarChart
                  layout="vertical"
                  data={departmentStats.slice(0, 6)}
                  margin={{ top: 4, right: 12, left: 4, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={chartPalette.grid} horizontal={false} />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{ fontSize: 10, fill: chartPalette.axis }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="department"
                    width={92}
                    tick={{ fontSize: 10, fill: chartPalette.axis }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => (String(v).length > 14 ? `${String(v).slice(0, 13)}…` : v)}
                  />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: '11px', color: chartPalette.axis }} />
                  <Bar dataKey="present" name="Present" stackId="dept" fill={chartPalette.green} barSize={14} />
                  <Bar dataKey="onLeave" name="On Leave" stackId="dept" fill={chartPalette.blue} barSize={14} />
                  <Bar dataKey="absent" name="Absent" stackId="dept" fill={chartPalette.red} barSize={14} radius={[0, 4, 4, 0]} />
                </BarChart>
              </ChartContainer>

              <div className="space-y-1.5 pt-2 border-t border-[#E2E8F0] max-h-28 overflow-y-auto">
                {departmentStats.map((dept) => (
                  <div key={dept.department} className="flex items-center justify-between text-xs gap-2">
                    <span className="font-medium text-[#0F172A] truncate">
                      {dept.department}{' '}
                      <span className="text-[#64748B]">({dept.employees} staff)</span>
                    </span>
                    <span className="font-bold text-[#10B981] tabular-nums shrink-0">
                      {dept.attendancePct}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Chart 5: Project-wise Staffing — Modern Horizontal Progress Bars (Blue/Teal) */}
        <div className="lg:col-span-4 app-card p-5 sm:p-6 flex flex-col min-w-0">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-[#0F172A]">Project-wise Staffing</h3>
              <p className="text-[11px] text-[#64748B] mt-0.5">Unique assigned employees per project</p>
            </div>
            <div className="w-9 h-9 icon-3d-badge bg-teal-50 border border-teal-200/70 text-teal-600 flex items-center justify-center shrink-0">
              <Briefcase className="w-4 h-4" />
            </div>
          </div>

          {projectStats.length === 0 ? (
            <div className="flex-1 flex items-center justify-center min-h-[220px]">
              <EmptyState message="No Data Available" compact />
            </div>
          ) : (
            <div className="flex-1 flex flex-col justify-start gap-3 overflow-y-auto max-h-72 pr-1">
              {projectStats.map((proj, idx) => {
                const widthPct = maxProjectMembers > 0 ? Math.max(4, Math.round((Number(proj.members || 0) / maxProjectMembers) * 100)) : 0;
                const barGradient =
                  idx % 2 === 0
                    ? 'linear-gradient(90deg, #2563EB, #0EA5E9)'
                    : 'linear-gradient(90deg, #0D9488, #06B6D4)';
                return (
                  <div key={`${proj.id || proj.name}-${idx}`} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0 flex items-center gap-1.5">
                        <span className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/50 text-[#2563EB] dark:text-[#93C5FD] text-[10px] font-bold shrink-0">
                          {proj.name}
                        </span>
                        <span className="font-medium text-[#0F172A] truncate" title={proj.fullName}>
                          {proj.fullName}
                        </span>
                      </div>
                      <span className="font-bold text-teal-700 dark:text-teal-300 tabular-nums shrink-0">
                        {proj.members} staff
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-[#1E2E4A] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${Number(proj.members || 0) === 0 ? 0 : widthPct}%`,
                          background: barGradient,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Row 4 (12-Col): Pending Leave Requests (5) + Recent Employee Activity (7) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-stretch">
        {/* Pending Leave Requests */}
        <div data-search-section="pending-leaves" className="lg:col-span-5 app-card p-5 sm:p-6 flex flex-col min-w-0">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-base font-semibold text-[#0F172A]">Pending Leave Requests</h3>
              
            </div>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-[#F59E0B] border border-amber-200/80 tabular-nums">
              {pendingLeaves.length} Pending
            </span>
          </div>

          <div className={`flex-1 space-y-2.5 ${pendingLeaves.length === 0 ? 'flex flex-col justify-center' : ''}`}>
            {pendingLeaves.length === 0 ? (
              <EmptyState
                message="No Pending Requests"
                subtext="All employee leave applications are currently processed."
                compact
              />
            ) : (
              pendingLeaves.slice(0, 5).map((lv) => (
                <div
                  key={lv.id}
                  className="p-3 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#0F172A] truncate">
                      {lv.employee_name}{' '}
                      <span className="text-[#64748B] font-medium">({lv.ps_number})</span>
                    </div>
                    <div className="text-[11px] text-[#64748B] mt-0.5 truncate">
                      {lv.leave_type} · {lv.start_date} → {lv.end_date} ({lv.days_count}d)
                    </div>
                  </div>
                  <StatusBadge status={lv.status} />
                </div>
              ))
            )}
          </div>

          <div className="pt-4 mt-4 border-t border-[#E2E8F0] flex justify-end">
            <button
              type="button"
              onClick={() => onNavigate('admin-leaves')}
              className="btn-primary text-xs px-4"
            >
              <span>Review Leave Queue</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Recent Employee Activity */}
        <div className="lg:col-span-7 app-card p-5 sm:p-6 flex flex-col min-w-0">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-base font-semibold text-[#0F172A]">Recent Employee Activity</h3>
              
            </div>
            <div className="w-9 h-9 icon-3d-badge bg-blue-50 border border-blue-200/70 text-[#2563EB] flex items-center justify-center shrink-0">
              <CalendarClock className="w-4 h-4" />
            </div>
          </div>

          <div className={`flex-1 space-y-3 ${recentActivity.length === 0 ? 'flex flex-col justify-center' : ''}`}>
            {recentActivity.length === 0 ? (
              <EmptyState message="No Records Found" subtext="Recent user events will appear here." compact />
            ) : (
              recentActivity.slice(0, 6).map((item) => (
                <div
                  key={item.id}
                  className="flex items-start gap-3 pb-3 border-b border-[#E2E8F0] last:border-b-0 last:pb-0"
                >
                  <ArrowRightCircle className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#0F172A] truncate">
                        {item.title}
                      </span>
                      <span className="text-[11px] font-medium text-[#64748B] shrink-0 tabular-nums">
                        {item.date}
                      </span>
                    </div>
                    <p className="text-xs text-[#64748B] mt-0.5 truncate">{item.detail}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Row 5: Latest Attendance Records Table */}
      <div className="app-card overflow-hidden min-w-0">
        <div className="px-5 py-4 sm:px-6 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#0F172A]">Latest Attendance Records</h2>
            
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('admin-reports')}
              className="btn-secondary text-xs px-3.5"
            >
              Export Reports
            </button>
            <button
              type="button"
              onClick={() => onNavigate('admin-attendance')}
              className="text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] transition-colors cursor-pointer shrink-0"
            >
              View All →
            </button>
          </div>
        </div>

        {latestDpr.length === 0 ? (
          <EmptyState
            plain
            compact
            message="No Records Found"
            subtext="Employee DPR attendance records will appear here."
          />
        ) : (
          <div tabIndex={0} role="region" aria-label="Latest DPR attendance records" className="table-scroll-region max-h-96">
            <table className="w-full min-w-[1160px] text-xs saas-table">
              <thead>
                <tr>
                  <th className="text-left">PS Number</th>
                  <th className="text-left">Employee Name</th>
                  <th className="text-left">Department</th>
                  <th className="text-left">Date</th>
                  <th className="text-left">Project</th>
                  <th className="text-left">Assigned Task</th>
                  <th className="text-left">Work Description</th>
                  <th className="text-left">Submitted Time</th>
                  <th className="text-left">Project Status</th>
                  <th className="text-right">Attendance Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#24344F]">
                {latestDpr.map((r) => {
                  const subTime = r.submitted_at
                    ? new Date(r.submitted_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                    : '-';
                  const tasksLabel = Array.isArray(r.tasks) && r.tasks.length > 0
                    ? r.tasks.map((t) => t.title).join(', ')
                    : '-';
                  return (
                    <tr key={`${r.user_id}-${r.report_date}`}>
                      <td className="font-bold text-[#2563EB] tabular-nums whitespace-nowrap">{r.ps_number || '-'}</td>
                      <td className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] whitespace-nowrap">{r.employee_name || '-'}</td>
                      <td className="text-[#64748B]">{r.department_name || '-'}</td>
                      <td className="text-[#64748B] tabular-nums whitespace-nowrap">{r.report_date || data.activeDate}</td>
                      <td className="text-[#334155] dark:text-[#CBD5E1]">{r.project_name || '-'}</td>
                      <td className="max-w-[160px] text-[#334155] dark:text-[#CBD5E1]">{tasksLabel}</td>
                      <td className="max-w-[260px] whitespace-pre-wrap text-[#334155] dark:text-[#E2E8F0]">{r.work_description || '-'}</td>
                      <td className="tabular-nums text-[#64748B] whitespace-nowrap">{subTime}</td>
                      <td className="font-medium text-[#334155] dark:text-[#CBD5E1] whitespace-nowrap">{r.project_status || '-'}</td>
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
