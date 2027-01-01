import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Edit2,
  FileText,
  Landmark,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { apiRequest } from '../utils/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useConfirm } from '../context/ConfirmContext.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';
import EmptyState from '../components/common/EmptyState.jsx';
import CenteredModal from '../components/common/CenteredModal.jsx';
import ModalDialog from '../components/common/ModalDialog.jsx';
import PaginationBar from '../components/common/PaginationBar.jsx';
import { useSearchDeepLink } from '../utils/useSearchDeepLink.js';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const HOLIDAY_PAGE_SIZE = 10;

const LEGEND_ITEMS = [
  { key: 'present', label: 'Present', dot: 'bg-[#10B981]' },
  { key: 'absent', label: 'Absent', dot: 'bg-rose-500' },
  { key: 'leave', label: 'Approved Leave', dot: 'bg-[#2563EB]' },
  { key: 'pending_leave', label: 'Pending Leave', dot: 'bg-purple-500' },
  { key: 'holiday', label: 'Company Holiday', dot: 'bg-amber-500' },
  { key: 'gujarat_holiday', label: 'Gujarat Govt Holiday', dot: 'bg-pink-500' },
  { key: 'weekly_off', label: 'Weekly Off', dot: 'bg-slate-400' },
  { key: 'today', label: 'Today', dot: 'bg-cyan-500' },
];

const CELL_STYLES = {
  present: {
    box: 'border-emerald-300 bg-gradient-to-br from-emerald-50 to-emerald-100/60 hover:border-emerald-400 dark:border-emerald-500/40 dark:from-emerald-500/18 dark:to-emerald-500/8 dark:hover:border-emerald-400/70',
    dot: 'bg-[#10B981] dark:bg-[#34D399]',
    text: 'text-emerald-800 dark:text-[#34D399]',
  },
  absent: {
    box: 'border-rose-300 bg-gradient-to-br from-rose-50 to-rose-100/60 hover:border-rose-400 dark:border-rose-500/40 dark:from-rose-500/18 dark:to-rose-500/8 dark:hover:border-rose-400/70',
    dot: 'bg-rose-500 dark:bg-[#FB7185]',
    text: 'text-rose-800 dark:text-[#FB7185]',
  },
  leave: {
    box: 'border-blue-300 bg-gradient-to-br from-blue-50 to-indigo-50/70 hover:border-blue-400 dark:border-[#5B7CFA]/45 dark:from-[#5B7CFA]/20 dark:to-[#5B7CFA]/10 dark:hover:border-[#5B7CFA]/75',
    dot: 'bg-[#2563EB] dark:bg-[#5B7CFA]',
    text: 'text-[#1D4ED8] dark:text-[#7290FF]',
  },
  pending_leave: {
    box: 'border-purple-300 bg-gradient-to-br from-purple-50 to-fuchsia-50/60 hover:border-purple-400 dark:border-purple-500/40 dark:from-purple-500/18 dark:to-purple-500/8 dark:hover:border-purple-400/70',
    dot: 'bg-purple-500 dark:bg-purple-400',
    text: 'text-purple-800 dark:text-purple-300',
  },
  weekly_off: {
    box: 'border-slate-300/80 bg-gradient-to-br from-slate-100 to-slate-200/50 hover:border-slate-400 dark:border-[#304363] dark:from-[#1C2B45] dark:to-[#162238] dark:hover:border-[#5B7CFA]/45',
    dot: 'bg-slate-400 dark:bg-[#94A3B8]',
    text: 'text-slate-600 dark:text-[#A8B6CC]',
  },
  holiday: {
    box: 'border-amber-300 bg-gradient-to-br from-amber-50 to-orange-100/60 hover:border-amber-400 dark:border-amber-500/45 dark:from-amber-500/20 dark:to-amber-500/10 dark:hover:border-amber-400/70',
    dot: 'bg-amber-500 dark:bg-[#FBBF24]',
    text: 'text-amber-800 dark:text-[#FBBF24]',
  },
  gujarat_holiday: {
    box: 'border-pink-300 bg-gradient-to-br from-pink-50 to-rose-50/70 hover:border-pink-400 dark:border-pink-500/45 dark:from-pink-500/18 dark:to-pink-500/8 dark:hover:border-pink-400/70',
    dot: 'bg-pink-500 dark:bg-pink-400',
    text: 'text-pink-800 dark:text-pink-300',
  },
  upcoming: {
    box: 'border-slate-200/90 bg-gradient-to-br from-white to-blue-50/40 hover:border-blue-300 dark:border-[#2A3B59] dark:from-[#17253D] dark:to-[#1A2942] dark:hover:border-[#5B7CFA]/50',
    dot: 'bg-slate-300 dark:bg-[#475569]',
    text: 'text-[#64748B] dark:text-[#A8B6CC]',
  },
  pending: {
    box: 'border-orange-300 bg-gradient-to-br from-orange-50 to-amber-100/60 hover:border-orange-400 dark:border-orange-500/40 dark:from-orange-500/18 dark:to-orange-500/8 dark:hover:border-orange-400/70',
    dot: 'bg-orange-500 dark:bg-orange-400',
    text: 'text-orange-800 dark:text-orange-300',
  },
};

function normalizeCategory(raw) {
  if (raw === 'late' || raw === 'early_exit') return 'present';
  return raw || 'upcoming';
}

function normalizeLabel(dayObj) {
  if (!dayObj) return '';
  if (dayObj.category === 'late' || dayObj.category === 'early_exit') return 'Present';
  if (dayObj.statusLabel === 'On Time') return 'Present';
  return dayObj.statusLabel;
}

function getCurrentMonthStr() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function shiftMonth(monthStr, delta) {
  const [y, m] = monthStr.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatReadableHolidayDate(isoDate) {
  if (!isoDate) return '—';
  const dt = new Date(`${String(isoDate).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return isoDate;
  return dt.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export default function CalendarPage({ navContext }) {
  const { isAdmin } = useAuth();
  const { showToast } = useToast();
  const { confirm } = useConfirm();

  const [month, setMonth] = useState(getCurrentMonthStr);
  const [selectedUserId, setSelectedUserId] = useState(() => (isAdmin ? 'ALL' : ''));
  const [data, setData] = useState(null);
  const [holidays, setHolidays] = useState([]);
  const [gujaratInfo, setGujaratInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedDay, setSelectedDay] = useState(null);
  const [selectedDayDpr, setSelectedDayDpr] = useState(null);

  useEffect(() => {
    if (!selectedDay?.date || isAdmin && selectedUserId === 'ALL') {
      setSelectedDayDpr(null);
      return;
    }
    let cancelled = false;
    const qs = new URLSearchParams({ date: selectedDay.date });
    if (isAdmin && selectedUserId && selectedUserId !== 'ALL') {
      qs.set('userId', String(selectedUserId));
    }
    apiRequest(`/dpr/day-details?${qs.toString()}`)
      .then((res) => {
        if (!cancelled) setSelectedDayDpr(res);
      })
      .catch(() => {
        if (!cancelled) setSelectedDayDpr(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedDay?.date, selectedUserId, isAdmin]);

  // Integrated Holidays Search + Admin CRUD Modal State
  const [holidaySearch, setHolidaySearch] = useState('');
  const [holidayPage, setHolidayPage] = useState(1);
  const [holidayModalOpen, setHolidayModalOpen] = useState(false);
  const [editingHolidayId, setEditingHolidayId] = useState(null);
  const [savingHoliday, setSavingHoliday] = useState(false);
  const [holidayForm, setHolidayForm] = useState({
    holiday_name: '',
    holiday_date: '',
    description: '',
  });

  // Holiday Policy Modal (Admin)
  const [gujaratPolicyOpen, setGujaratPolicyOpen] = useState(false);
  const [selectedGujaratDates, setSelectedGujaratDates] = useState([]);
  const [savingGujaratPolicy, setSavingGujaratPolicy] = useState(false);

  const [yearNum, monthNum] = month.split('-').map(Number);

  const loadCalendarAndHolidays = async (targetMonth = month, targetUserId = selectedUserId) => {
    setLoading(true);
    try {
      const targetYear = Number(String(targetMonth).slice(0, 4)) || new Date().getFullYear();
      const qs = new URLSearchParams({ month: targetMonth });
      if (isAdmin) {
        qs.set('userId', targetUserId || 'ALL');
      }
      const [calRes, holRes] = await Promise.all([
        apiRequest(`/attendance/calendar?${qs.toString()}`),
        apiRequest(`/holidays?year=${targetYear}`),
      ]);
      setData(calRes);
      setHolidays(holRes.holidays || calRes.holidays || []);
      setGujaratInfo(holRes.gujaratHolidays || calRes.gujaratHolidays || null);
    } catch (err) {
      showToast(err.message || 'Failed to load calendar & holiday data', 'error');
    } finally {
      setLoading(false);
    }
  };

  useSearchDeepLink(navContext, (ctx) => {
    if (ctx.month) setMonth(ctx.month);
    if (ctx.search !== undefined) setHolidaySearch(ctx.search);
    if (ctx.action === 'create' && isAdmin) {
      setEditingHolidayId(null);
      setHolidayForm({ holiday_name: '', holiday_date: '', description: '' });
      setHolidayModalOpen(true);
    }
  });

  useEffect(() => {
    if (isAdmin && !selectedUserId) {
      setSelectedUserId('ALL');
    }
  }, [isAdmin, selectedUserId]);

  useEffect(() => {
    loadCalendarAndHolidays(month, isAdmin ? selectedUserId || 'ALL' : '');

    let timer = null;
    const onDataChanged = (e) => {
      const scope = e.detail?.scope;
      if (!['dpr', 'attendance', 'leaves', 'holidays', 'users', 'reconnect'].includes(scope)) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        loadCalendarAndHolidays(month, isAdmin ? selectedUserId || 'ALL' : '');
      }, 350);
    };
    window.addEventListener('attendflow:data-changed', onDataChanged);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('attendflow:data-changed', onDataChanged);
    };
  }, [month, selectedUserId, isAdmin]);

  const isAllUsersView = Boolean(isAdmin && (data?.mode === 'all' || selectedUserId === 'ALL'));
  const summary = data?.summary || {};
  const days = data?.days || [];
  const employees = data?.employees || [];
  const leadingBlanks = days.length > 0 ? days[0].weekday : 0;

  const monthLabel = new Date(yearNum, monthNum - 1, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const nowDate = new Date();
  const todayStr = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, '0')}-${String(nowDate.getDate()).padStart(2, '0')}`;

  const upcomingHolidays = useMemo(
    () => holidays.filter((h) => String(h.holiday_date || '').slice(0, 10) >= todayStr),
    [holidays, todayStr]
  );

  const observedHolidayDateSet = useMemo(
    () => new Set(holidays.map((h) => String(h.holiday_date || '').slice(0, 10))),
    [holidays]
  );

  const filteredHolidays = useMemo(() => {
    const q = holidaySearch.trim().toLowerCase();
    if (!q) return holidays;
    return holidays.filter(
      (h) =>
        (h.holiday_name || '').toLowerCase().includes(q) ||
        (h.holiday_date || '').toLowerCase().includes(q) ||
        (h.description || '').toLowerCase().includes(q)
    );
  }, [holidays, holidaySearch]);

  useEffect(() => {
    setHolidayPage(1);
  }, [holidaySearch]);

  const totalHolidayPages = Math.max(1, Math.ceil(filteredHolidays.length / HOLIDAY_PAGE_SIZE));
  const safeHolidayPage = Math.min(holidayPage, totalHolidayPages);
  const pagedHolidays = filteredHolidays.slice(
    (safeHolidayPage - 1) * HOLIDAY_PAGE_SIZE,
    safeHolidayPage * HOLIDAY_PAGE_SIZE
  );

  const openCreateHolidayModal = (defaultDate = '') => {
    setEditingHolidayId(null);
    setHolidayForm({
      holiday_name: '',
      holiday_date: defaultDate || '',
      description: '',
    });
    setHolidayModalOpen(true);
  };

  const openEditHolidayModal = (h) => {
    setEditingHolidayId(h.id);
    setHolidayForm({
      holiday_name: h.holiday_name || '',
      holiday_date: String(h.holiday_date || '').slice(0, 10),
      description: h.description || '',
    });
    setHolidayModalOpen(true);
  };

  const handleSaveHoliday = async (e) => {
    e.preventDefault();
    if (savingHoliday) return;
    setSavingHoliday(true);
    try {
      if (editingHolidayId) {
        await apiRequest(`/holidays/${editingHolidayId}`, {
          method: 'PATCH',
          body: JSON.stringify(holidayForm),
        });
        showToast(`Holiday "${holidayForm.holiday_name}" updated.`, 'success');
      } else {
        await apiRequest('/holidays', {
          method: 'POST',
          body: JSON.stringify(holidayForm),
        });
        showToast(`Holiday "${holidayForm.holiday_name}" added to calendar.`, 'success');
      }
      setHolidayModalOpen(false);
      setSelectedDay(null);
      await loadCalendarAndHolidays(month, selectedUserId);
    } catch (err) {
      showToast(err.message || 'Failed to save holiday', 'error');
    } finally {
      setSavingHoliday(false);
    }
  };

  const handleDeleteHoliday = async (h) => {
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
      setSelectedDay(null);
      await loadCalendarAndHolidays(month, selectedUserId);
      showToast(`Holiday "${h.holiday_name}" removed.`, 'info');
    } catch (err) {
      showToast(err.message || 'Failed to delete holiday', 'error');
    }
  };

  const openGujaratPolicyModal = () => {
    const currentObserved = (gujaratInfo?.holidays || [])
      .filter((gh) => observedHolidayDateSet.has(gh.holiday_date))
      .map((gh) => gh.holiday_date);
    setSelectedGujaratDates(currentObserved);
    setGujaratPolicyOpen(true);
  };

  const toggleGujaratDate = (dateStr) => {
    setSelectedGujaratDates((prev) =>
      prev.includes(dateStr) ? prev.filter((d) => d !== dateStr) : [...prev, dateStr]
    );
  };

  const handleSaveGujaratPolicy = async (e) => {
    e.preventDefault();
    if (savingGujaratPolicy) return;
    setSavingGujaratPolicy(true);
    try {
      await apiRequest('/holidays/gujarat-policy', {
        method: 'PUT',
        body: JSON.stringify({
          year: yearNum,
          selectedDates: selectedGujaratDates,
        }),
      });
      setGujaratPolicyOpen(false);
      await loadCalendarAndHolidays(month, selectedUserId);
      showToast(`Holiday policy for ${yearNum} updated.`, 'success');
    } catch (err) {
      showToast(err.message || 'Failed to update holiday policy', 'error');
    } finally {
      setSavingGujaratPolicy(false);
    }
  };

  const statTiles = isAllUsersView
    ? [
        {
          label: 'Total Users',
          value: summary.totalUsers ?? 0,
          color: 'text-[#2563EB] dark:text-[#7290FF]',
          accent: 'border-l-4 border-l-[#2563EB]',
        },
        {
          label: 'Working Days',
          value: summary.workingDays ?? 0,
          color: 'text-[#0F172A] dark:text-white',
          accent: 'border-l-4 border-l-slate-500',
        },
        {
          label: 'Present Days',
          value: summary.presentDays ?? 0,
          color: 'text-[#10B981] dark:text-[#34D399]',
          accent: 'border-l-4 border-l-[#10B981]',
        },
        {
          label: 'Remaining Days',
          value: summary.remainingDays ?? 0,
          color: 'text-rose-600 dark:text-[#FB7185]',
          accent: 'border-l-4 border-l-rose-500',
        },
        {
          label: 'Company Holidays',
          value: summary.companyHolidays ?? 0,
          color: 'text-amber-600 dark:text-[#FBBF24]',
          accent: 'border-l-4 border-l-amber-500',
        },
        {
          label: 'Overall Attendance %',
          value: `${summary.attendancePercentage ?? 0}%`,
          color: 'text-cyan-600 dark:text-cyan-300',
          accent: 'border-l-4 border-l-cyan-500',
        },
      ]
    : [
        {
          label: 'Working Days',
          value: summary.totalWorkingDays ?? 0,
          color: 'text-[#0F172A] dark:text-white',
          accent: 'border-l-4 border-l-slate-500',
        },
        {
          label: 'Present Days',
          value: summary.totalPresentDays ?? 0,
          color: 'text-[#10B981] dark:text-[#34D399]',
          accent: 'border-l-4 border-l-[#10B981]',
        },
        {
          label: 'Absent Days',
          value: summary.totalAbsentDays ?? 0,
          color: 'text-rose-600 dark:text-[#FB7185]',
          accent: 'border-l-4 border-l-rose-500',
        },
        {
          label: 'Approved Leaves',
          value: summary.totalLeaveDays ?? 0,
          color: 'text-[#2563EB] dark:text-[#7290FF]',
          accent: 'border-l-4 border-l-[#2563EB]',
        },
        {
          label: 'Company Holidays',
          value: summary.totalUniqueCompanyHolidays ?? summary.totalOfficialHolidays ?? 0,
          color: 'text-amber-600 dark:text-[#FBBF24]',
          accent: 'border-l-4 border-l-amber-500',
        },
        {
          label: 'Attendance %',
          value: `${summary.attendancePercentage ?? 0}%`,
          color: 'text-cyan-600 dark:text-cyan-300',
          accent: 'border-l-4 border-l-cyan-500',
        },
      ];

  const selectedDayHolidays = useMemo(() => {
    if (!selectedDay) return [];
    if (Array.isArray(selectedDay.holidays) && selectedDay.holidays.length > 0) {
      return selectedDay.holidays;
    }
    return selectedDay.officialHoliday ? [selectedDay.officialHoliday] : [];
  }, [selectedDay]);

  const gujaratHolidaysInMonth = useMemo(() => {
    return (gujaratInfo?.holidays || []).filter((h) => String(h.holiday_date).startsWith(month));
  }, [gujaratInfo, month]);

  return (
    <div className="space-y-6 animate-page-enter">
      {/* Header Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A] dark:text-[#F8FAFC] tracking-tight">
            Attendance &amp; Holiday Calendar
          </h1>
          <p className="text-xs sm:text-sm text-[#64748B] dark:text-[#A8B6CC] mt-0.5">
            {isAllUsersView
              ? ''
              : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {isAdmin && (
            <select
              value={selectedUserId}
              onChange={(e) => {
                setSelectedDay(null);
                setSelectedUserId(e.target.value);
              }}
              aria-label="Select Employee Calendar"
              className="saas-input h-[40px] w-full sm:w-64 text-xs font-semibold"
            >
              <option value="ALL">All Users</option>
              {employees.map((emp) => (
                <option key={emp.id} value={String(emp.id)}>
                  {emp.ps_number} — {emp.full_name || emp.employee_name}
                </option>
              ))}
            </select>
          )}

          <div className="inline-flex items-center h-[40px] gap-1 bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#304363] rounded-xl px-1 shadow-xs">
            <button
              type="button"
              onClick={() => setMonth((m) => shiftMonth(m, -1))}
              aria-label="Previous month"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[#64748B] dark:text-[#A8B6CC] hover:text-[#0F172A] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1C2B45] transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <input
              type="month"
              value={month}
              onChange={(e) => e.target.value && setMonth(e.target.value)}
              aria-label="Select Month"
              className="text-xs font-semibold text-[#0F172A] dark:text-white bg-transparent px-2 py-1 focus:outline-none cursor-pointer"
            />
            <button
              type="button"
              onClick={() => setMonth((m) => shiftMonth(m, 1))}
              aria-label="Next month"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[#64748B] dark:text-[#A8B6CC] hover:text-[#0F172A] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1C2B45] transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {isAdmin && (
            <>
              <button
                type="button"
                onClick={openGujaratPolicyModal}
                className="inline-flex items-center justify-center gap-1.5 h-[40px] px-3.5 rounded-[10px] border border-pink-200 dark:border-pink-500/35 bg-pink-50 dark:bg-pink-500/15 hover:bg-pink-100 dark:hover:bg-pink-500/25 text-pink-700 dark:text-pink-300 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap"
              >
                <Landmark className="w-3.5 h-3.5 shrink-0" />
                <span>Holiday Policy</span>
              </button>

              <button
                type="button"
                onClick={() => openCreateHolidayModal('')}
                className="btn-primary h-[40px] text-xs px-3.5 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Add Holiday</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Unverified Year Configuration Notice */}
      {gujaratInfo && !gujaratInfo.verified && (
        <div className="rounded-2xl border border-pink-200 dark:border-pink-500/30 bg-pink-50/80 dark:bg-pink-500/10 px-4 py-3 text-xs text-pink-800 dark:text-pink-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-2">
            <Landmark className="w-4 h-4 text-pink-600 dark:text-pink-300 shrink-0" />
            <span>{gujaratInfo.message}</span>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={() => openCreateHolidayModal(`${yearNum}-01-01`)}
              className="text-xs font-semibold text-pink-700 dark:text-pink-300 underline shrink-0 cursor-pointer"
            >
              + Add Holiday Manually
            </button>
          )}
        </div>
      )}

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3 items-stretch">
        {statTiles.map((st) => (
          <div
            key={st.label}
            className={`app-card app-card-lift p-3.5 h-full min-h-[76px] flex flex-col justify-between min-w-0 ${st.accent}`}
          >
            <div className="text-[11px] font-medium text-[#64748B] dark:text-[#A8B6CC] truncate">
              {st.label}
            </div>
            <div className={`text-xl font-bold mt-1.5 leading-none tabular-nums ${st.color}`}>{st.value}</div>
          </div>
        ))}
      </div>

      {/* Calendar Board */}
      <div className="app-card p-4 sm:p-6 space-y-5 min-w-0">
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3 pb-4 border-b border-[#E2E8F0] dark:border-[#304363]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 icon-3d-badge bg-blue-50 dark:bg-[#1C2B45] border border-blue-100 dark:border-[#304363] text-[#2563EB] flex items-center justify-center shrink-0">
              {isAllUsersView ? <Users className="w-4 h-4" /> : <CalendarDays className="w-4 h-4" />}
            </div>
            <div>
              <h2 className="text-base font-bold text-[#0F172A] dark:text-white">{monthLabel}</h2>
              <p className="text-xs text-[#64748B] dark:text-[#A8B6CC]">
                {isAllUsersView
                  ? `All Eligible Active Employees (${summary.totalUsers ?? 0})`
                  : `${data?.employee?.full_name || data?.employee?.employee_name || 'Employee'} (${data?.employee?.ps_number || '—'})`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
            {LEGEND_ITEMS.map((item) => (
              <div
                key={item.key}
                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#64748B] dark:text-[#A8B6CC]"
              >
                <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${item.dot}`} />
                <span>{item.label}</span>
              </div>
            ))}
          </div>
        </div>

        {loading && !data ? (
          <div className="h-96 rounded-2xl bg-slate-100 dark:bg-[#1C2B45] animate-pulse" />
        ) : days.length === 0 ? (
          <EmptyState message="No Data Available" subtext="Calendar data could not be loaded for this month." />
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[680px]">
              {/* Weekday Headers */}
              <div className="grid grid-cols-7 gap-2 mb-2">
                {WEEKDAYS.map((wd) => (
                  <div
                    key={wd}
                    className={`text-center text-xs font-bold uppercase tracking-wider py-2 rounded-lg ${
                      wd === 'Sun' || wd === 'Sat'
                        ? 'text-[#2563EB] bg-blue-50/70 dark:bg-[#1C2B45] dark:text-[#7290FF]'
                        : 'text-[#64748B] bg-[#F8FAFC] dark:bg-[#162238] dark:text-[#A8B6CC]'
                    }`}
                  >
                    {wd}
                  </div>
                ))}
              </div>

              {/* Calendar Grid */}
              <div className="grid grid-cols-7 gap-2">
                {Array.from({ length: leadingBlanks }).map((_, i) => (
                  <div key={`blank-${i}`} className="min-h-[104px] rounded-xl bg-transparent" />
                ))}

                {days.map((dayObj) => {
                  const isToday = dayObj.date === todayStr;
                  const isSelected = selectedDay?.date === dayObj.date;
                  const hasCompanyHoliday = Boolean(dayObj.officialHoliday);
                  const hasGujaratHoliday = Boolean(dayObj.gujaratHoliday);

                  if (isAllUsersView) {
                    const c = dayObj.counts || {};
                    let cellCategory = 'upcoming';
                    if (dayObj.isWeeklyOff) cellCategory = 'weekly_off';
                    else if (hasCompanyHoliday) cellCategory = 'holiday';
                    else if (hasGujaratHoliday) cellCategory = 'gujarat_holiday';
                    else if (c.present > 0) cellCategory = 'present';
                    else if (c.pendingCount > 0 || dayObj.pendingCount > 0) cellCategory = 'pending';
                    else if (c.approvedLeave > 0) cellCategory = 'leave';
                    else if (c.absent > 0) cellCategory = 'absent';

                    const st = CELL_STYLES[cellCategory] || CELL_STYLES.upcoming;

                    return (
                      <button
                        key={dayObj.date}
                        type="button"
                        onClick={() => setSelectedDay(dayObj)}
                        className={`min-h-[108px] p-2.5 rounded-[14px] border text-left flex flex-col justify-between transition-all duration-200 cursor-pointer hover:-translate-y-0.5 hover:shadow-md ${
                          st.box
                        } ${isToday ? 'ring-2 ring-cyan-500 ring-offset-1 dark:ring-offset-[#0B1120]' : ''} ${
                          isSelected ? 'ring-2 ring-indigo-500' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 w-full">
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-bold text-[#0F172A] dark:text-white tabular-nums">
                              {dayObj.day}
                            </span>
                            {isToday && (
                              <span className="px-1.5 py-0.5 rounded bg-cyan-500 text-white text-[9px] font-bold uppercase">
                                Today
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {hasCompanyHoliday && (
                              <span title={`Company Holiday: ${dayObj.officialHoliday.holiday_name}`} className="w-2 h-2 rounded-full bg-amber-500" />
                            )}
                            {hasGujaratHoliday && (
                              <span title={`Gujarat Holiday: ${dayObj.gujaratHoliday.holiday_name}`} className="w-2 h-2 rounded-full bg-pink-500" />
                            )}
                            {c.pendingLeave > 0 && (
                              <span title={`Pending Leave: ${c.pendingLeave}`} className="w-2 h-2 rounded-full bg-purple-500" />
                            )}
                            {dayObj.isWeeklyOff && (
                              <span title={dayObj.weeklyOffReason} className="w-2 h-2 rounded-full bg-slate-400" />
                            )}
                          </div>
                        </div>

                        <div className="space-y-1 w-full mt-1.5">
                          {dayObj.isWeeklyOff && (
                            <div className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-[#24344F] text-[9.5px] font-semibold text-slate-700 dark:text-slate-300 truncate">
                              Weekly Off
                            </div>
                          )}
                          {hasCompanyHoliday && (
                            <div className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-500/20 text-[9.5px] font-semibold text-amber-800 dark:text-amber-300 truncate">
                              {dayObj.officialHoliday.holiday_name}
                            </div>
                          )}
                          {hasGujaratHoliday && (
                            <div className="px-1.5 py-0.5 rounded bg-pink-100 dark:bg-pink-500/20 text-[9.5px] font-semibold text-pink-800 dark:text-pink-300 truncate">
                              GJ: {dayObj.gujaratHoliday.holiday_name}
                            </div>
                          )}
                          {!dayObj.isWeeklyOff && !hasCompanyHoliday && (
                            <div className="flex flex-wrap gap-1">
                              <span className="px-1.5 py-0.5 rounded bg-emerald-100/90 dark:bg-emerald-500/20 text-[9.5px] font-bold text-emerald-800 dark:text-emerald-300 tabular-nums">
                                P: {c.present || 0}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-rose-100/90 dark:bg-rose-500/20 text-[9.5px] font-bold text-rose-800 dark:text-rose-300 tabular-nums">
                                A: {c.absent || 0}
                              </span>
                              {(c.approvedLeave || 0) > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-blue-100/90 dark:bg-blue-500/20 text-[9.5px] font-bold text-blue-800 dark:text-blue-300 tabular-nums">
                                  L: {c.approvedLeave}
                                </span>
                              )}
                              {(c.pendingLeave || 0) > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-purple-100/90 dark:bg-purple-500/20 text-[9.5px] font-bold text-purple-800 dark:text-purple-300 tabular-nums">
                                  Req: {c.pendingLeave}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  }

                  const cat = normalizeCategory(dayObj.category);
                  const hasLeave = Boolean(dayObj.leaveDetails);
                  const hasPendingLeave = Boolean(dayObj.pendingLeaveDetails);
                  const visualCat =
                    cat === 'upcoming' && hasGujaratHoliday
                      ? 'gujarat_holiday'
                      : cat === 'upcoming' && hasPendingLeave
                      ? 'pending_leave'
                      : cat;
                  const st = CELL_STYLES[visualCat] || CELL_STYLES.upcoming;
                  const label = normalizeLabel(dayObj);

                  return (
                    <button
                      key={dayObj.date}
                      type="button"
                      onClick={() => setSelectedDay(dayObj)}
                      className={`min-h-[104px] p-2.5 rounded-[14px] border text-left flex flex-col justify-between transition-all duration-200 cursor-pointer hover:-translate-y-0.5 hover:shadow-md ${
                        st.box
                      } ${isToday ? 'ring-2 ring-cyan-500 ring-offset-1 dark:ring-offset-[#0B1120]' : ''} ${
                        isSelected ? 'ring-2 ring-indigo-500' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 w-full">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-bold text-[#0F172A] dark:text-white tabular-nums">
                            {dayObj.day}
                          </span>
                          {isToday && (
                            <span className="px-1.5 py-0.5 rounded bg-cyan-500 text-white text-[9px] font-bold uppercase">
                              Today
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {hasCompanyHoliday && cat !== 'holiday' && (
                            <span
                              title={`Company Holiday: ${dayObj.officialHoliday.holiday_name}`}
                              className="w-2 h-2 rounded-full bg-amber-500"
                            />
                          )}
                          {hasGujaratHoliday && (
                            <span
                              title={`Gujarat Govt Holiday: ${dayObj.gujaratHoliday.holiday_name}`}
                              className="w-2 h-2 rounded-full bg-pink-500"
                            />
                          )}
                          {hasLeave && cat !== 'leave' && (
                            <span
                              title={`Approved Leave: ${dayObj.leaveDetails.leave_type}`}
                              className="w-2 h-2 rounded-full bg-[#2563EB]"
                            />
                          )}
                          {hasPendingLeave && (
                            <span
                              title={`Pending Leave: ${dayObj.pendingLeaveDetails.leave_type}`}
                              className="w-2 h-2 rounded-full bg-purple-500"
                            />
                          )}
                          <span className={`w-2.5 h-2.5 rounded-full ${st.dot}`} />
                        </div>
                      </div>

                      <div className="space-y-1 w-full mt-1">
                        <div className={`text-[10px] font-bold leading-tight line-clamp-2 ${st.text}`}>
                          {label}
                        </div>

                        {hasCompanyHoliday && cat !== 'holiday' && (
                          <div className="px-1.5 py-0.5 rounded bg-amber-100/90 dark:bg-amber-500/20 text-[9.5px] font-semibold text-amber-800 dark:text-amber-300 truncate">
                            {dayObj.officialHoliday.holiday_name}
                          </div>
                        )}

                        {hasGujaratHoliday && (
                          <div className="px-1.5 py-0.5 rounded bg-pink-100/90 dark:bg-pink-500/20 text-[9.5px] font-semibold text-pink-800 dark:text-pink-300 truncate">
                            GJ: {dayObj.gujaratHoliday.holiday_name}
                          </div>
                        )}

                        {hasLeave && cat !== 'leave' && (
                          <div className="px-1.5 py-0.5 rounded bg-blue-100/90 dark:bg-blue-500/20 text-[9.5px] font-semibold text-blue-700 dark:text-blue-300 truncate">
                            {dayObj.leaveDetails.leave_type}
                          </div>
                        )}

                        {hasPendingLeave && (
                          <div className="px-1.5 py-0.5 rounded bg-purple-100/90 dark:bg-purple-500/20 text-[9.5px] font-semibold text-purple-800 dark:text-purple-300 truncate">
                            Pending: {dayObj.pendingLeaveDetails.leave_type}
                          </div>
                        )}

                        {dayObj.punchInTime && (
                          <div className="text-[10px] font-medium text-[#64748B] dark:text-[#A8B6CC] tabular-nums truncate">
                            {dayObj.punchInTime.slice(0, 5)}
                            {dayObj.punchOutTime ? `–${dayObj.punchOutTime.slice(0, 5)}` : ''}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Gujarat Government Holidays Summary Strip for Selected Month/Year */}
      {gujaratInfo?.verified && (
        <div className="app-card p-4 sm:p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="flex items-center gap-2">
              <Landmark className="w-4 h-4 text-pink-600 dark:text-pink-400 shrink-0" />
              <h2 className="text-sm sm:text-base font-semibold text-[#0F172A] dark:text-white">
                Gujarat Government Public Holidays ({yearNum})
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-pink-50 dark:bg-pink-500/15 text-pink-700 dark:text-pink-300 border border-pink-200 dark:border-pink-500/35">
                {gujaratInfo.holidays.length} Verified
              </span>
            </div>
            <span className="text-[11px] text-[#64748B] dark:text-[#A8B6CC]">
              {gujaratInfo.sourceNotification}
            </span>
          </div>

          {gujaratHolidaysInMonth.length === 0 ? (
            <p className="text-xs text-[#64748B] dark:text-[#A8B6CC]">
              No Gujarat Government public holidays fall in {monthLabel}.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {gujaratHolidaysInMonth.map((gh) => {
                const observed = observedHolidayDateSet.has(gh.holiday_date);
                return (
                  <div
                    key={gh.holiday_date}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-pink-200 dark:border-pink-500/35 bg-pink-50/70 dark:bg-pink-500/12 text-xs"
                  >
                    <span className="font-bold text-pink-700 dark:text-pink-300 tabular-nums">
                      {gh.holiday_date}
                    </span>
                    <span className="font-medium text-[#0F172A] dark:text-white">{gh.holiday_name}</span>
                    {observed ? (
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 text-[10px] font-semibold">
                        Company Observed
                      </span>
                    ) : (
                      <span className="px-1.5 py-0.5 rounded bg-white/80 dark:bg-[#1C2B45] text-[#64748B] dark:text-[#A8B6CC] text-[10px] font-medium">
                        State Info Only
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Company Holidays Table Section */}
      <div className="app-card overflow-hidden min-w-0">
        <div className="p-4 sm:p-5 border-b border-[#E2E8F0] dark:border-[#304363] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
              <h2 className="text-base font-semibold text-[#0F172A] dark:text-white">
                Company Holidays ({filteredHolidays.length})
              </h2>
              {upcomingHolidays.length > 0 && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/35">
                  {upcomingHolidays.length} Upcoming
                </span>
              )}
            </div>
            
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={holidaySearch}
                onChange={(e) => setHolidaySearch(e.target.value)}
                placeholder="Search holiday name or date..."
                className="saas-input pl-9"
              />
            </div>
            {isAdmin && (
              <button
                type="button"
                onClick={() => openCreateHolidayModal('')}
                className="btn-primary text-xs px-3.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Holiday</span>
              </button>
            )}
          </div>
        </div>

        {pagedHolidays.length === 0 ? (
          <EmptyState
            plain
            compact
            message={holidays.length === 0 ? 'No Company Holidays Configured' : 'No Records Found'}
            subtext={
              holidays.length === 0
                ? isAdmin
                  ? 'Click "Add Holiday" or "Holiday Policy" to configure company non-working holidays.'
                  : 'No company holidays are currently scheduled.'
                : 'No holidays match your current search filter.'
            }
          />
        ) : (
          <div className="table-scroll-region">
            <table className="saas-table min-w-[640px]">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Holiday Name</th>
                  <th>Source</th>
                  <th>Description</th>
                  {isAdmin && <th className="text-right">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {pagedHolidays.map((h) => {
                  const isUpcoming = String(h.holiday_date || '').slice(0, 10) >= todayStr;
                  const isGujObserved = h.holiday_type === 'GUJARAT_OBSERVED';
                  return (
                    <tr key={h.id} data-search-row={`holiday-${h.id}`}>
                      <td className="whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-xs text-[#2563EB] bg-blue-50 dark:bg-[#1C2B45] border border-blue-100 dark:border-[#304363] px-2 py-0.5 rounded-md tabular-nums">
                            {h.holiday_date}
                          </span>
                          {isUpcoming && (
                            <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/15 border border-amber-200/80 dark:border-amber-500/35 px-1.5 py-0.5 rounded">
                              Upcoming
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="font-semibold text-[#0F172A] dark:text-white">{h.holiday_name}</td>
                      <td>
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-md text-[10.5px] font-semibold ${
                            isGujObserved
                              ? 'bg-pink-50 dark:bg-pink-500/15 text-pink-700 dark:text-pink-300 border border-pink-200 dark:border-pink-500/35'
                              : 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/35'
                          }`}
                        >
                          {isGujObserved ? 'Gujarat Observed' : 'Company Holiday'}
                        </span>
                      </td>
                      <td className="text-xs text-[#64748B] dark:text-[#A8B6CC]">{h.description || '—'}</td>
                      {isAdmin && (
                        <td className="text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              title="Edit holiday"
                              onClick={() => openEditHolidayModal(h)}
                              className="btn-icon hover:text-[#2563EB] hover:bg-blue-50"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              title="Delete holiday"
                              onClick={() => handleDeleteHoliday(h)}
                              className="btn-icon hover:text-[#EF4444] hover:bg-rose-50"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <PaginationBar
          page={safeHolidayPage}
          totalPages={totalHolidayPages}
          totalItems={filteredHolidays.length}
          pageSize={HOLIDAY_PAGE_SIZE}
          onPageChange={setHolidayPage}
        />
      </div>

      {/* Selected Day Details Modal */}
      <CenteredModal
        open={Boolean(selectedDay)}
        title={selectedDay ? `Calendar Details — ${selectedDay.date}` : ''}
        subtitle={
          selectedDay
            ? new Date(`${selectedDay.date}T00:00:00`).toLocaleDateString('en-US', {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
                year: 'numeric',
              })
            : ''
        }
        titleId="calendar-day-title"
        onClose={() => setSelectedDay(null)}
        closeOnBackdrop={true}
        maxWidthClass="max-w-[620px]"
      >
        {selectedDay && (
          <>
            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              {isAllUsersView ? (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="app-subcard p-3 text-center">
                      <div className="text-[11px] font-medium text-[#64748B]">Eligible Users</div>
                      <div className="text-base font-bold text-[#0F172A] dark:text-white mt-0.5 tabular-nums">
                        {selectedDay.counts?.totalEligible ?? 0}
                      </div>
                    </div>
                    <div className="app-subcard p-3 text-center border-emerald-200 dark:border-emerald-500/30">
                      <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">Present</div>
                      <div className="text-base font-bold text-emerald-700 dark:text-emerald-300 mt-0.5 tabular-nums">
                        {selectedDay.counts?.present ?? 0}
                      </div>
                    </div>
                    <div className="app-subcard p-3 text-center border-rose-200 dark:border-rose-500/30">
                      <div className="text-[11px] font-medium text-rose-700 dark:text-rose-300">Absent</div>
                      <div className="text-base font-bold text-rose-700 dark:text-rose-300 mt-0.5 tabular-nums">
                        {selectedDay.counts?.absent ?? 0}
                      </div>
                    </div>
                    <div className="app-subcard p-3 text-center border-blue-200 dark:border-blue-500/30">
                      <div className="text-[11px] font-medium text-blue-700 dark:text-blue-300">Approved Leave</div>
                      <div className="text-base font-bold text-blue-700 dark:text-blue-300 mt-0.5 tabular-nums">
                        {selectedDay.counts?.approvedLeave ?? 0}
                      </div>
                    </div>
                  </div>

                  {/* Employee Breakdown Lists (Read-Only) */}
                  {[
                    {
                      key: 'present',
                      title: 'Present Employees',
                      badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300',
                      items: selectedDay.employees?.present || [],
                    },
                    {
                      key: 'approvedLeave',
                      title: 'Approved Leave Employees',
                      badge: 'bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-300',
                      items: selectedDay.employees?.approvedLeave || [],
                    },
                    {
                      key: 'absent',
                      title: 'Absent Employees',
                      badge: 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300',
                      items: selectedDay.employees?.absent || [],
                    },
                    {
                      key: 'pendingLeave',
                      title: 'Pending Leave Requests',
                      badge: 'bg-purple-100 text-purple-800 dark:bg-purple-500/20 dark:text-purple-300',
                      items: selectedDay.employees?.pendingLeave || [],
                    },
                  ]
                    .filter((sec) => sec.items.length > 0)
                    .map((sec) => (
                      <div key={sec.key} className="app-subcard p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-[#0F172A] dark:text-white">{sec.title}</span>
                          <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${sec.badge}`}>
                            {sec.items.length}
                          </span>
                        </div>
                        <div className="max-h-36 overflow-y-auto space-y-1">
                          {sec.items.map((emp) => (
                            <div
                              key={`${sec.key}-${emp.id}`}
                              className="flex items-center justify-between gap-2 text-xs py-1 border-b border-slate-100 dark:border-[#24344F] last:border-b-0"
                            >
                              <span className="font-medium text-[#0F172A] dark:text-white truncate">
                                {emp.employee_name} ({emp.ps_number})
                              </span>
                              <span className="text-[11px] text-[#64748B] dark:text-[#A8B6CC] shrink-0">
                                {emp.punchInTime
                                  ? `${emp.punchInTime.slice(0, 5)}${emp.punchOutTime ? `–${emp.punchOutTime.slice(0, 5)}` : ''}`
                                  : emp.leaveType || emp.department_name || '—'}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                </>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl bg-[#F8FAFC] dark:bg-[#1C2B45] border border-[#E2E8F0] dark:border-[#304363]">
                    <span className="text-xs font-semibold text-[#64748B] dark:text-[#A8B6CC]">
                      Attendance Status
                    </span>
                    <StatusBadge status={selectedDay.attendanceStatus} />
                  </div>

                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="app-subcard p-3 text-center">
                        <div className="text-[11px] font-medium text-[#64748B]">Selected Date</div>
                        <div className="text-sm font-bold text-[#0F172A] dark:text-white mt-1 tabular-nums">
                          {selectedDay.date}
                        </div>
                      </div>
                      <div className="app-subcard p-3 text-center">
                        <div className="text-[11px] font-medium text-[#64748B]">Attendance Status</div>
                        <div className="mt-1 flex justify-center">
                          <StatusBadge
                            status={
                              selectedDayDpr?.attendance_status ||
                              (selectedDay.isWeeklyOff
                                ? 'WOFF'
                                : selectedDay.officialHoliday
                                  ? 'Holiday'
                                  : selectedDay.leaveDetails
                                    ? 'On Leave'
                                    : selectedDay.statusLabel || 'Pending')
                            }
                          />
                        </div>
                      </div>
                      <div className="app-subcard p-3 text-center">
                        <div className="text-[11px] font-medium text-[#64748B]">DPR Submitted Time</div>
                        <div className="text-sm font-bold text-[#2563EB] mt-1 tabular-nums">
                          {selectedDayDpr?.submitted_at
                            ? new Date(selectedDayDpr.submitted_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                            : '-'}
                        </div>
                      </div>
                    </div>

                    <div className="app-subcard p-3 text-xs space-y-1">
                      <div className="text-[11px] font-medium text-[#64748B]">Assigned Task</div>
                      <div className="font-semibold text-[#0F172A] dark:text-white">
                        {selectedDayDpr?.assigned_task || '-'}
                      </div>
                    </div>

                    <div className="app-subcard p-3 text-xs space-y-1">
                      <div className="text-[11px] font-medium text-[#64748B]">Work Description</div>
                      <div className="text-[#334155] dark:text-[#E2E8F0] whitespace-pre-wrap leading-relaxed">
                        {selectedDayDpr?.work_description || '-'}
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* Company Holiday Details */}
              {selectedDayHolidays.map((hol) => (
                <div
                  key={`hol-${hol.id || hol.holiday_name}`}
                  className="p-3.5 rounded-xl bg-amber-50/90 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/35 text-xs space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-300 shrink-0" />
                      <span>Company Holiday: {hol.holiday_name}</span>
                    </div>
                    {isAdmin && hol.id && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            openEditHolidayModal({ ...hol, holiday_date: hol.holiday_date || selectedDay.date })
                          }
                          className="p-1 rounded-md text-blue-600 hover:bg-blue-100/80 dark:text-blue-300 cursor-pointer"
                          title="Edit Holiday"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteHoliday(hol)}
                          className="p-1 rounded-md text-rose-600 hover:bg-rose-100/80 dark:text-rose-300 cursor-pointer"
                          title="Delete Holiday"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="text-[11px] font-medium text-amber-800/90 dark:text-amber-300">
                    Date: {formatReadableHolidayDate(hol.holiday_date || selectedDay.date)} (
                    {hol.holiday_date || selectedDay.date})
                  </div>
                  {hol.description && (
                    <p className="text-[#475569] dark:text-slate-300">{hol.description}</p>
                  )}
                </div>
              ))}

              {/* Gujarat Government Holiday Details */}
              {selectedDay.gujaratHoliday && (
                <div className="p-3.5 rounded-xl bg-pink-50/90 dark:bg-pink-500/15 border border-pink-200 dark:border-pink-500/35 text-xs space-y-1">
                  <div className="font-semibold text-pink-900 dark:text-pink-200 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5">
                      <Landmark className="w-3.5 h-3.5 text-pink-600 dark:text-pink-300 shrink-0" />
                      <span>Gujarat Govt Holiday: {selectedDay.gujaratHoliday.holiday_name}</span>
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-white/80 dark:bg-[#1C2B45] text-pink-700 dark:text-pink-300">
                      {selectedDay.gujaratHoliday.isObservedAsCompanyHoliday ? 'Observed' : 'State Info Only'}
                    </span>
                  </div>
                  {selectedDay.gujaratHoliday.description && (
                    <p className="text-[11px] text-pink-800/90 dark:text-pink-300">
                      {selectedDay.gujaratHoliday.description}
                    </p>
                  )}
                </div>
              )}

              {/* Weekly Off Details */}
              {selectedDay.weeklyOffReason && (
                <div className="p-3.5 rounded-xl bg-slate-100/80 dark:bg-[#1C2B45] border border-slate-200 dark:border-[#304363] text-xs space-y-1">
                  <div className="font-semibold text-[#0F172A] dark:text-white flex items-center gap-1.5">
                    <CalendarDays className="w-3.5 h-3.5 text-[#2563EB]" />
                    <span>{selectedDay.weeklyOffReason}</span>
                  </div>
                </div>
              )}

              {/* Individual Leave Details */}
              {!isAllUsersView && selectedDay.leaveDetails && (
                <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/35 text-xs space-y-1.5">
                  <div className="font-semibold text-[#1D4ED8] dark:text-blue-300 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5" />
                      <span>{selectedDay.leaveDetails.leave_type}</span>
                    </span>
                    <StatusBadge status={selectedDay.leaveDetails.status} />
                  </div>
                  <div className="text-[#64748B] dark:text-[#A8B6CC]">
                    Period: {selectedDay.leaveDetails.start_date} → {selectedDay.leaveDetails.end_date} (
                    {selectedDay.leaveDetails.days_count} day(s))
                  </div>
                  <div className="text-[#0F172A] dark:text-white">
                    Reason: {selectedDay.leaveDetails.reason}
                  </div>
                </div>
              )}

              {!isAllUsersView && selectedDay.pendingLeaveDetails && (
                <div className="p-3.5 rounded-xl bg-purple-50 dark:bg-purple-500/15 border border-purple-200 dark:border-purple-500/35 text-xs space-y-1.5">
                  <div className="font-semibold text-purple-800 dark:text-purple-300 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5" />
                      <span>Pending Leave: {selectedDay.pendingLeaveDetails.leave_type}</span>
                    </span>
                    <StatusBadge status="Pending" />
                  </div>
                  <div className="text-[#64748B] dark:text-[#A8B6CC]">
                    Period: {selectedDay.pendingLeaveDetails.start_date} →{' '}
                    {selectedDay.pendingLeaveDetails.end_date} ({selectedDay.pendingLeaveDetails.days_count}{' '}
                    day(s))
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-[#E2E8F0] dark:border-[#304363] flex items-center justify-between gap-2">
              {isAdmin ? (
                <button
                  type="button"
                  onClick={() => openCreateHolidayModal(selectedDay.date)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-blue-200 dark:border-blue-500/35 bg-blue-50 dark:bg-blue-500/15 text-[#2563EB] dark:text-blue-300 hover:bg-blue-100 text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Holiday on {selectedDay.date}</span>
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => setSelectedDay(null)}
                className="btn-secondary text-xs px-4 py-2"
              >
                Close
              </button>
            </div>
          </>
        )}
      </CenteredModal>

      {/* Admin Add / Edit Holiday Modal */}
      {isAdmin && (
        <ModalDialog
          open={holidayModalOpen}
          onClose={() => !savingHoliday && setHolidayModalOpen(false)}
          title={editingHolidayId ? 'Edit Holiday' : 'Add Holiday'}
        >
          <form onSubmit={handleSaveHoliday} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] dark:text-white mb-1.5">
                Holiday Name *
              </label>
              <input
                required
                value={holidayForm.holiday_name}
                onChange={(e) => setHolidayForm({ ...holidayForm, holiday_name: e.target.value })}
                placeholder="e.g., Christmas Holiday"
                className="saas-input"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] dark:text-white mb-1.5">
                Holiday Date *
              </label>
              <input
                type="date"
                required
                value={holidayForm.holiday_date}
                onChange={(e) => setHolidayForm({ ...holidayForm, holiday_date: e.target.value })}
                className="saas-input"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] dark:text-white mb-1.5">
                Description
              </label>
              <input
                value={holidayForm.description}
                onChange={(e) => setHolidayForm({ ...holidayForm, description: e.target.value })}
                placeholder="Optional note about this holiday"
                className="saas-input"
              />
            </div>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-4 border-t border-[#E2E8F0] dark:border-[#304363]">
              <button
                type="button"
                disabled={savingHoliday}
                onClick={() => setHolidayModalOpen(false)}
                className="btn-secondary w-full sm:w-auto"
              >
                Cancel
              </button>
              <button type="submit" disabled={savingHoliday} className="btn-primary w-full sm:w-auto">
                {savingHoliday ? 'Saving...' : 'Save Holiday'}
              </button>
            </div>
          </form>
        </ModalDialog>
      )}

      {/* Admin Holiday Policy Modal */}
      {isAdmin && (
        <ModalDialog
          open={gujaratPolicyOpen}
          onClose={() => !savingGujaratPolicy && setGujaratPolicyOpen(false)}
          title={`Holiday Policy — ${yearNum}`}
          maxWidthClass="max-w-[600px]"
        >
          {!gujaratInfo?.verified ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl border border-pink-200 dark:border-pink-500/35 bg-pink-50 dark:bg-pink-500/10 text-xs text-pink-800 dark:text-pink-200">
                {gujaratInfo?.message ||
                  `Official Gujarat Government holiday notification for ${yearNum} is not yet configured.`}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setGujaratPolicyOpen(false)}
                  className="btn-secondary"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGujaratPolicyOpen(false);
                    openCreateHolidayModal(`${yearNum}-01-01`);
                  }}
                  className="btn-primary"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Holiday Manually</span>
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSaveGujaratPolicy} className="space-y-4">
              <div className="p-3 rounded-xl bg-pink-50/70 dark:bg-pink-500/10 border border-pink-200 dark:border-pink-500/30 text-xs text-pink-900 dark:text-pink-200 flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-pink-600 dark:text-pink-300 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">Select Gujarat Holidays Observed as Company Non-Working Days</div>
                  <div className="text-[11px] opacity-85 mt-0.5">
                    Source: {gujaratInfo.sourceNotification}. Unchecked dates remain visible in Pink as state
                    information only.
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#64748B] dark:text-[#A8B6CC]">
                  Selected: {selectedGujaratDates.length} / {gujaratInfo.holidays.length}
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedGujaratDates(gujaratInfo.holidays.map((h) => h.holiday_date))}
                    className="font-semibold text-[#2563EB] hover:underline cursor-pointer"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedGujaratDates([])}
                    className="font-semibold text-rose-600 hover:underline cursor-pointer"
                  >
                    Clear All
                  </button>
                </div>
              </div>

              <div className="max-h-72 overflow-y-auto space-y-1.5 pr-1">
                {gujaratInfo.holidays.map((gh) => {
                  const checked = selectedGujaratDates.includes(gh.holiday_date);
                  return (
                    <label
                      key={gh.holiday_date}
                      className={`flex items-center justify-between gap-3 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                        checked
                          ? 'border-pink-300 bg-pink-50/70 dark:border-pink-500/45 dark:bg-pink-500/15'
                          : 'border-[#E2E8F0] dark:border-[#304363] hover:bg-slate-50 dark:hover:bg-[#1C2B45]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleGujaratDate(gh.holiday_date)}
                          className="w-4 h-4 accent-pink-600 rounded shrink-0"
                        />
                        <span className="text-xs font-bold text-[#2563EB] tabular-nums shrink-0">
                          {gh.holiday_date}
                        </span>
                        <span className="text-xs font-semibold text-[#0F172A] dark:text-white truncate">
                          {gh.holiday_name}
                        </span>
                      </div>
                      {checked && <Check className="w-4 h-4 text-pink-600 dark:text-pink-300 shrink-0" />}
                    </label>
                  );
                })}
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-3 border-t border-[#E2E8F0] dark:border-[#304363]">
                <button
                  type="button"
                  disabled={savingGujaratPolicy}
                  onClick={() => setGujaratPolicyOpen(false)}
                  className="btn-secondary w-full sm:w-auto"
                >
                  Cancel
                </button>
                <button type="submit" disabled={savingGujaratPolicy} className="btn-primary w-full sm:w-auto">
                  {savingGujaratPolicy ? 'Saving...' : 'Save Company Policy'}
                </button>
              </div>
            </form>
          )}
        </ModalDialog>
      )}
    </div>
  );
}
