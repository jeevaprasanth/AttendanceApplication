import React, { useEffect, useMemo, useState } from 'react';
import {
  UserPlus,
  Search,
  Edit2,
  KeyRound,
  Power,
  Trash2,
  Eye,
  EyeOff,
  Users,
  UserCheck,
  UserX,
  Briefcase,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useConfirm } from '../../context/ConfirmContext.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import ModalDialog from '../../components/common/ModalDialog.jsx';
import PaginationBar from '../../components/common/PaginationBar.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import UserAvatar from '../../components/common/UserAvatar.jsx';
import ImageCropModal from '../../components/common/ImageCropModal.jsx';
import OrganizationReportingTree from '../../components/admin/OrganizationReportingTree.jsx';
import { useSearchDeepLink } from '../../utils/useSearchDeepLink.js';

const EMPTY_FORM = {
  employee_name: '',
  ps_number: '',
  password: '',
  designation: '',
  department_name: '',
  assigned_project_id: '',
  contractor_name: '',
  reporting_manager: '',
  reporting_manager_designation: '',
  joining_date: '',
  employment_type: '',
  work_location: '',
  user_status: 'Active',
  role_id: 2,
  monthly_leave_entitlement: 2,
  menstrual_leave_balance: 0,
  optional_leave_balance: 0,
  carry_forward_leave: false,
};

export default function UserManagementPage({ navContext }) {
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const [users, setUsers] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [projects, setProjects] = useState([]);
  const [roles, setRoles] = useState([]);
  const [contractors, setContractors] = useState([]);
  const [customContractorMode, setCustomContractorMode] = useState(false);
  const [avatarCropState, setAvatarCropState] = useState({
    open: false,
    src: '',
    mime: 'image/jpeg',
    name: 'avatar.jpg',
  });
  const [pendingAvatarDataUrl, setPendingAvatarDataUrl] = useState('');
  const [removePendingAvatar, setRemovePendingAvatar] = useState(false);
  const [currentEditingAvatarUrl, setCurrentEditingAvatarUrl] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [projectFilter, setProjectFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState({ key: 'employee_name', dir: 'asc' });
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [resetTarget, setResetTarget] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [showInitialPwd, setShowInitialPwd] = useState(false);
  const [showResetPwd, setShowResetPwd] = useState(false);
  const [error, setError] = useState('');

  const loadAll = async () => {
    const res = await apiRequest('/users');
    setUsers(res.users || []);
    setDepartments(res.departments || []);
    setProjects(res.projects || []);
    setRoles(res.roles || []);
    setContractors(res.contractors || []);
  };

  useEffect(() => {
    loadAll().catch((err) => showToast(err.message, 'error'));
  }, []);

  useSearchDeepLink(navContext, (ctx) => {
    if (ctx.action === 'create') {
      openCreate();
    }
    if (ctx.search !== undefined) {
      setSearch(ctx.search);
      setDeptFilter('ALL');
      setProjectFilter('ALL');
      setStatusFilter('ALL');
      setPage(1);
    }
  });

  const openCreate = () => {
    setEditingId(null);
    setError('');
    setCustomContractorMode(contractors.length === 0);
    setForm({
      ...EMPTY_FORM,
      department_name: '',
      contractor_name: contractors[0] || '',
      role_id: roles.find((r) => r.name === 'USER')?.id || 2,
    });
    setPendingAvatarDataUrl('');
    setRemovePendingAvatar(false);
    setCurrentEditingAvatarUrl('');
    setFormOpen(true);
  };

  const openEdit = (u) => {
    setEditingId(u.id);
    setError('');
    const userContractor = u.contractor_name || '';
    setCustomContractorMode(
      contractors.length === 0 || (Boolean(userContractor) && !contractors.includes(userContractor))
    );
    setForm({
      employee_name: u.employee_name,
      ps_number: u.ps_number,
      password: '',
      designation: u.designation,
      department_name: u.department_name || '',
      assigned_project_id: u.assigned_project_id ? String(u.assigned_project_id) : '',
      contractor_name: userContractor,
      reporting_manager: u.reporting_manager || '',
      reporting_manager_designation: u.reporting_manager_designation || '',
      joining_date: u.joining_date ? String(u.joining_date).slice(0, 10) : '',
      employment_type: u.employment_type || '',
      work_location: u.work_location || '',
      user_status: u.user_status,
      role_id: u.role_id,
      monthly_leave_entitlement: u.monthly_leave_entitlement ?? 2,
      menstrual_leave_balance: u.menstrual_leave_balance ?? 0,
      optional_leave_balance: u.optional_leave_balance ?? 0,
      carry_forward_leave: Boolean(u.carry_forward_leave),
    });
    setPendingAvatarDataUrl('');
    setRemovePendingAvatar(false);
    setCurrentEditingAvatarUrl(u.profile_image_url || '');
    setFormOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const cleanDepartment = String(form.department_name || '').trim();
    if (!cleanDepartment) {
      setError('Department is required.');
      return;
    }
    const payload = {
      ...form,
      department_name: cleanDepartment,
      assigned_project_id: form.assigned_project_id ? Number(form.assigned_project_id) : null,
      assigned_project_ids: form.assigned_project_id ? [Number(form.assigned_project_id)] : [],
      menstrual_leave_balance:
        form.menstrual_leave_balance === '' || form.menstrual_leave_balance === null
          ? 0
          : Math.max(0, Number(form.menstrual_leave_balance)),
      optional_leave_balance:
        form.optional_leave_balance === '' || form.optional_leave_balance === null
          ? 0
          : Math.max(0, Number(form.optional_leave_balance)),
    };
    try {
      if (editingId) {
        await apiRequest(`/users/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        if (pendingAvatarDataUrl) {
          await apiRequest(`/avatars/${editingId}`, {
            method: 'POST',
            body: { image_data_url: pendingAvatarDataUrl },
          });
        } else if (removePendingAvatar) {
          await apiRequest(`/avatars/${editingId}`, { method: 'DELETE' });
        }
        showToast(`Updated user ${form.employee_name}.`, 'success');
      } else {
        const createdRes = await apiRequest('/users', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        const newUserId = createdRes?.user?.id;
        if (newUserId && pendingAvatarDataUrl) {
          await apiRequest(`/avatars/${newUserId}`, {
            method: 'POST',
            body: { image_data_url: pendingAvatarDataUrl },
          });
        }
        showToast(`Created user ${form.employee_name} (${form.ps_number}).`, 'success');
      }
      setPendingAvatarDataUrl('');
      setRemovePendingAvatar(false);
      setFormOpen(false);
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleToggleStatus = async (u) => {
    const nextStatus = u.user_status === 'Active' ? 'Inactive' : 'Active';
    try {
      await apiRequest(`/users/${u.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ user_status: nextStatus }),
      });
      showToast(`${u.employee_name} is now ${nextStatus}.`, 'info');
      await loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setError('');
    const ok = await confirm({
      title: 'Confirm Action',
      message: `Are you sure you want to reset the password for ${resetTarget.employee_name} (${resetTarget.ps_number})?`,
      confirmText: 'Confirm',
      cancelText: 'Cancel',
      variant: 'warning',
    });
    if (!ok) return;
    try {
      await apiRequest(`/users/${resetTarget.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ new_password: newPassword }),
      });
      showToast(`Password reset for ${resetTarget.employee_name}.`, 'success');
      setResetTarget(null);
      setNewPassword('');
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDelete = async (u) => {
    const ok = await confirm({
      title: 'Confirm Action',
      message: `Are you sure you want to delete user ${u.employee_name} (${u.ps_number})? This action cannot be undone.`,
      confirmText: 'Confirm',
      cancelText: 'Cancel',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await apiRequest(`/users/${u.id}`, { method: 'DELETE' });
      showToast(`Removed user ${u.employee_name}.`, 'info');
      await loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = users.filter((u) => {
      const matchQ =
        !q ||
        (u.employee_name || '').toLowerCase().includes(q) ||
        (u.ps_number || '').toLowerCase().includes(q) ||
        (u.department_name || '').toLowerCase().includes(q) ||
        (u.contractor_name || '').toLowerCase().includes(q);
      const matchStatus = statusFilter === 'ALL' || u.user_status === statusFilter;
      const matchDept = deptFilter === 'ALL' || String(u.department_id) === deptFilter;
      const matchProj =
        projectFilter === 'ALL' ||
        String(u.assigned_project_id) === projectFilter ||
        (Array.isArray(u.assigned_project_ids) &&
          u.assigned_project_ids.map(String).includes(projectFilter));
      return matchQ && matchStatus && matchDept && matchProj;
    });

    return [...list].sort((a, b) => {
      const av = String(a[sortBy.key] || '').toLowerCase();
      const bv = String(b[sortBy.key] || '').toLowerCase();
      if (av < bv) return sortBy.dir === 'asc' ? -1 : 1;
      if (av > bv) return sortBy.dir === 'asc' ? 1 : -1;
      return 0;
    });
  }, [users, search, statusFilter, deptFilter, projectFilter, sortBy]);

  const toggleSort = (key) => {
    setSortBy((prev) => ({
      key,
      dir: prev.key === key && prev.dir === 'asc' ? 'desc' : 'asc',
    }));
  };

  const renderSortIcon = (key) => {
    if (sortBy.key !== key) return <ArrowUpDown className="w-3 h-3 opacity-45" />;
    return sortBy.dir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-[#2563EB]" />
    ) : (
      <ArrowDown className="w-3 h-3 text-[#2563EB]" />
    );
  };

  const summaryStats = useMemo(() => {
    const active = users.filter((u) => u.user_status === 'Active').length;
    const inactive = users.filter((u) => u.user_status !== 'Active').length;
    const uniqueContractors = new Set(users.map((u) => u.contractor_name).filter(Boolean)).size;
    return [
      { label: 'Total Accounts', value: users.length, icon: Users, tone: 'bg-blue-50 text-[#2563EB] border-blue-200/70' },
      { label: 'Active Users', value: active, icon: UserCheck, tone: 'bg-emerald-50 text-[#10B981] border-emerald-200/70' },
      { label: 'Inactive Users', value: inactive, icon: UserX, tone: 'bg-rose-50 text-[#EF4444] border-rose-200/70' },
      { label: 'Contractors', value: uniqueContractors, icon: Briefcase, tone: 'bg-violet-50 text-violet-600 border-violet-200/70' },
    ];
  }, [users]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="space-y-6 animate-page-enter">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A] tracking-tight">User Management</h1>
          
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <button type="button" onClick={openCreate} className="btn-primary w-full sm:w-auto self-start sm:self-auto">
            <UserPlus className="w-4 h-4" />
            <span>Create User</span>
          </button>
        </div>
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {summaryStats.map((st) => {
          const Icon = st.icon;
          return (
            <div key={st.label} className="app-card app-card-lift p-4 sm:p-5 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-[#64748B]">{st.label}</p>
                <p className="text-2xl font-bold text-[#0F172A] mt-1 tabular-nums">{st.value}</p>
              </div>
              <div className={`w-11 h-11 icon-3d-badge border flex items-center justify-center shrink-0 ${st.tone}`}>
                <Icon className="w-5 h-5" />
              </div>
            </div>
          );
        })}
      </div>

      <div className="app-card overflow-hidden min-w-0">
        {/* Search & Filters Bar */}
        <div className="p-4 sm:p-5 border-b border-[#E2E8F0] flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3 bg-[#F5F8FF]/65">
          <div className="relative w-full xl:max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search name, PS number, contractor..."
              className="saas-input pl-10 pr-3.5"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 xl:flex items-center gap-2.5 w-full xl:w-auto">
            <select
              value={deptFilter}
              onChange={(e) => {
                setDeptFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by department"
              className="saas-input w-full xl:w-auto xl:min-w-[160px] text-xs font-medium"
            >
              <option value="ALL">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>

            <select
              value={projectFilter}
              onChange={(e) => {
                setProjectFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by project"
              className="saas-input w-full xl:w-auto xl:min-w-[160px] text-xs font-medium"
            >
              <option value="ALL">All Projects</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.project_code} — {p.project_name}</option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by status"
              className="saas-input w-full xl:w-auto xl:min-w-[135px] text-xs font-medium"
            >
              <option value="ALL">All Statuses</option>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </div>
        </div>

        {pageRows.length === 0 ? (
          <EmptyState
            plain
            compact
            message="No Records Found"
            subtext="No employee accounts match your current search or filter criteria."
          />
        ) : (
          <div tabIndex={0} role="region" aria-label="Users table" className="table-scroll-region max-h-[540px]">
            <table className="w-full min-w-[1060px] text-sm saas-table">
              <thead>
                <tr>
                  <th className="text-left">
                    <button type="button" onClick={() => toggleSort('ps_number')} className="inline-flex items-center gap-1 cursor-pointer hover:text-[#0F172A]">
                      PS Number {renderSortIcon('ps_number')}
                    </button>
                  </th>
                  <th className="text-left">
                    <button type="button" onClick={() => toggleSort('employee_name')} className="inline-flex items-center gap-1 cursor-pointer hover:text-[#0F172A]">
                      Employee {renderSortIcon('employee_name')}
                    </button>
                  </th>
                  <th className="text-left">Role</th>
                  <th className="text-left">
                    <button type="button" onClick={() => toggleSort('department_name')} className="inline-flex items-center gap-1 cursor-pointer hover:text-[#0F172A]">
                      Department {renderSortIcon('department_name')}
                    </button>
                  </th>
                  <th className="text-left">
                    <button type="button" onClick={() => toggleSort('contractor_name')} className="inline-flex items-center gap-1 cursor-pointer hover:text-[#0F172A]">
                      Contractor {renderSortIcon('contractor_name')}
                    </button>
                  </th>
                  <th className="text-left">Assigned Projects</th>
                  <th className="text-left">Manager</th>
                  <th className="text-left">
                    <button type="button" onClick={() => toggleSort('user_status')} className="inline-flex items-center gap-1 cursor-pointer hover:text-[#0F172A]">
                      Status {renderSortIcon('user_status')}
                    </button>
                  </th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pageRows.map((u) => {
                  const initials = u.employee_name
                    .split(' ')
                    .map((p) => p[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase();
                  return (
                    <tr key={u.id} data-search-row={`user-${u.id}`}>
                      <td className="px-5 py-3.5 font-bold text-xs text-[#2563EB]">{u.ps_number}</td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-blue-50 text-[#2563EB] border border-blue-100 font-bold text-[11px] flex items-center justify-center shrink-0">
                            {initials}
                          </div>
                          <div>
                            <div className="font-semibold text-[#0F172A]">{u.employee_name}</div>
                            <div className="text-[11px] text-[#64748B]">{u.designation}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3.5">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-semibold">
                          {u.role_name}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-[#64748B]">{u.department_name}</td>
                      <td className="px-5 py-3.5 text-xs font-medium text-[#0F172A]">{u.contractor_name || '—'}</td>
                      <td className="px-5 py-3.5 text-xs text-[#64748B]">
                        {u.assigned_projects?.length > 0
                          ? u.assigned_projects.map((p) => p.project_name || p.project_code).join(', ')
                          : u.project_name || 'Unassigned'}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-[#64748B]">
                        <div>{u.reporting_manager || '—'}</div>
                        {u.reporting_manager_designation && (
                          <div className="text-[11px] text-[#64748B]/80">{u.reporting_manager_designation}</div>
                        )}
                      </td>
                      <td className="px-5 py-3.5"><StatusBadge status={u.user_status} /></td>
                      <td className="text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            title="Edit user"
                            onClick={() => openEdit(u)}
                            className="btn-icon hover:text-[#2563EB] hover:bg-blue-50"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            title="Reset password"
                            onClick={() => {
                              setError('');
                              setResetTarget(u);
                            }}
                            className="btn-icon hover:text-[#F59E0B] hover:bg-amber-50"
                          >
                            <KeyRound className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            title={u.user_status === 'Active' ? 'Disable user' : 'Enable user'}
                            onClick={() => handleToggleStatus(u)}
                            className="btn-icon hover:text-[#10B981] hover:bg-emerald-50"
                          >
                            <Power className="w-4 h-4" />
                          </button>
                          {u.ps_number !== '450590' && u.ps_number !== 'ADMIN001' && (
                            <button
                              type="button"
                              title="Delete user"
                              onClick={() => handleDelete(u)}
                              className="btn-icon hover:text-[#EF4444] hover:bg-rose-50"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <PaginationBar
          page={safePage}
          totalPages={totalPages}
          totalItems={filtered.length}
          pageSize={pageSize}
          onPageChange={setPage}
        />
      </div>

      {/* Manager-Based Organization Reporting Tree (Admin Only) */}
      <OrganizationReportingTree reloadTrigger={users.length} />

      <ImageCropModal
        open={avatarCropState.open}
        imageSrc={avatarCropState.src}
        fileName={avatarCropState.name}
        mimeType={avatarCropState.mime}
        onCancel={() => setAvatarCropState({ open: false, src: '', mime: 'image/jpeg', name: 'avatar.jpg' })}
        onSave={(dataUrl) => {
          setPendingAvatarDataUrl(dataUrl);
          setRemovePendingAvatar(false);
          setAvatarCropState({ open: false, src: '', mime: 'image/jpeg', name: 'avatar.jpg' });
        }}
      />

      {/* Create / Edit User Dialog */}
      <ModalDialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingId ? 'Edit User Account' : 'Create New User Account'}
        subtitle=""
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-5">
          {error && <div className="p-3 rounded-[10px] bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">{error}</div>}

          {/* Section 1: Personal Information */}
          <div className="space-y-3">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB] border-b border-[#E2E8F0] pb-1.5">
              1. Personal Information
            </h3>
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">Profile Photo (Max 5 MB)</label>
              <div className="flex items-center gap-3">
                <UserAvatar
                  src={removePendingAvatar ? '' : pendingAvatarDataUrl || currentEditingAvatarUrl}
                  name={form.employee_name || 'User'}
                  className="w-14 h-14 ring-2 ring-[#DBEAFE]"
                  textClassName="text-sm"
                />
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex items-center h-8 px-3 rounded-lg border border-[#CBD5E1] bg-white hover:bg-slate-50 text-xs font-semibold text-[#334155] cursor-pointer">
                    {pendingAvatarDataUrl || (!removePendingAvatar && currentEditingAvatarUrl) ? 'Change Photo' : 'Upload Photo'}
                    <input
                      type="file"
                      accept="image/jpeg,image/jpg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        if (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type)) {
                          showToast('Allowed formats: JPG, JPEG, PNG, WEBP.', 'error');
                          return;
                        }
                        if (file.size > 5 * 1024 * 1024) {
                          showToast('Profile image must not exceed 5 MB.', 'error');
                          return;
                        }
                        const reader = new FileReader();
                        reader.onload = () => {
                          setAvatarCropState({
                            open: true,
                            src: String(reader.result || ''),
                            mime: file.type,
                            name: file.name,
                          });
                        };
                        reader.readAsDataURL(file);
                      }}
                    />
                  </label>
                  {(pendingAvatarDataUrl || (!removePendingAvatar && currentEditingAvatarUrl)) && (
                    <button
                      type="button"
                      onClick={() => {
                        setPendingAvatarDataUrl('');
                        setRemovePendingAvatar(true);
                      }}
                      className="inline-flex items-center h-8 px-3 rounded-lg border border-rose-200 text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">Employee Name *</label>
              <input required value={form.employee_name} onChange={(e) => setForm({ ...form, employee_name: e.target.value })} className="saas-input" />
            </div>
          </div>

          {/* Section 2: Employment Details */}
          <div className="space-y-3">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB] border-b border-[#E2E8F0] pb-1.5">
              2. Employment Details
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">PS Number *</label>
                <input required value={form.ps_number} onChange={(e) => setForm({ ...form, ps_number: e.target.value })} placeholder="e.g. PS1001" className="saas-input" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">Designation *</label>
                <input required value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} className="saas-input" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">Department *</label>
                <input
                  required
                  value={form.department_name}
                  onChange={(e) => setForm({ ...form, department_name: e.target.value })}
                  placeholder="Enter Department Name"
                  className="saas-input"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">Assigned Project</label>
                <select
                  value={form.assigned_project_id}
                  onChange={(e) => setForm({ ...form, assigned_project_id: e.target.value })}
                  className="saas-input"
                >
                  <option value="">Not Assigned</option>
                  {projects
                    .filter((p) => p.project_status !== 'Deleted')
                    .map((p) => (
                      <option key={p.id} value={String(p.id)}>
                        {p.project_name} {p.project_code ? `(${p.project_code})` : ''}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">Reporting Manager</label>
                <input value={form.reporting_manager} onChange={(e) => setForm({ ...form, reporting_manager: e.target.value })} placeholder="e.g. MUTHUAZHAGURAJ A" className="saas-input" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">Manager Designation</label>
                <input value={form.reporting_manager_designation} onChange={(e) => setForm({ ...form, reporting_manager_designation: e.target.value })} placeholder="e.g. MANAGER-MECHANICAL" className="saas-input" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                  Date of Joining <span className="font-normal text-[#64748B]">(Optional)</span>
                </label>
                <input
                  type="date"
                  value={form.joining_date}
                  onChange={(e) => setForm({ ...form, joining_date: e.target.value })}
                  className="saas-input"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                  Employment Type <span className="font-normal text-[#64748B]">(Optional)</span>
                </label>
                <select
                  value={form.employment_type}
                  onChange={(e) => setForm({ ...form, employment_type: e.target.value })}
                  className="saas-input"
                >
                  <option value="">Not Specified</option>
                  <option value="Full-Time">Full-Time</option>
                  <option value="Part-Time">Part-Time</option>
                  <option value="Contract">Contract</option>
                  <option value="Intern">Intern</option>
                  <option value="Consultant">Consultant</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                  Work Location <span className="font-normal text-[#64748B]">(Optional)</span>
                </label>
                <input
                  value={form.work_location}
                  onChange={(e) => setForm({ ...form, work_location: e.target.value })}
                  placeholder="e.g. Vadodara, Gujarat"
                  className="saas-input"
                />
              </div>
            </div>
          </div>

          {/* Section 3: Contractor & Leave Policy */}
          <div className="space-y-3">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB] border-b border-[#E2E8F0] pb-1.5">
              3. Contractor &amp; Leave Configuration
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-[#0F172A]">Contractor Name *</label>
                  {contractors.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setCustomContractorMode((m) => !m);
                        if (customContractorMode && contractors[0]) {
                          setForm((prev) => ({ ...prev, contractor_name: contractors[0] }));
                        } else if (!customContractorMode) {
                          setForm((prev) => ({ ...prev, contractor_name: '' }));
                        }
                      }}
                      className="text-[11px] font-semibold text-[#2563EB] hover:underline cursor-pointer"
                    >
                      {customContractorMode ? 'Select Saved Contractor' : '+ Add New Contractor'}
                    </button>
                  )}
                </div>
                {customContractorMode ? (
                  <input
                    required
                    value={form.contractor_name}
                    onChange={(e) => setForm({ ...form, contractor_name: e.target.value })}
                    placeholder="e.g. AUTHENTIC ENCON PVT LTD"
                    className="saas-input"
                  />
                ) : (
                  <select
                    required
                    value={form.contractor_name}
                    onChange={(e) => {
                      if (e.target.value === '__NEW__') {
                        setCustomContractorMode(true);
                        setForm({ ...form, contractor_name: '' });
                      } else {
                        setForm({ ...form, contractor_name: e.target.value });
                      }
                    }}
                    className="saas-input"
                  >
                    <option value="">Select Contractor...</option>
                    {contractors.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                    <option value="__NEW__">+ Add New Contractor...</option>
                  </select>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">Monthly Leave (PL)</label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  value={form.monthly_leave_entitlement}
                  onChange={(e) => setForm({ ...form, monthly_leave_entitlement: Number(e.target.value) })}
                  className="saas-input"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                  Menstrual Leave <span className="font-normal text-[#64748B]">(Optional)</span>
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  value={form.menstrual_leave_balance}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      menstrual_leave_balance: e.target.value === '' ? '' : Math.max(0, Number(e.target.value)),
                    })
                  }
                  placeholder="0"
                  className="saas-input"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                  Optional Leave <span className="font-normal text-[#64748B]">(Optional)</span>
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  value={form.optional_leave_balance}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      optional_leave_balance: e.target.value === '' ? '' : Math.max(0, Number(e.target.value)),
                    })
                  }
                  placeholder="0"
                  className="saas-input"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#0F172A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(form.carry_forward_leave)}
                    onChange={(e) => setForm({ ...form, carry_forward_leave: e.target.checked })}
                    className="accent-[#2563EB] w-4 h-4 rounded"
                  />
                  <span>Allow monthly unused leave balance carry-forward</span>
                </label>
              </div>
            </div>
          </div>

          {/* Section 4: Login Credentials */}
          <div className="space-y-3">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB] border-b border-[#E2E8F0] pb-1.5">
              4. Login Credentials &amp; Access
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {!editingId && (
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">Password *</label>
                  <div className="relative">
                    <input
                      type={showInitialPwd ? 'text' : 'password'}
                      required
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      className="saas-input pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowInitialPwd((p) => !p)}
                      aria-label="Toggle initial password visibility"
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showInitialPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">Role</label>
                <select value={form.role_id} onChange={(e) => setForm({ ...form, role_id: Number(e.target.value) })} className="saas-input">
                  {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">User Status</label>
                <select value={form.user_status} onChange={(e) => setForm({ ...form, user_status: e.target.value })} className="saas-input">
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-4 border-t border-[#E2E8F0]">
            <button type="button" onClick={() => setFormOpen(false)} className="btn-secondary w-full sm:w-auto text-xs">
              Cancel
            </button>
            <button type="submit" className="btn-primary w-full sm:w-auto text-xs">
              {editingId ? 'Save Changes' : 'Create User'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Reset Password Dialog */}
      <ModalDialog
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title="Reset User Password"
        subtitle={resetTarget ? `${resetTarget.employee_name} (${resetTarget.ps_number})` : ''}
      >
        <form onSubmit={handleResetPassword} className="space-y-4">
          {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">{error}</div>}
          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">New Password (min 6 chars)</label>
            <div className="relative">
              <input
                type={showResetPwd ? 'text' : 'password'}
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="saas-input pr-10"
              />
              <button
                type="button"
                onClick={() => setShowResetPwd((p) => !p)}
                aria-label="Toggle reset password visibility"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                {showResetPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-4 border-t border-slate-100">
            <button type="button" onClick={() => setResetTarget(null)} className="btn-secondary w-full sm:w-auto text-xs">
              Cancel
            </button>
            <button type="submit" className="btn-primary w-full sm:w-auto text-xs">
              Reset Password
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
