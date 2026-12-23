import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Building2,
  CalendarClock,
  Clock,
  FileCheck2,
  CalendarDays,
  FileSpreadsheet,
  Bell,
  ShieldCheck,
  DatabaseBackup,
  History,
  Palette,
  Globe,
  Info,
  Save,
  Upload,
  Download,
  Trash2,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { apiRequest, getApiBase, getToken } from '../../utils/api.js';
import { useSettings } from '../../context/SettingsContext.jsx';
import { useTheme } from '../../context/ThemeContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useConfirm } from '../../context/ConfirmContext.jsx';
import {
  BTN_PRIMARY,
  BTN_SECONDARY,
  INPUT_CLS,
  NotificationInboxList,
  SettingsCard,
  SettingsToggle,
  ThemeSelectorGrid,
} from '../../components/settings/SettingsPrimitives.jsx';
import AppUpdatePanel from '../../components/settings/AppUpdatePanel.jsx';

const ADMIN_CATEGORIES = [
  { id: 'company', label: 'Company Settings', icon: Building2 },
  { id: 'working_day_policy', label: 'Working Day Policy', icon: CalendarClock },
  { id: 'attendance_policy', label: 'Attendance Settings', icon: Clock },
  { id: 'leave_policy', label: 'Leave Policy', icon: FileCheck2 },
  { id: 'holiday_policy', label: 'Holiday Settings', icon: CalendarDays },
  { id: 'report_settings', label: 'Report Settings', icon: FileSpreadsheet },
  { id: 'notification_settings', label: 'Notification Settings', icon: Bell },
  { id: 'security_settings', label: 'Security Settings', icon: ShieldCheck },
  { id: 'backup', label: 'Backup & Restore', icon: DatabaseBackup },
  { id: 'audit_logs', label: 'Audit Logs', icon: History },
  { id: 'about', label: 'About Application', icon: Info },
];

const WEEKDAYS = [
  { id: 0, label: 'Sun' },
  { id: 1, label: 'Mon' },
  { id: 2, label: 'Tue' },
  { id: 3, label: 'Wed' },
  { id: 4, label: 'Thu' },
  { id: 5, label: 'Fri' },
  { id: 6, label: 'Sat' },
];

const SAT_ORDINALS = [
  { id: 1, label: '1st Saturday' },
  { id: 2, label: '2nd Saturday' },
  { id: 3, label: '3rd Saturday' },
  { id: 4, label: '4th Saturday' },
  { id: 5, label: '5th Saturday' },
];

export default function AdminSettingsPage({ onNavigate, modalCategory = null }) {
  const { settings: userPrefs, appMeta, updateUserSettings, t } = useSettings();
  const { themeMode, setThemeMode } = useTheme();
  const { showToast } = useToast();
  const { confirm } = useConfirm();

  const [activeTab, setActiveTab] = useState(modalCategory || 'company');
  const [adminLangDraft, setAdminLangDraft] = useState(userPrefs?.language || 'en');
  const [adminSettings, setAdminSettings] = useState(null);

  useEffect(() => {
    if (modalCategory) setActiveTab(modalCategory);
  }, [modalCategory]);
  useEffect(() => {
    setAdminLangDraft(userPrefs?.language || 'en');
  }, [userPrefs?.language]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Leave type draft
  const [newLeaveType, setNewLeaveType] = useState('');

  // Holidays
  const [holidays, setHolidays] = useState([]);
  const [holidayForm, setHolidayForm] = useState({
    holiday_name: '',
    holiday_date: '',
    holiday_type: 'COMPANY',
  });
  const [holidaysLoading, setHolidaysLoading] = useState(false);

  // Notifications
  const [notifications, setNotifications] = useState([]);
  const [notifLoading, setNotifLoading] = useState(false);

  // Audit Logs
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditFilter, setAuditFilter] = useState('ALL');
  const [auditLoading, setAuditLoading] = useState(false);

  // Backup / Restore
  const [backupBusy, setBackupBusy] = useState(false);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const restoreInputRef = useRef(null);
  const logoInputRef = useRef(null);

  const loadAdminSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/settings/admin');
      setAdminSettings(res.settings);
    } catch (err) {
      showToast(err.message || 'Unable to load admin settings.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  const loadHolidays = useCallback(async () => {
    setHolidaysLoading(true);
    try {
      const res = await apiRequest('/holidays');
      setHolidays(res.holidays || []);
    } catch {
      setHolidays([]);
    } finally {
      setHolidaysLoading(false);
    }
  }, []);

  const loadNotifications = useCallback(async () => {
    setNotifLoading(true);
    try {
      const res = await apiRequest('/settings/notifications');
      setNotifications(res.notifications || []);
    } catch {
      setNotifications([]);
    } finally {
      setNotifLoading(false);
    }
  }, []);

  const loadAuditLogs = useCallback(async (category = auditFilter) => {
    setAuditLoading(true);
    try {
      const res = await apiRequest(
        `/settings/admin/audit-logs?category=${encodeURIComponent(category)}`
      );
      setAuditLogs(res.logs || []);
    } catch {
      setAuditLogs([]);
    } finally {
      setAuditLoading(false);
    }
  }, [auditFilter]);

  useEffect(() => {
    loadAdminSettings();
  }, [loadAdminSettings]);

  useEffect(() => {
    if (activeTab === 'holiday_policy') loadHolidays();
    if (activeTab === 'notification_settings') loadNotifications();
    if (activeTab === 'audit_logs') loadAuditLogs(auditFilter);
  }, [activeTab, auditFilter, loadHolidays, loadNotifications, loadAuditLogs]);

  const updateSectionState = (section, patch) => {
    setAdminSettings((prev) => ({
      ...prev,
      [section]: {
        ...(prev?.[section] || {}),
        ...patch,
      },
    }));
  };

  const saveSection = async (section) => {
    if (!adminSettings?.[section]) return;
    setSaving(true);
    try {
      const res = await apiRequest(`/settings/admin/${section}`, {
        method: 'PUT',
        body: adminSettings[section],
      });
      if (res.settings) setAdminSettings(res.settings);
      showToast(res.message || 'Settings saved successfully.', 'success');
    } catch (err) {
      showToast(err.message || 'Failed to save settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 900 * 1024) {
      showToast('Logo image must be under 900 KB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      updateSectionState('company', { logo_data_url: String(reader.result || '') });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleAddHoliday = async (e) => {
    e.preventDefault();
    if (!holidayForm.holiday_name.trim() || !holidayForm.holiday_date) {
      showToast('Holiday name and date are required.', 'error');
      return;
    }
    try {
      await apiRequest('/holidays', {
        method: 'POST',
        body: {
          holiday_name: holidayForm.holiday_name.trim(),
          holiday_date: holidayForm.holiday_date,
          holiday_type: holidayForm.holiday_type,
        },
      });
      setHolidayForm({ holiday_name: '', holiday_date: '', holiday_type: 'COMPANY' });
      showToast('Holiday added successfully.', 'success');
      loadHolidays();
    } catch (err) {
      showToast(err.message || 'Failed to add holiday.', 'error');
    }
  };

  const handleDeleteHoliday = async (holiday) => {
    const ok = await confirm({
      title: 'Confirm Action',
      message: `Delete "${holiday.holiday_name}" (${holiday.holiday_date})?`,
      confirmText: 'Confirm',
      cancelText: 'Cancel',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await apiRequest(`/holidays/${holiday.id}`, { method: 'DELETE' });
      showToast('Holiday deleted.', 'success');
      loadHolidays();
    } catch (err) {
      showToast(err.message || 'Failed to delete holiday.', 'error');
    }
  };

  const handleMarkRead = async (key) => {
    try {
      await apiRequest('/settings/notifications/read', { method: 'POST', body: { key } });
      setNotifications((prev) =>
        prev.map((n) => (n.key === key ? { ...n, is_read: true } : n))
      );
    } catch (err) {
      showToast(err.message || 'Could not mark notification as read.', 'error');
    }
  };

  const handleMarkAllRead = async () => {
    const unreadKeys = notifications.filter((n) => !n.is_read).map((n) => n.key);
    if (!unreadKeys.length) return;
    try {
      await apiRequest('/settings/notifications/read', {
        method: 'POST',
        body: { keys: unreadKeys },
      });
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      showToast('All notifications marked as read.', 'success');
    } catch (err) {
      showToast(err.message || 'Could not update notifications.', 'error');
    }
  };

  const handleDownloadBackup = async () => {
    setBackupBusy(true);
    try {
      const apiBase = getApiBase();
      const resp = await fetch(`${apiBase}/settings/admin/backup`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.error || 'Backup download failed.');
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      a.download = `attendflow-backup-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Database backup downloaded successfully.', 'success');
    } catch (err) {
      showToast(err.message || 'Backup failed.', 'error');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleRestoreFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    let parsed;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      showToast('Selected file is not valid JSON.', 'error');
      return;
    }
    if (parsed?.format !== 'attendflow-json-backup' || !parsed?.tables) {
      showToast('Invalid AttendFlow backup file format.', 'error');
      return;
    }
    const ok = await confirm({
      title: 'Confirm Database Restore',
      message: `Restore database from "${file.name}"? Current records in backed-up tables will be replaced with the snapshot.`,
      confirmText: 'Restore Backup',
      cancelText: 'Cancel',
      variant: 'danger',
    });
    if (!ok) return;

    setRestoreBusy(true);
    try {
      await apiRequest('/settings/admin/restore', {
        method: 'POST',
        body: parsed,
      });
      showToast('Database restored successfully.', 'success');
      loadAdminSettings();
    } catch (err) {
      showToast(err.message || 'Database restore failed.', 'error');
    } finally {
      setRestoreBusy(false);
    }
  };

  const handleThemeSelect = async (mode) => {
    setThemeMode(mode);
    try {
      await updateUserSettings({ ...userPrefs, theme_mode: mode });
      showToast('Appearance preference saved.', 'success');
    } catch (err) {
      showToast(err.message || 'Theme changed locally.', 'error');
    }
  };

  const toggleWeekday = (dayId) => {
    const cur = adminSettings.working_day_policy.weekly_off_weekdays || [];
    const next = cur.includes(dayId) ? cur.filter((d) => d !== dayId) : [...cur, dayId].sort();
    updateSectionState('working_day_policy', { weekly_off_weekdays: next });
  };

  const toggleSatOrdinal = (ord) => {
    const cur = adminSettings.working_day_policy.saturday_off_ordinals || [];
    const next = cur.includes(ord) ? cur.filter((n) => n !== ord) : [...cur, ord].sort();
    updateSectionState('working_day_policy', { saturday_off_ordinals: next });
  };

  const isModal = Boolean(modalCategory);
  const needsAdminPayload = ![
    'appearance',
    'language',
    'about',
    'app_updates',
    'audit_logs',
    'backup',
  ].includes(activeTab);

  const panelContent = (
        <div className="min-w-0">
          {needsAdminPayload && (loading || !adminSettings) ? (
            <div className="rounded-[20px] bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#2A3B59] p-10 text-center text-sm text-[#64748B] dark:text-[#94A3B8]">
              {t('common.loading', 'Loading...')}
            </div>
          ) : (
            <>
              {/* 1. COMPANY SETTINGS */}
              {activeTab === 'company' && (
                <SettingsCard
                  icon={Building2}
                  title="Company Settings"
                  description="Manage organization name, brand logo, and official address."
                  footer={
                    <button
                      type="button"
                      disabled={saving}
                      className={BTN_PRIMARY}
                      onClick={() => saveSection('company')}
                    >
                      <Save className="w-3.5 h-3.5" />
                      {saving ? 'Saving...' : 'Save Changes'}
                    </button>
                  }
                >
                  <div className="grid grid-cols-1 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1.5">
                        Company Name
                      </label>
                      <input
                        className={INPUT_CLS}
                        value={adminSettings.company.name || ''}
                        onChange={(e) => updateSectionState('company', { name: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1.5">
                        Company Logo
                      </label>
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="w-16 h-16 rounded-[14px] border border-dashed border-[#CBD5E1] dark:border-[#304363] bg-slate-50 dark:bg-[#111B30] flex items-center justify-center overflow-hidden">
                          {adminSettings.company.logo_data_url ? (
                            <img
                              src={adminSettings.company.logo_data_url}
                              alt="Company logo"
                              className="w-full h-full object-contain"
                            />
                          ) : (
                            <Building2 className="w-6 h-6 text-[#94A3B8]" />
                          )}
                        </div>
                        <input
                          ref={logoInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
                          className="hidden"
                          onChange={handleLogoUpload}
                        />
                        <button
                          type="button"
                          className={BTN_SECONDARY}
                          onClick={() => logoInputRef.current?.click()}
                        >
                          <Upload className="w-3.5 h-3.5" />
                          Upload Logo
                        </button>
                        {adminSettings.company.logo_data_url && (
                          <button
                            type="button"
                            className={BTN_SECONDARY}
                            onClick={() => updateSectionState('company', { logo_data_url: '' })}
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1.5">
                        Company Address
                      </label>
                      <textarea
                        rows={3}
                        className={`${INPUT_CLS} h-auto py-2.5`}
                        value={adminSettings.company.address || ''}
                        onChange={(e) => updateSectionState('company', { address: e.target.value })}
                        placeholder="Enter company address"
                      />
                    </div>
                  </div>
                </SettingsCard>
              )}

              {/* 2. WORKING DAY POLICY */}
              {activeTab === 'working_day_policy' && (
                <SettingsCard
                  icon={CalendarClock}
                  title="Working Day Policy"
                  description="Configure Saturday working rules and weekly offs. Historical attendance records are never recalculated automatically."
                  footer={
                    <button
                      type="button"
                      disabled={saving}
                      className={BTN_PRIMARY}
                      onClick={() => saveSection('working_day_policy')}
                    >
                      <Save className="w-3.5 h-3.5" />
                      {saving ? 'Saving...' : 'Save Policy'}
                    </button>
                  }
                >
                  <div>
                    <div className="text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-2">
                      Weekly Off Days
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {WEEKDAYS.map((d) => {
                        const active = (adminSettings.working_day_policy.weekly_off_weekdays || []).includes(d.id);
                        return (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => toggleWeekday(d.id)}
                            className={`h-9 px-3.5 rounded-[10px] border text-xs font-semibold transition-all cursor-pointer ${
                              active
                                ? 'bg-[#2563EB] text-white border-[#2563EB]'
                                : 'bg-white dark:bg-[#111B30] text-[#334155] dark:text-[#CBD5E1] border-[#CBD5E1] dark:border-[#304363]'
                            }`}
                          >
                            {d.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-2">
                      Saturday Weekly Off Rules
                    </div>
                    <p className="text-[11.5px] text-[#64748B] dark:text-[#94A3B8] mb-2.5">
                      Selected Saturdays are treated as Weekly Off; unselected Saturdays are working days.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {SAT_ORDINALS.map((s) => {
                        const active = (adminSettings.working_day_policy.saturday_off_ordinals || []).includes(s.id);
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => toggleSatOrdinal(s.id)}
                            className={`h-9 px-3.5 rounded-[10px] border text-xs font-semibold transition-all cursor-pointer ${
                              active
                                ? 'bg-[#2563EB] text-white border-[#2563EB]'
                                : 'bg-white dark:bg-[#111B30] text-[#334155] dark:text-[#CBD5E1] border-[#CBD5E1] dark:border-[#304363]'
                            }`}
                          >
                            {s.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </SettingsCard>
              )}

              {/* 3. ATTENDANCE SETTINGS */}
              {activeTab === 'attendance_policy' && (
                <SettingsCard
                  icon={Clock}
                  title="Attendance Settings"
                  description="Configure Punch In, Punch Out, and standard working hours rules."
                  footer={
                    <button
                      type="button"
                      disabled={saving}
                      className={BTN_PRIMARY}
                      onClick={() => saveSection('attendance_policy')}
                    >
                      <Save className="w-3.5 h-3.5" />
                      {saving ? 'Saving...' : 'Save Changes'}
                    </button>
                  }
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1.5">
                        Standard Punch In
                      </label>
                      <input
                        type="time"
                        className={INPUT_CLS}
                        value={adminSettings.attendance_policy.punch_in_start || '09:00'}
                        onChange={(e) =>
                          updateSectionState('attendance_policy', { punch_in_start: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1.5">
                        Standard Punch Out
                      </label>
                      <input
                        type="time"
                        className={INPUT_CLS}
                        value={adminSettings.attendance_policy.punch_out_end || '18:00'}
                        onChange={(e) =>
                          updateSectionState('attendance_policy', { punch_out_end: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1.5">
                        Working Hours / Day
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={24}
                        step={0.5}
                        className={INPUT_CLS}
                        value={adminSettings.attendance_policy.standard_working_hours ?? 8}
                        onChange={(e) =>
                          updateSectionState('attendance_policy', {
                            standard_working_hours: Number(e.target.value),
                          })
                        }
                      />
                    </div>
                  </div>
                  <div>
                    <SettingsToggle
                      label="Allow Flexible Punch In / Punch Out"
                      description="Employees can punch in and punch out at any time without shift-time restrictions."
                      checked={adminSettings.attendance_policy.allow_flexible_punch}
                      onChange={(val) =>
                        updateSectionState('attendance_policy', { allow_flexible_punch: val })
                      }
                    />
                    <SettingsToggle
                      label="Require Project Selection on Punch Out"
                      description="Employees must select the project they worked on before completing Punch Out."
                      checked={adminSettings.attendance_policy.require_project_on_punch_out}
                      onChange={(val) =>
                        updateSectionState('attendance_policy', {
                          require_project_on_punch_out: val,
                        })
                      }
                    />
                    <SettingsToggle
                      label="Auto-Mark Absent After Shift"
                      description="Mark eligible past working days with no attendance or approved leave as Absent."
                      checked={adminSettings.attendance_policy.auto_mark_absent_after_shift}
                      onChange={(val) =>
                        updateSectionState('attendance_policy', {
                          auto_mark_absent_after_shift: val,
                        })
                      }
                    />
                  </div>
                </SettingsCard>
              )}

              {/* 4. LEAVE POLICY */}
              {activeTab === 'leave_policy' && (
                <SettingsCard
                  icon={FileCheck2}
                  title="Leave Policy"
                  description="Manage paid leave entitlement and available leave types."
                  footer={
                    <button
                      type="button"
                      disabled={saving}
                      className={BTN_PRIMARY}
                      onClick={() => saveSection('leave_policy')}
                    >
                      <Save className="w-3.5 h-3.5" />
                      {saving ? 'Saving...' : 'Save Changes'}
                    </button>
                  }
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1.5">
                        Monthly Paid Leave Entitlement
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={15}
                        step={0.5}
                        className={INPUT_CLS}
                        value={adminSettings.leave_policy.monthly_paid_leave_entitlement ?? 2}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          updateSectionState('leave_policy', {
                            monthly_paid_leave_entitlement: v,
                            annual_paid_leave_entitlement: v * 12,
                          });
                        }}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1.5">
                        Annual Paid Leave Entitlement
                      </label>
                      <input
                        type="number"
                        className={INPUT_CLS}
                        value={adminSettings.leave_policy.annual_paid_leave_entitlement ?? 24}
                        onChange={(e) =>
                          updateSectionState('leave_policy', {
                            annual_paid_leave_entitlement: Number(e.target.value),
                          })
                        }
                      />
                    </div>
                  </div>
                  <SettingsToggle
                    label="Enable Leave Carry Forward"
                    description="Allow unused paid leave balance to carry forward into the next cycle."
                    checked={adminSettings.leave_policy.carry_forward_enabled}
                    onChange={(val) =>
                      updateSectionState('leave_policy', { carry_forward_enabled: val })
                    }
                  />
                  <div>
                    <div className="text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-2">
                      Leave Types
                    </div>
                    <div className="flex flex-wrap gap-2 mb-3">
                      {(adminSettings.leave_policy.leave_types || []).map((lt) => (
                        <span
                          key={lt}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-[#EFF6FF] dark:bg-[#1E3A8A]/35 text-[#1D4ED8] dark:text-[#93C5FD] border border-[#BFDBFE] dark:border-[#3B82F6]/30"
                        >
                          {lt}
                          <button
                            type="button"
                            onClick={() =>
                              updateSectionState('leave_policy', {
                                leave_types: adminSettings.leave_policy.leave_types.filter(
                                  (x) => x !== lt
                                ),
                              })
                            }
                            className="hover:text-rose-500 cursor-pointer"
                            aria-label={`Remove ${lt}`}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                    <div className="flex gap-2 max-w-sm">
                      <input
                        className={INPUT_CLS}
                        placeholder="Add new leave type"
                        value={newLeaveType}
                        onChange={(e) => setNewLeaveType(e.target.value)}
                      />
                      <button
                        type="button"
                        className={BTN_SECONDARY}
                        onClick={() => {
                          const val = newLeaveType.trim();
                          if (!val) return;
                          const cur = adminSettings.leave_policy.leave_types || [];
                          if (!cur.includes(val)) {
                            updateSectionState('leave_policy', { leave_types: [...cur, val] });
                          }
                          setNewLeaveType('');
                        }}
                      >
                        <Plus className="w-4 h-4" />
                        Add
                      </button>
                    </div>
                  </div>
                </SettingsCard>
              )}

              {/* 5. HOLIDAY SETTINGS */}
              {activeTab === 'holiday_policy' && (
                <div className="space-y-5">
                  <SettingsCard
                    icon={CalendarDays}
                    title="Holiday Settings"
                    description="Manage company and government holiday policies and entries."
                    footer={
                      <button
                        type="button"
                        disabled={saving}
                        className={BTN_PRIMARY}
                        onClick={() => saveSection('holiday_policy')}
                      >
                        <Save className="w-3.5 h-3.5" />
                        {saving ? 'Saving...' : 'Save Policy'}
                      </button>
                    }
                  >
                    <SettingsToggle
                      label="Include Company Holidays"
                      description="Apply Company Holidays as non-working days on the Calendar and reports."
                      checked={adminSettings.holiday_policy.include_company_holidays}
                      onChange={(val) =>
                        updateSectionState('holiday_policy', { include_company_holidays: val })
                      }
                    />
                    <SettingsToggle
                      label="Include Government Holidays"
                      description="Apply Government Holidays as non-working days on the Calendar and reports."
                      checked={adminSettings.holiday_policy.include_government_holidays}
                      onChange={(val) =>
                        updateSectionState('holiday_policy', { include_government_holidays: val })
                      }
                    />
                  </SettingsCard>

                  <SettingsCard
                    icon={Plus}
                    title="Manage Holidays"
                    description="Add or remove Company and Government holidays stored in MySQL."
                  >
                    <form
                      onSubmit={handleAddHoliday}
                      className="grid grid-cols-1 sm:grid-cols-[1fr_170px_170px_auto] gap-2.5 items-end"
                    >
                      <input
                        className={INPUT_CLS}
                        placeholder="Holiday name"
                        value={holidayForm.holiday_name}
                        onChange={(e) =>
                          setHolidayForm((f) => ({ ...f, holiday_name: e.target.value }))
                        }
                      />
                      <input
                        type="date"
                        className={INPUT_CLS}
                        value={holidayForm.holiday_date}
                        onChange={(e) =>
                          setHolidayForm((f) => ({ ...f, holiday_date: e.target.value }))
                        }
                      />
                      <select
                        className={INPUT_CLS}
                        value={holidayForm.holiday_type}
                        onChange={(e) =>
                          setHolidayForm((f) => ({ ...f, holiday_type: e.target.value }))
                        }
                      >
                        <option value="COMPANY">Company Holiday</option>
                        <option value="GOVERNMENT">Government Holiday</option>
                      </select>
                      <button type="submit" className={`${BTN_PRIMARY} h-10`}>
                        <Plus className="w-4 h-4" />
                        Add
                      </button>
                    </form>

                    {holidaysLoading ? (
                      <p className="text-xs text-[#64748B]">Loading holidays...</p>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-[#24344F] max-h-72 overflow-y-auto rounded-[12px] border border-[#E2E8F0] dark:border-[#2A3B59]">
                        {holidays.map((h) => (
                          <div
                            key={h.id}
                            className="px-4 py-2.5 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                                {h.holiday_name}
                              </div>
                              <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                                {h.holiday_date} ·{' '}
                                {h.holiday_type === 'GOVERNMENT'
                                  ? 'Government Holiday'
                                  : 'Company Holiday'}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleDeleteHoliday(h)}
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                              aria-label={`Delete ${h.holiday_name}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </SettingsCard>
                </div>
              )}

              {/* 6. REPORT SETTINGS */}
              {activeTab === 'report_settings' && (
                <SettingsCard
                  icon={FileSpreadsheet}
                  title="Report Settings"
                  description="Configure PDF templates, Excel templates, and Arial font settings."
                  footer={
                    <button
                      type="button"
                      disabled={saving}
                      className={BTN_PRIMARY}
                      onClick={() => saveSection('report_settings')}
                    >
                      <Save className="w-3.5 h-3.5" />
                      {saving ? 'Saving...' : 'Save Changes'}
                    </button>
                  }
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1.5">
                        PDF Template
                      </label>
                      <select
                        className={INPUT_CLS}
                        value={adminSettings.report_settings.pdf_template}
                        onChange={(e) =>
                          updateSectionState('report_settings', { pdf_template: e.target.value })
                        }
                      >
                        <option value="contractor-standard">Contractor Standard Sheet</option>
                        <option value="summary-compact">Compact Monthly Summary</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1.5">
                        Excel Template
                      </label>
                      <select
                        className={INPUT_CLS}
                        value={adminSettings.report_settings.excel_template}
                        onChange={(e) =>
                          updateSectionState('report_settings', { excel_template: e.target.value })
                        }
                      >
                        <option value="contractor-standard">Contractor Standard (.xlsx)</option>
                        <option value="flat-table">Flat Data Export (.xlsx)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1.5">
                        Font Family
                      </label>
                      <select
                        className={INPUT_CLS}
                        value={adminSettings.report_settings.font_family}
                        onChange={(e) =>
                          updateSectionState('report_settings', { font_family: e.target.value })
                        }
                      >
                        <option value="Arial">Arial (Recommended)</option>
                        <option value="Calibri">Calibri</option>
                        <option value="Helvetica">Helvetica</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <SettingsToggle
                      label="Embed Arial Font in PDF Exports"
                      description="Ensure consistent typography and alignment across every PDF viewer."
                      checked={adminSettings.report_settings.embed_arial_font}
                      onChange={(val) =>
                        updateSectionState('report_settings', { embed_arial_font: val })
                      }
                    />
                    <SettingsToggle
                      label="Include Prepared By / Authorised By Block"
                      description="Display signature and leave status blocks on generated contractor sheets."
                      checked={adminSettings.report_settings.include_signature_block}
                      onChange={(val) =>
                        updateSectionState('report_settings', { include_signature_block: val })
                      }
                    />
                  </div>
                </SettingsCard>
              )}

              {/* 7. NOTIFICATION SETTINGS */}
              {activeTab === 'notification_settings' && (
                <SettingsCard
                  icon={Bell}
                  title="Notification Settings"
                  description="Manage admin attendance & leave alert toggles and review your inbox."
                  footer={
                    <button
                      type="button"
                      disabled={saving}
                      className={BTN_PRIMARY}
                      onClick={() => saveSection('notification_settings')}
                    >
                      <Save className="w-3.5 h-3.5" />
                      {saving ? 'Saving...' : 'Save Changes'}
                    </button>
                  }
                >
                  <div>
                    <SettingsToggle
                      label="Attendance Alerts"
                      description="Receive alerts for employee punch-in, punch-out, and attendance updates."
                      checked={adminSettings.notification_settings.attendance_alerts}
                      onChange={(val) =>
                        updateSectionState('notification_settings', { attendance_alerts: val })
                      }
                    />
                    <SettingsToggle
                      label="Leave Alerts"
                      description="Receive alerts when employees submit or update leave requests."
                      checked={adminSettings.notification_settings.leave_alerts}
                      onChange={(val) =>
                        updateSectionState('notification_settings', { leave_alerts: val })
                      }
                    />
                    <SettingsToggle
                      label="Desktop Notifications"
                      description="Allow native Windows desktop alerts in the Electron app."
                      checked={adminSettings.notification_settings.desktop_notifications}
                      onChange={(val) =>
                        updateSectionState('notification_settings', { desktop_notifications: val })
                      }
                    />
                  </div>
                  <NotificationInboxList
                    items={notifications}
                    loading={notifLoading}
                    onMarkRead={handleMarkRead}
                    onMarkAllRead={handleMarkAllRead}
                    onNavigate={onNavigate}
                  />
                </SettingsCard>
              )}

              {/* 8. SECURITY SETTINGS */}
              {activeTab === 'security_settings' && (
                <SettingsCard
                  icon={ShieldCheck}
                  title="Security Settings"
                  description="Define password policy requirements and session timeout duration."
                  footer={
                    <button
                      type="button"
                      disabled={saving}
                      className={BTN_PRIMARY}
                      onClick={() => saveSection('security_settings')}
                    >
                      <Save className="w-3.5 h-3.5" />
                      {saving ? 'Saving...' : 'Save Changes'}
                    </button>
                  }
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1.5">
                        Minimum Password Length
                      </label>
                      <input
                        type="number"
                        min={6}
                        max={32}
                        className={INPUT_CLS}
                        value={adminSettings.security_settings.min_password_length ?? 8}
                        onChange={(e) =>
                          updateSectionState('security_settings', {
                            min_password_length: Number(e.target.value),
                          })
                        }
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1.5">
                        Session Timeout (minutes)
                      </label>
                      <input
                        type="number"
                        min={15}
                        max={10080}
                        className={INPUT_CLS}
                        value={adminSettings.security_settings.session_timeout_minutes ?? 480}
                        onChange={(e) =>
                          updateSectionState('security_settings', {
                            session_timeout_minutes: Number(e.target.value),
                          })
                        }
                      />
                    </div>
                  </div>
                  <div>
                    <SettingsToggle
                      label="Require Uppercase Letter"
                      description="Passwords must contain at least one uppercase letter (A-Z)."
                      checked={adminSettings.security_settings.require_uppercase}
                      onChange={(val) =>
                        updateSectionState('security_settings', { require_uppercase: val })
                      }
                    />
                    <SettingsToggle
                      label="Require Number"
                      description="Passwords must contain at least one digit (0-9)."
                      checked={adminSettings.security_settings.require_number}
                      onChange={(val) =>
                        updateSectionState('security_settings', { require_number: val })
                      }
                    />
                    <SettingsToggle
                      label="Require Special Character"
                      description="Passwords must contain at least one symbol (!@#$%^&*)."
                      checked={adminSettings.security_settings.require_special_char}
                      onChange={(val) =>
                        updateSectionState('security_settings', { require_special_char: val })
                      }
                    />
                  </div>
                </SettingsCard>
              )}

              {/* 9. BACKUP & RESTORE */}
              {activeTab === 'backup' && (
                <SettingsCard
                  icon={DatabaseBackup}
                  title="Backup & Restore"
                  description="Export a full JSON snapshot of AttendFlow tables or restore from a validated backup file."
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="rounded-[16px] border border-[#E2E8F0] dark:border-[#2A3B59] bg-slate-50/70 dark:bg-[#111B30] p-5 flex flex-col justify-between gap-4">
                      <div>
                        <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                          Database Backup
                        </h3>
                        <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1 leading-relaxed">
                          Downloads a portable JSON snapshot containing users, projects, attendance,
                          leaves, holidays, settings, and audit logs.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={backupBusy}
                        onClick={handleDownloadBackup}
                        className={BTN_PRIMARY}
                      >
                        <Download className="w-4 h-4" />
                        {backupBusy ? 'Preparing Backup...' : 'Download JSON Backup'}
                      </button>
                    </div>

                    <div className="rounded-[16px] border border-amber-200 dark:border-amber-500/30 bg-amber-50/50 dark:bg-amber-500/10 p-5 flex flex-col justify-between gap-4">
                      <div>
                        <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                          Database Restore
                        </h3>
                        <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1 leading-relaxed">
                          Validates an AttendFlow JSON backup before safely restoring inside a
                          single MySQL transaction.
                        </p>
                      </div>
                      <input
                        ref={restoreInputRef}
                        type="file"
                        accept="application/json,.json"
                        className="hidden"
                        onChange={handleRestoreFile}
                      />
                      <button
                        type="button"
                        disabled={restoreBusy}
                        onClick={() => restoreInputRef.current?.click()}
                        className={BTN_SECONDARY}
                      >
                        <Upload className="w-4 h-4" />
                        {restoreBusy ? 'Restoring...' : 'Restore from JSON'}
                      </button>
                    </div>
                  </div>
                </SettingsCard>
              )}

              {/* 10. AUDIT LOGS */}
              {activeTab === 'audit_logs' && (
                <SettingsCard
                  icon={History}
                  title="Audit Logs"
                  description="Track admin configuration changes, backups, restores, and attendance corrections."
                  badge={
                    <div className="flex items-center gap-2">
                      <select
                        className="h-8 px-2.5 rounded-lg border border-[#CBD5E1] dark:border-[#304363] bg-white dark:bg-[#111B30] text-xs font-medium text-[#0F172A] dark:text-[#F8FAFC]"
                        value={auditFilter}
                        onChange={(e) => setAuditFilter(e.target.value)}
                      >
                        <option value="ALL">All Events</option>
                        <option value="ADMIN_CHANGE">Admin Changes</option>
                        <option value="ATTENDANCE_CORRECTION">Attendance Corrections</option>
                      </select>
                      <button
                        type="button"
                        className={BTN_SECONDARY}
                        onClick={() => loadAuditLogs(auditFilter)}
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  }
                >
                  {auditLoading ? (
                    <p className="text-xs text-[#64748B]">Loading audit logs...</p>
                  ) : auditLogs.length === 0 ? (
                    <p className="text-xs text-[#64748B] dark:text-[#94A3B8] py-4 text-center">
                      No audit log entries recorded yet.
                    </p>
                  ) : (
                    <div className="overflow-x-auto rounded-[12px] border border-[#E2E8F0] dark:border-[#2A3B59]">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 dark:bg-[#111B30] text-[#64748B] dark:text-[#94A3B8] border-b border-[#E2E8F0] dark:border-[#2A3B59]">
                          <tr>
                            <th className="px-3.5 py-2.5 font-semibold">Timestamp</th>
                            <th className="px-3.5 py-2.5 font-semibold">Actor</th>
                            <th className="px-3.5 py-2.5 font-semibold">Category</th>
                            <th className="px-3.5 py-2.5 font-semibold">Summary</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-[#24344F]">
                          {auditLogs.map((log) => (
                            <tr key={log.id} className="hover:bg-slate-50/60 dark:hover:bg-[#1A2942]/60">
                              <td className="px-3.5 py-2.5 whitespace-nowrap text-[#64748B] dark:text-[#94A3B8]">
                                {String(log.created_at).slice(0, 19)}
                              </td>
                              <td className="px-3.5 py-2.5 font-semibold text-[#0F172A] dark:text-[#F8FAFC] whitespace-nowrap">
                                {log.actor_name}
                              </td>
                              <td className="px-3.5 py-2.5 whitespace-nowrap">
                                <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-blue-50 dark:bg-[#1E3A8A]/40 text-[#2563EB] dark:text-[#93C5FD]">
                                  {log.category}
                                </span>
                              </td>
                              <td className="px-3.5 py-2.5 text-[#334155] dark:text-[#CBD5E1]">
                                {log.summary}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </SettingsCard>
              )}

              {/* ABOUT APPLICATION (includes Application Updates) */}
              {(activeTab === 'about' || activeTab === 'app_updates') && (
                <div className="space-y-5">
                  <SettingsCard
                    icon={Info}
                    title={t('settings.about', 'About Application')}
                    description="Application details, current version, and runtime environment."
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      {[
                        { label: 'Application Name', value: appMeta?.name || 'AttendFlow Enterprise' },
                        {
                          label: 'Application Version',
                          value: `v${
                            (typeof window !== 'undefined' && window.electronAPI?.appVersion) ||
                            appMeta?.version ||
                            '1.0.0'
                          }`,
                        },
                        { label: 'Build Date', value: appMeta?.build_date || '—' },
                        { label: 'Runtime Environment', value: appMeta?.environment || 'production' },
                        { label: 'Backend Node.js', value: appMeta?.node_version || '—' },
                        { label: 'Database', value: appMeta?.database || 'MySQL' },
                        {
                          label: 'Platform',
                          value:
                            typeof window !== 'undefined' && window.electronAPI
                              ? 'Electron Desktop'
                              : 'Web Browser',
                        },
                      ].map((row) => (
                        <div
                          key={row.label}
                          className="rounded-[12px] border border-[#E2E8F0] dark:border-[#2A3B59] bg-slate-50/70 dark:bg-[#111B30] px-4 py-3"
                        >
                          <div className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                            {row.label}
                          </div>
                          <div className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] mt-0.5 truncate">
                            {row.value}
                          </div>
                        </div>
                      ))}
                    </div>
                  </SettingsCard>
                  <AppUpdatePanel appMeta={appMeta} />
                </div>
              )}

              {/* LANGUAGE (Admin Personal Language: English / Tamil / Hindi) */}
              {activeTab === 'language' && (
                <SettingsCard
                  icon={Globe}
                  title={t('language.selectTitle', 'Select Application Language')}
                  description={t(
                    'language.selectDesc',
                    'Choose your preferred display language. The entire application updates immediately.'
                  )}
                  footer={
                    <button
                      type="button"
                      disabled={saving}
                      className={BTN_PRIMARY}
                      onClick={async () => {
                        setSaving(true);
                        try {
                          await updateUserSettings({ ...userPrefs, language: adminLangDraft });
                          showToast(t('common.saved', 'Settings saved successfully.'), 'success');
                        } catch (err) {
                          showToast(err.message || 'Failed to save language.', 'error');
                        } finally {
                          setSaving(false);
                        }
                      }}
                    >
                      <Save className="w-3.5 h-3.5" />
                      {saving
                        ? t('common.saving', 'Saving...')
                        : t('common.saveChanges', 'Save Changes')}
                    </button>
                  }
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    {[
                      { id: 'en', title: 'English', subtitle: 'Default application language' },
                      { id: 'ta', title: 'தமிழ் (Tamil)', subtitle: 'பயன்பாட்டு மொழி தமிழ்' },
                      { id: 'hi', title: 'हिन्दी (Hindi)', subtitle: 'एप्लिकेशन की भाषा हिन्दी' },
                    ].map((lang) => {
                      const active = adminLangDraft === lang.id;
                      return (
                        <button
                          key={lang.id}
                          type="button"
                          onClick={() => setAdminLangDraft(lang.id)}
                          className={`p-4 rounded-[14px] border-2 text-left transition-all cursor-pointer ${
                            active
                              ? 'border-[#2563EB] bg-[#EFF6FF]/60 dark:bg-[#1E3A8A]/25'
                              : 'border-[#E2E8F0] dark:border-[#2A3B59] bg-white dark:bg-[#111B30]'
                          }`}
                        >
                          <div className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                            {lang.title}
                          </div>
                          <div className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                            {lang.subtitle}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </SettingsCard>
              )}

              {/* APPEARANCE (Admin Personal Theme) */}
              {activeTab === 'appearance' && (
                <SettingsCard
                  icon={Palette}
                  title={t('settings.appearance', 'Appearance')}
                  description="Choose Light Mode, Dark Mode, or System Default for your Admin workspace."
                >
                  <ThemeSelectorGrid value={themeMode} onChange={handleThemeSelect} />
                </SettingsCard>
              )}
            </>
          )}
        </div>
  );

  if (isModal) return panelContent;
  return <div className="space-y-5">{panelContent}</div>;
}
