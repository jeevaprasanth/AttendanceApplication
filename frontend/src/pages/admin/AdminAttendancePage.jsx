import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarCheck2, Filter, Search, CheckCircle2, Clock3, AlertTriangle, ClipboardList } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import { apiRequest } from '../../utils/api.js';
import { useTheme } from '../../context/ThemeContext.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import PaginationBar from '../../components/common/PaginationBar.jsx';
import AdminRegularizationsPanel from '../../components/admin/AdminRegularizationsPanel.jsx';
import { formatHoursMinutes } from '../../utils/formatDuration.js';
import EmptyState from '../../components/common/EmptyState.jsx';
import ChartContainer from '../../components/common/ChartContainer.jsx';
import { useSearchDeepLink } from '../../utils/useSearchDeepLink.js';

const VIEW_MODES = [
  { id: 'all', label: 'All Attendance' },
  { id: 'today', label: "Today's Attendance" },
  { id: 'absent', label: 'Absent Employees' },
  { id: 'regularizations', label: 'Missed Punch Requests' },
];

export default function AdminAttendancePage({ navContext }) {
  const { scheme } = useTheme();
  const isDark = scheme === 'dark';
  const [mode, setMode] = useState('all');
  const [dateFilter, setDateFilter] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [records, setRecords] = useState([]);
  const [users, setUsers] = useState([]);
  const [projects, setProjects] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [page, setPage] = useState(1);
  const pageSize = 10;

  useEffect(() => {
    apiRequest('/users')
      .then((res) => {
        setUsers((res.users || []).filter((u) => u.role_name === 'USER'));
        setProjects(res.projects || []);
        setDepartments(res.departments || []);
      })
      .catch(console.error);
  }, []);

  useSearchDeepLink(navContext, (ctx) => {
    if (ctx.mode) setMode(ctx.mode);
    if (ctx.date !== undefined) setDateFilter(ctx.date);
    if (ctx.search !== undefined) setSearchQuery(ctx.search);
    setEmployeeId('');
    setProjectId('');
    setDepartmentId('');
    setPage(1);
  });

  const loadAttendance = useCallback(() => {
    const qs = new URLSearchParams();
    if (mode !== 'all') qs.set('filterMode', mode);
    if (dateFilter) qs.set('date', dateFilter);
    if (employeeId) qs.set('userId', employeeId);
    if (projectId) qs.set('projectId', projectId);
    if (departmentId) qs.set('departmentId', departmentId);

    apiRequest(`/attendance?${qs.toString()}`)
      .then((res) => {
        setRecords(res.records || []);
        setPage(1);
      })
      .catch(console.error);
  }, [mode, dateFilter, employeeId, projectId, departmentId]);

  useEffect(() => {
    loadAttendance();
  }, [loadAttendance]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return records;
    return records.filter(
      (r) =>
        (r.employee_name || '').toLowerCase().includes(q) ||
        (r.ps_number || '').toLowerCase().includes(q) ||
        (r.department_name || '').toLowerCase().includes(q)
    );
  }, [records, searchQuery]);

  const summaryCards = useMemo(() => {
    const presentCount = filteredRecords.filter(
      (r) => ['On Time', 'Present', 'Late', 'Early Exit', 'Early Logout'].includes(r.attendance_status)
    ).length;
    const leaveCount = filteredRecords.filter((r) => r.attendance_status === 'On Leave').length;
    const absentCount = filteredRecords.filter((r) => r.attendance_status === 'Absent').length;
    return [
      { label: 'Total Records', value: filteredRecords.length, icon: ClipboardList, tone: 'bg-blue-50 text-[#2563EB] border-blue-200/70' },
      { label: 'Present', value: presentCount, icon: CheckCircle2, tone: 'bg-emerald-50 text-[#10B981] border-emerald-200/70' },
      { label: 'On Leave', value: leaveCount, icon: Clock3, tone: 'bg-indigo-50 text-[#2563EB] border-indigo-200/70' },
      { label: 'Absent', value: absentCount, icon: AlertTriangle, tone: 'bg-rose-50 text-[#EF4444] border-rose-200/70' },
    ];
  }, [filteredRecords]);

  const statusChart = useMemo(() => {
    if (filteredRecords.length === 0) return [];
    const counts = {};
    for (const r of filteredRecords) {
      counts[r.attendance_status] = (counts[r.attendance_status] || 0) + 1;
    }
    return Object.entries(counts).map(([status, count]) => ({ status, count }));
  }, [filteredRecords]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = filteredRecords.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="space-y-6 animate-page-enter">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A] tracking-tight">Attendance Management</h1>
        
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {summaryCards.map((st) => {
          const Icon = st.icon;
          return (
            <div key={st.label} className="app-card app-card-lift p-4 sm:p-5 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-[#64748B]">{st.label}</p>
                <p className="text-2xl font-bold text-[#0F172A] mt-1 tabular-nums">{st.value}</p>
              </div>
              <div className={`w-11 h-11 icon-3d-badge border flex items-center justify-center shrink-0 ${st.tone}`}>
                <Icon className="w-5 h-5" />
              </div>
            </div>
          );
        })}
      </div>

      {/* View Mode Tabs */}
      <div className="app-card p-1.5 flex flex-wrap gap-1.5">
        {VIEW_MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setMode(m.id)}
            className={`flex-1 sm:flex-none px-3.5 py-2 rounded-[10px] text-xs font-semibold transition-all duration-200 cursor-pointer whitespace-nowrap ${
              mode === m.id
                ? 'bg-[#2563EB] text-white shadow-xs'
                : 'text-[#64748B] hover:text-[#0F172A] hover:bg-slate-100/80'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {mode === 'regularizations' ? (
        <AdminRegularizationsPanel onReviewed={loadAttendance} />
      ) : (
        <>
      {/* Filters + Breakdown Chart */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-7 min-w-0 app-card p-4 sm:p-5 h-full flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
              <Filter className="w-4 h-4 text-[#2563EB]" />
              <span>Filter Attendance Records</span>
            </div>
            {(dateFilter || employeeId || projectId || departmentId || searchQuery) && (
              <button
                type="button"
                onClick={() => {
                  setDateFilter('');
                  setEmployeeId('');
                  setProjectId('');
                  setDepartmentId('');
                  setSearchQuery('');
                }}
                className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
              >
                Clear Filters
              </button>
            )}
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search employee name, PS number, department, or reason..."
              className="saas-input pl-10"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              aria-label="Filter by Date"
              className="saas-input text-xs font-medium"
            />
            <select
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              aria-label="Filter by Employee"
              className="saas-input text-xs font-medium"
            >
              <option value="">All Employees</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>{u.ps_number} — {u.employee_name}</option>
              ))}
            </select>
            <select
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              aria-label="Filter by Project"
              className="saas-input text-xs font-medium"
            >
              <option value="">All Projects</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.project_code} — {p.project_name}</option>
              ))}
            </select>
            <select
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              aria-label="Filter by Department"
              className="saas-input text-xs font-medium"
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="xl:col-span-5 min-w-0 app-card p-4 sm:p-5 h-full flex flex-col justify-between">
          <div className="text-xs font-semibold text-[#0F172A] mb-2">Status Distribution (Filtered)</div>
          <div className="h-32 sm:h-36 flex flex-col justify-center min-w-0">
            {statusChart.length === 0 ? (
              <EmptyState message="No Data Available" compact />
            ) : (
              <ChartContainer className="h-32 sm:h-36">
                <BarChart data={statusChart} margin={{ top: 4, right: 8, left: -24, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#2A3B59' : '#E2E8F0'} vertical={false} />
                  <XAxis dataKey="status" tick={{ fontSize: 10, fill: isDark ? '#A8B6CC' : '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: isDark ? '#A8B6CC' : '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '12px',
                      border: `1px solid ${isDark ? '#304363' : '#E2E8F0'}`,
                      backgroundColor: isDark ? '#162238' : '#FFFFFF',
                      color: isDark ? '#F8FAFC' : '#111827',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" name="Records" fill={isDark ? '#5B7CFA' : '#2563EB'} radius={[4, 4, 0, 0]} barSize={24} />
                </BarChart>
              </ChartContainer>
            )}
          </div>
        </div>
      </div>

      {/* Attendance Table */}
      <div className="app-card overflow-hidden min-w-0">
        <div className="px-4 py-3.5 sm:px-6 sm:py-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarCheck2 className="w-4 h-4 text-[#2563EB]" />
            <span className="text-[15px] font-semibold text-[#0F172A]">
              {VIEW_MODES.find((v) => v.id === mode)?.label}
            </span>
          </div>
          <span className="text-xs font-semibold text-[#64748B]">{filteredRecords.length} record(s)</span>
        </div>

        {pageRows.length === 0 ? (
          <EmptyState
            plain
            compact
            message="No Records Found"
            subtext="Adjust date, employee, project, or department filters to inspect attendance."
          />
        ) : (
          <div tabIndex={0} role="region" aria-label="Attendance records" className="table-scroll-region max-h-[540px]">
            <table className="w-full min-w-[1040px] text-sm saas-table">
              <thead>
                <tr>
                  <th className="px-5 py-3.5 text-left">Date</th>
                  <th className="px-5 py-3.5 text-left">PS Number</th>
                  <th className="px-5 py-3.5 text-left">Employee</th>
                  <th className="px-5 py-3.5 text-left">Department</th>
                  <th className="px-5 py-3.5 text-left">Project Name</th>
                  <th className="px-5 py-3.5 text-left">Punch In</th>
                  <th className="px-5 py-3.5 text-left">Punch Out</th>
                  <th className="px-5 py-3.5 text-center">Working Hours</th>
                  <th className="px-5 py-3.5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pageRows.map((r) => (
                  <tr key={r.id} data-search-row={`att-${r.id}`}>
                    <td className="px-5 py-3.5 font-medium text-[#0F172A] whitespace-nowrap">{r.attendance_date}</td>
                    <td className="px-5 py-3.5 font-bold text-xs text-[#2563EB]">{r.ps_number}</td>
                    <td className="px-5 py-3.5 font-semibold text-[#0F172A]">{r.employee_name}</td>
                    <td className="px-5 py-3.5 text-xs text-[#64748B]">{r.department_name}</td>
                    <td className="px-5 py-3.5 text-xs font-medium text-[#0F172A] dark:text-[#E2E8F0]">
                      {r.recorded_project_name || 'Not Assigned'}
                    </td>
                    <td className="px-5 py-3.5 font-medium tabular-nums">{r.punch_in_time || '—'}</td>
                    <td className="px-5 py-3.5 font-medium tabular-nums">{r.punch_out_time || '—'}</td>
                    <td className="px-5 py-3.5 text-center font-semibold tabular-nums">
                      {formatHoursMinutes(r.total_working_hours)}
                    </td>
                    <td className="px-5 py-3.5 text-right"><StatusBadge status={r.attendance_status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <PaginationBar
          page={safePage}
          totalPages={totalPages}
          totalItems={filteredRecords.length}
          pageSize={pageSize}
          onPageChange={setPage}
        />
      </div>
        </>
      )}
    </div>
  );
}
