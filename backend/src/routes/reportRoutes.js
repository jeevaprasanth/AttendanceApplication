import express from 'express';
import ExcelJS from 'exceljs';
import { store } from '../db/dataStore.js';
import { requireAuth, requirePasswordChanged, requireRole } from '../middleware/auth.js';
import {
  isAttendedStatus,
  normalizeAttendanceStatus,
  formatLocalDate,
  buildMonthlyCalendarAndStats,
} from '../utils/attendanceCalendar.js';
import {
  buildContractorAttendanceSheet,
  generateContractorExcelBuffer,
} from '../services/contractorReportService.js';

const router = express.Router();

function isValidIsoDate(val) {
  const s = String(val || '').trim();
  const match = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === d;
}

function formatDmy(iso) {
  const s = String(iso || '').trim();
  const match = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : s;
}

function validatePersonalDailyRange(fromDate, toDate) {
  const from = fromDate ? String(fromDate).trim() : '';
  const to = toDate ? String(toDate).trim() : '';
  if (!from && !to) return { fromDate: '', toDate: '' };
  if (!from || !to) {
    return { error: 'Both From Date and To Date are required.' };
  }
  if (!isValidIsoDate(from) || !isValidIsoDate(to)) {
    return { error: 'Please provide valid From Date and To Date.' };
  }
  if (from > to) {
    return { error: 'From Date cannot be greater than To Date.' };
  }
  return { fromDate: from, toDate: to };
}

async function buildReport(type, { date, month, userId, projectId, departmentId }) {
  const [users, departments, projects, attendance, leaves, holidays] = await Promise.all([
    store.getUsers(),
    store.getDepartments(),
    store.getProjects(),
    store.getAttendance(),
    store.getLeaveRequests(),
    store.getHolidays(),
  ]);

  const employees = users.filter((u) => u.role_name === 'USER');
  const todayStr = formatLocalDate(new Date());
  const dates = [...new Set(attendance.map((a) => a.attendance_date))].sort();
  const latestDate = date || dates[dates.length - 1] || todayStr;
  const targetMonth = /^\d{4}-\d{2}$/.test(String(month || ''))
    ? String(month)
    : latestDate.slice(0, 7);

  switch (type) {
    case 'daily': {
      let rows = attendance.filter((a) => a.attendance_date === latestDate);
      if (departmentId) rows = rows.filter((r) => r.department_id === Number(departmentId));
      if (projectId) rows = rows.filter((r) => r.assigned_project_id === Number(projectId));
      return {
        title: `Daily Attendance Report (${latestDate})`,
        columns: [
          'PS Number',
          'Employee Name',
          'Department',
          'Project',
          'Date',
          'Punch In',
          'Punch Out',
          'Hours',
          'Status',
        ],
        rows: rows.map((r) => [
          r.ps_number,
          r.employee_name,
          r.department_name,
          r.project_name || '-',
          r.attendance_date,
          r.punch_in_time || '-',
          r.punch_out_time || '-',
          Number(r.total_working_hours || 0).toFixed(2),
          normalizeAttendanceStatus(r.attendance_status),
        ]),
      };
    }

    case 'weekly': {
      const weekDates = dates.slice(-5);
      const weekRows = attendance.filter((a) => weekDates.includes(a.attendance_date));
      return {
        title: `Weekly Attendance Report (${weekDates[0] || ''} to ${weekDates[weekDates.length - 1] || ''})`,
        columns: ['PS Number', 'Employee Name', 'Department', 'Present Days', 'Absent/Leave', 'Total Hours'],
        rows: employees.map((u) => {
          const uRows = weekRows.filter((r) => r.user_id === u.id);
          return [
            u.ps_number,
            u.employee_name,
            u.department_name,
            uRows.filter((r) => isAttendedStatus(r.attendance_status)).length,
            uRows.filter((r) => ['Absent', 'On Leave'].includes(r.attendance_status)).length,
            uRows.reduce((s, r) => s + Number(r.total_working_hours || 0), 0).toFixed(2),
          ];
        }),
      };
    }

    case 'monthly': {
      return {
        title: `Monthly Attendance Summary Report (${targetMonth})`,
        columns: [
          'PS Number',
          'Employee Name',
          'Department',
          'Total Working Days',
          'Total Present Days',
          'Total Absent Days',
          'Total Leave Days',
          'Total Weekly Off Days',
          'Total Hours',
          'Attendance Percentage',
        ],
        rows: employees.map((u) => {
          const cal = buildMonthlyCalendarAndStats({
            monthStr: targetMonth,
            employee: u,
            attendanceRecords: attendance,
            leaveRequests: leaves,
            holidays,
            todayStr,
          });
          const s = cal.summary;
          return [
            u.ps_number,
            u.employee_name,
            u.department_name,
            s.totalWorkingDays,
            s.totalPresentDays,
            s.totalAbsentDays,
            s.totalLeaveDays,
            s.totalWeeklyOffDays,
            s.totalHours.toFixed(2),
            `${s.attendancePercentage}%`,
          ];
        }),
      };
    }

    case 'user': {
      const target = employees.find((u) => u.id === Number(userId)) || employees[0];
      const uRows = target ? attendance.filter((a) => a.user_id === target.id) : [];
      return {
        title: `User-wise Attendance Report — ${target ? `${target.employee_name} (${target.ps_number})` : ''}`,
        columns: ['Date', 'Punch In', 'Punch Out', 'Working Hours', 'Status'],
        rows: uRows.map((r) => [
          r.attendance_date,
          r.punch_in_time || '-',
          r.punch_out_time || '-',
          Number(r.total_working_hours || 0).toFixed(2),
          normalizeAttendanceStatus(r.attendance_status),
        ]),
      };
    }

    case 'project': {
      return {
        title: 'Project-wise Attendance Report',
        columns: ['Project Code', 'Project Name', 'Status', 'Team Size', 'Present Records', 'Total Hours', 'Attendance %'],
        rows: projects.map((p) => {
          const pUsers = employees.filter((u) => u.assigned_project_id === p.id);
          const ids = new Set(pUsers.map((u) => u.id));
          const pRows = attendance.filter((a) => ids.has(a.user_id));
          const present = pRows.filter((r) => isAttendedStatus(r.attendance_status)).length;
          const hrs = pRows.reduce((s, r) => s + Number(r.total_working_hours || 0), 0).toFixed(1);
          const pct = pRows.length ? ((present / pRows.length) * 100).toFixed(1) + '%' : '0%';
          return [p.project_code, p.project_name, p.project_status, pUsers.length, present, hrs, pct];
        }),
      };
    }

    case 'department': {
      return {
        title: 'Department-wise Attendance Report',
        columns: ['Code', 'Department', 'Employees', 'Present Records', 'Absent/Leave', 'Total Hours', 'Attendance %'],
        rows: departments.filter((d) => d.code !== 'ADM').map((d) => {
          const dUsers = employees.filter((u) => u.department_id === d.id);
          const ids = new Set(dUsers.map((u) => u.id));
          const dRows = attendance.filter((a) => ids.has(a.user_id));
          const present = dRows.filter((r) => isAttendedStatus(r.attendance_status)).length;
          const absLeave = dRows.filter((r) => ['Absent', 'On Leave'].includes(r.attendance_status)).length;
          const hrs = dRows.reduce((s, r) => s + Number(r.total_working_hours || 0), 0).toFixed(1);
          const pct = dRows.length ? ((present / dRows.length) * 100).toFixed(1) + '%' : '0%';
          return [d.code, d.name, dUsers.length, present, absLeave, hrs, pct];
        }),
      };
    }

    case 'leave': {
      return {
        title: 'Enterprise Leave Report',
        columns: ['PS Number', 'Employee Name', 'Department', 'Leave Type', 'Start Date', 'End Date', 'Days', 'Status', 'Reviewed By'],
        rows: leaves.map((l) => [
          l.ps_number, l.employee_name, l.department_name, l.leave_type,
          l.start_date, l.end_date, l.days_count, l.status, l.reviewer_name || '-',
        ]),
      };
    }

    default:
      return buildReport('monthly', { date, month, userId, projectId, departmentId });
  }
}

async function buildPersonalReport(type, user, { date, month, fromDate, toDate }) {
  const hasRange = Boolean(fromDate && toDate);
  const attendanceQuery = { userId: user.id };
  if (type === 'daily') {
    if (hasRange) {
      attendanceQuery.startDate = fromDate;
      attendanceQuery.endDate = toDate;
    } else if (date) {
      attendanceQuery.date = date;
    }
  }

  const [myAttendance, myLeaves, holidays] = await Promise.all([
    store.getAttendance(attendanceQuery),
    store.getLeaveRequests({ userId: user.id }),
    store.getHolidays(),
  ]);

  const todayStr = formatLocalDate(new Date());
  const dates = [...new Set(myAttendance.map((a) => a.attendance_date))].sort();
  const targetDate = date || dates[dates.length - 1] || todayStr;

  switch (type) {
    case 'daily': {
      const period = hasRange ? `${formatDmy(fromDate)} to ${formatDmy(toDate)}` : null;
      return {
        title: hasRange
          ? 'My Daily Attendance Report'
          : `My Daily Attendance Report${date ? ` (${targetDate})` : ''}`,
        ...(period ? { period } : {}),
        columns: ['Date', 'Punch In', 'Punch Out', 'Working Hours', 'Status'],
        rows: myAttendance.map((r) => [
          r.attendance_date,
          r.punch_in_time || '-',
          r.punch_out_time || '-',
          Number(r.total_working_hours || 0).toFixed(2),
          normalizeAttendanceStatus(r.attendance_status),
        ]),
      };
    }

    case 'weekly': {
      const weekDates = dates.slice(-5);
      const weekRows = myAttendance.filter((a) => weekDates.includes(a.attendance_date));
      return {
        title: `My Weekly Attendance Report (${weekDates[0] || ''} to ${weekDates[weekDates.length - 1] || ''})`,
        columns: ['Date', 'Punch In', 'Punch Out', 'Hours', 'Status'],
        rows: weekRows.map((r) => [
          r.attendance_date,
          r.punch_in_time || '-',
          r.punch_out_time || '-',
          Number(r.total_working_hours || 0).toFixed(2),
          normalizeAttendanceStatus(r.attendance_status),
        ]),
      };
    }

    case 'leave': {
      return {
        title: `My Leave History Report — ${user.employee_name}`,
        columns: ['Leave Type', 'Start Date', 'End Date', 'Days', 'Reason', 'Status', 'Reviewed By'],
        rows: myLeaves.map((l) => [
          l.leave_type,
          l.start_date,
          l.end_date,
          l.days_count,
          l.reason,
          l.status,
          l.reviewer_name || '-',
        ]),
      };
    }

    case 'monthly':
    default: {
      const monthKeys = new Set([todayStr.slice(0, 7)]);
      if (month && /^\d{4}-\d{2}$/.test(month)) {
        monthKeys.clear();
        monthKeys.add(month);
      } else {
        for (const r of myAttendance) {
          monthKeys.add(String(r.attendance_date).slice(0, 7));
        }
        for (const l of myLeaves.filter((lv) => lv.status === 'Approved')) {
          monthKeys.add(String(l.start_date).slice(0, 7));
        }
      }
      const sortedMonths = [...monthKeys].sort((a, b) => b.localeCompare(a));

      return {
        title: `My Monthly Attendance Summary — ${user.employee_name}`,
        columns: [
          'Month',
          'Total Working Days',
          'Total Present Days',
          'Total Absent Days',
          'Total Leave Days',
          'Total Weekly Off Days',
          'Total Hours',
          'Attendance Percentage',
        ],
        rows: sortedMonths.map((ym) => {
          const cal = buildMonthlyCalendarAndStats({
            monthStr: ym,
            employee: user,
            attendanceRecords: myAttendance,
            leaveRequests: myLeaves,
            holidays,
            todayStr,
          });
          const s = cal.summary;
          return [
            ym,
            s.totalWorkingDays,
            s.totalPresentDays,
            s.totalAbsentDays,
            s.totalLeaveDays,
            s.totalWeeklyOffDays,
            s.totalHours.toFixed(2),
            `${s.attendancePercentage}%`,
          ];
        }),
      };
    }
  }
}

async function loadContractorSheetData({ userId, fromDate, toDate }) {
  if (!userId || !fromDate || !toDate) {
    throw Object.assign(new Error('Employee, From Date, and To Date are all required.'), { statusCode: 400 });
  }
  if (!isValidIsoDate(fromDate) || !isValidIsoDate(toDate) || toDate < fromDate) {
    throw Object.assign(
      new Error('Valid Date Range is required (To Date cannot be earlier than From Date).'),
      { statusCode: 400 }
    );
  }

  const empId = Number(userId);
  if (!Number.isInteger(empId) || empId <= 0) {
    throw Object.assign(new Error('Invalid Employee ID.'), { statusCode: 400 });
  }

  const [employee, allUsers, projects, attendanceRecords, leaveRequests, holidays, weeklyOffConfig] =
    await Promise.all([
      store.getUserById(empId),
      store.getUsers(),
      store.getAllProjectsForReport(),
      store.getAttendance({ userId: empId, startDate: fromDate, endDate: toDate }),
      store.getLeaveRequests({ userId: empId }),
      store.getHolidays(),
      store.getWeeklyOffConfig(),
    ]);

  if (!employee) {
    throw Object.assign(new Error('Selected employee not found.'), { statusCode: 404 });
  }

  return buildContractorAttendanceSheet({
    employee,
    allUsers,
    projects,
    attendanceRecords,
    leaveRequests,
    holidays,
    weeklyOffConfig,
    fromDate,
    toDate,
    todayStr: formatLocalDate(new Date()),
  });
}

router.get('/weekly-off-config', requireAuth, requirePasswordChanged, requireRole('ADMIN'), async (_req, res) => {
  try {
    const config = await store.getWeeklyOffConfig();
    res.json({ config });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/weekly-off-config', requireAuth, requirePasswordChanged, requireRole('ADMIN'), async (req, res) => {
  try {
    const { weekdays = [0], saturdayOrdinals = [2, 4] } = req.body || {};
    const config = await store.updateWeeklyOffConfig({
      weekdays,
      saturdayOrdinals,
      updatedBy: req.user.id,
    });
    res.json({ config });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.get('/contractor-sheet', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const isAdmin = req.user.role_name === 'ADMIN';
    const requestedUserId = req.query.userId;
    if (!isAdmin && requestedUserId && Number(requestedUserId) !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden: You can only access your own attendance records.' });
    }
    const targetUserId = isAdmin ? requestedUserId : req.user.id;
    const { fromDate, toDate } = req.query;
    const sheet = await loadContractorSheetData({ userId: targetUserId, fromDate, toDate });
    res.json(sheet);
  } catch (err) {
    res.status(err?.statusCode || 500).json({ error: err.message });
  }
});

router.get(
  '/contractor-sheet/excel',
  requireAuth,
  requirePasswordChanged,
  async (req, res) => {
    try {
      const isAdmin = req.user.role_name === 'ADMIN';
      const requestedUserId = req.query.userId;
      if (!isAdmin && requestedUserId && Number(requestedUserId) !== req.user.id) {
        return res.status(403).json({ error: 'Forbidden: You can only access your own attendance records.' });
      }
      const targetUserId = isAdmin ? requestedUserId : req.user.id;
      const { fromDate, toDate } = req.query;
      const sheet = await loadContractorSheetData({ userId: targetUserId, fromDate, toDate });
      const buffer = await generateContractorExcelBuffer(sheet);
      const safeName = String(sheet.header?.employeeName || 'Employee').replace(/[^a-zA-Z0-9_-]+/g, '_');
      const filename = `Attendance_${safeName}_${fromDate}_to_${toDate}.xlsx`;

      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(buffer);
    } catch (err) {
      res.status(err?.statusCode || 500).json({ error: err.message });
    }
  }
);

router.get('/', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const isAdmin = req.user.role_name === 'ADMIN';
    const { type = 'monthly', date, month, userId, projectId, departmentId, fromDate, toDate } = req.query;

    if (!isAdmin && userId && Number(userId) !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden: You can only access your own attendance records.' });
    }

    let validatedRange = { fromDate: '', toDate: '' };
    if (!isAdmin && type === 'daily' && (fromDate || toDate)) {
      validatedRange = validatePersonalDailyRange(fromDate, toDate);
      if (validatedRange.error) {
        return res.status(400).json({ error: validatedRange.error });
      }
    }

    const report = isAdmin
      ? await buildReport(type, { date, month, userId, projectId, departmentId })
      : await buildPersonalReport(type, req.user, {
          date,
          month,
          fromDate: validatedRange.fromDate,
          toDate: validatedRange.toDate,
        });
    res.json(report);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/export/excel', requireAuth, requirePasswordChanged, async (req, res) => {
  try {
    const isAdmin = req.user.role_name === 'ADMIN';
    const { type = 'monthly', date, month, userId, projectId, departmentId, fromDate, toDate } = req.query;

    if (!isAdmin && userId && Number(userId) !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden: You can only access your own attendance records.' });
    }

    let validatedRange = { fromDate: '', toDate: '' };
    if (!isAdmin && type === 'daily' && (fromDate || toDate)) {
      validatedRange = validatePersonalDailyRange(fromDate, toDate);
      if (validatedRange.error) {
        return res.status(400).json({ error: validatedRange.error });
      }
    }

    const report = isAdmin
      ? await buildReport(type, { date, month, userId, projectId, departmentId })
      : await buildPersonalReport(type, req.user, {
          date,
          month,
          fromDate: validatedRange.fromDate,
          toDate: validatedRange.toDate,
        });

    const wb = new ExcelJS.Workbook();
    wb.creator = 'Enterprise Attendance System';
    const ws = wb.addWorksheet('Report');
    ws.addRow([report.title]);
    ws.getRow(1).font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FF081B4B' } };
    if (report.period) {
      ws.addRow([`Period: ${report.period}`]);
    }
    ws.addRow([`Generated on ${new Date().toLocaleString()}`]);
    ws.addRow([]);

    const header = ws.addRow(report.columns);
    header.eachCell((cell) => {
      cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF081B4B' } };
    });

    for (const r of report.rows) {
      const row = ws.addRow(r);
      row.font = { name: 'Calibri', size: 11 };
    }
    ws.columns.forEach((c) => { c.width = 20; });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="Attendance_${type}_Report.xlsx"`);
    await wb.xlsx.write(res);
    res.end();
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
