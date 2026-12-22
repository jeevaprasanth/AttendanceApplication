import React from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import AdminContractorReportsView from '../components/reports/AdminContractorReportsView.jsx';
import UserContractorReportsView from '../components/reports/UserContractorReportsView.jsx';

export default function ReportsPage({ navContext }) {
  const { isAdmin } = useAuth();
  if (isAdmin) {
    return <AdminContractorReportsView navContext={navContext} />;
  }
  return <UserContractorReportsView navContext={navContext} />;
}
