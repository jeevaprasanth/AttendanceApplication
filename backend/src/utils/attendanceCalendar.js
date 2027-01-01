export const ATTENDED_STATUSES = ['On Time', 'Present', 'Late', 'Early Exit', 'Early Logout'];

export function isAttendedStatus(status) {
  return ATTENDED_STATUSES.includes(status);
}

export function normalizeAttendanceStatus(status) {
  if (!status) return status;
  return ATTENDED_STATUSES.includes(status) ? 'Present' : status;
}

export function timeToMinutes(t) {
  if (!t) return 0;
  const [hh, mm] = String(t).split(':').map(Number);
  return (hh || 0) * 60 + (mm || 0);
}

export function formatLocalDate(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatLocalTime(d = new Date()) {
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function isCompletedAttendance(att) {
  if (!att) return false;
  if (!isAttendedStatus(att.attendance_status)) return false;
  // Support DPR-based attendance records (which may not have punch_in_time / punch_out_time)
  if (
    att.is_dpr === true ||
    att.remarks === 'DPR Submitted' ||
    String(att.id || '').startsWith('dpr-')
  ) {
    return true;
  }
  return Boolean(att.punch_in_time && att.punch_out_time);
}

/**
 * Shared Company Weekly Off pattern (resets every calendar month):
 * - Monday–Friday = Working Days
 * - 1st, 3rd, and 5th Saturdays = Working Days
 * - 2nd and 4th Saturdays = Weekly Off
 * - All Sundays = Weekly Off
 */
export function getWeeklyOffInfo(year, month1Based, dayOfMonth) {
  const dateObj = new Date(year, month1Based - 1, dayOfMonth);
  const dow = dateObj.getDay(); // 0 = Sun, 6 = Sat
  if (dow === 0) {
    return { isWeeklyOff: true, reason: 'Sunday Weekly Off', weekday: dow };
  }
  if (dow === 6) {
    const satOrdinal = Math.ceil(dayOfMonth / 7);
    if (satOrdinal === 2) {
      return { isWeeklyOff: true, reason: '2nd Saturday Weekly Off', weekday: dow };
    }
    if (satOrdinal === 4) {
      return { isWeeklyOff: true, reason: '4th Saturday Weekly Off', weekday: dow };
    }
    return { isWeeklyOff: false, reason: null, weekday: dow };
  }
  return { isWeeklyOff: false, reason: null, weekday: dow };
}

export function buildMonthCalendarSchedule({
  monthStr,
  holidays = [],
  gujaratHolidays = [],
  todayStr = formatLocalDate(new Date()),
}) {
  const safeMonth = /^\d{4}-\d{2}$/.test(String(monthStr || ''))
    ? String(monthStr)
    : todayStr.slice(0, 7);
  const [year, month] = safeMonth.split('-').map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();

  const holidayListMap = new Map();
  for (const h of holidays) {
    const key = String(h.holiday_date).slice(0, 10);
    if (!key.startsWith(safeMonth)) continue;
    if (!holidayListMap.has(key)) holidayListMap.set(key, []);
    holidayListMap.get(key).push(h);
  }
  const holidayMap = new Map([...holidayListMap.entries()].map(([k, list]) => [k, list[0]]));

  const gujaratMap = new Map();
  for (const gh of gujaratHolidays) {
    const key = String(gh.holiday_date).slice(0, 10);
    if (!key.startsWith(safeMonth)) continue;
    gujaratMap.set(key, gh);
  }

  let weeklyOffDays = 0;
  let officialHolidayDays = 0;
  let totalMonthlyWorkingDays = 0;
  let completedCalendarWorkingDays = 0;
  const daySlots = [];

  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const weeklyOff = getWeeklyOffInfo(year, month, d);
    const holidaysForDay = holidayListMap.get(dateStr) || [];
    const officialHoliday = holidaysForDay[0] || holidayMap.get(dateStr) || null;
    const gujHoliday = gujaratMap.get(dateStr) || null;
    const isWorkingDay = !weeklyOff.isWeeklyOff && !officialHoliday;

    if (weeklyOff.isWeeklyOff) {
      weeklyOffDays += 1;
    } else if (officialHoliday) {
      officialHolidayDays += 1;
    } else {
      totalMonthlyWorkingDays += 1;
      if (dateStr < todayStr) {
        completedCalendarWorkingDays += 1;
      }
    }

    daySlots.push({
      day: d,
      dateStr,
      weeklyOff,
      holidaysForDay,
      officialHoliday,
      gujHoliday,
      isWorkingDay,
    });
  }

  return {
    safeMonth,
    year,
    month,
    daysInMonth,
    holidayListMap,
    weeklyOffDays,
    officialHolidayDays,
    uniqueCompanyHolidays: holidayListMap.size,
    totalMonthlyWorkingDays,
    completedCalendarWorkingDays,
    daySlots,
  };
}

export function buildMonthlyCalendarAndStats({
  monthStr,
  employee,
  attendanceRecords = [],
  leaveRequests = [],
  holidays = [],
  gujaratHolidays = [],
  todayStr = formatLocalDate(new Date()),
}) {
  const schedule = buildMonthCalendarSchedule({ monthStr, holidays, gujaratHolidays, todayStr });
  const {
    safeMonth,
    daysInMonth,
    holidayListMap,
    weeklyOffDays,
    officialHolidayDays,
    totalMonthlyWorkingDays,
    daySlots,
  } = schedule;

  const empId = Number(employee?.id || 0);
  const attMap = new Map();
  for (const a of attendanceRecords) {
    if (empId && Number(a.user_id) !== empId) continue;
    const dKey = String(a.attendance_date || '').slice(0, 10);
    if (!dKey.startsWith(safeMonth)) continue;
    const prev = attMap.get(dKey);
    if (!prev || (!isCompletedAttendance(prev) && isCompletedAttendance(a))) {
      attMap.set(dKey, a);
    }
  }

  const approvedLeaves = leaveRequests.filter(
    (l) => (!empId || Number(l.user_id) === empId) && l.status === 'Approved'
  );
  const pendingLeaves = leaveRequests.filter(
    (l) => (!empId || Number(l.user_id) === empId) && l.status === 'Pending'
  );

  const joiningDate = employee?.joining_date ? String(employee.joining_date).slice(0, 10) : null;

  let completedEligibleWorkingDays = 0;
  let presentDays = 0;
  let presentOnCompletedDays = 0;
  let approvedLeaveDays = 0;
  let elapsedApprovedLeaveDays = 0;
  let totalHours = 0;

  const days = [];

  for (const slot of daySlots) {
    const { day: d, dateStr, weeklyOff, holidaysForDay, officialHoliday, gujHoliday, isWorkingDay } = slot;
    const att = attMap.get(dateStr) || null;
    const dayApprovedLeaves = approvedLeaves.filter((l) => l.start_date <= dateStr && dateStr <= l.end_date);
    const leave = dayApprovedLeaves[0] || null;
    const pendingLeave = pendingLeaves.find((l) => l.start_date <= dateStr && dateStr <= l.end_date) || null;

    const isJoinedByDate = !joiningDate || dateStr >= joiningDate;
    const isCompletedPastDay = isWorkingDay && dateStr < todayStr && isJoinedByDate;
    const isEligibleUpToToday = isWorkingDay && dateStr <= todayStr && isJoinedByDate;

    if (isCompletedPastDay) {
      completedEligibleWorkingDays += 1;
    }

    const hasCompletedAtt = isCompletedAttendance(att);
    const isHalfDayLeave = Boolean(
      leave && leave.start_date === leave.end_date && Number(leave.days_count) === 0.5
    );
    const leaveWeight = isHalfDayLeave ? 0.5 : 1;

    let category = 'upcoming';
    let statusLabel = 'Working Day';

    if (isEligibleUpToToday && hasCompletedAtt) {
      presentDays += 1;
      if (isCompletedPastDay) presentOnCompletedDays += 1;
      totalHours += Number(att.total_working_hours || 0);
      category = 'present';
      statusLabel = 'Present';
    } else if (isWorkingDay && ((att && att.attendance_status === 'On Leave') || leave)) {
      approvedLeaveDays += leaveWeight;
      if (isCompletedPastDay) elapsedApprovedLeaveDays += leaveWeight;
      category = 'leave';
      statusLabel = 'Approved Leave';
    } else if (weeklyOff.isWeeklyOff) {
      category = 'weekly_off';
      statusLabel = weeklyOff.reason;
    } else if (officialHoliday) {
      category = 'holiday';
      statusLabel = officialHoliday.holiday_name;
    } else if (isCompletedPastDay) {
      category = 'absent';
      statusLabel = 'Absent';
    } else if (att && att.punch_in_time && !att.punch_out_time && dateStr <= todayStr && isWorkingDay) {
      statusLabel = 'Punched In (Pending Out)';
    }

    days.push({
      date: dateStr,
      day: d,
      weekday: weeklyOff.weekday,
      isWeeklyOff: weeklyOff.isWeeklyOff,
      weeklyOffReason: weeklyOff.reason,
      officialHoliday: officialHoliday
        ? {
            id: officialHoliday.id,
            holiday_name: officialHoliday.holiday_name,
            holiday_date: officialHoliday.holiday_date,
            description: officialHoliday.description,
            holiday_type: officialHoliday.holiday_type || 'COMPANY',
          }
        : null,
      holidays: holidaysForDay.map((h) => ({
        id: h.id,
        holiday_name: h.holiday_name,
        holiday_date: h.holiday_date,
        description: h.description,
        holiday_type: h.holiday_type || 'COMPANY',
      })),
      gujaratHoliday: gujHoliday
        ? {
            holiday_name: gujHoliday.holiday_name,
            holiday_date: gujHoliday.holiday_date,
            description: gujHoliday.description,
            isObservedAsCompanyHoliday: Boolean(officialHoliday),
          }
        : null,
      category,
      statusLabel,
      hasAttendanceRecord: Boolean(att),
      recordedProjectName: att?.recorded_project_name || null,
      punchInTime: att?.punch_in_time || null,
      punchOutTime: att?.punch_out_time || null,
      workingHours: att ? Number(att.total_working_hours || 0) : 0,
      attendanceStatus: att?.attendance_status ? normalizeAttendanceStatus(att.attendance_status) : statusLabel,
      leaveDetails: leave
        ? {
            id: leave.id,
            leave_type: leave.leave_type,
            start_date: leave.start_date,
            end_date: leave.end_date,
            days_count: leave.days_count,
            reason: leave.reason,
            status: leave.status,
          }
        : null,
      pendingLeaveDetails: pendingLeave
        ? {
            id: pendingLeave.id,
            leave_type: pendingLeave.leave_type,
            start_date: pendingLeave.start_date,
            end_date: pendingLeave.end_date,
            days_count: pendingLeave.days_count,
            reason: pendingLeave.reason,
            status: pendingLeave.status,
          }
        : null,
    });
  }

  const totalWorkingDays = totalMonthlyWorkingDays;
  const absentDays = Math.max(0, completedEligibleWorkingDays - presentOnCompletedDays - elapsedApprovedLeaveDays);
  const leaveDays = Number(approvedLeaveDays.toFixed(1));
  const attendancePercentage =
    totalWorkingDays > 0
      ? Number(Math.min(100, (presentDays / totalWorkingDays) * 100).toFixed(1))
      : 0;

  return {
    month: safeMonth,
    daysInMonth,
    summary: {
      totalWorkingDays,
      totalPresentDays: presentDays,
      totalAbsentDays: absentDays,
      totalLeaveDays: leaveDays,
      totalWeeklyOffDays: weeklyOffDays,
      totalOfficialHolidays: officialHolidayDays,
      totalUniqueCompanyHolidays: holidayListMap.size,
      totalHours: Number(totalHours.toFixed(2)),
      attendancePercentage,
    },
    days,
  };
}

export function buildAllUsersMonthlyCalendar({
  monthStr,
  employees = [],
  attendanceRecords = [],
  leaveRequests = [],
  holidays = [],
  gujaratHolidays = [],
  todayStr = formatLocalDate(new Date()),
}) {
  const schedule = buildMonthCalendarSchedule({ monthStr, holidays, gujaratHolidays, todayStr });
  const {
    safeMonth,
    daysInMonth,
    holidayListMap,
    weeklyOffDays,
    totalMonthlyWorkingDays,
    completedCalendarWorkingDays,
    daySlots,
  } = schedule;

  const eligibleEmployees = employees.filter(
    (u) => u.role_name === 'USER' && u.user_status === 'Active'
  );

  // Index attendance uniquely by (user_id, dateStr), preferring completed records
  const attByUserDate = new Map();
  for (const a of attendanceRecords) {
    const dKey = String(a.attendance_date || '').slice(0, 10);
    if (!dKey.startsWith(safeMonth)) continue;
    const key = `${Number(a.user_id)}|${dKey}`;
    const prev = attByUserDate.get(key);
    if (!prev || (!isCompletedAttendance(prev) && isCompletedAttendance(a))) {
      attByUserDate.set(key, a);
    }
  }

  const approvedLeavesByUser = new Map();
  const pendingLeavesByUser = new Map();
  for (const l of leaveRequests) {
    const uid = Number(l.user_id);
    if (l.status === 'Approved') {
      if (!approvedLeavesByUser.has(uid)) approvedLeavesByUser.set(uid, []);
      approvedLeavesByUser.get(uid).push(l);
    } else if (l.status === 'Pending') {
      if (!pendingLeavesByUser.has(uid)) pendingLeavesByUser.set(uid, []);
      pendingLeavesByUser.get(uid).push(l);
    }
  }

  let totalActualEmployeePresentDays = 0;
  let totalApprovedLeaveEmployeeDays = 0;
  let totalHours = 0;

  const days = [];

  for (const slot of daySlots) {
    const { day: d, dateStr, weeklyOff, holidaysForDay, officialHoliday, gujHoliday, isWorkingDay } = slot;
    const isCompanyNonWorking = !isWorkingDay;
    const isPastCompletedDate = dateStr < todayStr;
    const isUpToToday = dateStr <= todayStr;

    const presentList = [];
    const absentList = [];
    const approvedLeaveList = [];
    const pendingLeaveList = [];

    for (const emp of eligibleEmployees) {
      const empId = Number(emp.id);
      const joiningDate = emp.joining_date ? String(emp.joining_date).slice(0, 10) : null;
      const isJoinedByDate = !joiningDate || dateStr >= joiningDate;
      const att = attByUserDate.get(`${empId}|${dateStr}`) || null;
      const empApproved = (approvedLeavesByUser.get(empId) || []).find(
        (l) => l.start_date <= dateStr && dateStr <= l.end_date
      ) || null;
      const empPending = (pendingLeavesByUser.get(empId) || []).find(
        (l) => l.start_date <= dateStr && dateStr <= l.end_date
      ) || null;

      const hasCompletedAtt = isCompletedAttendance(att);

      const baseEmp = {
        id: empId,
        ps_number: emp.ps_number,
        employee_name: emp.employee_name,
        department_name: emp.department_name || '',
        designation: emp.designation || '',
      };

      if (isWorkingDay && isUpToToday && isJoinedByDate && hasCompletedAtt) {
        totalActualEmployeePresentDays += 1;
        totalHours += Number(att.total_working_hours || 0);
        presentList.push({
          ...baseEmp,
          punchInTime: att.punch_in_time || null,
          punchOutTime: att.punch_out_time || null,
          workingHours: Number(att.total_working_hours || 0),
        });
      } else if (isWorkingDay && ((att && att.attendance_status === 'On Leave') || empApproved)) {
        totalApprovedLeaveEmployeeDays += 1;
        approvedLeaveList.push({
          ...baseEmp,
          leaveType: empApproved?.leave_type || 'Approved Leave',
        });
      } else if (isWorkingDay && isPastCompletedDate && isJoinedByDate) {
        absentList.push(baseEmp);
      }

      if (empPending && !hasCompletedAtt && !empApproved && !isCompanyNonWorking) {
        pendingLeaveList.push({
          ...baseEmp,
          leaveType: empPending.leave_type || 'Pending Leave',
        });
      }
    }

    days.push({
      date: dateStr,
      day: d,
      weekday: weeklyOff.weekday,
      isWeeklyOff: weeklyOff.isWeeklyOff,
      weeklyOffReason: weeklyOff.reason,
      officialHoliday: officialHoliday
        ? {
            id: officialHoliday.id,
            holiday_name: officialHoliday.holiday_name,
            holiday_date: officialHoliday.holiday_date,
            description: officialHoliday.description,
            holiday_type: officialHoliday.holiday_type || 'COMPANY',
          }
        : null,
      holidays: holidaysForDay.map((h) => ({
        id: h.id,
        holiday_name: h.holiday_name,
        holiday_date: h.holiday_date,
        description: h.description,
        holiday_type: h.holiday_type || 'COMPANY',
      })),
      gujaratHoliday: gujHoliday
        ? {
            holiday_name: gujHoliday.holiday_name,
            holiday_date: gujHoliday.holiday_date,
            description: gujHoliday.description,
            isObservedAsCompanyHoliday: Boolean(officialHoliday),
          }
        : null,
      counts: {
        totalEligible: eligibleEmployees.length,
        present: presentList.length,
        absent: absentList.length,
        approvedLeave: approvedLeaveList.length,
        pendingLeave: pendingLeaveList.length,
      },
      employees: {
        present: presentList,
        absent: absentList,
        approvedLeave: approvedLeaveList,
        pendingLeave: pendingLeaveList,
      },
    });
  }

  const workingDays = totalMonthlyWorkingDays;
  // Count unique calendar dates where at least one eligible employee was marked Present
  const presentDays = days.filter((day) => Number(day.counts?.present || 0) > 0).length;
  const remainingDays = Math.max(0, workingDays - presentDays);
  const totalPossibleAttendanceDays = workingDays * eligibleEmployees.length;
  const attendancePercentage =
    totalPossibleAttendanceDays > 0
      ? Math.min(100, Number(((totalActualEmployeePresentDays / totalPossibleAttendanceDays) * 100).toFixed(2)))
      : 0;

  return {
    month: safeMonth,
    daysInMonth,
    summary: {
      totalUsers: eligibleEmployees.length,
      workingDays,
      presentDays,
      remainingDays,
      totalActualEmployeePresentDays,
      totalPossibleAttendanceDays,
      approvedLeaveDays: totalApprovedLeaveEmployeeDays,
      companyHolidays: holidayListMap.size,
      totalWeeklyOffDays: weeklyOffDays,
      totalHours: Number(totalHours.toFixed(2)),
      attendancePercentage,
    },
    days,
  };
}

export function formatDDMMYYYY(isoDateStr) {
  const s = String(isoDateStr || '').slice(0, 10);
  const parts = s.split('-');
  if (parts.length !== 3) return s;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

function getApprovedPaidLeaveWorkingDaysInMonth({ monthStr, approvedPaidLeaves, holidays, joiningDate }) {
  const [y, m] = monthStr.split('-').map(Number);
  const dim = new Date(y, m, 0).getDate();
  const hSet = new Set(holidays.filter((h) => String(h.holiday_date).startsWith(monthStr)).map((h) => h.holiday_date));
  let count = 0;
  for (let d = 1; d <= dim; d++) {
    const dateStr = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (joiningDate && dateStr < joiningDate) continue;
    if (getWeeklyOffInfo(y, m, d).isWeeklyOff) continue;
    if (hSet.has(dateStr)) continue;
    if (approvedPaidLeaves.some((l) => l.start_date <= dateStr && dateStr <= l.end_date)) {
      count += 1;
    }
  }
  return count;
}

export function calculateMonthlyLeaveEntitlement({ monthStr, employee, leaveRequests = [], holidays = [] }) {
  const baseMonthly = Number(employee?.monthly_leave_entitlement ?? 2);
  const carryForward = Boolean(employee?.carry_forward_leave);
  const joiningDate = employee?.joining_date ? String(employee.joining_date).slice(0, 10) : null;
  const approvedPaidLeaves = leaveRequests.filter(
    (l) => Number(l.user_id) === Number(employee?.id) && l.status === 'Approved' && l.leave_type !== 'Unpaid Leave'
  );

  if (!carryForward) {
    return { entitledX: baseMonthly, baseMonthly, carryForwardEnabled: false };
  }

  const [targetYear, targetMonth] = monthStr.split('-').map(Number);
  let carryBalance = 0;
  const startMonth =
    joiningDate && Number(joiningDate.slice(0, 4)) === targetYear
      ? Number(joiningDate.slice(5, 7))
      : 1;

  for (let m = startMonth; m < targetMonth; m++) {
    const prevMonthStr = `${targetYear}-${String(m).padStart(2, '0')}`;
    const used = getApprovedPaidLeaveWorkingDaysInMonth({
      monthStr: prevMonthStr,
      approvedPaidLeaves,
      holidays,
      joiningDate,
    });
    carryBalance = Math.max(0, carryBalance + baseMonthly - used);
  }

  return {
    entitledX: Number((baseMonthly + carryBalance).toFixed(1)),
    baseMonthly,
    carryForwardEnabled: true,
  };
}

export function buildContractorSheetReport({
  employee,
  allUsers = [],
  contractorName,
  departmentName,
  selectedProject,
  attendanceRecords = [],
  leaveRequests = [],
  holidays = [],
  fromDate,
  toDate,
  todayStr = formatLocalDate(new Date()),
}) {
  const joiningDate = employee?.joining_date ? String(employee.joining_date).slice(0, 10) : null;
  const empAtt = attendanceRecords.filter((a) => Number(a.user_id) === Number(employee.id));
  const attMap = new Map(empAtt.map((a) => [String(a.attendance_date).slice(0, 10), a]));
  const approvedLeaves = leaveRequests.filter(
    (l) => Number(l.user_id) === Number(employee.id) && l.status === 'Approved'
  );
  const holidayMap = new Map(holidays.map((h) => [String(h.holiday_date).slice(0, 10), h]));

  // Project columns strictly from selected user's assigned projects (+ selected filter project)
  const projectMap = new Map();
  if (Array.isArray(employee.assigned_projects)) {
    for (const p of employee.assigned_projects) {
      if (p?.id) {
        projectMap.set(Number(p.id), {
          id: Number(p.id),
          code: p.project_code,
          name: p.project_name,
          label: p.project_name || p.project_code,
        });
      }
    }
  }
  if (employee.assigned_project_id && !projectMap.has(Number(employee.assigned_project_id))) {
    projectMap.set(Number(employee.assigned_project_id), {
      id: Number(employee.assigned_project_id),
      code: employee.project_code || '',
      name: employee.project_name || 'Assigned Project',
      label: employee.project_name || employee.project_code || 'Assigned Project',
    });
  }
  if (selectedProject?.id && !projectMap.has(Number(selectedProject.id))) {
    projectMap.set(Number(selectedProject.id), {
      id: Number(selectedProject.id),
      code: selectedProject.project_code,
      name: selectedProject.project_name,
      label: selectedProject.project_name || selectedProject.project_code,
    });
  }
  const projectColumns = [...projectMap.values()];
  const projectTotals = {};
  for (const pc of projectColumns) projectTotals[pc.id] = 0;

  // Monthly leave entitlement per month covered in range
  const monthEntitlementCache = new Map();
  const paidUsedBeforeCache = new Map();

  const startDt = new Date(`${fromDate}T00:00:00`);
  const endDt = new Date(`${toDate}T00:00:00`);

  const rows = [];
  let srNo = 0;
  let presentDays = 0;
  let weeklyOffDays = 0;
  let holidayDays = 0;
  let leaveDays = 0;
  let absentDays = 0;
  let lopDays = 0;
  let totalWorkingDays = 0;

  for (let cur = new Date(startDt); cur <= endDt; cur.setDate(cur.getDate() + 1)) {
    srNo += 1;
    const year = cur.getFullYear();
    const monthNum = cur.getMonth() + 1;
    const dayNum = cur.getDate();
    const dateStr = `${year}-${String(monthNum).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
    const ym = dateStr.slice(0, 7);

    if (!monthEntitlementCache.has(ym)) {
      monthEntitlementCache.set(
        ym,
        calculateMonthlyLeaveEntitlement({ monthStr: ym, employee, leaveRequests, holidays })
      );
      // Count paid leave days used earlier in this month prior to fromDate
      let priorUsed = 0;
      const monthFirstDay = `${ym}-01`;
      if (fromDate > monthFirstDay) {
        const limDate = fromDate < `${ym}-31` ? fromDate : `${ym}-31`;
        for (let pd = 1; pd < dayNum && `${ym}-${String(pd).padStart(2, '0')}` < limDate; pd++) {
          const pDateStr = `${ym}-${String(pd).padStart(2, '0')}`;
          if (joiningDate && pDateStr < joiningDate) continue;
          if (getWeeklyOffInfo(year, monthNum, pd).isWeeklyOff) continue;
          if (holidayMap.has(pDateStr)) continue;
          const pLeave = approvedLeaves.find(
            (l) => l.leave_type !== 'Unpaid Leave' && l.start_date <= pDateStr && pDateStr <= l.end_date
          );
          if (pLeave) priorUsed += 1;
        }
      }
      paidUsedBeforeCache.set(ym, priorUsed);
    }

    const ent = monthEntitlementCache.get(ym);
    const weeklyOff = getWeeklyOffInfo(year, monthNum, dayNum);
    const officialHoliday = holidayMap.get(dateStr) || null;
    const att = attMap.get(dateStr) || null;
    const leave = approvedLeaves.find((l) => l.start_date <= dateStr && dateStr <= l.end_date) || null;

    if (!weeklyOff.isWeeklyOff && !officialHoliday) {
      totalWorkingDays += 1;
    }

    const hasAttended = Boolean(att && (att.punch_in_time || isAttendedStatus(att.attendance_status)));

    let statusCode = '';
    const projectValues = {};
    for (const pc of projectColumns) projectValues[pc.id] = '';
    const remarksList = [];

    if (hasAttended) {
      statusCode = 'P';
      presentDays += 1;
      const activeProjId = Number(
        att?.project_id || employee.assigned_project_id || selectedProject?.id || 0
      );
      let marked = false;
      for (const pc of projectColumns) {
        if (pc.id === activeProjId) {
          projectValues[pc.id] = '1';
          projectTotals[pc.id] = (projectTotals[pc.id] || 0) + 1;
          marked = true;
        }
      }
      if (!marked && projectColumns.length > 0 && selectedProject?.id) {
        projectValues[projectColumns[0].id] = '1';
        projectTotals[projectColumns[0].id] = (projectTotals[projectColumns[0].id] || 0) + 1;
      }

      if (att.remarks) remarksList.push(att.remarks);
    } else if (weeklyOff.isWeeklyOff) {
      statusCode = 'WOFF';
      weeklyOffDays += 1;
      remarksList.push(weeklyOff.reason);
    } else if (officialHoliday) {
      statusCode = 'H';
      holidayDays += 1;
      remarksList.push(officialHoliday.holiday_name);
    } else if (leave) {
      if (leave.leave_type === 'Unpaid Leave') {
        statusCode = 'LOP';
        lopDays += 1;
        remarksList.push(`${leave.leave_type}${leave.reason ? ` - ${leave.reason}` : ''}`);
      } else {
        const usedSoFar = paidUsedBeforeCache.get(ym) || 0;
        if (usedSoFar < ent.entitledX) {
          statusCode = 'L';
          leaveDays += 1;
          paidUsedBeforeCache.set(ym, usedSoFar + 1);
          remarksList.push(`${leave.leave_type}${leave.reason ? ` - ${leave.reason}` : ''}`);
        } else {
          statusCode = 'LOP';
          lopDays += 1;
          remarksList.push(`${leave.leave_type} (Exceeds monthly PO entitlement - LOP)`);
        }
      }
    } else if (att && att.attendance_status === 'On Leave') {
      const usedSoFar = paidUsedBeforeCache.get(ym) || 0;
      if (usedSoFar < ent.entitledX) {
        statusCode = 'L';
        leaveDays += 1;
        paidUsedBeforeCache.set(ym, usedSoFar + 1);
      } else {
        statusCode = 'LOP';
        lopDays += 1;
      }
    } else if (dateStr <= todayStr && (!joiningDate || dateStr >= joiningDate)) {
      statusCode = 'A';
      absentDays += 1;
      remarksList.push('Absent');
    }

    rows.push({
      srNo,
      isoDate: dateStr,
      date: formatDDMMYYYY(dateStr),
      day: cur.toLocaleDateString('en-US', { weekday: 'short' }),
      status: statusCode,
      projectValues,
      remarks: remarksList.join(' | '),
    });
  }

  const endYm = toDate.slice(0, 7);
  const endEnt = monthEntitlementCache.get(endYm) || calculateMonthlyLeaveEntitlement({
    monthStr: endYm,
    employee,
    leaveRequests,
    holidays,
  });
  const utilizedInEndMonth = paidUsedBeforeCache.get(endYm) || 0;
  const balanceInEndMonth = Number(Math.max(0, endEnt.entitledX - utilizedInEndMonth).toFixed(1));

  const matchedManager = allUsers.find(
    (u) =>
      employee.reporting_manager &&
      String(u.employee_name || '').trim().toLowerCase() ===
        String(employee.reporting_manager).trim().toLowerCase()
  );

  return {
    header: {
      contractorName: contractorName || employee.contractor_name || '',
      fromDate: formatDDMMYYYY(fromDate),
      toDate: formatDDMMYYYY(toDate),
      rawFromDate: fromDate,
      rawToDate: toDate,
      employeeName: employee.employee_name,
      psNumber: employee.ps_number,
      departmentName: departmentName || employee.department_name,
      projectName: selectedProject?.project_name || employee.project_name || '',
      generatedDate: formatDDMMYYYY(todayStr),
    },
    projectColumns,
    rows,
    projectTotals,
    summary: {
      totalDays: srNo,
      totalWorkingDays,
      presentDays,
      weeklyOffDays,
      holidayDays,
      leaveDays,
      absentDays,
      lopDays,
    },
    preparedBy: {
      name: employee.employee_name || '',
      designation: employee.designation || '',
      date: formatDDMMYYYY(todayStr),
    },
    authorisedBy: {
      name: employee.reporting_manager || '',
      designation: employee.reporting_manager_designation || matchedManager?.designation || '',
      date: formatDDMMYYYY(todayStr),
    },
    leaveStatus: {
      entitled: endEnt.entitledX,
      baseMonthlyEntitlement: endEnt.baseMonthly,
      carryForwardEnabled: endEnt.carryForwardEnabled,
      utilized: Number(utilizedInEndMonth.toFixed(1)),
      balance: balanceInEndMonth,
    },
  };
}

