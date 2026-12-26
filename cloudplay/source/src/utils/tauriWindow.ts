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

export type DesktopPlatform = 'mac' | 'windows' | 'linux';

export function detectDesktopPlatform(): DesktopPlatform {
  if (typeof navigator === 'undefined') return 'windows';
  const navWithUaData = navigator as Navigator & {
    userAgentData?: { platform?: string };
  };
  const rawPlatform = (
    navWithUaData.userAgentData?.platform ||
    navigator.platform ||
    navigator.userAgent ||
    ''
  ).toLowerCase();
  if (/mac|darwin|iphone|ipad|ipod/.test(rawPlatform)) return 'mac';
  if (/win/.test(rawPlatform)) return 'windows';
  return 'linux';
}

export function getFileManagerInfo(): {
  platform: DesktopPlatform;
  actionLabel: string;
  shortName: string;
  folderActionLabel: string;
} {
  const platform = detectDesktopPlatform();
  if (platform === 'mac') {
    return {
      platform,
      actionLabel: 'Reveal in Finder',
      shortName: 'Finder',
      folderActionLabel: 'Open Folder in Finder',
    };
  }
  if (platform === 'linux') {
    return {
      platform,
      actionLabel: 'Show in Files',
      shortName: 'Files',
      folderActionLabel: 'Open Folder in Files',
    };
  }
  return {
    platform: 'windows',
    actionLabel: 'Show in Explorer',
    shortName: 'Explorer',
    folderActionLabel: 'Open Folder in Explorer',
  };
}

/**
 * Reveals a local file or folder in Windows File Explorer, macOS Finder, or
 * Linux Files when running inside the native Tauri desktop app.
 */
export async function revealLocalPathInFileManager(
  targetPath: string
): Promise<{ revealed: boolean; unsupportedRuntime?: boolean; error?: string }> {
  const cleaned = targetPath.trim();
  if (!cleaned) {
    return { revealed: false, error: 'No filesystem path is available for this item.' };
  }
  if (/[\0\r\n]/.test(cleaned)) {
    return { revealed: false, error: 'Invalid filesystem path.' };
  }
  if (typeof window === 'undefined') {
    return { revealed: false, unsupportedRuntime: true };
  }
  const internals = (window as Window & { __TAURI_INTERNALS__?: TauriInternals })
    .__TAURI_INTERNALS__;
  if (!internals || typeof internals.invoke !== 'function') {
    return { revealed: false, unsupportedRuntime: true };
  }
  try {
    await internals.invoke('reveal_in_file_manager', { path: cleaned });
    return { revealed: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { revealed: false, error: message };
  }
}

/**
 * Safely opens a mailto: draft in the user's default mail client without
 * relying on window.open or shell interpolation.
 */
export async function openMailtoUrl(mailtoUrl: string): Promise<boolean> {
  if (!/^mailto:/i.test(mailtoUrl) || /[\0\r\n]/.test(mailtoUrl)) return false;
  if (typeof window === 'undefined') return false;

  const internals = (window as Window & { __TAURI_INTERNALS__?: TauriInternals })
    .__TAURI_INTERNALS__;
  if (internals && typeof internals.invoke === 'function') {
    try {
      await internals.invoke('open_external_url', { url: mailtoUrl });
      return true;
    } catch {
      // Fall back to safe anchor click if running an older desktop binary
    }
  }

  try {
    const a = document.createElement('a');
    a.href = mailtoUrl;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return true;
  } catch {
    return false;
  }
}

/**
 * Returns the dedicated OS artwork cache directory (<AppLocalData>/CloudPlay/ArtworkCache)
 * when running inside the Tauri desktop app, creating it automatically if needed.
 */
export async function getNativeCloudPlayArtworkDir(): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  const internals = (window as Window & { __TAURI_INTERNALS__?: TauriInternals })
    .__TAURI_INTERNALS__;
  if (!internals || typeof internals.invoke !== 'function') return null;
  try {
    const res = await internals.invoke('get_cloudplay_artwork_dir');
    return typeof res === 'string' && res.trim() ? res.trim() : null;
  } catch {
    return null;
  }
}

/**
 * Writes a compressed JPEG thumbnail into <AppLocalData>/CloudPlay/ArtworkCache/<key>.jpg
 * on the Tauri desktop runtime without prompting the user.
 */
export async function saveNativeCloudPlayArtwork(
  key: string,
  base64Jpeg: string
): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  const internals = (window as Window & { __TAURI_INTERNALS__?: TauriInternals })
    .__TAURI_INTERNALS__;
  if (!internals || typeof internals.invoke !== 'function') return null;
  try {
    const res = await internals.invoke('save_cloudplay_artwork', {
      key,
      base64Jpeg,
    });
    return typeof res === 'string' ? res : null;
  } catch {
    return null;
  }
}

/**
 * Loads a cached artwork thumbnail from <AppLocalData>/CloudPlay/ArtworkCache/<key>.jpg
 * as a data URL when running inside Tauri desktop.
 */
export async function loadNativeCloudPlayArtwork(key: string): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  const internals = (window as Window & { __TAURI_INTERNALS__?: TauriInternals })
    .__TAURI_INTERNALS__;
  if (!internals || typeof internals.invoke !== 'function') return null;
  try {
    const res = await internals.invoke('load_cloudplay_artwork', { key });
    return typeof res === 'string' && res.startsWith('data:image/') ? res : null;
  } catch {
    return null;
  }
}

/**
 * Crawls a local file's parent folder (and common artwork subfolders / disc parent)
 * on the native Tauri desktop runtime for the best cover image and returns it as a data URL.
 */
export async function crawlNativeLocalFolderImage(
  fileOrFolderPath: string,
  hint?: string
): Promise<string | null> {
  const cleaned = fileOrFolderPath.trim();
  if (!cleaned || /[\0\r\n]/.test(cleaned)) return null;
  if (typeof window === 'undefined') return null;
  const internals = (window as Window & { __TAURI_INTERNALS__?: TauriInternals })
    .__TAURI_INTERNALS__;
  if (!internals || typeof internals.invoke !== 'function') return null;
  try {
    const res = await internals.invoke('crawl_local_folder_image', {
      path: cleaned,
      hint: hint?.trim() || null,
    });
    return typeof res === 'string' && res.startsWith('data:image/') ? res : null;
  } catch {
    return null;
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
export async function setNativeIgnoreCursorEvents(ignore: boolean): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const internals = (window as Window & { __TAURI_INTERNALS__?: TauriInternals }).__TAURI_INTERNALS__;
  if (!internals || typeof internals.invoke !== 'function') return false;
  try {
    await internals.invoke('set_cursor_pass_through', { ignore });
    return true;
  } catch {
    // Fall back to built-in Tauri v2 window plugin command
  }
  try {
    await internals.invoke('plugin:window|set_ignore_cursor_events', {
      label: 'main',
      value: ignore,
    });
    return true;
  } catch {
    return false;
  }
}

export interface GlassInteractiveRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Reports the live bounding rectangles (CSS logical pixels) of all interactive
 * floating panels, Chameleon HUD bars, and dialogs to the native Tauri window
 * watcher so clicks pass through open transparent glass while floating windows
 * remain clickable, draggable, and double-clickable even in Pass-Through mode.
 */
export async function syncNativeGlassInteractiveRects(
  rects: GlassInteractiveRect[]
): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const internals = (window as Window & { __TAURI_INTERNALS__?: TauriInternals }).__TAURI_INTERNALS__;
  if (!internals || typeof internals.invoke !== 'function') return false;
  try {
    await internals.invoke('set_glass_interactive_rects', { rects });
    return true;
  } catch {
    return false;
  }
}

export async function applyNativeChameleonWindow(options: {
  enabled: boolean;
  layer: ChameleonLayer;
  clickThrough: boolean;
  pullFullscreen?: boolean;
  interactiveRects?: GlassInteractiveRect[];
}): Promise<{ nativeApplied: boolean; error?: string }> {
  if (typeof window === 'undefined') return { nativeApplied: false };
  const internals = (window as Window & { __TAURI_INTERNALS__?: TauriInternals }).__TAURI_INTERNALS__;
  if (!internals || typeof internals.invoke !== 'function') {
    return { nativeApplied: false };
  }
  const invoke = internals.invoke;

  if (options.enabled && options.clickThrough && options.interactiveRects) {
    await invoke('set_glass_interactive_rects', { rects: options.interactiveRects }).catch(
      () => {}
    );
  }

  try {
    await invoke('set_chameleon_window', {
      enabled: options.enabled,
      layer: options.layer,
      clickThrough: options.clickThrough,
      pullFullscreen: Boolean(options.pullFullscreen),
    });
    return { nativeApplied: true };
  } catch (err) {
    // Fallback to direct plugin:window commands on older desktop builds
    try {
      if (options.enabled && options.pullFullscreen) {
        await invoke('plugin:window|maximize', { label: 'main' }).catch(() => {});
      }
      // Never lock out older binaries without native hit-testing when clickThrough is requested
      if (!options.enabled || !options.clickThrough) {
        await invoke('plugin:window|set_ignore_cursor_events', {
          label: 'main',
          value: false,
        });
      }
    } catch {
      // ignore
    }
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
 * Syncs live Play/Pause icon state and track metadata to the native Windows
 * Taskbar thumbnail preview toolbar (Previous / Play-Pause / Next buttons).
 */
export async function syncNativeTaskbarTransport(options: {
  playing: boolean;
  muted?: boolean;
  currentTime?: number;
  duration?: number;
  title?: string;
  artist?: string;
}): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const internals = (window as Window & { __TAURI_INTERNALS__?: TauriInternals }).__TAURI_INTERNALS__;
  if (!internals || typeof internals.invoke !== 'function') return false;
  try {
    await internals.invoke('sync_taskbar_transport', {
      playing: options.playing,
      muted: Boolean(options.muted),
      currentTime: Number.isFinite(options.currentTime) ? options.currentTime : 0,
      duration: Number.isFinite(options.duration) ? options.duration : 0,
      title: options.title ?? '',
      artist: options.artist ?? '',
    });
    return true;
  } catch {
    return false;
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

export interface WindowSnapResult {
  snapped: boolean;
  mode: 'tauri' | 'browser-move' | 'viewport';
  edge: WindowSnapEdge;
}

let lastPreSnapNativePos: { x: number; y: number } | null = null;

interface TauriMonitorInfo {
  position?: { x: number; y: number };
  size?: { width: number; height: number };
  workArea?: { position?: { x: number; y: number }; size?: { width: number; height: number } };
}

/**
 * Moves the native Tauri desktop window (or movable browser window) flush against
 * the chosen edge of the monitor the window currently occupies, preserving the
 * window's current size so compact/frameless modes are effortless to maneuver.
 */
export async function snapNativeWindowEdge(edge: WindowSnapEdge): Promise<WindowSnapResult> {
  if (typeof window === 'undefined') {
    return { snapped: false, mode: 'viewport', edge };
  }

  const internals = (window as Window & { __TAURI_INTERNALS__?: TauriInternals }).__TAURI_INTERNALS__;
  if (internals && typeof internals.invoke === 'function') {
    // 1. Prefer custom Rust command when present in the desktop binary
    try {
      await internals.invoke('snap_window_edge', { edge });
      return { snapped: true, mode: 'tauri', edge };
    } catch {
      // Fall through to built-in Tauri v2 plugin:window commands
    }

    // 2. Built-in Tauri v2 window positioning fallback (works on all Tauri desktop builds)
    try {
      const monitor = (await internals.invoke('plugin:window|current_monitor', {
        label: 'main',
      })) as TauriMonitorInfo | null;
      const pos = (await internals.invoke('plugin:window|outer_position', {
        label: 'main',
      })) as { x: number; y: number } | null;
      const size = (await internals.invoke('plugin:window|outer_size', {
        label: 'main',
      })) as { width: number; height: number } | null;

      if (monitor && pos && size) {
        const areaPos = monitor.workArea?.position ?? monitor.position ?? { x: 0, y: 0 };
        const areaSize = monitor.workArea?.size ?? monitor.size ?? { width: 1920, height: 1080 };
        const minX = Math.round(areaPos.x);
        const minY = Math.round(areaPos.y);
        const maxX = Math.max(minX, Math.round(areaPos.x + areaSize.width - size.width));
        const maxY = Math.max(minY, Math.round(areaPos.y + areaSize.height - size.height));

        let targetX = Math.max(minX, Math.min(maxX, Math.round(pos.x)));
        let targetY = Math.max(minY, Math.min(maxY, Math.round(pos.y)));

        if (edge === 'none') {
          if (lastPreSnapNativePos) {
            targetX = Math.max(minX, Math.min(maxX, Math.round(lastPreSnapNativePos.x)));
            targetY = Math.max(minY, Math.min(maxY, Math.round(lastPreSnapNativePos.y)));
            lastPreSnapNativePos = null;
          } else {
            targetX = Math.round(areaPos.x + Math.max(0, (areaSize.width - size.width) / 2));
            targetY = Math.round(areaPos.y + Math.max(0, (areaSize.height - size.height) / 2));
          }
        } else {
          if (!lastPreSnapNativePos) {
            lastPreSnapNativePos = { x: pos.x, y: pos.y };
          }
          if (edge === 'left') targetX = minX;
          else if (edge === 'right') targetX = maxX;
          else if (edge === 'top') targetY = minY;
          else if (edge === 'bottom') targetY = maxY;
        }

        await internals.invoke('plugin:window|set_position', {
          label: 'main',
          value: { Physical: { x: targetX, y: targetY } },
        });
        return { snapped: true, mode: 'tauri', edge };
      }
    } catch {
      // Fall through to browser fallback
    }
  }

  // 3. Movable browser popup / desktop PWA window fallback using monitor work area
  try {
    const scr = window.screen as Screen & { availLeft?: number; availTop?: number };
    const availLeft = typeof scr.availLeft === 'number' ? scr.availLeft : 0;
    const availTop = typeof scr.availTop === 'number' ? scr.availTop : 0;
    const availW = scr.availWidth || window.innerWidth;
    const availH = scr.availHeight || window.innerHeight;
    const outW = window.outerWidth || window.innerWidth;
    const outH = window.outerHeight || window.innerHeight;
    const isWindowSmallerThanMonitor = outW < availW - 24 || outH < availH - 24;

    if (isWindowSmallerThanMonitor && typeof window.moveTo === 'function') {
      const prevX = window.screenX;
      const prevY = window.screenY;
      const maxX = Math.max(availLeft, availLeft + availW - outW);
      const maxY = Math.max(availTop, availTop + availH - outH);
      let targetX = Math.max(availLeft, Math.min(maxX, prevX));
      let targetY = Math.max(availTop, Math.min(maxY, prevY));

      if (edge === 'left') targetX = availLeft;
      else if (edge === 'right') targetX = maxX;
      else if (edge === 'top') targetY = availTop;
      else if (edge === 'bottom') targetY = maxY;
      else {
        targetX = Math.round(availLeft + Math.max(0, (availW - outW) / 2));
        targetY = Math.round(availTop + Math.max(0, (availH - outH) / 2));
      }

      window.moveTo(targetX, targetY);
      if (window.screenX !== prevX || window.screenY !== prevY) {
        return { snapped: true, mode: 'browser-move', edge };
      }
    }
  } catch {
    // Ignore browser window.moveTo restrictions on standard tabs
  }

  return { snapped: false, mode: 'viewport', edge };
}

export interface NativeOllamaModel {
  name: string;
  size: number;
  parameterSize?: string;
  family?: string;
  modifiedAt?: string;
}

export interface NativeOllamaDetectResult {
  connected: boolean;
  baseUrl: string;
  models: NativeOllamaModel[];
  error?: string;
}

/**
 * Queries a local or LAN Ollama daemon directly from the Rust desktop backend
 * (bypassing WebView2 CORS/mixed-content blocks) to detect running status and
 * enumerate pulled models via /api/tags.
 */
export async function detectNativeOllamaModels(
  baseUrl?: string
): Promise<NativeOllamaDetectResult | null> {
  if (typeof window === 'undefined') return null;
  const internals = (window as Window & { __TAURI_INTERNALS__?: TauriInternals }).__TAURI_INTERNALS__;
  if (!internals || typeof internals.invoke !== 'function') return null;
  try {
    const raw = (await internals.invoke('ollama_detect_models', {
      baseUrl: baseUrl?.trim() || null,
    })) as Record<string, unknown>;
    const rawModels = Array.isArray(raw?.models) ? raw.models : [];
    const models: NativeOllamaModel[] = rawModels
      .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
      .map((m) => ({
        name: String(m.name || '').trim(),
        size: typeof m.size === 'number' ? m.size : 0,
        parameterSize: typeof m.parameterSize === 'string' ? m.parameterSize : undefined,
        family: typeof m.family === 'string' ? m.family : undefined,
        modifiedAt: typeof m.modifiedAt === 'string' ? m.modifiedAt : undefined,
      }))
      .filter((m) => Boolean(m.name));
    return {
      connected: Boolean(raw?.connected),
      baseUrl: typeof raw?.baseUrl === 'string' ? raw.baseUrl : baseUrl || 'http://127.0.0.1:11434',
      models,
      error: typeof raw?.error === 'string' ? raw.error : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Sends a Listener persona reaction prompt directly to Ollama from the Rust
 * desktop backend so local Ollama models work natively in the Windows EXE.
 */
export async function chatNativeOllama(params: {
  baseUrl?: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
}): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  const internals = (window as Window & { __TAURI_INTERNALS__?: TauriInternals }).__TAURI_INTERNALS__;
  if (!internals || typeof internals.invoke !== 'function') return null;
  try {
    const text = await internals.invoke('ollama_chat', {
      baseUrl: params.baseUrl?.trim() || null,
      model: params.model,
      systemPrompt: params.systemPrompt,
      userPrompt: params.userPrompt,
    });
    return typeof text === 'string' ? text : null;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    // If running an older Tauri desktop binary that doesn't have ollama_chat yet, return null so caller can fall back
    if (/unknown command|not found/i.test(msg)) return null;
    throw new Error(msg);
  }
}

/**
 * Transcribes a short spoken voice command clip natively through the Tauri Rust
 * backend (supporting offline local Whisper via CLOUDPLAY_WHISPER_URL, direct
 * Gemini via GEMINI_API_KEY, or native Rust HTTP to the hosted CloudPlay API).
 * Returns null when not in Tauri or when running an older binary without the command.
 */
export async function transcribeNativeVoiceAudio(params: {
  audioBase64: string;
  mimeType: string;
  language: string;
  hostedUrl?: string;
}): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  const internals = (window as Window & { __TAURI_INTERNALS__?: TauriInternals }).__TAURI_INTERNALS__;
  if (!internals || typeof internals.invoke !== 'function') return null;
  try {
    const transcript = await internals.invoke('transcribe_voice_audio', {
      audioBase64: params.audioBase64,
      mimeType: params.mimeType,
      language: params.language,
      hostedUrl: params.hostedUrl?.trim() || null,
    });
    return typeof transcript === 'string' ? transcript : '';
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    // Older desktop builds without transcribe_voice_audio fall back cleanly to Option A fetch
    if (/unknown command|not found/i.test(msg)) return null;
    throw new Error(msg);
  }
}



