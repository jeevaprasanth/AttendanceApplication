import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest } from '../utils/api.js';
import { translate } from '../utils/i18n.js';
import { useAuth } from './AuthContext.jsx';
import { useTheme } from './ThemeContext.jsx';

const SettingsContext = createContext(null);
const LOCAL_PREFS_KEY = 'attendflow-user-prefs-cache';

export const DEFAULT_USER_PREFS = {
  theme_mode: 'system',
  notifications: {
    attendance_notifications: true,
    leave_approval_notifications: true,
    holiday_alerts: true,
  },
  date_format: 'DD-MM-YYYY',
  time_format: '12h',
  language: 'en',
  calendar_view: 'month',
  week_start_day: 'sunday',
  report_pdf_format: 'A4-landscape',
  report_excel_format: 'xlsx',
  font_size: 'medium',
  reduce_animations: false,
};

function readCachedPrefs() {
  try {
    const raw = localStorage.getItem(LOCAL_PREFS_KEY);
    if (!raw) return DEFAULT_USER_PREFS;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_USER_PREFS,
      ...parsed,
      notifications: {
        ...DEFAULT_USER_PREFS.notifications,
        ...(parsed?.notifications || {}),
      },
    };
  } catch {
    return DEFAULT_USER_PREFS;
  }
}

export function formatDateWithPref(dateInput, pref = 'DD-MM-YYYY') {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return String(dateInput || '');
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  if (pref === 'YYYY-MM-DD') return `${yyyy}-${mm}-${dd}`;
  if (pref === 'MM/DD/YYYY') return `${mm}/${dd}/${yyyy}`;
  if (pref === 'DD MMM YYYY') {
    const mon = d.toLocaleDateString('en-US', { month: 'short' });
    return `${dd} ${mon} ${yyyy}`;
  }
  return `${dd}-${mm}-${yyyy}`;
}

export function formatTimeWithPref(dateInput, timeFormat = '12h') {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: timeFormat !== '24h',
  });
}

export function SettingsProvider({ children }) {
  const { user } = useAuth();
  const { setThemeMode } = useTheme();
  const [settings, setSettings] = useState(readCachedPrefs);
  const [appMeta, setAppMeta] = useState(null);
  const [branding, setBranding] = useState(null);
  const [loading, setLoading] = useState(false);

  // Apply font size & reduced motion to document root immediately
  useEffect(() => {
    const fontSize = settings.font_size || 'medium';
    document.documentElement.setAttribute('data-font-size', fontSize);
    document.documentElement.setAttribute(
      'data-reduce-motion',
      settings.reduce_animations ? 'true' : 'false'
    );
    document.documentElement.lang =
      settings.language === 'ta' ? 'ta' : settings.language === 'hi' ? 'hi' : 'en';
    try {
      localStorage.setItem(LOCAL_PREFS_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage errors
    }
  }, [settings]);

  const refreshSettings = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const res = await apiRequest('/settings/user');
      if (res?.settings) {
        const merged = {
          ...DEFAULT_USER_PREFS,
          ...res.settings,
          notifications: {
            ...DEFAULT_USER_PREFS.notifications,
            ...(res.settings.notifications || {}),
          },
        };
        setSettings(merged);
        if (merged.theme_mode) {
          setThemeMode(merged.theme_mode);
        }
      }
      if (res?.app) setAppMeta(res.app);
      if (res?.branding) setBranding(res.branding);
    } catch {
      // Keep cached settings if backend unreachable
    } finally {
      setLoading(false);
    }
  }, [user, setThemeMode]);

  useEffect(() => {
    if (user?.id) {
      refreshSettings();
    }
  }, [user?.id, refreshSettings]);

  const updateUserSettings = useCallback(
    async (partial) => {
      const nextPayload = {
        ...settings,
        ...partial,
        notifications: {
          ...settings.notifications,
          ...(partial?.notifications || {}),
        },
      };
      setSettings(nextPayload);
      if (partial?.theme_mode) {
        setThemeMode(partial.theme_mode);
      }
      const res = await apiRequest('/settings/user', {
        method: 'PUT',
        body: nextPayload,
      });
      if (res?.settings) {
        setSettings({
          ...DEFAULT_USER_PREFS,
          ...res.settings,
          notifications: {
            ...DEFAULT_USER_PREFS.notifications,
            ...(res.settings.notifications || {}),
          },
        });
      }
      return res;
    },
    [settings, setThemeMode]
  );

  const t = useCallback(
    (key, fallback) => translate(settings.language, key, fallback),
    [settings.language]
  );

  return (
    <SettingsContext.Provider
      value={{
        settings,
        appMeta,
        branding,
        loading,
        refreshSettings,
        updateUserSettings,
        t,
        formatDate: (d) => formatDateWithPref(d, settings.date_format),
        formatTime: (d) => formatTimeWithPref(d, settings.time_format),
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  return useContext(SettingsContext);
}
