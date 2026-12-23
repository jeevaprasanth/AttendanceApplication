/**
 * Convert decimal hours (e.g. 8.86) accurately into human-readable "8h 52m" format.
 */
export function formatHoursMinutes(decimalHours) {
  const num = Number(decimalHours || 0);
  if (!Number.isFinite(num) || num <= 0) return '0h 00m';
  const totalMinutes = Math.round(num * 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}h ${String(minutes).padStart(2, '0')}m`;
}

/**
 * Calculate duration between two HH:MM / HH:MM:SS strings (supports overnight shifts).
 */
export function formatDurationFromTimes(inTime, outTime) {
  if (!inTime || !outTime) return '—';
  const [ih, im] = String(inTime).split(':').map(Number);
  const [oh, om] = String(outTime).split(':').map(Number);
  if ([ih, im, oh, om].some((n) => Number.isNaN(n))) return '—';
  let diff = oh * 60 + om - (ih * 60 + im);
  if (diff < 0) diff += 24 * 60;
  const h = Math.floor(diff / 60);
  const m = diff % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}
