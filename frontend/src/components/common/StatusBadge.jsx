import React from 'react';

const STATUS_STYLES = {
  Active: { pill: 'bg-emerald-50 text-emerald-700 border-emerald-200/80', dot: 'bg-[#10B981]' },
  'On Time': { pill: 'bg-emerald-50 text-emerald-700 border-emerald-200/80', dot: 'bg-[#10B981]' },
  'Normal Exit': { pill: 'bg-emerald-50 text-emerald-700 border-emerald-200/80', dot: 'bg-[#10B981]' },
  Present: { pill: 'bg-emerald-50 text-emerald-700 border-emerald-200/80', dot: 'bg-[#10B981]' },
  Approved: { pill: 'bg-emerald-50 text-emerald-700 border-emerald-200/80', dot: 'bg-[#10B981]' },
  Completed: { pill: 'bg-emerald-50 text-emerald-700 border-emerald-200/80', dot: 'bg-[#10B981]' },

  Pending: { pill: 'bg-amber-50 text-amber-700 border-amber-200/80', dot: 'bg-[#F59E0B]' },
  Late: { pill: 'bg-yellow-50 text-yellow-800 border-yellow-200/90', dot: 'bg-yellow-500' },
  'On Hold': { pill: 'bg-amber-50 text-amber-700 border-amber-200/80', dot: 'bg-[#F59E0B]' },

  'Early Exit': { pill: 'bg-orange-50 text-orange-700 border-orange-200/80', dot: 'bg-orange-500' },
  'Early Logout': { pill: 'bg-orange-50 text-orange-700 border-orange-200/80', dot: 'bg-orange-500' },

  'Approved Leave': { pill: 'bg-blue-50 text-[#2563EB] border-blue-200/80', dot: 'bg-[#2563EB]' },
  'On Leave': { pill: 'bg-blue-50 text-[#2563EB] border-blue-200/80', dot: 'bg-[#2563EB]' },
  Planned: { pill: 'bg-blue-50 text-[#2563EB] border-blue-200/80', dot: 'bg-[#2563EB]' },

  Absent: { pill: 'bg-rose-50 text-rose-700 border-rose-200/80', dot: 'bg-[#EF4444]' },
  Rejected: { pill: 'bg-rose-50 text-rose-700 border-rose-200/80', dot: 'bg-[#EF4444]' },

  'Weekly Off': { pill: 'bg-slate-100 text-slate-600 border-slate-200/90', dot: 'bg-slate-400' },
  WOFF: { pill: 'bg-slate-100 text-slate-600 border-slate-200/90', dot: 'bg-slate-400' },
  Holiday: { pill: 'bg-amber-50 text-amber-700 border-amber-200/80', dot: 'bg-amber-500' },
  'Company Holiday': { pill: 'bg-amber-50 text-amber-700 border-amber-200/80', dot: 'bg-amber-500' },
  'Government Holiday': { pill: 'bg-pink-50 text-pink-700 border-pink-200/80', dot: 'bg-pink-500' },
  Upcoming: { pill: 'bg-cyan-50 text-cyan-700 border-cyan-200/80', dot: 'bg-cyan-500' },
  Inactive: { pill: 'bg-slate-100 text-slate-600 border-slate-200/90', dot: 'bg-slate-400' },
  'Missed Report': { pill: 'bg-indigo-50 text-indigo-700 border-indigo-200/80', dot: 'bg-indigo-500' },
};

export default function StatusBadge({ status }) {
  const displayStatus = ['On Time', 'Late', 'Early Exit', 'Early Logout'].includes(status)
    ? 'Present'
    : status === 'Weekly Off'
      ? 'WOFF'
      : status === 'Company Holiday' || status === 'Government Holiday'
        ? 'Holiday'
        : status;
  const style = STATUS_STYLES[displayStatus] || {
    pill: 'bg-slate-100 text-slate-700 border-slate-200',
    dot: 'bg-slate-400',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${style.pill}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${style.dot}`} />
      <span>{displayStatus}</span>
    </span>
  );
}
