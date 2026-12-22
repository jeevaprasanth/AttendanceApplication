import React, { useCallback, useEffect, useState } from 'react';
import { Download, RefreshCw, RotateCw, CheckCircle2, AlertCircle, MonitorSmartphone } from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useConfirm } from '../../context/ConfirmContext.jsx';
import { BTN_PRIMARY, BTN_SECONDARY, SettingsCard } from './SettingsPrimitives.jsx';

export default function AppUpdatePanel({ appMeta }) {
  const isDesktop = Boolean(typeof window !== 'undefined' && window.electronAPI?.isDesktop);
  const { showToast } = useToast();
  const { confirm } = useConfirm();

  const [checking, setChecking] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [updateStatus, setUpdateStatus] = useState('idle'); // idle | up-to-date | available | downloading | downloaded | error
  const [currentVersion, setCurrentVersion] = useState(
    (isDesktop && window.electronAPI?.appVersion) || appMeta?.version || '1.0.0'
  );
  const [latestRelease, setLatestRelease] = useState(null);
  const [lastChecked, setLastChecked] = useState(null);
  const [errorText, setErrorText] = useState('');

  const recordHistory = useCallback(async (status, newVersion = null, errorDetails = null) => {
    try {
      await apiRequest('/updates/history', {
        method: 'POST',
        body: {
          device_identifier: isDesktop ? 'electron-desktop' : 'web-browser',
          previous_version: currentVersion,
          new_version: newVersion,
          update_status: status,
          error_details: errorDetails,
        },
      });
    } catch {
      // non-blocking telemetry
    }
  }, [currentVersion, isDesktop]);

  useEffect(() => {
    if (isDesktop && window.electronAPI?.appVersion) {
      setCurrentVersion(window.electronAPI.appVersion);
    } else if (appMeta?.version) {
      setCurrentVersion(appMeta.version);
    }
  }, [isDesktop, appMeta?.version]);

  useEffect(() => {
    if (!isDesktop || typeof window.electronAPI?.onUpdateEvent !== 'function') return undefined;
    return window.electronAPI.onUpdateEvent((evt) => {
      if (!evt) return;
      if (evt.lastCheckedAt) setLastChecked(evt.lastCheckedAt);
      if (evt.status === 'checking') {
        setChecking(true);
        setErrorText('');
      } else if (evt.status === 'available') {
        setChecking(false);
        setUpdateStatus('available');
      } else if (evt.status === 'not-available') {
        setChecking(false);
        setUpdateStatus((prev) => (prev === 'available' ? prev : 'up-to-date'));
      } else if (evt.status === 'downloading') {
        setDownloading(true);
        setUpdateStatus('downloading');
        setProgress(Number(evt.progress || 0));
      } else if (evt.status === 'downloaded') {
        setDownloading(false);
        setProgress(100);
        setUpdateStatus('downloaded');
        recordHistory('DOWNLOADED', evt.availableVersion || latestRelease?.version_number);
        showToast('Update downloaded successfully. Restart AttendFlow to install the update.', 'success');
      } else if (evt.status === 'error') {
        setChecking(false);
        setDownloading(false);
        setErrorText(evt.error || 'Update error occurred.');
        setUpdateStatus('error');
        recordHistory('FAILED', latestRelease?.version_number, evt.error);
      }
    });
  }, [isDesktop, latestRelease?.version_number, recordHistory, showToast]);

  const handleCheckForUpdates = async () => {
    setChecking(true);
    setErrorText('');
    try {
      // 1. Fetch release metadata & configured trusted feed URL from backend API
      const res = await apiRequest(
        `/updates/latest?currentVersion=${encodeURIComponent(currentVersion)}&platform=win32&arch=x64`
      );
      setLastChecked(res.checked_at || new Date().toISOString());
      setLatestRelease(res.latest_release || null);

      const configuredFeed = res.update_settings?.update_feed_url?.trim() || '';

      // 2. On packaged Electron desktop, run the REAL electron-updater check against latest.yml
      if (isDesktop && window.electronAPI?.checkForUpdates) {
        if (configuredFeed && window.electronAPI?.setUpdateFeedUrl) {
          const feedRes = await window.electronAPI.setUpdateFeedUrl(configuredFeed);
          if (!feedRes?.ok) {
            setUpdateStatus('error');
            setErrorText(feedRes?.error || 'Update server URL is invalid.');
            await recordHistory('FAILED', res.latest_release?.version_number, feedRes?.error);
            showToast(feedRes?.error || 'Update server URL is invalid.', 'error');
            return;
          }
        }

        const nativeRes = await window.electronAPI.checkForUpdates();
        if (!nativeRes?.ok) {
          // Never report false "Up to date" when the update host is unreachable or unconfigured
          const errMsg = nativeRes?.error || 'Unable to reach the update server.';
          setUpdateStatus('error');
          setErrorText(errMsg);
          await recordHistory('FAILED', res.latest_release?.version_number, errMsg);
          showToast(errMsg, 'error');
          return;
        }
        // Events from electron-updater ('update-available' / 'update-not-available' / 'error') update UI
        if (res.update_available && res.latest_release) {
          await recordHistory('UPDATE_AVAILABLE', res.latest_release.version_number);
        } else if (nativeRes.status === 'not-available') {
          setUpdateStatus('up-to-date');
          await recordHistory('CHECKED_UP_TO_DATE', currentVersion);
          showToast('Your AttendFlow application is up to date.', 'success');
        }
        return;
      }

      // Web browser fallback: metadata check only
      if (res.update_available && res.latest_release) {
        setUpdateStatus('available');
        showToast(`AttendFlow v${res.latest_release.version_number} is available.`, 'info');
      } else {
        setUpdateStatus('up-to-date');
        showToast('Your AttendFlow application is up to date.', 'success');
      }
    } catch (err) {
      setUpdateStatus('error');
      setErrorText(err.message || 'Unable to reach the update server.');
      await recordHistory('FAILED', latestRelease?.version_number, err.message);
      showToast(err.message || 'Unable to reach the update server.', 'error');
    } finally {
      setChecking(false);
    }
  };

  const handleDownloadUpdate = async () => {
    if (!isDesktop || !window.electronAPI?.downloadUpdate) return;
    setDownloading(true);
    setProgress(0);
    setErrorText('');
    setUpdateStatus('downloading');
    await recordHistory('DOWNLOADING', latestRelease?.version_number);
    const res = await window.electronAPI.downloadUpdate();
    if (!res?.ok) {
      setDownloading(false);
      setUpdateStatus('error');
      setErrorText(res?.error || 'Download failed.');
      await recordHistory('FAILED', latestRelease?.version_number, res?.error);
      showToast(res?.error || 'Download failed.', 'error');
    }
  };

  const handleInstallUpdate = async () => {
    const ok = await confirm({
      title: 'Install Update & Restart',
      message:
        'Please save any pending work before restarting. AttendFlow will close, install the verified update, and relaunch automatically.',
      confirmText: 'Install & Restart',
      cancelText: 'Cancel',
      variant: 'warning',
    });
    if (!ok) return;
    await recordHistory('INSTALLING', latestRelease?.version_number);
    const res = await window.electronAPI?.installUpdate?.();
    if (!res?.ok) {
      showToast(res?.error || 'No verified update is ready to install.', 'error');
    }
  };

  const latestVersionLabel = latestRelease?.version_number
    ? `v${latestRelease.version_number}`
    : updateStatus === 'up-to-date'
      ? `v${currentVersion}`
      : '—';

  return (
    <SettingsCard
      icon={MonitorSmartphone}
      title="Application Updates"
      description={
        isDesktop
          ? 'Check for approved Electron desktop updates, verify integrity, and install without manual uninstallation.'
          : 'You are using the AttendFlow web application. Desktop installation updates apply only to the Electron app.'
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Current Version', value: `v${currentVersion}` },
          { label: 'Latest Available', value: latestVersionLabel },
          {
            label: 'Last Checked',
            value: lastChecked ? new Date(lastChecked).toLocaleString() : 'Not checked yet',
          },
          {
            label: 'Update Status',
            value:
              updateStatus === 'up-to-date'
                ? 'Up to date'
                : updateStatus === 'available'
                  ? 'Update available'
                  : updateStatus === 'downloading'
                    ? `Downloading (${progress}%)`
                    : updateStatus === 'downloaded'
                      ? 'Ready to install'
                      : updateStatus === 'error'
                        ? 'Error'
                        : 'Idle',
          },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-[12px] border border-[#E2E8F0] dark:border-[#2A3B59] bg-slate-50/70 dark:bg-[#111B30] px-3.5 py-2.5"
          >
            <div className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
              {item.label}
            </div>
            <div className="text-xs sm:text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] mt-0.5 truncate">
              {item.value}
            </div>
          </div>
        ))}
      </div>

      {updateStatus === 'up-to-date' && (
        <div className="flex items-center gap-2 rounded-[12px] bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 px-4 py-3 text-xs font-medium text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          Your AttendFlow application is up to date.
        </div>
      )}

      {updateStatus === 'available' && latestRelease && (
        <div className="rounded-[14px] bg-blue-50/80 dark:bg-[#1E3A8A]/25 border border-blue-200 dark:border-[#3B82F6]/35 p-4 space-y-2">
          <div className="text-sm font-bold text-[#1E3A8A] dark:text-[#93C5FD]">
            A new version of AttendFlow is available (v{latestRelease.version_number})
            {latestRelease.is_mandatory && (
              <span className="ml-2 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500 text-white">
                Mandatory
              </span>
            )}
          </div>
          {latestRelease.release_notes && (
            <p className="text-xs text-[#334155] dark:text-[#CBD5E1] whitespace-pre-line">
              {latestRelease.release_notes}
            </p>
          )}
        </div>
      )}

      {updateStatus === 'downloading' && (
        <div className="space-y-1.5">
          <div className="flex justify-between text-xs font-medium text-[#334155] dark:text-[#CBD5E1]">
            <span>Downloading update package...</span>
            <span>{progress}%</span>
          </div>
          <div className="h-2.5 rounded-full bg-slate-200 dark:bg-[#24344F] overflow-hidden">
            <div
              className="h-full bg-[#2563EB] transition-all duration-200"
              style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
            />
          </div>
        </div>
      )}

      {updateStatus === 'downloaded' && (
        <div className="flex items-center gap-2 rounded-[12px] bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 px-4 py-3 text-xs font-medium text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          AttendFlow update {latestRelease?.version_number || ''} is ready to install.
        </div>
      )}

      {updateStatus === 'error' && errorText && (
        <div className="flex items-center gap-2 rounded-[12px] bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-300">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {errorText}
        </div>
      )}

      {isDesktop ? (
        <div className="flex flex-wrap gap-2.5 pt-1">
          <button
            type="button"
            disabled={checking || downloading}
            onClick={handleCheckForUpdates}
            className={BTN_PRIMARY}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
            {checking ? 'Checking...' : 'Check for Updates'}
          </button>

          {updateStatus === 'available' && (
            <button
              type="button"
              disabled={downloading}
              onClick={handleDownloadUpdate}
              className={BTN_SECONDARY}
            >
              <Download className="w-3.5 h-3.5" />
              Download Update
            </button>
          )}

          {updateStatus === 'downloaded' && (
            <button
              type="button"
              onClick={handleInstallUpdate}
              className={BTN_PRIMARY}
            >
              <RotateCw className="w-3.5 h-3.5" />
              Install & Restart
            </button>
          )}
        </div>
      ) : (
        <div className="text-xs text-[#64748B] dark:text-[#94A3B8]">
          Web application version: <strong>v{currentVersion}</strong> (automatically updated on deployment).
        </div>
      )}
    </SettingsCard>
  );
}
