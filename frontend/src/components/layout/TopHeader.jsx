import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Calendar,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
  Settings,
  ChevronRight,
  Download,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { APP_CONNECTION_STATES, useConnection } from '../../context/ConnectionContext.jsx';
import { useConfirm } from '../../context/ConfirmContext.jsx';
import { useSettings } from '../../context/SettingsContext.jsx';
import { getNavRouteMeta } from './Sidebar.jsx';
import GlobalSearchBar from './GlobalSearchBar.jsx';
import UserAvatar from '../common/UserAvatar.jsx';
import { EASE_PREMIUM } from '../common/MotionPrimitives.jsx';

export default function TopHeader({
  activePage,
  onNavigate,
  onSearchSelect,
  onOpenMobileMenu,
  sidebarCollapsed = false,
  onToggleSidebar,
}) {
  const { user, isAdmin, logout } = useAuth();
  const { connectionStatus, reconnectNow } = useConnection();
  const { confirm } = useConfirm();
  const settingsCtx = useSettings();
  const t = settingsCtx?.t || ((_k, f) => f);
  const formatDate = settingsCtx?.formatDate;

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  const [updateState, setUpdateState] = useState(null);
  const [updatePopupOpen, setUpdatePopupOpen] = useState(false);
  const updateRef = useRef(null);

  useEffect(() => {
    const api = window?.electronAPI;
    if (!api) return undefined;
    api.getUpdateState?.().then((st) => {
      if (st) setUpdateState(st);
    }).catch(() => {});
    const off = api.onUpdateEvent?.((st) => {
      if (st) setUpdateState(st);
    });
    return () => {
      if (typeof off === 'function') off();
    };
  }, []);

  useEffect(() => {
    const handleOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
      if (updateRef.current && !updateRef.current.contains(e.target)) setUpdatePopupOpen(false);
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setUpdatePopupOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, []);

  const hasAppUpdate =
    updateState && ['available', 'downloading', 'downloaded'].includes(updateState.status);

  const routeMeta = getNavRouteMeta(isAdmin, activePage);

  const now = new Date();
  const todayFormatted = formatDate
    ? `${now.toLocaleDateString('en-US', { weekday: 'short' })}, ${formatDate(now)}`
    : now.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });

  const fullName = user?.full_name || user?.employee_name || 'User';
  const initials = fullName
    .split(' ')
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <header className="app-header h-16 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3 shrink-0 sticky top-0 z-20">
      {/* Left: Sidebar Toggle + Dynamic Breadcrumb + Search Bar */}
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
        {/* Mobile Drawer Trigger */}
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="md:hidden w-9 h-9 rounded-[12px] border border-[#E2E8F0] dark:border-[#304363] bg-white/90 dark:bg-[#1A2942] hover:bg-[#F5F8FF] dark:hover:bg-[#223452] flex items-center justify-center text-[#0F172A] dark:text-[#F8FAFC] shadow-xs transition-all hover:scale-105 active:scale-95 cursor-pointer shrink-0"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Desktop Sidebar Collapse Toggle */}
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden md:flex w-9 h-9 rounded-[12px] border border-[#E2E8F0] dark:border-[#304363] bg-white/90 dark:bg-[#1A2942] hover:bg-[#F5F8FF] dark:hover:bg-[#223452] items-center justify-center text-[#64748B] dark:text-[#A8B6CC] hover:text-[#4F6DF5] dark:hover:text-[#F8FAFC] shadow-xs transition-all hover:scale-105 active:scale-95 cursor-pointer shrink-0"
        >
          {sidebarCollapsed ? (
            <PanelLeftOpen className="w-4 h-4" />
          ) : (
            <PanelLeftClose className="w-4 h-4" />
          )}
        </button>

        {/* Dynamic Section > Page Breadcrumb */}
        {routeMeta && (
          <div className="hidden xl:flex items-center gap-1.5 text-xs pr-2 border-r border-[#E2E8F0] dark:border-[#304363] shrink-0 max-w-[260px]">
            <span className="text-[#64748B] dark:text-[#A8B6CC] font-medium whitespace-nowrap">
              {t(routeMeta.sectionKey, routeMeta.section)}
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-[#64748B] dark:text-[#A8B6CC] shrink-0" />
            <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
              {t(routeMeta.titleKey, routeMeta.title)}
            </span>
          </div>
        )}

        {/* Global Smart Search */}
        <GlobalSearchBar
          isAdmin={isAdmin}
          onSelectResult={(item) => {
            setMenuOpen(false);
            if (onSearchSelect) {
              onSearchSelect(item);
            } else if (item?.targetPage) {
              onNavigate(item.targetPage);
            }
          }}
        />
      </div>

      {/* Right Controls: Connection Status + Current Date + Username + User Avatar */}
      <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
        <button
          type="button"
          onClick={() => {
            if (connectionStatus !== APP_CONNECTION_STATES.CONNECTED) {
              reconnectNow();
            }
          }}
          title={
            connectionStatus === APP_CONNECTION_STATES.CONNECTED
              ? 'Server Connected'
              : connectionStatus === APP_CONNECTION_STATES.SESSION_EXPIRED
                ? 'Session Expired'
                : connectionStatus === APP_CONNECTION_STATES.RECONNECTING
                  ? 'Reconnecting to AttendFlow server...'
                  : connectionStatus === APP_CONNECTION_STATES.CONNECTING
                    ? 'Connecting to AttendFlow server...'
                    : 'Server temporarily unavailable. Click to retry.'
          }
          className={`hidden sm:inline-flex items-center gap-1.5 h-9 px-3 rounded-[12px] border text-[11px] font-semibold transition-colors shrink-0 ${
            connectionStatus === APP_CONNECTION_STATES.CONNECTED
              ? 'bg-emerald-50/70 dark:bg-emerald-500/10 border-emerald-200/80 dark:border-emerald-500/30 text-emerald-700 dark:text-[#34D399] cursor-default'
              : connectionStatus === APP_CONNECTION_STATES.SESSION_EXPIRED
                ? 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/35 text-rose-700 dark:text-[#FB7185] cursor-default'
                : 'bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/35 text-amber-700 dark:text-[#FBBF24] cursor-pointer hover:bg-amber-100/80'
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              connectionStatus === APP_CONNECTION_STATES.CONNECTED
                ? 'bg-[#10B981]'
                : connectionStatus === APP_CONNECTION_STATES.SESSION_EXPIRED
                  ? 'bg-rose-500'
                  : 'bg-amber-500 animate-pulse'
            }`}
          />
          <span className="hidden xl:inline whitespace-nowrap">
            {connectionStatus === APP_CONNECTION_STATES.CONNECTED
              ? t('common.connected', 'Connected')
              : connectionStatus === APP_CONNECTION_STATES.SESSION_EXPIRED
                ? t('common.sessionExpired', 'Session Expired')
                : connectionStatus === APP_CONNECTION_STATES.RECONNECTING ||
                    connectionStatus === APP_CONNECTION_STATES.CONNECTING
                  ? t('common.reconnecting', 'Reconnecting...')
                  : t('common.serverUnavailable', 'Server Unavailable')}
          </span>
        </button>

        {hasAppUpdate && (
          <div ref={updateRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setUpdatePopupOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-[12px] border border-blue-300 dark:border-blue-500/50 bg-blue-50/90 dark:bg-blue-950/50 text-[#1D4ED8] dark:text-[#93C5FD] text-[11px] font-semibold cursor-pointer motion-safe:animate-pulse"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span className="whitespace-nowrap hidden sm:inline">
                {updateState.status === 'downloaded'
                  ? `Update Ready (v${updateState.availableVersion || ''})`
                  : updateState.status === 'downloading'
                  ? `Downloading Update: ${updateState.progress || 0}%`
                  : `Application Update Available (v${updateState.availableVersion || ''})`}
              </span>
            </button>
            {updatePopupOpen && (
              <div className="absolute right-0 top-11 z-50 w-72 rounded-[14px] bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#2A3B59] shadow-2xl p-4 space-y-3 text-xs">
                <div className="font-bold text-[#0F172A] dark:text-[#F8FAFC] flex items-center gap-1.5">
                  <RefreshCw className={`w-3.5 h-3.5 text-[#2563EB] ${updateState.status === 'downloading' ? 'animate-spin' : ''}`} />
                  {updateState.status === 'downloaded'
                    ? 'Update Ready to Install'
                    : updateState.status === 'downloading'
                    ? 'Downloading Update'
                    : 'Application Update Available'}
                </div>
                <div className="space-y-1 text-[11.5px] text-[#475569] dark:text-[#CBD5E1]">
                  <div className="flex justify-between">
                    <span>Current Version:</span>
                    <span className="font-semibold">v{updateState.currentVersion}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Available Version:</span>
                    <span className="font-semibold text-[#2563EB] dark:text-[#93C5FD]">v{updateState.availableVersion}</span>
                  </div>
                </div>
                {updateState.status === 'downloading' && (
                  <div className="space-y-1">
                    <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                      <div
                        className="h-full bg-[#2563EB] transition-all"
                        style={{ width: `${Math.min(100, Math.max(0, Number(updateState.progress || 0)))}%` }}
                      />
                    </div>
                    <div className="text-[10.5px] text-[#64748B] text-right tabular-nums">
                      {updateState.progress || 0}%
                    </div>
                  </div>
                )}
                {updateState.error && (
                  <div className="text-[11px] text-rose-600">{updateState.error}</div>
                )}
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setUpdatePopupOpen(false)}
                    className="btn-secondary text-[11px] px-3 h-8"
                  >
                    Later
                  </button>
                  {updateState.status === 'downloaded' ? (
                    <button
                      type="button"
                      onClick={() => window?.electronAPI?.installUpdate?.()}
                      className="btn-primary text-[11px] px-3 h-8"
                    >
                      Restart and Update
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => window?.electronAPI?.checkForUpdates?.()}
                      className="btn-primary text-[11px] px-3 h-8"
                    >
                      Download / Retry
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="hidden xl:flex items-center gap-2 h-9 px-3.5 rounded-[12px] bg-[#F5F8FF]/90 dark:bg-[#1A2942] border border-[#DBE6FC] dark:border-[#304363] text-xs font-medium text-[#64748B] dark:text-[#A8B6CC] shadow-xs">
          <Calendar className="w-3.5 h-3.5 text-[#4F6DF5] dark:text-[#5B7CFA] shrink-0" />
          <span className="whitespace-nowrap">{todayFormatted}</span>
        </div>

        {/* Profile Full Name + Avatar */}
        <div ref={menuRef} className="relative pl-1">
          <button
            type="button"
            onClick={() => {
              if (isAdmin) {
                setMenuOpen((prev) => !prev);
              } else {
                onNavigate('profile');
              }
            }}
            title={fullName}
            aria-label={isAdmin ? 'Open admin account menu' : 'Open my profile'}
            aria-expanded={isAdmin ? menuOpen : undefined}
            className="flex items-center gap-2.5 rounded-full py-0.5 pl-0.5 pr-1 hover:opacity-90 transition-all duration-200 cursor-pointer shrink-0"
          >
            <span className="hidden sm:inline text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] max-w-[120px] xl:max-w-[180px] truncate">
              {fullName}
            </span>
            <div className="relative w-9 h-9 rounded-full ring-2 ring-blue-100 dark:ring-[#304363] hover:ring-blue-300 dark:hover:ring-[#5B7CFA] shadow-sm transition-all duration-200 shrink-0">
              <UserAvatar src={user?.profile_image_url} name={fullName} className="w-9 h-9" textClassName="text-xs" />
              <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#10B981] border-2 border-white dark:border-[#111B30]" />
            </div>
          </button>

          <AnimatePresence>
            {isAdmin && menuOpen && (
              <motion.div
                initial={{ opacity: 0, y: 6, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 4, scale: 0.97 }}
                transition={{ duration: 0.18, ease: EASE_PREMIUM }}
                className="absolute right-0 mt-2 w-56 rounded-[20px] bg-white/95 dark:bg-[#162238] backdrop-blur-xl border border-[#E2E8F0] dark:border-[#304363] shadow-[0_22px_50px_-10px_rgba(30,64,175,0.22)] dark:shadow-[0_22px_50px_-10px_rgba(0,0,0,0.55)] py-2 z-30"
              >
                <div className="px-4 py-2.5 border-b border-[#E2E8F0] dark:border-[#304363]">
                  <div className="text-xs font-bold text-[#0F172A] dark:text-[#F8FAFC] truncate">{fullName}</div>
                  <div className="text-[11px] text-[#64748B] dark:text-[#A8B6CC] mt-0.5 truncate">
                    {user?.ps_number} • {user?.role_name}
                  </div>
                </div>
                <div className="p-1.5 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onNavigate('settings');
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[#334155] dark:text-[#CBD5E1] hover:bg-slate-100 dark:hover:bg-[#1E2E4A] transition-colors cursor-pointer"
                  >
                    <Settings className="w-4 h-4" />
                    <span>{t('nav.settings', 'Settings')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setMenuOpen(false);
                      const ok = await confirm({
                        title: 'Confirm Action',
                        message: 'Are you sure you want to sign out?',
                        confirmText: 'Confirm',
                        cancelText: 'Cancel',
                        variant: 'warning',
                        icon: 'logout',
                      });
                      if (ok) logout();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>{t('nav.signOut', 'Sign Out')}</span>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </header>
  );
}
