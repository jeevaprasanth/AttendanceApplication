import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  X,
  Users,
  Edit3,
  Check,
  UserPlus,
  UserMinus,
  Trash2,
  Camera,
  Loader2,
  MoreVertical,
  ShieldCheck,
  ShieldOff,
} from 'lucide-react';
import { apiRequest, getApiBase, getToken } from '../../utils/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useConfirm } from '../../context/ConfirmContext.jsx';
import UserAvatar from '../common/UserAvatar.jsx';

/**
 * Right-side Group Information & Members Panel.
 * - Normal employees: read-only info & member list.
 * - Admins: Edit Name/Description, Change Group Picture, Add/Remove Members, Delete Group.
 */
export default function GroupInfoPanel({
  groupId,
  employees = [],
  onClose,
  onSelectMember,
  onGroupChanged,
  onGroupDeleted,
}) {
  const { showToast } = useToast();
  const { confirm } = useConfirm();

  const [loading, setLoading] = useState(false);
  const [group, setGroup] = useState(null);
  const [members, setMembers] = useState([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isCreator, setIsCreator] = useState(false);
  const [openMenuId, setOpenMenuId] = useState(null);

  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [saving, setSaving] = useState(false);

  const [addOpen, setAddOpen] = useState(false);
  const [addIds, setAddIds] = useState([]);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [pendingAvatarFile, setPendingAvatarFile] = useState(null);
  const [pendingAvatarPreview, setPendingAvatarPreview] = useState('');
  const avatarInputRef = useRef(null);

  useEffect(() => {
    return () => {
      if (pendingAvatarPreview) URL.revokeObjectURL(pendingAvatarPreview);
    };
  }, [pendingAvatarPreview]);

  const loadGroup = useCallback(async () => {
    if (!groupId) return;
    setLoading(true);
    try {
      const res = await apiRequest(`/communication/groups/${groupId}`);
      setGroup(res?.group || null);
      setMembers(res?.members || []);
      setIsAdmin(Boolean(res?.canManageGroup ?? res?.isAdmin));
      setIsCreator(Boolean(res?.isCreator));
      setEditName(res?.group?.group_name || '');
      setEditDesc(res?.group?.description || '');
    } catch (err) {
      showToast(err?.message || 'Unable to load group details.', 'error');
      setGroup(null);
    } finally {
      setLoading(false);
    }
  }, [groupId, showToast]);

  useEffect(() => {
    loadGroup();
  }, [loadGroup]);

  useEffect(() => {
    const onUpdated = (e) => {
      if (Number(e.detail?.groupId) === Number(groupId)) loadGroup();
    };
    window.addEventListener('attendflow:comm-group-updated', onUpdated);
    return () => window.removeEventListener('attendflow:comm-group-updated', onUpdated);
  }, [groupId, loadGroup]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!groupId) return null;

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editName.trim()) {
      showToast('Group name cannot be empty.', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiRequest(`/communication/groups/${groupId}`, {
        method: 'PATCH',
        body: { group_name: editName.trim(), description: editDesc.trim() },
      });
      showToast('Group updated.', 'success');
      setEditing(false);
      await loadGroup();
      onGroupChanged?.();
    } catch (err) {
      showToast(err?.message || 'Failed to update group.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarSelect = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type || '')) {
      showToast('Please select a JPG, JPEG, PNG, or WebP image.', 'error');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('Group picture must be 5 MB or smaller.', 'error');
      return;
    }
    if (pendingAvatarPreview) URL.revokeObjectURL(pendingAvatarPreview);
    setPendingAvatarFile(file);
    setPendingAvatarPreview(URL.createObjectURL(file));
  };

  const handleCancelAvatarPreview = () => {
    if (pendingAvatarPreview) URL.revokeObjectURL(pendingAvatarPreview);
    setPendingAvatarFile(null);
    setPendingAvatarPreview('');
  };

  const handleSaveAvatar = async () => {
    if (!pendingAvatarFile) return;
    setUploadingAvatar(true);
    try {
      const fd = new FormData();
      fd.append('avatar', pendingAvatarFile);
      const res = await fetch(`${getApiBase()}/communication/groups/${groupId}/avatar`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${getToken()}` },
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Upload failed.');
      showToast('Group picture updated.', 'success');
      handleCancelAvatarPreview();
      await loadGroup();
      onGroupChanged?.();
    } catch (err) {
      showToast(err?.message || 'Failed to update group picture.', 'error');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    const ok = await confirm({
      title: 'Remove Group Picture',
      message: 'Remove this group profile image and restore the default group icon?',
      confirmText: 'Remove',
      cancelText: 'Cancel',
      variant: 'danger',
    });
    if (!ok) return;
    setUploadingAvatar(true);
    try {
      await apiRequest(`/communication/groups/${groupId}/avatar`, { method: 'DELETE' });
      showToast('Group picture removed.', 'info');
      await loadGroup();
      onGroupChanged?.();
    } catch (err) {
      showToast(err?.message || 'Failed to remove group picture.', 'error');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleAddMembers = async () => {
    if (addIds.length === 0) return;
    try {
      await apiRequest(`/communication/groups/${groupId}/members`, {
        method: 'POST',
        body: { member_ids: addIds },
      });
      showToast('Members added to group.', 'success');
      setAddIds([]);
      setAddOpen(false);
      await loadGroup();
      onGroupChanged?.();
    } catch (err) {
      showToast(err?.message || 'Failed to add members.', 'error');
    }
  };

  const handleSetMemberRole = async (member, nextRole) => {
    setOpenMenuId(null);
    if (nextRole === 'MEMBER') {
      const ok = await confirm({
        title: 'Remove Group Admin',
        message: `Remove Group Admin access from "${member.employee_name}"? They will remain a normal Group Member with all existing messages and tasks preserved.`,
        confirmText: 'Remove Admin',
        cancelText: 'Cancel',
        variant: 'warning',
      });
      if (!ok) return;
    }
    try {
      await apiRequest(`/communication/groups/${groupId}/members/${member.id}/role`, {
        method: 'PATCH',
        body: { role: nextRole },
      });
      showToast(
        nextRole === 'ADMIN'
          ? `${member.employee_name} is now a Group Admin.`
          : `Removed Group Admin access from ${member.employee_name}.`,
        'success'
      );
      await loadGroup();
      onGroupChanged?.();
    } catch (err) {
      showToast(err?.message || 'Failed to update Group Admin role.', 'error');
    }
  };

  const handleRemoveMember = async (member) => {
    setOpenMenuId(null);
    const ok = await confirm({
      title: 'Remove Member',
      message: `Remove "${member.employee_name}" from this group? Their employee account and past messages will not be deleted.`,
      confirmText: 'Remove',
      cancelText: 'Cancel',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await apiRequest(`/communication/groups/${groupId}/members/${member.id}`, {
        method: 'DELETE',
      });
      showToast(`Removed ${member.employee_name}.`, 'info');
      await loadGroup();
      onGroupChanged?.();
    } catch (err) {
      showToast(err?.message || 'Failed to remove member.', 'error');
    }
  };

  const handleDeleteGroup = async () => {
    const ok = await confirm({
      title: 'Delete Group',
      message: `Delete "${group?.group_name || 'this group'}"? Group membership will end, and historical messages will be retained safely.`,
      confirmText: 'Delete Group',
      cancelText: 'Cancel',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await apiRequest(`/communication/groups/${groupId}`, { method: 'DELETE' });
      showToast('Group deleted.', 'info');
      onGroupDeleted?.();
    } catch (err) {
      showToast(err?.message || 'Failed to delete group.', 'error');
    }
  };

  const existingIds = new Set(members.map((m) => Number(m.id)));
  const candidates = employees.filter((e) => !existingIds.has(Number(e.id)));

  const avatarSrc = pendingAvatarPreview || group?.group_avatar_url || '';

  return (
    <aside
      aria-label="Group Information"
      className="fixed inset-y-0 right-0 z-[9990] w-full max-w-[360px] xl:static xl:z-auto xl:w-[330px] 2xl:w-[360px] xl:shrink-0 h-full flex flex-col bg-white dark:bg-[#162238] border-l border-[#E2E8F0] dark:border-[#24344F] shadow-2xl xl:shadow-none min-h-0 overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-[#E2E8F0] dark:border-[#24344F] flex items-center justify-between gap-2 shrink-0">
        <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] truncate flex items-center gap-2">
          <Users className="w-4 h-4 text-[#2563EB]" />
          <span>Group Info</span>
        </h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close group info"
          className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-[#1E2E4A] text-[#64748B] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-4 min-h-0">
        {loading ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-[#64748B]">
            <Loader2 className="w-5 h-5 animate-spin text-[#2563EB]" />
            <span>Loading group info...</span>
          </div>
        ) : !group ? (
          <div className="py-10 text-center text-xs text-[#64748B]">Group details unavailable.</div>
        ) : (
          <>
            {/* Header Card */}
            <div className="rounded-[16px] bg-gradient-to-br from-[#EFF6FF] via-white to-[#F8FAFF] dark:from-[#1E2E4A] dark:via-[#162238] dark:to-[#111C30] border border-[#E2E8F0] dark:border-[#2A3B59] p-4 flex flex-col items-center text-center gap-2.5">
              <div className="relative">
                <UserAvatar
                  src={avatarSrc}
                  name={group.group_name}
                  className="w-20 h-20 ring-4 ring-white dark:ring-[#162238] shadow-md"
                  textClassName="text-xl"
                />
                {isAdmin && (
                  <>
                    <input
                      ref={avatarInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={handleAvatarSelect}
                    />
                    <button
                      type="button"
                      disabled={uploadingAvatar}
                      onClick={() => avatarInputRef.current?.click()}
                      title="Change Group Picture"
                      className="absolute bottom-0 right-0 w-7 h-7 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white flex items-center justify-center shadow cursor-pointer disabled:opacity-50"
                    >
                      <Camera className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>

              {/* Preview & Save / Cancel Controls before uploading */}
              {isAdmin && pendingAvatarFile && (
                <div className="flex items-center justify-center gap-2 pt-0.5">
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={handleCancelAvatarPreview}
                    className="h-7 px-2.5 rounded-[7px] border border-[#CBD5E1] dark:border-[#334155] text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={handleSaveAvatar}
                    className="h-7 px-3 rounded-[7px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    {uploadingAvatar && <Loader2 className="w-3 h-3 animate-spin" />}
                    Save Photo
                  </button>
                </div>
              )}

              {isAdmin && !pendingAvatarFile && group?.group_avatar_url && (
                <button
                  type="button"
                  disabled={uploadingAvatar}
                  onClick={handleRemoveAvatar}
                  className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer disabled:opacity-50"
                >
                  Remove photo
                </button>
              )}

              {editing && isAdmin ? (
                <form onSubmit={handleSaveEdit} className="w-full space-y-2 text-left mt-1">
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    placeholder="Group name"
                    className="saas-input text-xs h-9"
                  />
                  <textarea
                    rows={2}
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    placeholder="Description (optional)"
                    className="saas-input text-xs py-2"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditing(false)}
                      className="btn-secondary text-xs px-3 h-8"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="btn-primary text-xs px-3 h-8 inline-flex items-center gap-1"
                    >
                      <Check className="w-3.5 h-3.5" /> Save
                    </button>
                  </div>
                </form>
              ) : (
                <div className="w-full min-w-0 space-y-1">
                  <h4 className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC] break-words">
                    {group.group_name}
                  </h4>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8] break-words">
                    {group.description || 'No group description.'}
                  </p>
                  <div className="text-[11px] font-semibold text-[#2563EB] pt-0.5">
                    {members.length} Member{members.length === 1 ? '' : 's'}
                  </div>
                </div>
              )}

              {isAdmin && !editing && (
                <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setEditing(true)}
                    className="h-8 px-2.5 rounded-[8px] border border-[#CBD5E1] dark:border-[#334155] text-[11px] font-semibold text-[#334155] dark:text-[#CBD5E1] hover:bg-slate-50 dark:hover:bg-[#1E2E4A] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Edit3 className="w-3 h-3" /> Edit Group
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddOpen((v) => !v)}
                    className="h-8 px-2.5 rounded-[8px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <UserPlus className="w-3 h-3" /> Add Members
                  </button>
                  {isCreator && (
                    <button
                      type="button"
                      onClick={handleDeleteGroup}
                      className="h-8 px-2.5 rounded-[8px] bg-rose-50 dark:bg-rose-950/40 text-rose-600 hover:bg-rose-100 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" /> Delete
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Admin-only Add Members Picker */}
            {isAdmin && addOpen && (
              <div className="rounded-[12px] border border-[#E2E8F0] dark:border-[#2A3B59] bg-[#F8FAFC] dark:bg-[#0D1626] p-3 space-y-2">
                <div className="text-[11px] font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                  Add Employees ({addIds.length} selected)
                </div>
                <div className="max-h-36 overflow-y-auto space-y-1">
                  {candidates.length === 0 ? (
                    <div className="text-[11px] text-[#64748B]">All employees are already members.</div>
                  ) : (
                    candidates.map((emp) => (
                      <label key={emp.id} className="flex items-center gap-2 text-xs px-1.5 py-1 rounded hover:bg-white dark:hover:bg-[#162238] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={addIds.includes(Number(emp.id))}
                          onChange={() =>
                            setAddIds((prev) =>
                              prev.includes(Number(emp.id))
                                ? prev.filter((x) => x !== Number(emp.id))
                                : [...prev, Number(emp.id)]
                            )
                          }
                          className="accent-[#2563EB]"
                        />
                        <span className="truncate">{emp.employee_name}</span>
                      </label>
                    ))
                  )}
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAddOpen(false);
                      setAddIds([]);
                    }}
                    className="h-7 px-2.5 rounded-[7px] border border-[#CBD5E1] text-[11px] font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={addIds.length === 0}
                    onClick={handleAddMembers}
                    className="h-7 px-2.5 rounded-[7px] bg-[#2563EB] text-white text-[11px] font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    Add Selected
                  </button>
                </div>
              </div>
            )}

            {/* Members List */}
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] px-1">
                Members ({members.length})
              </div>
              <div className="space-y-1.5">
                {members.map((m) => {
                  const dotColor =
                    m.presence === 'BUSY'
                      ? 'bg-rose-500'
                      : m.presence === 'ONLINE'
                        ? 'bg-emerald-500'
                        : 'bg-slate-400';
                  return (
                    <div
                      key={m.id}
                      className="rounded-[12px] p-2.5 bg-[#F8FAFF] dark:bg-[#1C2B45] border border-[#E2E8F0] dark:border-[#2A3B59] flex items-center gap-2.5 min-w-0"
                    >
                      <button
                        type="button"
                        onClick={() => onSelectMember?.(m.id)}
                        className="flex-1 flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
                      >
                        <div className="relative shrink-0">
                          <UserAvatar
                            src={m.profile_image_url}
                            name={m.employee_name}
                            className="w-9 h-9"
                            textClassName="text-xs"
                          />
                          <span
                            title={m.presence || 'OFFLINE'}
                            className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full ring-2 ring-white dark:ring-[#1C2B45] ${dotColor}`}
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-xs font-bold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                              {m.employee_name}
                            </span>
                            {(m.is_creator || m.group_role === 'CREATOR') && (
                              <span className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-700/50 text-[9.5px] font-bold text-indigo-700 dark:text-indigo-300 shrink-0">
                                Creator
                              </span>
                            )}
                            {!(m.is_creator || m.group_role === 'CREATOR') && (m.is_group_admin || m.group_role === 'ADMIN') && (
                              <span className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-700/50 text-[9.5px] font-bold text-[#2563EB] dark:text-[#93C5FD] shrink-0">
                                Admin
                              </span>
                            )}
                          </div>
                          <div className="text-[10.5px] text-[#64748B] truncate">
                            {m.designation || 'Employee'}
                          </div>
                        </div>
                      </button>

                      {!(m.is_creator || m.group_role === 'CREATOR') && (isCreator || isAdmin) && (
                        <div className="relative shrink-0">
                          <button
                            type="button"
                            onClick={() => setOpenMenuId((cur) => (cur === m.id ? null : m.id))}
                            title={`Options for ${m.employee_name}`}
                            aria-label={`Options for ${m.employee_name}`}
                            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-slate-200/70 dark:hover:bg-[#2A3B59] cursor-pointer"
                          >
                            <MoreVertical className="w-3.5 h-3.5" />
                          </button>

                          {openMenuId === m.id && (
                            <div className="absolute right-0 top-full mt-1 w-48 rounded-[10px] border border-[#CBD5E1] dark:border-[#304363] bg-white dark:bg-[#162238] shadow-xl py-1 z-30 text-xs">
                              {isCreator && !(m.is_group_admin || m.group_role === 'ADMIN') && (
                                <button
                                  type="button"
                                  onClick={() => handleSetMemberRole(m, 'ADMIN')}
                                  className="w-full px-3 py-2 text-left flex items-center gap-2 text-[#0F172A] dark:text-[#F8FAFC] hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer"
                                >
                                  <ShieldCheck className="w-3.5 h-3.5 text-[#2563EB]" />
                                  <span>Make Group Admin</span>
                                </button>
                              )}
                              {isCreator && (m.is_group_admin || m.group_role === 'ADMIN') && (
                                <button
                                  type="button"
                                  onClick={() => handleSetMemberRole(m, 'MEMBER')}
                                  className="w-full px-3 py-2 text-left flex items-center gap-2 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer"
                                >
                                  <ShieldOff className="w-3.5 h-3.5" />
                                  <span>Remove Group Admin</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleRemoveMember(m)}
                                className="w-full px-3 py-2 text-left flex items-center gap-2 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                              >
                                <UserMinus className="w-3.5 h-3.5" />
                                <span>Remove from Group</span>
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
