import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Building2, Hash, Briefcase, Users, FolderKanban, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import UserAvatar from '../common/UserAvatar.jsx';
import StatusBadge from '../common/StatusBadge.jsx';

/**
 * Read-only modal for viewing ANOTHER employee's profile.
 * Contractor Name is strictly omitted on both backend and frontend.
 */
export default function EmployeeProfileModal({ userId, onClose }) {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!userId) return;
    setLoading(true);
    apiRequest(`/communication/employees/${userId}/profile`)
      .then((res) => setProfile(res.profile || null))
      .catch(() => setProfile(null))
      .finally(() => setLoading(false));
  }, [userId]);

  if (!userId) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[10065] bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-[22px] bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#2A3B59] shadow-2xl overflow-hidden">
        <div
          className="h-20 relative px-4 pt-3 flex justify-end"
          style={{ background: 'linear-gradient(135deg, #2563EB, #4F6DF5, #6366F1)' }}
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile"
            className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 pb-6">
          {loading ? (
            <div className="py-10 text-center text-xs text-[#64748B]">Loading profile...</div>
          ) : !profile ? (
            <div className="py-10 text-center text-xs text-[#64748B]">Profile unavailable.</div>
          ) : (
            <>
              <div className="-mt-10 flex items-end gap-3.5 mb-4">
                <div className="relative">
                  <UserAvatar
                    src={profile.profile_image_url}
                    name={profile.employee_name}
                    className="w-20 h-20 ring-4 ring-white dark:ring-[#162238] shadow-md"
                    textClassName="text-xl"
                  />
                  <span
                    className={`absolute bottom-1 right-1 w-3.5 h-3.5 rounded-full ring-2 ring-white dark:ring-[#162238] ${
                      profile.presence === 'BUSY'
                        ? 'bg-rose-500'
                        : profile.presence === 'ONLINE'
                          ? 'bg-emerald-500'
                          : 'bg-slate-400'
                    }`}
                  />
                </div>
                <div className="min-w-0 pb-1">
                  <h3 className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                    {profile.employee_name}
                  </h3>
                  <div className="flex items-center gap-2 mt-1">
                    <StatusBadge status={profile.user_status || 'Active'} />
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 dark:bg-[#5B7CFA]/15 text-[10px] font-semibold text-[#2563EB] dark:text-[#7C9AFF]">
                      <ShieldCheck className="w-3 h-3" />
                      {profile.role_name}
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {[
                  { icon: Hash, label: 'PS Number', value: profile.ps_number },
                  { icon: Briefcase, label: 'Designation', value: profile.designation },
                  { icon: Building2, label: 'Department', value: profile.department_name },
                  { icon: Users, label: 'Reporting Manager', value: profile.reporting_manager },
                  { icon: FolderKanban, label: 'Assigned Project', value: profile.project_name || 'Unassigned' },
                ].map((f) => {
                  const Icon = f.icon;
                  return (
                    <div
                      key={f.label}
                      className="rounded-[12px] p-3 bg-[#F8FAFF] dark:bg-[#1C2B45] border border-[#E2E8F0] dark:border-[#2A3B59] flex items-start gap-2.5"
                    >
                      <Icon className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                          {f.label}
                        </div>
                        <div className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] mt-0.5 break-words">
                          {f.value || '—'}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
