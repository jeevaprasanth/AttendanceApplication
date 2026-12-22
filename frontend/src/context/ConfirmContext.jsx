import React, { createContext, useCallback, useContext, useId, useRef, useState } from 'react';
import { AlertTriangle, LogOut, X } from 'lucide-react';
import CenteredModal from '../components/common/CenteredModal.jsx';

const ConfirmContext = createContext(null);

export function ConfirmProvider({ children }) {
  const [request, setRequest] = useState(null);
  const resolverRef = useRef(null);
  const titleId = useId();

  const resolveRequest = useCallback((accepted) => {
    const resolver = resolverRef.current;
    resolverRef.current = null;
    setRequest(null);
    if (resolver) resolver(accepted);
  }, []);

  const confirm = useCallback(
    ({
      title = 'Confirm Action',
      message = 'Are you sure you want to proceed?',
      confirmText = 'Confirm',
      cancelText = 'Cancel',
      variant = 'danger',
      icon = 'warning',
    } = {}) => {
      return new Promise((resolve) => {
        if (resolverRef.current) {
          resolverRef.current(false);
        }
        resolverRef.current = resolve;
        setRequest({ title, message, confirmText, cancelText, variant, icon });
      });
    },
    []
  );

  const isDanger = request?.variant === 'danger';
  const Icon = request?.icon === 'logout' ? LogOut : AlertTriangle;

  return (
    <ConfirmContext.Provider value={{ confirm }}>
      {children}

      <CenteredModal
        open={Boolean(request)}
        onClose={() => resolveRequest(false)}
        closeOnBackdrop
        showHeader={false}
        title={request?.title || 'Confirm Action'}
        titleId={titleId}
        maxWidthClass="max-w-[440px]"
      >
        {request && (
          <div className="p-5 sm:p-6 space-y-5">
            <div className="flex items-start gap-3.5">
              <div
                className={`w-11 h-11 rounded-[13px] border flex items-center justify-center shrink-0 shadow-xs ${
                  isDanger
                    ? 'bg-gradient-to-br from-rose-50 to-rose-100/80 border-rose-200 text-[#EF4444] dark:from-rose-950/60 dark:to-rose-900/40 dark:border-rose-700/60'
                    : 'bg-gradient-to-br from-amber-50 to-amber-100/80 border-amber-200 text-[#F59E0B] dark:from-amber-950/60 dark:to-amber-900/40 dark:border-amber-700/60'
                }`}
              >
                <Icon className="w-5 h-5" />
              </div>

              <div className="min-w-0 flex-1">
                <h2 id={titleId} className="text-base sm:text-[17px] font-bold text-[#0F172A]">
                  {request.title}
                </h2>
                <p className="text-sm text-[#64748B] mt-1.5 leading-relaxed">
                  {request.message}
                </p>
              </div>

              <button
                type="button"
                onClick={() => resolveRequest(false)}
                aria-label="Close confirmation dialog"
                className="btn-icon -mr-1 -mt-1 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-4 border-t border-[#E2E8F0]">
              <button
                type="button"
                onClick={() => resolveRequest(false)}
                className="btn-secondary w-full sm:w-auto text-xs"
              >
                {request.cancelText}
              </button>
              <button
                type="button"
                onClick={() => resolveRequest(true)}
                className={`w-full sm:w-auto min-h-[40px] px-4 py-2 rounded-[12px] text-xs font-semibold text-white transition-all cursor-pointer inline-flex items-center justify-center gap-2 ${
                  isDanger
                    ? 'bg-gradient-to-r from-[#EF4444] to-[#DC2626] hover:from-[#DC2626] hover:to-[#B91C1C] shadow-[0_8px_18px_-4px_rgba(239,68,68,0.45)] active:scale-[0.98]'
                    : 'btn-primary text-xs'
                }`}
              >
                {request.confirmText}
              </button>
            </div>
          </div>
        )}
      </CenteredModal>
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  return useContext(ConfirmContext);
}
