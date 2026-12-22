import React from 'react';
import { CalendarCheck } from 'lucide-react';

export default function GlobalPageLoader({ fadingOut = false, label = 'Loading AttendFlow Enterprise Workforce Suite' }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      className={`fixed inset-0 z-[9998] flex flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-[#071330] via-[#12306e] to-[#1d4ed8] dark:from-[#040916] dark:via-[#091534] dark:to-[#1e3a8a] transition-opacity duration-300 ease-out ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Decorative soft 3D spheres */}
      <div
        aria-hidden="true"
        className="animate-orb-float-slow absolute -top-24 -right-20 w-72 h-72 rounded-full bg-white/10 blur-xl pointer-events-none"
      />
      <div
        aria-hidden="true"
        className="animate-orb-float-reverse absolute -bottom-24 -left-16 w-64 h-64 rounded-full border-[18px] border-white/15 pointer-events-none"
      />
      {/* Subtle architectural grid & ambient glow */}
      <div
        className="absolute inset-0 opacity-[0.07] animate-grid-drift pointer-events-none"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(255,255,255,0.4) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.4) 1px, transparent 1px)',
          backgroundSize: '32px 32px',
        }}
      />

      <div
        className="absolute w-[min(340px,85vw)] h-[min(340px,85vw)] rounded-full blur-3xl animate-glow-pulse pointer-events-none"
        style={{
          background:
            'radial-gradient(circle, rgba(56, 189, 248, 0.42) 0%, rgba(37, 99, 235, 0.16) 55%, transparent 75%)',
        }}
      />

      {/* Center Logo & Brand Mark */}
      <div className="relative z-10 flex flex-col items-center text-center px-6 max-w-full">
        <div className="relative animate-splash-logo">
          <div className="absolute -inset-3 rounded-3xl bg-sky-300/30 blur-xl animate-glow-pulse" />
          <div className="relative w-20 h-20 rounded-2xl bg-white text-[#1d4ed8] flex items-center justify-center shadow-[0_20px_50px_-8px_rgba(15,23,42,0.45)] ring-1 ring-white/70 shrink-0">
            <CalendarCheck className="w-10 h-10" strokeWidth={2.1} />
          </div>
        </div>

        <div className="mt-6 animate-splash-text">
          <h1 className="text-3xl sm:text-[34px] font-bold tracking-tight text-white leading-tight">
            AttendFlow
          </h1>
          <p className="text-sm font-medium tracking-wide text-sky-100/90 mt-1.5">
            Enterprise Workforce Suite
          </p>
        </div>

        {/* Minimalist progress bar */}
        <div className="mt-8 w-44 max-w-[70vw] h-1 rounded-full bg-white/15 overflow-hidden animate-splash-text">
          <div className="h-full w-full bg-gradient-to-r from-white via-[#7dd3fc] to-[#38bdf8] origin-left animate-splash-bar" />
        </div>
      </div>
    </div>
  );
}
