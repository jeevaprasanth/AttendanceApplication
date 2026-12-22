import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [welcomePopup, setWelcomePopup] = useState(null);
  const welcomeTimerRef = useRef(null);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback((message, type = 'success') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const dismissWelcomeToast = useCallback(() => {
    if (welcomeTimerRef.current) {
      clearTimeout(welcomeTimerRef.current);
      welcomeTimerRef.current = null;
    }
    setWelcomePopup(null);
  }, []);

  const showWelcomeToast = useCallback((name) => {
    if (welcomeTimerRef.current) {
      clearTimeout(welcomeTimerRef.current);
    }
    setWelcomePopup({
      id: Date.now(),
      name: name || 'User',
    });
    welcomeTimerRef.current = setTimeout(() => {
      setWelcomePopup(null);
      welcomeTimerRef.current = null;
    }, 4000);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast, showWelcomeToast, dismissWelcomeToast }}>
      {children}

      {/* Top-Right Login Welcome Popup */}
      {welcomePopup && (
        <div
          aria-live="polite"
          className="fixed top-4 left-4 right-4 sm:left-auto sm:top-5 sm:right-5 z-50 sm:w-full sm:max-w-[360px] pointer-events-none"
        >
          <div
            key={welcomePopup.id}
            role="status"
            className="pointer-events-auto animate-welcome-in bg-white/95 dark:bg-[#162238] backdrop-blur-md border border-emerald-200/80 dark:border-emerald-500/35 rounded-2xl shadow-[0_18px_40px_-10px_rgba(15,23,42,0.18)] dark:shadow-[0_18px_40px_-10px_rgba(0,0,0,0.55)] p-4 flex items-start gap-3.5"
          >
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200/80 text-[#10B981] flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>

            <div className="min-w-0 flex-1 pt-0.5">
              <div className="text-sm font-bold text-[#0F172A] leading-snug break-words">
                Welcome Back, {welcomePopup.name}
              </div>
              <p className="text-xs font-medium text-[#64748B] mt-0.5">
                Glad to see you again.
              </p>
            </div>

            <button
              type="button"
              onClick={dismissWelcomeToast}
              aria-label="Close welcome notification"
              className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Floating Enterprise Toast Stack */}
      <div
        aria-live="polite"
        className="fixed bottom-4 left-4 right-4 sm:left-auto sm:bottom-5 sm:right-5 z-50 flex flex-col gap-2.5 sm:max-w-sm sm:w-full pointer-events-none"
      >
        {toasts.map((t) => {
          const isError = t.type === 'error';
          const isInfo = t.type === 'info';
          const Icon = isError ? AlertCircle : isInfo ? Info : CheckCircle2;
          const styles = isError
            ? 'bg-white dark:bg-[#162238] border-rose-200 dark:border-rose-500/35 text-rose-800 dark:text-[#FB7185]'
            : isInfo
            ? 'bg-white dark:bg-[#162238] border-blue-200 dark:border-[#304363] text-slate-800 dark:text-[#F8FAFC]'
            : 'bg-white dark:bg-[#162238] border-emerald-200 dark:border-emerald-500/35 text-slate-800 dark:text-[#F8FAFC]';
          const iconColor = isError ? 'text-rose-500' : isInfo ? 'text-[#2563EB]' : 'text-[#10B981]';

          return (
            <div
              key={t.id}
              className={`pointer-events-auto animate-toast-in flex items-center gap-3 px-4 py-3 rounded-xl border shadow-lg ${styles}`}
            >
              <Icon className={`w-4.5 h-4.5 shrink-0 ${iconColor}`} />
              <span className="text-xs font-semibold flex-1 leading-snug">{t.message}</span>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                aria-label="Dismiss notification"
                className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
