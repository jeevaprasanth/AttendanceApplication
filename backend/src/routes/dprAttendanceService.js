import { getPool } from '../config/db.js';
import { formatLocalDate, getWeeklyOffInfo } from '../utils/attendanceCalendar.js';

export const DPR_EFFECTIVE_DATE = '2026-12-30';

export function toDateKey(v) {
  if (!v) return '';
  return v instanceof Date ? formatLocalDate(v) : String(v).slice(0, 10);
}

/**
 * Counts actual working days in a FULL calendar month (YYYY-MM),
 * excluding configured Weekly Off dates and official Admin-declared company holidays.
 */
export function countMonthlyWorkingDays({ monthStr, holidaySet }) {
  if (!/^\d{4}-\d{2}$/.test(String(monthStr || ''))) return 0;
  const [y, m] = String(monthStr).split('-').map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  let count = 0;
  for (let day = 1; day <= daysInMonth; day += 1) {
    const dk = `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (holidaySet?.has(dk)) continue;
    if (getWeeklyOffInfo(y, m, day).isWeeklyOff) continue;
    count += 1;
  }
  return count;
}

/**
 * Computes full-month attendance coverage percentage:
 * (presentDays / totalMonthlyWorkingDays) * 100, capped at 100%, rounded to 2 decimal places.
 */
export function computeFullMonthAttendancePct(presentDays, totalMonthlyWorkingDays) {
  const present = Number(presentDays || 0);
  const working = Number(totalMonthlyWorkingDays || 0);
  if (working <= 0 || present <= 0) return 0;
  return Math.min(100, Number(((present / working) * 100).toFixed(2)));
}

export async function getDprRuntimeConfig() {
  const [[row]] = await getPool().query('SELECT cutoff_time, timezone FROM dpr_settings WHERE id = 1 LIMIT 1');
  const cutoffTime = row?.cutoff_time ? String(row.cutoff_time).slice(0, 8) : '21:00:00';
  const timezone = row?.timezone || 'Asia/Kolkata';
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(new Date());
    const g = (t) => parts.find((p) => p.type === t)?.value || '00';
    const hh = g('hour') === '24' ? '00' : g('hour');
    const todayStr = `${g('year')}-${g('month')}-${g('day')}`;
    const currentTime = `${hh}:${g('minute')}:${g('second')}`;
    return {
      cutoffTime,
      timezone,
      todayStr,
      currentTime,
      isPastCutoff: currentTime > cutoffTime,
    };
  } catch {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const todayStr = formatLocalDate(d);
    const currentTime = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    return {
      cutoffTime,
      timezone,
      todayStr,
      currentTime,
      isPastCutoff: currentTime > cutoffTime,
    };
  }
}

/**
 * Loads distinct DPR submissions strictly from daily_progress_reports
 * from DPR_EFFECTIVE_DATE onwards: Map<YYYY-MM-DD, Set<userId>>
 */
export async function loadDprLookupByDate(startDate = DPR_EFFECTIVE_DATE, endDate = null) {
  const effectiveStart = startDate > DPR_EFFECTIVE_DATE ? startDate : DPR_EFFECTIVE_DATE;
  const where = ['report_date >= ?'];
  const params = [effectiveStart];
  if (endDate) {
    where.push('report_date <= ?');
    params.push(endDate);
  }
  const [rows] = await getPool().query(
    `SELECT DISTINCT user_id, report_date FROM daily_progress_reports WHERE ${where.join(' AND ')}`,
    params
  );
  const byDate = new Map();
  for (const r of rows) {
    const dk = toDateKey(r.report_date);
    const uid = Number(r.user_id);
    if (!dk || !uid) continue;
    if (!byDate.has(dk)) byDate.set(dk, new Set());
    byDate.get(dk).add(uid);
  }
  return byDate;
}

/**
 * Single source of truth for classifying one employee on one date.
 */
export function classifyEmployeeDprStatus({
  dateStr,
  userId,
  dprByDate,
  approvedLeaveMap,
  holidaySet,
  todayStr,
  isPastCutoff,
}) {
  if (!dateStr || dateStr < DPR_EFFECTIVE_DATE) return 'PRE_MIGRATION';
  if (dateStr > todayStr) return 'UPCOMING';
  if (holidaySet?.has(dateStr)) return 'Holiday';
  const [y, m, d] = dateStr.split('-').map(Number);
  if (getWeeklyOffInfo(y, m, d).isWeeklyOff) return 'WOFF';

  const uid = Number(userId);
  const ranges = approvedLeaveMap?.get(uid) || [];
  if (ranges.some((r) => r.start <= dateStr && r.end >= dateStr)) {
    return 'On Leave';
  }
  if (dprByDate?.get(dateStr)?.has(uid)) {
    return 'Present';
  }
  if (dateStr === todayStr && !isPastCutoff) {
    return 'Pending';
  }
  return 'Absent';
}

export function classifyAllEmployeesForDate({
  dateStr,
  employees,
  dprByDate,
  approvedLeaveMap,
  holidaySet,
  todayStr,
  isPastCutoff,
}) {
  let present = 0;
  let absent = 0;
  let pending = 0;
  let onLeave = 0;
  let holiday = 0;
  let woff = 0;

  const seenIds = new Set();
  for (const emp of employees) {
    const uid = Number(emp.id);
    if (!uid || seenIds.has(uid)) continue;
    seenIds.add(uid);
    const status = classifyEmployeeDprStatus({
      dateStr,
      userId: uid,
      dprByDate,
      approvedLeaveMap,
      holidaySet,
      todayStr,
      isPastCutoff,
    });
    if (status === 'Present') present += 1;
    else if (status === 'Absent') absent += 1;
    else if (status === 'Pending') pending += 1;
    else if (status === 'On Leave') onLeave += 1;
    else if (status === 'Holiday') holiday += 1;
    else if (status === 'WOFF') woff += 1;
  }

  const total = present + absent + pending + onLeave;
  const roundPct = (p, w) => (w > 0 ? Math.min(100, Number(((p / w) * 100).toFixed(2))) : 0);

  return {
    present,
    absent,
    pending,
    onLeave,
    holiday,
    woff,
    total,
    presentPct: roundPct(present, total),
    absentPct: roundPct(absent, total),
    pendingPct: roundPct(pending, total),
    leavePct: roundPct(onLeave, total),
  };
}
