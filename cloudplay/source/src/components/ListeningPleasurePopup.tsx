import React from 'react';
import { Disc3, RefreshCw, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { ListeningPleasurePick } from '../social/tasteProfile';

interface ListeningPleasurePopupProps {
  pick: ListeningPleasurePick | null;
  onDismiss: () => void;
  onTryAnother: () => void;
  onEditTaste: () => void;
}

export const ListeningPleasurePopup: React.FC<ListeningPleasurePopupProps> = ({
  pick,
  onDismiss,
  onTryAnother,
  onEditTaste,
}) => {
  if (!pick) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[88px] left-4 z-50 w-[340px] max-w-[calc(100vw-2rem)] rounded-2xl bg-[#11151E]/95 backdrop-blur-xl border border-[#E08E45]/45 shadow-[0_18px_46px_rgba(0,0,0,0.65)] overflow-hidden text-xs"
    >
      {/* Top message bar */}
      <div className="px-3.5 py-2 bg-[#E08E45]/14 border-b border-white/[0.08] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Sparkles className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
          <span className="font-semibold text-[11px] tracking-wide uppercase text-[#F7C58E] truncate">
            {pick.badge}
          </span>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="text-[#9CA3AF] hover:text-white p-0.5 rounded transition-colors shrink-0"
          title="Dismiss message"
          aria-label="Dismiss listening pleasure message"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Message body */}
      <div className="p-3.5 space-y-2.5">
        <div className="flex items-start gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-[#1A202E] border border-[#E08E45]/30 flex items-center justify-center shrink-0 overflow-hidden">
            {pick.track.artworkUrl ? (
              <img
                src={pick.track.artworkUrl}
                alt={pick.track.title}
                className="w-full h-full object-cover"
              />
            ) : (
              <Disc3 className="w-4 h-4 text-[#E08E45]" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[12px] font-semibold text-[#F9FAFB] leading-snug truncate">
              {pick.track.title}
            </div>
            <div className="text-[11px] text-[#9CA3AF] truncate">
              {pick.track.artist}
              {pick.track.sourceName ? ` · ${pick.track.sourceName}` : ''}
            </div>
          </div>
        </div>

        <p className="text-[11px] text-[#D1D5DB] leading-relaxed">
          {pick.reason}
        </p>

        <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.07]">
          <button
            type="button"
            onClick={onTryAnother}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#E08E45]/18 border border-[#E08E45]/45 text-[#F7C58E] hover:bg-[#E08E45] hover:text-[#0B0C0E] font-medium text-[11px] transition-colors"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Try Another</span>
          </button>
          <button
            type="button"
            onClick={onEditTaste}
            className="inline-flex items-center gap-1 text-[11px] text-[#9CA3AF] hover:text-white transition-colors"
          >
            <SlidersHorizontal className="w-3 h-3" />
            <span>Taste Settings</span>
          </button>
        </div>
      </div>
    </div>
  );
};
