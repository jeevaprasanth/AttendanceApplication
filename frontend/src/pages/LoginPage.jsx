import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Lock, BadgeCheck, Eye, EyeOff, Loader2, ShieldAlert, Info, Sun, Moon, Server, Wifi, WifiOff, RefreshCw, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { getApiBase, setRuntimeApiBase, testServerConnection } from '../utils/api.js';
import { EASE_PREMIUM } from '../components/common/MotionPrimitives.jsx';

const REMEMBER_PS_KEY = 'attendflow-remembered-ps';

export default function LoginPage() {
  const { login } = useAuth();
  const { showWelcomeToast } = useToast();
  const { scheme, toggleScheme } = useTheme();
  const isDark = scheme === 'dark';

  const savedPs = localStorage.getItem(REMEMBER_PS_KEY) || '';
  const [psNumber, setPsNumber] = useState(savedPs);
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(Boolean(savedPs));
  const [showPassword, setShowPassword] = useState(false);
  const [showForgotNote, setShowForgotNote] = useState(false);
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [serverUrlInput, setServerUrlInput] = useState(() => getApiBase());
  const [serverTestState, setServerTestState] = useState({
    checking: false,
    status: 'idle',
    message: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const isDesktopApp = Boolean(typeof window !== 'undefined' && window.electronAPI?.isDesktop);

  useEffect(() => {
    if (!isDesktopApp) return undefined;
    let active = true;
    setServerTestState({ checking: true, status: 'checking', message: 'Checking central server...' });
    testServerConnection(getApiBase()).then((result) => {
      if (!active) return;
      setServerTestState({
        checking: false,
        status: result.ok ? 'connected' : 'disconnected',
        message: result.message,
      });
    });
    return () => {
      active = false;
    };
  }, [isDesktopApp]);

  const handleTestServerUrl = async (targetUrl = serverUrlInput) => {
    setError('');
    setServerTestState({ checking: true, status: 'checking', message: 'Testing server connection...' });
    const result = await testServerConnection(targetUrl);
    setServerTestState({
      checking: false,
      status: result.ok ? 'connected' : 'disconnected',
      message: result.message,
    });
    return result;
  };

  const handleSaveServerUrl = async () => {
    setError('');
    try {
      const updated = await setRuntimeApiBase(serverUrlInput);
      setServerUrlInput(updated);
      await handleTestServerUrl(updated);
    } catch (err) {
      setServerTestState({
        checking: false,
        status: 'disconnected',
        message: err.message,
      });
    }
  };

  const handleResetServerUrl = async () => {
    setError('');
    const reset = await setRuntimeApiBase(null);
    setServerUrlInput(reset);
    await handleTestServerUrl(reset);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmedPsNumber = psNumber.trim();

    if (!trimmedPsNumber && !password) {
      setError('PS Number and Password are required.');
      return;
    }
    if (!trimmedPsNumber) {
      setError('PS Number is required.');
      return;
    }
    if (!password) {
      setError('Password is required.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      const authenticatedUser = await login({
        psNumber: trimmedPsNumber,
        password,
      });
      if (rememberMe) {
        localStorage.setItem(REMEMBER_PS_KEY, trimmedPsNumber);
      } else {
        localStorage.removeItem(REMEMBER_PS_KEY);
      }
      showWelcomeToast(authenticatedUser.full_name || authenticatedUser.employee_name);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative min-h-[100dvh] md:h-screen flex items-center justify-center p-4 sm:p-6 md:p-10 bg-[#f3f6fd] dark:bg-[#070d1a] overflow-x-clip overflow-y-auto transition-colors duration-250">
      {/* Subtle Top-Right Theme Switcher Synced with ThemeContext */}
      <button
        type="button"
        onClick={toggleScheme}
        title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
        aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
        className="fixed top-4 right-4 z-30 w-10 h-10 rounded-[12px] border border-[#DBE6FC] dark:border-[#304363] bg-white/85 dark:bg-[#162238]/90 backdrop-blur-md flex items-center justify-center text-[#475569] dark:text-[#CBD5E1] hover:text-[#2563EB] dark:hover:text-[#7C9AFF] shadow-sm transition-all duration-200 hover:scale-105 active:scale-95 cursor-pointer"
      >
        {isDark ? <Sun className="w-4 h-4 text-[#FBBF24]" /> : <Moon className="w-4 h-4" />}
      </button>

      {/* =====================================================================
          OUTER 50/50 SPLIT BACKGROUND (Light Reference + Dark Mode System)
         ===================================================================== */}
      <div aria-hidden="true" className="hidden md:flex fixed inset-0 pointer-events-none">
        <div className="w-1/2 h-full bg-gradient-to-br from-[#1d4ed8] via-[#1e3a8a] to-[#0b1b45] dark:from-[#0b1b45] dark:via-[#081536] dark:to-[#050d24]" />
        <div className="w-1/2 h-full bg-gradient-to-br from-[#f8fbff] to-[#e8f0ff] dark:from-[#070d1a] dark:to-[#0c1730] relative overflow-hidden">
          {/* Top-right pastel/accent circle */}
          <div className="hidden md:block animate-orb-float-slow absolute -top-24 -right-20 w-72 h-72 rounded-full bg-[#93c5fd]/75 dark:bg-[#1e3a8a]/50" />
          {/* Bottom-right outlined ring */}
          <div className="hidden md:block animate-orb-float-reverse absolute -bottom-24 -right-12 w-64 h-64 rounded-full border-[22px] border-[#7dd3fc]/70 dark:border-[#1e3a8a]/70" />
          {/* Bottom-right dot grid */}
          <div
            className="hidden md:grid grid-cols-6 gap-2 absolute bottom-4 right-5 opacity-90 dark:opacity-35"
            aria-hidden="true"
          >
            {[...Array(24)].map((_, i) => (
              <span key={i} className="w-1.5 h-1.5 rounded-full bg-white dark:bg-[#7C9AFF]" />
            ))}
          </div>
        </div>
      </div>

      {/* =====================================================================
          CENTERED 50/50 SPLIT LOGIN CONTAINER (3D Elevated Surface)
         ===================================================================== */}
      <motion.div
        initial={{ opacity: 0, y: 16, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.32, ease: EASE_PREMIUM }}
        className="relative z-10 w-full max-w-[1040px] md:min-h-[min(560px,88dvh)] lg:min-h-[min(600px,86dvh)] rounded-[20px] overflow-hidden shadow-[0_32px_75px_-14px_rgba(30,64,175,0.28),0_12px_30px_-8px_rgba(79,109,245,0.16)] dark:shadow-[0_20px_60px_rgba(0,0,0,0.30)] border border-white/40 dark:border-[#2A3B59] grid grid-cols-1 md:grid-cols-2"
      >
        {/* -----------------------------------------------------------------
            LEFT PANEL (50%): Blue Hero Gradient + Geometric Shapes & Copy
           ----------------------------------------------------------------- */}
        <section className="login-hero-panel relative overflow-hidden bg-gradient-to-br from-[#38bdf8] via-[#2563eb] to-[#1e3a8a] dark:from-[#0b1b45] dark:via-[#1e3a8a] dark:to-[#1d4ed8] text-white px-6 pt-20 pb-24 sm:px-10 md:py-14 md:px-12 lg:px-14 flex flex-col justify-center">
          {/* Top-left half-circle + 7x4 dot grid */}
          <div
            aria-hidden="true"
            className="absolute -top-6 left-6 w-14 h-14 rounded-full bg-white dark:bg-sky-200/20 pointer-events-none"
          />
          <div
            aria-hidden="true"
            className="grid grid-cols-7 gap-2 absolute top-11 left-6 opacity-80 dark:opacity-45 pointer-events-none"
          >
            {[...Array(28)].map((_, i) => (
              <span key={i} className="w-1 h-1 rounded-full bg-white dark:bg-sky-200" />
            ))}
          </div>

          {/* Top floating translucent capsule shapes */}
          <div
            aria-hidden="true"
            className="absolute -top-4 left-[28%] w-7 h-20 rounded-b-full bg-white/15 dark:bg-sky-300/10 pointer-events-none"
          />
          <div
            aria-hidden="true"
            className="absolute -top-2 left-[33%] w-8 h-16 rounded-b-full border border-white/55 dark:border-sky-200/25 pointer-events-none"
          />
          <div
            aria-hidden="true"
            className="absolute -top-4 left-[39%] w-7 h-28 rounded-b-full bg-gradient-to-b from-white/5 to-white/25 dark:from-sky-300/5 dark:to-sky-300/15 pointer-events-none"
          />

          {/* Top-right dot inside thin circle + tiny cyan orb */}
          <div
            aria-hidden="true"
            className="absolute top-8 right-[38%] w-8 h-8 rounded-full border border-white/65 dark:border-sky-200/35 flex items-center justify-center pointer-events-none"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-white dark:bg-sky-200/80" />
          </div>
          <div
            aria-hidden="true"
            className="absolute top-7 right-[32%] w-2.5 h-2.5 rounded-full pointer-events-none"
            style={{ background: 'radial-gradient(circle at 30% 30%, #FFFFFF, #38BDF8)' }}
          />

          {/* Main Left Panel Copy */}
          <div className="relative z-10 max-w-sm">
            <h1 className="text-[28px] sm:text-[34px] lg:text-[40px] font-bold leading-[1.15] tracking-tight text-white">
              Let&apos;s make every day
              <span className="block">Meaningful together.</span>
            </h1>
            <p className="text-sm sm:text-[15px] text-white/85 dark:text-blue-100/80 mt-3.5 sm:mt-4 leading-relaxed font-normal">
              Making meaningful experiences together.
            </p>
          </div>

          {/* Bottom-left cyan 3D sphere + 4x4 dot grid */}
          <div
            aria-hidden="true"
            className="hidden sm:block animate-sphere-float absolute bottom-20 left-10 w-7 h-7 rounded-full shadow-lg pointer-events-none dark:opacity-85"
            style={{
              background: 'radial-gradient(circle at 30% 30%, #A5F3FC 0%, #38BDF8 55%, #0284C7 100%)',
            }}
          />
          <div
            aria-hidden="true"
            className="grid grid-cols-4 gap-2.5 absolute bottom-5 left-6 sm:bottom-6 sm:left-8 opacity-85 dark:opacity-45 pointer-events-none"
          >
            {[...Array(16)].map((_, i) => (
              <span key={i} className="w-1 h-1 rounded-full bg-white dark:bg-sky-200" />
            ))}
          </div>

          {/* Bottom-center cross mark */}
          <div
            aria-hidden="true"
            className="absolute bottom-6 left-[36%] sm:bottom-7 text-white dark:text-sky-200/75 font-bold text-xl leading-none select-none pointer-events-none"
          >
            ×
          </div>

          {/* Bottom-right concentric circular arcs + glowing cyan dome & orb */}
          <div
            aria-hidden="true"
            className="absolute -bottom-24 right-4 w-48 h-48 rounded-full border-[5px] border-white/95 dark:border-sky-200/35 pointer-events-none scale-75 sm:scale-100 origin-bottom-right"
          />
          <div
            aria-hidden="true"
            className="absolute -bottom-16 right-12 w-32 h-32 rounded-full border border-white/60 dark:border-sky-200/25 pointer-events-none scale-75 sm:scale-100 origin-bottom-right"
          />
          <div
            aria-hidden="true"
            className="absolute -bottom-10 right-[68px] w-24 h-24 rounded-full pointer-events-none scale-75 sm:scale-100 origin-bottom-right dark:opacity-75"
            style={{
              background: 'radial-gradient(circle at 35% 30%, #A5F3FC 0%, #38BDF8 58%, #0284C7 100%)',
            }}
          />
          <div
            aria-hidden="true"
            className="hidden sm:block animate-sphere-float absolute bottom-14 right-14 w-7 h-7 rounded-full shadow-md pointer-events-none dark:opacity-85"
            style={{
              background: 'radial-gradient(circle at 30% 30%, #E0F2FE 0%, #38BDF8 65%, #0369A1 100%)',
              animationDelay: '1.2s',
            }}
          />
        </section>

        {/* -----------------------------------------------------------------
            RIGHT PANEL (50%): Theme-Aware Login Card Surface
           ----------------------------------------------------------------- */}
        <section className="bg-gradient-to-br from-white/95 to-[#F5F8FF] dark:from-[#162238] dark:to-[#162238] dark:border-l dark:border-[#2A3B59] backdrop-blur-md px-5 py-8 sm:px-10 sm:py-10 md:px-10 lg:px-14 flex items-center justify-center transition-colors duration-250">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.08, ease: EASE_PREMIUM }}
            className="w-full max-w-[340px] mx-auto"
          >
            {/* Logo Badge + Brand Wordmark */}
            <div className="flex flex-col items-center text-center mb-6">
              <div className="login-logo-badge w-14 h-14 icon-3d-badge bg-white dark:bg-[#1C2B45] border border-blue-100/80 dark:border-[#304363] flex items-center justify-center mb-2.5">
                <svg
                  viewBox="0 0 32 32"
                  className="w-8 h-8"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M16 5C10.477 5 6 9.477 6 15C6 20.523 10.477 25 16 25C18.9 25 21.5 23.77 23.33 21.8"
                    stroke={isDark ? '#93C5FD' : '#2563EB'}
                    strokeWidth="4.2"
                    strokeLinecap="round"
                  />
                  <path
                    d="M24 9V24"
                    stroke={isDark ? '#93C5FD' : '#2563EB'}
                    strokeWidth="4.2"
                    strokeLinecap="round"
                  />
                  <path d="M19.5 25H26V18.5L19.5 25Z" fill="#38BDF8" />
                </svg>
              </div>
              <div className="text-lg font-bold tracking-tight text-[#2563eb] dark:text-[#93c5fd]">
                AttendFlow
              </div>
              <p className="text-[15px] font-medium text-[#334155] dark:text-[#F8FAFC] mt-1">
                Hello ! Welcome back
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 p-3 mb-4 rounded-[10px] bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/35 text-xs font-medium text-rose-700 dark:text-[#FB7185]"
              >
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {showForgotNote && (
              <div className="flex items-start gap-2 p-3 mb-4 rounded-[10px] bg-blue-50 dark:bg-[#1C2B45] border border-blue-200 dark:border-[#304363] text-xs text-[#1E3A8A] dark:text-[#CBD5E1]">
                <Info className="w-4 h-4 text-[#5575F7] dark:text-[#7C9AFF] shrink-0 mt-0.5" />
                <span>Contact your System Administrator to reset your password.</span>
              </div>
            )}

            {/* Login Form */}
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div>
                <label
                  htmlFor="login-ps-number"
                  className="block text-xs font-medium text-[#475569] dark:text-[#CBD5E1] mb-1.5"
                >
                  PS Number
                </label>
                <div className="relative">
                  <BadgeCheck className="w-4 h-4 text-[#5B7CFA] dark:text-[#7C9AFF] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-ps-number"
                    name="psNumber"
                    type="text"
                    required
                    value={psNumber}
                    onChange={(e) => setPsNumber(e.target.value)}
                    placeholder="Enter PS Number"
                    className="login-input-field w-full h-11 pl-10 pr-3.5 bg-white/95 dark:bg-[#1C2B45] border border-[#DBE6FC] dark:border-[#304363] rounded-[10px] text-sm text-[#111827] dark:text-[#F8FAFC] placeholder:text-slate-400 dark:placeholder:text-[#94A3B8] shadow-xs focus:outline-none focus:bg-white dark:focus:bg-[#1C2B45] focus:border-[#4F6DF5] dark:focus:border-[#5B7CFA] focus:ring-4 focus:ring-[#4F6DF5]/15 dark:focus:ring-0 transition-all duration-200"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-medium text-[#475569] dark:text-[#CBD5E1] mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#5B7CFA] dark:text-[#7C9AFF] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="login-input-field w-full h-11 pl-10 pr-10 bg-white/95 dark:bg-[#1C2B45] border border-[#DBE6FC] dark:border-[#304363] rounded-[10px] text-sm text-[#111827] dark:text-[#F8FAFC] placeholder:text-slate-400 dark:placeholder:text-[#94A3B8] shadow-xs focus:outline-none focus:bg-white dark:focus:bg-[#1C2B45] focus:border-[#4F6DF5] dark:focus:border-[#5B7CFA] focus:ring-4 focus:ring-[#4F6DF5]/15 dark:focus:ring-0 transition-all duration-200"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded text-slate-400 dark:text-[#94A3B8] hover:text-[#334155] dark:hover:text-[#F8FAFC] transition-colors cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Options Row */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs">
                <label className="inline-flex items-center gap-2 text-[#64748B] dark:text-[#94A3B8] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-3.5 h-3.5 rounded border-slate-300 dark:border-[#304363] accent-[#4F6DF5] dark:accent-[#5B7CFA] cursor-pointer"
                  />
                  <span>Remember Me</span>
                </label>

                <button
                  type="button"
                  onClick={() => setShowForgotNote((prev) => !prev)}
                  className="font-medium text-[#5575F7] dark:text-[#7C9AFF] hover:underline cursor-pointer"
                >
                  Forgot Password?
                </button>
              </div>

              {/* Login Button */}
              <div className="pt-2">
                <motion.button
                  type="submit"
                  disabled={busy}
                  whileHover={busy ? undefined : { scale: 1.02, y: -1 }}
                  whileTap={busy ? undefined : { scale: 0.98 }}
                  transition={{ duration: 0.16, ease: EASE_PREMIUM }}
                  className="w-full h-11 rounded-[12px] bg-gradient-to-r from-[#38bdf8] via-[#2563eb] to-[#1d4ed8] hover:from-[#2563eb] hover:to-[#1e40af] text-white text-sm font-semibold shadow-[0_10px_24px_-6px_rgba(37,99,235,0.48)] transition-shadow duration-200 inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-65 disabled:cursor-not-allowed"
                >
                  {busy ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Signing In...</span>
                    </>
                  ) : (
                    <span>Sign In</span>
                  )}
                </motion.button>
              </div>
            </form>

            {isDesktopApp && (
              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-[#243452]">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setShowServerConfig((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] hover:text-[#4F6DF5] dark:hover:text-[#7C9AFF] cursor-pointer min-w-0"
                  >
                    <Server className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">Server Connection ({getApiBase()})</span>
                  </button>

                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                      serverTestState.status === 'connected'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-[#34D399] dark:border-emerald-800/60'
                        : serverTestState.status === 'checking'
                          ? 'bg-slate-100 text-slate-600 border border-slate-200 dark:bg-[#1C2B45] dark:text-[#A8B6CC] dark:border-[#304363]'
                          : 'bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/50 dark:text-[#FB7185] dark:border-rose-800/60'
                    }`}
                  >
                    {serverTestState.checking ? (
                      <RefreshCw className="w-2.5 h-2.5 animate-spin" />
                    ) : serverTestState.status === 'connected' ? (
                      <Wifi className="w-2.5 h-2.5" />
                    ) : (
                      <WifiOff className="w-2.5 h-2.5" />
                    )}
                    {serverTestState.checking
                      ? 'Checking'
                      : serverTestState.status === 'connected'
                        ? 'Connected'
                        : 'Disconnected'}
                  </span>
                </div>

                {showServerConfig && (
                  <div className="mt-2.5 p-3 rounded-[10px] bg-slate-50 dark:bg-[#1C2B45] border border-slate-200 dark:border-[#304363] space-y-2.5">
                    <label
                      htmlFor="desktop-server-url"
                      className="block text-[11px] font-semibold text-[#475569] dark:text-[#CBD5E1]"
                    >
                      Central Backend Server URL
                    </label>
                    <input
                      id="desktop-server-url"
                      type="url"
                      value={serverUrlInput}
                      onChange={(e) => setServerUrlInput(e.target.value)}
                      placeholder="http://192.168.188.44:4050/api"
                      className="w-full h-9 px-2.5 bg-white dark:bg-[#101C38] border border-slate-200 dark:border-[#304363] rounded-[8px] text-xs text-[#111827] dark:text-[#F8FAFC] focus:outline-none focus:border-[#4F6DF5] dark:focus:border-[#5B7CFA]"
                    />
                    {serverTestState.message && (
                      <div
                        className={`flex items-start gap-1.5 px-2.5 py-2 rounded-[8px] text-[11px] font-medium border ${
                          serverTestState.status === 'connected'
                            ? 'bg-emerald-50/90 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-[#34D399] dark:border-emerald-800/50'
                            : serverTestState.status === 'checking'
                              ? 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-[#101C38] dark:text-[#A8B6CC] dark:border-[#304363]'
                              : 'bg-rose-50/90 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-[#FB7185] dark:border-rose-800/50'
                        }`}
                      >
                        {serverTestState.status === 'connected' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        ) : serverTestState.checking ? (
                          <Loader2 className="w-3.5 h-3.5 shrink-0 mt-0.5 animate-spin" />
                        ) : (
                          <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        )}
                        <span className="leading-snug break-words">{serverTestState.message}</span>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={serverTestState.checking}
                        onClick={() => handleTestServerUrl()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] border border-slate-300 dark:border-[#3A4F75] bg-white dark:bg-[#101C38] hover:bg-slate-100 dark:hover:bg-[#243452] text-[11px] font-semibold text-[#1E293B] dark:text-[#F8FAFC] cursor-pointer disabled:opacity-60"
                      >
                        {serverTestState.checking ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3 h-3" />
                        )}
                        Test Connection
                      </button>
                      <button
                        type="button"
                        disabled={serverTestState.checking}
                        onClick={handleSaveServerUrl}
                        className="px-3 py-1.5 rounded-[8px] bg-[#4F6DF5] hover:bg-[#3B5EF3] text-white text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        disabled={serverTestState.checking}
                        onClick={handleResetServerUrl}
                        className="px-2.5 py-1.5 rounded-[8px] border border-slate-200 dark:border-[#304363] text-[11px] font-medium text-[#475569] dark:text-[#CBD5E1] hover:bg-slate-100 dark:hover:bg-[#243452] cursor-pointer disabled:opacity-60"
                      >
                        Reset
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </motion.div>
        </section>
      </motion.div>
    </div>
  );
}
