import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest, getToken, setToken } from '../utils/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sessionExpired, setSessionExpired] = useState(false);
  const userRef = useRef(null);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const restoreSession = useCallback(async () => {
    const token = getToken();
    if (!token) {
      if (userRef.current) {
        setSessionExpired(true);
      }
      setLoading(false);
      return;
    }
    try {
      const data = await apiRequest('/auth/me', { suppressSessionExpiredEvent: true });
      setUser(data.user);
      setSessionExpired(false);
    } catch (err) {
      if (err?.status === 401 || err?.code === 'SESSION_EXPIRED') {
        setToken(null);
        if (userRef.current) {
          setSessionExpired(true);
        } else {
          setUser(null);
        }
      }
    } finally {
      setLoading(false);
    }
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
    const uid = userRef.current?.id;
    try {
      if (getToken()) {
        await apiRequest('/auth/logout', { method: 'POST', suppressSessionExpiredEvent: true });
      }
    } catch {
      // ignore if token already invalid
    } finally {
      setToken(null);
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
      sessionExpired,
      isAdmin,
      isUser,
      login,
      reauthenticate,
      markSessionExpired,
      changePassword,
      logout,
      refreshUser: restoreSession,
    }),
    [
      user,
      loading,
      sessionExpired,
      isAdmin,
      isUser,
      login,
      reauthenticate,
      markSessionExpired,
      changePassword,
      logout,
      restoreSession,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
