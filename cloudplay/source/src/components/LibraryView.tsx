import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { translateUi, type UiLanguageCode } from '../i18n/translations';
import {
  AlertCircle,
  ArrowDownAZ,
  ArrowLeft,
  ArrowUpZA,
  AudioWaveform,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Disc3,
  ExternalLink,
  Film,
  FolderOpen,
  Globe,
  GripVertical,
  Headphones,
  HelpCircle,
  Image as ImageIcon,
  ImagePlus,
  ListMusic,
  ListOrdered,
  ListPlus,
  Loader2,
  Lock,
  MoreHorizontal,
  Music2,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  Repeat1,
  ScanSearch,
  Search,
  Send,
  Shuffle,
  Sparkles,
  StickyNote,
  Tag,
  Trash2,
  User,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import {
  formatAllowedTypesLabel,
  getAlbumGenreOverride,
  getTrackEffectiveGenre,
  getTrackManualGenreOverride,
  loadAllSonicProfiles,
  loadLibraryRandomizerPrefs,
  saveLibraryRandomizerPrefs,
  scanTrackAudioUrlSonicProfile,
  setAlbumGenreOverride,
  SONIC_TYPE_OPTIONS,
  SonicTrackType,
  SpecificSonicTrackType,
  subscribeLibraryRandomizerPrefs,
  subscribeSonicProfiles,
  toggleAllowedSonicType,
  trackMatchesAllowedType,
} from '../audio/sonicClassifier';
import { SonicGenreChooser } from './SonicGenreChooser';
import { PlayMode, RepeatMode } from '../queue/queue';
import {
  attachTrackDragGhost,
  clearActiveDraggedTrack,
  getActiveDraggedTrack,
  isTrackDragEvent,
  parseDraggedTrack,
  serializeDraggedTrack,
  setActiveDraggedTrack,
  setActiveDraggedTracks,
  subscribeDraggedTrack,
  TRACK_DRAG_MIME,
} from '../social/playlistAi';
import {
  FazeShareTarget,
  isProfileOnline,
  normalizeFazeHandle,
  PublicProfileDoc,
} from '../social/types';
import {
  CANONICAL_GENRES,
  CanonicalGenre,
  getTrackCleanGenre,
  hasUnknownOrGenericArtist,
  isGenreDrilldownEligible,
  isUntitledOrNumberedTrack,
} from '../sources/genres';
import { getTrackCreationTimestamp, getTrackCreationYear } from '../sources/audioMetadata';
import { deduplicateTracks } from '../sources/match';
import { normalizeSearchText, searchTracksSmart } from '../sources/search';
import { getTrackSourceBadge } from '../sources/sourceBadges';
import { Track } from '../sources/types';
import {
  ArtistPhotoMap,
  ArtistPhotoSize,
  fetchAlbumArtworkFromWeb,
  fetchArtistPhotoFromWeb,
  isGenericAlbumName,
  isGenericArtistName,
  loadAllAlbumArtwork,
  loadAllArtistPhotos,
  normalizeAlbumArtKey,
  normalizeArtistKey,
  resizeUploadedArtistImage,
  saveCustomArtistPhoto,
} from '../storage/artistArtworkStore';
import {
  LibraryNoteEntry,
  makeAlbumNoteKey,
  makeArtistNoteKey,
  makeTrackNoteKey,
  NativeLikeSyncRecord,
  PlaylistVisibility,
  SavedPlaylist,
} from '../storage/stores';
import { NoteEditorTarget } from './NoteEditorModal';
import { getFileManagerInfo } from '../utils/tauriWindow';

export type LibrarySubtab =
  | 'music'
  | 'playlists'
  | 'images'
  | 'all'
  | 'recent'
  | 'podcasts'
  | 'songs'
  | 'artists'
  | 'albums'
  | 'video'
  | 'genre'
  | 'untitled'
  | 'notes';

export type UiSizeMode = 'compact' | 'standard' | 'large';

function isPodcastTrack(t: Track): boolean {
  const src = String(t.sourceId || '').toLowerCase();
  if (src.includes('podcast') || src.includes('rss')) return true;
  const hay = `${t.genre || ''} ${t.album || ''} ${t.sourceName || ''} ${t.title || ''}`.toLowerCase();
  return /\b(podcast|podcasts|episode|ep\.?\s*\d+|talk\s*radio|interview|audiobook|spoken\s*word|lecture|broadcast|rss)\b/i.test(
    hay
  );
}

type ColumnSortKey = 'title' | 'artist' | 'album' | 'date';
type ColumnSortDir = 'asc' | 'desc' | 'random';
type SubtabSortMode = 'default' | 'date-desc' | 'date-asc' | 'alpha-asc' | 'alpha-desc' | 'shuffle';

function makeShuffleSeed(): number {
  return ((Date.now() & 0xffffffff) ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0 || 1;
}

function fisherYatesShuffle<T>(items: readonly T[], seed: number): T[] {
  const out = [...items];
  let s = seed >>> 0 || 1;
  const nextRand = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

interface LibraryViewProps {
  tracks: Track[];
  fullCatalog: Track[];
  allPlaylists: SavedPlaylist[];
  currentTrack: Track | null;
  isPlaying: boolean;
  searchQuery: string;
  searching: boolean;
  searchMatches?: Track[];
  onSelectSearchTrack?: (track: Track) => void;
  onQueueSearchTrackNext?: (track: Track) => void;
  activePlaylist: SavedPlaylist | null;
  sourceFilter: string | null;
  selectedArtist: string | null;
  selectedAlbum: string | null;
  isFavorite: (trackId: string) => boolean;
  nativeLikeSyncMap: Record<string, NativeLikeSyncRecord>;
  notesMap: Record<string, LibraryNoteEntry>;
  onSearchChange: (q: string) => void;
  onClearSourceFilter: () => void;
  onBackToLibrary: () => void;
  onSelectPlaylist: (playlistId: string) => void;
  onVisitArtist: (artistName: string, albumName?: string | null) => void;
  onClearArtistSelection: () => void;
  onPlayTrack: (track: Track, contextList?: Track[]) => void;
  onPlayAll: (
    tracks: Track[],
    meta?: { label?: string; kind?: 'album' | 'artist' | 'playlist' | 'list' }
  ) => void;
  onQueueTracks?: (
    tracks: Track[],
    meta?: { label?: string; kind?: 'album' | 'artist' | 'playlist' | 'list'; mode?: 'next' | 'end' }
  ) => void;
  onDeletePlaylist: (playlistId: string) => void;
  onCreatePlaylistTab: (name: string) => SavedPlaylist;
  onRenamePlaylistTab: (playlistId: string, name: string) => void;
  onAddTrackToPlaylist: (playlistId: string, track: Track, options?: { triggerAi?: boolean }) => void;
  onRemoveTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  onUsePlaylistAsQueue: (playlist: SavedPlaylist) => void;
  onTogglePlaylistVisibility?: (playlistId: string, visibility: PlaylistVisibility) => void;
  checkedSourcesCount: number;
  activeQueuePlaylistId?: string | null;
  aiMatchingTrackId?: string | null;
  onToggleFavorite: (track: Track) => void;
  onOpenAddToMenu: (track: Track, rect: DOMRect) => void;
  onOpenNoteEditor: (target: NoteEditorTarget) => void;
  onDeleteNote: (key: string) => void;
  onAddFilesClick: () => void;
  onOpenImage: (track: Track) => void;
  onResolveImageUrl: (track: Track) => Promise<string | null>;
  onSendToFaze: (target: FazeShareTarget) => void;
  onSendTracksToFaze?: (tracks: Track[]) => void;
  onAuditionTrack?: (track: Track) => void;
  auditionSeconds?: number;
  onNotify?: (message: string) => void;
  forcedSubtab?: LibrarySubtab;
  activeAccountName?: string | null;
  repeatMode?: RepeatMode;
  loopCount?: number;
  loopsRemaining?: number | null;
  inActiveJam?: boolean;
  onSetRepeatMode?: (mode: RepeatMode) => void;
  onSetLoopCount?: (count: number) => void;
  selectionLoopIds?: string[];
  onLoopSelectionInfinitely?: (tracks: Track[]) => void;
  onAddToLoopSelection?: (tracks: Track[]) => void;
  onReleaseSelectionLoop?: () => void;
  onEnqueueMoreLikeThis?: (tracks: Track[]) => void;
  onAddTracksToPlaylist?: (playlistId: string, tracks: Track[]) => void;
  onCreatePlaylistFromTracks?: (name: string, tracks: Track[]) => void;
  publicProfiles?: PublicProfileDoc[];
  myUid?: string | null;
  isUserOnline?: boolean;
  videoAdMode?: 'none' | 'playing' | 'full';
  adPlaying?: boolean;
  onSignInRequest?: () => void;
  onOpenProxyRoom?: (profile?: PublicProfileDoc) => void;
  layoutMode?: 'classic' | 'split';
  uiSizeMode?: UiSizeMode;
  onAddYouTubeLinks?: (rawInput: string, mode: 'play-now' | 'queue-next' | 'library-only') => Promise<boolean>;
  onSyncViewPlayhead?: (tracks: Track[], viewKind: 'audio' | 'video' | 'mixed') => void;
  onApplyOrderedQueue?: (orderedTracks: Track[], label: string) => void;
  playMode?: PlayMode;
  onApplyLibraryOrder?: (orderedTracks: Track[], randomized: boolean, label?: string) => void;
  onResolveTrackAudioUrl?: (
    track: Track
  ) => Promise<{ url: string; revokeOnCleanup?: boolean } | null>;
  suspectTrackCount?: number;
  onOpenTrackRecovery?: () => void;
  recentlyUpdatedPlaylistId?: string | null;
  onLocateTrackOnDrive?: (track: Track) => void;
  uiLanguage?: UiLanguageCode;
}

function formatDuration(sec?: number, isLive?: boolean): string {
  if (isLive) return 'LIVE';
  if (!sec || !Number.isFinite(sec)) return '—';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function formatDateShort(ms?: number): string {
  if (!ms || !Number.isFinite(ms)) return '—';
  try {
    return new Date(ms).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '—';
  }
}

function isImageTrack(t: Track): boolean {
  if (t.mediaKind === 'image') return true;
  return /^(JPG|JPEG|PNG|WEBP|GIF|BMP|SVG|AVIF|ICO|TIF|TIFF|HEIC|HEIF|IMAGE)$/i.test(t.format ?? '');
}

function isVideoTrack(t: Track): boolean {
  if (isImageTrack(t)) return false;
  if (t.mediaKind === 'video') return true;
  if (t.youtubeVideoId || t.youtubePlaylistId) return true;
  return /^(MP4|M4V|MOV|MKV|WEBM|OGV|AVI|WMV|FLV|F4V|MPG|MPEG|M2TS|MTS|TS|3GP|3G2|VOB|ASF|DIVX|RMVB|YOUTUBE|YT VIDEO|YT PLAYLIST)$/i.test(
    t.format ?? ''
  );
}

function isUntitledOrVariousTrack(t: Track): boolean {
  if (isUntitledOrNumberedTrack(t) || t.isVariousArtists) return true;
  if (hasUnknownOrGenericArtist(t.artist) || isGenericArtistName(t.artist)) return true;
  return false;
}

function artistInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function artistGradient(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  const h1 = Math.abs(hash) % 360;
  const h2 = (h1 + 38) % 360;
  return `linear-gradient(135deg, hsl(${h1} 36% 20%), hsl(${h2} 28% 12%))`;
}

export function getTrackOriginLabel(t: Track): { primary: string; secondary: string | null } {
  if (t.sourceOrigin) {
    const albumClean = (t.album || '').trim();
    const showAlbum =
      albumClean &&
      albumClean.toLowerCase() !== t.sourceOrigin.toLowerCase() &&
      albumClean.toLowerCase() !== t.sourceName.toLowerCase();
    return {
      primary: showAlbum ? albumClean : t.sourceOrigin,
      secondary: showAlbum ? t.sourceOrigin : t.sourceName,
    };
  }
  if (t.youtubePlaylistId) {
    return {
      primary: t.album || 'YouTube Playlist',
      secondary: 'YouTube Playlist',
    };
  }
  if (t.youtubeVideoId) {
    return {
      primary: t.album || 'YouTube Video',
      secondary: 'YouTube',
    };
  }
  const manualGenre = getTrackManualGenreOverride(t);
  const cleanGenre = manualGenre ?? getTrackCleanGenre(t);
  return {
    primary: (t.album || 'Singles & Loose Tracks').trim(),
    secondary: cleanGenre ?? t.sourceName,
  };
}

const PHOTO_SIZE_GRID: Record<ArtistPhotoSize, string> = {
  sm: 'grid-cols-2 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-8 gap-3',
  md: 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-4',
  lg: 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-5',
  xl: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6',
};

export function LibraryView({
  tracks,
  fullCatalog,
  allPlaylists,
  currentTrack,
  isPlaying,
  searchQuery,
  searching,
  searchMatches,
  onSelectSearchTrack,
  onQueueSearchTrackNext,
  activePlaylist,
  sourceFilter,
  selectedArtist,
  selectedAlbum,
  isFavorite,
  nativeLikeSyncMap,
  notesMap,
  onSearchChange,
  onClearSourceFilter,
  onBackToLibrary,
  onSelectPlaylist,
  onVisitArtist,
  onClearArtistSelection,
  onPlayTrack,
  onPlayAll,
  onQueueTracks,
  onDeletePlaylist,
  onCreatePlaylistTab,
  onRenamePlaylistTab,
  onAddTrackToPlaylist,
  onRemoveTrackFromPlaylist,
  onUsePlaylistAsQueue,
  onTogglePlaylistVisibility,
  checkedSourcesCount,
  activeQueuePlaylistId = null,
  aiMatchingTrackId = null,
  onToggleFavorite,
  onOpenAddToMenu,
  onOpenNoteEditor,
  onDeleteNote,
  onAddFilesClick,
  onOpenImage,
  onResolveImageUrl,
  onSendToFaze,
  onSendTracksToFaze,
  onAuditionTrack,
  auditionSeconds = 12,
  onNotify,
  forcedSubtab,
  activeAccountName,
  repeatMode = 'all',
  loopCount = 0,
  loopsRemaining = null,
  inActiveJam = false,
  onSetRepeatMode,
  onSetLoopCount,
  selectionLoopIds = [],
  onLoopSelectionInfinitely,
  onAddToLoopSelection,
  onReleaseSelectionLoop,
  onEnqueueMoreLikeThis,
  onAddTracksToPlaylist,
  onCreatePlaylistFromTracks,
  publicProfiles = [],
  myUid = null,
  isUserOnline = false,
  videoAdMode = 'none',
  adPlaying = false,
  onSignInRequest,
  onOpenProxyRoom,
  layoutMode = 'classic',
  uiSizeMode = 'standard',
  onAddYouTubeLinks,
  onSyncViewPlayhead,
  onApplyOrderedQueue,
  playMode = 'playlist',
  onApplyLibraryOrder,
  onResolveTrackAudioUrl,
  suspectTrackCount = 0,
  onOpenTrackRecovery,
  recentlyUpdatedPlaylistId = null,
  onLocateTrackOnDrive,
  uiLanguage = 'en',
}: LibraryViewProps) {
  const [subtab, setSubtab] = useState<LibrarySubtab>(forcedSubtab ?? 'music');
  const [recentlyQueuedKey, setRecentlyQueuedKey] = useState<string | null>(null);
  const recentlyQueuedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (recentlyQueuedTimerRef.current !== null) {
        window.clearTimeout(recentlyQueuedTimerRef.current);
      }
    };
  }, []);

  const triggerPlayAllWithFeedback = (
    list: Track[],
    feedbackKey: string,
    meta?: { label?: string; kind?: 'album' | 'artist' | 'playlist' | 'list' }
  ) => {
    onPlayAll(list, meta);
    setRecentlyQueuedKey(feedbackKey);
    if (recentlyQueuedTimerRef.current !== null) {
      window.clearTimeout(recentlyQueuedTimerRef.current);
    }
    recentlyQueuedTimerRef.current = window.setTimeout(() => {
      setRecentlyQueuedKey((cur) => (cur === feedbackKey ? null : cur));
      recentlyQueuedTimerRef.current = null;
    }, 2200);
  };

  const triggerQueueTracksWithFeedback = (
    list: Track[],
    feedbackKey: string,
    meta?: { label?: string; kind?: 'album' | 'artist' | 'playlist' | 'list'; mode?: 'next' | 'end' }
  ) => {
    if (onQueueTracks) {
      onQueueTracks(list, meta);
    } else if (onQueueSearchTrackNext) {
      const playable = list.filter((t) => !isImageTrack(t));
      for (let i = playable.length - 1; i >= 0; i--) {
        onQueueSearchTrackNext(playable[i]);
      }
    }
    setRecentlyQueuedKey(feedbackKey);
    if (recentlyQueuedTimerRef.current !== null) {
      window.clearTimeout(recentlyQueuedTimerRef.current);
    }
    recentlyQueuedTimerRef.current = window.setTimeout(() => {
      setRecentlyQueuedKey((cur) => (cur === feedbackKey ? null : cur));
      recentlyQueuedTimerRef.current = null;
    }, 2200);
  };
  const [selectedPlaylistTabId, setSelectedPlaylistTabId] = useState<string>(
    () => allPlaylists[0]?.id ?? 'favorites'
  );
  const [creatingTab, setCreatingTab] = useState(false);
  const [newTabName, setNewTabName] = useState('');
  const [renamingTabId, setRenamingTabId] = useState<string | null>(null);
  const [renameTabDraft, setRenameTabDraft] = useState('');
  const [playlistTabMenu, setPlaylistTabMenu] = useState<{
    playlist: SavedPlaylist;
    x: number;
    y: number;
  } | null>(null);
  const [dragOverPlaylistId, setDragOverPlaylistId] = useState<string | null>(null);
  const [dragOverNewPlaylist, setDragOverNewPlaylist] = useState(false);
  const [scrolledPastPlaylistTop, setScrolledPastPlaylistTop] = useState(false);
  const [isAnyTrackDragging, setIsAnyTrackDragging] = useState(false);
  const [playlistsFolded, setPlaylistsFolded] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('cloudplay_playlists_folded_v1') === 'true';
    } catch {
      return false;
    }
  });
  const setPlaylistsFoldedPersisted = (next: boolean) => {
    setPlaylistsFolded(next);
    try {
      window.localStorage.setItem('cloudplay_playlists_folded_v1', String(next));
    } catch {
      // Ignore storage quota errors
    }
  };
  const togglePlaylistsFolded = () => {
    setPlaylistsFolded((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('cloudplay_playlists_folded_v1', String(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };
  const [selectedGenre, setSelectedGenre] = useState<string | null>(null);
  const [noteFilter, setNoteFilter] = useState<'all' | 'track' | 'album' | 'artist'>('all');
  const [columnSortKey, setColumnSortKey] = useState<ColumnSortKey | null>(null);
  const [columnSortDir, setColumnSortDir] = useState<ColumnSortDir>('asc');
  const [columnSortSeed, setColumnSortSeed] = useState<number>(() => makeShuffleSeed());
  const [subtabSortMode, setSubtabSortMode] = useState<SubtabSortMode>('date-desc');
  const [subtabShuffleSeed, setSubtabShuffleSeed] = useState<number>(() => makeShuffleSeed());
  const [sonicRev, setSonicRev] = useState(0);
  const [randomizerPrefs, setRandomizerPrefs] = useState(() => loadLibraryRandomizerPrefs());
  const allowedTypes = randomizerPrefs.allowedTypes;
  const useSonicTrueType = randomizerPrefs.useSonicTrueType;
  const [libraryRandomizeOn, setLibraryRandomizeOn] = useState<boolean>(() => playMode === 'random');
  const [libraryShuffleSeed, setLibraryShuffleSeed] = useState<number>(() => makeShuffleSeed());
  const [scanningSonic, setScanningSonic] = useState<{
    active: boolean;
    done: number;
    total: number;
  }>({ active: false, done: 0, total: 0 });
  const scanAbortRef = useRef(false);
  const photoSize: ArtistPhotoSize =
    uiSizeMode === 'compact' ? 'sm' : uiSizeMode === 'large' ? 'lg' : 'md';
  const rowPadClass =
    uiSizeMode === 'compact' ? 'py-1.5' : uiSizeMode === 'large' ? 'py-3.5' : 'py-2.5';
  const thumbSizeClass =
    uiSizeMode === 'compact' ? 'w-7 h-7' : uiSizeMode === 'large' ? 'w-12 h-12' : 'w-9 h-9';
  const titleSizeClass =
    uiSizeMode === 'compact' ? 'text-xs' : uiSizeMode === 'large' ? 'text-base' : 'text-sm';
  const [artistPhotos, setArtistPhotos] = useState<ArtistPhotoMap>(() => loadAllArtistPhotos());
  const [webAlbumArtwork, setWebAlbumArtwork] = useState<ArtistPhotoMap>(() => loadAllAlbumArtwork());
  const albumCrawlAttemptedRef = useRef<Set<string>>(new Set());
  const albumCrawlRunningRef = useRef(false);
  const catalogForCrawlerRef = useRef<Track[]>([]);
  const [resolvedImageUrls, setResolvedImageUrls] = useState<Record<string, string>>({});
  const [fetchingWebPhotos, setFetchingWebPhotos] = useState(false);
  const [showItunesTip, setShowItunesTip] = useState(false);
  const [visibleCount, setVisibleCount] = useState(200);
  const [ytSearchAdding, setYtSearchAdding] = useState(false);
  const [searchDropdownOpen, setSearchDropdownOpen] = useState(false);
  const [searchHighlightIdx, setSearchHighlightIdx] = useState(0);
  const [searchDropdownFilter, setSearchDropdownFilter] = useState<'all' | 'artists' | 'albums' | 'songs'>('all');
  const [searchDropdownLayout, setSearchDropdownLayout] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
    isNarrow: boolean;
  } | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const [albumGenreMenuOpen, setAlbumGenreMenuOpen] = useState(false);
  const albumGenreMenuRef = useRef<HTMLDivElement | null>(null);

  // Shift Multi-Select + Marquee Drag Rectangle + Right-Click Selection Context Menu
  const [shiftHeld, setShiftHeld] = useState(false);
  const [selectedTrackIds, setSelectedTrackIds] = useState<string[]>([]);
  const [marqueeRect, setMarqueeRect] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const [selectionBox, setSelectionBox] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const [loopBox, setLoopBox] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const [selectionContextMenu, setSelectionContextMenu] = useState<{
    x: number;
    y: number;
    tracks: Track[];
  } | null>(null);
  const [showAddPlaylistSubmenu, setShowAddPlaylistSubmenu] = useState(false);
  const [creatingSelectionPlaylist, setCreatingSelectionPlaylist] = useState(false);
  const [selectionPlaylistName, setSelectionPlaylistName] = useState('');

  const uploadTargetArtistRef = useRef<string | null>(null);
  const artistFileInputRef = useRef<HTMLInputElement | null>(null);
  const listScrollRef = useRef<HTMLDivElement | null>(null);
  const selectionAnchorIdRef = useRef<string | null>(null);
  const marqueeActiveRef = useRef(false);
  const lastMarqueeEndAtRef = useRef(0);
  const marqueeStartRef = useRef<{ x: number; y: number } | null>(null);
  const marqueeBaseIdsRef = useRef<Set<string>>(new Set());

  // Refresh sonic classifications automatically when live FFT or batch audio DSP finishes a track
  useEffect(() => {
    const unsubProfiles = subscribeSonicProfiles(() => setSonicRev((r) => r + 1));
    const unsubPrefs = subscribeLibraryRandomizerPrefs((nextPrefs) => {
      setRandomizerPrefs(nextPrefs);
    });
    return () => {
      unsubProfiles();
      unsubPrefs();
    };
  }, []);

  // Keep Randomize / In Order button aligned with external transport playMode changes
  useEffect(() => {
    setLibraryRandomizeOn(playMode === 'random');
  }, [playMode]);

  useEffect(() => {
    if (forcedSubtab) {
      setSubtab(forcedSubtab);
    }
  }, [forcedSubtab]);

  // React to any track drag started from Queue, Now Playing, or Library so playlist drop targets reveal cleanly
  useEffect(() => {
    return subscribeDraggedTrack((active) => {
      setIsAnyTrackDragging(Boolean(active));
      if (!active) {
        setDragOverPlaylistId(null);
        setDragOverNewPlaylist(false);
      }
    });
  }, []);

  // Track Shift key so Shift+Drag starts marquee selection instead of native row drag
  useEffect(() => {
    let shiftDown = false;
    const isTypingTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      return (
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable
      );
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (isTypingTarget(e.target)) return;
      if (e.key === 'Shift') {
        if (!shiftDown) {
          shiftDown = true;
          setShiftHeld(true);
        }
      } else if (e.key === 'Escape') {
        selectionAnchorIdRef.current = null;
        setSelectionContextMenu((prev) => (prev ? null : prev));
        setShowAddPlaylistSubmenu((prev) => (prev ? false : prev));
        setCreatingSelectionPlaylist((prev) => (prev ? false : prev));
        setSelectedTrackIds((prev) => (prev.length > 0 ? [] : prev));
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift' && shiftDown) {
        shiftDown = false;
        setShiftHeld(false);
      }
    };
    const onBlur = () => {
      if (shiftDown) {
        shiftDown = false;
        setShiftHeld(false);
      }
      if (marqueeActiveRef.current) {
        marqueeActiveRef.current = false;
        setMarqueeRect(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  // Dismiss right-click menu on outside click (ignore right-click so right-clicking another track opens smoothly)
  useEffect(() => {
    if (!selectionContextMenu && !playlistTabMenu) return;
    const onDocDown = (e: MouseEvent) => {
      if (e.button === 2) return;
      const target = e.target as HTMLElement | null;
      if (
        target?.closest('[data-selection-context-menu="true"]') ||
        target?.closest('[data-playlist-tab-menu="true"]')
      ) {
        return;
      }
      setSelectionContextMenu(null);
      setPlaylistTabMenu(null);
      setShowAddPlaylistSubmenu(false);
      setCreatingSelectionPlaylist(false);
    };
    window.addEventListener('mousedown', onDocDown);
    return () => window.removeEventListener('mousedown', onDocDown);
  }, [selectionContextMenu, playlistTabMenu]);

  // Keep selected playlist tab valid if a playlist is deleted or added
  useEffect(() => {
    if (allPlaylists.length > 0 && !allPlaylists.some((p) => p.id === selectedPlaylistTabId)) {
      setSelectedPlaylistTabId(allPlaylists[0].id);
    }
  }, [allPlaylists, selectedPlaylistTabId]);

  useEffect(() => {
    setVisibleCount(200);
  }, [activePlaylist?.id, sourceFilter, subtab, selectedArtist, selectedAlbum, selectedGenre, columnSortKey, columnSortDir, columnSortSeed, subtabSortMode, subtabShuffleSeed]);

  // Decouple raw keystrokes from full App-tree re-renders so typing is always 60fps instant
  const [localSearchText, setLocalSearchText] = useState<string>(searchQuery);
  const searchDebounceRef = useRef<number | null>(null);
  const lastEmittedSearchRef = useRef<string>(searchQuery);

  useEffect(() => {
    if (searchQuery !== lastEmittedSearchRef.current) {
      lastEmittedSearchRef.current = searchQuery;
      setLocalSearchText(searchQuery);
    }
  }, [searchQuery]);

  useEffect(() => {
    return () => {
      if (searchDebounceRef.current !== null) {
        window.clearTimeout(searchDebounceRef.current);
      }
    };
  }, []);

  const commitSearchText = (nextVal: string, immediate = false) => {
    setLocalSearchText(nextVal);
    if (searchDebounceRef.current !== null) {
      window.clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }
    if (immediate || nextVal.trim().length === 0) {
      lastEmittedSearchRef.current = nextVal;
      onSearchChange(nextVal);
      return;
    }
    searchDebounceRef.current = window.setTimeout(() => {
      searchDebounceRef.current = null;
      lastEmittedSearchRef.current = nextVal;
      onSearchChange(nextVal);
    }, 85);
  };

  // Open search dropdown automatically whenever a search query is typed/updated; close on outside click
  useEffect(() => {
    if (searchQuery.trim().length > 0) {
      setSearchDropdownOpen(true);
      setSearchHighlightIdx(0);
      setSearchDropdownFilter('all');
    } else {
      setSearchDropdownOpen(false);
      setSearchHighlightIdx(0);
      setSearchDropdownFilter('all');
    }
  }, [searchQuery]);

  // Keep the portal-mounted search results dropdown clamped cleanly inside the viewport
  // so smaller or snapped windows never clip the left, right, or bottom edge.
  useEffect(() => {
    if (!searchDropdownOpen || searchQuery.trim().length === 0) {
      setSearchDropdownLayout(null);
      return;
    }

    const computeLayout = () => {
      const box = searchBoxRef.current;
      if (!box) return;
      const rect = box.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const margin = vw < 480 ? 8 : 12;
      const maxWidth = Math.max(240, vw - margin * 2);
      const preferredWidth = vw < 640 ? maxWidth : Math.min(560, maxWidth);
      const width = Math.min(preferredWidth, maxWidth);
      const alignedLeft = rect.right - width;
      const left = Math.max(margin, Math.min(alignedLeft, vw - width - margin));
      const top = Math.max(margin, Math.min(rect.bottom + 6, vh - 190));
      const availableBelow = vh - top - margin;
      const maxHeight = Math.max(180, Math.min(520, availableBelow));
      setSearchDropdownLayout({
        top,
        left,
        width,
        maxHeight,
        isNarrow: width < 470,
      });
    };

    computeLayout();
    window.addEventListener('resize', computeLayout);
    window.addEventListener('scroll', computeLayout, true);
    return () => {
      window.removeEventListener('resize', computeLayout);
      window.removeEventListener('scroll', computeLayout, true);
    };
  }, [searchDropdownOpen, searchQuery]);

  useEffect(() => {
    if (!searchDropdownOpen) return;
    const onDocDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (searchBoxRef.current && target && searchBoxRef.current.contains(target)) return;
      if (
        target?.closest('[data-search-dropdown="true"]') ||
        target?.closest('[data-selection-context-menu="true"]') ||
        target?.closest('[data-add-to-menu="true"]')
      ) {
        return;
      }
      setSearchDropdownOpen(false);
    };
    window.addEventListener('mousedown', onDocDown);
    return () => window.removeEventListener('mousedown', onDocDown);
  }, [searchDropdownOpen]);

  useEffect(() => {
    if (!albumGenreMenuOpen) return;
    const onDocDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (albumGenreMenuRef.current && target && albumGenreMenuRef.current.contains(target)) return;
      setAlbumGenreMenuOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAlbumGenreMenuOpen(false);
    };
    window.addEventListener('mousedown', onDocDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onDocDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [albumGenreMenuOpen]);

  useEffect(() => {
    setAlbumGenreMenuOpen(false);
  }, [selectedArtist, selectedAlbum]);

  // Reset sub-filters when switching to a specific playlist from sidebar
  useEffect(() => {
    if (activePlaylist) {
      setSubtab('all');
      setSelectedGenre(null);
    }
  }, [activePlaylist?.id]);

  // When an artist/album is selected from anywhere (Albums grid, Artist page, Track row, Now Playing bar, Queue, Search, or Playlist),
  // ensure we exit grid/notes views, clear genre sub-filters, and scroll straight to the Album/Artist header + tracks below.
  useEffect(() => {
    if (selectedArtist || selectedAlbum) {
      if (subtab === 'notes' || subtab === 'playlists' || subtab === 'images') {
        setSubtab(selectedAlbum ? 'albums' : 'artists');
      }
      if (selectedAlbum) {
        setSelectedGenre(null);
      }
      if (listScrollRef.current) {
        listScrollRef.current.scrollTop = 0;
      }
    }
  }, [selectedArtist, selectedAlbum, subtab]);

  // Defensive deduplication so double recordings never appear in library grids, artist/album pages, or genre drilldowns
  const uniqueTracks = useMemo(() => deduplicateTracks(tracks), [tracks]);
  // All added music pool (first "Music" subtab): includes every added audio track, stream, and YouTube music link (excludes still images)
  const allAddedMusicTracks = useMemo(
    () => deduplicateTracks(uniqueTracks.filter((t) => !isImageTrack(t))),
    [uniqueTracks]
  );
  // Dedicated deduplicated audio-only songs pool for the Songs category (excludes images & videos)
  const deduplicatedSongs = useMemo(
    () => deduplicateTracks(uniqueTracks.filter((t) => !isVideoTrack(t) && !isImageTrack(t))),
    [uniqueTracks]
  );
  // Catalog pool used for artist/album pages (full catalog so visiting an artist from a playlist shows ALL their albums)
  const catalogPool = useMemo(
    () => deduplicateTracks(fullCatalog.length > 0 ? fullCatalog : uniqueTracks),
    [fullCatalog, uniqueTracks]
  );

  const getNormalizedTrackFolder = useCallback((t: Track): string => {
    const raw = (t.sourceOrigin || '').trim();
    if (raw) return raw.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').toLowerCase();
    const rel = (t.localRelativePath || '').replace(/\\/g, '/').trim();
    const slash = rel.lastIndexOf('/');
    return slash > 0 ? rel.slice(0, slash).toLowerCase() : '';
  }, []);

  /**
   * Single source of truth for resolving every playable track belonging to an album.
   * Used by Search dropdown counts, Albums grid, Artist page, and the opened Album Window
   * so the displayed track count NEVER disagrees with the tracks shown in the Album Window.
   */
  const resolveAlbumTracksFromPool = useCallback(
    (pool: Track[], artist: string | null | undefined, album: string): Track[] => {
      const targetAlbumLower = album.trim().toLowerCase();
      if (!targetAlbumLower) return [];
      const isGenericAlbum =
        targetAlbumLower === 'singles & loose tracks' ||
        targetAlbumLower === 'untitled' ||
        targetAlbumLower === 'unknown album' ||
        targetAlbumLower === 'youtube video' ||
        targetAlbumLower === 'youtube playlist';

      const matchesAlbum = (t: Track) => {
        const alb = (t.album || 'Singles & Loose Tracks').trim().toLowerCase();
        if (alb === targetAlbumLower) return true;
        if (isGenericAlbum) return false;
        const orig = (t.sourceOrigin || '').trim().toLowerCase();
        const origLeaf = orig.split('/').pop() || '';
        const originPrimary = getTrackOriginLabel(t).primary.trim().toLowerCase();
        return (
          (orig.length > 0 && (orig === targetAlbumLower || origLeaf === targetAlbumLower)) ||
          (originPrimary.length > 0 && originPrimary === targetAlbumLower)
        );
      };

      const rawAllAlbumMatches = pool.filter(matchesAlbum);
      const nonImageAlbumMatches = rawAllAlbumMatches.filter((t) => !isImageTrack(t));
      const albumPool = nonImageAlbumMatches.length > 0 ? nonImageAlbumMatches : rawAllAlbumMatches;
      if (albumPool.length === 0) return [];

      const selectedArtistKey = artist ? normalizeArtistKey(artist) : '';
      const isVarious =
        !selectedArtistKey ||
        selectedArtistKey === 'various artists' ||
        selectedArtistKey === 'various' ||
        selectedArtistKey === 'unknown artist';

      let matched: Track[];
      if (isGenericAlbum) {
        matched = selectedArtistKey
          ? albumPool.filter(
              (t) => normalizeArtistKey(t.artist || 'Unknown Artist') === selectedArtistKey
            )
          : albumPool;
        if (matched.length === 0) matched = albumPool;
      } else if (isVarious) {
        matched = albumPool;
      } else {
        const directArtistMatches = albumPool.filter((t) => {
          const tKey = normalizeArtistKey(t.artist || 'Unknown Artist');
          return (
            tKey === selectedArtistKey ||
            tKey.includes(selectedArtistKey) ||
            selectedArtistKey.includes(tKey)
          );
        });
        if (directArtistMatches.length > 0) {
          // Include sibling tracks in the EXACT same local album folder even if one track has
          // a guest feature or un-tagged "Unknown Artist" so no album song appears erased.
          const matchedFolders = new Set<string>();
          for (const t of directArtistMatches) {
            const f = getNormalizedTrackFolder(t);
            if (f) matchedFolders.add(f);
          }
          if (matchedFolders.size > 0) {
            const directSet = new Set(directArtistMatches);
            matched = albumPool.filter((t) => {
              if (directSet.has(t)) return true;
              const f = getNormalizedTrackFolder(t);
              return Boolean(f && matchedFolders.has(f));
            });
          } else {
            matched = directArtistMatches;
          }
        } else {
          matched = albumPool;
        }
      }

      const seen = new Set<string>();
      const out: Track[] = [];
      for (const t of matched) {
        if (seen.has(t.id)) continue;
        seen.add(t.id);
        out.push(t);
      }
      return out;
    },
    [getNormalizedTrackFolder]
  );

  // Keep latest full catalog accessible to the proactive 10-minute album artwork crawler
  catalogForCrawlerRef.current = catalogPool;

  // Proactive periodic crawler: starts looking for artwork for the ~100 most recent un-imaged albums
  // every 10 minutes automatically regardless of whether any user search is initiated.
  const hasCatalogForCrawler = catalogPool.length > 0;
  useEffect(() => {
    if (!hasCatalogForCrawler) return;
    let cancelled = false;

    const runMostRecentAlbumArtworkBatch = async () => {
      if (cancelled || albumCrawlRunningRef.current) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const pool = catalogForCrawlerRef.current;
      if (pool.length === 0) return;

      const currentCache = loadAllAlbumArtwork();
      const albumMap = new Map<
        string,
        { key: string; artist: string; album: string; createdAt: number; addedAt: number; hasArt: boolean }
      >();

      for (const t of pool) {
        if (isImageTrack(t)) continue;
        const artist = (t.artist || 'Unknown Artist').trim();
        const album = (t.album || 'Singles & Loose Tracks').trim();
        if (isGenericAlbumName(album)) continue;
        const key = normalizeAlbumArtKey(artist, album);
        const createdTs = getTrackCreationTimestamp(t);
        const addedTs = t.addedAt ?? t.fileModifiedAt ?? 0;
        const hasArt = Boolean(t.artworkUrl || currentCache[key]);
        const existing = albumMap.get(key);
        if (!existing) {
          albumMap.set(key, { key, artist, album, createdAt: createdTs, addedAt: addedTs, hasArt });
        } else {
          if (hasArt) existing.hasArt = true;
          if (createdTs > existing.createdAt) existing.createdAt = createdTs;
          if (addedTs > existing.addedAt) existing.addedAt = addedTs;
        }
      }

      const targets = Array.from(albumMap.values())
        .filter((alb) => !alb.hasArt && !albumCrawlAttemptedRef.current.has(alb.key))
        .sort((a, b) => {
          if (b.createdAt !== a.createdAt) return b.createdAt - a.createdAt;
          return b.addedAt - a.addedAt;
        })
        .slice(0, 100);

      if (targets.length === 0) return;

      albumCrawlRunningRef.current = true;
      try {
        for (let i = 0; i < targets.length; i++) {
          if (cancelled) break;
          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') break;
          const target = targets[i];
          albumCrawlAttemptedRef.current.add(target.key);
          const url = await fetchAlbumArtworkFromWeb(target.artist, target.album);
          if (url && !cancelled) {
            setWebAlbumArtwork((prev) => (prev[target.key] === url ? prev : { ...prev, [target.key]: url }));
          }
          if (i + 1 < targets.length) {
            await new Promise<void>((resolve) => window.setTimeout(resolve, 320));
          }
        }
      } finally {
        albumCrawlRunningRef.current = false;
      }
    };

    const kickoffTimer = window.setTimeout(() => {
      void runMostRecentAlbumArtworkBatch();
    }, 3500);
    const intervalTimer = window.setInterval(() => {
      void runMostRecentAlbumArtworkBatch();
    }, 600_000); // Every 10 minutes

    return () => {
      cancelled = true;
      window.clearTimeout(kickoffTimer);
      window.clearInterval(intervalTimer);
    };
  }, [hasCatalogForCrawler]);

  // Aggregate unique artists with counts, album counts, last-album creation date, representative artwork, and exception flags
  const artistEntries = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string;
        key: string;
        tracks: Track[];
        albumNames: Set<string>;
        albumCreatedMap: Map<string, number>;
        sources: Set<string>;
        fallbackArtwork?: string;
        isSpecial: boolean;
        lastAlbumCreatedAt: number;
        lastAlbumYear?: number;
      }
    >();
    for (const t of uniqueTracks) {
      const label = (t.artist || 'Unknown Artist').trim();
      const key = normalizeArtistKey(label);
      const albumName = (t.album || 'Singles & Loose Tracks').trim();
      const albumArtKey = normalizeAlbumArtKey(label, albumName);
      const artCandidate = t.artworkUrl || webAlbumArtwork[albumArtKey];
      const trackCreatedTs = getTrackCreationTimestamp(t);
      let entry = map.get(key);
      if (!entry) {
        entry = {
          name: label,
          key,
          tracks: [],
          albumNames: new Set<string>(),
          albumCreatedMap: new Map<string, number>(),
          sources: new Set<string>(),
          fallbackArtwork: artCandidate,
          isSpecial:
            hasUnknownOrGenericArtist(label) ||
            isGenericArtistName(label) ||
            Boolean(t.isVariousArtists || isUntitledOrNumberedTrack(t)),
          lastAlbumCreatedAt: 0,
        };
        map.set(key, entry);
      }
      entry.tracks.push(t);
      entry.albumNames.add(albumName);
      const albumKeyLower = albumName.toLowerCase();
      const prevAlbTs = entry.albumCreatedMap.get(albumKeyLower) ?? 0;
      if (trackCreatedTs > prevAlbTs) {
        entry.albumCreatedMap.set(albumKeyLower, trackCreatedTs);
      }
      entry.sources.add(t.sourceName);
      if (!entry.fallbackArtwork && artCandidate) {
        entry.fallbackArtwork = artCandidate;
      }
    }
    const entries = Array.from(map.values()).map((entry) => {
      let lastAlbumCreatedAt = 0;
      for (const ts of entry.albumCreatedMap.values()) {
        if (ts > lastAlbumCreatedAt) lastAlbumCreatedAt = ts;
      }
      const lastAlbumYear =
        lastAlbumCreatedAt > 0 ? new Date(lastAlbumCreatedAt).getUTCFullYear() : undefined;
      return { ...entry, lastAlbumCreatedAt, lastAlbumYear };
    });
    if (subtabSortMode === 'shuffle') {
      return fisherYatesShuffle(entries, subtabShuffleSeed);
    }
    if (subtabSortMode === 'date-desc' || subtabSortMode === 'default') {
      return entries.sort((a, b) => {
        if (b.lastAlbumCreatedAt !== a.lastAlbumCreatedAt) {
          return b.lastAlbumCreatedAt - a.lastAlbumCreatedAt;
        }
        if (a.isSpecial !== b.isSpecial) return a.isSpecial ? 1 : -1;
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });
      });
    }
    if (subtabSortMode === 'date-asc') {
      return entries.sort((a, b) => {
        const aHas = a.lastAlbumCreatedAt > 0;
        const bHas = b.lastAlbumCreatedAt > 0;
        if (aHas !== bHas) return aHas ? -1 : 1;
        if (a.lastAlbumCreatedAt !== b.lastAlbumCreatedAt) {
          return a.lastAlbumCreatedAt - b.lastAlbumCreatedAt;
        }
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });
      });
    }
    if (subtabSortMode === 'alpha-desc') {
      return entries.sort((a, b) =>
        b.name.localeCompare(a.name, undefined, { sensitivity: 'base', numeric: true })
      );
    }
    return entries.sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true })
    );
  }, [uniqueTracks, webAlbumArtwork, subtabSortMode, subtabShuffleSeed]);

  // Aggregate ALL albums across current tracks for the Albums subtab (with creation date & year)
  const allAlbums = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        name: string;
        artist: string;
        tracks: Track[];
        sources: Set<string>;
        artworkUrl?: string;
        createdAt: number;
        releaseYear?: number;
      }
    >();
    for (const t of uniqueTracks) {
      if (isImageTrack(t)) continue;
      const artist = (t.artist || 'Unknown Artist').trim();
      const albumName = (t.album || 'Singles & Loose Tracks').trim();
      const folderNorm = getNormalizedTrackFolder(t);
      const isGeneric =
        albumName.toLowerCase() === 'singles & loose tracks' ||
        albumName.toLowerCase() === 'local imports' ||
        albumName.toLowerCase() === 'unknown album';
      const key =
        !isGeneric && folderNorm && t.sourceId === 'local'
          ? `folder:${folderNorm}::${albumName.toLowerCase()}`
          : `${normalizeArtistKey(artist)}::${albumName.toLowerCase()}`;
      const artKey = normalizeAlbumArtKey(artist, albumName);
      const artCandidate = t.artworkUrl || webAlbumArtwork[artKey];
      const trackCreatedTs = getTrackCreationTimestamp(t);
      const trackYear = getTrackCreationYear(t);
      let entry = map.get(key);
      if (!entry) {
        entry = {
          key,
          name: albumName,
          artist,
          tracks: [],
          sources: new Set<string>(),
          artworkUrl: artCandidate,
          createdAt: trackCreatedTs,
          releaseYear: trackYear,
        };
        map.set(key, entry);
      } else if (hasUnknownOrGenericArtist(entry.artist) && !hasUnknownOrGenericArtist(artist)) {
        entry.artist = artist;
      }
      if (!entry.tracks.some((existing) => existing.id === t.id)) {
        entry.tracks.push(t);
      }
      entry.sources.add(t.sourceOrigin || t.sourceName);
      if (!entry.artworkUrl && artCandidate) entry.artworkUrl = artCandidate;
      if (trackCreatedTs > entry.createdAt) {
        entry.createdAt = trackCreatedTs;
        if (trackYear) entry.releaseYear = trackYear;
      } else if (!entry.releaseYear && trackYear) {
        entry.releaseYear = trackYear;
      }
    }
    const entries = Array.from(map.values());
    if (subtabSortMode === 'shuffle') {
      return fisherYatesShuffle(entries, subtabShuffleSeed);
    }
    if (subtabSortMode === 'date-desc' || subtabSortMode === 'default') {
      return entries.sort((a, b) => {
        if (b.createdAt !== a.createdAt) return b.createdAt - a.createdAt;
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });
      });
    }
    if (subtabSortMode === 'date-asc') {
      return entries.sort((a, b) => {
        const aHas = a.createdAt > 0;
        const bHas = b.createdAt > 0;
        if (aHas !== bHas) return aHas ? -1 : 1;
        if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });
      });
    }
    if (subtabSortMode === 'alpha-desc') {
      return entries.sort((a, b) =>
        b.name.localeCompare(a.name, undefined, { sensitivity: 'base', numeric: true })
      );
    }
    return entries.sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true })
    );
  }, [uniqueTracks, webAlbumArtwork, subtabSortMode, subtabShuffleSeed, getNormalizedTrackFolder]);

  // Strict genre-eligible pool: excludes numbered/untitled files, unknown artists, images, and uncategorized files;
  // when True Sonic Detection is active, also respects acoustic DSP & Ambient-rescue fingerprints!
  const genreEligibleTracks = useMemo(() => {
    void sonicRev;
    return uniqueTracks.filter(
      (t) =>
        !isImageTrack(t) &&
        !isVideoTrack(t) &&
        (Boolean(getTrackManualGenreOverride(t)) ||
          isGenreDrilldownEligible(t) ||
          (useSonicTrueType &&
            !isUntitledOrNumberedTrack(t) &&
            Boolean(getTrackEffectiveGenre(t, true))))
    );
  }, [uniqueTracks, useSonicTrueType, sonicRev]);

  const excludedFromGenreCount = useMemo(
    () =>
      uniqueTracks.filter(
        (t) => !isImageTrack(t) && !isVideoTrack(t) && !genreEligibleTracks.includes(t)
      ).length,
    [uniqueTracks, genreEligibleTracks]
  );

  // Aggregate strict canonical genres using true sonic classification when enabled (tracks latest creation date per genre)
  const genreEntries = useMemo(() => {
    void sonicRev;
    const stats = new Map<string, { count: number; latestCreatedAt: number }>();
    for (const t of genreEligibleTracks) {
      const g = getTrackEffectiveGenre(t, useSonicTrueType);
      if (!g) continue;
      const ts = getTrackCreationTimestamp(t);
      const cur = stats.get(g);
      if (!cur) {
        stats.set(g, { count: 1, latestCreatedAt: ts });
      } else {
        cur.count += 1;
        if (ts > cur.latestCreatedAt) cur.latestCreatedAt = ts;
      }
    }
    const items = Array.from(stats.entries());
    if (subtabSortMode === 'shuffle') {
      return fisherYatesShuffle(items, subtabShuffleSeed).map(([g, s]) => [g, s.count] as [string, number]);
    }
    if (subtabSortMode === 'date-desc' || subtabSortMode === 'default') {
      return items
        .sort((a, b) => {
          if (b[1].latestCreatedAt !== a[1].latestCreatedAt) {
            return b[1].latestCreatedAt - a[1].latestCreatedAt;
          }
          return b[1].count - a[1].count;
        })
        .map(([g, s]) => [g, s.count] as [string, number]);
    }
    if (subtabSortMode === 'date-asc') {
      return items
        .sort((a, b) => {
          const aHas = a[1].latestCreatedAt > 0;
          const bHas = b[1].latestCreatedAt > 0;
          if (aHas !== bHas) return aHas ? -1 : 1;
          if (a[1].latestCreatedAt !== b[1].latestCreatedAt) {
            return a[1].latestCreatedAt - b[1].latestCreatedAt;
          }
          return a[0].localeCompare(b[0], undefined, { sensitivity: 'base', numeric: true });
        })
        .map(([g, s]) => [g, s.count] as [string, number]);
    }
    if (subtabSortMode === 'alpha-asc') {
      return items
        .sort((a, b) => a[0].localeCompare(b[0], undefined, { sensitivity: 'base', numeric: true }))
        .map(([g, s]) => [g, s.count] as [string, number]);
    }
    if (subtabSortMode === 'alpha-desc') {
      return items
        .sort((a, b) => b[0].localeCompare(a[0], undefined, { sensitivity: 'base', numeric: true }))
        .map(([g, s]) => [g, s.count] as [string, number]);
    }
    return items.sort((a, b) => b[1].count - a[1].count).map(([g, s]) => [g, s.count] as [string, number]);
  }, [genreEligibleTracks, useSonicTrueType, sonicRev, subtabSortMode, subtabShuffleSeed]);

  // Reset selectedGenre if that genre bucket is no longer present after refresh/filter changes
  useEffect(() => {
    if (selectedGenre && !genreEntries.some(([g]) => g === selectedGenre)) {
      setSelectedGenre(null);
    }
  }, [selectedGenre, genreEntries]);

  // Aggregate ALL albums & tracks for the currently selected artist across the full catalog
  const selectedArtistTracks = useMemo(() => {
    if (!selectedArtist) return [];
    const artistKey = normalizeArtistKey(selectedArtist);
    return catalogPool.filter((t) => normalizeArtistKey(t.artist || 'Unknown Artist') === artistKey);
  }, [catalogPool, selectedArtist]);

  const artistAlbums = useMemo(() => {
    if (!selectedArtist) return [];
    const map = new Map<
      string,
      { name: string; tracks: Track[]; sources: Set<string>; artworkUrl?: string; createdAt: number; releaseYear?: number }
    >();
    for (const t of selectedArtistTracks) {
      if (isImageTrack(t)) continue;
      const albumName = (t.album || 'Singles & Loose Tracks').trim();
      const artCandidate = t.artworkUrl || webAlbumArtwork[normalizeAlbumArtKey(selectedArtist, albumName)];
      const createdTs = getTrackCreationTimestamp(t);
      const trackYear = getTrackCreationYear(t);
      let entry = map.get(albumName);
      if (!entry) {
        entry = {
          name: albumName,
          tracks: [],
          sources: new Set<string>(),
          artworkUrl: artCandidate,
          createdAt: createdTs,
          releaseYear: trackYear,
        };
        map.set(albumName, entry);
      }
      if (!entry.tracks.some((existing) => existing.id === t.id)) {
        entry.tracks.push(t);
      }
      entry.sources.add(t.sourceOrigin || t.sourceName);
      if (!entry.artworkUrl && artCandidate) entry.artworkUrl = artCandidate;
      if (createdTs > entry.createdAt) {
        entry.createdAt = createdTs;
        if (trackYear) entry.releaseYear = trackYear;
      } else if (!entry.releaseYear && trackYear) {
        entry.releaseYear = trackYear;
      }
    }
    const entries = Array.from(map.values());
    if (subtabSortMode === 'date-asc') {
      return entries.sort((a, b) => {
        const aHas = a.createdAt > 0;
        const bHas = b.createdAt > 0;
        if (aHas !== bHas) return aHas ? -1 : 1;
        return a.createdAt - b.createdAt || a.name.localeCompare(b.name);
      });
    }
    if (subtabSortMode === 'alpha-asc') {
      return entries.sort((a, b) => a.name.localeCompare(b.name));
    }
    if (subtabSortMode === 'alpha-desc') {
      return entries.sort((a, b) => b.name.localeCompare(a.name));
    }
    return entries.sort((a, b) => b.createdAt - a.createdAt || a.name.localeCompare(b.name));
  }, [selectedArtist, selectedArtistTracks, webAlbumArtwork, subtabSortMode]);

  const selectedArtistSources = useMemo(() => {
    const s = new Set<string>();
    for (const t of selectedArtistTracks) s.add(t.sourceName);
    return Array.from(s);
  }, [selectedArtistTracks]);

  // Live dropdown matches listed directly from the search bar (never disturbs main view, queue, or tab)
  const trimmedSearch = searchQuery.trim();
  const hasSearchQuery = trimmedSearch.length > 0;
  const isPastedYouTubeLink =
    hasSearchQuery &&
    (/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch|playlist|shorts|live|embed)|music\.youtube\.com\/)/i.test(
      trimmedSearch
    ) ||
      /^(?:PL|OLAK5uy_|UU|LL|RD|FL)[a-zA-Z0-9_-]{6,120}$/.test(trimmedSearch));

  const dropdownSearchResults = useMemo(() => {
    if (!hasSearchQuery || isPastedYouTubeLink) return [];
    if (searchMatches) return searchMatches;
    const pool =
      forcedSubtab === 'images'
        ? catalogPool.filter((t) => isImageTrack(t))
        : catalogPool.filter((t) => !isImageTrack(t));
    return searchTracksSmart(pool, trimmedSearch, 60);
  }, [hasSearchQuery, isPastedYouTubeLink, searchMatches, forcedSubtab, catalogPool, trimmedSearch]);

  // Matching Artists surfaced right at the top of the search dropdown so searching an artist
  // and clicking them opens their Artist Page directly (never triggering the queue!)
  const dropdownMatchingArtists = useMemo(() => {
    if (!hasSearchQuery || isPastedYouTubeLink || forcedSubtab === 'images') return [];
    const qLower = trimmedSearch.toLowerCase();
    const map = new Map<
      string,
      {
        name: string;
        key: string;
        trackCount: number;
        albumNames: Set<string>;
        artworkUrl?: string;
        score: number;
      }
    >();
    const seenTrackIds = new Set<string>();

    const considerTrack = (t: Track) => {
      if (isImageTrack(t)) return;
      if (seenTrackIds.has(t.id)) return;
      seenTrackIds.add(t.id);
      const rawArtist = (t.artist || '').trim();
      if (!rawArtist) return;
      const lower = rawArtist.toLowerCase();
      let score = 0;
      if (lower === qLower) score = 3;
      else if (lower.startsWith(qLower)) score = 2;
      else if (lower.includes(qLower)) score = 1;
      else return;

      const key = normalizeArtistKey(rawArtist);
      let entry = map.get(key);
      if (!entry) {
        entry = {
          name: rawArtist,
          key,
          trackCount: 0,
          albumNames: new Set<string>(),
          artworkUrl: t.artworkUrl,
          score,
        };
        map.set(key, entry);
      } else if (score > entry.score) {
        entry.score = score;
      }
      entry.trackCount += 1;
      entry.albumNames.add((t.album || 'Singles & Loose Tracks').trim());
      if (!entry.artworkUrl && t.artworkUrl) {
        entry.artworkUrl = t.artworkUrl;
      }
    };

    for (let i = 0; i < catalogPool.length; i++) {
      considerTrack(catalogPool[i]);
    }
    for (let i = 0; i < dropdownSearchResults.length; i++) {
      considerTrack(dropdownSearchResults[i]);
    }

    return Array.from(map.values())
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        if (b.trackCount !== a.trackCount) return b.trackCount - a.trackCount;
        return a.name.localeCompare(b.name);
      })
      .slice(0, 6);
  }, [hasSearchQuery, isPastedYouTubeLink, forcedSubtab, trimmedSearch, catalogPool, dropdownSearchResults]);

  // Pre-indexed map of lowercase album name -> tracks (built once per catalog change for O(1) search lookup)
  const catalogTracksByAlbumLower = useMemo(() => {
    const map = new Map<string, Track[]>();
    for (let i = 0; i < catalogPool.length; i++) {
      const t = catalogPool[i];
      if (isImageTrack(t)) continue;
      const albLower = (t.album || '').trim().toLowerCase();
      if (!albLower || albLower === 'singles & loose tracks') continue;
      const bucket = map.get(albLower);
      if (bucket) bucket.push(t);
      else map.set(albLower, [t]);
    }
    return map;
  }, [catalogPool]);

  // Matching Albums surfaced in the search dropdown — resolved through the exact same
  // resolveAlbumTracksFromPool() helper as the Album Window so counts ALWAYS match 1-to-1,
  // using O(1) album bucket lookups and bounding to top candidates so keystrokes stay <1ms.
  const dropdownMatchingAlbums = useMemo(() => {
    if (!hasSearchQuery || isPastedYouTubeLink || forcedSubtab === 'images') return [];
    const qLower = trimmedSearch.toLowerCase();
    const candidates = new Map<
      string,
      {
        key: string;
        name: string;
        albLower: string;
        artist: string;
        artworkUrl?: string;
        score: number;
        fromCatalog: boolean;
        remoteTracks: Track[];
      }
    >();

    const considerTrack = (t: Track, fromCatalog: boolean) => {
      if (isImageTrack(t)) return;
      const rawAlbum = (t.album || '').trim();
      if (!rawAlbum || rawAlbum.toLowerCase() === 'singles & loose tracks') return;
      const rawArtist = (t.artist || 'Unknown Artist').trim();
      const albLower = rawAlbum.toLowerCase();
      const artLower = rawArtist.toLowerCase();
      let score = 0;
      if (albLower === qLower) score = 5;
      else if (albLower.startsWith(qLower)) score = 4;
      else if (albLower.includes(qLower)) score = 3;
      else if (artLower === qLower) score = 2;
      else if (artLower.startsWith(qLower) || artLower.includes(qLower)) score = 1;
      else return;

      const folderNorm = getNormalizedTrackFolder(t);
      const key =
        fromCatalog && folderNorm && t.sourceId === 'local'
          ? `folder:${folderNorm}::${albLower}`
          : `${normalizeArtistKey(rawArtist)}::${albLower}`;
      let entry = candidates.get(key);
      if (!entry) {
        entry = {
          key,
          name: rawAlbum,
          albLower,
          artist: rawArtist,
          artworkUrl: t.artworkUrl || webAlbumArtwork[normalizeAlbumArtKey(rawArtist, rawAlbum)],
          score,
          fromCatalog,
          remoteTracks: [],
        };
        candidates.set(key, entry);
      } else {
        if (score > entry.score) entry.score = score;
        if (fromCatalog) entry.fromCatalog = true;
        if (hasUnknownOrGenericArtist(entry.artist) && !hasUnknownOrGenericArtist(rawArtist)) {
          entry.artist = rawArtist;
        }
        if (!entry.artworkUrl && t.artworkUrl) {
          entry.artworkUrl = t.artworkUrl;
        }
      }
      if (!fromCatalog && !entry.remoteTracks.some((existing) => existing.id === t.id)) {
        entry.remoteTracks.push(t);
      }
    };

    for (let i = 0; i < catalogPool.length; i++) {
      considerTrack(catalogPool[i], true);
    }
    for (let i = 0; i < dropdownSearchResults.length; i++) {
      considerTrack(dropdownSearchResults[i], false);
    }

    // Sort candidates FIRST and only resolve the top 18 albums (we display top 6)
    const topCandidates = Array.from(candidates.values())
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return a.name.localeCompare(b.name);
      })
      .slice(0, 18);

    // Resolve each top album's exact playable tracks via its O(1) album bucket
    const resolvedBySignature = new Map<
      string,
      {
        key: string;
        name: string;
        artist: string;
        tracks: Track[];
        artworkUrl?: string;
        score: number;
      }
    >();

    for (const cand of topCandidates) {
      const bucket = catalogTracksByAlbumLower.get(cand.albLower) ?? [];
      const catalogTracks =
        bucket.length > 0 ? resolveAlbumTracksFromPool(bucket, cand.artist, cand.name) : [];
      const resolvedTracks =
        catalogTracks.length > 0
          ? catalogTracks
          : resolveAlbumTracksFromPool(cand.remoteTracks, cand.artist, cand.name);
      if (resolvedTracks.length === 0) continue;

      const sig = resolvedTracks
        .map((t) => t.id)
        .sort()
        .join('|');
      const artworkUrl =
        cand.artworkUrl ||
        resolvedTracks.find((t) => t.artworkUrl)?.artworkUrl ||
        webAlbumArtwork[normalizeAlbumArtKey(cand.artist, cand.name)];

      const existing = resolvedBySignature.get(sig);
      if (!existing) {
        resolvedBySignature.set(sig, {
          key: cand.key,
          name: cand.name,
          artist: cand.artist,
          tracks: resolvedTracks,
          artworkUrl,
          score: cand.score,
        });
      } else {
        if (cand.score > existing.score) existing.score = cand.score;
        if (hasUnknownOrGenericArtist(existing.artist) && !hasUnknownOrGenericArtist(cand.artist)) {
          existing.artist = cand.artist;
        }
        if (!existing.artworkUrl && artworkUrl) existing.artworkUrl = artworkUrl;
      }
    }

    return Array.from(resolvedBySignature.values())
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        if (b.tracks.length !== a.tracks.length) return b.tracks.length - a.tracks.length;
        return a.name.localeCompare(b.name);
      })
      .slice(0, 6);
  }, [
    hasSearchQuery,
    isPastedYouTubeLink,
    forcedSubtab,
    trimmedSearch,
    catalogPool,
    catalogTracksByAlbumLower,
    dropdownSearchResults,
    getNormalizedTrackFolder,
    resolveAlbumTracksFromPool,
    webAlbumArtwork,
  ]);

  // Determine which search category the user is currently browsing under so it is promoted
  // to the top of the dropdown and highlighted as the primary click target.
  const activeSearchCategory: 'artists' | 'albums' | 'songs' = useMemo(() => {
    if (selectedAlbum) return 'albums';
    if (selectedArtist) return 'artists';
    if (subtab === 'artists') return 'artists';
    if (subtab === 'albums') return 'albums';
    return 'songs';
  }, [selectedAlbum, selectedArtist, subtab]);

  const orderedSearchSections = useMemo(() => {
    const order: Array<'artists' | 'albums' | 'songs'> =
      activeSearchCategory === 'artists'
        ? ['artists', 'albums', 'songs']
        : activeSearchCategory === 'albums'
          ? ['albums', 'artists', 'songs']
          : ['songs', 'albums', 'artists'];

    return order.filter((kind) => {
      if (kind === 'artists') return dropdownMatchingArtists.length > 0;
      if (kind === 'albums') return dropdownMatchingAlbums.length > 0;
      return dropdownSearchResults.length > 0;
    });
  }, [
    activeSearchCategory,
    dropdownMatchingArtists.length,
    dropdownMatchingAlbums.length,
    dropdownSearchResults.length,
  ]);

  const visibleSearchSections = useMemo(() => {
    if (
      searchDropdownFilter !== 'all' &&
      orderedSearchSections.includes(searchDropdownFilter)
    ) {
      return [searchDropdownFilter];
    }
    return orderedSearchSections;
  }, [orderedSearchSections, searchDropdownFilter]);

  const flatDropdownItems = useMemo(() => {
    const items: Array<
      | { kind: 'artist'; artist: (typeof dropdownMatchingArtists)[number] }
      | { kind: 'album'; album: (typeof dropdownMatchingAlbums)[number] }
      | { kind: 'song'; track: Track }
    > = [];
    for (const sec of visibleSearchSections) {
      if (sec === 'artists') {
        for (const artist of dropdownMatchingArtists) {
          items.push({ kind: 'artist', artist });
        }
      } else if (sec === 'albums') {
        for (const album of dropdownMatchingAlbums) {
          items.push({ kind: 'album', album });
        }
      } else {
        for (const track of dropdownSearchResults) {
          items.push({ kind: 'song', track });
        }
      }
    }
    return items;
  }, [visibleSearchSections, dropdownMatchingArtists, dropdownMatchingAlbums, dropdownSearchResults]);

  // Keep the first item in the active highlighted category selected whenever search text or tab changes
  useEffect(() => {
    setSearchHighlightIdx(0);
  }, [trimmedSearch, activeSearchCategory, searchDropdownFilter]);

  // Scroll back to top whenever an Artist or Album page is opened so the Artist Page header is immediately visible
  useEffect(() => {
    if (selectedArtist && listScrollRef.current) {
      listScrollRef.current.scrollTop = 0;
    }
  }, [selectedArtist, selectedAlbum]);

  const sortListByColumn = (
    sourceList: Track[],
    key: ColumnSortKey | null,
    dir: ColumnSortDir,
    seed: number
  ): Track[] => {
    if (!key) return sourceList;
    if (dir === 'random') {
      return fisherYatesShuffle(sourceList, seed);
    }
    const mult = dir === 'desc' ? -1 : 1;
    return [...sourceList].sort((a, b) => {
      if (key === 'date') {
        const aTs =
          subtab === 'recent'
            ? (a.addedAt ?? a.fileModifiedAt ?? 0)
            : getTrackCreationTimestamp(a);
        const bTs =
          subtab === 'recent'
            ? (b.addedAt ?? b.fileModifiedAt ?? 0)
            : getTrackCreationTimestamp(b);
        if (aTs !== bTs) return (aTs - bTs) * mult;
        return (a.title || '').localeCompare(b.title || '', undefined, { sensitivity: 'base', numeric: true });
      }
      if (key === 'artist') {
        const cmp = (a.artist || '').localeCompare(b.artist || '', undefined, { sensitivity: 'base', numeric: true });
        if (cmp !== 0) return cmp * mult;
        return (a.title || '').localeCompare(b.title || '', undefined, { sensitivity: 'base', numeric: true }) * mult;
      }
      if (key === 'album') {
        const cmp = (a.album || 'Singles & Loose Tracks').localeCompare(
          b.album || 'Singles & Loose Tracks',
          undefined,
          { sensitivity: 'base', numeric: true }
        );
        if (cmp !== 0) return cmp * mult;
        return (a.title || '').localeCompare(b.title || '', undefined, { sensitivity: 'base', numeric: true }) * mult;
      }
      const cmp = (a.title || '').localeCompare(b.title || '', undefined, { sensitivity: 'base', numeric: true });
      if (cmp !== 0) return cmp * mult;
      return (a.artist || '').localeCompare(b.artist || '', undefined, { sensitivity: 'base', numeric: true }) * mult;
    });
  };

  const baseFilteredTracks = useMemo(() => {
    void sonicRev;
    if (selectedArtist || selectedAlbum) {
      if (selectedAlbum) {
        const fromCatalog = resolveAlbumTracksFromPool(catalogPool, selectedArtist, selectedAlbum);
        if (fromCatalog.length > 0) return fromCatalog;
        if (dropdownSearchResults.length > 0) {
          const fromSearch = resolveAlbumTracksFromPool(
            dropdownSearchResults,
            selectedArtist,
            selectedAlbum
          );
          if (fromSearch.length > 0) return fromSearch;
        }
        return [];
      }
      const list = selectedArtist ? selectedArtistTracks : catalogPool;
      return list.filter((t) =>
        isImageTrack(t) || isVideoTrack(t)
          ? allowedTypes.length === 0
          : trackMatchesAllowedType(t, allowedTypes, useSonicTrueType, { allowSpokenInAll: true })
      );
    }

    if (activePlaylist) {
      // User-curated playlist: always show every track saved in this playlist so body matches header count 1-to-1
      return activePlaylist.tracks;
    }

    let list = uniqueTracks;
    if (subtab === 'music') {
      return allAddedMusicTracks.filter((t) => {
        if (allowedTypes.length === 0) return true;
        return trackMatchesAllowedType(t, allowedTypes, useSonicTrueType, {
          allowSpokenInAll: true,
        });
      });
    } else if (subtab === 'songs') {
      list = deduplicatedSongs;
    } else if (subtab === 'recent') {
      list = [...uniqueTracks].sort(
        (a, b) => (b.addedAt ?? b.fileModifiedAt ?? 0) - (a.addedAt ?? a.fileModifiedAt ?? 0)
      );
    } else if (subtab === 'podcasts') {
      list = list.filter((t) => isPodcastTrack(t));
    } else if (subtab === 'video') {
      return list.filter((t) => isVideoTrack(t));
    } else if (subtab === 'images') {
      return list.filter((t) => isImageTrack(t));
    } else if (subtab === 'untitled') {
      list = list.filter((t) => isUntitledOrVariousTrack(t));
    } else if (subtab === 'genre') {
      list = selectedGenre
        ? genreEligibleTracks.filter(
            (t) => getTrackEffectiveGenre(t, useSonicTrueType) === selectedGenre
          )
        : genreEligibleTracks;
    }

    if (subtab === 'notes') return list;

    if (subtab === 'recent') {
      return list.filter((t) => {
        if (Boolean(t.youtubeVideoId || t.youtubePlaylistId)) {
          return true;
        }
        if (isImageTrack(t) || isVideoTrack(t)) {
          return allowedTypes.length === 0;
        }
        return trackMatchesAllowedType(t, allowedTypes, useSonicTrueType, {
          allowSpokenInAll: true,
        });
      });
    }

    return list.filter((t) => {
      if (isImageTrack(t) || isVideoTrack(t)) {
        return allowedTypes.length === 0;
      }
      return trackMatchesAllowedType(t, allowedTypes, useSonicTrueType, {
        allowSpokenInAll: subtab === 'podcasts',
      });
    });
  }, [
    uniqueTracks,
    allAddedMusicTracks,
    deduplicatedSongs,
    genreEligibleTracks,
    selectedArtistTracks,
    catalogPool,
    dropdownSearchResults,
    resolveAlbumTracksFromPool,
    activePlaylist,
    subtab,
    selectedArtist,
    selectedAlbum,
    selectedGenre,
    allowedTypes,
    useSonicTrueType,
    sonicRev,
  ]);

  const sortTracksBySubtabMode = (
    list: Track[],
    mode: SubtabSortMode,
    seed: number,
    defaultAlphaAsc: boolean
  ): Track[] => {
    if (mode === 'shuffle') {
      return fisherYatesShuffle(list, seed);
    }
    if (mode === 'date-desc' || (mode === 'default' && !defaultAlphaAsc)) {
      return [...list].sort((a, b) => {
        const aTs = getTrackCreationTimestamp(a);
        const bTs = getTrackCreationTimestamp(b);
        if (bTs !== aTs) return bTs - aTs;
        return (a.title || '').localeCompare(b.title || '', undefined, {
          sensitivity: 'base',
          numeric: true,
        });
      });
    }
    if (mode === 'date-asc') {
      return [...list].sort((a, b) => {
        const aTs = getTrackCreationTimestamp(a);
        const bTs = getTrackCreationTimestamp(b);
        const aHas = aTs > 0;
        const bHas = bTs > 0;
        if (aHas !== bHas) return aHas ? -1 : 1;
        if (aTs !== bTs) return aTs - bTs;
        return (a.title || '').localeCompare(b.title || '', undefined, {
          sensitivity: 'base',
          numeric: true,
        });
      });
    }
    if (mode === 'alpha-asc' || (mode === 'default' && defaultAlphaAsc)) {
      return [...list].sort((a, b) => {
        const cmp = (a.title || '').localeCompare(b.title || '', undefined, {
          sensitivity: 'base',
          numeric: true,
        });
        if (cmp !== 0) return cmp;
        return (a.artist || '').localeCompare(b.artist || '', undefined, {
          sensitivity: 'base',
          numeric: true,
        });
      });
    }
    if (mode === 'alpha-desc') {
      return [...list].sort((a, b) => {
        const cmp = (b.title || '').localeCompare(a.title || '', undefined, {
          sensitivity: 'base',
          numeric: true,
        });
        if (cmp !== 0) return cmp;
        return (b.artist || '').localeCompare(a.artist || '', undefined, {
          sensitivity: 'base',
          numeric: true,
        });
      });
    }
    return list;
  };

  const filteredTracks = useMemo(() => {
    if (columnSortKey) {
      return sortListByColumn(baseFilteredTracks, columnSortKey, columnSortDir, columnSortSeed);
    }
    if (subtabSortMode === 'shuffle') {
      return fisherYatesShuffle(baseFilteredTracks, subtabShuffleSeed);
    }
    if (
      subtabSortMode === 'date-desc' ||
      subtabSortMode === 'date-asc' ||
      subtabSortMode === 'alpha-asc' ||
      subtabSortMode === 'alpha-desc'
    ) {
      if (subtab === 'recent' && subtabSortMode === 'date-desc') {
        return [...baseFilteredTracks].sort(
          (a, b) => (b.addedAt ?? getTrackCreationTimestamp(b)) - (a.addedAt ?? getTrackCreationTimestamp(a))
        );
      }
      if (subtab === 'recent' && subtabSortMode === 'date-asc') {
        return [...baseFilteredTracks].sort(
          (a, b) => (a.addedAt ?? getTrackCreationTimestamp(a)) - (b.addedAt ?? getTrackCreationTimestamp(b))
        );
      }
      return sortTracksBySubtabMode(baseFilteredTracks, subtabSortMode, subtabShuffleSeed, false);
    }
    if (libraryRandomizeOn && subtab !== 'images' && subtab !== 'notes') {
      return fisherYatesShuffle(baseFilteredTracks, libraryShuffleSeed);
    }
    return sortTracksBySubtabMode(baseFilteredTracks, 'date-desc', subtabShuffleSeed, false);
  }, [
    baseFilteredTracks,
    columnSortKey,
    columnSortDir,
    columnSortSeed,
    subtabSortMode,
    subtabShuffleSeed,
    libraryRandomizeOn,
    libraryShuffleSeed,
    subtab,
  ]);

  const handleColumnHeaderClick = (col: ColumnSortKey) => {
    let nextDir: ColumnSortDir;
    if (columnSortKey !== col) {
      nextDir = col === 'date' ? 'desc' : 'asc';
    } else if (col === 'date') {
      nextDir = columnSortDir === 'desc' ? 'asc' : columnSortDir === 'asc' ? 'random' : 'desc';
    } else {
      nextDir = columnSortDir === 'asc' ? 'desc' : columnSortDir === 'desc' ? 'random' : 'asc';
    }
    const nextSeed = nextDir === 'random' ? makeShuffleSeed() : columnSortSeed;
    setColumnSortKey(col);
    setColumnSortDir(nextDir);
    if (nextDir === 'random') {
      setColumnSortSeed(nextSeed);
    }

    const ordered = sortListByColumn(baseFilteredTracks, col, nextDir, nextSeed);
    const playable =
      subtab === 'video'
        ? ordered.filter((t) => isVideoTrack(t))
        : ordered.filter((t) => !isImageTrack(t) && !isVideoTrack(t));
    const colName =
      col === 'title' ? 'Song' : col === 'artist' ? 'Artist' : col === 'album' ? 'Album' : 'Date';
    const dirLabel =
      nextDir === 'random'
        ? 'Randomized'
        : col === 'date'
          ? nextDir === 'desc'
            ? 'Newest First'
            : 'Oldest First'
          : nextDir === 'asc'
            ? 'A–Z'
            : 'Z–A';
    if (playable.length > 0 && onApplyOrderedQueue) {
      onApplyOrderedQueue(playable, `${colName} · ${dirLabel}`);
    } else {
      onNotify?.(`Ordered by ${colName} (${dirLabel})`);
    }
  };

  const notesList = useMemo(() => {
    let all = Object.values(notesMap);
    if (noteFilter !== 'all') {
      all = all.filter((n) => n.targetType === noteFilter);
    }
    if (subtabSortMode === 'shuffle') {
      return fisherYatesShuffle(all, subtabShuffleSeed);
    }
    if (subtabSortMode === 'date-asc') {
      return [...all].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
    }
    if (subtabSortMode === 'date-desc' || subtabSortMode === 'default') {
      return [...all].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    }
    if (subtabSortMode === 'alpha-asc') {
      return [...all].sort((a, b) =>
        (a.title || '').localeCompare(b.title || '', undefined, {
          sensitivity: 'base',
          numeric: true,
        })
      );
    }
    if (subtabSortMode === 'alpha-desc') {
      return [...all].sort((a, b) =>
        (b.title || '').localeCompare(a.title || '', undefined, {
          sensitivity: 'base',
          numeric: true,
        })
      );
    }
    return [...all].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [notesMap, noteFilter, subtabSortMode, subtabShuffleSeed]);

  const visibleTracks = filteredTracks.slice(0, visibleCount);
  const remainingCount = Math.max(0, filteredTracks.length - visibleTracks.length);

  const untitledVariousCount = useMemo(
    () => uniqueTracks.filter((t) => isUntitledOrVariousTrack(t)).length,
    [uniqueTracks]
  );
  const podcastCount = useMemo(() => uniqueTracks.filter((t) => isPodcastTrack(t)).length, [uniqueTracks]);
  const videoCount = useMemo(() => uniqueTracks.filter((t) => isVideoTrack(t)).length, [uniqueTracks]);
  const imageTracks = useMemo(() => {
    const imgs = uniqueTracks.filter((t) => isImageTrack(t));
    if (subtabSortMode === 'shuffle') {
      return fisherYatesShuffle(imgs, subtabShuffleSeed);
    }
    if (subtabSortMode === 'date-desc' || subtabSortMode === 'default') {
      return [...imgs].sort((a, b) => getTrackCreationTimestamp(b) - getTrackCreationTimestamp(a));
    }
    if (subtabSortMode === 'date-asc') {
      return [...imgs].sort((a, b) => {
        const aTs = getTrackCreationTimestamp(a);
        const bTs = getTrackCreationTimestamp(b);
        const aHas = aTs > 0;
        const bHas = bTs > 0;
        if (aHas !== bHas) return aHas ? -1 : 1;
        return aTs - bTs;
      });
    }
    if (subtabSortMode === 'alpha-asc') {
      return [...imgs].sort((a, b) =>
        (a.title || '').localeCompare(b.title || '', undefined, {
          sensitivity: 'base',
          numeric: true,
        })
      );
    }
    if (subtabSortMode === 'alpha-desc') {
      return [...imgs].sort((a, b) =>
        (b.title || '').localeCompare(a.title || '', undefined, {
          sensitivity: 'base',
          numeric: true,
        })
      );
    }
    return imgs;
  }, [uniqueTracks, subtabSortMode, subtabShuffleSeed]);
  const imageCount = imageTracks.length;
  const totalNotesCount = Object.keys(notesMap).length;

  // Lazily resolve object URLs for local image handles when viewing the Images tab
  useEffect(() => {
    if (subtab !== 'images' || imageTracks.length === 0) return;
    let cancelled = false;
    const toResolve = imageTracks
      .slice(0, 80)
      .filter((img) => !img.artworkUrl && !resolvedImageUrls[img.id]);
    if (toResolve.length === 0) return;
    void (async () => {
      for (const img of toResolve) {
        if (cancelled) return;
        const url = await onResolveImageUrl(img);
        if (url && !cancelled) {
          setResolvedImageUrls((prev) => (prev[img.id] ? prev : { ...prev, [img.id]: url }));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [subtab, imageTracks, onResolveImageUrl, resolvedImageUrls]);

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const pastTop = el.scrollTop > 24;
    if (pastTop !== scrolledPastPlaylistTop) {
      setScrolledPastPlaylistTop(pastTop);
    }
    if (remainingCount <= 0) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 420) {
      setVisibleCount((c) => Math.min(filteredTracks.length, c + 200));
    }
  };

  // Resolve the unfiltered playable track pool for any Library tab / setting
  const getUnfilteredSettingPool = (
    targetSubtab: LibrarySubtab,
    targetGenre: string | null = null,
    options?: { useCurrentContext?: boolean; useSonic?: boolean }
  ): { tracks: Track[]; viewKind: 'audio' | 'video'; label: string } => {
    const sonic = options?.useSonic ?? useSonicTrueType;
    if (options?.useCurrentContext && activePlaylist) {
      return {
        tracks: uniqueTracks.filter((t) => !isImageTrack(t) && !isVideoTrack(t)),
        viewKind: 'audio',
        label: activePlaylist.name,
      };
    }
    if (options?.useCurrentContext && (selectedArtist || selectedAlbum)) {
      let list = (selectedArtist ? selectedArtistTracks : catalogPool).filter((t) => !isImageTrack(t));
      if (selectedAlbum) {
        const targetAlbumLower = selectedAlbum.trim().toLowerCase();
        const matchesAlb = (t: Track) =>
          (t.album || 'Singles & Loose Tracks').trim().toLowerCase() === targetAlbumLower ||
          (t.sourceOrigin || '').trim().toLowerCase() === targetAlbumLower ||
          getTrackOriginLabel(t).primary.trim().toLowerCase() === targetAlbumLower;
        const albumMatches = list.filter(matchesAlb);
        if (albumMatches.length > 0) {
          list = albumMatches;
        } else {
          const catMatches = catalogPool.filter((t) => !isImageTrack(t) && matchesAlb(t));
          if (catMatches.length > 0) list = catMatches;
        }
      } else {
        list = list.filter((t) => !isVideoTrack(t));
      }
      return {
        tracks: list,
        viewKind: 'audio',
        label: selectedAlbum ? `${selectedArtist || 'Album'} · ${selectedAlbum}` : selectedArtist || 'Artist',
      };
    }

    if (targetSubtab === 'music') {
      return {
        tracks: sortTracksBySubtabMode(allAddedMusicTracks, subtabSortMode, subtabShuffleSeed, false),
        viewKind: 'audio',
        label: 'Music',
      };
    }
    if (targetSubtab === 'playlists') {
      const activeTabPl =
        allPlaylists.find((p) => p.id === selectedPlaylistTabId) ?? allPlaylists[0] ?? null;
      const plTracks =
        activeTabPl && activeTabPl.tracks.length > 0
          ? deduplicateTracks(activeTabPl.tracks).filter((t) => !isImageTrack(t) && !isVideoTrack(t))
          : deduplicatedSongs;
      return {
        tracks: sortTracksBySubtabMode(plTracks, subtabSortMode, subtabShuffleSeed, false),
        viewKind: 'audio',
        label: activeTabPl ? `Playlist · ${activeTabPl.name}` : 'Playlists',
      };
    }
    if (targetSubtab === 'songs') {
      const sorted = sortTracksBySubtabMode(deduplicatedSongs, subtabSortMode, subtabShuffleSeed, true);
      return { tracks: sorted, viewKind: 'audio', label: 'Songs' };
    }
    if (targetSubtab === 'recent') {
      const sorted = [...uniqueTracks]
        .filter(
          (t) =>
            !isImageTrack(t) &&
            (!isVideoTrack(t) || Boolean(t.youtubeVideoId || t.youtubePlaylistId))
        )
        .sort((a, b) => (b.addedAt ?? b.fileModifiedAt ?? 0) - (a.addedAt ?? a.fileModifiedAt ?? 0));
      return { tracks: sorted, viewKind: 'audio', label: 'Recently Added' };
    }
    if (targetSubtab === 'podcasts') {
      return {
        tracks: uniqueTracks.filter((t) => isPodcastTrack(t) && !isVideoTrack(t) && !isImageTrack(t)),
        viewKind: 'audio',
        label: 'Podcasts',
      };
    }
    if (targetSubtab === 'video') {
      return {
        tracks: uniqueTracks.filter((t) => isVideoTrack(t)),
        viewKind: 'video',
        label: 'Video',
      };
    }
    if (targetSubtab === 'genre') {
      const list = targetGenre
        ? genreEligibleTracks.filter((t) => getTrackEffectiveGenre(t, sonic) === targetGenre)
        : genreEligibleTracks;
      return {
        tracks: list,
        viewKind: 'audio',
        label: targetGenre ? `Genre · ${targetGenre}` : 'Genre',
      };
    }
    if (targetSubtab === 'untitled') {
      return {
        tracks: uniqueTracks.filter(
          (t) => isUntitledOrVariousTrack(t) && !isImageTrack(t) && !isVideoTrack(t)
        ),
        viewKind: 'audio',
        label: 'Untitled / Various',
      };
    }
    if (targetSubtab === 'artists') {
      return { tracks: deduplicatedSongs, viewKind: 'audio', label: 'Artists' };
    }
    if (targetSubtab === 'albums') {
      return { tracks: deduplicatedSongs, viewKind: 'audio', label: 'Albums' };
    }
    if (targetSubtab === 'all') {
      return {
        tracks: uniqueTracks.filter((t) => !isImageTrack(t) && !isVideoTrack(t)),
        viewKind: 'audio',
        label: 'All Library',
      };
    }
    return { tracks: [], viewKind: 'audio', label: '' };
  };

  // Compute allowed & ordered (or freshly shuffled) queue for a library setting and apply it live
  const applyLibrarySettingOrder = (
    targetSubtab: LibrarySubtab,
    targetGenre: string | null = null,
    options?: {
      useCurrentContext?: boolean;
      randomized?: boolean;
      allowedTypesOverride?: SpecificSonicTrackType[];
      useSonicOverride?: boolean;
      seed?: number;
      silent?: boolean;
    }
  ) => {
    const isRand = options?.randomized ?? libraryRandomizeOn;
    const typeFilter = options?.allowedTypesOverride ?? allowedTypes;
    const sonic = options?.useSonicOverride ?? useSonicTrueType;
    const seed = options?.seed ?? (isRand ? makeShuffleSeed() : libraryShuffleSeed);
    if (isRand) {
      setLibraryShuffleSeed(seed);
    }

    const { tracks: rawPool, viewKind, label } = getUnfilteredSettingPool(
      targetSubtab,
      targetGenre,
      { useCurrentContext: options?.useCurrentContext, useSonic: sonic }
    );
    if (rawPool.length === 0) return;

    if (viewKind === 'video') {
      const videoList = isRand ? fisherYatesShuffle(rawPool, seed) : rawPool;
      if (onSyncViewPlayhead) {
        onSyncViewPlayhead(videoList, 'video');
      }
      return;
    }

    const filtered = rawPool.filter((t) =>
      trackMatchesAllowedType(t, typeFilter, sonic, {
        allowSpokenInAll: targetSubtab === 'podcasts' || Boolean(options?.useCurrentContext && activePlaylist),
      })
    );

    const typeLabel = formatAllowedTypesLabel(typeFilter, false);

    if (filtered.length === 0) {
      if (!options?.silent) {
        onNotify?.(`No "${typeLabel}" tracks found in ${label}`);
      }
      return;
    }

    const ordered = isRand ? fisherYatesShuffle(filtered, seed) : filtered;
    const notice = options?.silent
      ? undefined
      : `${isRand ? 'Reshuffled' : 'In Order'} · ${label} (${typeLabel} · ${ordered.length} tracks)`;

    if (onApplyLibraryOrder) {
      onApplyLibraryOrder(ordered, isRand, notice);
    } else if (onSyncViewPlayhead) {
      onSyncViewPlayhead(ordered, viewKind);
      if (notice) onNotify?.(notice);
    }
  };

  // Compute the exact track list for a library view & sync the playhead (reshuffling if Randomize is active)
  const syncPlayheadForView = (targetSubtab: LibrarySubtab, targetGenre: string | null = null) => {
    applyLibrarySettingOrder(targetSubtab, targetGenre, {
      useCurrentContext: false,
      randomized: libraryRandomizeOn,
      seed: libraryRandomizeOn ? makeShuffleSeed() : libraryShuffleSeed,
      silent: !libraryRandomizeOn,
    });
  };

  const handleToggleLibraryOrderMode = () => {
    const nextRandomized = !libraryRandomizeOn;
    const nextSeed = makeShuffleSeed();
    setLibraryRandomizeOn(nextRandomized);
    setLibraryShuffleSeed(nextSeed);
    setSubtabSortMode(nextRandomized ? 'shuffle' : 'default');
    if (nextRandomized) {
      setSubtabShuffleSeed(nextSeed);
    }
    if (columnSortKey) {
      setColumnSortKey(null);
    }
    applyLibrarySettingOrder(subtab, selectedGenre, {
      useCurrentContext: true,
      randomized: nextRandomized,
      seed: nextSeed,
      silent: false,
    });
  };

  const handleSelectSubtabSortMode = (
    mode: 'date-desc' | 'date-asc' | 'alpha-asc' | 'alpha-desc' | 'shuffle'
  ) => {
    const nextSeed = mode === 'shuffle' ? makeShuffleSeed() : subtabShuffleSeed;
    setColumnSortKey(null);
    setSubtabSortMode(mode);
    if (mode === 'shuffle') {
      setSubtabShuffleSeed(nextSeed);
      setLibraryRandomizeOn(true);
      setLibraryShuffleSeed(nextSeed);
    } else {
      setLibraryRandomizeOn(false);
    }

    const modeLabel =
      mode === 'date-desc'
        ? 'Newest Created'
        : mode === 'date-asc'
          ? 'Oldest Created'
          : mode === 'alpha-asc'
            ? 'A–Z'
            : mode === 'alpha-desc'
              ? 'Z–A'
              : 'Shuffled';

    if (subtab === 'images' || subtab === 'notes') {
      onNotify?.(`${subtab === 'images' ? 'Images' : 'Notes'} · ${modeLabel}`);
      return;
    }

    const baseList =
      subtab === 'playlists' && !selectedArtist && !selectedAlbum && !activePlaylist
        ? activeTabPlaylist && activeTabPlaylist.tracks.length > 0
          ? activeTabPlaylist.tracks
          : allAddedMusicTracks
        : baseFilteredTracks;
    const ordered = sortTracksBySubtabMode(baseList, mode, nextSeed, false);
    const playable =
      subtab === 'video'
        ? ordered.filter((t) => isVideoTrack(t))
        : ordered.filter((t) => !isImageTrack(t));
    if (playable.length > 0 && onApplyLibraryOrder && mode === 'shuffle') {
      onApplyLibraryOrder(playable, true, `Shuffled · ${playable.length} tracks`);
    } else if (playable.length > 0 && onApplyOrderedQueue) {
      onApplyOrderedQueue(playable, `${modeLabel} · ${playable.length} tracks`);
    } else {
      onNotify?.(`Sorted ${modeLabel}`);
    }
  };

  const handleToggleAllowedType = (clickedType: SonicTrackType) => {
    const nextTypes = toggleAllowedSonicType(allowedTypes, clickedType);
    const nextPrefs = saveLibraryRandomizerPrefs({
      allowedTypes: nextTypes,
      useSonicTrueType,
    });
    setRandomizerPrefs(nextPrefs);
    const nextSeed = makeShuffleSeed();
    applyLibrarySettingOrder(subtab, selectedGenre, {
      useCurrentContext: true,
      randomized: libraryRandomizeOn,
      allowedTypesOverride: nextTypes,
      useSonicOverride: useSonicTrueType,
      seed: nextSeed,
      silent: false,
    });
  };

  const handleResetAllowedTypes = () => {
    const nextPrefs = saveLibraryRandomizerPrefs({
      allowedTypes: [],
      useSonicTrueType,
    });
    setRandomizerPrefs(nextPrefs);
    const nextSeed = makeShuffleSeed();
    applyLibrarySettingOrder(subtab, selectedGenre, {
      useCurrentContext: true,
      randomized: libraryRandomizeOn,
      allowedTypesOverride: [],
      useSonicOverride: useSonicTrueType,
      seed: nextSeed,
      silent: false,
    });
  };

  const handleToggleUseSonicTrueType = () => {
    const nextUseSonic = !useSonicTrueType;
    const nextPrefs = saveLibraryRandomizerPrefs({
      allowedTypes,
      useSonicTrueType: nextUseSonic,
    });
    setRandomizerPrefs(nextPrefs);
    const nextSeed = makeShuffleSeed();
    applyLibrarySettingOrder(subtab, selectedGenre, {
      useCurrentContext: true,
      randomized: libraryRandomizeOn,
      allowedTypesOverride: allowedTypes,
      useSonicOverride: nextUseSonic,
      seed: nextSeed,
      silent: false,
    });
  };

  const handleScanAudioSpectra = async () => {
    if (scanningSonic.active) {
      scanAbortRef.current = true;
      return;
    }
    if (!onResolveTrackAudioUrl) {
      onNotify?.('Audio spectrum scanner is unavailable for this source.');
      return;
    }
    const { tracks: pool } = getUnfilteredSettingPool(subtab, selectedGenre, {
      useCurrentContext: true,
    });
    const existing = loadAllSonicProfiles();
    const candidates = pool
      .filter((t) => {
        if (t.isLiveStream || t.youtubeVideoId || isImageTrack(t) || isVideoTrack(t)) return false;
        const prof = existing[t.id];
        return !prof || prof.source !== 'dsp-audio';
      })
      .slice(0, 20);

    if (candidates.length === 0) {
      onNotify?.('All audio tracks in this view are already acoustically analyzed.');
      return;
    }

    scanAbortRef.current = false;
    setScanningSonic({ active: true, done: 0, total: candidates.length });
    let classifiedCount = 0;

    for (let i = 0; i < candidates.length; i++) {
      if (scanAbortRef.current) break;
      const track = candidates[i];
      try {
        const resolved = await onResolveTrackAudioUrl(track);
        if (resolved?.url) {
          try {
            const prof = await scanTrackAudioUrlSonicProfile(track, resolved.url);
            if (prof) classifiedCount++;
          } finally {
            if (resolved.revokeOnCleanup) {
              try {
                URL.revokeObjectURL(resolved.url);
              } catch {
                // Ignore revoke errors
              }
            }
          }
        }
      } catch {
        // Continue scanning remaining tracks
      }
      setScanningSonic({ active: true, done: i + 1, total: candidates.length });
    }

    setScanningSonic({ active: false, done: 0, total: 0 });
    setSonicRev((r) => r + 1);
    onNotify?.(
      classifiedCount > 0
        ? `Analyzed ${classifiedCount} ${classifiedCount === 1 ? 'track' : 'tracks'} by true audio texture & rhythm`
        : 'Could not decode remote/protected audio streams — local files & playing tracks auto-classify live'
    );
  };

  // Live counts per Allowed Track Type for the active library setting (powers radio dropdown badges)
  const currentSettingTypeCounts = useMemo(() => {
    void sonicRev;
    const { tracks: pool } = getUnfilteredSettingPool(subtab, selectedGenre, {
      useCurrentContext: true,
    });
    const counts: Record<SonicTrackType, number> = {
      all: 0,
      ambient: 0,
      'new-age': 0,
      electronica: 0,
      techno: 0,
      house: 0,
      electronic: 0,
      chill: 0,
      hiphop: 0,
      'rnb-jazz': 0,
      'rock-indie': 0,
      'acoustic-classical': 0,
      'pop-world': 0,
      spoken: 0,
    };
    const allowSpoken = subtab === 'podcasts' || Boolean(activePlaylist);
    for (const t of pool) {
      if (isImageTrack(t) || isVideoTrack(t)) continue;
      for (const opt of SONIC_TYPE_OPTIONS) {
        if (
          trackMatchesAllowedType(t, opt.id, useSonicTrueType, {
            allowSpokenInAll: allowSpoken,
          })
        ) {
          counts[opt.id] += 1;
        }
      }
    }
    return counts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    uniqueTracks,
    deduplicatedSongs,
    genreEligibleTracks,
    selectedArtistTracks,
    allPlaylists,
    selectedPlaylistTabId,
    activePlaylist,
    selectedArtist,
    selectedAlbum,
    subtab,
    selectedGenre,
    useSonicTrueType,
    sonicRev,
  ]);

  const sonicFingerprintedCount = useMemo(() => {
    void sonicRev;
    return Object.keys(loadAllSonicProfiles()).length;
  }, [sonicRev]);

  const handleSelectLibrarySubtab = (tabId: LibrarySubtab) => {
    const wasDrilledIn = Boolean(selectedArtist || selectedAlbum);
    if (activePlaylist) onBackToLibrary();
    setSubtab(tabId);
    onClearArtistSelection();
    const nextGenre = tabId === 'genre' ? selectedGenre : null;
    if (tabId !== 'genre') setSelectedGenre(null);
    if (listScrollRef.current) {
      listScrollRef.current.scrollTop = 0;
      setScrolledPastPlaylistTop(false);
    }
    if (!wasDrilledIn && tabId !== 'images' && tabId !== 'notes') {
      syncPlayheadForView(tabId, nextGenre);
    }
  };

  const handleUploadArtistPhoto = (artistName: string) => {
    uploadTargetArtistRef.current = artistName;
    artistFileInputRef.current?.click();
  };

  const handleArtistPhotoFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const artist = uploadTargetArtistRef.current;
    e.target.value = '';
    if (!file || !artist) return;
    try {
      const dataUrl = await resizeUploadedArtistImage(file);
      const updated = saveCustomArtistPhoto(artist, dataUrl);
      setArtistPhotos(updated);
      onNotify?.(`Saved custom photo for ${artist}`);
    } catch {
      onNotify?.('Could not load that image file');
    }
  };

  const handleFetchWebArtistPhotos = async () => {
    if (fetchingWebPhotos) return;
    setFetchingWebPhotos(true);
    let found = 0;
    try {
      const candidates = artistEntries
        .filter((a) => !a.isSpecial && !artistPhotos[a.key])
        .slice(0, 18);
      for (const artist of candidates) {
        const url = await fetchArtistPhotoFromWeb(artist.name);
        if (url) {
          found += 1;
          setArtistPhotos((prev) => ({ ...prev, [artist.key]: url }));
        }
      }
      onNotify?.(
        found > 0
          ? `Found ${found} artist ${found === 1 ? 'photo' : 'photos'} from web sources`
          : 'No additional artist photos found online — you can upload custom photos on any artist card'
      );
    } finally {
      setFetchingWebPhotos(false);
    }
  };

  const subtabs: Array<{ id: LibrarySubtab; label: string; count?: number }> = [
    { id: 'music', label: translateUi(uiLanguage, 'library.music'), count: allAddedMusicTracks.length },
    { id: 'playlists', label: translateUi(uiLanguage, 'library.playlists'), count: allPlaylists.length },
    { id: 'images', label: translateUi(uiLanguage, 'nav.images'), count: imageCount },
    { id: 'recent', label: translateUi(uiLanguage, 'library.recentlyAdded'), count: uniqueTracks.length },
    { id: 'songs', label: translateUi(uiLanguage, 'library.songs'), count: deduplicatedSongs.length },
    { id: 'artists', label: translateUi(uiLanguage, 'library.artists'), count: artistEntries.length },
    { id: 'albums', label: translateUi(uiLanguage, 'library.albums'), count: allAlbums.length },
    { id: 'video', label: translateUi(uiLanguage, 'library.videos'), count: videoCount },
    { id: 'podcasts', label: translateUi(uiLanguage, 'library.podcasts'), count: podcastCount },
    { id: 'genre', label: translateUi(uiLanguage, 'library.genres'), count: genreEntries.length },
    { id: 'untitled', label: translateUi(uiLanguage, 'library.untitledVarious'), count: untitledVariousCount },
    { id: 'all', label: translateUi(uiLanguage, 'library.all'), count: uniqueTracks.length },
    { id: 'notes', label: translateUi(uiLanguage, 'library.notes'), count: totalNotesCount },
  ];

  const displayedPlaylists = useMemo(() => {
    const getPlaylistDateTs = (pl: SavedPlaylist): number => {
      let maxTrackTs = 0;
      for (const t of pl.tracks) {
        const ts = getTrackCreationTimestamp(t);
        if (ts > maxTrackTs) maxTrackTs = ts;
      }
      if (maxTrackTs > 0) return maxTrackTs;
      const parsed = Date.parse(pl.updatedAt || '');
      return Number.isFinite(parsed) ? parsed : 0;
    };
    if (subtabSortMode === 'shuffle') {
      return fisherYatesShuffle(allPlaylists, subtabShuffleSeed);
    }
    if (subtabSortMode === 'date-desc' || subtabSortMode === 'default') {
      return [...allPlaylists].sort((a, b) => getPlaylistDateTs(b) - getPlaylistDateTs(a));
    }
    if (subtabSortMode === 'date-asc') {
      return [...allPlaylists].sort((a, b) => {
        const aTs = getPlaylistDateTs(a);
        const bTs = getPlaylistDateTs(b);
        const aHas = aTs > 0;
        const bHas = bTs > 0;
        if (aHas !== bHas) return aHas ? -1 : 1;
        return aTs - bTs;
      });
    }
    if (subtabSortMode === 'alpha-asc') {
      return [...allPlaylists].sort((a, b) =>
        (a.name || '').localeCompare(b.name || '', undefined, {
          sensitivity: 'base',
          numeric: true,
        })
      );
    }
    if (subtabSortMode === 'alpha-desc') {
      return [...allPlaylists].sort((a, b) =>
        (b.name || '').localeCompare(a.name || '', undefined, {
          sensitivity: 'base',
          numeric: true,
        })
      );
    }
    return allPlaylists;
  }, [allPlaylists, subtabSortMode, subtabShuffleSeed]);

  const activeTabPlaylist =
    allPlaylists.find((p) => p.id === selectedPlaylistTabId) ?? allPlaylists[0] ?? null;

  const activeTabPlaylistTracks = useMemo(() => {
    if (!activeTabPlaylist) return [];
    // Always display every track stored in the user's playlist so body matches the header count 1-to-1
    const base = activeTabPlaylist.tracks;
    if (subtabSortMode === 'shuffle') {
      return fisherYatesShuffle(base, subtabShuffleSeed);
    }
    if (
      subtabSortMode === 'date-desc' ||
      subtabSortMode === 'date-asc' ||
      subtabSortMode === 'alpha-asc' ||
      subtabSortMode === 'alpha-desc'
    ) {
      return sortTracksBySubtabMode(base, subtabSortMode, subtabShuffleSeed, false);
    }
    return libraryRandomizeOn ? fisherYatesShuffle(base, libraryShuffleSeed) : base;
  }, [
    activeTabPlaylist,
    subtabSortMode,
    subtabShuffleSeed,
    libraryRandomizeOn,
    libraryShuffleSeed,
  ]);

  const playableCatalogTracks = useMemo(() => {
    const base = uniqueTracks.filter((t) => !isImageTrack(t));
    if (subtabSortMode === 'shuffle') {
      return fisherYatesShuffle(base, subtabShuffleSeed);
    }
    if (
      subtabSortMode === 'date-desc' ||
      subtabSortMode === 'date-asc' ||
      subtabSortMode === 'alpha-asc' ||
      subtabSortMode === 'alpha-desc'
    ) {
      return sortTracksBySubtabMode(base, subtabSortMode, subtabShuffleSeed, false);
    }
    return sortTracksBySubtabMode(base, 'date-desc', subtabShuffleSeed, false);
  }, [uniqueTracks, subtabSortMode, subtabShuffleSeed]);

  // Ordered lookup of all selectable tracks currently visible across active view, playlists & search
  const selectableTrackLookup = useMemo(() => {
    const map = new Map<string, Track>();
    for (const t of filteredTracks) map.set(t.id, t);
    for (const t of uniqueTracks) {
      if (!map.has(t.id)) map.set(t.id, t);
    }
    if (activeTabPlaylist) {
      for (const t of activeTabPlaylist.tracks) map.set(t.id, t);
    }
    for (const pl of allPlaylists) {
      for (const t of pl.tracks) {
        if (!map.has(t.id)) map.set(t.id, t);
      }
    }
    for (const t of playableCatalogTracks) {
      if (!map.has(t.id)) map.set(t.id, t);
    }
    for (const t of dropdownSearchResults) {
      if (!map.has(t.id)) map.set(t.id, t);
    }
    for (const t of catalogPool) {
      if (!map.has(t.id)) map.set(t.id, t);
    }
    return map;
  }, [
    filteredTracks,
    uniqueTracks,
    activeTabPlaylist,
    allPlaylists,
    playableCatalogTracks,
    dropdownSearchResults,
    catalogPool,
  ]);

  const selectedTrackIdSet = useMemo(() => new Set(selectedTrackIds), [selectedTrackIds]);
  const selectionLoopIdSet = useMemo(() => new Set(selectionLoopIds), [selectionLoopIds]);

  const selectedTracks = useMemo(() => {
    const out: Track[] = [];
    for (const id of selectedTrackIds) {
      const t = selectableTrackLookup.get(id);
      if (t) out.push(t);
    }
    return out;
  }, [selectedTrackIds, selectableTrackLookup]);

  // Compute bounding rectangle around a set of track IDs inside the scrollable container
  const recomputeOverlayBoxes = useRef<() => void>(() => {});
  recomputeOverlayBoxes.current = () => {
    const container = listScrollRef.current;
    if (!container) {
      setSelectionBox(null);
      setLoopBox(null);
      return;
    }
    const containerRect = container.getBoundingClientRect();
    const scrollTop = container.scrollTop;
    const scrollLeft = container.scrollLeft;

    const measureIds = (ids: Set<string>) => {
      if (ids.size === 0) return null;
      const nodes = container.querySelectorAll<HTMLElement>('[data-selectable-track-id]');
      let minL = Infinity;
      let minT = Infinity;
      let maxR = -Infinity;
      let maxB = -Infinity;
      let found = 0;
      nodes.forEach((node) => {
        const tid = node.dataset.selectableTrackId;
        if (!tid || !ids.has(tid)) return;
        const r = node.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return;
        const relL = r.left - containerRect.left + scrollLeft;
        const relT = r.top - containerRect.top + scrollTop;
        minL = Math.min(minL, relL);
        minT = Math.min(minT, relT);
        maxR = Math.max(maxR, relL + r.width);
        maxB = Math.max(maxB, relT + r.height);
        found += 1;
      });
      if (found === 0) return null;
      return {
        left: Math.max(2, minL),
        top: Math.max(0, minT),
        width: Math.max(20, maxR - minL),
        height: Math.max(20, maxB - minT),
      };
    };

    setSelectionBox(measureIds(selectedTrackIdSet));
    setLoopBox(measureIds(selectionLoopIdSet));
  };

  useEffect(() => {
    const raf = requestAnimationFrame(() => recomputeOverlayBoxes.current());
    const onResize = () => recomputeOverlayBoxes.current();
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
    };
  }, [selectedTrackIds, selectionLoopIds, subtab, activePlaylist?.id, selectedPlaylistTabId, visibleCount, filteredTracks.length, subtabSortMode, subtabShuffleSeed]);

  // Auto-scrolling rubber-band & sweep multi-selection (Shift+Drag ONLY so normal clicks are never mistaken for drags)
  const handleStageMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !e.shiftKey) return;
    const targetEl = e.target as HTMLElement | null;
    if (!targetEl) return;
    // Never hijack typing inputs or context menus
    if (
      targetEl.closest(
        'input, textarea, select, [data-selection-context-menu="true"], [data-playlist-tab-menu="true"], [data-selection-box-action="true"], [data-add-to-menu="true"]'
      )
    ) {
      return;
    }
    const container = listScrollRef.current;
    if (!container) return;
    const rows = container.querySelectorAll<HTMLElement>('[data-selectable-track-id]');
    if (rows.length === 0) return;

    const startRowEl = targetEl.closest<HTMLElement>('[data-selectable-track-id]');
    const startTrackId = startRowEl?.dataset.selectableTrackId;
    const startedInSelectZone = Boolean(targetEl.closest('[data-select-drag-zone="true"]'));
    const initialRect = container.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const startContentX = startX - initialRect.left + container.scrollLeft;
    const startContentY = startY - initialRect.top + container.scrollTop;

    // Identify the active ordered track list (including library tracks in the Playlists tab!)
    const startedInGreyCatalog = Boolean(targetEl.closest('[data-playlist-catalog-list="true"]'));
    const playlistCatalogLimit = playlistsFolded ? Math.max(120, visibleCount) : 120;
    const activeOrderedIds =
      subtab === 'playlists' && !activePlaylist && !selectedArtist
        ? startedInGreyCatalog || playlistsFolded
          ? playableCatalogTracks.slice(0, playlistCatalogLimit).map((t) => t.id)
          : [
              ...activeTabPlaylistTracks.map((t) => t.id),
              ...playableCatalogTracks.slice(0, playlistCatalogLimit).map((t) => t.id),
            ]
        : filteredTracks.map((t) => t.id);
    const idToOrderIdx = new Map<string, number>();
    activeOrderedIds.forEach((id, i) => {
      if (!idToOrderIdx.has(id)) idToOrderIdx.set(id, i);
    });

    let anchorOrderIdx: number | null =
      startTrackId && idToOrderIdx.has(startTrackId)
        ? (idToOrderIdx.get(startTrackId) ?? null)
        : null;

    marqueeStartRef.current = { x: startX, y: startY };
    marqueeActiveRef.current = false;
    marqueeBaseIdsRef.current = new Set(e.ctrlKey || e.metaKey ? selectedTrackIds : []);

    let lastClientX = startX;
    let lastClientY = startY;
    let scrollRafId: number | null = null;

    const updateSelectionFromPointer = () => {
      if (!marqueeStartRef.current || !marqueeActiveRef.current) return;
      const cRect = container.getBoundingClientRect();
      const curContentX = lastClientX - cRect.left + container.scrollLeft;
      const curContentY = lastClientY - cRect.top + container.scrollTop;

      const minContentY = Math.min(startContentY, curContentY);
      const maxContentY = Math.max(startContentY, curContentY);
      const minContentX = Math.min(startContentX, curContentX);
      const maxContentX = Math.max(startContentX, curContentX);

      // Visual rubber-band clamped cleanly to the viewport
      const anchorViewportX = cRect.left + (startContentX - container.scrollLeft);
      const anchorViewportY = cRect.top + (startContentY - container.scrollTop);
      const clampedStartY = Math.max(cRect.top, Math.min(cRect.bottom, anchorViewportY));
      const clampedCurY = Math.max(cRect.top, Math.min(cRect.bottom, lastClientY));
      setMarqueeRect({
        left: Math.min(anchorViewportX, lastClientX),
        top: Math.min(clampedStartY, clampedCurY),
        width: Math.max(12, Math.abs(lastClientX - anchorViewportX)),
        height: Math.max(8, Math.abs(clampedCurY - clampedStartY)),
      });

      const liveRows = container.querySelectorAll<HTMLElement>('[data-selectable-track-id]');
      const nextIds = new Set<string>(marqueeBaseIdsRef.current);
      let liveMinIdx = Infinity;
      let liveMaxIdx = -1;

      liveRows.forEach((row) => {
        const tid = row.dataset.selectableTrackId;
        if (!tid) return;
        const r = row.getBoundingClientRect();
        const rowTop = r.top - cRect.top + container.scrollTop;
        const rowBottom = r.bottom - cRect.top + container.scrollTop;
        const rowLeft = r.left - cRect.left + container.scrollLeft;
        const rowRight = r.right - cRect.left + container.scrollLeft;

        // Track anchor index from first row intersecting start Y if drag began in whitespace
        if (anchorOrderIdx === null && startContentY >= rowTop && startContentY <= rowBottom) {
          const idx = idToOrderIdx.get(tid);
          if (idx !== undefined) anchorOrderIdx = idx;
        }

        const vertIntersects = !(rowBottom < minContentY || rowTop > maxContentY);
        const horizIntersects =
          startedInSelectZone ||
          Boolean(startRowEl) ||
          !(rowRight < minContentX || rowLeft > maxContentX);

        if (vertIntersects && horizIntersects) {
          nextIds.add(tid);
          const idx = idToOrderIdx.get(tid);
          if (idx !== undefined) {
            if (idx < liveMinIdx) liveMinIdx = idx;
            if (idx > liveMaxIdx) liveMaxIdx = idx;
          }
        }
      });

      // Fill contiguous range between anchor and furthest reached row (preserving all offscreen rows!)
      if (anchorOrderIdx !== null && liveMaxIdx >= 0) {
        const rangeStart = Math.min(anchorOrderIdx, liveMinIdx);
        const rangeEnd = Math.max(anchorOrderIdx, liveMaxIdx);
        for (let i = rangeStart; i <= rangeEnd; i++) {
          const id = activeOrderedIds[i];
          if (id) nextIds.add(id);
        }
      }

      const arr = Array.from(nextIds);
      if (arr.length > 0) {
        selectionAnchorIdRef.current = arr[0];
      }
      setSelectedTrackIds(arr);
    };

    const autoScrollTick = () => {
      if (!marqueeStartRef.current) return;
      if (marqueeActiveRef.current) {
        const cRect = container.getBoundingClientRect();
        const edgeThreshold = 64;
        let deltaY = 0;

        if (lastClientY > cRect.bottom - edgeThreshold) {
          const intensity = Math.min(1.8, (lastClientY - (cRect.bottom - edgeThreshold)) / edgeThreshold);
          deltaY = Math.ceil(6 + intensity * 18);
        } else if (lastClientY < cRect.top + edgeThreshold) {
          const intensity = Math.min(1.8, (cRect.top + edgeThreshold - lastClientY) / edgeThreshold);
          deltaY = -Math.ceil(6 + intensity * 18);
        }

        if (deltaY !== 0) {
          const prevScroll = container.scrollTop;
          container.scrollTop += deltaY;
          // Auto-expand rendered window if user drags past the current batch so huge lists stay selectable
          if (
            deltaY > 0 &&
            container.scrollHeight - container.scrollTop - container.clientHeight < 360
          ) {
            setVisibleCount((c) => Math.min(filteredTracks.length, c + 200));
          }
          if (container.scrollTop !== prevScroll) {
            updateSelectionFromPointer();
          }
        }
      }
      scrollRafId = requestAnimationFrame(autoScrollTick);
    };

    const onMouseMove = (ev: MouseEvent) => {
      if (!marqueeStartRef.current) return;
      lastClientX = ev.clientX;
      lastClientY = ev.clientY;
      const dx = ev.clientX - marqueeStartRef.current.x;
      const dy = ev.clientY - marqueeStartRef.current.y;
      if (!marqueeActiveRef.current && Math.hypot(dx, dy) < 6) return;
      if (!marqueeActiveRef.current) {
        marqueeActiveRef.current = true;
        setSelectionContextMenu(null);
        if (scrollRafId === null) {
          scrollRafId = requestAnimationFrame(autoScrollTick);
        }
      }
      ev.preventDefault();
      updateSelectionFromPointer();
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      if (scrollRafId !== null) {
        cancelAnimationFrame(scrollRafId);
        scrollRafId = null;
      }
      marqueeStartRef.current = null;
      if (marqueeActiveRef.current) {
        lastMarqueeEndAtRef.current = performance.now();
        marqueeActiveRef.current = false;
      }
      setMarqueeRect(null);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const clearTrackSelection = () => {
    selectionAnchorIdRef.current = null;
    setSelectedTrackIds([]);
    setSelectionContextMenu(null);
    setShowAddPlaylistSubmenu(false);
    setCreatingSelectionPlaylist(false);
  };

  // Standard desktop list selection taxonomy:
  // - Single-click unselected row: highlights that row (ready to drag/right-click/Shift-extend)
  // - Single-click the sole highlighted row again: unhighlights it cleanly
  // - Single-click one row inside a multi-selection: collapses selection to that row
  // - Ctrl/Cmd+Click: toggles individual row in/out of selection
  // - Shift+Click: selects contiguous range ONLY from an active selected anchor (never stale!);
  //   Shift+Clicking the sole selected row unhighlights it
  // - Double-click or Play button: plays immediately
  const handleTrackRowClick = (
    e: React.MouseEvent,
    track: Track,
    list: Track[],
    _onNormalPlay?: () => void
  ) => {
    if (marqueeActiveRef.current || performance.now() - lastMarqueeEndAtRef.current < 260) return;

    // Ctrl / Cmd + Click: toggle this individual song in or out of selection
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      e.stopPropagation();
      setSelectionContextMenu(null);
      setSelectedTrackIds((prev) => {
        if (prev.includes(track.id)) {
          const next = prev.filter((id) => id !== track.id);
          if (next.length === 0) {
            selectionAnchorIdRef.current = null;
          } else if (selectionAnchorIdRef.current === track.id) {
            selectionAnchorIdRef.current = next[next.length - 1];
          }
          return next;
        }
        selectionAnchorIdRef.current = track.id;
        return [...prev, track.id];
      });
      return;
    }

    // Shift + Click: range selection ONLY when anchor is actively selected (prevents stale range explosions)
    if (e.shiftKey) {
      e.preventDefault();
      e.stopPropagation();
      setSelectionContextMenu(null);

      // Clicking the sole selected row with Shift toggles it off cleanly
      if (selectedTrackIds.length === 1 && selectedTrackIds[0] === track.id) {
        clearTrackSelection();
        return;
      }

      const activeAnchor =
        selectionAnchorIdRef.current && selectedTrackIdSet.has(selectionAnchorIdRef.current)
          ? selectionAnchorIdRef.current
          : selectedTrackIds.length > 0
            ? selectedTrackIds[0]
            : null;

      if (activeAnchor) {
        const anchorIdx = list.findIndex((t) => t.id === activeAnchor);
        const curIdx = list.findIndex((t) => t.id === track.id);
        if (anchorIdx >= 0 && curIdx >= 0) {
          const lo = Math.min(anchorIdx, curIdx);
          const hi = Math.max(anchorIdx, curIdx);
          const rangeIds = list.slice(lo, hi + 1).map((t) => t.id);
          selectionAnchorIdRef.current = activeAnchor;
          setSelectedTrackIds(Array.from(new Set(rangeIds)));
          return;
        }
      }

      // No active anchor in this list: start fresh single-row selection at clicked track
      selectionAnchorIdRef.current = track.id;
      setSelectedTrackIds([track.id]);
      return;
    }

    // Plain left-click: release active Selection Loop if running
    if (selectionLoopIds.length > 0) {
      onReleaseSelectionLoop?.();
      clearTrackSelection();
      return;
    }

    setSelectionContextMenu(null);

    // Standard desktop toggle/collapse:
    // Clicking the only highlighted row unhighlights it; clicking a row in a group narrows to that row;
    // clicking an unselected row highlights it.
    if (selectedTrackIdSet.has(track.id)) {
      if (selectedTrackIds.length === 1) {
        clearTrackSelection();
      } else {
        selectionAnchorIdRef.current = track.id;
        setSelectedTrackIds([track.id]);
      }
      return;
    }

    selectionAnchorIdRef.current = track.id;
    setSelectedTrackIds([track.id]);
  };

  const openSelectionContextMenuAt = (clientX: number, clientY: number, menuTracks: Track[]) => {
    if (menuTracks.length === 0) return;
    const menuW = 276;
    const menuH = Math.min(540, window.innerHeight - 24);
    const x = Math.max(8, Math.min(clientX, window.innerWidth - menuW - 8));
    const y = Math.max(8, Math.min(clientY, window.innerHeight - menuH - 8));
    setShowAddPlaylistSubmenu(true);
    setCreatingSelectionPlaylist(false);
    setSelectionPlaylistName('');
    setSelectionContextMenu({ x, y, tracks: menuTracks });
  };

  const handleTrackRowContextMenu = (e: React.MouseEvent, track: Track) => {
    e.preventDefault();
    e.stopPropagation();
    let menuTracks: Track[];
    if (selectedTrackIdSet.has(track.id) && selectedTracks.length > 0) {
      menuTracks = selectedTracks;
    } else {
      selectionAnchorIdRef.current = track.id;
      setSelectedTrackIds([track.id]);
      menuTracks = [track];
    }
    openSelectionContextMenuAt(e.clientX, e.clientY, menuTracks);
  };

  const handleTrackDragStart = (
    e: React.DragEvent,
    track: Track,
    source: 'library' | 'playlist'
  ) => {
    e.stopPropagation();
    const dragTracks =
      selectedTrackIdSet.has(track.id) && selectedTracks.length > 1 ? selectedTracks : [track];
    setActiveDraggedTracks(dragTracks, source);
    attachTrackDragGhost(e.dataTransfer, dragTracks);
    const payload = serializeDraggedTrack({
      trackId: dragTracks[0].id,
      trackIds: dragTracks.map((t) => t.id),
      source,
    });
    try {
      e.dataTransfer.setData(TRACK_DRAG_MIME, payload);
      e.dataTransfer.setData('text/plain', payload);
      e.dataTransfer.effectAllowed = 'copyMove';
    } catch {
      // Some WebViews restrict setData; activeDraggedTrack handles drop reliably
    }
  };

  const handleTrackDragEnd = () => {
    clearActiveDraggedTrack();
    setDragOverPlaylistId(null);
  };

  const resolveDraggedTracksFromEvent = (dt: DataTransfer): Track[] => {
    const parsed = parseDraggedTrack(dt);
    const active = getActiveDraggedTrack();
    clearActiveDraggedTrack();
    if (active && active.tracks.length > 0) {
      return active.tracks;
    }
    const ids =
      parsed?.trackIds && parsed.trackIds.length > 0
        ? parsed.trackIds
        : parsed?.trackId
          ? [parsed.trackId]
          : [];
    if (ids.length === 0) return [];
    const resolved: Track[] = [];
    for (const id of ids) {
      const found =
        selectableTrackLookup.get(id) ??
        catalogPool.find((t) => t.id === id) ??
        allPlaylists.flatMap((p) => p.tracks).find((t) => t.id === id);
      if (found) resolved.push(found);
    }
    return resolved;
  };

  const handleDropOntoPlaylist = (e: React.DragEvent, targetPlaylistId: string) => {
    setDragOverPlaylistId(null);
    setDragOverNewPlaylist(false);
    // If this is an external OS file/folder drop from the desktop, let it bubble up to App.tsx's handleDrop!
    if (!isTrackDragEvent(e.dataTransfer)) {
      if (
        (e.dataTransfer.files && e.dataTransfer.files.length > 0) ||
        Array.from(e.dataTransfer.types ?? []).includes('Files')
      ) {
        return;
      }
    }
    e.preventDefault();
    e.stopPropagation();
    const draggedTracks = resolveDraggedTracksFromEvent(e.dataTransfer);
    if (draggedTracks.length === 0) return;
    if (draggedTracks.length > 1 && onAddTracksToPlaylist) {
      onAddTracksToPlaylist(targetPlaylistId, draggedTracks);
    } else if (draggedTracks.length > 1) {
      for (const t of draggedTracks) {
        onAddTrackToPlaylist(targetPlaylistId, t, { triggerAi: false });
      }
    } else {
      onAddTrackToPlaylist(targetPlaylistId, draggedTracks[0], { triggerAi: true });
    }
    clearTrackSelection();
  };

  const handleDropOntoNewPlaylist = (e: React.DragEvent) => {
    setDragOverNewPlaylist(false);
    setDragOverPlaylistId(null);
    if (!isTrackDragEvent(e.dataTransfer)) {
      if (
        (e.dataTransfer.files && e.dataTransfer.files.length > 0) ||
        Array.from(e.dataTransfer.types ?? []).includes('Files')
      ) {
        return;
      }
    }
    e.preventDefault();
    e.stopPropagation();
    const draggedTracks = resolveDraggedTracksFromEvent(e.dataTransfer);
    if (draggedTracks.length === 0) return;
    const primary = draggedTracks[0];
    const baseName =
      primary.artist && primary.artist !== 'Unknown Artist'
        ? `${primary.artist} Mix`
        : `${primary.title.slice(0, 22)} Mix`;
    if (onCreatePlaylistFromTracks) {
      onCreatePlaylistFromTracks(baseName, draggedTracks);
    } else {
      const created = onCreatePlaylistTab(baseName);
      for (let i = 0; i < draggedTracks.length; i++) {
        onAddTrackToPlaylist(created.id, draggedTracks[i], { triggerAi: i === 0 && draggedTracks.length === 1 });
      }
    }
    clearTrackSelection();
  };

  const handleConfirmCreateTab = () => {
    const created = onCreatePlaylistTab(newTabName);
    setSelectedPlaylistTabId(created.id);
    setNewTabName('');
    setCreatingTab(false);
  };

  const handleConfirmRenameTab = (playlistId: string) => {
    if (renameTabDraft.trim()) {
      onRenamePlaylistTab(playlistId, renameTabDraft.trim());
    }
    setRenamingTabId(null);
    setRenameTabDraft('');
  };

  const showArtistGrid = subtab === 'artists' && !selectedArtist && !selectedAlbum && !activePlaylist;
  const showAlbumGrid = subtab === 'albums' && !selectedArtist && !selectedAlbum && !activePlaylist;
  const showPlaylistGrid = subtab === 'playlists' && !selectedArtist && !selectedAlbum && !activePlaylist;
  const showImagesGrid = subtab === 'images' && !selectedArtist && !selectedAlbum && !activePlaylist;
  const showNotesView = subtab === 'notes' && !selectedArtist && !selectedAlbum && !activePlaylist;

  const selectedArtistNote = selectedArtist ? notesMap[makeArtistNoteKey(selectedArtist)] : undefined;
  const selectedAlbumNote =
    selectedArtist && selectedAlbum
      ? notesMap[makeAlbumNoteKey(selectedArtist, selectedAlbum)]
      : undefined;
  const selectedArtistPhoto = selectedArtist
    ? artistPhotos[normalizeArtistKey(selectedArtist)] ||
      selectedArtistTracks.find((t) => t.artworkUrl)?.artworkUrl
    : undefined;
  const selectedAlbumEntry = useMemo(() => {
    if (!selectedAlbum) return null;
    const targetLower = selectedAlbum.trim().toLowerCase();
    const fromArtist = artistAlbums.find(
      (a) => a.name.trim().toLowerCase() === targetLower
    );
    const fromAll = allAlbums.find(
      (a) => a.name.trim().toLowerCase() === targetLower
    );
    const base = fromArtist ?? fromAll;
    if (baseFilteredTracks.length > 0) {
      const sources = new Set<string>(base ? Array.from(base.sources) : []);
      let artworkUrl = base?.artworkUrl;
      for (const t of baseFilteredTracks) {
        sources.add(t.sourceOrigin || t.sourceName);
        if (!artworkUrl && t.artworkUrl) artworkUrl = t.artworkUrl;
      }
      return {
        name: base?.name ?? selectedAlbum,
        tracks: baseFilteredTracks,
        sources,
        artworkUrl,
      };
    }
    return base ?? null;
  }, [selectedAlbum, artistAlbums, allAlbums, baseFilteredTracks]);

  const selectedAlbumGenreInfo = useMemo(() => {
    void sonicRev;
    if (!selectedAlbum) {
      return { assigned: null as CanonicalGenre | null, effective: null as CanonicalGenre | null };
    }
    const albumTracksList =
      selectedAlbumEntry?.tracks && selectedAlbumEntry.tracks.length > 0
        ? selectedAlbumEntry.tracks
        : baseFilteredTracks;
    const inferredArtist = selectedArtist || albumTracksList[0]?.artist || null;
    const assigned =
      getAlbumGenreOverride(inferredArtist, selectedAlbum) ??
      albumTracksList.map((t) => getTrackManualGenreOverride(t)).find((g): g is CanonicalGenre => Boolean(g)) ??
      null;
    if (assigned) {
      return { assigned, effective: assigned };
    }
    const counts = new Map<CanonicalGenre, number>();
    for (const t of albumTracksList) {
      const g = getTrackEffectiveGenre(t, useSonicTrueType);
      if (g) counts.set(g, (counts.get(g) ?? 0) + 1);
    }
    let best: CanonicalGenre | null = null;
    let bestCount = 0;
    for (const [g, count] of counts.entries()) {
      if (count > bestCount) {
        best = g;
        bestCount = count;
      }
    }
    return { assigned: null, effective: best };
  }, [selectedAlbum, selectedArtist, selectedAlbumEntry, baseFilteredTracks, useSonicTrueType, sonicRev]);

  const handleAssignSelectedAlbumGenre = (genre: CanonicalGenre | null) => {
    if (!selectedAlbum) return;
    const albumTracksList =
      selectedAlbumEntry?.tracks && selectedAlbumEntry.tracks.length > 0
        ? selectedAlbumEntry.tracks
        : filteredTracks;
    const uniqueAlbumTracks = deduplicateTracks([...albumTracksList, ...filteredTracks]);
    const targetArtist = selectedArtist || uniqueAlbumTracks[0]?.artist || null;
    setAlbumGenreOverride(targetArtist, selectedAlbum, genre, uniqueAlbumTracks);
    setAlbumGenreMenuOpen(false);
    setSonicRev((r) => r + 1);
    if (genre) {
      onNotify?.(
        `Assigned genre "${genre}" to "${selectedAlbum}" (${uniqueAlbumTracks.length} ${
          uniqueAlbumTracks.length === 1 ? 'track' : 'tracks'
        })`
      );
    } else {
      onNotify?.(`Reset genre for "${selectedAlbum}" to auto-detect`);
    }
  };

  const onlineRoster = useMemo(() => {
    return publicProfiles
      .filter((p) => isProfileOnline(p))
      .sort((a, b) => {
        if (a.uid === myUid) return -1;
        if (b.uid === myUid) return 1;
        return (b.lastSeenMs ?? 0) - (a.lastSeenMs ?? 0);
      });
  }, [publicProfiles, myUid]);

  const otherOnlineUsers = useMemo(
    () => onlineRoster.filter((p) => p.uid !== myUid),
    [onlineRoster, myUid]
  );

  // If you are online AND other users are online AND no ad is playing, online users occupy the Ad space.
  // If there are no users or you are not online (or an ad is playing), the Ad area persists.
  const showUsersInAdSpace = isUserOnline && otherOnlineUsers.length > 0 && !adPlaying;
  // On desktop (lg+) the unified 3-section Right Studio Rail owns Connected Sources, Ad/Video, and Online Users.
  const showTitleAreaAd = forcedSubtab !== 'images' && videoAdMode === 'playing';

  const isSplitLayout = layoutMode === 'split';

  return (
    <div className={`flex-1 min-h-0 flex overflow-hidden ${isSplitLayout ? 'lg:gap-2' : ''}`}>
      {/* Hidden input for uploading custom artist portrait photos */}
      <input
        ref={artistFileInputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => void handleArtistPhotoFileSelected(e)}
      />

      {/* Panel 1: Smaller Area List (Desktop Split Viewtype Only) */}
      {!forcedSubtab && isSplitLayout && (
        <nav
          aria-label="Library areas"
          className="hidden lg:flex w-36 xl:w-44 shrink-0 rounded-xl border border-white/[0.08] bg-[#0D0F14] flex-col overflow-hidden"
        >
          <div className="px-3 py-2.5 border-b border-white/[0.07] flex items-center justify-between">
            <span className="text-xs font-display font-semibold text-[#9CA3AF]">Areas</span>
            <span className="font-mono text-[11px] tabular-nums text-[#6B7280]">
              {uniqueTracks.length.toLocaleString()}
            </span>
          </div>

          <div className="p-1.5 space-y-0.5 overflow-y-auto shrink-0">
            {subtabs.map((tab) => {
              const active = !activePlaylist && subtab === tab.id && !selectedArtist;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleSelectLibrarySubtab(tab.id)}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#1D212B] text-[#F3F4F6] font-medium'
                      : 'text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-white/[0.03]'
                  }`}
                >
                  <span className="truncate">{tab.label}</span>
                  {typeof tab.count === 'number' && (
                    <span
                      className={`font-mono text-[11px] tabular-nums shrink-0 ${
                        active ? 'text-[#E08E45]' : 'text-[#6B7280]'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Quick Playlists Jump & Drop Area inside Smaller Area List */}
          <div
            className={`${
              playlistsFolded && !isAnyTrackDragging ? 'shrink-0' : 'flex-1 min-h-0'
            } flex flex-col border-t border-white/[0.07]`}
          >
            <div className="px-3 py-2 flex items-center justify-between shrink-0 gap-1">
              <button
                type="button"
                onClick={togglePlaylistsFolded}
                aria-expanded={!playlistsFolded || isAnyTrackDragging}
                className="inline-flex items-center gap-1 text-[11px] font-display font-semibold text-[#9CA3AF] hover:text-[#F3F4F6] transition-colors min-w-0"
                title={playlistsFolded ? 'Show playlists' : 'Hide playlists'}
              >
                {playlistsFolded && !isAnyTrackDragging ? (
                  <ChevronRight className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-[#9CA3AF] shrink-0" />
                )}
                <span className="truncate">Playlists</span>
                <span className="font-mono text-[10px] tabular-nums text-[#6B7280]">
                  {allPlaylists.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlaylistsFoldedPersisted(false);
                  if (activePlaylist) onBackToLibrary();
                  setSubtab('playlists');
                  onClearArtistSelection();
                  setCreatingTab(true);
                }}
                className="inline-flex items-center gap-0.5 text-[11px] text-[#E08E45] hover:text-[#EB9F59] shrink-0"
                title="Create new playlist"
              >
                <Plus className="w-3 h-3" />
                <span>New</span>
              </button>
            </div>
            {(!playlistsFolded || isAnyTrackDragging) && (
              <div className="flex-1 min-h-0 overflow-y-auto px-1.5 pb-2 space-y-0.5">
                {allPlaylists.map((pl) => {
                  const isSelected =
                    activePlaylist?.id === pl.id ||
                    (!activePlaylist && subtab === 'playlists' && activeTabPlaylist?.id === pl.id);
                  const isDragTarget = dragOverPlaylistId === pl.id;
                  const isJustUpdated = recentlyUpdatedPlaylistId === pl.id;
                  return (
                    <button
                      key={pl.id}
                      type="button"
                      onDragOver={(e) => {
                        if (!isTrackDragEvent(e.dataTransfer)) return;
                        e.preventDefault();
                        if (dragOverPlaylistId !== pl.id) setDragOverPlaylistId(pl.id);
                      }}
                      onDragLeave={() => {
                        if (dragOverPlaylistId === pl.id) setDragOverPlaylistId(null);
                      }}
                      onDrop={(e) => handleDropOntoPlaylist(e, pl.id)}
                      onClick={() => {
                        onClearArtistSelection();
                        setSelectedPlaylistTabId(pl.id);
                        if (activePlaylist) {
                          onSelectPlaylist(pl.id);
                        } else {
                          setSubtab('playlists');
                        }
                      }}
                      className={`w-full flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg text-xs transition-all text-left ${
                        isDragTarget
                          ? 'bg-[#E08E45]/20 text-[#F3F4F6] ring-1 ring-[#E08E45]'
                          : isJustUpdated
                            ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/70'
                            : isSelected
                              ? 'bg-[#171B24] text-[#F3F4F6] font-medium'
                              : 'text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-white/[0.03]'
                      }`}
                      title={`${pl.name} (${pl.tracks.length}) — drop tracks to add`}
                    >
                      <span className="truncate">{pl.name}</span>
                      <span className={`font-mono text-[10px] tabular-nums shrink-0 ${isJustUpdated ? 'text-emerald-300 font-bold' : 'text-[#6B7280]'}`}>
                        {pl.tracks.length}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </nav>
      )}

      {/* Panel 2: Context Area (Title Area + Contextual Bar + Active Workspace Content) */}
      <div
        className={`flex-1 min-w-0 flex flex-col overflow-hidden bg-[#0B0C0E] ${
          isSplitLayout ? 'lg:rounded-xl lg:border lg:border-white/[0.08]' : ''
        }`}
      >
      {/* Contextual Title Area Toolbar (Ad shrinks right here when video is playing, vanishes at full-size video) */}
      <div className="px-3 sm:px-5 py-2.5 sm:py-3 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 shrink-0 bg-[#0D0F13]">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          {selectedArtist ? (
            <>
              <button
                type="button"
                onClick={() => {
                  onClearArtistSelection();
                  setSubtab('artists');
                }}
                className="inline-flex items-center gap-1.5 text-xs text-[#9CA3AF] hover:text-[#F3F4F6] transition-colors whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Artists</span>
              </button>
              <span className="text-[#4B5563]" aria-hidden="true">/</span>
              {selectedAlbum ? (
                <>
                  <button
                    type="button"
                    onClick={() => onVisitArtist(selectedArtist, null)}
                    className="text-sm font-display font-medium text-[#9CA3AF] hover:text-[#F3F4F6] truncate transition-colors"
                  >
                    {selectedArtist}
                  </button>
                  <span className="text-[#4B5563]" aria-hidden="true">/</span>
                  <h1 className="text-base sm:text-lg font-display font-semibold text-[#F3F4F6] truncate">
                    {selectedAlbum}
                  </h1>
                </>
              ) : (
                <h1 className="text-base sm:text-lg font-display font-semibold text-[#F3F4F6] truncate">
                  {selectedArtist}
                </h1>
              )}
              <span className="text-xs font-mono tabular-nums text-[#6B7280] whitespace-nowrap">
                {filteredTracks.length} {filteredTracks.length === 1 ? 'track' : 'tracks'}
              </span>
            </>
          ) : activePlaylist ? (
            <>
              <button
                type="button"
                onClick={onBackToLibrary}
                className="inline-flex items-center gap-1.5 text-xs text-[#9CA3AF] hover:text-[#F3F4F6] transition-colors whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Library</span>
              </button>
              <span className="text-[#4B5563]" aria-hidden="true">/</span>
              <h1 className="text-base sm:text-lg font-display font-semibold text-[#F3F4F6] truncate">
                {activePlaylist.name}
              </h1>
              <span className="text-xs font-mono tabular-nums text-[#6B7280] whitespace-nowrap">
                {filteredTracks.length} tracks
              </span>
            </>
          ) : (
            <>
              <h1 className="text-base sm:text-lg font-display font-semibold text-[#F3F4F6] whitespace-nowrap truncate">
                {forcedSubtab === 'images'
                  ? activeAccountName
                    ? `FAZE:${activeAccountName}'s Images`
                    : 'Images Gallery'
                  : sourceFilter
                    ? sourceFilter
                    : activeAccountName
                      ? `FAZE:${activeAccountName}'s Tracks`
                      : "FAZE:Guest's Tracks"}
              </h1>
              <span className="text-xs font-mono tabular-nums text-[#6B7280] whitespace-nowrap">
                {filteredTracks.length.toLocaleString()} {filteredTracks.length === 1 ? 'item' : 'items'}
              </span>
              {sourceFilter && !forcedSubtab && (
                <button
                  type="button"
                  onClick={onClearSourceFilter}
                  className="inline-flex items-center gap-1 text-xs text-[#E08E45] hover:text-[#EB9F59] whitespace-nowrap"
                >
                  <X className="w-3 h-3" />
                  <span>Show all</span>
                </button>
              )}
            </>
          )}

          {/* Shrunken Ad / Online Strip in Title Area when video is playing (disappears completely at full-size video) */}
          {showTitleAreaAd && (
            <div
              aria-label={showUsersInAdSpace ? 'Online users' : 'Compact ad placement'}
              className={`ml-1 inline-flex items-center gap-2 px-2.5 py-1 rounded-lg border text-[11px] shrink-0 transition-opacity duration-200 ${
                adPlaying
                  ? 'border-[#E08E45]/50 bg-[#E08E45]/10 text-[#F5CFA0]'
                  : showUsersInAdSpace
                    ? 'border-white/10 bg-[#131720] text-[#D1D5DB]'
                    : 'border-dashed border-white/[0.18] bg-[#11141C] text-[#9CA3AF]'
              }`}
            >
              {adPlaying ? (
                <span className="font-medium whitespace-nowrap">Ad Playing</span>
              ) : showUsersInAdSpace ? (
                <>
                  <Users className="w-3 h-3 text-emerald-400 shrink-0" />
                  <span className="font-mono tabular-nums text-emerald-300 whitespace-nowrap">
                    {onlineRoster.length} online
                  </span>
                  <div className="hidden sm:flex items-center gap-1">
                    {onlineRoster.slice(0, 3).map((person) => (
                      <button
                        key={person.uid}
                        type="button"
                        onClick={() => onOpenProxyRoom?.(person)}
                        className="text-[11px] text-[#D1D5DB] hover:text-white truncate max-w-[74px]"
                        title={`Open ${person.displayName}'s Proxy Room`}
                      >
                        {person.uid === myUid ? 'You' : person.displayName}
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <span className="font-display font-medium tracking-wide whitespace-nowrap">
                  Your Ad Here
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 sm:gap-2.5 w-full sm:w-auto">
          {/* Non-Disruptive Global Multi-Source Search Bar with Live Song Dropdown */}
          <div ref={searchBoxRef} className="relative flex-1 min-w-[180px] sm:flex-initial sm:w-72">
            {searching ? (
              <Loader2 className="w-3.5 h-3.5 text-[#E08E45] animate-spin absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            ) : (
              <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            )}
            <input
              type="text"
              value={localSearchText}
              onFocus={() => {
                if (localSearchText.trim().length > 0) setSearchDropdownOpen(true);
              }}
              onChange={(e) => commitSearchText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  if (searchDropdownOpen) {
                    setSearchDropdownOpen(false);
                  } else if (localSearchText || searchQuery) {
                    commitSearchText('', true);
                  }
                  return;
                }
                if (
                  e.key === 'ArrowDown' &&
                  searchDropdownOpen &&
                  flatDropdownItems.length > 0
                ) {
                  e.preventDefault();
                  setSearchHighlightIdx((i) => Math.min(flatDropdownItems.length - 1, i + 1));
                  return;
                }
                if (
                  e.key === 'ArrowUp' &&
                  searchDropdownOpen &&
                  flatDropdownItems.length > 0
                ) {
                  e.preventDefault();
                  setSearchHighlightIdx((i) => Math.max(0, i - 1));
                  return;
                }
                if (e.key === 'Enter') {
                  if (localSearchText !== searchQuery) {
                    commitSearchText(localSearchText, true);
                  }
                  if (onAddYouTubeLinks && isPastedYouTubeLink) {
                    e.preventDefault();
                    setYtSearchAdding(true);
                    void onAddYouTubeLinks(localSearchText || searchQuery, 'play-now')
                      .then((ok) => {
                        if (ok) {
                          commitSearchText('', true);
                          setSearchDropdownOpen(false);
                        }
                      })
                      .finally(() => setYtSearchAdding(false));
                    return;
                  }
                  if (searchDropdownOpen && flatDropdownItems.length > 0) {
                    e.preventDefault();
                    const clampedIdx = Math.max(
                      0,
                      Math.min(searchHighlightIdx, flatDropdownItems.length - 1)
                    );
                    const picked = flatDropdownItems[clampedIdx];
                    if (picked?.kind === 'artist') {
                      setSearchDropdownOpen(false);
                      onVisitArtist(picked.artist.name, null);
                      return;
                    }
                    if (picked?.kind === 'album') {
                      setSearchDropdownOpen(false);
                      onVisitArtist(picked.album.artist, picked.album.name);
                      return;
                    }
                    if (picked?.kind === 'song') {
                      if (onSelectSearchTrack) {
                        onSelectSearchTrack(picked.track);
                      } else if (isImageTrack(picked.track)) {
                        onOpenImage(picked.track);
                      } else {
                        onPlayTrack(picked.track);
                      }
                      setSearchDropdownOpen(false);
                    }
                  }
                }
              }}
              placeholder={
                uiLanguage !== 'en'
                  ? translateUi(uiLanguage, 'library.searchPlaceholder')
                  : forcedSubtab === 'images' || subtab === 'images'
                    ? 'Search images…'
                    : activeSearchCategory === 'artists'
                      ? 'Search artists, albums, or songs…'
                      : activeSearchCategory === 'albums'
                        ? 'Search albums, artists, or songs…'
                        : 'Search songs, albums, or artists…'
              }
              aria-expanded={searchDropdownOpen && hasSearchQuery}
              aria-haspopup="listbox"
              className="w-full rounded-lg bg-[#15181F] border border-white/[0.1] pl-9 pr-8 py-2 sm:py-1.5 text-[13px] sm:text-xs text-[#F3F4F6] placeholder-[#9CA3AF] focus:outline-none focus:border-[#E08E45]"
            />
            {(localSearchText || searchQuery) && (
              <button
                type="button"
                onClick={() => {
                  commitSearchText('', true);
                  setSearchDropdownOpen(false);
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-white/[0.08]"
                aria-label="Clear search"
                title="Clear search (Esc)"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            {/* Category-Aware Global Search Dropdown rendered in a viewport-clamped portal so smaller windows never clip or squish results */}
            {searchDropdownOpen &&
              hasSearchQuery &&
              !isPastedYouTubeLink &&
              searchDropdownLayout &&
              typeof document !== 'undefined' &&
              createPortal(
                <div
                  role="listbox"
                  aria-label="Search results"
                  data-search-dropdown="true"
                  style={{
                    position: 'fixed',
                    top: `${searchDropdownLayout.top}px`,
                    left: `${searchDropdownLayout.left}px`,
                    width: `${searchDropdownLayout.width}px`,
                    maxHeight: `${searchDropdownLayout.maxHeight}px`,
                  }}
                  className="z-[130] flex flex-col rounded-xl bg-[#11141B] border border-[#E08E45]/55 shadow-[0_24px_64px_rgba(0,0,0,0.92)] ring-1 ring-black/60 overflow-hidden"
                >
                  <div className="px-3.5 py-2.5 bg-[#161B26] border-b border-white/[0.09] shrink-0 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <Search className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
                        <span className="text-[#E5E7EB] font-medium truncate">
                          {searching
                            ? `Searching for "${trimmedSearch}"…`
                            : [
                                dropdownMatchingArtists.length > 0
                                  ? `${dropdownMatchingArtists.length} ${dropdownMatchingArtists.length === 1 ? 'artist' : 'artists'}`
                                  : null,
                                dropdownMatchingAlbums.length > 0
                                  ? `${dropdownMatchingAlbums.length} ${dropdownMatchingAlbums.length === 1 ? 'album' : 'albums'}`
                                  : null,
                                dropdownSearchResults.length > 0
                                  ? `${dropdownSearchResults.length} ${dropdownSearchResults.length === 1 ? 'song' : 'songs'}`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(' · ') || `No matches for "${trimmedSearch}"`}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSearchDropdownOpen(false)}
                        className="p-1 rounded text-[#9CA3AF] hover:text-white hover:bg-white/[0.08] shrink-0"
                        title="Close results (Esc)"
                        aria-label="Close search results"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {orderedSearchSections.length > 1 && (
                      <div
                        className="flex items-center gap-1 overflow-x-auto no-scrollbar"
                        role="tablist"
                        aria-label="Filter search results by category"
                      >
                        <button
                          type="button"
                          role="tab"
                          aria-selected={searchDropdownFilter === 'all'}
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={() => setSearchDropdownFilter('all')}
                          className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                            searchDropdownFilter === 'all'
                              ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                              : 'bg-[#1D2331] text-[#D1D5DB] hover:text-white hover:bg-[#252C3D]'
                          }`}
                        >
                          All
                        </button>
                        {orderedSearchSections.map((sec) => {
                          const count =
                            sec === 'artists'
                              ? dropdownMatchingArtists.length
                              : sec === 'albums'
                                ? dropdownMatchingAlbums.length
                                : dropdownSearchResults.length;
                          const label =
                            sec === 'artists' ? 'Artists' : sec === 'albums' ? 'Albums' : 'Songs';
                          const active = searchDropdownFilter === sec;
                          return (
                            <button
                              key={`search-filter-${sec}`}
                              type="button"
                              role="tab"
                              aria-selected={active}
                              onMouseDown={(e) => e.stopPropagation()}
                              onClick={() => setSearchDropdownFilter(sec)}
                              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                                active
                                  ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                                  : 'bg-[#1D2331] text-[#D1D5DB] hover:text-white hover:bg-[#252C3D]'
                              }`}
                            >
                              {label} ({count})
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {flatDropdownItems.length === 0 ? (
                    <div className="px-4 py-7 text-center text-sm text-[#CBD5E1]">
                      {searching
                        ? 'Searching connected sources…'
                        : `No artists, albums, or songs found for "${trimmedSearch}"`}
                    </div>
                  ) : (
                    <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain divide-y divide-white/[0.07]">
                      {(() => {
                        const isNarrow = searchDropdownLayout.isNarrow;
                        let runningIdx = 0;
                        return visibleSearchSections.map((sectionKind, sectionOrderIdx) => {
                          const isPrimaryCategory =
                            sectionKind === activeSearchCategory ||
                            (sectionOrderIdx === 0 && !visibleSearchSections.includes(activeSearchCategory));

                          if (sectionKind === 'artists') {
                            const startOffset = runningIdx;
                            runningIdx += dropdownMatchingArtists.length;
                            return (
                              <div
                                key="search-sec-artists"
                                className={
                                  isPrimaryCategory
                                    ? 'bg-gradient-to-b from-[#E08E45]/[0.11] via-[#141824] to-[#11141B]'
                                    : 'bg-[#12161F]'
                                }
                              >
                                <div
                                  className={`px-3.5 py-2 text-[11px] font-medium uppercase tracking-wider border-b flex items-center justify-between gap-2 ${
                                    isPrimaryCategory
                                      ? 'text-[#F5CFA0] border-[#E08E45]/25 bg-[#E08E45]/10'
                                      : 'text-[#CBD5E1] border-white/[0.06] bg-[#151924]'
                                  }`}
                                >
                                  <span className="inline-flex items-center gap-1.5">
                                    <User className="w-3.5 h-3.5 text-[#E08E45]" />
                                    <span>Artists</span>
                                  </span>
                                  {!isNarrow && (
                                    <span className={isPrimaryCategory ? 'text-[#F5CFA0]/85 text-[10.5px] normal-case' : 'text-[#9CA3AF] text-[10.5px] normal-case'}>
                                      Open Artist Page
                                    </span>
                                  )}
                                </div>
                                {dropdownMatchingArtists.map((artist, aIdx) => {
                                  const combinedIdx = startOffset + aIdx;
                                  const isHighlighted = combinedIdx === searchHighlightIdx;
                                  const photoUrl = artistPhotos[artist.key] || artist.artworkUrl;
                                  return (
                                    <button
                                      key={`search-artist-${artist.key}`}
                                      type="button"
                                      role="option"
                                      aria-selected={isHighlighted}
                                      onMouseEnter={() => setSearchHighlightIdx(combinedIdx)}
                                      onMouseDown={(e) => e.stopPropagation()}
                                      onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        setSearchDropdownOpen(false);
                                        onVisitArtist(artist.name, null);
                                      }}
                                      className={`group w-full px-3.5 py-2.5 flex items-center gap-3 text-left transition-colors border-l-2 ${
                                        isHighlighted
                                          ? 'bg-[#E08E45]/22 border-[#E08E45]'
                                          : isPrimaryCategory
                                            ? 'border-[#E08E45]/45 hover:bg-[#E08E45]/14 hover:border-[#E08E45]'
                                            : 'border-transparent hover:bg-white/[0.06]'
                                      }`}
                                    >
                                      <div
                                        className="w-10 h-10 rounded-full bg-[#181B24] border border-white/[0.14] overflow-hidden shrink-0 flex items-center justify-center shadow-sm"
                                        style={!photoUrl ? { background: artistGradient(artist.name) } : undefined}
                                      >
                                        {photoUrl ? (
                                          <img
                                            src={photoUrl}
                                            alt={artist.name}
                                            referrerPolicy="no-referrer"
                                            className="w-full h-full object-cover"
                                          />
                                        ) : (
                                          <span className="text-xs font-display font-bold text-white/90">
                                            {artistInitials(artist.name)}
                                          </span>
                                        )}
                                      </div>
                                      <div className="min-w-0 flex-1">
                                        <div className="text-sm font-semibold text-[#F9FAFB] leading-snug line-clamp-2 break-words">
                                          {artist.name}
                                        </div>
                                        <div className="text-xs text-[#CBD5E1] mt-0.5 truncate">
                                          {artist.albumNames.size}{' '}
                                          {artist.albumNames.size === 1 ? 'album' : 'albums'} ·{' '}
                                          {artist.trackCount}{' '}
                                          {artist.trackCount === 1 ? 'track' : 'tracks'}
                                        </div>
                                      </div>
                                      <span
                                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors shrink-0 ${
                                          isHighlighted || (isPrimaryCategory && aIdx === 0)
                                            ? 'bg-[#E08E45] text-[#0B0C0E]'
                                            : 'bg-[#1D2333] border border-white/12 text-[#F5CFA0] group-hover:bg-[#E08E45] group-hover:text-[#0B0C0E]'
                                        }`}
                                      >
                                        <span>{isNarrow ? 'Open' : 'Artist'}</span>
                                        <ChevronRight className="w-3.5 h-3.5" />
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            );
                          }

                          if (sectionKind === 'albums') {
                            const startOffset = runningIdx;
                            runningIdx += dropdownMatchingAlbums.length;
                            return (
                              <div
                                key="search-sec-albums"
                                className={
                                  isPrimaryCategory
                                    ? 'bg-gradient-to-b from-[#E08E45]/[0.11] via-[#141824] to-[#11141B]'
                                    : 'bg-[#12161F]'
                                }
                              >
                                <div
                                  className={`px-3.5 py-2 text-[11px] font-medium uppercase tracking-wider border-b flex items-center justify-between gap-2 ${
                                    isPrimaryCategory
                                      ? 'text-[#F5CFA0] border-[#E08E45]/25 bg-[#E08E45]/10'
                                      : 'text-[#CBD5E1] border-white/[0.06] bg-[#151924]'
                                  }`}
                                >
                                  <span className="inline-flex items-center gap-1.5">
                                    <Disc3 className="w-3.5 h-3.5 text-[#E08E45]" />
                                    <span>Albums</span>
                                  </span>
                                  {!isNarrow && (
                                    <span className={isPrimaryCategory ? 'text-[#F5CFA0]/85 text-[10.5px] normal-case' : 'text-[#9CA3AF] text-[10.5px] normal-case'}>
                                      Click row to open album
                                    </span>
                                  )}
                                </div>
                                {dropdownMatchingAlbums.map((alb, albIdx) => {
                                  const combinedIdx = startOffset + albIdx;
                                  const isHighlighted = combinedIdx === searchHighlightIdx;
                                  const actionButtons = (
                                    <div
                                      className={`flex items-center gap-1.5 shrink-0 ${
                                        isNarrow ? 'mt-2 pl-[52px] flex-wrap' : ''
                                      }`}
                                    >
                                      <button
                                        type="button"
                                        onPointerDown={(e) => e.stopPropagation()}
                                        onMouseDown={(e) => e.stopPropagation()}
                                        onClick={(e) => {
                                          e.preventDefault();
                                          e.stopPropagation();
                                          triggerPlayAllWithFeedback(
                                            alb.tracks,
                                            `search-alb-play:${alb.key}`,
                                            { label: alb.name, kind: 'album' }
                                          );
                                          setSearchDropdownOpen(false);
                                        }}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#F09D52] transition-colors shadow-sm"
                                        title={`Play "${alb.name}" now`}
                                        aria-label={`Play album ${alb.name}`}
                                      >
                                        <Play className="w-3 h-3 fill-current" />
                                        <span>Play</span>
                                      </button>
                                      <button
                                        type="button"
                                        onPointerDown={(e) => e.stopPropagation()}
                                        onMouseDown={(e) => e.stopPropagation()}
                                        onClick={(e) => {
                                          e.preventDefault();
                                          e.stopPropagation();
                                          triggerQueueTracksWithFeedback(
                                            alb.tracks,
                                            `search-alb-queue:${alb.key}`,
                                            { label: alb.name, kind: 'album', mode: 'next' }
                                          );
                                        }}
                                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors ${
                                          recentlyQueuedKey === `search-alb-queue:${alb.key}`
                                            ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                                            : 'bg-[#172133] border-sky-400/45 text-sky-200 hover:bg-sky-500/25 hover:text-white'
                                        }`}
                                        title={`Queue "${alb.name}" up next`}
                                        aria-label={`Queue album ${alb.name}`}
                                      >
                                        {recentlyQueuedKey === `search-alb-queue:${alb.key}` ? (
                                          <>
                                            <CheckCircle2 className="w-3 h-3" />
                                            <span>Queued</span>
                                          </>
                                        ) : (
                                          <>
                                            <ListPlus className="w-3 h-3" />
                                            <span>Queue</span>
                                          </>
                                        )}
                                      </button>
                                      <span
                                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors ${
                                          isHighlighted || (isPrimaryCategory && albIdx === 0)
                                            ? 'bg-white/15 text-white'
                                            : 'bg-[#1D2333] border border-white/12 text-[#E5E7EB] group-hover:text-white'
                                        }`}
                                      >
                                        <span>Tracks</span>
                                        <ChevronRight className="w-3.5 h-3.5" />
                                      </span>
                                    </div>
                                  );

                                  return (
                                    <div
                                      key={`search-album-${alb.key}`}
                                      role="option"
                                      aria-selected={isHighlighted}
                                      onMouseEnter={() => setSearchHighlightIdx(combinedIdx)}
                                      onMouseDown={(e) => e.stopPropagation()}
                                      onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        setSearchDropdownOpen(false);
                                        onVisitArtist(alb.artist, alb.name);
                                      }}
                                      className={`group w-full px-3.5 py-2.5 text-left transition-colors cursor-pointer border-l-2 ${
                                        isNarrow ? 'flex flex-col' : 'flex items-center gap-3'
                                      } ${
                                        isHighlighted
                                          ? 'bg-[#E08E45]/22 border-[#E08E45]'
                                          : isPrimaryCategory
                                            ? 'border-[#E08E45]/45 hover:bg-[#E08E45]/14 hover:border-[#E08E45]'
                                            : 'border-transparent hover:bg-white/[0.06]'
                                      }`}
                                    >
                                      <div className="flex items-start gap-3 min-w-0 flex-1">
                                        <div
                                          className="w-10 h-10 rounded-md bg-[#181B24] border border-white/[0.14] overflow-hidden shrink-0 flex items-center justify-center shadow-sm mt-0.5"
                                          style={!alb.artworkUrl ? { background: artistGradient(alb.name) } : undefined}
                                        >
                                          {alb.artworkUrl ? (
                                            <img
                                              src={alb.artworkUrl}
                                              alt={alb.name}
                                              referrerPolicy="no-referrer"
                                              className="w-full h-full object-cover"
                                            />
                                          ) : (
                                            <Disc3 className="w-4 h-4 text-white/80" />
                                          )}
                                        </div>
                                        <div className="min-w-0 flex-1">
                                          <div className="text-sm font-semibold text-[#F9FAFB] leading-snug line-clamp-2 break-words">
                                            {alb.name}
                                          </div>
                                          <div className="text-xs text-[#CBD5E1] mt-0.5 truncate">
                                            {alb.artist} ·{' '}
                                            <span className="font-mono tabular-nums text-[#E5E7EB]">
                                              {alb.tracks.length}{' '}
                                              {alb.tracks.length === 1 ? 'track' : 'tracks'}
                                            </span>
                                          </div>
                                        </div>
                                      </div>
                                      {actionButtons}
                                    </div>
                                  );
                                })}
                              </div>
                            );
                          }

                          // Songs section
                          const startOffset = runningIdx;
                          runningIdx += dropdownSearchResults.length;
                          return (
                            <div
                              key="search-sec-songs"
                              className={
                                isPrimaryCategory
                                  ? 'bg-gradient-to-b from-[#E08E45]/[0.09] via-[#131722] to-[#11141B]'
                                  : 'bg-[#11141B]'
                              }
                            >
                              <div
                                className={`px-3.5 py-2 text-[11px] font-medium uppercase tracking-wider border-b flex items-center justify-between gap-2 ${
                                  isPrimaryCategory
                                    ? 'text-[#F5CFA0] border-[#E08E45]/25 bg-[#E08E45]/10'
                                    : 'text-[#CBD5E1] border-white/[0.06] bg-[#151924]'
                                }`}
                              >
                                <span className="inline-flex items-center gap-1.5">
                                  <Music2 className="w-3.5 h-3.5 text-[#E08E45]" />
                                  <span>Songs</span>
                                </span>
                                {!isNarrow && (
                                  <span className={isPrimaryCategory ? 'text-[#F5CFA0]/85 text-[10.5px] normal-case' : 'text-[#9CA3AF] text-[10.5px] normal-case'}>
                                    Click row to play
                                  </span>
                                )}
                              </div>
                              {dropdownSearchResults.map((track, idx) => {
                                const combinedIdx = startOffset + idx;
                                const isHighlighted = combinedIdx === searchHighlightIdx;
                                const isCurrent = currentTrack?.id === track.id;
                                const isVideo = isVideoTrack(track);
                                const origin = getTrackOriginLabel(track);
                                const durLabel = formatDuration(track.durationSec, track.isLiveStream);

                                const songActions = (
                                  <div
                                    className={`flex items-center gap-1.5 shrink-0 ${
                                      isNarrow ? 'mt-2 pl-[52px] flex-wrap' : ''
                                    }`}
                                  >
                                    {!isNarrow && (
                                      <span className="font-mono text-[11px] tabular-nums text-[#9CA3AF] mr-0.5">
                                        {durLabel}
                                      </span>
                                    )}
                                    <span
                                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                                        isHighlighted || (isPrimaryCategory && idx === 0)
                                          ? 'bg-[#E08E45] text-[#0B0C0E]'
                                          : 'bg-[#1D2333] text-[#F3F4F6] group-hover:bg-[#E08E45] group-hover:text-[#0B0C0E]'
                                      }`}
                                    >
                                      <Play className="w-3 h-3 fill-current" />
                                      <span>Play</span>
                                    </span>
                                    {!isImageTrack(track) && onQueueSearchTrackNext && (
                                      <button
                                        type="button"
                                        onPointerDown={(e) => e.stopPropagation()}
                                        onMouseDown={(e) => e.stopPropagation()}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onQueueSearchTrackNext(track);
                                        }}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#1A202E] border border-white/[0.12] text-xs font-medium text-[#E5E7EB] hover:text-[#0B0C0E] hover:bg-[#E08E45] hover:border-[#E08E45] transition-colors"
                                        title="Queue Up Next"
                                        aria-label={`Queue ${track.title} up next`}
                                      >
                                        <ListPlus className="w-3.5 h-3.5" />
                                        <span>Queue</span>
                                      </button>
                                    )}
                                    {!isImageTrack(track) && (
                                      <button
                                        type="button"
                                        onPointerDown={(e) => e.stopPropagation()}
                                        onMouseDown={(e) => e.stopPropagation()}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onOpenAddToMenu(track, e.currentTarget.getBoundingClientRect());
                                        }}
                                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#1A202E] border border-white/[0.12] text-xs font-medium text-[#E5E7EB] hover:text-[#0B0C0E] hover:bg-[#E08E45] hover:border-[#E08E45] transition-colors"
                                        title="Add to playlist"
                                        aria-label={`Add ${track.title} to playlist`}
                                      >
                                        <Plus className="w-3.5 h-3.5" />
                                        {isNarrow && <span>Playlist</span>}
                                      </button>
                                    )}
                                    {isNarrow && durLabel && durLabel !== '0:00' && (
                                      <span className="ml-auto font-mono text-[11px] tabular-nums text-[#9CA3AF]">
                                        {durLabel}
                                      </span>
                                    )}
                                  </div>
                                );

                                return (
                                  <div
                                    key={`search-hit-${track.id}-${idx}`}
                                    role="option"
                                    aria-selected={isHighlighted}
                                    draggable={!isImageTrack(track)}
                                    onDragStart={(e) => {
                                      if (!isImageTrack(track)) handleTrackDragStart(e, track, 'library');
                                    }}
                                    onDragEnd={handleTrackDragEnd}
                                    onMouseEnter={() => setSearchHighlightIdx(combinedIdx)}
                                    onContextMenu={(e) => handleTrackRowContextMenu(e, track)}
                                    onClick={() => {
                                      if (onSelectSearchTrack) {
                                        onSelectSearchTrack(track);
                                      } else if (isImageTrack(track)) {
                                        onOpenImage(track);
                                      } else {
                                        onPlayTrack(track);
                                      }
                                      setSearchDropdownOpen(false);
                                    }}
                                    className={`group px-3.5 py-2.5 cursor-pointer transition-colors border-l-2 ${
                                      isNarrow ? 'flex flex-col' : 'flex items-center gap-3'
                                    } ${
                                      isHighlighted
                                        ? 'bg-[#E08E45]/22 border-[#E08E45]'
                                        : isPrimaryCategory
                                          ? 'border-[#E08E45]/35 hover:bg-[#E08E45]/12 hover:border-[#E08E45]'
                                          : 'border-transparent hover:bg-white/[0.06]'
                                    }`}
                                  >
                                    <div className="flex items-start gap-3 min-w-0 flex-1">
                                      <div className="w-10 h-10 rounded-md bg-[#181B24] border border-white/[0.12] overflow-hidden shrink-0 flex items-center justify-center relative mt-0.5">
                                        {track.artworkUrl ? (
                                          <img
                                            src={track.artworkUrl}
                                            alt={track.title}
                                            referrerPolicy="no-referrer"
                                            className="w-full h-full object-cover"
                                          />
                                        ) : isVideo ? (
                                          <Film className="w-4 h-4 text-[#9CA3AF]" />
                                        ) : (
                                          <Disc3 className="w-4 h-4 text-[#9CA3AF]" />
                                        )}
                                      </div>

                                      <div className="min-w-0 flex-1">
                                        <div className="flex items-start gap-1.5 min-w-0">
                                          <span
                                            className={`text-sm font-semibold leading-snug line-clamp-2 break-words ${
                                              isCurrent ? 'text-[#E08E45]' : 'text-[#F9FAFB]'
                                            }`}
                                          >
                                            {track.title}
                                          </span>
                                          {isVideo && (
                                            <span className="px-1 py-0.5 rounded bg-white/[0.09] text-[10px] font-mono uppercase text-[#D1D5DB] shrink-0 mt-0.5">
                                              VID
                                            </span>
                                          )}
                                        </div>
                                        <div className="text-xs text-[#CBD5E1] mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
                                          <button
                                            type="button"
                                            onPointerDown={(e) => e.stopPropagation()}
                                            onMouseDown={(e) => e.stopPropagation()}
                                            onClick={(e) => {
                                              e.preventDefault();
                                              e.stopPropagation();
                                              setSearchDropdownOpen(false);
                                              onVisitArtist(track.artist, null);
                                            }}
                                            className="hover:text-[#E08E45] hover:underline underline-offset-2 truncate max-w-full text-left"
                                            title={`Go to artist: ${track.artist}`}
                                          >
                                            {track.artist}
                                          </button>
                                          <span className="text-[#6B7280] shrink-0" aria-hidden="true">·</span>
                                          <button
                                            type="button"
                                            onPointerDown={(e) => e.stopPropagation()}
                                            onMouseDown={(e) => e.stopPropagation()}
                                            onClick={(e) => {
                                              e.preventDefault();
                                              e.stopPropagation();
                                              setSearchDropdownOpen(false);
                                              onVisitArtist(
                                                track.artist,
                                                (track.album || origin.primary || 'Singles & Loose Tracks').trim()
                                              );
                                            }}
                                            className="text-[#9CA3AF] hover:text-[#E08E45] hover:underline underline-offset-2 truncate max-w-full text-left"
                                            title={`Open album: ${track.album || origin.primary}`}
                                          >
                                            {origin.primary}
                                          </button>
                                        </div>
                                      </div>
                                    </div>

                                    {songActions}
                                  </div>
                                );
                              })}
                            </div>
                          );
                        });
                      })()}
                    </div>
                  )}
                </div>,
                document.body
              )}
          </div>

          {/* Single Randomize / In Order Toggle Button + Adjacent Allowed Types Radio Dropdown */}
          {!showImagesGrid && !showNotesView && subtab !== 'video' && (
            <div className="inline-flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleToggleLibraryOrderMode}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                  libraryRandomizeOn
                    ? 'bg-[#E08E45]/18 border-[#E08E45]/60 text-[#F5CFA0] hover:bg-[#E08E45]/25'
                    : 'bg-[#181B22] border-white/10 text-[#D1D5DB] hover:text-[#F3F4F6] hover:border-white/25'
                }`}
                title={
                  libraryRandomizeOn
                    ? 'Randomize ON — click to switch to In Order for this library tab'
                    : 'In Order — click to reshuffle allowed tracks for this library tab'
                }
                aria-pressed={libraryRandomizeOn}
              >
                {libraryRandomizeOn ? (
                  <Shuffle className="w-3.5 h-3.5 text-[#E08E45]" />
                ) : (
                  <ListOrdered className="w-3.5 h-3.5 text-[#9CA3AF]" />
                )}
                <span>{libraryRandomizeOn ? 'Randomize' : 'In Order'}</span>
              </button>

              <SonicGenreChooser
                allowedTypes={allowedTypes}
                useSonicTrueType={useSonicTrueType}
                counts={currentSettingTypeCounts}
                onToggleType={handleToggleAllowedType}
                onResetAll={handleResetAllowedTypes}
                onToggleUseSonicTrueType={handleToggleUseSonicTrueType}
                size="md"
                align="right"
                footerExtra={
                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/[0.06]">
                    <span className="text-[10px] font-mono tabular-nums text-[#9CA3AF]">
                      {sonicFingerprintedCount > 0
                        ? `${sonicFingerprintedCount} audio-verified`
                        : 'Auto-learns as tracks play'}
                    </span>
                    {onResolveTrackAudioUrl && (
                      <button
                        type="button"
                        onClick={() => void handleScanAudioSpectra()}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors whitespace-nowrap ${
                          scanningSonic.active
                            ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                            : 'bg-[#181B22] border-white/12 text-[#D1D5DB] hover:text-[#E08E45] hover:border-[#E08E45]/50'
                        }`}
                      >
                        {scanningSonic.active ? (
                          <>
                            <Loader2 className="w-3 h-3 animate-spin" />
                            <span>
                              Scanning {scanningSonic.done}/{scanningSonic.total}…
                            </span>
                          </>
                        ) : (
                          <>
                            <AudioWaveform className="w-3 h-3 text-[#E08E45]" />
                            <span>Scan Spectra</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                }
              />
            </div>
          )}

          {filteredTracks.length > 0 &&
            !showArtistGrid &&
            !showAlbumGrid &&
            !showPlaylistGrid &&
            !showImagesGrid &&
            !showNotesView && (
              <button
                type="button"
                onClick={() =>
                  triggerPlayAllWithFeedback(filteredTracks, 'header-play-all', {
                    label: selectedAlbum || activePlaylist?.name || selectedArtist || 'Library',
                    kind: selectedAlbum
                      ? 'album'
                      : activePlaylist
                        ? 'playlist'
                        : selectedArtist
                          ? 'artist'
                          : 'list',
                  })
                }
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                  recentlyQueuedKey === 'header-play-all'
                    ? 'bg-emerald-400 text-[#0B0C0E] ring-2 ring-emerald-300/60 shadow-[0_0_16px_rgba(52,211,153,0.45)]'
                    : 'bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59]'
                }`}
              >
                {recentlyQueuedKey === 'header-play-all' ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Sent to Queue ({filteredTracks.length})</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>
                      {libraryRandomizeOn || subtabSortMode === 'shuffle'
                        ? 'Play Shuffled'
                        : 'Play All'}
                    </span>
                  </>
                )}
              </button>
            )}

          {onOpenTrackRecovery && (
            <button
              type="button"
              onClick={onOpenTrackRecovery}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                suspectTrackCount > 0
                  ? 'bg-amber-500/15 border-amber-400/40 text-amber-200 hover:bg-amber-500/25'
                  : 'bg-[#181B22] border-white/10 text-[#D1D5DB] hover:text-[#E08E45] hover:border-[#E08E45]/50'
              }`}
              title="Crawl for unnamed or randomly-named duplicates, compare A/B by ear, guard beat packs & sample libraries, and look up unknown tracks"
            >
              <ScanSearch className="w-3.5 h-3.5" />
              <span>Recover Tracks</span>
              {suspectTrackCount > 0 && (
                <span className="font-mono tabular-nums text-[10px] px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-100">
                  {suspectTrackCount}
                </span>
              )}
            </button>
          )}

          {activePlaylist && !selectedArtist && (
            <button
              type="button"
              onClick={() =>
                onSendToFaze({
                  itemType: 'playlist',
                  title: activePlaylist.name,
                  artist: `${activePlaylist.tracks.length} tracks`,
                  sourceName: 'FAZER Playlist',
                  artworkUrl: activePlaylist.tracks.find((t) => t.artworkUrl)?.artworkUrl,
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#181B22] border border-white/10 text-[#D1D5DB] hover:text-[#E08E45] hover:border-[#E08E45]/50 transition-colors whitespace-nowrap shrink-0"
              title="Send this playlist to a FAZE user"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send to FAZE</span>
            </button>
          )}

          {activePlaylist && activePlaylist.id !== '__history__' && !selectedArtist && (
            <button
              type="button"
              onClick={() => onDeletePlaylist(activePlaylist.id)}
              className="inline-flex items-center justify-center p-1.5 rounded-lg bg-red-500/10 border border-red-500/35 text-red-400 hover:bg-red-500/20 hover:text-red-300 transition-colors shrink-0"
              title={`Delete "${activePlaylist.name}"`}
              aria-label={`Delete playlist ${activePlaylist.name}`}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Instant Pasted YouTube Link Action Bar (appears when a user pastes an individual video or album/playlist URL into the search box) */}
      {onAddYouTubeLinks && isPastedYouTubeLink && (
          <div className="px-3 sm:px-5 py-2 border-b border-[#E08E45]/35 bg-[#1B140C] flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
            <span className="text-[#F5CFA0] inline-flex items-center gap-2 min-w-0 truncate">
              <Film className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
              <span className="truncate">
                YouTube link detected — import tracks to Library & Playlists or play now:
              </span>
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={ytSearchAdding}
                onClick={() => {
                  setYtSearchAdding(true);
                  void onAddYouTubeLinks(searchQuery, 'library-only')
                    .then((ok) => {
                      if (ok) onSearchChange('');
                    })
                    .finally(() => setYtSearchAdding(false));
                }}
                className="px-2.5 py-1 rounded bg-[#181B22] border border-white/15 text-[#E5E7EB] hover:text-white disabled:opacity-50"
              >
                {ytSearchAdding ? 'Importing…' : 'Import'}
              </button>
              <button
                type="button"
                disabled={ytSearchAdding}
                onClick={() => {
                  setYtSearchAdding(true);
                  void onAddYouTubeLinks(searchQuery, 'queue-next')
                    .then((ok) => {
                      if (ok) onSearchChange('');
                    })
                    .finally(() => setYtSearchAdding(false));
                }}
                className="px-2.5 py-1 rounded bg-[#1E222B] border border-white/15 text-[#F3F4F6] hover:border-[#E08E45] disabled:opacity-50"
              >
                Queue Next
              </button>
              <button
                type="button"
                disabled={ytSearchAdding}
                onClick={() => {
                  setYtSearchAdding(true);
                  void onAddYouTubeLinks(searchQuery, 'play-now')
                    .then((ok) => {
                      if (ok) onSearchChange('');
                    })
                    .finally(() => setYtSearchAdding(false));
                }}
                className="px-3 py-1 rounded bg-[#E08E45] text-[#0B0C0E] font-semibold hover:bg-[#EB9F59] disabled:opacity-50"
              >
                {ytSearchAdding ? 'Loading…' : 'Play Now'}
              </button>
            </div>
          </div>
        )}

      {/* Mobile Area Strip (<lg) + Desktop Contextual Loop / View Controls Row */}
      {!activePlaylist && (
        <div className="px-3 sm:px-5 py-2 border-b border-white/[0.06] bg-[#0B0C0E] flex flex-wrap items-center justify-between gap-2 sm:gap-3 shrink-0">
          {!forcedSubtab ? (
            <div
              className={`${
                isSplitLayout ? 'flex lg:hidden' : 'flex'
              } items-center gap-1 overflow-x-auto no-scrollbar max-w-full`}
            >
              {subtabs.map((tab) => {
                const active = subtab === tab.id && !selectedArtist;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleSelectLibrarySubtab(tab.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#1D212B] text-[#F3F4F6] border border-white/10'
                        : 'text-[#9CA3AF] hover:text-[#F3F4F6] border border-transparent'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {typeof tab.count === 'number' && (
                      <span className="ml-1.5 font-mono text-[11px] tabular-nums text-[#6B7280]">
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="text-xs text-[#9CA3AF]">
              Click any image for Compact → Larger → Full Stage viewer &amp; slideshow while music keeps playing.
            </div>
          )}

          {/* Contextual Controls (Loop & Size live in the single bottom transport bar) */}
          <div className="flex flex-wrap items-center gap-2.5">
            {(showArtistGrid || showImagesGrid) && (
              <div className="flex items-center gap-2.5">
              {showArtistGrid && (
                <button
                  type="button"
                  disabled={fetchingWebPhotos}
                  onClick={() => void handleFetchWebArtistPhotos()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#181B22] border border-white/10 text-[#F3F4F6] hover:border-[#E08E45]/60 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <Globe className="w-3.5 h-3.5 text-[#E08E45]" />
                  <span>{fetchingWebPhotos ? 'Searching web…' : 'Fetch Web Photos'}</span>
                </button>
              )}
              {showImagesGrid && (
                <button
                  type="button"
                  onClick={onAddFilesClick}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#181B22] border border-white/10 text-[#F3F4F6] hover:border-[#E08E45]/60 transition-colors whitespace-nowrap"
                >
                  <ImagePlus className="w-3.5 h-3.5 text-[#E08E45]" />
                  <span>Import Media</span>
                </button>
              )}
              </div>
            )}
          </div>

          {showPlaylistGrid && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowItunesTip((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs text-[#9CA3AF] hover:text-[#F3F4F6] transition-colors whitespace-nowrap"
              >
                <HelpCircle className="w-3.5 h-3.5 text-[#6B7280]" />
                <span>Where are iTunes playlists kept?</span>
              </button>
              {showItunesTip && (
                <div className="absolute right-0 top-7 z-30 w-96 max-w-[calc(100vw-2rem)] rounded-lg bg-[#161920] border border-white/12 p-3.5 text-xs text-[#9CA3AF] shadow-2xl space-y-2">
                  <div className="font-medium text-[#D1D5DB]">iTunes Playlist Locations</div>
                  <p className="leading-relaxed">
                    <span className="text-[#D1D5DB]">Windows:</span>{' '}
                    <code className="font-mono text-[11px] text-[#9CA3AF]">
                      C:\Users\&lt;Name&gt;\Music\iTunes\iTunes Music Library.xml
                    </code>
                  </p>
                  <p className="leading-relaxed">
                    <span className="text-[#D1D5DB]">macOS:</span>{' '}
                    <code className="font-mono text-[11px] text-[#9CA3AF]">
                      ~/Music/iTunes/iTunes Music Library.xml
                    </code>
                  </p>
                  <p className="text-[11px] text-[#6B7280] leading-relaxed">
                    If the XML file is missing, open iTunes → Edit → Preferences → Advanced → enable &ldquo;Share iTunes Library XML&rdquo;, or export any playlist via File → Library → Export Playlist (.m3u8 / .xml) and drag it onto CloudPlay.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Universal Creation Date (Newest / Oldest), A–Z, Z–A, and Shuffle order bar across ALL subtabs */}
      <div className="px-3 sm:px-5 py-1.5 border-b border-white/[0.05] bg-[#0D0F13] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="flex items-center gap-0.5 bg-[#12141A] p-0.5 rounded-md border border-white/[0.08]"
            role="group"
            aria-label="Subtab sort order"
          >
            <button
              type="button"
              onClick={() => handleSelectSubtabSortMode('date-desc')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                subtabSortMode === 'date-desc' ||
                (subtabSortMode === 'default' && !libraryRandomizeOn)
                  ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                  : 'text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-white/[0.04]'
              }`}
              title={
                showArtistGrid
                  ? 'Sort by date of last album created (newest first)'
                  : 'Sort by album/song creation date (newest first)'
              }
              aria-pressed={
                subtabSortMode === 'date-desc' ||
                (subtabSortMode === 'default' && !libraryRandomizeOn)
              }
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Newest</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectSubtabSortMode('date-asc')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                subtabSortMode === 'date-asc'
                  ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                  : 'text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-white/[0.04]'
              }`}
              title={
                showArtistGrid
                  ? 'Sort by date of last album created (oldest first)'
                  : 'Sort by album/song creation date (oldest first)'
              }
              aria-pressed={subtabSortMode === 'date-asc'}
            >
              <span>Oldest</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectSubtabSortMode('alpha-asc')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                subtabSortMode === 'alpha-asc'
                  ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                  : 'text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-white/[0.04]'
              }`}
              title="Sort A–Z"
              aria-pressed={subtabSortMode === 'alpha-asc'}
            >
              <ArrowDownAZ className="w-3.5 h-3.5" />
              <span>A–Z</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectSubtabSortMode('alpha-desc')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                subtabSortMode === 'alpha-desc'
                  ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                  : 'text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-white/[0.04]'
              }`}
              title="Sort Z–A"
              aria-pressed={subtabSortMode === 'alpha-desc'}
            >
              <ArrowUpZA className="w-3.5 h-3.5" />
              <span>Z–A</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectSubtabSortMode('shuffle')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                subtabSortMode === 'shuffle' || (subtabSortMode === 'default' && libraryRandomizeOn)
                  ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                  : 'text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-white/[0.04]'
              }`}
              title="Shuffle this view (click again to reshuffle)"
              aria-pressed={subtabSortMode === 'shuffle' || (subtabSortMode === 'default' && libraryRandomizeOn)}
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span>Shuffle</span>
            </button>
          </div>

          <span className="text-[11px] font-mono tabular-nums text-[#6B7280] whitespace-nowrap">
            {showArtistGrid
              ? `${artistEntries.length.toLocaleString()} ${artistEntries.length === 1 ? 'artist' : 'artists'}`
              : showAlbumGrid
                ? `${allAlbums.length.toLocaleString()} ${allAlbums.length === 1 ? 'album' : 'albums'}`
                : showPlaylistGrid
                  ? `${displayedPlaylists.length.toLocaleString()} ${displayedPlaylists.length === 1 ? 'playlist' : 'playlists'} · ${playableCatalogTracks.length.toLocaleString()} tracks`
                  : showImagesGrid
                    ? `${imageTracks.length.toLocaleString()} ${imageTracks.length === 1 ? 'image' : 'images'}`
                    : showNotesView
                      ? `${notesList.length.toLocaleString()} ${notesList.length === 1 ? 'note' : 'notes'}`
                      : `${filteredTracks.length.toLocaleString()} ${filteredTracks.length === 1 ? 'track' : 'tracks'}`}
            {' · '}
            {subtabSortMode === 'shuffle' || (subtabSortMode === 'default' && libraryRandomizeOn)
              ? 'Shuffled'
              : subtabSortMode === 'date-asc'
                ? showArtistGrid
                  ? 'Last Album (Oldest)'
                  : 'Oldest Created'
                : subtabSortMode === 'alpha-desc'
                  ? 'Z–A'
                  : subtabSortMode === 'alpha-asc'
                    ? 'A–Z'
                    : showArtistGrid
                      ? 'Last Album (Newest)'
                      : 'Newest Created'}
          </span>
        </div>

        {!showImagesGrid && !showNotesView && (filteredTracks.length > 0 || (showPlaylistGrid && playableCatalogTracks.length > 0)) && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                const listToPlay = showPlaylistGrid
                  ? activeTabPlaylistTracks.length > 0
                    ? activeTabPlaylistTracks
                    : playableCatalogTracks
                  : filteredTracks;
                triggerPlayAllWithFeedback(listToPlay, 'subtab-bar-play', {
                  label:
                    selectedAlbum ||
                    selectedArtist ||
                    activePlaylist?.name ||
                    (subtab === 'music' ? 'Music' : subtab),
                  kind: selectedAlbum
                    ? 'album'
                    : selectedArtist
                      ? 'artist'
                      : activePlaylist
                        ? 'playlist'
                        : 'list',
                });
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-all whitespace-nowrap ${
                recentlyQueuedKey === 'subtab-bar-play'
                  ? 'bg-emerald-400 text-[#0B0C0E] ring-2 ring-emerald-300/50'
                  : 'bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59]'
              }`}
              title={`Play in ${
                subtabSortMode === 'shuffle'
                  ? 'shuffled'
                  : subtabSortMode === 'date-asc'
                    ? 'oldest created'
                    : subtabSortMode === 'alpha-desc'
                      ? 'Z–A'
                      : subtabSortMode === 'alpha-asc'
                        ? 'A–Z'
                        : 'newest created'
              } order`}
            >
              {recentlyQueuedKey === 'subtab-bar-play' ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Queued</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>{subtabSortMode === 'shuffle' ? 'Play Shuffled' : 'Play'}</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Genre filter row when Genre subtab is selected */}
      {subtab === 'genre' && !activePlaylist && !selectedArtist && (
        <div className="px-7 py-2.5 border-b border-white/[0.05] bg-[#0D0F13] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSelectedGenre(null);
                syncPlayheadForView('genre', null);
              }}
              className={`px-2.5 py-1 rounded text-xs transition-colors ${
                selectedGenre === null
                  ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                  : 'bg-[#151820] text-[#9CA3AF] hover:text-[#F3F4F6]'
              }`}
            >
              All Genres{' '}
              <span className="font-mono text-[10px] opacity-75 tabular-nums">
                {genreEligibleTracks.length}
              </span>
            </button>
            {genreEntries.map(([g, count]) => (
              <button
                key={g}
                type="button"
                onClick={() => {
                  const nextGenre = g === selectedGenre ? null : g;
                  setSelectedGenre(nextGenre);
                  syncPlayheadForView('genre', nextGenre);
                }}
                className={`px-2.5 py-1 rounded text-xs transition-colors ${
                  selectedGenre === g
                    ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                    : 'bg-[#151820] text-[#9CA3AF] hover:text-[#F3F4F6]'
                }`}
              >
                {g}{' '}
                <span className="font-mono text-[10px] opacity-70 tabular-nums">{count}</span>
              </button>
            ))}
          </div>
          {excludedFromGenreCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectedGenre(null);
                setSubtab(untitledVariousCount > 0 ? 'untitled' : 'all');
              }}
              className="text-[11px] text-[#6B7280] hover:text-[#D1D5DB] transition-colors whitespace-nowrap"
              title="Numbered, unknown, and uncategorized files are excluded from genre drilldowns to keep playback flow clean"
            >
              {excludedFromGenreCount.toLocaleString()} numbered / uncategorized kept out →
            </button>
          )}
        </div>
      )}

      {/* Active Selection / Loop Status Strip */}
      {(selectionLoopIds.length > 0 || selectedTrackIds.length > 0) && (
        <div className="px-7 py-1.5 border-b border-white/[0.06] bg-[#10141C] flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
          <div className="flex flex-wrap items-center gap-3">
            {selectionLoopIds.length > 0 && (
              <span className="inline-flex items-center gap-1.5 text-emerald-300 font-medium">
                <Repeat className="w-3.5 h-3.5 text-emerald-400" />
                <span>
                  Looping {selectionLoopIds.length} selected {selectionLoopIds.length === 1 ? 'track' : 'tracks'} infinitely (∞) — left-click any track to release
                </span>
              </span>
            )}
            {selectedTrackIds.length > 0 && (
              <span className="text-[#E08E45] font-medium">
                {selectedTrackIds.length} {selectedTrackIds.length === 1 ? 'track' : 'tracks'} selected — Drag to any playlist · Shift+Click/Drag or Ctrl+Click to adjust · Click again or Esc to unselect
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {selectedTracks.length > 0 && (
              <button
                type="button"
                data-selection-box-action="true"
                onClick={(e) => {
                  e.stopPropagation();
                  const rect = e.currentTarget.getBoundingClientRect();
                  openSelectionContextMenuAt(rect.left, rect.bottom + 6, selectedTracks);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] font-semibold transition-colors"
              >
                <ListPlus className="w-3 h-3" />
                <span>Add to Playlist ({selectedTracks.length})</span>
              </button>
            )}
            {selectedTrackIds.length > 0 && (
              <button
                type="button"
                onClick={clearTrackSelection}
                className="text-[#9CA3AF] hover:text-white"
              >
                Clear selection
              </button>
            )}
            {selectionLoopIds.length > 0 && onReleaseSelectionLoop && (
              <button
                type="button"
                onClick={() => {
                  onReleaseSelectionLoop();
                  clearTrackSelection();
                }}
                className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 hover:bg-emerald-500/25"
              >
                Release Loop
              </button>
            )}
          </div>
        </div>
      )}

      {/* Always-On-Screen Playlist Strip (collapsible via foldout; auto-reveals when dragging a song) */}
      {!forcedSubtab && (!showPlaylistGrid || scrolledPastPlaylistTop || isAnyTrackDragging) && (
        <div
          aria-label="Quick playlist dock"
          className={`px-3 sm:px-5 py-1.5 border-b flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0 transition-colors ${
            isAnyTrackDragging
              ? 'bg-[#19140E] border-[#E08E45]/50'
              : scrolledPastPlaylistTop
                ? 'bg-[#12151D] border-[#E08E45]/30 shadow-[0_6px_16px_rgba(0,0,0,0.35)]'
                : 'bg-[#0C0E13] border-white/[0.06]'
          }`}
        >
          <button
            type="button"
            onClick={togglePlaylistsFolded}
            aria-expanded={!playlistsFolded || isAnyTrackDragging}
            className={`inline-flex items-center gap-1.5 text-[11px] font-display font-semibold whitespace-nowrap shrink-0 transition-colors ${
              playlistsFolded && !isAnyTrackDragging
                ? 'text-[#E5E7EB] hover:text-[#E08E45]'
                : 'text-[#9CA3AF] hover:text-[#F3F4F6] pr-2 border-r border-white/10'
            }`}
            title={playlistsFolded ? 'Expand playlists foldout' : 'Hide playlists with foldout'}
          >
            {playlistsFolded && !isAnyTrackDragging ? (
              <ChevronRight className="w-3.5 h-3.5 text-[#E08E45]" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-[#9CA3AF]" />
            )}
            <ListMusic className={`w-3.5 h-3.5 ${isAnyTrackDragging || scrolledPastPlaylistTop ? 'text-[#E08E45]' : 'text-[#6B7280]'}`} />
            <span>{isAnyTrackDragging ? 'Drop on Playlist' : 'Playlists'}</span>
            <span className="font-mono text-[10px] tabular-nums text-[#6B7280]">
              ({allPlaylists.length})
            </span>
            {playlistsFolded && !isAnyTrackDragging && (
              <span className="text-[10px] font-normal text-[#6B7280] ml-0.5">
                · Show
              </span>
            )}
          </button>

          {(!playlistsFolded || isAnyTrackDragging) && (
            <div className="flex items-center gap-1.5 min-w-0">
              {allPlaylists.map((pl) => {
                const isSelected =
                  activePlaylist?.id === pl.id ||
                  (!activePlaylist && subtab === 'playlists' && activeTabPlaylist?.id === pl.id);
                const isDragTarget = dragOverPlaylistId === pl.id;
                const isJustUpdated = recentlyUpdatedPlaylistId === pl.id;
                return (
                  <button
                    key={`strip-${pl.id}`}
                    type="button"
                    onDragOver={(e) => {
                      if (!isTrackDragEvent(e.dataTransfer)) return;
                      e.preventDefault();
                      e.stopPropagation();
                      if (dragOverPlaylistId !== pl.id) setDragOverPlaylistId(pl.id);
                    }}
                    onDragLeave={() => {
                      if (dragOverPlaylistId === pl.id) setDragOverPlaylistId(null);
                    }}
                    onDrop={(e) => handleDropOntoPlaylist(e, pl.id)}
                    onClick={() => {
                      onClearArtistSelection();
                      setSelectedPlaylistTabId(pl.id);
                      onSelectPlaylist(pl.id);
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] transition-all whitespace-nowrap shrink-0 border ${
                      isDragTarget
                        ? 'bg-[#E08E45]/25 border-[#E08E45] text-white font-semibold scale-[1.03]'
                        : isJustUpdated
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200 font-semibold shadow-[0_0_14px_rgba(52,211,153,0.3)]'
                          : isSelected
                            ? 'bg-[#1D212B] border-[#E08E45]/45 text-[#F3F4F6] font-medium'
                            : 'bg-[#13161E] border-white/[0.07] text-[#9CA3AF] hover:text-[#F3F4F6] hover:border-white/20'
                    }`}
                    title={`Open "${pl.name}" or drop songs here to add`}
                  >
                    <span className="max-w-[140px] truncate">{pl.name}</span>
                    <span className={`font-mono text-[10px] tabular-nums ${isJustUpdated ? 'text-emerald-300 font-bold' : 'text-[#6B7280]'}`}>
                      {pl.tracks.length}
                    </span>
                  </button>
                );
              })}

              <button
                type="button"
                onDragOver={(e) => {
                  if (!isTrackDragEvent(e.dataTransfer)) return;
                  e.preventDefault();
                  e.stopPropagation();
                  if (!dragOverNewPlaylist) setDragOverNewPlaylist(true);
                }}
                onDragLeave={() => {
                  if (dragOverNewPlaylist) setDragOverNewPlaylist(false);
                }}
                onDrop={handleDropOntoNewPlaylist}
                onClick={() => {
                  setPlaylistsFoldedPersisted(false);
                  if (activePlaylist) onBackToLibrary();
                  setSubtab('playlists');
                  onClearArtistSelection();
                  setCreatingTab(true);
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 border border-dashed ${
                  dragOverNewPlaylist
                    ? 'bg-[#E08E45] border-[#E08E45] text-[#0B0C0E] font-semibold'
                    : isAnyTrackDragging
                      ? 'bg-[#E08E45]/15 border-[#E08E45]/70 text-[#E08E45]'
                      : 'bg-transparent border-white/15 text-[#E08E45] hover:border-[#E08E45]/60 hover:bg-[#E08E45]/10'
                }`}
                title="Click to create a new playlist, or drop a song here to create one immediately"
              >
                <Plus className="w-3 h-3" />
                <span>{isAnyTrackDragging ? 'Drop → New Playlist' : 'New Playlist'}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Main Content Area: Artist Page / Album Page / Artist Grid / Album Grid / Playlists Grid / Notes / Track Table */}
      <div
        ref={listScrollRef}
        className={`relative flex-1 min-h-0 overflow-y-auto ${shiftHeld ? 'select-none cursor-crosshair' : ''}`}
        onScroll={(e) => {
          handleScroll(e);
          recomputeOverlayBoxes.current();
        }}
        onMouseDown={handleStageMouseDown}
        onClick={(e) => {
          if (marqueeActiveRef.current || performance.now() - lastMarqueeEndAtRef.current < 260) return;
          if (selectedTrackIds.length === 0) return;
          const target = e.target as HTMLElement | null;
          if (
            target?.closest(
              '[data-selectable-track-id], button, a, input, textarea, select, [data-selection-context-menu="true"], [data-selection-box-action="true"]'
            )
          ) {
            return;
          }
          clearTrackSelection();
        }}
        onContextMenu={(e) => {
          if (selectedTracks.length > 0) {
            e.preventDefault();
            openSelectionContextMenuAt(e.clientX, e.clientY, selectedTracks);
          }
        }}
      >
        {/* Persistent Bounding Rectangle Around Active Infinite Selection Loop */}
        {loopBox && (
          <div
            className="pointer-events-none absolute z-20 rounded-lg border-2 border-emerald-400/85 bg-emerald-500/[0.04] shadow-[0_0_20px_rgba(52,211,153,0.18)] transition-all duration-100"
            style={{
              left: `${loopBox.left}px`,
              top: `${loopBox.top}px`,
              width: `${loopBox.width}px`,
              height: `${loopBox.height}px`,
            }}
          >
            <div className="absolute -top-5 right-2 px-2 py-0.5 rounded bg-emerald-500 text-[#0B0C0E] text-[10px] font-mono font-bold tracking-tight shadow">
              LOOP ∞ ({selectionLoopIds.length}) · Left-click track to release
            </div>
          </div>
        )}

        {/* Persistent Bounding Rectangle Around Current Highlighted Tracks */}
        {selectionBox && (
          <div
            className="pointer-events-none absolute z-20 rounded-lg border-2 border-[#E08E45] bg-[#E08E45]/[0.05] shadow-[0_0_18px_rgba(224,142,69,0.2)] transition-all duration-75"
            style={{
              left: `${selectionBox.left}px`,
              top: `${selectionBox.top}px`,
              width: `${selectionBox.width}px`,
              height: `${selectionBox.height}px`,
            }}
          >
            <div className="pointer-events-auto absolute -top-6 left-2 flex items-center gap-1.5">
              <div className="px-2 py-0.5 rounded bg-[#E08E45] text-[#0B0C0E] text-[10px] font-mono font-bold tracking-tight shadow">
                {selectedTrackIds.length} SELECTED · Right-click or drag to playlist
              </div>
              <button
                type="button"
                data-selection-box-action="true"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  const rect = e.currentTarget.getBoundingClientRect();
                  openSelectionContextMenuAt(rect.left, rect.bottom + 4, selectedTracks);
                }}
                className="px-2 py-0.5 rounded bg-[#141822] border border-[#E08E45]/70 text-[#F5CFA0] hover:bg-[#E08E45] hover:text-[#0B0C0E] text-[10px] font-semibold shadow transition-colors"
              >
                + Add to Playlist
              </button>
            </div>
          </div>
        )}

        {/* Live Shift+Drag Marquee Rubber-Band Rectangle */}
        {marqueeRect && (
          <div
            className="fixed z-50 pointer-events-none rounded border-2 border-[#E08E45] bg-[#E08E45]/15 shadow-[0_0_20px_rgba(224,142,69,0.3)]"
            style={{
              left: `${marqueeRect.left}px`,
              top: `${marqueeRect.top}px`,
              width: `${marqueeRect.width}px`,
              height: `${marqueeRect.height}px`,
            }}
          />
        )}
        {/* Artist & Album Detail Header + All Albums Grid when visiting an Artist */}
        {(selectedArtist || selectedAlbum) && (
          <div className="px-7 py-6 border-b border-white/[0.07] bg-[#0D0F13] space-y-6">
            {selectedAlbum ? (
              /* Album Detail Header — tracks render immediately below this header */
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
                <div className="w-28 h-28 rounded-xl bg-[#161922] border border-white/10 overflow-hidden shrink-0 flex items-center justify-center shadow-lg">
                  {selectedAlbumEntry?.artworkUrl || selectedArtistPhoto ? (
                    <img
                      src={selectedAlbumEntry?.artworkUrl || selectedArtistPhoto}
                      alt={selectedAlbum}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Disc3 className="w-10 h-10 text-[#4B5563]" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-2.5">
                  <div className="text-xs text-[#9CA3AF] flex flex-wrap items-center gap-2">
                    <span className="uppercase tracking-wider font-mono text-[10px] text-[#E08E45] font-semibold">
                      Album
                    </span>
                    {selectedArtist && (
                      <>
                        <span aria-hidden="true">·</span>
                        <button
                          type="button"
                          onClick={() => onVisitArtist(selectedArtist, null)}
                          className="text-[#E08E45] hover:text-[#EB9F59] font-medium hover:underline underline-offset-2"
                        >
                          {selectedArtist}
                        </button>
                      </>
                    )}
                    {selectedAlbumEntry && selectedAlbumEntry.sources.size > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{Array.from(selectedAlbumEntry.sources).join(', ')}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-[#E5E7EB]">
                      {filteredTracks.length} {filteredTracks.length === 1 ? 'track' : 'tracks'}
                    </span>
                    {selectedAlbumGenreInfo.effective && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border ${
                            selectedAlbumGenreInfo.assigned
                              ? 'bg-[#E08E45]/15 border-[#E08E45]/45 text-[#F5CFA0]'
                              : 'bg-white/[0.05] border-white/10 text-[#D1D5DB]'
                          }`}
                          title={
                            selectedAlbumGenreInfo.assigned
                              ? 'Manually assigned album genre'
                              : 'Detected album genre'
                          }
                        >
                          <Tag className="w-2.5 h-2.5" />
                          <span>{selectedAlbumGenreInfo.effective}</span>
                        </span>
                      </>
                    )}
                  </div>
                  <h2 className="text-2xl font-display font-bold text-[#F3F4F6] truncate">
                    {selectedAlbum}
                  </h2>
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    {filteredTracks.length > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            triggerPlayAllWithFeedback(
                              filteredTracks,
                              `album-header-play:${selectedArtist || ''}::${selectedAlbum}`,
                              { label: selectedAlbum, kind: 'album' }
                            )
                          }
                          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all shadow-md cursor-pointer ${
                            recentlyQueuedKey === `album-header-play:${selectedArtist || ''}::${selectedAlbum}`
                              ? 'bg-emerald-400 text-[#0B0C0E] ring-2 ring-emerald-300/60 shadow-[0_0_16px_rgba(52,211,153,0.45)]'
                              : 'bg-[#E08E45] text-[#0B0C0E] hover:bg-[#F09D52] shadow-[#E08E45]/25'
                          }`}
                        >
                          {recentlyQueuedKey === `album-header-play:${selectedArtist || ''}::${selectedAlbum}` ? (
                            <>
                              <CheckCircle2 className="w-4 h-4" />
                              <span>Playing Album ({filteredTracks.length})</span>
                            </>
                          ) : (
                            <>
                              <Play className="w-4 h-4 fill-current" />
                              <span>Play Album</span>
                              <span className="font-mono text-[10px] opacity-80">({filteredTracks.length})</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            triggerQueueTracksWithFeedback(
                              filteredTracks,
                              `album-header-queue:${selectedArtist || ''}::${selectedAlbum}`,
                              { label: selectedAlbum, kind: 'album', mode: 'next' }
                            )
                          }
                          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold border transition-all shadow-sm cursor-pointer ${
                            recentlyQueuedKey === `album-header-queue:${selectedArtist || ''}::${selectedAlbum}`
                              ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-200 ring-2 ring-emerald-400/40'
                              : 'bg-[#162033] border-sky-400/55 text-sky-100 hover:bg-sky-500/25 hover:border-sky-300 hover:text-white'
                          }`}
                          title={`Add all ${filteredTracks.length} tracks from "${selectedAlbum}" to Up Next queue`}
                        >
                          {recentlyQueuedKey === `album-header-queue:${selectedArtist || ''}::${selectedAlbum}` ? (
                            <>
                              <CheckCircle2 className="w-4 h-4" />
                              <span>Queued Album ({filteredTracks.length})</span>
                            </>
                          ) : (
                            <>
                              <ListPlus className="w-4 h-4 text-sky-300" />
                              <span>Queue Album</span>
                            </>
                          )}
                        </button>
                      </>
                    )}
                    <div ref={albumGenreMenuRef} className="relative">
                      <button
                        type="button"
                        onClick={() => setAlbumGenreMenuOpen((v) => !v)}
                        aria-expanded={albumGenreMenuOpen}
                        aria-haspopup="listbox"
                        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                          selectedAlbumGenreInfo.assigned
                            ? 'bg-[#E08E45]/18 border-[#E08E45]/55 text-[#F5CFA0] hover:bg-[#E08E45]/25'
                            : 'bg-[#181B22] border-white/12 text-[#D1D5DB] hover:text-white hover:border-[#E08E45]/55'
                        }`}
                        title="Assign a genre to this album and all of its tracks"
                      >
                        <Tag className="w-3.5 h-3.5 text-[#E08E45]" />
                        <span>
                          {selectedAlbumGenreInfo.assigned
                            ? `Genre: ${selectedAlbumGenreInfo.assigned}`
                            : selectedAlbumGenreInfo.effective
                              ? `Assign Genre (${selectedAlbumGenreInfo.effective})`
                              : 'Assign Genre'}
                        </span>
                        <ChevronDown className="w-3.5 h-3.5 opacity-75" />
                      </button>
                      {albumGenreMenuOpen && (
                        <div
                          role="listbox"
                          aria-label="Assign album genre"
                          className="absolute left-0 top-full mt-1.5 z-40 w-[340px] max-w-[calc(100vw-2rem)] rounded-xl bg-[#14171F] border border-white/15 shadow-2xl p-2.5 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2 px-1 pb-1.5 border-b border-white/[0.08]">
                            <span className="text-[11px] font-semibold text-[#E5E7EB]">
                              Assign Genre to Album
                            </span>
                            {selectedAlbumGenreInfo.assigned && (
                              <button
                                type="button"
                                onClick={() => handleAssignSelectedAlbumGenre(null)}
                                className="text-[11px] text-[#9CA3AF] hover:text-[#E08E45] transition-colors cursor-pointer"
                              >
                                Reset to Auto
                              </button>
                            )}
                          </div>
                          <div className="grid grid-cols-2 gap-1 max-h-64 overflow-y-auto pr-0.5">
                            {CANONICAL_GENRES.map((genre) => {
                              const isAssigned = selectedAlbumGenreInfo.assigned === genre;
                              const isDetected =
                                !selectedAlbumGenreInfo.assigned &&
                                selectedAlbumGenreInfo.effective === genre;
                              return (
                                <button
                                  key={genre}
                                  type="button"
                                  role="option"
                                  aria-selected={isAssigned}
                                  onClick={() => handleAssignSelectedAlbumGenre(genre)}
                                  className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg text-left text-xs transition-colors cursor-pointer ${
                                    isAssigned
                                      ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                                      : isDetected
                                        ? 'bg-white/[0.08] text-[#F3F4F6] border border-white/15'
                                        : 'text-[#D1D5DB] hover:bg-white/[0.06] hover:text-white'
                                  }`}
                                >
                                  <span className="truncate">{genre}</span>
                                  {isAssigned && <Check className="w-3.5 h-3.5 shrink-0" />}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                    {selectedArtist && (
                      <button
                        type="button"
                        onClick={() => onVisitArtist(selectedArtist, null)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#181B22] border border-white/10 text-[#D1D5DB] hover:text-white hover:border-white/25 transition-colors"
                      >
                        <span>All Albums by {selectedArtist}</span>
                      </button>
                    )}
                    {selectedArtist && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenNoteEditor({
                            key: makeAlbumNoteKey(selectedArtist, selectedAlbum),
                            targetType: 'album',
                            targetId: `${selectedArtist}::${selectedAlbum}`,
                            title: selectedAlbum,
                            subtitle: `Album by ${selectedArtist}`,
                            artistName: selectedArtist,
                            albumName: selectedAlbum,
                            sourceName: selectedAlbumEntry
                              ? Array.from(selectedAlbumEntry.sources).join(', ')
                              : undefined,
                          })
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors ${
                          selectedAlbumNote
                            ? 'bg-[#E08E45]/15 border-[#E08E45]/50 text-[#E08E45]'
                            : 'bg-[#181B22] border-white/10 text-[#D1D5DB] hover:text-white'
                        }`}
                      >
                        <StickyNote className="w-3.5 h-3.5" />
                        <span>{selectedAlbumNote ? 'Edit Album Note' : 'Add Album Note'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onSendToFaze({
                          itemType: 'album',
                          title: selectedAlbum,
                          artist: selectedArtist || '',
                          album: selectedAlbum,
                          sourceName: selectedAlbumEntry
                            ? Array.from(selectedAlbumEntry.sources).join(', ')
                            : undefined,
                          artworkUrl: selectedAlbumEntry?.artworkUrl || selectedArtistPhoto,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#181B22] border border-white/10 text-[#D1D5DB] hover:text-[#E08E45] hover:border-[#E08E45]/50 transition-colors"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Send Album to FAZE</span>
                    </button>
                  </div>
                  {selectedAlbumNote && (
                    <div className="mt-2 rounded-lg bg-[#14171F] border border-white/[0.08] px-3.5 py-2.5 text-xs text-[#D1D5DB] leading-relaxed whitespace-pre-wrap">
                      {selectedAlbumNote.body}
                    </div>
                  )}
                </div>
              </div>
            ) : selectedArtist ? (
              /* Artist Profile Header */
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
                <div className="w-24 h-24 rounded-xl bg-[#161922] border border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
                  {selectedArtistPhoto ? (
                    <img
                      src={selectedArtistPhoto}
                      alt={selectedArtist}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div
                      className="w-full h-full flex items-center justify-center"
                      style={{ background: artistGradient(selectedArtist) }}
                    >
                      <span className="text-2xl font-display font-bold text-white/85">
                        {artistInitials(selectedArtist)}
                      </span>
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="text-xs text-[#9CA3AF] flex flex-wrap items-center gap-2">
                    <span>Artist</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {artistAlbums.length} {artistAlbums.length === 1 ? 'album' : 'albums'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {selectedArtistTracks.length}{' '}
                      {selectedArtistTracks.length === 1 ? 'track' : 'tracks'}
                    </span>
                    {selectedArtistSources.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{selectedArtistSources.join(', ')}</span>
                      </>
                    )}
                  </div>
                  <h2 className="text-2xl font-display font-bold text-[#F3F4F6] truncate">
                    {selectedArtist}
                  </h2>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {selectedArtistTracks.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          triggerPlayAllWithFeedback(
                            selectedArtistTracks,
                            `artist-header:${selectedArtist}`,
                            { label: selectedArtist, kind: 'artist' }
                          )
                        }
                        className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                          recentlyQueuedKey === `artist-header:${selectedArtist}`
                            ? 'bg-emerald-400 text-[#0B0C0E] ring-2 ring-emerald-300/60 shadow-[0_0_16px_rgba(52,211,153,0.45)]'
                            : 'bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59]'
                        }`}
                      >
                        {recentlyQueuedKey === `artist-header:${selectedArtist}` ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Sent to Queue ({selectedArtistTracks.length})</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>Play Artist</span>
                          </>
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleUploadArtistPhoto(selectedArtist)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#181B22] border border-white/10 text-[#D1D5DB] hover:text-white"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>Upload Photo</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenNoteEditor({
                          key: makeArtistNoteKey(selectedArtist),
                          targetType: 'artist',
                          targetId: selectedArtist,
                          title: selectedArtist,
                          subtitle: `${artistAlbums.length} albums · ${selectedArtistTracks.length} tracks`,
                          artistName: selectedArtist,
                          sourceName: selectedArtistSources.join(', '),
                        })
                      }
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                        selectedArtistNote
                          ? 'bg-[#E08E45]/15 border-[#E08E45]/50 text-[#E08E45]'
                          : 'bg-[#181B22] border-white/10 text-[#D1D5DB] hover:text-white'
                      }`}
                    >
                      <StickyNote className="w-3.5 h-3.5" />
                      <span>{selectedArtistNote ? 'Edit Artist Note' : 'Add Artist Note'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSendToFaze({
                          itemType: 'artist',
                          title: selectedArtist,
                          artist: selectedArtist,
                          sourceName: selectedArtistSources.join(', '),
                          artworkUrl: selectedArtistPhoto,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#181B22] border border-white/10 text-[#D1D5DB] hover:text-[#E08E45] hover:border-[#E08E45]/50 transition-colors"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Send Artist to FAZE</span>
                    </button>
                  </div>
                  {selectedArtistNote && (
                    <div className="mt-2 rounded-lg bg-[#14171F] border border-white/[0.08] px-3.5 py-2.5 text-xs text-[#D1D5DB] leading-relaxed whitespace-pre-wrap">
                      {selectedArtistNote.body}
                    </div>
                  )}
                </div>
              </div>
            ) : null}

            {/* Albums Grid for Selected Artist (shown on Artist overview; on Album Detail page, More Albums renders below the album's tracks) */}
            {!selectedAlbum && selectedArtist && artistAlbums.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-display font-semibold text-[#D1D5DB]">
                    Albums &amp; Releases ({artistAlbums.length})
                  </h3>
                  <span className="text-[11px] text-[#9CA3AF]">
                    Click any album to show its tracks below
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3.5">
                  {artistAlbums.map((alb) => {
                    const albNote = notesMap[makeAlbumNoteKey(selectedArtist, alb.name)];
                    const playKey = `artist-alb-play:${selectedArtist}::${alb.name}`;
                    const queueKey = `artist-alb-queue:${selectedArtist}::${alb.name}`;
                    return (
                      <div
                        key={alb.name}
                        className="group rounded-xl bg-[#111318] border border-white/[0.08] hover:border-[#E08E45]/50 transition-all overflow-hidden flex flex-col shadow-sm"
                      >
                        <button
                          type="button"
                          onClick={() => onVisitArtist(selectedArtist, alb.name)}
                          className="relative aspect-square w-full bg-[#161922] overflow-hidden text-left cursor-pointer"
                          title={`Click to view tracks in "${alb.name}"`}
                        >
                          {alb.artworkUrl ? (
                            <img
                              src={alb.artworkUrl}
                              alt={alb.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                            />
                          ) : (
                            <div
                              className="w-full h-full flex items-center justify-center"
                              style={{ background: artistGradient(alb.name) }}
                            >
                              <Disc3 className="w-9 h-9 text-white/60" />
                            </div>
                          )}
                          <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity px-2 py-0.5 rounded bg-black/75 border border-white/15 text-[10px] font-medium text-white backdrop-blur-sm">
                            View Tracks
                          </div>
                          <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/85 via-black/40 to-transparent pointer-events-none" />
                          <div className="absolute bottom-2 left-2.5 right-2.5">
                            <div className="text-xs font-display font-semibold text-white truncate">
                              {alb.name}
                            </div>
                            <div className="text-[11px] font-mono tabular-nums text-white/75 truncate">
                              {alb.tracks.length} {alb.tracks.length === 1 ? 'track' : 'tracks'} ·{' '}
                              {Array.from(alb.sources)[0]}
                            </div>
                          </div>
                        </button>
                        <div className="p-2 flex items-center gap-1.5 border-t border-white/[0.06] bg-[#0F1116]">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              triggerPlayAllWithFeedback(alb.tracks, playKey, {
                                label: alb.name,
                                kind: 'album',
                              });
                            }}
                            className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                              recentlyQueuedKey === playKey
                                ? 'bg-emerald-400 text-[#0B0C0E]'
                                : 'bg-[#E08E45] text-[#0B0C0E] hover:bg-[#F09D52]'
                            }`}
                            title={`Play "${alb.name}"`}
                          >
                            {recentlyQueuedKey === playKey ? (
                              <>
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Playing</span>
                              </>
                            ) : (
                              <>
                                <Play className="w-3 h-3 fill-current" />
                                <span>Play</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              triggerQueueTracksWithFeedback(alb.tracks, queueKey, {
                                label: alb.name,
                                kind: 'album',
                                mode: 'next',
                              });
                            }}
                            className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-semibold border transition-all cursor-pointer ${
                              recentlyQueuedKey === queueKey
                                ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                                : 'bg-[#162033] border-sky-400/45 text-sky-200 hover:bg-sky-500/25 hover:text-white'
                            }`}
                            title={`Queue "${alb.name}" up next`}
                          >
                            {recentlyQueuedKey === queueKey ? (
                              <>
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Queued</span>
                              </>
                            ) : (
                              <>
                                <ListPlus className="w-3 h-3" />
                                <span>Queue</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenNoteEditor({
                                key: makeAlbumNoteKey(selectedArtist, alb.name),
                                targetType: 'album',
                                targetId: `${selectedArtist}::${alb.name}`,
                                title: alb.name,
                                subtitle: `Album by ${selectedArtist}`,
                                artistName: selectedArtist,
                                albumName: alb.name,
                                sourceName: Array.from(alb.sources).join(', '),
                              });
                            }}
                            className={`p-1.5 rounded-md border border-white/[0.08] transition-colors shrink-0 ${
                              albNote
                                ? 'text-[#E08E45] bg-[#E08E45]/10 border-[#E08E45]/40'
                                : 'text-[#9CA3AF] hover:text-white hover:bg-white/[0.06]'
                            }`}
                            title={albNote ? albNote.body : `Add note for ${alb.name}`}
                          >
                            <StickyNote className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {showArtistGrid ? (
          <div className="px-7 py-6 space-y-5">
            {artistEntries.length === 0 ? (
              <div className="py-16 text-center text-xs text-[#9CA3AF]">
                Add local music or connect a source to browse artists.
              </div>
            ) : (
              <div className={`grid ${PHOTO_SIZE_GRID[photoSize]}`}>
                {artistEntries.map((artist) => {
                  const photoUrl = artistPhotos[artist.key] || artist.fallbackArtwork;
                  const artistNote = notesMap[makeArtistNoteKey(artist.name)];
                  return (
                    <div
                      key={artist.key}
                      className="group rounded-xl bg-[#111318] border border-white/[0.07] hover:border-white/20 transition-colors overflow-hidden flex flex-col"
                    >
                      <button
                        type="button"
                        onClick={() => onVisitArtist(artist.name, null)}
                        className="relative aspect-square w-full overflow-hidden bg-[#161922] text-left"
                      >
                        {photoUrl ? (
                          <img
                            src={photoUrl}
                            alt={artist.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                          />
                        ) : (
                          <div
                            className="w-full h-full flex flex-col items-center justify-center p-4"
                            style={{ background: artistGradient(artist.name) }}
                          >
                            {artist.isSpecial ? (
                              <Sparkles className="w-7 h-7 text-[#E08E45]/80 mb-1.5" />
                            ) : (
                              <span className="text-2xl font-display font-bold text-white/80 tracking-tight">
                                {artistInitials(artist.name)}
                              </span>
                            )}
                          </div>
                        )}
                        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/80 via-black/35 to-transparent pointer-events-none" />
                        <div className="absolute bottom-2 left-2.5 right-2.5 flex items-end justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-display font-semibold text-white truncate">
                              {artist.name}
                            </div>
                            <div className="text-[11px] font-mono tabular-nums text-white/70 truncate">
                              {artist.albumNames.size} {artist.albumNames.size === 1 ? 'album' : 'albums'} ·{' '}
                              {artist.tracks.length} {artist.tracks.length === 1 ? 'track' : 'tracks'}
                              {artist.lastAlbumYear ? ` · ${artist.lastAlbumYear}` : ''}
                            </div>
                          </div>
                        </div>
                      </button>

                      <div className="px-2.5 py-2 flex items-center justify-between gap-2 border-t border-white/[0.06] bg-[#0F1116]">
                        <button
                          type="button"
                          onClick={() =>
                            triggerPlayAllWithFeedback(
                              artist.tracks,
                              `artist-grid:${artist.key}`,
                              { label: artist.name, kind: 'artist' }
                            )
                          }
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold transition-all ${
                            recentlyQueuedKey === `artist-grid:${artist.key}`
                              ? 'bg-emerald-400/20 text-emerald-300 ring-1 ring-emerald-400/50'
                              : 'text-[#E08E45] hover:text-[#EB9F59] hover:bg-[#E08E45]/10'
                          }`}
                        >
                          {recentlyQueuedKey === `artist-grid:${artist.key}` ? (
                            <>
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Queued ✓</span>
                            </>
                          ) : (
                            <>
                              <Play className="w-3 h-3 fill-current" />
                              <span>Play</span>
                            </>
                          )}
                        </button>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              onOpenNoteEditor({
                                key: makeArtistNoteKey(artist.name),
                                targetType: 'artist',
                                targetId: artist.name,
                                title: artist.name,
                                subtitle: `${artist.albumNames.size} albums · ${artist.tracks.length} tracks`,
                                artistName: artist.name,
                                sourceName: Array.from(artist.sources).join(', '),
                              })
                            }
                            className={`p-1 rounded transition-colors ${
                              artistNote ? 'text-[#E08E45]' : 'text-[#9CA3AF] hover:text-white'
                            }`}
                            title={artistNote ? artistNote.body : `Add note for ${artist.name}`}
                          >
                            <StickyNote className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUploadArtistPhoto(artist.name)}
                            className="inline-flex items-center gap-1 text-[11px] text-[#9CA3AF] hover:text-[#F3F4F6] transition-colors"
                            title={`Upload photo for ${artist.name}`}
                          >
                            <ImagePlus className="w-3 h-3" />
                            <span>Photo</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : showAlbumGrid ? (
          <div className="px-7 py-6 space-y-5">
            {allAlbums.length === 0 ? (
              <div className="py-16 text-center text-xs text-[#9CA3AF]">
                Add local music or connect a source to browse albums.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4">
                {allAlbums.map((alb) => {
                  const albNote = notesMap[makeAlbumNoteKey(alb.artist, alb.name)];
                  const albAssignedGenre = getAlbumGenreOverride(alb.artist, alb.name);
                  const playKey = `album-grid-play:${alb.key}`;
                  const queueKey = `album-grid-queue:${alb.key}`;
                  return (
                    <div
                      key={alb.key}
                      className="group rounded-xl bg-[#111318] border border-white/[0.08] hover:border-[#E08E45]/50 transition-all overflow-hidden flex flex-col shadow-sm"
                    >
                      <button
                        type="button"
                        onClick={() => onVisitArtist(alb.artist, alb.name)}
                        className="relative aspect-square w-full bg-[#161922] overflow-hidden text-left cursor-pointer"
                        title={`Click to show tracks in "${alb.name}"`}
                      >
                        {alb.artworkUrl ? (
                          <img
                            src={alb.artworkUrl}
                            alt={alb.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                          />
                        ) : (
                          <div
                            className="w-full h-full flex items-center justify-center"
                            style={{ background: artistGradient(alb.name) }}
                          >
                            <Disc3 className="w-10 h-10 text-white/60" />
                          </div>
                        )}
                        {albAssignedGenre && (
                          <div className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/75 border border-[#E08E45]/50 text-[10px] font-medium text-[#F5CFA0] backdrop-blur-sm max-w-[60%] truncate">
                            {albAssignedGenre}
                          </div>
                        )}
                        <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity px-2 py-0.5 rounded bg-black/75 border border-white/15 text-[10px] font-medium text-white backdrop-blur-sm">
                          View Tracks
                        </div>
                        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/85 via-black/40 to-transparent pointer-events-none" />
                        <div className="absolute bottom-2 left-2.5 right-2.5">
                          <div className="text-xs font-display font-semibold text-white truncate">
                            {alb.name}
                          </div>
                          <div className="text-[11px] text-white/75 truncate">
                            {alb.artist}
                          </div>
                        </div>
                      </button>
                      <div className="px-2.5 pt-2 pb-1 flex items-center justify-between gap-2 border-t border-white/[0.06] bg-[#0F1116]">
                        <div className="min-w-0 text-[10px] font-mono tabular-nums text-[#9CA3AF] truncate">
                          {alb.releaseYear ? `${alb.releaseYear} · ` : ''}
                          {alb.tracks.length} {alb.tracks.length === 1 ? 'track' : 'tracks'} ·{' '}
                          {albAssignedGenre ?? Array.from(alb.sources)[0]}
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenNoteEditor({
                              key: makeAlbumNoteKey(alb.artist, alb.name),
                              targetType: 'album',
                              targetId: `${alb.artist}::${alb.name}`,
                              title: alb.name,
                              subtitle: `Album by ${alb.artist}`,
                              artistName: alb.artist,
                              albumName: alb.name,
                              sourceName: Array.from(alb.sources).join(', '),
                            });
                          }}
                          className={`p-1 rounded transition-colors shrink-0 ${
                            albNote ? 'text-[#E08E45]' : 'text-[#9CA3AF] hover:text-white'
                          }`}
                          title={albNote ? albNote.body : `Add note for ${alb.name}`}
                        >
                          <StickyNote className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="px-2 pb-2 pt-1 flex items-center gap-1.5 bg-[#0F1116]">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            triggerPlayAllWithFeedback(alb.tracks, playKey, {
                              label: alb.name,
                              kind: 'album',
                            });
                          }}
                          className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                            recentlyQueuedKey === playKey
                              ? 'bg-emerald-400 text-[#0B0C0E]'
                              : 'bg-[#E08E45] text-[#0B0C0E] hover:bg-[#F09D52]'
                          }`}
                          title={`Play "${alb.name}" now`}
                        >
                          {recentlyQueuedKey === playKey ? (
                            <>
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Playing</span>
                            </>
                          ) : (
                            <>
                              <Play className="w-3 h-3 fill-current" />
                              <span>Play</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            triggerQueueTracksWithFeedback(alb.tracks, queueKey, {
                              label: alb.name,
                              kind: 'album',
                              mode: 'next',
                            });
                          }}
                          className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-semibold border transition-all cursor-pointer ${
                            recentlyQueuedKey === queueKey
                              ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                              : 'bg-[#162033] border-sky-400/45 text-sky-200 hover:bg-sky-500/25 hover:text-white'
                          }`}
                          title={`Queue "${alb.name}" up next`}
                        >
                          {recentlyQueuedKey === queueKey ? (
                            <>
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Queued</span>
                            </>
                          ) : (
                            <>
                              <ListPlus className="w-3 h-3" />
                              <span>Queue</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : showPlaylistGrid ? (
          <div className="px-7 py-5 space-y-5">
            {/* Collapsible Playlists Foldout Bar + Multi-Tab Strip & Active Playlist Panel */}
            <div className="space-y-3">
              <div
                onDragOver={(e) => {
                  if (!playlistsFolded || !activeTabPlaylist || !isTrackDragEvent(e.dataTransfer)) return;
                  e.preventDefault();
                  if (dragOverPlaylistId !== activeTabPlaylist.id) {
                    setDragOverPlaylistId(activeTabPlaylist.id);
                  }
                }}
                onDragLeave={() => {
                  if (playlistsFolded && activeTabPlaylist && dragOverPlaylistId === activeTabPlaylist.id) {
                    setDragOverPlaylistId(null);
                  }
                }}
                onDrop={(e) => {
                  if (!playlistsFolded || !activeTabPlaylist) return;
                  handleDropOntoPlaylist(e, activeTabPlaylist.id);
                }}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2 transition-colors ${
                  playlistsFolded && activeTabPlaylist && dragOverPlaylistId === activeTabPlaylist.id
                    ? 'bg-[#E08E45]/15 border-[#E08E45]'
                    : 'bg-[#111318] border-white/[0.08]'
                }`}
              >
                <button
                  type="button"
                  onClick={togglePlaylistsFolded}
                  aria-expanded={!playlistsFolded}
                  className="inline-flex items-center gap-2 text-xs font-display font-semibold text-[#F3F4F6] hover:text-[#E08E45] transition-colors min-w-0"
                  title={playlistsFolded ? 'Show playlists' : 'Hide playlists with foldout'}
                >
                  {playlistsFolded ? (
                    <ChevronRight className="w-4 h-4 text-[#E08E45] shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-[#9CA3AF] shrink-0" />
                  )}
                  <ListMusic className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
                  <span>Playlists</span>
                  <span className="font-mono text-[11px] tabular-nums text-[#9CA3AF]">
                    ({allPlaylists.length})
                  </span>
                  {playlistsFolded && activeTabPlaylist && (
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-normal text-[#9CA3AF] pl-2 ml-1 border-l border-white/10 truncate">
                      <span className="text-[#E5E7EB] font-medium truncate max-w-[180px]">
                        {activeTabPlaylist.name}
                      </span>
                      <span className="font-mono text-[10px] tabular-nums text-[#6B7280]">
                        {activeTabPlaylist.tracks.length}
                      </span>
                    </span>
                  )}
                </button>

                <div className="flex items-center gap-2 shrink-0">
                  {playlistsFolded && (
                    <button
                      type="button"
                      onClick={() => {
                        setPlaylistsFoldedPersisted(false);
                        setCreatingTab(true);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-dashed border-white/15 text-[11px] text-[#E08E45] hover:border-[#E08E45]/60 hover:bg-[#E08E45]/10 transition-colors"
                      title="Create a new playlist"
                    >
                      <Plus className="w-3 h-3" />
                      <span>New</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={togglePlaylistsFolded}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#181B22] border border-white/10 text-[11px] font-medium text-[#D1D5DB] hover:text-white hover:border-white/20 transition-colors"
                  >
                    <span>{playlistsFolded ? 'Show Playlists' : 'Hide Playlists'}</span>
                  </button>
                </div>
              </div>

              {!playlistsFolded && (
              <>
              <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-3 border-b border-white/[0.07] pb-3">
                <div className="flex flex-wrap items-center gap-1.5 min-w-0 flex-1">
                {displayedPlaylists.map((pl) => {
                  const isTabActive = activeTabPlaylist?.id === pl.id;
                  const isDragTarget = dragOverPlaylistId === pl.id;
                  const isQueueBound = activeQueuePlaylistId === pl.id;
                  const isRenaming = renamingTabId === pl.id;

                  return (
                    <div
                      key={pl.id}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setSelectedPlaylistTabId(pl.id);
                        setPlaylistTabMenu({
                          playlist: pl,
                          x: Math.min(e.clientX, window.innerWidth - 210),
                          y: Math.min(e.clientY, window.innerHeight - 190),
                        });
                      }}
                      onDragOver={(e) => {
                        if (!isTrackDragEvent(e.dataTransfer)) return;
                        e.preventDefault();
                        if (dragOverPlaylistId !== pl.id) setDragOverPlaylistId(pl.id);
                      }}
                      onDragLeave={() => {
                        if (dragOverPlaylistId === pl.id) setDragOverPlaylistId(null);
                      }}
                      onDrop={(e) => handleDropOntoPlaylist(e, pl.id)}
                      className={`group inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-all ${
                        isDragTarget
                          ? 'bg-[#E08E45]/20 border-[#E08E45] text-[#F3F4F6]'
                          : recentlyUpdatedPlaylistId === pl.id
                            ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200 font-medium shadow-[0_0_14px_rgba(52,211,153,0.28)]'
                            : isTabActive
                              ? 'bg-[#1D212B] border-[#E08E45]/60 text-[#F3F4F6] font-medium'
                              : 'bg-[#111318] border-white/[0.07] text-[#9CA3AF] hover:text-[#F3F4F6] hover:border-white/15'
                      }`}
                    >
                      {isRenaming ? (
                        <div className="inline-flex items-center gap-1">
                          <input
                            type="text"
                            autoFocus
                            value={renameTabDraft}
                            onChange={(e) => setRenameTabDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleConfirmRenameTab(pl.id);
                              if (e.key === 'Escape') setRenamingTabId(null);
                            }}
                            onBlur={() => handleConfirmRenameTab(pl.id)}
                            className="w-28 bg-[#0B0C0E] border border-[#E08E45] rounded px-1.5 py-0.5 text-xs text-[#F3F4F6] focus:outline-none"
                          />
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPlaylistTabId(pl.id);
                          }}
                          onDoubleClick={() => {
                            setRenamingTabId(pl.id);
                            setRenameTabDraft(pl.name);
                          }}
                          className="inline-flex items-center gap-1.5 min-w-0"
                          title="Click to view · Double-click to rename · Right-click for options"
                        >
                          <ListMusic className="w-3 h-3 text-[#E08E45]/80 shrink-0" />
                          <span className="truncate max-w-[140px]">{pl.name}</span>
                          <span className="font-mono text-[10px] tabular-nums text-[#6B7280]">
                            {pl.tracks.length}
                          </span>
                          {pl.visibility === 'public' ? (
                            <Globe
                              className="w-3 h-3 text-emerald-400 shrink-0"
                              aria-label="Public on Proxy Vine"
                            />
                          ) : (
                            <Lock
                              className="w-2.5 h-2.5 text-[#6B7280] shrink-0"
                              aria-label="Private list"
                            />
                          )}
                          {isQueueBound && (
                            <span className="text-[10px] font-mono text-[#E08E45]">· Queue</span>
                          )}
                        </button>
                      )}

                      {!isRenaming && (
                        <>
                          {isTabActive && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setRenamingTabId(pl.id);
                                setRenameTabDraft(pl.name);
                              }}
                              className="p-0.5 rounded text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-white/10 transition-colors"
                              title="Rename playlist"
                              aria-label={`Rename ${pl.name}`}
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeletePlaylist(pl.id);
                            }}
                            className={`p-0.5 rounded transition-colors ${
                              isTabActive
                                ? 'text-red-400 hover:text-red-300 hover:bg-red-500/20'
                                : 'text-red-400/75 opacity-80 group-hover:opacity-100 hover:text-red-300 hover:bg-red-500/20'
                            }`}
                            title={`Delete "${pl.name}"`}
                            aria-label={`Delete playlist ${pl.name}`}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </>
                      )}
                    </div>
                  );
                })}

                {/* '+' Add Playlist Tab Control (name optional, always creates an empty playlist) */}
                {creatingTab ? (
                  <div className="inline-flex items-center gap-1.5 bg-[#12151C] border border-[#E08E45]/60 rounded-lg px-2 py-1">
                    <input
                      type="text"
                      autoFocus
                      value={newTabName}
                      onChange={(e) => setNewTabName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleConfirmCreateTab();
                        if (e.key === 'Escape') {
                          setCreatingTab(false);
                          setNewTabName('');
                        }
                      }}
                      placeholder="Name tab (optional)…"
                      className="w-36 bg-transparent text-xs text-[#F3F4F6] placeholder-[#6B7280] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleConfirmCreateTab}
                      className="px-2 py-0.5 rounded bg-[#E08E45] text-[#0B0C0E] text-[11px] font-semibold hover:bg-[#EB9F59]"
                    >
                      Create
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCreatingTab(false);
                        setNewTabName('');
                      }}
                      className="p-0.5 text-[#6B7280] hover:text-[#F3F4F6]"
                      aria-label="Cancel new playlist tab"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setCreatingTab(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-dashed border-white/15 text-xs text-[#E08E45] hover:border-[#E08E45]/60 hover:bg-[#E08E45]/10 transition-colors"
                    title="Add a new empty playlist tab (name optional)"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>New Tab</span>
                  </button>
                )}
                </div>
              </div>

              {/* Active Playlist Tab Panel (Dropzone + Tracks + Queue Setting Action) */}
              {!activeTabPlaylist ? (
                <div className="rounded-xl border border-dashed border-white/15 bg-[#111318] px-6 py-8 text-center space-y-2.5">
                  <ListMusic className="w-6 h-6 mx-auto text-[#E08E45]/80" />
                  <p className="text-xs font-medium text-[#F3F4F6]">
                    No playlists yet
                  </p>
                  <p className="text-xs text-[#9CA3AF] max-w-md mx-auto">
                    Create your own playlists — such as Favorites, Late Night, or Drive — using{' '}
                    <span className="text-[#E08E45] font-medium">+ New Tab</span> above, or drag audio, video, and image files directly from your desktop anywhere onto this window.
                  </p>
                  <button
                    type="button"
                    onClick={() => setCreatingTab(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Create First Playlist</span>
                  </button>
                </div>
              ) : (
                <div
                  onDragOver={(e) => {
                    if (!isTrackDragEvent(e.dataTransfer)) return;
                    e.preventDefault();
                    if (dragOverPlaylistId !== activeTabPlaylist.id) {
                      setDragOverPlaylistId(activeTabPlaylist.id);
                    }
                  }}
                  onDragLeave={() => {
                    if (dragOverPlaylistId === activeTabPlaylist.id) {
                      setDragOverPlaylistId(null);
                    }
                  }}
                  onDrop={(e) => handleDropOntoPlaylist(e, activeTabPlaylist.id)}
                  className={`rounded-xl border transition-colors ${
                    dragOverPlaylistId === activeTabPlaylist.id
                      ? 'bg-[#E08E45]/[0.08] border-[#E08E45]'
                      : 'bg-[#111318] border-white/[0.08]'
                  }`}
                >
                  <div className="px-5 py-3.5 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h2 className="text-sm font-display font-semibold text-[#F3F4F6] truncate">
                          {activeTabPlaylist.name}
                        </h2>
                        <span className="text-xs font-mono tabular-nums text-[#6B7280]">
                          {activeTabPlaylist.tracks.length}{' '}
                          {activeTabPlaylist.tracks.length === 1 ? 'track' : 'tracks'}
                        </span>
                        {aiMatchingTrackId && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-[#E08E45]">
                            <Sparkles className="w-3 h-3 animate-pulse" />
                            <span>Finding similar songs for queue…</span>
                          </span>
                        )}
                      </div>
                      {activeTabPlaylist.vibeNote && activeTabPlaylist.tracks.length >= 2 && (
                        <p className="text-xs text-[#E08E45]/90 mt-0.5 truncate">
                          {activeTabPlaylist.vibeNote.personality}: &ldquo;{activeTabPlaylist.vibeNote.comment}&rdquo;
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {onTogglePlaylistVisibility && (
                        <button
                          type="button"
                          onClick={() =>
                            onTogglePlaylistVisibility(
                              activeTabPlaylist.id,
                              activeTabPlaylist.visibility === 'public' ? 'private' : 'public'
                            )
                          }
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                            activeTabPlaylist.visibility === 'public'
                              ? 'bg-emerald-500/12 border-emerald-400/45 text-emerald-300 hover:bg-emerald-500/20'
                              : 'bg-[#181B22] border-white/10 text-[#9CA3AF] hover:text-white hover:border-white/20'
                          }`}
                          title={
                            activeTabPlaylist.visibility === 'public'
                              ? 'Public — visible on the Proxy Vine. Click to make Private.'
                              : 'Private — only visible to you. Click to publish on the Proxy Vine.'
                          }
                        >
                          {activeTabPlaylist.visibility === 'public' ? (
                            <>
                              <Globe className="w-3.5 h-3.5" />
                              <span>Public · Proxy Vine</span>
                            </>
                          ) : (
                            <>
                              <Lock className="w-3.5 h-3.5" />
                              <span>Private</span>
                            </>
                          )}
                        </button>
                      )}
                      {activeTabPlaylist.tracks.length > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() => onUsePlaylistAsQueue(activeTabPlaylist)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                              activeQueuePlaylistId === activeTabPlaylist.id
                                ? 'bg-[#E08E45]/15 border-[#E08E45]/50 text-[#E08E45]'
                                : 'bg-[#181B22] border-white/10 text-[#D1D5DB] hover:text-white hover:border-white/20'
                            }`}
                          >
                            {activeQueuePlaylistId === activeTabPlaylist.id
                              ? 'Active Queue Setting'
                              : 'Use as Queue'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onUsePlaylistAsQueue(activeTabPlaylist);
                              onPlayAll(activeTabPlaylist.tracks);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59]"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            <span>Play Mix</span>
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeletePlaylist(activeTabPlaylist.id)}
                        className="inline-flex items-center justify-center p-1.5 rounded-lg bg-red-500/10 border border-red-500/35 text-red-400 hover:bg-red-500/20 hover:text-red-300 transition-colors shrink-0"
                        title={`Delete "${activeTabPlaylist.name}"`}
                        aria-label={`Delete playlist ${activeTabPlaylist.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {activeTabPlaylistTracks.length === 0 ? (
                    <div className="px-6 py-8 text-center space-y-2">
                      {checkedSourcesCount === 0 && playableCatalogTracks.length === 0 ? (
                        <div className="inline-flex flex-col items-center gap-2 max-w-md mx-auto">
                          <AlertCircle className="w-5 h-5 text-[#E08E45]" />
                          <p className="text-xs font-medium text-[#F3F4F6]">
                            No sources have been checked or connected yet
                          </p>
                          <p className="text-xs text-[#9CA3AF]">
                            Tick a source in the sidebar or connect a streaming/local source in the Sources tab to load tracks into this playlist.
                          </p>
                        </div>
                      ) : (
                        <>
                          <p className="text-xs font-medium text-[#D1D5DB]">
                            {activeTabPlaylist.name} is empty
                          </p>
                          <p className="text-xs text-[#6B7280] max-w-md mx-auto">
                            Highlight songs with Shift+Click or Shift+Drag and right-click to add, or drag tracks by their grip handle from Library, Queue, or Search into this tab.
                          </p>
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="divide-y divide-white/[0.04]">
                      {activeTabPlaylistTracks.map((track, idx) => {
                        const isCurrent = currentTrack?.id === track.id;
                        const isSelected = selectedTrackIdSet.has(track.id);
                        const isInLoop = selectionLoopIdSet.has(track.id);
                        const origin = getTrackOriginLabel(track);
                        const playFromTab = () => onPlayTrack(track, activeTabPlaylistTracks);
                        return (
                          <div
                            key={`${activeTabPlaylist.id}-${track.id}-${idx}`}
                            data-selectable-track-id={track.id}
                            draggable={!shiftHeld}
                            onDragStart={(e) => {
                              if (e.shiftKey || shiftHeld) {
                                e.preventDefault();
                                return;
                              }
                              handleTrackDragStart(e, track, 'playlist');
                            }}
                            onDragEnd={handleTrackDragEnd}
                            onClick={(e) =>
                              handleTrackRowClick(e, track, activeTabPlaylistTracks, playFromTab)
                            }
                            onContextMenu={(e) => handleTrackRowContextMenu(e, track)}
                            onDoubleClick={playFromTab}
                            className={`px-5 ${rowPadClass} flex items-center justify-between gap-3 transition-colors select-none ${
                              shiftHeld ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
                            } ${
                              isCurrent
                                ? 'fazer-playing-row'
                                : isSelected
                                  ? 'bg-[#E08E45]/[0.18]'
                                  : isInLoop
                                    ? 'bg-emerald-500/[0.09]'
                                    : 'hover:bg-white/[0.03]'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span
                                data-track-drag-handle="true"
                                draggable={!shiftHeld}
                                onDragStart={(e) => {
                                  if (e.shiftKey || shiftHeld) {
                                    e.preventDefault();
                                    return;
                                  }
                                  handleTrackDragStart(e, track, 'playlist');
                                }}
                                onDragEnd={handleTrackDragEnd}
                                className="p-0.5 text-[#4B5563] hover:text-[#E08E45] cursor-grab active:cursor-grabbing shrink-0"
                                title="Drag to another playlist · Shift+Click/Drag to highlight multiple songs"
                              >
                                <GripVertical className="w-3.5 h-3.5" />
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (e.shiftKey || e.ctrlKey || e.metaKey) {
                                    handleTrackRowClick(e, track, activeTabPlaylistTracks, playFromTab);
                                  } else {
                                    playFromTab();
                                  }
                                }}
                                className="w-6 h-6 rounded flex items-center justify-center text-[#9CA3AF] hover:text-[#E08E45] hover:bg-white/10 shrink-0"
                                aria-label={`Play ${track.title}`}
                              >
                                {isCurrent && isPlaying ? (
                                  <span className="flex items-end gap-[2px] h-3.5" aria-hidden="true">
                                    <span className="w-[2.5px] h-full bg-[#E08E45] rounded-full fazer-eq-bar" />
                                    <span className="w-[2.5px] h-full bg-[#E08E45] rounded-full fazer-eq-bar fazer-eq-bar-delay-1" />
                                    <span className="w-[2.5px] h-full bg-[#E08E45] rounded-full fazer-eq-bar fazer-eq-bar-delay-2" />
                                  </span>
                                ) : (
                                  <Play className="w-3.5 h-3.5 fill-current" />
                                )}
                              </button>
                              <div className="min-w-0">
                                <div
                                  className={`${titleSizeClass} truncate flex items-center gap-2 ${
                                    isCurrent ? 'text-[#E08E45] font-bold' : 'text-[#F3F4F6] font-medium'
                                  }`}
                                >
                                  <span className="truncate">{track.title}</span>
                                  {isCurrent && (
                                    <span className="text-[9px] font-mono uppercase tracking-wider text-[#E08E45] shrink-0">
                                      {isPlaying ? 'Now Playing' : 'Loaded'}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-[#9CA3AF] truncate flex items-center gap-1 min-w-0">
                                  <button
                                    type="button"
                                    draggable={false}
                                    onMouseDown={(e) => {
                                      if (!e.shiftKey) e.stopPropagation();
                                    }}
                                    onClick={(e) => {
                                      if (e.shiftKey || e.ctrlKey || e.metaKey) {
                                        e.stopPropagation();
                                        handleTrackRowClick(e, track, activeTabPlaylistTracks, playFromTab);
                                        return;
                                      }
                                      e.stopPropagation();
                                      onVisitArtist(track.artist, null);
                                    }}
                                    className="hover:text-[#E08E45] hover:underline underline-offset-2 truncate shrink"
                                    title={`Go to artist: ${track.artist}`}
                                  >
                                    {track.artist}
                                  </button>
                                  <span className="text-[#4B5563] shrink-0" aria-hidden="true">·</span>
                                  <button
                                    type="button"
                                    draggable={false}
                                    onMouseDown={(e) => {
                                      if (!e.shiftKey) e.stopPropagation();
                                    }}
                                    onClick={(e) => {
                                      if (e.shiftKey || e.ctrlKey || e.metaKey) {
                                        e.stopPropagation();
                                        handleTrackRowClick(e, track, activeTabPlaylistTracks, playFromTab);
                                        return;
                                      }
                                      e.stopPropagation();
                                      onVisitArtist(
                                        track.artist,
                                        (track.album || origin.primary || 'Singles & Loose Tracks').trim()
                                      );
                                    }}
                                    className="hover:text-[#E08E45] hover:underline underline-offset-2 truncate shrink"
                                    title={`Open album: ${track.album || origin.primary}`}
                                  >
                                    {origin.primary}
                                  </button>
                                  <span className="text-[#4B5563] shrink-0" aria-hidden="true">·</span>
                                  <span className="text-[#6B7280] truncate">{track.sourceName}</span>
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-mono text-[11px] tabular-nums text-[#6B7280]">
                                {formatDuration(track.durationSec, track.isLiveStream)}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onRemoveTrackFromPlaylist(activeTabPlaylist.id, track.id);
                                }}
                                className="p-1 rounded text-[#6B7280] hover:text-red-400 hover:bg-white/[0.06]"
                                title={`Remove from ${activeTabPlaylist.name}`}
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
              </>
              )}
            </div>

            {/* Library Tracks Section (dimmed while playlists are expanded; full brightness when playlists are folded) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3
                    className={`text-xs font-display font-semibold uppercase tracking-wider transition-colors ${
                      playlistsFolded ? 'text-[#E5E7EB]' : 'text-[#6B7280]'
                    }`}
                  >
                    Library Tracks
                  </h3>
                  <span
                    className={`text-[11px] font-mono tabular-nums transition-colors ${
                      playlistsFolded ? 'text-[#9CA3AF]' : 'text-[#4B5563]'
                    }`}
                  >
                    {playableCatalogTracks.length} available
                    {playlistsFolded
                      ? activeTabPlaylist
                        ? ` · drag or click Add for ${activeTabPlaylist.name}`
                        : ' · full view'
                      : ` · drag to ${activeTabPlaylist?.name ?? 'playlist'}`}
                  </span>
                </div>
              </div>

              {checkedSourcesCount === 0 || playableCatalogTracks.length === 0 ? (
                <div className="rounded-lg border border-dashed border-white/[0.08] px-5 py-6 text-center text-xs text-[#6B7280]">
                  No sources have been checked or connected yet — enable a checked source in the sidebar or import local media to see tracks here.
                </div>
              ) : (
                <div
                  data-playlist-catalog-list="true"
                  className={`rounded-xl border divide-y divide-white/[0.04] overflow-hidden transition-colors ${
                    playlistsFolded
                      ? 'border-white/[0.08] bg-[#111318]'
                      : 'border-white/[0.06] bg-[#0D0F14]'
                  }`}
                >
                  {playableCatalogTracks
                    .slice(0, playlistsFolded ? Math.max(120, visibleCount) : 120)
                    .map((track, idx) => {
                      const isCurrent = currentTrack?.id === track.id;
                      const inActiveTab = Boolean(
                        activeTabPlaylist?.tracks.some((t) => t.id === track.id)
                      );
                      const isSelected = selectedTrackIdSet.has(track.id);
                      const isInLoop = selectionLoopIdSet.has(track.id);
                      const origin = getTrackOriginLabel(track);
                      const playFromCatalog = () => onPlayTrack(track, playableCatalogTracks);
                      return (
                        <div
                          key={`grey-${track.id}-${idx}`}
                          data-selectable-track-id={track.id}
                          draggable={!shiftHeld}
                          onDragStart={(e) => {
                            if (e.shiftKey || shiftHeld) {
                              e.preventDefault();
                              return;
                            }
                            handleTrackDragStart(e, track, 'library');
                          }}
                          onDragEnd={handleTrackDragEnd}
                          onClick={(e) =>
                            handleTrackRowClick(e, track, playableCatalogTracks, playFromCatalog)
                          }
                          onContextMenu={(e) => handleTrackRowContextMenu(e, track)}
                          onDoubleClick={playFromCatalog}
                          className={`px-4 ${playlistsFolded ? rowPadClass : 'py-2'} flex items-center justify-between gap-3 transition-all select-none ${
                            shiftHeld ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
                          } ${
                            playlistsFolded
                              ? isCurrent
                                ? 'opacity-100 fazer-playing-row'
                                : isSelected
                                  ? 'opacity-100 bg-[#E08E45]/[0.18]'
                                  : isInLoop
                                    ? 'opacity-100 bg-emerald-500/[0.1]'
                                    : 'opacity-100 hover:bg-white/[0.04]'
                              : isSelected
                                ? 'opacity-100 bg-[#E08E45]/[0.16]'
                                : isInLoop
                                  ? 'opacity-100 bg-emerald-500/[0.1]'
                                  : inActiveTab
                                    ? 'opacity-35 hover:opacity-70'
                                    : 'opacity-50 hover:opacity-95'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              data-track-drag-handle="true"
                              draggable={!shiftHeld}
                              onDragStart={(e) => {
                                if (e.shiftKey || shiftHeld) {
                                  e.preventDefault();
                                  return;
                                }
                                handleTrackDragStart(e, track, 'library');
                              }}
                              onDragEnd={handleTrackDragEnd}
                              className="p-0.5 text-[#4B5563] hover:text-[#E08E45] cursor-grab active:cursor-grabbing shrink-0"
                              title="Drag to playlist · Shift+Click/Drag to highlight multiple songs"
                            >
                              <GripVertical className="w-3.5 h-3.5" />
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (e.shiftKey || e.ctrlKey || e.metaKey) {
                                  handleTrackRowClick(e, track, playableCatalogTracks, playFromCatalog);
                                } else {
                                  playFromCatalog();
                                }
                              }}
                              className={`w-6 h-6 rounded flex items-center justify-center shrink-0 transition-colors ${
                                playlistsFolded
                                  ? 'text-[#9CA3AF] hover:text-[#E08E45] hover:bg-white/10'
                                  : 'text-[#6B7280] hover:text-[#F3F4F6]'
                              }`}
                              aria-label={`Play ${track.title}`}
                            >
                              {playlistsFolded && isCurrent && isPlaying ? (
                                <span className="flex items-end gap-[2px] h-3.5" aria-hidden="true">
                                  <span className="w-[2.5px] h-full bg-[#E08E45] rounded-full fazer-eq-bar" />
                                  <span className="w-[2.5px] h-full bg-[#E08E45] rounded-full fazer-eq-bar fazer-eq-bar-delay-1" />
                                  <span className="w-[2.5px] h-full bg-[#E08E45] rounded-full fazer-eq-bar fazer-eq-bar-delay-2" />
                                </span>
                              ) : (
                                <Play className="w-3 h-3 fill-current" />
                              )}
                            </button>
                            <div className="min-w-0">
                              <div
                                className={`${
                                  playlistsFolded ? titleSizeClass : 'text-xs'
                                } truncate flex items-center gap-2 ${
                                  playlistsFolded
                                    ? isCurrent
                                      ? 'text-[#E08E45] font-bold'
                                      : 'text-[#F3F4F6] font-medium'
                                    : 'text-[#9CA3AF] font-medium'
                                }`}
                              >
                                <span className="truncate">{track.title}</span>
                                {playlistsFolded && isCurrent && (
                                  <span className="text-[9px] font-mono uppercase tracking-wider text-[#E08E45] shrink-0">
                                    {isPlaying ? 'Now Playing' : 'Loaded'}
                                  </span>
                                )}
                              </div>
                              <div
                                className={`text-[11px] truncate flex items-center gap-1 min-w-0 ${
                                  playlistsFolded ? 'text-[#9CA3AF]' : 'text-[#6B7280]'
                                }`}
                              >
                                <button
                                  type="button"
                                  draggable={false}
                                  onMouseDown={(e) => {
                                    if (!e.shiftKey) e.stopPropagation();
                                  }}
                                  onClick={(e) => {
                                    if (e.shiftKey || e.ctrlKey || e.metaKey) {
                                      e.stopPropagation();
                                      handleTrackRowClick(e, track, playableCatalogTracks, playFromCatalog);
                                      return;
                                    }
                                    e.stopPropagation();
                                    onVisitArtist(track.artist, null);
                                  }}
                                  className="hover:text-[#E08E45] hover:underline underline-offset-2 truncate shrink"
                                  title={`Go to artist: ${track.artist}`}
                                >
                                  {track.artist}
                                </button>
                                <span className="shrink-0" aria-hidden="true">·</span>
                                <button
                                  type="button"
                                  draggable={false}
                                  onMouseDown={(e) => {
                                    if (!e.shiftKey) e.stopPropagation();
                                  }}
                                  onClick={(e) => {
                                    if (e.shiftKey || e.ctrlKey || e.metaKey) {
                                      e.stopPropagation();
                                      handleTrackRowClick(e, track, playableCatalogTracks, playFromCatalog);
                                      return;
                                    }
                                    e.stopPropagation();
                                    onVisitArtist(
                                      track.artist,
                                      (track.album || origin.primary || 'Singles & Loose Tracks').trim()
                                    );
                                  }}
                                  className="hover:text-[#E08E45] hover:underline underline-offset-2 truncate shrink"
                                  title={`Open album: ${track.album || origin.primary}`}
                                >
                                  {origin.primary}
                                </button>
                                <span className="shrink-0" aria-hidden="true">·</span>
                                <span className={`truncate ${playlistsFolded ? 'text-[#6B7280]' : ''}`}>
                                  {track.sourceName}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5 shrink-0">
                            <span
                              className={`font-mono text-[11px] tabular-nums ${
                                playlistsFolded ? 'text-[#9CA3AF]' : 'text-[#4B5563]'
                              }`}
                            >
                              {formatDuration(track.durationSec, track.isLiveStream)}
                            </span>
                            {activeTabPlaylist && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onAddTrackToPlaylist(activeTabPlaylist.id, track, { triggerAi: false });
                                }}
                                disabled={inActiveTab}
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] transition-colors ${
                                  inActiveTab
                                    ? playlistsFolded
                                      ? 'text-emerald-400 cursor-default'
                                      : 'text-[#6B7280] cursor-default'
                                    : playlistsFolded
                                      ? 'text-[#D1D5DB] hover:text-[#E08E45] hover:bg-white/[0.06]'
                                      : 'text-[#9CA3AF] hover:text-[#E08E45] hover:bg-white/[0.06]'
                                }`}
                                title={
                                  inActiveTab
                                    ? `Already in ${activeTabPlaylist.name}`
                                    : `Add to ${activeTabPlaylist.name}`
                                }
                              >
                                {inActiveTab ? (
                                  <>
                                    <Check className="w-3 h-3" />
                                    <span>In tab</span>
                                  </>
                                ) : (
                                  <>
                                    <ListPlus className="w-3 h-3" />
                                    <span>Add</span>
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          </div>
        ) : showImagesGrid ? (
          <div className="px-7 py-6 space-y-5">
            {imageTracks.length === 0 ? (
              <div className="py-16 text-center space-y-2.5 flex flex-col items-center">
                <ImageIcon className="w-10 h-10 text-[#4B5563]" />
                <h2 className="text-base font-display font-medium text-[#F3F4F6]">
                  No images imported yet
                </h2>
                <p className="text-xs text-[#9CA3AF] max-w-md">
                  Import local JPG, PNG, WebP, GIF, SVG, or AVIF images (or paste direct image URLs in Sources) to open them in the floating &amp; full-stage Image Viewer while your music keeps playing.
                </p>
                <button
                  type="button"
                  onClick={onAddFilesClick}
                  className="mt-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] transition-colors"
                >
                  Import Media
                </button>
              </div>
            ) : (
              <div className={`grid ${PHOTO_SIZE_GRID[photoSize]}`}>
                {imageTracks.map((img) => {
                  const thumb = img.artworkUrl || resolvedImageUrls[img.id];
                  const imgNote = notesMap[makeTrackNoteKey(img.id)];
                  return (
                    <div
                      key={img.id}
                      className="group rounded-xl bg-[#111318] border border-white/[0.08] hover:border-[#E08E45]/55 overflow-hidden flex flex-col transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenImage(img)}
                        className="aspect-square w-full bg-[#0B0C0E] overflow-hidden relative flex items-center justify-center"
                        title={`Open "${img.title}" in Image Viewer`}
                      >
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={img.title}
                            loading="lazy"
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                          />
                        ) : (
                          <ImageIcon className="w-8 h-8 text-[#4B5563]" />
                        )}
                        <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-black/65 font-mono text-[10px] text-[#D1D5DB]">
                          {img.format || 'IMG'}
                        </span>
                      </button>
                      <div className="p-2.5 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenImage(img)}
                          className="min-w-0 text-left flex-1"
                        >
                          <div className="text-xs font-medium text-[#F3F4F6] truncate">
                            {img.title}
                          </div>
                          <div className="text-[11px] text-[#6B7280] truncate">
                            {img.album || img.sourceName}
                          </div>
                        </button>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              onOpenNoteEditor({
                                key: makeTrackNoteKey(img.id),
                                targetType: 'track',
                                targetId: img.id,
                                title: img.title,
                                subtitle: `Image · ${img.album || img.sourceName}`,
                                artistName: img.artist,
                                albumName: img.album,
                                sourceName: img.sourceName,
                              })
                            }
                            className={`p-1 rounded hover:bg-white/10 ${
                              imgNote ? 'text-[#E08E45]' : 'text-[#6B7280] hover:text-white'
                            }`}
                            title={imgNote ? `Note: ${imgNote.body}` : 'Add image note'}
                          >
                            <StickyNote className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onSendToFaze({
                                itemType: 'image',
                                title: img.title,
                                artist: img.artist,
                                album: img.album,
                                sourceName: img.sourceName,
                                sourceUrl: img.sourceUrl || img.streamHint,
                                artworkUrl: img.artworkUrl,
                                requiresLiveStream: img.sourceId === 'local',
                                localTrackId: img.sourceId === 'local' ? img.id : '',
                              })
                            }
                            className="p-1 rounded text-[#6B7280] hover:text-[#E08E45] hover:bg-white/10"
                            title="Send image to a FAZE user"
                          >
                            <Send className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : showNotesView ? (
          <div className="px-7 py-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                {(['all', 'track', 'album', 'artist'] as const).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => setNoteFilter(kind)}
                    className={`px-3 py-1 rounded-md text-xs font-medium capitalize transition-colors ${
                      noteFilter === kind
                        ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                        : 'bg-[#151820] text-[#9CA3AF] hover:text-white'
                    }`}
                  >
                    {kind === 'all' ? 'All Notes' : `${kind}s`}
                  </button>
                ))}
              </div>
              <span className="text-xs text-[#6B7280]">
                Click the note icon on any track, album, or artist to add listening notes.
              </span>
            </div>

            {notesList.length === 0 ? (
              <div className="py-16 text-center space-y-2">
                <StickyNote className="w-9 h-9 text-[#4B5563] mx-auto" />
                <div className="text-sm font-display font-medium text-[#F3F4F6]">No saved notes yet</div>
                <p className="text-xs text-[#9CA3AF] max-w-sm mx-auto">
                  Jot down liner notes, sample cues, mix ideas, or reminders on any track, album, or artist — they stay saved across sessions.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {notesList.map((note) => {
                  const matchedTrack =
                    note.targetType === 'track'
                      ? catalogPool.find((t) => t.id === note.targetId) ?? null
                      : null;
                  return (
                    <div
                      key={note.key}
                      className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 space-y-3 flex flex-col justify-between"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-[#9CA3AF]">
                          <span className="capitalize text-[#E08E45] font-medium">
                            {note.targetType} note
                            {note.sourceName ? ` · ${note.sourceName}` : ''}
                          </span>
                          <span className="font-mono tabular-nums text-[#6B7280]">
                            {new Date(note.updatedAt).toLocaleDateString()}
                          </span>
                        </div>
                        <div className="text-sm font-display font-semibold text-[#F3F4F6] truncate">
                          {note.title}
                        </div>
                        {note.subtitle && (
                          <div className="text-xs text-[#9CA3AF] truncate">{note.subtitle}</div>
                        )}
                        <p className="text-xs text-[#D1D5DB] leading-relaxed whitespace-pre-wrap pt-1">
                          {note.body}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-white/[0.06]">
                        <div className="flex items-center gap-3 text-xs">
                          {matchedTrack && (
                            <button
                              type="button"
                              onClick={() => onPlayTrack(matchedTrack)}
                              onContextMenu={(e) => handleTrackRowContextMenu(e, matchedTrack)}
                              className="inline-flex items-center gap-1 text-[#E08E45] hover:text-[#EB9F59] font-medium"
                              title="Click to play · Right-click for track options & Add to Playlist"
                            >
                              <Play className="w-3 h-3 fill-current" />
                              <span>Play</span>
                            </button>
                          )}
                          {note.artistName && (
                            <button
                              type="button"
                              onClick={() =>
                                onVisitArtist(
                                  note.artistName!,
                                  note.targetType === 'album' ? note.albumName ?? null : null
                                )
                              }
                              className="text-[#D1D5DB] hover:text-white"
                            >
                              {note.targetType === 'album' ? 'Open Album' : 'Visit Artist'}
                            </button>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              onOpenNoteEditor({
                                key: note.key,
                                targetType: note.targetType,
                                targetId: note.targetId,
                                title: note.title,
                                subtitle: note.subtitle,
                                artistName: note.artistName,
                                albumName: note.albumName,
                                sourceName: note.sourceName,
                              })
                            }
                            className="text-xs text-[#9CA3AF] hover:text-white"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteNote(note.key)}
                            className="text-xs text-red-400/80 hover:text-red-300"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : searching && filteredTracks.length === 0 ? (
          <div className="px-7 py-10 space-y-2.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <div key={n} className="h-10 rounded bg-white/[0.03] animate-pulse" />
            ))}
          </div>
        ) : filteredTracks.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6 py-16">
            {subtab === 'video' ? (
              <Film className="w-10 h-10 text-[#4B5563] mb-3" />
            ) : subtab === 'songs' ? (
              <Music2 className="w-10 h-10 text-[#4B5563] mb-3" />
            ) : subtab === 'untitled' ? (
              <User className="w-10 h-10 text-[#4B5563] mb-3" />
            ) : (
              <Disc3 className="w-10 h-10 text-[#4B5563] mb-3" />
            )}
            <h2 className="text-base font-display font-medium text-[#F3F4F6]">
              {activePlaylist
                ? `No songs in ${activePlaylist.name} yet`
                : subtab === 'songs'
                  ? 'No audio songs in your library yet'
                  : subtab === 'video'
                    ? 'No video tracks in your library yet'
                    : subtab === 'untitled'
                      ? 'No untitled, numbered, or Various Artists items found'
                      : 'Your library is ready'}
            </h2>
            <p className="text-xs text-[#9CA3AF] mt-1 max-w-sm">
              {subtab === 'songs'
                ? 'Import local audio files or connect a music source to browse and play all deduplicated songs alphabetically or shuffled.'
                : subtab === 'video'
                  ? 'Import local MP4, WebM, MOV, M4V, MKV, AVI, or WMV files or paste YouTube links from the sidebar to watch video tracks here.'
                  : activePlaylist
                    ? 'Use the Add to… menu, Shift+Click right-click, or drag songs from any source to collect tracks here.'
                    : 'Import audio, video, images, or iTunes XML/M3U8 playlists without copying or displacing existing items.'}
            </p>
            {!activePlaylist && (subtab === 'all' || subtab === 'songs' || subtab === 'video') && !selectedArtist && (
              <button
                type="button"
                onClick={onAddFilesClick}
                className="mt-4 px-4 py-2 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] transition-colors"
              >
                Import Media
              </button>
            )}
            {!activePlaylist && subtab === 'untitled' && onOpenTrackRecovery && (
              <button
                type="button"
                onClick={onOpenTrackRecovery}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] transition-colors"
              >
                <ScanSearch className="w-3.5 h-3.5" />
                Open Track Recovery Crawler
              </button>
            )}
          </div>
        ) : (
          <>
            {subtab === 'untitled' && !activePlaylist && !selectedArtist && onOpenTrackRecovery && (
              <div className="mx-7 mt-4 mb-2 p-4 rounded-xl bg-[#131722] border border-amber-400/25 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-400/30 flex items-center justify-center shrink-0">
                    <ScanSearch className="w-4 h-4 text-amber-400" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#F3F4F6]">
                      Crawl Unnamed &amp; Randomly-Named Tracks
                    </div>
                    <p className="text-xs text-[#9CA3AF] mt-0.5 leading-relaxed">
                      Match unnamed files against your named library for side-by-side A/B listening, identify real songs in external databases, or safely label beat collections &amp; sample packs as{' '}
                      <span className="font-mono text-amber-200/90">Various / Beats / Genre</span>.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenTrackRecovery}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] transition-colors shrink-0"
                >
                  <ScanSearch className="w-3.5 h-3.5" />
                  <span>
                    Crawl &amp; Recover{suspectTrackCount > 0 ? ` (${suspectTrackCount})` : ''}
                  </span>
                </button>
              </div>
            )}
            {selectedAlbum && (
              <div className="px-7 py-2.5 bg-[#0F1218] border-b border-white/[0.07] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <Disc3 className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
                  <span className="text-xs font-display font-semibold text-[#F3F4F6] truncate">
                    Tracks in {selectedAlbum}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-[#9CA3AF]">
                    ({filteredTracks.length})
                  </span>
                </div>
                <span className="text-[11px] text-[#6B7280] hidden sm:inline">
                  Click any track to play from this album
                </span>
              </div>
            )}
            <table className="w-full border-collapse text-left">
            <thead className="sticky top-0 z-10 bg-[#0B0C0E] border-b border-white/[0.07] text-[11px] font-medium text-[#6B7280]">
              <tr>
                <th className="py-2.5 pl-7 pr-2 w-12 hidden sm:table-cell">#</th>
                <th className="py-2.5 pl-3 sm:px-3">
                  <button
                    type="button"
                    onClick={() => handleColumnHeaderClick('title')}
                    className={`inline-flex items-center gap-1 hover:text-[#F3F4F6] transition-colors ${
                      columnSortKey === 'title' ? 'text-[#E08E45] font-semibold' : ''
                    }`}
                    title="Click to order A–Z, Z–A, or Randomize by Song and sync Queue Scope to In Order"
                  >
                    <span>Song</span>
                    {columnSortKey === 'title' && (
                      <span className="font-mono text-[10px]">
                        {columnSortDir === 'asc' ? 'A–Z' : columnSortDir === 'desc' ? 'Z–A' : 'RAND'}
                      </span>
                    )}
                  </button>
                </th>
                <th className="py-2.5 px-3 hidden sm:table-cell">
                  <button
                    type="button"
                    onClick={() => handleColumnHeaderClick('artist')}
                    className={`inline-flex items-center gap-1 hover:text-[#F3F4F6] transition-colors ${
                      columnSortKey === 'artist' ? 'text-[#E08E45] font-semibold' : ''
                    }`}
                    title="Click to order A–Z, Z–A, or Randomize by Artist and sync Queue Scope to In Order"
                  >
                    <span>Artist</span>
                    {columnSortKey === 'artist' && (
                      <span className="font-mono text-[10px]">
                        {columnSortDir === 'asc' ? 'A–Z' : columnSortDir === 'desc' ? 'Z–A' : 'RAND'}
                      </span>
                    )}
                  </button>
                </th>
                <th className="py-2.5 px-3 hidden md:table-cell">
                  <button
                    type="button"
                    onClick={() => handleColumnHeaderClick('album')}
                    className={`inline-flex items-center gap-1 hover:text-[#F3F4F6] transition-colors ${
                      columnSortKey === 'album' ? 'text-[#E08E45] font-semibold' : ''
                    }`}
                    title="Click to order A–Z, Z–A, or Randomize by Album and sync Queue Scope to In Order"
                  >
                    <span>Album</span>
                    {columnSortKey === 'album' && (
                      <span className="font-mono text-[10px]">
                        {columnSortDir === 'asc' ? 'A–Z' : columnSortDir === 'desc' ? 'Z–A' : 'RAND'}
                      </span>
                    )}
                  </button>
                </th>
                <th className="py-2.5 px-3 hidden lg:table-cell whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleColumnHeaderClick('date')}
                    className={`inline-flex items-center gap-1 hover:text-[#F3F4F6] transition-colors ${
                      columnSortKey === 'date' ? 'text-[#E08E45] font-semibold' : ''
                    }`}
                    title="Click to order Newest, Oldest, or Randomize by Date and sync Queue Scope to In Order"
                  >
                    <Calendar className="w-3 h-3 opacity-75" />
                    <span>Date</span>
                    {columnSortKey === 'date' && (
                      <span className="font-mono text-[10px]">
                        {columnSortDir === 'desc' ? 'NEW' : columnSortDir === 'asc' ? 'OLD' : 'RAND'}
                      </span>
                    )}
                  </button>
                </th>
                <th className="py-2.5 px-3 hidden xl:table-cell">Source</th>
                <th className="py-2.5 px-3 text-right w-20 hidden sm:table-cell">Time</th>
                <th className="py-2.5 pl-2 pr-3 sm:pr-7 text-right w-24 sm:w-40">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04] text-sm">
              {visibleTracks.map((track, idx) => {
                const isCurrent = currentTrack?.id === track.id;
                const isSelected = selectedTrackIdSet.has(track.id);
                const isInLoop = selectionLoopIdSet.has(track.id);
                const fav = isFavorite(track.id);
                const video = isVideoTrack(track);
                const image = isImageTrack(track);
                const artistPic = artistPhotos[normalizeArtistKey(track.artist || '')];
                const origin = getTrackOriginLabel(track);
                const trackNote = notesMap[makeTrackNoteKey(track.id)];
                const syncRec = nativeLikeSyncMap[track.id];
                const openOrPlay = () =>
                  image ? onOpenImage(track) : onPlayTrack(track, filteredTracks);
                return (
                  <tr
                    key={`${track.id}-${idx}`}
                    data-selectable-track-id={image ? undefined : track.id}
                    draggable={!image && !shiftHeld}
                    onDragStart={(e) => {
                      if (e.shiftKey || shiftHeld) {
                        e.preventDefault();
                        return;
                      }
                      if (!image) handleTrackDragStart(e, track, 'library');
                    }}
                    onDragEnd={handleTrackDragEnd}
                    onClick={(e) => {
                      if (image) return;
                      // Let action buttons / links handle their own clicks without overriding
                      if ((e.target as HTMLElement | null)?.closest('button, a')) return;
                      handleTrackRowClick(e, track, filteredTracks, openOrPlay);
                    }}
                    onContextMenu={(e) => {
                      if (!image) handleTrackRowContextMenu(e, track);
                    }}
                    onDoubleClick={openOrPlay}
                    className={`group transition-colors select-none ${
                      !image ? (shiftHeld ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing') : ''
                    } ${
                      isCurrent
                        ? 'fazer-playing-row'
                        : isSelected
                          ? 'bg-[#E08E45]/[0.18]'
                          : isInLoop
                            ? 'bg-emerald-500/[0.09]'
                            : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <td
                      data-select-drag-zone={!image ? 'true' : undefined}
                      className={`${rowPadClass} pl-5 pr-2 font-mono text-xs tabular-nums text-[#6B7280] hidden sm:table-cell`}
                      title={!image ? 'Drag any song to a playlist · Shift+Click or Shift+Drag to highlight multiple songs' : undefined}
                    >
                      <div className="flex items-center gap-1">
                        {!image ? (
                          <span
                            data-track-drag-handle="true"
                            draggable={!shiftHeld}
                            onDragStart={(e) => {
                              if (e.shiftKey || shiftHeld) {
                                e.preventDefault();
                                return;
                              }
                              handleTrackDragStart(e, track, 'library');
                            }}
                            onDragEnd={handleTrackDragEnd}
                            className="p-0.5 text-[#4B5563] group-hover:text-[#9CA3AF] hover:text-[#E08E45] cursor-grab active:cursor-grabbing"
                            title="Drag track (or all selected tracks) onto any playlist"
                          >
                            <GripVertical className="w-3.5 h-3.5" />
                          </span>
                        ) : (
                          <span className="w-4 shrink-0" />
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (image) {
                              openOrPlay();
                            } else if (e.shiftKey || e.ctrlKey || e.metaKey) {
                              handleTrackRowClick(e, track, filteredTracks, openOrPlay);
                            } else {
                              openOrPlay();
                            }
                          }}
                          className="w-7 h-7 rounded flex items-center justify-center hover:bg-white/10 transition-colors"
                          aria-label={image ? `View ${track.title}` : `Play ${track.title}`}
                        >
                          {isCurrent && isPlaying ? (
                            <span className="flex items-end gap-[2px] h-3.5" aria-hidden="true">
                              <span className="w-[2.5px] h-full bg-[#E08E45] rounded-full fazer-eq-bar" />
                              <span className="w-[2.5px] h-full bg-[#E08E45] rounded-full fazer-eq-bar fazer-eq-bar-delay-1" />
                              <span className="w-[2.5px] h-full bg-[#E08E45] rounded-full fazer-eq-bar fazer-eq-bar-delay-2" />
                            </span>
                          ) : image ? (
                            <ImageIcon className="w-3.5 h-3.5 text-[#9CA3AF] group-hover:text-[#E08E45]" />
                          ) : (
                            <>
                              <span className="group-hover:hidden">{idx + 1}</span>
                              <Play className="w-3.5 h-3.5 hidden group-hover:block text-[#F3F4F6] fill-current" />
                            </>
                          )}
                        </button>
                      </div>
                    </td>

                    <td className={`${rowPadClass} pl-3 pr-2 sm:px-3 w-full max-w-0 sm:w-auto sm:max-w-[340px]`}>
                      <div className="flex items-start sm:items-center gap-3 min-w-0 select-none">
                        <div
                          className={`${thumbSizeClass} rounded bg-[#181B22] border overflow-hidden shrink-0 flex items-center justify-center pointer-events-none mt-0.5 sm:mt-0 ${
                            isCurrent ? 'border-[#E08E45] shadow-md' : 'border-white/[0.07]'
                          }`}
                        >
                          {track.artworkUrl ||
                          webAlbumArtwork[normalizeAlbumArtKey(track.artist || '', track.album || '')] ||
                          resolvedImageUrls[track.id] ||
                          artistPic ? (
                            <img
                              src={
                                track.artworkUrl ||
                                webAlbumArtwork[normalizeAlbumArtKey(track.artist || '', track.album || '')] ||
                                resolvedImageUrls[track.id] ||
                                artistPic
                              }
                              alt={track.album}
                              referrerPolicy="no-referrer"
                              draggable={false}
                              className="w-full h-full object-cover"
                            />
                          ) : image ? (
                            <ImageIcon className="w-4 h-4 text-[#E08E45]" />
                          ) : video ? (
                            <Film className="w-4 h-4 text-[#6B7280]" />
                          ) : (
                            <Music2 className="w-4 h-4 text-[#4B5563]" />
                          )}
                        </div>
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (image) {
                              openOrPlay();
                            } else {
                              handleTrackRowClick(e, track, filteredTracks, openOrPlay);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              openOrPlay();
                            }
                          }}
                          className="text-left min-w-0 flex-1"
                          title={!image ? 'Click to select/unselect · Double-click or Play icon to play · Drag to any playlist · Shift+Click/Drag or Ctrl+Click for multiple' : `View ${track.title}`}
                        >
                          <div
                            className={`${titleSizeClass} flex items-start sm:items-center gap-2 ${
                              isCurrent ? 'text-[#E08E45] font-bold' : 'text-[#F9FAFB] font-medium'
                            }`}
                          >
                            <span className="line-clamp-2 sm:line-clamp-1 break-words leading-snug">
                              {track.title}
                            </span>
                            {isCurrent && (
                              <span className="text-[10px] font-mono uppercase tracking-wider text-[#E08E45] shrink-0">
                                {isPlaying ? 'Now Playing' : 'Loaded'}
                              </span>
                            )}
                          </div>
                          {/* Dedicated crisp artist & album line when Artist/Album columns are hidden on smaller windows */}
                          <div className="md:hidden text-xs text-[#CBD5E1] mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
                            <button
                              type="button"
                              draggable={false}
                              onMouseDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                onVisitArtist(track.artist, null);
                              }}
                              className="sm:hidden hover:text-[#E08E45] hover:underline underline-offset-2 truncate max-w-full text-left"
                              title={`Go to artist: ${track.artist}`}
                            >
                              {track.artist}
                            </button>
                            <span className="sm:hidden text-[#6B7280]" aria-hidden="true">·</span>
                            <button
                              type="button"
                              draggable={false}
                              onMouseDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                onVisitArtist(
                                  track.artist,
                                  (track.album || origin.primary || 'Singles & Loose Tracks').trim()
                                );
                              }}
                              className="text-[#9CA3AF] hover:text-[#E08E45] hover:underline underline-offset-2 truncate max-w-full text-left"
                              title={`Open album: ${track.album || origin.primary}`}
                            >
                              {origin.primary}
                            </button>
                          </div>
                          <div className="text-[11px] font-mono text-[#9CA3AF] mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                            <span>
                              {image ? `IMAGE · ${track.format || 'IMG'}` : video ? `VIDEO · ${track.format || 'VID'}` : track.format || 'AUDIO'}
                              {track.bitrateKbps ? ` · ${track.bitrateKbps} kbps` : ''}
                            </span>
                            <span className="sm:hidden tabular-nums text-[#CBD5E1]">
                              · {formatDuration(track.durationSec, track.isLiveStream)}
                            </span>
                            {track.isVariousArtists
                              ? ' · Various'
                              : track.isUntitledOrNumbered
                                ? ' · Numbered'
                                : ''}
                            {(() => {
                              const badge = getTrackSourceBadge(track);
                              return (
                                <span
                                  title={badge.tooltip}
                                  className={`xl:hidden inline-flex items-center gap-1 px-1.5 py-[1px] rounded border text-[10px] font-sans font-medium leading-tight shrink-0 ${badge.badgeClass}`}
                                >
                                  <span
                                    className="w-1.5 h-1.5 rounded-full shrink-0"
                                    style={{ backgroundColor: badge.dotColor }}
                                    aria-hidden="true"
                                  />
                                  <span>{badge.label}</span>
                                </span>
                              );
                            })()}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="py-2.5 px-3 text-xs text-[#D1D5DB] max-w-[190px] truncate hidden sm:table-cell">
                      <button
                        type="button"
                        draggable={false}
                        onMouseDown={(e) => {
                          if (!e.shiftKey) e.stopPropagation();
                        }}
                        onClick={(e) => {
                          if (e.shiftKey || e.ctrlKey || e.metaKey) {
                            e.stopPropagation();
                            handleTrackRowClick(e, track, filteredTracks, openOrPlay);
                            return;
                          }
                          e.stopPropagation();
                          onVisitArtist(track.artist, null);
                        }}
                        className="hover:text-[#E08E45] hover:underline underline-offset-2 transition-colors truncate max-w-full text-left cursor-pointer"
                        title={`Visit ${track.artist} and view all albums`}
                      >
                        {track.artist}
                      </button>
                    </td>

                    <td className="py-2.5 px-3 text-xs text-[#9CA3AF] hidden md:table-cell max-w-[210px]">
                      <div className="min-w-0">
                        <button
                          type="button"
                          draggable={false}
                          onMouseDown={(e) => {
                            if (!e.shiftKey) e.stopPropagation();
                          }}
                          onClick={(e) => {
                            if (e.shiftKey || e.ctrlKey || e.metaKey) {
                              e.stopPropagation();
                              handleTrackRowClick(e, track, filteredTracks, openOrPlay);
                              return;
                            }
                            e.stopPropagation();
                            onVisitArtist(
                              track.artist,
                              (track.album || origin.primary || 'Singles & Loose Tracks').trim()
                            );
                          }}
                          className="text-[#D1D5DB] hover:text-[#E08E45] hover:underline underline-offset-2 transition-colors truncate max-w-full block text-left cursor-pointer"
                          title={`Open album "${track.album || origin.primary || 'Singles & Loose Tracks'}"`}
                        >
                          {origin.primary}
                        </button>
                        {origin.secondary && origin.secondary !== origin.primary && (
                          <div className="text-[11px] text-[#6B7280] truncate">
                            {origin.secondary}
                          </div>
                        )}
                      </div>
                    </td>

                    <td className="py-2.5 px-3 text-xs text-[#9CA3AF] hidden lg:table-cell whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleColumnHeaderClick('date');
                        }}
                        className="font-mono tabular-nums text-[11px] text-[#9CA3AF] hover:text-[#E08E45] transition-colors"
                        title="Click to sort or randomize list by date"
                      >
                        {formatDateShort(
                          subtab === 'recent'
                            ? (track.addedAt ?? track.fileModifiedAt)
                            : getTrackCreationTimestamp(track) || undefined
                        )}
                      </button>
                    </td>

                    <td className="py-2.5 px-3 text-xs text-[#9CA3AF] whitespace-nowrap hidden xl:table-cell">
                      {(() => {
                        const badge = getTrackSourceBadge(track);
                        return (
                          <div className="flex items-center gap-1.5">
                            <span
                              title={badge.tooltip}
                              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[11px] font-medium leading-tight ${badge.badgeClass}`}
                            >
                              <span
                                className="w-1.5 h-1.5 rounded-full shrink-0"
                                style={{ backgroundColor: badge.dotColor }}
                                aria-hidden="true"
                              />
                              <span className="truncate max-w-[130px]">{badge.label}</span>
                            </span>
                            {fav && syncRec?.status === 'synced' && (
                              <span title={syncRec.message}>
                                <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                              </span>
                            )}
                            {track.sourceUrl && (
                              <a
                                href={track.sourceUrl}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="text-[#6B7280] hover:text-[#E08E45] transition-colors"
                                title={`Open on ${track.sourceName}`}
                              >
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        );
                      })()}
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-[#9CA3AF] hidden sm:table-cell">
                      {formatDuration(track.durationSec, track.isLiveStream)}
                    </td>

                    <td className="py-2.5 pl-1 pr-3 sm:pl-2 sm:pr-7 text-right">
                      <div className="inline-flex items-center justify-end gap-0.5 sm:gap-1">
                        {onAuditionTrack && !image && (
                          <button
                            type="button"
                            onClick={() => onAuditionTrack(track)}
                            className="hidden sm:inline-flex p-1.5 rounded text-[#6B7280] hover:text-[#22D3EE] hover:bg-white/10 transition-colors"
                            title={`Audition ${auditionSeconds}s snippet before queuing`}
                          >
                            <Headphones className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            onSendToFaze({
                              itemType: image ? 'image' : video ? 'video' : 'track',
                              title: track.title,
                              artist: track.artist,
                              album: track.album,
                              sourceName: track.sourceName,
                              sourceUrl: track.sourceUrl || track.streamHint,
                              artworkUrl: track.artworkUrl,
                              youtubeVideoId: track.youtubeVideoId,
                              youtubePlaylistId: track.youtubePlaylistId,
                              matchKey: track.matchKey,
                              requiresLiveStream: track.sourceId === 'local',
                              localTrackId: track.sourceId === 'local' ? track.id : '',
                            })
                          }
                          className="p-1.5 rounded text-[#6B7280] hover:text-[#E08E45] hover:bg-white/10 transition-colors"
                          title="Send to a FAZE user"
                        >
                          <Send className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onOpenNoteEditor({
                              key: makeTrackNoteKey(track.id),
                              targetType: 'track',
                              targetId: track.id,
                              title: track.title,
                              subtitle: `${track.artist} · ${origin.primary}`,
                              artistName: track.artist,
                              albumName: track.album,
                              sourceName: track.sourceName,
                            })
                          }
                          className={`p-1.5 rounded hover:bg-white/10 transition-colors ${
                            trackNote ? 'text-[#E08E45]' : 'text-[#6B7280] hover:text-[#F3F4F6]'
                          }`}
                          title={trackNote ? `Note: ${trackNote.body}` : 'Add track note'}
                        >
                          <StickyNote className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenAddToMenu(track, e.currentTarget.getBoundingClientRect());
                          }}
                          className="p-1.5 rounded text-[#6B7280] hover:text-[#F3F4F6] hover:bg-white/10 transition-colors"
                          title="Add to playlist, send to FAZE, or queue…"
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {selectedAlbum && selectedArtist && artistAlbums.length > 1 && (
            <div className="px-7 py-5 border-t border-white/[0.07] bg-[#0D0F13]/80 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-display font-semibold text-[#D1D5DB]">
                  More Albums by {selectedArtist} ({artistAlbums.length})
                </h3>
                <button
                  type="button"
                  onClick={() => onVisitArtist(selectedArtist, null)}
                  className="text-xs text-[#E08E45] hover:text-[#EB9F59]"
                >
                  Show all artist tracks
                </button>
              </div>
              <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
                {artistAlbums.map((alb) => {
                  const active = selectedAlbum.trim().toLowerCase() === alb.name.trim().toLowerCase();
                  return (
                    <div
                      key={alb.name}
                      className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg border text-left transition-colors shrink-0 max-w-[280px] ${
                        active
                          ? 'bg-[#1D212B] border-[#E08E45]/75 text-[#F3F4F6]'
                          : 'bg-[#12141A] border-white/[0.07] text-[#D1D5DB] hover:border-white/25'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onVisitArtist(selectedArtist, alb.name)}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                        title={`Show tracks in "${alb.name}"`}
                      >
                        <div className="w-9 h-9 rounded bg-[#181B22] overflow-hidden shrink-0 flex items-center justify-center">
                          {alb.artworkUrl ? (
                            <img
                              src={alb.artworkUrl}
                              alt={alb.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Disc3 className="w-4 h-4 text-[#6B7280]" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-medium truncate">{alb.name}</div>
                          <div className="text-[10px] font-mono tabular-nums text-[#6B7280]">
                            {alb.tracks.length} {alb.tracks.length === 1 ? 'track' : 'tracks'}
                          </div>
                        </div>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            triggerPlayAllWithFeedback(
                              alb.tracks,
                              `more-alb-play:${selectedArtist}::${alb.name}`,
                              { label: alb.name, kind: 'album' }
                            );
                          }}
                          className="p-1.5 rounded bg-[#E08E45] text-[#0B0C0E] hover:bg-[#F09D52] transition-colors cursor-pointer"
                          title={`Play "${alb.name}"`}
                          aria-label={`Play ${alb.name}`}
                        >
                          <Play className="w-3 h-3 fill-current" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            triggerQueueTracksWithFeedback(
                              alb.tracks,
                              `more-alb-queue:${selectedArtist}::${alb.name}`,
                              { label: alb.name, kind: 'album', mode: 'next' }
                            );
                          }}
                          className="p-1.5 rounded bg-[#162033] border border-sky-400/45 text-sky-200 hover:bg-sky-500/25 hover:text-white transition-colors cursor-pointer"
                          title={`Queue "${alb.name}" up next`}
                          aria-label={`Queue ${alb.name}`}
                        >
                          <ListPlus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          </>
        )}
        {remainingCount > 0 && !searching && !showArtistGrid && !showAlbumGrid && !showPlaylistGrid && !showImagesGrid && !showNotesView && (
          <div className="px-7 py-4 border-t border-white/[0.06] flex items-center justify-between text-xs text-[#9CA3AF]">
            <span className="font-mono tabular-nums">
              Showing {visibleTracks.length.toLocaleString()} of{' '}
              {filteredTracks.length.toLocaleString()} items
            </span>
            <button
              type="button"
              onClick={() => setVisibleCount((c) => Math.min(filteredTracks.length, c + 500))}
              className="px-3 py-1.5 rounded-md bg-[#181B22] border border-white/10 text-[#F3F4F6] hover:border-[#E08E45]/60 transition-colors"
            >
              Load more ({remainingCount.toLocaleString()} remaining)
            </button>
          </div>
        )}
      </div>

      {/* Right-Click Track & Multi-Selection Context Menu */}
      {selectionContextMenu && selectionContextMenu.tracks.length > 0 && (() => {
        const menuTracks = selectionContextMenu.tracks;
        const primaryTrack = menuTracks[0];
        return (
        <div
          data-selection-context-menu="true"
          data-glass-interactive="true"
          style={{ left: `${selectionContextMenu.x}px`, top: `${selectionContextMenu.y}px` }}
          className="fixed z-[160] w-72 max-h-[calc(100vh-16px)] overflow-y-auto rounded-xl bg-[#121620]/98 backdrop-blur-xl border border-white/[0.16] shadow-[0_24px_60px_rgba(0,0,0,0.72)] py-1.5 text-xs text-[#E5E7EB]"
          onMouseDown={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
        >
          <div className="px-3 py-1.5 border-b border-white/[0.07] flex items-center justify-between gap-2 text-[11px]">
            <span className="font-mono font-semibold text-[#E08E45] truncate">
              {menuTracks.length === 1
                ? primaryTrack.title
                : `${menuTracks.length} tracks selected`}
            </span>
            <button
              type="button"
              onClick={clearTrackSelection}
              className="text-[#6B7280] hover:text-white shrink-0"
            >
              Close
            </button>
          </div>

          {/* Add to Playlist — placed right at the top so it is NEVER clipped off-screen */}
          <div className="border-b border-white/[0.07] pb-1">
            <button
              type="button"
              onClick={() => {
                setShowAddPlaylistSubmenu((v) => !v);
                setCreatingSelectionPlaylist(false);
              }}
              className="w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-[#E08E45]/12 transition-colors"
            >
              <span className="inline-flex items-center gap-2 font-semibold text-[#F5CFA0]">
                <ListPlus className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
                <span>
                  {menuTracks.length === 1
                    ? 'Add to playlist'
                    : `Add ${menuTracks.length} songs to playlist`}
                </span>
              </span>
              <span className="text-[10px] text-[#9CA3AF]">{showAddPlaylistSubmenu ? '▾' : '▸'}</span>
            </button>
            {showAddPlaylistSubmenu && (
              <div className="bg-[#0D1017] border-t border-white/[0.06] max-h-40 overflow-y-auto py-1">
                {allPlaylists.length === 0 ? (
                  <div className="px-4 py-1.5 text-[11px] text-[#9CA3AF]">
                    No playlists yet — create one below
                  </div>
                ) : (
                  allPlaylists.map((pl) => (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (onAddTracksToPlaylist) {
                          onAddTracksToPlaylist(pl.id, menuTracks);
                        } else {
                          for (const t of menuTracks) {
                            onAddTrackToPlaylist(pl.id, t, { triggerAi: false });
                          }
                        }
                        setSelectionContextMenu(null);
                        setShowAddPlaylistSubmenu(false);
                      }}
                      className="w-full px-4 py-1.5 text-left flex items-center justify-between gap-2 hover:bg-[#E08E45]/20 text-[#E5E7EB] hover:text-white transition-colors"
                    >
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <Plus className="w-3 h-3 text-[#E08E45] shrink-0" />
                        <span className="truncate font-medium">{pl.name}</span>
                      </span>
                      <span className="font-mono text-[10px] tabular-nums text-[#9CA3AF] shrink-0">
                        {pl.tracks.length}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}

            {!creatingSelectionPlaylist ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setCreatingSelectionPlaylist(true);
                }}
                className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-[#E08E45] hover:bg-white/[0.06] transition-colors text-[11px] font-medium"
              >
                <ListMusic className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
                <span>Create new playlist with selection…</span>
              </button>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (onCreatePlaylistFromTracks) {
                    onCreatePlaylistFromTracks(selectionPlaylistName.trim(), menuTracks);
                  } else {
                    const created = onCreatePlaylistTab(selectionPlaylistName.trim());
                    for (const t of menuTracks) {
                      onAddTrackToPlaylist(created.id, t, { triggerAi: false });
                    }
                  }
                  setSelectionPlaylistName('');
                  setCreatingSelectionPlaylist(false);
                  setSelectionContextMenu(null);
                }}
                className="px-3 py-2 space-y-1.5 bg-[#0D1017] border-t border-white/[0.06]"
              >
                <input
                  type="text"
                  autoFocus
                  value={selectionPlaylistName}
                  onChange={(e) => setSelectionPlaylistName(e.target.value)}
                  placeholder="Playlist name (optional)…"
                  className="w-full rounded bg-[#141822] border border-white/15 px-2.5 py-1 text-xs text-[#F3F4F6] placeholder-[#6B7280] focus:outline-none focus:border-[#E08E45]"
                />
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCreatingSelectionPlaylist(false)}
                    className="px-2 py-1 rounded text-[11px] text-[#9CA3AF] hover:text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-2.5 py-1 rounded bg-[#E08E45] text-[#0B0C0E] text-[11px] font-semibold hover:bg-[#EB9F59]"
                  >
                    Create ({menuTracks.length})
                  </button>
                </div>
              </form>
            )}
          </div>

          {primaryTrack && (
            <>
              <button
                type="button"
                onClick={() => {
                  if (menuTracks.length === 1) {
                    if (isImageTrack(primaryTrack)) onOpenImage(primaryTrack);
                    else onPlayTrack(primaryTrack);
                  } else {
                    onPlayAll(menuTracks);
                  }
                  setSelectionContextMenu(null);
                }}
                className="w-full px-3 py-2 text-left flex items-center gap-2.5 hover:bg-white/[0.06] transition-colors font-medium text-[#F3F4F6]"
              >
                <Play className="w-3.5 h-3.5 text-[#E08E45] fill-current shrink-0" />
                <span>{menuTracks.length === 1 ? 'Play Now' : `Play Selected (${menuTracks.length})`}</span>
              </button>

              {onQueueSearchTrackNext && !isImageTrack(primaryTrack) && (
                <button
                  type="button"
                  onClick={() => {
                    for (let i = menuTracks.length - 1; i >= 0; i--) {
                      onQueueSearchTrackNext(menuTracks[i]);
                    }
                    setSelectionContextMenu(null);
                  }}
                  className="w-full px-3 py-2 text-left flex items-center gap-2.5 hover:bg-white/[0.06] transition-colors"
                >
                  <ListOrdered className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
                  <span>Play Next (Add to Queue)</span>
                </button>
              )}

              <div className="my-1 border-t border-white/[0.06]" />

              <button
                type="button"
                onClick={() => {
                  setSelectionContextMenu(null);
                  onVisitArtist(primaryTrack.artist, null);
                }}
                className="w-full px-3 py-2 text-left flex items-center gap-2.5 hover:bg-white/[0.06] transition-colors"
              >
                <User className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
                <span className="truncate">Go to Artist ({primaryTrack.artist})</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const orig = getTrackOriginLabel(primaryTrack).primary;
                  setSelectionContextMenu(null);
                  onVisitArtist(primaryTrack.artist, (primaryTrack.album || orig || 'Singles & Loose Tracks').trim());
                }}
                className="w-full px-3 py-2 text-left flex items-center gap-2.5 hover:bg-white/[0.06] transition-colors"
              >
                <Disc3 className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
                <span className="truncate">
                  Go to Album ({primaryTrack.album || getTrackOriginLabel(primaryTrack).primary})
                </span>
              </button>
              {onEnqueueMoreLikeThis && !isImageTrack(primaryTrack) && (
                <button
                  type="button"
                  onClick={() => {
                    onEnqueueMoreLikeThis(menuTracks);
                    setSelectionContextMenu(null);
                  }}
                  className="w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-[#E08E45]/15 hover:text-[#F5CFA0] transition-colors"
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <Sparkles className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
                    <span className="truncate font-medium">More Like This · Enqueue</span>
                  </span>
                  <span className="text-[10px] font-mono text-[#9CA3AF] shrink-0">up next</span>
                </button>
              )}
              {onLocateTrackOnDrive && primaryTrack.sourceId === 'local' && (
                <button
                  type="button"
                  onClick={() => {
                    const t = primaryTrack;
                    setSelectionContextMenu(null);
                    onLocateTrackOnDrive(t);
                  }}
                  className="w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-[#E08E45]/15 hover:text-[#F5CFA0] transition-colors"
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <FolderOpen className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
                    <span className="truncate font-medium">{getFileManagerInfo().actionLabel}</span>
                  </span>
                  {primaryTrack.format && (
                    <span className="text-[10px] font-mono text-[#9CA3AF] uppercase shrink-0">
                      {primaryTrack.format}
                    </span>
                  )}
                </button>
              )}
              <div className="my-1 border-t border-white/[0.06]" />
            </>
          )}

          <button
            type="button"
            onClick={() => {
              onLoopSelectionInfinitely?.(menuTracks);
              setSelectionContextMenu(null);
            }}
            className="w-full px-3 py-2 text-left flex items-center gap-2.5 hover:bg-emerald-500/15 hover:text-emerald-200 transition-colors"
          >
            <Repeat className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Loop infinitely (∞)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onAddToLoopSelection?.(menuTracks);
              setSelectionContextMenu(null);
            }}
            className="w-full px-3 py-2 text-left flex items-center gap-2.5 hover:bg-emerald-500/15 hover:text-emerald-200 transition-colors"
          >
            <Plus className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Add to loop selection</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (onSendTracksToFaze) {
                onSendTracksToFaze(menuTracks);
              } else if (primaryTrack) {
                onSendToFaze({
                  itemType: isImageTrack(primaryTrack) ? 'image' : isVideoTrack(primaryTrack) ? 'video' : 'track',
                  title: primaryTrack.title,
                  artist: primaryTrack.artist,
                  album: primaryTrack.album,
                  sourceName: primaryTrack.sourceName,
                  sourceUrl: primaryTrack.sourceUrl || primaryTrack.streamHint,
                  artworkUrl: primaryTrack.artworkUrl,
                  youtubeVideoId: primaryTrack.youtubeVideoId,
                  youtubePlaylistId: primaryTrack.youtubePlaylistId,
                  matchKey: primaryTrack.matchKey,
                  requiresLiveStream: primaryTrack.sourceId === 'local',
                  localTrackId: primaryTrack.sourceId === 'local' ? primaryTrack.id : '',
                });
              }
              setSelectionContextMenu(null);
            }}
            className="w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-[#E08E45]/15 hover:text-[#F3F4F6] transition-colors"
          >
            <span className="inline-flex items-center gap-2.5">
              <Send className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
              <span>Send to user…</span>
            </span>
          </button>
        </div>
        );
      })()}

      {playlistTabMenu && (
        <div
          data-playlist-tab-menu="true"
          style={{ left: playlistTabMenu.x, top: playlistTabMenu.y }}
          className="fixed z-50 w-52 rounded-xl bg-[#131722] border border-white/15 shadow-2xl py-1.5 text-xs text-[#E5E7EB]"
        >
          <div className="px-3 py-1.5 border-b border-white/[0.07] text-[11px] font-medium text-[#9CA3AF] truncate">
            {playlistTabMenu.playlist.name}
          </div>
          {playlistTabMenu.playlist.tracks.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => {
                  onUsePlaylistAsQueue(playlistTabMenu.playlist);
                  onPlayAll(playlistTabMenu.playlist.tracks);
                  setPlaylistTabMenu(null);
                }}
                className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-white/[0.06] transition-colors"
              >
                <Play className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
                <span>Play Mix</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onUsePlaylistAsQueue(playlistTabMenu.playlist);
                  setPlaylistTabMenu(null);
                }}
                className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-white/[0.06] transition-colors"
              >
                <ListMusic className="w-3.5 h-3.5 text-[#9CA3AF] shrink-0" />
                <span>Use as Queue</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              setRenamingTabId(playlistTabMenu.playlist.id);
              setRenameTabDraft(playlistTabMenu.playlist.name);
              setPlaylistTabMenu(null);
            }}
            className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-white/[0.06] transition-colors"
          >
            <Pencil className="w-3.5 h-3.5 text-[#9CA3AF] shrink-0" />
            <span>Rename Playlist</span>
          </button>
          <div className="my-1 border-t border-white/[0.07]" />
          <button
            type="button"
            onClick={() => {
              const idToDelete = playlistTabMenu.playlist.id;
              setPlaylistTabMenu(null);
              onDeletePlaylist(idToDelete);
            }}
            className="w-full px-3 py-2 text-left flex items-center gap-2 text-red-400 hover:bg-red-500/15 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5 shrink-0" />
            <span>Delete</span>
          </button>
        </div>
      )}
      </div>
    </div>
  );
}
