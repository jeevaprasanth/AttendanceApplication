import React from 'react';
import { Inbox } from 'lucide-react';

export default function EmptyState({
  message = 'No Data Available',
  subtext,
  compact = false,
  plain = false,
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center ${
        plain
          ? compact
            ? 'py-8 px-4'
            : 'py-12 px-6'
          : `rounded-[16px] border border-dashed border-[#E2E8F0] dark:border-[#304363] bg-[#F5F8FF]/70 dark:bg-[#1C2B45]/60 ${
              compact ? 'py-7 px-4' : 'py-11 px-6'
            }`
      }`}
    >
      <div className="w-11 h-11 icon-3d-badge bg-white dark:bg-[#1C2B45] border border-blue-100 dark:border-[#304363] flex items-center justify-center text-[#4F6DF5] dark:text-[#5B7CFA] mb-3">
        <Inbox className="w-5 h-5" />
      </div>
      <div className="text-sm font-semibold text-slate-700 dark:text-[#F8FAFC]">{message}</div>
      {subtext && <p className="text-xs text-[#64748B] dark:text-[#A8B6CC] mt-1 max-w-xs leading-relaxed">{subtext}</p>}
    </div>
  );
}
