import ExcelJS from 'exceljs';
import { isAttendedStatus } from '../utils/attendanceCalendar.js';

const MONTHS_SHORT_TITLE = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_UPPER = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ORDINALS = ['', '1st', '2nd', '3rd', '4th', '5th'];

export function parseIsoDateParts(isoStr) {
  const match = String(isoStr || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d) {
    return null;
  }
  return { y, m, d };
}

export function toIsoDate(y, m, d) {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function formatDDMMYYYY(isoStr) {
  const p = parseIsoDateParts(isoStr);
  if (!p) return String(isoStr || '');
  return `${String(p.d).padStart(2, '0')}-${String(p.m).padStart(2, '0')}-${p.y}`;
}

export function formatExcelDate(isoStr) {
  const p = parseIsoDateParts(isoStr);
  if (!p) return String(isoStr || '');
  return `${String(p.d).padStart(2, '0')}-${MONTHS_SHORT_TITLE[p.m - 1]}-${String(p.y).slice(-2)}`;
}

function getDayOrdinalSuffix(day) {
  if (day >= 11 && day <= 13) return 'th';
  switch (day % 10) {
    case 1:
      return 'st';
    case 2:
      return 'nd';
    case 3:
      return 'rd';
    default:
      return 'th';
  }
}

export function formatPeriodHeading(fromDate, toDate) {
  const f = parseIsoDateParts(fromDate);
  const t = parseIsoDateParts(toDate);
  if (!f || !t) return `Attendance Sheet for ${fromDate} To ${toDate}`;
  const fStr = `${MONTHS_UPPER[f.m - 1]}-${f.d}${getDayOrdinalSuffix(f.d)}`;
  const tStr = `${MONTHS_UPPER[t.m - 1]}-${t.d}${getDayOrdinalSuffix(t.d)}`;
  if (f.y === t.y) {
    return `Attendance Sheet for the Month of ${fStr} To ${tStr} (${t.y})`;
  }
  return `Attendance Sheet for the Month of ${fStr} ${f.y} To ${tStr} ${t.y}`;
}

export function evaluateWeeklyOff(isoStr, weeklyOffConfig = { weekdays: [0], saturdayOrdinals: [2, 4] }) {
  const p = parseIsoDateParts(isoStr);
  if (!p) return { isWeeklyOff: false, reason: null, weekdayName: '' };
  const dow = new Date(p.y, p.m - 1, p.d).getDay();
  const weekdayName = WEEKDAY_NAMES[dow] || '';
  const weekdays = Array.isArray(weeklyOffConfig?.weekdays) ? weeklyOffConfig.weekdays : [0];
  const satOrdinals = Array.isArray(weeklyOffConfig?.saturdayOrdinals)
    ? weeklyOffConfig.saturdayOrdinals
    : [2, 4];

  if (weekdays.includes(dow)) {
    return { isWeeklyOff: true, reason: `${weekdayName} Weekly Off`, weekdayName };
  }
  if (dow === 6) {
    const ordinal = Math.ceil(p.d / 7);
    if (satOrdinals.includes(ordinal)) {
      return { isWeeklyOff: true, reason: `${ORDINALS[ordinal] || `${ordinal}th`} Saturday Weekly Off`, weekdayName };
    }
  }
  return { isWeeklyOff: false, reason: null, weekdayName };
}

function addMonths(year, month1Based, deltaMonths) {
  const totalMonths = year * 12 + (month1Based - 1) + deltaMonths;
  const nextY = Math.floor(totalMonths / 12);
  const nextM = (totalMonths % 12) + 1;
  return { y: nextY, m: nextM };
}

/**
 * Dedicated 16th-to-15th Leave Cycle Calculation Service.
 * - Each cycle runs from 16th of Month M to 15th of Month M+1.
 * - Full cycles only: a cycle counts as completed iff joiningDate <= cycleStart AND asOfDateStr >= cycleEnd.
 * - Accrued entitlement X = completedCycles * perCycleEntitlement (default 2 days/cycle).
 * - Cumulative granted Y = approved paid leave working days consumed up to asOfDateStr.
 * - Balance Z = X - Y.
 */
export function calculateLeaveCyclesAndBalance({
  employee,
  asOfDateStr,
  leaveRequests = [],
  holidays = [],
  weeklyOffConfig = { weekdays: [0], saturdayOrdinals: [2, 4] },
}) {
  const endParts = parseIsoDateParts(asOfDateStr);
  if (!endParts) {
    return {
      eligibilityStartDate: null,
      completedCycles: 0,
      perCycleEntitlement: Number(employee?.monthly_leave_entitlement ?? 2),
      entitledX: 0,
      grantedY: 0,
      balanceZ: 0,
    };
  }

  const rawJoin = employee?.joining_date
    ? String(employee.joining_date).slice(0, 10)
    : employee?.created_at
    ? String(employee.created_at).slice(0, 10)
    : asOfDateStr;
  const joinParts = parseIsoDateParts(rawJoin) || endParts;
  const eligibilityStartDate = toIsoDate(joinParts.y, joinParts.m, joinParts.d);
  const perCycleEntitlement = Number(employee?.monthly_leave_entitlement ?? 2);

  // Start checking from the 16th cycle of joining month (or previous month if joined on/before 15th)
  let cursor = joinParts.d <= 16 ? { y: joinParts.y, m: joinParts.m } : addMonths(joinParts.y, joinParts.m, 1);
  // If joined on or before 15th, also check cycle starting 16th of previous month (though eligibilityStartDate <= cycleStart won't hold if joined after 16th; safe guard)
  if (joinParts.d === 16) {
    cursor = { y: joinParts.y, m: joinParts.m };
  }

  let completedCycles = 0;
  let safetyCounter = 0;
  while (safetyCounter < 1200) {
    safetyCounter += 1;
    const cycleStart = toIsoDate(cursor.y, cursor.m, 16);
    const nextMonth = addMonths(cursor.y, cursor.m, 1);
    const cycleEnd = toIsoDate(nextMonth.y, nextMonth.m, 15);

    if (cycleEnd > asOfDateStr) {
      break;
    }
    if (eligibilityStartDate <= cycleStart && asOfDateStr >= cycleEnd) {
      completedCycles += 1;
    }
    cursor = nextMonth;
  }

  const entitledX = Number((completedCycles * perCycleEntitlement).toFixed(1));

  // Cumulative approved paid leave days consumed up to asOfDateStr
  const holidaySet = new Set(holidays.map((h) => String(h.holiday_date).slice(0, 10)));
  const empId = Number(employee?.id || 0);
  const approvedPaidLeaves = leaveRequests.filter(
    (l) =>
      (!empId || Number(l.user_id) === empId) &&
      l.status === 'Approved' &&
      l.leave_type !== 'Unpaid Leave'
  );

  // Deduplicate by calendar date to avoid overlapping leave request double-counting
  const paidLeaveDayWeights = new Map();
  for (const lv of approvedPaidLeaves) {
    const lvStart = String(lv.start_date).slice(0, 10);
    const lvEnd = String(lv.end_date).slice(0, 10);
    const sParts = parseIsoDateParts(lvStart);
    const eParts = parseIsoDateParts(lvEnd);
    if (!sParts || !eParts) continue;

    const isHalfDaySingle = lvStart === lvEnd && Number(lv.days_count) === 0.5;
    const cur = new Date(sParts.y, sParts.m - 1, sParts.d);
    const limit = new Date(eParts.y, eParts.m - 1, eParts.d);

    while (cur <= limit) {
      const dStr = toIsoDate(cur.getFullYear(), cur.getMonth() + 1, cur.getDate());
      if (dStr > asOfDateStr) break;
      if (dStr >= eligibilityStartDate) {
        const woff = evaluateWeeklyOff(dStr, weeklyOffConfig);
        if (!woff.isWeeklyOff && !holidaySet.has(dStr)) {
          const weight = isHalfDaySingle ? 0.5 : 1;
          const prev = paidLeaveDayWeights.get(dStr) || 0;
          paidLeaveDayWeights.set(dStr, Math.max(prev, weight));
        }
      }
      cur.setDate(cur.getDate() + 1);
    }
  }

  let grantedY = 0;
  for (const w of paidLeaveDayWeights.values()) {
    grantedY += w;
  }
  grantedY = Number(grantedY.toFixed(1));

  const balanceZ = Number((entitledX - grantedY).toFixed(1));

  return {
    eligibilityStartDate,
    completedCycles,
    perCycleEntitlement,
    entitledX,
    grantedY,
    balanceZ,
  };
}

export function buildContractorAttendanceSheet({
  employee,
  allUsers = [],
  projects = [],
  attendanceRecords = [],
  leaveRequests = [],
  holidays = [],
  weeklyOffConfig = { weekdays: [0], saturdayOrdinals: [2, 4] },
  fromDate,
  toDate,
  todayStr,
}) {
  const empAtt = attendanceRecords.filter((a) => Number(a.user_id) === Number(employee.id));
  const attByDate = new Map();
  for (const a of empAtt) {
    const key = String(a.attendance_date).slice(0, 10);
    if (!attByDate.has(key)) attByDate.set(key, a);
  }

  const holidayMap = new Map(holidays.map((h) => [String(h.holiday_date).slice(0, 10), h]));
  const approvedLeaves = leaveRequests.filter(
    (l) => Number(l.user_id) === Number(employee.id) && l.status === 'Approved'
  );

  // Dynamic project columns: all Active projects from Project Management + any archived/deleted project used in range
  const usedProjectIdsInRange = new Set(
    empAtt
      .filter((a) => {
        const d = String(a.attendance_date).slice(0, 10);
        return d >= fromDate && d <= toDate && Number(a.project_id) > 0;
      })
      .map((a) => Number(a.project_id))
  );

  const projectMap = new Map();
  for (const p of projects) {
    const pid = Number(p.id);
    const isActive = Number(p.is_deleted || 0) === 0 && p.project_status === 'Active';
    if (isActive || usedProjectIdsInRange.has(pid)) {
      projectMap.set(pid, {
        id: pid,
        code: p.project_code || '',
        name: p.project_name || p.project_code || `Project ${pid}`,
        label: p.project_name || p.project_code || `Project ${pid}`,
        isArchived: !isActive,
      });
    }
  }
  const projectColumns = [...projectMap.values()].sort((a, b) => a.id - b.id);
  const projectTotals = {};
  for (const pc of projectColumns) projectTotals[pc.id] = 0;

  const startParts = parseIsoDateParts(fromDate);
  const endParts = parseIsoDateParts(toDate);
  const startDt = new Date(startParts.y, startParts.m - 1, startParts.d);
  const endDt = new Date(endParts.y, endParts.m - 1, endParts.d);

  const rows = [];
  let srNo = 0;
  let presentDays = 0;
  let weeklyOffDays = 0;
  let holidayDays = 0;
  let periodPaidLeaveDays = 0;
  let menstrualLeaveDays = 0;
  let optionalLeaveDays = 0;
  let lopDays = 0;
  let unapprovedAbsentDays = 0;

  for (let cur = new Date(startDt); cur <= endDt; cur.setDate(cur.getDate() + 1)) {
    srNo += 1;
    const dateStr = toIsoDate(cur.getFullYear(), cur.getMonth() + 1, cur.getDate());
    const weeklyOff = evaluateWeeklyOff(dateStr, weeklyOffConfig);
    const officialHoliday = holidayMap.get(dateStr) || null;
    const att = attByDate.get(dateStr) || null;

    // Deduplicate overlapping approved leave requests on the same date:
    // Priority: Paid Leave > Menstrual Leave > Optional Leave > LOP / Unpaid Leave
    const dayLeaves = approvedLeaves.filter((l) => l.start_date <= dateStr && dateStr <= l.end_date);
    const isLopType = (t) => t === 'Unpaid Leave' || t === 'LOP - Loss of Pay';
    const leave =
      dayLeaves.find((l) => !isLopType(l.leave_type) && l.leave_type !== 'Menstrual Leave' && l.leave_type !== 'Optional Leave') ||
      dayLeaves.find((l) => l.leave_type === 'Menstrual Leave') ||
      dayLeaves.find((l) => l.leave_type === 'Optional Leave') ||
      dayLeaves[0] ||
      null;

    const hasAttended = Boolean(att && (att.punch_in_time || isAttendedStatus(att.attendance_status)));
    const projectValues = {};
    for (const pc of projectColumns) projectValues[pc.id] = '';

    let statusCode = 'L';
    let category = 'ABSENT';
    let isWeeklyOffRow = false;
    const remarksList = [];

    if (hasAttended) {
      statusCode = 'P';
      category = 'PRESENT';
      presentDays += att.attendance_status === 'Half Day' ? 0.5 : 1;

      // Actual recorded Punch Out project work only (1 day allocation, never inferred from assignment)
      const recordedProjId = Number(att.project_id || 0);
      if (recordedProjId > 0 && projectMap.has(recordedProjId)) {
        projectValues[recordedProjId] = '1';
        projectTotals[recordedProjId] = (projectTotals[recordedProjId] || 0) + 1;
      } else if (!att.punch_out_time) {
        remarksList.push('Incomplete punch (no Punch Out)');
      } else {
        remarksList.push('Project not recorded');
      }

      if (att.remarks) remarksList.push(att.remarks);
    } else if (weeklyOff.isWeeklyOff) {
      statusCode = 'W/OFF';
      category = 'WEEKLY_OFF';
      isWeeklyOffRow = true;
      weeklyOffDays += 1;
    } else if (officialHoliday) {
      statusCode = 'H';
      category = 'HOLIDAY';
      holidayDays += 1;
      remarksList.push(officialHoliday.holiday_name);
    } else if (leave) {
      const isHalf = leave.start_date === leave.end_date && Number(leave.days_count) === 0.5;
      const weight = isHalf ? 0.5 : 1;
      if (isLopType(leave.leave_type)) {
        statusCode = 'L';
        category = 'LOP';
        lopDays += weight;
        remarksList.push(`LOP (${leave.leave_type})${leave.reason ? ` - ${leave.reason}` : ''}`);
      } else if (leave.leave_type === 'Menstrual Leave') {
        statusCode = 'UL';
        category = 'MENSTRUAL_LEAVE';
        menstrualLeaveDays += weight;
        remarksList.push(`Menstrual Leave${leave.reason ? ` - ${leave.reason}` : ''}`);
      } else if (leave.leave_type === 'Optional Leave') {
        statusCode = 'OL';
        category = 'OPTIONAL_LEAVE';
        optionalLeaveDays += weight;
        remarksList.push(`Optional Leave${leave.reason ? ` - ${leave.reason}` : ''}`);
      } else {
        statusCode = 'L';
        category = 'PAID_LEAVE';
        periodPaidLeaveDays += weight;
        remarksList.push(`${leave.leave_type}${leave.reason ? ` - ${leave.reason}` : ''}`);
      }
    } else if (att && att.attendance_status === 'On Leave') {
      statusCode = 'L';
      category = 'PAID_LEAVE';
      periodPaidLeaveDays += 1;
      remarksList.push('On Leave');
    } else {
      statusCode = 'L';
      category = 'ABSENT';
      unapprovedAbsentDays += 1;
      if (dateStr <= todayStr) {
        remarksList.push('Absent');
      }
    }

    rows.push({
      srNo,
      isoDate: dateStr,
      date: formatExcelDate(dateStr),
      day: weeklyOff.weekdayName,
      status: statusCode,
      category,
      isWeeklyOff: isWeeklyOffRow,
      projectValues,
      remarks: '',
    });
  }

  // Leave Status aligned to the exact reporting period & employee configured entitlement
  const leaveCycle = calculateLeaveCyclesAndBalance({
    employee,
    asOfDateStr: toDate,
    leaveRequests,
    holidays,
    weeklyOffConfig,
  });
  const effectiveCycles =
    leaveCycle.completedCycles > 0
      ? leaveCycle.completedCycles
      : leaveCycle.eligibilityStartDate <= toDate
      ? 1
      : 0;
  const entitledX = Number((effectiveCycles * leaveCycle.perCycleEntitlement).toFixed(1));
  const grantedY = Number(periodPaidLeaveDays.toFixed(1));
  const balanceZ = Number((entitledX - grantedY).toFixed(1));

  const matchedManager = allUsers.find(
    (u) =>
      employee.reporting_manager &&
      String(u.employee_name || '').trim().toLowerCase() ===
        String(employee.reporting_manager).trim().toLowerCase()
  );
  const managerMissing = !String(employee.reporting_manager || '').trim();

  const contractorName = String(employee.contractor_name || 'AUTHENTIC ENCON PVT LTD.').trim();
  const displayEmployeeName = String(employee.employee_name || '').trim().toUpperCase();

  // Conditional leave summary rows driven by configured MySQL entitlements (> 0)
  const configuredMenstrual = Number(employee.menstrual_leave_balance ?? 0);
  const configuredOptional = Number(employee.optional_leave_balance ?? 0);
  const showMenstrualLeave = configuredMenstrual > 0;
  const showOptionalLeave = configuredOptional > 0;

  const leaveSummaryRows = [
    { code: 'L', label: 'Paid Leave', value: Number(periodPaidLeaveDays.toFixed(1)) },
    ...(showMenstrualLeave
      ? [{ code: 'UL', label: 'Menstrual Leave', value: Number(menstrualLeaveDays.toFixed(1)) }]
      : []),
    ...(showOptionalLeave
      ? [{ code: 'OL', label: 'Optional Leave', value: Number(optionalLeaveDays.toFixed(1)) }]
      : []),
    { code: 'A', label: 'LOP', value: Number(lopDays.toFixed(1)) },
  ];

  return {
    header: {
      contractorName,
      periodHeading: formatPeriodHeading(fromDate, toDate),
      fromDate: formatDDMMYYYY(fromDate),
      toDate: formatDDMMYYYY(toDate),
      rawFromDate: fromDate,
      rawToDate: toDate,
      employeeName: employee.employee_name || '',
      psNumber: employee.ps_number || '',
      departmentName: employee.department_name || '',
      generatedDate: formatDDMMYYYY(todayStr),
    },
    projectColumns,
    rows,
    projectTotals,
    summary: {
      totalDays: srNo,
      presentDays: Number(presentDays.toFixed(1)),
      weeklyOffDays,
      holidayDays,
      paidLeaveDays: Number(periodPaidLeaveDays.toFixed(1)),
      menstrualLeaveDays: Number(menstrualLeaveDays.toFixed(1)),
      optionalLeaveDays: Number(optionalLeaveDays.toFixed(1)),
      lopDays: Number(lopDays.toFixed(1)),
      unapprovedAbsentDays,
      showMenstrualLeave,
      showOptionalLeave,
      leaveSummaryRows,
    },
    leaveStatus: {
      entitled: entitledX,
      granted: grantedY,
      balance: balanceZ,
      completedCycles: effectiveCycles,
      perCycleEntitlement: leaveCycle.perCycleEntitlement,
      eligibilityStartDate: leaveCycle.eligibilityStartDate,
    },
    preparedBy: {
      name: displayEmployeeName,
      designation: employee.designation || '',
      date: formatDDMMYYYY(todayStr),
    },
    authorisedBy: {
      name: employee.reporting_manager || '',
      designation: employee.reporting_manager_designation || matchedManager?.designation || '',
      date: formatDDMMYYYY(todayStr),
      isMissing: managerMissing,
    },
  };
}

const THIN_BLACK_BORDER = {
  top: { style: 'thin', color: { argb: 'FF000000' } },
  left: { style: 'thin', color: { argb: 'FF000000' } },
  bottom: { style: 'thin', color: { argb: 'FF000000' } },
  right: { style: 'thin', color: { argb: 'FF000000' } },
};

function applyBorderRange(ws, r1, c1, r2, c2) {
  for (let r = r1; r <= r2; r++) {
    for (let c = c1; c <= c2; c++) {
      ws.getCell(r, c).border = THIN_BLACK_BORDER;
    }
  }
}

export async function generateContractorExcelBuffer(sheet) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'AttendFlow';
  wb.created = new Date();

  const projectCols = sheet.projectColumns || [];
  const totalCols = Math.max(6, 5 + projectCols.length); // Sr, Date, Day, Present/Absent, ...projects, Remarks
  const ws = wb.addWorksheet('Attendance Sheet', {
    pageSetup: {
      paperSize: 9, // A4
      orientation: totalCols > 8 ? 'landscape' : 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: '1:3',
      margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
    },
  });

  // Row 1: Contractor Name
  ws.mergeCells(1, 1, 1, totalCols);
  const r1Cell = ws.getCell(1, 1);
  r1Cell.value = `Contractor Name :  ${String(sheet.header?.contractorName || '').toUpperCase()}`;
  r1Cell.font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FF000000' } };
  r1Cell.alignment = { horizontal: 'center', vertical: 'middle' };
  r1Cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8CBAD' } };
  ws.getRow(1).height = 24;
  applyBorderRange(ws, 1, 1, 1, totalCols);

  // Row 2: Period Heading
  ws.mergeCells(2, 1, 2, totalCols);
  const r2Cell = ws.getCell(2, 1);
  r2Cell.value = sheet.header?.periodHeading || '';
  r2Cell.font = { name: 'Arial', size: 11, bold: false, color: { argb: 'FF000000' } };
  r2Cell.alignment = { horizontal: 'center', vertical: 'middle' };
  r2Cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8CBAD' } };
  ws.getRow(2).height = 22;
  applyBorderRange(ws, 2, 1, 2, totalCols);

  // Row 3: Column Headers
  const headerValues = [
    'Sr. No.',
    'Date',
    'Day',
    'Present / Absent',
    ...projectCols.map((p) => p.label),
    'Remarks',
  ];
  const headerRow = ws.getRow(3);
  headerRow.height = 28;
  headerValues.forEach((val, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = val;
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF000000' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFCCFFFF' } };
    cell.border = THIN_BLACK_BORDER;
  });

  // Attendance Daily Rows
  let curRowIdx = 4;
  for (const row of sheet.rows || []) {
    const excelRow = ws.getRow(curRowIdx);
    excelRow.height = 18;
    const rowVals = [
      row.srNo,
      row.date,
      row.day,
      row.status,
      ...projectCols.map((pc) => (row.projectValues?.[pc.id] ? Number(row.projectValues[pc.id]) : '')),
      row.remarks || '',
    ];
    rowVals.forEach((val, idx) => {
      const cell = excelRow.getCell(idx + 1);
      cell.value = val;
      cell.font = {
        name: 'Arial',
        size: 10,
        bold: idx >= 4 && idx < 4 + projectCols.length && val === 1,
        color: { argb: 'FF000000' },
      };
      cell.alignment = {
        horizontal: idx === totalCols - 1 ? 'left' : 'center',
        vertical: 'middle',
      };
      if (row.isWeeklyOff) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFBFBFBF' } };
      } else {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };
      }
      cell.border = THIN_BLACK_BORDER;
    });
    curRowIdx += 1;
  }

  // Blank spacer row
  curRowIdx += 1;

  // Total Days row
  const totalsRowIdx = curRowIdx;
  ws.mergeCells(totalsRowIdx, 1, totalsRowIdx, 3);
  const totLabelCell = ws.getCell(totalsRowIdx, 1);
  totLabelCell.value = 'Total Days';
  totLabelCell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF000000' } };
  totLabelCell.alignment = { horizontal: 'center', vertical: 'middle' };

  const totCountCell = ws.getCell(totalsRowIdx, 4);
  totCountCell.value = sheet.summary?.totalDays ?? 0;
  totCountCell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF000000' } };
  totCountCell.alignment = { horizontal: 'center', vertical: 'middle' };

  projectCols.forEach((pc, idx) => {
    const pCell = ws.getCell(totalsRowIdx, 5 + idx);
    pCell.value = sheet.projectTotals?.[pc.id] ?? 0;
    pCell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF000000' } };
    pCell.alignment = { horizontal: 'center', vertical: 'middle' };
  });

  ws.getRow(totalsRowIdx).height = 20;
  applyBorderRange(ws, totalsRowIdx, 1, totalsRowIdx, totalCols);

  curRowIdx += 2;

  // Summary Block: Left (P / W/OFF / H) & Right (L / UL / OL / A)
  const leftRows = [
    ['P', 'Present Days', sheet.summary?.presentDays ?? 0],
    ['W/OFF', 'Weekly OFF', sheet.summary?.weeklyOffDays ?? 0],
    ['H', 'Holiday', sheet.summary?.holidayDays ?? 0],
  ];
  const rightRows = Array.isArray(sheet.summary?.leaveSummaryRows) && sheet.summary.leaveSummaryRows.length > 0
    ? sheet.summary.leaveSummaryRows.map((r) => [r.code, r.label, r.value ?? 0])
    : [
        ['L', 'Paid Leave', sheet.summary?.paidLeaveDays ?? 0],
        ...(sheet.summary?.showMenstrualLeave
          ? [['UL', 'Menstrual Leave', sheet.summary?.menstrualLeaveDays ?? 0]]
          : []),
        ...(sheet.summary?.showOptionalLeave
          ? [['OL', 'Optional Leave', sheet.summary?.optionalLeaveDays ?? 0]]
          : []),
        ['A', 'LOP', sheet.summary?.lopDays ?? 0],
      ];

  const rightStartCol = Math.max(5, totalCols - 2);
  const summaryRowCount = Math.max(leftRows.length, rightRows.length);
  for (let i = 0; i < summaryRowCount; i++) {
    const rIdx = curRowIdx + i;
    ws.getRow(rIdx).height = 19;

    if (leftRows[i]) {
      const [lCode, lLabel, lVal] = leftRows[i];
      [
        [2, lCode, true],
        [3, lLabel, true],
        [4, lVal, true],
      ].forEach(([col, text, bold]) => {
        const c = ws.getCell(rIdx, col);
        c.value = text;
        c.font = { name: 'Arial', size: 10, bold, color: { argb: 'FF000000' } };
        c.alignment = { horizontal: 'center', vertical: 'middle' };
        c.border = THIN_BLACK_BORDER;
      });
    }

    if (rightRows[i]) {
      const [rCode, rLabel, rVal] = rightRows[i];
      [
        [rightStartCol, rCode],
        [rightStartCol + 1, rLabel],
        [rightStartCol + 2, rVal],
      ].forEach(([col, text]) => {
        const c = ws.getCell(rIdx, col);
        c.value = text;
        c.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF000000' } };
        c.alignment = { horizontal: 'center', vertical: 'middle' };
        c.border = THIN_BLACK_BORDER;
      });
    }
  }

  curRowIdx += summaryRowCount + 1;

  // Bottom 3-Block Layout: Prepared By (cols 1-2) | Leave Status (cols 3-4) | Authorised By (cols 5-totalCols)
  const footerStart = curRowIdx;
  const authStartCol = 5;
  const authEndCol = totalCols;

  // Row +0: Headings
  ws.mergeCells(footerStart, 1, footerStart, 2);
  ws.mergeCells(footerStart, 3, footerStart + 1, 4);
  ws.mergeCells(footerStart, authStartCol, footerStart, authEndCol);

  [
    [1, 'Prepared By'],
    [3, 'Leave Status'],
    [authStartCol, 'Authorised By'],
  ].forEach(([col, text]) => {
    const c = ws.getCell(footerStart, col);
    c.value = text;
    c.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF000000' } };
    c.alignment = { horizontal: 'center', vertical: 'middle' };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9D9D9' } };
  });
  ws.getRow(footerStart).height = 20;

  // Rows +1..+4: Prepared By & Authorised By details + Leave Status X / Y / Z
  const prepFields = [
    ['Name', sheet.preparedBy?.name || ''],
    ['Sign', ''],
    ['Designation', sheet.preparedBy?.designation || ''],
    ['Date', sheet.preparedBy?.date || ''],
  ];
  const authFields = [
    ['Name', sheet.authorisedBy?.isMissing ? 'Not Assigned' : sheet.authorisedBy?.name || ''],
    ['Sign', ''],
    ['Designation', sheet.authorisedBy?.isMissing ? '—' : sheet.authorisedBy?.designation || ''],
    ['Date', sheet.authorisedBy?.date || ''],
  ];
  const leaveFields = [
    null, // row +1 merged into Leave Status heading
    [`Entitled as per PO   (X)`, sheet.leaveStatus?.entitled ?? 0],
    [`Granted   (Y)`, sheet.leaveStatus?.granted ?? 0],
    [`Balance   (Z = X - Y)`, sheet.leaveStatus?.balance ?? 0],
  ];

  for (let i = 0; i < 4; i++) {
    const rIdx = footerStart + 1 + i;
    ws.getRow(rIdx).height = i === 1 ? 30 : 20; // Extra height for empty Sign box

    // Prepared By
    const pLabel = ws.getCell(rIdx, 1);
    pLabel.value = prepFields[i][0];
    pLabel.font = { name: 'Arial', size: 9.5, bold: true, color: { argb: 'FF000000' } };
    pLabel.alignment = { horizontal: 'center', vertical: 'middle' };

    const pVal = ws.getCell(rIdx, 2);
    pVal.value = prepFields[i][1];
    pVal.font = { name: 'Arial', size: 9.5, bold: i === 0 || i === 3, color: { argb: 'FF000000' } };
    pVal.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };

    // Leave Status (rows +2..+4)
    if (leaveFields[i]) {
      const lLabel = ws.getCell(rIdx, 3);
      lLabel.value = leaveFields[i][0];
      lLabel.font = { name: 'Arial', size: 9.5, bold: true, color: { argb: 'FF000000' } };
      lLabel.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };

      const lVal = ws.getCell(rIdx, 4);
      lVal.value = leaveFields[i][1];
      lVal.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF000000' } };
      lVal.alignment = { horizontal: 'center', vertical: 'middle' };
    }

    // Authorised By
    const aLabel = ws.getCell(rIdx, authStartCol);
    aLabel.value = authFields[i][0];
    aLabel.font = { name: 'Arial', size: 9.5, bold: true, color: { argb: 'FF000000' } };
    aLabel.alignment = { horizontal: 'center', vertical: 'middle' };

    if (authEndCol > authStartCol + 1) {
      ws.mergeCells(rIdx, authStartCol + 1, rIdx, authEndCol);
    }
    const aVal = ws.getCell(rIdx, authStartCol + 1);
    aVal.value = authFields[i][1];
    aVal.font = { name: 'Arial', size: 9.5, bold: i === 0 || i === 3, color: { argb: 'FF000000' } };
    aVal.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  }

  applyBorderRange(ws, footerStart, 1, footerStart + 4, totalCols);

  // Column widths
  ws.getColumn(1).width = 12;
  ws.getColumn(2).width = 18;
  ws.getColumn(3).width = 15;
  ws.getColumn(4).width = 16;
  for (let i = 0; i < projectCols.length; i++) {
    ws.getColumn(5 + i).width = Math.max(13, Math.min(20, projectCols[i].label.length + 4));
  }
  ws.getColumn(totalCols).width = 24;

  const buffer = await wb.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
