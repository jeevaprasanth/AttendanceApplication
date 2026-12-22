import React from 'react';
import { X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSettings } from '../../context/SettingsContext.jsx';
import { ADMIN_SETTINGS_MENU, USER_SETTINGS_MENU } from '../layout/Sidebar.jsx';
import UserSettingsPage from '../../pages/user/UserSettingsPage.jsx';
import AdminSettingsPage from '../../pages/admin/AdminSettingsPage.jsx';

export default function SettingsModalHost({ category, onClose, onNavigate }) {
  const { isAdmin } = useAuth();
  const { t } = useSettings();

  useEffect(() => {
    if (!category) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [category, onClose]);

  const menu = isAdmin ? ADMIN_SETTINGS_MENU : USER_SETTINGS_MENU;
  const meta = menu.find((m) => m.id === category);
  const Icon = meta?.icon;
  const title = meta ? t(meta.labelKey, meta.label) : t('nav.settings', 'Settings');

  const isWide =
    category === 'app_updates' ||
    category === 'audit_logs' ||
    category === 'backup' ||
    category === 'holiday_policy' ||
    category === 'notifications' ||
    category === 'notification_settings';

  return (
    <AnimatePresence>
      {category && (
        <motion.div
          key="settings-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose?.();
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-[3px] p-3 sm:p-5 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            key={`settings-modal-${category}`}
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 6 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className={`w-full ${
              isWide ? 'max-w-4xl' : 'max-w-2xl'
            } max-h-[88vh] flex flex-col rounded-[22px] bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#2A3B59] shadow-[0_28px_70px_-14px_rgba(15,23,42,0.45)] overflow-hidden`}
          >
            {/* Modal Header */}
            <div className="px-5 sm:px-6 py-4 border-b border-slate-100 dark:border-[#24344F] flex items-center justify-between gap-3 shrink-0 bg-white dark:bg-[#162238]">
              <div className="flex items-center gap-3 min-w-0">
                {Icon && (
                  <div className="w-9 h-9 rounded-[11px] bg-[#EFF6FF] dark:bg-[#1E3A8A]/35 border border-[#DBEAFE] dark:border-[#3B82F6]/30 text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
                    <Icon className="w-4.5 h-4.5" />
                  </div>
                )}
                <h2 className="text-base sm:text-lg font-bold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                  {title}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('common.close', 'Close')}
                className="w-8 h-8 rounded-[10px] flex items-center justify-center text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1E2E4A] transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4.5 h-4.5" />
              </button>
            </div>

            {/* Modal Scrollable Content (ONLY selected category) */}
            <div className="p-4 sm:p-6 overflow-y-auto flex-1 bg-slate-50/40 dark:bg-[#0F172A]/35">
              {isAdmin ? (
                <AdminSettingsPage
                  key={`admin-modal-${category}`}
                  modalCategory={category}
                  onNavigate={(target) => {
                    onClose?.();
                    onNavigate?.(target);
                  }}
                />
              ) : (
                <UserSettingsPage
                  key={`user-modal-${category}`}
                  modalCategory={category}
                  onNavigate={(target) => {
                    onClose?.();
                    onNavigate?.(target);
                  }}
                />
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
