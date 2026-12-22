import { useEffect, useRef } from 'react';

export function useSearchDeepLink(navContext, onApply) {
  const lastNonceRef = useRef(null);

  useEffect(() => {
    if (!navContext || !navContext.nonce) return;
    if (lastNonceRef.current === navContext.nonce) return;
    lastNonceRef.current = navContext.nonce;

    onApply?.(navContext);

    const targetSelector = navContext.highlightKey
      ? `[data-search-row="${navContext.highlightKey}"], [data-search-section="${navContext.highlightKey}"]`
      : navContext.sectionId
      ? `[data-search-section="${navContext.sectionId}"]`
      : null;

    if (!targetSelector) return;

    let attempts = 0;
    let timer = null;
    let clearTimer = null;

    const tryHighlight = () => {
      const el = document.querySelector(targetSelector);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.classList.remove('search-highlight-ring');
        // force reflow so repeated deep-links retrigger animation cleanly
        void el.offsetWidth;
        el.classList.add('search-highlight-ring');
        clearTimer = setTimeout(() => {
          el.classList.remove('search-highlight-ring');
        }, 2300);
        return;
      }

      attempts += 1;
      if (attempts < 14) {
        timer = setTimeout(tryHighlight, 120);
      }
    };

    timer = setTimeout(tryHighlight, 80);

    return () => {
      if (timer) clearTimeout(timer);
      if (clearTimer) clearTimeout(clearTimer);
    };
  }, [navContext?.nonce]);
}
