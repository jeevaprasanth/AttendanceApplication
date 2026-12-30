import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest, getToken, setToken, getRefreshToken, setRefreshToken, refreshAuthSession } from '../utils/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [startupError, setStartupError] = useState(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const userRef = useRef(null);
  const restoreInFlightRef = useRef(null);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const restoreSession = useCallback(async ({ isRetry = false } = {}) => {
    if (restoreInFlightRef.current && !isRetry) {
      return restoreInFlightRef.current;
    }

    const run = (async () => {
      const token = getToken();
      const rt = getRefreshToken();

      if (!token && !rt) {
        setStartupError(null);
        if (userRef.current) {
          setSessionExpired(true);
        }
        setLoading(false);
        return;
      }

      if (isRetry) {
        setLoading(true);
        setStartupError(null);
      }

      try {
        if (token) {
          const data = await apiRequest('/auth/me', {
            suppressSessionExpiredEvent: true,
            skipAutoRefresh: true,
            noRetry: true,
            timeoutMs: 6000,
          });
          setUser(data.user);
          setSessionExpired(false);
          setStartupError(null);
          return;
        }
      } catch (err) {
        if (!(err?.status === 401 || err?.code === 'SESSION_EXPIRED')) {
          // Backend unreachable / timeout — do NOT hang splash screen or wipe saved tokens!
          if (!userRef.current) {
            setStartupError(err?.message || 'Unable to connect to AttendFlow server. Please check network/backend and retry.');
          }
          setLoading(false);
          return;
        }
      }

      // Access token missing or explicitly 401 -> rotate refresh token once (fast 6s timeout)
      try {
        if (rt) {
          const refreshed = await refreshAuthSession();
          if (refreshed?.user) {
            setUser(refreshed.user);
            setSessionExpired(false);
            setStartupError(null);
            return;
          }
          if (refreshed?.networkError) {
            if (!userRef.current) {
              setStartupError('Unable to reach AttendFlow server to restore your session. Please check your connection and retry.');
            }
            return;
          }
        }
        // No valid refresh token or explicitly revoked -> clear tokens & show Login page
        setToken(null);
        setRefreshToken(null);
        setStartupError(null);
        if (userRef.current) {
          setSessionExpired(true);
        } else {
          setUser(null);
        }
      } finally {
        setLoading(false);
        restoreInFlightRef.current = null;
      }
    })();

    restoreInFlightRef.current = run;
    // Always guarantee loading clears in finally even if early return happened
    run.finally(() => {
      setLoading(false);
      restoreInFlightRef.current = null;
    });
    return run;
  }, []);

  const clearStartupErrorAndLogin = useCallback(() => {
    setToken(null);
    setRefreshToken(null);
    setStartupError(null);
    setSessionExpired(false);
    setUser(null);
    setLoading(false);
  }, []);

  useEffect(() => {
    restoreSession();
  }, [restoreSession]);

  useEffect(() => {
    const onSessionExpired = () => {
      if (userRef.current) {
        setSessionExpired(true);
      }
    };
    window.addEventListener('attendflow:session-expired', onSessionExpired);
    return () => window.removeEventListener('attendflow:session-expired', onSessionExpired);
  }, []);

  const login = useCallback(async ({ psNumber, ps_number, password }) => {
    const payload = {
      psNumber: String(psNumber ?? ps_number ?? '').trim(),
      password: password || '',
    };
    const data = await apiRequest('/auth/login', {
      method: 'POST',
      suppressSessionExpiredEvent: true,
      body: JSON.stringify(payload),
    });
    setToken(data.token);
    if (data.refreshToken) setRefreshToken(data.refreshToken);
    setUser(data.user);
    setSessionExpired(false);
    try {
      window.dispatchEvent(new CustomEvent('attendflow:session-restored'));
    } catch {
      // ignore
    }
    return data.user;
  }, []);

  const reauthenticate = useCallback(async (password) => {
    const currentPs = userRef.current?.ps_number;
    if (!currentPs) {
      throw new Error('Unable to identify current account. Please sign out and sign in again.');
    }
    return login({ psNumber: currentPs, password });
  }, [login]);

  const markSessionExpired = useCallback(() => {
    if (userRef.current) {
      setToken(null);
      setSessionExpired(true);
    }
  }, []);

  const changePassword = useCallback(async ({ current_password, new_password }) => {
    const data = await apiRequest('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ current_password, new_password }),
    });
    setUser(data.user);
    return data;
  }, []);

  const logout = useCallback(async () => {
    const rt = getRefreshToken();
    try {
      if (getToken()) {
        await apiRequest('/auth/logout', {
          method: 'POST',
          suppressSessionExpiredEvent: true,
          body: JSON.stringify({ refreshToken: rt }),
        });
      }
    } catch {
      // ignore if token already invalid
    } finally {
      setToken(null);
      setRefreshToken(null);
      setSessionExpired(false);
      setUser(null);
    }
  }, []);

  const isAdmin = user?.role_name === 'ADMIN';
  const isUser = user?.role_name === 'USER';

  const value = useMemo(
    () => ({
      user,
      loading,
      startupError,
      sessionExpired,
      isAdmin,
      isUser,
      login,
      reauthenticate,
      markSessionExpired,
      changePassword,
      logout,
      refreshUser: restoreSession,
      clearStartupErrorAndLogin,
    }),
    [
      user,
      loading,
      startupError,
      sessionExpired,
      isAdmin,
      isUser,
      login,
      reauthenticate,
      markSessionExpired,
      changePassword,
      logout,
      restoreSession,
      clearStartupErrorAndLogin,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
