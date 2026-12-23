import React, { useCallback, useEffect, useState } from 'react';
import {
  Palette,
  Bell,
  Shield,
  Clock,
  Globe,
  Calendar,
  FileSpreadsheet,
  Accessibility,
  Info,
  Save,
  Trash2,
  Laptop,
  CheckCircle2,
} from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useSettings, formatDateWithPref, formatTimeWithPref } from '../../context/SettingsContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useConfirm } from '../../context/ConfirmContext.jsx';
import { useConnection } from '../../context/ConnectionContext.jsx';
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

const USER_CATEGORIES = [
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'security', label: 'Security', icon: Shield },
  { id: 'datetime', label: 'Date & Time', icon: Clock },
  { id: 'language', label: 'Language', icon: Globe },
  { id: 'calendar', label: 'Calendar Preferences', icon: Calendar },
  { id: 'reports', label: 'Report Preferences', icon: FileSpreadsheet },
  { id: 'accessibility', label: 'Accessibility', icon: Accessibility },
  { id: 'about', label: 'About Application', icon: Info },
];

export default function UserSettingsPage({ onNavigate, modalCategory = null, onClose }) {
  const { settings, appMeta, updateUserSettings, t } = useSettings();
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const { connectionStatus } = useConnection();

  const [activeTab, setActiveTab] = useState(modalCategory || 'appearance');
  const [draft, setDraft] = useState(settings);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (modalCategory) setActiveTab(modalCategory);
  }, [modalCategory]);

  // Notifications Inbox
  const [notifications, setNotifications] = useState([]);
  const [notifLoading, setNotifLoading] = useState(false);

  // Active Sessions
  const [sessions, setSessions] = useState([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);

  // Change Password
  const [pwForm, setPwForm] = useState({
    current_password: '',
    new_password: '',
    confirm_password: '',
  });
  const [pwSaving, setPwSaving] = useState(false);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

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

  const loadSessions = useCallback(async () => {
    setSessionsLoading(true);
    try {
      const res = await apiRequest('/settings/sessions');
      setSessions(res.sessions || []);
    } catch {
      setSessions([]);
    } finally {
      setSessionsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'notifications') loadNotifications();
    if (activeTab === 'security') loadSessions();
  }, [activeTab, loadNotifications, loadSessions]);

  const handleSave = async (partial = draft) => {
    setSaving(true);
    try {
      await updateUserSettings(partial);
      showToast(t('common.saved', 'Settings saved successfully.'), 'success');
    } catch (err) {
      showToast(err.message || 'Failed to save settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleThemeSelect = async (mode) => {
    const next = { ...draft, theme_mode: mode };
    setDraft(next);
    await handleSave({ theme_mode: mode });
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

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    if (!pwForm.current_password || !pwForm.new_password || !pwForm.confirm_password) {
      showToast('All password fields are required.', 'error');
      return;
    }
    if (pwForm.new_password.length < 8) {
      showToast('New password must be at least 8 characters long.', 'error');
      return;
    }
    if (pwForm.new_password !== pwForm.confirm_password) {
      showToast('New password and confirmation do not match.', 'error');
      return;
    }
    setPwSaving(true);
    try {
      await apiRequest('/auth/change-password', {
        method: 'POST',
        body: {
          current_password: pwForm.current_password,
          new_password: pwForm.new_password,
        },
      });
      setPwForm({ current_password: '', new_password: '', confirm_password: '' });
      showToast('Password updated successfully.', 'success');
    } catch (err) {
      showToast(err.message || 'Unable to update password.', 'error');
    } finally {
      setPwSaving(false);
    }
  };

  const handleRevokeSession = async (jti) => {
    const ok = await confirm({
      title: 'Confirm Action',
      message: 'Revoke this active session? That device will be signed out.',
      confirmText: 'Revoke',
      cancelText: 'Cancel',
      variant: 'warning',
    });
    if (!ok) return;
    try {
      await apiRequest(`/settings/sessions/${encodeURIComponent(jti)}`, { method: 'DELETE' });
      showToast('Session revoked successfully.', 'success');
      loadSessions();
    } catch (err) {
      showToast(err.message || 'Failed to revoke session.', 'error');
    }
  };

  const previewNow = new Date();
  const isModal = Boolean(modalCategory);

  const panelContent = (
        <div className="min-w-0">
          {activeTab === 'appearance' && (
            <SettingsCard
              icon={Palette}
              title="Appearance"
              description="Choose how AttendFlow looks on this device. Changes apply immediately across the entire app."
            >
              <ThemeSelectorGrid value={draft.theme_mode} onChange={handleThemeSelect} />
            </SettingsCard>
          )}

          {activeTab === 'notifications' && (
            <SettingsCard
              icon={Bell}
              title="Notifications"
              description="Control which alerts you receive and review your notification history."
              footer={
                <>
                  <button
                    type="button"
                    disabled={saving}
                    className={BTN_SECONDARY}
                    onClick={(e) => {
                      e.preventDefault();
                      setDraft({
                        ...settings,
                        notifications: {
                          attendance_notifications: Boolean(settings?.notifications?.attendance_notifications),
                          leave_approval_notifications: Boolean(settings?.notifications?.leave_approval_notifications),
                          holiday_alerts: Boolean(settings?.notifications?.holiday_alerts),
                        },
                      });
                      onClose?.();
                    }}
                  >
                    {t('common.cancel', 'Cancel')}
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    className={BTN_PRIMARY}
                    onClick={() => handleSave({ notifications: draft.notifications })}
                  >
                    <Save className="w-3.5 h-3.5" />
                    {saving ? t('common.saving', 'Saving...') : t('common.saveChanges', 'Save Changes')}
                  </button>
                </>
              }
            >
              <div>
                <SettingsToggle
                  label="Attendance Notifications"
                  description="Alerts for punch-in, punch-out confirmations, and daily attendance reminders."
                  checked={draft.notifications?.attendance_notifications}
                  onChange={(val) =>
                    setDraft((d) => ({
                      ...d,
                      notifications: { ...d.notifications, attendance_notifications: val },
                    }))
                  }
                />
                <SettingsToggle
                  label="Leave Approval Notifications"
                  description="Updates when your leave requests are approved, rejected, or pending."
                  checked={draft.notifications?.leave_approval_notifications}
                  onChange={(val) =>
                    setDraft((d) => ({
                      ...d,
                      notifications: { ...d.notifications, leave_approval_notifications: val },
                    }))
                  }
                />
                <SettingsToggle
                  label="Holiday Alerts"
                  description="Advance reminders for upcoming company and government holidays."
                  checked={draft.notifications?.holiday_alerts}
                  onChange={(val) =>
                    setDraft((d) => ({
                      ...d,
                      notifications: { ...d.notifications, holiday_alerts: val },
                    }))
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

          {activeTab === 'security' && (
            <div className="space-y-5">
              <SettingsCard
                icon={Shield}
                title="Change Password"
                description="Update your account password to keep your AttendFlow account secure."
              >
                <form onSubmit={handlePasswordChange} className="space-y-4 max-w-md">
                  <div>
                    <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1.5">
                      Current Password
                    </label>
                    <input
                      type="password"
                      className={INPUT_CLS}
                      value={pwForm.current_password}
                      onChange={(e) =>
                        setPwForm((f) => ({ ...f, current_password: e.target.value }))
                      }
                      placeholder="Enter current password"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1.5">
                      New Password
                    </label>
                    <input
                      type="password"
                      className={INPUT_CLS}
                      value={pwForm.new_password}
                      onChange={(e) =>
                        setPwForm((f) => ({ ...f, new_password: e.target.value }))
                      }
                      placeholder="Minimum 8 characters"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1.5">
                      Confirm New Password
                    </label>
                    <input
                      type="password"
                      className={INPUT_CLS}
                      value={pwForm.confirm_password}
                      onChange={(e) =>
                        setPwForm((f) => ({ ...f, confirm_password: e.target.value }))
                      }
                      placeholder="Re-enter new password"
                    />
                  </div>
                  <button type="submit" disabled={pwSaving} className={BTN_PRIMARY}>
                    <Shield className="w-3.5 h-3.5" />
                    {pwSaving ? 'Updating...' : 'Update Password'}
                  </button>
                </form>
              </SettingsCard>

              <SettingsCard
                icon={Laptop}
                title="Active Sessions"
                description="Review devices currently signed in to your account and revoke unused sessions."
              >
                {sessionsLoading ? (
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">Loading sessions...</p>
                ) : sessions.length === 0 ? (
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">No active sessions found.</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-[#24344F]">
                    {sessions.map((s) => (
                      <div key={s.id} className="py-3 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-[#1E2E4A] text-[#334155] dark:text-[#CBD5E1] flex items-center justify-center shrink-0">
                            <Laptop className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                                Session #{s.id}
                              </span>
                              {s.is_current && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300">
                                  Current Device
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-0.5 truncate">
                              Started: {String(s.created_at).slice(0, 19)} · Expires:{' '}
                              {String(s.expires_at).slice(0, 19)}
                            </div>
                          </div>
                        </div>
                        {!s.is_current && (
                          <button
                            type="button"
                            onClick={() => handleRevokeSession(s.jti)}
                            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-rose-200 dark:border-rose-500/40 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Revoke
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </SettingsCard>
            </div>
          )}

          {activeTab === 'datetime' && (
            <SettingsCard
              icon={Clock}
              title="Date & Time"
              description="Choose how dates and times are displayed across AttendFlow."
              footer={
                <>
                  <button
                    type="button"
                    disabled={saving}
                    className={BTN_SECONDARY}
                    onClick={(e) => {
                      e.preventDefault();
                      setDraft({
                        ...settings,
                        notifications: {
                          attendance_notifications: Boolean(settings?.notifications?.attendance_notifications),
                          leave_approval_notifications: Boolean(settings?.notifications?.leave_approval_notifications),
                          holiday_alerts: Boolean(settings?.notifications?.holiday_alerts),
                        },
                      });
                      onClose?.();
                    }}
                  >
                    {t('common.cancel', 'Cancel')}
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    className={BTN_PRIMARY}
                    onClick={() =>
                      handleSave({
                        date_format: draft.date_format,
                        time_format: draft.time_format,
                      })
                    }
                  >
                    <Save className="w-3.5 h-3.5" />
                    {saving ? t('common.saving', 'Saving...') : t('common.saveChanges', 'Save Changes')}
                  </button>
                </>
              }
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1.5">
                    Date Format
                  </label>
                  <select
                    className={INPUT_CLS}
                    value={draft.date_format}
                    onChange={(e) => setDraft((d) => ({ ...d, date_format: e.target.value }))}
                  >
                    <option value="DD-MM-YYYY">DD-MM-YYYY (22-12-2026)</option>
                    <option value="YYYY-MM-DD">YYYY-MM-DD (2026-12-22)</option>
                    <option value="MM/DD/YYYY">MM/DD/YYYY (12/22/2026)</option>
                    <option value="DD MMM YYYY">DD MMM YYYY (22 Dec 2026)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1.5">
                    Time Format
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { id: '12h', label: '12-Hour Format' },
                      { id: '24h', label: '24-Hour Format' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setDraft((d) => ({ ...d, time_format: opt.id }))}
                        className={`h-10 rounded-[12px] border text-xs font-semibold transition-all cursor-pointer ${
                          draft.time_format === opt.id
                            ? 'bg-[#2563EB] text-white border-[#2563EB]'
                            : 'bg-white dark:bg-[#111B30] text-[#334155] dark:text-[#CBD5E1] border-[#CBD5E1] dark:border-[#304363]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="rounded-[12px] bg-slate-50 dark:bg-[#111B30] border border-[#E2E8F0] dark:border-[#2A3B59] px-4 py-3 text-xs text-[#475569] dark:text-[#CBD5E1]">
                <span className="font-semibold">Live Preview: </span>
                {formatDateWithPref(previewNow, draft.date_format)} ·{' '}
                {formatTimeWithPref(previewNow, draft.time_format)}
              </div>
            </SettingsCard>
          )}

          {activeTab === 'language' && (
            <SettingsCard
              icon={Globe}
              title="Language"
              description="Select your preferred display language for navigation, headers, and settings."
              footer={
                <button
                  type="button"
                  disabled={saving}
                  className={BTN_PRIMARY}
                  onClick={() => handleSave({ language: draft.language })}
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? t('common.saving', 'Saving...') : t('common.saveChanges', 'Save Changes')}
                </button>
              }
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                {[
                  { id: 'en', title: 'English', subtitle: 'Default application language' },
                  { id: 'ta', title: 'தமிழ் (Tamil)', subtitle: 'பயன்பாட்டு மொழி தமிழ்' },
                  { id: 'hi', title: 'हिन्दी (Hindi)', subtitle: 'एप्लिकेशन की भाषा हिन्दी' },
                ].map((lang) => {
                  const active = draft.language === lang.id;
                  return (
                    <button
                      key={lang.id}
                      type="button"
                      onClick={() => setDraft((d) => ({ ...d, language: lang.id }))}
                      className={`p-4 rounded-[14px] border-2 text-left transition-all cursor-pointer flex items-center justify-between ${
                        active
                          ? 'border-[#2563EB] bg-[#EFF6FF]/60 dark:bg-[#1E3A8A]/25'
                          : 'border-[#E2E8F0] dark:border-[#2A3B59] bg-white dark:bg-[#111B30]'
                      }`}
                    >
                      <div>
                        <div className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                          {lang.title}
                        </div>
                        <div className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                          {lang.subtitle}
                        </div>
                      </div>
                      {active && <CheckCircle2 className="w-5 h-5 text-[#2563EB]" />}
                    </button>
                  );
                })}
              </div>
            </SettingsCard>
          )}

          {activeTab === 'calendar' && (
            <SettingsCard
              icon={Calendar}
              title="Calendar Preferences"
              description="Customize your default Calendar layout and first day of the week."
              footer={
                <button
                  type="button"
                  disabled={saving}
                  className={BTN_PRIMARY}
                  onClick={() =>
                    handleSave({
                      calendar_view: draft.calendar_view,
                      week_start_day: draft.week_start_day,
                    })
                  }
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? t('common.saving', 'Saving...') : t('common.saveChanges', 'Save Changes')}
                </button>
              }
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1.5">
                    Calendar View
                  </label>
                  <select
                    className={INPUT_CLS}
                    value={draft.calendar_view}
                    onChange={(e) => setDraft((d) => ({ ...d, calendar_view: e.target.value }))}
                  >
                    <option value="month">Month Grid</option>
                    <option value="week">Week View</option>
                    <option value="list">List / Agenda View</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1.5">
                    Week Start Day
                  </label>
                  <select
                    className={INPUT_CLS}
                    value={draft.week_start_day}
                    onChange={(e) => setDraft((d) => ({ ...d, week_start_day: e.target.value }))}
                  >
                    <option value="sunday">Sunday</option>
                    <option value="monday">Monday</option>
                  </select>
                </div>
              </div>
            </SettingsCard>
          )}

          {activeTab === 'reports' && (
            <SettingsCard
              icon={FileSpreadsheet}
              title="Report Preferences"
              description="Set your default export format for attendance reports."
              footer={
                <button
                  type="button"
                  disabled={saving}
                  className={BTN_PRIMARY}
                  onClick={() =>
                    handleSave({
                      report_pdf_format: draft.report_pdf_format,
                      report_excel_format: draft.report_excel_format,
                    })
                  }
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? t('common.saving', 'Saving...') : t('common.saveChanges', 'Save Changes')}
                </button>
              }
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1.5">
                    Default PDF Format
                  </label>
                  <select
                    className={INPUT_CLS}
                    value={draft.report_pdf_format}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, report_pdf_format: e.target.value }))
                    }
                  >
                    <option value="A4-landscape">A4 Landscape</option>
                    <option value="A4-portrait">A4 Portrait</option>
                    <option value="Letter-landscape">Letter Landscape</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1.5">
                    Default Excel Format
                  </label>
                  <select
                    className={INPUT_CLS}
                    value={draft.report_excel_format}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, report_excel_format: e.target.value }))
                    }
                  >
                    <option value="xlsx">Excel Workbook (.xlsx)</option>
                    <option value="csv">Comma-Separated Values (.csv)</option>
                  </select>
                </div>
              </div>
            </SettingsCard>
          )}

          {activeTab === 'accessibility' && (
            <SettingsCard
              icon={Accessibility}
              title="Accessibility"
              description="Adjust text size and motion preferences for comfortable viewing."
              footer={
                <button
                  type="button"
                  disabled={saving}
                  className={BTN_PRIMARY}
                  onClick={() =>
                    handleSave({
                      font_size: draft.font_size,
                      reduce_animations: draft.reduce_animations,
                    })
                  }
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? t('common.saving', 'Saving...') : t('common.saveChanges', 'Save Changes')}
                </button>
              }
            >
              <div>
                <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-2">
                  Font Size
                </label>
                <div className="grid grid-cols-3 gap-2.5">
                  {[
                    { id: 'small', label: 'Small' },
                    { id: 'medium', label: 'Medium (Default)' },
                    { id: 'large', label: 'Large' },
                  ].map((sz) => (
                    <button
                      key={sz.id}
                      type="button"
                      onClick={() => setDraft((d) => ({ ...d, font_size: sz.id }))}
                      className={`h-10 rounded-[12px] border text-xs font-semibold transition-all cursor-pointer ${
                        draft.font_size === sz.id
                          ? 'bg-[#2563EB] text-white border-[#2563EB]'
                          : 'bg-white dark:bg-[#111B30] text-[#334155] dark:text-[#CBD5E1] border-[#CBD5E1] dark:border-[#304363]'
                      }`}
                    >
                      {sz.label}
                    </button>
                  ))}
                </div>
              </div>
              <SettingsToggle
                label="Reduce Animations"
                description="Minimize page transitions, slides, and decorative motion across AttendFlow."
                checked={draft.reduce_animations}
                onChange={(val) => setDraft((d) => ({ ...d, reduce_animations: val }))}
              />
            </SettingsCard>
          )}

          {(activeTab === 'about' || activeTab === 'app_updates') && (
            <div className="space-y-5">
              <SettingsCard
                icon={Info}
                title={t('settings.about', 'About Application')}
                description="Version details and runtime build information for AttendFlow."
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
                    { label: 'Connection Status', value: connectionStatus || 'CONNECTED' },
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
        </div>
  );

  if (isModal) return panelContent;
  return <div className="space-y-5">{panelContent}</div>;
}
