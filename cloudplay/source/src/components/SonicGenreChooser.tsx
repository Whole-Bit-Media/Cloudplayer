import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AudioWaveform, Check, ChevronDown, RotateCcw, Sparkles } from 'lucide-react';
import {
  formatAllowedTypesLabel,
  SONIC_TYPE_OPTIONS,
  SonicTrackType,
  SpecificSonicTrackType,
} from '../audio/sonicClassifier';

interface SonicGenreChooserProps {
  allowedTypes: SpecificSonicTrackType[];
  useSonicTrueType: boolean;
  onToggleType: (type: SonicTrackType) => void;
  onResetAll: () => void;
  onToggleUseSonicTrueType: () => void;
  counts?: Partial<Record<SonicTrackType, number>>;
  size?: 'xs' | 'sm' | 'md';
  align?: 'left' | 'right';
  /** Optional footer slot (e.g. Audio Spectrum Scanner action in LibraryView). */
  footerExtra?: React.ReactNode;
  className?: string;
}

const MENU_WIDTH = 312;
const MENU_ESTIMATED_HEIGHT = 430;

export function SonicGenreChooser({
  allowedTypes,
  useSonicTrueType,
  onToggleType,
  onResetAll,
  onToggleUseSonicTrueType,
  counts,
  size = 'md',
  align = 'right',
  footerExtra,
  className = '',
}: SonicGenreChooserProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ left: number; top: number; maxHeight: number } | null>(
    null
  );

  const isFiltered = allowedTypes.length > 0;
  const buttonLabel = formatAllowedTypesLabel(allowedTypes, size === 'xs');

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(MENU_WIDTH, vw - 16);

    let left = align === 'right' ? rect.right - width : rect.left;
    left = Math.max(8, Math.min(left, vw - width - 8));

    const spaceBelow = vh - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUp = spaceBelow < 280 && spaceAbove > spaceBelow;

    if (openUp) {
      const avail = Math.max(200, Math.min(MENU_ESTIMATED_HEIGHT, spaceAbove));
      const actualH = menuRef.current ? Math.min(menuRef.current.offsetHeight || avail, avail) : avail;
      setCoords({
        left,
        top: Math.max(8, rect.top - actualH - 6),
        maxHeight: avail,
      });
    } else {
      const avail = Math.max(200, Math.min(MENU_ESTIMATED_HEIGHT, spaceBelow));
      setCoords({
        left,
        top: Math.min(vh - 120, rect.bottom + 6),
        maxHeight: avail,
      });
    }
  }, [align]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const raf = window.requestAnimationFrame(updatePosition);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        (triggerRef.current && triggerRef.current.contains(target)) ||
        (menuRef.current && menuRef.current.contains(target))
      ) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  const sizeClasses =
    size === 'xs'
      ? 'px-2 py-1 text-[11px] gap-1'
      : size === 'sm'
        ? 'px-2.5 py-1.5 text-[11px] gap-1.5'
        : 'px-3 py-1.5 text-xs gap-1.5';

  const triggerClasses = isFiltered
    ? 'bg-[#E08E45]/16 border-[#E08E45]/55 text-[#F6D3AA] hover:bg-[#E08E45]/22'
    : open
      ? 'bg-[#1D222D] border-white/25 text-white'
      : 'bg-[#161922] border-white/12 text-[#D1D5DB] hover:text-white hover:border-white/25';

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        title={
          isFiltered
            ? `Active Genres: ${formatAllowedTypesLabel(allowedTypes, false)} — click to toggle multiple genres`
            : 'All Music — click to choose one or more sonic genres'
        }
        className={`inline-flex items-center justify-between rounded-lg font-medium border transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E08E45]/60 ${sizeClasses} ${triggerClasses} ${className}`}
      >
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <AudioWaveform
            className={`shrink-0 ${size === 'xs' ? 'w-3 h-3' : 'w-3.5 h-3.5'} ${
              isFiltered ? 'text-[#E08E45]' : 'text-[#9CA3AF]'
            }`}
          />
          <span className="truncate max-w-[132px]">{buttonLabel}</span>
          {allowedTypes.length > 1 && (
            <span className="font-mono text-[10px] tabular-nums text-[#E08E45] shrink-0">
              ({allowedTypes.length})
            </span>
          )}
        </span>
        <ChevronDown
          className={`w-3 h-3 opacity-75 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label="Allowed Sonic Genres"
            data-glass-interactive="true"
            data-sonic-chooser-menu="true"
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            style={{
              left: coords.left,
              top: coords.top,
              width: Math.min(MENU_WIDTH, window.innerWidth - 16),
              maxHeight: coords.maxHeight,
            }}
            className="fixed z-[160] flex flex-col rounded-xl bg-[#10131A]/98 backdrop-blur-2xl border border-white/[0.16] shadow-[0_24px_60px_rgba(0,0,0,0.72)] overflow-hidden text-left"
          >
            {/* Header */}
            <div className="px-3.5 py-2.5 border-b border-white/[0.08] bg-[#141821] flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <div className="text-xs font-display font-semibold text-[#F3F4F6] flex items-center gap-1.5">
                  <span>Allowed Genres</span>
                  <span className="font-mono text-[10px] tabular-nums text-[#9CA3AF] font-normal">
                    {isFiltered ? `${allowedTypes.length} active` : 'All'}
                  </span>
                </div>
                <div className="text-[11px] text-[#9CA3AF] truncate">
                  Check any mix of sonic styles
                </div>
              </div>
              {isFiltered && (
                <button
                  type="button"
                  onClick={() => onResetAll()}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-[#E08E45] hover:bg-[#E08E45]/15 transition-colors shrink-0 whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>All</span>
                </button>
              )}
            </div>

            {/* Multi-select checkbox list */}
            <div className="flex-1 min-h-0 overflow-y-auto py-1 divide-y divide-white/[0.04]">
              {SONIC_TYPE_OPTIONS.map((opt) => {
                const isAll = opt.id === 'all';
                const checked = isAll
                  ? allowedTypes.length === 0
                  : allowedTypes.includes(opt.id as SpecificSonicTrackType);
                const count = counts ? counts[opt.id] : undefined;

                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={checked}
                    onClick={() => onToggleType(opt.id)}
                    className={`w-full text-left px-3.5 py-2 flex items-start gap-2.5 transition-colors ${
                      checked
                        ? 'bg-[#E08E45]/14 text-white'
                        : 'text-[#D1D5DB] hover:bg-white/[0.05] hover:text-white'
                    }`}
                  >
                    <span
                      className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center shrink-0 border transition-colors ${
                        checked
                          ? 'bg-[#E08E45] border-[#E08E45] text-[#0B0C0E]'
                          : 'bg-black/40 border-white/25 text-transparent'
                      }`}
                    >
                      <Check className="w-3 h-3 stroke-[2.8]" />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium truncate">{opt.label}</span>
                        {typeof count === 'number' && (
                          <span className="font-mono text-[10px] tabular-nums text-[#9CA3AF] shrink-0">
                            {count.toLocaleString()}
                          </span>
                        )}
                      </span>
                      <span className="block text-[10px] text-[#9CA3AF] leading-snug mt-0.5">
                        {opt.description}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Footer: True Sonic Detection + Optional Scanner */}
            <div className="px-3.5 py-2.5 border-t border-white/[0.08] bg-[#0D1016] space-y-2 shrink-0">
              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={useSonicTrueType}
                onClick={onToggleUseSonicTrueType}
                className="w-full flex items-center justify-between gap-2 text-left group"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Sparkles
                    className={`w-3.5 h-3.5 shrink-0 ${
                      useSonicTrueType ? 'text-[#E08E45]' : 'text-[#6B7280]'
                    }`}
                  />
                  <span className="min-w-0">
                    <span className="block text-[11px] font-medium text-[#F3F4F6] group-hover:text-white">
                      True Sonic Detection
                    </span>
                    <span className="block text-[10px] text-[#9CA3AF] truncate">
                      Matches real acoustic texture over broken tags
                    </span>
                  </span>
                </span>
                <span
                  className={`w-8 h-4.5 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                    useSonicTrueType ? 'bg-[#E08E45] justify-end' : 'bg-white/15 justify-start'
                  }`}
                >
                  <span className="w-3.5 h-3.5 rounded-full bg-[#0B0C0E] shadow-sm" />
                </span>
              </button>
              {footerExtra}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
