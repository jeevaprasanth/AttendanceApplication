import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Eye, EyeOff, Loader2, Lock, LogOut, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { EASE_PREMIUM } from './MotionPrimitives.jsx';

export default function SessionExpiredModal() {
  const { user, sessionExpired, reauthenticate, logout } = useAuth();
  const prefersReducedMotion = useReducedMotion();
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (typeof document === 'undefined' || !user || !sessionExpired) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!password || busy) return;
    setError('');
    setBusy(true);
    try {
      await reauthenticate(password);
      setPassword('');
    } catch (err) {
      setError(err.message || 'Unable to verify credentials. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <AnimatePresence>
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="session-expired-title"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: prefersReducedMotion ? 0 : 0.2, ease: EASE_PREMIUM }}
        className="fixed inset-0 z-[9990] flex items-center justify-center p-4 bg-slate-950/60 dark:bg-[#030814]/75 backdrop-blur-[8px]"
      >
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={prefersReducedMotion ? false : { opacity: 0, scale: 0.96 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.2, ease: EASE_PREMIUM }}
          className="w-full max-w-md rounded-[20px] bg-white/95 dark:bg-[#0F1A30]/95 backdrop-blur-2xl border border-[#DCE6FA] dark:border-[#304363] shadow-[0_30px_80px_-14px_rgba(37,99,235,0.28),0_12px_28px_-8px_rgba(15,23,42,0.22)] p-6 space-y-5"
        >
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/35 text-amber-600 dark:text-[#FBBF24] flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="session-expired-title"
                className="text-base font-bold text-[#111827] dark:text-[#F8FAFC]"
              >
                Session Expired
              </h2>
              <p className="text-xs text-[#64748B] dark:text-[#A8B6CC] mt-1 leading-relaxed">
                Your session expired. Sign in again to continue securely without losing your current work.
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="px-3.5 py-2.5 rounded-xl bg-[#F8FAFF] dark:bg-[#101C38] border border-[#E2E8F0] dark:border-[#2A3B59] text-xs">
              <div className="font-semibold text-[#111827] dark:text-[#F8FAFC] truncate">
                {user.employee_name || user.full_name}
              </div>
              <div className="text-[#64748B] dark:text-[#A8B6CC] mt-0.5">
                PS Number: <span className="font-semibold">{user.ps_number}</span>
              </div>
            </div>

            <div>
              <label
                htmlFor="reauth-password"
                className="block text-xs font-semibold text-[#334155] dark:text-[#CBD5E1] mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#64748B] dark:text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="reauth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoFocus
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="saas-input w-full h-10 pl-9 pr-10 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#64748B] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:text-white cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 text-xs font-medium text-rose-700 dark:text-[#FB7185]">
                {error}
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-1">
              <button
                type="button"
                onClick={logout}
                disabled={busy}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] dark:border-[#304363] text-xs font-semibold text-[#475569] dark:text-[#CBD5E1] hover:bg-slate-50 dark:hover:bg-[#1C2B45] transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>

              <button
                type="submit"
                disabled={busy || !password}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#4F6DF5] hover:bg-[#3B5EF3] disabled:opacity-55 text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer"
              >
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{busy ? 'Verifying...' : 'Sign In & Resume'}</span>
              </button>
            </div>
          </form>
        </motion.div>
      </motion.div>
    </AnimatePresence>,
    document.body
  );
}
