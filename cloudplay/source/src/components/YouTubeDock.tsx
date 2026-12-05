import { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, ShieldAlert, SkipForward, Tv2, X } from 'lucide-react';
import {
  CommercialFadeAction,
  YouTubeDeckController,
  YouTubeDeckSnapshot,
} from '../audio/youtubeDeck';
import { Track } from '../sources/types';

interface YouTubeDockProps {
  controller: YouTubeDeckController;
  snapshot: YouTubeDeckSnapshot;
  currentTrack: Track | null;
  onStop: () => void;
}

export function YouTubeDock({
  controller,
  snapshot,
  currentTrack,
  onStop,
}: YouTubeDockProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [minimized, setMinimized] = useState(false);

  // Attach stable DOM mount container once so tab switches never interrupt YouTube playback
  useEffect(() => {
    if (hostRef.current) {
      controller.attachContainer(hostRef.current);
    }
  }, [controller]);

  const visible = snapshot.active;

  return (
    <div
      className={`fixed bottom-24 right-6 z-30 transition-all duration-200 ${
        visible
          ? 'opacity-100 translate-y-0 pointer-events-auto'
          : 'opacity-0 translate-y-3 pointer-events-none'
      } ${expanded ? 'w-[540px]' : 'w-[340px]'}`}
      aria-hidden={!visible}
    >
      <div className="rounded-xl bg-[#111318] border border-white/15 shadow-2xl overflow-hidden">
        {/* Dock Header */}
        <div className="px-3.5 py-2.5 border-b border-white/[0.07] flex items-center justify-between gap-2 bg-[#14171E]">
          <div className="flex items-center gap-2 min-w-0">
            <Tv2 className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
            <span className="text-xs font-display font-semibold text-[#F3F4F6] truncate">
              {currentTrack?.title || 'YouTube Video Deck'}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                setMinimized((v) => !v);
                if (!minimized) setExpanded(false);
              }}
              className="px-2 py-1 rounded text-[11px] text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-white/[0.06]"
              title={minimized ? 'Show video' : 'Audio focus mode'}
            >
              {minimized ? 'Show' : 'Audio Only'}
            </button>
            {!minimized && (
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                className="p-1 rounded text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-white/[0.06]"
                title={expanded ? 'Compact PiP' : 'Expand video'}
              >
                {expanded ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={onStop}
              className="p-1 rounded text-[#9CA3AF] hover:text-red-400 hover:bg-white/[0.06]"
              title="Stop YouTube deck"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Commercial Detection Banner */}
        {snapshot.commercialDetected && (
          <div className="px-3.5 py-2 bg-[#2B1F12] border-b border-[#E08E45]/30 flex items-center justify-between gap-2 text-xs text-[#F5CFA0]">
            <span className="inline-flex items-center gap-1.5 truncate">
              <ShieldAlert className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
              <span className="truncate">{snapshot.commercialReason || 'Commercial detected — fading'}</span>
            </span>
          </div>
        )}

        {/* Video Viewport (kept mounted even in Audio Only mode via height collapse so audio continues) */}
        <div
          className={`w-full bg-black transition-[height] duration-200 overflow-hidden ${
            minimized ? 'h-0' : expanded ? 'h-[304px]' : 'h-[192px]'
          }`}
        >
          <div ref={hostRef} className="w-full h-full" />
        </div>

        {/* Commercial Fade Controls */}
        <div className="px-3.5 py-2.5 bg-[#0E1014] flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1.5">
            <span className="text-[#9CA3AF]">Ad Fade:</span>
            <div className="flex items-center gap-0.5 bg-[#0B0C0E] p-0.5 rounded-md border border-white/[0.06]">
              {(
                [
                  ['fade-to-next', 'Fade Next'],
                  ['duck-until-done', 'Duck Ad'],
                  ['off', 'Off'],
                ] as Array<[CommercialFadeAction, string]>
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => controller.setCommercialAction(mode)}
                  className={`px-2 py-0.5 rounded transition-colors whitespace-nowrap ${
                    snapshot.commercialAction === mode
                      ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                      : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => controller.simulateCommercialDetected()}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#181B22] border border-white/10 text-[#D1D5DB] hover:text-white hover:border-[#E08E45]/60 transition-colors whitespace-nowrap"
            title="Test smooth commercial fade-out into next track"
          >
            <SkipForward className="w-3 h-3 text-[#E08E45]" />
            <span>Test Ad Fade</span>
          </button>
        </div>
      </div>
    </div>
  );
}
