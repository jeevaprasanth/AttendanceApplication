import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './AuthContext.jsx';
import { getApiBase, testServerConnection } from '../utils/api.js';

export const APP_CONNECTION_STATES = {
  CONNECTED: 'CONNECTED',
  CONNECTING: 'CONNECTING',
  RECONNECTING: 'RECONNECTING',
  SERVER_UNAVAILABLE: 'SERVER UNAVAILABLE',
  SESSION_EXPIRED: 'SESSION EXPIRED',
};

const BACKOFF_STEPS_MS = [1000, 2000, 4000, 8000, 16000, 30000];

const ConnectionContext = createContext(null);

export function ConnectionProvider({ children }) {
  const { user, sessionExpired } = useAuth();
  const [status, setStatus] = useState(APP_CONNECTION_STATES.CONNECTING);
  const [lastError, setLastError] = useState('');
  const [recoveryVersion, setRecoveryVersion] = useState(0);

  const retryAttemptRef = useRef(0);
  const retryTimerRef = useRef(null);
  const checkingRef = useRef(false);
  const statusRef = useRef(status);
  const sessionExpiredRef = useRef(sessionExpired);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    sessionExpiredRef.current = sessionExpired;
  }, [sessionExpired]);

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const scheduleHealthProbe = useCallback(() => {
    clearRetryTimer();
    if (sessionExpiredRef.current) {
      setStatus(APP_CONNECTION_STATES.SESSION_EXPIRED);
      return;
    }
    const baseDelay =
      BACKOFF_STEPS_MS[Math.min(retryAttemptRef.current, BACKOFF_STEPS_MS.length - 1)];
    const jitter = Math.round(baseDelay * (0.8 + Math.random() * 0.4));

    retryTimerRef.current = setTimeout(async () => {
      if (sessionExpiredRef.current) {
        setStatus(APP_CONNECTION_STATES.SESSION_EXPIRED);
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setStatus(APP_CONNECTION_STATES.SERVER_UNAVAILABLE);
        setLastError('Network connection offline.');
        retryAttemptRef.current = Math.min(retryAttemptRef.current + 1, BACKOFF_STEPS_MS.length - 1);
        scheduleHealthProbe();
        return;
      }
      if (checkingRef.current) return;
      checkingRef.current = true;
      setStatus(APP_CONNECTION_STATES.RECONNECTING);
      try {
        const result = await testServerConnection(getApiBase());
        if (result.ok) {
          const wasDegraded = statusRef.current !== APP_CONNECTION_STATES.CONNECTED;
          retryAttemptRef.current = 0;
          setLastError('');
          setStatus(APP_CONNECTION_STATES.CONNECTED);
          if (wasDegraded) {
            setRecoveryVersion((v) => v + 1);
          }
        } else {
          setStatus(APP_CONNECTION_STATES.SERVER_UNAVAILABLE);
          setLastError(result.message || 'Server temporarily unavailable.');
          retryAttemptRef.current = Math.min(retryAttemptRef.current + 1, BACKOFF_STEPS_MS.length - 1);
          scheduleHealthProbe();
        }
      } finally {
        checkingRef.current = false;
      }
    }, jitter);
  }, [clearRetryTimer]);

  const checkNow = useCallback(async () => {
    if (sessionExpiredRef.current) {
      setStatus(APP_CONNECTION_STATES.SESSION_EXPIRED);
      return false;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setStatus(APP_CONNECTION_STATES.SERVER_UNAVAILABLE);
      setLastError('Network connection offline.');
      scheduleHealthProbe();
      return false;
    }
    if (checkingRef.current) return false;
    clearRetryTimer();
    checkingRef.current = true;
    setStatus((prev) =>
      prev === APP_CONNECTION_STATES.CONNECTED ? APP_CONNECTION_STATES.CONNECTING : APP_CONNECTION_STATES.RECONNECTING
    );
    try {
      const result = await testServerConnection(getApiBase());
      if (result.ok) {
        const wasDegraded =
          statusRef.current === APP_CONNECTION_STATES.RECONNECTING ||
          statusRef.current === APP_CONNECTION_STATES.SERVER_UNAVAILABLE;
        retryAttemptRef.current = 0;
        setLastError('');
        setStatus(APP_CONNECTION_STATES.CONNECTED);
        if (wasDegraded) {
          setRecoveryVersion((v) => v + 1);
        }
        return true;
      }
      setStatus(APP_CONNECTION_STATES.SERVER_UNAVAILABLE);
      setLastError(result.message || 'Server temporarily unavailable.');
      retryAttemptRef.current = Math.min(retryAttemptRef.current + 1, BACKOFF_STEPS_MS.length - 1);
      scheduleHealthProbe();
      return false;
    } finally {
      checkingRef.current = false;
    }
  }, [clearRetryTimer, scheduleHealthProbe]);

  // Initial health check & session state alignment
  useEffect(() => {
    if (sessionExpired) {
      clearRetryTimer();
      retryAttemptRef.current = 0;
      setStatus(APP_CONNECTION_STATES.SESSION_EXPIRED);
      setLastError('Session expired. Please sign in again.');
      return;
    }
    checkNow();
  }, [user?.id, sessionExpired, checkNow, clearRetryTimer]);

  // Subscribe to global API connectivity, browser network, visibility, and Electron wake events
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const onApiConnectivity = (ev) => {
      const detail = ev?.detail || {};
      if (sessionExpiredRef.current) {
        setStatus(APP_CONNECTION_STATES.SESSION_EXPIRED);
        return;
      }
      if (detail.ok) {
        const wasDegraded =
          statusRef.current === APP_CONNECTION_STATES.RECONNECTING ||
          statusRef.current === APP_CONNECTION_STATES.SERVER_UNAVAILABLE;
        clearRetryTimer();
        retryAttemptRef.current = 0;
        setLastError('');
        setStatus(APP_CONNECTION_STATES.CONNECTED);
        if (wasDegraded) {
          setRecoveryVersion((v) => v + 1);
        }
      } else {
        setStatus(APP_CONNECTION_STATES.SERVER_UNAVAILABLE);
        setLastError(detail.message || 'Server temporarily unavailable.');
        if (!retryTimerRef.current) {
          scheduleHealthProbe();
        }
      }
    };

    const onOnline = () => {
      if (!sessionExpiredRef.current) {
        checkNow();
      }
    };

    const onOffline = () => {
      clearRetryTimer();
      setStatus(APP_CONNECTION_STATES.SERVER_UNAVAILABLE);
      setLastError('Network connection lost.');
    };

    const onVisibilityChange = () => {
      if (
        document.visibilityState === 'visible' &&
        !sessionExpiredRef.current &&
        statusRef.current !== APP_CONNECTION_STATES.CONNECTED
      ) {
        checkNow();
      }
    };

    const onPowerEvent = (ev) => {
      if (!ev || sessionExpiredRef.current) return;
      if (ev.type === 'resume' || ev.type === 'unlock-screen' || ev.type === 'restore') {
        checkNow();
      }
    };

    window.addEventListener('attendflow:api-connectivity', onApiConnectivity);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibilityChange);
    const offPower = window.electronAPI?.onPowerEvent?.(onPowerEvent);

    return () => {
      window.removeEventListener('attendflow:api-connectivity', onApiConnectivity);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      offPower?.();
      clearRetryTimer();
    };
  }, [checkNow, clearRetryTimer, scheduleHealthProbe]);

  const value = useMemo(
    () => ({
      connectionStatus: status,
      lastConnectionError: lastError,
      recoveryVersion,
      reconnectNow: checkNow,
    }),
    [status, lastError, recoveryVersion, checkNow]
  );

  return <ConnectionContext.Provider value={value}>{children}</ConnectionContext.Provider>;
}

export function useConnection() {
  return useContext(ConnectionContext);
}
