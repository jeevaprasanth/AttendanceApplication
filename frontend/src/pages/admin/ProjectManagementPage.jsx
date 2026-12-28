import React, { useEffect, useMemo, useState } from 'react';
import {
  FolderPlus,
  Edit2,
  Trash2,
  Calendar,
  ArrowLeft,
  Eye,
  Search,
  FolderKanban,
  CheckCircle2,
  Clock3,
  Archive,
  Users,
  Loader2,
} from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useConfirm } from '../../context/ConfirmContext.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import ModalDialog from '../../components/common/ModalDialog.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import UserAvatar from '../../components/common/UserAvatar.jsx';
import { useSearchDeepLink } from '../../utils/useSearchDeepLink.js';

const EMPTY_PRJ = {
  project_name: '',
  project_code: '',
  project_description: '',
  start_date: new Date().toISOString().slice(0, 10),
  end_date: '',
  project_status: 'Active',
};

export default function ProjectManagementPage({ navContext }) {
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const [projects, setProjects] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_PRJ);
  const [detailProject, setDetailProject] = useState(null);
  const [assignedEmployees, setAssignedEmployees] = useState([]);
  const [assignedTotal, setAssignedTotal] = useState(0);
  const [assignedDepartments, setAssignedDepartments] = useState([]);
  const [assignedLoading, setAssignedLoading] = useState(false);
  const [assignedError, setAssignedError] = useState('');
  const [empSearchQuery, setEmpSearchQuery] = useState('');
  const [empDeptFilter, setEmpDeptFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [error, setError] = useState('');

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projects.filter((p) => {
      const matchQ =
        !q ||
        (p.project_name || '').toLowerCase().includes(q) ||
        (p.project_code || '').toLowerCase().includes(q) ||
        (p.project_description || '').toLowerCase().includes(q);
      const matchStatus = statusFilter === 'ALL' || p.project_status === statusFilter;
      return matchQ && matchStatus;
    });
  }, [projects, searchQuery, statusFilter]);

  const projectSummary = useMemo(() => {
    const active = projects.filter((p) => p.project_status === 'Active').length;
    const plannedOrHold = projects.filter((p) => p.project_status === 'Planned' || p.project_status === 'On Hold').length;
    const completed = projects.filter((p) => p.project_status === 'Completed').length;
    return [
      { label: 'Total Projects', value: projects.length, icon: FolderKanban, tone: 'bg-blue-50 text-[#2563EB] border-blue-200/70' },
      { label: 'Active', value: active, icon: CheckCircle2, tone: 'bg-emerald-50 text-[#10B981] border-emerald-200/70' },
      { label: 'Planned / On Hold', value: plannedOrHold, icon: Clock3, tone: 'bg-amber-50 text-[#F59E0B] border-amber-200/70' },
      { label: 'Completed', value: completed, icon: Archive, tone: 'bg-slate-100 text-[#64748B] border-[#E2E8F0]' },
    ];
  }, [projects]);

  const loadAll = async () => {
    const pRes = await apiRequest('/projects');
    setProjects(pRes.projects || []);
  };

  useEffect(() => {
    loadAll().catch((err) => showToast(err.message, 'error'));

    let timer = null;
    const onDataChanged = (e) => {
      const scope = e.detail?.scope;
      if (!['projects', 'users', 'reconnect'].includes(scope)) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        loadAll().catch(() => {});
      }, 350);
    };
    window.addEventListener('attendflow:data-changed', onDataChanged);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('attendflow:data-changed', onDataChanged);
    };
  }, []);

  useEffect(() => {
    const projectId = detailProject?.id;
    if (!projectId) {
      setAssignedEmployees([]);
      setAssignedTotal(0);
      setAssignedDepartments([]);
      setAssignedError('');
      setEmpSearchQuery('');
      setEmpDeptFilter('ALL');
      return undefined;
    }

    let cancelled = false;
    setAssignedLoading(true);
    setAssignedError('');
    setEmpSearchQuery('');
    setEmpDeptFilter('ALL');

    apiRequest(`/projects/${projectId}/employees`)
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res?.employees) ? res.employees : [];
        setAssignedEmployees(list);
        setAssignedTotal(Number(res?.total_assigned_employees ?? list.length));
        setAssignedDepartments(Array.isArray(res?.departments) ? res.departments : []);
      })
      .catch((err) => {
        if (cancelled) return;
        setAssignedEmployees([]);
        setAssignedTotal(0);
        setAssignedDepartments([]);
        setAssignedError(err.message || 'Failed to load assigned employees.');
      })
      .finally(() => {
        if (!cancelled) setAssignedLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [detailProject?.id]);

  const filteredAssignedEmployees = useMemo(() => {
    const q = empSearchQuery.trim().toLowerCase();
    return assignedEmployees.filter((emp) => {
      const matchDept = empDeptFilter === 'ALL' || (emp.department_name || '') === empDeptFilter;
      if (!matchDept) return false;
      if (!q) return true;
      return (
        (emp.employee_name || '').toLowerCase().includes(q) ||
        (emp.ps_number || '').toLowerCase().includes(q) ||
        (emp.designation || '').toLowerCase().includes(q) ||
        (emp.department_name || '').toLowerCase().includes(q)
      );
    });
  }, [assignedEmployees, empSearchQuery, empDeptFilter]);

  useEffect(() => {
    if (navContext?.projectId && projects.length > 0) {
      const match = projects.find((p) => Number(p.id) === Number(navContext.projectId));
      if (match) setDetailProject(match);
    }
  }, [navContext?.nonce, projects]);

  useSearchDeepLink(navContext, (ctx) => {
    if (ctx.action === 'create') {
      setDetailProject(null);
      setEditingId(null);
      setError('');
      setForm(EMPTY_PRJ);
      setModalOpen(true);
    } else if (ctx.projectId) {
      const match = projects.find((p) => Number(p.id) === Number(ctx.projectId));
      if (match) setDetailProject(match);
    } else {
      setDetailProject(null);
    }
  });

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    try {
      if (editingId) {
        await apiRequest(`/projects/${editingId}`, { method: 'PATCH', body: JSON.stringify(form) });
        showToast(`Updated project ${form.project_name}.`, 'success');
      } else {
        await apiRequest('/projects', { method: 'POST', body: JSON.stringify(form) });
        showToast(`Created project ${form.project_name}.`, 'success');
      }
      setModalOpen(false);
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDelete = async (p) => {
    const ok = await confirm({
      title: 'Confirm Action',
      message: `Are you sure you want to delete project "${p.project_name}"? This action cannot be undone.`,
      confirmText: 'Confirm',
      cancelText: 'Cancel',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await apiRequest(`/projects/${p.id}`, { method: 'DELETE' });
      showToast(`Deleted project ${p.project_name}.`, 'info');
      if (detailProject?.id === p.id) setDetailProject(null);
      await loadAll();
    } catch (err) {
      showToast(err.message || 'Failed to delete project', 'error');
    }
  };

  // Dedicated Project Details View
  if (detailProject) {
    return (
      <div className="space-y-6 animate-page-enter">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setDetailProject(null)}
            className="btn-secondary w-full sm:w-auto text-xs"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Projects</span>
          </button>
        </div>

        <div className="app-card p-5 sm:p-6 space-y-4 min-w-0">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <span className="inline-block px-2.5 py-0.5 rounded-md bg-blue-50 text-[#2563EB] text-xs font-bold mb-2">
                {detailProject.project_code}
              </span>
              <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A] break-words">{detailProject.project_name}</h1>
              <p className="text-sm text-[#64748B] mt-1">
                {detailProject.project_description || 'No project description recorded.'}
              </p>
            </div>
            <StatusBadge status={detailProject.project_status} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-100 text-xs">
            <div className="app-subcard p-3.5">
              <div className="text-[#64748B]">Start Date</div>
              <div className="font-bold text-[#0F172A] text-sm mt-0.5">{detailProject.start_date}</div>
            </div>
            <div className="app-subcard p-3.5">
              <div className="text-[#64748B]">End Date</div>
              <div className="font-bold text-[#0F172A] text-sm mt-0.5">{detailProject.end_date || 'Ongoing'}</div>
            </div>
            <div className="app-subcard p-3.5 flex items-center justify-between gap-3">
              <div>
                <div className="text-[#64748B]">Total Assigned Employees</div>
                <div className="font-bold text-[#2563EB] text-lg mt-0.5 tabular-nums">
                  {assignedLoading ? '—' : assignedTotal}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#2563EB] border border-blue-200/70 flex items-center justify-center shrink-0">
                <Users className="w-5 h-5" />
              </div>
            </div>
          </div>
        </div>

        {/* Assigned Employees Section */}
        <div className="app-card p-5 sm:p-6 space-y-4 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-[#0F172A] flex items-center gap-2">
                <Users className="w-4 h-4 text-[#2563EB]" />
                <span>Assigned Employees</span>
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                {detailProject.project_name} ({detailProject.project_code}) · Total Assigned Employees:{' '}
                <span className="font-bold text-[#0F172A] tabular-nums">
                  {assignedLoading ? '—' : assignedTotal}
                </span>
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full sm:w-auto">
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={empSearchQuery}
                  onChange={(e) => setEmpSearchQuery(e.target.value)}
                  placeholder="Search name, PS no, designation..."
                  className="saas-input pl-9 text-xs"
                />
              </div>
              {assignedDepartments.length > 0 && (
                <select
                  value={empDeptFilter}
                  onChange={(e) => setEmpDeptFilter(e.target.value)}
                  aria-label="Filter assigned employees by department"
                  className="saas-input w-full sm:w-48 text-xs font-medium"
                >
                  <option value="ALL">All Departments</option>
                  {assignedDepartments.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {assignedLoading ? (
            <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-[#64748B]">
              <Loader2 className="w-5 h-5 animate-spin text-[#2563EB]" />
              <span>Loading assigned employees...</span>
            </div>
          ) : assignedError ? (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
              {assignedError}
            </div>
          ) : assignedEmployees.length === 0 ? (
            <EmptyState
              message="No Employees Assigned"
              subtext="No active employees are currently assigned to this project."
            />
          ) : filteredAssignedEmployees.length === 0 ? (
            <EmptyState
              message="No Matching Employees"
              subtext="Try adjusting your search query or department filter."
            />
          ) : (
            <div className="overflow-x-auto -mx-2 px-2">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-700 text-[#64748B] uppercase tracking-wider text-[11px]">
                    <th className="py-3 px-3 font-semibold w-14">S.No</th>
                    <th className="py-3 px-3 font-semibold w-16">Photo</th>
                    <th className="py-3 px-3 font-semibold">Employee Name</th>
                    <th className="py-3 px-3 font-semibold">PS Number</th>
                    <th className="py-3 px-3 font-semibold">Designation</th>
                    <th className="py-3 px-3 font-semibold">Department</th>
                    <th className="py-3 px-3 font-semibold">Reporting Manager</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredAssignedEmployees.map((emp, idx) => (
                    <tr
                      key={emp.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-3 font-semibold text-[#64748B] tabular-nums">{idx + 1}</td>
                      <td className="py-3 px-3">
                        <UserAvatar
                          src={emp.profile_image_url}
                          name={emp.employee_name}
                          className="w-9 h-9"
                          textClassName="text-xs"
                        />
                      </td>
                      <td className="py-3 px-3 font-semibold text-[#0F172A]">{emp.employee_name || '—'}</td>
                      <td className="py-3 px-3 font-medium text-[#334155] tabular-nums">{emp.ps_number || '—'}</td>
                      <td className="py-3 px-3 text-[#475569]">{emp.designation || '—'}</td>
                      <td className="py-3 px-3 text-[#475569]">{emp.department_name || '—'}</td>
                      <td className="py-3 px-3 text-[#475569]">{emp.reporting_manager || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-page-enter">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A] tracking-tight">Project Management</h1>
          
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingId(null);
            setError('');
            setForm(EMPTY_PRJ);
            setModalOpen(true);
          }}
          className="btn-primary w-full sm:w-auto self-start sm:self-auto"
        >
          <FolderPlus className="w-4 h-4" />
          <span>Create Project</span>
        </button>
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {projectSummary.map((st) => {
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

      {/* Search & Status Filter */}
      <div className="app-card p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="relative w-full sm:max-w-sm">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search project code, name, or description..."
            className="saas-input pl-10"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter projects by status"
          className="saas-input w-full sm:w-44 text-xs font-medium"
        >
          <option value="ALL">All Statuses</option>
          <option value="Active">Active</option>
          <option value="Planned">Planned</option>
          <option value="On Hold">On Hold</option>
          <option value="Completed">Completed</option>
        </select>
      </div>

      {filteredProjects.length === 0 ? (
        <div className="app-card p-6 sm:p-8">
          <EmptyState message="No Data Available" subtext="Create or adjust your filters to view projects." />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 items-stretch">
          {filteredProjects.map((p) => (
            <div key={p.id} data-search-row={`project-${p.id}`} className="app-card app-card-lift p-5 h-full min-w-0 flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className="inline-block px-2 py-0.5 rounded-md bg-blue-50 text-[#2563EB] text-[11px] font-bold mb-1.5">
                      {p.project_code}
                    </span>
                    <h2 className="text-[16px] font-semibold text-[#0F172A] truncate">{p.project_name}</h2>
                  </div>
                  <StatusBadge status={p.project_status} />
                </div>

                <p className="text-xs text-[#64748B] line-clamp-2 leading-relaxed">
                  {p.project_description || 'No description provided.'}
                </p>

                <div className="inline-flex items-center gap-1.5 text-xs text-[#64748B] bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-100">
                  <Calendar className="w-3.5 h-3.5 text-[#2563EB]" />
                  <span>{p.start_date}</span>
                  <span>→</span>
                  <span>{p.end_date || 'Ongoing'}</span>
                </div>
              </div>

              <div className="pt-3.5 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2">
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setDetailProject(p)}
                    title="Project details"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Details</span>
                  </button>
                  <button
                    type="button"
                    title="Edit project"
                    onClick={() => {
                      setEditingId(p.id);
                      setError('');
                      setForm({
                        project_name: p.project_name,
                        project_code: p.project_code,
                        project_description: p.project_description || '',
                        start_date: p.start_date,
                        end_date: p.end_date || '',
                        project_status: p.project_status,
                      });
                      setModalOpen(true);
                    }}
                    className="btn-icon hover:text-[#2563EB] hover:bg-blue-50"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    title="Delete project"
                    onClick={() => handleDelete(p)}
                    className="btn-icon hover:text-[#EF4444] hover:bg-rose-50"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Project Dialog */}
      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Project' : 'Create Project'}
        
      >
        <form onSubmit={handleSave} className="space-y-4">
          {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">{error}</div>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">Project Name *</label>
              <input required value={form.project_name} onChange={(e) => setForm({ ...form, project_name: e.target.value })} className="saas-input" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">Project Code (Optional)</label>
              <input value={form.project_code} onChange={(e) => setForm({ ...form, project_code: e.target.value })} placeholder="Auto-generated if left blank" className="saas-input" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">Start Date *</label>
              <input type="date" required value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} className="saas-input" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">End Date</label>
              <input type="date" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} className="saas-input" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">Project Status</label>
              <select value={form.project_status} onChange={(e) => setForm({ ...form, project_status: e.target.value })} className="saas-input">
                <option value="Active">Active</option>
                <option value="Planned">Planned</option>
                <option value="On Hold">On Hold</option>
                <option value="Completed">Completed</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">Description</label>
              <textarea rows={2} value={form.project_description} onChange={(e) => setForm({ ...form, project_description: e.target.value })} className="saas-input" />
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-4 border-t border-slate-100">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary w-full sm:w-auto text-xs">
              Cancel
            </button>
            <button type="submit" className="btn-primary w-full sm:w-auto text-xs">
              {editingId ? 'Save Project' : 'Create Project'}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
