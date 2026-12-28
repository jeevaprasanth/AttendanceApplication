import React, { useEffect, useState } from 'react';
import {
  X,
  ArrowLeft,
  User,
  Hash,
  Briefcase,
  Building2,
  Users,
  BadgeCheck,
  FolderKanban,
  Code2,
  Loader2,
} from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import UserAvatar from '../common/UserAvatar.jsx';

/**
 * Right-side read-only Employee Profile Panel for Communication.
 * Replaces the old centered popup modal. Contractor Name is strictly omitted.
 */
export default function EmployeeProfilePanel({ userId, onClose, onBackToGroup = null }) {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!userId) {
      setProfile(null);
      setError('');
      return undefined;
    }

    let cancelled = false;
    setProfile(null);
    setError('');
    setLoading(true);

    apiRequest(`/communication/employees/${userId}/profile`)
      .then((res) => {
        if (cancelled) return;
        setProfile(res?.profile || null);
      })
      .catch((err) => {
        if (cancelled) return;
        setProfile(null);
        setError(err?.message || 'Unable to load profile.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!userId) return null;

  const presence = profile?.presence || 'OFFLINE';
  const presenceLabel =
    presence === 'BUSY' ? 'Busy' : presence === 'ONLINE' ? 'Online' : 'Offline';
  const presenceColor =
    presence === 'BUSY'
      ? 'bg-rose-500'
      : presence === 'ONLINE'
        ? 'bg-emerald-500'
        : 'bg-slate-400';

  const details = profile
    ? [
        { icon: User, label: 'Employee Name', value: profile.employee_name },
        { icon: Hash, label: 'PS Number', value: profile.ps_number },
        { icon: Briefcase, label: 'Designation', value: profile.designation },
        { icon: Building2, label: 'Department', value: profile.department_name },
        { icon: Users, label: 'Reporting Manager', value: profile.reporting_manager },
        { icon: BadgeCheck, label: 'Manager Designation', value: profile.reporting_manager_designation },
        { icon: FolderKanban, label: 'Assigned Project', value: profile.project_name },
        { icon: Code2, label: 'Project Code', value: profile.project_code },
      ]
    : [];

  return (
    <aside
      aria-label="Employee Profile"
      className="fixed inset-y-0 right-0 z-[9990] w-full max-w-[360px] xl:static xl:z-auto xl:w-[330px] 2xl:w-[360px] xl:shrink-0 h-full flex flex-col bg-white dark:bg-[#162238] border-l border-[#E2E8F0] dark:border-[#24344F] shadow-2xl xl:shadow-none min-h-0 overflow-hidden transition-transform duration-200"
    >
      {/* Top Bar */}
      <div className="px-4 py-3 border-b border-[#E2E8F0] dark:border-[#24344F] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {onBackToGroup && (
            <button
              type="button"
              onClick={onBackToGroup}
              title="Back to Group Info"
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-[#1E2E4A] text-[#475569] dark:text-[#CBD5E1] cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] truncate">
            Employee Profile
          </h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close profile panel"
          className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-[#1E2E4A] text-[#64748B] dark:text-[#94A3B8] cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-4 min-h-0">
        {loading ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-[#64748B]">
            <Loader2 className="w-5 h-5 animate-spin text-[#2563EB]" />
            <span>Loading profile...</span>
          </div>
        ) : error || !profile ? (
          <div className="py-10 text-center text-xs text-[#64748B]">
            {error || 'Profile unavailable.'}
          </div>
        ) : (
          <>
            {/* Profile Header (stacked cleanly to prevent any overlap on long names!) */}
            <div className="rounded-[16px] bg-gradient-to-br from-[#EFF6FF] via-white to-[#F8FAFF] dark:from-[#1E2E4A] dark:via-[#162238] dark:to-[#111C30] border border-[#E2E8F0] dark:border-[#2A3B59] p-4 flex flex-col items-center text-center gap-2.5">
              <div className="relative shrink-0">
                <UserAvatar
                  src={profile.profile_image_url}
                  name={profile.employee_name}
                  className="w-20 h-20 ring-4 ring-white dark:ring-[#162238] shadow-md"
                  textClassName="text-xl"
                />
                <span
                  title={presenceLabel}
                  className={`absolute bottom-1 right-1 w-3.5 h-3.5 rounded-full ring-2 ring-white dark:ring-[#162238] ${presenceColor}`}
                />
              </div>

              <div className="w-full min-w-0 space-y-1">
                <h4 className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC] break-words leading-snug">
                  {profile.employee_name || '—'}
                </h4>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8] break-words">
                  {profile.designation || '—'}
                </p>
                <div className="pt-1 flex justify-center">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white dark:bg-[#0F172A]/60 border border-[#E2E8F0] dark:border-[#304363] text-[#334155] dark:text-[#CBD5E1]">
                    <span className={`w-2 h-2 rounded-full ${presenceColor}`} />
                    {presenceLabel}
                  </span>
                </div>
              </div>
            </div>

            {/* Details Cards */}
            <div className="space-y-2.5">
              {details.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.label}
                    className="rounded-[12px] p-3 bg-[#F8FAFF] dark:bg-[#1C2B45] border border-[#E2E8F0] dark:border-[#2A3B59] flex items-start gap-2.5 min-w-0"
                  >
                    <Icon className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                        {item.label}
                      </div>
                      <div className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] mt-0.5 break-words">
                        {item.value || '—'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
