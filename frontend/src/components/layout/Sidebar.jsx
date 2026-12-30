import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  LayoutGrid,
  Users,
  FolderKanban,
  CalendarCheck2,
  FileText,
  Calendar,
  BarChart3,
  UserCircle,
  Settings,
  CalendarCheck,
  LogOut,
  X,
  ChevronDown,
  Palette,
  Bell,
  Shield,
  Clock,
  Globe,
  FileSpreadsheet,
  Accessibility,
  Info,
  Rocket,
  Building2,
  CalendarClock,
  FileCheck2,
  CalendarDays,
  ShieldCheck,
  DatabaseBackup,
  History,
  Network,
  MessageSquare,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useConfirm } from '../../context/ConfirmContext.jsx';
import { useSettings } from '../../context/SettingsContext.jsx';
import { useCommunication } from '../../context/CommunicationContext.jsx';
import { apiRequest } from '../../utils/api.js';
import UserAvatar from '../common/UserAvatar.jsx';

function renderTaskbarBadgeDataUrl(count) {
  if (!count || count <= 0) return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, 32, 32);
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.arc(16, 16, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    const label = count > 99 ? '99+' : String(count);
    ctx.font = label.length >= 3 ? 'bold 11px Arial' : label.length === 2 ? 'bold 14px Arial' : 'bold 17px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 16, 17);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

export const USER_SETTINGS_MENU = [
  { id: 'appearance', label: 'Appearance', labelKey: 'settings.appearance', icon: Palette },
  { id: 'notifications', label: 'Notifications', labelKey: 'settings.notifications', icon: Bell },
  { id: 'security', label: 'Security', labelKey: 'settings.security', icon: Shield },
  { id: 'language', label: 'Language', labelKey: 'settings.language', icon: Globe },
  { id: 'accessibility', label: 'Accessibility', labelKey: 'settings.accessibility', icon: Accessibility },
  { id: 'about', label: 'About Application', labelKey: 'settings.about', icon: Info },
  { id: 'sign_out', label: 'Sign Out', labelKey: 'nav.signOut', icon: LogOut, danger: true },
];

export const ADMIN_SETTINGS_MENU = [
  { id: 'notification_settings', label: 'Notification Settings', labelKey: 'settings.notificationSettings', icon: Bell },
  { id: 'security_settings', label: 'Security Settings', labelKey: 'settings.securitySettings', icon: ShieldCheck },
  { id: 'backup', label: 'Backup & Restore', labelKey: 'settings.backup', icon: DatabaseBackup },
  { id: 'appearance', label: 'Appearance', labelKey: 'settings.appearance', icon: Palette },
  { id: 'language', label: 'Language', labelKey: 'settings.language', icon: Globe },
  { id: 'about', label: 'About Application', labelKey: 'settings.about', icon: Info },
  { id: 'sign_out', label: 'Sign Out', labelKey: 'nav.signOut', icon: LogOut, danger: true },
];

export const ADMIN_NAV_GROUPS = [
  {
    group: 'Menu',
    groupKey: 'group.menu',
    items: [{ id: 'admin-dashboard', label: 'Dashboard', labelKey: 'nav.dashboard', icon: LayoutGrid }],
  },
  {
    group: 'Operations',
    groupKey: 'group.operations',
    items: [
      { id: 'admin-users', label: 'User Management', labelKey: 'nav.users', icon: Users },
      { id: 'admin-org-tree', label: 'Organization Tree', labelKey: 'nav.orgTree', icon: Network },
      { id: 'admin-projects', label: 'Project Management', labelKey: 'nav.projects', icon: FolderKanban },
      { id: 'admin-attendance', label: 'Attendance', labelKey: 'nav.attendance', icon: CalendarCheck2 },
      { id: 'calendar', label: 'Calendar', labelKey: 'nav.calendar', icon: Calendar },
      { id: 'admin-leaves', label: 'Leave Management', labelKey: 'nav.leaves', icon: FileText },
      { id: 'communication', label: 'Communication', labelKey: 'nav.communication', icon: MessageSquare },
    ],
  },
  {
    group: 'Analytics',
    groupKey: 'group.analytics',
    items: [{ id: 'admin-reports', label: 'Reports & Analytics', labelKey: 'nav.reports', icon: BarChart3 }],
  },
  {
    group: 'Admin',
    groupKey: 'group.admin',
    items: [{ id: 'settings', label: 'Settings', labelKey: 'nav.settings', icon: Settings }],
  },
];

export const USER_NAV_GROUPS = [
  {
    group: 'Menu',
    groupKey: 'group.menu',
    items: [{ id: 'user-dashboard', label: 'Dashboard', labelKey: 'nav.dashboard', icon: LayoutGrid }],
  },
  {
    group: 'Workspace',
    groupKey: 'group.workspace',
    items: [
      { id: 'user-history', label: 'My Attendance', labelKey: 'nav.myAttendance', icon: CalendarCheck2 },
      { id: 'calendar', label: 'Calendar', labelKey: 'nav.calendar', icon: Calendar },
      { id: 'user-leaves', label: 'My Leave', labelKey: 'nav.myLeave', icon: FileText },
      { id: 'communication', label: 'Communication', labelKey: 'nav.communication', icon: MessageSquare },
    ],
  },
  {
    group: 'Account',
    groupKey: 'group.account',
    items: [
      { id: 'profile', label: 'My Profile', labelKey: 'nav.profile', icon: UserCircle },
      { id: 'settings', label: 'Settings', labelKey: 'nav.settings', icon: Settings },
    ],
  },
];

export const ADMIN_NAV = ADMIN_NAV_GROUPS.flatMap((g) => g.items);
export const USER_NAV = USER_NAV_GROUPS.flatMap((g) => g.items);

export function getNavRouteMeta(isAdmin, activePage) {
  const groups = isAdmin ? ADMIN_NAV_GROUPS : USER_NAV_GROUPS;
  const resolvedId =
    activePage === 'holidays'
      ? 'calendar'
      : !isAdmin && activePage === 'user-reports'
        ? 'user-history'
        : activePage;

  for (const g of groups) {
    const found = g.items.find((item) => item.id === resolvedId);
    if (found) {
      return {
        id: found.id,
        section: g.group,
        sectionKey: g.groupKey,
        title: found.label,
        titleKey: found.labelKey,
      };
    }
  }
  const fallbackGroup = groups[0];
  const fallbackItem = fallbackGroup?.items[0];
  return {
    id: fallbackItem?.id || activePage,
    section: fallbackGroup?.group || 'Menu',
    title: fallbackItem?.label || 'Dashboard',
  };
}

export default function Sidebar({
  activePage,
  onNavigate,
  activeSettingModal = null,
  onOpenSetting,
  mobileOpen = false,
  onCloseMobile,
  collapsed = false,
}) {
  const { user, isAdmin, logout } = useAuth();
  const { confirm } = useConfirm();
  const settingsCtx = useSettings();
  const commCtx = useCommunication();
  const unreadCount = Number(commCtx?.totalUnread || 0);
  const [badges, setBadges] = useState({ communication: 0, leaves: 0, attendance: 0, total: 0 });
  const t = settingsCtx?.t || ((_k, f) => f);

  useEffect(() => {
    if (!user?.id) return undefined;
    let active = true;
    const fetchBadges = async () => {
      try {
        const res = await apiRequest('/notifications/summary');
        if (!active || !res) return;
        const commTotal = Math.max(Number(res.communication || 0), unreadCount);
        const leavesTotal = Number(res.leaves || 0);
        const attTotal = Number(res.attendance || 0);
        const grandTotal = commTotal + leavesTotal + attTotal;
        setBadges({
          communication: commTotal,
          leaves: leavesTotal,
          attendance: attTotal,
          total: grandTotal,
        });
        if (window.electronAPI?.setUnreadBadge) {
          const dataUrl = grandTotal > 0 ? renderTaskbarBadgeDataUrl(grandTotal) : null;
          window.electronAPI.setUnreadBadge(grandTotal, dataUrl).catch?.(() => {});
        }
      } catch {
        // non-fatal
      }
    };
    fetchBadges();
    const timer = setInterval(fetchBadges, 30000);
    const onRefresh = () => fetchBadges();
    window.addEventListener('attendflow:data-changed', onRefresh);
    window.addEventListener('attendflow:comm-task', onRefresh);
    window.addEventListener('attendflow:notification', onRefresh);
    window.addEventListener('focus', onRefresh);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('attendflow:data-changed', onRefresh);
      window.removeEventListener('attendflow:comm-task', onRefresh);
      window.removeEventListener('attendflow:notification', onRefresh);
      window.removeEventListener('focus', onRefresh);
    };
  }, [user?.id, unreadCount]);
  const navGroups = isAdmin ? ADMIN_NAV_GROUPS : USER_NAV_GROUPS;
  const settingsMenu = isAdmin ? ADMIN_SETTINGS_MENU : USER_SETTINGS_MENU;
  const [settingsExpanded, setSettingsExpanded] = useState(false);
  const [hoveredTooltip, setHoveredTooltip] = useState(null);

  useEffect(() => {
    if (!collapsed) setHoveredTooltip(null);
  }, [collapsed]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onCloseMobile?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const fullName = user?.full_name || user?.employee_name || 'User';
  const initials = fullName
    .split(' ')
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const handleSelect = (id) => {
    onNavigate(id);
    onCloseMobile?.();
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div
          aria-hidden="true"
          onClick={onCloseMobile}
          className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px] z-30 md:hidden transition-opacity duration-200"
        />
      )}

      <aside
        aria-label="Primary Navigation"
        className={`sidebar-navy text-white flex flex-col shrink-0 select-none fixed inset-y-0 left-0 z-40 md:z-30 overflow-hidden transition-all duration-300 ease-out md:translate-x-0 ${
          collapsed ? 'w-64 md:w-[72px]' : 'w-64'
        } ${mobileOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'}`}
      >
        {/* Subtle 3D Decorative Orbs inside Sidebar echoing Login Hero */}
        <div
          aria-hidden="true"
          className="absolute -top-14 -right-12 w-36 h-36 rounded-full bg-white/[0.07] dark:bg-[#5B7CFA]/[0.06] blur-lg pointer-events-none"
        />
        <div
          aria-hidden="true"
          className="absolute bottom-24 -left-12 w-36 h-36 rounded-full border-[14px] border-white/[0.06] dark:border-[#5B7CFA]/[0.07] pointer-events-none"
        />

        {/* Top Brand Header */}
        <div
          className={`relative z-10 flex items-center h-[4.25rem] border-b border-white/15 shrink-0 ${
            collapsed ? 'px-5 md:px-0 md:justify-center' : 'justify-between px-5'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 icon-3d-badge bg-gradient-to-br from-[#7dd3fc] via-[#2563eb] to-[#1d4ed8] flex items-center justify-center shrink-0 ring-1 ring-white/30">
              <CalendarCheck className="w-[18px] h-[18px] text-white" strokeWidth={2.2} />
            </div>
            <div className={collapsed ? 'md:hidden min-w-0' : 'min-w-0'}>
              <span className="text-[17px] font-bold tracking-tight text-white block leading-tight truncate">
                AttendFlow
              </span>
              <span className="text-[11px] font-medium text-blue-100/75 block leading-tight mt-0.5 truncate">
                {t('common.enterpriseSuite', 'Enterprise Suite')}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="md:hidden p-2 -mr-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Grouped Navigation Menu */}
        <nav className="relative z-10 flex-1 px-3 py-4 space-y-4 overflow-y-auto overscroll-contain sidebar-scroll-hidden">
          {navGroups.map((section) => (
            <div key={section.group} className="space-y-1">
              <div
                className={`px-2.5 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-blue-100/50 ${
                  collapsed ? 'md:hidden' : ''
                }`}
              >
                {t(section.groupKey, section.group)}
              </div>

              {section.items.map((item) => {
                const Icon = item.icon;
                const isSettingsItem = item.id === 'settings';
                const isActive = isSettingsItem
                  ? Boolean(activeSettingModal)
                  : activePage === item.id;
                const label = t(item.labelKey, item.label);

                if (isSettingsItem) {
                  return (
                    <div key={item.id} className="space-y-1">
                      <button
                        type="button"
                        aria-label={label}
                        aria-expanded={settingsExpanded}
                        onClick={() => setSettingsExpanded((prev) => !prev)}
                        onMouseEnter={(e) => {
                          if (!collapsed) return;
                          const rect = e.currentTarget.getBoundingClientRect();
                          setHoveredTooltip({
                            label,
                            top: rect.top + rect.height / 2,
                          });
                        }}
                        onMouseLeave={() => setHoveredTooltip(null)}
                        className={`group w-full min-h-[40px] flex items-center rounded-[12px] text-[13.5px] transition-all duration-200 cursor-pointer relative ${
                          collapsed ? 'px-3.5 gap-3 md:justify-center md:px-0' : 'px-3.5 gap-3'
                        } ${
                          isActive || settingsExpanded
                            ? 'bg-white/[0.12] text-white font-semibold'
                            : 'text-blue-50/80 dark:text-[#A8B6CC] font-medium hover:text-white hover:bg-white/[0.08]'
                        }`}
                      >
                        <Icon
                          className="w-[18px] h-[18px] shrink-0 text-slate-200 group-hover:text-white"
                          strokeWidth={1.9}
                        />
                        <span className={`truncate flex-1 text-left ${collapsed ? 'md:hidden' : ''}`}>
                          {label}
                        </span>
                        <ChevronDown
                          className={`w-4 h-4 shrink-0 text-blue-100/75 transition-transform duration-200 ${
                            settingsExpanded ? 'rotate-180' : ''
                          } ${collapsed ? 'md:hidden' : ''}`}
                        />
                      </button>

                      <AnimatePresence initial={false}>
                        {settingsExpanded && !collapsed && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{ duration: 0.2, ease: 'easeOut' }}
                            className="overflow-hidden"
                          >
                            <div className="ml-3.5 pl-3 border-l border-white/20 space-y-0.5 py-1">
                              {settingsMenu.map((sub) => {
                                const SubIcon = sub.icon;
                                const subActive = activeSettingModal === sub.id;
                                const subLabel = t(sub.labelKey, sub.label);
                                return (
                                  <button
                                    key={sub.id}
                                    type="button"
                                    onClick={async () => {
                                      if (sub.id === 'sign_out') {
                                        const ok = await confirm({
                                          title: 'Confirm Action',
                                          message: 'Are you sure you want to sign out?',
                                          confirmText: 'Confirm',
                                          cancelText: 'Cancel',
                                          variant: 'warning',
                                          icon: 'logout',
                                        });
                                        if (!ok) return;
                                        onCloseMobile?.();
                                        logout();
                                        return;
                                      }
                                      onOpenSetting?.(sub.id);
                                      onCloseMobile?.();
                                    }}
                                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[10px] text-[12.5px] transition-all cursor-pointer text-left ${
                                      sub.danger
                                        ? 'text-rose-200 hover:text-white hover:bg-rose-500/25 border-t border-white/10 mt-1 pt-2'
                                        : subActive
                                          ? 'bg-[#2563EB] text-white font-semibold shadow-sm'
                                          : 'text-blue-50/75 hover:text-white hover:bg-white/[0.08]'
                                    }`}
                                  >
                                    <SubIcon className="w-3.5 h-3.5 shrink-0 opacity-90" />
                                    <span className="truncate">{subLabel}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                }

                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-label={label}
                    onClick={() => handleSelect(item.id)}
                    onMouseEnter={(e) => {
                      if (!collapsed) return;
                      const rect = e.currentTarget.getBoundingClientRect();
                      setHoveredTooltip({
                        label,
                        top: rect.top + rect.height / 2,
                      });
                    }}
                    onMouseLeave={() => setHoveredTooltip(null)}
                    className={`group w-full min-h-[40px] flex items-center rounded-[12px] text-[13.5px] transition-all duration-200 cursor-pointer relative ${
                      collapsed ? 'px-3.5 gap-3 md:justify-center md:px-0' : 'px-3.5 gap-3'
                    } ${
                      isActive
                        ? 'sidebar-active-pill font-semibold ring-1 ring-white/25'
                        : 'text-blue-50/80 dark:text-[#A8B6CC] font-medium hover:text-white hover:bg-white/[0.08] hover:translate-x-0.5 dark:hover:bg-white/[0.06] active:scale-[0.98]'
                    }`}
                  >
                    {isActive && !collapsed && (
                      <span className="w-1 h-4 rounded-full bg-white/90 absolute left-1.5 top-1/2 -translate-y-1/2" />
                    )}
                    <Icon
                      className={`w-[18px] h-[18px] shrink-0 transition-transform duration-200 ${
                        isActive
                          ? `text-white ${collapsed ? '' : 'ml-1'}`
                          : 'text-slate-300/80 group-hover:text-white group-hover:scale-105'
                      }`}
                      strokeWidth={1.9}
                    />
                    <span className={`truncate flex-1 text-left ${collapsed ? 'md:hidden' : ''}`}>
                      {label}
                    </span>
                    {(() => {
                      const itemBadge =
                        item.id === 'communication'
                          ? badges.communication
                          : item.id === 'admin-leaves' || item.id === 'user-leaves'
                            ? badges.leaves
                            : item.id === 'admin-attendance' || item.id === 'user-history'
                              ? badges.attendance
                              : 0;
                      if (!itemBadge || itemBadge <= 0) return null;
                      return (
                        <span
                          className={`shrink-0 min-w-[20px] h-5 px-1.5 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center shadow-sm ${
                            collapsed ? 'md:absolute md:top-1 md:right-1 md:min-w-[16px] md:h-4 md:px-1 md:text-[9px]' : ''
                          }`}
                        >
                          {itemBadge > 99 ? '99+' : itemBadge}
                        </span>
                      );
                    })()}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Bottom Logged-In Profile Card */}
        <div className="relative z-10 p-3 border-t border-white/15 space-y-2 shrink-0 bg-black/15 backdrop-blur-xs">
          {isAdmin ? (
            <div
              title={fullName}
              className={`w-full flex items-center rounded-[14px] bg-white/[0.08] dark:bg-[#1C2B45]/70 border border-white/15 dark:border-[#2A3B59] shadow-inner text-left ${
                collapsed ? 'p-2.5 gap-3 md:justify-center md:p-2' : 'p-2.5 gap-3'
              }`}
            >
              <div className="relative w-8 h-8 rounded-full shrink-0 ring-2 ring-white/30">
                <UserAvatar src={user?.profile_image_url} name={fullName} className="w-8 h-8" textClassName="text-xs" />
                <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#34d399] border-2 border-[#081536]" />
              </div>
              <div className={`min-w-0 flex-1 ${collapsed ? 'md:hidden' : ''}`}>
                <div className="text-[13px] font-semibold text-white truncate leading-tight">
                  {fullName}
                </div>
                <div className="text-[11px] text-blue-100/75 truncate mt-0.5">
                  {user?.ps_number} • {user?.role_name}
                </div>
              </div>
            </div>
          ) : (
            <button
              type="button"
              title={`${fullName} — My Profile`}
              onClick={() => handleSelect('profile')}
              className={`w-full flex items-center rounded-[14px] bg-white/[0.08] dark:bg-[#1C2B45]/70 hover:bg-white/15 dark:hover:bg-[#223452] border border-white/15 dark:border-[#2A3B59] transition-all duration-200 cursor-pointer text-left ${
                collapsed ? 'p-2.5 gap-3 md:justify-center md:p-2' : 'p-2.5 gap-3'
              }`}
            >
              <div className="relative w-8 h-8 rounded-full shrink-0 ring-2 ring-white/30">
                <UserAvatar src={user?.profile_image_url} name={fullName} className="w-8 h-8" textClassName="text-xs" />
                <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#34d399] border-2 border-[#081536]" />
              </div>
              <div className={`min-w-0 flex-1 ${collapsed ? 'md:hidden' : ''}`}>
                <div className="text-[13px] font-semibold text-white truncate leading-tight">
                  {fullName}
                </div>
                <div className="text-[11px] text-blue-100/75 truncate mt-0.5">
                  {user?.ps_number} • {user?.role_name}
                </div>
              </div>
            </button>
          )}
        </div>
      </aside>

      {collapsed && hoveredTooltip && (
        <div
          role="tooltip"
          style={{ top: hoveredTooltip.top, left: 82 }}
          className="hidden md:flex fixed -translate-y-1/2 z-50 pointer-events-none px-2.5 py-1.5 rounded-[10px] bg-[#0F172A] dark:bg-[#1C2B45] text-white dark:text-[#F8FAFC] text-xs font-medium shadow-xl border border-white/10 dark:border-[#304363] whitespace-nowrap animate-toast-in"
        >
          {hoveredTooltip.label}
        </div>
      )}
    </>
  );
}
