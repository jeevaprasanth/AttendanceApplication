import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, FileText, RefreshCw, Download, ListChecks } from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import StatusBadge from '../common/StatusBadge.jsx';
import EmptyState from '../common/EmptyState.jsx';
import ActivityManagementModal from './ActivityManagementModal.jsx';

function fmtTime(ts) {
  if (!ts) return '-';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function getTodayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getCurrentMonthStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export default function DprMonitoringTab({ initialDate = '', initialEmployeeId = '' }) {
  const { showToast } = useToast();
  const [rangeMode, setRangeMode] = useState('daily'); // 'daily' | 'monthly'
  const [fromDate, setFromDate] = useState(() => initialDate || getTodayStr());
  const [toDate, setToDate] = useState(() => initialDate || getTodayStr());
  const [month, setMonth] = useState(() => getCurrentMonthStr());
  const [employeeId, setEmployeeId] = useState(() => (initialEmployeeId ? String(initialEmployeeId) : ''));
  const [departmentId, setDepartmentId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [records, setRecords] = useState([]);
  const [activityModalOpen, setActivityModalOpen] = useState(false);
  const [meta, setMeta] = useState({ cutoff_time: '21:00:00', timezone: 'Asia/Kolkata' });

  const [users, setUsers] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [projects, setProjects] = useState([]);

  // Apply deep-link parameters from DPR notifications
  useEffect(() => {
    if (initialDate) {
      setRangeMode('daily');
      setFromDate(initialDate);
      setToDate(initialDate);
    }
    if (initialEmployeeId) {
      setEmployeeId(String(initialEmployeeId));
    }
  }, [initialDate, initialEmployeeId]);

  useEffect(() => {
    apiRequest('/users')
      .then((res) => {
        setUsers((res.users || []).filter((u) => u.role_name === 'USER'));
        setDepartments(res.departments || []);
        setProjects(res.projects || []);
      })
      .catch(() => {});
  }, []);

  const loadMonitor = useCallback(async (override = null) => {
    const modeVal = override?.rangeMode ?? rangeMode;
    const fromVal = override?.fromDate ?? fromDate;
    const toVal = override?.toDate ?? toDate;
    const monthVal = override?.month ?? month;
    const empVal = override?.employeeId ?? employeeId;
    const deptVal = override?.departmentId ?? departmentId;
    const projVal = override?.projectId ?? projectId;
    const statusVal = override?.statusFilter ?? statusFilter;

    if (modeVal === 'daily' && fromVal && toVal && fromVal > toVal) {
      showToast('From Date cannot be after To Date.', 'error');
      setRecords([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const q = new URLSearchParams();
      if (modeVal === 'monthly') {
        if (monthVal) q.set('month', monthVal);
      } else {
        if (fromVal) q.set('from', fromVal);
        if (toVal) q.set('to', toVal);
      }
      if (empVal) q.set('employeeId', empVal);
      if (deptVal) q.set('departmentId', deptVal);
      if (projVal) q.set('projectId', projVal);
      if (statusVal && statusVal !== 'ALL') q.set('status', statusVal);

      const endpoint = modeVal === 'monthly' ? '/dpr/monthly' : '/dpr/monitor';
      const res = await apiRequest(`${endpoint}?${q.toString()}`);
      setRecords(res?.records || []);
      setMeta({ cutoff_time: res?.cutoff_time || '21:00:00', timezone: res?.timezone || 'Asia/Kolkata' });
    } catch (err) {
      showToast(err?.message || 'Failed to load DPR attendance records.', 'error');
    } finally {
      setLoading(false);
    }
  }, [rangeMode, fromDate, toDate, month, employeeId, departmentId, projectId, statusFilter, showToast]);

  useEffect(() => {
    loadMonitor();
    let timer = null;
    const onSync = (e) => {
      if (!['dpr', 'attendance', 'leaves', 'users', 'regularizations', 'reconnect'].includes(e.detail?.scope)) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => loadMonitor(), 350);
    };
    window.addEventListener('attendflow:data-changed', onSync);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('attendflow:data-changed', onSync);
    };
  }, [loadMonitor]);

  // Reset ALL filters to initial defaults AND immediately fetch latest records from MySQL
  const handleResetAndRefresh = () => {
    const today = getTodayStr();
    const curMonth = getCurrentMonthStr();
    setFromDate(today);
    setToDate(today);
    setMonth(curMonth);
    setEmployeeId('');
    setDepartmentId('');
    setProjectId('');
    setStatusFilter('ALL');
    setSearch('');
    loadMonitor({
      rangeMode,
      fromDate: today,
      toDate: today,
      month: curMonth,
      employeeId: '',
      departmentId: '',
      projectId: '',
      statusFilter: 'ALL',
    });
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return records;
    return records.filter(
      (r) =>
        (r.employee_name || '').toLowerCase().includes(q) ||
        (r.ps_number || '').toLowerCase().includes(q) ||
        (r.department_name || '').toLowerCase().includes(q) ||
        (r.project_name || '').toLowerCase().includes(q) ||
        (r.project_status || '').toLowerCase().includes(q) ||
        (r.work_description || '').toLowerCase().includes(q) ||
        (r.tasks || []).some((t) => (t.title || '').toLowerCase().includes(q))
    );
  }, [records, search]);

  const handleExportCsv = () => {
    if (!filtered.length) return;
    const header = [
      'PS Number',
      'Employee Name',
      'Department',
      'Date',
      'Project',
      'Assigned Task',
      'Work Description',
      'Submitted Time',
      'Project Status',
      'Today Task Status',
      'Activity',
      'Attendance Status',
    ];
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = filtered.map((r) => [
      r.ps_number || '-',
      r.employee_name || '-',
      r.department_name || '-',
      r.report_date || '-',
      r.project_name || '-',
      r.tasks?.length ? r.tasks.map((t) => t.title).join('; ') : '-',
      r.work_description || '-',
      fmtTime(r.submitted_at),
      r.project_status || '-',
      r.today_task_status || '-',
      r.activity_name || '-',
      r.attendance_status || '-',
    ]);
    const csv = [header.map(esc).join(','), ...rows.map((row) => row.map(esc).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `DPR_Attendance_${rangeMode === 'monthly' ? month : `${fromDate}_to_${toDate}`}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="app-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-[10px] border border-[#E2E8F0] dark:border-[#304363] bg-slate-50 dark:bg-[#0F172A]/40 p-1 gap-1">
            <button
              type="button"
              onClick={() => setRangeMode('daily')}
              className={`px-3 py-1.5 rounded-[8px] text-xs font-semibold cursor-pointer ${
                rangeMode === 'daily'
                  ? 'bg-[#2563EB] text-white shadow-xs'
                  : 'text-[#64748B] hover:text-[#0F172A] dark:hover:text-white'
              }`}
            >
              Daily DPR View
            </button>
            <button
              type="button"
              onClick={() => setRangeMode('monthly')}
              className={`px-3 py-1.5 rounded-[8px] text-xs font-semibold cursor-pointer ${
                rangeMode === 'monthly'
                  ? 'bg-[#2563EB] text-white shadow-xs'
                  : 'text-[#64748B] hover:text-[#0F172A] dark:hover:text-white'
              }`}
            >
              Monthly Attendance Records
            </button>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-[#64748B]">
            <span>Cutoff: <strong>{String(meta.cutoff_time).slice(0, 5)}</strong> ({meta.timezone})</span>
            <button
              type="button"
              onClick={() => setActivityModalOpen(true)}
              className="btn-secondary h-8 px-3 text-xs inline-flex items-center gap-1"
            >
              <ListChecks className="w-3.5 h-3.5 text-[#2563EB]" />
              Manage Activities
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filtered.length === 0}
              className="btn-secondary h-8 px-3 text-xs inline-flex items-center gap-1 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={handleResetAndRefresh}
              title="Reset all filters and reload latest records"
              className="btn-secondary h-8 px-3 text-xs inline-flex items-center gap-1"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5">
          {rangeMode === 'monthly' ? (
            <div className="lg:col-span-2">
              <input
                type="month"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                aria-label="Filter by month"
                className="saas-input h-9 text-xs w-full"
              />
            </div>
          ) : (
            <>
              <input
                type="date"
                value={fromDate}
                max={toDate || undefined}
                onChange={(e) => setFromDate(e.target.value)}
                aria-label="From Date"
                title="From Date"
                className="saas-input h-9 text-xs"
              />
              <input
                type="date"
                value={toDate}
                min={fromDate || undefined}
                onChange={(e) => setToDate(e.target.value)}
                aria-label="To Date"
                title="To Date"
                className="saas-input h-9 text-xs"
              />
            </>
          )}

          <select value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} aria-label="Filter by employee" className="saas-input h-9 text-xs">
            <option value="">All Employees</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>{u.ps_number} — {u.employee_name}</option>
            ))}
          </select>

          <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} aria-label="Filter by department" className="saas-input h-9 text-xs">
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>

          <select value={projectId} onChange={(e) => setProjectId(e.target.value)} aria-label="Filter by project" className="saas-input h-9 text-xs">
            <option value="">All Projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.project_code} — {p.project_name}</option>
            ))}
          </select>

          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status" className="saas-input h-9 text-xs">
            <option value="ALL">All Statuses</option>
            <option value="Present">Present</option>
            <option value="Pending">Pending</option>
            <option value="Absent">Absent</option>
            <option value="On Leave">On Leave</option>
            <option value="Holiday">Holiday</option>
            <option value="WOFF">WOFF</option>
          </select>

          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, PS, task, work..."
            className="saas-input h-9 text-xs"
          />
        </div>
      </div>

      <div className="app-card overflow-hidden">
        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs text-[#64748B]">
            <Loader2 className="w-4 h-4 animate-spin text-[#2563EB]" />
            Loading DPR attendance records...
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-8">
            <EmptyState message="No DPR Records" subtext="Try another date range or filter." />
          </div>
        ) : (
          <div className="table-scroll-region max-h-[600px]">
            <table className="saas-table min-w-[1220px] text-xs">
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
                  <th className="text-left">Today Task Status</th>
                  <th className="text-left">Activity</th>
                  <th className="text-right">Attendance Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#24344F]">
                {filtered.map((r) => (
                  <tr key={`${r.user_id}-${r.report_date}`}>
                    <td className="font-bold text-[#2563EB] tabular-nums whitespace-nowrap">{r.ps_number || '-'}</td>
                    <td className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] whitespace-nowrap">{r.employee_name || '-'}</td>
                    <td className="text-[#475569] dark:text-[#CBD5E1]">{r.department_name || '-'}</td>
                    <td className="tabular-nums text-[#475569] dark:text-[#CBD5E1] whitespace-nowrap">{r.report_date}</td>
                    <td className="text-[#475569] dark:text-[#CBD5E1]">{r.project_name || '-'}</td>
                    <td className="max-w-[180px]">
                      {r.tasks?.length ? (
                        <div className="flex flex-wrap gap-1">
                          {r.tasks.map((t) => (
                            <span
                              key={t.task_id}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/50 text-[#2563EB] dark:text-[#93C5FD] text-[10px] font-semibold"
                              title={t.due_date ? `Due: ${String(t.due_date).slice(0, 10)}` : ''}
                            >
                              <FileText className="w-2.5 h-2.5" />
                              {t.title}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-[#94A3B8]">-</span>
                      )}
                    </td>
                    <td className="max-w-[280px] whitespace-pre-wrap text-[#334155] dark:text-[#E2E8F0]">
                      {r.work_description || '-'}
                    </td>
                    <td className="tabular-nums text-[#64748B] whitespace-nowrap">{fmtTime(r.submitted_at)}</td>
                    <td className="font-medium text-[#334155] dark:text-[#CBD5E1] whitespace-nowrap">{r.project_status || '-'}</td>
                    <td className="font-medium text-[#334155] dark:text-[#CBD5E1] whitespace-nowrap">{r.today_task_status || '-'}</td>
                    <td className="text-[#475569] dark:text-[#CBD5E1] whitespace-nowrap">{r.activity_name || '-'}</td>
                    <td className="text-right whitespace-nowrap">
                      <StatusBadge status={r.attendance_status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <ActivityManagementModal
        open={activityModalOpen}
        onClose={() => setActivityModalOpen(false)}
      />
    </div>
  );
}
