import { ChameleonLayer } from '../social/types';

interface TauriInternals {
  invoke?: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
}

export function isRunningInTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/**
 * Opens an external http(s) URL in the user's default system browser when
 * running inside the Tauri Windows/macOS/Linux desktop app, or via a safe
 * anchor click in standard web browsers (never blocked by WebView2 popups).
 */
export async function openExternalUrl(url: string): Promise<boolean> {
  if (!/^https?:\/\//i.test(url)) return false;
  if (typeof window === 'undefined') return false;

  const internals = (window as Window & { __TAURI_INTERNALS__?: TauriInternals }).__TAURI_INTERNALS__;
  if (internals && typeof internals.invoke === 'function') {
    try {
      await internals.invoke('open_external_url', { url });
      return true;
    } catch {
      // Fall through to anchor fallback below if running an older desktop binary
    }
  }

  try {
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return true;
  } catch {
    return false;
  }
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

/**
 * Closes the native Tauri desktop application cleanly (including in frameless
 * Chameleon mode). Outside Tauri, attempts window.close() and returns false if
 * the browser tab remains open so the UI can show a closed/reopen state.
 */
export async function closeNativeAppWindow(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const internals = (window as Window & { __TAURI_INTERNALS__?: TauriInternals }).__TAURI_INTERNALS__;
  if (internals && typeof internals.invoke === 'function') {
    try {
      await internals.invoke('close_app_window');
      return true;
    } catch {
      // Fallback for older binaries without close_app_window
    }
    try {
      await internals.invoke('plugin:window|close', { label: 'main' });
      return true;
    } catch {
      // Fall through to destroy
    }
    try {
      await internals.invoke('plugin:window|destroy', { label: 'main' });
      return true;
    } catch {
      return false;
    }
  }

  try {
    window.close();
  } catch {
    // Standard browser tabs opened by the user cannot self-close via script
  }
  return false;
}

export type StreamAppCategory = 'faze' | 'browser' | 'game' | 'app';

export interface SystemWindowEntry {
  id: string;
  title: string;
  appName: string;
  category: StreamAppCategory;
  executablePath?: string;
  pid?: number;
  isOpen?: boolean;
  fazeTab?: 'library' | 'visualizer' | 'jams' | 'sources' | 'images';
  launchUrl?: string;
}

/**
 * Lists currently open desktop application windows & browser windows when running
 * inside the Tauri desktop app. Returns an empty array in standard web browsers.
 */
export async function listNativeSystemWindows(): Promise<SystemWindowEntry[]> {
  if (typeof window === 'undefined') return [];
  const internals = (window as Window & { __TAURI_INTERNALS__?: TauriInternals }).__TAURI_INTERNALS__;
  if (!internals || typeof internals.invoke !== 'function') return [];
  try {
    const raw = await internals.invoke('list_system_windows');
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item, idx) => {
        const cat = String(item.category || 'app');
        const category: StreamAppCategory =
          cat === 'faze' || cat === 'browser' || cat === 'game' ? cat : 'app';
        return {
          id: String(item.id || `native-win-${idx}`),
          title: String(item.title || item.appName || 'Window'),
          appName: String(item.appName || item.title || 'Application'),
          category,
          executablePath: typeof item.executablePath === 'string' ? item.executablePath : undefined,
          pid: typeof item.pid === 'number' ? item.pid : undefined,
          isOpen: item.isOpen !== false,
        };
      });
  } catch {
    return [];
  }
}

/**
 * Scans installed apps / games or opens a native file picker in Tauri desktop
 * so the user can browse more applications on their system.
 */
export async function browseNativeSystemApps(): Promise<SystemWindowEntry[]> {
  if (typeof window === 'undefined') return [];
  const internals = (window as Window & { __TAURI_INTERNALS__?: TauriInternals }).__TAURI_INTERNALS__;
  if (!internals || typeof internals.invoke !== 'function') return [];
  try {
    const raw = await internals.invoke('browse_system_apps');
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item, idx) => {
        const cat = String(item.category || 'app');
        const category: StreamAppCategory =
          cat === 'faze' || cat === 'browser' || cat === 'game' ? cat : 'app';
        return {
          id: String(item.id || `native-app-${idx}`),
          title: String(item.title || item.appName || 'App'),
          appName: String(item.appName || item.title || 'App'),
          category,
          executablePath: typeof item.executablePath === 'string' ? item.executablePath : undefined,
          isOpen: Boolean(item.isOpen),
        };
      });
  } catch {
    return [];
  }
}

/**
 * Launches or brings an OS application / game / browser window to the foreground
 * when running inside Tauri desktop.
 */
export async function launchOrFocusNativeApp(target: {
  appName: string;
  executablePath?: string;
  pid?: number;
}): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const internals = (window as Window & { __TAURI_INTERNALS__?: TauriInternals }).__TAURI_INTERNALS__;
  if (!internals || typeof internals.invoke !== 'function') return false;
  try {
    await internals.invoke('launch_or_focus_app', {
      appName: target.appName,
      executablePath: target.executablePath ?? null,
      pid: typeof target.pid === 'number' ? target.pid : null,
    });
    return true;
  } catch {
    return false;
  }
}

export type WindowSnapEdge = 'none' | 'left' | 'right' | 'top' | 'bottom';

/**
 * Snaps the native Tauri window to a screen edge (or restores it) when running
 * inside the desktop build. Returns true if a native snap command succeeded.
 */
export async function snapNativeWindowEdge(edge: WindowSnapEdge): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const internals = (window as Window & { __TAURI_INTERNALS__?: TauriInternals }).__TAURI_INTERNALS__;
  if (!internals || typeof internals.invoke !== 'function') return false;
  try {
    await internals.invoke('snap_window_edge', { edge });
    return true;
  } catch {
    return false;
  }
}


