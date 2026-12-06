import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, MoreHorizontal } from 'lucide-react';
import { IAudioEngine } from '../audio/types';
import { QueueSnapshot } from '../queue/queue';
import { Track } from '../sources/types';
import { detectSoftwareWebGL } from '../visualizers/plugins3d';
import { createVisualizerById, VISUALIZER_PLUGINS } from '../visualizers/registry';
import { AudioFrameProcessor, VisualizerPlugin, VisualizerQuality } from '../visualizers/types';

interface VisualizerStageProps {
  audio: IAudioEngine;
  queue: QueueSnapshot;
  visualizerId: string;
  quality: VisualizerQuality;
  onSelectVisualizer: (id: string) => void;
  onSelectQuality: (q: VisualizerQuality) => void;
  onPlayTrack: (track: Track) => void;
  onOpenAddToMenu: (track: Track, rect: DOMRect) => void;
}

export function VisualizerStage({
  audio,
  queue,
  visualizerId,
  quality,
  onSelectVisualizer,
  onSelectQuality,
  onPlayTrack,
  onOpenAddToMenu,
}: VisualizerStageProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [dockOpen, setDockOpen] = useState(true);
  const audioRef = useRef(audio);
  audioRef.current = audio;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const plugin: VisualizerPlugin = createVisualizerById(visualizerId);
    const processor = new AudioFrameProcessor();
    const isSoftGl = plugin.kind === '3d' && detectSoftwareWebGL();

    const rect = container.getBoundingClientRect();
    const initW = Math.max(1, Math.floor(rect.width));
    const initH = Math.max(1, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    plugin.mount({
      container,
      width: initW,
      height: initH,
      dpr,
      quality,
    });

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(1, Math.floor(entry.contentRect.width));
      const h = Math.max(1, Math.floor(entry.contentRect.height));
      plugin.resize(w, h, Math.min(window.devicePixelRatio || 1, 2));
    });
    resizeObserver.observe(container);

    let disposed = false;
    let rafId = 0;
    let timeoutId = 0;
    let lastTime = performance.now();

    // Pace software WebGL loops with fenceSync + 80ms pause so CPU never starves UI
    const scheduleNext = () => {
      if (disposed || document.hidden) return;
      if (isSoftGl) {
        const renderer = (plugin as unknown as { getRenderer?: () => { getContext: () => WebGL2RenderingContext } | null }).getRenderer?.();
        const gl = renderer?.getContext();
        if (gl && typeof gl.fenceSync === 'function') {
          const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl.flush();
          const poll = () => {
            if (disposed) {
              if (sync) gl.deleteSync(sync);
              return;
            }
            const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
            if (status === gl.UNSIGNALED) {
              timeoutId = window.setTimeout(poll, 8);
            } else {
              if (sync) gl.deleteSync(sync);
              timeoutId = window.setTimeout(tick, 80);
            }
          };
          timeoutId = window.setTimeout(poll, 8);
          return;
        }
        timeoutId = window.setTimeout(tick, 90);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    const tick = () => {
      if (disposed || document.hidden) return;
      const now = performance.now();
      const delta = (now - lastTime) / 1000;
      lastTime = now;

      const sample = audioRef.current.getAnalysis(processor.freq, processor.wave);
      const frame = processor.process(sample, delta);
      plugin.update(frame);
      scheduleNext();
    };

    const onVisibility = () => {
      if (document.hidden) {
        cancelAnimationFrame(rafId);
        window.clearTimeout(timeoutId);
      } else {
        lastTime = performance.now();
        scheduleNext();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    // Kick off first frame immediately
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.clearTimeout(timeoutId);
      document.removeEventListener('visibilitychange', onVisibility);
      resizeObserver.disconnect();
      plugin.dispose();
    };
  }, [visualizerId, quality]);

  const activeMeta = VISUALIZER_PLUGINS.find((v) => v.id === visualizerId) ?? VISUALIZER_PLUGINS[0];
  const pastSlice = queue.past.slice(-2).reverse();
  const nextSlice = queue.upNext.slice(0, 2);

  return (
    <div className="relative flex-1 min-h-0 w-full bg-[#0B0C0E] overflow-hidden select-none">
      {/* Isolated dedicated WebGL / 2D canvas container — zero sibling React children */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Minimal top-left title cue (solid dark backing, zero backdrop-filter over WebGL) */}
      <div className="pointer-events-none absolute top-5 left-6 z-10">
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
            Drag to orbit · Scroll to zoom · Double-click to reset view
          </div>
        )}
      </div>

      {/* Unified Collapsible Bottom Dock — unobstructed center viewport */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 w-[min(980px,calc(100%-32px))] flex flex-col items-center">
        <button
          type="button"
          onClick={() => setDockOpen((v) => !v)}
          className="mb-1.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-[#131519] border border-white/10 text-xs text-[#9CA3AF] hover:text-[#F3F4F6] transition-colors whitespace-nowrap"
        >
          {dockOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          <span>{dockOpen ? 'Hide Controls' : 'Show Controls'}</span>
        </button>

        {dockOpen && (
          <div className="w-full rounded-xl bg-[#111318]/95 border border-white/10 px-4 py-3.5 shadow-2xl">
            {/* Row 1: Visualizer Plugin & Quality Selector */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-white/[0.07]">
              <div className="flex flex-wrap items-center gap-1 bg-[#0B0C0E] p-1 rounded-lg border border-white/[0.06]">
                {VISUALIZER_PLUGINS.map((viz) => (
                  <button
                    key={viz.id}
                    type="button"
                    onClick={() => onSelectVisualizer(viz.id)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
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
                <span className="text-xs text-[#6B7280]">Quality</span>
                <div className="flex items-center gap-1 bg-[#0B0C0E] p-1 rounded-lg border border-white/[0.06]">
                  {(['low', 'med', 'high'] as VisualizerQuality[]).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => onSelectQuality(q)}
                      className={`px-2.5 py-1 text-xs font-medium rounded transition-colors capitalize whitespace-nowrap ${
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

            {/* Row 2: Played · Now Playing · Up Next strip */}
            <div className="grid grid-cols-3 gap-4 pt-3 text-xs">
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
                      onClick={(e) => onOpenAddToMenu(queue.current!, e.currentTarget.getBoundingClientRect())}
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
          </div>
        )}
      </div>
    </div>
  );
}
