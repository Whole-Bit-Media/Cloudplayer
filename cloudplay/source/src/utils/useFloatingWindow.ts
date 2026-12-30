import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';

export type FloatingCorner = 'tl' | 'tr' | 'bl' | 'br';

export interface FloatingWindowRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface PersistedFloatingState extends FloatingWindowRect {
  corner?: FloatingCorner | null;
}

interface UseFloatingWindowOptions {
  storageKey: string;
  defaultWidth?: number;
  defaultHeight?: number;
  minWidth?: number;
  minHeight?: number;
  active: boolean;
  onGeometryChange?: () => void;
}

const CORNER_MARGIN_X = 12;
const CORNER_MARGIN_TOP = 14;
const CORNER_MARGIN_BOTTOM = 14;
const CORNER_MARGIN_BOTTOM_LEFT = 42; // Keep clear of the persistent bottom-left Fade button
const CORNER_SNAP_THRESHOLD = 30;

function computeCornerCoords(
  corner: FloatingCorner,
  width: number,
  height: number
): { x: number; y: number } {
  if (typeof window === 'undefined') return { x: 16, y: 16 };
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  switch (corner) {
    case 'tl':
      return { x: CORNER_MARGIN_X, y: CORNER_MARGIN_TOP };
    case 'tr':
      return { x: Math.max(8, vw - width - CORNER_MARGIN_X), y: CORNER_MARGIN_TOP };
    case 'bl':
      return {
        x: CORNER_MARGIN_X,
        y: Math.max(8, vh - height - CORNER_MARGIN_BOTTOM_LEFT),
      };
    case 'br':
      return {
        x: Math.max(8, vw - width - CORNER_MARGIN_X),
        y: Math.max(8, vh - height - CORNER_MARGIN_BOTTOM),
      };
  }
}

function detectNearCorner(rect: FloatingWindowRect): FloatingCorner | null {
  if (typeof window === 'undefined') return null;
  const corners: FloatingCorner[] = ['tl', 'tr', 'bl', 'br'];
  for (const c of corners) {
    const target = computeCornerCoords(c, rect.width, rect.height);
    if (
      Math.abs(rect.x - target.x) <= CORNER_SNAP_THRESHOLD &&
      Math.abs(rect.y - target.y) <= CORNER_SNAP_THRESHOLD
    ) {
      return c;
    }
  }
  return null;
}

function clampRect(
  rect: FloatingWindowRect,
  minW: number,
  minH: number
): FloatingWindowRect {
  if (typeof window === 'undefined') return rect;
  const maxW = Math.max(minW, Math.floor(window.innerWidth - 20));
  const maxH = Math.max(minH, Math.floor(window.innerHeight - 20));
  const width = Math.max(minW, Math.min(maxW, Math.round(rect.width)));
  const height = Math.max(minH, Math.min(maxH, Math.round(rect.height)));
  const maxX = Math.max(8, window.innerWidth - width - 8);
  const maxY = Math.max(8, window.innerHeight - height - 8);
  const x = Math.max(8, Math.min(maxX, Math.round(rect.x)));
  const y = Math.max(8, Math.min(maxY, Math.round(rect.y)));
  return { x, y, width, height };
}

function getDefaultRect(width: number, height: number): FloatingWindowRect {
  if (typeof window === 'undefined') {
    return { x: 40, y: 80, width, height };
  }
  const w = Math.min(width, Math.max(300, window.innerWidth - 28));
  const h = Math.min(height, Math.max(220, window.innerHeight - 100));
  const pos = computeCornerCoords('tr', w, h);
  return {
    x: pos.x,
    y: pos.y,
    width: w,
    height: h,
  };
}

/**
 * Shared mobile viewport breakpoint (< 768px) used for Mobile Split-View detached video.
 */
export function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const update = () => setIsMobile(mq.matches);
    update();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', update);
      return () => mq.removeEventListener('change', update);
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  return isMobile;
}

/**
 * Provides smooth pointer-captured dragging, bottom-right resizing, and 4-corner
 * mounting/magnetic snapping for a detached floating video window, persisted across
 * UI mode switches (including Chameleon & Pass-Through) and viewport resizes.
 */
export function useFloatingWindow({
  storageKey,
  defaultWidth = 480,
  defaultHeight = 350,
  minWidth = 300,
  minHeight = 220,
  active,
  onGeometryChange,
}: UseFloatingWindowOptions) {
  const [initialState] = useState<{ rect: FloatingWindowRect; corner: FloatingCorner | null }>(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedFloatingState>;
        if (
          typeof parsed.x === 'number' &&
          typeof parsed.y === 'number' &&
          typeof parsed.width === 'number' &&
          typeof parsed.height === 'number'
        ) {
          const corner =
            parsed.corner === 'tl' ||
            parsed.corner === 'tr' ||
            parsed.corner === 'bl' ||
            parsed.corner === 'br'
              ? parsed.corner
              : null;
          let base = clampRect(
            { x: parsed.x, y: parsed.y, width: parsed.width, height: parsed.height },
            minWidth,
            minHeight
          );
          if (corner) {
            const pos = computeCornerCoords(corner, base.width, base.height);
            base = clampRect({ ...base, x: pos.x, y: pos.y }, minWidth, minHeight);
          }
          return { rect: base, corner };
        }
      }
    } catch {
      // ignore storage errors
    }
    return {
      rect: clampRect(getDefaultRect(defaultWidth, defaultHeight), minWidth, minHeight),
      corner: 'tr',
    };
  });

  const [rect, setRect] = useState<FloatingWindowRect>(initialState.rect);
  const [mountedCorner, setMountedCorner] = useState<FloatingCorner | null>(initialState.corner);

  const rectRef = useRef(rect);
  rectRef.current = rect;
  const cornerRef = useRef<FloatingCorner | null>(mountedCorner);
  cornerRef.current = mountedCorner;
  const [dragging, setDragging] = useState(false);
  const [resizing, setResizing] = useState(false);

  const persistState = useCallback(
    (nextRect: FloatingWindowRect, nextCorner: FloatingCorner | null) => {
      try {
        const payload: PersistedFloatingState = { ...nextRect, corner: nextCorner };
        window.localStorage.setItem(storageKey, JSON.stringify(payload));
      } catch {
        // ignore
      }
    },
    [storageKey]
  );

  // Re-clamp cleanly when viewport resizes (and preserve mounted corner)
  useEffect(() => {
    if (!active) return;
    const onResize = () => {
      setRect((prev) => {
        const clamped = clampRect(prev, minWidth, minHeight);
        if (cornerRef.current) {
          const pos = computeCornerCoords(cornerRef.current, clamped.width, clamped.height);
          return clampRect({ ...clamped, x: pos.x, y: pos.y }, minWidth, minHeight);
        }
        return clamped;
      });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [active, minWidth, minHeight]);

  // Notify native Tauri glass hit-testing when detached geometry settles
  useEffect(() => {
    if (!active) return;
    onGeometryChange?.();
  }, [active, rect.x, rect.y, rect.width, rect.height, onGeometryChange]);

  const mountToCorner = useCallback(
    (corner: FloatingCorner) => {
      const cur = clampRect(rectRef.current, minWidth, minHeight);
      const pos = computeCornerCoords(corner, cur.width, cur.height);
      const next = clampRect({ ...cur, x: pos.x, y: pos.y }, minWidth, minHeight);
      rectRef.current = next;
      cornerRef.current = corner;
      setRect(next);
      setMountedCorner(corner);
      persistState(next, corner);
    },
    [minWidth, minHeight, persistState]
  );

  const onDragStart = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (!active || e.button !== 0) return;
      if ((e.target as HTMLElement | null)?.closest('button, input, select, a')) return;
      e.preventDefault();
      e.stopPropagation();

      const startX = e.clientX;
      const startY = e.clientY;
      const origin = rectRef.current;
      setDragging(true);

      const onMove = (ev: PointerEvent) => {
        const next = clampRect(
          {
            ...origin,
            x: origin.x + (ev.clientX - startX),
            y: origin.y + (ev.clientY - startY),
          },
          minWidth,
          minHeight
        );
        rectRef.current = next;
        setRect(next);
      };

      const onUp = () => {
        setDragging(false);
        const snappedCorner = detectNearCorner(rectRef.current);
        let finalRect = rectRef.current;
        if (snappedCorner) {
          const pos = computeCornerCoords(snappedCorner, finalRect.width, finalRect.height);
          finalRect = clampRect({ ...finalRect, x: pos.x, y: pos.y }, minWidth, minHeight);
          rectRef.current = finalRect;
          setRect(finalRect);
        }
        cornerRef.current = snappedCorner;
        setMountedCorner(snappedCorner);
        persistState(finalRect, snappedCorner);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [active, minWidth, minHeight, persistState]
  );

  const onResizeStart = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (!active || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();

      const startX = e.clientX;
      const startY = e.clientY;
      const origin = rectRef.current;
      setResizing(true);

      const onMove = (ev: PointerEvent) => {
        const next = clampRect(
          {
            ...origin,
            width: origin.width + (ev.clientX - startX),
            height: origin.height + (ev.clientY - startY),
          },
          minWidth,
          minHeight
        );
        rectRef.current = next;
        setRect(next);
      };

      const onUp = () => {
        setResizing(false);
        const snappedCorner = detectNearCorner(rectRef.current);
        cornerRef.current = snappedCorner;
        setMountedCorner(snappedCorner);
        persistState(rectRef.current, snappedCorner);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [active, minWidth, minHeight, persistState]
  );

  const resetPosition = useCallback(() => {
    const next = clampRect(getDefaultRect(defaultWidth, defaultHeight), minWidth, minHeight);
    rectRef.current = next;
    cornerRef.current = 'tr';
    setRect(next);
    setMountedCorner('tr');
    persistState(next, 'tr');
  }, [defaultWidth, defaultHeight, minWidth, minHeight, persistState]);

  return {
    rect,
    mountedCorner,
    dragging,
    resizing,
    mountToCorner,
    onDragStart,
    onResizeStart,
    resetPosition,
  };
}

/**
 * Checks whether the browser supports the W3C Document Picture-in-Picture API
 * in the current browsing context (top-level Chromium desktop; gracefully false in cross-origin iframes).
 */
export function supportsDocumentPip(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const docPip = (
      window as unknown as {
        documentPictureInPicture?: {
          requestWindow?: (opts?: { width?: number; height?: number }) => Promise<Window>;
        };
      }
    ).documentPictureInPicture;
    if (!docPip || typeof docPip.requestWindow !== 'function') return false;
    return window.self === window.top;
  } catch {
    return false;
  }
}

/**
 * Opens an independent OS-level Document Picture-in-Picture window with all active
 * page stylesheets copied so React portals render with identical styling & controls.
 */
export async function openDocumentPipWindow(width: number, height: number): Promise<Window | null> {
  if (!supportsDocumentPip()) return null;
  try {
    const docPip = (
      window as unknown as {
        documentPictureInPicture: {
          requestWindow: (opts?: { width?: number; height?: number }) => Promise<Window>;
        };
      }
    ).documentPictureInPicture;
    const pipWin = await docPip.requestWindow({
      width: Math.max(340, Math.round(width)),
      height: Math.max(250, Math.round(height)),
    });
    for (const sheet of Array.from(document.styleSheets)) {
      try {
        if (sheet.href) {
          const link = pipWin.document.createElement('link');
          link.rel = 'stylesheet';
          link.href = sheet.href;
          pipWin.document.head.appendChild(link);
        } else if (sheet.cssRules) {
          const style = pipWin.document.createElement('style');
          style.textContent = Array.from(sheet.cssRules)
            .map((r) => r.cssText)
            .join('\n');
          pipWin.document.head.appendChild(style);
        }
      } catch {
        // Ignore cross-origin stylesheet rule access errors
      }
    }
    pipWin.document.documentElement.className = 'dark';
    pipWin.document.body.style.margin = '0';
    pipWin.document.body.style.background = '#0B0C0E';
    pipWin.document.body.style.color = '#F3F4F6';
    pipWin.document.body.style.overflow = 'hidden';
    pipWin.document.body.style.height = '100vh';
    pipWin.document.body.style.width = '100vw';
    return pipWin;
  } catch {
    return null;
  }
}
