import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  ChevronDown,
  ChevronUp,
  Disc3,
  Send,
  ShieldAlert,
  Sliders,
  Sparkles,
  User,
  Wand2,
  X,
} from 'lucide-react';
import type { IAudioEngine } from '../audio/types';
import type { Track } from '../sources/types';
import {
  MBTI_PROFILES,
  PARTI_MAX_AVATARS,
  checkSafewordTrigger,
  getBiasObjects,
  requestMuseReaction,
  type MuseReactionResult,
  type SingleMuseConfig,
  type UserAvatarConfig,
} from '../muse/museEngine';
import type { MookSyncSnapshot } from '../muse/mookDriveSync';
import { PartiAvatarCanvas } from './PartiAvatarCanvas';
import type { CalibrationStudioTab } from './CalibrationAndMuseModal';

export type PartiCurtainStage = 'closed' | 'half' | 'full';

interface PartiCurtainProps {
  stage: PartiCurtainStage;
  onChangeStage: (stage: PartiCurtainStage) => void;
  engine: IAudioEngine;
  playing: boolean;
  currentTrack: Track | null;
  detectedBpm: number | null;
  autoBeatMatch: boolean;
  targetBpm: number;
  userAvatar: UserAvatarConfig;
  userModelUrl: string | null;
  muse: SingleMuseConfig;
  onUpdateMuse: (next: SingleMuseConfig) => void;
  museModelUrl: string | null;
  guestModelUrl?: string | null;
  guestModelName?: string | null;
  lastReaction: MuseReactionResult | null;
  onReactionResult: (res: MuseReactionResult) => void;
  mookSnapshot?: MookSyncSnapshot | null;
  onOpenStudio: (tab: CalibrationStudioTab) => void;
  onSearchCounterIdea?: (idea: string) => void;
}

export const PartiCurtain: React.FC<PartiCurtainProps> = ({
  stage,
  onChangeStage,
  engine,
  playing,
  currentTrack,
  detectedBpm,
  autoBeatMatch,
  targetBpm,
  userAvatar,
  userModelUrl,
  muse,
  onUpdateMuse,
  museModelUrl,
  guestModelUrl = null,
  guestModelName = null,
  lastReaction,
  onReactionResult,
  mookSnapshot = null,
  onOpenStudio,
  onSearchCounterIdea,
}) => {
  const [fullVariant, setFullVariant] = useState<'abstraction' | 'beatmatch'>('abstraction');
  const [liveEnergy, setLiveEnergy] = useState({ bass: 0.14, mid: 0.14, treble: 0.14 });
  const [promptInput, setPromptInput] = useState('');
  const [reacting, setReacting] = useState(false);
  const [reactError, setReactError] = useState<string | null>(null);
  const lastAutoTrackIdRef = useRef<string | null>(null);

  // Auto-react once per new track while Parti room is visible (paused in safeword or Phone Low-Data Mode)
  useEffect(() => {
    if (
      stage === 'closed' ||
      !muse.enabled ||
      !muse.autoReactOnTrackChange ||
      muse.phoneLiteMode ||
      muse.safewordTripped
    ) {
      return;
    }
    const trackId = currentTrack?.id ?? null;
    if (!trackId || trackId === lastAutoTrackIdRef.current) return;
    lastAutoTrackIdRef.current = trackId;

    let cancelled = false;
    setReacting(true);
    setReactError(null);

    void requestMuseReaction({
      muse,
      trackTitle: currentTrack?.title || 'Untitled Track',
      trackArtist: currentTrack?.artist || 'Unknown Artist',
      trackAlbum: currentTrack?.album || '',
      trackGenre: currentTrack?.genre || '',
      bpm: detectedBpm,
      energy: liveEnergy,
      extraBiases: mookSnapshot?.customBiases ?? [],
    })
      .then((res) => {
        if (!cancelled) onReactionResult(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setReactError(err instanceof Error ? err.message : 'Muse backend unavailable.');
        }
      })
      .finally(() => {
        if (!cancelled) setReacting(false);
      });

    return () => {
      cancelled = true;
    };
  }, [stage, currentTrack?.id, muse.enabled, muse.autoReactOnTrackChange, muse.phoneLiteMode, muse.safewordTripped]);

  if (stage === 'closed') return null;

  const isFull = stage === 'full';
  const activeBiasTags = getBiasObjects(muse.biases, mookSnapshot?.customBiases ?? []);

  const handleSendToMuse = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const text = promptInput.trim();
    setPromptInput('');
    setReactError(null);

    if (text && checkSafewordTrigger(text, muse.safeword)) {
      onUpdateMuse({ ...muse, safewordTripped: true });
      onReactionResult({
        reaction: `Safeword "${muse.safeword}" triggered. Stepping out of character until you click Resume.`,
        mood: 'paused',
        vibeScore: 50,
        counterTrackIdea: '',
        backendUsed: muse.backend,
        safewordTriggered: true,
        timestamp: Date.now(),
      });
      return;
    }

    setReacting(true);
    try {
      const res = await requestMuseReaction({
        muse,
        trackTitle: currentTrack?.title || 'Room Soundcheck',
        trackArtist: currentTrack?.artist || 'Local Deck',
        trackAlbum: currentTrack?.album || '',
        trackGenre: currentTrack?.genre || '',
        bpm: detectedBpm,
        energy: liveEnergy,
        userPrompt: text,
        extraBiases: mookSnapshot?.customBiases ?? [],
      });
      if (res.safewordTriggered) {
        onUpdateMuse({ ...muse, safewordTripped: true });
      }
      onReactionResult(res);
    } catch (err) {
      setReactError(err instanceof Error ? err.message : 'Muse reaction failed.');
    } finally {
      setReacting(false);
    }
  };

  return (
    <section
      aria-label="Parti 3D Listening Room Curtain"
      className={`w-full border-b border-white/[0.1] bg-[#0A0D15] shrink-0 flex flex-col overflow-hidden transition-all duration-200 ${
        isFull ? 'h-[calc(100vh-124px)] min-h-[460px]' : 'h-[44vh] min-h-[300px] max-h-[430px]'
      }`}
    >
      {/* Top Curtain Bar (solid surface, zero blur over WebGL) */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 bg-[#111521] border-b border-white/[0.08] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-xs font-display font-bold tracking-wide text-[#E08E45] uppercase">
            Parti Room
          </span>
          <span className="text-[11px] text-[#9CA3AF] truncate">
            {isFull
              ? fullVariant === 'beatmatch'
                ? 'Full Stage · Beatmatch Preview Deck'
                : 'Full Stage · 3-Stem Abstraction Aura'
              : 'Half-Drop Lounge · Live 3D Attendees (You + 1 Muse)'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {isFull && (
            <div className="inline-flex rounded-lg bg-[#0A0D15] p-0.5 border border-white/[0.08]">
              <button
                type="button"
                onClick={() => setFullVariant('abstraction')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                  fullVariant === 'abstraction'
                    ? 'bg-[#A78BFA] text-[#0B0C0E]'
                    : 'text-[#9CA3AF] hover:text-white'
                }`}
              >
                <Sparkles className="w-3 h-3" />
                <span>Abstraction</span>
              </button>
              <button
                type="button"
                onClick={() => setFullVariant('beatmatch')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                  fullVariant === 'beatmatch'
                    ? 'bg-[#22D3EE] text-[#081018]'
                    : 'text-[#9CA3AF] hover:text-white'
                }`}
              >
                <Disc3 className="w-3 h-3" />
                <span>Beatmatch Preview</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => onOpenStudio('customizer')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-[#181D2B] border border-white/[0.09] text-[#D1D5DB] hover:text-white hover:border-[#E08E45]/50"
          >
            <Sliders className="w-3 h-3 text-[#E08E45]" />
            <span>Calibrate</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenStudio('muse')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-[#181D2B] border border-white/[0.09] text-[#D1D5DB] hover:text-white hover:border-[#22D3EE]/50"
          >
            <Bot className="w-3 h-3 text-[#22D3EE]" />
            <span>Muse Studio</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeStage(isFull ? 'half' : 'full')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#E08E45]/15 border border-[#E08E45]/50 text-[#E08E45] hover:bg-[#E08E45]/25"
            title={isFull ? 'Return to Half-Drop Lounge' : 'Drop Full Stage (Abstraction / Beatmatch)'}
          >
            {isFull ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{isFull ? 'Half-Drop' : 'Full Stage'}</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeStage('closed')}
            className="p-1.5 rounded-lg text-[#9CA3AF] hover:text-white hover:bg-white/[0.06]"
            title="Collapse Parti Curtain"
            aria-label="Collapse Parti Curtain"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Curtain Body: 3D Stage Left/Center + Solid Side Panel Right */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
        {/* 3D WebGL Stage (isolated, zero backdrop-blur) */}
        <div className="lg:col-span-8 relative min-h-[200px] bg-[#0A0D15]">
          <PartiAvatarCanvas
            engine={engine}
            playing={playing}
            mode={isFull ? 'parti-full' : 'parti-half'}
            fullStageVariant={fullVariant}
            currentTrack={currentTrack}
            primaryActor={{
              id: 'user-stage',
              label: userAvatar.displayName,
              appearance: userAvatar.appearance,
              rig: userAvatar.rig,
              customModelUrl: userModelUrl,
            }}
            museActor={
              muse.enabled
                ? {
                    id: muse.id,
                    label: muse.name,
                    appearance: muse.appearance,
                    rig: muse.rig,
                    customModelUrl: museModelUrl,
                    mood: muse.safewordTripped ? 'paused' : lastReaction?.mood ?? 'absorbed',
                  }
                : null
            }
            guestActor={
              guestModelUrl
                ? {
                    id: 'guest-stage',
                    label: guestModelName || 'Guest Avatar',
                    appearance: {
                      ...userAvatar.appearance,
                      accentColor: '#A78BFA',
                      customModelName: guestModelName,
                    },
                    rig: userAvatar.rig,
                    customModelUrl: guestModelUrl,
                    mood: 'absorbed',
                  }
                : null
            }
            onEnergyFrame={setLiveEnergy}
          />
        </div>

        {/* Right Side Panel: Room Roster, Muse Reaction & Beatmatch Controls */}
        <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-white/[0.08] bg-[#0E121C] flex flex-col min-h-0 overflow-y-auto p-3.5 gap-3">
          {/* Attendees Roster */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[#9CA3AF]">
              <span>
                In The Room ({1 + (muse.enabled ? 1 : 0) + (guestModelUrl ? 1 : 0)} / {PARTI_MAX_AVATARS})
              </span>
              <span className="text-[#6B7280]">{PARTI_MAX_AVATARS} Avatar Parti Limit</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg bg-[#141926] border border-white/[0.07] px-2.5 py-2 flex items-center gap-2 min-w-0">
                <User className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#F3F4F6] truncate">
                    {userAvatar.displayName}
                  </div>
                  <div className="text-[10px] text-[#9CA3AF] truncate capitalize">
                    {userAvatar.appearance.customModelName
                      ? 'Custom 3D'
                      : userAvatar.appearance.formFactor}
                  </div>
                </div>
              </div>
              <div className="rounded-lg bg-[#141926] border border-[#22D3EE]/30 px-2.5 py-2 flex items-center gap-2 min-w-0">
                <Bot className="w-3.5 h-3.5 text-[#22D3EE] shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#F3F4F6] truncate">
                    {muse.name}
                  </div>
                  <div className="text-[10px] text-[#22D3EE] font-mono truncate">
                    {muse.mbti} · {MBTI_PROFILES[muse.mbti].archetype}
                  </div>
                </div>
              </div>
              {guestModelUrl && (
                <div className="col-span-2 rounded-lg bg-[#141926] border border-[#A78BFA]/35 px-2.5 py-2 flex items-center gap-2 min-w-0">
                  <User className="w-3.5 h-3.5 text-[#A78BFA] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#F3F4F6] truncate">
                      3rd Parti Guest
                    </div>
                    <div className="text-[10px] text-[#A78BFA] font-mono truncate">
                      {guestModelName || 'Custom 3D'}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Beatmatch Preview Controls when in Full Stage Beatmatch */}
          {isFull && fullVariant === 'beatmatch' && (
            <div className="rounded-lg bg-[#141926] border border-[#22D3EE]/30 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#F3F4F6]">Beatmatch Preview Deck</span>
                <button
                  type="button"
                  onClick={() => engine.setAutoBeatMatch(!autoBeatMatch)}
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                    autoBeatMatch
                      ? 'bg-[#22D3EE] text-[#081018] border-[#22D3EE]'
                      : 'bg-[#0C101A] text-[#9CA3AF] border-white/[0.1]'
                  }`}
                >
                  {autoBeatMatch ? 'Sync ON' : 'Sync OFF'}
                </button>
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono text-[#D1D5DB]">
                <span>Detected: {detectedBpm ? `${Math.round(detectedBpm)} BPM` : 'Auto-sensing'}</span>
                <span>Target: {Math.round(targetBpm)} BPM</span>
              </div>
              <input
                type="range"
                min={70}
                max={175}
                step={1}
                value={Math.round(targetBpm)}
                onChange={(e) => engine.setTargetBpm(Number(e.target.value))}
                className="w-full accent-[#22D3EE]"
              />
            </div>
          )}

          {/* Muse Live Autonomous Feed */}
          <div className="rounded-xl bg-[#131825] border border-white/[0.08] p-3 space-y-2 flex-1 flex flex-col">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#F3F4F6] truncate">
                {muse.name} <span className="text-[11px] font-mono text-[#9CA3AF]">({muse.backend})</span>
              </span>
              <div className="flex items-center gap-1.5">
                {muse.safewordTripped ? (
                  <button
                    type="button"
                    onClick={() => onUpdateMuse({ ...muse, safewordTripped: false })}
                    className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                  >
                    Resume Muse
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={reacting}
                    onClick={() => void handleSendToMuse()}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-[#E08E45]/20 text-[#E08E45] border border-[#E08E45]/40 hover:bg-[#E08E45]/30 disabled:opacity-50"
                  >
                    <Wand2 className="w-3 h-3" />
                    <span>{reacting ? 'Thinking...' : 'React Now'}</span>
                  </button>
                )}
              </div>
            </div>

            {activeBiasTags.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {activeBiasTags.map((b) => (
                  <span
                    key={b.id}
                    className="text-[10px] px-1.5 py-0.5 rounded bg-[#0C1018] border border-white/[0.08] text-[#9CA3AF]"
                  >
                    {b.shortTag}
                  </span>
                ))}
              </div>
            )}

            {reactError && (
              <div className="rounded-lg bg-amber-500/10 border border-amber-400/30 p-2 text-[11px] text-amber-200 space-y-1.5">
                <div>{reactError}</div>
                <button
                  type="button"
                  onClick={() => onOpenStudio('backend')}
                  className="px-2 py-0.5 rounded bg-amber-400/20 text-amber-100 font-semibold"
                >
                  Open Backend &amp; Keys Walkthrough
                </button>
              </div>
            )}

            <div className="rounded-lg bg-[#0A0E16] border border-white/[0.06] p-2.5 flex-1 flex flex-col justify-between gap-2">
              {lastReaction ? (
                <>
                  <p className="text-xs text-[#F3F4F6] leading-relaxed">
                    &ldquo;{lastReaction.reaction}&rdquo;
                  </p>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-mono text-[#9CA3AF]">
                      <span className="uppercase text-[#22D3EE]">{lastReaction.mood}</span>
                      <span>Vibe {lastReaction.vibeScore}/100</span>
                    </div>
                    {lastReaction.counterTrackIdea && (
                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
                        <span className="text-[11px] text-[#E08E45] truncate">
                          Counter-pick: {lastReaction.counterTrackIdea}
                        </span>
                        {onSearchCounterIdea && (
                          <button
                            type="button"
                            onClick={() => onSearchCounterIdea(lastReaction.counterTrackIdea)}
                            className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#E08E45]/15 text-[#E08E45] hover:bg-[#E08E45]/25 shrink-0"
                          >
                            Search
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <p className="text-xs text-[#9CA3AF]">
                  Hit &ldquo;React Now&rdquo; or pitch a track below to hear {muse.name}&rsquo;s unfiltered {muse.mbti} take.
                </p>
              )}
            </div>

            {/* Pitch / Challenge Muse + Safeword Input */}
            <form onSubmit={(e) => void handleSendToMuse(e)} className="flex items-center gap-1.5">
              <input
                type="text"
                value={promptInput}
                maxLength={240}
                onChange={(e) => setPromptInput(e.target.value)}
                placeholder={`Talk to ${muse.name} (safeword: "${muse.safeword}")`}
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#0A0E16] border border-white/[0.1] text-xs text-[#F3F4F6] placeholder-[#6B7280] focus:outline-none focus:border-[#22D3EE]"
              />
              <button
                type="submit"
                disabled={reacting}
                className="p-2 rounded-lg bg-[#22D3EE] text-[#081018] hover:bg-[#38BDF8] disabled:opacity-50"
                title="Send message to Muse"
                aria-label="Send message to Muse"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>

            <div className="flex items-center justify-between text-[10px] text-[#6B7280]">
              <span className="inline-flex items-center gap-1">
                <ShieldAlert className="w-3 h-3 text-[#E08E45]" />
                <span>Safeword: <code className="text-[#D1D5DB]">{muse.safeword}</code></span>
              </span>
              <span className="font-mono">
                B:{Math.round(liveEnergy.bass * 100)} M:{Math.round(liveEnergy.mid * 100)} T:{Math.round(liveEnergy.treble * 100)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
