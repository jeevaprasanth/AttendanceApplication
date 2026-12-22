import React, { useEffect, useState } from 'react';
import { Clock, AlertTriangle } from 'lucide-react';
import CenteredModal from './CenteredModal.jsx';

export default function PunchReasonModal({ open, mode, busy, onCancel, onSubmit }) {
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (open) setReason('');
  }, [open, mode]);

  if (!open) return null;

  const isLate = mode === 'late';
  const title = isLate ? 'Late Punch In Reason' : 'Early Punch Out Reason';
  const message = isLate
    ? 'You are punching in after 09:00 AM. Please enter the reason.'
    : 'You are punching out before 05:50 PM. Please enter the reason.';
  const placeholder = isLate
    ? 'Enter your reason for late arrival (e.g., traffic delay, medical appointment)...'
    : 'Enter your reason for early exit (e.g., personal emergency, scheduled appointment)...';

  const trimmed = reason.trim();
  const canSubmit = trimmed.length > 0 && !busy;

  const handleFormSubmit = (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    onSubmit(trimmed);
  };

  const iconNode = (
    <div
      className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
        isLate
          ? 'bg-amber-50 border-amber-200 text-amber-600'
          : 'bg-orange-50 border-orange-200 text-orange-600'
      }`}
    >
      {isLate ? <Clock className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
    </div>
  );

  return (
    <CenteredModal
      open={open}
      title={title}
      icon={iconNode}
      titleId="punch-reason-title"
      onClose={onCancel}
      disableClose={busy}
      closeOnBackdrop={false}
      maxWidthClass="max-w-[540px]"
    >
      <form onSubmit={handleFormSubmit} className="p-5 space-y-4">
        <div
          className={`p-3.5 rounded-xl border text-xs leading-relaxed font-medium ${
            isLate
              ? 'bg-amber-50/90 border-amber-200 text-amber-800'
              : 'bg-orange-50/90 border-orange-200 text-orange-800'
          }`}
        >
          {message}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="punch-reason-textarea"
            className="block text-xs font-semibold text-[#0F172A]"
          >
            Reason <span className="text-rose-600">*</span>
          </label>
          <textarea
            id="punch-reason-textarea"
            rows={4}
            required
            autoFocus
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={placeholder}
            className="saas-input w-full min-h-[110px] resize-y text-sm py-2.5"
          />
          {trimmed.length === 0 && (
            <p className="text-[11px] text-[#64748B]">
              A valid reason is required before {isLate ? 'Punch In' : 'Punch Out'} can be submitted.
            </p>
          )}
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="btn-secondary text-xs px-4 py-2 justify-center"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!canSubmit}
            className="btn-primary text-xs px-5 py-2 justify-center disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {busy ? 'Submitting...' : 'Submit'}
          </button>
        </div>
      </form>
    </CenteredModal>
  );
}
