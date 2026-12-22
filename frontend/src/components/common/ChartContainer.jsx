import React, { useEffect, useRef, useState } from 'react';

export default function ChartContainer({ className = 'h-64', children }) {
  const containerRef = useRef(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const nextWidth = Math.floor(rect.width);
      const nextHeight = Math.floor(rect.height);
      setSize((prev) =>
        prev.width === nextWidth && prev.height === nextHeight
          ? prev
          : { width: nextWidth, height: nextHeight }
      );
    };

    updateSize();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateSize);
      ro.observe(el);
      return () => ro.disconnect();
    }

    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  const child = React.Children.only(children);

  return (
    <div ref={containerRef} className={`w-full min-w-0 min-h-[1px] ${className}`}>
      {size.width > 0 && size.height > 0
        ? React.cloneElement(child, {
            width: size.width,
            height: size.height,
          })
        : null}
    </div>
  );
}
