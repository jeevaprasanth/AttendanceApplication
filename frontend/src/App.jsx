import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig } from 'framer-motion';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { APP_CONNECTION_STATES, ConnectionProvider, useConnection } from './context/ConnectionContext.jsx';
import { ThemeProvider } from './context/ThemeContext.jsx';
import { SettingsProvider, useSettings } from './context/SettingsContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import { ConfirmProvider } from './context/ConfirmContext.jsx';
import Sidebar from './components/layout/Sidebar.jsx';
import TopHeader from './components/layout/TopHeader.jsx';
import SplashScreen from './components/common/SplashScreen.jsx';
import SessionExpiredModal from './components/common/SessionExpiredModal.jsx';
import { AmbientBackdrop, PageTransition } from './components/common/MotionPrimitives.jsx';
import { getToken } from './utils/api.js';
import LoginPage from './pages/LoginPage.jsx';
import ForcePasswordChangePage from './pages/ForcePasswordChangePage.jsx';
import AdminDashboardPage from './pages/admin/AdminDashboardPage.jsx';
import UserManagementPage from './pages/admin/UserManagementPage.jsx';
import OrganizationTreePage from './pages/admin/OrganizationTreePage.jsx';
import ProjectManagementPage from './pages/admin/ProjectManagementPage.jsx';
import CommunicationPage from './pages/CommunicationPage.jsx';
import AdminAttendancePage from './pages/admin/AdminAttendancePage.jsx';
import AdminLeaveManagementPage from './pages/admin/AdminLeaveManagementPage.jsx';
import UserDashboardPage from './pages/user/UserDashboardPage.jsx';
import UserHistoryPage from './pages/user/UserHistoryPage.jsx';
import UserLeavePage from './pages/user/UserLeavePage.jsx';
import CalendarPage from './pages/CalendarPage.jsx';
import ReportsPage from './pages/ReportsPage.jsx';
import ProfilePage from './pages/ProfilePage.jsx';
import SettingsModalHost from './components/settings/SettingsModalHost.jsx';
import { CommunicationProvider, useCommunication } from './context/CommunicationContext.jsx';
import GlobalCallNotification from './components/communication/GlobalCallNotification.jsx';

function AppShell() {
  const { user, loading, startupError, isAdmin, refreshUser, clearStartupErrorAndLogin } = useAuth();
  const { connectionStatus, recoveryVersion, reconnectNow } = useConnection();
  const [activePage, setActivePage] = useState('');
  const [activeSettingModal, setActiveSettingModal] = useState(null);
  const [navContext, setNavContext] = useState(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [minSplashElapsed, setMinSplashElapsed] = useState(false);
  const [splashFading, setSplashFading] = useState(false);
  const [splashDone, setSplashDone] = useState(false);
  const [startupTimedOut, setStartupTimedOut] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setMinSplashElapsed(true), 2000);
    return () => clearTimeout(timer);
  }, []);

  // Hard safety watchdog: never remain trapped on the splash screen indefinitely
  useEffect(() => {
    if (!loading && splashDone) return;
    const watchdog = setTimeout(() => {
      setMinSplashElapsed(true);
      if (loading) setStartupTimedOut(true);
      setSplashFading(true);
      setSplashDone(true);
    }, 8000);
    return () => clearTimeout(watchdog);
  }, [loading, splashDone]);

  useEffect(() => {
    if (!loading) setStartupTimedOut(false);
  }, [loading]);

  useEffect(() => {
    if (!loading && minSplashElapsed && !splashDone) {
      setSplashFading(true);
      const fadeTimer = setTimeout(() => setSplashDone(true), 300);
      return () => clearTimeout(fadeTimer);
    }
  }, [loading, minSplashElapsed, splashDone]);

  useEffect(() => {
    if (!user && recoveryVersion > 0 && getToken()) {
      refreshUser();
    }
  }, [user, recoveryVersion, refreshUser]);

  useEffect(() => {
    if (user) {
      const defaultPage = isAdmin ? 'admin-dashboard' : 'user-dashboard';
      setActivePage(defaultPage);
      setNavContext(null);
      if (typeof window !== 'undefined' && window.history?.replaceState) {
        window.history.replaceState({ pageId: defaultPage }, '');
      }
    } else {
      setActivePage('');
      setNavContext(null);
    }
  }, [user?.id, isAdmin]);

  const navigateToPage = useCallback(
    (nextPage, nextContext = null, { pushHistory = true } = {}) => {
      if (!nextPage) return;
      if (nextPage === 'user-reports') {
        nextPage = 'user-history';
        nextContext = {
          view: 'reports',
          ...(nextContext || {}),
          nonce: Date.now(),
        };
      }
      if (nextPage === 'settings') {
        const requested = nextContext?.category;
        const allowedAdmin = new Set([
          'notification_settings',
          'security_settings',
          'backup',
          'appearance',
          'language',
          'about',
        ]);
        const allowedUser = new Set([
          'appearance',
          'notifications',
          'security',
          'language',
          'accessibility',
          'about',
        ]);
        const allowed = isAdmin ? allowedAdmin : allowedUser;
        const fallback = isAdmin ? 'notification_settings' : 'appearance';
        const resolved = requested === 'app_updates' ? 'about' : allowed.has(requested) ? requested : fallback;
        setActiveSettingModal(resolved);
        return;
      }
      if (nextPage === activePage && !nextContext) {
        return;
      }

      setNavContext(nextContext);
      setActivePage(nextPage);

      if (pushHistory && typeof window !== 'undefined' && window.history?.pushState) {
        window.history.pushState({ pageId: nextPage }, '');
      }
    },
    [activePage]
  );

  useEffect(() => {
    const onPopState = (e) => {
      const targetPage = e.state?.pageId;
      if (user && targetPage && targetPage !== activePage) {
        navigateToPage(targetPage, null, { pushHistory: false });
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [user, activePage, navigateToPage]);

  const handleNavigate = (pageId, nextContext = null) => {
    navigateToPage(pageId, nextContext);
  };

  useEffect(() => {
    const onNotifOpen = (e) => {
      const detail = e.detail || {};
      const kind = detail.kind || '';
      if (kind === 'dpr') {
        navigateToPage('admin-attendance', {
          mode: 'dpr',
          date: detail.reportDate || '',
          employeeId: detail.employeeId || '',
          dprId: detail.dprId || null,
          nonce: Date.now(),
        });
        return;
      }
      if (kind === 'regularization') {
        navigateToPage('admin-attendance', {
          mode: 'regularizations',
          requestId: detail.requestId || null,
          nonce: Date.now(),
        });
        return;
      }
      if (kind === 'leave_request') {
        navigateToPage('admin-leaves', {
          leaveId: detail.leaveId || null,
          nonce: Date.now(),
        });
        return;
      }
      if (kind === 'leave_decision') {
        navigateToPage('user-leaves', {
          leaveId: detail.leaveId || null,
          nonce: Date.now(),
        });
        return;
      }
      if (kind === 'regularization_decision') {
        navigateToPage('user-history', {
          view: 'regularization',
          requestId: detail.requestId || null,
          nonce: Date.now(),
        });
        return;
      }
      if (kind === 'message' || kind === 'task' || kind === 'note' || kind === 'call' || detail.conversationId) {
        navigateToPage('communication', {
          conversationId: detail.conversationId || null,
          openTasks: kind === 'task',
          openCalls: kind === 'call',
          taskId: detail.taskId || null,
          noteId: detail.noteId || null,
          nonce: Date.now(),
        });
      }
    };
    window.addEventListener('attendflow:notification-open', onNotifOpen);
    return () => window.removeEventListener('attendflow:notification-open', onNotifOpen);
  }, [navigateToPage]);

  const handleSearchSelect = (item) => {
    if (!item?.targetPage) return;
    navigateToPage(item.targetPage, {
      targetPage: item.targetPage,
      ...(item.params || {}),
      nonce: Date.now(),
    });
  };

  if ((loading || !splashDone) && !startupTimedOut) {
    return (
      <>
        <SplashScreen fadingOut={splashFading} />
        {!loading && splashFading && !user && !startupError && (
          <div className="animate-route-fade">
            <LoginPage />
          </div>
        )}
      </>
    );
  }

  if (!user && (startupError || startupTimedOut)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-[#071330] via-[#12306e] to-[#1d4ed8] p-4">
        <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#162238] border border-white/20 shadow-2xl p-6 text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-300 flex items-center justify-center font-bold text-xl">
            !
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-bold text-[#0F172A] dark:text-[#F8FAFC]">
              Unable to Connect to AttendFlow Server
            </h1>
            <p className="text-xs text-[#64748B] dark:text-[#A8B6CC] leading-relaxed">
              {startupError ||
                'Startup timed out while connecting to the server. Verify the backend is running and your network connection is active.'}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => {
                setStartupTimedOut(false);
                refreshUser({ isRetry: true });
              }}
              className="flex-1 h-10 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold cursor-pointer transition-colors"
            >
              Retry Connection
            </button>
            <button
              type="button"
              onClick={clearStartupErrorAndLogin}
              className="flex-1 h-10 rounded-xl border border-[#CBD5E1] dark:border-[#304363] text-xs font-semibold text-[#334155] dark:text-[#E2E8F0] hover:bg-slate-50 dark:hover:bg-[#1E2E4A] cursor-pointer transition-colors"
            >
              Go to Sign In
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="animate-route-fade relative">
        <LoginPage />
        <footer className="no-print fixed bottom-2.5 inset-x-0 z-20 pointer-events-none text-center text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
          Designed and Developed by <span className="font-semibold text-[#334155] dark:text-[#CBD5E1]">Jeevaprasanth Suresh</span>
        </footer>
      </div>
    );
  }

  if (user.must_change_password) {
    return (
      <div className="animate-route-fade relative">
        <ForcePasswordChangePage />
        
      </div>
    );
  }

  const pageCtx = navContext?.targetPage === activePage ? navContext : null;

  const renderPage = () => {
    if (isAdmin) {
      switch (activePage) {
        case 'admin-dashboard':
          return <AdminDashboardPage onNavigate={handleNavigate} navContext={pageCtx} />;
        case 'admin-users':
          return <UserManagementPage navContext={pageCtx} />;
        case 'admin-org-tree':
          return <OrganizationTreePage navContext={pageCtx} />;
        case 'admin-projects':
          return <ProjectManagementPage navContext={pageCtx} />;
        case 'communication':
          return <CommunicationPage navContext={pageCtx} />;
        case 'admin-attendance':
          return <AdminAttendancePage navContext={pageCtx} />;
        case 'calendar':
          return <CalendarPage navContext={pageCtx} />;
        case 'admin-leaves':
          return <AdminLeaveManagementPage navContext={pageCtx} />;
        case 'holidays':
          return <CalendarPage navContext={pageCtx} />;
        case 'admin-reports':
          return <ReportsPage navContext={pageCtx} />;
        default:
          return <AdminDashboardPage onNavigate={handleNavigate} navContext={pageCtx} />;
      }
    }

    switch (activePage) {
      case 'user-dashboard':
        return <UserDashboardPage onNavigate={handleNavigate} navContext={pageCtx} />;
      case 'user-history':
        return <UserHistoryPage navContext={pageCtx} />;
      case 'calendar':
        return <CalendarPage navContext={pageCtx} />;
      case 'user-leaves':
        return <UserLeavePage navContext={pageCtx} />;
      case 'user-reports':
        return <UserHistoryPage navContext={{ ...(pageCtx || {}), view: 'reports' }} />;
      case 'holidays':
        return <CalendarPage navContext={pageCtx} />;
      case 'profile':
        return <ProfilePage navContext={pageCtx} />;
      case 'communication':
        return <CommunicationPage navContext={pageCtx} />;
      default:
        return <UserDashboardPage onNavigate={handleNavigate} navContext={pageCtx} />;
    }
  };

  return (
    <div className="relative flex app-canvas min-h-screen md:h-screen md:overflow-hidden overflow-x-clip">
      <AmbientBackdrop />

      <Sidebar
        activePage={activePage}
        onNavigate={handleNavigate}
        activeSettingModal={activeSettingModal}
        onOpenSetting={(catId) => setActiveSettingModal(catId === 'app_updates' ? 'about' : catId)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        collapsed={sidebarCollapsed}
      />

      <div
        className={`relative z-10 flex-1 flex flex-col min-w-0 min-h-0 md:h-screen md:overflow-hidden transition-[padding] duration-300 ${
          sidebarCollapsed ? 'md:pl-[72px]' : 'md:pl-64'
        }`}
      >
        <TopHeader
          activePage={activePage}
          onNavigate={handleNavigate}
          onSearchSelect={handleSearchSelect}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          sidebarCollapsed={sidebarCollapsed}
          onToggleSidebar={() => setSidebarCollapsed((prev) => !prev)}
        />

        {(connectionStatus === APP_CONNECTION_STATES.RECONNECTING ||
          connectionStatus === APP_CONNECTION_STATES.SERVER_UNAVAILABLE ||
          connectionStatus === APP_CONNECTION_STATES.SESSION_EXPIRED) && (
          <div
            role="status"
            className={`no-print flex items-center justify-between gap-3 px-4 sm:px-6 lg:px-8 py-2 border-b text-xs font-medium shrink-0 ${
              connectionStatus === APP_CONNECTION_STATES.SESSION_EXPIRED
                ? 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/35 text-rose-800 dark:text-[#FB7185]'
                : 'bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/35 text-amber-800 dark:text-[#FBBF24]'
            }`}
          >
            <span className="truncate">
              {connectionStatus === APP_CONNECTION_STATES.SESSION_EXPIRED
                ? 'Session expired. Please sign in again.'
                : connectionStatus === APP_CONNECTION_STATES.RECONNECTING
                  ? 'Reconnecting to AttendFlow server...'
                  : 'Server temporarily unavailable. Trying to reconnect...'}
            </span>
            {connectionStatus !== APP_CONNECTION_STATES.SESSION_EXPIRED && (
              <button
                type="button"
                onClick={reconnectNow}
                className="px-2.5 py-1 rounded-md bg-white/85 dark:bg-[#1C2B45] border border-amber-300 dark:border-[#304363] text-[11px] font-semibold hover:bg-white cursor-pointer shrink-0"
              >
                Retry
              </button>
            )}
          </div>
        )}

        <main
          className={`flex-1 min-w-0 min-h-0 ${
            activePage === 'communication'
              ? 'p-0 overflow-hidden flex flex-col'
              : 'px-3.5 py-4 sm:px-6 sm:py-5 lg:px-7 xl:px-8 xl:py-6 overflow-y-auto overscroll-contain'
          }`}
        >
          <div
            className={
              activePage === 'communication'
                ? 'w-full h-full flex-1 min-w-0 min-h-0 flex flex-col'
                : 'w-full min-w-0'
            }
          >
            <AnimatePresence mode="wait" initial={false}>
              <PageTransition
                pageKey={activePage}
                className={
                  activePage === 'communication'
                    ? 'flex-1 h-full min-h-0 flex flex-col'
                    : undefined
                }
              >
                {renderPage()}
              </PageTransition>
            </AnimatePresence>
          </div>
        </main>
        {/* <footer className="no-print shrink-0 py-3 px-4 text-center text-xs font-medium text-[#64748B] dark:text-[#94A3B8] border-t border-slate-200/60 dark:border-[#24344F]/70 bg-white/50 dark:bg-[#0F1A30]/50">
          Designed and Developed by <span className="font-semibold text-[#334155] dark:text-[#CBD5E1]">Jeevaprasanth Suresh</span>
        </footer> */}
      </div>
      <SessionExpiredModal />
      <SettingsModalHost
        category={activeSettingModal}
        onClose={() => setActiveSettingModal(null)}
        onNavigate={handleNavigate}
      />
    </div>
  );
}

function AppGlobalOverlays() {
  const comm = useCommunication();
  return (
    <>
      <GlobalCallNotification />
    </>
  );
}

function MotionAwareShell() {
  const settingsCtx = useSettings();
  const reduce = Boolean(settingsCtx?.settings?.reduce_animations);
  return (
    <MotionConfig reducedMotion={reduce ? 'always' : 'user'}>
      <AppShell />
      <AppGlobalOverlays />
    </MotionConfig>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <ConfirmProvider>
          <AuthProvider>
            <SettingsProvider>
              <ConnectionProvider>
                <CommunicationProvider>
                  <MotionAwareShell />
                </CommunicationProvider>
              </ConnectionProvider>
            </SettingsProvider>
          </AuthProvider>
        </ConfirmProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
