import { useEffect, useRef, useState } from 'react';
import {
  Armchair,
  ChevronDown,
  ChevronUp,
  MessageSquare,
  MoreHorizontal,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  Sliders,
  Sparkles,
  Trash2,
  User,
  X,
  Zap,
} from 'lucide-react';
import {
  AudioStateSnapshot,
  EQ_FREQUENCIES,
  EQ_PRESETS,
  EqPresetName,
  IAudioEngine,
} from '../audio/types';
import { QueueSnapshot } from '../queue/queue';
import { Track } from '../sources/types';
import { detectSoftwareWebGL } from '../visualizers/plugins3d';
import { createVisualizerById, VISUALIZER_PLUGINS } from '../visualizers/registry';
import {
  AvatarStyle,
  DEFAULT_ROOM_FURNITURE,
  FurnitureKind,
  JamMessageDoc,
  PublicProfileDoc,
  RoomFurnitureItem,
} from '../social/types';
import {
  AudioFrameProcessor,
  DEFAULT_CREATIVE_PARAMS,
  VisualizerCreativeParams,
  VisualizerPaletteId,
  VisualizerPlugin,
  VisualizerQuality,
} from '../visualizers/types';

interface VisualizerStageProps {
  audio: IAudioEngine;
  snapshot: AudioStateSnapshot;
  queue: QueueSnapshot;
  visualizerId: string;
  quality: VisualizerQuality;
  jamMessages?: JamMessageDoc[];
  activeJamTitle?: string | null;
  furniture?: RoomFurnitureItem[];
  avatarStyle?: AvatarStyle;
  avatarColor?: string;
  peekingProfile?: PublicProfileDoc | null;
  onSelectVisualizer: (id: string) => void;
  onSelectQuality: (q: VisualizerQuality) => void;
  onEqBandChange: (index: number, db: number) => void;
  onPresetSelect: (preset: EqPresetName) => void;
  onVolumeChange: (val: number) => void;
  onCrossfadeToggle: (enabled: boolean) => void;
  onCrossfadeSecondsChange: (sec: number) => void;
  onPlayTrack: (track: Track) => void;
  onOpenAddToMenu: (track: Track, rect: DOMRect) => void;
  onUpdateFurniture?: (items: RoomFurnitureItem[]) => void;
  onUpdateAvatar?: (patch: { avatarStyle?: AvatarStyle; avatarColor?: string }) => void;
  onExitPeek?: () => void;
  onPlayVisitorSong?: (profile: PublicProfileDoc) => void;
}

type DockMode = 'visuals' | 'eq' | 'split' | 'room';

const FURNITURE_CATALOG: Array<{ kind: FurnitureKind; label: string; defaultColor: string }> = [
  { kind: 'sofa', label: 'Sofa', defaultColor: '#3B3F4C' },
  { kind: 'monitors', label: 'Studio Monitors', defaultColor: '#22D3EE' },
  { kind: 'synth-desk', label: 'Synth Desk', defaultColor: '#E08E45' },
  { kind: 'vinyl-rack', label: 'Vinyl Rack', defaultColor: '#C084FC' },
  { kind: 'lamp', label: 'Floor Lamp', defaultColor: '#F59E0B' },
  { kind: 'rug', label: 'Acoustic Rug', defaultColor: '#272B36' },
  { kind: 'plant', label: 'Plant', defaultColor: '#34D399' },
  { kind: 'wall-art', label: 'Wall Art', defaultColor: '#F472B6' },
];

const AVATAR_STYLES: Array<{ id: AvatarStyle; label: string }> = [
  { id: 'silhouette', label: 'Silhouette' },
  { id: 'monolith', label: 'Monolith' },
  { id: 'prisma', label: 'Prisma' },
  { id: 'classic', label: 'Classic' },
];

const AVATAR_COLORS = ['#E08E45', '#22D3EE', '#C084FC', '#34D399', '#F472B6', '#FBBF24'];

const PALETTES: Array<{ id: VisualizerPaletteId; label: string; swatch: string }> = [
  { id: 'harmonic', label: 'Harmonic', swatch: '#38BDF8' },
  { id: 'solar', label: 'Solar Flare', swatch: '#F59E0B' },
  { id: 'biolum', label: 'Biolum', swatch: '#2DD4BF' },
  { id: 'ultraviolet', label: 'Ultraviolet', swatch: '#C084FC' },
  { id: 'obsidian', label: 'Obsidian Gold', swatch: '#E08E45' },
];

function formatFreq(hz: number): string {
  return hz >= 1000 ? `${hz / 1000}k` : `${hz}`;
}

export function VisualizerStage({
  audio,
  snapshot,
  queue,
  visualizerId,
  quality,
  jamMessages = [],
  activeJamTitle = null,
  furniture = DEFAULT_ROOM_FURNITURE,
  avatarStyle = 'silhouette',
  avatarColor = '#E08E45',
  peekingProfile = null,
  onSelectVisualizer,
  onSelectQuality,
  onEqBandChange,
  onPresetSelect,
  onVolumeChange,
  onCrossfadeToggle,
  onCrossfadeSecondsChange,
  onPlayTrack,
  onOpenAddToMenu,
  onUpdateFurniture,
  onUpdateAvatar,
  onExitPeek,
  onPlayVisitorSong,
}: VisualizerStageProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const processorRef = useRef<AudioFrameProcessor | null>(null);
  const [dockOpen, setDockOpen] = useState(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 768
  );
  const [dockMode, setDockMode] = useState<DockMode>('split');
  const [showChatHud, setShowChatHud] = useState(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 768
  );
  const [creative, setCreative] = useState<VisualizerCreativeParams>(() => ({
    ...DEFAULT_CREATIVE_PARAMS,
  }));

  const isProxyRoom = visualizerId === '3d-proxy-room';

  useEffect(() => {
    if (!isProxyRoom && dockMode === 'room') {
      setDockMode('split');
    }
  }, [isProxyRoom, dockMode]);

  const audioRef = useRef(audio);
  audioRef.current = audio;

  const creativeRef = useRef(creative);
  creativeRef.current = creative;

  const eqGainsRef = useRef(snapshot.eqGains);
  eqGainsRef.current = snapshot.eqGains;

  const onSelectVisualizerRef = useRef(onSelectVisualizer);
  onSelectVisualizerRef.current = onSelectVisualizer;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let plugin: VisualizerPlugin = createVisualizerById(visualizerId);
    const processor = new AudioFrameProcessor();
    processorRef.current = processor;
    const isSoftGl = plugin.kind === '3d' && detectSoftwareWebGL();

    const rect = container.getBoundingClientRect();
    const initW = Math.max(2, Math.floor(rect.width || container.clientWidth || 320));
    const initH = Math.max(2, Math.floor(rect.height || container.clientHeight || 200));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    try {
      plugin.mount({
        container,
        width: initW,
        height: initH,
        dpr,
        quality,
      });
    } catch (err) {
      console.warn('[VisualizerStage] 3D/WebGL mount failed, falling back to 2D spectrum:', err);
      try {
        plugin.dispose();
      } catch {
        // Ignore cleanup errors
      }
      container.innerHTML = '';
      if (visualizerId !== '2d-spectrum') {
        onSelectVisualizerRef.current('2d-spectrum');
        return;
      }
      plugin = createVisualizerById('2d-spectrum');
      try {
        plugin.mount({ container, width: initW, height: initH, dpr, quality });
      } catch {
        return;
      }
    }

    let disposed = false;
    let pausedForHidden = document.hidden;
    let contextLost = false;
    let loopScheduled = false;
    let rafId = 0;
    let timeoutId = 0;
    let resumeTimer = 0;
    let lastTime = performance.now();

    const canRun = () => !disposed && !document.hidden && !pausedForHidden && !contextLost;

    const cancelPending = () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(timeoutId);
      loopScheduled = false;
    };

    const canvasEl = container.querySelector('canvas');
    const handleContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
      window.clearTimeout(resumeTimer);
      cancelPending();
      if (visualizerId !== '2d-spectrum' && !disposed) {
        console.warn('[VisualizerStage] WebGL context lost — switching to Safe 2D spectrum');
        onSelectVisualizerRef.current('2d-spectrum');
      }
    };
    const handleContextRestored = () => {
      contextLost = false;
      if (!canRun()) return;
      lastTime = performance.now();
      scheduleNext();
    };
    canvasEl?.addEventListener('webglcontextlost', handleContextLost);
    canvasEl?.addEventListener('webglcontextrestored', handleContextRestored);

    const resizeObserver = new ResizeObserver((entries) => {
      if (disposed || document.hidden) return;
      const entry = entries[0];
      if (!entry) return;
      const rawW = Math.floor(entry.contentRect.width);
      const rawH = Math.floor(entry.contentRect.height);
      // Skip 0x0 or collapsed transitions when minimizing / Alt+Tab switching windows
      if (rawW < 2 || rawH < 2) return;
      try {
        plugin.resize(rawW, rawH, Math.min(window.devicePixelRatio || 1, 2));
      } catch {
        // Ignore transient resize errors during window switches
      }
    });
    resizeObserver.observe(container);

    // Pace software WebGL loops with fenceSync + 80ms pause so CPU never starves UI
    const scheduleNext = () => {
      if (!canRun() || loopScheduled) return;
      loopScheduled = true;
      if (isSoftGl) {
        try {
          const renderer = (
            plugin as unknown as {
              getRenderer?: () => { getContext: () => WebGL2RenderingContext } | null;
            }
          ).getRenderer?.();
          const gl = renderer?.getContext();
          if (gl && !gl.isContextLost() && typeof gl.fenceSync === 'function') {
            const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
            gl.flush();
            const poll = () => {
              if (!canRun() || gl.isContextLost()) {
                loopScheduled = false;
                try {
                  if (sync && !gl.isContextLost()) gl.deleteSync(sync);
                } catch {
                  // Ignore cleanup error on lost context
                }
                return;
              }
              try {
                const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
                if (status === gl.UNSIGNALED) {
                  timeoutId = window.setTimeout(poll, 10);
                } else {
                  if (sync) gl.deleteSync(sync);
                  timeoutId = window.setTimeout(tick, 80);
                }
              } catch {
                timeoutId = window.setTimeout(tick, 90);
              }
            };
            timeoutId = window.setTimeout(poll, 10);
            return;
          }
        } catch {
          // Fall through to simple timer pacing
        }
        timeoutId = window.setTimeout(tick, 90);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    const frameOverrides = {
      ...DEFAULT_CREATIVE_PARAMS,
      eqLow: 0,
      eqMid: 0,
      eqHigh: 0,
    };

    const tick = () => {
      loopScheduled = false;
      if (!canRun()) return;
      const now = performance.now();
      const delta = Math.min(0.1, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const gains = eqGainsRef.current;
      const eqLow = ((gains[0] ?? 0) + (gains[1] ?? 0) + (gains[2] ?? 0)) / 36;
      const eqMid = ((gains[3] ?? 0) + (gains[4] ?? 0) + (gains[5] ?? 0) + (gains[6] ?? 0)) / 48;
      const eqHigh = ((gains[7] ?? 0) + (gains[8] ?? 0) + (gains[9] ?? 0)) / 36;

      const cur = creativeRef.current;
      frameOverrides.palette = cur.palette;
      frameOverrides.chaosIntensity = cur.chaosIntensity;
      frameOverrides.flowSpeed = cur.flowSpeed;
      frameOverrides.reactivity = cur.reactivity;
      frameOverrides.eqLow = eqLow;
      frameOverrides.eqMid = eqMid;
      frameOverrides.eqHigh = eqHigh;

      try {
        const sample = audioRef.current.getAnalysis(processor.freq, processor.wave);
        const frame = processor.process(sample, delta, frameOverrides);
        plugin.update(frame);
      } catch (err) {
        console.warn('[VisualizerStage] Render frame error, switching to safe 2D mode:', err);
        disposed = true;
        if (visualizerId !== '2d-spectrum') {
          onSelectVisualizerRef.current('2d-spectrum');
        }
        return;
      }
      scheduleNext();
    };

    const pauseLoop = () => {
      pausedForHidden = true;
      window.clearTimeout(resumeTimer);
      cancelPending();
    };

    const resumeLoop = () => {
      if (disposed || document.hidden || contextLost) return;
      window.clearTimeout(resumeTimer);
      // Small settle delay lets Windows DWM / WebView2 finish GPU surface swap after restoring a hidden window
      resumeTimer = window.setTimeout(() => {
        if (disposed || document.hidden || contextLost) return;
        pausedForHidden = false;
        const r = container.getBoundingClientRect();
        if (r.width >= 2 && r.height >= 2) {
          try {
            plugin.resize(Math.floor(r.width), Math.floor(r.height), Math.min(window.devicePixelRatio || 1, 2));
          } catch {
            // Ignore transient resize errors
          }
        }
        if (!loopScheduled) {
          lastTime = performance.now();
          scheduleNext();
        }
      }, 65);
    };

    const onVisibility = () => {
      if (document.hidden) pauseLoop();
      else resumeLoop();
    };

    // Never pause on window blur so the visualizer keeps animating when unfocused / side-by-side;
    // on focus, only ensure the loop is running if it had been suspended while hidden.
    const onFocus = () => {
      if (disposed || document.hidden || contextLost) return;
      if (pausedForHidden || !loopScheduled) {
        resumeLoop();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);

    if (canRun()) {
      tick();
    }

    return () => {
      disposed = true;
      processorRef.current = null;
      window.clearTimeout(resumeTimer);
      cancelPending();
      canvasEl?.removeEventListener('webglcontextlost', handleContextLost);
      canvasEl?.removeEventListener('webglcontextrestored', handleContextRestored);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
      resizeObserver.disconnect();
      try {
        plugin.dispose();
      } catch {
        // Ignore teardown errors
      }
    };
  }, [visualizerId, quality]);

  const activeMeta = VISUALIZER_PLUGINS.find((v) => v.id === visualizerId) ?? VISUALIZER_PLUGINS[0];
  const pastSlice = queue.past.slice(-2).reverse();
  const nextSlice = queue.upNext.slice(0, 2);

  const handleShockwave = () => {
    processorRef.current?.triggerShockwave(1.25);
  };

  const handleAddFurniture = (kind: FurnitureKind, defaultColor: string) => {
    if (!onUpdateFurniture) return;
    const angle = (furniture.length * 1.15) % (Math.PI * 2);
    const radius = kind === 'rug' ? 0.3 : 1.6 + (furniture.length % 3) * 0.55;
    const nextItem: RoomFurnitureItem = {
      id: `f-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      kind,
      x: Math.max(-3.0, Math.min(3.0, Math.cos(angle) * radius)),
      z: Math.max(-2.3, Math.min(2.3, Math.sin(angle) * radius)),
      rot: Number((-angle).toFixed(2)),
      color: defaultColor,
    };
    onUpdateFurniture([...furniture.slice(0, 23), nextItem]);
  };

  const handleRotateFurniture = (id: string) => {
    if (!onUpdateFurniture) return;
    onUpdateFurniture(
      furniture.map((it) => (it.id === id ? { ...it, rot: (it.rot + Math.PI / 4) % (Math.PI * 2) } : it))
    );
  };

  const handleNudgeFurniture = (id: string, dx: number, dz: number) => {
    if (!onUpdateFurniture) return;
    onUpdateFurniture(
      furniture.map((it) =>
        it.id === id
          ? {
              ...it,
              x: Math.max(-3.2, Math.min(3.2, Number((it.x + dx).toFixed(2)))),
              z: Math.max(-2.5, Math.min(2.5, Number((it.z + dz).toFixed(2)))),
            }
          : it
      )
    );
  };

  const handleRemoveFurniture = (id: string) => {
    if (!onUpdateFurniture) return;
    onUpdateFurniture(furniture.filter((it) => it.id !== id));
  };

  const recentHudMessages = jamMessages.slice(-8);

  return (
    <div className="relative flex-1 min-h-0 w-full bg-[#0B0C0E] overflow-hidden select-none">
      {/* Isolated dedicated WebGL / 2D canvas container — zero sibling React children */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Minimal top-left title cue (solid dark backing, zero backdrop-filter over WebGL) */}
      <div className="pointer-events-none absolute top-4 left-6 z-10">
        <div className="text-sm font-display font-semibold tracking-tight text-[#F3F4F6]">
          {activeMeta.name}
        </div>
        <div className="text-xs text-[#9CA3AF] mt-0.5">
          {activeMeta.kind === '3d' ? 'Three.js Spatial Renderer' : '2D Precision Canvas'}
          <span className="mx-1.5 text-[#6B7280]" aria-hidden="true">·</span>
          <span>{activeMeta.subtitle}</span>
        </div>
        {activeMeta.orbitable && (
          <div className="text-[11px] text-[#9CA3AF]/85 mt-1 font-mono">
            {isProxyRoom
              ? 'Drag to orbit · Click outside silhouettes to peek into their Proxy Room'
              : 'Drag to orbit · Scroll to zoom · Double-click to reset view'}
          </div>
        )}
      </div>

      {/* Peeking into Another Listener's Proxy Room Banner */}
      {isProxyRoom && peekingProfile && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-20 rounded-lg bg-[#111318]/95 border border-[#E08E45]/50 px-3.5 py-2 flex items-center gap-3 shadow-xl text-xs">
          <div className="min-w-0">
            <div className="font-display font-semibold text-[#F3F4F6] truncate">
              Peeking: {peekingProfile.displayName}&apos;s Proxy Room
            </div>
            <div className="text-[11px] text-[#9CA3AF] truncate">
              {peekingProfile.nowPlayingTitle
                ? `Listening to ${peekingProfile.nowPlayingTitle} — ${peekingProfile.nowPlayingArtist}`
                : peekingProfile.dayMood || 'Hanging out in the lounge'}
            </div>
          </div>
          {peekingProfile.nowPlayingTitle && onPlayVisitorSong && (
            <button
              type="button"
              onClick={() => onPlayVisitorSong(peekingProfile)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#E08E45] text-[#0B0C0E] font-semibold hover:bg-[#EB9F59] whitespace-nowrap"
            >
              <Play className="w-3 h-3 fill-current" />
              <span>Match</span>
            </button>
          )}
          {onExitPeek && (
            <button
              type="button"
              onClick={onExitPeek}
              className="p-1 rounded text-[#9CA3AF] hover:text-white hover:bg-white/10"
              title="Return to My Room"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Unreal-style Unformatted Scrolling Jam Message HUD Overlay (top-right, no backdrop-filter) */}
      <div className="absolute top-4 right-5 z-10 flex flex-col items-end gap-1.5 max-w-[330px]">
        <button
          type="button"
          onClick={() => setShowChatHud((v) => !v)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#111318]/90 border border-white/10 text-[11px] font-mono text-[#9CA3AF] hover:text-[#F3F4F6] transition-colors"
        >
          <MessageSquare className="w-3 h-3 text-[#E08E45]" />
          <span>{showChatHud ? 'Hide Chat Scroll' : 'Show Chat Scroll'}</span>
          {recentHudMessages.length > 0 && (
            <span className="text-[#E08E45] tabular-nums">({recentHudMessages.length})</span>
          )}
        </button>

        {showChatHud && (
          <div className="pointer-events-none w-full rounded-lg bg-[#0B0C0E]/75 border border-white/[0.08] px-3 py-2 font-mono text-[11px] leading-relaxed space-y-1">
            <div className="text-[10px] uppercase tracking-wider text-[#E08E45] flex items-center justify-between">
              <span>{activeJamTitle ? `JAM // ${activeJamTitle}` : 'UNREAL SCROLL // SOLO'}</span>
              <span className="text-[#6B7280]">LIVE FEED</span>
            </div>
            {recentHudMessages.length === 0 ? (
              <div className="text-[#6B7280]">
                &gt; Join a Jam in the Jams tab to stream song-attached messages &amp; Sub Talks here.
              </div>
            ) : (
              recentHudMessages.map((msg) => (
                <div key={msg.id} className="text-[#E5E7EB] break-words">
                  <span className="text-[#E08E45] font-semibold">{msg.authorName}</span>
                  {msg.parentMessageId && (
                    <span className="text-[#22D3EE] ml-1">[sub]</span>
                  )}
                  {msg.reasonTag && (
                    <span className="text-[#9CA3AF] ml-1">({msg.reasonTag})</span>
                  )}
                  <span className="text-[#6B7280]">: </span>
                  <span>{msg.text}</span>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Unified Collapsible Bottom Studio Dock (Visualizer Lab + 10-Band EQ + 3D Room in the same space) */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 w-[min(1080px,calc(100%-28px))] flex flex-col items-center">
        {/* Dock Handle & Quick Mode Switcher */}
        <div className="mb-1.5 flex items-center gap-1.5 flex-wrap justify-center">
          <button
            type="button"
            onClick={() => setDockOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-[#131519] border border-white/10 text-xs text-[#9CA3AF] hover:text-[#F3F4F6] transition-colors whitespace-nowrap"
          >
            {dockOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            <span>{dockOpen ? 'Hide Studio Dock' : 'Show Visualizer & EQ'}</span>
          </button>

          {dockOpen && (
            <div className="flex items-center gap-0.5 p-0.5 rounded-md bg-[#131519] border border-white/10">
              {(
                [
                  ['split', 'Split: Visuals + EQ'],
                  ['visuals', 'Visuals Lab'],
                  ['eq', '10-Band EQ & Mixer'],
                  ...(isProxyRoom ? ([['room', 'Room & Avatar']] as Array<[DockMode, string]>) : []),
                ] as Array<[DockMode, string]>
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setDockMode(m)}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                    dockMode === m
                      ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                      : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={handleShockwave}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#131519] border border-[#E08E45]/40 text-[11px] font-medium text-[#E08E45] hover:bg-[#E08E45]/15 transition-colors whitespace-nowrap"
            title="Inject an immediate harmonic pulse shockwave into the 3D scene"
          >
            <Zap className="w-3 h-3" />
            <span>Pulse</span>
          </button>
        </div>

        {dockOpen && (
          <div className="w-full max-h-[54vh] overflow-y-auto rounded-xl bg-[#111318]/96 border border-white/10 px-3 sm:px-4 py-3 shadow-2xl space-y-3">
            {/* Row 1: Visualizer Mode Switcher + Quality */}
            {(dockMode === 'visuals' || dockMode === 'split' || dockMode === 'room') && (
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-white/[0.07]">
                <div className="flex flex-wrap items-center gap-1 bg-[#0B0C0E] p-1 rounded-lg border border-white/[0.06]">
                  {VISUALIZER_PLUGINS.map((viz) => (
                    <button
                      key={viz.id}
                      type="button"
                      onClick={() => onSelectVisualizer(viz.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        visualizerId === viz.id
                          ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                          : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
                      }`}
                    >
                      {viz.name}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectVisualizer('2d-spectrum');
                      onSelectQuality('low');
                    }}
                    className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap ${
                      visualizerId.startsWith('2d-') && quality === 'low'
                        ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                        : 'bg-[#0B0C0E] border-white/[0.08] text-[#9CA3AF] hover:text-[#F3F4F6] hover:border-white/20'
                    }`}
                    title="Safe-2D Low-Memory Mode: disables WebGL/3D GPU contexts for maximum WebView2 stability"
                  >
                    Safe 2D
                  </button>
                  <span className="text-[11px] text-[#6B7280]">Quality</span>
                  <div className="flex items-center gap-0.5 bg-[#0B0C0E] p-0.5 rounded-md border border-white/[0.06]">
                    {(['low', 'med', 'high'] as VisualizerQuality[]).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => onSelectQuality(q)}
                        className={`px-2 py-1 text-[11px] font-medium rounded transition-colors capitalize whitespace-nowrap ${
                          quality === q
                            ? 'bg-[#232730] text-[#F3F4F6]'
                            : 'text-[#6B7280] hover:text-[#D1D5DB]'
                        }`}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Creative Schema Controls + Live 10-Band EQ Console in the Same Space */}
            <div
              className={`grid gap-4 ${
                dockMode === 'split' ? 'grid-cols-1 lg:grid-cols-12' : 'grid-cols-1'
              }`}
            >
              {/* Left / Visuals Creative Schema */}
              {(dockMode === 'visuals' || dockMode === 'split') && (
                <div
                  className={`${
                    dockMode === 'split' ? 'lg:col-span-5 lg:border-r lg:border-white/[0.07] lg:pr-4' : ''
                  } space-y-2.5`}
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-display font-semibold text-[#D1D5DB]">
                      <Sparkles className="w-3.5 h-3.5 text-[#E08E45]" />
                      <span>Creative Schema</span>
                    </span>
                    <div className="flex items-center gap-1">
                      {PALETTES.map((pal) => (
                        <button
                          key={pal.id}
                          type="button"
                          onClick={() =>
                            setCreative((prev) => ({ ...prev, palette: pal.id }))
                          }
                          className={`px-2 py-0.5 rounded text-[11px] transition-colors whitespace-nowrap ${
                            creative.palette === pal.id
                              ? 'bg-[#232732] text-white font-medium border border-white/15'
                              : 'text-[#9CA3AF] hover:text-[#F3F4F6] border border-transparent'
                          }`}
                          title={pal.label}
                        >
                          <span
                            className="inline-block w-2 h-2 rounded-full mr-1 align-middle"
                            style={{ backgroundColor: pal.swatch }}
                          />
                          {pal.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3 text-[11px]">
                    <label className="space-y-1">
                      <div className="flex justify-between text-[#9CA3AF]">
                        <span>Chaos / Fold</span>
                        <span className="font-mono tabular-nums text-[#F3F4F6]">
                          {creative.chaosIntensity.toFixed(1)}×
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.3}
                        max={2.2}
                        step={0.1}
                        value={creative.chaosIntensity}
                        onChange={(e) =>
                          setCreative((prev) => ({
                            ...prev,
                            chaosIntensity: parseFloat(e.target.value),
                          }))
                        }
                        className="studio-slider w-full"
                      />
                    </label>

                    <label className="space-y-1">
                      <div className="flex justify-between text-[#9CA3AF]">
                        <span>Flow Speed</span>
                        <span className="font-mono tabular-nums text-[#F3F4F6]">
                          {creative.flowSpeed.toFixed(2)}×
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.25}
                        max={2.5}
                        step={0.05}
                        value={creative.flowSpeed}
                        onChange={(e) =>
                          setCreative((prev) => ({
                            ...prev,
                            flowSpeed: parseFloat(e.target.value),
                          }))
                        }
                        className="studio-slider w-full"
                      />
                    </label>

                    <label className="space-y-1">
                      <div className="flex justify-between text-[#9CA3AF]">
                        <span>Reactivity</span>
                        <span className="font-mono tabular-nums text-[#F3F4F6]">
                          {creative.reactivity.toFixed(2)}×
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.5}
                        max={2.0}
                        step={0.05}
                        value={creative.reactivity}
                        onChange={(e) =>
                          setCreative((prev) => ({
                            ...prev,
                            reactivity: parseFloat(e.target.value),
                          }))
                        }
                        className="studio-slider w-full"
                      />
                    </label>
                  </div>
                </div>
              )}

              {/* Right / Live 10-Band Parametric EQ Coupled to Visualizer */}
              {(dockMode === 'eq' || dockMode === 'split') && (
                <div className={`${dockMode === 'split' ? 'lg:col-span-7' : ''} space-y-2.5`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-display font-semibold text-[#D1D5DB]">
                      <Sliders className="w-3.5 h-3.5 text-[#E08E45]" />
                      <span>Live 10-Band EQ</span>
                    </span>

                    <div className="flex flex-wrap items-center gap-1">
                      {(Object.keys(EQ_PRESETS) as EqPresetName[]).map((key) => {
                        const preset = EQ_PRESETS[key];
                        const isMatch = preset.gains.every(
                          (g, idx) => Math.abs((snapshot.eqGains[idx] ?? 0) - g) < 0.25
                        );
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => onPresetSelect(key)}
                            className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                              isMatch
                                ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                                : 'bg-[#171A21] text-[#9CA3AF] hover:text-[#F3F4F6]'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => onPresetSelect('flat')}
                        className="p-1 rounded text-[#9CA3AF] hover:text-white hover:bg-white/10 transition-colors"
                        title="Reset EQ Flat"
                      >
                        <RotateCcw className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {/* Compact Live 10-Band Fader Bank */}
                  <div className="overflow-x-auto no-scrollbar bg-[#0B0C0E] rounded-lg border border-white/[0.06] px-2.5 py-2">
                  <div className="grid grid-cols-10 gap-1.5 items-center min-w-[300px]">
                    {EQ_FREQUENCIES.map((freq, idx) => {
                      const gain = snapshot.eqGains[idx] ?? 0;
                      return (
                        <div key={freq} className="flex flex-col items-center gap-1">
                          <span
                            className={`text-[10px] font-mono tabular-nums ${
                              Math.abs(gain) > 0.1 ? 'text-[#E08E45]' : 'text-[#6B7280]'
                            }`}
                          >
                            {gain > 0 ? `+${gain.toFixed(0)}` : gain.toFixed(0)}
                          </span>
                          <input
                            type="range"
                            min={-12}
                            max={12}
                            step={0.5}
                            value={gain}
                            aria-label={`${formatFreq(freq)} Hz EQ band`}
                            onChange={(e) => onEqBandChange(idx, parseFloat(e.target.value))}
                            className="eq-fader !h-20"
                          />
                          <span className="text-[10px] font-mono text-[#9CA3AF] tabular-nums">
                            {formatFreq(freq)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  </div>

                  {/* Mixer Controls when in full EQ view */}
                  {dockMode === 'eq' && (
                    <div className="flex flex-wrap items-center justify-between gap-4 pt-1 text-xs">
                      <label className="flex items-center gap-2.5 flex-1 min-w-[200px]">
                        <span className="text-[#9CA3AF] whitespace-nowrap">Master Output</span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={Math.round(snapshot.volume * 100)}
                          onChange={(e) => onVolumeChange(Number(e.target.value) / 100)}
                          className="studio-slider flex-1"
                        />
                        <span className="font-mono tabular-nums text-[#E08E45] w-9 text-right">
                          {Math.round(snapshot.volume * 100)}%
                        </span>
                      </label>

                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => onCrossfadeToggle(!snapshot.crossfadeEnabled)}
                          className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                            snapshot.crossfadeEnabled
                              ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                              : 'bg-[#1B1F27] text-[#9CA3AF]'
                          }`}
                        >
                          Crossfade: {snapshot.crossfadeEnabled ? 'On' : 'Off'}
                        </button>
                        <input
                          type="range"
                          min={1}
                          max={15}
                          value={snapshot.crossfadeSeconds}
                          onChange={(e) => onCrossfadeSecondsChange(Number(e.target.value))}
                          className="studio-slider w-24"
                          aria-label="Crossfade seconds"
                        />
                        <span className="font-mono tabular-nums text-[#9CA3AF]">
                          {snapshot.crossfadeSeconds}s
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}
              {/* Room & Avatar Customizer Mode (when Proxy Room 3D scene is active) */}
              {dockMode === 'room' && isProxyRoom && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
                  {/* Left: Avatar Customizer */}
                  <div className="lg:col-span-4 lg:border-r lg:border-white/[0.07] lg:pr-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 font-display font-semibold text-[#D1D5DB]">
                        <User className="w-3.5 h-3.5 text-[#E08E45]" />
                        <span>Avatar Customizer</span>
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {AVATAR_STYLES.map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => onUpdateAvatar?.({ avatarStyle: st.id })}
                          className={`px-2.5 py-1.5 rounded text-[11px] font-medium transition-colors ${
                            avatarStyle === st.id
                              ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                              : 'bg-[#171A21] text-[#9CA3AF] hover:text-[#F3F4F6]'
                          }`}
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <span className="text-[11px] text-[#9CA3AF]">Accent:</span>
                      <div className="flex items-center gap-1.5">
                        {AVATAR_COLORS.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => onUpdateAvatar?.({ avatarColor: hex })}
                            className={`w-5 h-5 rounded-full border-2 transition-transform ${
                              avatarColor === hex ? 'border-white scale-110' : 'border-transparent'
                            }`}
                            style={{ backgroundColor: hex }}
                            aria-label={`Set avatar color ${hex}`}
                          />
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Right: Furnishable Proxy Room Builder */}
                  <div className="lg:col-span-8 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-display font-semibold text-[#D1D5DB]">
                        <Armchair className="w-3.5 h-3.5 text-[#E08E45]" />
                        <span>Furnish Proxy Room</span>
                        <span className="font-mono text-[11px] text-[#6B7280] tabular-nums">
                          ({furniture.length}/24)
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateFurniture?.(DEFAULT_ROOM_FURNITURE)}
                        className="text-[11px] text-[#9CA3AF] hover:text-[#E08E45] transition-colors"
                      >
                        Reset Layout
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {FURNITURE_CATALOG.map((item) => (
                        <button
                          key={item.kind}
                          type="button"
                          onClick={() => handleAddFurniture(item.kind, item.defaultColor)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#171A21] border border-white/[0.07] text-[11px] text-[#D1D5DB] hover:border-[#E08E45]/60 hover:text-white transition-colors"
                        >
                          <Plus className="w-3 h-3 text-[#E08E45]" />
                          <span>{item.label}</span>
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                      {furniture.map((it) => (
                        <div
                          key={it.id}
                          className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-[#0B0C0E] border border-white/[0.08] text-[11px] shrink-0"
                        >
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: it.color }}
                          />
                          <span className="text-[#D1D5DB] capitalize">{it.kind}</span>
                          <button
                            type="button"
                            onClick={() => handleNudgeFurniture(it.id, -0.4, 0)}
                            className="text-[#6B7280] hover:text-white px-0.5"
                            title="Move left"
                          >
                            ←
                          </button>
                          <button
                            type="button"
                            onClick={() => handleNudgeFurniture(it.id, 0.4, 0)}
                            className="text-[#6B7280] hover:text-white px-0.5"
                            title="Move right"
                          >
                            →
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRotateFurniture(it.id)}
                            className="text-[#6B7280] hover:text-[#E08E45]"
                            title="Rotate 45°"
                          >
                            <RotateCw className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveFurniture(it.id)}
                            className="text-[#6B7280] hover:text-red-400"
                            title="Remove item"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Compact Played · Now Playing · Up Next Strip */}
            {dockMode === 'visuals' && (
              <div className="grid grid-cols-3 gap-4 pt-2.5 border-t border-white/[0.07] text-xs">
                <div className="min-w-0">
                  <div className="text-[#6B7280] mb-1">Played</div>
                  {pastSlice.length === 0 ? (
                    <div className="text-[#4B5563]">No recent tracks</div>
                  ) : (
                    <div className="space-y-0.5">
                      {pastSlice.map((t) => (
                        <button
                          key={`past-${t.id}`}
                          type="button"
                          onClick={() => onPlayTrack(t)}
                          className="block w-full text-left truncate text-[#9CA3AF] hover:text-[#F3F4F6] transition-colors"
                        >
                          {t.title} — {t.artist}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="min-w-0 border-x border-white/[0.06] px-4">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-[#E08E45] font-medium">Now Playing</span>
                    {queue.current && (
                      <button
                        type="button"
                        onClick={(e) =>
                          onOpenAddToMenu(queue.current!, e.currentTarget.getBoundingClientRect())
                        }
                        className="inline-flex items-center gap-1 text-[#9CA3AF] hover:text-[#F3F4F6] transition-colors"
                        title="Add to…"
                      >
                        <MoreHorizontal className="w-3.5 h-3.5" />
                        <span>Add to</span>
                      </button>
                    )}
                  </div>
                  {queue.current ? (
                    <>
                      <div className="text-sm font-medium text-[#F3F4F6] truncate">
                        {queue.current.title}
                      </div>
                      <div className="text-[#9CA3AF] truncate mt-0.5">
                        {queue.current.artist}
                        <span className="mx-1.5 text-[#6B7280]">·</span>
                        {queue.current.sourceName}
                      </div>
                    </>
                  ) : (
                    <div className="text-[#6B7280]">Select a track from Library to start</div>
                  )}
                </div>

                <div className="min-w-0">
                  <div className="text-[#6B7280] mb-1">Up Next</div>
                  {nextSlice.length === 0 ? (
                    <div className="text-[#4B5563]">End of queue</div>
                  ) : (
                    <div className="space-y-0.5">
                      {nextSlice.map((t) => (
                        <button
                          key={`next-${t.id}`}
                          type="button"
                          onClick={() => onPlayTrack(t)}
                          className="block w-full text-left truncate text-[#9CA3AF] hover:text-[#F3F4F6] transition-colors"
                        >
                          {t.title} — {t.artist}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
