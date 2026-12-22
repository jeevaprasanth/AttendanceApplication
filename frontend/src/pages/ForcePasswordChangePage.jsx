import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { ShieldAlert, Lock, CheckCircle2, LogOut, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useConfirm } from '../context/ConfirmContext.jsx';
import { AmbientBackdrop, EASE_PREMIUM } from '../components/common/MotionPrimitives.jsx';

export default function ForcePasswordChangePage() {
  const { user, changePassword, logout } = useAuth();
  const { confirm } = useConfirm();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPwd, setShowPwd] = useState({ current: false, next: false, confirm: false });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    setBusy(true);
    try {
      await changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative min-h-screen flex items-center justify-center p-4 sm:p-6 app-canvas overflow-x-clip">
      <AmbientBackdrop />
      <motion.div
        initial={{ opacity: 0, y: 14, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.28, ease: EASE_PREMIUM }}
        className="relative z-10 w-full max-w-[460px] app-card overflow-hidden"
      >
        <div className="px-6 py-5 bg-gradient-to-r from-[#1E40AF] via-[#2563EB] to-[#4F6DF5] dark:from-[#2446B8] dark:via-[#2E54CE] dark:to-[#365FE0] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 icon-3d-badge bg-white/15 border border-white/25 flex items-center justify-center">
              <ShieldAlert className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <p className="text-sm font-bold tracking-tight">AttendFlow Security</p>
              <p className="text-[11px] text-blue-100">Mandatory Credential Update</p>
            </div>
          </div>
          <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-white/15 text-white border border-white/20">
            PS {user?.ps_number}
          </span>
        </div>

        <div className="p-6 sm:p-7 space-y-5">
          <div>
            <h1 className="text-xl font-bold text-[#0F172A]">Set New Password</h1>
            <p className="text-xs text-[#64748B] mt-1 leading-relaxed">
              Welcome <span className="font-semibold text-[#0F172A]">{user?.employee_name}</span>. Please replace your initial password before accessing the workspace.
            </p>
          </div>

          <div className="rounded-[10px] bg-amber-50 border border-amber-200/80 px-3.5 py-2.5 text-xs text-amber-800">
            Minimum 8 characters required. Choose a strong password you have not used previously.
          </div>

          {error && (
            <div className="p-3.5 rounded-[10px] bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
              {error}
            </div>
          )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">Current Password</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type={showPwd.current ? 'text' : 'password'}
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter current password"
                className="saas-input pl-10 pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPwd((p) => ({ ...p, current: !p.current }))}
                aria-label="Toggle current password visibility"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                {showPwd.current ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">New Password (min 8 chars)</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type={showPwd.next ? 'text' : 'password'}
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Enter new password"
                className="saas-input pl-10 pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPwd((p) => ({ ...p, next: !p.next }))}
                aria-label="Toggle new password visibility"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                {showPwd.next ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">Confirm New Password</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type={showPwd.confirm ? 'text' : 'password'}
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="saas-input pl-10 pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPwd((p) => ({ ...p, confirm: !p.confirm }))}
                aria-label="Toggle confirm password visibility"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                {showPwd.confirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={async () => {
                const ok = await confirm({
                  title: 'Confirm Action',
                  message: 'Are you sure you want to sign out?',
                  confirmText: 'Confirm',
                  cancelText: 'Cancel',
                  variant: 'warning',
                  icon: 'logout',
                });
                if (ok) logout();
              }}
              className="btn-secondary w-full sm:w-auto text-xs"
            >
              <LogOut className="w-4 h-4" /> Sign Out
            </button>
            <button
              type="submit"
              disabled={busy}
              className="btn-primary flex-1 text-sm"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{busy ? 'Updating...' : 'Update & Continue'}</span>
            </button>
          </div>
          </form>
        </div>
      </motion.div>
    </div>
  );
}
