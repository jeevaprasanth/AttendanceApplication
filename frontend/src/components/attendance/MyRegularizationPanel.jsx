import React, { useCallback, useEffect, useState } from 'react';
import { Send, Clock, CheckCircle2, CalendarCheck2 } from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { formatDurationFromTimes, formatHoursMinutes } from '../../utils/formatDuration.js';
import StatusBadge from '../common/StatusBadge.jsx';
import PaginationBar from '../common/PaginationBar.jsx';
import EmptyState from '../common/EmptyState.jsx';

const PAGE_SIZE = 10;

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
  const [page, setPage] = useState(1);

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

  useEffect(() => {
    const maxPages = Math.max(1, Math.ceil(history.length / PAGE_SIZE));
    if (page > maxPages) setPage(maxPages);
  }, [history.length, page]);

  const effectiveIn = origIn || punchIn;
  const effectiveOut = origOut || punchOut;
  const computedDuration = formatDurationFromTimes(effectiveIn, effectiveOut);
  const bothPresent = Boolean(origIn && origOut);

  const totalPages = Math.max(1, Math.ceil(history.length / PAGE_SIZE));
  const pagedHistory = history.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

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
      setPage(1);
      await loadHistory();
      onSubmitted?.();
    } catch (err) {
      showToast(err.message || 'Failed to submit regularization request.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Section 1: Regularization Request Form Card */}
      <div className="app-card overflow-hidden min-w-0">
        <div className="px-4 py-3.5 sm:px-5 sm:py-4 border-b border-[#E2E8F0] flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-[10px] bg-blue-50 border border-blue-200/70 text-[#2563EB] flex items-center justify-center shrink-0">
            <Clock className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Missed Punch Regularization Request
            </h2>
           
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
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
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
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
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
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
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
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

          <div className="flex flex-wrap items-center gap-3 rounded-[12px] border border-blue-200/80 bg-blue-50/70 dark:border-[#304363] dark:bg-[#111B30] px-4 py-3 text-xs">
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
            <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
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

          <div className="flex justify-end pt-1">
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

      {/* Section 2: Regularization History Card (matching Monthly Summary) */}
      <div className="app-card overflow-hidden min-w-0">
        <div className="px-4 py-3.5 sm:px-5 sm:py-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-[10px] bg-blue-50 border border-blue-200/70 text-[#2563EB] flex items-center justify-center shrink-0">
              <CalendarCheck2 className="w-4 h-4" />
            </div>
            <span className="text-sm font-semibold text-[#0F172A]">
              My Regularization History
            </span>
            <span className="text-xs font-semibold text-[#64748B] bg-slate-100 px-2.5 py-0.5 rounded-full">
              {history.length}
            </span>
          </div>
        </div>

        {historyLoading ? (
          <div className="p-8 text-center text-xs text-[#64748B]">Loading requests...</div>
        ) : pagedHistory.length === 0 ? (
          <EmptyState
            plain
            compact
            message="No Records Found"
            subtext="No regularization requests submitted yet."
          />
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-label="My regularization history"
            className="table-scroll-region"
          >
            <table className="saas-table min-w-[820px]">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th>Requested Punch In</th>
                  <th>Requested Punch Out</th>
                  <th className="text-center">Total Hours</th>
                  <th>Remarks</th>
                  <th className="text-center">Status</th>
                  <th>Manager Remarks</th>
                </tr>
              </thead>
              <tbody>
                {pagedHistory.map((r) => (
                  <tr key={r.id}>
                    <td className="font-semibold text-[#0F172A] tabular-nums whitespace-nowrap">
                      {r.attendance_date}
                    </td>
                    <td className="text-xs text-[#0F172A] whitespace-nowrap">
                      {r.regularization_type}
                    </td>
                    <td className="tabular-nums text-xs text-[#64748B]">
                      {r.requested_punch_in?.slice(0, 5) || '—'}
                    </td>
                    <td className="tabular-nums text-xs text-[#64748B]">
                      {r.requested_punch_out?.slice(0, 5) || '—'}
                    </td>
                    <td className="text-center tabular-nums font-semibold text-xs text-[#0F172A]">
                      {formatHoursMinutes(r.total_working_hours)}
                    </td>
                    <td className="text-xs text-[#64748B] max-w-[200px] truncate" title={r.remarks}>
                      {r.remarks}
                    </td>
                    <td className="text-center">
                      <StatusBadge status={r.status} />
                    </td>
                    <td
                      className="text-xs text-[#64748B] max-w-[180px] truncate"
                      title={r.manager_remarks}
                    >
                      {r.manager_remarks || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <PaginationBar
          page={page}
          totalPages={totalPages}
          totalItems={history.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
        />
      </div>
    </div>
  );
}
