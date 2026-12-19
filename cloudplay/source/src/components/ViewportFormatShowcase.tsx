import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Laptop,
  LayoutGrid,
  Maximize2,
  Monitor,
  RefreshCw,
  RotateCw,
  Smartphone,
  Tablet,
  X,
} from 'lucide-react';

export type ViewportFormatId = 'auto' | 'desktop' | 'laptop' | 'tablet' | 'mobile' | 'all';

export interface ViewportDeviceSpec {
  id: Exclude<ViewportFormatId, 'auto' | 'all'>;
  label: string;
  subtitle: string;
  width: number;
  height: number;
  rotatable: boolean;
}

export const VIEWPORT_DEVICES: ViewportDeviceSpec[] = [
  {
    id: 'desktop',
    label: 'Desktop',
    subtitle: 'Full 3-Column Studio',
    width: 1440,
    height: 900,
    rotatable: false,
  },
  {
    id: 'laptop',
    label: 'Laptop',
    subtitle: 'Compact 2-Column Workspace',
    width: 1280,
    height: 800,
    rotatable: false,
  },
  {
    id: 'tablet',
    label: 'Tablet',
    subtitle: 'Touch Stage + Drawer & Bottom Deck',
    width: 768,
    height: 1024,
    rotatable: true,
  },
  {
    id: 'mobile',
    label: 'Mobile',
    subtitle: 'Phone Mini-Player + Thumb Nav',
    width: 390,
    height: 844,
    rotatable: true,
  },
];

export function isInsideViewportPreview(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return new URLSearchParams(window.location.search).get('fazerViewportPreview') === '1';
  } catch {
    return false;
  }
}

function buildPreviewUrl(formatId: string, reloadNonce: number): string {
  if (typeof window === 'undefined') return '/?fazerViewportPreview=1';
  try {
    const u = new URL(window.location.href);
    u.searchParams.set('fazerViewportPreview', '1');
    u.searchParams.set('fazerFormat', formatId);
    if (reloadNonce > 0) {
      u.searchParams.set('r', String(reloadNonce));
    } else {
      u.searchParams.delete('r');
    }
    return u.toString();
  } catch {
    return `/?fazerViewportPreview=1&fazerFormat=${encodeURIComponent(formatId)}`;
  }
}

function DeviceIcon({ id, className }: { id: ViewportFormatId; className?: string }) {
  switch (id) {
    case 'desktop':
      return <Monitor className={className} />;
    case 'laptop':
      return <Laptop className={className} />;
    case 'tablet':
      return <Tablet className={className} />;
    case 'mobile':
      return <Smartphone className={className} />;
    case 'all':
      return <LayoutGrid className={className} />;
    default:
      return <Maximize2 className={className} />;
  }
}

interface ScaledIframeFrameProps {
  spec: ViewportDeviceSpec;
  landscape?: boolean;
  reloadNonce: number;
  compactCard?: boolean;
  onFocusFormat?: () => void;
}

function ScaledIframeFrame({
  spec,
  landscape = false,
  reloadNonce,
  compactCard = false,
  onFocusFormat,
}: ScaledIframeFrameProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [box, setBox] = useState<{ w: number; h: number }>({ w: 800, h: 600 });

  const targetW = landscape && spec.rotatable ? spec.height : spec.width;
  const targetH = landscape && spec.rotatable ? spec.width : spec.height;

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setBox({ w: rect.width, h: rect.height });
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pad = compactCard ? 12 : 24;
  const availW = Math.max(120, box.w - pad * 2);
  const availH = Math.max(120, box.h - pad * 2);
  const scale = Math.min(1, availW / targetW, availH / targetH);
  const scaledW = Math.round(targetW * scale);
  const scaledH = Math.round(targetH * scale);
  const src = useMemo(() => buildPreviewUrl(spec.id, reloadNonce), [spec.id, reloadNonce]);

  const frameBorderRadius =
    spec.id === 'mobile'
      ? 'rounded-[26px]'
      : spec.id === 'tablet'
        ? 'rounded-[20px]'
        : 'rounded-xl';

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {compactCard && (
        <div className="px-3 py-2 border-b border-white/[0.08] bg-[#10131A] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <DeviceIcon id={spec.id} className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
            <span className="text-xs font-display font-semibold text-[#F3F4F6] truncate">
              {spec.label}
            </span>
            <span className="text-[11px] font-mono tabular-nums text-[#9CA3AF] shrink-0">
              {targetW}×{targetH}
            </span>
            <span className="hidden sm:inline text-[10px] text-[#6B7280] truncate">
              · {spec.subtitle}
            </span>
          </div>
          {onFocusFormat && (
            <button
              type="button"
              onClick={onFocusFormat}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium bg-[#181C26] border border-white/10 text-[#D1D5DB] hover:text-white hover:border-[#E08E45]/50 transition-colors shrink-0"
              title={`Inspect ${spec.label} full-size`}
            >
              <Maximize2 className="w-3 h-3 text-[#E08E45]" />
              <span>Focus</span>
            </button>
          )}
        </div>
      )}

      <div
        ref={hostRef}
        className="flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_top,rgba(224,142,69,0.07),transparent_55%),#07090D]"
      >
        <div
          className="relative shrink-0 flex items-center justify-center"
          style={{ width: scaledW, height: scaledH }}
        >
          <div
            className={`relative overflow-hidden border border-white/15 bg-[#0B0C0E] shadow-[0_24px_70px_rgba(0,0,0,0.85)] ring-1 ring-white/[0.06] ${frameBorderRadius}`}
            style={{ width: scaledW, height: scaledH }}
          >
            <iframe
              key={`${spec.id}-${reloadNonce}`}
              src={src}
              title={`${spec.label} (${targetW}x${targetH}) Preview`}
              style={{
                width: targetW,
                height: targetH,
                transform: `scale(${scale})`,
                transformOrigin: 'top left',
              }}
              className="border-0 block bg-[#0B0C0E]"
            />
          </div>

          {!compactCard && (
            <div className="absolute -bottom-6 left-1/2 -translate-x-1/2 text-[11px] font-mono tabular-nums text-[#9CA3AF] whitespace-nowrap">
              {spec.label} · {targetW} × {targetH}px · {Math.round(scale * 100)}% scale
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface ViewportFormatShowcaseProps {
  brandName: string;
  activeFormat: ViewportFormatId;
  onSelectFormat: (format: ViewportFormatId) => void;
}

export function ViewportFormatShowcase({
  brandName,
  activeFormat,
  onSelectFormat,
}: ViewportFormatShowcaseProps) {
  const [landscape, setLandscape] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    if (activeFormat === 'auto') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onSelectFormat('auto');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeFormat, onSelectFormat]);

  if (activeFormat === 'auto') return null;

  const activeSpec = VIEWPORT_DEVICES.find((d) => d.id === activeFormat) ?? null;

  return (
    <div
      className="fixed inset-0 z-[240] bg-[#07090D] text-[#F3F4F6] flex flex-col overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Responsive Device Format Viewer"
    >
      {/* Top Studio Format Switcher Bar */}
      <div className="px-3 sm:px-5 py-2.5 border-b border-white/[0.08] bg-[#0E1118] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-sm font-display font-bold tracking-tight text-[#F3F4F6] whitespace-nowrap">
            {brandName}
          </span>
          <span className="text-[11px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-[#E08E45]/15 border border-[#E08E45]/40 text-[#E08E45] whitespace-nowrap">
            Format Viewer
          </span>
        </div>

        {/* Device Format Switcher Buttons */}
        <div
          className="flex items-center gap-1 bg-[#141822] p-1 rounded-lg border border-white/[0.08] overflow-x-auto max-w-full"
          role="tablist"
          aria-label="Select viewing format"
        >
          {VIEWPORT_DEVICES.map((device) => {
            const selected = activeFormat === device.id;
            return (
              <button
                key={device.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => {
                  setLandscape(false);
                  onSelectFormat(device.id);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  selected
                    ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                    : 'text-[#D1D5DB] hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                <DeviceIcon id={device.id} className="w-3.5 h-3.5" />
                <span>{device.label}</span>
                <span
                  className={`hidden md:inline font-mono text-[10px] tabular-nums ${
                    selected ? 'text-[#0B0C0E]/75' : 'text-[#6B7280]'
                  }`}
                >
                  {device.width}×{device.height}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            role="tab"
            aria-selected={activeFormat === 'all'}
            onClick={() => onSelectFormat('all')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeFormat === 'all'
                ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                : 'text-[#D1D5DB] hover:text-white hover:bg-white/[0.06]'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>All 4</span>
          </button>
        </div>

        {/* Utility Actions: Rotate (for Tablet/Mobile) + Reload + Exit to Live Auto */}
        <div className="flex items-center gap-1.5 shrink-0">
          {activeSpec?.rotatable && (
            <button
              type="button"
              onClick={() => setLandscape((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                landscape
                  ? 'bg-[#E08E45]/18 border-[#E08E45]/60 text-[#F5CFA0]'
                  : 'bg-[#171A21] border-white/10 text-[#D1D5DB] hover:text-white'
              }`}
              title="Rotate between Portrait and Landscape orientation"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{landscape ? 'Landscape' : 'Portrait'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="inline-flex items-center justify-center p-1.5 rounded-lg bg-[#171A21] border border-white/10 text-[#9CA3AF] hover:text-white transition-colors"
            title="Reload preview frame"
            aria-label="Reload preview frame"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onSelectFormat('auto')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#1B202C] border border-white/15 text-[#F3F4F6] hover:bg-[#252C3B] transition-colors whitespace-nowrap"
          >
            <X className="w-3.5 h-3.5" />
            <span>Exit Viewer</span>
          </button>
        </div>
      </div>

      {/* Live Preview Stage */}
      {activeFormat === 'all' ? (
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 gap-3 p-3 overflow-y-auto md:overflow-hidden">
          {VIEWPORT_DEVICES.map((device) => (
            <div
              key={device.id}
              className="min-h-[300px] md:min-h-0 rounded-xl border border-white/[0.08] bg-[#0B0D13] flex flex-col overflow-hidden"
            >
              <ScaledIframeFrame
                spec={device}
                reloadNonce={reloadNonce}
                compactCard
                onFocusFormat={() => {
                  setLandscape(false);
                  onSelectFormat(device.id);
                }}
              />
            </div>
          ))}
        </div>
      ) : activeSpec ? (
        <div className="flex-1 min-h-0 flex flex-col pb-4">
          <ScaledIframeFrame
            spec={activeSpec}
            landscape={landscape}
            reloadNonce={reloadNonce}
          />
        </div>
      ) : null}
    </div>
  );
}
