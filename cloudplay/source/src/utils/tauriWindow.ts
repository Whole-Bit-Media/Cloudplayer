import { ChameleonLayer } from '../social/types';

interface TauriInternals {
  invoke?: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
}

export function isRunningInTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/**
 * Applies real OS-level Chameleon transparent window behavior when running inside
 * the Tauri 2.0 desktop build:
 * - transparent frameless surface so desktop/other apps shine through
 * - layer = 'top' pins above other windows
 * - layer = 'bottom' pins behind other windows as a transparent desktop fixture
 * - clickThrough lets mouse events pass through when desired
 */
export async function applyNativeChameleonWindow(options: {
  enabled: boolean;
  layer: ChameleonLayer;
  clickThrough: boolean;
}): Promise<{ nativeApplied: boolean; error?: string }> {
  if (typeof window === 'undefined') return { nativeApplied: false };
  const internals = (window as Window & { __TAURI_INTERNALS__?: TauriInternals }).__TAURI_INTERNALS__;
  if (!internals || typeof internals.invoke !== 'function') {
    return { nativeApplied: false };
  }

  try {
    await internals.invoke('set_chameleon_window', {
      enabled: options.enabled,
      layer: options.layer,
      clickThrough: options.clickThrough,
    });
    return { nativeApplied: true };
  } catch (err) {
    return {
      nativeApplied: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function startNativeWindowDrag(): Promise<void> {
  if (typeof window === 'undefined') return;
  const internals = (window as Window & { __TAURI_INTERNALS__?: TauriInternals }).__TAURI_INTERNALS__;
  if (!internals || typeof internals.invoke !== 'function') return;
  try {
    await internals.invoke('plugin:window|start_dragging', { label: 'main' });
  } catch {
    // Ignore outside Tauri or if unsupported
  }
}
