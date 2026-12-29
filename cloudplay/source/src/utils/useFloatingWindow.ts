import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';

export interface FloatingWindowRect {
  x: number;
  y: number;
  width: number;
  height: number;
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
  const w = Math.min(width, Math.max(320, window.innerWidth - 32));
  const h = Math.min(height, Math.max(240, window.innerHeight - 120));
  return {
    x: Math.max(16, Math.round(window.innerWidth - w - 28)),
    y: Math.max(56, Math.round((window.innerHeight - h) / 2 - 20)),
    width: w,
    height: h,
  };
}

/**
 * Provides smooth pointer-captured dragging & bottom-right resizing for a detached
 * floating video window, persisted across mode switches and viewport resizes.
 */
export function useFloatingWindow({
  storageKey,
  defaultWidth = 480,
  defaultHeight = 350,
  minWidth = 320,
  minHeight = 230,
  active,
  onGeometryChange,
}: UseFloatingWindowOptions) {
  const [rect, setRect] = useState<FloatingWindowRect>(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<FloatingWindowRect>;
        if (
          typeof parsed.x === 'number' &&
          typeof parsed.y === 'number' &&
          typeof parsed.width === 'number' &&
          typeof parsed.height === 'number'
        ) {
          return clampRect(
            { x: parsed.x, y: parsed.y, width: parsed.width, height: parsed.height },
            minWidth,
            minHeight
          );
        }
      }
    } catch {
      // ignore storage errors
    }
    return clampRect(getDefaultRect(defaultWidth, defaultHeight), minWidth, minHeight);
  });

  const rectRef = useRef(rect);
  rectRef.current = rect;
  const [dragging, setDragging] = useState(false);
  const [resizing, setResizing] = useState(false);

  const persistRect = useCallback(
    (next: FloatingWindowRect) => {
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // ignore
      }
    },
    [storageKey]
  );

  // Re-clamp cleanly when viewport resizes
  useEffect(() => {
    if (!active) return;
    const onResize = () => {
      setRect((prev) => clampRect(prev, minWidth, minHeight));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [active, minWidth, minHeight]);

  // Notify native Tauri glass hit-testing when detached geometry settles
  useEffect(() => {
    if (!active) return;
    onGeometryChange?.();
  }, [active, rect.x, rect.y, rect.width, rect.height, onGeometryChange]);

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
        persistRect(rectRef.current);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [active, minWidth, minHeight, persistRect]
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
        persistRect(rectRef.current);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [active, minWidth, minHeight, persistRect]
  );

  const resetPosition = useCallback(() => {
    const next = clampRect(getDefaultRect(defaultWidth, defaultHeight), minWidth, minHeight);
    rectRef.current = next;
    setRect(next);
    persistRect(next);
  }, [defaultWidth, defaultHeight, minWidth, minHeight, persistRect]);

  return {
    rect,
    dragging,
    resizing,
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
    // Document PiP is only permitted in top-level contexts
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
    // Clone stylesheets so Tailwind and dark theme render identically inside the OS window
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
