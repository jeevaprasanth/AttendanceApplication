import React from 'react';
import OrganizationReportingTree from '../../components/admin/OrganizationReportingTree.jsx';

export default function OrganizationTreePage() {
  return (
    <div className="space-y-5 min-w-0">
      <div className="min-w-0">
        <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A] dark:text-[#F8FAFC] tracking-tight">
          Organization Tree
        </h1>
        <p className="text-xs sm:text-sm text-[#64748B] dark:text-[#94A3B8] mt-0.5">
          View and manage your reporting hierarchy without horizontal scrolling.
        </p>
      </div>

      <OrganizationReportingTree />
    </div>
  );
}
