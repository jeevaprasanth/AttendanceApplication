import React, { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  AlertCircle,
  Briefcase,
  CheckCircle2,
  Clock3,
  Loader2,
  Lock,
  Sparkles,
} from 'lucide-react';
import { EASE_PREMIUM } from '../common/MotionPrimitives.jsx';

export function formatTime12Hour(timeStr) {
  if (!timeStr) return '—';
  const parts = String(timeStr).trim().split(':');
  if (parts.length < 2) return String(timeStr);
  const h24 = Number(parts[0]);
  const m = Number(parts[1]);
  const s = parts[2] !== undefined ? Number(parts[2]) : 0;
  if (!Number.isFinite(h24) || !Number.isFinite(m) || !Number.isFinite(s)) {
    return String(timeStr);
  }
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const pad = (n) => String(Math.floor(n)).padStart(2, '0');
  return `${pad(h12)}:${pad(m)}:${pad(s)} ${period}`;
}

function parseHmsParts(timeStr) {
  if (!timeStr) return null;
  const parts = String(timeStr).trim().split(':').map(Number);
  if (parts.length < 2) return null;
  const [h, m, s = 0] = parts;
  if (![h, m, s].every(Number.isFinite)) return null;
  return { h, m, s };
}

function parseLocalDateTimeMs(dateStr, timeStr) {
  if (!dateStr || !timeStr) return null;
  const dParts = String(dateStr).slice(0, 10).split('-').map(Number);
  const hms = parseHmsParts(timeStr);
  if (dParts.length !== 3 || !hms) return null;
  const [y, m, d] = dParts;
  if ([y, m, d].some((v) => !Number.isFinite(v))) return null;
  return new Date(y, m - 1, d, hms.h, hms.m, hms.s, 0).getTime();
}

function formatDurationHMS(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
}

const CLOCK_NUMBERS = Array.from({ length: 12 }, (_, idx) => {
  const num = idx === 0 ? 12 : idx;
  const angleRad = ((idx * 30 - 90) * Math.PI) / 180;
  const r = 73;
  return {
    num,
    x: Number((100 + r * Math.cos(angleRad)).toFixed(2)),
    y: Number((100 + r * Math.sin(angleRad)).toFixed(2)),
    isCardinal: num % 3 === 0,
  };
});

const CLOCK_TICKS = Array.from({ length: 60 }, (_, idx) => {
  const angle = idx * 6;
  const isHour = idx % 5 === 0;
  const isCardinal = idx % 15 === 0;
  return { angle, isHour, isCardinal };
});

function RealisticAnalogClock({
  variant, // 'in' | 'out'
  title,
  hours,
  minutes,
  seconds,
  frozen = false,
  buttonLabel,
  buttonDisabled = false,
  buttonBusy = false,
  showPulse = false,
  onButtonClick,
  timeLabel,
  recordedTimeText,
  statusText,
  extraLabel,
  extraValue,
}) {
  const shouldReduceMotion = useReducedMotion();
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, hovered: false });

  const isPunchIn = variant === 'in';
  const secondDeg = seconds * 6;
  const minuteDeg = minutes * 6 + seconds * 0.1;
  const hourDeg = (hours % 12) * 30 + minutes * 0.5 + seconds * (0.5 / 60);

  const glowClass = isPunchIn
    ? frozen
      ? 'from-[#10B981]/35 via-[#10B981]/15 to-[#2563EB]/20 opacity-100'
      : 'from-[#10B981]/25 via-[#2563EB]/15 to-transparent opacity-85'
    : frozen
    ? 'from-[#10B981]/30 via-[#F97316]/20 to-[#2563EB]/15 opacity-100'
    : buttonDisabled
    ? 'from-[#2563EB]/10 via-slate-400/10 to-transparent opacity-60'
    : 'from-[#F97316]/32 via-[#F97316]/18 to-[#2563EB]/20 opacity-95';

  const centerButtonClasses = isPunchIn
    ? buttonDisabled
      ? frozen
        ? 'bg-gradient-to-b from-[#10B981] to-[#047857] text-white border-emerald-200/90 shadow-[0_6px_16px_rgba(16,185,129,0.55),inset_0_2px_3px_rgba(255,255,255,0.45)] cursor-default'
        : 'bg-slate-400 text-slate-100 border-slate-300 cursor-not-allowed'
      : 'bg-gradient-to-b from-[#34D399] via-[#10B981] to-[#059669] text-white border-emerald-100/90 shadow-[0_10px_22px_-4px_rgba(16,185,129,0.75),0_2px_8px_rgba(5,150,105,0.5),inset_0_2px_4px_rgba(255,255,255,0.65)] hover:shadow-[0_14px_26px_-4px_rgba(16,185,129,0.88),inset_0_2px_4px_rgba(255,255,255,0.8)] cursor-pointer'
    : buttonDisabled
    ? frozen
      ? 'bg-gradient-to-b from-[#10B981] to-[#047857] text-white border-emerald-200/90 shadow-[0_6px_16px_rgba(16,185,129,0.55),inset_0_2px_3px_rgba(255,255,255,0.45)] cursor-default'
      : 'bg-gradient-to-b from-slate-300 to-slate-400 text-slate-600 border-slate-200/80 shadow-inner cursor-not-allowed opacity-85'
    : 'bg-gradient-to-b from-[#FB923C] via-[#F97316] to-[#DC2626] text-white border-orange-100/90 shadow-[0_10px_22px_-4px_rgba(249,115,22,0.72),0_2px_8px_rgba(220,38,38,0.45),inset_0_2px_4px_rgba(255,255,255,0.6)] hover:shadow-[0_14px_26px_-4px_rgba(249,115,22,0.85),inset_0_2px_4px_rgba(255,255,255,0.75)] cursor-pointer';

  const handleMouseMove = (e) => {
    if (shouldReduceMotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      rx: Number((-y * 7).toFixed(2)),
      ry: Number((x * 8).toFixed(2)),
      hovered: true,
    });
  };

  const resetTilt = () => setTilt({ rx: 0, ry: 0, hovered: false });

  const gradPrefix = `clock-${variant}`;

  return (
    <div className="flex flex-col items-center text-center">
      {/* Clock Header Badge */}
      <div className="mb-3 flex items-center justify-center gap-2">
        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider border backdrop-blur-md shadow-xs ${
            isPunchIn
              ? 'bg-emerald-50/90 text-[#059669] border-emerald-200/90 dark:bg-emerald-950/60 dark:text-[#34D399] dark:border-emerald-700/60'
              : 'bg-orange-50/90 text-[#EA580C] border-orange-200/90 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-700/60'
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              frozen
                ? 'bg-[#10B981]'
                : isPunchIn
                ? 'bg-[#10B981]'
                : buttonDisabled
                ? 'bg-slate-400'
                : 'bg-[#F97316]'
            }`}
          />
          {title}
        </span>

        {frozen && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200/90 dark:bg-[#1E2E4A] dark:text-slate-200 dark:border-[#354E78]">
            <Lock className="w-2.5 h-2.5" />
            Frozen
          </span>
        )}
      </div>

      {/* Interactive 3D Physical Wall Clock */}
      <div
        className="relative flex items-center justify-center"
        style={{ perspective: '1000px' }}
        onMouseMove={handleMouseMove}
        onMouseLeave={resetTilt}
      >
        {/* Ambient Halo */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute -inset-3 rounded-full bg-radial ${glowClass} blur-xl transition-opacity duration-500`}
        />

        {/* Success Pulse Ring */}
        {showPulse && !shouldReduceMotion && (
          <motion.div
            initial={{ scale: 0.92, opacity: 0.7 }}
            animate={{ scale: 1.18, opacity: 0 }}
            transition={{ duration: 0.95, ease: 'easeOut' }}
            className="pointer-events-none absolute inset-0 rounded-full border-4 border-[#10B981]"
          />
        )}

        <motion.div
          animate={
            shouldReduceMotion || frozen
              ? undefined
              : { y: tilt.hovered ? -3 : [0, -3, 0] }
          }
          transition={
            tilt.hovered
              ? { duration: 0.2 }
              : { duration: 5, repeat: Infinity, ease: 'easeInOut' }
          }
          style={{
            transform: shouldReduceMotion
              ? undefined
              : `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) translateZ(8px)`,
            transformStyle: 'preserve-3d',
            transition: tilt.hovered
              ? 'transform 120ms ease-out'
              : 'transform 380ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
          className="relative w-[216px] h-[216px] sm:w-[228px] sm:h-[228px] lg:w-[244px] lg:h-[244px] rounded-full select-none shadow-[0_22px_44px_-14px_rgba(15,23,42,0.42),0_8px_18px_-6px_rgba(37,99,235,0.22)]"
        >
          {/* SVG Realistic Metallic Wall Clock Face + Ticks + Numerals + Dynamic Hands */}
          <svg
            viewBox="0 0 200 200"
            role="img"
            aria-label={`${title} analog clock showing ${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`}
            className="w-full h-full rounded-full overflow-visible"
          >
            <defs>
              {/* Dark metallic 3D outer frame */}
              <linearGradient id={`${gradPrefix}-bezel`} x1="15%" y1="10%" x2="85%" y2="90%">
                <stop offset="0%" stopColor="#434954" />
                <stop offset="28%" stopColor="#1E222A" />
                <stop offset="70%" stopColor="#12151B" />
                <stop offset="100%" stopColor="#353B46" />
              </linearGradient>

              {/* Inner brushed silver chamfer ring */}
              <linearGradient id={`${gradPrefix}-inner-rim`} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#B8C0CC" />
                <stop offset="45%" stopColor="#F3F5F8" />
                <stop offset="100%" stopColor="#949CA9" />
              </linearGradient>

              {/* White/silver recessed clock dial */}
              <radialGradient id={`${gradPrefix}-dial`} cx="45%" cy="38%" r="65%">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="68%" stopColor="#F3F5F9" />
                <stop offset="92%" stopColor="#E1E6EE" />
                <stop offset="100%" stopColor="#CBD2DE" />
              </radialGradient>

              {/* Diagonal dome glass reflection */}
              <linearGradient id={`${gradPrefix}-glass`} x1="0%" y1="0%" x2="70%" y2="85%">
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.48" />
                <stop offset="45%" stopColor="#FFFFFF" stopOpacity="0.16" />
                <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
              </linearGradient>

              {/* Soft drop shadow for hands */}
              <filter id={`${gradPrefix}-hand-shadow`} x="-25%" y="-25%" width="150%" height="150%">
                <feDropShadow dx="0.8" dy="1.4" stdDeviation="1.1" floodColor="#0F172A" floodOpacity="0.32" />
              </filter>
            </defs>

            {/* Outer Metallic Frame */}
            <circle cx="100" cy="100" r="99" fill={`url(#${gradPrefix}-bezel)`} />
            <circle
              cx="100"
              cy="100"
              r="97"
              fill="none"
              stroke="rgba(255,255,255,0.16)"
              strokeWidth="0.9"
            />

            {/* Inner Silver Chamfer Bevel */}
            <circle cx="100" cy="100" r="89.5" fill={`url(#${gradPrefix}-inner-rim)`} />

            {/* White / Silver Dial Face */}
            <circle cx="100" cy="100" r="87" fill={`url(#${gradPrefix}-dial)`} />
            <circle
              cx="100"
              cy="100"
              r="86.5"
              fill="none"
              stroke="rgba(15,23,42,0.14)"
              strokeWidth="1.2"
            />

            {/* 60 Minute & 12 Hour Tick Marks */}
            {CLOCK_TICKS.map((t) => (
              <line
                key={t.angle}
                x1="100"
                y1={t.isCardinal ? '14.5' : t.isHour ? '15.2' : '16.5'}
                x2="100"
                y2={t.isCardinal ? '22.8' : t.isHour ? '22.2' : '21'}
                stroke={t.isCardinal ? '#0F172A' : t.isHour ? '#64748B' : '#334155'}
                strokeWidth={t.isCardinal ? '3.1' : t.isHour ? '2.5' : '1.05'}
                strokeLinecap="butt"
                transform={`rotate(${t.angle} 100 100)`}
              />
            ))}

            {/* Numbers 1 - 12 */}
            {CLOCK_NUMBERS.map((n) => (
              <text
                key={n.num}
                x={n.x}
                y={n.y}
                textAnchor="middle"
                dominantBaseline="central"
                fill={n.isCardinal ? '#1E293B' : '#475569'}
                fontSize={n.isCardinal ? '14.5' : '13'}
                fontWeight="700"
                fontFamily="Inter, Segoe UI, Arial, sans-serif"
                letterSpacing="-0.4"
              >
                {n.num}
              </text>
            ))}

            {/* Hour Hand */}
            <g transform={`rotate(${hourDeg} 100 100)`} filter={`url(#${gradPrefix}-hand-shadow)`}>
              <polygon points="97.2,115 98,52 100,45 102,52 102.8,115" fill="#111827" />
              <line x1="100" y1="100" x2="100" y2="50" stroke="rgba(255,255,255,0.22)" strokeWidth="0.6" />
            </g>

            {/* Minute Hand */}
            <g transform={`rotate(${minuteDeg} 100 100)`} filter={`url(#${gradPrefix}-hand-shadow)`}>
              <polygon points="97.9,117 98.7,30 100,22 101.3,30 102.1,117" fill="#1F2937" />
              <line x1="100" y1="100" x2="100" y2="27" stroke="rgba(255,255,255,0.28)" strokeWidth="0.55" />
            </g>

            {/* Second Hand */}
            <g transform={`rotate(${secondDeg} 100 100)`} filter={`url(#${gradPrefix}-hand-shadow)`}>
              <line
                x1="100"
                y1="119"
                x2="100"
                y2="20"
                stroke={isPunchIn ? '#059669' : '#EA580C'}
                strokeWidth="1.35"
                strokeLinecap="round"
              />
              <circle cx="100" cy="20" r="1.4" fill={isPunchIn ? '#059669' : '#EA580C'} />
            </g>

            {/* Subtle Glass Dome Sheen (behind center button so button stays crisp) */}
            <path
              d="M 18 92 A 83 83 0 0 1 174 56 Q 112 76 22 114 A 83 83 0 0 1 18 92 Z"
              fill={`url(#${gradPrefix}-glass)`}
              pointerEvents="none"
            />
          </svg>

          {/* Exact Center 3D Circular Button (IN / OUT) */}
          <motion.button
            type="button"
            disabled={buttonDisabled}
            onClick={onButtonClick}
            aria-label={
              isPunchIn
                ? frozen
                  ? 'Punch In Recorded'
                  : 'Punch In'
                : frozen
                ? 'Punch Out Recorded'
                : 'Punch Out'
            }
            whileHover={
              buttonDisabled || shouldReduceMotion
                ? undefined
                : { scale: 1.07, y: -1 }
            }
            whileTap={
              buttonDisabled || shouldReduceMotion
                ? undefined
                : { scale: 0.94, y: 1 }
            }
            className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[50px] h-[50px] sm:w-[54px] sm:h-[54px] rounded-full border-2 flex items-center justify-center font-extrabold text-xs tracking-wider transition-all z-20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ${centerButtonClasses}`}
          >
            {!buttonDisabled && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1 left-2.5 right-2.5 h-3 rounded-full bg-white/35 blur-[0.5px]"
              />
            )}
            {buttonBusy ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <span className="relative z-10 drop-shadow-xs">{buttonLabel}</span>
            )}
          </motion.button>
        </motion.div>
      </div>

      {/* Below-Clock Timestamp & Status Readout */}
      <div className="mt-3.5 w-full max-w-[260px] rounded-[14px] px-3.5 py-2.5 border border-[#E2E8F0]/90 dark:border-[#2C3F61] bg-white/85 dark:bg-[#132038]/85 backdrop-blur-md shadow-xs space-y-1.5">
        <div className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
          {timeLabel}
        </div>
        <div className="text-sm sm:text-base font-extrabold text-[#0F172A] dark:text-[#F8FAFC] tabular-nums">
          {recordedTimeText}
        </div>
        <div className="flex items-center justify-center gap-1.5 text-[11px] font-semibold">
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border ${
              frozen
                ? 'bg-emerald-50 text-[#059669] border-emerald-200 dark:bg-emerald-950/60 dark:text-[#34D399] dark:border-emerald-700/60'
                : buttonDisabled
                ? 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800/80 dark:text-slate-400 dark:border-slate-700'
                : isPunchIn
                ? 'bg-blue-50 text-[#2563EB] border-blue-200 dark:bg-blue-950/60 dark:text-[#93C5FD] dark:border-blue-700/60'
                : 'bg-orange-50 text-[#EA580C] border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-700/60'
            }`}
          >
            {statusText}
          </span>
        </div>

        {extraValue && (
          <div className="pt-1.5 mt-1 border-t border-[#E2E8F0]/80 dark:border-[#243656]">
            <div className="text-[9px] font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8] flex items-center justify-center gap-1">
              <Briefcase className="w-2.5 h-2.5 text-[#2563EB] dark:text-[#7C9AFF]" />
              <span>{extraLabel}</span>
            </div>
            <div
              title={extraValue}
              className="text-xs font-bold text-[#2563EB] dark:text-[#93C5FD] truncate mt-0.5"
            >
              {extraValue}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function DailyAttendanceControl3D({
  now,
  clockOffsetMs = 0,
  todayDate,
  todayAttendance,
  busyAction = null, // 'in' | 'out' | null
  feedback = { type: '', text: '' },
  justPunchedIn = false,
  justPunchedOut = false,
  onPunchIn,
  onOpenPunchOut,
}) {
  const shouldReduceMotion = useReducedMotion();

  const hasPunchedIn = Boolean(todayAttendance?.punch_in_time);
  const hasPunchedOut = Boolean(todayAttendance?.punch_out_time);
  const isBusy = Boolean(busyAction);

  const syncedNow = useMemo(
    () => new Date((now ? now.getTime() : Date.now()) + clockOffsetMs),
    [now, clockOffsetMs]
  );

  const liveHMS = useMemo(
    () => ({
      h: syncedNow.getHours(),
      m: syncedNow.getMinutes(),
      s: syncedNow.getSeconds(),
    }),
    [syncedNow]
  );

  const liveDateBanner = useMemo(() => {
    const h24 = syncedNow.getHours();
    const pad = (n) => String(n).padStart(2, '0');
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    const period = h24 >= 12 ? 'PM' : 'AM';
    const timeStr = `${pad(h12)}:${pad(syncedNow.getMinutes())}:${pad(syncedNow.getSeconds())} ${period}`;
    const dateStr = syncedNow.toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
    return `${dateStr} · ${timeStr}`;
  }, [syncedNow]);

  const punchInClockHMS = useMemo(() => {
    if (hasPunchedIn) {
      return parseHmsParts(todayAttendance?.punch_in_time) || liveHMS;
    }
    return liveHMS;
  }, [hasPunchedIn, todayAttendance?.punch_in_time, liveHMS]);

  const punchOutClockHMS = useMemo(() => {
    if (hasPunchedOut) {
      return parseHmsParts(todayAttendance?.punch_out_time) || liveHMS;
    }
    return liveHMS;
  }, [hasPunchedOut, todayAttendance?.punch_out_time, liveHMS]);

  const elapsedSeconds = useMemo(() => {
    if (!hasPunchedIn) return 0;
    const dateKey = todayAttendance?.attendance_date || todayDate;
    const startMs = parseLocalDateTimeMs(dateKey, todayAttendance?.punch_in_time);
    if (!startMs) {
      return Math.round(Number(todayAttendance?.total_working_hours || 0) * 3600);
    }
    if (hasPunchedOut) {
      const endMs = parseLocalDateTimeMs(dateKey, todayAttendance?.punch_out_time);
      if (endMs && endMs >= startMs) {
        return Math.round((endMs - startMs) / 1000);
      }
      return Math.round(Number(todayAttendance?.total_working_hours || 0) * 3600);
    }
    return Math.max(0, Math.floor((syncedNow.getTime() - startMs) / 1000));
  }, [
    hasPunchedIn,
    hasPunchedOut,
    todayAttendance?.attendance_date,
    todayAttendance?.punch_in_time,
    todayAttendance?.punch_out_time,
    todayAttendance?.total_working_hours,
    todayDate,
    syncedNow,
  ]);

  const elapsedFormatted = formatDurationHMS(elapsedSeconds);

  const statusMeta = useMemo(() => {
    if (busyAction === 'in') {
      return {
        label: 'Punching In...',
        dotClass: 'bg-[#2563EB]',
        pillClass:
          'bg-blue-50/90 text-[#2563EB] border-blue-200 dark:bg-blue-950/60 dark:text-[#93C5FD] dark:border-blue-700/60',
        loading: true,
        pulse: false,
      };
    }
    if (busyAction === 'out') {
      return {
        label: 'Saving Punch Out...',
        dotClass: 'bg-[#F97316]',
        pillClass:
          'bg-orange-50/90 text-[#EA580C] border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-700/60',
        loading: true,
        pulse: false,
      };
    }
    if (feedback?.type === 'error' && feedback?.text) {
      return {
        label: 'Action Required',
        dotClass: 'bg-rose-500',
        pillClass:
          'bg-rose-50/95 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-700/60',
        loading: false,
        pulse: false,
      };
    }
    if (hasPunchedOut) {
      return {
        label: 'Punch Out Completed',
        dotClass: 'bg-[#10B981]',
        pillClass:
          'bg-emerald-50/95 text-[#059669] border-emerald-200/90 dark:bg-emerald-950/60 dark:text-[#34D399] dark:border-emerald-700/60',
        loading: false,
        pulse: false,
        completed: true,
      };
    }
    if (hasPunchedIn) {
      return {
        label: 'Checked In · Working',
        dotClass: 'bg-[#10B981]',
        pillClass:
          'bg-emerald-50/95 text-[#059669] border-emerald-200/90 dark:bg-emerald-950/60 dark:text-[#34D399] dark:border-emerald-700/60',
        loading: false,
        pulse: true,
      };
    }
    return {
      label: 'Not Punched In',
      dotClass: 'bg-slate-400',
      pillClass:
        'bg-slate-100/90 text-slate-600 border-slate-200 dark:bg-slate-800/80 dark:text-slate-300 dark:border-slate-700',
      loading: false,
      pulse: false,
    };
  }, [busyAction, feedback, hasPunchedIn, hasPunchedOut]);

  const punchOutProjectDisplay = useMemo(() => {
    if (!hasPunchedOut) return '';
    const code = todayAttendance?.project_code;
    const name = todayAttendance?.project_name;
    if (code && name) return `${code} — ${name}`;
    return name || code || '';
  }, [hasPunchedOut, todayAttendance?.project_code, todayAttendance?.project_name]);

  return (
    <section
      data-search-section="punch-control"
      aria-label="Daily Attendance Control"
      className="relative rounded-[22px] p-5 sm:p-6 min-w-0 overflow-hidden border border-white/85 dark:border-[#304363]/85 bg-white/80 dark:bg-[#162238]/90 backdrop-blur-xl shadow-[0_18px_46px_-14px_rgba(37,99,235,0.16),0_6px_18px_-4px_rgba(15,23,42,0.06),inset_0_1px_0_rgba(255,255,255,0.88)] dark:shadow-[0_20px_50px_-14px_rgba(2,6,23,0.7),inset_0_1px_0_rgba(148,163,184,0.12)]"
    >
      {/* Subtle Blue & Purple Ambient Lighting Orbs */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-20 -right-14 w-64 h-64 rounded-full bg-gradient-to-br from-[#14b8a6]/18 via-teal-400/10 to-transparent blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -left-12 w-64 h-64 rounded-full bg-gradient-to-tr from-[#10B981]/12 via-[#2563EB]/10 to-transparent blur-3xl"
      />

      {/* Top Header */}
      <div className="relative z-10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[#E2E8F0]/80 dark:border-[#2A3B59]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-[12px] bg-gradient-to-br from-[#38bdf8] to-[#1d4ed8] text-white flex items-center justify-center shadow-[0_8px_18px_-4px_rgba(37,99,235,0.55)] shrink-0">
            <Clock3 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-[#0F172A] dark:text-[#F8FAFC] leading-tight truncate">
              Daily Attendance Control
            </h2>
            <p className="text-xs text-[#64748B] dark:text-[#A8B6CC] mt-0.5 truncate tabular-nums">
              {liveDateBanner}
            </p>
          </div>
        </div>

        {/* Interactive Floating Status Badge */}
        <motion.div
          key={statusMeta.label}
          initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.94, y: -2 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.22, ease: EASE_PREMIUM }}
          role="status"
          aria-live="polite"
          className={`self-start sm:self-auto inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold border backdrop-blur-md shadow-xs shrink-0 ${statusMeta.pillClass}`}
        >
          {statusMeta.loading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          ) : statusMeta.completed ? (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <span className="relative flex h-2 w-2 shrink-0">
              {statusMeta.pulse && !shouldReduceMotion && (
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#10B981] opacity-75" />
              )}
              <span className={`relative inline-flex rounded-full h-2 w-2 ${statusMeta.dotClass}`} />
            </span>
          )}
          <span>{statusMeta.label}</span>
        </motion.div>
      </div>

      {/* Dual Realistic 3D Analog Clocks Stage */}
      <div className="relative z-10 py-5 sm:py-6 grid grid-cols-1 md:grid-cols-2 gap-8 md:gap-6 lg:gap-10 items-start justify-items-center">
        {/* LEFT CLOCK: PUNCH IN */}
        <RealisticAnalogClock
          variant="in"
          title="Punch In"
          hours={punchInClockHMS.h}
          minutes={punchInClockHMS.m}
          seconds={punchInClockHMS.s}
          frozen={hasPunchedIn}
          buttonLabel="IN"
          buttonDisabled={isBusy || hasPunchedIn}
          buttonBusy={busyAction === 'in'}
          showPulse={justPunchedIn}
          onButtonClick={onPunchIn}
          timeLabel="Punch In Time"
          recordedTimeText={
            hasPunchedIn ? formatTime12Hour(todayAttendance?.punch_in_time) : 'Ready to Check In'
          }
          statusText={hasPunchedIn ? 'Checked In' : 'Live Local Time'}
        />

        {/* RIGHT CLOCK: PUNCH OUT */}
        <RealisticAnalogClock
          variant="out"
          title="Punch Out"
          hours={punchOutClockHMS.h}
          minutes={punchOutClockHMS.m}
          seconds={punchOutClockHMS.s}
          frozen={false}
          buttonLabel="OUT"
          buttonDisabled={isBusy || !hasPunchedIn}
          buttonBusy={busyAction === 'out'}
          showPulse={justPunchedOut}
          onButtonClick={onOpenPunchOut}
          timeLabel="Punch Out Time"
          recordedTimeText={
            hasPunchedOut
              ? formatTime12Hour(todayAttendance?.punch_out_time)
              : hasPunchedIn
              ? 'Pending Selection'
              : '—'
          }
          statusText={
            hasPunchedOut
              ? 'Recorded — Click OUT to Update'
              : hasPunchedIn
              ? 'Ready to Punch Out'
              : 'Punch In Required First'
          }
          extraLabel="Project Worked On"
          extraValue={punchOutProjectDisplay}
        />
      </div>

      {/* Feedback Banner */}
      {feedback?.text && (
        <motion.div
          initial={shouldReduceMotion ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`relative z-10 mb-4 px-4 py-2.5 rounded-[12px] text-xs sm:text-sm flex items-center justify-center gap-2 border backdrop-blur-sm text-center ${
            feedback.type === 'success'
              ? 'bg-emerald-50/90 border-emerald-200 text-emerald-800 dark:bg-emerald-950/50 dark:border-emerald-700/60 dark:text-emerald-200'
              : 'bg-rose-50/95 border-rose-200 text-rose-700 dark:bg-rose-950/55 dark:border-rose-700/60 dark:text-rose-200'
          }`}
        >
          {feedback.type === 'success' ? (
            <motion.span
              initial={shouldReduceMotion ? false : { scale: 0.6 }}
              animate={{ scale: 1 }}
              transition={{ type: 'spring', stiffness: 420, damping: 18 }}
              className="shrink-0"
            >
              <CheckCircle2 className="w-4 h-4 text-[#10B981]" />
            </motion.span>
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span className="font-semibold">{feedback.text}</span>
        </motion.div>
      )}

      {/* Bottom Compact Glass Bar: LIVE WORKING HOURS (No 3rd large circle) */}
      <div className="relative z-10 rounded-[16px] px-4 py-3 border border-blue-200/75 dark:border-[#344C75] bg-gradient-to-r from-[#F5F8FF]/90 via-white/90 to-[#EEF2FF]/90 dark:from-[#1B2B4B]/90 dark:via-[#172540]/90 dark:to-[#1E2A52]/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-none flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-[10px] bg-[#2563EB]/10 dark:bg-[#5B7CFA]/20 text-[#2563EB] dark:text-[#93C5FD] flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
              Live Working Hours
            </div>
            <div className="text-xs text-[#475569] dark:text-[#A8B6CC]">
              {hasPunchedOut
                ? 'Shift duration finalized from server timestamps'
                : hasPunchedIn
                ? 'Tracking elapsed duration from Punch In time'
                : 'Timer starts automatically after Punch In'}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3">
          <div className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#0F172A] dark:text-[#F8FAFC] tabular-nums">
            {elapsedFormatted}
          </div>
          <span
            className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
              hasPunchedOut
                ? 'bg-emerald-50 text-[#059669] border-emerald-200 dark:bg-emerald-950/60 dark:text-[#34D399] dark:border-emerald-700/60'
                : hasPunchedIn
                ? 'bg-blue-50 text-[#2563EB] border-blue-200 dark:bg-blue-950/60 dark:text-[#93C5FD] dark:border-blue-700/60'
                : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800/80 dark:text-slate-300 dark:border-slate-700'
            }`}
          >
            {hasPunchedOut ? 'Finalized' : hasPunchedIn ? 'Counting Live' : 'Idle'}
          </span>
        </div>
      </div>
    </section>
  );
}
