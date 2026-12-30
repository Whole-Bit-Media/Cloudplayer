import React, { useEffect, useRef, useState } from 'react';
import { HelpCircle, Mic, MicOff, Play, Search, Send, Volume1, X } from 'lucide-react';
import {
  VOICE_COMMAND_GUIDE,
  type VoiceCommandAction,
  type VoiceCommandListenerState,
} from '../voice/voiceCommands';

interface VoiceCommandButtonProps {
  voice: VoiceCommandListenerState;
  compact?: boolean;
  onOpenGuide?: () => void;
}

/**
 * Compact Microphone toggle button for the top header and mobile bottom player bar.
 */
export const VoiceCommandButton: React.FC<VoiceCommandButtonProps> = ({
  voice,
  compact = false,
  onOpenGuide,
}) => {
  return (
    <button
      type="button"
      onClick={() => {
        if (!voice.supported && onOpenGuide) {
          onOpenGuide();
          return;
        }
        voice.toggleListening();
      }}
      className={`relative inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-medium border transition-all whitespace-nowrap shrink-0 ${
        compact
          ? 'min-h-[40px] min-w-[40px] px-2'
          : 'min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 px-2 py-1.5'
      } ${
        voice.listening
          ? 'bg-red-500/20 border-red-400/75 text-red-200 shadow-[0_0_16px_rgba(239,68,68,0.35)]'
          : 'bg-[#171A21] border-white/[0.08] text-[#9CA3AF] hover:text-[#F3F4F6] hover:border-[#E08E45]/50'
      }`}
      aria-label={voice.listening ? 'Stop voice commands microphone' : 'Start voice commands microphone'}
      aria-pressed={voice.listening}
      title={
        voice.listening
          ? 'Voice Mic ON — listening for Play, Search, Stop, Fade out, Fade in, Next, Skip, Previous, Back, Fwd (click to stop)'
          : 'Voice Commands Mic — click to control playback hands-free (mobile & home)'
      }
    >
      {voice.listening ? (
        <>
          <span
            className="w-2 h-2 rounded-full bg-red-400 animate-pulse shrink-0"
            aria-hidden="true"
          />
          <Mic className="w-3.5 h-3.5 text-red-300 shrink-0" />
          {!compact && <span className="hidden 2xl:inline text-red-200">Mic On</span>}
        </>
      ) : (
        <>
          <Mic className="w-3.5 h-3.5 shrink-0" />
          {!compact && <span className="hidden 2xl:inline">Voice</span>}
        </>
      )}
    </button>
  );
};

interface VoiceCommandHudProps {
  voice: VoiceCommandListenerState;
  guideOpen: boolean;
  onToggleGuide: (open: boolean) => void;
  onExecuteAction: (action: VoiceCommandAction, rawTranscript: string) => void;
  blockedPrompt?: { label: string; onRetry: () => void } | null;
}

/**
 * Floating live voice HUD + command cheat-sheet popover.
 * Only renders when the mic is listening, when the guide is open, when playback needs an unblock tap, or briefly after a command fires.
 */
export const VoiceCommandHud: React.FC<VoiceCommandHudProps> = ({
  voice,
  guideOpen,
  onToggleGuide,
  onExecuteAction,
  blockedPrompt,
}) => {
  const [recentFlash, setRecentFlash] = useState(false);
  const [recentUnmatched, setRecentUnmatched] = useState(false);
  const [manualInput, setManualInput] = useState('');
  const [manualFeedback, setManualFeedback] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!voice.lastMatchedAt) return;
    setRecentFlash(true);
    setRecentUnmatched(false);
    const id = window.setTimeout(() => setRecentFlash(false), 3800);
    return () => window.clearTimeout(id);
  }, [voice.lastMatchedAt]);

  useEffect(() => {
    if (!voice.lastUnmatchedAt || !voice.lastUnmatchedTranscript) return;
    setRecentUnmatched(true);
    const id = window.setTimeout(() => setRecentUnmatched(false), 6500);
    return () => window.clearTimeout(id);
  }, [voice.lastUnmatchedAt, voice.lastUnmatchedTranscript]);

  if (!voice.listening && !guideOpen && !recentFlash && !blockedPrompt) {
    return null;
  }

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = manualInput.trim();
    if (!trimmed) return;
    const ok = voice.runManualPhrase(trimmed);
    if (ok) {
      setManualInput('');
      setManualFeedback(null);
    } else {
      setManualFeedback('Try: "play ...", "search for ...", "fade out", "fade in", "skip", "back", "fwd"');
    }
  };

  return (
    <div className="fixed bottom-[126px] lg:bottom-[92px] left-1/2 -translate-x-1/2 z-[65] w-[min(94vw,520px)] pointer-events-none flex flex-col items-center gap-2">
      {/* Command Reference & Quick Tap Popover */}
      {guideOpen && (
        <div
          role="dialog"
          aria-label="Voice Commands Reference"
          className="pointer-events-auto w-full rounded-xl bg-[#111520]/96 backdrop-blur-md border border-white/[0.12] shadow-[0_20px_50px_rgba(0,0,0,0.75)] p-3.5 space-y-2.5 text-xs"
        >
          <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] pb-2">
            <div className="flex items-center gap-2 min-w-0">
              <Mic className={`w-4 h-4 shrink-0 ${voice.listening ? 'text-red-400' : 'text-[#E08E45]'}`} />
              <span className="font-display font-semibold text-[#F3F4F6] truncate">
                Voice Commands (Mobile &amp; Home)
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <label
                className="inline-flex items-center gap-1 text-[10px] text-[#9CA3AF] cursor-pointer select-none px-1.5 py-0.5 rounded bg-white/[0.04] border border-white/[0.08]"
                title="Release the microphone automatically when you switch to another app (like Antigravity) and resume when you return"
              >
                <input
                  type="checkbox"
                  checked={voice.releaseOnBlur}
                  onChange={(e) => voice.setReleaseOnBlur(e.target.checked)}
                  className="accent-[#E08E45]"
                />
                <span>Share mic</span>
              </label>
              <label
                className="inline-flex items-center gap-1 text-[10px] text-[#9CA3AF] cursor-pointer select-none px-1.5 py-0.5 rounded bg-white/[0.04] border border-white/[0.08]"
                title="Lower music volume while microphone is listening so your voice is heard clearly"
              >
                <input
                  type="checkbox"
                  checked={voice.duckAudioWhileListening}
                  onChange={(e) => voice.setDuckAudioWhileListening(e.target.checked)}
                  className="accent-[#E08E45]"
                />
                <Volume1 className="w-3 h-3 text-[#E08E45]" />
                <span>Duck audio</span>
              </label>
              <button
                type="button"
                onClick={() => onToggleGuide(false)}
                className="p-1 rounded text-[#9CA3AF] hover:text-white hover:bg-white/[0.08]"
                aria-label="Close voice commands guide"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-1.5 rounded-lg bg-[#0B0E16] border border-white/[0.07] px-2.5 py-2 text-[10.5px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[#9CA3AF] font-medium shrink-0">
                Mic Method Ladder (start at M1):
              </span>
              <button
                type="button"
                onClick={() => voice.tryNextMethod()}
                className="px-2 py-0.5 rounded bg-[#E08E45]/18 hover:bg-[#E08E45]/30 border border-[#E08E45]/50 text-[#F5CFA0] text-[10px] font-semibold transition-colors"
                title="Step to the next microphone recognition method and start listening"
              >
                Try Next Method →
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1">
              {voice.availableMethods.map((m) => {
                const active = voice.activeMethod === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={!m.available}
                    onClick={() => voice.selectMethod(m.id)}
                    title={m.available ? m.description : `${m.label} is not available in this browser`}
                    className={`px-2 py-1 rounded border text-left text-[10px] font-medium transition-colors truncate ${
                      !m.available
                        ? 'opacity-40 cursor-not-allowed bg-white/[0.02] border-white/[0.05] text-[#6B7280]'
                        : active
                          ? 'bg-[#E08E45]/20 border-[#E08E45]/60 text-[#F5CFA0]'
                          : 'bg-white/[0.04] border-white/[0.08] text-[#9CA3AF] hover:text-white'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
            {voice.inputDevices.length > 1 && (
              <div className="flex items-center gap-2 pt-1 border-t border-white/[0.06]">
                <span className="text-[#9CA3AF] font-medium shrink-0">Input Mic:</span>
                <select
                  value={voice.selectedDeviceId}
                  onChange={(e) => voice.setSelectedDeviceId(e.target.value)}
                  aria-label="Select microphone input device"
                  className="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-[#090B10] border border-white/[0.12] text-[10px] text-[#E5E7EB] focus:outline-none focus:border-[#E08E45]"
                >
                  <option value="">System Default Mic</option>
                  {voice.inputDevices.map((dev) => (
                    <option key={dev.deviceId} value={dev.deviceId}>
                      {dev.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {voice.activeMethod === 'direct_pcm' && (
              <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-white/[0.06]">
                <span className="text-[#9CA3AF] font-medium shrink-0">Mic Gain:</span>
                <div className="inline-flex items-center gap-1">
                  {(
                    [
                      { id: 'standard', label: 'Natural' },
                      { id: 'far_field', label: 'Desk / Camera' },
                      { id: 'boost', label: 'Boost' },
                    ] as const
                  ).map((preset) => {
                    const active = voice.sensitivity === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => voice.setSensitivity(preset.id)}
                        className={`px-2 py-0.5 rounded border text-[10px] font-medium transition-colors ${
                          active
                            ? 'bg-[#E08E45]/20 border-[#E08E45]/60 text-[#F5CFA0]'
                            : 'bg-white/[0.04] border-white/[0.08] text-[#9CA3AF] hover:text-white'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {!voice.supported && (
            <div className="rounded-lg bg-amber-500/12 border border-amber-400/35 px-2.5 py-2 text-[11px] text-amber-200">
              This browser does not expose SpeechRecognition. Use Chrome, Safari, or Edge for live mic voice control, or run any command below.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-52 overflow-y-auto pr-0.5">
            {VOICE_COMMAND_GUIDE.map((item) => (
              <div
                key={item.phrase}
                className="flex items-center justify-between gap-2 rounded-lg bg-[#0B0E16] border border-white/[0.07] px-2.5 py-1.5"
              >
                <div className="min-w-0">
                  <div className="font-mono text-[11px] font-semibold text-[#E08E45] truncate">
                    “{item.phrase}”
                  </div>
                  <div className="text-[10px] text-[#9CA3AF] truncate">{item.description}</div>
                </div>
                {item.sampleAction && (
                  <button
                    type="button"
                    onClick={() => onExecuteAction(item.sampleAction!, item.phrase)}
                    className="px-2 py-0.5 rounded bg-white/[0.06] hover:bg-[#E08E45]/25 border border-white/10 text-[10px] font-semibold text-[#E5E7EB] shrink-0"
                  >
                    Run
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Type / Test any voice phrase directly */}
          <form onSubmit={handleManualSubmit} className="flex items-center gap-1.5 pt-1">
            <input
              ref={inputRef}
              type="text"
              value={manualInput}
              onChange={(e) => {
                setManualInput(e.target.value);
                setManualFeedback(null);
              }}
              placeholder='Say or type: "play jazz", "search for house", "fade out"...'
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#090B10] border border-white/[0.12] text-xs text-[#F3F4F6] placeholder-[#6B7280] focus:outline-none focus:border-[#E08E45]"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] text-xs font-semibold shrink-0"
            >
              <Send className="w-3 h-3" />
              <span>Go</span>
            </button>
          </form>
          {manualFeedback && (
            <div className="text-[10px] text-amber-300">{manualFeedback}</div>
          )}
        </div>
      )}

      {/* Compact Live Listening Status Pill */}
      <div className="pointer-events-auto w-full sm:w-auto max-w-full rounded-full bg-[#10141F]/95 backdrop-blur-md border border-white/[0.14] shadow-[0_12px_32px_rgba(0,0,0,0.68)] px-3 py-1.5 flex items-center gap-2 text-xs">
        <button
          type="button"
          onClick={() => voice.toggleListening()}
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full font-semibold transition-colors shrink-0 ${
            voice.listening
              ? 'bg-red-500/20 text-red-200 border border-red-400/50'
              : 'bg-white/[0.08] text-[#D1D5DB] hover:text-white border border-white/10'
          }`}
          title={voice.listening ? 'Stop listening' : 'Resume listening'}
        >
          {voice.listening ? (
            <>
              <span className="w-2 h-2 rounded-full bg-red-400 animate-pulse" />
              <Mic className="w-3 h-3" />
              <span className="text-[11px]">
                {voice.availableMethods.find((m) => m.id === voice.activeMethod)?.shortLabel || 'Listening'}
              </span>
              {voice.activeMethod === 'direct_pcm' && (
                <span
                  className="inline-flex items-end gap-[2px] h-3 ml-0.5"
                  aria-hidden="true"
                  title="Live microphone level"
                >
                  {[0.18, 0.36, 0.58, 0.8].map((threshold, idx) => {
                    const active = voice.micLevel >= threshold;
                    const heights = ['h-1', 'h-1.5', 'h-2.5', 'h-3'];
                    return (
                      <span
                        key={idx}
                        className={`w-[2px] rounded-full transition-colors ${heights[idx]} ${
                          active ? 'bg-emerald-300' : 'bg-white/20'
                        }`}
                      />
                    );
                  })}
                </span>
              )}
            </>
          ) : (
            <>
              <MicOff className="w-3 h-3" />
              <span className="text-[11px]">Mic Off</span>
            </>
          )}
        </button>

        <div className="min-w-0 flex-1 truncate text-[11px] flex items-center gap-1.5">
          {blockedPrompt ? (
            <button
              type="button"
              onClick={blockedPrompt.onRetry}
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] font-semibold text-[11px] shrink-0"
            >
              <Play className="w-3 h-3 fill-current" />
              <span className="truncate max-w-[220px]">{blockedPrompt.label}</span>
            </button>
          ) : voice.error ? (
            <div className="inline-flex items-center gap-1.5 min-w-0">
              <span className="text-amber-300 truncate">{voice.error}</span>
              <button
                type="button"
                onClick={() => voice.startListening()}
                className="px-1.5 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 border border-amber-400/40 text-[10px] font-semibold shrink-0"
              >
                Retry
              </button>
              <button
                type="button"
                onClick={() => voice.tryNextMethod()}
                className="px-1.5 py-0.5 rounded bg-[#E08E45]/25 hover:bg-[#E08E45]/40 text-[#F5CFA0] border border-[#E08E45]/50 text-[10px] font-semibold shrink-0"
                title="Try the next microphone recognition method"
              >
                Next Method
              </button>
            </div>
          ) : voice.interimTranscript ? (
            <span className="text-[#F3F4F6] italic truncate">“{voice.interimTranscript}”</span>
          ) : recentFlash && voice.lastMatchedLabel ? (
            <span className="text-emerald-300 font-medium truncate">
              ✓ {voice.lastMatchedLabel}
            </span>
          ) : recentUnmatched && voice.lastUnmatchedTranscript ? (
            <div className="inline-flex items-center gap-1.5 min-w-0">
              <span className="text-[#D1D5DB] truncate">
                Heard “{voice.lastUnmatchedTranscript}”
              </span>
              <button
                type="button"
                onClick={() => {
                  setRecentUnmatched(false);
                  onExecuteAction(
                    { type: 'play_query', query: voice.lastUnmatchedTranscript },
                    `play ${voice.lastUnmatchedTranscript}`
                  );
                }}
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#E08E45]/20 hover:bg-[#E08E45]/35 text-[#E08E45] border border-[#E08E45]/40 text-[10px] font-semibold shrink-0"
                title={`Play "${voice.lastUnmatchedTranscript}"`}
              >
                <Play className="w-2.5 h-2.5 fill-current" />
                <span>Play</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setRecentUnmatched(false);
                  onExecuteAction(
                    { type: 'search', query: voice.lastUnmatchedTranscript },
                    `search ${voice.lastUnmatchedTranscript}`
                  );
                }}
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white/[0.06] hover:bg-white/[0.14] text-[#D1D5DB] border border-white/10 text-[10px] shrink-0"
                title={`Search "${voice.lastUnmatchedTranscript}"`}
              >
                <Search className="w-2.5 h-2.5" />
              </button>
            </div>
          ) : (
            <span className="text-[#9CA3AF] truncate">
              Say “play album…”, “title track…”, “shuffle”, “loop”, “genre techno”, “exclude”, “snap left”, “glass mode”
            </span>
          )}
        </div>

        {voice.listening && (
          <button
            type="button"
            onClick={() => voice.tryNextMethod()}
            className="px-1.5 py-0.5 rounded-full bg-white/[0.06] hover:bg-[#E08E45]/25 text-[#D1D5DB] hover:text-[#F5CFA0] border border-white/10 text-[10px] font-medium shrink-0"
            title="Switch to the next mic recognition method (M1 → M2 → M3 → M4)"
          >
            Next
          </button>
        )}

        <button
          type="button"
          onClick={() => onToggleGuide(!guideOpen)}
          className={`p-1 rounded-full transition-colors shrink-0 ${
            guideOpen
              ? 'bg-[#E08E45]/20 text-[#E08E45]'
              : 'text-[#9CA3AF] hover:text-white hover:bg-white/10'
          }`}
          aria-label="Show voice commands list"
          title="Voice commands list & mic methods"
        >
          <HelpCircle className="w-3.5 h-3.5" />
        </button>

        {voice.listening && (
          <button
            type="button"
            onClick={() => {
              voice.stopListening();
              onToggleGuide(false);
            }}
            className="p-1 rounded-full text-[#9CA3AF] hover:text-white hover:bg-white/10 shrink-0"
            aria-label="Turn off voice microphone"
            title="Turn off mic"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
};
