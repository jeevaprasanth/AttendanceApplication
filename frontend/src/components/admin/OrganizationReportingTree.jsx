import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Network,
  Save,
  Plus,
  X,
  ArrowLeft,
  ArrowRight,
  GripVertical,
  RefreshCw,
  AlertCircle,
  Camera,
  ZoomIn,
  ZoomOut,
  Maximize2,
} from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import UserAvatar from '../common/UserAvatar.jsx';
import ImageCropModal from '../common/ImageCropModal.jsx';

function EmployeeHoverTooltip({ state }) {
  if (!state?.emp) return null;
  const { emp, x, y } = state;
  const dpr = emp.dpr_hover || {};
  const tasks = Array.isArray(dpr.assigned_tasks) ? dpr.assigned_tasks : [];
  const tooltipW = 310;
  const tooltipH = tasks.length > 0 ? 310 : 230;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
  const left = Math.max(12, Math.min(x + 14, vw - tooltipW - 12));
  const top = Math.max(12, Math.min(y + 14, vh - tooltipH - 12));

  return createPortal(
    <div
      role="tooltip"
      style={{ position: 'fixed', left, top, width: tooltipW, zIndex: 10080, pointerEvents: 'none' }}
      className="rounded-[14px] border border-[#CBD5E1] dark:border-[#304363] bg-white/98 dark:bg-[#0F1A30]/98 shadow-2xl p-3.5 text-xs space-y-2 backdrop-blur-sm"
    >
      <div className="flex items-start justify-between gap-2 border-b border-slate-100 dark:border-[#24344F] pb-2">
        <div className="font-bold text-[#0F172A] dark:text-[#F8FAFC] leading-snug">
          {emp.employee_name}
        </div>
        <span
          className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
            dpr.is_today
              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300'
              : 'bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300'
          }`}
        >
          {dpr.is_today ? 'Today' : 'Latest'}
        </span>
      </div>

      <div className="space-y-1.5 text-[11px]">
        <div className="flex justify-between gap-2">
          <span className="text-[#64748B] shrink-0">Project:</span>
          <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] text-right truncate">
            {dpr.current_working_project || emp.assigned_project_display || '-'}
          </span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-[#64748B] shrink-0">Reporting Date:</span>
          <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] tabular-nums">
            {dpr.reporting_date || '-'}
          </span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-[#64748B] shrink-0">DPR Status:</span>
          <span className="font-semibold text-[#2563EB] dark:text-[#93C5FD] text-right">
            {dpr.dpr_status || 'Pending'}
          </span>
        </div>

        <div className="pt-1 border-t border-slate-100 dark:border-[#24344F] space-y-1">
          <div className="text-[#64748B] font-medium">
            Assigned Tasks ({dpr.total_assigned_tasks ?? tasks.length}):
          </div>
          {tasks.length === 0 ? (
            <div className="text-[#94A3B8] italic">-</div>
          ) : (
            <div className="space-y-1 max-h-24 overflow-hidden">
              {tasks.slice(0, 4).map((t) => (
                <div
                  key={t.task_id}
                  className="rounded-md bg-slate-50 dark:bg-[#162238] border border-slate-200/70 dark:border-[#2A3B59] px-2 py-1"
                >
                  <div className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                    {t.title}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10px] text-[#64748B] mt-0.5">
                    <span>{t.status}</span>
                    {t.due_date && <span className="tabular-nums">Due: {t.due_date}</span>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="pt-1 border-t border-slate-100 dark:border-[#24344F]">
          <div className="text-[#64748B] mb-0.5">Latest DPR Description:</div>
          <div className="text-[#334155] dark:text-[#E2E8F0] line-clamp-3 whitespace-pre-wrap leading-relaxed">
            {dpr.latest_work_description || '-'}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

function ProfileCardContent({ person }) {
  const indicator = person?.dpr_hover?.task_indicator || null;
  return (
    <div className="flex flex-col items-center text-center">
      <div className="relative">
        <UserAvatar
          src={person?.profile_image_url}
          name={person?.employee_name}
          className="w-16 h-16 ring-2 ring-[#DBEAFE] dark:ring-[#304363] shadow-sm"
          textClassName="text-base"
        />
        {indicator && (
          <span
            title={indicator.label}
            aria-label={indicator.label}
            className={`absolute -top-0.5 -right-0.5 w-3.5 h-3.5 rounded-full ring-2 ring-white dark:ring-[#162238] ${indicator.color} motion-safe:animate-pulse shadow-sm`}
          />
        )}
      </div>
      <div className="mt-2.5 text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] leading-snug line-clamp-2 max-w-full">
        {person?.employee_name || '—'}
      </div>
      {person?.ps_number && (
        <div className="mt-0.5 text-[10.5px] font-medium text-[#64748B] dark:text-[#94A3B8] tabular-nums">
          PS: {person.ps_number}
        </div>
      )}
      <div className="mt-0.5 text-[11.5px] font-medium text-[#2563EB] dark:text-[#93C5FD] leading-snug line-clamp-2 max-w-full">
        {person?.assigned_project_display || 'No Project Assigned'}
      </div>
    </div>
  );
}

function collectDescendants(nodes, rootId) {
  const result = new Set();
  const stack = [Number(rootId)];
  while (stack.length) {
    const cur = stack.pop();
    for (const n of nodes) {
      if (Number(n.parent_user_id) === cur && !result.has(Number(n.user_id))) {
        result.add(Number(n.user_id));
        stack.push(Number(n.user_id));
      }
    }
  }
  return result;
}

function serializeNodes(nodes) {
  return JSON.stringify(
    [...nodes]
      .sort((a, b) => a.parent_user_id - b.parent_user_id || a.order_index - b.order_index || a.user_id - b.user_id)
      .map((n) => ({
        user_id: Number(n.user_id),
        parent_user_id: Number(n.parent_user_id),
        order_index: Number(n.order_index),
      }))
  );
}

function TreeBranch({
  node,
  managerId,
  managerName,
  empMap,
  childrenMap,
  allTreeNodes,
  dropTargetId,
  onDragStartNode,
  onDragEndNode,
  onSetDropTarget,
  onDropOnParent,
  onChangeParent,
  onMoveSibling,
  onRequestRemove,
  onHoverEmployee,
}) {
  const emp = empMap.get(Number(node.user_id));
  if (!emp) return null;
  const children = (childrenMap.get(Number(node.user_id)) || []).sort(
    (a, b) => a.order_index - b.order_index
  );
  const siblings = (childrenMap.get(Number(node.parent_user_id)) || []).sort(
    (a, b) => a.order_index - b.order_index
  );
  const sibIdx = siblings.findIndex((s) => s.user_id === node.user_id);

  const descendants = collectDescendants(allTreeNodes, node.user_id);
  const validParents = allTreeNodes
    .filter((n) => n.user_id !== node.user_id && !descendants.has(n.user_id))
    .map((n) => empMap.get(n.user_id))
    .filter(Boolean);

  const isDropOver = dropTargetId === Number(node.user_id);

  return (
    <div className="relative flex flex-col items-center">
      {/* Node Card */}
      <div
        draggable
        onMouseEnter={(e) => onHoverEmployee?.({ emp, x: e.clientX, y: e.clientY })}
        onMouseMove={(e) => onHoverEmployee?.({ emp, x: e.clientX, y: e.clientY })}
        onMouseLeave={() => onHoverEmployee?.(null)}
        onDragStart={(e) => {
          e.stopPropagation();
          onHoverEmployee?.(null);
          onDragStartNode(e, node.user_id, 'tree');
        }}
        onDragEnd={onDragEndNode}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onSetDropTarget(Number(node.user_id));
        }}
        onDragLeave={(e) => {
          e.stopPropagation();
          if (dropTargetId === Number(node.user_id)) onSetDropTarget(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onDropOnParent(e, Number(node.user_id));
        }}
        className={`group relative w-[186px] rounded-[16px] border-2 bg-white dark:bg-[#162238] p-4 shadow-sm cursor-grab active:cursor-grabbing transition-all ${
          isDropOver
            ? 'border-[#2563EB] bg-[#EFF6FF]/80 dark:bg-[#1E3A8A]/30 ring-4 ring-[#2563EB]/20 scale-[1.02]'
            : 'border-[#CBD5E1] dark:border-[#304363] hover:border-[#60A5FA]'
        }`}
      >
        <div className="absolute top-2 left-2 text-[#94A3B8] opacity-60 group-hover:opacity-100">
          <GripVertical className="w-3.5 h-3.5" />
        </div>
        <button
          type="button"
          onClick={() => onRequestRemove(node)}
          aria-label={`Remove ${emp.employee_name} from tree`}
          title="Remove from tree"
          className="absolute top-2 right-2 w-6 h-6 rounded-full text-[#64748B] hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 flex items-center justify-center transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>

        <ProfileCardContent person={emp} />

        {/* Accessible keyboard controls: Reorder + Parent selector */}
        <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-[#24344F] space-y-2">
          <select
            value={Number(node.parent_user_id)}
            onChange={(e) => onChangeParent(node.user_id, Number(e.target.value))}
            aria-label={`Parent for ${emp.employee_name}`}
            className="w-full h-7 px-2 rounded-lg border border-[#E2E8F0] dark:border-[#304363] bg-slate-50 dark:bg-[#111B30] text-[10.5px] font-medium text-[#334155] dark:text-[#CBD5E1] cursor-pointer"
          >
            <option value={managerId}>Reports to: {managerName || 'Root'} (Root)</option>
            {validParents.map((p) => (
              <option key={p.id} value={p.id}>
                Under: {p.employee_name}
              </option>
            ))}
          </select>

          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              disabled={sibIdx <= 0}
              onClick={() => onMoveSibling(node.user_id, -1)}
              aria-label={`Move ${emp.employee_name} left`}
              className="p-1 rounded border border-[#E2E8F0] dark:border-[#304363] text-[#64748B] hover:text-[#2563EB] disabled:opacity-30 cursor-pointer"
            >
              <ArrowLeft className="w-3 h-3" />
            </button>
            <button
              type="button"
              disabled={sibIdx < 0 || sibIdx >= siblings.length - 1}
              onClick={() => onMoveSibling(node.user_id, 1)}
              aria-label={`Move ${emp.employee_name} right`}
              className="p-1 rounded border border-[#E2E8F0] dark:border-[#304363] text-[#64748B] hover:text-[#2563EB] disabled:opacity-30 cursor-pointer"
            >
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Recursive Children (pixel-exact per-child horizontal connectors, zero floating/extra lines!) */}
      {children.length > 0 && (
        <div className="flex flex-col items-center">
          <div className="w-0.5 h-6 bg-[#93C5FD] dark:bg-[#3B82F6]/70" />
          <div className="flex items-start justify-center">
            {children.map((child, idx) => {
              const isFirst = idx === 0;
              const isLast = idx === children.length - 1;
              return (
                <div key={child.user_id} className="relative flex flex-col items-center pt-6 px-2.5">
                  {children.length > 1 && (
                    <div
                      aria-hidden="true"
                      className={`absolute top-0 h-0.5 bg-[#93C5FD] dark:bg-[#3B82F6]/70 ${
                        isFirst ? 'left-1/2 right-0' : isLast ? 'left-0 right-1/2' : 'left-0 right-0'
                      }`}
                    />
                  )}
                  <div
                    aria-hidden="true"
                    className="absolute top-0 left-1/2 -translate-x-1/2 w-0.5 h-6 bg-[#93C5FD] dark:bg-[#3B82F6]/70"
                  />
                  <TreeBranch
                    node={child}
                    managerId={managerId}
                    managerName={managerName}
                    empMap={empMap}
                    childrenMap={childrenMap}
                    allTreeNodes={allTreeNodes}
                    dropTargetId={dropTargetId}
                    onDragStartNode={onDragStartNode}
                    onDragEndNode={onDragEndNode}
                    onSetDropTarget={onSetDropTarget}
                    onDropOnParent={onDropOnParent}
                    onChangeParent={onChangeParent}
                    onMoveSibling={onMoveSibling}
                    onRequestRemove={onRequestRemove}
                    onHoverEmployee={onHoverEmployee}
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export default function OrganizationReportingTree({ reloadTrigger = 0 }) {
  const { refreshUser } = useAuth();
  const { showToast } = useToast();
  const managerFileRef = useRef(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [manager, setManager] = useState(null);
  const [assigned, setAssigned] = useState([]);
  const [eligibleRoots, setEligibleRoots] = useState([]);
  const [rootUserId, setRootUserId] = useState('');
  const [nodes, setNodes] = useState([]); // { user_id, parent_user_id, order_index }
  const [savedSnapshot, setSavedSnapshot] = useState('[]');
  const [updatedAt, setUpdatedAt] = useState(null);

  const [draggedId, setDraggedId] = useState(null);
  const [dropTargetId, setDropTargetId] = useState(null);
  const [hoverInfo, setHoverInfo] = useState(null);

  // Remove-parent confirmation choice modal
  const [pendingRemoveNode, setPendingRemoveNode] = useState(null);

  // Manager avatar crop state
  const [cropState, setCropState] = useState({ open: false, src: '', mime: 'image/jpeg', name: 'avatar.jpg' });
  const [avatarSaving, setAvatarSaving] = useState(false);

  // Responsive fit-to-screen scaling (eliminates horizontal scrollbars)
  const treeViewportRef = useRef(null);
  const treeContentRef = useRef(null);
  const [zoomMode, setZoomMode] = useState('fit'); // 'fit' | 'manual'
  const [manualZoom, setManualZoom] = useState(1);
  const [fitScale, setFitScale] = useState(1);
  const [naturalSize, setNaturalSize] = useState({ width: 0, height: 0 });

  const recalcScale = useCallback(() => {
    const vp = treeViewportRef.current;
    const ct = treeContentRef.current;
    if (!vp || !ct) return;
    const availW = Math.max(240, vp.clientWidth - 32);
    const natW = ct.scrollWidth || ct.offsetWidth || 1;
    const natH = ct.scrollHeight || ct.offsetHeight || 1;
    const nextFit = Math.min(1, Math.max(0.32, Number((availW / natW).toFixed(3))));
    setFitScale(nextFit);
    setNaturalSize({ width: natW, height: natH });
  }, []);

  useEffect(() => {
    if (loading) return undefined;
    const raf = window.requestAnimationFrame(recalcScale);
    const vp = treeViewportRef.current;
    const ct = treeContentRef.current;
    let ro;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => recalcScale());
      if (vp) ro.observe(vp);
      if (ct) ro.observe(ct);
    }
    window.addEventListener('resize', recalcScale);
    return () => {
      window.cancelAnimationFrame(raf);
      if (ro) ro.disconnect();
      window.removeEventListener('resize', recalcScale);
    };
  }, [loading, nodes, manager, recalcScale]);

  const effectiveScale = zoomMode === 'fit' ? fitScale : manualZoom;

  const loadTree = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/org-tree/my-tree');
      setManager(res.manager || null);
      setAssigned(res.assigned_employees || []);
      setEligibleRoots(res.eligible_roots || []);
      setRootUserId(res.root_user_id ? String(res.root_user_id) : (res.manager?.id ? String(res.manager.id) : ''));
      const loadedNodes = (res.saved_nodes || []).map((n) => ({
        user_id: Number(n.user_id),
        parent_user_id: Number(n.parent_user_id),
        order_index: Number(n.order_index || 0),
      }));
      setNodes(loadedNodes);
      setSavedSnapshot(serializeNodes(loadedNodes));
      setUpdatedAt(res.updated_at || null);
    } catch (err) {
      showToast(err.message || 'Unable to load Organization Reporting Tree.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadTree();

    let timer = null;
    const onDataChanged = (e) => {
      const scope = e.detail?.scope;
      if (!['users', 'projects', 'org-tree', 'dpr', 'attendance', 'regularizations', 'leaves', 'reconnect'].includes(scope)) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        loadTree();
      }, 400);
    };
    window.addEventListener('attendflow:data-changed', onDataChanged);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('attendflow:data-changed', onDataChanged);
    };
  }, [loadTree, reloadTrigger]);

  const hasUnsavedChanges = useMemo(
    () => serializeNodes(nodes) !== savedSnapshot,
    [nodes, savedSnapshot]
  );

  useEffect(() => {
    if (!hasUnsavedChanges) return undefined;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasUnsavedChanges]);

  useEffect(() => {
    if (!pendingRemoveNode) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [pendingRemoveNode]);

  const empMap = useMemo(() => {
    const map = new Map();
    for (const emp of assigned) map.set(Number(emp.id), emp);
    return map;
  }, [assigned]);

  const treeIdSet = useMemo(() => new Set(nodes.map((n) => Number(n.user_id))), [nodes]);

  const poolEmployees = useMemo(
    () => assigned.filter((emp) => !treeIdSet.has(Number(emp.id))),
    [assigned, treeIdSet]
  );

  const childrenMap = useMemo(() => {
    const map = new Map();
    for (const n of nodes) {
      const pid = Number(n.parent_user_id);
      if (!map.has(pid)) map.set(pid, []);
      map.get(pid).push(n);
    }
    return map;
  }, [nodes]);

  const rootChildren = useMemo(() => {
    if (!manager) return [];
    return (childrenMap.get(Number(manager.id)) || []).sort((a, b) => a.order_index - b.order_index);
  }, [childrenMap, manager]);

  const addToTreeUnder = (empId, parentId) => {
    const id = Number(empId);
    const pid = Number(parentId);
    if (!manager || !empMap.has(id) || id === Number(manager.id)) return;
    setNodes((prev) => {
      if (prev.some((n) => n.user_id === id)) return prev;
      const nextOrder = prev.filter((n) => n.parent_user_id === pid).length;
      return [...prev, { user_id: id, parent_user_id: pid, order_index: nextOrder }];
    });
  };

  const handleChangeParent = (empId, newParentId) => {
    const id = Number(empId);
    const pid = Number(newParentId);
    if (!manager || !empMap.has(id)) return;
    if (id === pid) {
      showToast('An employee cannot be their own parent.', 'error');
      return;
    }
    const descendants = collectDescendants(nodes, id);
    if (descendants.has(pid)) {
      showToast('Cannot move a parent node inside its own branch.', 'error');
      return;
    }
    setNodes((prev) => {
      const sibCount = prev.filter((n) => n.parent_user_id === pid && n.user_id !== id).length;
      const exists = prev.some((n) => n.user_id === id);
      if (!exists) {
        return [...prev, { user_id: id, parent_user_id: pid, order_index: sibCount }];
      }
      return prev.map((n) =>
        n.user_id === id ? { ...n, parent_user_id: pid, order_index: sibCount } : n
      );
    });
  };

  const handleMoveSibling = (empId, delta) => {
    const id = Number(empId);
    setNodes((prev) => {
      const node = prev.find((n) => n.user_id === id);
      if (!node) return prev;
      const siblings = prev
        .filter((n) => n.parent_user_id === node.parent_user_id)
        .sort((a, b) => a.order_index - b.order_index);
      const idx = siblings.findIndex((s) => s.user_id === id);
      const target = idx + delta;
      if (target < 0 || target >= siblings.length) return prev;
      const reordered = [...siblings];
      const [moved] = reordered.splice(idx, 1);
      reordered.splice(target, 0, moved);
      const indexMap = new Map(reordered.map((s, i) => [s.user_id, i]));
      return prev.map((n) =>
        indexMap.has(n.user_id) ? { ...n, order_index: indexMap.get(n.user_id) } : n
      );
    });
  };

  const handleRequestRemove = (node) => {
    const kids = childrenMap.get(Number(node.user_id)) || [];
    if (kids.length === 0) {
      setNodes((prev) => prev.filter((n) => n.user_id !== Number(node.user_id)));
      return;
    }
    setPendingRemoveNode(node);
  };

  const confirmRemoveReparent = () => {
    if (!pendingRemoveNode || !manager) return;
    const remId = Number(pendingRemoveNode.user_id);
    const rootId = Number(manager.id);
    setNodes((prev) =>
      prev
        .filter((n) => n.user_id !== remId)
        .map((n) => (n.parent_user_id === remId ? { ...n, parent_user_id: rootId } : n))
    );
    setPendingRemoveNode(null);
  };

  const confirmRemoveBranch = () => {
    if (!pendingRemoveNode) return;
    const remId = Number(pendingRemoveNode.user_id);
    const desc = collectDescendants(nodes, remId);
    desc.add(remId);
    setNodes((prev) => prev.filter((n) => !desc.has(Number(n.user_id))));
    setPendingRemoveNode(null);
  };

  const handleDragStartNode = (e, empId) => {
    setDraggedId(Number(empId));
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(empId));
  };

  const handleDragEndNode = () => {
    setDraggedId(null);
    setDropTargetId(null);
  };

  const handleDropOnParent = (e, targetParentId) => {
    const id = Number(e.dataTransfer.getData('text/plain') || draggedId);
    setDropTargetId(null);
    setDraggedId(null);
    if (!empMap.has(id) || !manager) return;
    handleChangeParent(id, targetParentId);
  };

  const handleSaveTree = async () => {
    if (!manager) return;
    setSaving(true);
    try {
      const res = await apiRequest('/org-tree/my-tree', {
        method: 'PUT',
        body: { nodes },
      });
      const persisted = (res.saved_nodes || []).map((n) => ({
        user_id: Number(n.user_id),
        parent_user_id: Number(n.parent_user_id),
        order_index: Number(n.order_index || 0),
      }));
      setNodes(persisted);
      setSavedSnapshot(serializeNodes(persisted));
      setUpdatedAt(res.updated_at || new Date().toISOString());
      showToast(res.message || 'Organization Tree saved successfully.', 'success');
    } catch (err) {
      showToast(err.message || 'Failed to save reporting tree.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleManagerFileSelect = (e) => {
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
      setCropState({
        open: true,
        src: String(reader.result || ''),
        mime: file.type,
        name: file.name,
      });
    };
    reader.readAsDataURL(file);
  };

  const handleSaveManagerAvatar = async (croppedDataUrl) => {
    setAvatarSaving(true);
    try {
      const res = await apiRequest('/avatars/me', {
        method: 'POST',
        body: { image_data_url: croppedDataUrl },
      });
      setManager((prev) => (prev ? { ...prev, profile_image_url: res.profile_image_url } : prev));
      await refreshUser?.();
      setCropState((s) => ({ ...s, open: false, src: '' }));
      showToast('Manager profile photo updated successfully.', 'success');
    } catch (err) {
      showToast(err.message || 'Failed to save manager photo.', 'error');
    } finally {
      setAvatarSaving(false);
    }
  };

  return (
    <section
      aria-label="Organization Reporting Tree"
      className="mt-6 rounded-[20px] bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#2A3B59] shadow-[0_8px_28px_-12px_rgba(30,64,175,0.12)] overflow-hidden"
    >
      {/* Header */}
      <div className="px-5 sm:px-6 py-4 border-b border-slate-100 dark:border-[#24344F] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-[12px] bg-[#EFF6FF] dark:bg-[#1E3A8A]/35 border border-[#DBEAFE] dark:border-[#3B82F6]/30 text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
            <Network className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-[#0F172A] dark:text-[#F8FAFC] leading-tight">
              Organization Tree
            </h2>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
              
              {updatedAt && (
                <span className="ml-1.5 text-[11px] opacity-80">
                  Last saved: {new Date(updatedAt).toLocaleString()}
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {eligibleRoots.length > 0 && (
            <select
              value={rootUserId}
              onChange={async (e) => {
                const raw = e.target.value;
                const nextId = raw ? Number(raw) : null;
                if (manager && nextId !== Number(manager.id)) {
                  const ok = window.confirm('Change the Organization Tree root? Existing reporting relationships will be preserved.');
                  if (!ok) return;
                }
                try {
                  await apiRequest('/org-tree/root', {
                    method: 'PUT',
                    body: { root_user_id: nextId },
                  });
                  setRootUserId(nextId ? String(nextId) : '');
                  showToast(nextId ? 'Organization Tree root updated.' : 'Root cleared.', 'success');
                  await loadTree();
                } catch (err) {
                  showToast(err?.message || 'Failed to update root employee.', 'error');
                }
              }}
              aria-label="Select Organization Tree root employee"
              title="Select Root Employee (Admin, Manager, or Employee)"
              className="h-9 px-2.5 rounded-[10px] border border-[#CBD5E1] dark:border-[#304363] bg-white dark:bg-[#1A2942] text-xs font-medium text-[#0F172A] dark:text-[#F8FAFC] max-w-[220px]"
            >
              <option value="">-- Select Root Employee --</option>
              {eligibleRoots.map((er) => (
                <option key={er.id} value={String(er.id)}>
                  {er.employee_name} {er.ps_number ? `(${er.ps_number})` : ''}
                </option>
              ))}
            </select>
          )}
          {hasUnsavedChanges && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30">
              <AlertCircle className="w-3.5 h-3.5" />
              Unsaved changes
            </span>
          )}
          <button
            type="button"
            onClick={loadTree}
            disabled={loading}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-[10px] border border-[#CBD5E1] dark:border-[#304363] bg-white dark:bg-[#1A2942] hover:bg-slate-50 dark:hover:bg-[#223452] text-xs font-semibold text-[#334155] dark:text-[#E2E8F0] cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleSaveTree}
            disabled={saving || loading || !manager}
            className="inline-flex items-center gap-2 h-9 px-4 rounded-[10px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold shadow-sm transition-all active:scale-[0.98] disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Tree'}
          </button>
        </div>
      </div>

      {loading ? (
        <div className="px-6 py-10 text-center text-sm text-[#64748B] dark:text-[#94A3B8]">
          Loading reporting tree...
        </div>
      ) : (
        <div className="p-5 sm:p-6 space-y-6">
          {/* Assigned Employees Horizontal Pool */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                Assigned Employees ({assigned.length} total • {poolEmployees.length} unplaced)
              </span>
            </div>

            {assigned.length === 0 ? (
              <div className="rounded-[14px] border border-dashed border-[#CBD5E1] dark:border-[#304363] bg-slate-50/60 dark:bg-[#111B30]/60 px-5 py-6 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
                No active employee profiles found.
              </div>
            ) : (
              <div className="flex gap-3.5 overflow-x-auto pb-2">
                {assigned.map((emp) => {
                  const isRootEmp = Boolean(manager && Number(manager.id) === Number(emp.id));
                  const isInTree = treeIdSet.has(Number(emp.id));
                  const isPlaced = isRootEmp || isInTree;
                  return (
                    <div
                      key={emp.id}
                      draggable={!isPlaced}
                      onMouseEnter={(e) => setHoverInfo({ emp, x: e.clientX, y: e.clientY })}
                      onMouseMove={(e) => setHoverInfo({ emp, x: e.clientX, y: e.clientY })}
                      onMouseLeave={() => setHoverInfo(null)}
                      onDragStart={(e) => {
                        if (isPlaced) {
                          e.preventDefault();
                          return;
                        }
                        setHoverInfo(null);
                        handleDragStartNode(e, emp.id);
                      }}
                      onDragEnd={handleDragEndNode}
                      className={`group relative w-[172px] shrink-0 rounded-[16px] border bg-white dark:bg-[#111B30] p-4 transition-all ${
                        isRootEmp
                          ? 'border-[#2563EB] ring-1 ring-[#2563EB]/25 bg-blue-50/30 dark:bg-blue-950/20'
                          : isInTree
                          ? 'border-emerald-300 dark:border-emerald-700/60 bg-emerald-50/20 dark:bg-emerald-950/15'
                          : 'border-[#E2E8F0] dark:border-[#2A3B59] hover:border-[#60A5FA] hover:shadow-md cursor-grab active:cursor-grabbing'
                      }`}
                    >
                      {/* Placement indicator badge */}
                      {isPlaced ? (
                        <span
                          className={`absolute top-2 left-2 px-1.5 py-0.5 rounded-full text-[9.5px] font-bold uppercase tracking-wide ${
                            isRootEmp
                              ? 'bg-[#2563EB] text-white'
                              : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300'
                          }`}
                        >
                          {isRootEmp ? 'Root' : 'In Tree'}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => manager && addToTreeUnder(emp.id, manager.id)}
                          disabled={!manager}
                          aria-label={`Add ${emp.employee_name} to tree`}
                          title={manager ? 'Add under Root' : 'Set a root first'}
                          className="absolute top-2 right-2 w-6 h-6 rounded-full bg-[#EFF6FF] dark:bg-[#1E3A8A]/40 text-[#2563EB] dark:text-[#93C5FD] hover:bg-[#2563EB] hover:text-white flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <div className={isPlaced ? 'pt-3' : ''}>
                        <ProfileCardContent person={emp} />
                      </div>

                      {isRootEmp ? (
                        <div className="mt-2.5 w-full h-7 rounded-[8px] border border-blue-200 dark:border-blue-800/50 bg-[#2563EB]/10 text-[#2563EB] dark:text-[#93C5FD] text-[10.5px] font-semibold flex items-center justify-center">
                          Current Root
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={async () => {
                            if (manager && Number(manager.id) !== Number(emp.id)) {
                              const ok = window.confirm(`Set "${emp.employee_name}" as the new Organization Tree root? Existing reporting relationships will be preserved.`);
                              if (!ok) return;
                            }
                            try {
                              await apiRequest('/org-tree/root', {
                                method: 'PUT',
                                body: { root_user_id: Number(emp.id) },
                              });
                              setRootUserId(String(emp.id));
                              showToast(`${emp.employee_name} set as Root.`, 'success');
                              await loadTree();
                            } catch (err) {
                              showToast(err?.message || 'Failed to set root.', 'error');
                            }
                          }}
                          className="mt-2.5 w-full h-7 rounded-[8px] border border-blue-200 dark:border-blue-800/50 bg-blue-50/70 dark:bg-blue-950/40 text-[#2563EB] dark:text-[#93C5FD] hover:bg-[#2563EB] hover:text-white text-[10.5px] font-semibold transition-colors cursor-pointer"
                        >
                          Set as Root
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Unlimited Multi-Level Hierarchical Tree Canvas (fit-to-screen, NO horizontal scrollbar) */}
          <div className="rounded-[18px] border-2 border-dashed border-[#CBD5E1] dark:border-[#304363] bg-slate-50/50 dark:bg-[#0F172A]/45 overflow-hidden">
            {/* Compact Fit / Zoom Controls */}
            <div className="px-4 py-2.5 border-b border-[#E2E8F0] dark:border-[#24344F] bg-white/70 dark:bg-[#162238]/70 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                {zoomMode === 'fit'
                  ? `Auto Fit-to-Screen (${Math.round(effectiveScale * 100)}%)`
                  : `Manual Zoom (${Math.round(effectiveScale * 100)}%)`}
              </span>
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setZoomMode('manual');
                    setManualZoom((z) => Math.max(0.2, Number((z - 0.1).toFixed(2))));
                  }}
                  title="Zoom out"
                  className="h-7 w-7 rounded-[8px] border border-[#CBD5E1] dark:border-[#304363] bg-white dark:bg-[#1A2942] text-[#334155] dark:text-[#E2E8F0] flex items-center justify-center hover:bg-slate-50 cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="min-w-[42px] text-center text-[11px] font-semibold tabular-nums text-[#0F172A] dark:text-[#F8FAFC]">
                  {Math.round(effectiveScale * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setZoomMode('manual');
                    setManualZoom((z) => Math.min(3, Number((z + 0.1).toFixed(2))));
                  }}
                  title="Zoom in"
                  className="h-7 w-7 rounded-[8px] border border-[#CBD5E1] dark:border-[#304363] bg-white dark:bg-[#1A2942] text-[#334155] dark:text-[#E2E8F0] flex items-center justify-center hover:bg-slate-50 cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZoomMode('fit');
                    recalcScale();
                  }}
                  title="Fit complete tree to screen"
                  className={`h-7 px-2.5 rounded-[8px] border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                    zoomMode === 'fit'
                      ? 'border-[#2563EB] bg-[#EFF6FF] text-[#2563EB] dark:bg-[#1E3A8A]/35 dark:text-[#93C5FD]'
                      : 'border-[#CBD5E1] dark:border-[#304363] bg-white dark:bg-[#1A2942] text-[#334155] dark:text-[#E2E8F0]'
                  }`}
                >
                  <Maximize2 className="w-3 h-3" />
                  Fit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZoomMode('manual');
                    setManualZoom(1);
                  }}
                  className="h-7 px-2 rounded-[8px] border border-[#CBD5E1] dark:border-[#304363] bg-white dark:bg-[#1A2942] text-[11px] font-semibold text-[#334155] dark:text-[#E2E8F0] cursor-pointer"
                >
                  100%
                </button>
              </div>
            </div>

            <div
              ref={treeViewportRef}
              onWheel={(e) => {
                if (!(e.ctrlKey || e.metaKey)) return;
                e.preventDefault();
                e.stopPropagation();
                setZoomMode('manual');
                const delta = e.deltaY < 0 ? 0.1 : -0.1;
                setManualZoom((z) => Math.min(3, Math.max(0.2, Number((z + delta).toFixed(2)))));
              }}
              className="p-4 sm:p-6 w-full overflow-auto flex justify-center"
              style={{
                minHeight:
                  naturalSize.height > 0
                    ? `${Math.ceil(naturalSize.height * effectiveScale) + 48}px`
                    : '260px',
              }}
            >
              <div
                style={{
                  width:
                    naturalSize.width > 0
                      ? `${Math.ceil(naturalSize.width * effectiveScale)}px`
                      : 'auto',
                  height:
                    naturalSize.height > 0
                      ? `${Math.ceil(naturalSize.height * effectiveScale)}px`
                      : 'auto',
                  position: 'relative',
                }}
              >
                <div
                  ref={treeContentRef}
                  className="w-max flex flex-col items-center origin-top-left transition-transform duration-150"
                  style={{
                    transform: `scale(${effectiveScale})`,
                  }}
                >
              {/* Empty Root Placeholder OR Selected Root Card */}
              {!manager ? (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDropTargetId('empty-root');
                  }}
                  onDragLeave={() => {
                    if (dropTargetId === 'empty-root') setDropTargetId(null);
                  }}
                  onDrop={async (e) => {
                    e.preventDefault();
                    setDropTargetId(null);
                    const uid = Number(draggedId || e.dataTransfer?.getData('text/plain'));
                    if (!uid) return;
                    try {
                      await apiRequest('/org-tree/root', {
                        method: 'PUT',
                        body: { root_user_id: uid },
                      });
                      setRootUserId(String(uid));
                      showToast('Root employee set.', 'success');
                      await loadTree();
                    } catch (err) {
                      showToast(err?.message || 'Failed to set root.', 'error');
                    }
                  }}
                  className={`w-[270px] rounded-[18px] border-2 border-dashed p-6 text-center transition-all ${
                    dropTargetId === 'empty-root'
                      ? 'border-[#2563EB] bg-blue-50/80 dark:bg-blue-950/40 scale-[1.02]'
                      : 'border-[#93C5FD] dark:border-[#304363] bg-white/80 dark:bg-[#162238]/70'
                  }`}
                >
                  <div className="w-12 h-12 mx-auto rounded-full bg-blue-50 dark:bg-blue-950/50 text-[#2563EB] flex items-center justify-center mb-2.5">
                    <Network className="w-6 h-6" />
                  </div>
                  <div className="text-xs font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                    Select or Drag an Employee to Set Root
                  </div>
                  <div className="text-[11px] text-[#64748B] mt-1">
                    No automatic root is assigned. Choose any Admin, Manager, or Employee above.
                  </div>
                </div>
              ) : (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDropTargetId(Number(manager.id));
                  }}
                  onDragLeave={() => {
                    if (dropTargetId === Number(manager.id)) setDropTargetId(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleDropOnParent(e, Number(manager.id));
                  }}
                  className={`relative w-[210px] rounded-[18px] border-2 bg-white dark:bg-[#162238] p-4 transition-all ${
                    dropTargetId === Number(manager.id)
                      ? 'border-[#1D4ED8] bg-[#EFF6FF]/80 ring-4 ring-[#2563EB]/25 scale-[1.02]'
                      : 'border-[#2563EB] shadow-[0_12px_30px_-10px_rgba(37,99,235,0.28)]'
                  }`}
                >
                  <div className="flex flex-col items-center text-center">
                    <button
                      type="button"
                      onClick={() => managerFileRef.current?.click()}
                      title="upload and crop profile photo"
                      className="group relative rounded-full focus:outline-none focus:ring-2 focus:ring-[#2563EB] cursor-pointer"
                    >
                      <UserAvatar
                        src={manager.profile_image_url}
                        name={manager.employee_name}
                        className="w-16 h-16 ring-2 ring-[#DBEAFE] dark:ring-[#304363] shadow-sm"
                        textClassName="text-base"
                      />
                      <span className="absolute inset-0 rounded-full bg-slate-950/45 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition-opacity">
                        <Camera className="w-4 h-4" />
                      </span>
                    </button>
                    <input
                      ref={managerFileRef}
                      type="file"
                      accept="image/jpeg,image/jpg,image/png,image/webp"
                      className="hidden"
                      onChange={handleManagerFileSelect}
                    />
                    <div className="mt-2.5 text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] leading-snug line-clamp-2 max-w-full">
                      {manager.employee_name}
                    </div>
                    <div className="mt-0.5 text-[11.5px] font-medium text-[#2563EB] dark:text-[#93C5FD] leading-snug line-clamp-2 max-w-full">
                      {manager.assigned_project_display || 'No Project Assigned'}
                    </div>
                  </div>
                </div>
              )}

              {rootChildren.length > 0 && (
                <div className="w-0.5 h-8 bg-[#93C5FD] dark:bg-[#3B82F6]/70" />
              )}

              {manager && rootChildren.length === 0 ? (
                <div className="mt-5 rounded-[12px] border border-dashed border-[#CBD5E1] dark:border-[#304363] bg-white/70 dark:bg-[#162238]/60 px-6 py-4 text-xs text-[#64748B] dark:text-[#94A3B8]">
                  Drag assigned employee cards onto the Root card (or click +) to build your reporting tree.
                </div>
              ) : manager && rootChildren.length > 0 ? (
                <div className="flex items-start justify-center">
                  {rootChildren.map((child, idx) => {
                    const isFirst = idx === 0;
                    const isLast = idx === rootChildren.length - 1;
                    return (
                      <div key={child.user_id} className="relative flex flex-col items-center pt-6 px-3">
                        {rootChildren.length > 1 && (
                          <div
                            aria-hidden="true"
                            className={`absolute top-0 h-0.5 bg-[#93C5FD] dark:bg-[#3B82F6]/70 ${
                              isFirst ? 'left-1/2 right-0' : isLast ? 'left-0 right-1/2' : 'left-0 right-0'
                            }`}
                          />
                        )}
                        <div
                          aria-hidden="true"
                          className="absolute top-0 left-1/2 -translate-x-1/2 w-0.5 h-6 bg-[#93C5FD] dark:bg-[#3B82F6]/70"
                        />
                        <TreeBranch
                          node={child}
                          managerId={Number(manager.id)}
                          managerName={manager.employee_name}
                          empMap={empMap}
                          childrenMap={childrenMap}
                          allTreeNodes={nodes}
                          dropTargetId={dropTargetId}
                          onDragStartNode={handleDragStartNode}
                          onDragEndNode={handleDragEndNode}
                          onSetDropTarget={setDropTargetId}
                          onDropOnParent={handleDropOnParent}
                          onChangeParent={handleChangeParent}
                          onMoveSibling={handleMoveSibling}
                          onRequestRemove={handleRequestRemove}
                          onHoverEmployee={setHoverInfo}
                        />
                      </div>
                    );
                  })}
                </div>
              ) : null}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Remove Parent Node Options Modal */}
      {pendingRemoveNode &&
        createPortal(
          <div
            className="fixed inset-0 z-[10050] flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4 overflow-hidden"
            role="dialog"
            aria-modal="true"
            aria-labelledby="remove-parent-node-title"
          >
            <div className="w-full max-w-md rounded-[20px] bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#2A3B59] shadow-[0_28px_70px_-14px_rgba(15,23,42,0.55)] p-6 space-y-4">
              <h3
                id="remove-parent-node-title"
                className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]"
              >
                Remove Parent Node
              </h3>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
                This employee has nested team members below them in the visual tree. How would you like to proceed? (No user accounts will be deleted.)
              </p>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={confirmRemoveReparent}
                  className="w-full h-10 rounded-[10px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold cursor-pointer"
                >
                  Move children directly under Manager
                </button>
                <button
                  type="button"
                  onClick={confirmRemoveBranch}
                  className="w-full h-10 rounded-[10px] bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Remove entire branch from visual tree
                </button>
                <button
                  type="button"
                  onClick={() => setPendingRemoveNode(null)}
                  className="w-full h-9 rounded-[10px] border border-[#CBD5E1] dark:border-[#304363] text-xs font-semibold text-[#334155] dark:text-[#E2E8F0] hover:bg-slate-50 dark:hover:bg-[#1E2E4A] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Manager Profile Photo Crop Modal */}
      <ImageCropModal
        open={cropState.open}
        imageSrc={cropState.src}
        fileName={cropState.name}
        mimeType={cropState.mime}
        saving={avatarSaving}
        onCancel={() => setCropState({ open: false, src: '', mime: 'image/jpeg', name: 'avatar.jpg' })}
        onSave={handleSaveManagerAvatar}
      />

      {/* Live DPR Hover Tooltip for Organization Tree Employees */}
      <EmployeeHoverTooltip state={hoverInfo} />
    </section>
  );
}
