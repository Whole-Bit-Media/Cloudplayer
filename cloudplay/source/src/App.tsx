import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  Disc3,
  Download,
  FilePlus,
  FolderPlus,
  Heart,
  ListMusic,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  SkipBack,
  SkipForward,
  Tv2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { WebAudioEngine } from './audio/engine';
import { AudioStateSnapshot, EQ_PRESETS, EqPresetName } from './audio/types';
import { YouTubeDeckSnapshot } from './audio/youtubeDeck';
import { DesktopRepoView } from './components/DesktopRepoView';
import { EqualizerView } from './components/EqualizerView';
import { LibraryView } from './components/LibraryView';
import { SourcesAndImporterView } from './components/SourcesAndImporterView';
import { VisualizerStage } from './components/VisualizerStage';
import { YouTubeDock } from './components/YouTubeDock';
import { parseAndMatchPlaylist } from './importer/playlistParser';
import { CloudPlayer, PlayerNotice } from './player';
import { PlayMode } from './queue/queue';
import { downloadCloudPlayRepoZip } from './repo/tauriRepoBundle';
import {
  AudiusProvider,
  createDesktopCloudStubs,
  InternetArchiveProvider,
  InternetRadioProvider,
  JellyfinProvider,
  LocalFileProvider,
  PodcastRssProvider,
  ReadOnlyDirectoryHandle,
  ReadOnlyFileHandle,
  StudioDeckProvider,
  SubsonicProvider,
  YouTubeProvider,
} from './sources/providers';
import { Track } from './sources/types';
import {
  FAVORITES_ID,
  loadSettings,
  LocalJsonlHistoryStore,
  PlaylistStore,
  SavedPlaylist,
  saveSettings,
} from './storage/stores';
import { VisualizerQuality } from './visualizers/types';

type AppTab = 'library' | 'visualizer' | 'eq' | 'sources' | 'repo';

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

const MODE_HINTS: Record<PlayMode, string> = {
  playlist: 'Plays queue in order, or library sequentially when empty.',
  random: 'Shuffles across all sources, deduplicating matching copies.',
  sources: 'Shuffles only the ticked sources above, keeping others as fallbacks.',
};

export default function App() {
  // Singleton audio engine, stores, and player orchestrator
  const coreRef = useRef<{
    engine: WebAudioEngine;
    localProvider: LocalFileProvider;
    youtubeProvider: YouTubeProvider;
    history: LocalJsonlHistoryStore;
    playlists: PlaylistStore;
    player: CloudPlayer;
  } | null>(null);

  if (!coreRef.current) {
    const engine = new WebAudioEngine();
    const history = new LocalJsonlHistoryStore();
    const playlists = new PlaylistStore();
    const player = new CloudPlayer(engine, history);
    const localProvider = new LocalFileProvider();
    const youtubeProvider = new YouTubeProvider();

    player.registerProvider(localProvider);
    player.registerProvider(new StudioDeckProvider());
    player.registerProvider(youtubeProvider);
    player.registerProvider(new AudiusProvider());
    player.registerProvider(new InternetRadioProvider());
    player.registerProvider(new InternetArchiveProvider());
    player.registerProvider(new SubsonicProvider());
    player.registerProvider(new JellyfinProvider());
    player.registerProvider(new PodcastRssProvider());
    for (const stub of createDesktopCloudStubs()) {
      player.registerProvider(stub);
    }

    const saved = loadSettings();
    if (typeof saved.volume === 'number') player.setVolume(saved.volume);
    if (typeof saved.crossfadeEnabled === 'boolean') {
      player.setCrossfadeEnabled(saved.crossfadeEnabled);
    }
    if (typeof saved.crossfadeSeconds === 'number') {
      player.setCrossfadeSeconds(saved.crossfadeSeconds);
    }
    if (Array.isArray(saved.eqGains) && saved.eqGains.length === 10) {
      engine.setEqGains(saved.eqGains);
    }
    if (saved.playMode) {
      player.setMode(saved.playMode);
    }

    coreRef.current = { engine, localProvider, youtubeProvider, history, playlists, player };
  }

  const { engine, localProvider, youtubeProvider, history, playlists, player } = coreRef.current;

  const savedInit = useMemo(() => loadSettings(), []);
  const [activeTab, setActiveTab] = useState<AppTab>('library');
  const [audioSnap, setAudioSnap] = useState<AudioStateSnapshot>(() => engine.getSnapshot());
  const [ytSnap, setYtSnap] = useState<YouTubeDeckSnapshot>(() => player.youtube.getSnapshot());
  const [timePos, setTimePos] = useState({ currentTime: 0, duration: 0 });
  const [catalog, setCatalog] = useState<Track[]>([]);
  const [queueSnap, setQueueSnap] = useState(() => player.getQueueSnapshot());
  const [savedPlaylists, setSavedPlaylists] = useState<SavedPlaylist[]>(() => playlists.list());
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [viewingHistory, setViewingHistory] = useState(false);
  const [sourceFilterId, setSourceFilterId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Track[] | null>(null);
  const [searching, setSearching] = useState(false);

  const [visualizerId, setVisualizerId] = useState<string>(
    savedInit.visualizerId || '3d-hyperbolic-tunnel'
  );
  const [visualizerQuality, setVisualizerQuality] = useState<VisualizerQuality>(
    savedInit.visualizerQuality || 'high'
  );

  const [historyCount, setHistoryCount] = useState(() => history.list().length);
  const [notice, setNotice] = useState<PlayerNotice | null>(null);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);

  // Inline new playlist input in sidebar
  const [creatingList, setCreatingList] = useState(false);
  const [newListName, setNewListName] = useState('');

  // Quick YouTube Video / Playlist Link / History Drawer in Sidebar
  const [showYtDrawer, setShowYtDrawer] = useState(false);
  const [ytLinkInput, setYtLinkInput] = useState('');
  const [ytAdding, setYtAdding] = useState(false);

  // Floating "Add to…" context menu state
  const [addToMenu, setAddToMenu] = useState<{
    track: Track;
    top: number;
    left: number;
  } | null>(null);
  const [menuNewListName, setMenuNewListName] = useState('');

  const addFilesInputRef = useRef<HTMLInputElement | null>(null);
  const addFolderInputRef = useRef<HTMLInputElement | null>(null);
  const ytHistoryInputRef = useRef<HTMLInputElement | null>(null);

  const showNotice = useCallback(
    (message: string, tone: PlayerNotice['tone'] = 'info') => {
      player.emitNotice(message, tone);
    },
    [player]
  );

  // Subscribe to engine & player events
  useEffect(() => {
    const unsubState = engine.on('state', (snap) => {
      setAudioSnap(snap);
      if (!player.youtube.getSnapshot().active) {
        setTimePos({ currentTime: snap.currentTime, duration: snap.duration });
      }
    });
    const unsubTime = engine.on('timeupdate', (t) => {
      if (!player.youtube.getSnapshot().active) setTimePos(t);
    });
    const unsubPlayer = player.subscribe(() => {
      setCatalog([...player.getCatalog()]);
      setQueueSnap(player.getQueueSnapshot());
      setHistoryCount(history.list().length);
      const ys = player.youtube.getSnapshot();
      setYtSnap(ys);
      if (ys.active) {
        setTimePos({ currentTime: ys.currentTime, duration: ys.duration });
      }
    });
    const unsubNotice = player.onNotice((n) => {
      setNotice(n);
    });

    void (async () => {
      const restored = await localProvider.hydrateFromStorage();
      await player.refreshCatalog();
      if (restored.trackCount > 0) {
        player.emitNotice(
          `Restored ${restored.trackCount.toLocaleString()} saved local ${restored.trackCount === 1 ? 'track' : 'tracks'} from your library`
        );
      }
    })();

    return () => {
      unsubState();
      unsubTime();
      unsubPlayer();
      unsubNotice();
    };
  }, [engine, player, history, localProvider]);

  // Auto-dismiss toast notice
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(t);
  }, [notice]);

  // Close floating Add-to menu on outside click / Escape
  useEffect(() => {
    if (!addToMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAddToMenu(null);
    };
    const onClick = () => setAddToMenu(null);
    window.addEventListener('keydown', onKey);
    window.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('click', onClick);
    };
  }, [addToMenu]);

  // Desktop keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        if (queueSnap.current) {
          void player.togglePlayPause();
        } else if (catalog.length > 0) {
          void player.playTrack(catalog[0]);
        }
      } else if (e.shiftKey && e.code === 'ArrowRight') {
        e.preventDefault();
        void player.next();
      } else if (e.shiftKey && e.code === 'ArrowLeft') {
        e.preventDefault();
        void player.prev();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [player, queueSnap.current, catalog]);

  // Debounced multi-source search
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults(null);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      const res = await player.searchAllSources(q);
      if (!cancelled) {
        setSearchResults(res);
        setSearching(false);
      }
    }, 260);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery, player]);

  const handleAddYouTubeLinks = async (mode: 'queue-next' | 'play-now') => {
    const raw = ytLinkInput.trim();
    if (!raw) return;
    setYtAdding(true);
    try {
      const added = await youtubeProvider.addFromInput(raw);
      if (added.length === 0) {
        showNotice('No valid YouTube video or playlist link found', 'warning');
        return;
      }
      await player.refreshCatalog();
      if (mode === 'play-now') {
        await player.playTrack(added[0]);
        for (let i = 1; i < added.length; i++) {
          player.queue.enqueue(added[i]);
        }
        setQueueSnap(player.getQueueSnapshot());
        showNotice(`Playing "${added[0].title}" from YouTube`);
      } else {
        for (let i = added.length - 1; i >= 0; i--) {
          player.queueUpNext(added[i]);
        }
        showNotice(
          added.length === 1
            ? `Queued "${added[0].title}" up next`
            : `Queued ${added.length} YouTube links up next`
        );
      }
      setYtLinkInput('');
      setShowYtDrawer(false);
    } finally {
      setYtAdding(false);
    }
  };

  const handleImportYouTubeHistory = async (file: File) => {
    const text = await file.text();
    const added = youtubeProvider.importYouTubeHistoryContent(text);
    if (added.length === 0) {
      showNotice('No YouTube links found in that file (use Takeout watch-history.json/.html or URL list)', 'warning');
      return;
    }
    await player.refreshCatalog();
    const created = playlists.create(
      file.name.replace(/\.[^.]+$/, '') || 'YouTube Watch History',
      added
    );
    setSavedPlaylists(playlists.list());
    setViewingHistory(false);
    setActivePlaylistId(created.id);
    setSourceFilterId(null);
    setActiveTab('library');
    showNotice(`Imported ${added.length} YouTube tracks from history into "${created.name}"`);
  };

  const handleAddFiles = useCallback(
    async (files: FileList | File[]) => {
      const arr = Array.from(files);
      const ytHistExts = /\.(html|htm|txt)$/i;
      const playlistExts = /\.(m3u|m3u8|xml|wpl|ram|rmp|opml|json)$/i;
      const audioFiles = arr.filter((f) => !playlistExts.test(f.name) && !ytHistExts.test(f.name));
      const playlistFiles = arr.filter((f) => playlistExts.test(f.name));
      const ytFiles = arr.filter((f) => ytHistExts.test(f.name));

      if (audioFiles.length > 0) {
        const added = localProvider.addFiles(audioFiles);
        await player.refreshCatalog();
        if (added.length > 0) {
          showNotice(`Added ${added.length} local audio ${added.length === 1 ? 'file' : 'files'}`);
        }
      }

      for (const yf of ytFiles) {
        await handleImportYouTubeHistory(yf);
      }

      if (playlistFiles.length > 0) {
        const currentCat = player.getCatalog();
        for (const pf of playlistFiles) {
          const text = await pf.text();
          // Detect Google Takeout YouTube watch-history.json automatically
          if (pf.name.toLowerCase().includes('watch-history') || text.includes('youtube.com/watch')) {
            const ytAdded = youtubeProvider.importYouTubeHistoryContent(text);
            if (ytAdded.length > 0) {
              await player.refreshCatalog();
              playlists.create(pf.name.replace(/\.[^.]+$/, ''), ytAdded);
              setSavedPlaylists(playlists.list());
              showNotice(`Imported ${ytAdded.length} YouTube history items from "${pf.name}"`);
              continue;
            }
          }

          const res = parseAndMatchPlaylist(pf.name, text, currentCat);
          const matched = res.matchedRows
            .map((r) => r.matchedTrack)
            .filter((t): t is Track => t !== null);
          if (matched.length > 0) {
            playlists.create(res.playlistName, matched);
            setSavedPlaylists(playlists.list());
            showNotice(
              `Imported "${res.playlistName}" (${matched.length}/${res.entries.length} matched)`
            );
          } else {
            showNotice(
              `Parsed "${pf.name}" (${res.entries.length} entries) — open Sources to inspect matches`,
              'warning'
            );
          }
        }
      }
    },
    [localProvider, youtubeProvider, player, playlists, showNotice]
  );

  // Use persistent FileSystemFileHandles via showOpenFilePicker when available so added files
  // survive restarts without copying audio bytes; gracefully fall back to <input type="file">.
  const handlePickFiles = useCallback(async () => {
    const pickerWin = window as Window & {
      showOpenFilePicker?: (opts?: {
        multiple?: boolean;
        types?: Array<{ description?: string; accept: Record<string, string[]> }>;
      }) => Promise<ReadOnlyFileHandle[]>;
    };
    if (typeof pickerWin.showOpenFilePicker === 'function') {
      try {
        const handles = await pickerWin.showOpenFilePicker({
          multiple: true,
          types: [
            {
              description: 'Audio & Playlists',
              accept: {
                'audio/*': ['.mp3', '.flac', '.wav', '.ogg', '.opus', '.m4a', '.aac', '.webm', '.aiff'],
                'text/plain': ['.m3u', '.m3u8', '.xml', '.wpl', '.ram', '.rmp', '.opml', '.json', '.html'],
              },
            },
          ],
        });
        const audioHandles: ReadOnlyFileHandle[] = [];
        const otherFiles: File[] = [];
        for (const h of handles) {
          if (/\.(mp3|flac|wav|ogg|opus|m4a|aac|webm|aiff|alac)$/i.test(h.name)) {
            audioHandles.push(h);
          } else {
            otherFiles.push(await h.getFile());
          }
        }
        if (audioHandles.length > 0) {
          const added = localProvider.addFileHandles(audioHandles);
          await player.refreshCatalog();
          if (added.length > 0) {
            showNotice(`Added ${added.length} local ${added.length === 1 ? 'file' : 'files'} (saved across restarts)`);
          }
        }
        if (otherFiles.length > 0) {
          await handleAddFiles(otherFiles);
        }
        return;
      } catch (err) {
        const domErr = err as { name?: string };
        if (domErr?.name === 'AbortError') return;
      }
    }
    addFilesInputRef.current?.click();
  }, [localProvider, player, handleAddFiles, showNotice]);

  // Use modern read-only File System Access API when available (avoids Edge/Chrome's scary
  // "Upload X files" webkitdirectory warning and streams 30,000+ track iTunes folders lazily).
  const handlePickFolder = useCallback(async () => {
    const pickerWin = window as Window & {
      showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<ReadOnlyDirectoryHandle>;
    };
    if (typeof pickerWin.showDirectoryPicker === 'function') {
      try {
        const dirHandle = await pickerWin.showDirectoryPicker({ mode: 'read' });
        showNotice(`Scanning "${dirHandle.name}" (read-only, nothing uploaded)…`);
        let lastRefreshAt = 0;
        const added = await localProvider.addDirectoryHandle(dirHandle, ({ scannedFiles, addedTracks }) => {
          const now = Date.now();
          if (now - lastRefreshAt > 650) {
            lastRefreshAt = now;
            void player.refreshCatalog();
            showNotice(
              `Scanning "${dirHandle.name}"… ${addedTracks.toLocaleString()} audio tracks (${scannedFiles.toLocaleString()} files checked)`
            );
          }
        });
        await player.refreshCatalog();
        showNotice(
          added.length > 0
            ? `Linked ${added.length.toLocaleString()} local audio tracks from "${dirHandle.name}" (read-only)`
            : `No new audio files found in "${dirHandle.name}"`
        );
        return;
      } catch (err) {
        const domErr = err as { name?: string };
        if (domErr?.name === 'AbortError') return; // User clicked Cancel
        // SecurityError in sandboxed iframe: fall back to standard folder input below
      }
    }
    addFolderInputRef.current?.click();
  }, [localProvider, player, showNotice]);

  // Full-window drag & drop
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!isDraggingFiles) setIsDraggingFiles(true);
  };
  const handleDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget === e.target) setIsDraggingFiles(false);
  };
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFiles(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void handleAddFiles(e.dataTransfer.files);
    }
  };

  const handleOpenAddToMenu = (track: Track, rect: DOMRect) => {
    const menuWidth = 232;
    const menuHeight = 290;
    const left = Math.min(window.innerWidth - menuWidth - 16, Math.max(12, rect.right - menuWidth));
    const top =
      rect.bottom + menuHeight > window.innerHeight
        ? Math.max(12, rect.top - menuHeight)
        : rect.bottom + 6;
    setMenuNewListName('');
    setAddToMenu({ track, top, left });
  };

  const handleToggleFavorite = (track: Track) => {
    const nowFav = playlists.toggleFavorite(track);
    setSavedPlaylists(playlists.list());
    showNotice(nowFav ? `Saved "${track.title}" to Favorites` : `Removed "${track.title}" from Favorites`);
  };

  const handleCreateSidebarPlaylist = () => {
    const name = newListName.trim();
    if (!name) return;
    const created = playlists.create(name);
    setSavedPlaylists(playlists.list());
    setNewListName('');
    setCreatingList(false);
    setViewingHistory(false);
    setActivePlaylistId(created.id);
    setActiveTab('library');
    showNotice(`Created playlist "${created.name}"`);
  };

  const handleExportHistory = (format: 'jsonl' | 'json') => {
    const content = format === 'jsonl' ? history.exportJsonl() : history.exportJson();
    const blob = new Blob([content], {
      type: format === 'jsonl' ? 'application/x-ndjson' : 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download =
      format === 'jsonl'
        ? `history-${history.deviceId}.jsonl`
        : `cloudplay-history-${history.deviceId}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 3000);
    showNotice(`Exported ${historyCount} plays (${format.toUpperCase()})`);
  };

  const handleConnectProvider = async (
    providerId: string,
    config?: Record<string, string>
  ): Promise<boolean> => {
    const provider = player.getProvider(providerId);
    if (!provider) return false;
    const ok = await provider.authenticate(config);
    if (ok) {
      await player.refreshCatalog();
      showNotice(`Connected ${provider.descriptor.name}`);
    }
    return ok;
  };

  const handleDisconnectProvider = (providerId: string) => {
    const provider = player.getProvider(providerId);
    if (!provider) return;
    provider.disconnect();
    void player.refreshCatalog();
    showNotice(`Disconnected ${provider.descriptor.name}`);
  };

  // Compute displayed tracks for Library view
  const historyPlaylistView: SavedPlaylist | null = useMemo(() => {
    if (!viewingHistory) return null;
    return {
      id: '__history__',
      name: 'Listening History',
      builtIn: true,
      tracks: player.getHistoryTracks(),
      updatedAt: new Date().toISOString(),
    };
  }, [viewingHistory, historyCount, catalog, player]);

  const activePlaylist = viewingHistory
    ? historyPlaylistView
    : activePlaylistId
      ? savedPlaylists.find((p) => p.id === activePlaylistId) ?? null
      : null;

  const displayedTracks = useMemo(() => {
    if (searchResults !== null) return searchResults;
    if (activePlaylist) return activePlaylist.tracks;
    if (sourceFilterId) return catalog.filter((t) => t.sourceId === sourceFilterId);
    return catalog;
  }, [searchResults, activePlaylist, sourceFilterId, catalog]);

  const sourceFilterLabel = sourceFilterId
    ? player.getProvider(sourceFilterId)?.descriptor.name ?? null
    : null;

  const currentTrack = queueSnap.current;
  const currentIsFav = currentTrack ? playlists.isFavorite(currentTrack.id) : false;
  const effectivePlaying = ytSnap.active ? ytSnap.playing : audioSnap.playing;
  const progressValue =
    timePos.duration > 0 ? Math.min(1000, Math.round((timePos.currentTime / timePos.duration) * 1000)) : 0;

  return (
    <div
      className="h-screen w-screen flex flex-col overflow-hidden bg-[#0B0C0E] text-[#F3F4F6] relative"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Hidden file/folder inputs */}
      <input
        ref={addFilesInputRef}
        type="file"
        accept="audio/*,.m3u,.m3u8,.xml,.wpl,.ram,.rmp,.opml,.json,.html"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleAddFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />
      <input
        ref={addFolderInputRef}
        type="file"
        webkitdirectory=""
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleAddFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />
      <input
        ref={ytHistoryInputRef}
        type="file"
        accept=".json,.html,.htm,.txt"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            void handleImportYouTubeHistory(f);
            e.target.value = '';
          }
        }}
      />

      {/* Full-Window Drop Overlay */}
      {isDraggingFiles && (
        <div className="fixed inset-0 z-50 bg-[#0B0C0E]/90 border-2 border-dashed border-[#E08E45] flex flex-col items-center justify-center pointer-events-none">
          <Upload className="w-10 h-10 text-[#E08E45] mb-3" />
          <div className="text-lg font-display font-semibold text-[#F3F4F6]">
            Drop audio files, playlists, or YouTube watch-history exports
          </div>
          <div className="text-xs text-[#9CA3AF] mt-1">
            MP3 · FLAC · WAV · M3U8 · iTunes XML · WPL · RAM · OPML · YouTube watch-history.json
          </div>
        </div>
      )}

      {/* Top Bar — Strict 3-Zone Contract (Brand — 5 Nav Links — 1 Primary Action) */}
      <header className="h-14 shrink-0 border-b border-white/[0.07] bg-[#101216] px-6 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => {
            setActiveTab('library');
            setActivePlaylistId(null);
            setViewingHistory(false);
            setSourceFilterId(null);
          }}
          className="flex items-baseline gap-1.5 text-lg font-display font-bold tracking-tight text-[#F3F4F6] whitespace-nowrap shrink-0 hover:text-white transition-colors"
        >
          <span>CloudPlay</span>
          <span className="text-[11px] font-mono font-normal text-[#6B7280]">v0.5</span>
        </button>

        {/* Zone 2: 5 Concise Single-Line Text Nav Links */}
        <nav className="flex items-center gap-7 text-sm font-medium">
          {(
            [
              ['library', 'Library'],
              ['visualizer', 'Visualizer'],
              ['eq', 'Equalizer'],
              ['sources', 'Sources'],
              ['repo', 'Desktop Repo'],
            ] as Array<[AppTab, string]>
          ).map(([id, label]) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`relative py-4 text-sm transition-colors whitespace-nowrap shrink-0 ${
                  active ? 'text-[#F3F4F6]' : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
                }`}
              >
                <span>{label}</span>
                {active && (
                  <span
                    className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#E08E45]"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 Primary Action Button */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={() => void downloadCloudPlayRepoZip()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Repo</span>
          </button>
        </div>
      </header>

      {/* Main Workspace: Sidebar + Content Viewport */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left Navigation & Audio Control Sidebar */}
        <aside className="w-64 shrink-0 border-r border-white/[0.07] bg-[#101216] flex flex-col overflow-y-auto px-4 py-5 space-y-6">
          {/* Sources */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-display font-semibold text-[#9CA3AF]">
                Connected Sources
              </h2>
              <button
                type="button"
                onClick={() => setActiveTab('sources')}
                className="text-xs text-[#E08E45] hover:text-[#EB9F59]"
              >
                Manage
              </button>
            </div>

            <ul className="space-y-1">
              {player
                .getProviders()
                .filter((p) => p.authState() === 'connected')
                .map((p) => {
                  const id = p.descriptor.id;
                  const count = catalog.filter((t) => t.sourceId === id).length;
                  const enabled = player.isSourceEnabled(id);
                  const isFiltered =
                    sourceFilterId === id &&
                    activeTab === 'library' &&
                    !activePlaylistId &&
                    !viewingHistory;

                  return (
                    <li
                      key={id}
                      className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-md text-xs transition-colors ${
                        isFiltered ? 'bg-[#1C2029] text-[#F3F4F6]' : 'text-[#D1D5DB] hover:bg-white/[0.03]'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={enabled}
                          onChange={() => player.toggleSourceEnabled(id)}
                          aria-label={`Include ${p.descriptor.name} in Sources mode`}
                          className="accent-[#E08E45] rounded cursor-pointer shrink-0"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setActivePlaylistId(null);
                            setViewingHistory(false);
                            setSourceFilterId(isFiltered ? null : id);
                            setActiveTab('library');
                          }}
                          className="truncate text-left hover:text-white"
                        >
                          {p.descriptor.name}
                        </button>
                      </div>
                      <span className="font-mono text-[11px] tabular-nums text-[#6B7280] shrink-0">
                        {count}
                      </span>
                    </li>
                  );
                })}
            </ul>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handlePickFiles()}
                className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-[#181B22] border border-white/[0.08] text-[#D1D5DB] hover:text-white hover:border-white/20 transition-colors whitespace-nowrap"
              >
                <FilePlus className="w-3.5 h-3.5 text-[#E08E45]" />
                <span>Add Files</span>
              </button>
              <button
                type="button"
                onClick={() => void handlePickFolder()}
                className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-[#181B22] border border-white/[0.08] text-[#D1D5DB] hover:text-white hover:border-white/20 transition-colors whitespace-nowrap"
              >
                <FolderPlus className="w-3.5 h-3.5 text-[#E08E45]" />
                <span>Folder</span>
              </button>
            </div>

            {/* Quick Add YouTube Video / Playlist Link / History */}
            <button
              type="button"
              onClick={() => setShowYtDrawer((v) => !v)}
              className={`w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
                showYtDrawer
                  ? 'bg-[#E08E45]/15 border-[#E08E45]/50 text-[#F3F4F6]'
                  : 'bg-[#181B22] border-white/[0.08] text-[#D1D5DB] hover:text-white hover:border-white/20'
              }`}
            >
              <Tv2 className="w-3.5 h-3.5 text-[#E08E45]" />
              <span>+ YouTube Video / Playlist</span>
            </button>

            {showYtDrawer && (
              <div className="rounded-lg bg-[#0B0C0E] border border-white/10 p-3 space-y-2.5">
                <textarea
                  rows={2}
                  value={ytLinkInput}
                  onChange={(e) => setYtLinkInput(e.target.value)}
                  placeholder="Paste YouTube video or playlist link(s)…"
                  className="w-full rounded bg-[#14171E] border border-white/10 px-2.5 py-1.5 text-xs text-[#F3F4F6] placeholder-[#4B5563] focus:outline-none focus:border-[#E08E45] resize-none"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={ytAdding || !ytLinkInput.trim()}
                    onClick={() => void handleAddYouTubeLinks('queue-next')}
                    className="py-1.5 rounded text-[11px] font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] disabled:opacity-40"
                  >
                    Queue Next
                  </button>
                  <button
                    type="button"
                    disabled={ytAdding || !ytLinkInput.trim()}
                    onClick={() => void handleAddYouTubeLinks('play-now')}
                    className="py-1.5 rounded text-[11px] font-medium bg-[#1B1F27] text-[#F3F4F6] hover:bg-[#252A35] disabled:opacity-40"
                  >
                    Play Now
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => ytHistoryInputRef.current?.click()}
                  className="w-full text-center text-[11px] text-[#9CA3AF] hover:text-[#E08E45] transition-colors pt-1 border-t border-white/[0.06]"
                >
                  Import YouTube watch-history (.json / .html)
                </button>
              </div>
            )}
          </section>

          {/* Play Mode Segmented Selector */}
          <section className="space-y-2">
            <h2 className="text-xs font-display font-semibold text-[#9CA3AF]">Play Mode</h2>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#0B0C0E] border border-white/[0.06]">
              {(['playlist', 'random', 'sources'] as PlayMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    player.setMode(mode);
                    saveSettings({ playMode: mode });
                  }}
                  className={`py-1.5 text-xs font-medium rounded capitalize transition-colors whitespace-nowrap ${
                    queueSnap.mode === mode
                      ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                      : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-[#6B7280] leading-relaxed">
              {MODE_HINTS[queueSnap.mode]}
            </p>
          </section>

          {/* Saved Playlists & Listening History */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-display font-semibold text-[#9CA3AF]">Playlists</h2>
              <button
                type="button"
                onClick={() => setCreatingList((v) => !v)}
                className="inline-flex items-center gap-1 text-xs text-[#E08E45] hover:text-[#EB9F59]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New</span>
              </button>
            </div>

            {creatingList && (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  autoFocus
                  value={newListName}
                  onChange={(e) => setNewListName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleCreateSidebarPlaylist();
                    if (e.key === 'Escape') setCreatingList(false);
                  }}
                  placeholder="Playlist name…"
                  className="flex-1 min-w-0 rounded-md bg-[#0B0C0E] border border-white/15 px-2.5 py-1 text-xs text-[#F3F4F6] focus:outline-none focus:border-[#E08E45]"
                />
                <button
                  type="button"
                  onClick={handleCreateSidebarPlaylist}
                  className="px-2.5 py-1 rounded-md text-xs font-semibold bg-[#E08E45] text-[#0B0C0E]"
                >
                  Add
                </button>
              </div>
            )}

            <ul className="space-y-0.5">
              {/* Interactive Listening History Playlist */}
              <li>
                <button
                  type="button"
                  onClick={() => {
                    setViewingHistory(true);
                    setActivePlaylistId(null);
                    setSourceFilterId(null);
                    setActiveTab('library');
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-xs transition-colors ${
                    viewingHistory && activeTab === 'library'
                      ? 'bg-[#1C2029] text-[#F3F4F6] font-medium'
                      : 'text-[#D1D5DB] hover:bg-white/[0.03]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <Clock className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
                    <span className="truncate">Listening History</span>
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-[#6B7280]">
                    {historyCount}
                  </span>
                </button>
              </li>

              {savedPlaylists.map((pl) => {
                const active = !viewingHistory && activePlaylistId === pl.id && activeTab === 'library';
                return (
                  <li key={pl.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setViewingHistory(false);
                        setActivePlaylistId(pl.id);
                        setSourceFilterId(null);
                        setActiveTab('library');
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-xs transition-colors ${
                        active
                          ? 'bg-[#1C2029] text-[#F3F4F6] font-medium'
                          : 'text-[#D1D5DB] hover:bg-white/[0.03]'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        {pl.id === FAVORITES_ID ? (
                          <Heart className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
                        ) : (
                          <ListMusic className="w-3.5 h-3.5 text-[#6B7280] shrink-0" />
                        )}
                        <span className="truncate">{pl.name}</span>
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-[#6B7280]">
                        {pl.tracks.length}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Active Queue */}
          <section className="space-y-2 flex-1 min-h-[120px] flex flex-col">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-display font-semibold text-[#9CA3AF]">
                Queue <span className="font-mono tabular-nums text-[#6B7280]">({queueSnap.upNext.length})</span>
              </h2>
              {queueSnap.upNext.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    player.queue.clearQueue();
                    setQueueSnap(player.getQueueSnapshot());
                  }}
                  className="text-xs text-[#6B7280] hover:text-[#D1D5DB]"
                >
                  Clear
                </button>
              )}
            </div>

            {queueSnap.upNext.length === 0 ? (
              <p className="text-[11px] text-[#4B5563]">Queue builds automatically as you play.</p>
            ) : (
              <ol className="space-y-1 overflow-y-auto max-h-40 pr-1">
                {queueSnap.upNext.slice(0, 8).map((t, i) => (
                  <li key={`q-${t.id}-${i}`}>
                    <button
                      type="button"
                      onClick={() => void player.playTrack(t)}
                      className="w-full text-left px-2 py-1 rounded hover:bg-white/[0.04] transition-colors"
                    >
                      <div className="text-xs text-[#D1D5DB] truncate">{t.title}</div>
                      <div className="text-[11px] text-[#6B7280] truncate">
                        {t.artist} · {t.sourceName}
                      </div>
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </section>

          {/* Per-Device JSONL History Export */}
          <section className="pt-3 border-t border-white/[0.06] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#9CA3AF]">History Sync</span>
              <span className="font-mono text-[11px] tabular-nums text-[#6B7280]">
                {historyCount} plays
              </span>
            </div>
            <div className="text-[10px] font-mono text-[#6B7280] truncate" title={history.getDeviceFilename()}>
              {history.getDeviceFilename()}
            </div>
            <div className="flex items-center gap-3 text-xs">
              <button
                type="button"
                onClick={() => handleExportHistory('jsonl')}
                className="text-[#E08E45] hover:text-[#EB9F59] transition-colors"
              >
                Export JSONL
              </button>
              <span className="text-[#4B5563]" aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => handleExportHistory('json')}
                className="text-[#9CA3AF] hover:text-[#F3F4F6] transition-colors"
              >
                JSON
              </button>
            </div>
          </section>
        </aside>

        {/* Primary View Stage */}
        <main className="flex-1 min-w-0 flex flex-col overflow-hidden bg-[#0B0C0E]">
          {activeTab === 'library' && (
            <LibraryView
              tracks={displayedTracks}
              currentTrack={currentTrack}
              isPlaying={effectivePlaying}
              searchQuery={searchQuery}
              searching={searching}
              activePlaylist={activePlaylist}
              sourceFilter={sourceFilterLabel}
              isFavorite={(id) => playlists.isFavorite(id)}
              onSearchChange={setSearchQuery}
              onClearSourceFilter={() => setSourceFilterId(null)}
              onBackToLibrary={() => {
                setActivePlaylistId(null);
                setViewingHistory(false);
              }}
              onPlayTrack={(t) => void player.playTrack(t)}
              onPlayAll={(list) => void player.playTrackList(list, 0)}
              onDeletePlaylist={(id) => {
                playlists.delete(id);
                setSavedPlaylists(playlists.list());
                setActivePlaylistId(null);
                showNotice('Playlist deleted');
              }}
              onToggleFavorite={handleToggleFavorite}
              onOpenAddToMenu={handleOpenAddToMenu}
              onAddFilesClick={() => addFilesInputRef.current?.click()}
            />
          )}

          {activeTab === 'visualizer' && (
            <VisualizerStage
              audio={engine}
              queue={queueSnap}
              visualizerId={visualizerId}
              quality={visualizerQuality}
              onSelectVisualizer={(id) => {
                setVisualizerId(id);
                saveSettings({ visualizerId: id });
              }}
              onSelectQuality={(q) => {
                setVisualizerQuality(q);
                saveSettings({ visualizerQuality: q });
              }}
              onPlayTrack={(t) => void player.playTrack(t)}
              onOpenAddToMenu={handleOpenAddToMenu}
            />
          )}

          {activeTab === 'eq' && (
            <EqualizerView
              audio={engine}
              snapshot={audioSnap}
              onEqBandChange={(idx, db) => {
                engine.setEqBand(idx, db);
                saveSettings({ eqGains: engine.getSnapshot().eqGains });
              }}
              onPresetSelect={(preset: EqPresetName) => {
                engine.setEqGains(EQ_PRESETS[preset].gains);
                saveSettings({ eqGains: EQ_PRESETS[preset].gains });
              }}
              onVolumeChange={(v) => {
                player.setVolume(v);
                saveSettings({ volume: v });
              }}
              onCrossfadeToggle={(enabled) => {
                player.setCrossfadeEnabled(enabled);
                saveSettings({ crossfadeEnabled: enabled });
              }}
              onCrossfadeSecondsChange={(sec) => {
                player.setCrossfadeSeconds(sec);
                saveSettings({ crossfadeSeconds: sec });
              }}
            />
          )}

          {activeTab === 'sources' && (
            <SourcesAndImporterView
              providers={player.getProviders()}
              catalog={catalog}
              onConnectProvider={handleConnectProvider}
              onDisconnectProvider={handleDisconnectProvider}
              onAddFiles={(files) => void handleAddFiles(files)}
              onSaveImportedPlaylist={(name, tracks) => {
                const created = playlists.create(name, tracks);
                setSavedPlaylists(playlists.list());
                setViewingHistory(false);
                setActivePlaylistId(created.id);
                setActiveTab('library');
                showNotice(`Saved "${created.name}" (${tracks.length} tracks)`);
              }}
              onOpenRepoTab={() => setActiveTab('repo')}
            />
          )}

          {activeTab === 'repo' && <DesktopRepoView />}
        </main>
      </div>

      {/* Floating YouTube Video & Commercial-Fade PiP Deck (always mounted for seamless audio continuity) */}
      <YouTubeDock
        controller={player.youtube}
        snapshot={ytSnap}
        currentTrack={currentTrack}
        onStop={() => player.youtube.hardStop()}
      />

      {/* Bottom Transport Deck */}
      <footer className="h-20 shrink-0 border-t border-white/[0.07] bg-[#111318] px-6 flex items-center justify-between gap-6">
        {/* Left: Now Playing Track & Quick Actions */}
        <div className="flex items-center gap-3.5 w-72 shrink-0 min-w-0">
          <div className="w-12 h-12 rounded-lg bg-[#181B22] border border-white/[0.08] overflow-hidden shrink-0 flex items-center justify-center">
            {currentTrack?.artworkUrl ? (
              <img
                src={currentTrack.artworkUrl}
                alt={currentTrack.album}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <Disc3 className="w-5 h-5 text-[#4B5563]" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium text-[#F3F4F6] truncate">
              {currentTrack ? currentTrack.title : 'Nothing playing'}
            </div>
            <div className="text-xs text-[#9CA3AF] truncate mt-0.5">
              {currentTrack ? (
                <>
                  {currentTrack.artist}
                  <span className="mx-1.5 text-[#4B5563]">·</span>
                  {currentTrack.sourceName}
                </>
              ) : (
                'Choose any song, YouTube link, or drop audio files'
              )}
            </div>
          </div>

          {currentTrack && (
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => handleToggleFavorite(currentTrack)}
                className={`p-1.5 rounded hover:bg-white/10 transition-colors ${
                  currentIsFav ? 'text-[#E08E45]' : 'text-[#6B7280] hover:text-[#F3F4F6]'
                }`}
                title={currentIsFav ? 'Remove from Favorites' : 'Add to Favorites'}
              >
                <Heart className={`w-4 h-4 ${currentIsFav ? 'fill-current' : ''}`} />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenAddToMenu(currentTrack, e.currentTarget.getBoundingClientRect());
                }}
                className="p-1.5 rounded text-[#6B7280] hover:text-[#F3F4F6] hover:bg-white/10 transition-colors"
                title="Add to…"
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {/* Center: Transport Controls + Seek Scrubber */}
        <div className="flex-1 max-w-xl flex flex-col items-center gap-1.5">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => void player.prev()}
              className="p-1.5 rounded-full text-[#9CA3AF] hover:text-[#F3F4F6] transition-colors"
              aria-label="Previous track"
            >
              <SkipBack className="w-4 h-4 fill-current" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (currentTrack) {
                  void player.togglePlayPause();
                } else if (displayedTracks.length > 0) {
                  void player.playTrack(displayedTracks[0]);
                }
              }}
              className="w-9 h-9 rounded-full bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] flex items-center justify-center transition-colors"
              aria-label={effectivePlaying ? 'Pause' : 'Play'}
            >
              {effectivePlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => void player.next()}
              className="p-1.5 rounded-full text-[#9CA3AF] hover:text-[#F3F4F6] transition-colors"
              aria-label="Next track"
            >
              <SkipForward className="w-4 h-4 fill-current" />
            </button>
          </div>

          <div className="w-full flex items-center gap-3">
            <span className="text-[11px] font-mono tabular-nums text-[#9CA3AF] w-10 text-right">
              {formatClock(timePos.currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={1000}
              value={progressValue}
              disabled={!currentTrack || Boolean(currentTrack.isLiveStream) || timePos.duration <= 0}
              onChange={(e) => {
                const frac = Number(e.target.value) / 1000;
                player.seek(frac * timePos.duration);
              }}
              className="studio-slider flex-1"
              aria-label="Seek timeline"
            />
            <span className="text-[11px] font-mono tabular-nums text-[#9CA3AF] w-10">
              {currentTrack?.isLiveStream ? 'LIVE' : formatClock(timePos.duration)}
            </span>
          </div>
        </div>

        {/* Right: Crossfade Quick Control & Master Volume */}
        <div className="flex items-center gap-5 shrink-0">
          <div className="hidden xl:flex items-center gap-2 text-xs text-[#9CA3AF]">
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={audioSnap.crossfadeEnabled}
                onChange={(e) => {
                  player.setCrossfadeEnabled(e.target.checked);
                  saveSettings({ crossfadeEnabled: e.target.checked });
                }}
                className="accent-[#E08E45]"
              />
              <span>Crossfade</span>
            </label>
            <input
              type="range"
              min={1}
              max={15}
              value={audioSnap.crossfadeSeconds}
              onChange={(e) => {
                const sec = Number(e.target.value);
                player.setCrossfadeSeconds(sec);
                saveSettings({ crossfadeSeconds: sec });
              }}
              className="studio-slider w-16"
              aria-label="Crossfade duration seconds"
            />
            <span className="font-mono tabular-nums text-[11px] w-6 text-[#D1D5DB]">
              {audioSnap.crossfadeSeconds}s
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => player.setMuted(!audioSnap.muted)}
              className="text-[#9CA3AF] hover:text-[#F3F4F6] transition-colors"
              aria-label={audioSnap.muted ? 'Unmute' : 'Mute'}
            >
              {audioSnap.muted || audioSnap.volume === 0 ? (
                <VolumeX className="w-4 h-4" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={100}
              value={audioSnap.muted ? 0 : Math.round(audioSnap.volume * 100)}
              onChange={(e) => {
                const v = Number(e.target.value) / 100;
                if (audioSnap.muted && v > 0) player.setMuted(false);
                player.setVolume(v);
                saveSettings({ volume: v });
              }}
              className="studio-slider w-24"
              aria-label="Master Volume"
            />
          </div>
        </div>
      </footer>

      {/* Floating "Add to…" Context Menu */}
      {addToMenu && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{ top: addToMenu.top, left: addToMenu.left }}
          className="fixed z-50 w-58 rounded-xl bg-[#151820] border border-white/15 shadow-2xl py-1.5 text-xs"
        >
          <div className="px-3 py-1.5 border-b border-white/[0.07] text-[#9CA3AF] truncate">
            {addToMenu.track.title}
          </div>

          <button
            type="button"
            onClick={() => {
              handleToggleFavorite(addToMenu.track);
              setAddToMenu(null);
            }}
            className="w-full text-left px-3 py-2 hover:bg-white/[0.06] text-[#F3F4F6] flex items-center justify-between"
          >
            <span>
              {playlists.isFavorite(addToMenu.track.id)
                ? 'Remove from Favorites'
                : 'Add to Favorites'}
            </span>
            <Heart className="w-3.5 h-3.5 text-[#E08E45]" />
          </button>

          <button
            type="button"
            onClick={() => {
              player.queueUpNext(addToMenu.track);
              showNotice(`Queued "${addToMenu.track.title}" up next`);
              setAddToMenu(null);
            }}
            className="w-full text-left px-3 py-2 hover:bg-white/[0.06] text-[#F3F4F6]"
          >
            Play Next (Up Next)
          </button>

          <button
            type="button"
            onClick={() => {
              player.queue.enqueue(addToMenu.track);
              setQueueSnap(player.getQueueSnapshot());
              showNotice(`Added "${addToMenu.track.title}" to Queue`);
              setAddToMenu(null);
            }}
            className="w-full text-left px-3 py-2 hover:bg-white/[0.06] text-[#F3F4F6]"
          >
            Add to End of Queue
          </button>

          {savedPlaylists.filter((p) => p.id !== FAVORITES_ID).length > 0 && (
            <div className="border-t border-white/[0.07] mt-1 pt-1">
              <div className="px-3 py-1 text-[11px] text-[#6B7280]">Add to playlist</div>
              {savedPlaylists
                .filter((p) => p.id !== FAVORITES_ID)
                .map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => {
                      const added = playlists.addTrack(pl.id, addToMenu.track);
                      setSavedPlaylists(playlists.list());
                      showNotice(
                        added
                          ? `Added to "${pl.name}"`
                          : `Already in "${pl.name}"`
                      );
                      setAddToMenu(null);
                    }}
                    className="w-full text-left px-3 py-1.5 hover:bg-white/[0.06] text-[#D1D5DB] truncate"
                  >
                    {pl.name}
                  </button>
                ))}
            </div>
          )}

          <div className="border-t border-white/[0.07] mt-1 pt-2 px-2.5 pb-1.5 flex items-center gap-1.5">
            <input
              type="text"
              value={menuNewListName}
              onChange={(e) => setMenuNewListName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && menuNewListName.trim()) {
                  const created = playlists.create(menuNewListName.trim(), [addToMenu.track]);
                  setSavedPlaylists(playlists.list());
                  showNotice(`Created "${created.name}" with track`);
                  setAddToMenu(null);
                }
              }}
              placeholder="New playlist…"
              className="flex-1 min-w-0 rounded bg-[#0B0C0E] border border-white/10 px-2 py-1 text-xs text-[#F3F4F6] focus:outline-none focus:border-[#E08E45]"
            />
            <button
              type="button"
              onClick={() => {
                if (!menuNewListName.trim()) return;
                const created = playlists.create(menuNewListName.trim(), [addToMenu.track]);
                setSavedPlaylists(playlists.list());
                showNotice(`Created "${created.name}" with track`);
                setAddToMenu(null);
              }}
              className="px-2 py-1 rounded bg-[#E08E45] text-[#0B0C0E] font-semibold"
            >
              Save
            </button>
          </div>
        </div>
      )}

      {/* Subtle Toast Notification */}
      {notice && (
        <div
          role="status"
          className={`fixed bottom-24 left-1/2 -translate-x-1/2 z-40 rounded-lg px-4 py-2.5 text-xs font-medium shadow-xl border ${
            notice.tone === 'error'
              ? 'bg-[#241214] border-red-500/30 text-red-200'
              : notice.tone === 'warning'
                ? 'bg-[#241C12] border-amber-500/30 text-amber-200'
                : 'bg-[#171A21] border-white/15 text-[#F3F4F6]'
          }`}
        >
          {notice.message}
        </div>
      )}
    </div>
  );
}
