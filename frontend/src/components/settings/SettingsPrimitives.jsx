import React from 'react';
import { Sun, Moon, Monitor, Check, Bell, Clock, CalendarDays, CheckCheck } from 'lucide-react';

export const SettingsModalContext = React.createContext(false);

export function SettingsToggle({ label, description, checked, onChange, disabled = false }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3.5 border-b border-slate-100 dark:border-[#24344F] last:border-b-0">
      <div className="min-w-0">
        <div className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{label}</div>
        {description && (
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5 leading-relaxed">
            {description}
          </p>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={Boolean(checked)}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 cursor-pointer disabled:opacity-50 ${
          checked ? 'bg-[#2563EB]' : 'bg-slate-200 dark:bg-[#2A3B59]'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}

export function SettingsCard({
  icon: Icon,
  title,
  description,
  badge,
  children,
  footer,
  keepHeader = false,
}) {
  const inModal = React.useContext(SettingsModalContext);
  const showHeader = !inModal || keepHeader;

  return (
    <section className="rounded-[20px] bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#2A3B59] shadow-[0_8px_28px_-12px_rgba(30,64,175,0.12)] dark:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.45)] overflow-hidden">
      {showHeader ? (
        <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-slate-100 dark:border-[#24344F] flex items-start justify-between gap-3">
          <div className="flex items-start gap-3.5 min-w-0">
            {Icon && (
              <div className="w-10 h-10 rounded-[12px] bg-[#EFF6FF] dark:bg-[#1E3A8A]/35 border border-[#DBEAFE] dark:border-[#3B82F6]/30 text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
                <Icon className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-[#0F172A] dark:text-[#F8FAFC] leading-tight">
                {title}
              </h2>
              {description && (
                <p className="text-xs sm:text-[13px] text-[#64748B] dark:text-[#94A3B8] mt-1">
                  {description}
                </p>
              )}
            </div>
          </div>
          {badge}
        </div>
      ) : (
        badge && (
          <div className="px-5 sm:px-6 pt-4 flex items-center justify-end">
            {badge}
          </div>
        )
      )}
      <div className="px-5 sm:px-6 py-5 space-y-4">{children}</div>
      {footer && (
        <div className="px-5 sm:px-6 py-3.5 bg-slate-50/70 dark:bg-[#111B30]/70 border-t border-slate-100 dark:border-[#24344F] flex flex-wrap items-center justify-end gap-2.5">
          {footer}
        </div>
      )}
    </section>
  );
}

export function ThemeSelectorGrid({ value, onChange }) {
  const options = [
    {
      id: 'light',
      title: 'Light Mode',
      desc: 'Crisp white cards with bright blue accents.',
      icon: Sun,
      preview: 'bg-gradient-to-br from-white via-[#F8FAFF] to-[#DBEAFE] border-[#CBD5E1]',
    },
    {
      id: 'dark',
      title: 'Dark Mode',
      desc: 'Deep navy surfaces optimized for low-light focus.',
      icon: Moon,
      preview: 'bg-gradient-to-br from-[#0F172A] via-[#162238] to-[#1E3A8A] border-[#334155]',
    },
    {
      id: 'system',
      title: 'System Default',
      desc: 'Automatically follows your operating system theme.',
      icon: Monitor,
      preview: 'bg-gradient-to-r from-[#F8FAFF] from-50% to-[#162238] to-50% border-[#94A3B8]',
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
      {options.map((opt) => {
        const Icon = opt.icon;
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            className={`group text-left rounded-[16px] p-3.5 border-2 transition-all duration-200 cursor-pointer ${
              active
                ? 'border-[#2563EB] bg-[#EFF6FF]/60 dark:bg-[#1E3A8A]/25 shadow-sm'
                : 'border-[#E2E8F0] dark:border-[#2A3B59] bg-white dark:bg-[#111B30] hover:border-[#93C5FD] dark:hover:border-[#3B82F6]/60'
            }`}
          >
            <div className={`h-16 rounded-[10px] border mb-3 ${opt.preview}`} />
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-[#2563EB] dark:text-[#60A5FA]' : 'text-[#64748B] dark:text-[#94A3B8]'
                  }`}
                />
                <span className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                  {opt.title}
                </span>
              </div>
              {active && (
                <span className="w-5 h-5 rounded-full bg-[#2563EB] text-white flex items-center justify-center shrink-0">
                  <Check className="w-3 h-3" strokeWidth={2.8} />
                </span>
              )}
            </div>
            <p className="text-[11.5px] text-[#64748B] dark:text-[#94A3B8] mt-1 leading-snug">
              {opt.desc}
            </p>
          </button>
        );
      })}
    </div>
  );
}

export function NotificationInboxList({
  items,
  loading,
  onMarkRead,
  onMarkAllRead,
  onNavigate,
}) {
  const unreadCount = items.filter((n) => !n.is_read).length;

  return (
    <div className="rounded-[16px] border border-[#E2E8F0] dark:border-[#2A3B59] overflow-hidden">
      <div className="px-4 py-3 bg-slate-50/80 dark:bg-[#111B30] border-b border-[#E2E8F0] dark:border-[#2A3B59] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Bell className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
          <span className="text-xs font-bold text-[#0F172A] dark:text-[#F8FAFC]">
            Notification Inbox
          </span>
          {unreadCount > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-[#EF4444] text-white">
              {unreadCount} unread
            </span>
          )}
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={onMarkAllRead}
            className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            Mark all read
          </button>
        )}
      </div>

      {loading ? (
        <div className="px-4 py-8 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
          Loading notifications...
        </div>
      ) : items.length === 0 ? (
        <div className="px-4 py-8 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
          No notifications yet.
        </div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-[#24344F] max-h-80 overflow-y-auto">
          {items.map((n) => (
            <div
              key={n.key}
              className={`px-4 py-3 flex items-start gap-3 transition-colors ${
                n.is_read
                  ? 'bg-white dark:bg-[#162238]'
                  : 'bg-[#EFF6FF]/60 dark:bg-[#1E3A8A]/20'
              }`}
            >
              <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-[#1E3A8A]/40 text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center shrink-0 mt-0.5">
                {n.category === 'holiday' ? (
                  <CalendarDays className="w-4 h-4" />
                ) : (
                  <Clock className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => {
                    if (!n.is_read) onMarkRead?.(n.key);
                    if (n.target && onNavigate) onNavigate(n.target);
                  }}
                  className="text-left w-full cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    {!n.is_read && (
                      <span className="w-2 h-2 rounded-full bg-[#2563EB] shrink-0" />
                    )}
                    <span className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                      {n.title}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-0.5 truncate">
                    {n.subtitle}
                  </div>
                </button>
              </div>
              {!n.is_read && (
                <button
                  type="button"
                  onClick={() => onMarkRead?.(n.key)}
                  className="text-[11px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline shrink-0 cursor-pointer"
                >
                  Mark read
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export const INPUT_CLS =
  'w-full h-10 px-3.5 rounded-[12px] border border-[#CBD5E1] dark:border-[#304363] bg-white dark:bg-[#111B30] text-sm text-[#0F172A] dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#2563EB] transition-colors';

export const BTN_PRIMARY =
  'inline-flex items-center justify-center gap-2 h-9 px-4 rounded-[11px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold shadow-sm transition-all active:scale-[0.98] disabled:opacity-50 cursor-pointer';

export const BTN_SECONDARY =
  'inline-flex items-center justify-center gap-2 h-9 px-4 rounded-[11px] border border-[#CBD5E1] dark:border-[#304363] bg-white dark:bg-[#1A2942] hover:bg-slate-50 dark:hover:bg-[#223452] text-[#334155] dark:text-[#E2E8F0] text-xs font-semibold transition-all cursor-pointer';
