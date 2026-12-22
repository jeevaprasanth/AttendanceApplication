import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  FileDown,
  FileSpreadsheet,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { downloadContractorExcel, exportContractorSheetPdf } from '../../utils/exportUtils.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import ContractorSheetPreview from './ContractorSheetPreview.jsx';

function getDefaultCycleRange() {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const d = now.getDate();

  let startY = y;
  let startM = m;
  let endY = y;
  let endM = m;
  if (d >= 16) {
    endM = m + 1;
    if (endM > 12) {
      endM = 1;
      endY += 1;
    }
  } else {
    startM = m - 1;
    if (startM < 1) {
      startM = 12;
      startY -= 1;
    }
  }
  return {
    from: `${startY}-${String(startM).padStart(2, '0')}-16`,
    to: `${endY}-${String(endM).padStart(2, '0')}-15`,
  };
}

export default function UserContractorReportsView({ embedded = false }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const defaultRange = useMemo(() => getDefaultCycleRange(), []);

  const [fromDate, setFromDate] = useState(defaultRange.from);
  const [toDate, setToDate] = useState(defaultRange.to);

  const [sheet, setSheet] = useState(null);
  const [appliedParams, setAppliedParams] = useState(null);
  const [loading, setLoading] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [filterError, setFilterError] = useState('');

  const fetchSheet = async ({ from, to }) => {
    if (!user?.id) return;
    setLoading(true);
    setFilterError('');
    try {
      const qs = new URLSearchParams({
        fromDate: from,
        toDate: to,
      });
      const data = await apiRequest(`/reports/contractor-sheet?${qs.toString()}`);
      setSheet(data);
      setAppliedParams({ userId: String(user.id), fromDate: from, toDate: to });
    } catch (err) {
      setSheet(null);
      setAppliedParams(null);
      const msg = err.message || 'Failed to load your attendance report.';
      setFilterError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleFromDateChange = (val) => {
    setFromDate(val);
    setFilterError('');
    setSheet(null);
    setAppliedParams(null);
  };

  const handleToDateChange = (val) => {
    setToDate(val);
    setFilterError('');
    setSheet(null);
    setAppliedParams(null);
  };

  const handleGenerate = async (e) => {
    e?.preventDefault();
    if (loading) return;

    if (!fromDate || !toDate) {
      setFilterError('Please select both From Date and To Date.');
      return;
    }
    if (fromDate > toDate) {
      setFilterError('From Date cannot be later than To Date.');
      return;
    }

    await fetchSheet({ from: fromDate, to: toDate });
  };

  const handleReset = () => {
    setFromDate(defaultRange.from);
    setToDate(defaultRange.to);
    setFilterError('');
    setSheet(null);
    setAppliedParams(null);
  };

  const handleDownloadExcel = async () => {
    if (!sheet || !appliedParams || exportingExcel) return;
    setExportingExcel(true);
    try {
      await downloadContractorExcel({
        userId: appliedParams.userId,
        fromDate: appliedParams.fromDate,
        toDate: appliedParams.toDate,
        employeeName: sheet.header?.employeeName,
      });
      showToast('Attendance Excel workbook downloaded.', 'success');
    } catch (err) {
      showToast(err.message || 'Excel export failed.', 'error');
    } finally {
      setExportingExcel(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!sheet || exportingPdf) return;
    setExportingPdf(true);
    try {
      await exportContractorSheetPdf(sheet);
      showToast('Attendance PDF downloaded.', 'success');
    } catch (err) {
      showToast(err.message || 'PDF export failed.', 'error');
    } finally {
      setExportingPdf(false);
    }
  };

  const reportReady = Boolean(sheet && appliedParams && !loading);

  return (
    <div className="space-y-4">
      {/* Compact Attendance Period Section */}
      <form onSubmit={handleGenerate} className="app-card px-3.5 py-2.5 sm:px-4 sm:py-3 space-y-2">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#A8B6CC]">
          <Calendar className="w-3.5 h-3.5 text-[#2563EB]" />
          <span>Attendance Period</span>
        </div>

        <div className="flex flex-wrap xl:flex-nowrap items-end justify-between gap-3">
          {/* Left Group: Date Fields */}
          <div className="flex flex-wrap sm:flex-nowrap items-end gap-2.5 shrink-0">
            <div className="w-[calc(50%-5px)] sm:w-[148px] shrink-0">
              <label className="block text-[11px] font-semibold text-[#64748B] dark:text-[#A8B6CC] mb-1">
                From Date
              </label>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => handleFromDateChange(e.target.value)}
                className="saas-input h-9 text-xs py-1 px-2.5"
              />
            </div>

            <div className="w-[calc(50%-5px)] sm:w-[148px] shrink-0">
              <label className="block text-[11px] font-semibold text-[#64748B] dark:text-[#A8B6CC] mb-1">
                To Date
              </label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => handleToDateChange(e.target.value)}
                className="saas-input h-9 text-xs py-1 px-2.5"
              />
            </div>
          </div>

          {/* Right Group: Action Buttons */}
          <div className="flex flex-wrap items-center gap-2 shrink-0 xl:ml-auto">
            <button
              type="submit"
              disabled={loading}
              className="btn-primary h-9 px-3.5 py-1.5 text-xs disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {loading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Generating...</span>
                </>
              ) : (
                <span>Generate Report</span>
              )}
            </button>

            <button
              type="button"
              disabled={!reportReady || exportingExcel}
              onClick={handleDownloadExcel}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3 py-1.5 rounded-[10px] border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs font-semibold transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              {exportingExcel ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-3.5 h-3.5" />
              )}
              <span>Download Excel</span>
            </button>

            <button
              type="button"
              disabled={!reportReady || exportingPdf}
              onClick={handleDownloadPdf}
              className="btn-primary h-9 px-3 py-1.5 text-xs disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              {exportingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileDown className="w-3.5 h-3.5" />
              )}
              <span>Download PDF</span>
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={handleReset}
              className="btn-secondary h-9 px-3 py-1.5 text-xs disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        {filterError && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{filterError}</span>
          </div>
        )}
      </form>

      {/* Loading State */}
      {loading && (
        <div className="app-card p-8 flex flex-col items-center justify-center gap-2.5 text-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#2563EB]" />
          <p className="text-xs font-medium text-[#64748B] dark:text-[#A8B6CC]">
            Building your attendance sheet...
          </p>
        </div>
      )}

      {/* Generated Report Preview Below Attendance Period */}
      {reportReady && <ContractorSheetPreview sheet={sheet} filtersComplete={true} loading={false} />}
    </div>
  );
}
