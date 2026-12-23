import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  AtSign,
  BadgeCheck,
  Briefcase,
  Building2,
  Calendar,
  Camera,
  CheckCircle2,
  Code2,
  Contact,
  FolderKanban,
  HardHat,
  Hash,
  Info,
  Layers,
  LayoutGrid,
  Lock,
  Mail,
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

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatJoiningDate(value) {
  if (!value) return '—';
  const raw = String(value).trim();
  const ymd = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (ymd) {
    const year = Number(ymd[1]);
    const monthIndex = Number(ymd[2]) - 1;
    const day = ymd[3];
    if (monthIndex >= 0 && monthIndex < 12) {
      return `${day} ${MONTHS_SHORT[monthIndex]} ${year}`;
    }
  }
  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    const day = String(parsed.getDate()).padStart(2, '0');
    return `${day} ${MONTHS_SHORT[parsed.getMonth()]} ${parsed.getFullYear()}`;
  }
  return raw;
}

const PROFILE_TABS = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid },
  { id: 'work', label: 'Work Information', icon: Briefcase },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'contact', label: 'Contact Details', icon: Contact },
];

function ProfileInfoCard({ icon: Icon, label, value, accent = 'blue', badge = null, breakAll = false, delay = 0, reducedMotion = false }) {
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
      whileHover={reducedMotion ? undefined : { y: -3, transition: { duration: 0.18, ease: EASE_PREMIUM } }}
      className="group relative rounded-[18px] p-4 sm:p-5 bg-white dark:bg-[#1C2B45] border border-[#E2E8F0] dark:border-[#2A3B59] shadow-[0_8px_24px_-12px_rgba(15,23,42,0.12)] dark:shadow-[0_12px_28px_-12px_rgba(0,0,0,0.45)] hover:border-[#BFDBFE] dark:hover:border-[#5B7CFA]/50 hover:shadow-[0_14px_32px_-12px_rgba(79,109,245,0.22)] dark:hover:shadow-[0_16px_34px_-12px_rgba(0,0,0,0.6)] transition-colors duration-200 min-w-0"
    >
      <div className="flex items-start gap-3.5 min-w-0">
        <div
          className={`w-10 h-10 rounded-[12px] border flex items-center justify-center shrink-0 shadow-xs transition-transform duration-200 group-hover:scale-105 ${accentStyles[accent] || accentStyles.blue}`}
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
              className={`mt-1 text-sm sm:text-[15px] font-semibold text-[#111827] dark:text-[#F8FAFC] leading-snug ${breakAll ? 'break-all' : 'break-words'}`}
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
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [cropState, setCropState] = useState({ open: false, src: '', mime: 'image/jpeg', name: 'avatar.jpg' });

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
  const prefersReducedMotion = useReducedMotion();
  const [activeTab, setActiveTab] = useState('overview');

  useSearchDeepLink(navContext);

  useEffect(() => {
    const section = navContext?.section;
    if (section === 'work-reporting') {
      setActiveTab('work');
    } else if (section === 'identity-contact') {
      setActiveTab('contact');
    }
  }, [navContext]);

  const fullName = user?.full_name || user?.employee_name || 'Employee';
  const usernameHandle = user?.username ? `@${user.username}` : null;
  const initials = useMemo(() => {
    return fullName
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join('') || 'U';
  }, [fullName]);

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
          is_primary: true,
        },
      ];
    }
    return [];
  }, [user]);

  const primaryProjectName =
    user?.project_name ||
    assignedProjectsList[0]?.project_name ||
    assignedProjectsList[0]?.project_code ||
    'Unassigned';

  const assignedProjectsDisplay =
    assignedProjectsList.length > 0
      ? assignedProjectsList.map((p) => p.project_name || p.project_code).join(', ')
      : 'Unassigned';

  const projectCodesDisplay = useMemo(() => {
    const codes = assignedProjectsList
      .map((p) => p.project_code)
      .filter(Boolean);
    if (codes.length > 0) return [...new Set(codes)].join(', ');
    if (user?.project_code) return user.project_code;
    return '—';
  }, [assignedProjectsList, user]);

  const formattedJoiningDate = formatJoiningDate(user?.joining_date);
  const departmentLabel = user?.department_name
    ? `${user.department_name}${user.department_name.toLowerCase().includes('department') ? '' : ' Department'}`
    : null;

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Main Instagram-Inspired Profile Header Card */}
      <motion.section
        initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: prefersReducedMotion ? 0 : 0.24, ease: EASE_PREMIUM }}
        className="rounded-[22px] overflow-hidden bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#2A3B59] shadow-[0_14px_40px_-14px_rgba(37,99,235,0.14)] dark:shadow-[0_20px_48px_-14px_rgba(0,0,0,0.55)] min-w-0"
      >
        {/* 1. Premium Blue Gradient Cover */}
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.28, ease: EASE_PREMIUM }}
          className="relative h-36 sm:h-44 lg:h-48 overflow-hidden rounded-t-[22px]"
          style={{
            background: 'linear-gradient(135deg, #2563EB, #4F6DF5, #6366F1)',
          }}
        >
          {/* Soft Spotlight & Floating 3D Decorative Shapes */}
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

          {/* Subtle Top-Right Read-Only Enterprise Pill */}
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
        </motion.div>

        {/* 2 & 3. Overlapping Circular Avatar + Instagram-Style Profile Header */}
        <div className="px-5 sm:px-8 pb-6">
          <div className="flex flex-col md:flex-row md:items-end gap-4 sm:gap-6">
            {/* Large Circular Avatar overlapping bottom of cover */}
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              whileHover={prefersReducedMotion ? undefined : { scale: 1.03 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.25, ease: EASE_PREMIUM }}
              className="relative z-10 -mt-[45px] md:-mt-[60px] mx-auto md:mx-0 shrink-0"
            >
              <div
                className="p-[3px] rounded-full shadow-[0_16px_34px_-10px_rgba(37,99,235,0.52)] dark:shadow-[0_18px_36px_-10px_rgba(0,0,0,0.7)]"
                style={{
                  background: 'linear-gradient(135deg, #2563EB, #4F6DF5, #6366F1)',
                }}
              >
                <div className="w-[90px] h-[90px] md:w-[120px] md:h-[120px] rounded-full border-[4px] border-white dark:border-[#162238] overflow-hidden bg-gradient-to-br from-[#2563EB] via-[#4F6DF5] to-[#6366F1] flex items-center justify-center text-white select-none">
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
                  className="absolute -bottom-6 left-1/2 -translate-x-1/2 whitespace-nowrap text-[10.5px] font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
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
                onCancel={() => setCropState({ open: false, src: '', mime: 'image/jpeg', name: 'avatar.jpg' })}
                onSave={handleSaveCroppedAvatar}
              />
            </motion.div>

            {/* Instagram-Style Header Metadata */}
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.24, delay: prefersReducedMotion ? 0 : 0.05, ease: EASE_PREMIUM }}
              className="flex-1 min-w-0 text-center md:text-left md:pt-3"
            >
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center justify-center md:justify-start gap-2.5">
                    <h1 className="text-xl sm:text-2xl font-bold text-[#111827] dark:text-[#F8FAFC] tracking-tight truncate">
                      {fullName}
                    </h1>
                    <StatusBadge status={user?.user_status || 'Active'} />
                  </div>

                  <div className="mt-1.5 flex flex-wrap items-center justify-center md:justify-start gap-x-3 gap-y-1 text-xs sm:text-sm text-[#64748B] dark:text-[#A8B6CC]">
                    {usernameHandle && (
                      <span className="inline-flex items-center gap-1 font-medium text-[#4F6DF5] dark:text-[#7C9AFF]">
                        <AtSign className="w-3.5 h-3.5" />
                        <span>{user.username}</span>
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1.5 font-medium text-[#111827]/85 dark:text-[#CBD5E1]">
                      <Briefcase className="w-3.5 h-3.5 text-[#64748B] dark:text-[#A8B6CC]" />
                      <span>{user?.designation || 'Employee'}</span>
                    </span>
                  </div>
                </div>

                {/* Role & PS Number Badges */}
                <div className="flex flex-wrap items-center justify-center md:justify-end gap-2 shrink-0">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[12px] bg-[#F5F8FF] dark:bg-[#1C2B45] border border-[#DCE6FA] dark:border-[#2A3B59] text-xs font-semibold text-[#111827] dark:text-[#F8FAFC]">
                    <BadgeCheck className="w-3.5 h-3.5 text-[#4F6DF5] dark:text-[#5B7CFA]" />
                    <span>PS: {user?.ps_number || '—'}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[12px] bg-blue-50 dark:bg-[#5B7CFA]/15 border border-blue-200/80 dark:border-[#5B7CFA]/30 text-xs font-semibold text-[#2563EB] dark:text-[#7C9AFF]">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{user?.role_name || 'USER'}</span>
                  </span>
                </div>
              </div>
            </motion.div>
          </div>

          {/* 5. Compact Professional Employee Bio */}
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.24, delay: prefersReducedMotion ? 0 : 0.09, ease: EASE_PREMIUM }}
            className="mt-5 p-4 rounded-[16px] bg-[#F5F8FF]/90 dark:bg-[#1C2B45]/85 border border-[#E2E8F0] dark:border-[#2A3B59] text-center md:text-left"
          >
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-y-2 gap-x-5 text-xs sm:text-[13px] text-[#111827] dark:text-[#F8FAFC]">
              <span className="inline-flex items-center justify-center md:justify-start gap-2 font-semibold">
                <Briefcase className="w-3.5 h-3.5 text-[#4F6DF5] dark:text-[#5B7CFA] shrink-0" />
                <span>{user?.designation || '—'}</span>
              </span>
              {departmentLabel && (
                <span className="inline-flex items-center justify-center md:justify-start gap-2 text-[#64748B] dark:text-[#A8B6CC]">
                  <Building2 className="w-3.5 h-3.5 text-[#4F6DF5] dark:text-[#5B7CFA] shrink-0" />
                  <span>{departmentLabel}</span>
                </span>
              )}
              <span className="inline-flex items-center justify-center md:justify-start gap-2 text-[#64748B] dark:text-[#A8B6CC]">
                <FolderKanban className="w-3.5 h-3.5 text-[#10B981] dark:text-[#34D399] shrink-0" />
                <span>
                  Project: <strong className="font-semibold text-[#111827] dark:text-[#F8FAFC]">{assignedProjectsDisplay}</strong>
                </span>
              </span>
              <span className="inline-flex items-center justify-center md:justify-start gap-2 text-[#64748B] dark:text-[#A8B6CC]">
                <Users className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-300 shrink-0" />
                <span>
                  Reporting to:{' '}
                  <strong className="font-semibold text-[#111827] dark:text-[#F8FAFC]">
                    {user?.reporting_manager || '—'}
                  </strong>
                </span>
              </span>
            </div>
          </motion.div>

          {/* 4. Profile Summary Statistics (Department, Assigned Project, Joining Date) */}
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.24, delay: prefersReducedMotion ? 0 : 0.13, ease: EASE_PREMIUM }}
            className="mt-5 rounded-[18px] border border-[#E2E8F0] dark:border-[#2A3B59] bg-white dark:bg-[#162238] grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E8F0] dark:divide-[#2A3B59] overflow-hidden"
          >
            <div className="px-4 py-3.5 sm:px-5 sm:py-4 flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-[12px] bg-blue-50 dark:bg-[#5B7CFA]/15 border border-blue-100 dark:border-[#5B7CFA]/25 text-[#4F6DF5] dark:text-[#7C9AFF] flex items-center justify-center shrink-0">
                <Building2 className="w-[18px] h-[18px]" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#A8B6CC]">
                  Department
                </div>
                <div className="text-sm font-bold text-[#111827] dark:text-[#F8FAFC] truncate mt-0.5" title={user?.department_name || '—'}>
                  {user?.department_name || '—'}
                </div>
              </div>
            </div>

            <div className="px-4 py-3.5 sm:px-5 sm:py-4 flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-[12px] bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-100 dark:border-emerald-500/25 text-[#10B981] dark:text-[#34D399] flex items-center justify-center shrink-0">
                <FolderKanban className="w-[18px] h-[18px]" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#A8B6CC]">
                  Assigned Project
                </div>
                <div className="text-sm font-bold text-[#111827] dark:text-[#F8FAFC] truncate mt-0.5" title={primaryProjectName}>
                  {primaryProjectName}
                </div>
              </div>
            </div>

            <div className="px-4 py-3.5 sm:px-5 sm:py-4 flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-[12px] bg-amber-50 dark:bg-amber-500/15 border border-amber-100 dark:border-amber-500/25 text-amber-600 dark:text-[#FBBF24] flex items-center justify-center shrink-0">
                <Calendar className="w-[18px] h-[18px]" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#A8B6CC]">
                  Joining Date
                </div>
                <div className="text-sm font-bold text-[#111827] dark:text-[#F8FAFC] truncate mt-0.5">
                  {formattedJoiningDate}
                </div>
              </div>
            </div>
          </motion.div>
        </div>

        {/* 6. Instagram-Style Profile Tabs Navigation */}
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

      {/* 7. Tab Content Area with Premium Information Cards */}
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
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-[#111827] dark:text-[#F8FAFC]">Profile Overview</h2>
                  
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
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
                  value={user?.ps_number}
                  accent="indigo"
                  delay={0.04}
                  reducedMotion={prefersReducedMotion}
                />
                <ProfileInfoCard
                  icon={Briefcase}
                  label="Designation"
                  value={user?.designation}
                  accent="cyan"
                  delay={0.06}
                  reducedMotion={prefersReducedMotion}
                />
                <ProfileInfoCard
                  icon={Building2}
                  label="Department"
                  value={user?.department_name}
                  accent="blue"
                  delay={0.08}
                  reducedMotion={prefersReducedMotion}
                />
                <ProfileInfoCard
                  icon={Calendar}
                  label="Joining Date"
                  value={formattedJoiningDate}
                  accent="amber"
                  delay={0.1}
                  reducedMotion={prefersReducedMotion}
                />
                <ProfileInfoCard
                  icon={ShieldCheck}
                  label="Employment Status"
                  accent="emerald"
                  badge={<StatusBadge status={user?.user_status || 'Active'} />}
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
              <div>
                <h2 className="text-base font-bold text-[#111827] dark:text-[#F8FAFC]">Work Information</h2>
                
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                <ProfileInfoCard
                  icon={Briefcase}
                  label="Designation"
                  value={user?.designation}
                  accent="blue"
                  delay={0.02}
                  reducedMotion={prefersReducedMotion}
                />
                <ProfileInfoCard
                  icon={Building2}
                  label="Department"
                  value={user?.department_name}
                  accent="cyan"
                  delay={0.04}
                  reducedMotion={prefersReducedMotion}
                />
                <ProfileInfoCard
                  icon={HardHat}
                  label="Contractor Name"
                  value={user?.contractor_name}
                  accent="amber"
                  delay={0.06}
                  reducedMotion={prefersReducedMotion}
                />
                <ProfileInfoCard
                  icon={Users}
                  label="Reporting Manager"
                  value={user?.reporting_manager}
                  accent="indigo"
                  delay={0.08}
                  reducedMotion={prefersReducedMotion}
                />
                <ProfileInfoCard
                  icon={BadgeCheck}
                  label="Manager Designation"
                  value={user?.reporting_manager_designation}
                  accent="blue"
                  delay={0.1}
                  reducedMotion={prefersReducedMotion}
                />
                <ProfileInfoCard
                  icon={Calendar}
                  label="Joining Date"
                  value={formattedJoiningDate}
                  accent="emerald"
                  delay={0.12}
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
              className="space-y-5"
            >
              <div>
                <h2 className="text-base font-bold text-[#111827] dark:text-[#F8FAFC]">Assigned Projects</h2>
                
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <ProfileInfoCard
                  icon={FolderKanban}
                  label="Primary Project"
                  value={primaryProjectName}
                  accent="blue"
                  delay={0.02}
                  reducedMotion={prefersReducedMotion}
                />
                <ProfileInfoCard
                  icon={Layers}
                  label="Assigned Projects"
                  value={assignedProjectsDisplay}
                  accent="emerald"
                  delay={0.04}
                  reducedMotion={prefersReducedMotion}
                />
                <ProfileInfoCard
                  icon={Briefcase}
                  label="Project Names"
                  value={assignedProjectsDisplay}
                  accent="indigo"
                  delay={0.06}
                  reducedMotion={prefersReducedMotion}
                />
                <ProfileInfoCard
                  icon={Code2}
                  label="Project Codes"
                  value={projectCodesDisplay}
                  accent="cyan"
                  delay={0.08}
                  reducedMotion={prefersReducedMotion}
                />
              </div>

              {assignedProjectsList.length > 0 && (
                <div className="pt-2 space-y-3">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#A8B6CC]">
                    Allocated Project Breakdown ({assignedProjectsList.length})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {assignedProjectsList.map((proj, idx) => (
                      <div
                        key={proj.id || proj.project_code || proj.project_name || idx}
                        className="rounded-[16px] p-4 bg-[#F5F8FF] dark:bg-[#1C2B45] border border-[#E2E8F0] dark:border-[#2A3B59] flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#111827] dark:text-[#F8FAFC] truncate">
                            {proj.project_name || proj.project_code || 'Project'}
                          </div>
                          <div className="text-xs text-[#64748B] dark:text-[#A8B6CC] mt-0.5">
                            Code: {proj.project_code || '—'}
                          </div>
                        </div>
                        {(proj.is_primary || idx === 0) && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-100 text-[#2563EB] dark:bg-[#5B7CFA]/20 dark:text-[#7C9AFF] shrink-0">
                            Primary
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {activeTab === 'contact' && (
            <motion.div
              key="contact"
              data-search-section="identity-contact"
              initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.2, ease: EASE_PREMIUM }}
              className="space-y-4"
            >
              <div>
                <h2 className="text-base font-bold text-[#111827] dark:text-[#F8FAFC]">Contact &amp; Account Identity</h2>
                
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <ProfileInfoCard
                  icon={Mail}
                  label="Employee Email"
                  value={user?.email}
                  accent="blue"
                  breakAll
                  delay={0.02}
                  reducedMotion={prefersReducedMotion}
                />
                <ProfileInfoCard
                  icon={Phone}
                  label="Mobile Number"
                  value={user?.mobile_number}
                  accent="emerald"
                  delay={0.04}
                  reducedMotion={prefersReducedMotion}
                />
                <ProfileInfoCard
                  icon={AtSign}
                  label="Username"
                  value={user?.username}
                  accent="indigo"
                  delay={0.06}
                  reducedMotion={prefersReducedMotion}
                />
                <ProfileInfoCard
                  icon={Hash}
                  label="PS Number"
                  value={user?.ps_number}
                  accent="cyan"
                  delay={0.08}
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
