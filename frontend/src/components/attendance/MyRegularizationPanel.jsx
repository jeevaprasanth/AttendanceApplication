import React, { useCallback, useEffect, useState } from 'react';
import { Send, Clock, CheckCircle2, XCircle, AlertCircle } from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { formatDurationFromTimes, formatHoursMinutes } from '../../utils/formatDuration.js';

function getTodayLocal() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

export default function MyRegularizationPanel({ onSubmitted }) {
  const { showToast } = useToast();
  const maxDate = getTodayLocal();

  const [regType, setRegType] = useState('Missed Punch');
  const [date, setDate] = useState(maxDate);
  const [origIn, setOrigIn] = useState(null);
  const [origOut, setOrigOut] = useState(null);
  const [punchIn, setPunchIn] = useState('');
  const [punchOut, setPunchOut] = useState('');
  const [remarks, setRemarks] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const res = await apiRequest('/regularizations/my');
      setHistory(res.regularizations || []);
    } catch {
      setHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  const lookupDate = useCallback(async (targetDate) => {
    if (!targetDate) return;
    setLookupBusy(true);
    try {
      const res = await apiRequest(
        `/regularizations/lookup-date?date=${encodeURIComponent(targetDate)}`
      );
      setOrigIn(res.punch_in_time || null);
      setOrigOut(res.punch_out_time || null);
      setPunchIn(res.punch_in_time || '');
      setPunchOut(res.punch_out_time || '');
    } catch {
      setOrigIn(null);
      setOrigOut(null);
      setPunchIn('');
      setPunchOut('');
    } finally {
      setLookupBusy(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
    lookupDate(maxDate);
  }, [loadHistory, lookupDate, maxDate]);

  const effectiveIn = origIn || punchIn;
  const effectiveOut = origOut || punchOut;
  const computedDuration = formatDurationFromTimes(effectiveIn, effectiveOut);
  const bothPresent = Boolean(origIn && origOut);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!date) {
      showToast('Please select an attendance date.', 'error');
      return;
    }
    if (date > maxDate) {
      showToast('Future dates are not allowed for regularization.', 'error');
      return;
    }
    if (bothPresent) {
      showToast('Both Punch In and Punch Out are already recorded for this date.', 'error');
      return;
    }
    if (!effectiveIn || !effectiveOut) {
      showToast('Please enter the missing Punch In / Punch Out time.', 'error');
      return;
    }
    if (!remarks.trim()) {
      showToast('Remarks are required explaining the missed punch.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest('/regularizations', {
        method: 'POST',
        body: {
          regularization_type: regType,
          attendance_date: date,
          requested_punch_in: effectiveIn,
          requested_punch_out: effectiveOut,
          remarks: remarks.trim(),
        },
      });
      showToast(res.message || 'Regularization request submitted.', 'success');
      setRemarks('');
      await loadHistory();
      onSubmitted?.();
    } catch (err) {
      showToast(err.message || 'Failed to submit regularization request.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Request Form */}
      <div className="saas-card p-5 sm:p-6">
        <div className="flex items-center gap-2.5 mb-4">
          <div className="w-9 h-9 rounded-[11px] bg-[#EFF6FF] dark:bg-[#1E3A8A]/35 text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center">
            <Clock className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]">
              Missed Punch Regularization Request
            </h2>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
              Select a past attendance date to request correction for any missing Punch In or Punch Out timestamp.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] dark:text-[#E2E8F0] mb-1.5">
                Regularization Type
              </label>
              <select
                value={regType}
                onChange={(e) => setRegType(e.target.value)}
                className="saas-input"
              >
                <option value="Missed Punch">Missed Punch</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0F172A] dark:text-[#E2E8F0] mb-1.5">
                Attendance Date *
              </label>
              <input
                type="date"
                max={maxDate}
                required
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  lookupDate(e.target.value);
                }}
                className="saas-input"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0F172A] dark:text-[#E2E8F0] mb-1.5">
                Punch In Time {origIn ? '(Recorded)' : '*'}
              </label>
              <input
                type="time"
                value={origIn || punchIn}
                readOnly={Boolean(origIn)}
                disabled={lookupBusy || Boolean(origIn)}
                onChange={(e) => setPunchIn(e.target.value)}
                className="saas-input disabled:opacity-75 disabled:cursor-not-allowed"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0F172A] dark:text-[#E2E8F0] mb-1.5">
                Punch Out Time {origOut ? '(Recorded)' : '*'}
              </label>
              <input
                type="time"
                value={origOut || punchOut}
                readOnly={Boolean(origOut)}
                disabled={lookupBusy || Boolean(origOut)}
                onChange={(e) => setPunchOut(e.target.value)}
                className="saas-input disabled:opacity-75 disabled:cursor-not-allowed"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 rounded-[12px] border border-[#DBEAFE] dark:border-[#304363] bg-[#EFF6FF]/70 dark:bg-[#111B30] px-4 py-3 text-xs">
            <span className="font-semibold text-[#1E3A8A] dark:text-[#93C5FD]">
              Total Working Hours:
            </span>
            <span className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] tabular-nums">
              {computedDuration}
            </span>
            {bothPresent && (
              <span className="inline-flex items-center gap-1 ml-auto text-emerald-700 dark:text-emerald-300 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Both punches already recorded for this date.
              </span>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0F172A] dark:text-[#E2E8F0] mb-1.5">
              Remarks *
            </label>
            <textarea
              rows={3}
              required
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Explain why you missed Punch In or Punch Out..."
              className="saas-input min-h-[84px] py-2"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting || lookupBusy || bothPresent}
              className="btn-primary text-xs px-5 py-2.5 inline-flex items-center gap-2 disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {submitting ? 'Submitting...' : 'Submit Request'}
            </button>
          </div>
        </form>
      </div>

      {/* Request History */}
      <div className="saas-card overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-[#24344F]">
          <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
            My Regularization History
          </h3>
        </div>
        {historyLoading ? (
          <div className="p-6 text-center text-xs text-[#64748B]">Loading requests...</div>
        ) : history.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#64748B]">
            No regularization requests submitted yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full saas-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th>Req. Punch In</th>
                  <th>Req. Punch Out</th>
                  <th className="text-center">Total Hours</th>
                  <th>Remarks</th>
                  <th>Status</th>
                  <th>Manager Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#24344F]">
                {history.map((r) => (
                  <tr key={r.id}>
                    <td className="font-semibold tabular-nums whitespace-nowrap">{r.attendance_date}</td>
                    <td className="text-xs whitespace-nowrap">{r.regularization_type}</td>
                    <td className="tabular-nums text-xs">{r.requested_punch_in?.slice(0, 5) || '—'}</td>
                    <td className="tabular-nums text-xs">{r.requested_punch_out?.slice(0, 5) || '—'}</td>
                    <td className="text-center tabular-nums font-semibold text-xs">
                      {formatHoursMinutes(r.total_working_hours)}
                    </td>
                    <td className="text-xs max-w-[200px] truncate" title={r.remarks}>
                      {r.remarks}
                    </td>
                    <td>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                          r.status === 'Approved'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                            : r.status === 'Rejected'
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                              : 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300'
                        }`}
                      >
                        {r.status === 'Approved' && <CheckCircle2 className="w-3 h-3" />}
                        {r.status === 'Rejected' && <XCircle className="w-3 h-3" />}
                        {r.status === 'Pending' && <AlertCircle className="w-3 h-3" />}
                        {r.status}
                      </span>
                    </td>
                    <td className="text-xs text-[#64748B] max-w-[180px] truncate" title={r.manager_remarks}>
                      {r.manager_remarks || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
