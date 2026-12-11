import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  Disc3,
  ExternalLink,
  Film,
  Globe,
  GripVertical,
  Headphones,
  HelpCircle,
  Image as ImageIcon,
  ImagePlus,
  ListMusic,
  ListPlus,
  Loader2,
  Lock,
  MoreHorizontal,
  Music2,
  Pencil,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Search,
  Send,
  Sparkles,
  StickyNote,
  Trash2,
  User,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import { RepeatMode } from '../queue/queue';
import {
  clearActiveDraggedTrack,
  getActiveDraggedTrack,
  isTrackDragEvent,
  parseDraggedTrack,
  serializeDraggedTrack,
  setActiveDraggedTrack,
  TRACK_DRAG_MIME,
} from '../social/playlistAi';
import {
  FazeShareTarget,
  isProfileOnline,
  normalizeFazeHandle,
  PublicProfileDoc,
} from '../social/types';
import {
  getTrackCleanGenre,
  hasUnknownOrGenericArtist,
  isGenreDrilldownEligible,
  isUntitledOrNumberedTrack,
} from '../sources/genres';
import { deduplicateTracks } from '../sources/match';
import { normalizeSearchText, searchTracksSmart } from '../sources/search';
import { Track } from '../sources/types';
import {
  ArtistPhotoMap,
  ArtistPhotoSize,
  fetchArtistPhotoFromWeb,
  isGenericArtistName,
  loadAllArtistPhotos,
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

export type LibrarySubtab =
  | 'all'
  | 'artists'
  | 'albums'
  | 'playlists'
  | 'music'
  | 'video'
  | 'images'
  | 'genre'
  | 'date'
  | 'untitled'
  | 'notes';

type DateSortMode = 'added-desc' | 'modified-desc' | 'modified-asc' | 'title-asc';

interface LibraryViewProps {
  tracks: Track[];
  fullCatalog: Track[];
  allPlaylists: SavedPlaylist[];
  currentTrack: Track | null;
  isPlaying: boolean;
  searchQuery: string;
  searching: boolean;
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
  onPlayAll: (tracks: Track[]) => void;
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
  onAddYouTubeLinks?: (rawInput: string, mode: 'play-now' | 'queue-next' | 'library-only') => Promise<boolean>;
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
  const cleanGenre = getTrackCleanGenre(t);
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
  onAddYouTubeLinks,
}: LibraryViewProps) {
  const [subtab, setSubtab] = useState<LibrarySubtab>(forcedSubtab ?? 'playlists');
  const [selectedPlaylistTabId, setSelectedPlaylistTabId] = useState<string>(
    () => allPlaylists[0]?.id ?? 'favorites'
  );
  const [creatingTab, setCreatingTab] = useState(false);
  const [newTabName, setNewTabName] = useState('');
  const [renamingTabId, setRenamingTabId] = useState<string | null>(null);
  const [renameTabDraft, setRenameTabDraft] = useState('');
  const [dragOverPlaylistId, setDragOverPlaylistId] = useState<string | null>(null);
  const [selectedGenre, setSelectedGenre] = useState<string | null>(null);
  const [noteFilter, setNoteFilter] = useState<'all' | 'track' | 'album' | 'artist'>('all');
  const [dateSort, setDateSort] = useState<DateSortMode>('added-desc');
  const [photoSize, setPhotoSize] = useState<ArtistPhotoSize>('md');
  const [artistPhotos, setArtistPhotos] = useState<ArtistPhotoMap>(() => loadAllArtistPhotos());
  const [resolvedImageUrls, setResolvedImageUrls] = useState<Record<string, string>>({});
  const [fetchingWebPhotos, setFetchingWebPhotos] = useState(false);
  const [showItunesTip, setShowItunesTip] = useState(false);
  const [visibleCount, setVisibleCount] = useState(200);
  const [ytSearchAdding, setYtSearchAdding] = useState(false);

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
  } | null>(null);
  const [showAddPlaylistSubmenu, setShowAddPlaylistSubmenu] = useState(false);
  const [creatingSelectionPlaylist, setCreatingSelectionPlaylist] = useState(false);
  const [selectionPlaylistName, setSelectionPlaylistName] = useState('');

  const uploadTargetArtistRef = useRef<string | null>(null);
  const artistFileInputRef = useRef<HTMLInputElement | null>(null);
  const listScrollRef = useRef<HTMLDivElement | null>(null);
  const selectionAnchorIdRef = useRef<string | null>(null);
  const marqueeActiveRef = useRef(false);
  const marqueeStartRef = useRef<{ x: number; y: number } | null>(null);
  const marqueeBaseIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (forcedSubtab) {
      setSubtab(forcedSubtab);
    }
  }, [forcedSubtab]);

  // Track Shift key so Shift+Drag starts marquee selection instead of native row drag
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setShiftHeld(true);
      if (e.key === 'Escape') {
        setSelectionContextMenu(null);
        setShowAddPlaylistSubmenu(false);
        setCreatingSelectionPlaylist(false);
        setSelectedTrackIds([]);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setShiftHeld(false);
    };
    const onBlur = () => {
      setShiftHeld(false);
      marqueeActiveRef.current = false;
      setMarqueeRect(null);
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

  // Dismiss right-click menu on outside click
  useEffect(() => {
    if (!selectionContextMenu) return;
    const onDocDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-selection-context-menu="true"]')) return;
      setSelectionContextMenu(null);
      setShowAddPlaylistSubmenu(false);
      setCreatingSelectionPlaylist(false);
    };
    window.addEventListener('mousedown', onDocDown);
    return () => window.removeEventListener('mousedown', onDocDown);
  }, [selectionContextMenu]);

  // Keep selected playlist tab valid if a playlist is deleted or added
  useEffect(() => {
    if (allPlaylists.length > 0 && !allPlaylists.some((p) => p.id === selectedPlaylistTabId)) {
      setSelectedPlaylistTabId(allPlaylists[0].id);
    }
  }, [allPlaylists, selectedPlaylistTabId]);

  useEffect(() => {
    setVisibleCount(200);
  }, [activePlaylist?.id, sourceFilter, searchQuery, subtab, selectedArtist, selectedAlbum, selectedGenre, dateSort]);

  // Reset sub-filters when switching to a specific playlist from sidebar
  useEffect(() => {
    if (activePlaylist) {
      setSubtab('all');
      setSelectedGenre(null);
    }
  }, [activePlaylist?.id]);

  // When an artist is selected from outside (e.g. Now Playing bar or Playlist row), ensure we are out of Notes/Playlists grid
  useEffect(() => {
    if (selectedArtist && (subtab === 'notes' || subtab === 'playlists')) {
      setSubtab('artists');
    }
  }, [selectedArtist, subtab]);

  // Defensive deduplication so double recordings never appear in library grids, artist/album pages, or genre drilldowns
  const uniqueTracks = useMemo(() => deduplicateTracks(tracks), [tracks]);
  // Catalog pool used for artist/album pages (full catalog so visiting an artist from a playlist shows ALL their albums)
  const catalogPool = useMemo(
    () => deduplicateTracks(fullCatalog.length > 0 ? fullCatalog : uniqueTracks),
    [fullCatalog, uniqueTracks]
  );

  // Aggregate unique artists with counts, album counts, representative artwork, and exception flags
  const artistEntries = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string;
        key: string;
        tracks: Track[];
        albumNames: Set<string>;
        sources: Set<string>;
        fallbackArtwork?: string;
        isSpecial: boolean;
      }
    >();
    for (const t of uniqueTracks) {
      const label = (t.artist || 'Unknown Artist').trim();
      const key = normalizeArtistKey(label);
      let entry = map.get(key);
      if (!entry) {
        entry = {
          name: label,
          key,
          tracks: [],
          albumNames: new Set<string>(),
          sources: new Set<string>(),
          fallbackArtwork: t.artworkUrl,
          isSpecial:
            hasUnknownOrGenericArtist(label) ||
            isGenericArtistName(label) ||
            Boolean(t.isVariousArtists || isUntitledOrNumberedTrack(t)),
        };
        map.set(key, entry);
      }
      entry.tracks.push(t);
      entry.albumNames.add((t.album || 'Singles & Loose Tracks').trim());
      entry.sources.add(t.sourceName);
      if (!entry.fallbackArtwork && t.artworkUrl) {
        entry.fallbackArtwork = t.artworkUrl;
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      if (a.isSpecial !== b.isSpecial) return a.isSpecial ? 1 : -1;
      return a.name.localeCompare(b.name);
    });
  }, [uniqueTracks]);

  // Aggregate ALL albums across current tracks for the Albums subtab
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
      }
    >();
    for (const t of uniqueTracks) {
      const artist = (t.artist || 'Unknown Artist').trim();
      const albumName = (t.album || 'Singles & Loose Tracks').trim();
      const key = `${normalizeArtistKey(artist)}::${albumName.toLowerCase()}`;
      let entry = map.get(key);
      if (!entry) {
        entry = {
          key,
          name: albumName,
          artist,
          tracks: [],
          sources: new Set<string>(),
          artworkUrl: t.artworkUrl,
        };
        map.set(key, entry);
      }
      entry.tracks.push(t);
      entry.sources.add(t.sourceOrigin || t.sourceName);
      if (!entry.artworkUrl && t.artworkUrl) entry.artworkUrl = t.artworkUrl;
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [uniqueTracks]);

  // Strict genre-eligible pool: excludes numbered/untitled files, unknown artists, images, and "Other"/uncategorized files
  const genreEligibleTracks = useMemo(
    () => uniqueTracks.filter((t) => isGenreDrilldownEligible(t)),
    [uniqueTracks]
  );

  const excludedFromGenreCount = useMemo(
    () => uniqueTracks.filter((t) => !isImageTrack(t) && !isGenreDrilldownEligible(t)).length,
    [uniqueTracks]
  );

  // Aggregate strict canonical genres ONLY (no "Other", "Uncategorized", "Unknown", or loose keyword bleed)
  const genreEntries = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of genreEligibleTracks) {
      const g = getTrackCleanGenre(t);
      if (!g) continue;
      counts.set(g, (counts.get(g) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [genreEligibleTracks]);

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
      { name: string; tracks: Track[]; sources: Set<string>; artworkUrl?: string }
    >();
    for (const t of selectedArtistTracks) {
      const albumName = (t.album || 'Singles & Loose Tracks').trim();
      let entry = map.get(albumName);
      if (!entry) {
        entry = { name: albumName, tracks: [], sources: new Set<string>(), artworkUrl: t.artworkUrl };
        map.set(albumName, entry);
      }
      entry.tracks.push(t);
      entry.sources.add(t.sourceOrigin || t.sourceName);
      if (!entry.artworkUrl && t.artworkUrl) entry.artworkUrl = t.artworkUrl;
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [selectedArtist, selectedArtistTracks]);

  const selectedArtistSources = useMemo(() => {
    const s = new Set<string>();
    for (const t of selectedArtistTracks) s.add(t.sourceName);
    return Array.from(s);
  }, [selectedArtistTracks]);

  // Compute tracks after applying the active library subtab & secondary filters
  const trimmedSearch = searchQuery.trim();
  const hasSearchQuery = trimmedSearch.length > 0;

  const filteredTracks = useMemo(() => {
    if (selectedArtist) {
      let list = selectedArtistTracks;
      if (selectedAlbum) {
        list = list.filter((t) => (t.album || 'Singles & Loose Tracks').trim() === selectedAlbum);
      }
      if (hasSearchQuery) {
        list = searchTracksSmart(list, trimmedSearch, 500);
      }
      return list;
    }

    let list = uniqueTracks;
    if (subtab === 'music') {
      list = list.filter((t) => !isVideoTrack(t) && !isImageTrack(t));
    } else if (subtab === 'video') {
      list = list.filter((t) => isVideoTrack(t));
    } else if (subtab === 'images') {
      list = list.filter((t) => isImageTrack(t));
    } else if (subtab === 'untitled') {
      list = list.filter((t) => isUntitledOrVariousTrack(t));
    } else if (subtab === 'genre') {
      list = selectedGenre
        ? genreEligibleTracks.filter((t) => getTrackCleanGenre(t) === selectedGenre)
        : genreEligibleTracks;
    }

    if (subtab === 'date') {
      list = [...list].sort((a, b) => {
        if (dateSort === 'added-desc') return (b.addedAt ?? 0) - (a.addedAt ?? 0);
        if (dateSort === 'modified-desc') return (b.fileModifiedAt ?? b.addedAt ?? 0) - (a.fileModifiedAt ?? a.addedAt ?? 0);
        if (dateSort === 'modified-asc') return (a.fileModifiedAt ?? a.addedAt ?? 0) - (b.fileModifiedAt ?? b.addedAt ?? 0);
        return a.title.localeCompare(b.title);
      });
    }

    return list;
  }, [
    uniqueTracks,
    genreEligibleTracks,
    selectedArtistTracks,
    subtab,
    selectedArtist,
    selectedAlbum,
    selectedGenre,
    dateSort,
    hasSearchQuery,
    trimmedSearch,
  ]);

  const notesList = useMemo(() => {
    let all = Object.values(notesMap).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    if (noteFilter !== 'all') {
      all = all.filter((n) => n.targetType === noteFilter);
    }
    if (hasSearchQuery) {
      const qNorm = normalizeSearchText(trimmedSearch);
      const qTokens = qNorm.split(/\s+/).filter(Boolean);
      all = all.filter((n) => {
        const hay = normalizeSearchText(
          `${n.title} ${n.subtitle} ${n.body} ${n.artistName ?? ''} ${n.albumName ?? ''} ${n.sourceName ?? ''}`
        );
        return qTokens.every((tok) => hay.includes(tok));
      });
    }
    return all;
  }, [notesMap, noteFilter, hasSearchQuery, trimmedSearch]);

  const visibleTracks = filteredTracks.slice(0, visibleCount);
  const remainingCount = Math.max(0, filteredTracks.length - visibleTracks.length);

  const untitledVariousCount = useMemo(
    () => uniqueTracks.filter((t) => isUntitledOrVariousTrack(t)).length,
    [uniqueTracks]
  );
  const videoCount = useMemo(() => uniqueTracks.filter((t) => isVideoTrack(t)).length, [uniqueTracks]);
  const imageTracks = useMemo(() => uniqueTracks.filter((t) => isImageTrack(t)), [uniqueTracks]);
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
    if (remainingCount <= 0) return;
    const el = e.currentTarget;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 420) {
      setVisibleCount((c) => Math.min(filteredTracks.length, c + 200));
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
    { id: 'playlists', label: 'Playlists', count: allPlaylists.length },
    { id: 'artists', label: 'Artists', count: artistEntries.length },
    { id: 'albums', label: 'Albums', count: allAlbums.length },
    { id: 'music', label: 'Music', count: Math.max(0, uniqueTracks.length - videoCount - imageCount) },
    { id: 'video', label: 'Video', count: videoCount },
    { id: 'images', label: 'Images', count: imageCount },
    { id: 'genre', label: 'Genre', count: genreEntries.length },
    { id: 'date', label: 'Date' },
    { id: 'untitled', label: 'Untitled / Various', count: untitledVariousCount },
    { id: 'all', label: 'All', count: uniqueTracks.length },
    { id: 'notes', label: 'Notes', count: totalNotesCount },
  ];

  const activeTabPlaylist =
    allPlaylists.find((p) => p.id === selectedPlaylistTabId) ?? allPlaylists[0] ?? null;

  const activeTabPlaylistTracks = useMemo(
    () => (activeTabPlaylist ? deduplicateTracks(activeTabPlaylist.tracks) : []),
    [activeTabPlaylist]
  );

  const playableCatalogTracks = useMemo(
    () => uniqueTracks.filter((t) => !isImageTrack(t)),
    [uniqueTracks]
  );

  // Ordered lookup of all selectable tracks currently visible across active view
  const selectableTrackLookup = useMemo(() => {
    const map = new Map<string, Track>();
    for (const t of filteredTracks) map.set(t.id, t);
    if (activeTabPlaylist) {
      for (const t of activeTabPlaylist.tracks) map.set(t.id, t);
    }
    for (const t of playableCatalogTracks) map.set(t.id, t);
    for (const t of catalogPool) {
      if (!map.has(t.id)) map.set(t.id, t);
    }
    return map;
  }, [filteredTracks, activeTabPlaylist, playableCatalogTracks, catalogPool]);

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
  }, [selectedTrackIds, selectionLoopIds, subtab, activePlaylist?.id, selectedPlaylistTabId, visibleCount, filteredTracks.length]);

  // Shift + Drag marquee rubber-band selection handler on the scrollable list stage
  const handleStageMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !e.shiftKey) return;
    const container = listScrollRef.current;
    if (!container) return;
    const rows = container.querySelectorAll<HTMLElement>('[data-selectable-track-id]');
    if (rows.length === 0) return;

    const startX = e.clientX;
    const startY = e.clientY;
    marqueeStartRef.current = { x: startX, y: startY };
    marqueeActiveRef.current = false;
    marqueeBaseIdsRef.current = new Set(e.ctrlKey || e.metaKey ? selectedTrackIds : []);

    const onMouseMove = (ev: MouseEvent) => {
      if (!marqueeStartRef.current) return;
      const dx = ev.clientX - marqueeStartRef.current.x;
      const dy = ev.clientY - marqueeStartRef.current.y;
      if (!marqueeActiveRef.current && Math.hypot(dx, dy) < 6) return;
      if (!marqueeActiveRef.current) {
        marqueeActiveRef.current = true;
        setSelectionContextMenu(null);
      }
      ev.preventDefault();
      const left = Math.min(marqueeStartRef.current.x, ev.clientX);
      const top = Math.min(marqueeStartRef.current.y, ev.clientY);
      const width = Math.abs(dx);
      const height = Math.abs(dy);
      setMarqueeRect({ left, top, width, height });

      const right = left + width;
      const bottom = top + height;
      const nextIds = new Set<string>(marqueeBaseIdsRef.current);
      const liveRows = container.querySelectorAll<HTMLElement>('[data-selectable-track-id]');
      liveRows.forEach((row) => {
        const tid = row.dataset.selectableTrackId;
        if (!tid) return;
        const r = row.getBoundingClientRect();
        const intersects = !(r.right < left || r.left > right || r.bottom < top || r.top > bottom);
        if (intersects) nextIds.add(tid);
      });
      setSelectedTrackIds(Array.from(nextIds));
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      marqueeStartRef.current = null;
      if (marqueeActiveRef.current) {
        window.setTimeout(() => {
          marqueeActiveRef.current = false;
        }, 40);
      }
      setMarqueeRect(null);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  // Handle Shift+Click multi-select OR normal Left-Click (which releases any active Selection Loop!)
  const handleTrackRowClick = (
    e: React.MouseEvent,
    track: Track,
    list: Track[],
    onNormalPlay?: () => void
  ) => {
    if (marqueeActiveRef.current) return;

    // Shift+Click range selection (or Ctrl/Meta toggle)
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      e.preventDefault();
      e.stopPropagation();
      setSelectionContextMenu(null);
      if (e.shiftKey && selectionAnchorIdRef.current) {
        const anchorIdx = list.findIndex((t) => t.id === selectionAnchorIdRef.current);
        const curIdx = list.findIndex((t) => t.id === track.id);
        if (anchorIdx >= 0 && curIdx >= 0) {
          const lo = Math.min(anchorIdx, curIdx);
          const hi = Math.max(anchorIdx, curIdx);
          const rangeIds = list.slice(lo, hi + 1).map((t) => t.id);
          setSelectedTrackIds(Array.from(new Set(rangeIds)));
          return;
        }
      }
      selectionAnchorIdRef.current = track.id;
      setSelectedTrackIds((prev) =>
        prev.includes(track.id)
          ? prev.filter((id) => id !== track.id)
          : [...prev, track.id]
      );
      return;
    }

    // Normal left-click on a track: release active Selection Loop if one is active!
    if (selectionLoopIds.length > 0) {
      onReleaseSelectionLoop?.();
      setSelectedTrackIds([]);
      setSelectionContextMenu(null);
      if (onNormalPlay) {
        onNormalPlay();
      }
      return;
    }

    // Clear selection box on normal left-click and update anchor
    selectionAnchorIdRef.current = track.id;
    if (selectedTrackIds.length > 0) {
      setSelectedTrackIds([]);
      setSelectionContextMenu(null);
    }
    if (onNormalPlay) {
      onNormalPlay();
    }
  };

  const handleTrackRowContextMenu = (e: React.MouseEvent, track: Track) => {
    e.preventDefault();
    e.stopPropagation();
    if (!selectedTrackIdSet.has(track.id)) {
      selectionAnchorIdRef.current = track.id;
      setSelectedTrackIds([track.id]);
    }
    const menuW = 260;
    const menuH = 310;
    const x = Math.max(8, Math.min(e.clientX, window.innerWidth - menuW - 8));
    const y = Math.max(8, Math.min(e.clientY, window.innerHeight - menuH - 8));
    setShowAddPlaylistSubmenu(false);
    setCreatingSelectionPlaylist(false);
    setSelectionPlaylistName('');
    setSelectionContextMenu({ x, y });
  };

  const handleTrackDragStart = (
    e: React.DragEvent,
    track: Track,
    source: 'library' | 'playlist'
  ) => {
    setActiveDraggedTrack(track, source);
    const payload = serializeDraggedTrack({ trackId: track.id, source });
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

  const handleDropOntoPlaylist = (e: React.DragEvent, targetPlaylistId: string) => {
    setDragOverPlaylistId(null);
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
    const parsed = parseDraggedTrack(e.dataTransfer);
    const active = getActiveDraggedTrack();
    clearActiveDraggedTrack();
    const targetId = parsed?.trackId ?? active?.track.id;
    if (!targetId) return;
    const found =
      active?.track ??
      catalogPool.find((t) => t.id === targetId) ??
      allPlaylists.flatMap((p) => p.tracks).find((t) => t.id === targetId);
    if (!found) return;
    onAddTrackToPlaylist(targetPlaylistId, found, { triggerAi: true });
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

  const showArtistGrid = subtab === 'artists' && !selectedArtist && !activePlaylist;
  const showAlbumGrid = subtab === 'albums' && !selectedArtist && !activePlaylist;
  // When typing a search query on the Playlists subtab, show live matching tracks immediately instead of hiding them behind the playlist grid
  const showPlaylistGrid = subtab === 'playlists' && !selectedArtist && !activePlaylist && !hasSearchQuery;
  const showImagesGrid = subtab === 'images' && !selectedArtist && !activePlaylist;
  const showNotesView = subtab === 'notes' && !selectedArtist && !activePlaylist;

  const selectedArtistNote = selectedArtist ? notesMap[makeArtistNoteKey(selectedArtist)] : undefined;
  const selectedAlbumNote =
    selectedArtist && selectedAlbum
      ? notesMap[makeAlbumNoteKey(selectedArtist, selectedAlbum)]
      : undefined;
  const selectedArtistPhoto = selectedArtist
    ? artistPhotos[normalizeArtistKey(selectedArtist)] ||
      selectedArtistTracks.find((t) => t.artworkUrl)?.artworkUrl
    : undefined;
  const selectedAlbumEntry = selectedAlbum
    ? artistAlbums.find((a) => a.name === selectedAlbum) ?? null
    : null;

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
  // Right rail appears when no video is playing; shrinks to title area when video plays; disappears at full-size video.
  const showRightRail = forcedSubtab !== 'images' && videoAdMode === 'none';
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
                  onClick={() => {
                    if (activePlaylist) onBackToLibrary();
                    setSubtab(tab.id);
                    onClearArtistSelection();
                    if (tab.id !== 'genre') setSelectedGenre(null);
                  }}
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
          <div className="flex-1 min-h-0 flex flex-col border-t border-white/[0.07]">
            <div className="px-3 py-2 flex items-center justify-between shrink-0">
              <span className="text-[11px] font-display font-semibold text-[#9CA3AF]">
                Playlists
              </span>
              <button
                type="button"
                onClick={() => {
                  if (activePlaylist) onBackToLibrary();
                  setSubtab('playlists');
                  onClearArtistSelection();
                  setCreatingTab(true);
                }}
                className="inline-flex items-center gap-0.5 text-[11px] text-[#E08E45] hover:text-[#EB9F59]"
                title="Create new playlist"
              >
                <Plus className="w-3 h-3" />
                <span>New</span>
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto px-1.5 pb-2 space-y-0.5">
              {allPlaylists.map((pl) => {
                const isSelected =
                  activePlaylist?.id === pl.id ||
                  (!activePlaylist && subtab === 'playlists' && activeTabPlaylist?.id === pl.id);
                const isDragTarget = dragOverPlaylistId === pl.id;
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
                    className={`w-full flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors text-left ${
                      isDragTarget
                        ? 'bg-[#E08E45]/20 text-[#F3F4F6] ring-1 ring-[#E08E45]'
                        : isSelected
                          ? 'bg-[#171B24] text-[#F3F4F6] font-medium'
                          : 'text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-white/[0.03]'
                    }`}
                    title={`${pl.name} (${pl.tracks.length}) — drop tracks to add`}
                  >
                    <span className="truncate">{pl.name}</span>
                    <span className="font-mono text-[10px] tabular-nums text-[#6B7280] shrink-0">
                      {pl.tracks.length}
                    </span>
                  </button>
                );
              })}
            </div>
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

        <div className="flex items-center gap-2 sm:gap-2.5 w-full sm:w-auto">
          {/* Global Multi-Source Search */}
          <div className="relative flex-1 sm:flex-initial sm:w-64">
            {searching ? (
              <Loader2 className="w-3.5 h-3.5 text-[#E08E45] animate-spin absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            ) : (
              <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            )}
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && searchQuery) {
                  e.preventDefault();
                  onSearchChange('');
                } else if (
                  e.key === 'Enter' &&
                  onAddYouTubeLinks &&
                  /(?:youtu\.be\/|youtube\.com\/(?:watch|playlist|shorts|live)|music\.youtube\.com\/)/i.test(
                    searchQuery
                  )
                ) {
                  e.preventDefault();
                  setYtSearchAdding(true);
                  void onAddYouTubeLinks(searchQuery, 'play-now')
                    .then((ok) => {
                      if (ok) onSearchChange('');
                    })
                    .finally(() => setYtSearchAdding(false));
                }
              }}
              placeholder={
                forcedSubtab === 'images'
                  ? 'Search images…'
                  : activePlaylist
                    ? `Search ${activePlaylist.name}…`
                    : selectedArtist
                      ? `Search ${selectedArtist}…`
                      : 'Search tracks, artists, albums, or paste YouTube link…'
              }
              className="w-full rounded-lg bg-[#15181F] border border-white/[0.08] pl-9 pr-8 py-2 sm:py-1.5 text-xs text-[#F3F4F6] placeholder-[#6B7280] focus:outline-none focus:border-[#E08E45]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-[#6B7280] hover:text-[#F3F4F6] hover:bg-white/[0.06]"
                aria-label="Clear search"
                title="Clear search (Esc)"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {filteredTracks.length > 0 &&
            !showArtistGrid &&
            !showAlbumGrid &&
            !showPlaylistGrid &&
            !showImagesGrid &&
            !showNotesView && (
              <button
                type="button"
                onClick={() => onPlayAll(filteredTracks)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] transition-colors whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Play All</span>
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

          {activePlaylist && !activePlaylist.builtIn && !selectedArtist && (
            <button
              type="button"
              onClick={() => onDeletePlaylist(activePlaylist.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#181B22] border border-white/10 text-red-400 hover:bg-red-500/10 transition-colors whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
          )}
        </div>
      </div>

      {/* Instant Pasted YouTube Link Action Bar (appears when a user pastes an individual video or album/playlist URL into the search box) */}
      {onAddYouTubeLinks &&
        /(?:youtu\.be\/|youtube\.com\/(?:watch|playlist|shorts|live|embed)|music\.youtube\.com\/)/i.test(
          searchQuery
        ) && (
          <div className="px-3 sm:px-5 py-2 border-b border-[#E08E45]/35 bg-[#1B140C] flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
            <span className="text-[#F5CFA0] inline-flex items-center gap-2 min-w-0 truncate">
              <Film className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
              <span className="truncate">
                YouTube link detected — add this video or expand album/playlist directly:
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
                {ytSearchAdding ? 'Resolving…' : 'Add'}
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
                    onClick={() => {
                      setSubtab(tab.id);
                      onClearArtistSelection();
                      if (tab.id !== 'genre') setSelectedGenre(null);
                    }}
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

          {/* Contextual Controls + Loop Controls (Hidden / Disabled During Live Jams) */}
          <div className="flex flex-wrap items-center gap-2.5">
            {onSetRepeatMode &&
              (!inActiveJam ? (
                <div
                  className="flex items-center gap-1 bg-[#12141A] p-0.5 rounded-md border border-white/[0.08]"
                  role="group"
                  aria-label="Loop controls"
                >
                  <span className="px-2 text-[11px] text-[#9CA3AF] inline-flex items-center gap-1 whitespace-nowrap">
                    {repeatMode === 'one' ? (
                      <Repeat1 className="w-3.5 h-3.5 text-[#E08E45]" />
                    ) : (
                      <Repeat
                        className={`w-3.5 h-3.5 ${
                          repeatMode === 'all' ? 'text-[#E08E45]' : 'text-[#6B7280]'
                        }`}
                      />
                    )}
                    <span>Loop</span>
                  </span>
                  {(
                    [
                      ['off', 'Off'],
                      ['all', 'All'],
                      ['one', 'One'],
                    ] as Array<[RepeatMode, string]>
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => onSetRepeatMode(mode)}
                      className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                        repeatMode === mode
                          ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                          : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
                      }`}
                      title={
                        mode === 'off'
                          ? 'Play through once without looping'
                          : mode === 'all'
                            ? 'Loop all songs, videos, or media in this view'
                            : 'Loop current single song, video, or image'
                      }
                    >
                      {label}
                    </button>
                  ))}
                  {repeatMode !== 'off' && onSetLoopCount && (
                    <label
                      className="inline-flex items-center gap-1 pl-1.5 pr-1.5 ml-0.5 border-l border-white/10 text-[11px] text-[#9CA3AF]"
                      title="Loop times (0 = infinite)"
                    >
                      <span className="font-mono text-[10px] text-[#6B7280]">×</span>
                      <input
                        type="number"
                        min={0}
                        max={999}
                        value={loopCount}
                        onChange={(e) => {
                          const raw = Number(e.target.value);
                          onSetLoopCount(Number.isFinite(raw) ? Math.max(0, Math.min(999, Math.floor(raw))) : 0);
                        }}
                        className="w-11 bg-[#0B0C0E] border border-white/15 rounded px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-[#F3F4F6] text-center focus:outline-none focus:border-[#E08E45]"
                        aria-label="Loop times (0 for infinite)"
                      />
                      <span className="font-mono text-[10px] text-[#E08E45] whitespace-nowrap">
                        {loopCount === 0
                          ? '∞'
                          : loopsRemaining !== null
                            ? `${loopsRemaining} left`
                            : `${loopCount}×`}
                      </span>
                    </label>
                  )}
                </div>
              ) : (
                <span className="text-[11px] text-[#6B7280] whitespace-nowrap">
                  Loop unavailable during live Jam
                </span>
              ))}

            {(showArtistGrid || showImagesGrid) && (
              <div className="flex items-center gap-2.5">
                <div className="flex items-center gap-1 bg-[#12141A] p-0.5 rounded-md border border-white/[0.07]">
                {(['sm', 'md', 'lg', 'xl'] as ArtistPhotoSize[]).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setPhotoSize(sz)}
                    className={`px-2 py-1 text-[11px] font-mono uppercase rounded transition-colors ${
                      photoSize === sz
                        ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                        : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
                    }`}
                    title={`Display tiles at ${sz.toUpperCase()} size`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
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

            {subtab === 'date' && !selectedArtist && (
              <div className="flex items-center gap-2">
                <Calendar className="w-3.5 h-3.5 text-[#6B7280]" />
                <select
                  value={dateSort}
                  onChange={(e) => setDateSort(e.target.value as DateSortMode)}
                  aria-label="Sort by date"
                  className="rounded-md bg-[#14171E] border border-white/10 px-2.5 py-1 text-xs text-[#F3F4F6] focus:outline-none focus:border-[#E08E45]"
                >
                  <option value="added-desc">Recently Added</option>
                  <option value="modified-desc">File Date (Newest)</option>
                  <option value="modified-asc">File Date (Oldest)</option>
                  <option value="title-asc">Title (A–Z)</option>
                </select>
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
                <div className="absolute right-0 top-7 z-30 w-96 rounded-lg bg-[#161920] border border-white/12 p-3.5 text-xs text-[#9CA3AF] shadow-2xl space-y-2">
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

      {/* Genre filter row when Genre subtab is selected */}
      {subtab === 'genre' && !activePlaylist && !selectedArtist && (
        <div className="px-7 py-2.5 border-b border-white/[0.05] bg-[#0D0F13] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedGenre(null)}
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
                onClick={() => setSelectedGenre(g === selectedGenre ? null : g)}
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
                {selectedTrackIds.length} {selectedTrackIds.length === 1 ? 'track' : 'tracks'} selected — right-click selection for Loop, Send, or Playlist actions
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {selectedTrackIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedTrackIds([])}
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
                  setSelectedTrackIds([]);
                }}
                className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 hover:bg-emerald-500/25"
              >
                Release Loop
              </button>
            )}
          </div>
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

        {/* Persistent Bounding Rectangle Around Current Shift-Selected Tracks */}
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
            <div className="absolute -top-5 left-2 px-2 py-0.5 rounded bg-[#E08E45] text-[#0B0C0E] text-[10px] font-mono font-bold tracking-tight shadow">
              {selectedTrackIds.length} SELECTED · Right-click for actions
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
        {selectedArtist && (
          <div className="px-7 py-6 border-b border-white/[0.07] bg-[#0D0F13] space-y-6">
            {selectedAlbum ? (
              /* Album Detail Header */
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
                <div className="w-28 h-28 rounded-xl bg-[#161922] border border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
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
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="text-xs text-[#9CA3AF] flex flex-wrap items-center gap-2">
                    <span>Album</span>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => onVisitArtist(selectedArtist, null)}
                      className="text-[#E08E45] hover:text-[#EB9F59] font-medium"
                    >
                      {selectedArtist}
                    </button>
                    {selectedAlbumEntry && selectedAlbumEntry.sources.size > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{Array.from(selectedAlbumEntry.sources).join(', ')}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {filteredTracks.length} {filteredTracks.length === 1 ? 'track' : 'tracks'}
                    </span>
                  </div>
                  <h2 className="text-2xl font-display font-bold text-[#F3F4F6] truncate">
                    {selectedAlbum}
                  </h2>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {filteredTracks.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onPlayAll(filteredTracks)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59]"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Play Album</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onVisitArtist(selectedArtist, null)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#181B22] border border-white/10 text-[#D1D5DB] hover:text-white"
                    >
                      <span>All Albums by {selectedArtist}</span>
                    </button>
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
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                        selectedAlbumNote
                          ? 'bg-[#E08E45]/15 border-[#E08E45]/50 text-[#E08E45]'
                          : 'bg-[#181B22] border-white/10 text-[#D1D5DB] hover:text-white'
                      }`}
                    >
                      <StickyNote className="w-3.5 h-3.5" />
                      <span>{selectedAlbumNote ? 'Edit Album Note' : 'Add Album Note'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSendToFaze({
                          itemType: 'album',
                          title: selectedAlbum,
                          artist: selectedArtist,
                          album: selectedAlbum,
                          sourceName: selectedAlbumEntry
                            ? Array.from(selectedAlbumEntry.sources).join(', ')
                            : undefined,
                          artworkUrl: selectedAlbumEntry?.artworkUrl || selectedArtistPhoto,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#181B22] border border-white/10 text-[#D1D5DB] hover:text-[#E08E45] hover:border-[#E08E45]/50 transition-colors"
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
            ) : (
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
                        onClick={() => onPlayAll(selectedArtistTracks)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59]"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Play Artist</span>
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
            )}

            {/* Albums Grid for Selected Artist (Always visible on Artist page, compact switcher on Album page) */}
            {artistAlbums.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-display font-semibold text-[#D1D5DB]">
                    {selectedAlbum ? `More Albums by ${selectedArtist}` : `Albums & Releases (${artistAlbums.length})`}
                  </h3>
                  {selectedAlbum && (
                    <button
                      type="button"
                      onClick={() => onVisitArtist(selectedArtist, null)}
                      className="text-xs text-[#E08E45] hover:text-[#EB9F59]"
                    >
                      Show all artist tracks
                    </button>
                  )}
                </div>
                <div
                  className={
                    selectedAlbum
                      ? 'flex items-center gap-2.5 overflow-x-auto pb-1'
                      : 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3.5'
                  }
                >
                  {artistAlbums.map((alb) => {
                    const active = selectedAlbum === alb.name;
                    const albNote = notesMap[makeAlbumNoteKey(selectedArtist, alb.name)];
                    if (selectedAlbum) {
                      return (
                        <button
                          key={alb.name}
                          type="button"
                          onClick={() => onVisitArtist(selectedArtist, active ? null : alb.name)}
                          className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg border text-left transition-colors shrink-0 max-w-[240px] ${
                            active
                              ? 'bg-[#1D212B] border-[#E08E45]/70 text-[#F3F4F6]'
                              : 'bg-[#12141A] border-white/[0.07] text-[#D1D5DB] hover:border-white/20'
                          }`}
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
                      );
                    }
                    return (
                      <div
                        key={alb.name}
                        className="group rounded-xl bg-[#111318] border border-white/[0.08] hover:border-white/20 transition-colors overflow-hidden flex flex-col"
                      >
                        <button
                          type="button"
                          onClick={() => onVisitArtist(selectedArtist, alb.name)}
                          className="relative aspect-square w-full bg-[#161922] overflow-hidden text-left"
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
                        <div className="px-2.5 py-2 flex items-center justify-between gap-2 border-t border-white/[0.06] bg-[#0F1116]">
                          <button
                            type="button"
                            onClick={() => onPlayAll(alb.tracks)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#E08E45] hover:text-[#EB9F59]"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            <span>Play</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onOpenNoteEditor({
                                key: makeAlbumNoteKey(selectedArtist, alb.name),
                                targetType: 'album',
                                targetId: `${selectedArtist}::${alb.name}`,
                                title: alb.name,
                                subtitle: `Album by ${selectedArtist}`,
                                artistName: selectedArtist,
                                albumName: alb.name,
                                sourceName: Array.from(alb.sources).join(', '),
                              })
                            }
                            className={`inline-flex items-center gap-1 text-[11px] transition-colors ${
                              albNote ? 'text-[#E08E45]' : 'text-[#9CA3AF] hover:text-white'
                            }`}
                            title={albNote ? albNote.body : `Add note for ${alb.name}`}
                          >
                            <StickyNote className="w-3 h-3" />
                            <span>{albNote ? 'Note' : 'Add Note'}</span>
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
                            </div>
                          </div>
                        </div>
                      </button>

                      <div className="px-2.5 py-2 flex items-center justify-between gap-2 border-t border-white/[0.06] bg-[#0F1116]">
                        <button
                          type="button"
                          onClick={() => onPlayAll(artist.tracks)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#E08E45] hover:text-[#EB9F59]"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          <span>Play</span>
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
                  return (
                    <div
                      key={alb.key}
                      className="group rounded-xl bg-[#111318] border border-white/[0.08] hover:border-white/20 transition-colors overflow-hidden flex flex-col"
                    >
                      <button
                        type="button"
                        onClick={() => onVisitArtist(alb.artist, alb.name)}
                        className="relative aspect-square w-full bg-[#161922] overflow-hidden text-left"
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
                      <div className="px-2.5 py-2 flex items-center justify-between gap-2 border-t border-white/[0.06] bg-[#0F1116]">
                        <div className="min-w-0">
                          <div className="text-[10px] font-mono tabular-nums text-[#6B7280] truncate">
                            {alb.tracks.length} {alb.tracks.length === 1 ? 'track' : 'tracks'} ·{' '}
                            {Array.from(alb.sources)[0]}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              onOpenNoteEditor({
                                key: makeAlbumNoteKey(alb.artist, alb.name),
                                targetType: 'album',
                                targetId: `${alb.artist}::${alb.name}`,
                                title: alb.name,
                                subtitle: `Album by ${alb.artist}`,
                                artistName: alb.artist,
                                albumName: alb.name,
                                sourceName: Array.from(alb.sources).join(', '),
                              })
                            }
                            className={`p-1 rounded transition-colors ${
                              albNote ? 'text-[#E08E45]' : 'text-[#9CA3AF] hover:text-white'
                            }`}
                            title={albNote ? albNote.body : `Add note for ${alb.name}`}
                          >
                            <StickyNote className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onPlayAll(alb.tracks)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#E08E45] hover:text-[#EB9F59]"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            <span>Play</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : showPlaylistGrid ? (
          <div className="px-7 py-5 space-y-6">
            {/* Multi-Tab Playlist Favorites Strip + Online User Roster Side-by-Side */}
            <div className="space-y-3">
              <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-3 border-b border-white/[0.07] pb-3">
                <div className="flex flex-wrap items-center gap-1.5 min-w-0 flex-1">
                {allPlaylists.map((pl) => {
                  const isTabActive = activeTabPlaylist?.id === pl.id;
                  const isDragTarget = dragOverPlaylistId === pl.id;
                  const isQueueBound = activeQueuePlaylistId === pl.id;
                  const isRenaming = renamingTabId === pl.id;

                  return (
                    <div
                      key={pl.id}
                      onDragOver={(e) => {
                        if (!isTrackDragEvent(e.dataTransfer)) return;
                        e.preventDefault();
                        if (dragOverPlaylistId !== pl.id) setDragOverPlaylistId(pl.id);
                      }}
                      onDragLeave={() => {
                        if (dragOverPlaylistId === pl.id) setDragOverPlaylistId(null);
                      }}
                      onDrop={(e) => handleDropOntoPlaylist(e, pl.id)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                        isDragTarget
                          ? 'bg-[#E08E45]/20 border-[#E08E45] text-[#F3F4F6]'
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
                          onClick={() => setSelectedPlaylistTabId(pl.id)}
                          onDoubleClick={() => {
                            setRenamingTabId(pl.id);
                            setRenameTabDraft(pl.name);
                          }}
                          className="inline-flex items-center gap-1.5 min-w-0"
                          title="Click to view · Double-click to rename · Drop tracks to add"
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

                      {!pl.builtIn && isTabActive && !isRenaming && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingTabId(pl.id);
                              setRenameTabDraft(pl.name);
                            }}
                            className="p-0.5 text-[#6B7280] hover:text-[#F3F4F6]"
                            title="Rename playlist tab"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeletePlaylist(pl.id)}
                            className="p-0.5 text-[#6B7280] hover:text-red-400"
                            title="Delete playlist tab"
                          >
                            <X className="w-3 h-3" />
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
                    </div>
                  </div>

                  {activeTabPlaylistTracks.length === 0 ? (
                    <div className="px-6 py-8 text-center space-y-2">
                      {checkedSourcesCount === 0 || playableCatalogTracks.length === 0 ? (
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
                            Drag any greyed-out track below (or from the small queue / playing bar) into this tab. Dragging a song makes this list your queue setting and lets AI sprinkle similar tracks randomly into the queue.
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
                              if (shiftHeld) {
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
                            className={`px-5 py-2.5 flex items-center justify-between gap-3 transition-colors select-none cursor-pointer ${
                              isSelected
                                ? 'bg-[#E08E45]/[0.16]'
                                : isInLoop
                                  ? 'bg-emerald-500/[0.09]'
                                  : isCurrent
                                    ? 'bg-[#E08E45]/[0.1]'
                                    : 'hover:bg-white/[0.03]'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <GripVertical className="w-3.5 h-3.5 text-[#4B5563] cursor-grab shrink-0" />
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleTrackRowClick(e, track, activeTabPlaylist.tracks, playFromTab);
                                }}
                                className="w-6 h-6 rounded flex items-center justify-center text-[#9CA3AF] hover:text-[#E08E45] hover:bg-white/10 shrink-0"
                                aria-label={`Play ${track.title}`}
                              >
                                {isCurrent && isPlaying ? (
                                  <Volume2 className="w-3.5 h-3.5 text-[#E08E45]" />
                                ) : (
                                  <Play className="w-3.5 h-3.5 fill-current" />
                                )}
                              </button>
                              <div className="min-w-0">
                                <div
                                  className={`text-xs font-medium truncate ${
                                    isCurrent ? 'text-[#E08E45]' : 'text-[#F3F4F6]'
                                  }`}
                                >
                                  {track.title}
                                </div>
                                <div className="text-[11px] text-[#9CA3AF] truncate">
                                  {track.artist} · {origin.primary} · {track.sourceName}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-mono text-[11px] tabular-nums text-[#6B7280]">
                                {formatDuration(track.durationSec, track.isLiveStream)}
                              </span>
                              <button
                                type="button"
                                onClick={() => onRemoveTrackFromPlaylist(activeTabPlaylist.id, track.id)}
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
            </div>

            {/* Greyed-Out Library Tracks Section (Drag into playlist tab to add + AI mix) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="text-xs font-display font-semibold text-[#6B7280] uppercase tracking-wider">
                    Library Tracks
                  </h3>
                  <span className="text-[11px] font-mono tabular-nums text-[#4B5563]">
                    {playableCatalogTracks.length} available · drag to {activeTabPlaylist?.name ?? 'playlist'}
                  </span>
                </div>
              </div>

              {checkedSourcesCount === 0 || playableCatalogTracks.length === 0 ? (
                <div className="rounded-lg border border-dashed border-white/[0.08] px-5 py-6 text-center text-xs text-[#6B7280]">
                  No sources have been checked or connected yet — enable a checked source in the sidebar or import local media to see tracks here.
                </div>
              ) : (
                <div className="rounded-xl border border-white/[0.06] bg-[#0D0F14] divide-y divide-white/[0.04] overflow-hidden">
                  {playableCatalogTracks.slice(0, 120).map((track, idx) => {
                    const inActiveTab = Boolean(
                      activeTabPlaylist?.tracks.some((t) => t.id === track.id)
                    );
                    const isSelected = selectedTrackIdSet.has(track.id);
                    const isInLoop = selectionLoopIdSet.has(track.id);
                    const origin = getTrackOriginLabel(track);
                    const playFromGrey = () => onPlayTrack(track, playableCatalogTracks);
                    return (
                      <div
                        key={`grey-${track.id}-${idx}`}
                        data-selectable-track-id={track.id}
                        draggable={!shiftHeld}
                        onDragStart={(e) => {
                          if (shiftHeld) {
                            e.preventDefault();
                            return;
                          }
                          handleTrackDragStart(e, track, 'library');
                        }}
                        onDragEnd={handleTrackDragEnd}
                        onClick={(e) =>
                          handleTrackRowClick(e, track, playableCatalogTracks, playFromGrey)
                        }
                        onContextMenu={(e) => handleTrackRowContextMenu(e, track)}
                        onDoubleClick={playFromGrey}
                        className={`px-4 py-2 flex items-center justify-between gap-3 transition-all select-none cursor-pointer ${
                          isSelected
                            ? 'opacity-100 bg-[#E08E45]/[0.16]'
                            : isInLoop
                              ? 'opacity-100 bg-emerald-500/[0.1]'
                              : inActiveTab
                                ? 'opacity-35 hover:opacity-70'
                                : 'opacity-50 hover:opacity-95'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <GripVertical className="w-3.5 h-3.5 text-[#4B5563] cursor-grab shrink-0" />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleTrackRowClick(e, track, playableCatalogTracks, playFromGrey);
                            }}
                            className="w-6 h-6 rounded flex items-center justify-center text-[#6B7280] hover:text-[#F3F4F6] shrink-0"
                            aria-label={`Play ${track.title}`}
                          >
                            <Play className="w-3 h-3 fill-current" />
                          </button>
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-[#9CA3AF] truncate">
                              {track.title}
                            </div>
                            <div className="text-[11px] text-[#6B7280] truncate">
                              {track.artist} · {origin.primary} · {track.sourceName}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0">
                          <span className="font-mono text-[11px] tabular-nums text-[#4B5563]">
                            {formatDuration(track.durationSec, track.isLiveStream)}
                          </span>
                          {activeTabPlaylist && (
                            <button
                              type="button"
                              onClick={() =>
                                onAddTrackToPlaylist(activeTabPlaylist.id, track, { triggerAi: false })
                              }
                              disabled={inActiveTab}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] transition-colors ${
                                inActiveTab
                                  ? 'text-[#6B7280] cursor-default'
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
                              className="inline-flex items-center gap-1 text-[#E08E45] hover:text-[#EB9F59] font-medium"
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
            ) : subtab === 'untitled' ? (
              <User className="w-10 h-10 text-[#4B5563] mb-3" />
            ) : (
              <Disc3 className="w-10 h-10 text-[#4B5563] mb-3" />
            )}
            <h2 className="text-base font-display font-medium text-[#F3F4F6]">
              {hasSearchQuery
                ? `No matches for "${trimmedSearch}"${
                    selectedArtist
                      ? ` in ${selectedArtist}`
                      : activePlaylist
                        ? ` in ${activePlaylist.name}`
                        : sourceFilter
                          ? ` in ${sourceFilter}`
                          : subtab !== 'all' && subtab !== 'playlists'
                            ? ` in ${subtab}`
                            : ''
                  }`
                : activePlaylist
                  ? `No songs in ${activePlaylist.name} yet`
                  : subtab === 'video'
                    ? 'No video tracks in your library yet'
                    : subtab === 'untitled'
                      ? 'No untitled, numbered, or Various Artists items found'
                      : 'Your library is ready'}
            </h2>
            <p className="text-xs text-[#9CA3AF] mt-1 max-w-sm">
              {hasSearchQuery
                ? 'Try fewer words, or search across your entire library.'
                : subtab === 'video'
                  ? 'Import local MP4, WebM, MOV, M4V, MKV, AVI, or WMV files or paste YouTube links from the sidebar to watch video tracks here.'
                  : activePlaylist
                    ? 'Use the Add to… menu, Shift+Click right-click, or drag songs from any source to collect tracks here.'
                    : 'Import audio, video, images, or iTunes XML/M3U8 playlists without copying or displacing existing items.'}
            </p>
            {hasSearchQuery && (
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                {(!forcedSubtab &&
                  (subtab !== 'all' || selectedArtist || activePlaylist || sourceFilter || selectedGenre)) && (
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedArtist) onClearArtistSelection();
                      if (activePlaylist) onBackToLibrary();
                      if (sourceFilter) onClearSourceFilter();
                      setSelectedGenre(null);
                      setSubtab('all');
                    }}
                    className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] transition-colors"
                  >
                    Search Entire Library
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  className="px-4 py-2 rounded-lg text-xs font-medium bg-[#181B22] border border-white/10 text-[#D1D5DB] hover:text-white transition-colors"
                >
                  Clear Search
                </button>
              </div>
            )}
            {!activePlaylist && !hasSearchQuery && (subtab === 'all' || subtab === 'video') && !selectedArtist && (
              <button
                type="button"
                onClick={onAddFilesClick}
                className="mt-4 px-4 py-2 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] transition-colors"
              >
                Import Media
              </button>
            )}
          </div>
        ) : (
          <table className="w-full border-collapse text-left">
            <thead className="sticky top-0 z-10 bg-[#0B0C0E] border-b border-white/[0.07] text-[11px] font-medium text-[#6B7280]">
              <tr>
                <th className="py-2.5 pl-7 pr-2 w-12 hidden sm:table-cell">#</th>
                <th className="py-2.5 pl-3 sm:px-3">Title</th>
                <th className="py-2.5 px-3 hidden sm:table-cell">Artist</th>
                <th className="py-2.5 px-3 hidden md:table-cell">
                  {subtab === 'date' && !selectedArtist ? 'Date' : 'Album / Origin'}
                </th>
                <th className="py-2.5 px-3 hidden md:table-cell">Source</th>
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
                      if (shiftHeld) {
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
                      isSelected
                        ? 'bg-[#E08E45]/[0.16]'
                        : isInLoop
                          ? 'bg-emerald-500/[0.09]'
                          : isCurrent
                            ? 'bg-[#E08E45]/[0.09]'
                            : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <td className="py-2.5 pl-5 pr-2 font-mono text-xs tabular-nums text-[#6B7280] hidden sm:table-cell">
                      <div className="flex items-center gap-1">
                        {!image ? (
                          <span
                            draggable={!shiftHeld}
                            onDragStart={(e) => {
                              if (shiftHeld) {
                                e.preventDefault();
                                return;
                              }
                              handleTrackDragStart(e, track, 'library');
                            }}
                            onDragEnd={handleTrackDragEnd}
                            className="p-0.5 text-[#4B5563] group-hover:text-[#9CA3AF] cursor-grab"
                            title="Drag anywhere in window to mix similar songs · Hold Shift + Click/Drag to multi-select"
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
                            } else {
                              handleTrackRowClick(e, track, filteredTracks, openOrPlay);
                            }
                          }}
                          className="w-7 h-7 rounded flex items-center justify-center hover:bg-white/10 transition-colors"
                          aria-label={image ? `View ${track.title}` : `Play ${track.title}`}
                        >
                          {isCurrent && isPlaying ? (
                            <Volume2 className="w-3.5 h-3.5 text-[#E08E45]" />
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

                    <td className="py-2.5 pl-3 pr-2 sm:px-3 max-w-[220px] sm:max-w-[300px]">
                      <div
                        draggable={!image && !shiftHeld}
                        onDragStart={(e) => {
                          if (shiftHeld) {
                            e.preventDefault();
                            return;
                          }
                          if (!image) handleTrackDragStart(e, track, 'library');
                        }}
                        onDragEnd={handleTrackDragEnd}
                        className="flex items-center gap-3 min-w-0 select-none"
                      >
                        <div className="w-9 h-9 rounded bg-[#181B22] border border-white/[0.07] overflow-hidden shrink-0 flex items-center justify-center pointer-events-none">
                          {track.artworkUrl || resolvedImageUrls[track.id] || artistPic ? (
                            <img
                              src={track.artworkUrl || resolvedImageUrls[track.id] || artistPic}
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
                          className="text-left min-w-0 flex-1 cursor-pointer"
                          title={!image ? 'Left-click to play (or release loop) · Shift+Click/Drag to multi-select · Right-click for actions' : `View ${track.title}`}
                        >
                          <div
                            className={`text-sm font-medium truncate ${
                              isCurrent ? 'text-[#E08E45]' : 'text-[#F3F4F6]'
                            }`}
                          >
                            {track.title}
                          </div>
                          <div className="text-[11px] font-mono text-[#6B7280] truncate">
                            <span className="sm:hidden font-sans text-[#9CA3AF] mr-1">
                              {track.artist} ·
                            </span>
                            {image ? `IMAGE · ${track.format || 'IMG'}` : video ? `VIDEO · ${track.format || 'VID'}` : track.format || 'AUDIO'}
                            {track.bitrateKbps ? ` · ${track.bitrateKbps} kbps` : ''}
                            <span className="hidden sm:inline md:hidden"> · {origin.primary}</span>
                            {track.isVariousArtists
                              ? ' · Various'
                              : track.isUntitledOrNumbered
                                ? ' · Numbered'
                                : ''}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="py-2.5 px-3 text-xs text-[#D1D5DB] max-w-[190px] truncate hidden sm:table-cell">
                      <button
                        type="button"
                        onClick={() => onVisitArtist(track.artist, null)}
                        className="hover:text-[#E08E45] hover:underline underline-offset-2 transition-colors truncate max-w-full text-left"
                        title={`Visit ${track.artist} and view all albums`}
                      >
                        {track.artist}
                      </button>
                    </td>

                    <td className="py-2.5 px-3 text-xs text-[#9CA3AF] hidden md:table-cell max-w-[230px]">
                      {subtab === 'date' && !selectedArtist ? (
                        <span className="font-mono tabular-nums text-[11px]">
                          {formatDateShort(track.fileModifiedAt ?? track.addedAt)}
                        </span>
                      ) : (
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() =>
                              onVisitArtist(track.artist, (track.album || 'Singles & Loose Tracks').trim())
                            }
                            className="text-[#D1D5DB] hover:text-[#E08E45] hover:underline underline-offset-2 transition-colors truncate max-w-full block text-left"
                            title={`Open album "${track.album || 'Singles & Loose Tracks'}"`}
                          >
                            {origin.primary}
                          </button>
                          {origin.secondary && origin.secondary !== origin.primary && (
                            <div className="text-[11px] text-[#6B7280] truncate">
                              {origin.secondary}
                            </div>
                          )}
                        </div>
                      )}
                    </td>

                    <td className="py-2.5 px-3 text-xs text-[#9CA3AF] whitespace-nowrap hidden md:table-cell">
                      <div className="flex items-center gap-1.5">
                        <span>{track.sourceName}</span>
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

      {/* Right-Click Multi-Selection Context Menu */}
      {selectionContextMenu && selectedTracks.length > 0 && (
        <div
          data-selection-context-menu="true"
          style={{ left: `${selectionContextMenu.x}px`, top: `${selectionContextMenu.y}px` }}
          className="fixed z-50 w-64 rounded-xl bg-[#141822] border border-white/15 shadow-2xl py-1.5 text-xs text-[#E5E7EB]"
          onContextMenu={(e) => e.preventDefault()}
        >
          <div className="px-3 py-1.5 border-b border-white/[0.07] flex items-center justify-between text-[11px]">
            <span className="font-mono font-semibold text-[#E08E45]">
              {selectedTracks.length} {selectedTracks.length === 1 ? 'track' : 'tracks'} selected
            </span>
            <button
              type="button"
              onClick={() => {
                setSelectionContextMenu(null);
                setSelectedTrackIds([]);
              }}
              className="text-[#6B7280] hover:text-white"
            >
              Clear
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              onLoopSelectionInfinitely?.(selectedTracks);
              setSelectionContextMenu(null);
            }}
            className="w-full px-3 py-2 text-left flex items-center gap-2.5 hover:bg-emerald-500/15 hover:text-emerald-200 transition-colors"
          >
            <Repeat className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Loop selection infinitely (∞)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onAddToLoopSelection?.(selectedTracks);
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
                onSendTracksToFaze(selectedTracks);
              } else if (selectedTracks[0]) {
                const t = selectedTracks[0];
                onSendToFaze({
                  itemType: isImageTrack(t) ? 'image' : isVideoTrack(t) ? 'video' : 'track',
                  title: t.title,
                  artist: t.artist,
                  album: t.album,
                  sourceName: t.sourceName,
                  sourceUrl: t.sourceUrl || t.streamHint,
                  artworkUrl: t.artworkUrl,
                  youtubeVideoId: t.youtubeVideoId,
                  youtubePlaylistId: t.youtubePlaylistId,
                  matchKey: t.matchKey,
                  requiresLiveStream: t.sourceId === 'local',
                  localTrackId: t.sourceId === 'local' ? t.id : '',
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
            <span className="text-[10px] font-mono text-[#9CA3AF]">default 5 max</span>
          </button>

          <div className="my-1 border-t border-white/[0.06]" />

          {/* Add to existing playlist */}
          <div>
            <button
              type="button"
              onClick={() => {
                setShowAddPlaylistSubmenu((v) => !v);
                setCreatingSelectionPlaylist(false);
              }}
              className="w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-white/[0.06] transition-colors"
            >
              <span className="inline-flex items-center gap-2.5">
                <ListPlus className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
                <span>Add to playlist</span>
              </span>
              <span className="text-[10px] text-[#6B7280]">{showAddPlaylistSubmenu ? '▾' : '▸'}</span>
            </button>
            {showAddPlaylistSubmenu && (
              <div className="bg-[#0D1017] border-y border-white/[0.06] max-h-36 overflow-y-auto py-1">
                {allPlaylists.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => {
                      if (onAddTracksToPlaylist) {
                        onAddTracksToPlaylist(pl.id, selectedTracks);
                      } else {
                        for (const t of selectedTracks) {
                          onAddTrackToPlaylist(pl.id, t, { triggerAi: false });
                        }
                      }
                      setSelectionContextMenu(null);
                      setShowAddPlaylistSubmenu(false);
                    }}
                    className="w-full px-4 py-1.5 text-left flex items-center justify-between gap-2 hover:bg-white/[0.07] text-[#D1D5DB] hover:text-white"
                  >
                    <span className="truncate">{pl.name}</span>
                    <span className="font-mono text-[10px] text-[#6B7280]">{pl.tracks.length}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Create playlist from selection */}
          {!creatingSelectionPlaylist ? (
            <button
              type="button"
              onClick={() => {
                setCreatingSelectionPlaylist(true);
                setShowAddPlaylistSubmenu(false);
              }}
              className="w-full px-3 py-2 text-left flex items-center gap-2.5 hover:bg-white/[0.06] transition-colors"
            >
              <ListMusic className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
              <span>Create playlist</span>
            </button>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (onCreatePlaylistFromTracks) {
                  onCreatePlaylistFromTracks(selectionPlaylistName.trim(), selectedTracks);
                } else {
                  const created = onCreatePlaylistTab(selectionPlaylistName.trim());
                  for (const t of selectedTracks) {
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
                  Create ({selectedTracks.length})
                </button>
              </div>
            </form>
          )}
        </div>
      )}
      </div>

      {/* Panel 3: Right-Side Ad / Online Users Rail (collapses to Title Area when video plays; disappears at full-size video) */}
      {showRightRail && (
        <aside
          aria-label={showUsersInAdSpace ? 'Online users' : 'Ad placement'}
          className={`hidden lg:flex w-44 xl:w-60 shrink-0 bg-[#0C0E13] flex-col overflow-hidden ${
            isSplitLayout
              ? 'rounded-xl border border-white/[0.08]'
              : 'border-l border-white/[0.07]'
          }`}
        >
          {showUsersInAdSpace ? (
            <>
              <div className="px-3.5 py-2.5 border-b border-white/[0.07] flex items-center justify-between gap-2 shrink-0 bg-[#0F1219]">
                <span className="inline-flex items-center gap-1.5 text-xs font-display font-semibold text-[#F3F4F6]">
                  <Users className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Online Users</span>
                </span>
                <span className="font-mono text-[11px] tabular-nums text-emerald-400">
                  {onlineRoster.length}
                </span>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1">
                {onlineRoster.map((person) => {
                  const dot =
                    person.status === 'busy'
                      ? 'bg-amber-400'
                      : person.status === 'bot'
                        ? 'bg-cyan-400'
                        : 'bg-emerald-400';
                  const statusLabel =
                    person.status === 'busy'
                      ? 'Busy'
                      : person.status === 'bot'
                        ? 'AI Bot'
                        : 'Here';
                  const handle = normalizeFazeHandle(person.fazeHandle || person.displayName);
                  return (
                    <button
                      key={person.uid}
                      type="button"
                      onClick={() => onOpenProxyRoom?.(person)}
                      className="w-full flex items-start gap-2.5 px-2.5 py-2 rounded-lg bg-[#11141C] border border-white/[0.06] hover:border-[#E08E45]/50 hover:bg-[#161A24] text-left transition-colors"
                      title={`Open ${person.displayName}'s Proxy Room`}
                    >
                      <div className="relative shrink-0 mt-0.5">
                        {person.photoUrl ? (
                          <img
                            src={person.photoUrl}
                            alt={person.displayName}
                            referrerPolicy="no-referrer"
                            className="w-7 h-7 rounded-full object-cover"
                          />
                        ) : (
                          <span
                            className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold text-[#0B0C0E]"
                            style={{ backgroundColor: person.avatarColor || '#E08E45' }}
                          >
                            {person.displayName.slice(0, 1).toUpperCase()}
                          </span>
                        )}
                        <span
                          className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-[#11141C] ${dot}`}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-medium text-[#F3F4F6] truncate">
                            {person.uid === myUid ? `${person.displayName} (You)` : person.displayName}
                          </span>
                          <span className="text-[10px] font-mono text-[#6B7280] shrink-0">
                            {statusLabel}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-[#6B7280] truncate">
                          @{handle}
                        </div>
                        {person.nowPlayingTitle && (
                          <div className="text-[11px] text-[#9CA3AF] truncate mt-0.5">
                            {person.nowPlayingTitle}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="flex-1 p-4 flex flex-col">
              <div
                className={`flex-1 rounded-xl border flex flex-col items-center justify-center text-center px-4 py-6 gap-2.5 ${
                  adPlaying
                    ? 'border-[#E08E45]/50 bg-[#1B140C]'
                    : 'border-dashed border-white/[0.14] bg-[#10131A]/70'
                }`}
              >
                <span
                  className={`text-sm font-display font-medium tracking-wide ${
                    adPlaying ? 'text-[#F5CFA0]' : 'text-[#9CA3AF]'
                  }`}
                >
                  {adPlaying ? 'Ad Playing' : 'Your Ad Here'}
                </span>
                <p className="text-[11px] text-[#6B7280] leading-relaxed max-w-[180px]">
                  {adPlaying
                    ? 'Sponsored spot active — online users return when the ad finishes.'
                    : !isUserOnline
                      ? 'Sign in to go online — active peers appear in this space when no ad is playing.'
                      : 'No other users online right now — online peers will appear here automatically.'}
                </p>
                {!isUserOnline && onSignInRequest && (
                  <button
                    type="button"
                    onClick={onSignInRequest}
                    className="mt-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#181C26] border border-white/10 text-[#E08E45] hover:border-[#E08E45]/50 transition-colors"
                  >
                    Sign In
                  </button>
                )}
              </div>
            </div>
          )}
        </aside>
      )}
    </div>
  );
}
