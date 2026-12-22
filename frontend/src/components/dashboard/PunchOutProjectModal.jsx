import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Briefcase,
  Check,
  ChevronDown,
  FolderKanban,
  Loader2,
  LogOut,
  RefreshCw,
  Search,
  AlertCircle,
} from 'lucide-react';
import CenteredModal from '../common/CenteredModal.jsx';

export default function PunchOutProjectModal({
  open,
  projects = [],
  projectsMode = 'assigned',
  busy = false,
  serverError = '',
  onRefreshProjects,
  onCancel,
  onConfirm,
}) {
  const [selectedId, setSelectedId] = useState('');
  const [search, setSearch] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(true);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [validationError, setValidationError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const searchInputRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    setSelectedId('');
    setSearch('');
    setDropdownOpen(true);
    setHighlightedIdx(0);
    setValidationError('');

    if (typeof onRefreshProjects === 'function') {
      setRefreshing(true);
      Promise.resolve(onRefreshProjects())
        .catch(() => {})
        .finally(() => setRefreshing(false));
    }
  }, [open]);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter((p) => {
      const code = String(p.project_code || '').toLowerCase();
      const name = String(p.project_name || '').toLowerCase();
      return code.includes(q) || name.includes(q);
    });
  }, [projects, search]);

  useEffect(() => {
    setHighlightedIdx((prev) => {
      if (filteredProjects.length === 0) return 0;
      return Math.min(prev, filteredProjects.length - 1);
    });
  }, [filteredProjects.length]);

  const selectedProject = useMemo(
    () => projects.find((p) => String(p.id) === String(selectedId)) || null,
    [projects, selectedId]
  );

  const handleSelectProject = (proj) => {
    if (!proj) return;
    setSelectedId(String(proj.id));
    setValidationError('');
    setDropdownOpen(false);
  };

  const handleRetryProjects = async () => {
    if (typeof onRefreshProjects !== 'function' || refreshing) return;
    setRefreshing(true);
    setValidationError('');
    try {
      await onRefreshProjects();
    } catch (err) {
      setValidationError(err?.message || 'Unable to load authorized projects.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleSearchKeyDown = (e) => {
    if (!dropdownOpen && (e.key === 'ArrowDown' || e.key === 'Enter')) {
      e.preventDefault();
      setDropdownOpen(true);
      return;
    }

    if (!dropdownOpen || filteredProjects.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx((prev) => (prev + 1) % filteredProjects.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx((prev) => (prev - 1 + filteredProjects.length) % filteredProjects.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const chosen = filteredProjects[highlightedIdx];
      if (chosen) handleSelectProject(chosen);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (busy) return;

    if (!selectedId || !selectedProject) {
      setValidationError('Please select the project you worked on today before punching out.');
      setDropdownOpen(true);
      searchInputRef.current?.focus();
      return;
    }

    setValidationError('');
    await onConfirm?.(Number(selectedId), selectedProject);
  };

  const activeError = validationError || serverError;

  return (
    <CenteredModal
      open={open}
      onClose={onCancel}
      disableClose={busy}
      closeOnBackdrop={false}
      title="Complete Your Workday"
      subtitle="Select the project you worked on today before punching out."
      icon={FolderKanban}
      titleId="complete-workday-modal-title"
      maxWidthClass="max-w-[510px]"
    >
      <form
        onSubmit={handleSubmit}
        className="p-5 sm:p-6 space-y-4 bg-gradient-to-b from-white/95 to-[#F5F8FF]/90 dark:from-[#162238]/95 dark:to-[#111C31]/95"
      >
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="punch-out-project-search"
              className="block text-xs font-semibold uppercase tracking-wide text-[#0F172A] dark:text-[#F8FAFC]"
            >
              Project Worked On <span className="text-rose-500">*</span>
            </label>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#64748B] dark:text-[#A8B6CC]">
              {refreshing && <Loader2 className="w-3 h-3 animate-spin text-[#2563EB]" />}
              {`${projects.length} Active Project${projects.length === 1 ? '' : 's'}`}
            </span>
          </div>

          <button
            type="button"
            disabled={busy}
            aria-expanded={dropdownOpen}
            aria-haspopup="listbox"
            onClick={() => {
              setDropdownOpen((v) => !v);
              setTimeout(() => searchInputRef.current?.focus(), 20);
            }}
            className={`w-full px-3.5 py-2.5 rounded-[12px] border text-left flex items-center justify-between gap-2.5 transition-all cursor-pointer backdrop-blur-md ${
              activeError && !selectedProject
                ? 'border-rose-400 bg-rose-50/60 dark:border-rose-500/70 dark:bg-rose-950/20'
                : selectedProject
                ? 'border-[#2563EB]/60 bg-blue-50/70 dark:border-[#5B7CFA]/60 dark:bg-[#1E3156]/80 shadow-xs'
                : 'border-[#CBD5E1] bg-white/85 hover:border-[#2563EB]/60 dark:border-[#304363] dark:bg-[#1A2942]/90'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-[9px] bg-[#2563EB]/10 dark:bg-[#5B7CFA]/20 text-[#2563EB] dark:text-[#7C9AFF] flex items-center justify-center shrink-0">
                <Briefcase className="w-4 h-4" />
              </div>
              {selectedProject ? (
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                    {selectedProject.project_name}
                  </div>
                  <div className="text-[11px] font-medium text-[#2563EB] dark:text-[#8FB0FF]">
                    {selectedProject.project_code}
                  </div>
                </div>
              ) : (
                <span className="text-xs sm:text-sm text-[#64748B] dark:text-[#A8B6CC] truncate">
                  Select a project...
                </span>
              )}
            </div>
            <ChevronDown
              className={`w-4 h-4 text-[#64748B] dark:text-[#A8B6CC] shrink-0 transition-transform duration-200 ${
                dropdownOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {dropdownOpen && (
            <div className="rounded-[14px] border border-[#CBD5E1]/90 dark:border-[#304363] bg-white/95 dark:bg-[#132038]/95 backdrop-blur-xl shadow-[0_14px_34px_-10px_rgba(37,99,235,0.18)] overflow-hidden">
              <div className="p-2.5 border-b border-[#E2E8F0] dark:border-[#2A3B59] flex items-center gap-2 bg-[#F8FAFF]/90 dark:bg-[#182844]/90">
                <Search className="w-4 h-4 text-[#64748B] dark:text-[#94A3B8] shrink-0 ml-1" />
                <input
                  id="punch-out-project-search"
                  ref={searchInputRef}
                  type="text"
                  autoFocus
                  value={search}
                  disabled={busy}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setHighlightedIdx(0);
                  }}
                  onKeyDown={handleSearchKeyDown}
                  placeholder="Search project by name or code..."
                  aria-label="Search authorized projects"
                  className="w-full bg-transparent text-xs sm:text-sm text-[#0F172A] dark:text-[#F8FAFC] placeholder:text-[#94A3B8] focus:outline-none"
                />
                {typeof onRefreshProjects === 'function' && (
                  <button
                    type="button"
                    onClick={handleRetryProjects}
                    disabled={refreshing || busy}
                    title="Refresh project list"
                    aria-label="Refresh project list"
                    className="p-1.5 rounded-[8px] text-[#64748B] hover:text-[#2563EB] hover:bg-blue-50 dark:text-[#A8B6CC] dark:hover:bg-[#223556] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                  </button>
                )}
              </div>

              <div
                ref={listRef}
                role="listbox"
                aria-label="Authorized projects"
                className="max-h-52 overflow-y-auto divide-y divide-[#F1F5F9] dark:divide-[#243554]"
              >
                {filteredProjects.length === 0 ? (
                  <div className="px-4 py-6 text-center space-y-1.5">
                    <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                      {projects.length === 0
                        ? 'No active projects available.'
                        : 'No matching projects found'}
                    </p>
                    <p className="text-[11px] text-[#64748B] dark:text-[#A8B6CC]">
                      {projects.length === 0
                        ? 'Please contact your administrator.'
                        : 'Try a different project name or project code.'}
                    </p>
                  </div>
                ) : (
                  filteredProjects.map((proj, idx) => {
                    const isSelected = String(proj.id) === String(selectedId);
                    const isHighlighted = idx === highlightedIdx;
                    return (
                      <button
                        key={proj.id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        disabled={busy}
                        onMouseEnter={() => setHighlightedIdx(idx)}
                        onClick={() => handleSelectProject(proj)}
                        className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-blue-50/90 dark:bg-[#233B66]'
                            : isHighlighted
                            ? 'bg-[#F8FAFF] dark:bg-[#1B2C4B]'
                            : 'hover:bg-[#F8FAFF] dark:hover:bg-[#1B2C4B]'
                        }`}
                      >
                        <div className="min-w-0 flex items-center gap-2.5">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-[7px] text-[10px] font-bold tracking-wide bg-slate-100 text-[#0F172A] border border-slate-200 dark:bg-[#223556] dark:text-[#E2E8F0] dark:border-[#344B73] shrink-0">
                            {proj.project_code || `PRJ-${proj.id}`}
                          </span>
                          <span className="text-xs sm:text-sm font-medium text-[#0F172A] dark:text-[#F8FAFC] truncate">
                            {proj.project_name}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {proj.is_primary && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-100/80 text-[#2563EB] dark:bg-[#294373] dark:text-[#93C5FD]">
                              Primary
                            </span>
                          )}
                          {isSelected && <Check className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {activeError && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            role="alert"
            className="px-3.5 py-2.5 rounded-[11px] bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-700/60 text-rose-700 dark:text-rose-200 text-xs flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{activeError}</span>
          </motion.div>
        )}

        <div className="pt-2 border-t border-[#E2E8F0]/90 dark:border-[#2A3B59] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="btn-secondary text-xs sm:text-sm justify-center px-4 py-2.5 disabled:opacity-50"
          >
            Cancel
          </button>
          <motion.button
            type="submit"
            disabled={busy || projects.length === 0}
            whileHover={busy || projects.length === 0 ? undefined : { scale: 1.01 }}
            whileTap={busy || projects.length === 0 ? undefined : { scale: 0.98 }}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-[11px] text-xs sm:text-sm font-semibold text-white bg-gradient-to-r from-[#F97316] via-[#EA580C] to-[#DC2626] shadow-[0_10px_22px_-6px_rgba(249,115,22,0.5)] hover:shadow-[0_14px_26px_-6px_rgba(249,115,22,0.6)] transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogOut className="w-4 h-4" />}
            <span>{busy ? 'Saving Punch Out...' : 'Confirm Punch Out'}</span>
          </motion.button>
        </div>
      </form>
    </CenteredModal>
  );
}
