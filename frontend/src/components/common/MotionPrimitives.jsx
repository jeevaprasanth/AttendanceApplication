import React from 'react';
import { motion } from 'framer-motion';
import clsx from 'clsx';

export const EASE_PREMIUM = [0.16, 1, 0.3, 1];

export function AmbientBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="ambient-orb-layer fixed inset-0 pointer-events-none overflow-hidden z-0 no-print"
    >
      {/* Top-right futuristic 3D cobalt-indigo gradient orb */}
      <div
        className="animate-orb-float-slow absolute -top-28 -right-24 w-[440px] h-[440px] rounded-full opacity-55 dark:opacity-25 blur-2xl"
        style={{
          background:
            'radial-gradient(circle at 35% 35%, rgba(37, 99, 235, 0.28) 0%, rgba(99, 102, 241, 0.18) 55%, transparent 75%)',
        }}
      />
      {/* Bottom-left soft cyber-cyan sphere */}
      <div
        className="animate-orb-float-reverse absolute -bottom-32 left-[14%] w-[390px] h-[390px] rounded-full opacity-50 dark:opacity-20 blur-2xl"
        style={{
          background:
            'radial-gradient(circle at 35% 35%, rgba(14, 165, 233, 0.26) 0%, rgba(56, 189, 248, 0.12) 55%, transparent 75%)',
        }}
      />
      {/* Mid-right subtle 3D geometric ring */}
      <div className="hidden xl:block absolute top-[38%] -right-24 w-64 h-64 rounded-full border-[18px] border-blue-400/15 dark:border-blue-400/10" />
    </div>
  );
}

export function PageTransition({ pageKey, children, className }) {
  return (
    <motion.div
      key={pageKey}
      initial={{ opacity: 0, y: 8 }}
      animate={{
        opacity: 1,
        y: 0,
        transition: { duration: 1.6, ease: EASE_PREMIUM },
      }}
      exit={{
        opacity: 0,
        y: -6,
        transition: { duration: 0.4, ease: EASE_PREMIUM },
      }}
      className={clsx('w-full min-w-0', className)}
    >
      {children}
    </motion.div>
  );
}

export function FloatingCard({
  children,
  className,
  delay = 0,
  lift = true,
  ...rest
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.26, delay, ease: EASE_PREMIUM }}
      className={clsx('app-card', lift && 'app-card-lift', className)}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

export function Icon3DBadge({ children, className }) {
  return (
    <div
      className={clsx(
        'icon-3d-badge flex items-center justify-center shrink-0',
        className
      )}
    >
      {children}
    </div>
  );
}
