import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { getApiBase, getToken } from './api.js';

let cachedArialFonts = null;

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function ensureArialFonts(doc) {
  if (!cachedArialFonts) {
    const [regRes, boldRes] = await Promise.all([
      fetch('./fonts/arial.ttf'),
      fetch('./fonts/arialbd.ttf'),
    ]);
    if (!regRes.ok || !boldRes.ok) {
      throw new Error('Failed to load embedded Arial font files.');
    }
    const [regBuf, boldBuf] = await Promise.all([regRes.arrayBuffer(), boldRes.arrayBuffer()]);
    cachedArialFonts = {
      regular: arrayBufferToBase64(regBuf),
      bold: arrayBufferToBase64(boldBuf),
    };
  }
  doc.addFileToVFS('Arial-Regular.ttf', cachedArialFonts.regular);
  doc.addFont('Arial-Regular.ttf', 'Arial', 'normal');
  doc.addFileToVFS('Arial-Bold.ttf', cachedArialFonts.bold);
  doc.addFont('Arial-Bold.ttf', 'Arial', 'bold');
}

export function exportToExcel({ filename, sheetName = 'Attendance', headerLines = [], columns, rows }) {
  const prefix = Array.isArray(headerLines) && headerLines.length > 0 ? [...headerLines, []] : [];
  const worksheetData = [...prefix, columns, ...rows];
  const worksheet = XLSX.utils.aoa_to_sheet(worksheetData);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  XLSX.writeFile(workbook, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function exportToPdf({ filename, title, subtitle, columns, rows }) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(8, 27, 75);
  doc.text(title || 'AttendFlow Enterprise Report', 40, 42);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(100, 116, 139);
  doc.text(subtitle || `Generated on ${new Date().toLocaleString()}`, 40, 60);

  autoTable(doc, {
    startY: 76,
    head: [columns],
    body: rows,
    styles: {
      fontSize: 9,
      cellPadding: 6,
      textColor: [15, 23, 42],
    },
    headStyles: {
      fillColor: [8, 27, 75],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
  });

  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

export async function downloadContractorExcel({ userId, fromDate, toDate, employeeName }) {
  const baseUrl = getApiBase();
  const token = getToken();
  const qs = new URLSearchParams({ userId: String(userId), fromDate, toDate });
  const res = await fetch(`${baseUrl}/reports/contractor-sheet/excel?${qs.toString()}`, {
    method: 'GET',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    let errMsg = `Excel download failed (HTTP ${res.status})`;
    try {
      const json = await res.json();
      if (json?.error) errMsg = json.error;
    } catch {
      // ignore non-json error
    }
    throw new Error(errMsg);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const safeEmp = String(employeeName || 'Employee').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const a = document.createElement('a');
  a.href = url;
  a.download = `Attendance_${safeEmp}_${fromDate}_to_${toDate}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function drawReferenceSummaryTable(doc, { x, y, width, rows }) {
  const col1W = Math.round(width * 0.24);
  const col2W = Math.round(width * 0.50);
  const col3W = width - col1W - col2W;
  const rowH = 16;

  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.75);

  rows.forEach(([code, label, val], idx) => {
    const cy = y + idx * rowH;
    doc.rect(x, cy, col1W, rowH);
    doc.rect(x + col1W, cy, col2W, rowH);
    doc.rect(x + col1W + col2W, cy, col3W, rowH);

    doc.setFont('Arial', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(0, 0, 0);
    doc.text(String(code), x + col1W / 2, cy + rowH / 2 + 2.5, { align: 'center' });
    doc.text(String(label), x + col1W + col2W / 2, cy + rowH / 2 + 2.5, { align: 'center' });
    doc.text(String(val), x + col1W + col2W + col3W / 2, cy + rowH / 2 + 2.5, { align: 'center' });
  });

  return rows.length * rowH;
}

function drawReferenceSignatureBlock(doc, { x, y, width, title, name, designation, date, isMissing }) {
  const headerH = 18;
  const rowHeights = [21, 21, 21, 21]; // Name, Sign, Designation, Date (total body = 84pt)
  const labelW = Math.round(width * 0.34);
  const valW = width - labelW;

  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.75);
  doc.setFillColor(217, 217, 217); // Grey #D9D9D9
  doc.rect(x, y, width, headerH, 'FD');

  doc.setFont('Arial', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(0, 0, 0);
  doc.text(title, x + width / 2, y + 12, { align: 'center' });

  const fields = [
    ['Name', isMissing ? 'Not Assigned' : name || '—', false],
    ['Sign', '', true],
    ['Designation', isMissing ? '—' : designation || '—', false],
    ['Date', date || '—', false],
  ];

  let curY = y + headerH;
  fields.forEach(([label, value, isSignRow], idx) => {
    const h = rowHeights[idx];
    doc.rect(x, curY, labelW, h);
    doc.rect(x + labelW, curY, valW, h);

    doc.setFont('Arial', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(0, 0, 0);
    doc.text(label, x + labelW / 2, curY + h / 2 + 2.5, { align: 'center' });

    if (!isSignRow) {
      doc.setFont('Arial', idx === 0 || idx === 3 ? 'bold' : 'normal');
      doc.setFontSize(7.4);
      doc.text(String(value), x + labelW + valW / 2, curY + h / 2 + 2.5, {
        align: 'center',
        maxWidth: valW - 6,
      });
    }
    curY += h;
  });

  return headerH + rowHeights.reduce((a, b) => a + b, 0);
}

function drawReferenceLeaveStatusBlock(doc, { x, y, width, leaveStatus }) {
  const headerH = 18;
  const rowH = 28; // 3 * 28 = 84pt (matches signature block total height = 102pt)
  const col1W = Math.round(width * 0.56);
  const col2W = Math.round(width * 0.24);
  const col3W = width - col1W - col2W;

  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.75);
  doc.setFillColor(217, 217, 217);
  doc.rect(x, y, width, headerH, 'FD');

  doc.setFont('Arial', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(0, 0, 0);
  doc.text('Leave Status', x + width / 2, y + 12, { align: 'center' });

  const rows = [
    ['Entitled as per PO', 'X', leaveStatus?.entitled ?? 0],
    ['Granted', 'Y', leaveStatus?.granted ?? 0],
    ['Balance', 'Z = X - Y', leaveStatus?.balance ?? 0],
  ];

  let curY = y + headerH;
  rows.forEach(([label, sym, val]) => {
    doc.rect(x, curY, col1W, rowH);
    doc.rect(x + col1W, curY, col2W, rowH);
    doc.rect(x + col1W + col2W, curY, col3W, rowH);

    doc.setFont('Arial', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(0, 0, 0);
    doc.text(label, x + col1W / 2, curY + rowH / 2 + 2.5, { align: 'center', maxWidth: col1W - 6 });
    doc.text(sym, x + col1W + col2W / 2, curY + rowH / 2 + 2.5, { align: 'center' });
    doc.text(String(val), x + col1W + col2W + col3W / 2, curY + rowH / 2 + 2.5, { align: 'center' });

    curY += rowH;
  });

  return headerH + rows.length * rowH;
}

export async function exportContractorSheetPdf(sheet) {
  const projectCols = sheet.projectColumns || [];
  // Upgrade to landscape A3 automatically when many project columns exist so columns never clip
  const useA3 = projectCols.length > 7;
  const useLandscape = projectCols.length > 4 || useA3;
  const doc = new jsPDF({
    orientation: useLandscape ? 'landscape' : 'portrait',
    unit: 'pt',
    format: useA3 ? 'a3' : 'a4',
  });
  await ensureArialFonts(doc);

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 22;
  const contentW = pageWidth - marginX * 2;

  const h = sheet.header || {};
  const rows = sheet.rows || [];
  const summary = sheet.summary || {};
  const leaveStatus = sheet.leaveStatus || {};

  // Peach Header Box matching Reference Image 1 (#F8CBAD)
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.8);
  doc.setFillColor(248, 203, 173);
  doc.rect(marginX, 20, contentW, 22, 'FD');
  doc.rect(marginX, 42, contentW, 20, 'FD');

  doc.setFont('Arial', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(0, 0, 0);
  doc.text(`Contractor Name :  ${String(h.contractorName || '').toUpperCase()}`, pageWidth / 2, 34.5, {
    align: 'center',
  });

  doc.setFont('Arial', 'normal');
  doc.setFontSize(10);
  doc.text(h.periodHeading || `Attendance Sheet for ${h.fromDate || ''} To ${h.toDate || ''}`, pageWidth / 2, 55, {
    align: 'center',
  });

  // Grid Columns & Body Rows
  const columns = [
    'Sr. No.',
    'Date',
    'Day',
    'Present /\nAbsent',
    ...projectCols.map((p) => p.label),
    'Remarks',
  ];

  const bodyRows = rows.map((r) => [
    String(r.srNo),
    r.date,
    r.day,
    r.status || '',
    ...projectCols.map((p) => r.projectValues?.[p.id] ?? ''),
    '',
  ]);

  const totalsRowIndex = bodyRows.length;
  bodyRows.push([
    { content: 'Total Days', colSpan: 3, styles: { halign: 'center', fontStyle: 'bold' } },
    String(summary.totalDays ?? 0),
    ...projectCols.map((p) => String(sheet.projectTotals?.[p.id] ?? 0)),
    '',
  ]);

  const colStyles = {
    0: { halign: 'center', cellWidth: 34 },
    1: { halign: 'center', cellWidth: 56 },
    2: { halign: 'center', cellWidth: 58 },
    3: { halign: 'center', cellWidth: 46, fontStyle: 'bold' },
  };
  projectCols.forEach((_, idx) => {
    colStyles[4 + idx] = { halign: 'center' };
  });
  colStyles[4 + projectCols.length] = { halign: 'left', cellWidth: 110 };

  autoTable(doc, {
    startY: 62,
    margin: { left: marginX, right: marginX, bottom: 18 },
    head: [columns],
    body: bodyRows,
    theme: 'grid',
    showHead: 'everyPage',
    styles: {
      font: 'Arial',
      fontSize: projectCols.length > 8 ? 6.8 : 7.5,
      cellPadding: { top: 2.2, right: 2.5, bottom: 2.2, left: 2.5 },
      lineColor: [0, 0, 0],
      lineWidth: 0.55,
      textColor: [0, 0, 0],
      valign: 'middle',
      fillColor: [255, 255, 255],
    },
    headStyles: {
      font: 'Arial',
      fillColor: [204, 255, 255], // Cyan #CCFFFF
      textColor: [0, 0, 0],
      fontStyle: 'bold',
      halign: 'center',
      fontSize: 7.6,
      lineColor: [0, 0, 0],
      lineWidth: 0.65,
    },
    columnStyles: colStyles,
    didParseCell(hookData) {
      if (hookData.section !== 'body') return;
      if (hookData.row.index === totalsRowIndex) {
        hookData.cell.styles.fillColor = [255, 255, 255];
        hookData.cell.styles.fontStyle = 'bold';
        return;
      }
      if (rows[hookData.row.index]?.isWeeklyOff) {
        hookData.cell.styles.fillColor = [191, 191, 191]; // Medium grey #BFBFBF across entire row
      }
    },
  });

  // Summary + 3-block Bottom Section
  let curY = (doc.lastAutoTable?.finalY || 420) + 10;
  const neededBottomH = 180;
  if (curY + neededBottomH + 18 > pageHeight) {
    doc.addPage();
    curY = 22;
  }

  // Left & Right Summary Boxes (Paid Leave & LOP always visible; UL/OL only when configured > 0)
  const leftSummaryRows = [
    ['P', 'Present Days', summary.presentDays ?? 0],
    ['W/OFF', 'Weekly OFF', summary.weeklyOffDays ?? 0],
    ['H', 'Holiday', summary.holidayDays ?? 0],
  ];
  const rightSummaryRows =
    Array.isArray(summary.leaveSummaryRows) && summary.leaveSummaryRows.length > 0
      ? summary.leaveSummaryRows.map((r) => [r.code, r.label, r.value ?? 0])
      : [
          ['L', 'Paid Leave', summary.paidLeaveDays ?? 0],
          ...(summary.showMenstrualLeave
            ? [['UL', 'Menstrual Leave', summary.menstrualLeaveDays ?? 0]]
            : []),
          ...(summary.showOptionalLeave
            ? [['OL', 'Optional Leave', summary.optionalLeaveDays ?? 0]]
            : []),
          ['A', 'LOP', summary.lopDays ?? 0],
        ];

  const summaryW = Math.min(240, contentW * 0.42);
  const leftSummaryH = drawReferenceSummaryTable(doc, {
    x: marginX + 18,
    y: curY,
    width: summaryW,
    rows: leftSummaryRows,
  });

  const rightSummaryH = drawReferenceSummaryTable(doc, {
    x: pageWidth - marginX - summaryW - 18,
    y: curY,
    width: summaryW,
    rows: rightSummaryRows,
  });

  curY += Math.max(leftSummaryH, rightSummaryH) + 10;

  // Bottom 3 Aligned Blocks: Prepared By | Leave Status | Authorised By
  const blockW = contentW / 3;
  drawReferenceSignatureBlock(doc, {
    x: marginX,
    y: curY,
    width: blockW,
    title: 'Prepared By',
    name: sheet.preparedBy?.name,
    designation: sheet.preparedBy?.designation,
    date: sheet.preparedBy?.date || h.generatedDate,
    isMissing: false,
  });

  drawReferenceLeaveStatusBlock(doc, {
    x: marginX + blockW,
    y: curY,
    width: blockW,
    leaveStatus,
  });

  drawReferenceSignatureBlock(doc, {
    x: marginX + blockW * 2,
    y: curY,
    width: blockW,
    title: 'Authorised By',
    name: sheet.authorisedBy?.name,
    designation: sheet.authorisedBy?.designation,
    date: sheet.authorisedBy?.date || h.generatedDate,
    isMissing: Boolean(sheet.authorisedBy?.isMissing),
  });

  const safeEmp = String(h.employeeName || 'Employee').replace(/[^a-zA-Z0-9_-]+/g, '_');
  doc.save(`Attendance_${safeEmp}_${h.rawFromDate || ''}_${h.rawToDate || ''}.pdf`);
}
