import React, { useCallback, useEffect, useState } from 'react';
import {
  Rocket,
  Save,
  Plus,
  Trash2,
  RefreshCw,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useConfirm } from '../../context/ConfirmContext.jsx';
import {
  BTN_PRIMARY,
  BTN_SECONDARY,
  INPUT_CLS,
  SettingsCard,
  SettingsToggle,
} from './SettingsPrimitives.jsx';

export default function AdminUpdatesSection() {
  const { showToast } = useToast();
  const { confirm } = useConfirm();

  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [settingsDraft, setSettingsDraft] = useState({
    auto_check_enabled: true,
    notify_users_enabled: true,
    release_channel: 'stable',
    update_feed_url: '',
  });
  const [releaseForm, setReleaseForm] = useState({
    version_number: '',
    release_channel: 'stable',
    platform: 'win32',
    architecture: 'x64',
    download_url: '',
    installer_filename: '',
    file_checksum_sha512: '',
    release_notes: '',
    is_published: true,
    is_mandatory: false,
  });

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/updates/admin/overview');
      setOverview(res);
      if (res.update_settings) {
        setSettingsDraft({
          auto_check_enabled: Boolean(res.update_settings.auto_check_enabled),
          notify_users_enabled: Boolean(res.update_settings.notify_users_enabled),
          release_channel: res.update_settings.release_channel || 'stable',
          update_feed_url: res.update_settings.update_feed_url || '',
        });
      }
    } catch (err) {
      showToast(err.message || 'Unable to load update management data.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleSaveUpdateSettings = async () => {
    setSavingSettings(true);
    try {
      const res = await apiRequest('/updates/admin/settings', {
        method: 'PUT',
        body: settingsDraft,
      });
      showToast(res.message || 'Update settings saved.', 'success');
      loadOverview();
    } catch (err) {
      showToast(err.message || 'Failed to save update settings.', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handlePublishRelease = async (e) => {
    e.preventDefault();
    if (!releaseForm.version_number.trim() || !releaseForm.download_url.trim()) {
      showToast('Version number and HTTPS download URL are required.', 'error');
      return;
    }
    setPublishing(true);
    try {
      const res = await apiRequest('/updates/admin/releases', {
        method: 'POST',
        body: releaseForm,
      });
      showToast(res.message || 'Release saved.', 'success');
      setReleaseForm({
        version_number: '',
        release_channel: 'stable',
        platform: 'win32',
        architecture: 'x64',
        download_url: '',
        installer_filename: '',
        file_checksum_sha512: '',
        release_notes: '',
        is_published: true,
        is_mandatory: false,
      });
      loadOverview();
    } catch (err) {
      showToast(err.message || 'Failed to publish release.', 'error');
    } finally {
      setPublishing(false);
    }
  };

  const handleToggleReleaseFlag = async (release, patch) => {
    try {
      await apiRequest(`/updates/admin/releases/${release.id}`, {
        method: 'PATCH',
        body: patch,
      });
      showToast(`Release v${release.version_number} updated.`, 'success');
      loadOverview();
    } catch (err) {
      showToast(err.message || 'Failed to update release.', 'error');
    }
  };

  const handleDeleteRelease = async (release) => {
    const ok = await confirm({
      title: 'Delete Draft Release',
      message: `Delete draft release metadata for v${release.version_number}?`,
      confirmText: 'Delete',
      cancelText: 'Cancel',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await apiRequest(`/updates/admin/releases/${release.id}`, { method: 'DELETE' });
      showToast('Draft release deleted.', 'success');
      loadOverview();
    } catch (err) {
      showToast(err.message || 'Failed to delete release.', 'error');
    }
  };

  if (loading && !overview) {
    return (
      <div className="rounded-[20px] bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#2A3B59] p-10 text-center text-sm text-[#64748B]">
        Loading application update management...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Overview Cards */}
      <SettingsCard
        icon={Rocket}
        title="Application Update Management"
        description="Manage approved Electron desktop releases, update distribution settings, employee versions, and update history."
        badge={
          <button type="button" className={BTN_SECONDARY} onClick={loadOverview}>
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          {[
            {
              label: 'Current Published Version',
              value: `v${overview?.current_published_version || '1.0.0'}`,
            },
            {
              label: 'Latest Available Version',
              value: `v${overview?.latest_available_version || '1.0.0'}`,
            },
            {
              label: 'Published Release Date',
              value: overview?.current_published_release?.published_at
                ? String(overview.current_published_release.published_at).slice(0, 10)
                : 'No published release',
            },
          ].map((c) => (
            <div
              key={c.label}
              className="rounded-[12px] border border-[#E2E8F0] dark:border-[#2A3B59] bg-slate-50/70 dark:bg-[#111B30] px-4 py-3"
            >
              <div className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                {c.label}
              </div>
              <div className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC] mt-0.5">
                {c.value}
              </div>
            </div>
          ))}
        </div>

        <div className="pt-2">
          <SettingsToggle
            label="Automatic Update Check"
            description="Allow installed Electron desktop apps to check for approved updates in the background on startup."
            checked={settingsDraft.auto_check_enabled}
            onChange={(val) => setSettingsDraft((d) => ({ ...d, auto_check_enabled: val }))}
          />
          <SettingsToggle
            label="Update Notifications"
            description="Notify desktop users when a new approved version is published."
            checked={settingsDraft.notify_users_enabled}
            onChange={(val) => setSettingsDraft((d) => ({ ...d, notify_users_enabled: val }))}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1.5">
              Release Channel
            </label>
            <select
              className={INPUT_CLS}
              value={settingsDraft.release_channel}
              onChange={(e) => setSettingsDraft((d) => ({ ...d, release_channel: e.target.value }))}
            >
              <option value="stable">Stable (Recommended)</option>
              <option value="beta">Beta</option>
              <option value="alpha">Alpha</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1.5">
              Trusted HTTPS Update Feed URL
            </label>
            <input
              className={INPUT_CLS}
              placeholder="https://updates.yourcompany.com/attendflow/win"
              value={settingsDraft.update_feed_url}
              onChange={(e) => setSettingsDraft((d) => ({ ...d, update_feed_url: e.target.value }))}
            />
          </div>
        </div>
        <div className="flex justify-end">
          <button
            type="button"
            disabled={savingSettings}
            onClick={handleSaveUpdateSettings}
            className={BTN_PRIMARY}
          >
            <Save className="w-3.5 h-3.5" />
            {savingSettings ? 'Saving...' : 'Save Update Settings'}
          </button>
        </div>
      </SettingsCard>

      {/* Publish Approved Release Metadata */}
      <SettingsCard
        icon={Plus}
        title="Publish Approved Release Metadata"
        description="Register verified build metadata hosted on your trusted HTTPS release server. Installer binaries are never stored in MySQL."
      >
        <form onSubmit={handlePublishRelease} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1">
                Version (SemVer)
              </label>
              <input
                className={INPUT_CLS}
                placeholder="1.1.0"
                value={releaseForm.version_number}
                onChange={(e) => setReleaseForm((f) => ({ ...f, version_number: e.target.value }))}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1">
                Channel
              </label>
              <select
                className={INPUT_CLS}
                value={releaseForm.release_channel}
                onChange={(e) => setReleaseForm((f) => ({ ...f, release_channel: e.target.value }))}
              >
                <option value="stable">stable</option>
                <option value="beta">beta</option>
                <option value="alpha">alpha</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1">
                Platform
              </label>
              <select
                className={INPUT_CLS}
                value={releaseForm.platform}
                onChange={(e) => setReleaseForm((f) => ({ ...f, platform: e.target.value }))}
              >
                <option value="win32">Windows (win32)</option>
                <option value="darwin">macOS (darwin)</option>
                <option value="linux">Linux (linux)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1">
                Architecture
              </label>
              <select
                className={INPUT_CLS}
                value={releaseForm.architecture}
                onChange={(e) => setReleaseForm((f) => ({ ...f, architecture: e.target.value }))}
              >
                <option value="x64">x64</option>
                <option value="arm64">arm64</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1">
                HTTPS Download URL
              </label>
              <input
                className={INPUT_CLS}
                placeholder="https://updates.yourcompany.com/AttendFlow-Setup-1.1.0.exe"
                value={releaseForm.download_url}
                onChange={(e) => setReleaseForm((f) => ({ ...f, download_url: e.target.value }))}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1">
                SHA-512 Checksum (optional)
              </label>
              <input
                className={INPUT_CLS}
                placeholder="From latest.yml"
                value={releaseForm.file_checksum_sha512}
                onChange={(e) =>
                  setReleaseForm((f) => ({ ...f, file_checksum_sha512: e.target.value }))
                }
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1">
              Release Notes
            </label>
            <textarea
              rows={2}
              className={`${INPUT_CLS} h-auto py-2`}
              placeholder="Summary of bug fixes and improvements..."
              value={releaseForm.release_notes}
              onChange={(e) => setReleaseForm((f) => ({ ...f, release_notes: e.target.value }))}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-[#334155] dark:text-[#CBD5E1]">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={releaseForm.is_published}
                  onChange={(e) =>
                    setReleaseForm((f) => ({ ...f, is_published: e.target.checked }))
                  }
                />
                Publish immediately
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={releaseForm.is_mandatory}
                  onChange={(e) =>
                    setReleaseForm((f) => ({ ...f, is_mandatory: e.target.checked }))
                  }
                />
                Mark as mandatory update
              </label>
            </div>
            <button type="submit" disabled={publishing} className={BTN_PRIMARY}>
              <Plus className="w-4 h-4" />
              {publishing ? 'Saving...' : 'Save Release Metadata'}
            </button>
          </div>
        </form>
      </SettingsCard>

      {/* Published Releases Table */}
      <SettingsCard
        icon={CheckCircle2}
        title="Application Releases"
        description="Manage published status and mandatory flags for registered releases."
      >
        {!overview?.releases?.length ? (
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
            No releases registered yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-[12px] border border-[#E2E8F0] dark:border-[#2A3B59]">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-[#111B30] text-[#64748B] dark:text-[#94A3B8] border-b border-[#E2E8F0] dark:border-[#2A3B59]">
                <tr>
                  <th className="px-3.5 py-2.5 font-semibold">Version</th>
                  <th className="px-3.5 py-2.5 font-semibold">Target</th>
                  <th className="px-3.5 py-2.5 font-semibold">Status</th>
                  <th className="px-3.5 py-2.5 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#24344F]">
                {overview.releases.map((rel) => (
                  <tr key={rel.id}>
                    <td className="px-3.5 py-2.5 font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                      v{rel.version_number}
                      {rel.is_mandatory && (
                        <span className="ml-2 px-1.5 py-0.5 rounded text-[10px] bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300">
                          Mandatory
                        </span>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 text-[#64748B] dark:text-[#94A3B8]">
                      {rel.release_channel} · {rel.platform}/{rel.architecture}
                    </td>
                    <td className="px-3.5 py-2.5">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
                          rel.is_published
                            ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {rel.is_published ? 'Published' : 'Draft'}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="text-[11px] font-semibold text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
                        onClick={() =>
                          handleToggleReleaseFlag(rel, { is_published: !rel.is_published })
                        }
                      >
                        {rel.is_published ? 'Unpublish' : 'Publish'}
                      </button>
                      <button
                        type="button"
                        className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                        onClick={() =>
                          handleToggleReleaseFlag(rel, { is_mandatory: !rel.is_mandatory })
                        }
                      >
                        {rel.is_mandatory ? 'Make Optional' : 'Mark Mandatory'}
                      </button>
                      {!rel.is_published && (
                        <button
                          type="button"
                          className="text-rose-500 hover:text-rose-600 cursor-pointer"
                          onClick={() => handleDeleteRelease(rel)}
                          aria-label={`Delete draft v${rel.version_number}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SettingsCard>

      {/* Employee Installed Versions & Update History */}
      <SettingsCard
        icon={Clock}
        title="Employee Update Status & History"
        description="View each employee's reported version and recent desktop update events."
      >
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <div className="overflow-x-auto rounded-[12px] border border-[#E2E8F0] dark:border-[#2A3B59]">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-[#111B30] text-[#64748B] dark:text-[#94A3B8] border-b border-[#E2E8F0] dark:border-[#2A3B59]">
                <tr>
                  <th className="px-3 py-2 font-semibold">Employee</th>
                  <th className="px-3 py-2 font-semibold">Version</th>
                  <th className="px-3 py-2 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#24344F]">
                {(overview?.employee_versions || []).map((emp) => (
                  <tr key={emp.user_id}>
                    <td className="px-3 py-2 font-medium text-[#0F172A] dark:text-[#F8FAFC]">
                      {emp.employee_name}{' '}
                      <span className="text-[#94A3B8]">({emp.ps_number})</span>
                    </td>
                    <td className="px-3 py-2 text-[#475569] dark:text-[#CBD5E1]">
                      {emp.installed_version}
                    </td>
                    <td className="px-3 py-2 text-[#64748B] dark:text-[#94A3B8]">
                      {emp.update_status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="overflow-x-auto rounded-[12px] border border-[#E2E8F0] dark:border-[#2A3B59]">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-[#111B30] text-[#64748B] dark:text-[#94A3B8] border-b border-[#E2E8F0] dark:border-[#2A3B59]">
                <tr>
                  <th className="px-3 py-2 font-semibold">Time</th>
                  <th className="px-3 py-2 font-semibold">User</th>
                  <th className="px-3 py-2 font-semibold">Event</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#24344F]">
                {!overview?.update_history?.length ? (
                  <tr>
                    <td colSpan={3} className="px-3 py-4 text-center text-[#64748B]">
                      No update events recorded yet.
                    </td>
                  </tr>
                ) : (
                  overview.update_history.slice(0, 20).map((h) => (
                    <tr key={h.id}>
                      <td className="px-3 py-2 whitespace-nowrap text-[#64748B] dark:text-[#94A3B8]">
                        {String(h.updated_at).slice(0, 19)}
                      </td>
                      <td className="px-3 py-2 font-medium text-[#0F172A] dark:text-[#F8FAFC]">
                        {h.employee_name}
                      </td>
                      <td className="px-3 py-2 text-[#334155] dark:text-[#CBD5E1]">
                        {h.update_status}
                        {h.new_version ? ` → v${h.new_version}` : ''}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </SettingsCard>
    </div>
  );
}
