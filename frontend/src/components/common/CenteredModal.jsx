import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { EASE_PREMIUM } from './MotionPrimitives.jsx';

export default function CenteredModal({
  open,
  title,
  subtitle,
  icon = null,
  titleId,
  onClose,
  disableClose = false,
  closeOnBackdrop = false,
  showHeader = true,
  maxWidthClass = 'max-w-[540px]',
  children,
}) {
  const panelRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const disableCloseRef = useRef(disableClose);
  const pressedBackdropRef = useRef(false);

  onCloseRef.current = onClose;
  disableCloseRef.current = disableClose;

  useEffect(() => {
    if (!open) return;

    const prevFocused = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusPanel = () => {
      const panel = panelRef.current;
      if (!panel) return;
      if (panel.contains(document.activeElement) && document.activeElement !== panel) {
        return;
      }

      const initialTarget =
        panel.querySelector('[autofocus]') ||
        panel.querySelector(
          'input:not([disabled]):not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), textarea:not([disabled]), select:not([disabled])'
        ) ||
        panel.querySelector('button:not([disabled]):not([data-modal-close="true"])') ||
        panel.querySelector('button:not([disabled])');

      if (initialTarget && typeof initialTarget.focus === 'function') {
        initialTarget.focus();
      } else {
        panel.focus();
      }
    };
    const rafId = requestAnimationFrame(focusPanel);

    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !disableCloseRef.current) {
        e.preventDefault();
        onCloseRef.current?.();
        return;
      }
      if (e.key === 'Tab' && panelRef.current) {
        const focusables = panelRef.current.querySelectorAll(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !panelRef.current.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !panelRef.current.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
      if (prevFocused && typeof prevFocused.focus === 'function') {
        prevFocused.focus();
      }
    };
  }, [open]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: EASE_PREMIUM }}
          onMouseDown={(e) => {
            pressedBackdropRef.current = e.target === e.currentTarget;
          }}
          onClick={(e) => {
            const clickedBackdrop = pressedBackdropRef.current && e.target === e.currentTarget;
            pressedBackdropRef.current = false;
            e.stopPropagation();
            if (clickedBackdrop && closeOnBackdrop && !disableClose) {
              onClose?.();
            }
          }}
          className="fixed inset-0 w-full h-full z-[10050] flex items-center justify-center p-4 bg-slate-950/55 dark:bg-[#030814]/75 backdrop-blur-[8px] overflow-y-auto box-border"
        >
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.22, ease: EASE_PREMIUM }}
            onClick={(e) => e.stopPropagation()}
            className={`w-full ${maxWidthClass} max-h-[90dvh] flex flex-col rounded-[20px] overflow-hidden bg-white/95 dark:bg-[#0F1A30]/95 backdrop-blur-2xl border border-[#DCE6FA] dark:border-[#304363] shadow-[0_30px_80px_-14px_rgba(37,99,235,0.26),0_12px_28px_-8px_rgba(15,23,42,0.16),inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-[0_30px_80px_-12px_rgba(2,6,23,0.82),0_0_0_1px_rgba(91,124,250,0.16)] my-auto`}
          >
            {showHeader && (
              <div className="sticky top-0 z-10 px-5 py-4 border-b border-[#E2E8F0]/90 dark:border-[#2A3B59] bg-gradient-to-r from-[#F5F8FF]/95 via-white/95 to-[#EEF4FF]/95 dark:from-[#152442]/95 dark:via-[#0F1A30]/95 dark:to-[#13213D]/95 backdrop-blur-xl flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  {icon
                    ? React.isValidElement(icon)
                      ? icon
                      : typeof icon === 'function' || (typeof icon === 'object' && icon !== null && 'render' in icon)
                        ? (
                          <div className="w-9 h-9 rounded-[11px] bg-gradient-to-br from-[#EFF6FF] to-[#DBEAFE] dark:from-[#1E335C] dark:to-[#172647] border border-blue-200/80 dark:border-[#385385] flex items-center justify-center shadow-[0_4px_12px_-3px_rgba(37,99,235,0.22),inset_0_1px_0_rgba(255,255,255,0.85)] shrink-0">
                            {React.createElement(icon, { className: 'w-4 h-4 text-[#2563EB] dark:text-[#7C9AFF]' })}
                          </div>
                        )
                        : null
                    : null}
                  <div className="min-w-0">
                    <h2 id={titleId} className="text-base sm:text-[17px] font-bold text-[#0F172A] dark:text-[#F8FAFC] truncate tracking-tight">
                      {title}
                    </h2>
                    {subtitle && (
                      <p className="text-xs text-[#64748B] dark:text-[#A8B6CC] mt-0.5 truncate">{subtitle}</p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  data-modal-close="true"
                  onClick={onClose}
                  disabled={disableClose}
                  aria-label="Close popup"
                  className="w-8 h-8 rounded-[10px] border border-[#E2E8F0] dark:border-[#304363] bg-white/80 dark:bg-[#182848]/80 text-[#64748B] dark:text-[#A8B6CC] hover:text-[#2563EB] dark:hover:text-[#F8FAFC] hover:bg-blue-50 dark:hover:bg-[#223556] hover:border-blue-200 flex items-center justify-center transition-all cursor-pointer shrink-0 disabled:opacity-50"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            <div className="overflow-y-auto overscroll-contain flex-1">
              {children}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
