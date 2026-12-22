import React, { useEffect, useState } from 'react';
import {
  Users,
  CheckCircle2,
  UserX,
  CalendarOff,
  AlertTriangle,
  Clock4,
  Calendar,
  Download,
  CalendarClock,
  FileEdit,
  ArrowRight,
} from 'lucide-react';
import { apiRequest } from '../utils/api.js';
import { exportToExcel } from '../utils/exportUtils.js';
import AnimatedCounter from '../components/common/AnimatedCounter.jsx';
import { AttendanceTrendCard, AnalyticsChartsGrid } from '../components/dashboard/AnalyticsSection.jsx';
import EmployeeSummaryTable from '../components/dashboard/EmployeeSummaryTable.jsx';

export default function DashboardPage({ onNavigate, onViewEmployee }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedPeriod, setSelectedPeriod] = useState('Current Month');

  const fetchOverview = async () => {
    try {
      setLoading(true);
      const res = await apiRequest('/dashboard/overview');
      setData(res);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOverview();
  }, []);

  if (loading && !data) {
    return (
      <div className="space-y-5 animate-pulse">
        <div className="h-12 bg-slate-200/70 rounded-xl w-1/3" />
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="h-24 bg-slate-200/70 rounded-xl" />
          ))}
        </div>
        <div className="h-72 bg-slate-200/70 rounded-xl" />
      </div>
    );
  }

  const stats = data?.stats || {};
  const approvals = data?.approvals || {};
  const charts = data?.charts || {};
  const employeeSummary = data?.employeeSummary || [];
  const departments = data?.departments || [];

  const statCards = [
    {
      label: 'Total Employees',
      value: stats.totalEmployees || 0,
      icon: Users,
      iconBg: 'bg-blue-50 text-[#2563EB]',
    },
    {
      label: 'Present Today',
      value: stats.presentToday || 0,
      icon: CheckCircle2,
      iconBg: 'bg-emerald-50 text-emerald-600',
    },
    {
      label: 'Absent Today',
      value: stats.absentToday || 0,
      icon: UserX,
      iconBg: 'bg-slate-100 text-slate-600',
    },
    {
      label: 'On Leave',
      value: stats.onLeave || 0,
      icon: CalendarOff,
      iconBg: 'bg-violet-50 text-violet-600',
    },
    {
      label: 'Missed Attendance',
      value: stats.missedAttendance || 0,
      icon: AlertTriangle,
      iconBg: 'bg-rose-50 text-rose-600',
    },
    {
      label: 'Late Check-ins',
      value: stats.lateCheckIns || 0,
      icon: Clock4,
      iconBg: 'bg-amber-50 text-amber-600',
    },
  ];

  const handleQuickExport = () => {
    exportToExcel({
      filename: `AttendFlow_Overview_${data?.latestDate || 'Report'}.xlsx`,
      columns: ['Employee ID', 'Employee Name', 'Department', 'Check In', 'Check Out', 'Days Worked', 'Leave Days', 'Missed', 'Attendance %', 'Status'],
      rows: employeeSummary.map((r) => [
        r.employee_code,
        r.full_name,
        r.department_name,
        r.check_in_time || '-',
        r.check_out_time || '-',
        r.days_worked,
        r.leave_days,
        r.missed_attendance,
        `${r.attendance_pct}%`,
        r.status,
      ]),
    });
  };

  return (
    <div className="space-y-5">
      {/* Page Title & Actions (matching reference screenshot) */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold text-slate-900 tracking-tight leading-tight">
            Attendance Overview
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            A real-time view of your team&apos;s attendance, leaves, and exceptions as of {data?.latestDate || 'today'}.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative">
            <Calendar className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={selectedPeriod}
              onChange={(e) => setSelectedPeriod(e.target.value)}
              aria-label="Select reporting period"
              className="pl-9 pr-8 py-2 text-sm font-medium rounded-lg border border-slate-200 bg-white text-slate-800 shadow-xs focus:outline-none focus:border-[#2563EB]"
            >
              <option>Current Month</option>
              <option>Last 30 Days</option>
              <option>Quarter to Date</option>
            </select>
          </div>

          <button
            type="button"
            onClick={handleQuickExport}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold shadow-xs transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Export Report</span>
          </button>
        </div>
      </div>

      {/* 6 Top Statistics Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="app-card rounded-xl p-4 flex items-center gap-3.5 hover:border-slate-300 transition-all"
            >
              <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${card.iconBg}`}>
                <Icon className="w-5 h-5" strokeWidth={2} />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-medium text-slate-500 truncate">{card.label}</div>
                <div className="text-[26px] font-bold text-slate-900 leading-tight mt-0.5">
                  <AnimatedCounter value={card.value} />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Hero Row: Attendance Trend (2/3) + Needs Approval (1/3) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-8">
          <AttendanceTrendCard
            data={charts.attendanceTrend || []}
            dateRangeLabel={`${charts.attendanceTrend?.[0]?.shortDate || ''} – ${
              charts.attendanceTrend?.[charts.attendanceTrend.length - 1]?.shortDate || ''
            }`}
          />
        </div>

        <div className="xl:col-span-4 app-card rounded-xl p-5 flex flex-col">
          <div className="mb-4">
            <h2 className="text-[17px] font-bold text-slate-900">Needs Approval</h2>
            <p className="text-xs text-slate-500 mt-0.5">Items that require your review and action.</p>
          </div>

          <div className="space-y-3 flex-1 flex flex-col justify-between">
            {/* 1. Pending Leave Requests */}
            <div className="app-subcard rounded-xl p-3.5 hover:border-blue-200 transition-colors">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center shrink-0">
                    <CalendarClock className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-slate-900">Leave Requests</div>
                    <div className="text-xs text-slate-500">Pending approval from employees</div>
                  </div>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-violet-100 text-violet-700">
                  {approvals.pendingLeavesCount || 0}
                </span>
              </div>
              <div className="mt-2.5 flex justify-end">
                <button
                  type="button"
                  onClick={() => onNavigate('leaves')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] cursor-pointer"
                >
                  <span>Review Leave Requests</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* 2. Pending Missed Attendance Requests */}
            <div className="app-subcard rounded-xl p-3.5 hover:border-rose-200 transition-colors">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-slate-900">Missed Attendance</div>
                    <div className="text-xs text-slate-500">Attendance records with missing punches</div>
                  </div>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-700">
                  {approvals.pendingMissedCount || 0}
                </span>
              </div>
              <div className="mt-2.5 flex justify-end">
                <button
                  type="button"
                  onClick={() => onNavigate('missed')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] cursor-pointer"
                >
                  <span>Review Missed Attendance</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* 3. Pending Attendance Corrections */}
            <div className="app-subcard rounded-xl p-3.5 hover:border-amber-200 transition-colors">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#2563EB] flex items-center justify-center shrink-0">
                    <FileEdit className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-slate-900">Attendance Corrections</div>
                    <div className="text-xs text-slate-500">Pending check-in/out time adjustments</div>
                  </div>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-100 text-[#2563EB]">
                  {approvals.pendingCorrectionsCount || 0}
                </span>
              </div>
              <div className="mt-2.5 flex justify-end">
                <button
                  type="button"
                  onClick={() => onNavigate('missed')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] cursor-pointer"
                >
                  <span>Review Corrections</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Employee Attendance Table (immediately prominent like the reference UI) */}
      <EmployeeSummaryTable
        rows={employeeSummary}
        departments={departments}
        onViewDetails={onViewEmployee}
        title="Employee Attendance"
        subtitle="Real-time attendance summary for your workforce across departments."
      />

      {/* Interactive Recharts Analytics Suite (Monthly Summary, Leave Analysis, Employee Performance, Late Arrivals) */}
      <AnalyticsChartsGrid charts={charts} />
    </div>
  );
}
