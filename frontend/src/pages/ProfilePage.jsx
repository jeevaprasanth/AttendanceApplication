import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  BadgeCheck,
  Briefcase,
  Building2,
  Camera,
  Code2,
  FolderKanban,
  HardHat,
  Hash,
  Info,
  LayoutGrid,
  Lock,
  Phone,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { apiRequest } from '../utils/api.js';
import UserAvatar from '../components/common/UserAvatar.jsx';
import ImageCropModal from '../components/common/ImageCropModal.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';
import { EASE_PREMIUM } from '../components/common/MotionPrimitives.jsx';
import { useSearchDeepLink } from '../utils/useSearchDeepLink.js';

const PROFILE_TABS = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid },
  { id: 'work', label: 'Work Information', icon: Briefcase },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
];

function ProfileInfoCard({
  icon: Icon,
  label,
  value,
  accent = 'blue',
  badge = null,
  delay = 0,
  reducedMotion = false,
}) {
  const accentStyles = {
    blue: 'bg-blue-50 text-[#4F6DF5] border-blue-100/90 dark:bg-[#5B7CFA]/15 dark:text-[#7C9AFF] dark:border-[#5B7CFA]/25',
    indigo: 'bg-indigo-50 text-indigo-600 border-indigo-100/90 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/25',
    emerald: 'bg-emerald-50 text-emerald-600 border-emerald-100/90 dark:bg-emerald-500/15 dark:text-[#34D399] dark:border-emerald-500/25',
    amber: 'bg-amber-50 text-amber-600 border-amber-100/90 dark:bg-amber-500/15 dark:text-[#FBBF24] dark:border-amber-500/25',
    cyan: 'bg-sky-50 text-sky-600 border-sky-100/90 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/25',
  };

  return (
    <motion.div
      initial={reducedMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reducedMotion ? 0 : 0.22, delay: reducedMotion ? 0 : delay, ease: EASE_PREMIUM }}
      whileHover={reducedMotion ? undefined : { y: -2, transition: { duration: 0.16, ease: EASE_PREMIUM } }}
      className="group relative rounded-[18px] p-4 sm:p-5 bg-white dark:bg-[#1C2B45] border border-[#E2E8F0] dark:border-[#2A3B59] shadow-[0_8px_24px_-12px_rgba(15,23,42,0.1)] dark:shadow-[0_12px_28px_-12px_rgba(0,0,0,0.45)] hover:border-[#BFDBFE] dark:hover:border-[#5B7CFA]/50 transition-colors duration-200 min-w-0"
    >
      <div className="flex items-start gap-3.5 min-w-0">
        <div
          className={`w-10 h-10 rounded-[12px] border flex items-center justify-center shrink-0 shadow-xs transition-transform duration-200 group-hover:scale-105 ${
            accentStyles[accent] || accentStyles.blue
          }`}
        >
          <Icon className="w-[18px] h-[18px]" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#A8B6CC]">
            {label}
          </div>
          {badge ? (
            <div className="mt-1.5">{badge}</div>
          ) : (
            <div
              className="mt-1 text-sm sm:text-[15px] font-semibold text-[#111827] dark:text-[#F8FAFC] leading-snug break-words"
              title={typeof value === 'string' ? value : undefined}
            >
              {value || '—'}
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}

export default function ProfilePage({ navContext }) {
  const { user, refreshUser } = useAuth();
  const { showToast } = useToast();
  const prefersReducedMotion = useReducedMotion();

  const [activeTab, setActiveTab] = useState('overview');
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [cropState, setCropState] = useState({
    open: false,
    src: '',
    mime: 'image/jpeg',
    name: 'avatar.jpg',
  });

  useSearchDeepLink(navContext);

  useEffect(() => {
    const section = navContext?.section;
    if (section === 'work-reporting') {
      setActiveTab('work');
    } else if (section === 'projects') {
      setActiveTab('projects');
    }
  }, [navContext]);

  const handleAvatarUpload = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type)) {
      showToast('Allowed formats: JPG, JPEG, PNG, WEBP.', 'error');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('Profile image must not exceed 5 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setCropState({
        open: true,
        src: String(reader.result || ''),
        mime: file.type,
        name: file.name,
      });
    };
    reader.readAsDataURL(file);
  };

  const handleSaveCroppedAvatar = async (croppedDataUrl) => {
    setAvatarBusy(true);
    try {
      await apiRequest('/avatars/me', {
        method: 'POST',
        body: { image_data_url: croppedDataUrl },
      });
      await refreshUser?.();
      setCropState({ open: false, src: '', mime: 'image/jpeg', name: 'avatar.jpg' });
      showToast('Profile image updated successfully.', 'success');
    } catch (err) {
      showToast(err.message || 'Unable to upload profile image.', 'error');
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setAvatarBusy(true);
    try {
      await apiRequest('/avatars/me', { method: 'DELETE' });
      await refreshUser?.();
      showToast('Profile image removed.', 'info');
    } catch (err) {
      showToast(err.message || 'Unable to remove profile image.', 'error');
    } finally {
      setAvatarBusy(false);
    }
  };

  const fullName = user?.full_name || user?.employee_name || 'Employee';

  const assignedProjectsList = useMemo(() => {
    if (Array.isArray(user?.assigned_projects) && user.assigned_projects.length > 0) {
      return user.assigned_projects;
    }
    if (user?.project_name || user?.project_code) {
      return [
        {
          id: user?.assigned_project_id || 'primary',
          project_name: user?.project_name || 'Assigned Project',
          project_code: user?.project_code || null,
        },
      ];
    }
    return [];
  }, [user]);

  const assignedProjectName =
    assignedProjectsList.length > 0
      ? assignedProjectsList.map((p) => p.project_name || p.project_code).join(', ')
      : 'Unassigned';

  const projectCodeDisplay = useMemo(() => {
    const codes = assignedProjectsList.map((p) => p.project_code).filter(Boolean);
    if (codes.length > 0) return [...new Set(codes)].join(', ');
    if (user?.project_code) return user.project_code;
    return '—';
  }, [assignedProjectsList, user]);

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Main Profile Header Card — Exact Reference Visual Style */}
      <motion.section
        initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: prefersReducedMotion ? 0 : 0.24, ease: EASE_PREMIUM }}
        className="rounded-[22px] overflow-hidden bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#2A3B59] shadow-[0_14px_40px_-14px_rgba(37,99,235,0.14)] dark:shadow-[0_20px_48px_-14px_rgba(0,0,0,0.55)] min-w-0"
      >
        {/* 1. Blue Gradient Hero Cover Banner with Floating 3D Shapes */}
        <div
          className="relative h-36 sm:h-44 lg:h-48 overflow-hidden rounded-t-[22px]"
          style={{
            background: 'linear-gradient(135deg, #2563EB, #4F6DF5, #6366F1)',
          }}
        >
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'radial-gradient(circle at 22% 20%, rgba(255, 255, 255, 0.24) 0%, transparent 48%), radial-gradient(circle at 82% 75%, rgba(191, 219, 254, 0.22) 0%, transparent 45%)',
            }}
          />
          <div
            aria-hidden="true"
            className="hidden sm:block absolute -top-14 -right-10 w-52 h-52 rounded-full pointer-events-none"
            style={{
              background:
                'linear-gradient(145deg, rgba(255,255,255,0.22), rgba(255,255,255,0.03))',
              boxShadow: 'inset 0 1px 1px rgba(255,255,255,0.35)',
            }}
          />
          <div
            aria-hidden="true"
            className="absolute -bottom-12 right-24 sm:right-40 w-32 h-32 rounded-full border-[14px] border-white/15 pointer-events-none"
          />
          <div
            aria-hidden="true"
            className="hidden md:block absolute top-6 left-[34%] w-16 h-16 rounded-full pointer-events-none"
            style={{
              background:
                'radial-gradient(circle at 30% 30%, rgba(255,255,255,0.3), rgba(255,255,255,0.04))',
            }}
          />

          <div className="relative z-10 flex items-center justify-between px-5 sm:px-8 pt-4">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 backdrop-blur-md border border-white/25 text-[11px] font-semibold text-white tracking-wide">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Employee Profile</span>
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900/20 backdrop-blur-md border border-white/20 text-[11px] font-medium text-white/95">
              <Lock className="w-3 h-3" />
              <span className="hidden sm:inline">Admin-Managed Record</span>
              <span className="sm:hidden">Read Only</span>
            </span>
          </div>
        </div>

        {/* 2. Overlapping Circular Avatar + Employee Header */}
        <div className="px-5 sm:px-8 pb-6">
          <div className="flex flex-col md:flex-row md:items-end gap-4 sm:gap-6">
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              whileHover={prefersReducedMotion ? undefined : { scale: 1.03 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.24, ease: EASE_PREMIUM }}
              className="relative z-10 -mt-[48px] md:-mt-[60px] mx-auto md:mx-0 shrink-0"
            >
              <div
                className="p-[3px] rounded-full shadow-[0_16px_34px_-10px_rgba(37,99,235,0.52)] dark:shadow-[0_18px_36px_-10px_rgba(0,0,0,0.7)]"
                style={{
                  background: 'linear-gradient(135deg, #2563EB, #4F6DF5, #6366F1)',
                }}
              >
                <div className="w-[96px] h-[96px] md:w-[120px] md:h-[120px] rounded-full border-[4px] border-white dark:border-[#162238] overflow-hidden bg-gradient-to-br from-[#2563EB] via-[#4F6DF5] to-[#6366F1] flex items-center justify-center text-white select-none">
                  <UserAvatar
                    src={user?.profile_image_url}
                    name={fullName}
                    className="w-full h-full"
                    textClassName="text-2xl md:text-4xl tracking-tight"
                  />
                </div>
              </div>

              <label
                title="Upload and crop profile photo (JPG, PNG, WEBP, max 5 MB)"
                className="absolute bottom-1 right-1 md:bottom-1.5 md:right-1.5 w-8 h-8 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white border-[2.5px] border-white dark:border-[#162238] shadow-md flex items-center justify-center cursor-pointer transition-transform hover:scale-105"
              >
                <Camera className="w-3.5 h-3.5" />
                <input
                  type="file"
                  accept="image/jpeg,image/jpg,image/png,image/webp"
                  className="hidden"
                  disabled={avatarBusy}
                  onChange={handleAvatarUpload}
                />
              </label>

              {user?.profile_image_url && (
                <button
                  type="button"
                  disabled={avatarBusy}
                  onClick={handleRemoveAvatar}
                  title="Remove profile photo"
                  className="block mx-auto mt-1.5 text-[10.5px] font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                >
                  Remove photo
                </button>
              )}

              <ImageCropModal
                open={cropState.open}
                imageSrc={cropState.src}
                fileName={cropState.name}
                mimeType={cropState.mime}
                saving={avatarBusy}
                onCancel={() =>
                  setCropState({ open: false, src: '', mime: 'image/jpeg', name: 'avatar.jpg' })
                }
                onSave={handleSaveCroppedAvatar}
              />
            </motion.div>

            {/* Name, Active Status, Designation & Role Badge (No @username, No PS badge) */}
            <div className="flex-1 min-w-0 text-center md:text-left md:pt-3 pb-1">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center justify-center md:justify-start gap-2.5">
                    <h1 className="text-xl sm:text-2xl font-bold text-[#111827] dark:text-[#F8FAFC] tracking-tight break-words">
                      {fullName}
                    </h1>
                    <StatusBadge status={user?.user_status || 'Active'} />
                  </div>

                  <div className="mt-1.5 flex flex-wrap items-center justify-center md:justify-start gap-2 text-xs sm:text-sm text-[#64748B] dark:text-[#A8B6CC]">
                    <span className="inline-flex items-center gap-1.5 font-medium text-[#111827]/85 dark:text-[#CBD5E1]">
                      <Briefcase className="w-3.5 h-3.5 text-[#64748B] dark:text-[#A8B6CC]" />
                      <span>{user?.designation || 'Employee'}</span>
                    </span>
                  </div>
                </div>

                {/* Role Badge */}
                <div className="flex flex-wrap items-center justify-center md:justify-end gap-2 shrink-0">
                  <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[12px] bg-blue-50 dark:bg-[#5B7CFA]/15 border border-blue-200/80 dark:border-[#5B7CFA]/30 text-xs font-semibold text-[#2563EB] dark:text-[#7C9AFF]">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{user?.role_name || 'USER'}</span>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 3. Clean Tab Navigation (Contact Details removed) */}
        <div
          role="tablist"
          aria-label="Profile Information Tabs"
          className="border-t border-[#E2E8F0] dark:border-[#2A3B59] bg-[#F8FAFF] dark:bg-[#111C35]/70 px-3 sm:px-8 flex items-center gap-1 sm:gap-4 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {PROFILE_TABS.map((tab) => {
            const TabIcon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`relative inline-flex items-center gap-2 px-3.5 sm:px-4 py-3.5 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors duration-200 cursor-pointer ${
                  isActive
                    ? 'text-[#4F6DF5] dark:text-[#7C9AFF]'
                    : 'text-[#64748B] dark:text-[#A8B6CC] hover:text-[#111827] dark:hover:text-[#F8FAFC]'
                }`}
              >
                <TabIcon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
                {isActive && (
                  <motion.span
                    layoutId={prefersReducedMotion ? undefined : 'profile-tab-underline'}
                    transition={{ duration: 0.22, ease: EASE_PREMIUM }}
                    className="absolute left-2 right-2 bottom-0 h-[3px] rounded-t-full bg-gradient-to-r from-[#2563EB] via-[#4F6DF5] to-[#6366F1]"
                  />
                )}
              </button>
            );
          })}
        </div>
      </motion.section>

      {/* 4. Tab Content Area with Matching White Info Cards */}
      <section className="rounded-[22px] p-5 sm:p-6 bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#2A3B59] shadow-[0_12px_32px_-14px_rgba(15,23,42,0.1)] dark:shadow-[0_18px_40px_-14px_rgba(0,0,0,0.5)] min-w-0">
        <AnimatePresence mode="wait">
          {activeTab === 'overview' && (
            <motion.div
              key="overview"
              initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.2, ease: EASE_PREMIUM }}
              className="space-y-4"
            >
              <h2 className="text-base font-bold text-[#111827] dark:text-[#F8FAFC]">
                Profile Overview
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <ProfileInfoCard
                  icon={UserCheck}
                  label="Employee Name"
                  value={fullName}
                  accent="blue"
                  delay={0.02}
                  reducedMotion={prefersReducedMotion}
                />
                <ProfileInfoCard
                  icon={Hash}
                  label="PS Number"
                  value={user?.ps_number || '—'}
                  accent="indigo"
                  delay={0.04}
                  reducedMotion={prefersReducedMotion}
                />
                <ProfileInfoCard
                  icon={Briefcase}
                  label="Designation"
                  value={user?.designation || '—'}
                  accent="cyan"
                  delay={0.06}
                  reducedMotion={prefersReducedMotion}
                />
                <ProfileInfoCard
                  icon={Building2}
                  label="Department"
                  value={user?.department_name || '—'}
                  accent="emerald"
                  delay={0.08}
                  reducedMotion={prefersReducedMotion}
                />
                <ProfileInfoCard
                  icon={Phone}
                  label="Contact Number"
                  value={user?.contact_number || user?.mobile_number || '—'}
                  accent="blue"
                  delay={0.1}
                  reducedMotion={prefersReducedMotion}
                />
                <ProfileInfoCard
                  icon={Phone}
                  label="Emergency Contact Number"
                  value={user?.emergency_contact_number || '—'}
                  accent="amber"
                  delay={0.12}
                  reducedMotion={prefersReducedMotion}
                />
              </div>
            </motion.div>
          )}

          {activeTab === 'work' && (
            <motion.div
              key="work"
              data-search-section="work-reporting"
              initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.2, ease: EASE_PREMIUM }}
              className="space-y-4"
            >
              <h2 className="text-base font-bold text-[#111827] dark:text-[#F8FAFC]">
                Work Information
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <ProfileInfoCard
                  icon={Users}
                  label="Reporting Manager Name"
                  value={user?.reporting_manager || '—'}
                  accent="indigo"
                  delay={0.02}
                  reducedMotion={prefersReducedMotion}
                />
                <ProfileInfoCard
                  icon={BadgeCheck}
                  label="Reporting Manager Designation"
                  value={user?.reporting_manager_designation || '—'}
                  accent="blue"
                  delay={0.04}
                  reducedMotion={prefersReducedMotion}
                />
                <ProfileInfoCard
                  icon={Building2}
                  label="Department"
                  value={user?.department_name || '—'}
                  accent="cyan"
                  delay={0.06}
                  reducedMotion={prefersReducedMotion}
                />
                <ProfileInfoCard
                  icon={HardHat}
                  label="Contractor Name"
                  value={user?.contractor_name || '—'}
                  accent="amber"
                  delay={0.08}
                  reducedMotion={prefersReducedMotion}
                />
              </div>
            </motion.div>
          )}

          {activeTab === 'projects' && (
            <motion.div
              key="projects"
              initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.2, ease: EASE_PREMIUM }}
              className="space-y-4"
            >
              <h2 className="text-base font-bold text-[#111827] dark:text-[#F8FAFC]">
                Assigned Projects
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <ProfileInfoCard
                  icon={Briefcase}
                  label="Current Working Project"
                  value={
                    user?.current_working_project_name
                      ? `${user.current_working_project_name}${user.current_working_project_code ? ` (${user.current_working_project_code})` : ''}`
                      : assignedProjectName
                  }
                  accent="blue"
                  delay={0.01}
                  reducedMotion={prefersReducedMotion}
                />
                <ProfileInfoCard
                  icon={FolderKanban}
                  label="Project Name"
                  value={assignedProjectName}
                  accent="emerald"
                  delay={0.02}
                  reducedMotion={prefersReducedMotion}
                />
                <ProfileInfoCard
                  icon={Code2}
                  label="Project Code"
                  value={projectCodeDisplay}
                  accent="cyan"
                  delay={0.04}
                  reducedMotion={prefersReducedMotion}
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Read-Only Security Notice */}
        <div className="mt-6 pt-4 border-t border-[#E2E8F0] dark:border-[#2A3B59] flex items-start sm:items-center gap-2.5 text-xs text-[#64748B] dark:text-[#A8B6CC]">
          <Info className="w-4 h-4 text-[#4F6DF5] dark:text-[#5B7CFA] shrink-0 mt-0.5 sm:mt-0" />
          <span>
            Profile details, assigned projects, and access credentials are managed exclusively by your System Administrator and are read-only.
          </span>
        </div>
      </section>
    </div>
  );
}
