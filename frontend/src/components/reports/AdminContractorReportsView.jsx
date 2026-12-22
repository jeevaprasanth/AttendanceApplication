import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  FileDown,
  FileSpreadsheet,
  Loader2,
  Search,
  Settings2,
} from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { downloadContractorExcel, exportContractorSheetPdf } from '../../utils/exportUtils.js';
import { useToast } from '../../context/ToastContext.jsx';
import CenteredModal from '../common/CenteredModal.jsx';
import ContractorSheetPreview from './ContractorSheetPreview.jsx';

function getDefaultCycleRange() {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const d = now.getDate();

  // Default to current 16th-to-15th cycle window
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

const WEEKDAY_OPTIONS = [
  { id: 0, label: 'Sunday' },
  { id: 1, label: 'Monday' },
  { id: 2, label: 'Tuesday' },
  { id: 3, label: 'Wednesday' },
  { id: 4, label: 'Thursday' },
  { id: 5, label: 'Friday' },
  { id: 6, label: 'Saturday (All)' },
];

const SATURDAY_ORDINAL_OPTIONS = [
  { id: 1, label: '1st Saturday' },
  { id: 2, label: '2nd Saturday' },
  { id: 3, label: '3rd Saturday' },
  { id: 4, label: '4th Saturday' },
  { id: 5, label: '5th Saturday' },
];

export default function AdminContractorReportsView() {
  const { showToast } = useToast();
  const defaultRange = useMemo(() => getDefaultCycleRange(), []);

  const [employees, setEmployees] = useState([]);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [empDropdownOpen, setEmpDropdownOpen] = useState(false);
  const [empSearch, setEmpSearch] = useState('');
  const [fromDate, setFromDate] = useState(defaultRange.from);
  const [toDate, setToDate] = useState(defaultRange.to);

  const [sheet, setSheet] = useState(null);
  const [appliedParams, setAppliedParams] = useState(null);
  const [loading, setLoading] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [filterError, setFilterError] = useState('');

  // Weekly Off Settings modal
  const [woffModalOpen, setWoffModalOpen] = useState(false);
  const [woffWeekdays, setWoffWeekdays] = useState([0]);
  const [woffSatOrdinals, setWoffSatOrdinals] = useState([2, 4]);
  const [savingWoff, setSavingWoff] = useState(false);

  const empDropdownRef = useRef(null);
  const empSearchRef = useRef(null);

  useEffect(() => {
    apiRequest('/users')
      .then((res) => {
        const list = (res.users || []).filter((u) => u.role_name === 'USER');
        setEmployees(list);
      })
      .catch((err) => showToast(err.message || 'Failed to load employees', 'error'));

    apiRequest('/reports/weekly-off-config')
      .then((res) => {
        if (res?.config) {
          setWoffWeekdays(res.config.weekdays || [0]);
          setWoffSatOrdinals(res.config.saturdayOrdinals || [2, 4]);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (empDropdownRef.current && !empDropdownRef.current.contains(e.target)) {
        setEmpDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const selectedEmployee = useMemo(
    () => employees.find((e) => String(e.id) === String(selectedUserId)) || null,
    [employees, selectedUserId]
  );

  const filteredEmployees = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    if (!q) return employees;
    return employees.filter((e) => {
      const name = String(e.employee_name || '').toLowerCase();
      const ps = String(e.ps_number || '').toLowerCase();
      return name.includes(q) || ps.includes(q);
    });
  }, [employees, empSearch]);

  const fetchSheet = async ({ userId, from, to }) => {
    setLoading(true);
    setFilterError('');
    try {
      const qs = new URLSearchParams({
        userId: String(userId),
        fromDate: from,
        toDate: to,
      });
      const data = await apiRequest(`/reports/contractor-sheet?${qs.toString()}`);
      setSheet(data);
      setAppliedParams({ userId: String(userId), fromDate: from, toDate: to });
    } catch (err) {
      setSheet(null);
      setAppliedParams(null);
      const msg = err.message || 'Failed to generate contractor attendance report.';
      setFilterError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleGenerate = async (e) => {
    e?.preventDefault();
    if (loading) return;

    if (!selectedUserId) {
      setFilterError('Please select an employee.');
      return;
    }
    if (!fromDate || !toDate) {
      setFilterError('Please select both From Date and To Date.');
      return;
    }
    if (fromDate > toDate) {
      setFilterError('From Date cannot be later than To Date.');
      return;
    }

    await fetchSheet({ userId: selectedUserId, from: fromDate, to: toDate });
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
      showToast('Contractor attendance Excel workbook downloaded.', 'success');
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
      showToast('Contractor attendance PDF downloaded.', 'success');
    } catch (err) {
      showToast(err.message || 'PDF export failed.', 'error');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleSaveWeeklyOff = async (e) => {
    e.preventDefault();
    if (savingWoff) return;
    setSavingWoff(true);
    try {
      const res = await apiRequest('/reports/weekly-off-config', {
        method: 'PUT',
        body: JSON.stringify({
          weekdays: woffWeekdays,
          saturdayOrdinals: woffWeekdays.includes(6) ? [] : woffSatOrdinals,
        }),
      });
      setWoffWeekdays(res.config.weekdays || []);
      setWoffSatOrdinals(res.config.saturdayOrdinals || []);
      setWoffModalOpen(false);
      showToast('Weekly off configuration updated.', 'success');
      if (appliedParams) {
        await fetchSheet({
          userId: appliedParams.userId,
          from: appliedParams.fromDate,
          to: appliedParams.toDate,
        });
      }
    } catch (err) {
      showToast(err.message || 'Failed to update weekly off settings', 'error');
    } finally {
      setSavingWoff(false);
    }
  };

  const toggleArrItem = (setter, val) => {
    setter((prev) => (prev.includes(val) ? prev.filter((x) => x !== val) : [...prev, val]));
  };

  const reportReady = Boolean(sheet && appliedParams && !loading);

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A] dark:text-[#F8FAFC] tracking-tight">
            Reports &amp; Analytics
          </h1>
          
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setWoffModalOpen(true)}
            className="btn-secondary text-xs px-3.5 py-2"
          >
            <Settings2 className="w-3.5 h-3.5 text-[#2563EB]" />
            <span>Weekly Off Rules</span>
          </button>

          <button
            type="button"
            disabled={!reportReady || exportingExcel}
            onClick={handleDownloadExcel}
            className="inline-flex items-center justify-center gap-2 min-h-[38px] px-3.5 py-2 rounded-[10px] border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-700/60 dark:text-emerald-200 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {exportingExcel ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FileSpreadsheet className="w-4 h-4" />
            )}
            <span>{exportingExcel ? 'Exporting Excel...' : 'Download Excel'}</span>
          </button>

          <button
            type="button"
            disabled={!reportReady || exportingPdf}
            onClick={handleDownloadPdf}
            className="btn-primary text-xs min-h-[38px] px-3.5 py-2 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {exportingPdf ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FileDown className="w-4 h-4" />
            )}
            <span>{exportingPdf ? 'Exporting PDF...' : 'Download PDF'}</span>
          </button>
        </div>
      </div>

      {/* Horizontal Filter Bar */}
      <form
        onSubmit={handleGenerate}
        className="bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#304363] rounded-[12px] p-4 shadow-xs"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          {/* Searchable Employee Dropdown */}
          <div className="md:col-span-5 relative" ref={empDropdownRef}>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[#64748B] dark:text-[#A8B6CC] mb-1">
              Employee *
            </label>
            <button
              type="button"
              aria-expanded={empDropdownOpen}
              aria-haspopup="listbox"
              onClick={() => {
                setEmpDropdownOpen((v) => !v);
                setTimeout(() => empSearchRef.current?.focus(), 20);
              }}
              className="saas-input w-full text-left flex items-center justify-between gap-2 text-xs font-medium cursor-pointer"
            >
              <span className="truncate">
                {selectedEmployee
                  ? `${selectedEmployee.employee_name} (${selectedEmployee.ps_number})`
                  : 'Select an employee...'}
              </span>
              <ChevronDown
                className={`w-4 h-4 text-[#64748B] shrink-0 transition-transform ${
                  empDropdownOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {empDropdownOpen && (
              <div className="absolute left-0 right-0 mt-1.5 z-40 rounded-[10px] border border-[#CBD5E1] dark:border-[#304363] bg-white dark:bg-[#162238] shadow-lg overflow-hidden">
                <div className="p-2 border-b border-[#E2E8F0] dark:border-[#2A3B59] flex items-center gap-2 bg-[#F8FAFC] dark:bg-[#1A2942]">
                  <Search className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                  <input
                    ref={empSearchRef}
                    type="text"
                    value={empSearch}
                    onChange={(e) => setEmpSearch(e.target.value)}
                    placeholder="Search employee name or PS number..."
                    className="w-full bg-transparent text-xs text-[#0F172A] dark:text-[#F8FAFC] focus:outline-none"
                  />
                </div>
                <div role="listbox" className="max-h-56 overflow-y-auto divide-y divide-[#F1F5F9] dark:divide-[#243554]">
                  {filteredEmployees.length === 0 ? (
                    <div className="px-3 py-4 text-center text-xs text-[#64748B]">
                      No matching employees found.
                    </div>
                  ) : (
                    filteredEmployees.map((emp) => {
                      const isSel = String(emp.id) === String(selectedUserId);
                      return (
                        <button
                          key={emp.id}
                          type="button"
                          role="option"
                          aria-selected={isSel}
                          onClick={() => {
                            setSelectedUserId(String(emp.id));
                            setEmpDropdownOpen(false);
                            setFilterError('');
                          }}
                          className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 cursor-pointer ${
                            isSel
                              ? 'bg-blue-50 text-[#2563EB] font-semibold dark:bg-[#223861] dark:text-[#93C5FD]'
                              : 'hover:bg-[#F8FAFC] dark:hover:bg-[#1C2D4D] text-[#0F172A] dark:text-[#F8FAFC]'
                          }`}
                        >
                          <span className="truncate">
                            {emp.employee_name}{' '}
                            <span className="text-[#64748B] dark:text-[#94A3B8] font-normal">
                              ({emp.ps_number})
                            </span>
                          </span>
                          {isSel && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* From Date */}
          <div className="md:col-span-2">
            <label
              htmlFor="contractor-from-date"
              className="block text-[11px] font-semibold uppercase tracking-wide text-[#64748B] dark:text-[#A8B6CC] mb-1"
            >
              From Date *
            </label>
            <input
              id="contractor-from-date"
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setFilterError('');
              }}
              className="saas-input text-xs font-medium tabular-nums"
            />
          </div>

          {/* To Date */}
          <div className="md:col-span-2">
            <label
              htmlFor="contractor-to-date"
              className="block text-[11px] font-semibold uppercase tracking-wide text-[#64748B] dark:text-[#A8B6CC] mb-1"
            >
              To Date *
            </label>
            <input
              id="contractor-to-date"
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setFilterError('');
              }}
              className="saas-input text-xs font-medium tabular-nums"
            />
          </div>

          {/* Generate Report Button */}
          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full justify-center text-xs min-h-[38px] py-2 cursor-pointer disabled:opacity-60"
            >
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{loading ? 'Generating...' : 'Generate Report'}</span>
            </button>
          </div>
        </div>

        {filterError && (
          <div
            role="alert"
            className="mt-3 px-3 py-2 rounded-[8px] bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-700/60 text-rose-700 dark:text-rose-200 text-xs flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{filterError}</span>
          </div>
        )}
      </form>

      {/* Contractor Daily Attendance Sheet Preview */}
      <ContractorSheetPreview
        sheet={sheet}
        loading={loading}
        filtersComplete={Boolean(appliedParams || loading)}
      />

      {/* Weekly Off Configuration Modal */}
      <CenteredModal
        open={woffModalOpen}
        onClose={() => !savingWoff && setWoffModalOpen(false)}
        disableClose={savingWoff}
        title="Weekly Off Configuration"
        subtitle=""
        icon={Settings2}
        maxWidthClass="max-w-[460px]"
      >
        <form onSubmit={handleSaveWeeklyOff} className="p-5 space-y-4">
          <div>
            <div className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] mb-2">
              Fixed Weekly Off Days
            </div>
            <div className="flex flex-wrap gap-2">
              {WEEKDAY_OPTIONS.map((w) => {
                const active = woffWeekdays.includes(w.id);
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => toggleArrItem(setWoffWeekdays, w.id)}
                    className={`px-3 py-1.5 rounded-[8px] text-xs font-medium border cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#2563EB] text-white border-[#2563EB]'
                        : 'bg-[#F8FAFC] dark:bg-[#1A2942] text-[#64748B] dark:text-[#A8B6CC] border-[#E2E8F0] dark:border-[#304363]'
                    }`}
                  >
                    {w.label}
                  </button>
                );
              })}
            </div>
          </div>

          {!woffWeekdays.includes(6) && (
            <div>
              <div className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] mb-2">
                Monthly Saturday Weekly Offs
              </div>
              <div className="flex flex-wrap gap-2">
                {SATURDAY_ORDINAL_OPTIONS.map((s) => {
                  const active = woffSatOrdinals.includes(s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => toggleArrItem(setWoffSatOrdinals, s.id)}
                      className={`px-3 py-1.5 rounded-[8px] text-xs font-medium border cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#2563EB] text-white border-[#2563EB]'
                          : 'bg-[#F8FAFC] dark:bg-[#1A2942] text-[#64748B] dark:text-[#A8B6CC] border-[#E2E8F0] dark:border-[#304363]'
                      }`}
                    >
                      {s.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-[#E2E8F0] dark:border-[#2A3B59] flex justify-end gap-2">
            <button
              type="button"
              disabled={savingWoff}
              onClick={() => setWoffModalOpen(false)}
              className="btn-secondary text-xs px-4 py-2"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingWoff}
              className="btn-primary text-xs px-4 py-2"
            >
              {savingWoff ? 'Saving...' : 'Save Rules'}
            </button>
          </div>
        </form>
      </CenteredModal>
    </div>
  );
}
