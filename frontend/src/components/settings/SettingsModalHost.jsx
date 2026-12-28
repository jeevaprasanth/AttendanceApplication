import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSettings } from '../../context/SettingsContext.jsx';
import { ADMIN_SETTINGS_MENU, USER_SETTINGS_MENU } from '../layout/Sidebar.jsx';
import UserSettingsPage from '../../pages/user/UserSettingsPage.jsx';
import AdminSettingsPage from '../../pages/admin/AdminSettingsPage.jsx';
import { SettingsModalContext } from './SettingsPrimitives.jsx';

export default function SettingsModalHost({ category, onClose, onNavigate }) {
  const { isAdmin } = useAuth();
  const { t } = useSettings();

  const menu = isAdmin ? ADMIN_SETTINGS_MENU : USER_SETTINGS_MENU;
  const meta = menu.find((m) => m.id === category);
  const Icon = meta?.icon;
  const title = meta ? t(meta.labelKey, meta.label) : t('nav.settings', 'Settings');

  const isWide =
    category === 'about' ||
    category === 'backup' ||
    category === 'holiday_policy' ||
    category === 'notifications' ||
    category === 'notification_settings';

  useEffect(() => {
    if (!category) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [category, onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {category && (
        <motion.div
          key="settings-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 w-full h-full z-[9995] flex items-center justify-center bg-slate-950/55 dark:bg-[#030814]/75 backdrop-blur-[4px] p-3 sm:p-5 overflow-y-auto box-border"
        >
          <motion.div
            key={`settings-modal-${category}`}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 6 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className={`w-full ${
              isWide ? 'max-w-4xl' : 'max-w-2xl'
            } max-h-[90dvh] flex flex-col rounded-[22px] bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#2A3B59] shadow-[0_28px_70px_-14px_rgba(15,23,42,0.45)] overflow-hidden my-auto`}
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
              <SettingsModalContext.Provider value={true}>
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
                    onClose={onClose}
                    onNavigate={(target) => {
                      onClose?.();
                      onNavigate?.(target);
                    }}
                  />
                )}
              </SettingsModalContext.Provider>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
