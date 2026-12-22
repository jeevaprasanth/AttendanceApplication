import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export default function PaginationBar({ page, totalPages, totalItems, pageSize, onPageChange }) {
  if (totalItems === 0) return null;
  const start = (page - 1) * pageSize + 1;
  const end = Math.min(totalItems, page * pageSize);

  return (
    <div className="px-4 py-3.5 sm:px-5 border-t border-slate-200/80 dark:border-[#2A3B59] bg-[#F5F8FF]/65 dark:bg-[#1C2B45] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-slate-500 dark:text-[#A8B6CC]">
      <div className="text-center sm:text-left">
        Showing <span className="font-semibold text-slate-800 dark:text-[#F8FAFC]">{start}–{end}</span> of{' '}
        <span className="font-semibold text-slate-800 dark:text-[#F8FAFC]">{totalItems}</span> records
      </div>
      <div className="flex items-center justify-between sm:justify-end gap-2">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
          className="btn-secondary min-h-[36px] px-3 py-1.5 text-xs"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          <span>Previous</span>
        </button>
        <span className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#1A2942] border border-slate-200 dark:border-[#304363] font-semibold text-slate-700 dark:text-[#F8FAFC] whitespace-nowrap">
          {page} / {totalPages}
        </span>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          className="btn-secondary min-h-[36px] px-3 py-1.5 text-xs"
        >
          <span>Next</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
