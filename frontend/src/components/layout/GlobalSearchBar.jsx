import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Search,
  X,
  LayoutGrid,
  Users,
  FolderKanban,
  CalendarCheck2,
  FileText,
  CalendarDays,
  BarChart3,
  ArrowRight,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import {
  CATEGORY_META,
  CATEGORY_ORDER,
  combineAndRankResults,
  getQuickLinks,
  searchAppIndex,
} from '../../utils/globalSearchIndex.js';
import CenteredModal from '../common/CenteredModal.jsx';
import { EASE_PREMIUM } from '../common/MotionPrimitives.jsx';

const CATEGORY_ICONS = {
  PAGES: LayoutGrid,
  EMPLOYEES: Users,
  PROJECTS: FolderKanban,
  ATTENDANCE: CalendarCheck2,
  LEAVES: FileText,
  HOLIDAYS: CalendarDays,
  REPORTS: BarChart3,
};

function HighlightMatch({ text, query }) {
  const str = String(text || '');
  const tokens = String(query || '')
    .trim()
    .split(/\s+/)
    .filter((t) => t.length >= 1)
    .slice(0, 5);
  if (tokens.length === 0 || !str) return <>{str}</>;

  const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(${escaped.join('|')})`, 'ig');
  const parts = str.split(regex);

  return (
    <>
      {parts.map((part, idx) =>
        idx % 2 === 1 ? (
          <mark
            key={idx}
            className="bg-blue-100 text-[#1D4ED8] dark:bg-blue-500/30 dark:text-blue-200 rounded px-0.5 font-semibold"
          >
            {part}
          </mark>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        )
      )}
    </>
  );
}

export default function GlobalSearchBar({ isAdmin, onSelectResult }) {
  const [query, setQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [allModalOpen, setAllModalOpen] = useState(false);
  const [allCategoryFilter, setAllCategoryFilter] = useState('ALL');
  const [dbResults, setDbResults] = useState([]);
  const [dbAllResults, setDbAllResults] = useState([]);
  const [dbHasMore, setDbHasMore] = useState(false);
  const [loadingDb, setLoadingDb] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const containerRef = useRef(null);
  const desktopInputRef = useRef(null);
  const modalInputRef = useRef(null);
  const listRefs = useRef([]);

  // Click outside + Ctrl+K / Cmd+K shortcut + Escape
  useEffect(() => {
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    };
    const handleKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (window.innerWidth < 640) {
          setAllModalOpen(true);
        } else {
          desktopInputRef.current?.focus();
          setDropdownOpen(true);
        }
      } else if (e.key === 'Escape') {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, []);

  // Debounced (280ms) live SQL search starting at 2+ characters
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setDbResults([]);
      setDbAllResults([]);
      setDbHasMore(false);
      setLoadingDb(false);
      return;
    }

    const controller = new AbortController();
    setLoadingDb(true);
    const timer = setTimeout(async () => {
      try {
        const mode = allModalOpen ? 'all' : 'quick';
        const res = await apiRequest(
          `/search?q=${encodeURIComponent(trimmed)}&mode=${mode}`,
          { signal: controller.signal }
        );
        if (controller.signal.aborted) return;
        const rows = res.results || [];
        if (allModalOpen) {
          setDbAllResults(rows);
        } else {
          setDbResults(rows);
        }
        setDbHasMore(Boolean(res.hasMore));
      } catch (err) {
        if (err.name !== 'AbortError') {
          setDbResults([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoadingDb(false);
        }
      }
    }, 280);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, allModalOpen]);

  const trimmedQuery = query.trim();
  const isEmptyQuery = trimmedQuery.length === 0;

  const quickLinks = useMemo(() => getQuickLinks(isAdmin), [isAdmin]);
  const localMatches = useMemo(
    () => (isEmptyQuery ? [] : searchAppIndex(trimmedQuery, isAdmin)),
    [trimmedQuery, isAdmin, isEmptyQuery]
  );

  const combinedQuick = useMemo(
    () => combineAndRankResults(localMatches, dbResults, 9),
    [localMatches, dbResults]
  );

  const combinedAll = useMemo(() => {
    const mergedDb = dbAllResults.length > 0 ? dbAllResults : dbResults;
    return combineAndRankResults(localMatches, mergedDb, 100);
  }, [localMatches, dbAllResults, dbResults]);

  const activeList = useMemo(() => {
    if (isEmptyQuery) return quickLinks;
    return combinedQuick.previewItems;
  }, [isEmptyQuery, quickLinks, combinedQuick.previewItems]);

  const modalFilteredList = useMemo(() => {
    const base = isEmptyQuery ? quickLinks : combinedAll.allItems;
    if (allCategoryFilter === 'ALL') return base;
    return base.filter((i) => i.category === allCategoryFilter);
  }, [isEmptyQuery, quickLinks, combinedAll.allItems, allCategoryFilter]);

  useEffect(() => {
    setActiveIndex(0);
  }, [trimmedQuery, dropdownOpen, allModalOpen, allCategoryFilter]);

  useEffect(() => {
    const el = listRefs.current[activeIndex];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex]);

  useEffect(() => {
    if (allModalOpen) {
      setTimeout(() => modalInputRef.current?.focus(), 60);
    }
  }, [allModalOpen]);

  const handleSelect = (item) => {
    if (!item) return;
    setDropdownOpen(false);
    setAllModalOpen(false);
    setQuery('');
    onSelectResult(item);
  };

  const handleOpenAllResults = () => {
    setDropdownOpen(false);
    setAllCategoryFilter('ALL');
    setAllModalOpen(true);
  };

  const handleInputKeyDown = (e, items) => {
    if (!dropdownOpen && !allModalOpen) {
      if (e.key === 'ArrowDown') {
        setDropdownOpen(true);
      }
      return;
    }

    const totalInteractive =
      !allModalOpen && !isEmptyQuery && (combinedQuick.hasMore || dbHasMore)
        ? items.length + 1
        : items.length;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (totalInteractive > 0) {
        setActiveIndex((prev) => (prev + 1) % totalInteractive);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (totalInteractive > 0) {
        setActiveIndex((prev) => (prev - 1 + totalInteractive) % totalInteractive);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (!allModalOpen && activeIndex === items.length && (combinedQuick.hasMore || dbHasMore)) {
        handleOpenAllResults();
      } else if (items[activeIndex]) {
        handleSelect(items[activeIndex]);
      } else if (items[0]) {
        handleSelect(items[0]);
      }
    } else if (e.key === 'Escape') {
      setDropdownOpen(false);
    }
  };

  const showViewAllFooter = !isEmptyQuery && (combinedQuick.hasMore || dbHasMore);

  return (
    <>
      <div ref={containerRef} className="relative flex items-center flex-1 min-w-[40px] sm:min-w-[180px] max-w-[340px]">
        {/* Mobile Search Trigger Button (< 640px) */}
        <button
          type="button"
          onClick={() => {
            setAllCategoryFilter('ALL');
            setAllModalOpen(true);
          }}
          aria-label="Open global smart search"
          title="Search (Ctrl + K)"
          className="sm:hidden w-9 h-9 rounded-[12px] border border-[#E2E8F0] dark:border-[#304363] bg-white dark:bg-[#1A2942] hover:bg-[#F8FAFC] dark:hover:bg-[#223452] flex items-center justify-center text-[#64748B] dark:text-[#A8B6CC] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] transition-colors cursor-pointer shrink-0"
        >
          <Search className="w-4 h-4" />
        </button>

        {/* Desktop / Tablet Search Input (>= 640px) */}
        <div className="relative w-full hidden sm:block">
          <Search className="w-3.5 h-3.5 text-[#64748B] dark:text-[#A8B6CC] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={desktopInputRef}
            type="text"
            role="combobox"
            aria-expanded={dropdownOpen}
            aria-controls="global-search-listbox"
            aria-label="Global smart search"
            value={query}
            onFocus={() => setDropdownOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setDropdownOpen(true);
            }}
            onKeyDown={(e) => handleInputKeyDown(e, activeList)}
            placeholder="Search pages, employees, projects, attendance..."
            className="w-full h-9 pl-8 pr-16 rounded-[12px] bg-[#F5F8FF]/90 dark:bg-[#1A2942] border border-[#DBE6FC] dark:border-[#304363] text-xs text-[#0F172A] dark:text-[#F8FAFC] placeholder:text-[#64748B] dark:placeholder:text-[#A8B6CC] focus:outline-none focus:bg-white dark:focus:bg-[#1A2942] focus:border-[#4F6DF5] dark:focus:border-[#5B7CFA] focus:ring-4 focus:ring-[#4F6DF5]/15 transition-all"
          />

          <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
            {loadingDb && (
              <Loader2 className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#5B7CFA] animate-spin" />
            )}
            {query ? (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  desktopInputRef.current?.focus();
                }}
                aria-label="Clear search"
                className="p-0.5 rounded text-[#64748B] dark:text-[#A8B6CC] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            ) : (
              <span className="pointer-events-none hidden lg:inline-flex items-center px-1.5 py-0.5 rounded bg-white dark:bg-[#162238] border border-[#E2E8F0] dark:border-[#304363] text-[10px] font-semibold text-[#64748B] dark:text-[#A8B6CC]">
                Ctrl K
              </span>
            )}
          </div>
        </div>

        {/* Rich Smart Search Dropdown */}
        <AnimatePresence>
          {dropdownOpen && (
            <motion.div
              id="global-search-listbox"
              role="listbox"
              initial={{ opacity: 0, y: 6, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 4, scale: 0.985 }}
              transition={{ duration: 0.18, ease: EASE_PREMIUM }}
              className="hidden sm:flex flex-col absolute left-0 top-full mt-2 w-[min(92vw,540px)] rounded-[20px] bg-white/95 dark:bg-[#162238] backdrop-blur-xl border border-[#E2E8F0] dark:border-[#304363] shadow-[0_26px_60px_-12px_rgba(30,64,175,0.24)] dark:shadow-[0_26px_60px_-12px_rgba(0,0,0,0.6)] overflow-hidden z-40"
            >
            {isEmptyQuery ? (
              <div className="p-2">
                <div className="px-2.5 py-1.5 flex items-center justify-between text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B]">
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="w-3 h-3 text-[#2563EB]" />
                    Quick Navigation
                  </span>
                  <span className="normal-case font-normal">Type 2+ chars to search database</span>
                </div>
                <div className="mt-1 space-y-0.5 max-h-[340px] overflow-y-auto">
                  {quickLinks.map((item, idx) => {
                    const Icon = CATEGORY_ICONS[item.category] || LayoutGrid;
                    const isHighlighted = activeIndex === idx;
                    return (
                      <button
                        key={item.id}
                        ref={(el) => (listRefs.current[idx] = el)}
                        type="button"
                        role="option"
                        aria-selected={isHighlighted}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => handleSelect(item)}
                        className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-[10px] text-left transition-colors cursor-pointer ${
                          isHighlighted
                            ? 'bg-blue-50 text-[#1D4ED8]'
                            : 'hover:bg-[#F8FAFC] text-[#0F172A]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-7 h-7 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[#2563EB] flex items-center justify-center shrink-0">
                            <Icon className="w-3.5 h-3.5" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">{item.title}</div>
                            <div className="text-[11px] text-[#64748B] truncate">{item.location}</div>
                          </div>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <>
                <div className="max-h-[390px] overflow-y-auto p-2 space-y-2.5">
                  {activeList.length === 0 ? (
                    <div className="py-8 px-4 text-center space-y-1.5">
                      {loadingDb ? (
                        <div className="inline-flex items-center gap-2 text-xs text-[#64748B]">
                          <Loader2 className="w-4 h-4 animate-spin text-[#2563EB]" />
                          <span>Searching records across AttendFlow...</span>
                        </div>
                      ) : (
                        <>
                          <p className="text-xs font-semibold text-[#0F172A]">No Results Found</p>
                          <p className="text-[11px] text-[#64748B]">
                            No pages, features, or authorized records matched "{trimmedQuery}".
                          </p>
                        </>
                      )}
                    </div>
                  ) : (
                    (() => {
                      let flatIdx = -1;
                      return Array.from(combinedQuick.groupedPreview.entries()).map(([cat, items]) => {
                        const CatIcon = CATEGORY_ICONS[cat] || LayoutGrid;
                        return (
                          <div key={cat} className="space-y-1">
                            <div className="px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#64748B] flex items-center justify-between">
                              <span>{CATEGORY_META[cat]?.label || cat}</span>
                              <span>{items.length}</span>
                            </div>
                            {items.map((item) => {
                              flatIdx += 1;
                              const idx = flatIdx;
                              const isHighlighted = activeIndex === idx;
                              return (
                                <button
                                  key={item.id}
                                  ref={(el) => (listRefs.current[idx] = el)}
                                  type="button"
                                  role="option"
                                  aria-selected={isHighlighted}
                                  onMouseEnter={() => setActiveIndex(idx)}
                                  onClick={() => handleSelect(item)}
                                  className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-[10px] text-left transition-colors cursor-pointer ${
                                    isHighlighted
                                      ? 'bg-blue-50'
                                      : 'hover:bg-[#F8FAFC]'
                                  }`}
                                >
                                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                    <div className="w-7 h-7 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[#2563EB] flex items-center justify-center shrink-0 mt-0.5">
                                      <CatIcon className="w-3.5 h-3.5" />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-center gap-2 min-w-0">
                                        <span className="text-xs font-semibold text-[#0F172A] truncate">
                                          <HighlightMatch text={item.title} query={trimmedQuery} />
                                        </span>
                                        {item.badge && (
                                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-semibold text-[#64748B] shrink-0">
                                            {item.badge}
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[11px] font-medium text-[#2563EB] truncate mt-0.5">
                                        {item.location}
                                      </div>
                                      <div className="text-[11px] text-[#64748B] truncate">
                                        <HighlightMatch text={item.description} query={trimmedQuery} />
                                      </div>
                                    </div>
                                  </div>
                                  <ArrowRight className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                                </button>
                              );
                            })}
                          </div>
                        );
                      });
                    })()
                  )}
                </div>

                {/* Dropdown Footer: Keyboard hints + View All Results */}
                <div className="px-3 py-2 border-t border-[#E2E8F0] dark:border-[#2A3B59] bg-[#F8FAFC] dark:bg-[#1C2B45] flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-[#64748B]">
                    ↑↓ Navigate · ↵ Open · Esc Close
                  </span>
                  {showViewAllFooter && (
                    <button
                      ref={(el) => (listRefs.current[activeList.length] = el)}
                      type="button"
                      onMouseEnter={() => setActiveIndex(activeList.length)}
                      onClick={handleOpenAllResults}
                      className={`px-2.5 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                        activeIndex === activeList.length
                          ? 'bg-[#2563EB] text-white'
                          : 'text-[#2563EB] hover:bg-blue-50'
                      }`}
                    >
                      View All Results ({combinedQuick.total}{dbHasMore ? '+' : ''}) →
                    </button>
                  )}
                </div>
              </>
            )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Centered "All Search Results" & Mobile Search Modal */}
      <CenteredModal
        open={allModalOpen}
        onClose={() => setAllModalOpen(false)}
        title="Global Smart Search"
        subtitle="Search across application pages, features, reports, and authorized records"
        icon={
          <div className="w-8 h-8 rounded-[10px] bg-blue-50 border border-blue-200/70 text-[#2563EB] flex items-center justify-center shrink-0">
            <Search className="w-4 h-4" />
          </div>
        }
        titleId="global-search-modal-title"
        closeOnBackdrop
        maxWidthClass="max-w-3xl"
      >
        <div className="p-4 sm:p-5 space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={modalInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => handleInputKeyDown(e, modalFilteredList)}
              placeholder="Type keyword (e.g. Attendance, Leave, Monthly Report, PS Number)..."
              className="saas-input pl-10 pr-10"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear modal search"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Category Filter Tabs */}
          {!isEmptyQuery && (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setAllCategoryFilter('ALL')}
                className={`px-3 py-1 rounded-[8px] text-xs font-semibold border transition-colors cursor-pointer ${
                  allCategoryFilter === 'ALL'
                    ? 'bg-[#2563EB] text-white border-[#2563EB]'
                    : 'bg-[#F8FAFC] text-[#64748B] border-[#E2E8F0] hover:text-[#0F172A]'
                }`}
              >
                All ({combinedAll.total})
              </button>
              {CATEGORY_ORDER.map((cat) => {
                const count = combinedAll.groupedAll.get(cat)?.length || 0;
                if (!count) return null;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setAllCategoryFilter(cat)}
                    className={`px-3 py-1 rounded-[8px] text-xs font-semibold border transition-colors cursor-pointer ${
                      allCategoryFilter === cat
                        ? 'bg-[#2563EB] text-white border-[#2563EB]'
                        : 'bg-[#F8FAFC] text-[#64748B] border-[#E2E8F0] hover:text-[#0F172A]'
                    }`}
                  >
                    {CATEGORY_META[cat]?.label || cat} ({count})
                  </button>
                );
              })}
            </div>
          )}

          {/* Modal Results List */}
          <div className="max-h-[52vh] overflow-y-auto space-y-1.5 pr-1">
            {loadingDb && modalFilteredList.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#64748B] inline-flex items-center justify-center gap-2 w-full">
                <Loader2 className="w-4 h-4 animate-spin text-[#2563EB]" />
                <span>Searching database records...</span>
              </div>
            ) : modalFilteredList.length === 0 ? (
              <div className="py-10 text-center space-y-1">
                <p className="text-sm font-semibold text-[#0F172A]">No Results Found</p>
                <p className="text-xs text-[#64748B]">
                  Try another keyword, PS number, project code, or report name.
                </p>
              </div>
            ) : (
              modalFilteredList.map((item, idx) => {
                const Icon = CATEGORY_ICONS[item.category] || LayoutGrid;
                const isSelected = activeIndex === idx;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => handleSelect(item)}
                    className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-[10px] border text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-blue-50 border-blue-200'
                        : 'bg-[#F8FAFC] border-[#E2E8F0] hover:bg-white'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div className="w-8 h-8 rounded-[10px] bg-white border border-[#E2E8F0] text-[#2563EB] flex items-center justify-center shrink-0 mt-0.5">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-[#0F172A]">
                            <HighlightMatch text={item.title} query={trimmedQuery} />
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-white border border-[#E2E8F0] text-[10px] font-semibold text-[#64748B]">
                            {CATEGORY_META[item.category]?.label || item.category}
                          </span>
                        </div>
                        <div className="text-[11px] font-medium text-[#2563EB] mt-0.5">
                          {item.location}
                        </div>
                        <div className="text-xs text-[#64748B] truncate mt-0.5">
                          <HighlightMatch text={item.description} query={trimmedQuery} />
                        </div>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[#64748B] shrink-0" />
                  </button>
                );
              })
            )}
          </div>
        </div>
      </CenteredModal>
    </>
  );
}
