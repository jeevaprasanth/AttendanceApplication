import React, { useEffect, useState } from 'react';

export default function AnimatedCounter({ value, duration = 650, suffix = '', decimals = 0 }) {
  const target = Number(value) || 0;
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    let rafId;
    const start = performance.now();
    const initial = 0;

    const tick = (now) => {
      const elapsed = now - start;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const raw = initial + (target - initial) * eased;
      const current = decimals > 0 ? Number(raw.toFixed(decimals)) : Math.round(raw);
      setDisplay(current);
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target, duration, decimals]);

  const formatted = decimals > 0
    ? display.toFixed(decimals)
    : display.toLocaleString();

  return (
    <span>
      {formatted}
      {suffix}
    </span>
  );
}
