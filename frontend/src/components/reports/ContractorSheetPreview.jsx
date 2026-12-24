import React from 'react';
import { AlertTriangle, FileSpreadsheet } from 'lucide-react';
import EmptyState from '../common/EmptyState.jsx';

export default function ContractorSheetPreview({
  sheet,
  loading,
  filtersComplete,
}) {
  if (!filtersComplete) {
    return (
      <div className="bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#304363] rounded-[12px] p-8 text-center">
        <div className="w-10 h-10 rounded-[10px] bg-slate-100 dark:bg-[#1F2F4C] text-[#2563EB] flex items-center justify-center mx-auto mb-3">
          <FileSpreadsheet className="w-5 h-5" />
        </div>
        <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
          Select Employee and Date Range
        </h3>
        <p className="text-xs text-[#64748B] dark:text-[#A8B6CC] mt-1 max-w-md mx-auto">
          Choose an employee, From Date, and To Date above, then click Generate Report to preview and export the Contractor Daily Attendance Sheet.
        </p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#304363] rounded-[12px] p-6 space-y-3">
        <div className="h-14 rounded bg-slate-100 dark:bg-[#1F2F4C] animate-pulse" />
        <div className="h-72 rounded bg-slate-100 dark:bg-[#1F2F4C] animate-pulse" />
      </div>
    );
  }

  if (!sheet) {
    return (
      <div className="bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#304363] rounded-[12px] p-6">
        <EmptyState
          compact
          message="No Report Generated"
          subtext="Select an employee and valid date range to generate the contractor attendance sheet."
        />
      </div>
    );
  }

  const {
    header = {},
    projectColumns = [],
    rows = [],
    projectTotals = {},
    summary = {},
    leaveStatus = {},
    preparedBy = {},
    authorisedBy = {},
  } = sheet;

  const totalCols = 5 + projectColumns.length;

  return (
    <div className="space-y-4">
      {authorisedBy.isMissing && (
        <div className="px-4 py-2.5 rounded-[10px] border border-amber-300 bg-amber-50 dark:bg-amber-950/35 dark:border-amber-700/60 text-amber-900 dark:text-amber-200 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>
            Reporting Manager is not assigned for <strong>{header.employeeName}</strong>. Update the employee record in{' '}
            <strong>Admin &rarr; User Management</strong> to populate the Authorised By section.
          </span>
        </div>
      )}

      {/* Spreadsheet Container matching Reference Image 1 (always readable light report theme) */}
      <div
        className="report-preserve-light bg-white border border-black rounded-[6px] shadow-sm overflow-hidden text-black"
        style={{ fontFamily: 'Arial, Helvetica, sans-serif', colorScheme: 'light' }}
      >
        <div className="overflow-x-auto">
          <table className="w-full border-collapse min-w-[780px] text-[12px] leading-tight">
            {/* Merged Peach Contractor & Period Headers */}
            <thead>
              <tr>
                <th
                  colSpan={totalCols}
                  className="border border-black bg-[#F8CBAD] text-black text-center font-bold text-[15px] py-2 px-3"
                >
                  Contractor Name : &nbsp; {String(header.contractorName || '').toUpperCase()}
                </th>
              </tr>
              <tr>
                <th
                  colSpan={totalCols}
                  className="border border-black bg-[#F8CBAD] text-black text-center font-semibold text-[13px] py-1.5 px-3"
                >
                  {header.periodHeading}
                </th>
              </tr>
              {/* Cyan Column Header Row */}
              <tr className="bg-[#CCFFFF] text-black font-bold">
                <th className="border border-black py-2 px-2 text-center w-14">Sr. No.</th>
                <th className="border border-black py-2 px-2 text-center w-24">Date</th>
                <th className="border border-black py-2 px-2 text-center w-24">Day</th>
                <th className="border border-black py-2 px-2 text-center w-24">
                  Present /<br />Absent
                </th>
                {projectColumns.map((pc) => (
                  <th key={pc.id} className="border border-black py-2 px-2 text-center min-w-[92px]">
                    {pc.label}
                  </th>
                ))}
                <th className="border border-black py-2 px-2 text-center min-w-[140px]">Remarks</th>
              </tr>
            </thead>

            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.srNo}
                  className={r.isWeeklyOff ? 'bg-[#BFBFBF] text-black' : 'bg-white text-black'}
                >
                  <td className="border border-black py-1 px-2 text-center tabular-nums">{r.srNo}</td>
                  <td className="border border-black py-1 px-2 text-center tabular-nums whitespace-nowrap">
                    {r.date}
                  </td>
                  <td className="border border-black py-1 px-2 text-center">{r.day}</td>
                  <td className="border border-black py-1 px-2 text-center font-semibold">{r.status}</td>
                  {projectColumns.map((pc) => (
                    <td
                      key={pc.id}
                      className="border border-black py-1 px-2 text-center font-bold tabular-nums"
                    >
                      {r.projectValues?.[pc.id] || ''}
                    </td>
                  ))}
                  <td className="border border-black py-1 px-2 text-left text-[11px]" />
                </tr>
              ))}

              {/* Spacer row */}
              <tr className="bg-white h-3">
                <td colSpan={totalCols} className="border-x border-black" />
              </tr>

              {/* Total Days Row */}
              <tr className="bg-white font-bold text-black">
                <td colSpan={3} className="border border-black py-1.5 px-2 text-center">
                  Total Days
                </td>
                <td className="border border-black py-1.5 px-2 text-center tabular-nums">
                  {summary.totalDays ?? 0}
                </td>
                {projectColumns.map((pc) => (
                  <td key={pc.id} className="border border-black py-1.5 px-2 text-center tabular-nums">
                    {projectTotals[pc.id] ?? 0}
                  </td>
                ))}
                <td className="border border-black py-1.5 px-2" />
              </tr>
            </tbody>
          </table>
        </div>

        {/* Summary Section (Left & Right Compact Bordered Tables) */}
        <div className="p-4 bg-white border-t border-black overflow-x-auto">
          <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 max-w-[920px] mx-auto mb-5">
            {/* Left Summary */}
            <table className="border-collapse w-full md:w-[300px] text-[12px] font-bold text-black">
              <tbody>
                <tr>
                  <td className="border border-black py-1 px-3 text-center w-20">P</td>
                  <td className="border border-black py-1 px-3 text-center">Present Days</td>
                  <td className="border border-black py-1 px-3 text-center w-16 tabular-nums">
                    {summary.presentDays ?? 0}
                  </td>
                </tr>
                <tr>
                  <td className="border border-black py-1 px-3 text-center">W/OFF</td>
                  <td className="border border-black py-1 px-3 text-center">Weekly OFF</td>
                  <td className="border border-black py-1 px-3 text-center tabular-nums">
                    {summary.weeklyOffDays ?? 0}
                  </td>
                </tr>
                <tr>
                  <td className="border border-black py-1 px-3 text-center">H</td>
                  <td className="border border-black py-1 px-3 text-center">Holiday</td>
                  <td className="border border-black py-1 px-3 text-center tabular-nums">
                    {summary.holidayDays ?? 0}
                  </td>
                </tr>
              </tbody>
            </table>

            {/* Right Summary (Paid Leave & LOP always visible; UL/OL only when configured > 0) */}
            <table className="border-collapse w-full md:w-[300px] text-[12px] font-bold text-black">
              <tbody>
                {(Array.isArray(summary.leaveSummaryRows) && summary.leaveSummaryRows.length > 0
                  ? summary.leaveSummaryRows
                  : [
                      { code: 'L', label: 'Paid Leave', value: summary.paidLeaveDays ?? 0 },
                      ...(summary.showMenstrualLeave
                        ? [{ code: 'UL', label: 'Menstrual Leave', value: summary.menstrualLeaveDays ?? 0 }]
                        : []),
                      ...(summary.showOptionalLeave
                        ? [{ code: 'OL', label: 'Optional Leave', value: summary.optionalLeaveDays ?? 0 }]
                        : []),
                      { code: 'A', label: 'LOP', value: summary.lopDays ?? 0 },
                    ]
                ).map((item) => (
                  <tr key={item.code}>
                    <td className="border border-black py-1 px-3 text-center w-20">{item.code}</td>
                    <td className="border border-black py-1 px-3 text-center">{item.label}</td>
                    <td className="border border-black py-1 px-3 text-center w-16 tabular-nums">
                      {item.value ?? 0}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Bottom 3-Column Section: Prepared By | Leave Status | Authorised By */}
          <div className="grid grid-cols-1 lg:grid-cols-3 items-stretch border border-black text-[12px] text-black">
            {/* LEFT: Prepared By */}
            <table className="border-collapse w-full h-full">
              <thead>
                <tr>
                  <th colSpan={2} className="border border-black bg-[#D9D9D9] py-2 px-2 text-center font-bold">
                    Prepared By
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border border-black py-1.5 px-2 font-bold text-center w-24">Name</td>
                  <td className="border border-black py-1.5 px-2 font-bold text-center">
                    {preparedBy.name || '—'}
                  </td>
                </tr>
                <tr>
                  <td className="border border-black py-2 px-2 font-bold text-center">Sign</td>
                  <td className="border border-black py-2 px-2 h-9" />
                </tr>
                <tr>
                  <td className="border border-black py-1.5 px-2 font-bold text-center">Designation</td>
                  <td className="border border-black py-1.5 px-2 text-center font-semibold">
                    {preparedBy.designation || '—'}
                  </td>
                </tr>
                <tr>
                  <td className="border border-black py-1.5 px-2 font-bold text-center">Date</td>
                  <td className="border border-black py-1.5 px-2 text-center font-bold tabular-nums">
                    {preparedBy.date || '—'}
                  </td>
                </tr>
              </tbody>
            </table>

            {/* CENTER: Leave Status */}
            <table className="border-collapse w-full h-full">
              <thead>
                <tr>
                  <th colSpan={3} className="border border-black bg-[#D9D9D9] py-2 px-2 text-center font-bold">
                    Leave Status
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border border-black py-2.5 px-2 font-bold text-center">Entitled as per PO</td>
                  <td className="border border-black py-2.5 px-2 font-bold text-center w-20">X</td>
                  <td className="border border-black py-2.5 px-2 font-bold text-center w-16 tabular-nums">
                    {leaveStatus.entitled ?? 0}
                  </td>
                </tr>
                <tr>
                  <td className="border border-black py-2.5 px-2 font-bold text-center">Granted</td>
                  <td className="border border-black py-2.5 px-2 font-bold text-center">Y</td>
                  <td className="border border-black py-2.5 px-2 font-bold text-center tabular-nums">
                    {leaveStatus.granted ?? 0}
                  </td>
                </tr>
                <tr>
                  <td className="border border-black py-2.5 px-2 font-bold text-center">Balance</td>
                  <td className="border border-black py-2.5 px-2 font-bold text-center whitespace-nowrap">
                    Z = X - Y
                  </td>
                  <td className="border border-black py-2.5 px-2 font-bold text-center tabular-nums">
                    {leaveStatus.balance ?? 0}
                  </td>
                </tr>
              </tbody>
            </table>

            {/* RIGHT: Authorised By */}
            <table className="border-collapse w-full h-full">
              <thead>
                <tr>
                  <th colSpan={2} className="border border-black bg-[#D9D9D9] py-2 px-2 text-center font-bold">
                    Authorised By
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border border-black py-1.5 px-2 font-bold text-center w-24">Name</td>
                  <td
                    className={`border border-black py-1.5 px-2 font-bold text-center ${
                      authorisedBy.isMissing ? 'text-amber-700' : ''
                    }`}
                  >
                    {authorisedBy.isMissing ? 'Not Assigned' : authorisedBy.name}
                  </td>
                </tr>
                <tr>
                  <td className="border border-black py-3 px-2 font-bold text-center">Sign</td>
                  <td className="border border-black py-3 px-2 h-10" />
                </tr>
                <tr>
                  <td className="border border-black py-1.5 px-2 font-bold text-center">Designation</td>
                  <td className="border border-black py-1.5 px-2 text-center font-semibold">
                    {authorisedBy.isMissing ? '—' : authorisedBy.designation || '—'}
                  </td>
                </tr>
                <tr>
                  <td className="border border-black py-1.5 px-2 font-bold text-center">Date</td>
                  <td className="border border-black py-1.5 px-2 text-center font-bold tabular-nums">
                    {authorisedBy.date || '—'}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
