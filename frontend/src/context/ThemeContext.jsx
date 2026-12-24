import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

const ThemeContext = createContext(null);
const STORAGE_KEY = 'attendflow-color-scheme';

function getSystemScheme() {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function ThemeProvider({ children }) {
  const [themeMode, setThemeModeState] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) || 'system';
      return ['light', 'dark', 'system'].includes(saved) ? saved : 'system';
    } catch {
      return 'system';
    }
  });

  const [systemScheme, setSystemScheme] = useState(getSystemScheme);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e) => setSystemScheme(e.matches ? 'dark' : 'light');
    if (mq.addEventListener) {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  const resolvedScheme = themeMode === 'system' ? systemScheme : themeMode;

  useEffect(() => {
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) {
      meta.setAttribute('content', resolvedScheme);
    }
    document.documentElement.classList.toggle('dark', resolvedScheme === 'dark');
    document.documentElement.setAttribute('data-theme', resolvedScheme);
    try {
      localStorage.setItem(STORAGE_KEY, themeMode);
    } catch {
      // ignore storage errors
    }
  }, [themeMode, resolvedScheme]);

  const setThemeMode = useCallback((nextMode) => {
    const normalized = ['light', 'dark', 'system'].includes(nextMode) ? nextMode : 'system';
    document.documentElement.classList.add('theme-transitioning');
    setThemeModeState(normalized);
    window.setTimeout(() => {
      document.documentElement.classList.remove('theme-transitioning');
    }, 300);
  }, []);

  const toggleScheme = useCallback(() => {
    setThemeMode(resolvedScheme === 'dark' ? 'light' : 'dark');
  }, [resolvedScheme, setThemeMode]);

  return (
    <ThemeContext.Provider
      value={{
        scheme: resolvedScheme,
        themeMode,
        setScheme: setThemeMode,
        setThemeMode,
        toggleScheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
