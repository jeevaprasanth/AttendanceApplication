import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, Check, X, Power, Loader2 } from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useConfirm } from '../../context/ConfirmContext.jsx';
import CenteredModal from '../common/CenteredModal.jsx';

export default function ActivityManagementModal({ open, onClose }) {
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(false);
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editingName, setEditingName] = useState('');

  const loadActivities = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/activities?includeInactive=1');
      setActivities(res?.activities || []);
    } catch (err) {
      showToast(err?.message || 'Failed to load activities.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (open) loadActivities();
  }, [open, loadActivities]);

  const handleCreate = async (e) => {
    e.preventDefault();
    const clean = newName.trim();
    if (clean.length < 2) return;
    setBusy(true);
    try {
      await apiRequest('/activities', { method: 'POST', body: { name: clean } });
      setNewName('');
      showToast('Activity created.', 'success');
      await loadActivities();
    } catch (err) {
      showToast(err?.message || 'Failed to create activity.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRename = async (id) => {
    const clean = editingName.trim();
    if (clean.length < 2) return;
    try {
      await apiRequest(`/activities/${id}`, { method: 'PATCH', body: { name: clean } });
      setEditingId(null);
      showToast('Activity updated.', 'success');
      await loadActivities();
    } catch (err) {
      showToast(err?.message || 'Failed to update activity.', 'error');
    }
  };

  const handleToggleActive = async (act) => {
    try {
      await apiRequest(`/activities/${act.id}`, {
        method: 'PATCH',
        body: { is_active: !act.is_active },
      });
      showToast(act.is_active ? 'Activity deactivated.' : 'Activity activated.', 'info');
      await loadActivities();
    } catch (err) {
      showToast(err?.message || 'Failed to update activity status.', 'error');
    }
  };

  const handleDelete = async (act) => {
    const ok = await confirm({
      title: 'Delete Activity',
      message: `Delete "${act.name}"? Only unused activities can be deleted.`,
      confirmText: 'Delete',
      cancelText: 'Cancel',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await apiRequest(`/activities/${act.id}`, { method: 'DELETE' });
      showToast('Activity deleted.', 'info');
      await loadActivities();
    } catch (err) {
      showToast(err?.message || 'Cannot delete this activity.', 'error');
    }
  };

  return (
    <CenteredModal open={open} onClose={onClose} title="Manage DPR Activities" maxWidthClass="max-w-lg">
      <div className="p-5 space-y-4">
        <form onSubmit={handleCreate} className="flex items-center gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Enter new activity name..."
            className="saas-input flex-1 h-9 text-xs"
            required
          />
          <button
            type="submit"
            disabled={busy || newName.trim().length < 2}
            className="btn-primary h-9 px-3.5 text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            Add
          </button>
        </form>

        <div className="max-h-72 overflow-y-auto space-y-1.5 pr-1">
          {loading ? (
            <div className="py-6 flex items-center justify-center gap-2 text-xs text-[#64748B]">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading activities...
            </div>
          ) : activities.length === 0 ? (
            <div className="py-6 text-center text-xs text-[#64748B]">
              No activities created yet. Add one above so employees can select it in their DPR.
            </div>
          ) : (
            activities.map((a) => (
              <div
                key={a.id}
                className="flex items-center justify-between gap-2 rounded-[10px] border border-[#E2E8F0] dark:border-[#2A3B59] px-3 py-2 text-xs bg-white dark:bg-[#162238]"
              >
                {editingId === a.id ? (
                  <div className="flex items-center gap-1.5 flex-1">
                    <input
                      type="text"
                      value={editingName}
                      onChange={(e) => setEditingName(e.target.value)}
                      className="saas-input h-7 text-xs flex-1"
                      autoFocus
                    />
                    <button type="button" onClick={() => handleSaveRename(a.id)} className="p-1 text-emerald-600 cursor-pointer">
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button type="button" onClick={() => setEditingId(null)} className="p-1 text-[#64748B] cursor-pointer">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="min-w-0 flex items-center gap-2">
                      <span className={`font-semibold truncate ${a.is_active ? 'text-[#0F172A] dark:text-[#F8FAFC]' : 'text-[#94A3B8] line-through'}`}>
                        {a.name}
                      </span>
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${a.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                        {a.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        title="Rename"
                        onClick={() => {
                          setEditingId(a.id);
                          setEditingName(a.name);
                        }}
                        className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-[#1E2E4A] text-[#64748B] cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title={a.is_active ? 'Deactivate' : 'Activate'}
                        onClick={() => handleToggleActive(a)}
                        className={`p-1.5 rounded hover:bg-slate-100 dark:hover:bg-[#1E2E4A] cursor-pointer ${a.is_active ? 'text-amber-600' : 'text-emerald-600'}`}
                      >
                        <Power className="w-3.5 h-3.5" />
                      </button>
                      {a.usage_count === 0 && (
                        <button
                          type="button"
                          title="Delete unused activity"
                          onClick={() => handleDelete(a)}
                          className="p-1.5 rounded hover:bg-rose-50 text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </CenteredModal>
  );
}
