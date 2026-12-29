import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  AudioWaveform,
  Bell,
  BellRing,
  Check,
  CheckCircle2,
  Columns2,
  Disc3,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FilePlus,
  FileText,
  FolderOpen,
  FolderPlus,
  GripHorizontal,
  GripVertical,
  Headphones,
  Heart,
  Image as ImageIcon,
  Laptop,
  Layers,
  LayoutGrid,
  LayoutPanelLeft,
  Library,
  List,
  ListMusic,
  ListPlus,
  LogIn,
  Maximize2,
  Monitor,
  MoreHorizontal,
  MousePointerClick,
  Pause,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Repeat,
  Repeat1,
  Rows3,
  Send,
  Settings,
  ShieldCheck,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Smartphone,
  Sparkles,
  StickyNote,
  Tablet,
  Trash2,
  Tv2,
  Upload,
  User as UserIcon,
  UserCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { WebAudioEngine } from './audio/engine';
import {
  formatAllowedTypesLabel,
  LiveSonicSampler,
  loadLibraryRandomizerPrefs,
  matchSpokenGenreToSonicType,
  saveLibraryRandomizerPrefs,
  SONIC_TYPE_OPTIONS,
  SonicTrackType,
  SpecificSonicTrackType,
  subscribeLibraryRandomizerPrefs,
  toggleAllowedSonicType,
  trackMatchesAllowedType,
} from './audio/sonicClassifier';
import { AudioStateSnapshot, DEFAULT_EQ_GAINS, EQ_PRESETS, EqPresetName } from './audio/types';
import { YouTubeDeckSnapshot } from './audio/youtubeDeck';
import { AuthModal } from './components/AuthModal';
import { ChameleonMinimalOverlay } from './components/ChameleonMinimalOverlay';
import { DesktopRepoView } from './components/DesktopRepoView';
import { DossierAndRoadmapView } from './components/DossierAndRoadmapView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExtendedMixPopover } from './components/ExtendedMixPopover';
import { LocalSessionMessage } from './components/JamKratesWorkspace';
import { JamsAndSocialView } from './components/JamsAndSocialView';
import { getTrackOriginLabel, LibraryView, UiSizeMode } from './components/LibraryView';
import { ListeningPleasurePopup } from './components/ListeningPleasurePopup';
import { LocateFileModal } from './components/LocateFileModal';
import { MediaViewerDock } from './components/MediaViewerDock';
import { NoteEditorModal, NoteEditorTarget } from './components/NoteEditorModal';
import { ActiveTransferState, NotificationsDrawer } from './components/NotificationsDrawer';
import { RightStudioRail } from './components/RightStudioRail';
import { translateUi } from './i18n/translations';
import { SendToFazeModal } from './components/SendToFazeModal';
import { SettingsModal } from './components/SettingsModal';
import { SonicGenreChooser } from './components/SonicGenreChooser';
import { SourcesAndImporterView } from './components/SourcesAndImporterView';
import { ToolbarFazeAdvancer } from './components/ToolbarFazeAdvancer';
import { CalibrationAndMuseModal, CalibrationStudioTab } from './components/CalibrationAndMuseModal';
import { TopLeftMiniVisuals, VisualMixRoomCommand } from './components/TopLeftMiniVisuals';
import { TrackRecoveryDrawer } from './components/TrackRecoveryDrawer';
import { TrayHoverWidget } from './components/TrayHoverWidget';
import { VisualizerStage } from './components/VisualizerStage';
import {
  isInsideViewportPreview,
  ViewportFormatId,
  ViewportFormatShowcase,
} from './components/ViewportFormatShowcase';
import { WindowEdgeSnapper } from './components/WindowEdgeSnapper';
import { GlassEdgeAccessRails } from './components/GlassEdgeAccessRails';
import { BottomPartiHoverTab } from './components/BottomPartiHoverTab';
import { BottomLeftFadeButton } from './components/BottomLeftFadeButton';
import { VoiceCommandButton, VoiceCommandHud } from './components/VoiceCommandControl';
import {
  useVoiceCommandListener,
  type VoiceCommandAction,
} from './voice/voiceCommands';
import {
  findBestVoiceAlbumMatch,
  findBestVoicePlaylistMatch,
  findBestVoiceTitleTrackMatch,
  findBestVoiceTrackMatches,
} from './voice/voiceMatch';
import {
  checkPartiAvatarLimit,
  loadSingleMuseConfig,
  loadUserAvatarConfig,
  MuseReactionResult,
  PARTI_MAX_AVATARS,
  saveSingleMuseConfig,
  saveUserAvatarConfig,
  SingleMuseConfig,
  UserAvatarConfig,
  validateAvatarModelFile,
} from './muse/museEngine';
import {
  AvatarModelSlot,
  bindUploadedAvatarModelToSlot,
  deleteUploadedAvatarModel,
  listUploadedAvatarModels,
  loadActiveSlotAvatarModel,
  loadUploadedAvatarModel,
  saveUploadedAvatarModel,
  UploadedAvatarModelMeta,
} from './storage/avatarModelVault';
import { loadCachedMookSnapshot, MookSyncSnapshot } from './muse/mookDriveSync';
import {
  CachedDriveBrandLogo,
  clearCachedDriveBrandLogo,
  loadCachedDriveBrandLogo,
  syncCloudPlayLogoFromDrive,
} from './social/driveBrandLogo';
import { CloudPlayLogo } from './components/CloudPlayLogo';
import {
  EyeballSafeguardMode,
  STREAM_DETECTION_META,
  StreamDetectionLevel,
  WindowStreamInvite,
  WindowStreamStudio,
} from './components/WindowStreamStudio';
import { YouTubeDock } from './components/YouTubeDock';
import {
  getFileManagerInfo,
  revealLocalPathInFileManager,
  snapNativeWindowEdge,
  WindowSnapEdge,
} from './utils/tauriWindow';
import { parseAndMatchPlaylist } from './importer/playlistParser';
import { CloudPlayer, PlayerNotice } from './player';
import { PlayMode, RepeatMode } from './queue/queue';
import { inspectTrackNameSuspect } from './recovery/trackRecoveryEngine';
import { CLOUDPLAY_REPO_FILES, downloadCloudPlayRepoZip } from './repo/tauriRepoBundle';
import {
  createLocalFazeAccount,
  hasConfirmedCodename,
  isOwnerEmail,
  loadActiveAccountId,
  loadSavedAccounts,
  markCodenameConfirmed,
  removeSavedAccount,
  saveActiveAccountId,
  StoredAccountProfile,
  updateAccountCodename,
  upsertGoogleAccount,
} from './social/accountVault';
import {
  auth,
  describeFirebaseAuthError,
  FirebaseAuthDiagnostic,
  isTauriDesktopHost,
  resetPasswordWithEmail,
  resolveGoogleRedirectSignIn,
  signInWithEmail,
  signInWithGoogle,
  signInWithGoogleRedirect,
  signOutUser,
  signUpWithEmail,
} from './social/firebase';
import {
  acceptReceiverLiveStream,
  LiveStreamController,
  playNotificationChime,
  sendDesktopAlert,
  startSenderLiveStream,
} from './social/p2pStream';
import {
  ListeningPleasurePick,
  loadTasteProfile,
  MusicalTasteProfile,
  pickTrackForListeningPleasure,
  saveTasteProfile,
  subjectiveRandomizeTracks,
} from './social/tasteProfile';
import {
  ActiveDraggedTracks,
  attachTrackDragGhost,
  clearActiveDraggedTrack,
  DraggedTrackPayload,
  getActiveDraggedTrack,
  isTrackDragEvent,
  parseDraggedTrack,
  PlaylistVibeNote,
  requestPlaylistVibeNote,
  requestSimilarTracksFromAi,
  serializeDraggedTrack,
  setActiveDraggedTrack,
  setActiveDraggedTracks,
  subscribeDraggedTrack,
  TRACK_DRAG_MIME,
} from './social/playlistAi';
import {
  getLocalDateKey,
  loadSavedJamSessions,
  recordSoloOpenDay,
  upsertSavedJamSession,
} from './social/sessionsStore';
import {
  deleteFazeShare,
  ensurePublicProfile,
  heartbeatPresence,
  loadLocalFazeShares,
  loadLocalFurniture,
  loadLocalSocialSettings,
  postJamMessage,
  publishVinePlaylist,
  recordJamParticipant,
  saveLocalFurniture,
  saveLocalSocialSettings,
  sendFazeShare,
  subscribeFazeShares,
  subscribeJamMessages,
  subscribeJamQueue,
  subscribePublicJams,
  subscribePublicProfiles,
  subscribeVinePlaylists,
  syncUserSettingsToCloud,
  unpublishVinePlaylist,
  updateFazeShare,
  updateJamActiveTrack,
  updatePublicProfile,
} from './social/socialService';
import {
  AvatarStyle,
  ChameleonLayer,
  encodeFurnitureItem,
  FazeShareDoc,
  FazeShareTarget,
  getProfileShareLimit,
  isProfileOnline,
  JamMessageDoc,
  JamQueueItemDoc,
  JamRoomDoc,
  JamSessionParticipant,
  JamSessionTrackEntry,
  LocalJamSessionRecord,
  normalizeFazeHandle,
  PresenceStatus,
  PublicProfileDoc,
  RoomFurnitureItem,
  SocialUserSettings,
  VinePlaylistDoc,
} from './social/types';
import {
  AudiusProvider,
  createDesktopCloudStubs,
  DesktopProxyServiceStub,
  InternetArchiveProvider,
  InternetRadioProvider,
  JellyfinProvider,
  LocalFileLocationInfo,
  LocalFileProvider,
  PodcastRssProvider,
  ReadOnlyDirectoryHandle,
  ReadOnlyFileHandle,
  StudioDeckProvider,
  SubsonicProvider,
  YouTubeProvider,
} from './sources/providers';
import { getSourceVisualMeta, getTrackSourceBadge } from './sources/sourceBadges';
import { isQueueMusicTrack, isTrackVideo } from './sources/genres';
import { computeMatchKey, deduplicateTracks } from './sources/match';
import { searchTracksSmart } from './sources/search';
import { Track } from './sources/types';
import {
  FAVORITES_ID,
  HistoryEntry,
  LibraryNoteEntry,
  loadSettings,
  LocalJsonlHistoryStore,
  makeTrackNoteKey,
  NativeLikeSyncRecord,
  NativeLikeSyncStore,
  NotesStore,
  PlaylistStore,
  PlaylistVisibility,
  SavedPlaylist,
  saveSettings,
} from './storage/stores';
import { applyStudioThemeToDom } from './themes/styleAtlasThemes';
import {
  applyNativeChameleonWindow,
  closeNativeAppWindow,
  GlassInteractiveRect,
  isRunningInTauri,
  startNativeWindowDrag,
  syncNativeGlassInteractiveRects,
  syncNativeTaskbarTransport,
} from './utils/tauriWindow';
import { updateProxyRoomSceneState } from './visualizers/pluginsSocial3d';
import { VisualizerQuality } from './visualizers/types';

type AppTab = 'library' | 'visualizer' | 'sources' | 'jams' | 'images' | 'dossier' | 'repo';

const IS_TAURI_DESKTOP =
  typeof window !== 'undefined' &&
  ('__TAURI_INTERNALS__' in window || CLOUDPLAY_REPO_FILES.length <= 1);

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

const MODE_LABELS: Record<PlayMode, string> = {
  playlist: 'In Order',
  random: 'Shuffle All',
  sources: 'Subjective Mix',
};

const MODE_HINTS: Record<PlayMode, string> = {
  playlist: 'In Order: plays your Queue top-to-bottom (or any clicked column sort sequentially).',
  random: 'Shuffle All: shuffles across all connected sources, skipping duplicates.',
  sources: 'Subjective Mix: reorganizes your active songs to fit your listening taste.',
};

export default function App() {
  // Singleton audio engine, stores, and player orchestrator
  const coreRef = useRef<{
    engine: WebAudioEngine;
    localProvider: LocalFileProvider;
    youtubeProvider: YouTubeProvider;
    history: LocalJsonlHistoryStore;
    playlists: PlaylistStore;
    nativeLikes: NativeLikeSyncStore;
    notes: NotesStore;
    player: CloudPlayer;
  } | null>(null);

  if (!coreRef.current) {
    const engine = new WebAudioEngine();
    const history = new LocalJsonlHistoryStore();
    const playlists = new PlaylistStore();
    const nativeLikes = new NativeLikeSyncStore();
    const notes = new NotesStore();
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
    const isCalibratedV2 = saved.eqCalibrationVersion === 2;
    if (typeof saved.volume === 'number') {
      // Gently normalize legacy uncalibrated 80%+ default volume down to practical studio listening level
      const initialVol = !isCalibratedV2 && Math.abs(saved.volume - 0.8) < 0.01 ? 0.68 : saved.volume;
      player.setVolume(initialVol);
    }
    const isQueueFadeV2 = saved.queueFadeVersion === 2;
    const initialFadeEnabled =
      typeof saved.crossfadeEnabled === 'boolean' ? saved.crossfadeEnabled : true;
    const initialFadeSeconds =
      typeof saved.crossfadeSeconds === 'number'
        ? !isQueueFadeV2 && saved.crossfadeSeconds === 6
          ? 0.5
          : saved.crossfadeSeconds
        : 0.5;
    player.setCrossfadeEnabled(initialFadeEnabled);
    player.setCrossfadeSeconds(initialFadeSeconds);
    if (!isQueueFadeV2) {
      saveSettings({
        crossfadeEnabled: initialFadeEnabled,
        crossfadeSeconds: initialFadeSeconds,
        queueFadeVersion: 2,
      });
    }
    if (isCalibratedV2 && Array.isArray(saved.eqGains) && saved.eqGains.length === 10) {
      engine.setEqGains(saved.eqGains);
    } else {
      const balanced = [...DEFAULT_EQ_GAINS];
      engine.setEqGains(balanced);
      saveSettings({
        eqGains: balanced,
        eqCalibrationVersion: 2,
      });
    }
    if (saved.playMode) {
      player.setMode(saved.playMode);
    }
    if (saved.repeatMode) {
      player.setRepeatMode(saved.repeatMode);
    }
    if (typeof saved.loopCount === 'number') {
      player.setLoopCount(saved.loopCount);
    }

    // Restore persisted queue state (survives reloads & crashes) AFTER settings & providers register
    const restoredQueueInfo = player.restoreSavedQueue();

    coreRef.current = {
      engine,
      localProvider,
      youtubeProvider,
      history,
      playlists,
      nativeLikes,
      notes,
      player,
    };
    void restoredQueueInfo;
  }

  const { engine, localProvider, youtubeProvider, history, playlists, nativeLikes, notes, player } =
    coreRef.current;

  const savedInit = useMemo(() => loadSettings(), []);
  const [fazerClosed, setFazerClosed] = useState(false);
  const [libraryViewLayout, setLibraryViewLayout] = useState<'classic' | 'split'>(() => {
    try {
      return localStorage.getItem('fazer_library_layout_v1') === 'split' ? 'split' : 'classic';
    } catch {
      return 'classic';
    }
  });
  const [minimalStageOwnsVideo, setMinimalStageOwnsVideo] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [mobilePlayerExpanded, setMobilePlayerExpanded] = useState(false);
  const [windowStreamPickerOpen, setWindowStreamPickerOpen] = useState(false);
  const [windowStreamStatus, setWindowStreamStatus] = useState<{
    active: boolean;
    recording: boolean;
    activeWindowTitle: string;
    detectionLevel: StreamDetectionLevel;
    videoActive?: boolean;
    fullSize?: boolean;
  }>({
    active: false,
    recording: false,
    activeWindowTitle: '',
    detectionLevel: 'standard',
    videoActive: false,
    fullSize: false,
  });
  const [mediaVideoDisplay, setMediaVideoDisplay] = useState<{
    active: boolean;
    fullSize: boolean;
  }>({ active: false, fullSize: false });
  const [ytVideoDisplay, setYtVideoDisplay] = useState<{
    active: boolean;
    fullSize: boolean;
  }>({ active: false, fullSize: false });
  const [videoLoopSnap, setVideoLoopSnap] = useState<{
    repeatMode: RepeatMode;
    loopCount: number;
    endAction: 'stop' | 'next' | 'random';
  }>(() => ({
    repeatMode: player.getVideoRepeatMode(),
    loopCount: player.getVideoLoopCount(),
    endAction: player.getVideoEndAction(),
  }));
  const [uiSizeMode, setUiSizeMode] = useState<UiSizeMode>(() => {
    const saved = loadSettings().uiSizeMode;
    return saved === 'compact' || saved === 'standard' || saved === 'large' ? saved : 'standard';
  });
  const [snapEdge, setSnapEdge] = useState<WindowSnapEdge>('none');
  const [miniVisualsFullscreen, setMiniVisualsFullscreen] = useState(false);
  const [nativeFullscreen, setNativeFullscreen] = useState(false);
  const [tasteProfile, setTasteProfile] = useState<MusicalTasteProfile>(() => loadTasteProfile());
  const [listeningPopup, setListeningPopup] = useState<ListeningPleasurePick | null>(null);
  const [bgVideoExpanded, setBgVideoExpanded] = useState(false);
  const ytInlineSlotRef = useRef<HTMLDivElement | null>(null);
  const listeningAutoStartedRef = useRef(false);
  const listeningExcludedRef = useRef<Set<string>>(new Set());
  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1280 : true
  );
  const inViewportPreviewFrame = useMemo(() => isInsideViewportPreview(), []);
  const [viewportPreviewMode, setViewportPreviewMode] = useState<ViewportFormatId>('auto');
  const [viewportMenuOpen, setViewportMenuOpen] = useState(false);

  const handleSelectViewportFormat = useCallback(
    (nextFormat: ViewportFormatId) => {
      setViewportMenuOpen(false);
      if (nextFormat !== 'auto') {
        engine.pause();
        player.youtube.pause();
      }
      setViewportPreviewMode(nextFormat);
    },
    [engine, player]
  );

  useEffect(() => {
    const onResize = () => setIsDesktopViewport(window.innerWidth >= 1280);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const handleCycleUiSizeMode = () => {
    setUiSizeMode((prev) => {
      const next: UiSizeMode =
        prev === 'compact' ? 'standard' : prev === 'standard' ? 'large' : 'compact';
      saveSettings({ uiSizeMode: next });
      return next;
    });
  };

  useEffect(() => {
    const onFsChange = () => {
      setNativeFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const [glassFullscreenPullToken, setGlassFullscreenPullToken] = useState(0);
  const glassEnteredBrowserFullscreenRef = useRef(false);

  const [activeStreamInvite, setActiveStreamInvite] = useState<WindowStreamInvite | null>(null);
  const [windowStreamJoinSignal, setWindowStreamJoinSignal] = useState<{
    nonce: number;
    safeguardMode: EyeballSafeguardMode;
    invite?: WindowStreamInvite | null;
  } | null>(null);
  const seenStreamMsgIdsRef = useRef<Set<string>>(new Set());
  const recordedTrackByNameRef = useRef<Map<string, Track>>(new Map());
  const [activeTab, setActiveTab] = useState<AppTab>('library');
  const [audioSnap, setAudioSnap] = useState<AudioStateSnapshot>(() => engine.getSnapshot());
  const [ytSnap, setYtSnap] = useState<YouTubeDeckSnapshot>(() => player.youtube.getSnapshot());
  const [timePos, setTimePos] = useState(() => player.getPendingResumeTime());
  const [scrubValue, setScrubValue] = useState<number | null>(null);
  const scrubValueRef = useRef<number | null>(null);
  const [catalog, setCatalog] = useState<Track[]>([]);
  const [queueSnap, setQueueSnap] = useState(() => player.getQueueSnapshot());
  const [savedPlaylists, setSavedPlaylists] = useState<SavedPlaylist[]>(() => playlists.list());
  const [nativeLikeSyncMap, setNativeLikeSyncMap] = useState<Record<string, NativeLikeSyncRecord>>(() =>
    nativeLikes.getAll()
  );
  const [notesMap, setNotesMap] = useState<Record<string, LibraryNoteEntry>>(() => notes.getAll());
  const [noteEditorTarget, setNoteEditorTarget] = useState<NoteEditorTarget | null>(null);
  const [selectedArtist, setSelectedArtist] = useState<string | null>(null);
  const [selectedAlbum, setSelectedAlbum] = useState<string | null>(null);
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [viewingHistory, setViewingHistory] = useState(false);
  const [sourceFilterId, setSourceFilterId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Track[] | null>(null);
  const [searching, setSearching] = useState(false);

  const [visualizerId, setVisualizerId] = useState<string>(
    () => savedInit.visualizerId || (isTauriDesktopHost() ? '2d-spectrum' : '3d-proxy-room')
  );
  const [visualizerQuality, setVisualizerQuality] = useState<VisualizerQuality>(
    () => savedInit.visualizerQuality || (isTauriDesktopHost() ? 'low' : 'med')
  );

  // Social, Firebase, Proxy Room, Audition, and Chameleon Transparency state
  const [socialSettings, setSocialSettings] = useState<SocialUserSettings>(() =>
    loadLocalSocialSettings()
  );
  const videoAdMode: 'none' | 'playing' | 'full' =
    mediaVideoDisplay.fullSize ||
    ytVideoDisplay.fullSize ||
    Boolean(windowStreamStatus.fullSize) ||
    (nativeFullscreen && !socialSettings.chameleonEnabled)
      ? 'full'
      : mediaVideoDisplay.active ||
          ytVideoDisplay.active ||
          Boolean(windowStreamStatus.videoActive)
        ? 'playing'
        : 'none';
  const [videoDetached, setVideoDetached] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [trackRecoveryOpen, setTrackRecoveryOpen] = useState(false);
  const [calibrationStudioOpen, setCalibrationStudioOpen] = useState(false);
  const [calibrationStudioTab, setCalibrationStudioTab] = useState<CalibrationStudioTab>('customizer');
  const [userAvatar, setUserAvatar] = useState<UserAvatarConfig>(() => loadUserAvatarConfig());
  const [userModelUrl, setUserModelUrl] = useState<string | null>(null);
  const [singleMuse, setSingleMuse] = useState<SingleMuseConfig>(() => loadSingleMuseConfig());
  const [museModelUrl, setMuseModelUrl] = useState<string | null>(null);
  const [guestModelUrl, setGuestModelUrl] = useState<string | null>(null);
  const [guestModelMeta, setGuestModelMeta] = useState<{ id: string | null; name: string | null }>({
    id: null,
    name: null,
  });
  const [uploadedAvatarModels, setUploadedAvatarModels] = useState<UploadedAvatarModelMeta[]>([]);
  const uploadedAvatarCountRef = useRef(0);
  uploadedAvatarCountRef.current = uploadedAvatarModels.length;
  const [museLastReaction, setMuseLastReaction] = useState<MuseReactionResult | null>(null);
  const [mookSnapshot, setMookSnapshot] = useState<MookSyncSnapshot | null>(() =>
    loadCachedMookSnapshot()
  );
  const [driveBrandLogo, setDriveBrandLogo] = useState<CachedDriveBrandLogo | null>(() =>
    loadCachedDriveBrandLogo()
  );
  const [driveBrandLogoSyncing, setDriveBrandLogoSyncing] = useState(false);
  const [visualMixRoomCmd, setVisualMixRoomCmd] = useState<VisualMixRoomCommand | null>(null);

  const handleUpdateUserAvatar = useCallback((next: UserAvatarConfig) => {
    setUserAvatar(next);
    saveUserAvatarConfig(next);
  }, []);

  const handleUpdateSingleMuse = useCallback((next: SingleMuseConfig) => {
    setSingleMuse(next);
    saveSingleMuseConfig(next);
  }, []);

  // Rehydrate persisted uploaded avatars/objects from IndexedDB on startup so they survive restarts
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [modelsList, activeUser, activeMuse, activeGuest] = await Promise.all([
        listUploadedAvatarModels(),
        loadActiveSlotAvatarModel('user'),
        loadActiveSlotAvatarModel('muse'),
        loadActiveSlotAvatarModel('guest'),
      ]);
      if (cancelled) {
        if (activeUser?.url) URL.revokeObjectURL(activeUser.url);
        if (activeMuse?.url) URL.revokeObjectURL(activeMuse.url);
        if (activeGuest?.url) URL.revokeObjectURL(activeGuest.url);
        return;
      }
      setUploadedAvatarModels(modelsList);
      if (activeGuest) {
        setGuestModelUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return activeGuest.url;
        });
        setGuestModelMeta({ id: activeGuest.meta.id, name: activeGuest.meta.name });
      }

      if (activeUser) {
        setUserModelUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return activeUser.url;
        });
        setUserAvatar((prev) => {
          const next: UserAvatarConfig = {
            ...prev,
            appearance: {
              ...prev.appearance,
              customModelName: activeUser.meta.name,
              customModelId: activeUser.meta.id,
            },
          };
          saveUserAvatarConfig(next);
          return next;
        });
      } else {
        // Clear any stale filename if the IndexedDB blob is gone
        setUserAvatar((prev) => {
          if (!prev.appearance.customModelName && !prev.appearance.customModelId) return prev;
          const next: UserAvatarConfig = {
            ...prev,
            appearance: { ...prev.appearance, customModelName: null, customModelId: null },
          };
          saveUserAvatarConfig(next);
          return next;
        });
      }

      if (activeMuse) {
        setMuseModelUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return activeMuse.url;
        });
        setSingleMuse((prev) => {
          const next: SingleMuseConfig = {
            ...prev,
            appearance: {
              ...prev.appearance,
              customModelName: activeMuse.meta.name,
              customModelId: activeMuse.meta.id,
            },
          };
          saveSingleMuseConfig(next);
          return next;
        });
      } else {
        setSingleMuse((prev) => {
          if (!prev.appearance.customModelName && !prev.appearance.customModelId) return prev;
          const next: SingleMuseConfig = {
            ...prev,
            appearance: { ...prev.appearance, customModelName: null, customModelId: null },
          };
          saveSingleMuseConfig(next);
          return next;
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleImportUserModel = useCallback((file: File | null) => {
    if (!file) {
      setUserModelUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      void bindUploadedAvatarModelToSlot('user', null);
      setUserAvatar((prev) => {
        const next: UserAvatarConfig = {
          ...prev,
          appearance: { ...prev.appearance, customModelName: null, customModelId: null },
        };
        saveUserAvatarConfig(next);
        return next;
      });
      return;
    }

    const validation = validateAvatarModelFile(file);
    if (!validation.ok) {
      showNotice(validation.error || 'Avatar file failed format/size check.', 'error');
      return;
    }
    const limitCheck = checkPartiAvatarLimit(uploadedAvatarCountRef.current);
    if (!limitCheck.ok) {
      showNotice(limitCheck.error || `Parti avatar limit reached (${PARTI_MAX_AVATARS} max).`, 'warning');
      return;
    }

    setUserModelUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
    setUserAvatar((prev) => {
      const next: UserAvatarConfig = {
        ...prev,
        appearance: { ...prev.appearance, customModelName: file.name },
      };
      saveUserAvatarConfig(next);
      return next;
    });

    void saveUploadedAvatarModel(file, 'user')
      .then((meta) => {
        setUploadedAvatarModels((prev) => [meta, ...prev.filter((m) => m.id !== meta.id)]);
        setUserAvatar((prev) => {
          const next: UserAvatarConfig = {
            ...prev,
            appearance: { ...prev.appearance, customModelName: meta.name, customModelId: meta.id },
          };
          saveUserAvatarConfig(next);
          return next;
        });
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : '';
        if (msg) showNotice(msg, 'warning');
      });
  }, []);

  const handleImportMuseModel = useCallback((file: File | null) => {
    if (!file) {
      setMuseModelUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      void bindUploadedAvatarModelToSlot('muse', null);
      setSingleMuse((prev) => {
        const next: SingleMuseConfig = {
          ...prev,
          appearance: { ...prev.appearance, customModelName: null, customModelId: null },
        };
        saveSingleMuseConfig(next);
        return next;
      });
      return;
    }

    const validation = validateAvatarModelFile(file);
    if (!validation.ok) {
      showNotice(validation.error || 'Avatar file failed format/size check.', 'error');
      return;
    }
    const limitCheck = checkPartiAvatarLimit(uploadedAvatarCountRef.current);
    if (!limitCheck.ok) {
      showNotice(limitCheck.error || `Parti avatar limit reached (${PARTI_MAX_AVATARS} max).`, 'warning');
      return;
    }

    setMuseModelUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
    setSingleMuse((prev) => {
      const next: SingleMuseConfig = {
        ...prev,
        appearance: { ...prev.appearance, customModelName: file.name },
      };
      saveSingleMuseConfig(next);
      return next;
    });

    void saveUploadedAvatarModel(file, 'muse')
      .then((meta) => {
        setUploadedAvatarModels((prev) => [meta, ...prev.filter((m) => m.id !== meta.id)]);
        setSingleMuse((prev) => {
          const next: SingleMuseConfig = {
            ...prev,
            appearance: { ...prev.appearance, customModelName: meta.name, customModelId: meta.id },
          };
          saveSingleMuseConfig(next);
          return next;
        });
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : '';
        if (msg) showNotice(msg, 'warning');
      });
  }, []);

  const handleImportGuestModel = useCallback((file: File | null) => {
    if (!file) {
      setGuestModelUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setGuestModelMeta({ id: null, name: null });
      void bindUploadedAvatarModelToSlot('guest', null);
      return;
    }

    const validation = validateAvatarModelFile(file);
    if (!validation.ok) {
      showNotice(validation.error || 'Avatar file failed format/size check.', 'error');
      return;
    }
    const limitCheck = checkPartiAvatarLimit(uploadedAvatarCountRef.current);
    if (!limitCheck.ok) {
      showNotice(limitCheck.error || `Parti avatar limit reached (${PARTI_MAX_AVATARS} max).`, 'warning');
      return;
    }

    setGuestModelUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
    setGuestModelMeta({ id: null, name: file.name });

    void saveUploadedAvatarModel(file, 'guest')
      .then((meta) => {
        setUploadedAvatarModels((prev) => [meta, ...prev.filter((m) => m.id !== meta.id)]);
        setGuestModelMeta({ id: meta.id, name: meta.name });
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : '';
        if (msg) showNotice(msg, 'warning');
      });
  }, []);

  const handleSelectUploadedAvatarModel = useCallback(
    async (slot: AvatarModelSlot, modelId: string) => {
      const loaded = await loadUploadedAvatarModel(modelId);
      if (!loaded) return;
      await bindUploadedAvatarModelToSlot(slot, loaded.meta.id);
      if (slot === 'user') {
        setUserModelUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return loaded.url;
        });
        setUserAvatar((prev) => {
          const next: UserAvatarConfig = {
            ...prev,
            appearance: {
              ...prev.appearance,
              customModelName: loaded.meta.name,
              customModelId: loaded.meta.id,
            },
          };
          saveUserAvatarConfig(next);
          return next;
        });
      } else if (slot === 'muse') {
        setMuseModelUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return loaded.url;
        });
        setSingleMuse((prev) => {
          const next: SingleMuseConfig = {
            ...prev,
            appearance: {
              ...prev.appearance,
              customModelName: loaded.meta.name,
              customModelId: loaded.meta.id,
            },
          };
          saveSingleMuseConfig(next);
          return next;
        });
      } else {
        setGuestModelUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return loaded.url;
        });
        setGuestModelMeta({ id: loaded.meta.id, name: loaded.meta.name });
      }
    },
    []
  );

  const handleDeleteUploadedAvatarModel = useCallback(async (modelId: string) => {
    const { clearedSlots } = await deleteUploadedAvatarModel(modelId);
    setUploadedAvatarModels((prev) => prev.filter((m) => m.id !== modelId));

    setUserAvatar((prev) => {
      if (prev.appearance.customModelId !== modelId && !clearedSlots.includes('user')) return prev;
      setUserModelUrl((cur) => {
        if (cur) URL.revokeObjectURL(cur);
        return null;
      });
      const next: UserAvatarConfig = {
        ...prev,
        appearance: { ...prev.appearance, customModelName: null, customModelId: null },
      };
      saveUserAvatarConfig(next);
      return next;
    });

    setSingleMuse((prev) => {
      if (prev.appearance.customModelId !== modelId && !clearedSlots.includes('muse')) return prev;
      setMuseModelUrl((cur) => {
        if (cur) URL.revokeObjectURL(cur);
        return null;
      });
      const next: SingleMuseConfig = {
        ...prev,
        appearance: { ...prev.appearance, customModelName: null, customModelId: null },
      };
      saveSingleMuseConfig(next);
      return next;
    });

    setGuestModelMeta((prev) => {
      if (prev.id !== modelId && !clearedSlots.includes('guest')) return prev;
      setGuestModelUrl((cur) => {
        if (cur) URL.revokeObjectURL(cur);
        return null;
      });
      return { id: null, name: null };
    });
  }, []);

  useEffect(() => {
    return () => {
      if (userModelUrl) URL.revokeObjectURL(userModelUrl);
    };
  }, [userModelUrl]);

  useEffect(() => {
    return () => {
      if (museModelUrl) URL.revokeObjectURL(museModelUrl);
    };
  }, [museModelUrl]);

  useEffect(() => {
    return () => {
      if (guestModelUrl) URL.revokeObjectURL(guestModelUrl);
    };
  }, [guestModelUrl]);

  const handleOpenCalibrationStudio = useCallback((tab: CalibrationStudioTab = 'customizer') => {
    setCalibrationStudioTab(tab);
    setCalibrationStudioOpen(true);
  }, []);

  const suspectTrackCount = useMemo(
    () => catalog.filter((t) => inspectTrackNameSuspect(t).isSuspect).length,
    [catalog]
  );
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<FirebaseAuthDiagnostic | null>(null);
  const [needsFirstTimeCodename, setNeedsFirstTimeCodename] = useState(false);
  const [savedAccounts, setSavedAccounts] = useState<StoredAccountProfile[]>(() =>
    loadSavedAccounts()
  );
  const [activeAccountId, setActiveAccountId] = useState<string | null>(() =>
    loadActiveAccountId()
  );
  const [sidebarRandomizerPrefs, setSidebarRandomizerPrefs] = useState(() =>
    loadLibraryRandomizerPrefs()
  );

  useEffect(() => {
    return subscribeLibraryRandomizerPrefs((next) => {
      setSidebarRandomizerPrefs(next);
    });
  }, []);
  const [publicProfiles, setPublicProfiles] = useState<PublicProfileDoc[]>([]);
  const [jams, setJams] = useState<JamRoomDoc[]>([]);
  const [activeJamId, setActiveJamId] = useState<string | null>(null);
  const [jamQueue, setJamQueue] = useState<JamQueueItemDoc[]>([]);
  const [jamMessages, setJamMessages] = useState<JamMessageDoc[]>([]);
  const [localJamQueue, setLocalJamQueue] = useState<JamQueueItemDoc[]>([]);
  const [localSessionMessages, setLocalSessionMessages] = useState<LocalSessionMessage[]>([]);
  const [activePlayingAttachedMsg, setActivePlayingAttachedMsg] = useState<{
    trackId: string;
    matchKey: string;
    title: string;
    text: string;
  } | null>(null);
  const [showBlinkedMsg, setShowBlinkedMsg] = useState(false);
  const [vinePlaylists, setVinePlaylists] = useState<VinePlaylistDoc[]>([]);
  const [fazeInbox, setFazeInbox] = useState<FazeShareDoc[]>([]);
  const [fazeSent, setFazeSent] = useState<FazeShareDoc[]>(() => loadLocalFazeShares());
  const [fazeShareTargets, setFazeShareTargets] = useState<FazeShareTarget[]>([]);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const lastHeartbeatAtRef = useRef<number>(0);
  const [activeTransfers, setActiveTransfers] = useState<Record<string, ActiveTransferState>>({});
  const [streamedBlobUrls, setStreamedBlobUrls] = useState<Record<string, string>>({});
  const [liveAlertBanner, setLiveAlertBanner] = useState<{
    id: string;
    title: string;
    body: string;
    share?: FazeShareDoc;
    streamInvite?: WindowStreamInvite;
    actionKind?:
      | 'open-drawer'
      | 'stream-send'
      | 'request-stream'
      | 'open-jams'
      | 'join-window-stream';
  } | null>(null);
  const [desktopAlertPermission, setDesktopAlertPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => (typeof Notification === 'undefined' ? 'unsupported' : Notification.permission));
  const transferControllersRef = useRef<Map<string, LiveStreamController>>(new Map());
  const seenInboxIdsRef = useRef<Set<string>>(new Set());
  const seenRequestedIdsRef = useRef<Set<string>>(new Set());
  const seenOfferIdsRef = useRef<Set<string>>(new Set());
  const prevOnlinePeersRef = useRef<Set<string>>(new Set());
  const everSeenOnlinePeersRef = useRef<Set<string>>(new Set());
  const initialProfilesLoadedRef = useRef(false);
  const initialSharesLoadedRef = useRef(false);
  const [activeImage, setActiveImage] = useState<Track | null>(null);
  const [activeImageUrl, setActiveImageUrl] = useState<string | null>(null);
  const [soloOpenDays, setSoloOpenDays] = useState<string[]>(() => recordSoloOpenDay());
  const [savedJamSessions, setSavedJamSessions] = useState<LocalJamSessionRecord[]>(() =>
    loadSavedJamSessions()
  );
  const [furniture, setFurniture] = useState<RoomFurnitureItem[]>(() => loadLocalFurniture());
  const [avatarStyle, setAvatarStyle] = useState<AvatarStyle>('silhouette');
  const [avatarColor, setAvatarColor] = useState<string>('#E08E45');
  const [peekingProfile, setPeekingProfile] = useState<PublicProfileDoc | null>(null);

  // Audition snippet preview state
  const [auditionState, setAuditionState] = useState<{
    track: Track;
    endsAt: number;
    previousTrack: Track | null;
    previousTime: number;
  } | null>(null);
  const auditionTimerRef = useRef<number | null>(null);
  const matchedSongNoticeRef = useRef<string>('');

  const [historyEntries, setHistoryEntries] = useState<HistoryEntry[]>(() => [...history.list()]);
  const [historyCount, setHistoryCount] = useState(() => history.list().length);
  const [notice, setNotice] = useState<PlayerNotice | null>(null);
  const [queueFlash, setQueueFlash] = useState<{ label: string; count: number; id: number } | null>(null);
  const queueFlashTimerRef = useRef<number | null>(null);
  const queueListScrollRef = useRef<HTMLDivElement | null>(null);
  const triggerQueueFlash = useCallback((label: string, count: number) => {
    const id = Date.now();
    setQueueFlash({ label, count, id });
    if (queueListScrollRef.current) {
      queueListScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
    if (queueFlashTimerRef.current !== null) {
      window.clearTimeout(queueFlashTimerRef.current);
    }
    queueFlashTimerRef.current = window.setTimeout(() => {
      setQueueFlash((cur) => (cur?.id === id ? null : cur));
      queueFlashTimerRef.current = null;
    }, 2600);
  }, []);
  useEffect(() => {
    return () => {
      if (queueFlashTimerRef.current !== null) {
        window.clearTimeout(queueFlashTimerRef.current);
      }
    };
  }, []);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [draggingTrackTitle, setDraggingTrackTitle] = useState<string | null>(null);
  const dragOverlayTimerRef = useRef<number | null>(null);
  const [extendedMixOpen, setExtendedMixOpen] = useState(false);
  const [activeDragged, setActiveDragged] = useState<ActiveDraggedTracks | null>(null);
  const [dockHoverTarget, setDockHoverTarget] = useState<string | null>(null);
  const [recentlyUpdatedPlaylistId, setRecentlyUpdatedPlaylistId] = useState<string | null>(null);
  const playlistFlashTimerRef = useRef<number | null>(null);
  const triggerPlaylistUpdateFlash = useCallback((playlistId: string) => {
    setRecentlyUpdatedPlaylistId(playlistId);
    if (playlistFlashTimerRef.current !== null) {
      window.clearTimeout(playlistFlashTimerRef.current);
    }
    playlistFlashTimerRef.current = window.setTimeout(() => {
      setRecentlyUpdatedPlaylistId(null);
      playlistFlashTimerRef.current = null;
    }, 1800);
  }, []);
  useEffect(() => {
    return () => {
      if (playlistFlashTimerRef.current !== null) {
        window.clearTimeout(playlistFlashTimerRef.current);
      }
    };
  }, []);

  // Subscribe to global track drags so a clear Floating Playlist Drop Dock appears whenever dragging from Queue, Play Bar, or Library
  useEffect(() => {
    const unsub = subscribeDraggedTrack((payload) => {
      setActiveDragged(payload);
      if (!payload) {
        setDockHoverTarget(null);
      }
    });
    const onGlobalDragEnd = () => {
      clearActiveDraggedTrack();
      setDockHoverTarget(null);
      setDraggingTrackTitle(null);
    };
    window.addEventListener('dragend', onGlobalDragEnd);
    return () => {
      unsub();
      window.removeEventListener('dragend', onGlobalDragEnd);
    };
  }, []);

  // Active playlist bound to queue setting, AI similar-song matching, and hovering friend vibe note
  const [activeQueuePlaylistId, setActiveQueuePlaylistId] = useState<string | null>(() =>
    player.getActiveQueuePlaylistId()
  );
  const [aiMatchingTrackId, setAiMatchingTrackId] = useState<string | null>(null);
  const [queueDragOver, setQueueDragOver] = useState(false);
  const [selectedQueueIds, setSelectedQueueIds] = useState<string[]>([]);
  const [queueShowAll, setQueueShowAll] = useState(false);
  const queueSelectionAnchorRef = useRef<string | null>(null);
  const [queueMarqueeRect, setQueueMarqueeRect] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const queueMarqueeActiveRef = useRef(false);
  const queueLastMarqueeEndAtRef = useRef(0);
  const queueMarqueeStartRef = useRef<{ x: number; y: number } | null>(null);
  const queueMarqueeBaseIdsRef = useRef<Set<string>>(new Set());
  const [queueContextMenu, setQueueContextMenu] = useState<{
    x: number;
    y: number;
    primaryTrack: Track;
    tracks: Track[];
  } | null>(null);
  const [queueMenuShowPlaylists, setQueueMenuShowPlaylists] = useState(false);
  const [queueMenuCreatingList, setQueueMenuCreatingList] = useState(false);
  const [queueMenuNewListName, setQueueMenuNewListName] = useState('');
  const [vibeLoading, setVibeLoading] = useState(false);
  const [hoverVibeBanner, setHoverVibeBanner] = useState<{
    playlistId: string;
    playlistName: string;
    note: PlaylistVibeNote;
  } | null>(null);

  // Inline new playlist input & iTunes location tooltip in sidebar
  const [creatingList, setCreatingList] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [showSidebarItunesTip, setShowSidebarItunesTip] = useState(false);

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

  // Locate local file on drive (Show in Explorer / Reveal in Finder) modal
  const [locateFileModal, setLocateFileModal] = useState<{
    track: Track;
    location: LocalFileLocationInfo;
  } | null>(null);
  const fileManagerInfo = useMemo(() => getFileManagerInfo(), []);

  const addFilesInputRef = useRef<HTMLInputElement | null>(null);
  const addFolderInputRef = useRef<HTMLInputElement | null>(null);
  const ytHistoryInputRef = useRef<HTMLInputElement | null>(null);

  const showNotice = useCallback(
    (message: string, tone: PlayerNotice['tone'] = 'info') => {
      player.emitNotice(message, tone);
    },
    [player]
  );

  // Auto-sync the CloudPlay transparent logo from Google Drive once if a Drive token is already available
  useEffect(() => {
    if (driveBrandLogo) return;
    let cancelled = false;
    void syncCloudPlayLogoFromDrive({ promptIfMissingToken: false }).then((res) => {
      if (!cancelled && res.logo) {
        setDriveBrandLogo(res.logo);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [driveBrandLogo, user]);

  const handleSyncDriveBrandLogo = useCallback(async () => {
    setDriveBrandLogoSyncing(true);
    try {
      const res = await syncCloudPlayLogoFromDrive({
        promptIfMissingToken: true,
        loginHint: user?.email || undefined,
      });
      if (res.logo) {
        setDriveBrandLogo(res.logo);
        showNotice(`Loaded transparent logo "${res.logo.fileName}" from Google Drive`);
      } else if (res.error) {
        showNotice(res.error, 'warning');
      }
    } finally {
      setDriveBrandLogoSyncing(false);
    }
  }, [showNotice, user?.email]);

  const handleClearDriveBrandLogo = useCallback(() => {
    clearCachedDriveBrandLogo();
    setDriveBrandLogo(null);
    showNotice('Reverted to built-in transparent CloudPlay logo');
  }, [showNotice]);

  const handleLocateTrackOnDrive = useCallback(
    async (track: Track) => {
      if (track.sourceId !== 'local') {
        showNotice('Locate on drive is available for local library files.', 'info');
        return;
      }
      const location = await localProvider.getLocalFileLocation(track);
      if (isRunningInTauri() && location.absolutePath) {
        const res = await revealLocalPathInFileManager(location.absolutePath);
        if (res.revealed) {
          showNotice(`Opened "${location.fileName}" in ${fileManagerInfo.shortName}`, 'info');
          return;
        }
      }
      setLocateFileModal({ track, location });
    },
    [localProvider, fileManagerInfo.shortName, showNotice]
  );

  const handleDownloadLocalTrackCopy = useCallback(
    async (track: Track) => {
      const file = await localProvider.resolveRawFile(track.id);
      if (!file) {
        throw new Error('The local file handle is unavailable. Use Browse / Re-Locate on Drive first.');
      }
      const url = URL.createObjectURL(file);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name || `${track.title}.${(track.format || 'dat').toLowerCase()}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      showNotice(`Saved copy of "${file.name}"`, 'info');
    },
    [localProvider, showNotice]
  );

  const wasChameleonAppliedRef = useRef(false);

  // Keep active queue playlist ID synced into persisted queue state
  useEffect(() => {
    player.setActiveQueuePlaylistId(activeQueuePlaylistId);
  }, [player, activeQueuePlaylistId]);

  // Subscribe to engine & player events
  useEffect(() => {
    let lastTimeUiUpdate = 0;
    const unsubState = engine.on('state', (snap) => {
      setAudioSnap(snap);
      const yt = player.youtube.getSnapshot();
      if (!(yt.active && !yt.backgroundVisualOnly)) {
        if (engine.hasLoadedMedia()) {
          setTimePos({ currentTime: snap.currentTime, duration: snap.duration });
        } else {
          setTimePos(player.getPendingResumeTime());
        }
      }
    });
    const unsubTime = engine.on('timeupdate', (t) => {
      const yt = player.youtube.getSnapshot();
      if (yt.active && !yt.backgroundVisualOnly) return;
      const now = performance.now();
      if (now - lastTimeUiUpdate < 240) return;
      lastTimeUiUpdate = now;
      setTimePos(t);
    });
    const unsubPlayer = player.subscribe(() => {
      setCatalog([...player.getCatalog()]);
      setQueueSnap(player.getQueueSnapshot());
      setVideoLoopSnap({
        repeatMode: player.getVideoRepeatMode(),
        loopCount: player.getVideoLoopCount(),
        endAction: player.getVideoEndAction(),
      });
      const latestHistory = [...history.list()];
      setHistoryCount(latestHistory.length);
      setHistoryEntries(latestHistory);
      const todayKey = getLocalDateKey();
      setSoloOpenDays((prev) => (prev.includes(todayKey) ? prev : recordSoloOpenDay()));
      const ys = player.youtube.getSnapshot();
      setYtSnap(ys);
      if (ys.active && !ys.backgroundVisualOnly) {
        setTimePos({ currentTime: ys.currentTime, duration: ys.duration });
      } else if (!engine.hasLoadedMedia()) {
        setTimePos(player.getPendingResumeTime());
      }
    });
    const unsubNotice = player.onNotice((n) => {
      setNotice(n);
    });

    const flushQueue = () => {
      player.persistQueueState(true);
    };
    const handleVisibilityChange = () => {
      if (document.hidden) flushQueue();
    };
    window.addEventListener('beforeunload', flushQueue);
    window.addEventListener('pagehide', flushQueue);
    window.addEventListener('fazer:flush-queue-state', flushQueue);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    localProvider.setOnMetadataUpdated(() => {
      void player.refreshCatalog();
    });

    void (async () => {
      try {
        const restored = await localProvider.hydrateFromStorage();
        await player.refreshCatalog();
        const qSnap = player.getQueueSnapshot();
        const hasRestoredQueue = Boolean(qSnap.current || qSnap.upNext.length > 0);
        if (hasRestoredQueue && restored.trackCount > 0) {
          player.emitNotice(
            `Restored ${restored.trackCount.toLocaleString()} library ${restored.trackCount === 1 ? 'track' : 'tracks'} & your queue (${qSnap.upNext.length} up next) — press Play to resume`
          );
        } else if (hasRestoredQueue) {
          player.emitNotice(
            `Restored your queue (${qSnap.upNext.length} up next) — press Play to resume`
          );
        } else if (restored.trackCount > 0) {
          player.emitNotice(
            `Restored ${restored.trackCount.toLocaleString()} saved local ${restored.trackCount === 1 ? 'track' : 'tracks'} from your library`
          );
        }
      } catch (err) {
        console.warn('[FAZER] Local library restore skipped:', err);
      }
    })();

    return () => {
      flushQueue();
      window.removeEventListener('beforeunload', flushQueue);
      window.removeEventListener('pagehide', flushQueue);
      window.removeEventListener('fazer:flush-queue-state', flushQueue);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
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

  // Apply AI Style Atlas Theme & Chameleon CSS variables
  useEffect(() => {
    applyStudioThemeToDom(socialSettings.themeId, {
      enabled: socialSettings.chameleonEnabled,
      opacity: socialSettings.chameleonOpacity,
      compact: socialSettings.chameleonCompact,
      clickThrough: socialSettings.chameleonClickThrough,
    });
  }, [
    socialSettings.themeId,
    socialSettings.chameleonEnabled,
    socialSettings.chameleonCompact,
    socialSettings.chameleonOpacity,
    socialSettings.chameleonClickThrough,
  ]);

  const notifyGlassFullscreenActive = useCallback(() => {
    setGlassFullscreenPullToken((n) => n + 1);
    showNotice('Glass Full Screen active');
  }, [showNotice]);

  const requestGlassBrowserFullscreen = useCallback(() => {
    if (isRunningInTauri()) return;
    if (typeof document === 'undefined' || document.fullscreenElement) return;
    const el = document.documentElement;
    if (typeof el.requestFullscreen !== 'function') return;
    void el
      .requestFullscreen()
      .then(() => {
        glassEnteredBrowserFullscreenRef.current = true;
      })
      .catch(() => {
        // Ignore browser iframe fullscreen restrictions
      });
  }, []);

  const collectGlassInteractiveRects = useCallback((): GlassInteractiveRect[] => {
    if (typeof document === 'undefined') return [];
    const nodes = document.querySelectorAll<HTMLElement>(
      '[data-glass-interactive="true"], [data-glass-unlock-hud="true"], [data-glass-edge-rail="true"], [data-window-edge-rail="true"], [data-queue-context-menu="true"], [data-selection-context-menu="true"], [data-sonic-chooser-menu="true"], .fazer-chameleon-panel, [role="dialog"]'
    );
    const rects: GlassInteractiveRect[] = [];
    nodes.forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width >= 4 && r.height >= 4) {
        rects.push({ x: r.left, y: r.top, width: r.width, height: r.height });
      }
    });
    return rects;
  }, []);

  // Native Tauri Chameleon window flags — ONLY run when enabled/layer/clickThrough actually change
  // (avoids repeated DWM/WebView2 frame mutations when dragging opacity sliders or toggling Dual HUD).
  useEffect(() => {
    const prevEnabled = wasChameleonAppliedRef.current;
    const enteringGlass = socialSettings.chameleonEnabled && !prevEnabled;
    const exitingGlass = !socialSettings.chameleonEnabled && prevEnabled;
    const effectiveClickThrough =
      socialSettings.chameleonEnabled && socialSettings.chameleonClickThrough;

    if (socialSettings.chameleonEnabled || prevEnabled) {
      wasChameleonAppliedRef.current = socialSettings.chameleonEnabled;
      void applyNativeChameleonWindow({
        enabled: socialSettings.chameleonEnabled,
        layer: socialSettings.chameleonLayer,
        clickThrough: effectiveClickThrough,
        pullFullscreen: enteringGlass,
        interactiveRects: effectiveClickThrough ? collectGlassInteractiveRects() : [],
      });
    }

    if (enteringGlass) {
      notifyGlassFullscreenActive();
    } else if (exitingGlass) {
      if (glassEnteredBrowserFullscreenRef.current && document.fullscreenElement) {
        glassEnteredBrowserFullscreenRef.current = false;
        void document.exitFullscreen().catch(() => {});
      }
    }
  }, [
    socialSettings.chameleonEnabled,
    socialSettings.chameleonLayer,
    socialSettings.chameleonClickThrough,
    notifyGlassFullscreenActive,
    collectGlassInteractiveRects,
  ]);

  // Continuously sync floating panel, context menu, and portaled dropdown bounds to Rust during
  // Pass-Through mode so open glass clicks go below while floating windows & menus stay 100% interactive
  useEffect(() => {
    if (!socialSettings.chameleonEnabled || !socialSettings.chameleonClickThrough) {
      if (isRunningInTauri()) {
        void syncNativeGlassInteractiveRects([]);
      }
      return;
    }

    let rafId: number | null = null;
    const pushRects = () => {
      void syncNativeGlassInteractiveRects(collectGlassInteractiveRects());
    };
    const schedulePush = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        pushRects();
      });
    };

    pushRects();
    const interval = window.setInterval(pushRects, 180);
    const observer =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => schedulePush())
        : null;
    if (observer && document.body) {
      observer.observe(document.body, { childList: true, subtree: false });
    }
    window.addEventListener('resize', schedulePush);
    window.addEventListener('pointerup', schedulePush, true);
    window.addEventListener('pointermove', schedulePush, { passive: true });
    return () => {
      window.clearInterval(interval);
      observer?.disconnect();
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', schedulePush);
      window.removeEventListener('pointerup', schedulePush, true);
      window.removeEventListener('pointermove', schedulePush);
    };
  }, [
    socialSettings.chameleonEnabled,
    socialSettings.chameleonClickThrough,
    socialSettings.chameleonCompact,
    activeTab,
    queueContextMenu,
    collectGlassInteractiveRects,
  ]);

  // Firebase Auth listener + Redirect Sign-In completion + Multi-Account Vault sync
  useEffect(() => {
    void resolveGoogleRedirectSignIn()
      .then((cred) => {
        if (cred?.user) {
          setAuthError(null);
          showNotice(`Signed in as ${cred.user.displayName || cred.user.email || 'Listener'}`);
        }
      })
      .catch((err) => {
        setAuthError(describeFirebaseAuthError(err));
      });

    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setUser(fbUser);
      setAuthReady(true);
      if (fbUser) {
        const updatedAccs = upsertGoogleAccount({
          uid: fbUser.uid,
          email: fbUser.email,
          displayName: fbUser.displayName,
          photoUrl: fbUser.photoURL,
        });
        setSavedAccounts(updatedAccs);
        setActiveAccountId(`google:${fbUser.uid}`);

        // First-time sign-in prompts for a UI codename (except owner terence.r.daniels@gmail.com)
        if (!isOwnerEmail(fbUser.email) && !hasConfirmedCodename(fbUser.uid, fbUser.email)) {
          setNeedsFirstTimeCodename(true);
          setAuthModalOpen(true);
        } else {
          setNeedsFirstTimeCodename(false);
        }

        void ensurePublicProfile({
          uid: fbUser.uid,
          displayName: fbUser.displayName || fbUser.email?.split('@')[0] || 'Listener',
          photoUrl: fbUser.photoURL,
          furniture: loadLocalFurniture(),
        })
          .then((profile) => {
            if (profile.avatarStyle) setAvatarStyle(profile.avatarStyle);
            if (profile.avatarColor) setAvatarColor(profile.avatarColor);
            if (profile.fazeHandle) {
              const synced = upsertGoogleAccount({
                uid: fbUser.uid,
                email: fbUser.email,
                displayName: profile.displayName || fbUser.displayName,
                fazeHandle: profile.fazeHandle,
                photoUrl: fbUser.photoURL,
              });
              setSavedAccounts(synced);
            }
          })
          .catch(() => {
            // Non-blocking fallback when offline
          });
      } else {
        setActiveAccountId((prev) => {
          if (prev && prev.startsWith('google:')) {
            saveActiveAccountId(null);
            return null;
          }
          return prev;
        });
      }
    });
    return () => unsub();
  }, [showNotice]);

  // Live Firestore subscriptions for public profiles, public jams, and Worms discovery pool
  useEffect(() => {
    if (!authReady) return;
    const unsubProfiles = subscribePublicProfiles(
      (list) => setPublicProfiles(list),
      () => {
        // Offline / rules fallback stays silent
      }
    );
    const unsubJams = subscribePublicJams(
      (list) => setJams(list),
      () => {}
    );
    const unsubVine = subscribeVinePlaylists(
      (list) => setVinePlaylists(list),
      () => {}
    );
    return () => {
      unsubProfiles();
      unsubJams();
      unsubVine();
    };
  }, [authReady]);

  // Subscribe to the active Jam's live queue & song-attached messages
  useEffect(() => {
    if (!activeJamId) {
      setJamQueue([]);
      setJamMessages([]);
      return;
    }
    const unsubQueue = subscribeJamQueue(activeJamId, setJamQueue, () => {});
    const unsubMessages = subscribeJamMessages(activeJamId, setJamMessages, () => {});
    return () => {
      unsubQueue();
      unsubMessages();
    };
  }, [activeJamId]);

  // Sync live Now Playing track to user's PublicProfile & active Jam (when host)
  const myProfile = useMemo(
    () => (user ? publicProfiles.find((p) => p.uid === user.uid) ?? null : null),
    [user, publicProfiles]
  );

  const myFazeHandle = useMemo(() => {
    if (myProfile?.fazeHandle) return normalizeFazeHandle(myProfile.fazeHandle);
    if (user?.displayName) return normalizeFazeHandle(user.displayName);
    if (user?.email) return normalizeFazeHandle(user.email.split('@')[0]);
    if (user?.uid) return `faze_${user.uid.slice(0, 6).toLowerCase()}`;
    return '';
  }, [myProfile?.fazeHandle, user]);

  const myIncomingShareLimit = useMemo(
    () => getProfileShareLimit(myProfile),
    [myProfile]
  );

  // Live Firestore subscription for FAZE Direct Drops (Inbox + Sent)
  useEffect(() => {
    if (!user) {
      initialSharesLoadedRef.current = false;
      seenInboxIdsRef.current.clear();
      seenRequestedIdsRef.current.clear();
      seenOfferIdsRef.current.clear();
      setFazeInbox([]);
      setFazeSent(loadLocalFazeShares());
      return;
    }
    const unsub = subscribeFazeShares(
      user.uid,
      myFazeHandle,
      ({ inbox, sent }) => {
        setFazeInbox(inbox);
        setFazeSent(sent);
      },
      () => {
        // Keep local sent list if offline
      }
    );
    return () => unsub();
  }, [user, myFazeHandle]);

  // Keep live online presence heartbeat fresh so other FAZE users know when you're online & ready to stream
  // Throttled on window focus, with immediate recovery when network comes back online
  useEffect(() => {
    if (!user) return;
    lastHeartbeatAtRef.current = Date.now();
    void heartbeatPresence(user.uid, 'here');
    const tick = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastHeartbeatAtRef.current < 20_000) return;
      lastHeartbeatAtRef.current = now;
      void heartbeatPresence(user.uid, 'here');
    };
    const handleOnline = () => {
      lastHeartbeatAtRef.current = Date.now();
      void heartbeatPresence(user.uid, 'here');
    };
    const intervalId = window.setInterval(tick, 50_000);
    window.addEventListener('focus', tick);
    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', tick);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [user?.uid]);

  // Cleanup active WebRTC controllers on unmount
  useEffect(() => {
    const controllers = transferControllersRef.current;
    return () => {
      for (const ctrl of controllers.values()) {
        ctrl.cancel();
      }
      controllers.clear();
    };
  }, []);

  const isPeerProfileOnline = useCallback(
    (uid: string, handle: string): boolean => {
      const byUid = uid ? publicProfiles.find((p) => p.uid === uid) : undefined;
      if (byUid) return isProfileOnline(byUid);
      const norm = normalizeFazeHandle(handle);
      if (!norm) return false;
      const byHandle = publicProfiles.find(
        (p) => normalizeFazeHandle(p.fazeHandle || p.displayName) === norm
      );
      return isProfileOnline(byHandle);
    },
    [publicProfiles]
  );

  // Real-time notification detector: new incoming drops, peer stream requests, & auto WebRTC offer receive
  useEffect(() => {
    if (!user) return;
    if (!initialSharesLoadedRef.current) {
      if (fazeInbox.length > 0 || fazeSent.length > 0) {
        initialSharesLoadedRef.current = true;
        for (const item of fazeInbox) seenInboxIdsRef.current.add(item.id);
        for (const item of fazeSent) {
          if (item.streamStatus === 'requested') seenRequestedIdsRef.current.add(item.id);
        }
        // Alert immediately on load if there are unread drops from currently online senders
        const onlineUnread = fazeInbox.find(
          (i) => !i.acknowledged && isPeerProfileOnline(i.senderUid, i.senderHandle)
        );
        if (onlineUnread) {
          setLiveAlertBanner({
            id: `init:${onlineUnread.id}`,
            title: `@${onlineUnread.senderHandle || onlineUnread.senderName} is online & sent "${onlineUnread.title}"`,
            body: onlineUnread.requiresLiveStream
              ? 'Both of you are online right now — request a live peer stream to play their local file.'
              : 'Open FAZE Alerts to play or view this drop.',
            share: onlineUnread,
            actionKind: onlineUnread.requiresLiveStream ? 'request-stream' : 'open-drawer',
          });
        }
      }
      return;
    }

    // 1. Brand-new incoming drops
    for (const item of fazeInbox) {
      if (!seenInboxIdsRef.current.has(item.id)) {
        seenInboxIdsRef.current.add(item.id);
        const senderOnline = isPeerProfileOnline(item.senderUid, item.senderHandle);
        const title = `@${item.senderHandle || item.senderName} sent "${item.title}"`;
        const body = item.requiresLiveStream
          ? senderOnline
            ? `@${item.senderHandle || 'Sender'} is ONLINE right now and can stream their file to you!`
            : `Local file drop queued — we'll alert you the moment @${item.senderHandle || 'sender'} is online to stream.`
          : senderOnline
            ? `@${item.senderHandle || 'Sender'} is online now — tap to play or open.`
            : 'Tap to open or play in FAZER Studio.';
        playNotificationChime();
        sendDesktopAlert(title, body);
        setLiveAlertBanner({
          id: `drop:${item.id}`,
          title,
          body,
          share: item,
          actionKind: item.requiresLiveStream && senderOnline ? 'request-stream' : 'open-drawer',
        });
      }

      // Auto-accept WebRTC offer when sender starts streaming a requested local file
      if (
        item.requiresLiveStream &&
        item.streamStatus === 'offering' &&
        item.webrtcOffer &&
        !seenOfferIdsRef.current.has(item.id)
      ) {
        seenOfferIdsRef.current.add(item.id);
        setActiveTransfers((prev) => ({
          ...prev,
          [item.id]: {
            shareId: item.id,
            role: 'receiver',
            progress: 5,
            statusText: `Connecting live to @${item.senderHandle || 'sender'}…`,
          },
        }));
        const ctrl = acceptReceiverLiveStream({
          shareId: item.id,
          offerJson: item.webrtcOffer,
          onProgress: (pct) => {
            setActiveTransfers((prev) => ({
              ...prev,
              [item.id]: {
                shareId: item.id,
                role: 'receiver',
                progress: pct,
                statusText: pct >= 100 ? 'Stream complete!' : `Receiving live data…`,
              },
            }));
          },
          onReceived: (result) => {
            transferControllersRef.current.delete(item.id);
            setStreamedBlobUrls((prev) => ({ ...prev, [item.id]: result.blobUrl }));
            setActiveTransfers((prev) => {
              const copy = { ...prev };
              delete copy[item.id];
              return copy;
            });
            playNotificationChime();
            showNotice(`Received live stream "${item.title}" from @${item.senderHandle} — playing now!`);
            if (item.itemType === 'image' || result.mimeType.startsWith('image/')) {
              handleOpenImage({
                id: `faze-live-img:${item.id}`,
                sourceId: 'podcasts',
                sourceName: `Live Stream · @${item.senderHandle}`,
                title: item.title,
                artist: item.artist || item.senderName,
                album: item.album || 'FAZE Live Stream',
                mediaKind: 'image',
                format: 'IMAGE',
                artworkUrl: result.blobUrl,
                streamHint: result.blobUrl,
                sourceUrl: result.blobUrl,
              });
            } else {
              const isVid =
                item.itemType === 'video' || result.mimeType.startsWith('video/');
              void player.playTrack({
                id: `faze-live:${item.id}`,
                sourceId: 'podcasts',
                sourceName: `Live Stream · @${item.senderHandle}`,
                title: item.title,
                artist: item.artist || item.senderName,
                album: item.album || 'FAZE Live Stream',
                artworkUrl: item.artworkUrl || undefined,
                mediaKind: isVid ? 'video' : 'music',
                format: isVid ? 'VIDEO' : 'STREAM',
                streamHint: result.blobUrl,
                sourceUrl: result.blobUrl,
              });
            }
          },
          onError: (msg) => {
            transferControllersRef.current.delete(item.id);
            seenOfferIdsRef.current.delete(item.id);
            setActiveTransfers((prev) => ({
              ...prev,
              [item.id]: {
                shareId: item.id,
                role: 'receiver',
                progress: 0,
                statusText: 'Stream failed',
                error: msg,
              },
            }));
          },
        });
        transferControllersRef.current.set(item.id, ctrl);
      }
    }

    // 2. Outgoing drops where recipient just requested a live stream
    for (const item of fazeSent) {
      if (item.streamStatus === 'requested' && !seenRequestedIdsRef.current.has(item.id)) {
        seenRequestedIdsRef.current.add(item.id);
        const title = `@${item.recipientHandle} is online & requested "${item.title}"`;
        const body = 'Click Stream Data Now to send your local file live peer-to-peer.';
        playNotificationChime();
        sendDesktopAlert(title, body);
        setLiveAlertBanner({
          id: `req:${item.id}`,
          title,
          body,
          share: item,
          actionKind: 'stream-send',
        });
      }
    }
  }, [user, fazeInbox, fazeSent, isPeerProfileOnline, player, showNotice]);

  // Peer arrival / return detector:
  // 1) Signals on desktop whenever any user arrives or comes back online
  // 2) Also alerts immediately if they have a pending local-file drop waiting to stream
  useEffect(() => {
    const myUid = user?.uid ?? null;
    const currentOnlineUids = new Set<string>();
    const newlyOnlinePeers: PublicProfileDoc[] = [];

    for (const p of publicProfiles) {
      if (p.uid !== myUid && isProfileOnline(p)) {
        currentOnlineUids.add(p.uid);
        if (!prevOnlinePeersRef.current.has(p.uid)) {
          newlyOnlinePeers.push(p);
        }
      }
    }

    // Seed baseline on first loaded roster snapshot so opening the app doesn't spam alerts
    if (!initialProfilesLoadedRef.current) {
      if (publicProfiles.length > 0) {
        initialProfilesLoadedRef.current = true;
        prevOnlinePeersRef.current = currentOnlineUids;
        for (const uid of currentOnlineUids) {
          everSeenOnlinePeersRef.current.add(uid);
        }
      }
      return;
    }

    for (const p of newlyOnlinePeers) {
      const handle = normalizeFazeHandle(p.fazeHandle || p.displayName);
      const returned = everSeenOnlinePeersRef.current.has(p.uid);
      everSeenOnlinePeersRef.current.add(p.uid);

      // Did this newly-online peer send us a local file waiting to stream?
      const waitingInbound = user
        ? fazeInbox.find(
            (s) =>
              s.requiresLiveStream &&
              !streamedBlobUrls[s.id] &&
              (s.senderUid === p.uid || normalizeFazeHandle(s.senderHandle) === handle)
          )
        : undefined;

      if (waitingInbound) {
        const title = `@${handle || p.displayName} is now ONLINE!`;
        const body = `They can stream "${waitingInbound.title}" to you right now.`;
        playNotificationChime();
        sendDesktopAlert(title, body);
        setLiveAlertBanner({
          id: `peer-in:${p.uid}:${waitingInbound.id}`,
          title,
          body,
          share: waitingInbound,
          actionKind: 'request-stream',
        });
        continue;
      }

      // Did WE send this newly-online peer a local file waiting to stream?
      const waitingOutbound = user
        ? fazeSent.find(
            (s) =>
              s.requiresLiveStream &&
              s.streamStatus !== 'completed' &&
              (s.recipientUid === p.uid || normalizeFazeHandle(s.recipientHandle) === handle)
          )
        : undefined;

      if (waitingOutbound) {
        const title = `@${handle || p.displayName} just came ONLINE!`;
        const body = `Both of you are online — ready to stream "${waitingOutbound.title}" now.`;
        playNotificationChime();
        sendDesktopAlert(title, body);
        setLiveAlertBanner({
          id: `peer-out:${p.uid}:${waitingOutbound.id}`,
          title,
          body,
          share: waitingOutbound,
          actionKind: 'stream-send',
        });
        continue;
      }

      // General desktop arrival / return notification
      const title = returned
        ? `@${handle || p.displayName} is back online`
        : `@${handle || p.displayName} just arrived`;
      const body = [
        p.musicPreference ? `Prefers ${p.musicPreference}` : null,
        p.proxyArea ? `Proxy: ${p.proxyArea}` : null,
        p.nowPlayingTitle ? `Listening to "${p.nowPlayingTitle}"` : 'Ready in Jams & Proxy',
      ]
        .filter(Boolean)
        .join(' · ');
      playNotificationChime();
      sendDesktopAlert(title, body);
      setLiveAlertBanner({
        id: `arrive:${p.uid}:${Date.now()}`,
        title,
        body,
        actionKind: 'open-jams',
      });
    }

    prevOnlinePeersRef.current = currentOnlineUids;
  }, [user, publicProfiles, fazeInbox, fazeSent, streamedBlobUrls]);

  const activeAccount = useMemo(() => {
    if (user) {
      return savedAccounts.find((a) => a.uid === user.uid) ?? null;
    }
    if (activeAccountId) {
      const found = savedAccounts.find((a) => a.id === activeAccountId && a.kind === 'local');
      if (found) return found;
    }
    return null;
  }, [activeAccountId, savedAccounts, user]);

  const activeLibraryUsername = useMemo(() => {
    if (activeAccount) {
      return activeAccount.fazeHandle || activeAccount.displayName;
    }
    if (user?.displayName) return user.displayName;
    if (user && myFazeHandle) return myFazeHandle;
    return null;
  }, [activeAccount, myFazeHandle, user]);

  const isSignedInSession = useMemo(() => Boolean(user), [user]);

  const activeJam = useMemo(
    () => (activeJamId ? jams.find((j) => j.id === activeJamId) ?? null : null),
    [activeJamId, jams]
  );

  // Listen for incoming Window Stream start notifications from Jam attendees/hosts
  useEffect(() => {
    const streamMsgs = jamMessages.filter((m) => m.reasonTag === 'window-stream');
    if (streamMsgs.length === 0) return;

    const latest = streamMsgs[streamMsgs.length - 1];
    if (seenStreamMsgIdsRef.current.has(latest.id)) return;
    seenStreamMsgIdsRef.current.add(latest.id);

    // Only alert on recent messages (last 5 minutes) from other users
    const isFresh = !latest.createdAtMs || Date.now() - latest.createdAtMs < 300_000;
    if (!isFresh || (user && latest.authorUid === user.uid)) return;

    const lvlMatch = latest.text.match(/\[(Strict|Standard|Relaxed)\]/i);
    const parsedLevel: StreamDetectionLevel =
      lvlMatch?.[1]?.toLowerCase() === 'strict'
        ? 'strict'
        : lvlMatch?.[1]?.toLowerCase() === 'relaxed'
          ? 'relaxed'
          : 'standard';
    const titleMatch = latest.text.match(/"([^"]+)"/);
    const windowTitle = titleMatch?.[1] || 'Live Application Window';

    const invite: WindowStreamInvite = {
      id: latest.id,
      hostName: latest.authorName,
      hostUid: latest.authorUid,
      windowTitle,
      appName: windowTitle,
      category: 'app',
      detectionLevel: parsedLevel,
      jamTitle: activeJam?.title,
      startedAt: latest.createdAtMs || Date.now(),
      isSelf: false,
    };

    setActiveStreamInvite(invite);
    playNotificationChime();
    sendDesktopAlert(
      `${invite.hostName} started a Window Stream`,
      `Click to join "${invite.windowTitle}" · XXX Protection: ${STREAM_DETECTION_META[parsedLevel].shortLabel} (Eyeball Safeguard available)`
    );
    setLiveAlertBanner({
      id: `stream-invite:${latest.id}`,
      title: `${invite.hostName} started a Window Stream — Click to Join`,
      body: `"${invite.windowTitle}" · XXX Protection Level: ${STREAM_DETECTION_META[parsedLevel].label}. Choose Safeguard Eyeballs or join directly.`,
      streamInvite: invite,
      actionKind: 'join-window-stream',
    });
  }, [jamMessages, user, activeJam?.title]);

  const handleJoinWindowStream = useCallback(
    (safeguardMode: EyeballSafeguardMode, inviteOverride?: WindowStreamInvite | null) => {
      const targetInvite = inviteOverride ?? activeStreamInvite;
      setLiveAlertBanner(null);
      setWindowStreamJoinSignal({
        nonce: Date.now(),
        safeguardMode,
        invite: targetInvite ?? null,
      });
      showNotice(
        safeguardMode === 'blur'
          ? 'Joined stream with Eyeball Safeguard shield active'
          : safeguardMode === 'dim'
            ? 'Joined stream with Eye-Comfort Dim active'
            : 'Joined live Window Stream'
      );
    },
    [activeStreamInvite, showNotice]
  );

  const handleWindowStreamStarted = useCallback(
    ({
      entry,
      detectionLevel,
      notifyAttendees,
    }: {
      entry: { id: string; title: string; appName: string; category: 'faze' | 'browser' | 'game' | 'app' };
      detectionLevel: StreamDetectionLevel;
      notifyAttendees: boolean;
    }) => {
      const hostName =
        myProfile?.displayName ||
        user?.displayName ||
        (myFazeHandle ? `@${myFazeHandle}` : 'Host');
      const invite: WindowStreamInvite = {
        id: `ws-${Date.now()}`,
        hostName,
        hostUid: user?.uid,
        windowTitle: entry.title,
        appName: entry.appName,
        category: entry.category,
        detectionLevel,
        jamTitle: activeJam?.title || 'Local Jam Session',
        startedAt: Date.now(),
        isSelf: true,
      };
      setActiveStreamInvite(invite);

      if (!notifyAttendees) return;

      const detShort = STREAM_DETECTION_META[detectionLevel].shortLabel;
      const announceText = `Started Window Stream: "${entry.title}" [${detShort}] — Click to join (XXX Protection & Eyeball Safeguard active)`;

      if (activeJam && user) {
        void postJamMessage({
          jamId: activeJam.id,
          queueItemId: '__window_stream__',
          authorUid: user.uid,
          authorName: hostName,
          authorStatus: myProfile?.status || 'here',
          text: announceText,
          reasonTag: 'window-stream',
          safetyVerified: true,
        }).catch(() => undefined);
      } else {
        setLocalSessionMessages((prev) => [
          ...prev,
          {
            id: `ws-local-${Date.now()}`,
            authorName: hostName,
            authorStatus: myProfile?.status || 'here',
            text: announceText,
            safetyVerified: true,
            createdAtMs: Date.now(),
          },
        ]);
      }

      playNotificationChime();
      sendDesktopAlert(
        `Attendees Notified: Window Stream Live`,
        `${hostName} started "${entry.title}" — Attendees can click to join (${detShort} XXX protection)`
      );
      setLiveAlertBanner({
        id: `stream-started:${invite.id}`,
        title: `Attendees Notified — "${entry.appName}" Stream Live`,
        body: `Attendees have been alerted to click & join "${entry.title}". XXX Protection Level (${detShort}) lets them safeguard their eyeballs.`,
        streamInvite: invite,
        actionKind: 'join-window-stream',
      });
    },
    [activeJam, myFazeHandle, myProfile, user]
  );

  const handleWindowRecordingCreated = useCallback(
    async (file: File) => {
      const { added } = localProvider.addFiles([file]);
      await player.refreshCatalog();
      if (added[0]) {
        recordedTrackByNameRef.current.set(file.name, added[0]);
      }
    },
    [localProvider, player]
  );

  const handlePlayRecordedFile = useCallback(
    async (file: File) => {
      let track = recordedTrackByNameRef.current.get(file.name);
      if (!track) {
        const { added } = localProvider.addFiles([file]);
        await player.refreshCatalog();
        track =
          added[0] ||
          player.getCatalog().find((t) => t.title.toLowerCase() === file.name.replace(/\.[^.]+$/, '').toLowerCase());
      }
      if (track) {
        await player.playTrackList([track], 0);
        showNotice(`Playing recorded video "${track.title}"`);
      }
    },
    [localProvider, player, showNotice]
  );

  const inActiveJam = Boolean(activeJam && activeJam.status !== 'ghost-train');

  // Suppress local loop playback whenever inside a live Jam
  useEffect(() => {
    player.setJamLoopLocked(inActiveJam);
  }, [player, inActiveJam]);

  useEffect(() => {
    const t = queueSnap.current;
    if (!t || !user) return;
    const mk = t.matchKey || computeMatchKey(t.title, t.artist).key;
    void updatePublicProfile(user.uid, {
      nowPlayingTitle: t.title,
      nowPlayingArtist: t.artist,
      nowPlayingArtwork: t.artworkUrl || '',
      nowPlayingMatchKey: mk,
    }).catch(() => {});
    if (activeJam && activeJam.hostUid === user.uid) {
      void updateJamActiveTrack(activeJam.id, t).catch(() => {});
    }
  }, [queueSnap.current?.id, user?.uid, activeJam?.id, activeJam?.hostUid]);

  // Record cloud Jam attendance (even when not the host) & archive session tracks/participants locally
  useEffect(() => {
    if (!activeJam) return;
    const myName =
      myProfile?.displayName ||
      user?.displayName ||
      (myFazeHandle ? `@${myFazeHandle}` : 'You');

    if (user && activeJam.visibility === 'public') {
      void recordJamParticipant(activeJam, user.uid, myName).catch(() => {});
    }

    const pMap = new Map<string, JamSessionParticipant>();
    const addP = (uid: string, name: string, role: 'host' | 'participant') => {
      const cleanName = (name || '').trim() || 'Listener';
      const key = uid || `name:${cleanName.toLowerCase()}`;
      const existing = pMap.get(key);
      if (!existing || role === 'host') {
        pMap.set(key, { uid: uid || key, displayName: cleanName, role });
      }
    };

    addP(activeJam.hostUid, activeJam.hostName || 'Host', 'host');
    if (user) {
      addP(user.uid, myName, activeJam.hostUid === user.uid ? 'host' : 'participant');
    }
    for (const tok of activeJam.participantTokens || []) {
      const sep = tok.indexOf(':');
      if (sep > 0) {
        const pUid = tok.slice(0, sep);
        const pName = tok.slice(sep + 1);
        addP(pUid, pName, pUid === activeJam.hostUid ? 'host' : 'participant');
      }
    }
    for (const q of jamQueue) {
      addP(
        q.requesterUid,
        q.requesterName,
        q.requesterUid === activeJam.hostUid ? 'host' : 'participant'
      );
    }
    for (const m of jamMessages) {
      addP(
        m.authorUid,
        m.authorName,
        m.authorUid === activeJam.hostUid ? 'host' : 'participant'
      );
    }

    const tracks: JamSessionTrackEntry[] = jamQueue.map((q) => ({
      id: q.id,
      title: q.title,
      artist: q.artist,
      album: q.album || '',
      genre: q.genre || '',
      matchKey: q.matchKey || '',
      sourceName: q.sourceName || 'FAZER',
      artworkUrl: q.artworkUrl || undefined,
      youtubeVideoId: q.youtubeVideoId || undefined,
      previewUrl: q.previewUrl || undefined,
      requesterUid: q.requesterUid,
      requesterName: q.requesterName,
      attachedMessage: q.attachedMessage || undefined,
      addedAtMs: Date.now(),
    }));
    if (
      activeJam.activeTrackTitle &&
      !tracks.some(
        (t) =>
          t.title.toLowerCase() === activeJam.activeTrackTitle.toLowerCase() &&
          t.artist.toLowerCase() === (activeJam.activeTrackArtist || '').toLowerCase()
      )
    ) {
      tracks.unshift({
        id: `active:${activeJam.id}`,
        title: activeJam.activeTrackTitle,
        artist: activeJam.activeTrackArtist || activeJam.hostName || 'Unknown Artist',
        album: activeJam.title,
        genre: activeJam.genre || '',
        matchKey: computeMatchKey(
          activeJam.activeTrackTitle,
          activeJam.activeTrackArtist || ''
        ).key,
        sourceName: activeJam.activeTrackSource || 'Jam Live',
        artworkUrl: activeJam.activeTrackArtwork || undefined,
        requesterUid: activeJam.hostUid,
        requesterName: activeJam.hostName || 'Host',
        addedAtMs: activeJam.updatedAtMs || Date.now(),
      });
    }

    const startedAtMs = activeJam.createdAtMs || activeJam.updatedAtMs || Date.now();
    const record: LocalJamSessionRecord = {
      id: `cloud:${activeJam.id}`,
      jamId: activeJam.id,
      kind: 'cloud',
      title: activeJam.title,
      dateKey: getLocalDateKey(startedAtMs),
      startedAtMs,
      updatedAtMs: Date.now(),
      genre: activeJam.genre || 'All Genres',
      hostUid: activeJam.hostUid,
      hostName: activeJam.hostName || 'Host',
      isInitiator: Boolean(user && activeJam.hostUid === user.uid),
      participants: Array.from(pMap.values()),
      tracks,
    };
    setSavedJamSessions((prev) => upsertSavedJamSession(prev, record));
  }, [activeJam, jamQueue, jamMessages, user?.uid, myProfile?.displayName, myFazeHandle]);

  // Archive local Jam Queue sessions by date so they appear in Sessions immediately
  useEffect(() => {
    if (localJamQueue.length === 0) return;
    const now = Date.now();
    const dateKey = getLocalDateKey(now);
    const myUid = user?.uid || 'local-user';
    const myName =
      myProfile?.displayName ||
      user?.displayName ||
      (myFazeHandle ? `@${myFazeHandle}` : 'You');

    const pMap = new Map<string, JamSessionParticipant>();
    pMap.set(myUid, { uid: myUid, displayName: myName, role: 'host' });
    for (const q of localJamQueue) {
      if (!pMap.has(q.requesterUid)) {
        pMap.set(q.requesterUid, {
          uid: q.requesterUid,
          displayName: q.requesterName || 'Listener',
          role: q.requesterUid === myUid ? 'host' : 'participant',
        });
      }
    }

    const tracks: JamSessionTrackEntry[] = localJamQueue.map((q) => ({
      id: q.id,
      title: q.title,
      artist: q.artist,
      album: q.album || '',
      genre: q.genre || '',
      matchKey: q.matchKey || '',
      sourceName: q.sourceName || 'FAZER',
      artworkUrl: q.artworkUrl || undefined,
      youtubeVideoId: q.youtubeVideoId || undefined,
      previewUrl: q.previewUrl || undefined,
      requesterUid: q.requesterUid,
      requesterName: q.requesterName,
      attachedMessage: q.attachedMessage || undefined,
      addedAtMs: now,
    }));

    const record: LocalJamSessionRecord = {
      id: `local:${dateKey}`,
      kind: 'local',
      title: `Local Jam Session (${dateKey})`,
      dateKey,
      startedAtMs: now,
      updatedAtMs: now,
      genre: 'All Genres',
      hostUid: myUid,
      hostName: myName,
      isInitiator: true,
      participants: Array.from(pMap.values()),
      tracks,
    };
    setSavedJamSessions((prev) => upsertSavedJamSession(prev, record));
  }, [localJamQueue, user?.uid, myProfile?.displayName, myFazeHandle]);

  // "Uh… we both heard the same song at the same time today!" live match callout
  useEffect(() => {
    const t = queueSnap.current;
    if (!t) return;
    const mk = t.matchKey || computeMatchKey(t.title, t.artist).key;
    if (!mk) return;
    const matchPeer = publicProfiles.find(
      (p) => p.uid !== user?.uid && p.nowPlayingMatchKey && p.nowPlayingMatchKey === mk
    );
    if (matchPeer) {
      const sig = `${matchPeer.uid}:${mk}`;
      if (matchedSongNoticeRef.current !== sig) {
        matchedSongNoticeRef.current = sig;
        showNotice(`Sync moment: You and ${matchPeer.displayName} are listening to "${t.title}" right now!`);
      }
    }
  }, [queueSnap.current?.id, publicProfiles, user?.uid, showNotice]);

  // Keep the 3D Proxy Room scene synced with furniture, avatar, and outside cover-art silhouettes
  useEffect(() => {
    const outsideVisitors = publicProfiles.filter((p) => p.uid !== user?.uid);
    updateProxyRoomSceneState({
      furniture,
      avatarStyle,
      avatarColor,
      visitors: outsideVisitors,
      peekingProfile,
      onSelectVisitor: (profile) => {
        setPeekingProfile(profile);
        showNotice(`Peeking into ${profile.displayName}'s Proxy Room`);
      },
    });
  }, [furniture, avatarStyle, avatarColor, publicProfiles, user?.uid, peekingProfile, showNotice]);

  // Social & Room handlers
  const handleUpdateSocialSettings = useCallback(
    (patch: Partial<SocialUserSettings>) => {
      const next = saveLocalSocialSettings(patch);
      setSocialSettings(next);
      if (user) {
        void syncUserSettingsToCloud(user.uid, next).catch(() => {});
      }
    },
    [user]
  );

  const handleSetRepeatMode = useCallback(
    (mode: RepeatMode) => {
      if (inActiveJam) {
        showNotice('Loop controls are disabled while inside a live Jam.', 'warning');
        return;
      }
      player.setRepeatMode(mode);
      saveSettings({ repeatMode: mode });
      showNotice(
        mode === 'one'
          ? 'Loop One — repeating current track/media'
          : mode === 'all'
            ? 'Loop All — repeating active view/queue'
            : 'Loop Off — plays once through'
      );
    },
    [inActiveJam, player, showNotice]
  );

  const handleSetLoopCount = useCallback(
    (count: number) => {
      const clean = Number.isFinite(count) ? Math.max(0, Math.min(999, Math.floor(count))) : 0;
      player.setLoopCount(clean);
      setQueueSnap(player.getQueueSnapshot());
      saveSettings({ loopCount: clean });
      showNotice(clean === 0 ? 'Loop times set to infinite (∞)' : `Loop set to ${clean} ${clean === 1 ? 'time' : 'times'}`);
    },
    [player, showNotice]
  );

  const handleCycleRepeatMode = useCallback(() => {
    if (inActiveJam) return;
    const next = player.cycleRepeatMode();
    saveSettings({ repeatMode: next });
    showNotice(
      next === 'one'
        ? 'Loop One active'
        : next === 'all'
          ? 'Loop All active'
          : 'Loop Off'
    );
  }, [inActiveJam, player, showNotice]);

  const handleCycleVideoRepeatMode = useCallback(() => {
    if (inActiveJam) {
      showNotice('Loop controls are disabled while inside a live Jam.', 'warning');
      return;
    }
    const next = player.cycleVideoRepeatMode();
    setVideoLoopSnap({
      repeatMode: next,
      loopCount: player.getVideoLoopCount(),
      endAction: player.getVideoEndAction(),
    });
    showNotice(
      next === 'one'
        ? 'Video Loop One saved as default'
        : next === 'all'
          ? 'Video Loop All saved as default'
          : 'Video Loop Off saved as default'
    );
  }, [inActiveJam, player, showNotice]);

  const handleSetVideoLoopCount = useCallback(
    (count: number) => {
      const clean = Number.isFinite(count) ? Math.max(0, Math.min(999, Math.floor(count))) : 0;
      player.setVideoLoopCount(clean);
      setVideoLoopSnap({
        repeatMode: player.getVideoRepeatMode(),
        loopCount: clean,
        endAction: player.getVideoEndAction(),
      });
      showNotice(
        clean === 0
          ? 'Video loop times set to infinite (∞)'
          : `Video loop set to ${clean} ${clean === 1 ? 'time' : 'times'}`
      );
    },
    [player, showNotice]
  );

  const handleSignIn = useCallback(
    async (loginHint?: string) => {
      setAuthError(null);
      try {
        const cred = await signInWithGoogle(loginHint);
        setAuthError(null);
        const firstTimeNonOwner =
          !isOwnerEmail(cred.user.email) &&
          !hasConfirmedCodename(cred.user.uid, cred.user.email);
        if (firstTimeNonOwner) {
          setNeedsFirstTimeCodename(true);
          setAuthModalOpen(true);
        } else {
          setNeedsFirstTimeCodename(false);
          setAuthModalOpen(false);
          showNotice(`Signed in as ${cred.user.displayName || cred.user.email || 'Listener'}`);
        }
      } catch (err) {
        const diag = describeFirebaseAuthError(err);
        setAuthError(diag);
        setAuthModalOpen(true);
        showNotice(`${diag.title} (${diag.code})`, 'warning');
      }
    },
    [showNotice]
  );

  const handleSignInRedirect = useCallback(
    async (loginHint?: string) => {
      setAuthError(null);
      try {
        await signInWithGoogleRedirect(loginHint);
      } catch (err) {
        const diag = describeFirebaseAuthError(err);
        setAuthError(diag);
        setAuthModalOpen(true);
        showNotice(`${diag.title} (${diag.code})`, 'warning');
      }
    },
    [showNotice]
  );

  const handleSignInEmail = useCallback(
    async (email: string, password: string) => {
      setAuthError(null);
      try {
        const cred = await signInWithEmail(email, password);
        setAuthError(null);
        const firstTimeNonOwner =
          !isOwnerEmail(cred.user.email) &&
          !hasConfirmedCodename(cred.user.uid, cred.user.email);
        if (firstTimeNonOwner) {
          setNeedsFirstTimeCodename(true);
          setAuthModalOpen(true);
        } else {
          setNeedsFirstTimeCodename(false);
          setAuthModalOpen(false);
          showNotice(`Signed in as ${cred.user.displayName || cred.user.email || 'Listener'}`);
        }
      } catch (err) {
        const diag = describeFirebaseAuthError(err);
        setAuthError(diag);
        setAuthModalOpen(true);
        showNotice(`${diag.title} (${diag.code})`, 'warning');
      }
    },
    [showNotice]
  );

  const handleSignUpEmail = useCallback(
    async (email: string, password: string, codename?: string) => {
      setAuthError(null);
      try {
        const cred = await signUpWithEmail(email, password, codename);
        setAuthError(null);
        if (codename && codename.trim()) {
          const clean = codename.trim();
          const normalized = normalizeFazeHandle(clean);
          const updated = upsertGoogleAccount({
            uid: cred.user.uid,
            email: cred.user.email,
            displayName: clean,
            fazeHandle: normalized || undefined,
          });
          setSavedAccounts(updated);
          markCodenameConfirmed(cred.user.uid);
          setNeedsFirstTimeCodename(false);
          setAuthModalOpen(false);
          showNotice(`Account created — signed in as @${normalized || clean}`);
          return;
        }
        const firstTimeNonOwner =
          !isOwnerEmail(cred.user.email) &&
          !hasConfirmedCodename(cred.user.uid, cred.user.email);
        if (firstTimeNonOwner) {
          setNeedsFirstTimeCodename(true);
          setAuthModalOpen(true);
        } else {
          setNeedsFirstTimeCodename(false);
          setAuthModalOpen(false);
          showNotice(`Account created as ${cred.user.email || 'Listener'}`);
        }
      } catch (err) {
        const diag = describeFirebaseAuthError(err);
        setAuthError(diag);
        setAuthModalOpen(true);
        showNotice(`${diag.title} (${diag.code})`, 'warning');
      }
    },
    [showNotice]
  );

  const handleResetPassword = useCallback(
    async (email: string) => {
      setAuthError(null);
      try {
        await resetPasswordWithEmail(email);
        showNotice(`Password reset email sent to ${email}`);
      } catch (err) {
        const diag = describeFirebaseAuthError(err);
        setAuthError(diag);
        showNotice(`${diag.title} (${diag.code})`, 'warning');
        throw err;
      }
    },
    [showNotice]
  );

  const handleSaveCodename = useCallback(
    async (codename: string) => {
      const trimmed = codename.trim();
      const normalized = normalizeFazeHandle(trimmed);
      if (!trimmed || !normalized) return;

      const targetId = activeAccount?.id || (user ? `google:${user.uid}` : null);
      if (targetId) {
        const { accounts } = updateAccountCodename(targetId, trimmed);
        setSavedAccounts(accounts);
      }
      if (user) {
        markCodenameConfirmed(user.uid);
        void updatePublicProfile(user.uid, {
          displayName: trimmed,
          fazeHandle: normalized,
        }).catch(() => {});
      }
      setUserAvatar((prev) => {
        const next = { ...prev, displayName: trimmed };
        saveUserAvatarConfig(next);
        return next;
      });
      setNeedsFirstTimeCodename(false);
      setAuthModalOpen(false);
      showNotice(`UI codename set to @${normalized}`);
    },
    [activeAccount?.id, user, showNotice]
  );

  const handleUpdateIncomingShareLimit = useCallback(
    (limit: number) => {
      const clean = Math.max(1, Math.min(50, Math.floor(Number.isFinite(limit) ? limit : 5)));
      if (!user) {
        setAuthModalOpen(true);
        showNotice('Sign in with Google to save your incoming FAZE share limit.', 'warning');
        return;
      }
      void updatePublicProfile(user.uid, { incomingShareLimit: clean })
        .then(() => {
          showNotice(`Incoming FAZE share limit set to ${clean} ${clean === 1 ? 'track' : 'tracks'} per send`);
        })
        .catch(() => {
          showNotice('Could not save share limit right now — check your connection.', 'warning');
        });
    },
    [user, showNotice]
  );

  const handleSignOut = useCallback(async () => {
    if (user) {
      try {
        await heartbeatPresence(user.uid, 'gone');
      } catch {
        // Non-blocking presence cleanup
      }
      await signOutUser();
    }
    setActiveAccountId(null);
    saveActiveAccountId(null);
    setNeedsFirstTimeCodename(false);
    setAuthError(null);
    setActiveJamId(null);
    showNotice('Signed out — local Solo Rehearsal mode remains active');
  }, [user, showNotice]);

  const handleSwitchAccount = useCallback(
    (account: StoredAccountProfile) => {
      setActiveAccountId(account.id);
      saveActiveAccountId(account.id);
      if (account.kind === 'google' && account.uid !== user?.uid) {
        showNotice(`Switching Google session to @${account.fazeHandle}…`);
        void handleSignIn(account.email);
      } else {
        showNotice(`Active FAZE library switched to FAZE:${account.fazeHandle}'s Tracks`);
      }
    },
    [user?.uid, handleSignIn, showNotice]
  );

  const handleCreateLocalAccount = useCallback(
    (username: string) => {
      const { account, accounts } = createLocalFazeAccount(username);
      setSavedAccounts(accounts);
      setActiveAccountId(account.id);
      showNotice(`Created local FAZE profile @${account.fazeHandle}`);
    },
    [showNotice]
  );

  const handleRemoveAccount = useCallback(
    (accountId: string) => {
      const next = removeSavedAccount(accountId);
      setSavedAccounts(next);
      if (activeAccountId === accountId) {
        setActiveAccountId(null);
        saveActiveAccountId(null);
      }
      showNotice('Removed account from switcher');
    },
    [activeAccountId, showNotice]
  );

  const handleUpdateFurniture = useCallback(
    (items: RoomFurnitureItem[]) => {
      setFurniture(items);
      saveLocalFurniture(items);
      if (user) {
        void updatePublicProfile(user.uid, {
          furnitureItems: items.slice(0, 24).map(encodeFurnitureItem),
        }).catch(() => {});
      }
    },
    [user]
  );

  const handleUpdateAvatar = useCallback(
    (patch: { avatarStyle?: AvatarStyle; avatarColor?: string }) => {
      if (patch.avatarStyle) setAvatarStyle(patch.avatarStyle);
      if (patch.avatarColor) setAvatarColor(patch.avatarColor);
      if (user) {
        void updatePublicProfile(user.uid, patch).catch(() => {});
      }
    },
    [user]
  );

  const handleUpdateStatus = useCallback(
    (status: PresenceStatus) => {
      if (!user) return;
      void updatePublicProfile(user.uid, { status }).catch(() => {});
    },
    [user]
  );

  const handleUpdateProfileMeta = useCallback(
    (patch: {
      bio?: string;
      siteUrl?: string;
      dayMood?: string;
      fazeHandle?: string;
      musicPreference?: string;
      proxyArea?: string;
    }) => {
      if (!user) return;
      void updatePublicProfile(user.uid, patch)
        .then(() =>
          showNotice(
            patch.fazeHandle
              ? `FAZE username updated to @${normalizeFazeHandle(patch.fazeHandle)}`
              : 'Profile updated'
          )
        )
        .catch(() => {});
    },
    [user, showNotice]
  );

  // Local Jam Queue handlers (work immediately even before joining a cloud Jam room)
  const handleAddLocalQueueItem = useCallback((item: JamQueueItemDoc) => {
    setLocalJamQueue((prev) => [...prev, item]);
  }, []);

  const handleToggleLocalQueueGreyedOut = useCallback((itemId: string) => {
    setLocalJamQueue((prev) =>
      prev.map((q) => (q.id === itemId ? { ...q, greyedOut: !q.greyedOut } : q))
    );
  }, []);

  const handleRemoveLocalQueueItem = useCallback((itemId: string) => {
    setLocalJamQueue((prev) => prev.filter((q) => q.id !== itemId));
  }, []);

  const handleUpvoteLocalQueueItem = useCallback((itemId: string) => {
    setLocalJamQueue((prev) =>
      prev.map((q) => (q.id === itemId ? { ...q, upvotes: q.upvotes + 1 } : q))
    );
  }, []);

  const handleAddLocalSessionMessage = useCallback((msg: LocalSessionMessage) => {
    setLocalSessionMessages((prev) => [...prev, msg]);
  }, []);

  const handlePlayJamTrack = useCallback(
    (track: Track, attachedMessage?: string, queueTracks?: Track[]) => {
      const cleanMsg = attachedMessage?.trim() || '';
      if (cleanMsg) {
        setActivePlayingAttachedMsg({
          trackId: track.id,
          matchKey: track.matchKey || computeMatchKey(track.title, track.artist).key,
          title: track.title.toLowerCase(),
          text: cleanMsg,
        });
      } else {
        setActivePlayingAttachedMsg(null);
      }
      if (queueTracks && queueTracks.length > 0) {
        void player.playTrackInList(track, queueTracks);
      } else {
        void player.playTrack(track);
      }
    },
    [player]
  );

  // Special Images Viewer helpers
  const imageCatalog = useMemo(
    () =>
      catalog.filter(
        (t) =>
          t.mediaKind === 'image' ||
          /^(JPG|JPEG|PNG|WEBP|GIF|BMP|SVG|AVIF|ICO|TIF|TIFF|HEIC|HEIF|IMAGE)$/i.test(t.format ?? '')
      ),
    [catalog]
  );

  const videoCatalog = useMemo(
    () =>
      catalog.filter(
        (t) =>
          t.mediaKind !== 'image' &&
          (t.mediaKind === 'video' ||
            Boolean(t.youtubeVideoId) ||
            /^(MP4|M4V|MOV|MKV|WEBM|OGV|AVI|WMV|FLV|F4V|MPG|MPEG|M2TS|MTS|TS|3GP|3G2|YOUTUBE|YT VIDEO)$/i.test(
              t.format ?? ''
            ))
      ),
    [catalog]
  );

  const activeImageIndex = useMemo(() => {
    if (!activeImage) return -1;
    return imageCatalog.findIndex((i) => i.id === activeImage.id);
  }, [activeImage, imageCatalog]);

  const handleResolveImageUrl = useCallback(
    async (track: Track): Promise<string | null> => {
      if (track.artworkUrl) return track.artworkUrl;
      if (track.streamHint && /^https?:\/\//i.test(track.streamHint)) return track.streamHint;
      if (track.sourceId === 'local') {
        return localProvider.resolveImageUrl(track);
      }
      return null;
    },
    [localProvider]
  );

  const handleOpenImage = useCallback(
    (track: Track) => {
      setActiveImage(track);
      setActiveImageUrl(track.artworkUrl ?? (track.streamHint && /^https?:\/\//i.test(track.streamHint) ? track.streamHint : null));
      void handleResolveImageUrl(track).then((url) => {
        if (url) setActiveImageUrl(url);
      });
    },
    [handleResolveImageUrl]
  );

  const handlePrevImage = useCallback(() => {
    if (imageCatalog.length === 0) return;
    const prevIdx = activeImageIndex <= 0 ? imageCatalog.length - 1 : activeImageIndex - 1;
    handleOpenImage(imageCatalog[prevIdx]);
  }, [imageCatalog, activeImageIndex, handleOpenImage]);

  const handleNextImage = useCallback(() => {
    if (imageCatalog.length === 0) return;
    const nextIdx = activeImageIndex < 0 || activeImageIndex >= imageCatalog.length - 1 ? 0 : activeImageIndex + 1;
    handleOpenImage(imageCatalog[nextIdx]);
  }, [imageCatalog, activeImageIndex, handleOpenImage]);

  // Direct FAZE User Sharing & Live Streaming handlers
  const trackToFazeTarget = useCallback((track: Track): FazeShareTarget => {
    const isImg =
      track.mediaKind === 'image' ||
      /^(JPG|JPEG|PNG|WEBP|GIF|BMP|SVG|AVIF|ICO|TIF|TIFF|HEIC|HEIF|IMAGE)$/i.test(track.format ?? '');
    const isVid =
      !isImg &&
      (track.mediaKind === 'video' ||
        Boolean(track.youtubeVideoId || track.youtubePlaylistId) ||
        /^(MP4|M4V|MOV|MKV|WEBM|OGV|AVI|WMV|FLV|F4V|MPG|MPEG|M2TS|MTS|TS|3GP|3G2|VOB|ASF|DIVX|RMVB|YOUTUBE|YT VIDEO|YT PLAYLIST)$/i.test(
          track.format ?? ''
        ));
    const isLocalFile = track.sourceId === 'local';
    return {
      itemType: isImg ? 'image' : isVid ? 'video' : 'track',
      title: track.title,
      artist: track.artist,
      album: track.album,
      sourceName: track.sourceName,
      sourceUrl: track.sourceUrl || track.streamHint,
      artworkUrl: track.artworkUrl,
      youtubeVideoId: track.youtubeVideoId,
      youtubePlaylistId: track.youtubePlaylistId,
      matchKey: track.matchKey,
      requiresLiveStream: isLocalFile,
      localTrackId: isLocalFile ? track.id : '',
    };
  }, []);

  const handleSendTrackToFaze = useCallback(
    (track: Track) => {
      setFazeShareTargets([trackToFazeTarget(track)]);
    },
    [trackToFazeTarget]
  );

  const handleSendTracksToFaze = useCallback(
    (tracks: Track[]) => {
      if (tracks.length === 0) return;
      setFazeShareTargets(tracks.map(trackToFazeTarget));
    },
    [trackToFazeTarget]
  );

  const handleConfirmSendFazeShare = useCallback(
    async (
      recipientHandle: string,
      recipientUid: string,
      note: string,
      itemsToSend: FazeShareTarget[],
      recipientLimit: number
    ) => {
      const batch = itemsToSend.slice(0, Math.max(1, recipientLimit));
      if (batch.length === 0) return;
      if (!user) {
        setAuthModalOpen(true);
        throw new Error('Sign in with Google first to alert and stream to another FAZE user.');
      }
      for (const item of batch) {
        await sendFazeShare({
          senderUid: user.uid,
          senderName: myProfile?.displayName || user.displayName || 'Listener',
          senderHandle: myFazeHandle || 'listener',
          recipientHandle,
          recipientUid,
          target: item,
          note,
        });
      }
      const recipientOnline = isPeerProfileOnline(recipientUid, recipientHandle);
      const anyLive = batch.some((b) => b.requiresLiveStream);
      if (batch.length === 1) {
        const single = batch[0];
        if (single.requiresLiveStream) {
          showNotice(
            recipientOnline
              ? `Alerted @${recipientHandle} (online now) — open FAZE Alerts to stream "${single.title}" live!`
              : `Notification queued for @${recipientHandle} — both of you will be alerted when online together to stream.`
          );
        } else {
          showNotice(`Alerted & sent "${single.title}" to @${recipientHandle}`);
        }
      } else {
        showNotice(
          anyLive
            ? recipientOnline
              ? `Alerted & sent ${batch.length} tracks to @${recipientHandle} (online now) — open FAZE Alerts to stream local files!`
              : `Queued ${batch.length} tracks for @${recipientHandle} — both will be alerted when online together.`
            : `Alerted & sent ${batch.length} tracks to @${recipientHandle}`
        );
      }
    },
    [user, myProfile?.displayName, myFazeHandle, isPeerProfileOnline, showNotice]
  );

  // Shift Multi-Select Loop & Batch Playlist handlers
  const handleLoopSelectionInfinitely = useCallback(
    (tracks: Track[]) => {
      if (inActiveJam) {
        showNotice('Loop controls are disabled while inside a live Jam.', 'warning');
        return;
      }
      const playable = tracks.filter((t) => t.mediaKind !== 'image');
      if (playable.length === 0) return;
      void player.setSelectionLoop(playable);
      setQueueSnap(player.getQueueSnapshot());
      saveSettings({ repeatMode: 'all', loopCount: 0 });
      showNotice(
        `Looping ${playable.length} selected ${playable.length === 1 ? 'track' : 'tracks'} infinitely (∞) — left-click any track to release`
      );
    },
    [inActiveJam, player, showNotice]
  );

  const handleAddToLoopSelection = useCallback(
    (tracks: Track[]) => {
      if (inActiveJam) {
        showNotice('Loop controls are disabled while inside a live Jam.', 'warning');
        return;
      }
      const playable = tracks.filter((t) => t.mediaKind !== 'image');
      if (playable.length === 0) return;
      void player.addToSelectionLoop(playable).then(({ totalCount }) => {
        setQueueSnap(player.getQueueSnapshot());
        saveSettings({ repeatMode: 'all', loopCount: 0 });
        showNotice(
          `Added to loop selection (${totalCount} ${totalCount === 1 ? 'track' : 'tracks'} looping ∞) — left-click any track to release`
        );
      });
    },
    [inActiveJam, player, showNotice]
  );

  const handleReleaseSelectionLoop = useCallback(() => {
    if (!player.hasSelectionLoop()) return;
    player.clearSelectionLoop(true);
    setQueueSnap(player.getQueueSnapshot());
    saveSettings({ repeatMode: 'off' });
    showNotice('Released selection loop');
  }, [player, showNotice]);

  const handleRequestLiveStream = useCallback(
    (share: FazeShareDoc) => {
      if (!user) return;
      void updateFazeShare(share.id, {
        streamStatus: 'requested',
        acknowledged: true,
        recipientUid: user.uid,
      })
        .then(() => {
          showNotice(
            `Pinged @${share.senderHandle || 'sender'} — they've been alerted that you're online & ready to stream!`
          );
        })
        .catch(() => {
          showNotice('Could not ping sender right now — check your connection.', 'warning');
        });
    },
    [user, showNotice]
  );

  const handleStartSenderStream = useCallback(
    (share: FazeShareDoc) => {
      if (!user) return;
      void (async () => {
        const candidateId =
          share.localTrackId ||
          catalog.find(
            (t) =>
              t.sourceId === 'local' &&
              t.title.toLowerCase() === share.title.toLowerCase()
          )?.id ||
          '';
        const file = candidateId ? await localProvider.resolveRawFile(candidateId) : null;
        if (!file) {
          showNotice(
            `Could not locate "${share.title}" on this device. Re-import the local file first to stream it live.`,
            'warning'
          );
          return;
        }
        transferControllersRef.current.get(share.id)?.cancel();
        setActiveTransfers((prev) => ({
          ...prev,
          [share.id]: {
            shareId: share.id,
            role: 'sender',
            progress: 4,
            statusText: `Sending live offer to @${share.recipientHandle}…`,
          },
        }));
        const ctrl = startSenderLiveStream({
          shareId: share.id,
          file,
          onProgress: (pct) => {
            setActiveTransfers((prev) => ({
              ...prev,
              [share.id]: {
                shareId: share.id,
                role: 'sender',
                progress: pct,
                statusText: pct >= 100 ? 'Delivered live!' : `Streaming data to @${share.recipientHandle}…`,
              },
            }));
          },
          onComplete: () => {
            transferControllersRef.current.delete(share.id);
            setActiveTransfers((prev) => {
              const copy = { ...prev };
              delete copy[share.id];
              return copy;
            });
            showNotice(`Finished streaming "${share.title}" live to @${share.recipientHandle}!`);
          },
          onError: (msg) => {
            transferControllersRef.current.delete(share.id);
            setActiveTransfers((prev) => ({
              ...prev,
              [share.id]: {
                shareId: share.id,
                role: 'sender',
                progress: 0,
                statusText: 'Stream failed',
                error: msg,
              },
            }));
          },
        });
        transferControllersRef.current.set(share.id, ctrl);
      })();
    },
    [user, catalog, localProvider, showNotice]
  );

  const handleMarkShareAcknowledged = useCallback((share: FazeShareDoc) => {
    void updateFazeShare(share.id, { acknowledged: true }).catch(() => {});
  }, []);

  const handleRequestDesktopAlerts = useCallback(() => {
    if (typeof Notification === 'undefined') {
      setDesktopAlertPermission('unsupported');
      return;
    }
    void Notification.requestPermission()
      .then((perm) => {
        setDesktopAlertPermission(perm);
        if (perm === 'granted') {
          showNotice('Desktop notifications enabled for live drops & online stream alerts!');
        }
      })
      .catch(() => {});
  }, [showNotice]);

  const handleVisitArtist = useCallback((artistName: string, albumName: string | null = null) => {
    const cleanArtist = (artistName || 'Unknown Artist').trim();
    setActivePlaylistId(null);
    setViewingHistory(false);
    setSourceFilterId(null);
    setSearchQuery('');
    setSelectedArtist(cleanArtist);
    setSelectedAlbum(albumName ? albumName.trim() : null);
    setActiveTab('library');
  }, []);

  // Whenever a local album or artist is selected anywhere in the app, crawl its local folder for cover artwork
  // and silently re-crawl persisted local folders if stale so any previously missed songs appear immediately
  useEffect(() => {
    if (selectedAlbum) {
      void localProvider.crawlFolderArtworkForAlbum(selectedArtist, selectedAlbum);
      void localProvider
        .rescanPersistedFoldersIfStale({ cooldownMs: 180_000 })
        .then((res) => {
          if (res.addedCount > 0 || res.repairedCount > 0) {
            void player.refreshCatalog();
          }
        })
        .catch(() => {});
    } else if (selectedArtist) {
      void localProvider.crawlFolderArtworkForArtist(selectedArtist, 6);
    }
  }, [localProvider, player, selectedArtist, selectedAlbum]);

  // Whenever a local song is chosen / loaded as currentTrack without artwork, crawl its local folder for an image
  useEffect(() => {
    const cur = queueSnap.current;
    if (!cur || cur.sourceId !== 'local' || cur.mediaKind === 'image' || cur.artworkUrl) return;
    void localProvider.crawlFolderArtworkForTrack(cur);
  }, [localProvider, queueSnap.current?.id, queueSnap.current?.sourceId, queueSnap.current?.artworkUrl]);

  const handleOpenFazeShare = useCallback(
    (share: FazeShareDoc) => {
      if (!share.acknowledged && user && share.senderUid !== user.uid) {
        void updateFazeShare(share.id, { acknowledged: true }).catch(() => {});
      }
      // 1. If we already received this drop via live WebRTC P2P stream, play/open the streamed Blob!
      const liveBlobUrl = streamedBlobUrls[share.id];
      if (liveBlobUrl) {
        if (share.itemType === 'image') {
          handleOpenImage({
            id: `faze-live-img:${share.id}`,
            sourceId: 'podcasts',
            sourceName: `Live Stream · @${share.senderHandle}`,
            title: share.title,
            artist: share.artist || share.senderName,
            album: share.album || 'FAZE Live Stream',
            mediaKind: 'image',
            format: 'IMAGE',
            artworkUrl: liveBlobUrl,
            streamHint: liveBlobUrl,
            sourceUrl: liveBlobUrl,
          });
        } else {
          void player.playTrack({
            id: `faze-live:${share.id}`,
            sourceId: 'podcasts',
            sourceName: `Live Stream · @${share.senderHandle}`,
            title: share.title,
            artist: share.artist || share.senderName,
            album: share.album || 'FAZE Live Stream',
            artworkUrl: share.artworkUrl || undefined,
            mediaKind: share.itemType === 'video' ? 'video' : 'music',
            format: share.itemType === 'video' ? 'VIDEO' : 'STREAM',
            streamHint: liveBlobUrl,
            sourceUrl: liveBlobUrl,
          });
        }
        return;
      }
      if (share.itemType === 'artist') {
        handleVisitArtist(share.artist || share.title, null);
        return;
      }
      if (share.itemType === 'album') {
        handleVisitArtist(share.artist || 'Unknown Artist', share.album || share.title);
        return;
      }
      if (share.itemType === 'image') {
        const imgUrl = share.sourceUrl || share.artworkUrl;
        if (imgUrl && /^https?:\/\//i.test(imgUrl)) {
          handleOpenImage({
            id: `faze-img:${share.id}`,
            sourceId: 'podcasts',
            sourceName: `FAZE @${share.senderHandle}`,
            title: share.title,
            artist: share.artist || share.senderName,
            album: share.album || 'FAZE Drops',
            mediaKind: 'image',
            format: 'IMAGE',
            artworkUrl: imgUrl,
            streamHint: imgUrl,
            sourceUrl: imgUrl,
          });
          return;
        }
        const localMatch = imageCatalog.find(
          (i) => i.title.toLowerCase() === share.title.toLowerCase()
        );
        if (localMatch) {
          handleOpenImage(localMatch);
          return;
        }
        if (share.requiresLiveStream && isPeerProfileOnline(share.senderUid, share.senderHandle)) {
          handleRequestLiveStream(share);
          setNotificationsOpen(true);
          return;
        }
        showNotice(
          `Image "${share.title}" is a local file on @${share.senderHandle}'s device — you'll be alerted when they're online to stream it.`,
          'warning'
        );
        return;
      }
      if (share.youtubeVideoId || share.youtubePlaylistId) {
        const ytTrack: Track = {
          id: share.youtubePlaylistId
            ? `youtube-pl:${share.youtubePlaylistId}`
            : `youtube:${share.youtubeVideoId}`,
          sourceId: 'youtube',
          sourceName: 'YouTube',
          title: share.title,
          artist: share.artist || 'YouTube',
          album: share.album || `Sent by @${share.senderHandle}`,
          artworkUrl: share.artworkUrl || (share.youtubeVideoId ? `https://i.ytimg.com/vi/${share.youtubeVideoId}/hqdefault.jpg` : undefined),
          mediaKind: 'video',
          format: share.youtubePlaylistId ? 'YT PLAYLIST' : 'YT VIDEO',
          youtubeVideoId: share.youtubeVideoId || undefined,
          youtubePlaylistId: share.youtubePlaylistId || undefined,
          streamHint: share.youtubePlaylistId || share.youtubeVideoId,
          sourceUrl: share.sourceUrl || undefined,
        };
        void player.playTrack(ytTrack);
        showNotice(`Playing drop "${share.title}" from @${share.senderHandle}`);
        return;
      }
      // Match in catalog by matchKey or title
      const matched = catalog.find(
        (t) =>
          (share.matchKey &&
            (t.matchKey || computeMatchKey(t.title, t.artist).key) === share.matchKey) ||
          t.title.toLowerCase() === share.title.toLowerCase()
      );
      if (matched) {
        void player.playTrack(matched);
        showNotice(`Playing "${matched.title}" from @${share.senderHandle}`);
        return;
      }
      if (
        share.sourceUrl &&
        /^https?:\/\//i.test(share.sourceUrl) &&
        /\.(mp3|m4a|aac|wav|flac|ogg|opus|mp4|m4v|mov|webm|ogv|mkv)(\?.*)?$/i.test(share.sourceUrl)
      ) {
        const isDirectVid = /\.(mp4|m4v|mov|webm|ogv|mkv)(\?.*)?$/i.test(share.sourceUrl);
        void player.playTrack({
          id: `faze-stream:${share.id}`,
          sourceId: 'podcasts',
          sourceName: `FAZE @${share.senderHandle}`,
          title: share.title,
          artist: share.artist || share.senderName,
          album: share.album || 'FAZE Drops',
          artworkUrl: share.artworkUrl || undefined,
          mediaKind: isDirectVid ? 'video' : 'music',
          format: isDirectVid ? 'MP4' : 'STREAM',
          streamHint: share.sourceUrl,
          sourceUrl: share.sourceUrl,
        });
        showNotice(`Streaming drop "${share.title}" from @${share.senderHandle}`);
        return;
      }
      if (share.requiresLiveStream) {
        if (isPeerProfileOnline(share.senderUid, share.senderHandle)) {
          handleRequestLiveStream(share);
          setNotificationsOpen(true);
        } else {
          showNotice(
            `"${share.title}" is a local file on @${share.senderHandle}'s device — you'll be notified the moment they come online to stream it.`,
            'warning'
          );
        }
        return;
      }
      setSearchQuery(share.title);
      setActiveTab('library');
      showNotice(`Searching your library & sources for "${share.title}"…`);
    },
    [
      user,
      streamedBlobUrls,
      catalog,
      imageCatalog,
      handleOpenImage,
      handleVisitArtist,
      isPeerProfileOnline,
      handleRequestLiveStream,
      player,
      showNotice,
    ]
  );

  const handleDeleteFazeShare = useCallback(
    (shareId: string) => {
      void deleteFazeShare(shareId)
        .then(() => showNotice('Removed FAZE drop'))
        .catch(() => {});
    },
    [showNotice]
  );

  const handleOpenProxyRoom = useCallback((profile?: PublicProfileDoc) => {
    setVisualizerId('3d-proxy-room');
    saveSettings({ visualizerId: '3d-proxy-room' });
    setPeekingProfile(profile ?? null);
    setActiveTab('visualizer');
  }, []);

  const handlePlayVisitorSong = useCallback(
    (profile: PublicProfileDoc) => {
      if (!profile.nowPlayingTitle) return;
      const match =
        catalog.find(
          (t) =>
            (profile.nowPlayingMatchKey &&
              (t.matchKey || computeMatchKey(t.title, t.artist).key) ===
                profile.nowPlayingMatchKey) ||
            t.title.toLowerCase() === profile.nowPlayingTitle.toLowerCase()
        ) ?? null;
      if (match) {
        void player.playTrack(match);
        showNotice(`Matched "${match.title}" from ${profile.displayName}'s Proxy Room`);
      } else {
        setSearchQuery(profile.nowPlayingTitle);
        setActiveTab('library');
        showNotice(`Searching your sources for "${profile.nowPlayingTitle}"…`);
      }
    },
    [catalog, player, showNotice]
  );

  // Audition snippet preview: plays a brief snippet before queuing and smoothly restores prior track
  const stopAudition = useCallback(
    (keepPlaying = false) => {
      if (auditionTimerRef.current !== null) {
        window.clearTimeout(auditionTimerRef.current);
        auditionTimerRef.current = null;
      }
      setAuditionState((curr) => {
        if (!curr) return null;
        if (!keepPlaying) {
          if (curr.previousTrack) {
            void player.playTrack(curr.previousTrack).then(() => {
              if (curr.previousTime > 2) player.seek(curr.previousTime);
            });
          } else {
            void player.togglePlayPause();
          }
        }
        return null;
      });
    },
    [player]
  );

  const handleAuditionTrack = useCallback(
    (track: Track) => {
      if (auditionTimerRef.current !== null) {
        window.clearTimeout(auditionTimerRef.current);
        auditionTimerRef.current = null;
      }
      const prevTrack = auditionState ? auditionState.previousTrack : queueSnap.current;
      const prevTime = auditionState ? auditionState.previousTime : timePos.currentTime;
      const sec = Math.max(5, Math.min(30, socialSettings.auditionSeconds || 12));
      setAuditionState({
        track,
        endsAt: Date.now() + sec * 1000,
        previousTrack: prevTrack,
        previousTime: prevTime,
      });
      void player.playTrack(track);
      showNotice(`Auditioning "${track.title}" (${sec}s snippet)…`);
      auditionTimerRef.current = window.setTimeout(() => {
        stopAudition(false);
        showNotice('Audition snippet finished');
      }, sec * 1000);
    },
    [auditionState, queueSnap.current, timePos.currentTime, socialSettings.auditionSeconds, player, showNotice, stopAudition]
  );

  useEffect(() => {
    return () => {
      if (auditionTimerRef.current !== null) {
        window.clearTimeout(auditionTimerRef.current);
      }
    };
  }, []);

  // Close floating Add-to menu on outside mousedown / Escape
  useEffect(() => {
    if (!addToMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAddToMenu(null);
    };
    const onDocDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-add-to-menu="true"]')) return;
      setAddToMenu(null);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDocDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onDocDown);
    };
  }, [addToMenu]);

  // Desktop keyboard shortcuts (ref-backed so listeners bind once cleanly and never interfere with inputs, buttons, or modals)
  const shortcutStateRef = useRef({
    currentTrack: queueSnap.current,
    catalog,
    chameleonEnabled: socialSettings.chameleonEnabled,
    chameleonClickThrough: socialSettings.chameleonClickThrough,
  });
  shortcutStateRef.current = {
    currentTrack: queueSnap.current,
    catalog,
    chameleonEnabled: socialSettings.chameleonEnabled,
    chameleonClickThrough: socialSettings.chameleonClickThrough,
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;

      // Alt+Shift+G toggles Click-Below-Glass pass-through while Chameleon glass is active
      if (e.altKey && e.shiftKey && e.code === 'KeyG') {
        const st = shortcutStateRef.current;
        if (st.chameleonEnabled) {
          e.preventDefault();
          const next = !st.chameleonClickThrough;
          handleUpdateSocialSettings({ chameleonClickThrough: next });
          showNotice(
            next
              ? 'Glass Pass-Through ON — clicks go to apps below (Alt+Shift+G to unlock)'
              : 'Glass Pass-Through OFF — Chameleon controls interactive'
          );
        }
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'BUTTON' ||
          target.tagName === 'A' ||
          target.isContentEditable ||
          target.closest('[role="dialog"], [role="slider"], [role="textbox"], [contenteditable="true"]'))
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        const st = shortcutStateRef.current;
        if (st.currentTrack) {
          void player.togglePlayPause();
        } else if (st.catalog.length > 0) {
          void player.playTrack(st.catalog[0]);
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
  }, [player, handleUpdateSocialSettings, showNotice]);

  // Global OS-level Alt+Shift+G pass-through unlock emitted by native Tauri desktop watcher
  useEffect(() => {
    const onNativePassThroughDisabled = () => {
      handleUpdateSocialSettings({ chameleonClickThrough: false });
      showNotice('Glass Pass-Through OFF — Chameleon controls unlocked');
    };
    window.addEventListener('fazer:pass-through-disabled', onNativePassThroughDisabled);
    return () =>
      window.removeEventListener('fazer:pass-through-disabled', onNativePassThroughDisabled);
  }, [handleUpdateSocialSettings, showNotice]);

  // Non-blocking remote source discovery search + throttled local folder re-crawl
  // (local/catalog results update synchronously on every keystroke; if local folders haven't been
  // crawled recently, a search silently re-crawls them in the background to locate any missed tracks)
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q || activeTab === 'images') {
      setSearchResults(null);
      setSearching(false);
      return;
    }
    const isYouTubeUrl =
      /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch|playlist|shorts|live|embed)|music\.youtube\.com\/)/i.test(
        q
      ) || /^(?:PL|OLAK5uy_|UU|LL|RD|FL)[a-zA-Z0-9_-]{6,120}$/.test(q);
    let cancelled = false;
    setSearchResults(null);
    setSearching(true);
    const timer = window.setTimeout(async () => {
      if (!isYouTubeUrl) {
        void localProvider
          .rescanPersistedFoldersIfStale({ cooldownMs: 180_000 })
          .then((res) => {
            if (!cancelled && (res.addedCount > 0 || res.repairedCount > 0)) {
              void player.refreshCatalog();
            }
          })
          .catch(() => {});
      }
      try {
        const remote = await player.searchRemoteSources(q, sourceFilterId);
        if (!cancelled) {
          setSearchResults(remote);
          setSearching(false);
        }
      } catch {
        if (!cancelled) {
          setSearchResults([]);
          setSearching(false);
        }
      }
    }, 280);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery, player, localProvider, sourceFilterId, activeTab]);

  const handleAddYouTubeLinks = async (
    mode: 'queue-next' | 'play-now' | 'library-only',
    overrideRaw?: string
  ): Promise<boolean> => {
    const raw = (overrideRaw ?? ytLinkInput).trim();
    if (!raw) return false;
    setYtAdding(true);
    try {
      const resolved = await youtubeProvider.addFromInputDetailed(raw);
      const added = resolved.tracks;
      if (added.length === 0) {
        showNotice('No valid YouTube video or album/playlist link found', 'warning');
        return false;
      }

      if (!player.isSourceEnabled('youtube')) {
        player.toggleSourceEnabled('youtube');
      }
      if (sourceFilterId && sourceFilterId !== 'youtube') {
        setSourceFilterId(null);
      }
      await player.refreshCatalog();

      // If an album/playlist expanded into playable YouTube tracks, save/update it as a Playlist automatically
      let savedAlbumPlaylist: SavedPlaylist | null = null;
      const expandedTracks = added.filter((t) => Boolean(t.youtubeVideoId));
      if (resolved.playlistTitle && expandedTracks.length > 0) {
        const existingPl = playlists
          .list()
          .find(
            (p) =>
              !p.builtIn &&
              p.name.trim().toLowerCase() === resolved.playlistTitle!.trim().toLowerCase()
          );
        if (existingPl) {
          for (const t of expandedTracks) {
            playlists.addTrack(existingPl.id, t);
          }
          savedAlbumPlaylist = playlists.list().find((p) => p.id === existingPl.id) ?? existingPl;
        } else {
          savedAlbumPlaylist = playlists.create(resolved.playlistTitle, expandedTracks);
        }
        setSavedPlaylists(playlists.list());
      }

      if (mode === 'play-now') {
        if (added.length > 1) {
          await player.playTrackList(added, resolved.startIndex);
          if (savedAlbumPlaylist) {
            setActiveQueuePlaylistId(savedAlbumPlaylist.id);
          }
          setQueueSnap(player.getQueueSnapshot());
          showNotice(
            resolved.playlistTitle
              ? `Playing "${resolved.playlistTitle}" (${added.length} tracks queued in order)`
              : `Playing ${added.length} YouTube tracks in order`
          );
        } else {
          await player.playTrack(added[0]);
          setQueueSnap(player.getQueueSnapshot());
          showNotice(`Playing "${added[0].title}" from YouTube`);
        }
      } else if (mode === 'queue-next') {
        for (let i = added.length - 1; i >= 0; i--) {
          player.queueUpNext(added[i]);
        }
        setQueueSnap(player.getQueueSnapshot());
        showNotice(
          added.length === 1
            ? `Queued "${added[0].title}" up next`
            : resolved.playlistTitle
              ? `Queued "${resolved.playlistTitle}" (${added.length} tracks) up next`
              : `Queued ${added.length} YouTube tracks up next`
        );
      } else {
        showNotice(
          added.length === 1
            ? `Added "${added[0].title}" to YouTube Library`
            : resolved.playlistTitle
              ? `Added "${resolved.playlistTitle}" (${added.length} tracks) to Library & Playlists`
              : `Added ${added.length} YouTube tracks to Library`
        );
      }

      if (overrideRaw === undefined) {
        setYtLinkInput('');
        setShowYtDrawer(false);
      }
      return true;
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
        const { added, skippedDuplicates } = localProvider.addFiles(audioFiles);
        await player.refreshCatalog();
        if (added.length > 0) {
          const dupNote =
            skippedDuplicates > 0 ? ` (${skippedDuplicates} duplicate${skippedDuplicates === 1 ? '' : 's'} skipped)` : '';
          showNotice(
            `Added ${added.length} local ${added.length === 1 ? 'file' : 'files'}${dupNote} — existing library kept intact`
          );
        } else if (skippedDuplicates > 0) {
          showNotice(
            `All ${skippedDuplicates} selected ${skippedDuplicates === 1 ? 'file is' : 'files are'} already in your library`
          );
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
              description: 'Audio, Video, Images & Playlists',
              accept: {
                'audio/*': ['.mp3', '.flac', '.wav', '.ogg', '.opus', '.m4a', '.aac', '.webm', '.aiff', '.alac', '.wma', '.oga'],
                'video/*': ['.mp4', '.m4v', '.mov', '.mkv', '.webm', '.ogv', '.avi', '.wmv', '.flv', '.f4v', '.mpg', '.mpeg', '.m2ts', '.mts', '.ts', '.3gp', '.3g2', '.vob', '.asf', '.divx', '.rmvb'],
                'image/*': ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.svg', '.avif', '.ico', '.tif', '.tiff', '.heic', '.heif'],
                'text/plain': ['.m3u', '.m3u8', '.xml', '.wpl', '.ram', '.rmp', '.opml', '.json', '.html'],
              },
            },
          ],
        });
        const mediaHandles: ReadOnlyFileHandle[] = [];
        const otherFiles: File[] = [];
        for (const h of handles) {
          if (
            /\.(mp3|flac|wav|ogg|opus|m4a|aac|webm|aiff|alac|wma|oga|mp4|m4v|mov|mkv|ogv|avi|wmv|flv|f4v|mpg|mpeg|m2ts|mts|ts|3gp|3g2|vob|asf|divx|rmvb|jpg|jpeg|png|webp|gif|bmp|svg|avif|ico|tif|tiff|heic|heif)$/i.test(
              h.name
            )
          ) {
            mediaHandles.push(h);
          } else {
            otherFiles.push(await h.getFile());
          }
        }
        if (mediaHandles.length > 0) {
          const { added, skippedDuplicates } = await localProvider.addFileHandles(mediaHandles);
          await player.refreshCatalog();
          if (added.length > 0) {
            const dupNote =
              skippedDuplicates > 0 ? ` (${skippedDuplicates} duplicate${skippedDuplicates === 1 ? '' : 's'} skipped)` : '';
            showNotice(
              `Imported ${added.length} local media ${added.length === 1 ? 'file' : 'files'}${dupNote} — linked without copying`
            );
          } else if (skippedDuplicates > 0) {
            showNotice(
              `All ${skippedDuplicates} selected ${skippedDuplicates === 1 ? 'file is' : 'files are'} already in your library`
            );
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
              `Scanning "${dirHandle.name}"… ${addedTracks.toLocaleString()} media items (${scannedFiles.toLocaleString()} files checked)`
            );
          }
        });
        await player.refreshCatalog();
        showNotice(
          added.length > 0
            ? `Imported ${added.length.toLocaleString()} local media items from "${dirHandle.name}" (read-only)`
            : `No new media files found in "${dirHandle.name}"`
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

  const clearDragOverlays = useCallback(() => {
    if (dragOverlayTimerRef.current !== null) {
      window.clearTimeout(dragOverlayTimerRef.current);
      dragOverlayTimerRef.current = null;
    }
    setIsDraggingFiles(false);
    setDraggingTrackTitle(null);
  }, []);

  const armDragOverlayWatchdog = useCallback(() => {
    if (dragOverlayTimerRef.current !== null) {
      window.clearTimeout(dragOverlayTimerRef.current);
    }
    // Native dragover fires continuously (~30–100ms) while dragging over the window.
    // If it stops (e.g. moving a desktop icon away or dropping outside Glass mode), auto-clear immediately.
    dragOverlayTimerRef.current = window.setTimeout(() => {
      dragOverlayTimerRef.current = null;
      setIsDraggingFiles(false);
      setDraggingTrackTitle(null);
    }, 260);
  }, []);

  // Auto-dismiss any stuck file/track drag overlay on pointer activity, blur, Escape, or drag end
  useEffect(() => {
    if (!isDraggingFiles && !draggingTrackTitle) return;
    const clear = () => clearDragOverlays();
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') clearDragOverlays();
    };
    const onVisibility = () => {
      if (document.hidden) clearDragOverlays();
    };
    window.addEventListener('pointermove', clear, { passive: true });
    window.addEventListener('mousedown', clear, { passive: true });
    window.addEventListener('mouseup', clear, { passive: true });
    window.addEventListener('blur', clear);
    window.addEventListener('dragend', clear);
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pointermove', clear);
      window.removeEventListener('mousedown', clear);
      window.removeEventListener('mouseup', clear);
      window.removeEventListener('blur', clear);
      window.removeEventListener('dragend', clear);
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isDraggingFiles, draggingTrackTitle, clearDragOverlays]);

  useEffect(() => {
    return () => {
      if (dragOverlayTimerRef.current !== null) {
        window.clearTimeout(dragOverlayTimerRef.current);
      }
    };
  }, []);

  // Full-window drag & drop: supports BOTH internal track drags (drop anywhere in window to mix)
  // AND external OS file/folder drops (audio/video/images/playlists) without overlapping!
  const handleDragOver = (e: React.DragEvent) => {
    if (isTrackDragEvent(e.dataTransfer)) {
      e.preventDefault();
      if (isDraggingFiles) setIsDraggingFiles(false);
      const active = getActiveDraggedTrack();
      const title = active?.track.title ?? 'Track';
      if (draggingTrackTitle !== title) setDraggingTrackTitle(title);
      armDragOverlayWatchdog();
      try {
        e.dataTransfer.dropEffect = 'copy';
      } catch {
        // Ignore browser dropEffect restrictions
      }
      return;
    }
    // When Glass Click-Through is active, never hijack desktop icon moves with a drop screen
    if (socialSettings.chameleonEnabled && socialSettings.chameleonClickThrough) {
      if (isDraggingFiles) clearDragOverlays();
      return;
    }
    const types = Array.from(e.dataTransfer.types ?? []);
    const hasFiles = types.includes('Files') || types.includes('application/x-moz-file');
    if (hasFiles) {
      e.preventDefault();
      try {
        e.dataTransfer.dropEffect = 'copy';
      } catch {
        // Ignore browser dropEffect restrictions
      }
      if (!isDraggingFiles) {
        setIsDraggingFiles(true);
      }
      armDragOverlayWatchdog();
    }
  };
  const handleDragLeave = (e: React.DragEvent) => {
    const rel = e.relatedTarget as Node | null;
    const leftWindow =
      !rel ||
      !e.currentTarget.contains(rel) ||
      e.clientX <= 0 ||
      e.clientY <= 0 ||
      e.clientX >= window.innerWidth ||
      e.clientY >= window.innerHeight;
    if (leftWindow) {
      clearDragOverlays();
    }
  };
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    clearDragOverlays();

    if (isTrackDragEvent(e.dataTransfer)) {
      // Explicit drop targets (Playlists, Floating Playlist Drop Dock, Queue panel) call stopPropagation().
      // Dropping onto unrelated empty background cancels the drag cleanly without hijacking playback.
      clearActiveDraggedTrack();
      setDockHoverTarget(null);
      return;
    }

    // Recursively extract both files and dropped folders from desktop via webkitGetAsEntry
    const dtItems = e.dataTransfer.items ? Array.from(e.dataTransfer.items) : [];
    const fallbackFiles = e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];

    type WebkitEntryLike = {
      isFile: boolean;
      isDirectory: boolean;
      file?: (cb: (f: File) => void, err?: (e: unknown) => void) => void;
      createReader?: () => {
        readEntries: (cb: (entries: WebkitEntryLike[]) => void, err?: (e: unknown) => void) => void;
      };
    };

    const entries: WebkitEntryLike[] = [];
    for (const item of dtItems) {
      const getter = (item as DataTransferItem & { webkitGetAsEntry?: () => WebkitEntryLike | null })
        .webkitGetAsEntry;
      if (typeof getter === 'function') {
        const entry = getter.call(item);
        if (entry) entries.push(entry);
      }
    }

    if (entries.some((ent) => ent.isDirectory)) {
      const collectEntryFiles = async (entry: WebkitEntryLike, out: File[]): Promise<void> => {
        if (entry.isFile && typeof entry.file === 'function') {
          await new Promise<void>((resolve) => {
            entry.file!(
              (f) => {
                out.push(f);
                resolve();
              },
              () => resolve()
            );
          });
          return;
        }
        if (entry.isDirectory && typeof entry.createReader === 'function') {
          const reader = entry.createReader();
          while (true) {
            const batch = await new Promise<WebkitEntryLike[]>((resolve) => {
              reader.readEntries(
                (list) => resolve(list),
                () => resolve([])
              );
            });
            if (batch.length === 0) break;
            for (const child of batch) {
              await collectEntryFiles(child, out);
            }
          }
        }
      };

      void (async () => {
        const collected: File[] = [];
        for (const ent of entries) {
          await collectEntryFiles(ent, collected);
        }
        if (collected.length > 0) {
          await handleAddFiles(collected);
        } else if (fallbackFiles.length > 0) {
          await handleAddFiles(fallbackFiles);
        }
      })();
      return;
    }

    if (fallbackFiles.length > 0) {
      void handleAddFiles(fallbackFiles);
    }
  };

  const handleOpenAddToMenu = (track: Track, rect: DOMRect) => {
    const menuWidth = 268;
    const menuHeight = Math.min(500, window.innerHeight - 24);
    const left = Math.min(window.innerWidth - menuWidth - 12, Math.max(8, rect.right - menuWidth));
    const spaceBelow = window.innerHeight - rect.bottom - 10;
    const top =
      spaceBelow >= Math.min(300, menuHeight)
        ? Math.max(8, Math.min(rect.bottom + 6, window.innerHeight - menuHeight - 8))
        : Math.max(8, Math.min(rect.top - menuHeight - 6, window.innerHeight - menuHeight - 8));
    setMenuNewListName('');
    setAddToMenu({ track, top, left });
  };

  const handleSaveNote = useCallback(
    (target: NoteEditorTarget, body: string) => {
      const updated = notes.upsert({
        key: target.key,
        targetType: target.targetType,
        targetId: target.targetId,
        title: target.title,
        subtitle: target.subtitle,
        artistName: target.artistName,
        albumName: target.albumName,
        sourceName: target.sourceName,
        body,
      });
      setNotesMap(updated);
      showNotice(body.trim() ? `Saved note for "${target.title}"` : `Cleared note for "${target.title}"`);
    },
    [notes, showNotice]
  );

  const handleDeleteNote = useCallback(
    (key: string) => {
      const updated = notes.remove(key);
      setNotesMap(updated);
      showNotice('Note deleted');
    },
    [notes, showNotice]
  );

  const handleToggleFavorite = useCallback(
    (track: Track) => {
      // 1. Always persist the like locally in the player's Favorites regardless of source
      const nowFav = playlists.toggleFavorite(track);
      setSavedPlaylists(playlists.list());

      const provider = player.getProvider(track.sourceId);
      if (!provider?.setNativeLike) {
        if (!nowFav) {
          setNativeLikeSyncMap(nativeLikes.remove(track.id));
        } else {
          setNativeLikeSyncMap(
            nativeLikes.set({
              trackId: track.id,
              sourceId: track.sourceId,
              sourceName: track.sourceName,
              status: 'local-only',
              message: `Saved in Favorites (${track.sourceName})`,
              nativeUrl: track.sourceUrl,
              updatedAt: new Date().toISOString(),
            })
          );
        }
        showNotice(
          nowFav ? `Saved "${track.title}" to Favorites` : `Removed "${track.title}" from Favorites`
        );
        return;
      }

      // 2. Sync the like back to the native source (YouTube / SoundCloud / Navidrome / Jellyfin / Plex)
      void provider
        .setNativeLike(track, nowFav)
        .then((res) => {
          if (nowFav) {
            setNativeLikeSyncMap(
              nativeLikes.set({
                trackId: track.id,
                sourceId: track.sourceId,
                sourceName: track.sourceName,
                status: res.status,
                message: res.message,
                nativeUrl: res.nativeUrl || track.sourceUrl,
                updatedAt: new Date().toISOString(),
              })
            );
          } else {
            setNativeLikeSyncMap(nativeLikes.remove(track.id));
          }
          showNotice(res.message, res.status === 'error' ? 'warning' : 'info');
        })
        .catch(() => {
          showNotice(
            nowFav
              ? `Saved "${track.title}" to Favorites (native sync offline)`
              : `Removed "${track.title}" from Favorites`,
            'warning'
          );
        });
    },
    [playlists, player, nativeLikes, showNotice]
  );

  const refreshPlaylistVibeNote = useCallback(
    async (playlistId: string, showError = false) => {
      const pl = playlists.get(playlistId);
      if (!pl || pl.tracks.length < 2) return;
      setVibeLoading(true);
      try {
        const vibe = await requestPlaylistVibeNote(pl.name, pl.tracks);
        setSavedPlaylists(playlists.setVibeNote(playlistId, vibe));
        setHoverVibeBanner({
          playlistId: pl.id,
          playlistName: pl.name,
          note: vibe,
        });
      } catch {
        if (showError) {
          showNotice('Playlist vibe refresh paused — try again in a moment', 'info');
        }
      } finally {
        setVibeLoading(false);
      }
    },
    [playlists, showNotice]
  );

  const triggerAiSimilarQueueMix = useCallback(
    async (seedTrack: Track) => {
      if (isTrackVideo(seedTrack)) return;
      const checkedPool = player.getCheckedCatalog();
      if (checkedPool.length <= 1) {
        showNotice(
          'No other tracks in checked sources yet — enable more sources for similar-track mixing',
          'info'
        );
        return;
      }
      const snap = player.getQueueSnapshot();
      const existingIds = [
        ...(snap.current ? [snap.current.id] : []),
        ...snap.upNext.map((t) => t.id),
      ];
      setAiMatchingTrackId(seedTrack.id);
      try {
        const res = await requestSimilarTracksFromAi(seedTrack, checkedPool, existingIds, 3);
        if (res.tracks.length > 0) {
          const inserted = player.insertSimilarTracksRandomly(res.tracks);
          setQueueSnap(player.getQueueSnapshot());
          if (inserted.length > 0) {
            showNotice(
              `Added ${inserted.length} similar ${inserted.length === 1 ? 'track' : 'tracks'} to your queue · ${res.vibeReason}`
            );
          }
        }
      } catch {
        // Silent fallback — never display cryptic HTTP/JSON errors at the bottom of the player
      } finally {
        setAiMatchingTrackId((cur) => (cur === seedTrack.id ? null : cur));
      }
    },
    [player, showNotice]
  );

  const handleEnqueueMoreLikeThis = useCallback(
    async (seedTracks: Track[]) => {
      const validSeeds = seedTracks.filter((t) => t.mediaKind !== 'image');
      if (validSeeds.length === 0) return;
      const seedTrack = validSeeds[0];
      const seedIsVideo = isTrackVideo(seedTrack);

      const snap = player.getQueueSnapshot();
      const existingIds = Array.from(
        new Set([
          ...validSeeds.map((t) => t.id),
          ...(snap.current ? [snap.current.id] : []),
          ...snap.upNext.map((t) => t.id),
        ])
      );

      let pool: Track[];
      if (seedIsVideo) {
        pool = catalog.filter((t) => isTrackVideo(t));
      } else {
        const checkedAudio = player.getCheckedCatalog();
        const freshChecked = checkedAudio.filter((t) => !existingIds.includes(t.id));
        pool =
          freshChecked.length >= 3
            ? checkedAudio
            : catalog.filter((t) => isQueueMusicTrack(t));
      }

      const freshInPool = pool.filter((t) => !existingIds.includes(t.id));
      // If everything in the pool is already queued, still pull top matches excluding only the seed & current track
      const effectiveExcludeIds =
        freshInPool.length > 0
          ? existingIds
          : Array.from(
              new Set([
                seedTrack.id,
                ...(snap.current ? [snap.current.id] : []),
              ])
            );

      const candidateCount = pool.filter((t) => !effectiveExcludeIds.includes(t.id)).length;
      if (candidateCount === 0) {
        showNotice(
          seedIsVideo
            ? 'No other videos found to enqueue like this'
            : 'No other songs in your library to enqueue like this yet',
          'info'
        );
        return;
      }

      setAiMatchingTrackId(seedTrack.id);
      showNotice(`Finding tracks like "${seedTrack.title}"…`, 'info');
      try {
        const res = await requestSimilarTracksFromAi(seedTrack, pool, effectiveExcludeIds, 5);
        const picks = res.tracks.filter((t) =>
          seedIsVideo ? isTrackVideo(t) : isQueueMusicTrack(t)
        );
        if (picks.length === 0) {
          showNotice(`No similar tracks found for "${seedTrack.title}"`, 'info');
          return;
        }
        // Enqueue in reverse so rank #1 sits right at the top of Up Next
        for (let i = picks.length - 1; i >= 0; i--) {
          player.queueUpNext(picks[i]);
        }
        setQueueSnap(player.getQueueSnapshot());
        showNotice(
          `Enqueued ${picks.length} ${picks.length === 1 ? 'track' : 'tracks'} like "${seedTrack.title}" · ${res.vibeReason}`
        );
      } catch {
        showNotice(`Unable to find similar tracks right now`, 'info');
      } finally {
        setAiMatchingTrackId((cur) => (cur === seedTrack.id ? null : cur));
      }
    },
    [player, catalog, showNotice]
  );

  const syncPublicPlaylistToVine = useCallback(
    (pl: SavedPlaylist | undefined) => {
      if (!user || !pl || pl.visibility !== 'public') return;
      void publishVinePlaylist({
        ownerUid: user.uid,
        ownerName: myProfile?.displayName || user.displayName || 'Listener',
        ownerHandle: activeAccount?.fazeHandle || myFazeHandle || 'listener',
        playlistId: pl.id,
        name: pl.name,
        tracks: pl.tracks,
        vibeComment: pl.vibeNote?.comment,
        genreTags: pl.vibeNote?.genreTags,
      }).catch(() => {});
    },
    [user, myProfile?.displayName, activeAccount?.fazeHandle, myFazeHandle]
  );

  const handleTogglePlaylistVisibility = useCallback(
    (playlistId: string, visibility: PlaylistVisibility) => {
      const updatedList = playlists.setVisibility(playlistId, visibility);
      setSavedPlaylists(updatedList);
      const target = updatedList.find((p) => p.id === playlistId);
      if (!target) return;

      if (visibility === 'public') {
        showNotice(`"${target.name}" is now Public on the Proxy Vine`);
        syncPublicPlaylistToVine(target);
      } else {
        showNotice(`"${target.name}" is now Private (removed from Proxy Vine)`);
        if (user) {
          void unpublishVinePlaylist(user.uid, target.id).catch(() => {});
        }
      }
    },
    [playlists, user, syncPublicPlaylistToVine, showNotice]
  );

  const handleUsePlaylistAsQueue = useCallback(
    (playlist: SavedPlaylist) => {
      player.setPlaylistAsQueue(playlist.tracks);
      setQueueSnap(player.getQueueSnapshot());
      setActiveQueuePlaylistId(playlist.id);
      saveSettings({ playMode: 'playlist' });
      showNotice(`Queue set to "${playlist.name}" (${playlist.tracks.length} tracks)`);
      if (playlist.vibeNote && playlist.tracks.length >= 2) {
        setHoverVibeBanner({
          playlistId: playlist.id,
          playlistName: playlist.name,
          note: playlist.vibeNote,
        });
      } else if (playlist.tracks.length >= 2) {
        void refreshPlaylistVibeNote(playlist.id);
      }
    },
    [player, showNotice, refreshPlaylistVibeNote]
  );

  const handleCreatePlaylistTab = useCallback(
    (name: string): SavedPlaylist => {
      // A new playlist always starts empty
      const created = playlists.create(name, []);
      setSavedPlaylists(playlists.list());
      showNotice(`Created empty playlist tab "${created.name}"`);
      return created;
    },
    [playlists, showNotice]
  );

  const handleRenamePlaylistTab = useCallback(
    (playlistId: string, name: string) => {
      if (playlists.rename(playlistId, name)) {
        const updatedList = playlists.list();
        setSavedPlaylists(updatedList);
        syncPublicPlaylistToVine(updatedList.find((p) => p.id === playlistId));
        showNotice(`Renamed playlist to "${name.trim()}"`);
      }
    },
    [playlists, syncPublicPlaylistToVine, showNotice]
  );

  const handleAddTrackToPlaylist = useCallback(
    (playlistId: string, track: Track, options?: { triggerAi?: boolean }) => {
      const added = playlists.addTrack(playlistId, track);
      const updatedList = playlists.list();
      setSavedPlaylists(updatedList);
      const updatedPl = updatedList.find((p) => p.id === playlistId);
      if (updatedPl) {
        if (added) {
          triggerPlaylistUpdateFlash(updatedPl.id);
        }
        syncPublicPlaylistToVine(updatedPl);
        // Keep the active queue & loop mode intact: add the track into the queue without
        // replacing the entire queue with a 1-track list or switching to Favorites!
        if (options?.triggerAi) {
          if (track.mediaKind !== 'image') {
            player.queueUpNext(track);
            setQueueSnap(player.getQueueSnapshot());
          }
          showNotice(
            added
              ? `Added "${track.title}" to ${updatedPl.name} & queued up next — AI finding similar tracks…`
              : `"${track.title}" is already in ${updatedPl.name} — queued up next`
          );
          void triggerAiSimilarQueueMix(track);
        } else {
          if (added && activeQueuePlaylistId === updatedPl.id && track.mediaKind !== 'image') {
            player.queueToEnd(track);
            setQueueSnap(player.getQueueSnapshot());
          }
          if (added) {
            showNotice(`Added "${track.title}" to "${updatedPl.name}" (${updatedPl.tracks.length} tracks)`);
          } else {
            showNotice(`"${track.title}" is already in "${updatedPl.name}"`, 'info');
          }
        }
        if (
          updatedPl.tracks.length >= 2 &&
          updatedPl.vibeNote?.trackCount !== updatedPl.tracks.length
        ) {
          void refreshPlaylistVibeNote(updatedPl.id);
        }
      }
    },
    [
      playlists,
      player,
      activeQueuePlaylistId,
      syncPublicPlaylistToVine,
      showNotice,
      triggerAiSimilarQueueMix,
      refreshPlaylistVibeNote,
      triggerPlaylistUpdateFlash,
    ]
  );

  const handleRemoveTrackFromPlaylist = useCallback(
    (playlistId: string, trackId: string) => {
      if (playlists.removeTrack(playlistId, trackId)) {
        const updatedList = playlists.list();
        setSavedPlaylists(updatedList);
        const updatedPl = updatedList.find((p) => p.id === playlistId);
        syncPublicPlaylistToVine(updatedPl);
        if (updatedPl && activeQueuePlaylistId === playlistId) {
          player.setPlaylistAsQueue(updatedPl.tracks);
          setQueueSnap(player.getQueueSnapshot());
        }
      }
    },
    [playlists, activeQueuePlaylistId, syncPublicPlaylistToVine, player]
  );

  const handleAddTracksToPlaylist = useCallback(
    (playlistId: string, tracks: Track[]) => {
      if (tracks.length === 0) return;
      const beforeIds = new Set(playlists.get(playlistId)?.tracks.map((t) => t.id) ?? []);
      const addedCount = playlists.addTracks(playlistId, tracks);
      const updatedList = playlists.list();
      setSavedPlaylists(updatedList);
      const updatedPl = updatedList.find((p) => p.id === playlistId);
      if (updatedPl) {
        if (addedCount > 0) {
          triggerPlaylistUpdateFlash(updatedPl.id);
          if (activeQueuePlaylistId === playlistId) {
            for (const track of updatedPl.tracks) {
              if (!beforeIds.has(track.id) && track.mediaKind !== 'image') {
                player.queueToEnd(track);
              }
            }
            setQueueSnap(player.getQueueSnapshot());
          }
        }
        syncPublicPlaylistToVine(updatedPl);
        showNotice(
          addedCount > 0
            ? `Added ${addedCount} ${addedCount === 1 ? 'track' : 'tracks'} to "${updatedPl.name}" (${updatedPl.tracks.length} total)`
            : `All selected tracks are already in "${updatedPl.name}"`
        );
        if (
          updatedPl.tracks.length >= 2 &&
          updatedPl.vibeNote?.trackCount !== updatedPl.tracks.length
        ) {
          void refreshPlaylistVibeNote(updatedPl.id);
        }
      }
    },
    [
      playlists,
      activeQueuePlaylistId,
      player,
      syncPublicPlaylistToVine,
      showNotice,
      refreshPlaylistVibeNote,
      triggerPlaylistUpdateFlash,
    ]
  );

  const handleCreatePlaylistFromTracks = useCallback(
    (name: string, tracks: Track[]) => {
      const created = playlists.create(name, tracks);
      setSavedPlaylists(playlists.list());
      triggerPlaylistUpdateFlash(created.id);
      showNotice(
        `Created playlist "${created.name}" (${created.tracks.length} ${created.tracks.length === 1 ? 'track' : 'tracks'})`
      );
      if (created.tracks.length >= 2) {
        void refreshPlaylistVibeNote(created.id);
      }
    },
    [playlists, showNotice, refreshPlaylistVibeNote, triggerPlaylistUpdateFlash]
  );

  const handleSaveQueueAsPlaylist = useCallback(() => {
    const snap = player.getQueueSnapshot();
    const seen = new Set<string>();
    const combined: Track[] = [];
    for (const t of [snap.current, ...snap.upNext]) {
      if (t && t.mediaKind !== 'image' && !seen.has(t.id)) {
        seen.add(t.id);
        combined.push(t);
      }
    }
    if (combined.length === 0) {
      showNotice('Play or queue a few songs first to save them as a playlist', 'info');
      return;
    }
    const created = playlists.create('', combined);
    setSavedPlaylists(playlists.list());
    player.setPlaylistAsQueue(created.tracks);
    setQueueSnap(player.getQueueSnapshot());
    setActiveQueuePlaylistId(created.id);
    saveSettings({ playMode: 'playlist' });
    showNotice(`Saved "${created.name}" (${created.tracks.length} tracks) as your queue playlist`);
    if (created.tracks.length >= 2) {
      void refreshPlaylistVibeNote(created.id);
    }
  }, [player, playlists, showNotice, refreshPlaylistVibeNote]);

  const handleQuickAddTrackToActiveMix = useCallback(
    (track: Track) => {
      const targetId =
        activeQueuePlaylistId && savedPlaylists.some((p) => p.id === activeQueuePlaylistId)
          ? activeQueuePlaylistId
          : savedPlaylists.find((p) => !p.builtIn)?.id;

      if (targetId) {
        handleAddTrackToPlaylist(targetId, track, { triggerAi: false });
      } else {
        const created = playlists.create('', [track]);
        setSavedPlaylists(playlists.list());
        showNotice(`Started "${created.name}" with "${track.title}"`);
      }
    },
    [activeQueuePlaylistId, savedPlaylists, handleAddTrackToPlaylist, playlists, showNotice]
  );

  const handleDropTrackOnSmallQueue = useCallback(
    (e: React.DragEvent) => {
      setQueueDragOver(false);
      setDraggingTrackTitle(null);
      // Let external desktop file/folder drops bubble up to the full-window handleDrop handler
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
      const snap = player.getQueueSnapshot();
      const resolvedTracks: Track[] = [];
      if (active && active.tracks.length > 0) {
        resolvedTracks.push(...active.tracks.filter((t) => t.mediaKind !== 'image'));
      } else {
        const ids =
          parsed?.trackIds && parsed.trackIds.length > 0
            ? parsed.trackIds
            : parsed?.trackId
              ? [parsed.trackId]
              : [];
        for (const id of ids) {
          const found =
            catalog.find((t) => t.id === id) ??
            [snap.current, ...snap.upNext, ...snap.past].find((t) => t?.id === id) ??
            savedPlaylists.flatMap((p) => p.tracks).find((t) => t.id === id);
          if (found && found.mediaKind !== 'image') resolvedTracks.push(found);
        }
      }
      if (resolvedTracks.length === 0) return;

      // Always keep the current queue & loop mode intact when dragging tracks into the queue
      for (let i = resolvedTracks.length - 1; i >= 0; i--) {
        player.queueUpNext(resolvedTracks[i]);
      }
      setQueueSnap(player.getQueueSnapshot());
      if (resolvedTracks.length === 1) {
        showNotice(`Added "${resolvedTracks[0].title}" up next — AI finding similar tracks…`);
        void triggerAiSimilarQueueMix(resolvedTracks[0]);
      } else {
        showNotice(`Added ${resolvedTracks.length} tracks up next in Queue`);
      }
    },
    [player, catalog, savedPlaylists, showNotice, triggerAiSimilarQueueMix]
  );

  const handleResetMixdown = useCallback(() => {
    player.resetMixdown();
    saveSettings({
      eqGains: [...EQ_PRESETS.balanced.gains],
      eqCalibrationVersion: 2,
      volume: 0.68,
      crossfadeEnabled: true,
      crossfadeSeconds: 0.5,
      queueFadeVersion: 2,
    });
    showNotice('Extended Mixdown reset to Balanced standard');
  }, [player, showNotice]);

  const handleAdvancePlaylist = useCallback(() => {
    if (savedPlaylists.length === 0) {
      showNotice('No saved playlists yet');
      return;
    }
    const idx = savedPlaylists.findIndex((p) => p.id === (activeQueuePlaylistId ?? activePlaylistId));
    const nextPl = savedPlaylists[(idx + 1) % savedPlaylists.length];
    if (!nextPl) return;
    handleUsePlaylistAsQueue(nextPl);
    if (nextPl.tracks.length > 0) {
      void player.playTrackList(nextPl.tracks, 0);
    }
    showNotice(`Advanced FAZE to playlist "${nextPl.name}"`);
  }, [savedPlaylists, activeQueuePlaylistId, activePlaylistId, handleUsePlaylistAsQueue, player, showNotice]);

  const handleDropTracksToNewPlaylist = useCallback(
    (tracks: Track[]) => {
      if (tracks.length === 0) return;
      const primary = tracks[0];
      const baseName =
        primary.artist && primary.artist !== 'Unknown Artist'
          ? `${primary.artist} Mix`
          : `${primary.title.slice(0, 22)} Mix`;
      const created = playlists.create(baseName, tracks);
      setSavedPlaylists(playlists.list());
      triggerPlaylistUpdateFlash(created.id);
      showNotice(
        tracks.length === 1
          ? `Created "${created.name}" with "${primary.title}"`
          : `Created "${created.name}" (${created.tracks.length} tracks)`
      );
      if (created.tracks.length >= 2) {
        void refreshPlaylistVibeNote(created.id);
      }
    },
    [playlists, showNotice, triggerPlaylistUpdateFlash, refreshPlaylistVibeNote]
  );

  const handleDropTrackToNewPlaylist = useCallback(
    (track: Track) => {
      handleDropTracksToNewPlaylist([track]);
    },
    [handleDropTracksToNewPlaylist]
  );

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
    void player.refreshCatalog().then((all) => setCatalog(all));
    showNotice(`Disconnected ${provider.descriptor.name}`);
  };

  const handleSetExternalSourceConnected = useCallback(
    (
      providerId: 'soundcloud' | 'bandcamp-local',
      connected: boolean,
      accountLabel?: string
    ) => {
      const provider = player.getProvider(providerId);
      if (provider instanceof DesktopProxyServiceStub) {
        provider.markExternalConnected(connected, accountLabel);
        void player.refreshCatalog().then((all) => setCatalog(all));
      }
    },
    [player]
  );

  const handleSyncExternalSourceTracks = useCallback(
    (
      providerId: 'soundcloud' | 'bandcamp-local',
      tracks: Track[],
      accountLabel?: string
    ) => {
      const provider = player.getProvider(providerId);
      if (provider instanceof DesktopProxyServiceStub) {
        provider.ingestExternalTracks(tracks, accountLabel);
        void player.refreshCatalog().then((all) => setCatalog(all));
      }
    },
    [player]
  );

  // Check if a SoundCloud OAuth session is already active on load so it appears in Connected Sources immediately
  useEffect(() => {
    let cancelled = false;
    void fetch('/api/auth/soundcloud/status', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { connected?: boolean; username?: string | null } | null) => {
        if (cancelled || !data?.connected) return;
        handleSetExternalSourceConnected(
          'soundcloud',
          true,
          data.username ? `@${data.username}` : 'OAuth'
        );
      })
      .catch(() => {
        // Ignore when offline or running in static preview
      });
    return () => {
      cancelled = true;
    };
  }, [handleSetExternalSourceConnected]);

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

  // Main view tracks stay completely undisturbed while searching in the search bar dropdown
  const displayedTracks = useMemo(() => {
    if (activeTab === 'images') {
      return catalog.filter((t) => t.mediaKind === 'image');
    }
    if (activePlaylist) {
      return activePlaylist.tracks;
    }
    return sourceFilterId ? player.getTracksForSource(sourceFilterId) : catalog;
  }, [activeTab, activePlaylist, sourceFilterId, catalog, player]);

  // Live dropdown matches listed directly beneath the search bar without disturbing the interface or queue
  const searchDropdownMatches = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return [];
    if (activeTab === 'images') {
      const imgs = catalog.filter((t) => t.mediaKind === 'image');
      return searchTracksSmart(imgs, q, 60);
    }
    const playableCatalog = catalog.filter((t) => t.mediaKind !== 'image');
    const localHits = searchTracksSmart(playableCatalog, q, 60);
    if (!searchResults || searchResults.length === 0) {
      return localHits;
    }
    const remotePlayable = searchResults.filter((t) => t.mediaKind !== 'image');
    return deduplicateTracks([...localHits, ...remotePlayable]).slice(0, 80);
  }, [searchQuery, searchResults, activeTab, catalog]);

  const sourceFilterLabel = sourceFilterId
    ? player.getProvider(sourceFilterId)?.descriptor.name ?? null
    : null;

  const currentTrack = queueSnap.current;

  useEffect(() => {
    if (!audioSnap.bgVideoActive && !ytSnap.backgroundVisualOnly) {
      setBgVideoExpanded(false);
    }
  }, [audioSnap.bgVideoActive, ytSnap.backgroundVisualOnly]);

  // Automatically start a taste-matched song on launch (streaming first if checked, then local) and pop up the reason message
  useEffect(() => {
    if (listeningAutoStartedRef.current) return;
    if (catalog.length === 0) return;
    const timer = window.setTimeout(() => {
      if (listeningAutoStartedRef.current) return;
      const snap = player.queue.getSnapshot();
      const aSnap = engine.getSnapshot();
      const ySnap = player.youtube.getSnapshot();
      if (snap.current || aSnap.playing || ySnap.active) {
        listeningAutoStartedRef.current = true;
        return;
      }
      const pick = pickTrackForListeningPleasure(catalog, tasteProfile, listeningExcludedRef.current);
      if (!pick) return;
      listeningAutoStartedRef.current = true;
      listeningExcludedRef.current.add(pick.track.id);
      const ordered = subjectiveRandomizeTracks(
        catalog.filter((t) => isQueueMusicTrack(t)),
        tasteProfile,
        pick.track
      );
      const withoutPick = ordered.filter((t) => t.id !== pick.track.id);
      void player.playTrackList([pick.track, ...withoutPick], 0, { forceMode: 'playlist' });
      setListeningPopup(pick);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [catalog, tasteProfile, player, engine]);

  // Match any attached Jam message for the currently playing track so the title slot can blink between title & message
  const currentTrackAttachedMessage = useMemo(() => {
    if (!currentTrack) return null;
    const curMk = currentTrack.matchKey || computeMatchKey(currentTrack.title, currentTrack.artist).key;
    const curTitleLower = currentTrack.title.toLowerCase();

    if (activePlayingAttachedMsg) {
      if (
        activePlayingAttachedMsg.trackId === currentTrack.id ||
        (curMk && activePlayingAttachedMsg.matchKey === curMk) ||
        activePlayingAttachedMsg.title === curTitleLower
      ) {
        return activePlayingAttachedMsg.text;
      }
    }

    const activeQueueList = activeJam ? jamQueue : localJamQueue;
    const matched = activeQueueList.find(
      (q) =>
        !q.greyedOut &&
        Boolean(q.attachedMessage?.trim()) &&
        ((curMk && q.matchKey && q.matchKey === curMk) ||
          q.title.toLowerCase() === curTitleLower)
    );
    return matched?.attachedMessage?.trim() || null;
  }, [currentTrack, activePlayingAttachedMsg, activeJam, jamQueue, localJamQueue]);

  useEffect(() => {
    const blinkSec = socialSettings.titleMessageBlinkSeconds ?? 3;
    setShowBlinkedMsg(false);
    if (!currentTrackAttachedMessage || blinkSec <= 0) return;
    const id = window.setInterval(() => {
      setShowBlinkedMsg((prev) => !prev);
    }, Math.max(1, blinkSec) * 1000);
    return () => window.clearInterval(id);
  }, [currentTrack?.id, currentTrackAttachedMessage, socialSettings.titleMessageBlinkSeconds]);

  // Auto-dismiss transient peer arrival banners after 9s so desktop notifications stay clean
  useEffect(() => {
    if (!liveAlertBanner || liveAlertBanner.actionKind !== 'open-jams') return;
    const bannerId = liveAlertBanner.id;
    const t = window.setTimeout(() => {
      setLiveAlertBanner((cur) => (cur?.id === bannerId ? null : cur));
    }, 9000);
    return () => window.clearTimeout(t);
  }, [liveAlertBanner]);

  const currentIsFav = currentTrack ? playlists.isFavorite(currentTrack.id) : false;
  const ytIsPrimary = ytSnap.active && !ytSnap.backgroundVisualOnly;
  const effectivePlaying = ytIsPrimary ? ytSnap.playing : audioSnap.playing;
  const progressValue =
    timePos.duration > 0 ? Math.min(1000, Math.round((timePos.currentTime / timePos.duration) * 1000)) : 0;

  const compactChameleon = socialSettings.chameleonEnabled && socialSettings.chameleonCompact;

  // Keep latest transport callbacks accessible to Windows Taskbar Preview buttons & OS Media Session
  const taskbarTransportRef = useRef({
    togglePlayPause: () => {},
    prev: () => {},
    next: () => {},
    toggleMute: () => {},
  });
  taskbarTransportRef.current = {
    togglePlayPause: () => {
      if (currentTrack) {
        void player.togglePlayPause();
      } else if (displayedTracks.length > 0) {
        void player.playTrack(displayedTracks[0]);
      }
    },
    prev: () => {
      void player.prev();
    },
    next: () => {
      void player.next();
    },
    toggleMute: () => {
      player.setMuted(!audioSnap.muted);
    },
  };

  // Receive clicks from the native Windows Taskbar thumbnail preview toolbar (Previous / Play-Pause / Next / Mute)
  useEffect(() => {
    const onTaskbarTransport = (ev: Event) => {
      const action = (ev as CustomEvent<{ action?: string }>).detail?.action;
      if (action === 'prev') taskbarTransportRef.current.prev();
      else if (action === 'toggle') taskbarTransportRef.current.togglePlayPause();
      else if (action === 'next') taskbarTransportRef.current.next();
      else if (action === 'mute') taskbarTransportRef.current.toggleMute();
    };
    window.addEventListener('fazer:taskbar-transport', onTaskbarTransport);
    return () => window.removeEventListener('fazer:taskbar-transport', onTaskbarTransport);
  }, []);

  // Hands-free Voice Commands for Mobile & Home listening
  const [voiceGuideOpen, setVoiceGuideOpen] = useState(false);
  const [voiceBlockedPrompt, setVoiceBlockedPrompt] = useState<{
    label: string;
    onRetry: () => void;
  } | null>(null);

  // Unlock AudioContext & idle media decks on the very first click/tap/key press
  // so hands-free voice commands like "play" are never blocked by browser autoplay rules.
  useEffect(() => {
    const unlockOnce = () => {
      engine.unlockFromUserGesture?.();
      window.removeEventListener('pointerdown', unlockOnce, true);
      window.removeEventListener('keydown', unlockOnce, true);
    };
    window.addEventListener('pointerdown', unlockOnce, { capture: true, passive: true });
    window.addEventListener('keydown', unlockOnce, { capture: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockOnce, true);
      window.removeEventListener('keydown', unlockOnce, true);
    };
  }, [engine]);

  const voiceStateRef = useRef({
    currentTrack,
    effectivePlaying,
    displayedTracks,
    catalog,
    savedPlaylists,
    queueUpNext: queueSnap.upNext,
    queueMode: queueSnap.mode,
    repeatMode: queueSnap.repeatMode,
    timePos,
    audioSnap,
    sourceFilterId,
    selectedArtist,
    selectedAlbum,
    socialSettings,
    compactChameleon,
    sidebarRandomizerPrefs,
    applySonicPrefs: null as
      | ((nextAllowedTypes: SpecificSonicTrackType[], nextUseSonic: boolean) => void)
      | null,
    enterReducedChameleon: null as (() => void) | null,
    exitChameleonToFullUi: null as (() => void) | null,
  });
  voiceStateRef.current = {
    ...voiceStateRef.current,
    currentTrack,
    effectivePlaying,
    displayedTracks,
    catalog,
    savedPlaylists,
    queueUpNext: queueSnap.upNext,
    queueMode: queueSnap.mode,
    repeatMode: queueSnap.repeatMode,
    timePos,
    audioSnap,
    sourceFilterId,
    selectedArtist,
    selectedAlbum,
    socialSettings,
    compactChameleon,
    sidebarRandomizerPrefs,
  };

  const isAutoplayBlockedErr = (err: unknown): boolean => {
    const name = err instanceof Error ? err.name : '';
    const msg = err instanceof Error ? err.message : String(err ?? '');
    return (
      name === 'NotAllowedError' ||
      /notallowederror|user didn't interact|autoplay|gesture/i.test(msg)
    );
  };

  const handleVoiceCommand = useCallback(
    (action: VoiceCommandAction) => {
      const st = voiceStateRef.current;
      setVoiceBlockedPrompt(null);

      const triggerPlayTrack = (track: Track, labelPrefix = 'Voice: Playing') => {
        showNotice(`${labelPrefix} "${track.title}" — ${track.artist}`, 'info');
        void player
          .playTrack(track, { rethrowAutoplayError: true })
          .then(() => {
            setVoiceBlockedPrompt(null);
          })
          .catch((err) => {
            if (isAutoplayBlockedErr(err)) {
              setVoiceBlockedPrompt({
                label: `Tap to play "${track.title}"`,
                onRetry: () => {
                  engine.unlockFromUserGesture?.();
                  setVoiceBlockedPrompt(null);
                  void player.playTrack(track);
                },
              });
              showNotice('Browser paused autoplay — tap the button in the voice bar to start audio.', 'warning');
            }
          });
      };

      switch (action.type) {
        case 'play_resume': {
          if (st.currentTrack) {
            if (st.effectivePlaying) {
              showNotice(`Voice: Already playing "${st.currentTrack.title}"`, 'info');
            } else {
              const resumingTitle = st.currentTrack.title;
              void player
                .togglePlayPause()
                .then(() => {
                  setVoiceBlockedPrompt(null);
                  showNotice(`Voice: Resumed "${resumingTitle}"`, 'info');
                })
                .catch((err) => {
                  if (isAutoplayBlockedErr(err)) {
                    setVoiceBlockedPrompt({
                      label: `Tap to resume "${resumingTitle}"`,
                      onRetry: () => {
                        engine.unlockFromUserGesture?.();
                        setVoiceBlockedPrompt(null);
                        void player.togglePlayPause();
                      },
                    });
                    showNotice('Browser blocked hands-free resume — tap the voice bar button to allow audio.', 'warning');
                  } else {
                    showNotice(`Voice: Could not resume "${resumingTitle}".`, 'warning');
                  }
                });
            }
            break;
          }

          // Pick the best playable (non-image) track from current view -> queue -> full catalog -> playlists
          const fallbackTrack =
            st.displayedTracks.find((t) => t.mediaKind !== 'image') ??
            st.queueUpNext.find((t) => t.mediaKind !== 'image') ??
            st.catalog.find((t) => t.mediaKind !== 'image') ??
            st.savedPlaylists.flatMap((p) => p.tracks).find((t) => t.mediaKind !== 'image') ??
            null;

          if (fallbackTrack) {
            triggerPlayTrack(fallbackTrack);
          } else {
            showNotice('Voice: No playable tracks loaded yet — import files or connect a source.', 'warning');
          }
          break;
        }
        case 'play_query': {
          const q = action.query.trim();
          if (!q) break;
          const allQueries =
            action.alternatives && action.alternatives.length > 0 ? action.alternatives : [q];

          // Build combined playable pool (preferring active source filter first, then full catalog + playlists)
          const filteredPool = st.sourceFilterId
            ? st.catalog.filter((t) => t.sourceId === st.sourceFilterId && t.mediaKind !== 'image')
            : st.catalog.filter((t) => t.mediaKind !== 'image');

          const playlistTracksPool = st.savedPlaylists
            .flatMap((p) => p.tracks)
            .filter((t) => t.mediaKind !== 'image');

          const fullPoolMap = new Map<string, Track>();
          for (const t of st.catalog) {
            if (t.mediaKind !== 'image' && !fullPoolMap.has(t.id)) fullPoolMap.set(t.id, t);
          }
          for (const t of playlistTracksPool) {
            if (!fullPoolMap.has(t.id)) fullPoolMap.set(t.id, t);
          }
          const fullPool = Array.from(fullPoolMap.values());

          // Check playlist name match too (e.g. "play Favorites", "play chill playlist")
          const explicitPlaylistAsk = /\bplaylist\b/i.test(q);
          const playlistMatch = findBestVoicePlaylistMatch(st.savedPlaylists, allQueries);

          // Fuzzy + phonetic + multi-alternative track search (filtered source first, then full library)
          let voiceMatches = findBestVoiceTrackMatches(filteredPool, allQueries, 25);
          if (
            (voiceMatches.length === 0 || voiceMatches[0].score < 60) &&
            fullPool.length > filteredPool.length
          ) {
            const globalMatches = findBestVoiceTrackMatches(fullPool, allQueries, 25);
            if (
              globalMatches.length > 0 &&
              (voiceMatches.length === 0 || globalMatches[0].score > voiceMatches[0].score + 10)
            ) {
              voiceMatches = globalMatches;
            }
          }

          // If a playlist matches cleanly and either was explicitly requested or outscores track hits, play it
          if (
            playlistMatch &&
            (explicitPlaylistAsk ||
              voiceMatches.length === 0 ||
              playlistMatch.score >= Math.max(165, (voiceMatches[0]?.score ?? 0) + 15))
          ) {
            const plTracks = playlistMatch.playlist.tracks.filter((t) => t.mediaKind !== 'image');
            if (plTracks.length > 0) {
              showNotice(
                `Voice: Playing playlist "${playlistMatch.playlist.name}" (${plTracks.length} tracks)`,
                'info'
              );
              void player.playTrackList(plTracks, 0, { rethrowAutoplayError: true }).catch((err) => {
                if (isAutoplayBlockedErr(err)) {
                  setVoiceBlockedPrompt({
                    label: `Tap to play "${playlistMatch.playlist.name}"`,
                    onRetry: () => {
                      engine.unlockFromUserGesture?.();
                      setVoiceBlockedPrompt(null);
                      void player.playTrackList(plTracks, 0);
                    },
                  });
                }
              });
              break;
            }
          }

          if (voiceMatches.length > 0) {
            const top = voiceMatches[0].track;
            triggerPlayTrack(top);
          } else {
            // Fall back to live remote discovery sources (trying primary then best alternative)
            showNotice(`Voice: Searching connected sources for "${q}"…`, 'info');
            void (async () => {
              let remote: Track[] = [];
              for (const candidateQ of allQueries.slice(0, 2)) {
                const res = await player.searchRemoteSources(candidateQ, st.sourceFilterId);
                if (res.length > 0) {
                  remote = res;
                  break;
                }
              }
              if (remote.length === 0 && st.sourceFilterId) {
                remote = await player.searchRemoteSources(q, null);
              }
              const playable = remote.filter((t) => t.mediaKind !== 'image');
              if (playable.length > 0) {
                const ranked = findBestVoiceTrackMatches(playable, allQueries, 5);
                const pick = ranked[0]?.track ?? playable[0];
                triggerPlayTrack(pick);
              } else {
                setActiveTab('library');
                setSearchQuery(q);
                showNotice(`Voice: No playable tracks found for "${q}".`, 'warning');
              }
            })();
          }
          break;
        }
        case 'search': {
          const allQueries =
            action.alternatives && action.alternatives.length > 0
              ? action.alternatives
              : [action.query];
          // Pick whichever speech alternative best matches tracks in the user's library
          const matched = findBestVoiceTrackMatches(st.catalog, allQueries, 1);
          const bestSearchText =
            matched.length > 0 && matched[0].score >= 85
              ? matched[0].matchedQuery
              : action.query;
          setActiveTab('library');
          setSearchQuery(bestSearchText);
          showNotice(`Voice: Searching for "${bestSearchText}"`, 'info');
          break;
        }
        case 'clear_search': {
          setSearchQuery('');
          showNotice('Voice: Cleared search', 'info');
          break;
        }
        case 'stop': {
          player.stopPlayback();
          showNotice('Voice: Stopped playback', 'info');
          break;
        }
        case 'pause': {
          if (st.effectivePlaying) {
            void player.togglePlayPause();
            showNotice('Voice: Paused', 'info');
          } else {
            showNotice('Voice: Already paused', 'info');
          }
          break;
        }
        case 'fade_out': {
          const dur = player.fadeOutCurrent(action.seconds);
          showNotice(`Voice: Fading out current track (${dur.toFixed(1)}s)`, 'info');
          break;
        }
        case 'fade_in_next': {
          void player.fadeInNext(action.seconds).then((nextTrack) => {
            if (nextTrack) {
              showNotice(`Voice: Fading in "${nextTrack.title}"`, 'info');
            } else {
              showNotice('Voice: No upcoming track in queue to fade in.', 'warning');
            }
          });
          break;
        }
        case 'next': {
          void player.next();
          showNotice('Voice: Next track', 'info');
          break;
        }
        case 'skip': {
          void player.next(false);
          showNotice('Voice: Skipped track', 'info');
          break;
        }
        case 'previous': {
          void player.prev();
          showNotice('Voice: Previous track', 'info');
          break;
        }
        case 'back': {
          if (st.timePos.currentTime <= 2) {
            void player.prev();
            showNotice('Voice: Previous track', 'info');
          } else {
            const target = Math.max(0, st.timePos.currentTime - action.seconds);
            player.seek(target);
            showNotice(`Voice: Back ${action.seconds}s`, 'info');
          }
          break;
        }
        case 'forward': {
          if (st.timePos.duration > 0) {
            const target = Math.min(
              Math.max(0, st.timePos.duration - 0.5),
              st.timePos.currentTime + action.seconds
            );
            player.seek(target);
            showNotice(`Voice: Forward ${action.seconds}s`, 'info');
          }
          break;
        }
        case 'mute': {
          player.setMuted(true);
          showNotice('Voice: Muted', 'info');
          break;
        }
        case 'unmute': {
          player.setMuted(false);
          showNotice('Voice: Unmuted', 'info');
          break;
        }
        case 'volume_up': {
          const nextVol = Math.min(1, Math.round((st.audioSnap.volume + 0.15) * 100) / 100);
          player.setMuted(false);
          player.setVolume(nextVol);
          saveSettings({ volume: nextVol });
          showNotice(`Voice: Volume ${Math.round(nextVol * 100)}%`, 'info');
          break;
        }
        case 'volume_down': {
          const nextVol = Math.max(0.05, Math.round((st.audioSnap.volume - 0.15) * 100) / 100);
          player.setVolume(nextVol);
          saveSettings({ volume: nextVol });
          showNotice(`Voice: Volume ${Math.round(nextVol * 100)}%`, 'info');
          break;
        }
        case 'set_shuffle': {
          const targetMode: PlayMode =
            action.mode === 'on'
              ? 'random'
              : action.mode === 'off'
                ? 'playlist'
                : action.mode === 'sources'
                  ? 'sources'
                  : st.queueMode === 'random'
                    ? 'playlist'
                    : 'random';
          player.setMode(targetMode);
          const modeLabel =
            targetMode === 'random'
              ? 'Shuffle ON'
              : targetMode === 'sources'
                ? 'All Sources Shuffle'
                : 'Shuffle OFF (In Order)';
          showNotice(`Voice: ${modeLabel}`, 'info');
          break;
        }
        case 'set_loop': {
          if (action.mode === 'off') {
            handleSetRepeatMode('off');
            showNotice('Voice: Loop OFF', 'info');
          } else if (action.mode === 'one') {
            handleSetRepeatMode('one');
            showNotice('Voice: Loop One (current track)', 'info');
          } else if (action.mode === 'all') {
            handleSetRepeatMode('all');
            showNotice('Voice: Loop All', 'info');
          } else if (action.mode === 'forever') {
            if (st.repeatMode === 'off') handleSetRepeatMode('all');
            handleSetLoopCount(0);
            showNotice('Voice: Loop Forever (∞)', 'info');
          } else if (action.mode === 'count') {
            const count = Math.max(1, Math.min(99, action.count ?? 2));
            if (st.repeatMode === 'off') handleSetRepeatMode('all');
            handleSetLoopCount(count);
            showNotice(`Voice: Loop ${count}×`, 'info');
          } else {
            const nextMode: RepeatMode =
              st.repeatMode === 'off' ? 'all' : st.repeatMode === 'all' ? 'one' : 'off';
            handleSetRepeatMode(nextMode);
            showNotice(
              `Voice: Loop ${nextMode === 'off' ? 'OFF' : nextMode === 'one' ? 'One' : 'All'}`,
              'info'
            );
          }
          break;
        }
        case 'set_genre': {
          if (!action.genreQuery) {
            st.applySonicPrefs?.([], true);
            showNotice('Voice: Genre filter cleared — All Music', 'info');
            break;
          }
          const matched = matchSpokenGenreToSonicType(action.genreQuery);
          if (!matched) {
            showNotice(`Voice: Didn't recognize genre "${action.genreQuery}". Try Ambient, New Age, Electronica, Techno, or House.`, 'warning');
            break;
          }
          if (matched.type === 'all') {
            st.applySonicPrefs?.([], true);
            showNotice('Voice: Genre filter cleared — All Music', 'info');
          } else {
            st.applySonicPrefs?.([matched.type], true);
            showNotice(`Voice: Genre set to ${matched.label} (True Sonic Detection ON)`, 'info');
          }
          break;
        }
        case 'play_album':
        case 'queue_album': {
          const playableCatalog = st.catalog.filter((t) => t.mediaKind !== 'image');
          let albumTracks: Track[] = [];
          let albumTitle = '';
          let albumArtist = '';

          if (action.query && action.query.trim()) {
            const queries =
              action.alternatives && action.alternatives.length > 0
                ? action.alternatives
                : [action.query];
            const albMatch = findBestVoiceAlbumMatch(playableCatalog, queries);
            if (albMatch) {
              albumTracks = albMatch.tracks;
              albumTitle = albMatch.album;
              albumArtist = albMatch.artist;
            }
          } else {
            const refAlbum = (st.selectedAlbum || st.currentTrack?.album || '').trim();
            if (refAlbum && !/^(singles\s*&\s*loose\s*tracks|local\s*imports|unknown\s*album)$/i.test(refAlbum)) {
              const lowerAlb = refAlbum.toLowerCase();
              albumTracks = playableCatalog.filter(
                (t) => (t.album || '').trim().toLowerCase() === lowerAlb
              );
              albumTitle = refAlbum;
              albumArtist = albumTracks[0]?.artist || st.currentTrack?.artist || 'Unknown Artist';
            }
          }

          if (albumTracks.length === 0) {
            showNotice(
              action.query
                ? `Voice: Could not find album "${action.query}".`
                : 'Voice: No active album found to play in full.',
              'warning'
            );
            break;
          }

          if (action.type === 'queue_album') {
            for (let i = albumTracks.length - 1; i >= 0; i--) {
              player.queueUpNext(albumTracks[i]);
            }
            showNotice(
              `Voice: Queued entire album "${albumTitle}" (${albumTracks.length} tracks)`,
              'info'
            );
          } else {
            handleVisitArtist(albumArtist, albumTitle);
            showNotice(
              `Voice: Playing entire album "${albumTitle}" (${albumTracks.length} tracks)`,
              'info'
            );
            void player.playTrackList(albumTracks, 0, { rethrowAutoplayError: true }).catch((err) => {
              if (isAutoplayBlockedErr(err)) {
                setVoiceBlockedPrompt({
                  label: `Tap to play album "${albumTitle}"`,
                  onRetry: () => {
                    engine.unlockFromUserGesture?.();
                    setVoiceBlockedPrompt(null);
                    void player.playTrackList(albumTracks, 0);
                  },
                });
              }
            });
          }
          break;
        }
        case 'play_title_track': {
          const playableCatalog = st.catalog.filter((t) => t.mediaKind !== 'image');
          let chosen: Track | null = null;

          if (action.query && action.query.trim()) {
            const queries =
              action.alternatives && action.alternatives.length > 0
                ? action.alternatives
                : [action.query];
            const titleMatch = findBestVoiceTitleTrackMatch(playableCatalog, queries);
            chosen = titleMatch?.track ?? null;
          } else {
            const refAlbum = (st.selectedAlbum || st.currentTrack?.album || '').trim();
            if (refAlbum) {
              const lowerAlb = refAlbum.toLowerCase();
              const sameAlbum = playableCatalog.filter(
                (t) => (t.album || '').trim().toLowerCase() === lowerAlb
              );
              chosen =
                sameAlbum.find((t) => (t.title || '').trim().toLowerCase() === lowerAlb) ??
                sameAlbum.find((t) => (t.title || '').toLowerCase().includes(lowerAlb)) ??
                st.currentTrack ??
                sameAlbum[0] ??
                null;
            } else {
              chosen = st.currentTrack;
            }
          }

          if (!chosen) {
            showNotice(
              action.query
                ? `Voice: Could not find title track "${action.query}".`
                : 'Voice: No active album title track found.',
              'warning'
            );
            break;
          }
          // Play strictly this single/title track without replacing the queue with the full album
          player.queue.bumpAndPlayNow(chosen);
          triggerPlayTrack(chosen, 'Voice: Playing title track only —');
          break;
        }
        case 'exclude_queue': {
          if (action.scope === 'clear_exclusions') {
            const cleared = player.clearQueueExclusions();
            showNotice(
              cleared > 0
                ? `Voice: Cleared ${cleared} queue exclusion ${cleared === 1 ? 'rule' : 'rules'}`
                : 'Voice: No active queue exclusions to clear',
              'info'
            );
            break;
          }
          if (action.scope === 'clear_queue') {
            player.clearQueue();
            showNotice('Voice: Cleared upcoming queue', 'info');
            break;
          }
          if (action.scope === 'current') {
            if (!st.currentTrack) {
              showNotice('Voice: No active track to exclude from queue.', 'warning');
              break;
            }
            const excludedTitle = st.currentTrack.title;
            void player.excludeTrackFromQueue(st.currentTrack.id, { advanceIfCurrent: true }).then(() => {
              showNotice(`Voice: Excluded "${excludedTitle}" from queue`, 'info');
            });
            break;
          }
          if (action.scope === 'artist') {
            const targetArtist = (action.target || st.currentTrack?.artist || '').trim();
            if (!targetArtist) {
              showNotice('Voice: Specify an artist or play a track to exclude its artist.', 'warning');
              break;
            }
            const { artistLabel, removedCount } = player.excludeArtistFromQueue(targetArtist);
            if (
              st.currentTrack &&
              st.currentTrack.artist.trim().toLowerCase().includes(targetArtist.toLowerCase())
            ) {
              void player.next(false);
            }
            showNotice(
              `Voice: Excluded artist "${artistLabel}" from queue (${removedCount} removed)`,
              'info'
            );
            break;
          }
          if (action.scope === 'genre' && action.target) {
            const genreHit = matchSpokenGenreToSonicType(action.target);
            if (genreHit && genreHit.type !== 'all') {
              const { removedCount } = player.excludeGenreFromQueue(genreHit.type);
              showNotice(
                `Voice: Excluded ${genreHit.label} from queue (${removedCount} removed)`,
                'info'
              );
            } else {
              showNotice(`Voice: Unrecognized genre "${action.target}" to exclude.`, 'warning');
            }
            break;
          }
          if (action.scope === 'query' && action.target) {
            const genreHit = matchSpokenGenreToSonicType(action.target);
            if (genreHit && genreHit.type !== 'all') {
              const { removedCount } = player.excludeGenreFromQueue(genreHit.type);
              showNotice(
                `Voice: Excluded ${genreHit.label} from queue (${removedCount} removed)`,
                'info'
              );
              break;
            }
            const trackHits = findBestVoiceTrackMatches(st.catalog, [action.target], 5);
            if (trackHits.length > 0) {
              const top = trackHits[0].track;
              void player.excludeTrackFromQueue(top.id, { advanceIfCurrent: true }).then(() => {
                showNotice(`Voice: Excluded "${top.title}" from queue`, 'info');
              });
            } else {
              const { artistLabel, removedCount } = player.excludeArtistFromQueue(action.target);
              showNotice(
                `Voice: Excluded "${artistLabel}" from queue (${removedCount} removed)`,
                'info'
              );
            }
          }
          break;
        }
        case 'ui_mode': {
          switch (action.mode) {
            case 'split':
              setLibraryViewLayout('split');
              try {
                localStorage.setItem('fazer_library_layout_v1', 'split');
              } catch {
                // Ignore storage quota errors
              }
              setActiveTab('library');
              showNotice('Voice: Split Library layout', 'info');
              break;
            case 'classic':
              setLibraryViewLayout('classic');
              try {
                localStorage.setItem('fazer_library_layout_v1', 'classic');
              } catch {
                // Ignore storage quota errors
              }
              setActiveTab('library');
              showNotice('Voice: Classic Library layout', 'info');
              break;
            case 'glass_on':
              handleUpdateSocialSettings({
                chameleonEnabled: true,
                chameleonClickThrough: true,
              });
              showNotice('Voice: Chameleon Glass ON (Click-Through enabled)', 'info');
              break;
            case 'glass_off':
            case 'full_ui':
            case 'dual_hud_off':
              st.exitChameleonToFullUi?.();
              showNotice('Voice: Returned to Full UI', 'info');
              break;
            case 'compact':
            case 'dual_hud_on':
              st.enterReducedChameleon?.();
              showNotice('Voice: Compact Dual HUD ON', 'info');
              break;
            case 'dual_hud_toggle':
              if (st.compactChameleon) {
                st.exitChameleonToFullUi?.();
                showNotice('Voice: Dual HUD OFF (Full UI)', 'info');
              } else {
                st.enterReducedChameleon?.();
                showNotice('Voice: Dual HUD ON', 'info');
              }
              break;
            case 'click_through_on':
              handleUpdateSocialSettings({ chameleonClickThrough: true });
              showNotice('Voice: Click-Through ON', 'info');
              break;
            case 'click_through_off':
              handleUpdateSocialSettings({ chameleonClickThrough: false });
              showNotice('Voice: Click-Through OFF', 'info');
              break;
            case 'work':
              handleUpdateSocialSettings({ workPlayMode: 'work' });
              showNotice('Voice: Work Mode', 'info');
              break;
            case 'play':
              handleUpdateSocialSettings({ workPlayMode: 'play' });
              showNotice('Voice: Play Mode', 'info');
              break;
            case 'tab_library':
              setActiveTab('library');
              showNotice('Voice: Opened Library', 'info');
              break;
            case 'tab_visualizer':
              setActiveTab('visualizer');
              showNotice('Voice: Opened Visualizer', 'info');
              break;
            case 'tab_sources':
              setActiveTab('sources');
              showNotice('Voice: Opened Sources', 'info');
              break;
            case 'tab_jams':
              setActiveTab('jams');
              showNotice('Voice: Opened Jams & Social', 'info');
              break;
            case 'tab_images':
              setActiveTab('images');
              showNotice('Voice: Opened Images', 'info');
              break;
            case 'tab_dossier':
              setActiveTab('dossier');
              showNotice('Voice: Opened Dossier', 'info');
              break;
            case 'settings':
              setSettingsOpen(true);
              showNotice('Voice: Opened Settings', 'info');
              break;
          }
          break;
        }
        case 'snap_window': {
          const targetEdge: WindowSnapEdge = action.edge;
          setSnapEdge(targetEdge);
          void snapNativeWindowEdge(targetEdge);
          showNotice(
            targetEdge === 'none'
              ? 'Voice: Window unsnapped (centered)'
              : `Voice: Snapped window to ${targetEdge} edge`,
            'info'
          );
          break;
        }
      }
    },
    [
      engine,
      player,
      showNotice,
      handleSetRepeatMode,
      handleSetLoopCount,
      handleVisitArtist,
      handleUpdateSocialSettings,
    ]
  );

  const voiceCommands = useVoiceCommandListener({
    language: socialSettings.uiLanguage ?? 'en',
    onCommand: handleVoiceCommand,
    onBeforeStart: () => engine.unlockFromUserGesture?.(),
    onStatusNotice: (msg, tone) => showNotice(msg, tone),
  });

  useEffect(() => {
    if (!voiceCommands.listening || !voiceCommands.duckAudioWhileListening) return;
    engine.setMusicDucked(true);
    const ytActive = player.youtube.getSnapshot().active;
    const baseVol = voiceStateRef.current.audioSnap.volume;
    if (ytActive) {
      player.youtube.setVolume(Math.min(0.2, baseVol * 0.25));
    }
    return () => {
      engine.setMusicDucked(false);
      if (player.youtube.getSnapshot().active) {
        player.youtube.setVolume(voiceStateRef.current.audioSnap.volume);
      }
    };
  }, [engine, player, voiceCommands.listening, voiceCommands.duckAudioWhileListening]);

  // Push live Play/Pause/Mute icons + taskbar progress + track metadata to Windows Taskbar & OS Media Session
  const taskbarSecondBucket = Math.floor(timePos.currentTime);
  useEffect(() => {
    const title = currentTrack?.title ?? '';
    const artist = currentTrack?.artist ?? '';
    void syncNativeTaskbarTransport({
      playing: effectivePlaying,
      muted: audioSnap.muted,
      currentTime: timePos.currentTime,
      duration: timePos.duration,
      title,
      artist,
    });
    const retryTimer = window.setTimeout(() => {
      void syncNativeTaskbarTransport({
        playing: effectivePlaying,
        muted: audioSnap.muted,
        currentTime: timePos.currentTime,
        duration: timePos.duration,
        title,
        artist,
      });
    }, 650);

    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      try {
        if (typeof MediaMetadata !== 'undefined' && currentTrack) {
          navigator.mediaSession.metadata = new MediaMetadata({
            title: currentTrack.title,
            artist: currentTrack.artist || socialSettings.brandName,
            album: currentTrack.album || '',
            artwork: currentTrack.artworkUrl
              ? [{ src: currentTrack.artworkUrl, sizes: '512x512', type: 'image/png' }]
              : [],
          });
        }
        navigator.mediaSession.playbackState = effectivePlaying ? 'playing' : 'paused';
        navigator.mediaSession.setActionHandler('play', () => taskbarTransportRef.current.togglePlayPause());
        navigator.mediaSession.setActionHandler('pause', () => taskbarTransportRef.current.togglePlayPause());
        navigator.mediaSession.setActionHandler('previoustrack', () => taskbarTransportRef.current.prev());
        navigator.mediaSession.setActionHandler('nexttrack', () => taskbarTransportRef.current.next());
      } catch {
        // Ignore browser/WebView MediaSession restrictions
      }
    }

    return () => window.clearTimeout(retryTimer);
  }, [
    effectivePlaying,
    audioSnap.muted,
    taskbarSecondBucket,
    timePos.duration,
    currentTrack?.id,
    currentTrack?.title,
    currentTrack?.artist,
    currentTrack?.album,
    currentTrack?.artworkUrl,
    socialSettings.brandName,
  ]);

  // Passive live acoustic fingerprint learner: analyzes real audio FFT & waveform energy
  // while tracks play so mislabeled Ambient / Electronic / Spoken tracks auto-correct with zero overhead
  const liveSonicSamplerRef = useRef<LiveSonicSampler | null>(null);
  useEffect(() => {
    if (
      !effectivePlaying ||
      !currentTrack ||
      ytIsPrimary ||
      currentTrack.mediaKind === 'video' ||
      currentTrack.mediaKind === 'image' ||
      currentTrack.youtubeVideoId
    ) {
      return;
    }
    if (!liveSonicSamplerRef.current) {
      liveSonicSamplerRef.current = new LiveSonicSampler();
    }
    const sampler = liveSonicSamplerRef.current;
    const freq = new Uint8Array(128);
    const wave = new Uint8Array(128);
    const interval = window.setInterval(() => {
      try {
        engine.getAnalysis(freq, wave);
        sampler.sample(currentTrack, freq, wave);
      } catch {
        // Ignore transient Web Audio read errors
      }
    }, 140);
    return () => {
      window.clearInterval(interval);
    };
  }, [effectivePlaying, currentTrack, ytIsPrimary, engine]);

  // Sources, Dossier, and Repo are accessible only from Full UI (never Reduced Chameleon)
  useEffect(() => {
    if (
      compactChameleon &&
      (activeTab === 'sources' || activeTab === 'dossier' || activeTab === 'repo')
    ) {
      setActiveTab('library');
    }
  }, [compactChameleon, activeTab]);

  const handleSelectLibraryLayout = useCallback(
    (layout: 'classic' | 'split', exitCompactAndUnlock = false) => {
      setLibraryViewLayout(layout);
      try {
        localStorage.setItem('fazer_library_layout_v1', layout);
      } catch {
        // Ignore storage quota errors
      }
      if (exitCompactAndUnlock) {
        const patch: Partial<SocialUserSettings> = {};
        if (socialSettings.chameleonCompact) {
          patch.chameleonCompact = false;
        }
        if (socialSettings.chameleonEnabled && socialSettings.chameleonClickThrough) {
          patch.chameleonClickThrough = false;
        }
        if (Object.keys(patch).length > 0) {
          handleUpdateSocialSettings(patch);
        }
        showNotice(
          layout === 'classic'
            ? 'Switched to Classic layout — UI unlocked to configure'
            : 'Switched to Split layout — UI unlocked to configure'
        );
      } else {
        showNotice(layout === 'classic' ? 'Switched to Classic layout' : 'Switched to Split layout');
      }
    },
    [
      socialSettings.chameleonCompact,
      socialSettings.chameleonEnabled,
      socialSettings.chameleonClickThrough,
      handleUpdateSocialSettings,
      showNotice,
    ]
  );

  const handleToggleLibraryLayout = () => {
    const next: 'classic' | 'split' = libraryViewLayout === 'classic' ? 'split' : 'classic';
    handleSelectLibraryLayout(
      next,
      Boolean(socialSettings.chameleonEnabled && socialSettings.chameleonClickThrough)
    );
  };

  const handlePullGlassFullscreen = useCallback(
    (layerOverride?: ChameleonLayer, clickThroughOverride?: boolean) => {
      const targetLayer = layerOverride ?? socialSettings.chameleonLayer;
      const targetClickThrough =
        clickThroughOverride ??
        (socialSettings.chameleonEnabled ? socialSettings.chameleonClickThrough : true);
      requestGlassBrowserFullscreen();
      if (!socialSettings.chameleonEnabled) {
        handleUpdateSocialSettings({
          chameleonEnabled: true,
          chameleonClickThrough: targetClickThrough,
        });
        return;
      }
      void applyNativeChameleonWindow({
        enabled: true,
        layer: targetLayer,
        clickThrough: targetClickThrough,
        pullFullscreen: true,
        interactiveRects: targetClickThrough ? collectGlassInteractiveRects() : [],
      });
      notifyGlassFullscreenActive();
    },
    [
      socialSettings.chameleonEnabled,
      socialSettings.chameleonLayer,
      socialSettings.chameleonClickThrough,
      requestGlassBrowserFullscreen,
      handleUpdateSocialSettings,
      notifyGlassFullscreenActive,
      collectGlassInteractiveRects,
    ]
  );

  const handleEnterReducedChameleon = () => {
    if (activeTab === 'sources' || activeTab === 'dossier' || activeTab === 'repo') {
      setActiveTab('library');
    }
    requestGlassBrowserFullscreen();
    if (socialSettings.chameleonEnabled) {
      handleUpdateSocialSettings({ chameleonCompact: true });
      handlePullGlassFullscreen();
    } else {
      handleUpdateSocialSettings({
        chameleonEnabled: true,
        chameleonCompact: true,
        chameleonClickThrough: true,
      });
    }
  };

  const handleExitChameleonToFullUi = useCallback(() => {
    // Preserve saved chameleonClickThrough preference so re-entering Glass remembers it
    handleUpdateSocialSettings({
      chameleonEnabled: false,
      chameleonCompact: false,
    });
  }, [handleUpdateSocialSettings]);
  voiceStateRef.current.enterReducedChameleon = handleEnterReducedChameleon;
  voiceStateRef.current.exitChameleonToFullUi = handleExitChameleonToFullUi;

  const handleGoToTrackAlbum = useCallback(
    (track: Track | null | undefined, e?: React.MouseEvent) => {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      if (!track) return;
      const freshTrack =
        catalog.find((t) => t.id === track.id) ||
        (track.matchKey ? catalog.find((t) => t.matchKey === track.matchKey) : undefined) ||
        track;
      const artistName = (freshTrack.artist || track.artist || 'Unknown Artist').trim();
      const albumName = (
        freshTrack.album ||
        track.album ||
        getTrackOriginLabel(freshTrack).primary ||
        'Singles & Loose Tracks'
      ).trim();
      if (compactChameleon) {
        handleExitChameleonToFullUi();
      }
      setMobileDrawerOpen(false);
      handleVisitArtist(artistName, albumName);
      showNotice(`Opened album: ${albumName} — ${artistName}`);
    },
    [catalog, compactChameleon, handleExitChameleonToFullUi, handleVisitArtist, showNotice]
  );

  // Unified ordered queue tracks for Shift+Click range multi-select & mass actions
  const queueOrderedTracks = useMemo(() => {
    const out: Track[] = [];
    const seen = new Set<string>();
    const pushUnique = (t: Track | null | undefined) => {
      if (!t || seen.has(t.id)) return;
      seen.add(t.id);
      out.push(t);
    };
    for (const t of queueSnap.past.slice(-3)) pushUnique(t);
    pushUnique(queueSnap.current);
    for (const t of queueSnap.upNext) pushUnique(t);
    return out;
  }, [queueSnap.past, queueSnap.current, queueSnap.upNext]);

  const selectedQueueIdSet = useMemo(() => new Set(selectedQueueIds), [selectedQueueIds]);

  const selectedQueueTracks = useMemo(() => {
    if (selectedQueueIds.length === 0) return [];
    const byId = new Map<string, Track>();
    for (const t of queueOrderedTracks) byId.set(t.id, t);
    return selectedQueueIds
      .map((id) => byId.get(id))
      .filter((t): t is Track => Boolean(t));
  }, [selectedQueueIds, queueOrderedTracks]);

  // Prune stale queue selection IDs whenever queue items change
  useEffect(() => {
    if (selectedQueueIds.length === 0) return;
    const valid = new Set(queueOrderedTracks.map((t) => t.id));
    setSelectedQueueIds((prev) => {
      const next = prev.filter((id) => valid.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [queueOrderedTracks, selectedQueueIds.length]);

  const handleQueueRowSelect = useCallback(
    (e: React.MouseEvent, track: Track, forceToggle = false) => {
      const isToggle = forceToggle || e.ctrlKey || e.metaKey || e.shiftKey;
      if (!isToggle) return false;

      e.preventDefault();
      e.stopPropagation();
      setQueueContextMenu(null);

      // Shift + Click: range selection ONLY from an active selected anchor (prevents stale range explosions)
      if (e.shiftKey && !forceToggle) {
        if (selectedQueueIds.length === 1 && selectedQueueIds[0] === track.id) {
          queueSelectionAnchorRef.current = null;
          setSelectedQueueIds([]);
          return true;
        }
        const activeAnchor =
          queueSelectionAnchorRef.current && selectedQueueIdSet.has(queueSelectionAnchorRef.current)
            ? queueSelectionAnchorRef.current
            : selectedQueueIds.length > 0
              ? selectedQueueIds[0]
              : null;

        if (activeAnchor) {
          const anchorIdx = queueOrderedTracks.findIndex((t) => t.id === activeAnchor);
          const curIdx = queueOrderedTracks.findIndex((t) => t.id === track.id);
          if (anchorIdx >= 0 && curIdx >= 0) {
            const lo = Math.min(anchorIdx, curIdx);
            const hi = Math.max(anchorIdx, curIdx);
            const rangeIds = queueOrderedTracks.slice(lo, hi + 1).map((t) => t.id);
            queueSelectionAnchorRef.current = activeAnchor;
            setSelectedQueueIds(Array.from(new Set(rangeIds)));
            return true;
          }
        }
        queueSelectionAnchorRef.current = track.id;
        setSelectedQueueIds([track.id]);
        return true;
      }

      // Ctrl/Cmd + Click or Checkbox toggle
      setSelectedQueueIds((prev) => {
        if (prev.includes(track.id)) {
          const next = prev.filter((id) => id !== track.id);
          if (next.length === 0) {
            queueSelectionAnchorRef.current = null;
          } else if (queueSelectionAnchorRef.current === track.id) {
            queueSelectionAnchorRef.current = next[next.length - 1];
          }
          return next;
        }
        queueSelectionAnchorRef.current = track.id;
        return [...prev, track.id];
      });
      return true;
    },
    [queueOrderedTracks, selectedQueueIds, selectedQueueIdSet]
  );

  const handleRemoveTracksFromQueue = useCallback(
    (tracksToRemove: Track[]) => {
      if (tracksToRemove.length === 0) return;
      const ids = Array.from(new Set(tracksToRemove.map((t) => t.id)));
      const includeCurrent = Boolean(queueSnap.current && ids.includes(queueSnap.current.id));
      const removed = player.removeTracksFromQueue(ids, { includeCurrent });
      setSelectedQueueIds((prev) => prev.filter((id) => !ids.includes(id)));
      setQueueContextMenu(null);
      if (removed > 0) {
        showNotice(
          removed === 1
            ? `Removed "${tracksToRemove[0].title}" from queue`
            : `Removed ${removed} tracks from queue`
        );
      }
    },
    [player, queueSnap.current, showNotice]
  );

  const handleDeleteQueueTracksFromLibrary = useCallback(
    async (tracksToDelete: Track[]) => {
      if (tracksToDelete.length === 0) return;
      const ids = Array.from(new Set(tracksToDelete.map((t) => t.id)));
      for (const id of ids) {
        await player.deleteTrackFromLibrary(id);
      }
      setSelectedQueueIds((prev) => prev.filter((id) => !ids.includes(id)));
      setQueueContextMenu(null);
      showNotice(
        ids.length === 1
          ? `Deleted "${tracksToDelete[0].title}" from library`
          : `Deleted ${ids.length} tracks from library`
      );
    },
    [player, showNotice]
  );

  const handleOpenQueueContextMenu = useCallback(
    (e: React.MouseEvent, track: Track) => {
      e.preventDefault();
      e.stopPropagation();
      const useGroup = selectedQueueIdSet.has(track.id) && selectedQueueTracks.length > 0;
      const targetTracks = useGroup ? selectedQueueTracks : [track];
      if (!useGroup) {
        queueSelectionAnchorRef.current = track.id;
      }
      setQueueMenuShowPlaylists(true);
      setQueueMenuCreatingList(false);
      setQueueMenuNewListName('');
      const menuH = Math.min(540, window.innerHeight - 24);
      setQueueContextMenu({
        x: Math.max(8, Math.min(e.clientX, window.innerWidth - 276)),
        y: Math.max(8, Math.min(e.clientY, window.innerHeight - menuH - 8)),
        primaryTrack: track,
        tracks: targetTracks,
      });
    },
    [selectedQueueIdSet, selectedQueueTracks]
  );

  const handleQueueDragStart = useCallback(
    (e: React.DragEvent, track: Track, source: 'queue' | 'now-playing') => {
      if (e.shiftKey) {
        e.preventDefault();
        return;
      }
      e.stopPropagation();
      const dragTracks =
        selectedQueueIdSet.has(track.id) && selectedQueueTracks.length > 1
          ? selectedQueueTracks
          : [track];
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
        // activeDraggedTrack carries drag reliably
      }
    },
    [selectedQueueIdSet, selectedQueueTracks]
  );

  // Shift+drag marquee highlighting inside the Queue list (Shift-only so normal clicks never misfire as drags)
  const handleQueueStageMouseDown = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (e.button !== 0 || !e.shiftKey) return;
      const targetEl = e.target as HTMLElement | null;
      if (!targetEl) return;
      if (
        targetEl.closest(
          'input, textarea, select, [data-queue-drag-handle="true"], [data-queue-context-menu="true"], [data-add-to-menu="true"]'
        )
      ) {
        return;
      }
      const container = queueListScrollRef.current;
      if (!container) return;
      const startRowEl = targetEl.closest<HTMLElement>('[data-queue-track-id]');
      const startTrackId = startRowEl?.dataset.queueTrackId;

      const initialRect = container.getBoundingClientRect();
      const startX = e.clientX;
      const startY = e.clientY;
      const startContentY = startY - initialRect.top + container.scrollTop;
      const orderedIds = queueOrderedTracks.map((t) => t.id);
      const idToOrderIdx = new Map<string, number>();
      orderedIds.forEach((id, i) => idToOrderIdx.set(id, i));
      let anchorIdx: number | null =
        startTrackId && idToOrderIdx.has(startTrackId)
          ? (idToOrderIdx.get(startTrackId) ?? null)
          : null;

      queueMarqueeStartRef.current = { x: startX, y: startY };
      queueMarqueeActiveRef.current = false;
      queueMarqueeBaseIdsRef.current = new Set(e.ctrlKey || e.metaKey ? selectedQueueIds : []);

      let lastClientX = startX;
      let lastClientY = startY;

      const updateSelection = () => {
        if (!queueMarqueeStartRef.current || !queueMarqueeActiveRef.current) return;
        const cRect = container.getBoundingClientRect();
        const curContentY = lastClientY - cRect.top + container.scrollTop;
        const minContentY = Math.min(startContentY, curContentY);
        const maxContentY = Math.max(startContentY, curContentY);

        const anchorViewportY = cRect.top + (startContentY - container.scrollTop);
        const clampedStartY = Math.max(cRect.top, Math.min(cRect.bottom, anchorViewportY));
        const clampedCurY = Math.max(cRect.top, Math.min(cRect.bottom, lastClientY));
        setQueueMarqueeRect({
          left: Math.min(startX, lastClientX),
          top: Math.min(clampedStartY, clampedCurY),
          width: Math.max(12, Math.abs(lastClientX - startX)),
          height: Math.max(8, Math.abs(clampedCurY - clampedStartY)),
        });

        const liveRows = container.querySelectorAll<HTMLElement>('[data-queue-track-id]');
        const nextIds = new Set<string>(queueMarqueeBaseIdsRef.current);
        let liveMinIdx = Infinity;
        let liveMaxIdx = -1;

        liveRows.forEach((row) => {
          const tid = row.dataset.queueTrackId;
          if (!tid) return;
          const r = row.getBoundingClientRect();
          const rowTop = r.top - cRect.top + container.scrollTop;
          const rowBottom = r.bottom - cRect.top + container.scrollTop;
          if (anchorIdx === null && startContentY >= rowTop && startContentY <= rowBottom) {
            const idx = idToOrderIdx.get(tid);
            if (idx !== undefined) anchorIdx = idx;
          }
          if (!(rowBottom < minContentY || rowTop > maxContentY)) {
            nextIds.add(tid);
            const idx = idToOrderIdx.get(tid);
            if (idx !== undefined) {
              if (idx < liveMinIdx) liveMinIdx = idx;
              if (idx > liveMaxIdx) liveMaxIdx = idx;
            }
          }
        });

        if (anchorIdx !== null && liveMaxIdx >= 0) {
          const lo = Math.min(anchorIdx, liveMinIdx);
          const hi = Math.max(anchorIdx, liveMaxIdx);
          for (let i = lo; i <= hi; i++) {
            const id = orderedIds[i];
            if (id) nextIds.add(id);
          }
        }
        const arr = Array.from(nextIds);
        if (arr.length > 0) {
          queueSelectionAnchorRef.current = arr[0];
        }
        setSelectedQueueIds(arr);
      };

      const onMouseMove = (ev: MouseEvent) => {
        if (!queueMarqueeStartRef.current) return;
        lastClientX = ev.clientX;
        lastClientY = ev.clientY;
        const dx = ev.clientX - queueMarqueeStartRef.current.x;
        const dy = ev.clientY - queueMarqueeStartRef.current.y;
        if (!queueMarqueeActiveRef.current && Math.hypot(dx, dy) < 6) return;
        if (!queueMarqueeActiveRef.current) {
          queueMarqueeActiveRef.current = true;
          setQueueContextMenu(null);
        }
        ev.preventDefault();
        updateSelection();
      };

      const onMouseUp = () => {
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
        queueMarqueeStartRef.current = null;
        if (queueMarqueeActiveRef.current) {
          queueLastMarqueeEndAtRef.current = performance.now();
          queueMarqueeActiveRef.current = false;
        }
        setQueueMarqueeRect(null);
      };

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    },
    [queueOrderedTracks, selectedQueueIds]
  );

  // Shared multi-genre Sonic Chooser pool, counts, and handlers (used by Sidebar, Full Chameleon & Dual Glass HUD)
  const sidebarAudioBasePool = useMemo(() => {
    const displayedAudio = displayedTracks.filter((t) => isQueueMusicTrack(t));
    if (displayedAudio.length > 0) return displayedAudio;
    return catalog.filter((t) => isQueueMusicTrack(t));
  }, [displayedTracks, catalog]);

  const sidebarSonicCounts = useMemo(() => {
    const counts: Partial<Record<SonicTrackType, number>> = {};
    for (const opt of SONIC_TYPE_OPTIONS) {
      counts[opt.id] = sidebarAudioBasePool.filter((t) =>
        trackMatchesAllowedType(t, opt.id, sidebarRandomizerPrefs.useSonicTrueType)
      ).length;
    }
    return counts;
  }, [sidebarAudioBasePool, sidebarRandomizerPrefs.useSonicTrueType]);

  const getFilteredAudioPool = useCallback(
    (allowedTypes: SpecificSonicTrackType[], useSonic: boolean) => {
      const filtered = sidebarAudioBasePool.filter((t) =>
        trackMatchesAllowedType(t, allowedTypes, useSonic)
      );
      return filtered.length > 0 ? filtered : sidebarAudioBasePool;
    },
    [sidebarAudioBasePool]
  );

  const applySonicPrefsAndRebuildQueue = useCallback(
    (nextAllowedTypes: SpecificSonicTrackType[], nextUseSonic: boolean) => {
      const saved = saveLibraryRandomizerPrefs({
        allowedTypes: nextAllowedTypes,
        useSonicTrueType: nextUseSonic,
      });
      setSidebarRandomizerPrefs(saved);
      const isShuffled = queueSnap.mode === 'random';
      const pool = getFilteredAudioPool(saved.allowedTypes, saved.useSonicTrueType);
      if (pool.length > 0) {
        const ordered = isShuffled
          ? subjectiveRandomizeTracks(pool, tasteProfile, queueSnap.current)
          : pool;
        player.applyLibraryOrder(ordered, isShuffled);
      }
      const label = formatAllowedTypesLabel(saved.allowedTypes, false);
      showNotice(`Allowed genres: ${label} (${pool.length} tracks)`);
    },
    [getFilteredAudioPool, player, queueSnap.current, queueSnap.mode, showNotice, tasteProfile]
  );
  voiceStateRef.current.applySonicPrefs = applySonicPrefsAndRebuildQueue;

  const handleToggleSidebarAllowedType = useCallback(
    (clicked: SonicTrackType) => {
      const nextTypes = toggleAllowedSonicType(sidebarRandomizerPrefs.allowedTypes, clicked);
      applySonicPrefsAndRebuildQueue(nextTypes, sidebarRandomizerPrefs.useSonicTrueType);
    },
    [sidebarRandomizerPrefs.allowedTypes, sidebarRandomizerPrefs.useSonicTrueType, applySonicPrefsAndRebuildQueue]
  );

  const handleResetSidebarAllowedTypes = useCallback(() => {
    applySonicPrefsAndRebuildQueue([], sidebarRandomizerPrefs.useSonicTrueType);
  }, [sidebarRandomizerPrefs.useSonicTrueType, applySonicPrefsAndRebuildQueue]);

  const handleToggleSidebarSonicTrueType = useCallback(() => {
    applySonicPrefsAndRebuildQueue(
      sidebarRandomizerPrefs.allowedTypes,
      !sidebarRandomizerPrefs.useSonicTrueType
    );
  }, [sidebarRandomizerPrefs.allowedTypes, sidebarRandomizerPrefs.useSonicTrueType, applySonicPrefsAndRebuildQueue]);

  // Dismiss queue context menu on outside click & handle Delete/Escape shortcuts for Queue selection
  useEffect(() => {
    const onDocMouseDown = (e: MouseEvent) => {
      if (!queueContextMenu || e.button === 2) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-queue-context-menu="true"]')) return;
      setQueueContextMenu(null);
      setQueueMenuShowPlaylists(false);
      setQueueMenuCreatingList(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable)
      );
      if (e.key === 'Escape') {
        if (queueContextMenu) setQueueContextMenu(null);
        else if (selectedQueueIds.length > 0) {
          queueSelectionAnchorRef.current = null;
          setSelectedQueueIds([]);
        }
      } else if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        !inInput &&
        selectedQueueTracks.length > 0
      ) {
        e.preventDefault();
        handleRemoveTracksFromQueue(selectedQueueTracks);
      }
    };
    window.addEventListener('mousedown', onDocMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onDocMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [queueContextMenu, selectedQueueIds.length, selectedQueueTracks, handleRemoveTracksFromQueue]);

  const handleCloseFazer = () => {
    try {
      player.persistQueueState(true);
      engine.pause();
      engine.getBackgroundVideoElement().pause();
      player.youtube.pause();
    } catch {
      // Ignore pause errors during shutdown
    }
    void closeNativeAppWindow().then((closedNatively) => {
      if (!closedNatively) {
        setFazerClosed(true);
      }
    });
  };

  if (fazerClosed) {
    return (
      <div className="h-[100dvh] w-full max-w-full bg-[#0B0C0E] text-[#F3F4F6] flex flex-col items-center justify-center gap-4 select-none">
        <div className="text-base font-display font-semibold tracking-tight">
          {socialSettings.brandName} Closed
        </div>
        <button
          type="button"
          onClick={() => setFazerClosed(false)}
          className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] transition-colors"
        >
          Reopen {socialSettings.brandName}
        </button>
      </div>
    );
  }

  const snapFrameClass =
    snapEdge === 'left'
      ? 'fixed inset-y-0 left-0 w-[56vw] min-w-[320px] max-w-[960px] h-[100dvh] border-r border-[#E08E45]/50 shadow-2xl'
      : snapEdge === 'right'
        ? 'fixed inset-y-0 right-0 w-[56vw] min-w-[320px] max-w-[960px] h-[100dvh] border-l border-[#E08E45]/50 shadow-2xl'
        : snapEdge === 'top'
          ? 'fixed inset-x-0 top-0 w-full h-[60dvh] min-h-[340px] border-b border-[#E08E45]/50 shadow-2xl'
          : snapEdge === 'bottom'
            ? 'fixed inset-x-0 bottom-0 w-full h-[60dvh] min-h-[340px] border-t border-[#E08E45]/50 shadow-2xl'
            : 'h-[100dvh] w-full max-w-full relative';

  return (
    <div
      className={`${snapFrameClass} flex flex-col overflow-hidden fazer-app-shell text-[#F3F4F6] transition-all duration-200`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onDragEnd={() => {
        clearActiveDraggedTrack();
        setDraggingTrackTitle(null);
        setIsDraggingFiles(false);
      }}
    >
      {/* Hidden file/folder inputs */}
      <input
        ref={addFilesInputRef}
        type="file"
        accept="audio/*,video/*,image/*,.mp3,.flac,.wav,.ogg,.opus,.m4a,.aac,.aiff,.alac,.wma,.oga,.mp4,.m4v,.mov,.mkv,.webm,.ogv,.avi,.wmv,.flv,.f4v,.mpg,.mpeg,.m2ts,.mts,.ts,.3gp,.3g2,.vob,.asf,.divx,.rmvb,.jpg,.jpeg,.png,.webp,.gif,.bmp,.svg,.avif,.ico,.tif,.tiff,.heic,.heif,.m3u,.m3u8,.xml,.wpl,.ram,.rmp,.opml,.json,.html"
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
        {...({ webkitdirectory: '' } as Record<string, string>)}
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

      {/* External File Drop Cue: compact non-blocking banner in Glass mode, dismissible overlay in Full mode */}
      {isDraggingFiles && !draggingTrackTitle && (
        socialSettings.chameleonEnabled ? (
          <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 pointer-events-none">
            <div className="pointer-events-auto rounded-xl bg-[#11151E]/95 backdrop-blur-md border border-[#E08E45] shadow-2xl px-4 py-2.5 flex items-center gap-3 text-xs">
              <Upload className="w-4 h-4 text-[#E08E45] shrink-0" />
              <span className="text-[#F3F4F6] font-medium">
                Drop media files, folders, or playlists to import
              </span>
              <button
                type="button"
                onClick={clearDragOverlays}
                className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[#E5E7EB] text-[11px] font-medium transition-colors"
                title="Dismiss drop prompt (Esc)"
              >
                Dismiss
              </button>
            </div>
          </div>
        ) : (
          <div
            onClick={clearDragOverlays}
            className="fixed inset-0 z-50 bg-[#0B0C0E]/72 backdrop-blur-[2px] border-2 border-dashed border-[#E08E45] flex flex-col items-center justify-center p-4"
          >
            <Upload className="w-10 h-10 text-[#E08E45] mb-3 pointer-events-none" />
            <div className="text-lg font-display font-semibold text-[#F3F4F6] text-center pointer-events-none">
              Drop media files (audio, video, images), playlists, or YouTube watch-history
            </div>
            <div className="text-xs text-[#9CA3AF] mt-1 text-center pointer-events-none">
              MP3 · FLAC · WAV · MP4 · MOV · WebM · MKV · JPG · PNG · WebP · GIF · M3U8 · iTunes XML
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                clearDragOverlays();
              }}
              className="mt-4 px-3.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-medium text-[#F3F4F6] transition-colors"
            >
              Back to Player (Esc)
            </button>
          </div>
        )
      )}

      {/* Window-Wide Internal Track Drag Cue (hidden when Floating Playlist Drop Dock is visible) */}
      {draggingTrackTitle && !activeDragged && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 pointer-events-none">
          <div className="rounded-xl bg-[#131720]/95 backdrop-blur-md border border-[#E08E45] shadow-2xl px-4 py-2 flex items-center gap-2.5 text-xs">
            <Sparkles className="w-4 h-4 text-[#E08E45] shrink-0" />
            <span className="text-[#F3F4F6]">
              Drop anywhere in window to add <strong>{draggingTrackTitle}</strong> to queue &amp; sprinkle AI similar songs
            </span>
          </div>
        </div>
      )}

      {/* Top Bar — Brand — Desktop Nav Links — Utility Actions */}
      {!compactChameleon && (
        <header
          data-tauri-drag-region
          className="h-13 lg:h-14 pt-safe shrink-0 w-full max-w-full border-b border-white/[0.07] fazer-rail px-2.5 sm:px-4 xl:px-5 flex items-center justify-between gap-1.5 sm:gap-2.5 lg:gap-3 xl:gap-5"
        >
        {/* Zone 1: Mobile Queue Drawer + Brand + Top-Left Mini Visuals + Sign In / Account */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 min-w-0">
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            className={`relative lg:hidden inline-flex items-center justify-center min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:min-w-[40px] px-2 rounded-lg border active:scale-95 transition-all shrink-0 ${
              queueFlash
                ? 'bg-[#E08E45]/25 border-[#E08E45] text-white ring-2 ring-[#E08E45]/60 shadow-[0_0_16px_rgba(224,142,69,0.5)]'
                : 'bg-[#171A21] border-white/[0.08] text-[#D1D5DB] hover:text-white'
            }`}
            aria-label="Open Queue & Sources"
            title="Open Queue & Connected Sources"
          >
            <ListMusic className="w-4 h-4 text-[#E08E45]" />
            {queueFlash && (
              <span className="absolute -top-1.5 -right-1.5 px-1.5 py-0.2 rounded-full bg-emerald-400 text-[#0B0C0E] font-mono text-[9px] font-bold shadow">
                +{queueFlash.count}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={handleCloseFazer}
            className="group flex items-center gap-2 text-base sm:text-lg font-display font-bold tracking-tight text-[#F3F4F6] whitespace-nowrap shrink-0 hover:text-[#E08E45] transition-colors cursor-pointer min-h-[40px]"
            title={
              driveBrandLogo
                ? `${socialSettings.brandName} · CloudPlay Drive logo (${driveBrandLogo.fileName}) · Click to close`
                : `Click ${socialSettings.brandName} to close`
            }
          >
            <CloudPlayLogo
              driveLogoUrl={driveBrandLogo?.dataUrl}
              alt={driveBrandLogo?.fileName || 'CloudPlay'}
              className="h-7 w-auto max-w-[116px] shrink-0"
            />
            <span className="flex items-baseline gap-1.5">
              <span>{socialSettings.brandName}</span>
            </span>
          </button>

          {/* Compact Top-Left Visual Mix Circle Window (Tap for Same-Room Circle, Calibration & Bottom Parti Toggle) */}
          <TopLeftMiniVisuals
            engine={engine}
            currentTrack={currentTrack}
            playing={effectivePlaying}
            detectedBpm={audioSnap.detectedBpm}
            onTogglePlayPause={() => {
              if (currentTrack) {
                void player.togglePlayPause();
              } else if (displayedTracks.length > 0) {
                void player.playTrack(displayedTracks[0]);
              }
            }}
            onPrev={() => void player.prev()}
            onNext={() => void player.next()}
            onFullscreenChange={setMiniVisualsFullscreen}
            roomCommand={visualMixRoomCmd}
            userAvatar={userAvatar}
            ownerHandle={
              activeLibraryUsername || myFazeHandle
                ? `@${activeLibraryUsername || myFazeHandle}`
                : '@Host'
            }
            ownerSignedIn={isSignedInSession}
            onUpdateUserAvatar={handleUpdateUserAvatar}
            userModelUrl={userModelUrl}
            onImportUserModel={handleImportUserModel}
            muse={singleMuse}
            onUpdateMuse={handleUpdateSingleMuse}
            museModelUrl={museModelUrl}
            onImportMuseModel={handleImportMuseModel}
            guestModelUrl={guestModelUrl}
            guestModelName={guestModelMeta.name}
            guestModelId={guestModelMeta.id}
            onImportGuestModel={handleImportGuestModel}
            uploadedModels={uploadedAvatarModels}
            onSelectUploadedModel={handleSelectUploadedAvatarModel}
            onDeleteUploadedModel={handleDeleteUploadedAvatarModel}
            lastReaction={museLastReaction}
            onReactionResult={setMuseLastReaction}
            mookSnapshot={mookSnapshot}
            onMookSnapshotChange={setMookSnapshot}
            onOpenFullBackendGuide={() => {
              setVisualMixRoomCmd((prev) => ({ seq: (prev?.seq ?? 0) + 1, open: false }));
              window.setTimeout(() => {
                handleOpenCalibrationStudio('backend');
              }, 40);
            }}
            onNotify={(msg, tone) => showNotice(msg, tone === 'warn' ? 'warning' : 'info')}
          />

          {/* Sign In / Account Chip positioned right alongside Top-Left Mini Visuals */}
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[34px] sm:min-h-0 px-2 sm:px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
              isSignedInSession
                ? 'bg-emerald-500/10 border-emerald-400/40 text-emerald-300 hover:bg-emerald-500/20'
                : 'bg-[#171A21] border-[#E08E45]/50 text-[#E08E45] hover:bg-[#E08E45]/15'
            }`}
            title={
              isSignedInSession
                ? `Cloud signed in as ${user?.email || `@${activeLibraryUsername || myFazeHandle}`} — manage account or switch`
                : activeAccount
                  ? `Local profile @${activeAccount.fazeHandle} (not signed into Cloud) — click to sign in`
                  : 'Sign in with Email & Password for Cloud sync and live Jams'
            }
          >
            {isSignedInSession ? (
              <>
                <UserCheck className="w-3.5 h-3.5 shrink-0" />
                <span className="font-mono text-[11px] max-w-[76px] sm:max-w-[100px] 2xl:max-w-[130px] truncate">
                  @{activeLibraryUsername || myFazeHandle || 'Online'}
                </span>
              </>
            ) : (
              <>
                <LogIn className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden 2xl:inline max-w-[130px] truncate">
                  {activeAccount
                    ? `${translateUi(socialSettings.uiLanguage ?? 'en', 'header.signIn')} · @${activeAccount.fazeHandle}`
                    : translateUi(socialSettings.uiLanguage ?? 'en', 'header.signIn')}
                </span>
                <span className="hidden sm:inline 2xl:hidden">
                  {translateUi(socialSettings.uiLanguage ?? 'en', 'header.signIn')}
                </span>
              </>
            )}
          </button>
        </div>

        {/* Zone 2: Desktop & Laptop Single-Line Navigation Links (Phones & Tablets use Bottom Thumb Tab Bar) */}
        <nav className="hidden lg:flex items-center justify-center gap-3 xl:gap-5 min-w-0 flex-1 text-[13px] xl:text-sm font-medium overflow-x-auto no-scrollbar">
          {(
            [
              ['library', translateUi(socialSettings.uiLanguage ?? 'en', 'nav.library')],
              ['visualizer', translateUi(socialSettings.uiLanguage ?? 'en', 'nav.visualizer')],
              ['sources', translateUi(socialSettings.uiLanguage ?? 'en', 'nav.sources')],
              ['jams', translateUi(socialSettings.uiLanguage ?? 'en', 'nav.jams')],
              ['images', translateUi(socialSettings.uiLanguage ?? 'en', 'nav.images')],
              ['dossier', translateUi(socialSettings.uiLanguage ?? 'en', 'nav.dossier')],
            ] as Array<[AppTab, string]>
          ).map(([id, label]) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`relative py-4 text-[13px] xl:text-sm transition-colors whitespace-nowrap shrink-0 ${
                  active ? 'text-[#F3F4F6]' : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
                }`}
              >
                <span>{label}</span>
                {id === 'jams' && activeJam && (
                  <span
                    className="ml-1.5 inline-block w-1.5 h-1.5 rounded-full bg-emerald-400 align-middle"
                    aria-label="In live Jam"
                  />
                )}
                {active && (
                  <span
                    className="absolute bottom-0 left-0 right-0 h-0.5"
                    style={{ backgroundColor: 'var(--theme-accent)' }}
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Format Viewer + Live Alerts + Advancer + Layout + Glass Controls + Settings */}
        <div className="flex items-center gap-1 sm:gap-1.5 xl:gap-2 shrink-0">
          {!inViewportPreviewFrame && (
            <button
              type="button"
              onClick={() => setViewportMenuOpen((v) => !v)}
              className={`inline-flex items-center justify-center gap-1.5 min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 px-2 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                viewportMenuOpen || viewportPreviewMode !== 'auto'
                  ? 'bg-[#E08E45]/15 border-[#E08E45]/60 text-[#E08E45]'
                  : 'bg-[#171A21] border-white/[0.08] text-[#9CA3AF] hover:text-[#F3F4F6]'
              }`}
              title="View Desktop, Laptop, Tablet, Mobile, or All 4 formats"
              aria-label="Open viewing format switcher"
              aria-expanded={viewportMenuOpen}
            >
              <Monitor className="w-3.5 h-3.5" />
              <span className="hidden 2xl:inline">
                {translateUi(socialSettings.uiLanguage ?? 'en', 'header.views')}
              </span>
            </button>
          )}

          <VoiceCommandButton
            voice={voiceCommands}
            onOpenGuide={() => setVoiceGuideOpen(true)}
          />

          {(() => {
            const unreadInboxCount = fazeInbox.filter((i) => !i.acknowledged).length;
            const streamActionCount = fazeSent.filter(
              (s) =>
                s.requiresLiveStream &&
                s.streamStatus !== 'completed' &&
                (s.streamStatus === 'requested' || isPeerProfileOnline(s.recipientUid, s.recipientHandle))
            ).length;
            const totalAlerts = unreadInboxCount + streamActionCount;
            return (
              <button
                type="button"
                onClick={() => setNotificationsOpen(true)}
                className={`relative inline-flex items-center justify-center gap-1.5 min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 px-2 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                  totalAlerts > 0
                    ? 'bg-[#E08E45]/15 border-[#E08E45]/60 text-[#E08E45]'
                    : 'bg-[#171A21] border-white/[0.08] text-[#9CA3AF] hover:text-[#F3F4F6]'
                }`}
                title="FAZE Live Drops & Online Stream Alerts"
                aria-label="Open FAZE live notifications"
              >
                {totalAlerts > 0 ? (
                  <BellRing className="w-3.5 h-3.5" />
                ) : (
                  <Bell className="w-3.5 h-3.5" />
                )}
                {user && (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-emerald-400"
                    title="Online & ready to stream"
                  />
                )}
                {totalAlerts > 0 && (
                  <span className="font-mono text-[10px] font-bold px-1 rounded bg-[#E08E45] text-[#0B0C0E]">
                    {totalAlerts}
                  </span>
                )}
              </button>
            );
          })()}

          <ToolbarFazeAdvancer
            currentTrack={currentTrack}
            nextTrack={queueSnap.upNext[0] ?? null}
            isPlaying={effectivePlaying}
            playlists={savedPlaylists}
            activePlaylistId={activeQueuePlaylistId ?? activePlaylistId}
            onTogglePlayPause={() => {
              if (currentTrack) {
                void player.togglePlayPause();
              } else if (displayedTracks.length > 0) {
                void player.playTrack(displayedTracks[0]);
              }
            }}
            onPrev={() => void player.prev()}
            onAdvanceFaze={() => void player.next()}
            onSeekForward15={() => {
              if (timePos.duration > 0) {
                player.seek(Math.min(timePos.duration - 0.5, timePos.currentTime + 15));
              }
            }}
            onAdvancePlaylist={handleAdvancePlaylist}
            onOpenExtendedMix={() => setExtendedMixOpen(true)}
            onGoToAlbum={(t) => handleGoToTrackAlbum(t)}
          />

          <div
            data-glass-interactive="true"
            data-glass-unlock-hud="true"
            className="inline-flex items-center gap-1.5 shrink-0"
          >
            <button
              type="button"
              onClick={handleToggleLibraryLayout}
              className={`hidden sm:inline-flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                libraryViewLayout === 'split'
                  ? 'bg-[#E08E45]/15 border-[#E08E45]/60 text-[#E08E45]'
                  : 'bg-[#171A21] border-white/[0.08] text-[#9CA3AF] hover:text-[#F3F4F6]'
              }`}
              title={
                libraryViewLayout === 'classic'
                  ? 'Classic layout — click to switch to Split layout (stays clickable even in Pass-Through)'
                  : 'Split layout — click to return to Classic layout (stays clickable even in Pass-Through)'
              }
            >
              <LayoutPanelLeft className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">
                {libraryViewLayout === 'classic'
                  ? translateUi(socialSettings.uiLanguage ?? 'en', 'header.classic')
                  : translateUi(socialSettings.uiLanguage ?? 'en', 'header.split')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                const nextChameleon = !socialSettings.chameleonEnabled;
                if (nextChameleon) {
                  requestGlassBrowserFullscreen();
                }
                handleUpdateSocialSettings({
                  chameleonEnabled: nextChameleon,
                  chameleonCompact: false,
                  ...(nextChameleon ? { chameleonClickThrough: true } : {}),
                });
              }}
              className={`hidden sm:inline-flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                socialSettings.chameleonEnabled
                  ? 'bg-[#E08E45]/15 border-[#E08E45]/60 text-[#E08E45]'
                  : 'bg-[#171A21] border-white/[0.08] text-[#9CA3AF] hover:text-[#F3F4F6]'
              }`}
              title="Toggle Chameleon translucent desktop mode (Click-Through turns on by default)"
            >
              <Eye className="w-3.5 h-3.5" />
              <span className="hidden 2xl:inline">
                {translateUi(socialSettings.uiLanguage ?? 'en', 'header.chameleon')}
              </span>
            </button>

            <button
              type="button"
              data-glass-unlock-hud="true"
              onClick={() => {
                const next = !socialSettings.chameleonClickThrough;
                handleUpdateSocialSettings({ chameleonClickThrough: next });
                showNotice(
                  next
                    ? socialSettings.chameleonEnabled
                      ? 'Pass-Through ON — open glass clicks pass below (hover any edge or Alt+Shift+G to reach UI)'
                      : 'Pass-Through saved ON — will engage automatically whenever you enter Glass mode'
                    : 'Pass-Through OFF (saved)'
                );
              }}
              className={`hidden sm:inline-flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                socialSettings.chameleonEnabled && socialSettings.chameleonClickThrough
                  ? 'bg-cyan-500/20 border-cyan-400/70 text-cyan-200 shadow-[0_0_12px_rgba(34,211,238,0.22)]'
                  : socialSettings.chameleonClickThrough
                    ? 'bg-cyan-500/10 border-cyan-400/40 text-cyan-300 hover:bg-cyan-500/15'
                    : 'bg-[#171A21] border-white/[0.08] text-[#9CA3AF] hover:text-[#F3F4F6]'
              }`}
              title={
                socialSettings.chameleonClickThrough
                  ? socialSettings.chameleonEnabled
                    ? 'Pass-Through is ON & saved — hover any window edge or press Alt+Shift+G to reach UI'
                    : 'Pass-Through is saved ON — activates automatically when entering Chameleon Glass'
                  : 'Enable Pass-Through in Chameleon Glass mode (saved across sessions · Alt+Shift+G)'
              }
              aria-pressed={socialSettings.chameleonClickThrough}
            >
              <MousePointerClick className="w-3.5 h-3.5" />
              <span className="hidden 2xl:inline">
                {socialSettings.chameleonClickThrough
                  ? translateUi(socialSettings.uiLanguage ?? 'en', 'header.passThruOn')
                  : translateUi(socialSettings.uiLanguage ?? 'en', 'header.passThru')}
              </span>
            </button>

            <button
              type="button"
              onClick={handleEnterReducedChameleon}
              className={`hidden sm:inline-flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                compactChameleon
                  ? 'bg-[#E08E45]/15 border-[#E08E45]/60 text-[#E08E45]'
                  : 'bg-[#171A21] border-white/[0.08] text-[#9CA3AF] hover:text-[#F3F4F6]'
              }`}
              title="Reduced Chameleon Mode: two movable opposite-side panels (Queue/Jam + Users/Ad) or single movable Visualizer/Images/Video stage. Double-click to return to Full UI."
            >
              <Columns2 className="w-3.5 h-3.5" />
              <span className="hidden 2xl:inline">
                {translateUi(socialSettings.uiLanguage ?? 'en', 'header.dualHud')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 p-2 rounded-lg bg-[#171A21] border border-white/[0.08] text-[#9CA3AF] hover:text-[#F3F4F6] transition-colors"
              title={translateUi(socialSettings.uiLanguage ?? 'en', 'header.settings')}
              aria-label={translateUi(socialSettings.uiLanguage ?? 'en', 'header.settings')}
            >
              <Settings className="w-3.5 h-3.5" />
            </button>
          </div>

          {!IS_TAURI_DESKTOP ? (
            <button
              type="button"
              onClick={() => void downloadCloudPlayRepoZip()}
              className="hidden md:inline-flex items-center gap-1.5 px-2.5 xl:px-3.5 py-1.5 xl:py-2 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] transition-colors whitespace-nowrap shrink-0"
              title={translateUi(socialSettings.uiLanguage ?? 'en', 'header.downloadRepo')}
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">
                {translateUi(socialSettings.uiLanguage ?? 'en', 'header.downloadRepo')}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handlePickFiles()}
              className="hidden md:inline-flex items-center gap-1.5 px-2.5 xl:px-3.5 py-1.5 xl:py-2 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] transition-colors whitespace-nowrap shrink-0"
              title={translateUi(socialSettings.uiLanguage ?? 'en', 'header.importMedia')}
            >
              <FilePlus className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">
                {translateUi(socialSettings.uiLanguage ?? 'en', 'header.importMedia')}
              </span>
            </button>
          )}
        </div>
      </header>
      )}

      {/* Main Workspace + Full-Height 3-Section Right Studio Rail */}
      {!compactChameleon && (
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {/* Left/Center Column: [Left Queue Sidebar + Main Stage] stacked above [Desktop Bottom Transport Deck] */}
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
          <div
            className={`flex-1 min-h-0 flex overflow-hidden relative ${
              libraryViewLayout === 'split' ? 'lg:gap-2 lg:p-2 bg-[#07080B]' : ''
            }`}
          >
            {/* Mobile Drawer Backdrop */}
            {mobileDrawerOpen && (
              <div
                onClick={() => setMobileDrawerOpen(false)}
                className="fixed inset-0 z-40 bg-black/70 backdrop-blur-[2px] lg:hidden"
                aria-hidden="true"
              />
            )}

            {/* Left Queue Panel (Connected Sources live in Right Studio Rail on xl+ desktop, and here on laptop/tablet/mobile) */}
            <aside
              className={`${
                mobileDrawerOpen
                  ? 'fixed inset-y-0 left-0 z-50 w-[min(320px,86vw)] flex shadow-2xl pt-safe pb-safe border-r border-white/[0.08]'
                  : 'hidden'
              } lg:static lg:z-auto lg:flex shrink-0 fazer-rail flex-col overflow-hidden ${
                libraryViewLayout === 'split'
                  ? 'lg:w-52 xl:w-[236px] lg:rounded-xl lg:border lg:border-white/[0.08] px-3 py-3 gap-3'
                  : 'lg:w-60 xl:w-64 2xl:w-[292px] border-r border-white/[0.07] px-3.5 py-3.5 gap-3.5'
              }`}
            >
              {/* Mobile Drawer Close Header */}
              <div className="flex lg:hidden items-center justify-between pb-2 border-b border-white/[0.07] shrink-0">
                <span className="text-sm font-display font-semibold text-[#F3F4F6]">
                  Queue &amp; Sources
                </span>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-lg text-[#9CA3AF] hover:text-white hover:bg-white/[0.06]"
                  aria-label="Close Queue & Sources"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Connected Sources (Shown on Mobile/Tablet Drawer & Laptop < xl — xl+ Desktop hosts Connected Sources at top of Right Studio Rail) */}
              {(() => {
                const connectedSources = player
                  .getProviders()
                  .filter((p) => p.authState() === 'connected');
                return (
              <section className="space-y-2.5 shrink-0 xl:hidden">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-display font-semibold text-[#9CA3AF] flex items-center gap-1.5">
                    <span>Connected Sources</span>
                    <span className="font-mono text-[10px] tabular-nums text-[#6B7280]">
                      ({connectedSources.length})
                    </span>
                  </h2>
              <button
                type="button"
                onClick={() => setActiveTab('sources')}
                className="text-xs text-[#E08E45] hover:text-[#EB9F59]"
              >
                Manage
              </button>
            </div>

            <ul className="space-y-1 max-h-52 overflow-y-auto pr-0.5">
              {connectedSources.map((p) => {
                  const id = p.descriptor.id;
                  const count = player.getTracksForSource(id).length;
                  const enabled = player.isSourceEnabled(id);
                  const isFiltered =
                    sourceFilterId === id &&
                    activeTab === 'library' &&
                    !activePlaylistId &&
                    !viewingHistory;
                  const visual = getSourceVisualMeta(id, p.descriptor.name, p.descriptor.category);
                  const accountLabel = p.getConnectionLabel?.();
                  const originSubtitle = accountLabel
                    ? `${visual.originTag} · ${accountLabel}`
                    : visual.originTag;

                  return (
                    <li
                      key={id}
                      className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-md text-xs transition-colors ${
                        isFiltered
                          ? 'bg-[#1C2029] text-[#F3F4F6] ring-1 ring-[#E08E45]/35'
                          : 'text-[#D1D5DB] hover:bg-white/[0.03]'
                      }`}
                      title={`${p.descriptor.name} — ${originSubtitle} (${count} tracks)`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={enabled}
                          onChange={() => player.toggleSourceEnabled(id)}
                          aria-label={`Include ${p.descriptor.name} in Checked Only shuffle`}
                          className="accent-[#E08E45] rounded cursor-pointer shrink-0"
                        />
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: visual.dotColor }}
                          aria-hidden="true"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setActivePlaylistId(null);
                            setViewingHistory(false);
                            setSelectedArtist(null);
                            setSelectedAlbum(null);
                            setSourceFilterId(isFiltered ? null : id);
                            setActiveTab('library');
                          }}
                          className="min-w-0 text-left hover:text-white flex flex-col"
                        >
                          <span className="truncate leading-tight">{p.descriptor.name}</span>
                          <span className="text-[10px] text-[#6B7280] truncate leading-tight">
                            {originSubtitle}
                          </span>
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
                <span>Import Media</span>
              </button>
              <button
                type="button"
                onClick={() => void handlePickFolder()}
                className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-[#181B22] border border-white/[0.08] text-[#D1D5DB] hover:text-white hover:border-white/20 transition-colors whitespace-nowrap"
              >
                <FolderPlus className="w-3.5 h-3.5 text-[#E08E45]" />
                <span>Import Folder</span>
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
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleAddYouTubeLinks('play-now');
                    }
                  }}
                  placeholder="Paste individual YouTube link(s) or album/playlist URL…"
                  className="w-full rounded bg-[#14171E] border border-white/10 px-2.5 py-1.5 text-xs text-[#F3F4F6] placeholder-[#4B5563] focus:outline-none focus:border-[#E08E45] resize-none"
                />
                <div className="grid grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    disabled={ytAdding}
                    onClick={() => {
                      if (navigator.clipboard?.readText) {
                        void navigator.clipboard
                          .readText()
                          .then((text) => {
                            if (text.trim()) {
                              setYtLinkInput((prev) => (prev.trim() ? `${prev.trim()}\n${text.trim()}` : text.trim()));
                            } else {
                              showNotice('Clipboard is empty — paste link with Ctrl+V / Cmd+V', 'warning');
                            }
                          })
                          .catch(() => {
                            showNotice('Paste link directly into the box with Ctrl+V / Cmd+V', 'info');
                          });
                      } else {
                        showNotice('Paste link directly into the box with Ctrl+V / Cmd+V', 'info');
                      }
                    }}
                    className="py-1.5 rounded text-[11px] font-medium bg-[#14171E] border border-white/10 text-[#D1D5DB] hover:text-white disabled:opacity-40"
                    title="Paste YouTube URL from clipboard"
                  >
                    Paste
                  </button>
                  <button
                    type="button"
                    disabled={ytAdding || !ytLinkInput.trim()}
                    onClick={() => void handleAddYouTubeLinks('library-only')}
                    className="py-1.5 rounded text-[11px] font-medium bg-[#14171E] border border-white/10 text-[#E5E7EB] hover:text-white hover:border-[#E08E45]/50 disabled:opacity-40"
                    title="Import all tracks into Library & Playlists without interrupting playback"
                  >
                    {ytAdding ? '…' : 'Import'}
                  </button>
                  <button
                    type="button"
                    disabled={ytAdding || !ytLinkInput.trim()}
                    onClick={() => void handleAddYouTubeLinks('queue-next')}
                    className="py-1.5 rounded text-[11px] font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] disabled:opacity-40"
                  >
                    {ytAdding ? '…' : 'Queue'}
                  </button>
                  <button
                    type="button"
                    disabled={ytAdding || !ytLinkInput.trim()}
                    onClick={() => void handleAddYouTubeLinks('play-now')}
                    className="py-1.5 rounded text-[11px] font-medium bg-[#1B1F27] text-[#F3F4F6] hover:bg-[#252A35] disabled:opacity-40"
                  >
                    {ytAdding ? '…' : 'Play'}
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
                );
              })()}

          {/* Expanded Queue — Full Remaining Height & Width */}
          <section
            onDragOver={(e) => {
              if (isTrackDragEvent(e.dataTransfer)) {
                e.preventDefault();
                if (!queueDragOver) setQueueDragOver(true);
              }
            }}
            onDragLeave={() => {
              if (queueDragOver) setQueueDragOver(false);
            }}
            onDrop={handleDropTrackOnSmallQueue}
            className={`space-y-2.5 flex-1 min-h-0 flex flex-col pt-3 border-t border-white/[0.07] lg:pt-0 lg:border-t-0 rounded-lg transition-all duration-300 ${
              queueDragOver
                ? 'bg-[#E08E45]/10 ring-1 ring-[#E08E45] p-2 -mx-1'
                : queueFlash
                  ? 'bg-[#E08E45]/[0.08] ring-2 ring-[#E08E45]/75 p-2 -mx-1 shadow-[0_0_24px_rgba(224,142,69,0.25)]'
                  : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="text-xs font-display font-semibold text-[#F3F4F6] truncate flex items-center gap-1.5">
                  <span>
                    Queue <span className="font-mono tabular-nums text-[#6B7280]">({queueSnap.upNext.length})</span>
                  </span>
                  {queueFlash && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-400/20 border border-emerald-400/50 text-[10px] font-mono font-semibold text-emerald-300 animate-pulse shrink-0">
                      +{queueFlash.count}
                    </span>
                  )}
                </h2>
                {/* Single Graphic-Switching Queue Shuffle Button (2 of 2 shuffle places) */}
                <button
                  type="button"
                  onClick={() => {
                    const nextMode: PlayMode =
                      queueSnap.mode === 'random' ? 'playlist' : 'random';
                    player.setMode(nextMode);
                    saveSettings({ playMode: nextMode });
                  }}
                  className={`p-1 rounded-md border transition-colors ${
                    queueSnap.mode === 'random'
                      ? 'bg-[#E08E45] border-[#E08E45] text-[#0B0C0E]'
                      : 'bg-[#15181F] border-white/10 text-[#9CA3AF] hover:text-white'
                  }`}
                  title={
                    queueSnap.mode === 'random'
                      ? 'Queue Shuffle ON (click for sequential order)'
                      : 'Queue Shuffle OFF (click to shuffle queue)'
                  }
                  aria-label="Toggle queue shuffle"
                  aria-pressed={queueSnap.mode === 'random'}
                >
                  <Shuffle className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                {(queueSnap.current || queueSnap.upNext.length > 0) && (
                  <button
                    type="button"
                    onClick={handleSaveQueueAsPlaylist}
                    className="inline-flex items-center gap-1 text-[11px] text-[#E08E45] hover:text-[#EB9F59]"
                    title="Save current queue as a new playlist"
                  >
                    <ListPlus className="w-3.5 h-3.5" />
                    <span>Save List</span>
                  </button>
                )}
                {queueSnap.upNext.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      player.clearQueue();
                      setActiveQueuePlaylistId(null);
                    }}
                    className="text-[11px] text-[#6B7280] hover:text-[#D1D5DB]"
                    title="Remove queued tracks to start a fresh queue"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            {aiMatchingTrackId && (
              <div className="px-2.5 py-1.5 rounded bg-[#E08E45]/10 border border-[#E08E45]/30 text-[11px] text-[#E08E45] flex items-center gap-1.5 shrink-0">
                <Sparkles className="w-3 h-3 animate-pulse shrink-0" />
                <span className="truncate">AI placing similar tracks in queue…</span>
              </div>
            )}

            {/* Queue Multi-Select Bulk Action Bar */}
            {selectedQueueTracks.length > 0 && (
              <div className="rounded-lg bg-[#151A25] border border-[#E08E45]/45 p-2 space-y-2 shrink-0">
                <div className="flex items-center justify-between gap-1.5 text-[11px]">
                  <span className="font-mono font-semibold tabular-nums text-[#E08E45]">
                    {selectedQueueTracks.length} selected
                  </span>
                  <div className="flex items-center gap-2">
                    {queueSnap.upNext.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedQueueIds(queueSnap.upNext.map((t) => t.id))
                        }
                        className="text-[#9CA3AF] hover:text-white transition-colors"
                        title="Select all upcoming tracks in queue"
                      >
                        Select All ({queueSnap.upNext.length})
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        queueSelectionAnchorRef.current = null;
                        setSelectedQueueIds([]);
                      }}
                      className="text-[#6B7280] hover:text-white transition-colors"
                    >
                      Clear
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleRemoveTracksFromQueue(selectedQueueTracks)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-red-500/15 hover:bg-red-500/25 border border-red-400/35 text-[11px] font-medium text-red-200 transition-colors"
                    title="Remove all selected tracks from the queue (Delete key)"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Remove ({selectedQueueTracks.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const menuH = Math.min(540, window.innerHeight - 24);
                      setQueueMenuShowPlaylists(true);
                      setQueueMenuCreatingList(false);
                      setQueueContextMenu({
                        x: Math.max(8, Math.min(rect.left, window.innerWidth - 276)),
                        y: Math.max(8, Math.min(rect.bottom + 6, window.innerHeight - menuH - 8)),
                        primaryTrack: selectedQueueTracks[0],
                        tracks: selectedQueueTracks,
                      });
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[11px] text-[#E5E7EB] transition-colors"
                    title="Add selected queue tracks to a playlist or more actions"
                  >
                    <ListPlus className="w-3 h-3 text-[#E08E45]" />
                    <span>Playlist</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleLoopSelectionInfinitely(selectedQueueTracks);
                      setSelectedQueueIds([]);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-[11px] text-emerald-200 transition-colors"
                    title="Loop selected tracks infinitely"
                  >
                    <Repeat className="w-3 h-3" />
                    <span>Loop</span>
                  </button>
                  {selectedQueueTracks[0] && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setMobileDrawerOpen(false);
                          handleVisitArtist(selectedQueueTracks[0].artist, null);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/[0.05] hover:bg-white/[0.12] border border-white/10 text-[11px] text-[#D1D5DB] transition-colors"
                        title={`Go to artist: ${selectedQueueTracks[0].artist}`}
                      >
                        <UserIcon className="w-3 h-3 text-[#E08E45]" />
                        <span>Artist</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleEnqueueMoreLikeThis(selectedQueueTracks)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#E08E45]/15 hover:bg-[#E08E45]/25 border border-[#E08E45]/30 text-[11px] text-[#F5CFA0] transition-colors"
                        title={`Enqueue similar tracks like "${selectedQueueTracks[0].title}"`}
                      >
                        <Sparkles className="w-3 h-3 text-[#E08E45]" />
                        <span>More Like</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleGoToTrackAlbum(selectedQueueTracks[0])}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/[0.05] hover:bg-white/[0.12] border border-white/10 text-[11px] text-[#D1D5DB] transition-colors"
                        title={`Go to album: ${selectedQueueTracks[0].album || getTrackOriginLabel(selectedQueueTracks[0]).primary}`}
                      >
                        <Disc3 className="w-3 h-3 text-[#E08E45]" />
                        <span>Album</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}

            {!queueSnap.current && queueSnap.upNext.length === 0 && queueSnap.past.length === 0 ? (
              <div className="flex-1 flex items-center justify-center rounded-lg border border-dashed border-white/[0.08] bg-[#0B0C0E]/50 p-4 text-center">
                <p className="text-xs text-[#6B7280] leading-relaxed">
                  Play any song, or drag tracks here for AI similar-song mixing.
                </p>
              </div>
            ) : (
              <div
                ref={queueListScrollRef}
                onMouseDown={handleQueueStageMouseDown}
                onClick={(e) => {
                  if (queueMarqueeActiveRef.current || performance.now() - queueLastMarqueeEndAtRef.current < 260) return;
                  if (selectedQueueIds.length === 0) return;
                  const target = e.target as HTMLElement | null;
                  if (target?.closest('[data-queue-track-id], button, input, a, [data-queue-context-menu="true"]')) {
                    return;
                  }
                  queueSelectionAnchorRef.current = null;
                  setSelectedQueueIds([]);
                }}
                onContextMenu={(e) => {
                  if (selectedQueueTracks.length > 0) {
                    handleOpenQueueContextMenu(e, selectedQueueTracks[0]);
                  }
                }}
                className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-1 select-none"
              >
                {queueMarqueeRect && (
                  <div
                    className="fixed z-50 pointer-events-none rounded border-2 border-[#E08E45] bg-[#E08E45]/15 shadow-[0_0_16px_rgba(224,142,69,0.28)]"
                    style={{
                      left: `${queueMarqueeRect.left}px`,
                      top: `${queueMarqueeRect.top}px`,
                      width: `${queueMarqueeRect.width}px`,
                      height: `${queueMarqueeRect.height}px`,
                    }}
                  />
                )}
                {queueSnap.past.slice(-3).map((t, i) => {
                  const isQSelected = selectedQueueIdSet.has(t.id);
                  const origin = getTrackOriginLabel(t);
                  return (
                    <div
                      key={`qp-${t.id}-${i}`}
                      data-queue-track-id={t.id}
                      draggable
                      onDragStart={(e) => {
                        if ((e.target as HTMLElement)?.closest('button, input, a')) {
                          e.preventDefault();
                          return;
                        }
                        handleQueueDragStart(e, t, 'queue');
                      }}
                      onDragEnd={() => {
                        clearActiveDraggedTrack();
                        setDraggingTrackTitle(null);
                      }}
                      onClick={(e) => {
                        if (queueMarqueeActiveRef.current || performance.now() - queueLastMarqueeEndAtRef.current < 260) return;
                        if (handleQueueRowSelect(e, t, false)) return;
                        if ((e.target as HTMLElement)?.closest('button, input, a')) return;
                        if (isQSelected) {
                          queueSelectionAnchorRef.current = null;
                          setSelectedQueueIds([]);
                          return;
                        }
                        if (selectedQueueTracks.length > 0) {
                          queueSelectionAnchorRef.current = null;
                          setSelectedQueueIds([]);
                        }
                        void player.playFromQueue(t);
                      }}
                      onContextMenu={(e) => handleOpenQueueContextMenu(e, t)}
                      title="Click to replay · Drag to any playlist · Shift+Click/Drag or Ctrl+Click to highlight · Click selected again to unselect"
                      className={`group flex items-center gap-1.5 px-1.5 py-1.5 rounded-md transition-colors cursor-grab active:cursor-grabbing ${
                        isQSelected
                          ? 'bg-[#E08E45]/20 ring-1 ring-[#E08E45]/60 opacity-100'
                          : 'hover:bg-[#E08E45]/12 active:bg-[#E08E45]/20 opacity-75 hover:opacity-100'
                      }`}
                    >
                      <span
                        data-queue-drag-handle="true"
                        draggable
                        onDragStart={(e) => handleQueueDragStart(e, t, 'queue')}
                        onDragEnd={() => {
                          clearActiveDraggedTrack();
                          setDraggingTrackTitle(null);
                        }}
                        onClick={(e) => e.stopPropagation()}
                        className="p-0.5 text-[#4B5563] hover:text-[#9CA3AF] cursor-grab active:cursor-grabbing shrink-0"
                        title="Drag to playlist (drags all highlighted queue songs)"
                      >
                        <GripVertical className="w-3 h-3" />
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          queueSelectionAnchorRef.current = t.id;
                          if (selectedQueueTracks.length > 0) setSelectedQueueIds([]);
                          void player.playFromQueue(t);
                        }}
                        className="w-5 h-5 rounded-full flex items-center justify-center text-[#9CA3AF] group-hover:text-[#0B0C0E] group-hover:bg-[#E08E45] transition-colors shrink-0"
                        title={`Play "${t.title}"`}
                        aria-label={`Play ${t.title}`}
                      >
                        <Play className="w-2.5 h-2.5 fill-current ml-0.5" />
                      </button>
                      <div className="flex-1 min-w-0 text-left">
                        <div className="text-[10px] font-mono uppercase text-[#6B7280] flex items-center gap-1.5">
                          <span>Past</span>
                          {(() => {
                            const badge = getTrackSourceBadge(t);
                            return (
                              <span
                                title={badge.tooltip}
                                className={`inline-flex items-center gap-1 px-1 py-0 rounded border normal-case font-sans text-[9px] leading-tight ${badge.badgeClass}`}
                              >
                                <span
                                  className="w-1 h-1 rounded-full shrink-0"
                                  style={{ backgroundColor: badge.dotColor }}
                                />
                                <span>{badge.label}</span>
                              </span>
                            );
                          })()}
                        </div>
                        <div className="text-xs text-[#D1D5DB] group-hover:text-white truncate">
                          {t.title}
                        </div>
                        <div className="text-[10px] text-[#6B7280] group-hover:text-[#9CA3AF] truncate flex items-center gap-1 min-w-0">
                          <button
                            type="button"
                            draggable={false}
                            onMouseDown={(e) => {
                              if (!e.shiftKey) e.stopPropagation();
                            }}
                            onClick={(e) => {
                              if (e.shiftKey || e.ctrlKey || e.metaKey) {
                                e.stopPropagation();
                                handleQueueRowSelect(e, t, false);
                                return;
                              }
                              e.stopPropagation();
                              setMobileDrawerOpen(false);
                              handleVisitArtist(t.artist, null);
                            }}
                            className="hover:text-[#E08E45] hover:underline underline-offset-2 truncate shrink"
                            title={`Go to artist: ${t.artist}`}
                          >
                            {t.artist}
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
                                handleQueueRowSelect(e, t, false);
                                return;
                              }
                              handleGoToTrackAlbum(t, e);
                            }}
                            className="hover:text-[#E08E45] hover:underline underline-offset-2 truncate shrink"
                            title={`Open album: ${t.album || origin.primary}`}
                          >
                            {origin.primary}
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <input
                          type="checkbox"
                          checked={isQSelected}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleQueueRowSelect(e, t, true);
                          }}
                          onChange={() => {}}
                          aria-label={`Select ${t.title}`}
                          className={`accent-[#E08E45] rounded cursor-pointer shrink-0 transition-opacity ${
                            isQSelected || selectedQueueTracks.length > 0
                              ? 'opacity-100'
                              : 'opacity-0 group-hover:opacity-100'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenAddToMenu(t, e.currentTarget.getBoundingClientRect());
                          }}
                          className="opacity-0 group-hover:opacity-100 p-1 rounded text-[#9CA3AF] hover:text-[#E08E45]"
                          title="Add to playlist…"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRemoveTracksFromQueue([t]);
                          }}
                          className="opacity-0 group-hover:opacity-100 p-1 rounded text-[#6B7280] hover:text-red-400"
                          title="Remove from queue history"
                          aria-label={`Remove ${t.title} from queue history`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}

                {queueSnap.current && (() => {
                  const cur = queueSnap.current;
                  const isQSelected = selectedQueueIdSet.has(cur.id);
                  const curOrigin = getTrackOriginLabel(cur);
                  return (
                    <div
                      data-queue-track-id={cur.id}
                      draggable
                      onDragStart={(e) => {
                        if ((e.target as HTMLElement)?.closest('button, input, a')) {
                          e.preventDefault();
                          return;
                        }
                        handleQueueDragStart(e, cur, 'now-playing');
                      }}
                      onDragEnd={() => {
                        clearActiveDraggedTrack();
                        setDraggingTrackTitle(null);
                      }}
                      onClick={(e) => {
                        if (queueMarqueeActiveRef.current || performance.now() - queueLastMarqueeEndAtRef.current < 260) return;
                        if (handleQueueRowSelect(e, cur, false)) return;
                        if ((e.target as HTMLElement)?.closest('button, input, a')) return;
                        if (isQSelected || selectedQueueTracks.length > 0) {
                          queueSelectionAnchorRef.current = null;
                          setSelectedQueueIds([]);
                        } else {
                          queueSelectionAnchorRef.current = cur.id;
                          setSelectedQueueIds([cur.id]);
                        }
                      }}
                      onContextMenu={(e) => handleOpenQueueContextMenu(e, cur)}
                      className={`group px-2.5 py-2.5 rounded-lg fazer-playing-row flex items-start gap-2 shadow-md cursor-grab active:cursor-grabbing ${
                        isQSelected ? 'ring-2 ring-[#E08E45]' : ''
                      }`}
                      title="Currently Playing · Drag to any playlist · Click to select/unselect · Shift+Click/Drag for multiple"
                    >
                      <span
                        data-queue-drag-handle="true"
                        draggable
                        onDragStart={(e) => handleQueueDragStart(e, cur, 'now-playing')}
                        onDragEnd={() => {
                          clearActiveDraggedTrack();
                          setDraggingTrackTitle(null);
                        }}
                        onClick={(e) => e.stopPropagation()}
                        className="mt-0.5 p-0.5 text-[#E08E45]/70 hover:text-[#E08E45] cursor-grab active:cursor-grabbing shrink-0"
                        title="Drag playing track (or selected queue tracks) to playlist"
                      >
                        <GripVertical className="w-3 h-3" />
                      </span>
                      <input
                        type="checkbox"
                        checked={isQSelected}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleQueueRowSelect(e, cur, true);
                        }}
                        onChange={() => {}}
                        aria-label={`Select ${cur.title}`}
                        className={`mt-1 accent-[#E08E45] rounded cursor-pointer shrink-0 transition-opacity ${
                          isQSelected || selectedQueueTracks.length > 0
                            ? 'opacity-100'
                            : 'opacity-0 group-hover:opacity-100'
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] font-mono uppercase text-[#E08E45] font-bold flex items-center gap-1.5">
                          {effectivePlaying ? (
                            <span className="flex items-end gap-[2px] h-2.5" aria-hidden="true">
                              <span className="w-[2px] h-full bg-[#E08E45] rounded-full fazer-eq-bar" />
                              <span className="w-[2px] h-full bg-[#E08E45] rounded-full fazer-eq-bar fazer-eq-bar-delay-1" />
                              <span className="w-[2px] h-full bg-[#E08E45] rounded-full fazer-eq-bar fazer-eq-bar-delay-2" />
                            </span>
                          ) : (
                            <Play className="w-2.5 h-2.5 opacity-75" />
                          )}
                          <span>{effectivePlaying ? 'Now Playing' : 'Loaded'}</span>
                          {(() => {
                            const badge = getTrackSourceBadge(cur);
                            return (
                              <span
                                title={badge.tooltip}
                                className={`inline-flex items-center gap-1 px-1.5 py-0 rounded border normal-case font-sans font-medium text-[9px] leading-tight ${badge.badgeClass}`}
                              >
                                <span
                                  className="w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{ backgroundColor: badge.dotColor }}
                                />
                                <span>{badge.label}</span>
                              </span>
                            );
                          })()}
                        </div>
                        <div className="text-xs font-bold text-white truncate mt-0.5">
                          {cur.title}
                        </div>
                        <div className="text-[11px] text-[#D1D5DB] truncate flex items-center gap-1 min-w-0">
                          <button
                            type="button"
                            draggable={false}
                            onMouseDown={(e) => {
                              if (!e.shiftKey) e.stopPropagation();
                            }}
                            onClick={(e) => {
                              if (e.shiftKey || e.ctrlKey || e.metaKey) {
                                e.stopPropagation();
                                handleQueueRowSelect(e, cur, false);
                                return;
                              }
                              e.stopPropagation();
                              setMobileDrawerOpen(false);
                              handleVisitArtist(cur.artist, null);
                            }}
                            className="hover:text-[#E08E45] hover:underline underline-offset-2 truncate shrink"
                            title={`Go to artist: ${cur.artist}`}
                          >
                            {cur.artist}
                          </button>
                          <span className="text-[#6B7280] shrink-0" aria-hidden="true">·</span>
                          <button
                            type="button"
                            draggable={false}
                            onMouseDown={(e) => {
                              if (!e.shiftKey) e.stopPropagation();
                            }}
                            onClick={(e) => {
                              if (e.shiftKey || e.ctrlKey || e.metaKey) {
                                e.stopPropagation();
                                handleQueueRowSelect(e, cur, false);
                                return;
                              }
                              handleGoToTrackAlbum(cur, e);
                            }}
                            className="hover:text-[#E08E45] hover:underline underline-offset-2 truncate shrink"
                            title={`Open album: ${cur.album || curOrigin.primary}`}
                          >
                            {curOrigin.primary}
                          </button>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenAddToMenu(cur, e.currentTarget.getBoundingClientRect());
                        }}
                        className="p-1 rounded text-[#E08E45] hover:bg-[#E08E45]/20 shrink-0"
                        title="Add playing track to playlist…"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })()}

                {(queueShowAll ? queueSnap.upNext : queueSnap.upNext.slice(0, 80)).map((t, i) => {
                  const isQSelected = selectedQueueIdSet.has(t.id);
                  const origin = getTrackOriginLabel(t);
                  return (
                    <div
                      key={`q-${t.id}-${i}`}
                      data-queue-track-id={t.id}
                      draggable
                      onDragStart={(e) => {
                        if ((e.target as HTMLElement)?.closest('button, input, a')) {
                          e.preventDefault();
                          return;
                        }
                        handleQueueDragStart(e, t, 'queue');
                      }}
                      onDragEnd={() => {
                        clearActiveDraggedTrack();
                        setDraggingTrackTitle(null);
                      }}
                      onClick={(e) => {
                        if (queueMarqueeActiveRef.current || performance.now() - queueLastMarqueeEndAtRef.current < 260) return;
                        if (handleQueueRowSelect(e, t, false)) return;
                        if ((e.target as HTMLElement)?.closest('button, input, a')) return;
                        if (isQSelected) {
                          queueSelectionAnchorRef.current = null;
                          setSelectedQueueIds([]);
                          return;
                        }
                        if (selectedQueueTracks.length > 0) {
                          queueSelectionAnchorRef.current = null;
                          setSelectedQueueIds([]);
                        }
                        void player.playFromQueue(t);
                      }}
                      onContextMenu={(e) => handleOpenQueueContextMenu(e, t)}
                      title="Click to play · Drag to any playlist · Shift+Click/Drag or Ctrl+Click to highlight · Click selected again to unselect"
                      className={`group flex items-center gap-1.5 px-1.5 py-1.5 rounded-md transition-colors cursor-grab active:cursor-grabbing ${
                        isQSelected
                          ? 'bg-[#E08E45]/20 ring-1 ring-[#E08E45]/60'
                          : 'hover:bg-[#E08E45]/12 active:bg-[#E08E45]/20'
                      }`}
                    >
                      <span
                        data-queue-drag-handle="true"
                        draggable
                        onDragStart={(e) => handleQueueDragStart(e, t, 'queue')}
                        onDragEnd={() => {
                          clearActiveDraggedTrack();
                          setDraggingTrackTitle(null);
                        }}
                        onClick={(e) => e.stopPropagation()}
                        className="p-0.5 text-[#4B5563] hover:text-[#9CA3AF] cursor-grab active:cursor-grabbing shrink-0"
                        title="Drag to playlist (drags all highlighted queue songs)"
                      >
                        <GripVertical className="w-3 h-3" />
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          queueSelectionAnchorRef.current = t.id;
                          if (selectedQueueTracks.length > 0) setSelectedQueueIds([]);
                          void player.playFromQueue(t);
                        }}
                        className="w-5 h-5 rounded-full flex items-center justify-center text-[#6B7280] group-hover:text-[#0B0C0E] group-hover:bg-[#E08E45] transition-colors shrink-0"
                        title={`Play "${t.title}"`}
                        aria-label={`Play ${t.title}`}
                      >
                        <span className="font-mono text-[10px] tabular-nums group-hover:hidden">
                          {i + 1}
                        </span>
                        <Play className="w-2.5 h-2.5 fill-current ml-0.5 hidden group-hover:block" />
                      </button>
                      <div className="flex-1 min-w-0 text-left">
                        <div className="text-xs text-[#E5E7EB] group-hover:text-white font-medium truncate">
                          {t.title}
                        </div>
                        <div className="text-[11px] text-[#6B7280] group-hover:text-[#9CA3AF] flex items-center gap-1.5 min-w-0">
                          <div className="truncate flex items-center gap-1 min-w-0">
                            <button
                              type="button"
                              draggable={false}
                              onMouseDown={(e) => {
                                if (!e.shiftKey) e.stopPropagation();
                              }}
                              onClick={(e) => {
                                if (e.shiftKey || e.ctrlKey || e.metaKey) {
                                  e.stopPropagation();
                                  handleQueueRowSelect(e, t, false);
                                  return;
                                }
                                e.stopPropagation();
                                setMobileDrawerOpen(false);
                                handleVisitArtist(t.artist, null);
                              }}
                              className="hover:text-[#E08E45] hover:underline underline-offset-2 truncate shrink"
                              title={`Go to artist: ${t.artist}`}
                            >
                              {t.artist}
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
                                  handleQueueRowSelect(e, t, false);
                                  return;
                                }
                                handleGoToTrackAlbum(t, e);
                              }}
                              className="hover:text-[#E08E45] hover:underline underline-offset-2 truncate shrink"
                              title={`Open album: ${t.album || origin.primary}`}
                            >
                              {origin.primary}
                            </button>
                          </div>
                          {(() => {
                            const badge = getTrackSourceBadge(t);
                            return (
                              <span
                                title={badge.tooltip}
                                className={`inline-flex items-center gap-1 px-1 py-0 rounded border text-[9px] font-medium leading-tight shrink-0 ${badge.badgeClass}`}
                              >
                                <span
                                  className="w-1 h-1 rounded-full shrink-0"
                                  style={{ backgroundColor: badge.dotColor }}
                                />
                                <span>{badge.label}</span>
                              </span>
                            );
                          })()}
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <input
                          type="checkbox"
                          checked={isQSelected}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleQueueRowSelect(e, t, true);
                          }}
                          onChange={() => {}}
                          aria-label={`Select ${t.title}`}
                          className={`accent-[#E08E45] rounded cursor-pointer shrink-0 transition-opacity ${
                            isQSelected || selectedQueueTracks.length > 0
                              ? 'opacity-100'
                              : 'opacity-0 group-hover:opacity-100'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenAddToMenu(t, e.currentTarget.getBoundingClientRect());
                          }}
                          className="opacity-0 group-hover:opacity-100 p-1 rounded text-[#9CA3AF] hover:text-[#E08E45]"
                          title="Add to playlist…"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRemoveTracksFromQueue([t]);
                          }}
                          className="opacity-0 group-hover:opacity-100 p-1 rounded text-[#6B7280] hover:text-red-400"
                          title="Remove from queue"
                          aria-label={`Remove ${t.title} from queue`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}

                {!queueShowAll && queueSnap.upNext.length > 80 && (
                  <button
                    type="button"
                    onClick={() => setQueueShowAll(true)}
                    className="w-full py-1.5 rounded-md bg-white/[0.04] hover:bg-white/[0.08] text-[11px] font-mono text-[#9CA3AF] hover:text-white transition-colors"
                  >
                    Show all {queueSnap.upNext.length} queued tracks
                  </button>
                )}
              </div>
            )}

            {/* Queue Fade On/Off Toggle directly below the Queue list (ON by default) */}
            <div className="shrink-0 pt-2 border-t border-white/[0.07] flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <AudioWaveform
                  className={`w-3.5 h-3.5 shrink-0 ${
                    audioSnap.crossfadeEnabled ? 'text-[#E08E45]' : 'text-[#6B7280]'
                  }`}
                />
                <span className="text-[11px] font-medium text-[#D1D5DB] truncate">
                  Queue Fade
                </span>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  className="px-1.5 py-0.5 rounded bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] font-mono text-[10px] tabular-nums text-[#9CA3AF] hover:text-[#F3F4F6] transition-colors shrink-0"
                  title="Change default queue fade time in Settings"
                >
                  {audioSnap.crossfadeEnabled
                    ? audioSnap.crossfadeSeconds <= 0
                      ? '0s'
                      : `${audioSnap.crossfadeSeconds}s`
                    : 'Instant'}
                </button>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={audioSnap.crossfadeEnabled}
                onClick={() => {
                  const next = !audioSnap.crossfadeEnabled;
                  player.setCrossfadeEnabled(next);
                  saveSettings({ crossfadeEnabled: next, queueFadeVersion: 2 });
                  showNotice(
                    next
                      ? `Queue Fade ON (${audioSnap.crossfadeSeconds}s)`
                      : 'Queue Fade OFF — skipping cuts immediately'
                  );
                }}
                className={`relative inline-flex h-5 w-10 shrink-0 items-center rounded-full border transition-colors ${
                  audioSnap.crossfadeEnabled
                    ? 'bg-[#E08E45] border-[#E08E45]'
                    : 'bg-[#171A21] border-white/15'
                }`}
                title={
                  audioSnap.crossfadeEnabled
                    ? `Fade ON (${audioSnap.crossfadeSeconds}s) — click to turn OFF for instant skip`
                    : 'Fade OFF (instant skip) — click to turn Fade ON'
                }
              >
                <span
                  className={`inline-block h-3.5 w-3.5 rounded-full shadow transition-transform ${
                    audioSnap.crossfadeEnabled
                      ? 'translate-x-5 bg-[#0B0C0E]'
                      : 'translate-x-0.5 bg-[#9CA3AF]'
                  }`}
                />
              </button>
            </div>
          </section>

          {/* Queue Scope: Shuffle Toggle + Multi-Genre Portal Sonic Chooser */}
          <section className="shrink-0 pt-3 border-t border-white/[0.07] space-y-2 fazer-playmode-box">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-display font-semibold text-[#D1D5DB]">Queue Scope</h2>
              <span className="font-mono text-[10px] text-[#E08E45] font-semibold">
                {queueSnap.mode === 'random' ? 'Shuffle' : 'In Order'}
              </span>
            </div>
            {(() => {
              const isShuffled = queueSnap.mode === 'random';
              const activeLabel = formatAllowedTypesLabel(
                sidebarRandomizerPrefs.allowedTypes,
                false
              );
              const applySidebarShuffleToggle = () => {
                const pool = getFilteredAudioPool(
                  sidebarRandomizerPrefs.allowedTypes,
                  sidebarRandomizerPrefs.useSonicTrueType
                );
                if (pool.length === 0) {
                  showNotice('Add songs to your library to shuffle playback');
                  return;
                }
                if (isShuffled) {
                  player.applyLibraryOrder(pool, false);
                  saveSettings({ playMode: 'playlist' });
                  showNotice(`In Order playback · ${pool.length} songs`);
                } else {
                  const reordered = subjectiveRandomizeTracks(pool, tasteProfile, currentTrack);
                  player.applyLibraryOrder(reordered, true);
                  saveSettings({ playMode: 'random' });
                  showNotice(`Shuffle ON · ${reordered.length} ${activeLabel} tracks`);
                }
              };
              return (
                <div className="flex items-center gap-1.5 p-1 rounded-lg bg-[#0B0C0E] border border-white/[0.1] fazer-playmode-track">
                  <button
                    type="button"
                    onClick={applySidebarShuffleToggle}
                    aria-pressed={isShuffled}
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-[11px] rounded-md transition-colors whitespace-nowrap ${
                      isShuffled
                        ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold shadow-sm'
                        : 'bg-[#151822] text-[#D1D5DB] hover:text-white hover:bg-white/[0.08] font-medium'
                    }`}
                    title={
                      isShuffled
                        ? 'Shuffle ON — click to switch back to In Order playback'
                        : 'In Order — click to turn Shuffle ON'
                    }
                  >
                    <Shuffle className="w-3 h-3 shrink-0" />
                    <span>{isShuffled ? 'Shuffle' : 'In Order'}</span>
                  </button>

                  <SonicGenreChooser
                    allowedTypes={sidebarRandomizerPrefs.allowedTypes}
                    useSonicTrueType={sidebarRandomizerPrefs.useSonicTrueType}
                    counts={sidebarSonicCounts}
                    onToggleType={handleToggleSidebarAllowedType}
                    onResetAll={handleResetSidebarAllowedTypes}
                    onToggleUseSonicTrueType={handleToggleSidebarSonicTrueType}
                    size="xs"
                    align="left"
                  />
                </div>
              );
            })()}
            <p className="text-[11px] text-[#9CA3AF] leading-relaxed">
              Combine multiple sonic genres or toggle Shuffle on the fly.
            </p>
          </section>
        </aside>

        {/* Primary View Stage */}
        <main
          className={`flex-1 min-w-0 flex flex-col overflow-hidden ${
            activeTab === 'library' || activeTab === 'images'
              ? ''
              : libraryViewLayout === 'split'
                ? 'lg:rounded-xl lg:border lg:border-white/[0.08] fazer-stage'
                : 'fazer-stage'
          }`}
        >
          {(activeTab === 'library' || activeTab === 'images') && (
            <LibraryView
              key={activeTab === 'images' ? 'images-tab' : 'library-tab'}
              forcedSubtab={activeTab === 'images' ? 'images' : undefined}
              activeAccountName={activeLibraryUsername}
              uiSizeMode={uiSizeMode}
              repeatMode={queueSnap.repeatMode}
              loopCount={queueSnap.loopCount}
              loopsRemaining={queueSnap.loopsRemaining}
              inActiveJam={inActiveJam}
              onSetRepeatMode={handleSetRepeatMode}
              onSetLoopCount={handleSetLoopCount}
              tracks={displayedTracks}
              fullCatalog={catalog}
              currentTrack={currentTrack}
              isPlaying={effectivePlaying}
              searchQuery={searchQuery}
              searching={searching}
              searchMatches={searchDropdownMatches}
              onSelectSearchTrack={(track) => {
                if (track.mediaKind === 'image') {
                  handleOpenImage(track);
                  return;
                }
                void player.bumpAndFadeToTrack(track);
                showNotice(
                  audioSnap.crossfadeEnabled && audioSnap.crossfadeSeconds >= 0.05
                    ? `Fading to "${track.title}" (bumped in queue)`
                    : `Playing "${track.title}" (bumped in queue)`
                );
              }}
              onQueueSearchTrackNext={(track) => {
                if (track.mediaKind === 'image') return;
                player.queueUpNext(track);
                setQueueSnap(player.getQueueSnapshot());
                triggerQueueFlash(track.title, 1);
                showNotice(`Queued "${track.title}" up next`);
              }}
              activePlaylist={activeTab === 'images' ? null : activePlaylist}
              allPlaylists={savedPlaylists}
              sourceFilter={activeTab === 'images' ? null : sourceFilterLabel}
              selectedArtist={activeTab === 'images' ? null : selectedArtist}
              selectedAlbum={activeTab === 'images' ? null : selectedAlbum}
              isFavorite={(id) => playlists.isFavorite(id)}
              nativeLikeSyncMap={nativeLikeSyncMap}
              notesMap={notesMap}
              onSearchChange={setSearchQuery}
              onClearSourceFilter={() => setSourceFilterId(null)}
              onBackToLibrary={() => {
                setActivePlaylistId(null);
                setViewingHistory(false);
                setSelectedArtist(null);
                setSelectedAlbum(null);
              }}
              onSelectPlaylist={(playlistId) => {
                setViewingHistory(false);
                setSourceFilterId(null);
                setSelectedArtist(null);
                setSelectedAlbum(null);
                setActivePlaylistId(playlistId);
              }}
              onVisitArtist={handleVisitArtist}
              onLocateTrackOnDrive={(t) => void handleLocateTrackOnDrive(t)}
              uiLanguage={socialSettings.uiLanguage ?? 'en'}
              onClearArtistSelection={() => {
                setSelectedArtist(null);
                setSelectedAlbum(null);
              }}
              onPlayTrack={(t, contextList) => {
                if (t.sourceId === 'local' && t.mediaKind !== 'image' && !t.artworkUrl) {
                  void localProvider.crawlFolderArtworkForTrack(t);
                }
                void (contextList && contextList.length > 0
                  ? player.playTrackInList(t, contextList)
                  : player.playTrack(t));
              }}
              onPlayAll={(list, meta) => {
                const audioOnly = list.filter((t) => isQueueMusicTrack(t));
                const target = audioOnly.length > 0 ? audioOnly : list;
                if (target.length === 0) return;
                void player.playTrackList(target, 0);
                const label = meta?.label || target[0]?.album || 'Selection';
                const kindLabel =
                  meta?.kind === 'album'
                    ? `album "${label}"`
                    : meta?.kind === 'artist'
                      ? `${label}`
                      : meta?.kind === 'playlist'
                        ? `playlist "${label}"`
                        : `"${label}"`;
                triggerQueueFlash(label, target.length);
                showNotice(
                  `Sent ${kindLabel} to Queue (${target.length} ${target.length === 1 ? 'track' : 'tracks'}) · Playing "${target[0].title}"`
                );
              }}
              onQueueTracks={(list, meta) => {
                const audioOnly = list.filter((t) => isQueueMusicTrack(t));
                const target = audioOnly.length > 0 ? audioOnly : list.filter((t) => t.mediaKind !== 'image');
                if (target.length === 0) return;
                if (meta?.mode === 'end') {
                  for (let i = 0; i < target.length; i++) {
                    player.queueToEnd(target[i]);
                  }
                } else {
                  for (let i = target.length - 1; i >= 0; i--) {
                    player.queueUpNext(target[i]);
                  }
                }
                setQueueSnap(player.getQueueSnapshot());
                const label = meta?.label || target[0]?.album || 'Selection';
                const kindLabel =
                  meta?.kind === 'album'
                    ? `album "${label}"`
                    : meta?.kind === 'artist'
                      ? `${label}`
                      : meta?.kind === 'playlist'
                        ? `playlist "${label}"`
                        : `"${label}"`;
                triggerQueueFlash(label, target.length);
                showNotice(
                  `Queued ${kindLabel} (${target.length} ${target.length === 1 ? 'track' : 'tracks'}) ${meta?.mode === 'end' ? 'at end of queue' : 'up next'}`
                );
              }}
              onDeletePlaylist={(id) => {
                playlists.delete(id);
                setSavedPlaylists(playlists.list());
                if (activePlaylistId === id) setActivePlaylistId(null);
                if (activeQueuePlaylistId === id) setActiveQueuePlaylistId(null);
                if (hoverVibeBanner?.playlistId === id) setHoverVibeBanner(null);
                if (user) {
                  void unpublishVinePlaylist(user.uid, id).catch(() => {});
                }
                showNotice('Playlist deleted');
              }}
              onCreatePlaylistTab={handleCreatePlaylistTab}
              onRenamePlaylistTab={handleRenamePlaylistTab}
              onAddTrackToPlaylist={handleAddTrackToPlaylist}
              onRemoveTrackFromPlaylist={handleRemoveTrackFromPlaylist}
              onUsePlaylistAsQueue={handleUsePlaylistAsQueue}
              onTogglePlaylistVisibility={handleTogglePlaylistVisibility}
              checkedSourcesCount={player.getCheckedSourcesCount()}
              activeQueuePlaylistId={activeQueuePlaylistId}
              aiMatchingTrackId={aiMatchingTrackId}
              onToggleFavorite={handleToggleFavorite}
              onOpenAddToMenu={handleOpenAddToMenu}
              onOpenNoteEditor={setNoteEditorTarget}
              onDeleteNote={handleDeleteNote}
              onAddFilesClick={() => void handlePickFiles()}
              onOpenImage={handleOpenImage}
              onResolveImageUrl={handleResolveImageUrl}
              onSendToFaze={(target) => setFazeShareTargets([target])}
              onSendTracksToFaze={handleSendTracksToFaze}
              selectionLoopIds={queueSnap.selectionLoopIds}
              onLoopSelectionInfinitely={handleLoopSelectionInfinitely}
              onAddToLoopSelection={handleAddToLoopSelection}
              onReleaseSelectionLoop={handleReleaseSelectionLoop}
              onEnqueueMoreLikeThis={(tracks) => void handleEnqueueMoreLikeThis(tracks)}
              onAddTracksToPlaylist={handleAddTracksToPlaylist}
              onCreatePlaylistFromTracks={handleCreatePlaylistFromTracks}
              recentlyUpdatedPlaylistId={recentlyUpdatedPlaylistId}
              onAuditionTrack={handleAuditionTrack}
              auditionSeconds={socialSettings.auditionSeconds}
              publicProfiles={publicProfiles}
              myUid={user?.uid ?? null}
              isUserOnline={Boolean(user)}
              videoAdMode={videoAdMode}
              adPlaying={ytSnap.commercialDetected}
              onSignInRequest={() => setAuthModalOpen(true)}
              onOpenProxyRoom={handleOpenProxyRoom}
              layoutMode={libraryViewLayout}
              onAddYouTubeLinks={(raw, mode) => handleAddYouTubeLinks(mode, raw)}
              onSyncViewPlayhead={(list, viewKind) =>
                void player.applyViewContext(list, {
                  viewKind,
                  isDrilledIn: Boolean(selectedArtist || selectedAlbum),
                })
              }
              onApplyOrderedQueue={(ordered, label) => {
                player.applyOrderedQueue(ordered);
                saveSettings({ playMode: 'playlist' });
                showNotice(`Queue set to In Order · ${label}`);
              }}
              playMode={queueSnap.mode}
              onApplyLibraryOrder={(ordered, randomized, label) => {
                player.applyLibraryOrder(ordered, randomized);
                saveSettings({ playMode: randomized ? 'random' : 'playlist' });
                if (label) showNotice(label);
              }}
              onResolveTrackAudioUrl={(track) => player.resolveTrackAudioUrl(track)}
              suspectTrackCount={suspectTrackCount}
              onOpenTrackRecovery={() => setTrackRecoveryOpen(true)}
              onNotify={(msg) => showNotice(msg)}
            />
          )}

          {activeTab === 'visualizer' && (
            <ErrorBoundary label="Visualizer & 3D Proxy Room">
              <VisualizerStage
                audio={engine}
                snapshot={audioSnap}
                queue={queueSnap}
                visualizerId={visualizerId}
                quality={visualizerQuality}
                jamMessages={jamMessages}
                activeJamTitle={activeJam?.title ?? null}
                furniture={furniture}
                avatarStyle={avatarStyle}
                avatarColor={avatarColor}
                peekingProfile={peekingProfile}
                onSelectVisualizer={(id) => {
                  setVisualizerId(id);
                  saveSettings({ visualizerId: id });
                }}
                onSelectQuality={(q) => {
                  setVisualizerQuality(q);
                  saveSettings({ visualizerQuality: q });
                }}
                onOpenExtendedMix={() => setExtendedMixOpen(true)}
                onPlayTrack={(t) => void player.playTrack(t)}
                onOpenAddToMenu={handleOpenAddToMenu}
                onUpdateFurniture={handleUpdateFurniture}
                onUpdateAvatar={handleUpdateAvatar}
                onExitPeek={() => setPeekingProfile(null)}
                onPlayVisitorSong={handlePlayVisitorSong}
                uiLanguage={socialSettings.uiLanguage ?? 'en'}
                translateMessagesEnabled={Boolean(socialSettings.translateMessagesEnabled)}
                myUid={user?.uid ?? null}
              />
            </ErrorBoundary>
          )}

          {activeTab === 'jams' && (
            <ErrorBoundary label="Jams & Social Messaging">
              <JamsAndSocialView
                brandName={socialSettings.brandName}
                audio={engine}
                user={user}
                authReady={authReady}
                authError={authError}
                myProfile={myProfile}
                myFazeHandle={myFazeHandle}
                publicProfiles={publicProfiles}
                jams={jams}
                activeJam={activeJam}
                jamQueue={jamQueue}
                jamMessages={jamMessages}
                localJamQueue={localJamQueue}
                localSessionMessages={localSessionMessages}
                savedJamSessions={savedJamSessions}
                soloOpenDays={soloOpenDays}
                historyEntries={historyEntries}
                fazeInbox={fazeInbox}
                fazeSent={fazeSent}
                catalog={catalog}
                currentTrack={currentTrack}
                settings={socialSettings}
                savedPlaylists={savedPlaylists}
                vinePlaylists={vinePlaylists}
                savedAccounts={savedAccounts}
                activeAccount={activeAccount}
                onSignIn={handleSignIn}
                onSignInRedirect={handleSignInRedirect}
                onOpenAuthModal={() => setAuthModalOpen(true)}
                onClearAuthError={() => setAuthError(null)}
                onSignOut={handleSignOut}
                onSwitchAccount={handleSwitchAccount}
                onCreateLocalAccount={handleCreateLocalAccount}
                onRemoveAccount={handleRemoveAccount}
                onSelectJam={setActiveJamId}
                onUpdateStatus={handleUpdateStatus}
                onUpdateProfileMeta={handleUpdateProfileMeta}
                onUpdateSocialSettings={handleUpdateSocialSettings}
                onAddLocalQueueItem={handleAddLocalQueueItem}
                onToggleLocalQueueGreyedOut={handleToggleLocalQueueGreyedOut}
                onRemoveLocalQueueItem={handleRemoveLocalQueueItem}
                onUpvoteLocalQueueItem={handleUpvoteLocalQueueItem}
                onAddLocalSessionMessage={handleAddLocalSessionMessage}
                onOpenFazeShare={handleOpenFazeShare}
                onDeleteFazeShare={handleDeleteFazeShare}
                onPlayTrack={(track, list) => {
                  const targetList = list && list.length > 0 ? list : [track];
                  const idx = Math.max(
                    0,
                    targetList.findIndex((t) => t.id === track.id)
                  );
                  void player.playTrackList(targetList, idx);
                }}
                onAuditionTrack={handleAuditionTrack}
                onPlayJamTrack={handlePlayJamTrack}
                onPlayPlaylistTracks={(list) => void player.playTrackList(list, 0)}
                onUsePlaylistAsQueue={handleUsePlaylistAsQueue}
                onTogglePlaylistVisibility={handleTogglePlaylistVisibility}
                onCreatePlaylistFromTracks={handleCreatePlaylistFromTracks}
                onAddTracksToPlaylist={handleAddTracksToPlaylist}
                onSendTracksToFaze={handleSendTracksToFaze}
                onLoopSelectionInfinitely={handleLoopSelectionInfinitely}
                onOpenSettings={() => setSettingsOpen(true)}
                onOpenProxyRoom={handleOpenProxyRoom}
                onOpenWindowStream={() => setWindowStreamPickerOpen(true)}
                windowStreamActive={windowStreamStatus.active}
                windowStreamRecording={windowStreamStatus.recording}
                onNotify={(msg, tone) => showNotice(msg, tone)}
              />
            </ErrorBoundary>
          )}

          {activeTab === 'dossier' && (
            <DossierAndRoadmapView
              brandName={socialSettings.brandName}
              onSelectBrand={(name) => handleUpdateSocialSettings({ brandName: name })}
            />
          )}

          {activeTab === 'sources' && (
            <SourcesAndImporterView
              providers={player.getProviders()}
              catalog={catalog}
              onConnectProvider={handleConnectProvider}
              onDisconnectProvider={handleDisconnectProvider}
              onAddFiles={(files) => void handleAddFiles(files)}
              onAddYouTubeLinks={(raw, mode) => handleAddYouTubeLinks(mode, raw)}
              onSetSourceConnected={handleSetExternalSourceConnected}
              onSyncSourceTracks={handleSyncExternalSourceTracks}
              onSaveImportedPlaylist={(name, tracks) => {
                const scTracks = tracks.filter((t) => t.sourceId === 'soundcloud');
                if (scTracks.length > 0) {
                  handleSyncExternalSourceTracks('soundcloud', scTracks);
                }
                const bcTracks = tracks.filter((t) => t.sourceId === 'bandcamp-local');
                if (bcTracks.length > 0) {
                  handleSyncExternalSourceTracks('bandcamp-local', bcTracks);
                }
                const created = playlists.create(name, tracks);
                setSavedPlaylists(playlists.list());
                setViewingHistory(false);
                setActivePlaylistId(created.id);
                setActiveTab('library');
                showNotice(`Saved "${created.name}" (${tracks.length} tracks)`);
              }}
              onOpenRepoTab={IS_TAURI_DESKTOP ? undefined : () => setActiveTab('repo')}
              onNotify={(msg) => showNotice(msg)}
            />
          )}

          {activeTab === 'repo' && !IS_TAURI_DESKTOP && <DesktopRepoView />}
        </main>
      </div>

      {/* Desktop & Tablet Bottom Transport Deck (md and up) — sits inside left/center column so Right Studio Rail stretches all the way to the bottom */}
      <footer className="hidden md:flex h-20 shrink-0 border-t border-white/[0.07] fazer-rail pl-[98px] pr-3 lg:pr-4 xl:pr-5 items-center justify-between gap-2.5 lg:gap-4 overflow-hidden">
        {/* Left: Extended Horizontal Now Playing Track + Compact Quick Actions */}
        <div
          draggable={Boolean(currentTrack)}
          onDragStart={(e) => {
            if (!currentTrack) return;
            if ((e.target as HTMLElement)?.closest('button, input, a')) {
              e.preventDefault();
              return;
            }
            setActiveDraggedTrack(currentTrack, 'now-playing');
            attachTrackDragGhost(e.dataTransfer, [currentTrack]);
            const payload = serializeDraggedTrack({
              trackId: currentTrack.id,
              source: 'now-playing',
            });
            try {
              e.dataTransfer.setData(TRACK_DRAG_MIME, payload);
              e.dataTransfer.setData('text/plain', payload);
              e.dataTransfer.effectAllowed = 'copyMove';
            } catch {
              // activeDraggedTrack handles drop reliably
            }
          }}
          onDragEnd={() => {
            clearActiveDraggedTrack();
            setDraggingTrackTitle(null);
          }}
          onContextMenu={(e) => handleGoToTrackAlbum(currentTrack, e)}
          className={`flex items-center gap-2.5 lg:gap-3 flex-1 lg:flex-[1.15] min-w-[165px] lg:min-w-[220px] xl:min-w-[260px] max-w-[520px] rounded-xl px-2 lg:px-2.5 py-1.5 transition-all ${
            currentTrack ? 'fazer-now-playing-deck cursor-grab shadow-lg' : ''
          }`}
          title={
            currentTrack
              ? 'Now Playing · Click title to locate album · Drag to any playlist · Right-click to go to album'
              : undefined
          }
        >
          <div
            className={`w-12 h-12 rounded-lg bg-[#181B22] border-2 overflow-hidden shrink-0 flex items-center justify-center relative ${
              currentTrack ? 'border-[#E08E45] shadow-md' : 'border-white/[0.08]'
            }`}
          >
            {currentTrack?.artworkUrl ? (
              <img
                src={currentTrack.artworkUrl}
                alt={currentTrack.album}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <Disc3 className={`w-5 h-5 ${currentTrack ? 'text-[#E08E45]' : 'text-[#4B5563]'}`} />
            )}
          </div>
          <div className="min-w-0 flex-1">
            {currentTrack && (
              <div className="flex items-center gap-1.5 mb-0.5">
                {effectivePlaying && (
                  <span className="flex items-end gap-[2px] h-2.5 shrink-0" aria-hidden="true">
                    <span className="w-[2px] h-full bg-[#E08E45] rounded-full fazer-eq-bar" />
                    <span className="w-[2px] h-full bg-[#E08E45] rounded-full fazer-eq-bar fazer-eq-bar-delay-1" />
                    <span className="w-[2px] h-full bg-[#E08E45] rounded-full fazer-eq-bar fazer-eq-bar-delay-2" />
                    <span className="w-[2px] h-full bg-[#E08E45] rounded-full fazer-eq-bar fazer-eq-bar-delay-3" />
                  </span>
                )}
                <span className="text-[9px] font-mono font-bold uppercase tracking-widest text-[#E08E45]">
                  {effectivePlaying ? 'Now Playing' : 'Paused'}
                </span>
              </div>
            )}
            <button
              type="button"
              draggable={false}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                if (currentTrack) handleGoToTrackAlbum(currentTrack);
              }}
              className={`block w-full text-left text-[15px] font-display font-bold truncate transition-colors leading-tight cursor-pointer ${
                showBlinkedMsg && currentTrackAttachedMessage
                  ? 'text-[#E08E45]'
                  : currentTrack
                    ? 'text-white hover:text-[#E08E45]'
                    : 'text-[#6B7280]'
              }`}
              title={
                currentTrack
                  ? currentTrackAttachedMessage
                    ? `${currentTrack.title} — Note: “${currentTrackAttachedMessage}”`
                    : `${currentTrack.title} — Click to locate album`
                  : undefined
              }
            >
              {currentTrack
                ? showBlinkedMsg && currentTrackAttachedMessage
                  ? `“${currentTrackAttachedMessage}”`
                  : currentTrack.title
                : 'Nothing playing'}
            </button>
            {currentTrack ? (
              <div className="text-xs text-[#9CA3AF] truncate mt-0.5 flex items-center gap-1 min-w-0">
                <button
                  type="button"
                  draggable={false}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleVisitArtist(currentTrack.artist, null);
                  }}
                  className="hover:text-[#E08E45] hover:underline underline-offset-2 truncate shrink cursor-pointer"
                  title={`Visit ${currentTrack.artist}`}
                >
                  {currentTrack.artist}
                </button>
                <span className="text-[#4B5563] shrink-0" aria-hidden="true">·</span>
                <button
                  type="button"
                  draggable={false}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => handleGoToTrackAlbum(currentTrack, e)}
                  className="hover:text-[#E08E45] hover:underline underline-offset-2 truncate shrink cursor-pointer"
                  title={`Open album: ${getTrackOriginLabel(currentTrack).primary} (${currentTrack.sourceName})`}
                >
                  {getTrackOriginLabel(currentTrack).primary}
                </button>
              </div>
            ) : (
              <div className="text-xs text-[#9CA3AF] truncate mt-0.5">
                Choose any song, video, image, YouTube link, or drop media files
              </div>
            )}
          </div>

          {currentTrack && (
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenAddToMenu(currentTrack, e.currentTarget.getBoundingClientRect());
                }}
                className="p-1 rounded text-[#6B7280] hover:text-[#E08E45] hover:bg-white/10 transition-colors"
                title="Add playing song to a playlist…"
              >
                <ListPlus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleSendTrackToFaze(currentTrack)}
                className="p-1 rounded text-[#6B7280] hover:text-[#E08E45] hover:bg-white/10 transition-colors"
                title="Send playing track to a FAZE user"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setNoteEditorTarget({
                    key: makeTrackNoteKey(currentTrack.id),
                    targetType: 'track',
                    targetId: currentTrack.id,
                    title: currentTrack.title,
                    subtitle: `${currentTrack.artist} · ${getTrackOriginLabel(currentTrack).primary}`,
                    artistName: currentTrack.artist,
                    albumName: currentTrack.album,
                    sourceName: currentTrack.sourceName,
                  })
                }
                className={`p-1 rounded hover:bg-white/10 transition-colors ${
                  notesMap[makeTrackNoteKey(currentTrack.id)]
                    ? 'text-[#E08E45]'
                    : 'text-[#6B7280] hover:text-[#F3F4F6]'
                }`}
                title={
                  notesMap[makeTrackNoteKey(currentTrack.id)]
                    ? `Note: ${notesMap[makeTrackNoteKey(currentTrack.id)].body}`
                    : 'Add note for this track'
                }
              >
                <StickyNote className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleToggleFavorite(currentTrack)}
                className={`p-1 rounded hover:bg-white/10 transition-colors relative ${
                  currentIsFav ? 'text-[#E08E45]' : 'text-[#6B7280] hover:text-[#F3F4F6]'
                }`}
                title={
                  currentIsFav
                    ? nativeLikeSyncMap[currentTrack.id]?.message || 'Liked in Favorites'
                    : `Like & sync to ${currentTrack.sourceName} + Favorites`
                }
              >
                <Heart className={`w-3.5 h-3.5 ${currentIsFav ? 'fill-current' : ''}`} />
                {currentIsFav && nativeLikeSyncMap[currentTrack.id]?.status === 'synced' && (
                  <CheckCircle2 className="w-2.5 h-2.5 text-emerald-400 absolute bottom-0 right-0 bg-[#111318] rounded-full" />
                )}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenAddToMenu(currentTrack, e.currentTarget.getBoundingClientRect());
                }}
                className="p-1 rounded text-[#6B7280] hover:text-[#F3F4F6] hover:bg-white/10 transition-colors"
                title="Add to playlist, send to FAZE, visit artist, or note…"
              >
                <MoreHorizontal className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Transport Controls + Extended Mix + Crossfade + Volume + Seek Scrubber */}
        <div className="flex-[1.35] min-w-0 flex flex-col items-center gap-1.5">
          <div className="flex items-center justify-center flex-nowrap gap-1.5 lg:gap-2.5 w-full min-w-0">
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
              className="w-8 h-8 rounded-full bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] flex items-center justify-center transition-colors shrink-0"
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
              onClick={(e) => void player.next(e.shiftKey ? false : undefined)}
              className="p-1.5 rounded-full text-[#9CA3AF] hover:text-[#F3F4F6] transition-colors"
              aria-label="Next track"
              title={
                audioSnap.crossfadeEnabled
                  ? `Next track (${audioSnap.crossfadeSeconds}s fade · Shift+Click to cut immediately)`
                  : 'Next track (instant skip)'
              }
            >
              <SkipForward className="w-4 h-4 fill-current" />
            </button>

            {/* Single Graphic-Switching Loop Button (exists in one place only: bottom bar) */}
            {!inActiveJam && (
              <button
                type="button"
                onClick={handleCycleRepeatMode}
                className={`p-1.5 rounded-lg border transition-colors shrink-0 ${
                  queueSnap.repeatMode === 'one'
                    ? 'bg-[#E08E45] border-[#E08E45] text-[#0B0C0E]'
                    : queueSnap.repeatMode === 'all'
                      ? 'text-[#E08E45] bg-[#E08E45]/15 border-[#E08E45]/50'
                      : 'text-[#6B7280] hover:text-[#F3F4F6] bg-[#151821] border-white/10'
                }`}
                title={
                  queueSnap.repeatMode === 'one'
                    ? 'Loop One (click to turn Loop Off)'
                    : queueSnap.repeatMode === 'all'
                      ? 'Loop All (click for Loop One)'
                      : 'Loop Off (click for Loop All)'
                }
                aria-label={`Loop mode: ${queueSnap.repeatMode}`}
              >
                {queueSnap.repeatMode === 'one' ? (
                  <Repeat1 className="w-3.5 h-3.5" />
                ) : (
                  <Repeat
                    className={`w-3.5 h-3.5 ${queueSnap.repeatMode === 'off' ? 'opacity-50' : ''}`}
                  />
                )}
              </button>
            )}

            {/* Single Graphic-Switching UI Size Button (exists in one place only: bottom bar) */}
            <button
              type="button"
              onClick={handleCycleUiSizeMode}
              className={`p-1.5 rounded-lg border transition-colors shrink-0 ${
                uiSizeMode !== 'standard'
                  ? 'text-[#E08E45] bg-[#E08E45]/15 border-[#E08E45]/50'
                  : 'text-[#9CA3AF] hover:text-[#F3F4F6] bg-[#151821] border-white/10'
              }`}
              title={
                uiSizeMode === 'compact'
                  ? 'UI Size: Compact (click for Standard)'
                  : uiSizeMode === 'large'
                    ? 'UI Size: Large (click for Compact)'
                    : 'UI Size: Standard (click for Large)'
              }
              aria-label={`UI size mode: ${uiSizeMode}`}
            >
              {uiSizeMode === 'compact' ? (
                <List className="w-3.5 h-3.5" />
              ) : uiSizeMode === 'large' ? (
                <LayoutGrid className="w-3.5 h-3.5" />
              ) : (
                <Rows3 className="w-3.5 h-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setExtendedMixOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors whitespace-nowrap shrink-0 ${
                extendedMixOpen ||
                audioSnap.autoBeatMatch ||
                Math.abs(audioSnap.playbackSpeed - 1) > 0.01 ||
                Math.abs(audioSnap.toneShift) > 0.1 ||
                audioSnap.eqGains.some((g) => Math.abs(g) > 0.1)
                  ? 'bg-[#E08E45]/18 border-[#E08E45]/60 text-[#E08E45]'
                  : 'bg-[#151821] border-white/10 text-[#9CA3AF] hover:text-[#F3F4F6] hover:border-white/20'
              }`}
              title="Open Extended Mixdown (10-Band EQ, Speed, Tone/Key Lock, Auto Beat Match, Reset)"
              aria-expanded={extendedMixOpen}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Extended Mix</span>
              <span className="lg:hidden">Mix</span>
              {audioSnap.autoBeatMatch && (
                <span className="font-mono text-[10px] tabular-nums text-emerald-300">
                  {audioSnap.targetBpm}
                </span>
              )}
            </button>

            {/* Crossfade & Volume moved right next to Play & Extended Mix */}
            <div className="hidden xl:flex items-center gap-1.5 pl-2 ml-0.5 border-l border-white/[0.08] text-[11px] text-[#9CA3AF] shrink-0">
              <label className="inline-flex items-center gap-1 cursor-pointer select-none whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={audioSnap.crossfadeEnabled}
                  onChange={(e) => {
                    player.setCrossfadeEnabled(e.target.checked);
                    saveSettings({ crossfadeEnabled: e.target.checked, queueFadeVersion: 2 });
                  }}
                  className="accent-[#E08E45]"
                />
                <span>Fade</span>
              </label>
              <input
                type="range"
                min={0}
                max={15}
                step={0.25}
                value={audioSnap.crossfadeSeconds}
                onChange={(e) => {
                  const sec = Number(e.target.value);
                  player.setCrossfadeSeconds(sec);
                  saveSettings({ crossfadeSeconds: sec, queueFadeVersion: 2 });
                }}
                className="studio-slider w-14"
                aria-label="Queue fade duration seconds"
              />
              <span className="font-mono tabular-nums text-[10px] w-8 text-[#D1D5DB]">
                {audioSnap.crossfadeSeconds <= 0 ? '0s' : `${audioSnap.crossfadeSeconds}s`}
              </span>
            </div>

            <div className="flex items-center gap-1.5 pl-2 border-l border-white/[0.08] shrink-0">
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
                step={1}
                value={audioSnap.muted ? 0 : Math.round(audioSnap.volume * 100)}
                onChange={(e) => {
                  const v = Number(e.target.value) / 100;
                  if (audioSnap.muted && v > 0) player.setMuted(false);
                  player.setVolume(v);
                }}
                onPointerUp={(e) => {
                  saveSettings({ volume: Number(e.currentTarget.value) / 100 });
                }}
                onWheel={(e) => {
                  const delta = e.deltaY < 0 ? 4 : -4;
                  const cur = audioSnap.muted ? 0 : Math.round(audioSnap.volume * 100);
                  const next = Math.max(0, Math.min(100, cur + delta)) / 100;
                  if (audioSnap.muted && next > 0) player.setMuted(false);
                  player.setVolume(next);
                  saveSettings({ volume: next });
                }}
                className="studio-slider w-14 lg:w-20"
                aria-label="Master Volume"
              />
            </div>
          </div>

          <div className="w-full flex items-center gap-2.5">
            <span className="text-[11px] font-mono tabular-nums text-[#9CA3AF] w-10 text-right">
              {formatClock(
                scrubValue !== null && timePos.duration > 0
                  ? (scrubValue / 1000) * timePos.duration
                  : timePos.currentTime
              )}
            </span>
            <input
              type="range"
              min={0}
              max={1000}
              step={1}
              value={scrubValue ?? progressValue}
              disabled={!currentTrack || Boolean(currentTrack.isLiveStream) || timePos.duration <= 0}
              onChange={(e) => {
                const nextVal = Number(e.target.value);
                scrubValueRef.current = nextVal;
                setScrubValue(nextVal);
                if (timePos.duration > 0) {
                  player.seek((nextVal / 1000) * timePos.duration);
                }
              }}
              onPointerUp={() => {
                if (scrubValueRef.current !== null && timePos.duration > 0) {
                  const targetSec = (scrubValueRef.current / 1000) * timePos.duration;
                  scrubValueRef.current = null;
                  setScrubValue(null);
                  player.seek(targetSec);
                }
              }}
              onPointerCancel={() => {
                if (scrubValueRef.current !== null && timePos.duration > 0) {
                  const targetSec = (scrubValueRef.current / 1000) * timePos.duration;
                  scrubValueRef.current = null;
                  setScrubValue(null);
                  player.seek(targetSec);
                }
              }}
              onKeyUp={() => {
                if (scrubValueRef.current !== null && timePos.duration > 0) {
                  const targetSec = (scrubValueRef.current / 1000) * timePos.duration;
                  scrubValueRef.current = null;
                  setScrubValue(null);
                  player.seek(targetSec);
                }
              }}
              onBlur={() => {
                if (scrubValueRef.current !== null && timePos.duration > 0) {
                  const targetSec = (scrubValueRef.current / 1000) * timePos.duration;
                  scrubValueRef.current = null;
                  setScrubValue(null);
                  player.seek(targetSec);
                }
              }}
              className="studio-slider flex-1"
              aria-label="Seek timeline"
            />
            <span className="text-[11px] font-mono tabular-nums text-[#9CA3AF] w-10">
              {currentTrack?.isLiveStream ? 'LIVE' : formatClock(timePos.duration)}
            </span>
          </div>
        </div>
      </footer>
      </div>

      {/* Full-Height 3-Section Right Studio Rail: Connected Sources (Top), Ad / Inline Replaced Video (Middle), Online Users to Bottom Edge (Bottom) */}
      <RightStudioRail
        providers={player.getProviders()}
        getSourceTrackCount={(id) => player.getTracksForSource(id).length}
        isSourceEnabled={(id) => player.isSourceEnabled(id)}
        onToggleSourceEnabled={(id) => player.toggleSourceEnabled(id)}
        sourceFilterId={
          activeTab === 'library' && !activePlaylistId && !viewingHistory ? sourceFilterId : null
        }
        onSelectSourceFilter={(id) => {
          setActivePlaylistId(null);
          setViewingHistory(false);
          setSelectedArtist(null);
          setSelectedAlbum(null);
          setSourceFilterId(id);
          setActiveTab('library');
        }}
        onOpenSourcesManager={() => setActiveTab('sources')}
        onImportFiles={() => void handlePickFiles()}
        onImportFolder={() => void handlePickFolder()}
        showYtDrawer={showYtDrawer}
        onToggleYtDrawer={() => setShowYtDrawer((v) => !v)}
        ytLinkInput={ytLinkInput}
        onYtLinkInputChange={setYtLinkInput}
        ytAdding={ytAdding}
        onPasteYtClipboard={() => {
          if (navigator.clipboard?.readText) {
            void navigator.clipboard
              .readText()
              .then((text) => {
                if (text.trim()) {
                  setYtLinkInput((prev) => (prev.trim() ? `${prev.trim()}\n${text.trim()}` : text.trim()));
                } else {
                  showNotice('Clipboard is empty — paste link with Ctrl+V / Cmd+V', 'warning');
                }
              })
              .catch(() => {
                showNotice('Paste link directly into the box with Ctrl+V / Cmd+V', 'info');
              });
          } else {
            showNotice('Paste link directly into the box with Ctrl+V / Cmd+V', 'info');
          }
        }}
        onAddYouTubeLinks={(mode) => void handleAddYouTubeLinks(mode)}
        onOpenYouTubeHistoryImport={() => ytHistoryInputRef.current?.click()}
        engine={engine}
        audioSnap={audioSnap}
        ytController={player.youtube}
        ytSnap={ytSnap}
        bgDirectVideoTrack={player.getActiveDirectVideoTrack()}
        bgYtVideoTrack={player.getActiveYouTubeTrack()}
        bgVideoExpanded={bgVideoExpanded}
        onExpandBgVideo={() => setBgVideoExpanded(true)}
        videoDetached={videoDetached}
        onDetachVideo={() => {
          setBgVideoExpanded(true);
          setVideoDetached(true);
        }}
        ytInlineSlotRef={ytInlineSlotRef}
        videoEndAction={videoLoopSnap.endAction}
        onSetVideoEndAction={(action) => player.setVideoEndAction(action)}
        onToggleVideoShuffle={() => player.toggleVideoShuffle()}
        onStopDirectBgVideo={() => {
          setBgVideoExpanded(false);
          engine.stopBackgroundVideo();
        }}
        onStopYtBgVideo={() => {
          setBgVideoExpanded(false);
          player.youtube.hardStop();
        }}
        onSendTrackToFaze={handleSendTrackToFaze}
        adPlaying={ytSnap.commercialDetected}
        publicProfiles={publicProfiles}
        myUid={user?.uid ?? null}
        isUserOnline={Boolean(user)}
        onSignInRequest={() => setAuthModalOpen(true)}
        onOpenProxyRoom={handleOpenProxyRoom}
        uiLanguage={socialSettings.uiLanguage ?? 'en'}
        translateMessagesEnabled={Boolean(socialSettings.translateMessagesEnabled)}
        onLanguageChange={(uiLanguage) => handleUpdateSocialSettings({ uiLanguage })}
        onTranslateMessagesChange={(translateMessagesEnabled) =>
          handleUpdateSocialSettings({ translateMessagesEnabled })
        }
      />
      </div>
      )}

      {/* Floating YouTube Video & Commercial-Fade PiP Deck (docks cleanly into RightStudioRail middle slot when replaced by music, or pulls out freely across all modes) */}
      <YouTubeDock
        controller={player.youtube}
        snapshot={ytSnap}
        currentTrack={ytSnap.backgroundVisualOnly ? player.getActiveYouTubeTrack() : currentTrack}
        musicDucked={audioSnap.musicDucked}
        videoRepeatMode={videoLoopSnap.repeatMode}
        videoLoopCount={videoLoopSnap.loopCount}
        videoEndAction={videoLoopSnap.endAction}
        inActiveJam={inActiveJam}
        onCycleVideoRepeatMode={handleCycleVideoRepeatMode}
        onSetVideoLoopCount={handleSetVideoLoopCount}
        onSetVideoEndAction={(action) => player.setVideoEndAction(action)}
        onToggleVideoShuffle={() => player.toggleVideoShuffle()}
        onPrevTrack={() => void player.prev()}
        onNextTrack={() => void player.next()}
        onStop={() => {
          setBgVideoExpanded(false);
          setVideoDetached(false);
          player.youtube.hardStop();
        }}
        onVideoEnded={() => setActiveTab('visualizer')}
        onSendTrackToFaze={handleSendTrackToFaze}
        onVideoDisplayChange={setYtVideoDisplay}
        inlineSlotRef={ytInlineSlotRef}
        inlineDocked={
          !videoDetached &&
          isDesktopViewport &&
          !bgVideoExpanded &&
          ytSnap.backgroundVisualOnly &&
          !audioSnap.bgVideoActive
        }
        detached={videoDetached}
        onToggleDetached={() => {
          setVideoDetached((prev) => {
            const next = !prev;
            if (next) setBgVideoExpanded(true);
            return next;
          });
        }}
        onInteractiveGeometryChange={() => {
          if (socialSettings.chameleonEnabled && socialSettings.chameleonClickThrough && isRunningInTauri()) {
            window.requestAnimationFrame(() => {
              void syncNativeGlassInteractiveRects(collectGlassInteractiveRects());
            });
          }
        }}
      />

      {/* Unified Floating Media Viewer Dock (always stays mounted when video is pulled out, regardless of UI mode) */}
      {(!compactChameleon || !minimalStageOwnsVideo || videoDetached) && (
      <MediaViewerDock
        engine={engine}
        audioSnap={audioSnap}
        currentVideoTrack={audioSnap.bgVideoActive ? player.getActiveDirectVideoTrack() : currentTrack}
        youtubeActive={ytIsPrimary}
        activeImage={activeImage}
        activeImageUrl={activeImageUrl}
        imageIndex={activeImageIndex}
        imageTotal={imageCatalog.length}
        onPrevImage={handlePrevImage}
        onNextImage={handleNextImage}
        onCloseImage={() => {
          setActiveImage(null);
          setActiveImageUrl(null);
        }}
        onPrevTrack={() => void player.prev()}
        onNextTrack={() => void player.next()}
        onStopVideo={() => {
          setBgVideoExpanded(false);
          setVideoDetached(false);
          if (engine.getSnapshot().bgVideoActive) {
            engine.stopBackgroundVideo();
          } else {
            engine.stop();
          }
        }}
        onVideoEnded={() => setActiveTab('visualizer')}
        onSendTrackToFaze={handleSendTrackToFaze}
        repeatMode={queueSnap.repeatMode}
        loopCount={queueSnap.loopCount}
        videoRepeatMode={videoLoopSnap.repeatMode}
        videoLoopCount={videoLoopSnap.loopCount}
        videoEndAction={videoLoopSnap.endAction}
        inActiveJam={inActiveJam}
        onCycleRepeatMode={handleCycleRepeatMode}
        onSetLoopCount={handleSetLoopCount}
        onCycleVideoRepeatMode={handleCycleVideoRepeatMode}
        onSetVideoLoopCount={handleSetVideoLoopCount}
        onSetVideoEndAction={(action) => player.setVideoEndAction(action)}
        onToggleVideoShuffle={() => player.toggleVideoShuffle()}
        onVideoDisplayChange={setMediaVideoDisplay}
        suppressInlineBgVideo={
          !videoDetached && isDesktopViewport && !bgVideoExpanded && audioSnap.bgVideoActive
        }
        detached={videoDetached}
        onToggleDetached={() => {
          setVideoDetached((prev) => {
            const next = !prev;
            if (next) setBgVideoExpanded(true);
            return next;
          });
        }}
        onInteractiveGeometryChange={() => {
          if (socialSettings.chameleonEnabled && socialSettings.chameleonClickThrough && isRunningInTauri()) {
            window.requestAnimationFrame(() => {
              void syncNativeGlassInteractiveRects(collectGlassInteractiveRects());
            });
          }
        }}
      />
      )}

      {/* Window Stream Studio: Single-App Picker, Video-like Transparent Guest Overlay & Eyeball Safeguard */}
      <WindowStreamStudio
        pickerOpen={windowStreamPickerOpen}
        onClosePicker={() => setWindowStreamPickerOpen(false)}
        onOpenPicker={() => setWindowStreamPickerOpen(true)}
        activeTab={activeTab}
        onSwitchAppTab={(tab) => setActiveTab(tab)}
        activeJam={activeJam}
        musicTrackActive={
          audioSnap.playing &&
          Boolean(currentTrack) &&
          currentTrack?.mediaKind !== 'video' &&
          !ytIsPrimary
        }
        defaultDetectionLevel={
          socialSettings.safetyStrictness === 'family'
            ? 'strict'
            : socialSettings.safetyStrictness === 'relaxed'
              ? 'relaxed'
              : 'standard'
        }
        joinSignal={windowStreamJoinSignal}
        onStreamStarted={handleWindowStreamStarted}
        onStreamEnded={() => setActiveStreamInvite(null)}
        onRecordingCreated={(file) => void handleWindowRecordingCreated(file)}
        onPlayRecordedFile={(file) => void handlePlayRecordedFile(file)}
        onStatusChange={setWindowStreamStatus}
        onNotify={(msg, tone) => showNotice(msg, tone)}
      />

      {/* Active Audition Snippet Preview Banner */}
      {auditionState && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-40 rounded-lg bg-[#11151E] border border-[#22D3EE]/50 px-4 py-2 shadow-2xl flex items-center gap-3 text-xs">
          <Headphones className="w-4 h-4 text-[#22D3EE] shrink-0" />
          <span className="text-[#F3F4F6] truncate max-w-[260px]">
            Auditioning <strong>{auditionState.track.title}</strong>
          </span>
          <button
            type="button"
            onClick={() => {
              player.queueUpNext(auditionState.track);
              stopAudition(false);
              showNotice(`Queued "${auditionState.track.title}" up next`);
            }}
            className="px-2.5 py-1 rounded bg-[#E08E45] text-[#0B0C0E] font-semibold hover:bg-[#EB9F59] whitespace-nowrap"
          >
            Queue Next
          </button>
          <button
            type="button"
            onClick={() => stopAudition(true)}
            className="px-2 py-1 rounded bg-[#1C212B] text-[#D1D5DB] hover:text-white whitespace-nowrap"
          >
            Keep Playing
          </button>
          <button
            type="button"
            onClick={() => stopAudition(false)}
            className="p-1 rounded text-[#9CA3AF] hover:text-white"
            title="Stop audition and return to previous track"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Reduced Chameleon Mode: Movable Dual Panels (Library / Jams) OR Single Movable Stage Window (Visualizer/Games, Images, Video) */}
      {compactChameleon && (
        <ChameleonMinimalOverlay
          brandName={socialSettings.brandName}
          activeTab={
            activeTab === 'jams' || activeTab === 'visualizer' || activeTab === 'images'
              ? activeTab
              : 'library'
          }
          onSwitchTab={(tab) => setActiveTab(tab)}
          onExitToFullUi={handleExitChameleonToFullUi}
          onCloseApp={handleCloseFazer}
          socialSettings={socialSettings}
          onUpdateSocialSettings={handleUpdateSocialSettings}
          engine={engine}
          audioSnap={audioSnap}
          ytSnap={ytSnap}
          queueSnap={queueSnap}
          currentTrack={currentTrack}
          currentTrackAttachedMessage={currentTrackAttachedMessage}
          showBlinkedMsg={showBlinkedMsg}
          effectivePlaying={effectivePlaying}
          timePos={timePos}
          inActiveJam={inActiveJam}
          onTogglePlayPause={() => void player.togglePlayPause()}
          onPrev={() => void player.prev()}
          onNext={() => void player.next()}
          onSeek={(sec) => player.seek(sec)}
          onVolumeChange={(v) => {
            player.setVolume(v);
            saveSettings({ volume: v });
          }}
          onToggleMute={() => player.setMuted(!audioSnap.muted)}
          onSetPlayMode={(mode) => {
            player.setMode(mode);
            saveSettings({ playMode: mode });
          }}
          onSetRepeatMode={handleSetRepeatMode}
          onSetLoopCount={handleSetLoopCount}
          onPlayTrack={(t, list) =>
            void (list && list.length > 0 ? player.playTrackInList(t, list) : player.playTrack(t))
          }
          onPlayFromQueue={(t) => void player.playFromQueue(t)}
          onGoToAlbum={(t) => handleGoToTrackAlbum(t)}
          onTrackContextMenu={handleOpenQueueContextMenu}
          onRemoveTrackFromQueue={(t) => handleRemoveTracksFromQueue([t])}
          onClearQueue={() => {
            player.clearQueue();
            showNotice('Queue cleared');
          }}
          allowedTypes={sidebarRandomizerPrefs.allowedTypes}
          useSonicTrueType={sidebarRandomizerPrefs.useSonicTrueType}
          sonicTypeCounts={sidebarSonicCounts}
          onToggleAllowedType={handleToggleSidebarAllowedType}
          onResetAllowedTypes={handleResetSidebarAllowedTypes}
          onToggleUseSonicTrueType={handleToggleSidebarSonicTrueType}
          savedPlaylists={savedPlaylists}
          activeQueuePlaylistId={activeQueuePlaylistId}
          activeJam={activeJam}
          jamMessages={jamMessages}
          onUsePlaylistAsQueue={handleUsePlaylistAsQueue}
          publicProfiles={publicProfiles}
          myUid={user?.uid ?? null}
          isUserOnline={Boolean(user)}
          adPlaying={ytSnap.commercialDetected}
          videoAdMode={videoAdMode}
          onSignInRequest={() => setAuthModalOpen(true)}
          onOpenProxyRoom={handleOpenProxyRoom}
          visualizerId={visualizerId}
          visualizerQuality={visualizerQuality}
          furniture={furniture}
          avatarStyle={avatarStyle}
          avatarColor={avatarColor}
          peekingProfile={peekingProfile}
          onSelectVisualizer={(id) => {
            setVisualizerId(id);
            saveSettings({ visualizerId: id });
          }}
          onSelectQuality={(q) => {
            setVisualizerQuality(q);
            saveSettings({ visualizerQuality: q });
          }}
          onEqBandChange={(idx, db) => {
            engine.setEqBand(idx, db);
            saveSettings({ eqGains: engine.getSnapshot().eqGains, eqCalibrationVersion: 2 });
          }}
          onPresetSelect={(preset) => {
            engine.setEqGains(EQ_PRESETS[preset].gains);
            saveSettings({ eqGains: EQ_PRESETS[preset].gains, eqCalibrationVersion: 2 });
          }}
          onCrossfadeToggle={(enabled) => {
            player.setCrossfadeEnabled(enabled);
            saveSettings({ crossfadeEnabled: enabled, queueFadeVersion: 2 });
          }}
          onCrossfadeSecondsChange={(sec) => {
            player.setCrossfadeSeconds(sec);
            saveSettings({ crossfadeSeconds: sec, queueFadeVersion: 2 });
          }}
          onOpenAddToMenu={handleOpenAddToMenu}
          onUpdateFurniture={handleUpdateFurniture}
          onUpdateAvatar={handleUpdateAvatar}
          onExitPeek={() => setPeekingProfile(null)}
          onPlayVisitorSong={handlePlayVisitorSong}
          imageCatalog={imageCatalog}
          activeImage={activeImage}
          activeImageUrl={activeImageUrl}
          onOpenImage={handleOpenImage}
          onPrevImage={handlePrevImage}
          onNextImage={handleNextImage}
          onResolveImageUrl={handleResolveImageUrl}
          videoCatalog={videoCatalog}
          activeDirectVideoTrack={
            audioSnap.bgVideoActive ? player.getActiveDirectVideoTrack() : currentTrack
          }
          onStageVideoModeChange={setMinimalStageOwnsVideo}
          videoDetached={videoDetached}
          onToggleVideoDetached={() => {
            setVideoDetached((prev) => {
              const next = !prev;
              if (next) setBgVideoExpanded(true);
              return next;
            });
          }}
          onPullGlassFullscreen={() => handlePullGlassFullscreen()}
          fullscreenPullToken={glassFullscreenPullToken}
          libraryViewLayout={libraryViewLayout}
          onSelectLayout={handleSelectLibraryLayout}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      )}

      {/* Chameleon Transparent Rim-Gleam Desktop Fixture HUD (Full Chameleon mode — high-contrast Play Mode + Dual Panels button) */}
      {socialSettings.chameleonEnabled && !compactChameleon && (
        <div
          data-glass-unlock-hud="true"
          data-glass-interactive="true"
          onDoubleClick={(e) => {
            if ((e.target as HTMLElement).closest('button, input, select, textarea, a')) return;
            handleExitChameleonToFullUi();
          }}
          style={{
            backgroundColor: `rgba(var(--theme-rail-rgb), ${Math.max(0.55, socialSettings.chameleonOpacity)})`,
            borderColor: 'rgba(var(--theme-accent-rgb), 0.6)',
          }}
          className="fixed bottom-24 left-6 z-30 w-[min(600px,calc(100%-48px))] rounded-xl border backdrop-blur-md shadow-[0_0_24px_rgba(224,142,69,0.25)] px-3.5 py-2.5 text-xs space-y-2"
        >
          <div
            className="flex items-center justify-between gap-2"
            title="Double-click bar to exit Chameleon back to normal Full UI"
          >
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={handleCloseFazer}
                className="font-display font-bold text-xs tracking-tight text-[#F3F4F6] hover:text-[#E08E45] transition-colors shrink-0 cursor-pointer"
                title={`Click ${socialSettings.brandName} to close`}
              >
                {socialSettings.brandName}
              </button>
              <div
                onMouseDown={() => void startNativeWindowDrag()}
                className="flex items-center gap-2 min-w-0 cursor-move select-none"
                title="Drag window (Tauri Desktop)"
              >
                <GripHorizontal className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
                <span className="font-mono text-[10px] uppercase tracking-wider text-[#E08E45] shrink-0">
                  Chameleon
                </span>
                <span
                  className={`text-sm font-display font-bold truncate transition-colors ${
                    showBlinkedMsg && currentTrackAttachedMessage
                      ? 'text-[#E08E45]'
                      : 'text-white'
                  }`}
                >
                  {currentTrack
                    ? showBlinkedMsg && currentTrackAttachedMessage
                      ? `“${currentTrackAttachedMessage}”`
                      : currentTrack.title
                    : 'Idle'}
                </span>
                {currentTrack && !(showBlinkedMsg && currentTrackAttachedMessage) && (
                  <span className="hidden sm:inline text-xs text-[#CBD5E1] truncate max-w-[160px]">
                    · {currentTrack.artist}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <div className="inline-flex items-center rounded bg-black/60 border border-white/15 p-0.5 text-[10px]">
                {(
                  [
                    ['bottom', 'Behind'],
                    ['top', 'On Top'],
                    ['normal', 'Normal'],
                  ] as const
                ).map(([layer, label]) => (
                  <button
                    key={layer}
                    type="button"
                    onClick={() => handleUpdateSocialSettings({ chameleonLayer: layer })}
                    className={`px-1.5 py-0.5 rounded transition-colors whitespace-nowrap ${
                      socialSettings.chameleonLayer === layer
                        ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                        : 'text-[#D1D5DB] hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => handlePullGlassFullscreen()}
                className="px-2 py-0.5 rounded bg-white/[0.08] border border-white/15 text-[10px] font-semibold text-[#F3F4F6] hover:bg-[#E08E45] hover:border-[#E08E45] hover:text-[#0B0C0E] inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                title="Pull to Full Screen in Glass"
              >
                <Maximize2 className="w-3 h-3" />
                <span>Full Glass</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !socialSettings.chameleonClickThrough;
                  handleUpdateSocialSettings({ chameleonClickThrough: next });
                  showNotice(
                    next
                      ? 'Pass-Through ON (saved) — clicks pass through open glass to apps below (Alt+Shift+G to toggle)'
                      : 'Pass-Through OFF (saved)'
                  );
                }}
                aria-pressed={socialSettings.chameleonClickThrough}
                className={`px-2 py-0.5 rounded text-[10px] font-semibold border whitespace-nowrap transition-colors ${
                  socialSettings.chameleonClickThrough
                    ? 'bg-[#22D3EE] border-[#22D3EE] text-[#081018]'
                    : 'bg-black/50 border-[#22D3EE]/45 text-[#22D3EE] hover:bg-[#22D3EE]/15'
                }`}
                title="Let clicks pass through open glass to apps underneath (saved automatically · Alt+Shift+G)"
              >
                {socialSettings.chameleonClickThrough ? 'Pass-Through: On' : 'Pass-Through: Off'}
              </button>
              <button
                type="button"
                onClick={() =>
                  handleSelectLibraryLayout(
                    libraryViewLayout === 'classic' ? 'split' : 'classic',
                    true
                  )
                }
                className="px-2 py-0.5 rounded bg-white/[0.08] border border-white/15 text-[10px] font-semibold text-[#F3F4F6] hover:bg-[#E08E45] hover:border-[#E08E45] hover:text-[#0B0C0E] inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                title={`Currently ${libraryViewLayout === 'classic' ? 'Classic' : 'Split'} — click to switch layout and unlock UI`}
              >
                <LayoutPanelLeft className="w-3 h-3" />
                <span>{libraryViewLayout === 'classic' ? 'Classic' : 'Split'}</span>
              </button>
              <button
                type="button"
                onClick={handleEnterReducedChameleon}
                className="px-2 py-0.5 rounded bg-[#E08E45]/20 border border-[#E08E45]/55 text-[10px] font-semibold text-[#F5CFA0] hover:bg-[#E08E45] hover:text-[#0B0C0E] inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                title="Reduce UI into movable opposite-side Dual Panels or single Stage window"
              >
                <Columns2 className="w-3 h-3" />
                <span>Dual HUD</span>
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="p-1 rounded bg-white/[0.08] border border-white/15 text-[#D1D5DB] hover:bg-[#E08E45] hover:border-[#E08E45] hover:text-[#0B0C0E] transition-colors"
                title="Open Settings to configure Chameleon, layouts, and audio"
                aria-label="Open Settings"
              >
                <Settings className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={handleExitChameleonToFullUi}
                className="text-[#D1D5DB] hover:text-white p-0.5"
                title="Exit Chameleon mode (keeps Pass-Through setting saved)"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {jamMessages.length > 0 && (
            <div className="font-mono text-[11px] text-[#E5E7EB] truncate border-t border-white/[0.1] pt-1.5">
              <span className="text-[#E08E45]">{jamMessages[jamMessages.length - 1].authorName}:</span>{' '}
              {jamMessages[jamMessages.length - 1].text}
            </div>
          )}

          {/* High-Contrast Play Mode & Multi-Genre Row directly visible in Chameleon */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-white/[0.1]">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-black/75 border border-white/15">
                {(['playlist', 'random', 'sources'] as PlayMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => {
                      player.setMode(mode);
                      saveSettings({ playMode: mode });
                    }}
                    className={`px-2 py-0.5 rounded text-[10px] font-medium transition-colors whitespace-nowrap ${
                      queueSnap.mode === mode
                        ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                        : 'text-[#D1D5DB] hover:text-white'
                    }`}
                  >
                    {MODE_LABELS[mode]}
                  </button>
                ))}
              </div>
              <SonicGenreChooser
                allowedTypes={sidebarRandomizerPrefs.allowedTypes}
                useSonicTrueType={sidebarRandomizerPrefs.useSonicTrueType}
                counts={sidebarSonicCounts}
                onToggleType={handleToggleSidebarAllowedType}
                onResetAll={handleResetSidebarAllowedTypes}
                onToggleUseSonicTrueType={handleToggleSidebarSonicTrueType}
                size="xs"
                align="left"
              />
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <label className="inline-flex items-center gap-1.5 text-[10px] text-[#D1D5DB]">
                <span>Glass</span>
                <input
                  type="range"
                  min={15}
                  max={95}
                  step={1}
                  value={Math.round(socialSettings.chameleonOpacity * 100)}
                  onChange={(e) =>
                    handleUpdateSocialSettings({ chameleonOpacity: Number(e.target.value) / 100 })
                  }
                  className="studio-slider w-16"
                  aria-label="Chameleon transparency"
                />
              </label>
              <label className="inline-flex items-center gap-1.5 text-[10px] text-[#D1D5DB]">
                <span>Vol</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={audioSnap.muted ? 0 : Math.round(audioSnap.volume * 100)}
                  onChange={(e) => {
                    const v = Number(e.target.value) / 100;
                    player.setVolume(v);
                  }}
                  onPointerUp={(e) => {
                    saveSettings({ volume: Number(e.currentTarget.value) / 100 });
                  }}
                  className="studio-slider w-16"
                  aria-label="Chameleon quick volume"
                />
              </label>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <div className="flex items-center gap-2 text-[11px] text-[#D1D5DB] min-w-0">
              <button
                type="button"
                onClick={() => void player.prev()}
                className="p-1 rounded hover:bg-white/10 text-[#F3F4F6]"
                aria-label="Previous"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void player.togglePlayPause()}
                className="p-1 rounded bg-[#E08E45] text-[#0B0C0E]"
                aria-label={effectivePlaying ? 'Pause' : 'Play'}
              >
                {effectivePlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => void player.next()}
                className="p-1 rounded hover:bg-white/10 text-[#F3F4F6]"
                aria-label="Next"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>
              <span className="truncate">Next: {queueSnap.upNext[0]?.title || '—'}</span>
            </div>
            <span className="text-[10px] text-[#9CA3AF] shrink-0">
              Double-click header for Full UI
            </span>
          </div>
        </div>
      )}

      {/* Studio, Social & Safety Settings Modal */}
      <SettingsModal
        open={settingsOpen}
        settings={socialSettings}
        onChange={handleUpdateSocialSettings}
        queueFadeEnabled={audioSnap.crossfadeEnabled}
        queueFadeSeconds={audioSnap.crossfadeSeconds}
        onQueueFadeEnabledChange={(enabled) => {
          player.setCrossfadeEnabled(enabled);
          saveSettings({ crossfadeEnabled: enabled, queueFadeVersion: 2 });
        }}
        onQueueFadeSecondsChange={(sec) => {
          player.setCrossfadeSeconds(sec);
          saveSettings({ crossfadeSeconds: sec, queueFadeVersion: 2 });
        }}
        onCrawlLocalArtwork={() => localProvider.crawlLocalArtworkNow()}
        onClearLocalArtworkCache={() => localProvider.clearCachedArtworkUrls()}
        driveBrandLogo={driveBrandLogo}
        driveBrandLogoSyncing={driveBrandLogoSyncing}
        onSyncDriveBrandLogo={() => void handleSyncDriveBrandLogo()}
        onClearDriveBrandLogo={handleClearDriveBrandLogo}
        onNotify={(msg) => showNotice(msg)}
        onClose={() => setSettingsOpen(false)}
      />

      {/* Track / Album / Artist Note Editor Modal */}
      <NoteEditorModal
        target={noteEditorTarget}
        existingNote={noteEditorTarget ? notesMap[noteEditorTarget.key] : undefined}
        onSave={handleSaveNote}
        onDelete={handleDeleteNote}
        onClose={() => setNoteEditorTarget(null)}
      />

      {/* Direct Send to FAZE Username Modal (supports single & multi-track selection) */}
      <SendToFazeModal
        targets={fazeShareTargets}
        myUid={user?.uid ?? null}
        myHandle={myFazeHandle}
        publicProfiles={publicProfiles}
        onSend={handleConfirmSendFazeShare}
        onSignInRequest={() => setAuthModalOpen(true)}
        onClose={() => setFazeShareTargets([])}
      />

      {/* Real-Time FAZE Drops & Both-Online Live Stream Notifications Drawer */}
      <NotificationsDrawer
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        isSignedIn={Boolean(user)}
        myFazeHandle={myFazeHandle}
        myIncomingShareLimit={myIncomingShareLimit}
        inbox={fazeInbox}
        sent={fazeSent}
        publicProfiles={publicProfiles}
        activeTransfers={activeTransfers}
        streamedBlobUrls={streamedBlobUrls}
        desktopAlertPermission={desktopAlertPermission}
        onRequestDesktopAlerts={handleRequestDesktopAlerts}
        onUpdateIncomingShareLimit={handleUpdateIncomingShareLimit}
        onSignInRequest={() => setAuthModalOpen(true)}
        onOpenShare={handleOpenFazeShare}
        onRequestLiveStream={handleRequestLiveStream}
        onStartSenderStream={handleStartSenderStream}
        onMarkAcknowledged={handleMarkShareAcknowledged}
        onDeleteShare={(id) => {
          transferControllersRef.current.get(id)?.cancel();
          transferControllersRef.current.delete(id);
          void deleteFazeShare(id).catch(() => {});
        }}
        activeStreamInvite={activeStreamInvite}
        onJoinWindowStream={(mode) => handleJoinWindowStream(mode, activeStreamInvite)}
      />

      {/* Unified Sign-In, UI Codename & FAZE Accounts Modal */}
      <AuthModal
        open={authModalOpen}
        onClose={() => {
          setNeedsFirstTimeCodename(false);
          setAuthModalOpen(false);
        }}
        user={user}
        myFazeHandle={myFazeHandle}
        authError={authError}
        savedAccounts={savedAccounts}
        activeAccount={activeAccount}
        needsCodenamePrompt={needsFirstTimeCodename}
        onSaveCodename={handleSaveCodename}
        tasteProfile={tasteProfile}
        onSaveTasteProfile={(nextProfile, startNow) => {
          const saved = saveTasteProfile(nextProfile);
          setTasteProfile(saved);
          if (startNow) {
            const pick = pickTrackForListeningPleasure(catalog, saved, listeningExcludedRef.current);
            if (pick) {
              listeningExcludedRef.current.add(pick.track.id);
              listeningAutoStartedRef.current = true;
              const ordered = subjectiveRandomizeTracks(
                catalog.filter((t) => isQueueMusicTrack(t)),
                saved,
                pick.track
              );
              const withoutPick = ordered.filter((t) => t.id !== pick.track.id);
              void player.playTrackList([pick.track, ...withoutPick], 0, { forceMode: 'playlist' });
              setListeningPopup(pick);
            }
          }
        }}
        onSignInGoogle={handleSignIn}
        onSignInRedirect={handleSignInRedirect}
        onSignInEmail={handleSignInEmail}
        onSignUpEmail={handleSignUpEmail}
        onResetPassword={handleResetPassword}
        onSignOut={handleSignOut}
        onCreateLocalAccount={handleCreateLocalAccount}
        onSwitchAccount={handleSwitchAccount}
        onRemoveAccount={handleRemoveAccount}
        onClearAuthError={() => setAuthError(null)}
      />

      {/* Messaging-Style "For Your Listening Pleasure" Recommendation Popup */}
      <ListeningPleasurePopup
        pick={listeningPopup}
        onDismiss={() => setListeningPopup(null)}
        onTryAnother={() => {
          const pick = pickTrackForListeningPleasure(catalog, tasteProfile, listeningExcludedRef.current);
          if (!pick) {
            listeningExcludedRef.current.clear();
            const retry = pickTrackForListeningPleasure(catalog, tasteProfile);
            if (!retry) return;
            listeningExcludedRef.current.add(retry.track.id);
            void player.playTrack(retry.track);
            setListeningPopup(retry);
            return;
          }
          listeningExcludedRef.current.add(pick.track.id);
          void player.playTrack(pick.track);
          setListeningPopup(pick);
        }}
        onEditTaste={() => {
          setTasteProfile((prev) => ({ ...prev, completed: false }));
          setAuthModalOpen(true);
        }}
      />

      {/* Track Recovery & Duplicate Crawler Studio */}
      <TrackRecoveryDrawer
        open={trackRecoveryOpen}
        onClose={() => setTrackRecoveryOpen(false)}
        catalog={catalog}
        currentTrack={currentTrack}
        isPlaying={effectivePlaying}
        currentTimeSec={timePos.currentTime}
        resolveRawFile={(id) => localProvider.resolveRawFile(id)}
        onAuditionTrack={async (track, seekSec) => {
          await player.playTrack(track, { crossfade: false, startAt: seekSec ?? 0 });
          if (seekSec && seekSec > 0.5) {
            window.setTimeout(() => player.seek(seekSec), 280);
          }
        }}
        onTogglePlayPause={() => void player.togglePlayPause()}
        onApplyLabel={async (override) => {
          await player.applyTrackLabel(override);
          showNotice(`Saved label: ${override.artist} / ${override.album} / ${override.title}`);
        }}
        onDeleteTrack={async (track) => {
          await player.deleteTrackFromLibrary(track.id);
          showNotice(`Removed "${track.title}" from library`);
        }}
        onRestoreTrack={async (trackId) => {
          await player.restoreDeletedTrack(trackId);
        }}
        onNotify={(msg, tone) => showNotice(msg, tone)}
      />

      {/* Queue Multi-Select & Track Right-Click Context Menu */}
      {queueContextMenu && (
        <div
          data-queue-context-menu="true"
          data-glass-interactive="true"
          style={{ left: queueContextMenu.x, top: queueContextMenu.y }}
          className="fixed z-[160] w-68 max-h-[calc(100vh-16px)] overflow-y-auto rounded-xl bg-[#10131B]/98 backdrop-blur-2xl border border-white/[0.16] shadow-[0_24px_60px_rgba(0,0,0,0.75)] py-1.5 text-xs text-[#E5E7EB]"
          onMouseDown={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <div className="px-3 py-1.5 border-b border-white/[0.08] flex items-center justify-between gap-2">
            <span className="font-display text-[11px] font-semibold text-white truncate">
              {queueContextMenu.tracks.length === 1
                ? queueContextMenu.primaryTrack.title
                : `${queueContextMenu.tracks.length} queued tracks`}
            </span>
            {selectedQueueTracks.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSelectedQueueIds([]);
                  setQueueContextMenu(null);
                }}
                className="text-[10px] text-[#9CA3AF] hover:text-white shrink-0"
              >
                Clear
              </button>
            )}
          </div>

          {/* Add to Playlist — placed right at the top so it is NEVER clipped off-screen */}
          <div className="border-b border-white/[0.07] pb-1">
            <button
              type="button"
              onClick={() => {
                setQueueMenuShowPlaylists((v) => !v);
                setQueueMenuCreatingList(false);
              }}
              className="w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-[#E08E45]/12 transition-colors"
            >
              <span className="inline-flex items-center gap-2 font-semibold text-[#F5CFA0]">
                <ListPlus className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
                <span>
                  {queueContextMenu.tracks.length === 1
                    ? 'Add to Playlist'
                    : `Add ${queueContextMenu.tracks.length} songs to Playlist`}
                </span>
              </span>
              <span className="text-[10px] text-[#9CA3AF]">{queueMenuShowPlaylists ? '▾' : '▸'}</span>
            </button>

            {queueMenuShowPlaylists && (
              <div className="bg-[#0D1017] border-t border-white/[0.06] py-1 max-h-40 overflow-y-auto">
                {savedPlaylists.length === 0 ? (
                  <div className="px-4 py-1.5 text-[11px] text-[#9CA3AF]">
                    No playlists yet — create one below
                  </div>
                ) : (
                  savedPlaylists.map((pl) => (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleAddTracksToPlaylist(pl.id, queueContextMenu.tracks);
                        setQueueContextMenu(null);
                      }}
                      className="w-full px-4 py-1.5 text-left flex items-center justify-between gap-2 hover:bg-[#E08E45]/20 text-[#E5E7EB] hover:text-white text-[11px] transition-colors"
                    >
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <Plus className="w-3 h-3 text-[#E08E45] shrink-0" />
                        <span className="truncate font-medium">{pl.name}</span>
                      </span>
                      <span className="font-mono tabular-nums text-[10px] text-[#9CA3AF] shrink-0">
                        {pl.tracks.length}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}

            {!queueMenuCreatingList ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setQueueMenuCreatingList(true);
                }}
                className="w-full px-3 py-1.5 text-left flex items-center gap-1.5 text-[11px] font-medium text-[#E08E45] hover:bg-white/[0.06]"
              >
                <Plus className="w-3 h-3" />
                <span>New Playlist from Selection…</span>
              </button>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleCreatePlaylistFromTracks(
                    queueMenuNewListName.trim(),
                    queueContextMenu.tracks
                  );
                  setQueueMenuNewListName('');
                  setQueueMenuCreatingList(false);
                  setQueueContextMenu(null);
                }}
                className="px-3 py-1.5 space-y-1.5 bg-[#0D1017] border-t border-white/[0.06]"
              >
                <input
                  type="text"
                  autoFocus
                  value={queueMenuNewListName}
                  onChange={(e) => setQueueMenuNewListName(e.target.value)}
                  placeholder="Playlist name…"
                  className="w-full rounded bg-[#141822] border border-white/15 px-2 py-1 text-[11px] text-white placeholder-[#6B7280] focus:outline-none focus:border-[#E08E45]"
                />
                <div className="flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setQueueMenuCreatingList(false)}
                    className="px-2 py-0.5 text-[10px] text-[#9CA3AF] hover:text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-2 py-0.5 rounded bg-[#E08E45] text-[#0B0C0E] text-[10px] font-semibold"
                  >
                    Create ({queueContextMenu.tracks.length})
                  </button>
                </div>
              </form>
            )}
          </div>

          {queueContextMenu.tracks.length === 1 ? (
            <>
              <button
                type="button"
                onClick={() => {
                  void player.playTrack(queueContextMenu.primaryTrack);
                  setQueueContextMenu(null);
                }}
                className="w-full px-3 py-2 text-left flex items-center gap-2.5 hover:bg-white/[0.06] transition-colors font-medium text-white"
              >
                <Play className="w-3.5 h-3.5 text-[#E08E45] fill-current shrink-0" />
                <span>Play Now</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  player.queueUpNext(queueContextMenu.primaryTrack);
                  setQueueContextMenu(null);
                  showNotice(`Playing "${queueContextMenu.primaryTrack.title}" next`);
                }}
                className="w-full px-3 py-2 text-left flex items-center gap-2.5 hover:bg-white/[0.06] transition-colors"
              >
                <ListPlus className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
                <span>Play Next</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                void player.playTrackList(queueContextMenu.tracks, 0);
                setQueueContextMenu(null);
              }}
              className="w-full px-3 py-2 text-left flex items-center gap-2.5 hover:bg-white/[0.06] transition-colors font-medium text-white"
            >
              <Play className="w-3.5 h-3.5 text-[#E08E45] fill-current shrink-0" />
              <span>Play Selected ({queueContextMenu.tracks.length})</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              const t = queueContextMenu.primaryTrack;
              setQueueContextMenu(null);
              setMobileDrawerOpen(false);
              handleVisitArtist(t.artist, null);
            }}
            className="w-full px-3 py-2 text-left flex items-center gap-2.5 hover:bg-white/[0.06] transition-colors"
          >
            <UserIcon className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
            <span className="truncate">Go to Artist ({queueContextMenu.primaryTrack.artist})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const t = queueContextMenu.primaryTrack;
              setQueueContextMenu(null);
              handleGoToTrackAlbum(t);
            }}
            className="w-full px-3 py-2 text-left flex items-center gap-2.5 hover:bg-white/[0.06] transition-colors"
          >
            <Disc3 className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
            <span className="truncate">
              Go to Album ({queueContextMenu.primaryTrack.album || getTrackOriginLabel(queueContextMenu.primaryTrack).primary})
            </span>
          </button>

          {queueContextMenu.primaryTrack.sourceId === 'local' && (
            <button
              type="button"
              onClick={() => {
                const t = queueContextMenu.primaryTrack;
                setQueueContextMenu(null);
                void handleLocateTrackOnDrive(t);
              }}
              className="w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-[#E08E45]/15 hover:text-[#F5CFA0] transition-colors"
            >
              <span className="inline-flex items-center gap-2.5 min-w-0">
                <FolderOpen className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
                <span className="truncate font-medium">{fileManagerInfo.actionLabel}</span>
              </span>
              {queueContextMenu.primaryTrack.format && (
                <span className="text-[10px] font-mono text-[#9CA3AF] uppercase shrink-0">
                  {queueContextMenu.primaryTrack.format}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              const target = queueContextMenu.tracks;
              setQueueContextMenu(null);
              void handleEnqueueMoreLikeThis(target);
            }}
            className="w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-[#E08E45]/15 hover:text-[#F5CFA0] transition-colors"
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <Sparkles className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
              <span className="truncate font-medium">More Like This · Enqueue</span>
            </span>
            <span className="text-[10px] font-mono text-[#9CA3AF] shrink-0">up next</span>
          </button>

          <button
            type="button"
            onClick={() => {
              handleLoopSelectionInfinitely(queueContextMenu.tracks);
              setSelectedQueueIds([]);
              setQueueContextMenu(null);
            }}
            className="w-full px-3 py-2 text-left flex items-center gap-2.5 hover:bg-emerald-500/15 hover:text-emerald-200 transition-colors"
          >
            <Repeat className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>
              Loop {queueContextMenu.tracks.length === 1 ? 'Track' : `${queueContextMenu.tracks.length} Tracks`} (∞)
            </span>
          </button>

          <div className="my-1 border-t border-white/[0.07]" />

          <button
            type="button"
            onClick={() => handleRemoveTracksFromQueue(queueContextMenu.tracks)}
            className="w-full px-3 py-2 text-left flex items-center gap-2.5 text-red-300 hover:bg-red-500/15 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5 shrink-0" />
            <span>
              Remove {queueContextMenu.tracks.length === 1 ? 'from Queue' : `${queueContextMenu.tracks.length} from Queue`}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void handleDeleteQueueTracksFromLibrary(queueContextMenu.tracks)}
            className="w-full px-3 py-2 text-left flex items-center gap-2.5 text-red-400/90 hover:bg-red-500/20 transition-colors"
          >
            <X className="w-3.5 h-3.5 shrink-0" />
            <span>
              Delete {queueContextMenu.tracks.length === 1 ? 'from Library' : `${queueContextMenu.tracks.length} from Library`}
            </span>
          </button>
        </div>
      )}

      {/* Live Top-Right Floating Notification Banner (Incoming Drop / Peer Came Online / Stream Requested) */}
      {liveAlertBanner && (
        <div className="fixed top-16 right-5 z-50 w-96 max-w-[calc(100vw-2rem)] rounded-xl bg-[#131823]/95 backdrop-blur-md border border-emerald-400/50 shadow-2xl p-3.5 space-y-2.5">
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center shrink-0">
              <Radio className="w-4 h-4 text-emerald-400 animate-pulse" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[#F3F4F6] leading-snug">
                {liveAlertBanner.title}
              </div>
              <div className="text-[11px] text-[#9CA3AF] mt-0.5 leading-relaxed">
                {liveAlertBanner.body}
              </div>
              {liveAlertBanner.actionKind === 'join-window-stream' &&
                liveAlertBanner.streamInvite && (
                  <div className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/35 text-[10px] font-semibold text-emerald-300">
                    <ShieldCheck className="w-3 h-3" />
                    <span>
                      XXX Protection: {STREAM_DETECTION_META[liveAlertBanner.streamInvite.detectionLevel].label}
                    </span>
                  </div>
                )}
            </div>
            <button
              type="button"
              onClick={() => setLiveAlertBanner(null)}
              className="p-1 rounded text-[#6B7280] hover:text-white shrink-0"
              aria-label="Dismiss live alert"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {liveAlertBanner.actionKind === 'join-window-stream' && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    handleJoinWindowStream('blur', liveAlertBanner.streamInvite ?? activeStreamInvite)
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/30"
                >
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>Safeguard Eyeballs &amp; Join</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleJoinWindowStream('off', liveAlertBanner.streamInvite ?? activeStreamInvite)
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#38BDF8] text-[#0B0C0E] hover:bg-[#7DD3FC]"
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span>Click to Join</span>
                </button>
              </>
            )}
            {liveAlertBanner.actionKind === 'stream-send' && liveAlertBanner.share && (
              <button
                type="button"
                onClick={() => {
                  const target = liveAlertBanner.share!;
                  setLiveAlertBanner(null);
                  setNotificationsOpen(true);
                  handleStartSenderStream(target);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-500 text-[#0B0C0E] hover:bg-emerald-400"
              >
                <Radio className="w-3.5 h-3.5" />
                <span>Stream Data Now</span>
              </button>
            )}
            {liveAlertBanner.actionKind === 'request-stream' && liveAlertBanner.share && (
              <button
                type="button"
                onClick={() => {
                  const target = liveAlertBanner.share!;
                  setLiveAlertBanner(null);
                  setNotificationsOpen(true);
                  handleRequestLiveStream(target);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-500 text-[#0B0C0E] hover:bg-emerald-400"
              >
                <Radio className="w-3.5 h-3.5" />
                <span>Request Live Stream</span>
              </button>
            )}
            {liveAlertBanner.actionKind === 'open-jams' ? (
              <button
                type="button"
                onClick={() => {
                  setLiveAlertBanner(null);
                  setActiveTab('jams');
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59]"
              >
                Open Jams
              </button>
            ) : liveAlertBanner.actionKind === 'join-window-stream' ? null : (
              <button
                type="button"
                onClick={() => {
                  setLiveAlertBanner(null);
                  setNotificationsOpen(true);
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#1C2230] border border-white/10 text-[#E5E7EB] hover:text-white"
              >
                Open Alerts
              </button>
            )}
          </div>
        </div>
      )}

      {/* Hovering Friend-Personality Playlist Vibe Note at Bottom of Player */}
      {!compactChameleon && hoverVibeBanner && (
        <div className="fixed bottom-[88px] left-1/2 -translate-x-1/2 z-30 max-w-xl w-[calc(100%-2rem)] pointer-events-none flex justify-center">
          <div className="pointer-events-auto rounded-xl bg-[#131720]/95 backdrop-blur-md border border-[#E08E45]/40 shadow-2xl px-4 py-2.5 flex items-center gap-3">
            <Sparkles className="w-4 h-4 text-[#E08E45] shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="font-display font-semibold text-[#E08E45]">
                  {hoverVibeBanner.note.personality}
                </span>
                <span className="text-[#4B5563]" aria-hidden="true">·</span>
                <span className="text-[#9CA3AF] truncate">{hoverVibeBanner.playlistName}</span>
                {hoverVibeBanner.note.genreTags.length > 0 && (
                  <>
                    <span className="text-[#4B5563]" aria-hidden="true">·</span>
                    <span className="font-mono text-[10px] text-[#9CA3AF]">
                      {hoverVibeBanner.note.genreTags.join(' / ')}
                    </span>
                  </>
                )}
              </div>
              <p className="text-xs font-medium text-[#F3F4F6] mt-0.5">
                &ldquo;{hoverVibeBanner.note.comment}&rdquo;
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                disabled={vibeLoading}
                onClick={() => void refreshPlaylistVibeNote(hoverVibeBanner.playlistId, true)}
                className="p-1.5 rounded text-[#9CA3AF] hover:text-[#E08E45] hover:bg-white/[0.06] transition-colors disabled:opacity-40"
                title="Ask another music friend take on this playlist"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${vibeLoading ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => setHoverVibeBanner(null)}
                className="p-1.5 rounded text-[#6B7280] hover:text-[#F3F4F6] hover:bg-white/[0.06] transition-colors"
                aria-label="Dismiss playlist note"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Desktop Bottom Transport Deck lives inside the Left/Center column beside the full-height Right Studio Rail */}

      {/* Mobile Compact Player Strip + Expandable Controls + 5-Tab Thumb Navigation Bar (< md / < lg) */}
      {!compactChameleon && (
        <div className="lg:hidden shrink-0 border-t border-white/[0.08] fazer-rail">
          {/* Expandable Phone Scrubber & Track Actions Sheet */}
          {mobilePlayerExpanded && (
            <div className="md:hidden px-4 pt-3 pb-2.5 border-b border-white/[0.07] bg-[#0E1016] space-y-2.5">
              <div className="flex items-center gap-2.5">
                <span className="text-[11px] font-mono tabular-nums text-[#9CA3AF] w-9 text-right">
                  {formatClock(
                    scrubValue !== null && timePos.duration > 0
                      ? (scrubValue / 1000) * timePos.duration
                      : timePos.currentTime
                  )}
                </span>
                <input
                  type="range"
                  min={0}
                  max={1000}
                  step={1}
                  value={scrubValue ?? progressValue}
                  disabled={!currentTrack || Boolean(currentTrack.isLiveStream) || timePos.duration <= 0}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value);
                    scrubValueRef.current = nextVal;
                    setScrubValue(nextVal);
                    if (timePos.duration > 0) {
                      player.seek((nextVal / 1000) * timePos.duration);
                    }
                  }}
                  onPointerUp={() => {
                    if (scrubValueRef.current !== null && timePos.duration > 0) {
                      const targetSec = (scrubValueRef.current / 1000) * timePos.duration;
                      scrubValueRef.current = null;
                      setScrubValue(null);
                      player.seek(targetSec);
                    }
                  }}
                  className="studio-slider flex-1"
                  aria-label="Seek timeline"
                />
                <span className="text-[11px] font-mono tabular-nums text-[#9CA3AF] w-9">
                  {currentTrack?.isLiveStream ? 'LIVE' : formatClock(timePos.duration)}
                </span>
              </div>

              {currentTrack && (
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleToggleFavorite(currentTrack)}
                      className={`min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center ${
                        currentIsFav ? 'text-[#E08E45] bg-[#E08E45]/10' : 'text-[#9CA3AF] bg-[#151821]'
                      }`}
                      aria-label="Favorite track"
                    >
                      <Heart className={`w-4 h-4 ${currentIsFav ? 'fill-current' : ''}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSendTrackToFaze(currentTrack)}
                      className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-[#9CA3AF] bg-[#151821]"
                      aria-label="Send track to FAZE user"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickAddTrackToActiveMix(currentTrack)}
                      className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-[#9CA3AF] bg-[#151821]"
                      aria-label="Add to active mix"
                    >
                      <ListPlus className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setNoteEditorTarget({
                          key: makeTrackNoteKey(currentTrack.id),
                          targetType: 'track',
                          targetId: currentTrack.id,
                          title: currentTrack.title,
                          subtitle: `${currentTrack.artist} · ${getTrackOriginLabel(currentTrack).primary}`,
                          artistName: currentTrack.artist,
                          albumName: currentTrack.album,
                          sourceName: currentTrack.sourceName,
                        })
                      }
                      className={`min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center ${
                        notesMap[makeTrackNoteKey(currentTrack.id)]
                          ? 'text-[#E08E45] bg-[#E08E45]/10'
                          : 'text-[#9CA3AF] bg-[#151821]'
                      }`}
                      aria-label="Add note for track"
                    >
                      <StickyNote className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setExtendedMixOpen((v) => !v)}
                      className={`min-h-[40px] px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 ${
                        extendedMixOpen || audioSnap.autoBeatMatch
                          ? 'text-[#E08E45] bg-[#E08E45]/12 border border-[#E08E45]/40'
                          : 'text-[#9CA3AF] bg-[#151821]'
                      }`}
                      aria-label="Open Extended Mixdown"
                    >
                      <Sliders className="w-3.5 h-3.5" />
                      <span>Mix</span>
                    </button>
                    {!inActiveJam && (
                      <button
                        type="button"
                        onClick={handleCycleRepeatMode}
                        className={`min-h-[40px] min-w-[40px] px-2.5 rounded-lg inline-flex items-center justify-center border ${
                          queueSnap.repeatMode === 'one'
                            ? 'bg-[#E08E45] border-[#E08E45] text-[#0B0C0E]'
                            : queueSnap.repeatMode === 'all'
                              ? 'text-[#E08E45] bg-[#E08E45]/15 border-[#E08E45]/50'
                              : 'text-[#6B7280] bg-[#151821] border-white/10'
                        }`}
                        aria-label={`Loop mode: ${queueSnap.repeatMode}`}
                      >
                        {queueSnap.repeatMode === 'one' ? (
                          <Repeat1 className="w-4 h-4" />
                        ) : (
                          <Repeat className="w-4 h-4" />
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleCycleUiSizeMode}
                      className={`min-h-[40px] min-w-[40px] px-2.5 rounded-lg inline-flex items-center justify-center border ${
                        uiSizeMode !== 'standard'
                          ? 'text-[#E08E45] bg-[#E08E45]/15 border-[#E08E45]/50'
                          : 'text-[#9CA3AF] bg-[#151821] border-white/10'
                      }`}
                      aria-label={`UI size mode: ${uiSizeMode}`}
                    >
                      {uiSizeMode === 'compact' ? (
                        <List className="w-4 h-4" />
                      ) : uiSizeMode === 'large' ? (
                        <LayoutGrid className="w-4 h-4" />
                      ) : (
                        <Rows3 className="w-4 h-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setMobileDrawerOpen(true)}
                      className="min-h-[40px] px-2.5 rounded-lg text-xs font-medium text-[#D1D5DB] bg-[#151821] inline-flex items-center gap-1"
                    >
                      <ListMusic className="w-3.5 h-3.5 text-[#E08E45]" />
                      <span>Queue</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Compact Phone Mini-Player Bar (< md) */}
          <div className="md:hidden relative">
            {/* Slim Playback Progress Accent Line */}
            <div className="h-[2px] w-full bg-white/[0.06] overflow-hidden">
              <div
                className="h-full bg-[#E08E45] transition-[width] duration-200"
                style={{ width: `${Math.min(100, (progressValue / 1000) * 100)}%` }}
              />
            </div>
            <div className="px-3 py-1.5 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setMobilePlayerExpanded((v) => !v)}
                onContextMenu={(e) => handleGoToTrackAlbum(currentTrack, e)}
                className="flex items-center gap-2.5 min-w-0 flex-1 text-left min-h-[44px]"
                aria-label="Toggle playback scrubber and track actions"
                title={currentTrack ? 'Right-click to go to album' : undefined}
              >
                <div className="w-10 h-10 rounded-lg bg-[#181B22] border border-white/[0.08] overflow-hidden shrink-0 flex items-center justify-center">
                  {currentTrack?.artworkUrl ? (
                    <img
                      src={currentTrack.artworkUrl}
                      alt={currentTrack.album}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Disc3 className="w-4 h-4 text-[#4B5563]" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div
                    className={`text-xs font-medium truncate ${
                      showBlinkedMsg && currentTrackAttachedMessage
                        ? 'text-[#E08E45]'
                        : 'text-[#F3F4F6]'
                    }`}
                  >
                    {currentTrack
                      ? showBlinkedMsg && currentTrackAttachedMessage
                        ? `“${currentTrackAttachedMessage}”`
                        : currentTrack.title
                      : 'Tap any track to play'}
                  </div>
                  <div className="text-[11px] text-[#9CA3AF] truncate">
                    {currentTrack ? currentTrack.artist : 'FAZER Mobile Player'}
                  </div>
                </div>
              </button>

              <div className="flex items-center gap-0.5 shrink-0">
                <VoiceCommandButton
                  voice={voiceCommands}
                  compact
                  onOpenGuide={() => setVoiceGuideOpen(true)}
                />
                <button
                  type="button"
                  onClick={() => void player.prev()}
                  className="min-h-[44px] min-w-[40px] flex items-center justify-center text-[#9CA3AF] active:text-white"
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
                  className="w-10 h-10 rounded-full bg-[#E08E45] text-[#0B0C0E] active:scale-95 flex items-center justify-center transition-transform"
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
                  className="min-h-[44px] min-w-[40px] flex items-center justify-center text-[#9CA3AF] active:text-white"
                  aria-label="Next track"
                >
                  <SkipForward className="w-4 h-4 fill-current" />
                </button>
              </div>
            </div>
          </div>

          {/* 5-Tab Thumb-Zone Bottom Navigation Bar (< lg) */}
          <nav
            aria-label="Mobile Navigation"
            className="grid grid-cols-5 border-t border-white/[0.07] bg-[#0D0F14]/95 backdrop-blur-md pb-safe"
          >
            {(
              [
                ['library', 'Library', Library],
                ['visualizer', 'Visuals', Sparkles],
                ['jams', 'Jams', Radio],
                ['sources', 'Sources', Headphones],
              ] as const
            ).map(([id, label, Icon]) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setActiveTab(id);
                    setMobileMoreOpen(false);
                  }}
                  className={`min-h-[52px] flex flex-col items-center justify-center gap-0.5 transition-colors relative ${
                    active ? 'text-[#E08E45]' : 'text-[#9CA3AF] active:text-white'
                  }`}
                >
                  <span className="relative">
                    <Icon className="w-5 h-5" />
                    {id === 'jams' && activeJam && (
                      <span className="w-2 h-2 rounded-full bg-emerald-400 absolute -top-0.5 -right-1" />
                    )}
                  </span>
                  <span className="text-[10px] font-medium tracking-tight">{label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setMobileMoreOpen((v) => !v)}
              className={`min-h-[52px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                mobileMoreOpen || activeTab === 'images' || activeTab === 'dossier'
                  ? 'text-[#E08E45]'
                  : 'text-[#9CA3AF] active:text-white'
              }`}
              aria-label="More views and actions"
            >
              <MoreHorizontal className="w-5 h-5" />
              <span className="text-[10px] font-medium tracking-tight">More</span>
            </button>
          </nav>
        </div>
      )}

      {/* Mobile "More" Bottom Sheet (Images, Dossier, Queue, Import Media, Desktop Download) */}
      {mobileMoreOpen && (
        <div
          onClick={() => setMobileMoreOpen(false)}
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[2px] flex items-end lg:hidden"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full rounded-t-3xl bg-[#12151C] border-t border-white/15 px-4 pt-3 pb-6 pb-safe space-y-3 shadow-2xl"
          >
            <div className="w-10 h-1 rounded-full bg-white/20 mx-auto" />
            <div className="flex items-center justify-between px-1">
              <span className="text-sm font-display font-semibold text-[#F3F4F6]">
                More in {socialSettings.brandName}
              </span>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#9CA3AF] hover:text-white"
                aria-label="Close menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('images');
                  setMobileMoreOpen(false);
                }}
                className={`min-h-[48px] px-3.5 rounded-xl border flex items-center gap-2.5 font-medium ${
                  activeTab === 'images'
                    ? 'bg-[#E08E45]/15 border-[#E08E45]/50 text-[#E08E45]'
                    : 'bg-[#171B24] border-white/[0.08] text-[#E5E7EB]'
                }`}
              >
                <ImageIcon className="w-4 h-4 text-[#E08E45] shrink-0" />
                <span>Images Gallery</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('dossier');
                  setMobileMoreOpen(false);
                }}
                className={`min-h-[48px] px-3.5 rounded-xl border flex items-center gap-2.5 font-medium ${
                  activeTab === 'dossier'
                    ? 'bg-[#E08E45]/15 border-[#E08E45]/50 text-[#E08E45]'
                    : 'bg-[#171B24] border-white/[0.08] text-[#E5E7EB]'
                }`}
              >
                <FileText className="w-4 h-4 text-[#E08E45] shrink-0" />
                <span>Dossier &amp; Roadmap</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  setMobileDrawerOpen(true);
                }}
                className="min-h-[48px] px-3.5 rounded-xl bg-[#171B24] border border-white/[0.08] text-[#E5E7EB] flex items-center gap-2.5 font-medium"
              >
                <ListMusic className="w-4 h-4 text-[#E08E45] shrink-0" />
                <span>Queue &amp; Play Mode</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  void handlePickFiles();
                }}
                className="min-h-[48px] px-3.5 rounded-xl bg-[#171B24] border border-white/[0.08] text-[#E5E7EB] flex items-center gap-2.5 font-medium"
              >
                <FilePlus className="w-4 h-4 text-[#E08E45] shrink-0" />
                <span>Import Media</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  setSettingsOpen(true);
                }}
                className="min-h-[48px] px-3.5 rounded-xl bg-[#171B24] border border-white/[0.08] text-[#E5E7EB] flex items-center gap-2.5 font-medium"
              >
                <Settings className="w-4 h-4 text-[#E08E45] shrink-0" />
                <span>Studio Settings</span>
              </button>
              {!IS_TAURI_DESKTOP && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMoreOpen(false);
                    void downloadCloudPlayRepoZip();
                  }}
                  className="min-h-[48px] px-3.5 rounded-xl bg-[#E08E45] text-[#0B0C0E] flex items-center gap-2.5 font-semibold"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>Win/Mac Repo</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Floating "Add to…" Context Menu (z-[160] so it always renders above Search dropdown & drawers) */}
      {addToMenu && (
        <div
          data-add-to-menu="true"
          data-glass-interactive="true"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          style={{ top: addToMenu.top, left: addToMenu.left }}
          className="fixed z-[160] w-[268px] max-h-[calc(100vh-16px)] overflow-y-auto rounded-xl bg-[#151820]/98 backdrop-blur-xl border border-white/15 shadow-[0_24px_60px_rgba(0,0,0,0.8)] py-1.5 text-xs"
        >
          <div className="px-3 py-1.5 border-b border-white/[0.07]">
            <div className="text-[#F3F4F6] font-medium truncate">{addToMenu.track.title}</div>
            <div className="text-[11px] text-[#9CA3AF] truncate">
              {getTrackOriginLabel(addToMenu.track).primary} · {addToMenu.track.sourceName}
            </div>
          </div>

          {/* Playlists — placed right at the top so adding songs is immediate and never clipped */}
          <div className="border-b border-white/[0.07] py-1">
            <div className="px-3 py-1 text-[11px] font-semibold text-[#F5CFA0] flex items-center gap-1.5">
              <ListPlus className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
              <span>Add to Playlist</span>
            </div>
            <div className="max-h-40 overflow-y-auto bg-[#0E1118]/80 border-y border-white/[0.05]">
              {savedPlaylists.length === 0 ? (
                <div className="px-3 py-1.5 text-[11px] text-[#9CA3AF]">
                  No playlists yet — create one below
                </div>
              ) : (
                savedPlaylists.map((pl) => {
                  const inList = playlists.containsTrack(pl.id, addToMenu.track);
                  return (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const added = playlists.toggleTrack(pl.id, addToMenu.track);
                        const nextList = playlists.list();
                        setSavedPlaylists(nextList);
                        const updatedPl = nextList.find((item) => item.id === pl.id);
                        if (added && updatedPl) {
                          triggerPlaylistUpdateFlash(updatedPl.id);
                          syncPublicPlaylistToVine(updatedPl);
                          if (activeQueuePlaylistId === updatedPl.id && addToMenu.track.mediaKind !== 'image') {
                            player.queueToEnd(addToMenu.track);
                            setQueueSnap(player.getQueueSnapshot());
                          }
                          if (updatedPl.tracks.length >= 2) {
                            void refreshPlaylistVibeNote(updatedPl.id);
                          }
                        } else if (!added && updatedPl) {
                          syncPublicPlaylistToVine(updatedPl);
                        }
                        showNotice(
                          added
                            ? `Added "${addToMenu.track.title}" to "${pl.name}" (${updatedPl?.tracks.length ?? pl.tracks.length} tracks)`
                            : `Removed "${addToMenu.track.title}" from "${pl.name}"`
                        );
                      }}
                      className="w-full text-left px-3 py-1.5 hover:bg-[#E08E45]/20 text-[#E5E7EB] hover:text-white flex items-center justify-between gap-2 transition-colors"
                    >
                      <span className="truncate font-medium">{pl.name}</span>
                      <span className="inline-flex items-center gap-1.5 shrink-0">
                        <span className="font-mono text-[10px] tabular-nums text-[#9CA3AF]">{pl.tracks.length}</span>
                        {inList ? (
                          <Check className="w-3.5 h-3.5 text-[#E08E45]" />
                        ) : (
                          <Plus className="w-3 h-3 text-[#6B7280]" />
                        )}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="pt-2 px-2.5 pb-1 flex items-center gap-1.5">
              <input
                type="text"
                value={menuNewListName}
                onChange={(e) => setMenuNewListName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && menuNewListName.trim()) {
                    const created = playlists.create(menuNewListName.trim(), [addToMenu.track]);
                    setSavedPlaylists(playlists.list());
                    triggerPlaylistUpdateFlash(created.id);
                    showNotice(`Created "${created.name}" with "${addToMenu.track.title}"`);
                    setAddToMenu(null);
                  }
                }}
                placeholder="New playlist…"
                className="flex-1 min-w-0 rounded bg-[#0B0C0E] border border-white/10 px-2 py-1 text-xs text-[#F3F4F6] focus:outline-none focus:border-[#E08E45]"
              />
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (!menuNewListName.trim()) return;
                  const created = playlists.create(menuNewListName.trim(), [addToMenu.track]);
                  setSavedPlaylists(playlists.list());
                  triggerPlaylistUpdateFlash(created.id);
                  showNotice(`Created "${created.name}" with "${addToMenu.track.title}"`);
                  setAddToMenu(null);
                }}
                className="px-2 py-1 rounded bg-[#E08E45] text-[#0B0C0E] font-semibold hover:bg-[#EB9F59]"
              >
                Save
              </button>
            </div>
          </div>

          <div className="border-b border-white/[0.07] py-1">
            <button
              type="button"
              onClick={() => {
                player.queueUpNext(addToMenu.track);
                setQueueSnap(player.getQueueSnapshot());
                showNotice(`Queued "${addToMenu.track.title}" up next`);
                setAddToMenu(null);
              }}
              className="w-full text-left px-3 py-1.5 hover:bg-white/[0.06] text-[#F3F4F6]"
            >
              Play Next (Up Next)
            </button>

            <button
              type="button"
              onClick={() => {
                player.queueToEnd(addToMenu.track);
                setQueueSnap(player.getQueueSnapshot());
                showNotice(`Added "${addToMenu.track.title}" to Queue`);
                setAddToMenu(null);
              }}
              className="w-full text-left px-3 py-1.5 hover:bg-white/[0.06] text-[#F3F4F6]"
            >
              Add to End of Queue
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              handleSendTrackToFaze(addToMenu.track);
              setAddToMenu(null);
            }}
            className="w-full text-left px-3 py-2 hover:bg-white/[0.06] text-[#F3F4F6] flex items-center justify-between gap-2"
          >
            <span>Send to FAZE User…</span>
            <Send className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => {
              setNoteEditorTarget({
                key: makeTrackNoteKey(addToMenu.track.id),
                targetType: 'track',
                targetId: addToMenu.track.id,
                title: addToMenu.track.title,
                subtitle: `${addToMenu.track.artist} · ${getTrackOriginLabel(addToMenu.track).primary}`,
                artistName: addToMenu.track.artist,
                albumName: addToMenu.track.album,
                sourceName: addToMenu.track.sourceName,
              });
              setAddToMenu(null);
            }}
            className="w-full text-left px-3 py-2 hover:bg-white/[0.06] text-[#F3F4F6] flex items-center justify-between gap-2"
          >
            <span>
              {notesMap[makeTrackNoteKey(addToMenu.track.id)] ? 'Edit Track Note' : 'Add Track Note'}
            </span>
            <StickyNote className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => {
              handleVisitArtist(addToMenu.track.artist, null);
              setAddToMenu(null);
            }}
            className="w-full text-left px-3 py-1.5 hover:bg-white/[0.06] text-[#D1D5DB] truncate"
          >
            Visit Artist ({addToMenu.track.artist})
          </button>

          <button
            type="button"
            onClick={() => {
              handleVisitArtist(
                addToMenu.track.artist,
                (addToMenu.track.album || 'Singles & Loose Tracks').trim()
              );
              setAddToMenu(null);
            }}
            className="w-full text-left px-3 py-1.5 hover:bg-white/[0.06] text-[#D1D5DB] truncate"
          >
            Open Album ({addToMenu.track.album || 'Singles & Loose Tracks'})
          </button>

          {addToMenu.track.sourceId === 'local' && (
            <button
              type="button"
              onClick={() => {
                const t = addToMenu.track;
                setAddToMenu(null);
                void handleLocateTrackOnDrive(t);
              }}
              className="w-full text-left px-3 py-2 hover:bg-[#E08E45]/15 text-[#F5CFA0] flex items-center justify-between gap-2 transition-colors"
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <FolderOpen className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
                <span className="truncate font-medium">{fileManagerInfo.actionLabel}</span>
              </span>
              {addToMenu.track.format && (
                <span className="text-[10px] font-mono text-[#9CA3AF] uppercase shrink-0">
                  {addToMenu.track.format}
                </span>
              )}
            </button>
          )}

          {addToMenu.track.sourceUrl && (
            <a
              href={addToMenu.track.sourceUrl}
              target="_blank"
              rel="noreferrer"
              onClick={() => setAddToMenu(null)}
              className="w-full text-left px-3 py-1.5 hover:bg-white/[0.06] text-[#9CA3AF] hover:text-[#F3F4F6] flex items-center justify-between gap-2"
            >
              <span className="truncate">Open on {addToMenu.track.sourceName}</span>
              <ExternalLink className="w-3 h-3 shrink-0" />
            </a>
          )}
        </div>
      )}

      {/* Locate Local File on Drive Modal (Show in Explorer / Reveal in Finder) */}
      <LocateFileModal
        open={Boolean(locateFileModal)}
        track={locateFileModal?.track ?? null}
        location={locateFileModal?.location ?? null}
        onClose={() => setLocateFileModal(null)}
        onSaveAbsolutePath={(trackId, absPath) => {
          const updated = localProvider.saveTrackAbsolutePath(trackId, absPath);
          if (updated && locateFileModal && locateFileModal.track.id === trackId) {
            void localProvider.getLocalFileLocation(updated).then((nextLoc) => {
              setLocateFileModal({ track: updated, location: nextLoc });
            });
          }
          void player.refreshCatalog().then((all) => setCatalog(all));
        }}
        onRelinkFile={async (trackId, file, handle) => {
          const updated = localProvider.relinkLocalFile(trackId, file, handle);
          if (updated) {
            const nextLoc = await localProvider.getLocalFileLocation(updated);
            setLocateFileModal({ track: updated, location: nextLoc });
          }
          const all = await player.refreshCatalog();
          setCatalog(all);
        }}
        onDownloadCopy={handleDownloadLocalTrackCopy}
        onNotify={(msg, tone) => showNotice(msg, tone)}
      />

      {/* Floating Extended Mixdown Window (10-Band EQ, Speed, Tone/Key Lock, Auto Beat Match, Reset) */}
      <ExtendedMixPopover
        open={extendedMixOpen}
        onClose={() => setExtendedMixOpen(false)}
        snapshot={audioSnap}
        onEqBandChange={(idx, db) => {
          engine.setEqBand(idx, db);
          saveSettings({ eqGains: engine.getSnapshot().eqGains, eqCalibrationVersion: 2 });
        }}
        onPresetSelect={(preset: EqPresetName) => {
          engine.setEqGains(EQ_PRESETS[preset].gains);
          saveSettings({ eqGains: EQ_PRESETS[preset].gains, eqCalibrationVersion: 2 });
        }}
        onVolumeChange={(v) => {
          player.setVolume(v);
          saveSettings({ volume: v });
        }}
        onCrossfadeToggle={(enabled) => {
          player.setCrossfadeEnabled(enabled);
          saveSettings({ crossfadeEnabled: enabled, queueFadeVersion: 2 });
        }}
        onCrossfadeSecondsChange={(sec) => {
          player.setCrossfadeSeconds(sec);
          saveSettings({ crossfadeSeconds: sec, queueFadeVersion: 2 });
        }}
        onSpeedChange={(spd) => player.setPlaybackSpeed(spd)}
        onToneShiftChange={(tone) => player.setToneShift(tone)}
        onPreserveToneToggle={(preserve) => player.setPreserveTone(preserve)}
        onAutoBeatMatchToggle={(enabled) => player.setAutoBeatMatch(enabled)}
        onTargetBpmChange={(bpm) => player.setTargetBpm(bpm)}
        onResetMixdown={handleResetMixdown}
      />

      {/* Global Floating Playlist Drop Dock — appears whenever dragging track(s) from Play Bar, Queue, or Library */}
      {activeDragged && (
        <div
          aria-label="Drop songs onto playlist"
          onDragOver={(e) => {
            if (isTrackDragEvent(e.dataTransfer)) {
              e.preventDefault();
              e.stopPropagation();
            }
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            clearActiveDraggedTrack();
            setDockHoverTarget(null);
          }}
          className="fixed top-14 left-1/2 -translate-x-1/2 z-[80] w-[min(780px,calc(100vw-24px))] rounded-xl bg-[#111318]/98 border-2 border-[#E08E45]/70 shadow-[0_24px_64px_rgba(0,0,0,0.82)] px-3.5 py-2.5 space-y-2"
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-display font-semibold text-[#F3F4F6] min-w-0 truncate">
              <ListMusic className="w-4 h-4 text-[#E08E45] shrink-0" />
              <span className="truncate">
                {activeDragged.tracks.length > 1
                  ? `Drop ${activeDragged.tracks.length} highlighted tracks onto any playlist:`
                  : <>Drop &ldquo;{activeDragged.track.title}&rdquo; onto any playlist:</>}
              </span>
            </span>
            <span className="text-[10px] font-mono uppercase text-[#9CA3AF] shrink-0">
              {activeDragged.source === 'queue'
                ? 'From Queue'
                : activeDragged.source === 'now-playing'
                  ? 'From Play Bar'
                  : activeDragged.tracks.length > 1
                    ? `${activeDragged.tracks.length} Tracks`
                    : 'Track Drag'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 max-h-28 overflow-y-auto">
            {savedPlaylists.map((pl) => {
              const isOver = dockHoverTarget === pl.id;
              return (
                <div
                  key={`float-drop-${pl.id}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (dockHoverTarget !== pl.id) setDockHoverTarget(pl.id);
                  }}
                  onDragLeave={() => {
                    if (dockHoverTarget === pl.id) setDockHoverTarget(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const draggedTracks =
                      activeDragged.tracks.length > 0 ? activeDragged.tracks : [activeDragged.track];
                    const wasFromQueue = activeDragged.source === 'queue';
                    clearActiveDraggedTrack();
                    setDockHoverTarget(null);
                    if (draggedTracks.length > 1) {
                      handleAddTracksToPlaylist(pl.id, draggedTracks);
                    } else {
                      handleAddTrackToPlaylist(pl.id, draggedTracks[0], { triggerAi: true });
                    }
                    if (wasFromQueue && selectedQueueIds.length > 0) {
                      queueSelectionAnchorRef.current = null;
                      setSelectedQueueIds([]);
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border transition-colors ${
                    isOver
                      ? 'bg-[#E08E45] border-[#E08E45] text-[#0B0C0E] font-semibold scale-[1.02]'
                      : 'bg-[#171B24] border-white/12 text-[#E5E7EB]'
                  }`}
                >
                  <ListMusic className="w-3.5 h-3.5 shrink-0" />
                  <span className="max-w-[150px] truncate">{pl.name}</span>
                  <span className={`font-mono text-[10px] tabular-nums ${isOver ? 'text-[#0B0C0E]/80' : 'text-[#9CA3AF]'}`}>
                    {pl.tracks.length}
                  </span>
                </div>
              );
            })}

            <div
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (dockHoverTarget !== '__new__') setDockHoverTarget('__new__');
              }}
              onDragLeave={() => {
                if (dockHoverTarget === '__new__') setDockHoverTarget(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const draggedTracks =
                  activeDragged.tracks.length > 0 ? activeDragged.tracks : [activeDragged.track];
                const wasFromQueue = activeDragged.source === 'queue';
                clearActiveDraggedTrack();
                setDockHoverTarget(null);
                handleDropTracksToNewPlaylist(draggedTracks);
                if (wasFromQueue && selectedQueueIds.length > 0) {
                  queueSelectionAnchorRef.current = null;
                  setSelectedQueueIds([]);
                }
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border border-dashed transition-colors ${
                dockHoverTarget === '__new__'
                  ? 'bg-[#E08E45] border-[#E08E45] text-[#0B0C0E] font-semibold scale-[1.02]'
                  : 'bg-[#E08E45]/12 border-[#E08E45]/70 text-[#E08E45] font-medium'
              }`}
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>+ Create New Playlist</span>
            </div>

            {activeDragged.source !== 'queue' && activeDragged.source !== 'now-playing' && (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (dockHoverTarget !== '__queue__') setDockHoverTarget('__queue__');
                }}
                onDragLeave={() => {
                  if (dockHoverTarget === '__queue__') setDockHoverTarget(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const draggedTracks = (
                    activeDragged.tracks.length > 0 ? activeDragged.tracks : [activeDragged.track]
                  ).filter((t) => t.mediaKind !== 'image');
                  clearActiveDraggedTrack();
                  setDockHoverTarget(null);
                  if (draggedTracks.length > 0) {
                    for (let i = draggedTracks.length - 1; i >= 0; i--) {
                      player.queueUpNext(draggedTracks[i]);
                    }
                    setQueueSnap(player.getQueueSnapshot());
                    showNotice(
                      draggedTracks.length === 1
                        ? `Added "${draggedTracks[0].title}" up next`
                        : `Added ${draggedTracks.length} tracks up next`
                    );
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border transition-colors ${
                  dockHoverTarget === '__queue__'
                    ? 'bg-emerald-400 border-emerald-400 text-[#0B0C0E] font-semibold'
                    : 'bg-[#171B24] border-emerald-400/40 text-emerald-300'
                }`}
              >
                <ListPlus className="w-3.5 h-3.5 shrink-0" />
                <span>Queue Up Next</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Calibration Room & Single MBTI Muse Studio Modal */}
      <CalibrationAndMuseModal
        open={calibrationStudioOpen}
        initialTab={calibrationStudioTab}
        onClose={() => setCalibrationStudioOpen(false)}
        engine={engine}
        playing={effectivePlaying}
        currentTrack={currentTrack}
        detectedBpm={audioSnap.detectedBpm}
        userAvatar={userAvatar}
        onUpdateUserAvatar={handleUpdateUserAvatar}
        userModelUrl={userModelUrl}
        onImportUserModel={handleImportUserModel}
        muse={singleMuse}
        onUpdateMuse={handleUpdateSingleMuse}
        museModelUrl={museModelUrl}
        onImportMuseModel={handleImportMuseModel}
        guestModelId={guestModelMeta.id}
        onImportGuestModel={handleImportGuestModel}
        uploadedModels={uploadedAvatarModels}
        onSelectUploadedModel={handleSelectUploadedAvatarModel}
        onDeleteUploadedModel={handleDeleteUploadedAvatarModel}
        lastReaction={museLastReaction}
        onReactionResult={setMuseLastReaction}
        mookSnapshot={mookSnapshot}
        onMookSnapshotChange={setMookSnapshot}
        onNotify={(msg, tone) => showNotice(msg, tone === 'warn' ? 'warning' : 'info')}
      />

      {/* Floating Live Voice Command HUD & Command Cheat-Sheet (Mobile & Home hands-free) */}
      <VoiceCommandHud
        voice={voiceCommands}
        guideOpen={voiceGuideOpen}
        onToggleGuide={setVoiceGuideOpen}
        onExecuteAction={handleVoiceCommand}
        blockedPrompt={voiceBlockedPrompt}
      />

      {/* Window Edge-Snapping Zones (active in standard UI; GlassEdgeAccessRails takes over perimeter during Chameleon/Pass-Through) */}
      <WindowEdgeSnapper
        snapEdge={snapEdge}
        onChangeSnapEdge={setSnapEdge}
        onNotify={(msg) => showNotice(msg, 'info')}
        disabled={nativeFullscreen || socialSettings.chameleonEnabled}
      />

      {/* Interactive Perimeter Edge Access Rails & Slide-Out Dock (always reachable from all 4 window edges even in Pass-Through + Chameleon mode) */}
      <GlassEdgeAccessRails
        visible={!nativeFullscreen && socialSettings.chameleonEnabled}
        socialSettings={socialSettings}
        compactChameleon={compactChameleon}
        libraryViewLayout={libraryViewLayout}
        snapEdge={snapEdge}
        currentTrackTitle={currentTrack ? `${currentTrack.title} — ${currentTrack.artist}` : null}
        effectivePlaying={effectivePlaying}
        onUpdateSocialSettings={handleUpdateSocialSettings}
        onSelectLayout={handleSelectLibraryLayout}
        onEnterDualHud={handleEnterReducedChameleon}
        onEnterFullGlass={() => {
          handleUpdateSocialSettings({ chameleonEnabled: true, chameleonCompact: false });
        }}
        onExitChameleon={handleExitChameleonToFullUi}
        onOpenSettings={() => setSettingsOpen(true)}
        onTogglePlayPause={() => void player.togglePlayPause()}
        onPrev={() => void player.prev()}
        onNext={() => void player.next()}
        onChangeSnapEdge={setSnapEdge}
        onNotify={(msg) => showNotice(msg, 'info')}
        onDockVisibilityChange={() => {
          if (socialSettings.chameleonEnabled && socialSettings.chameleonClickThrough && isRunningInTauri()) {
            window.requestAnimationFrame(() => {
              void syncNativeGlassInteractiveRects(collectGlassInteractiveRects());
            });
          }
        }}
      />

      {/* Compact Always-Reachable Bottom-Left Fade-Out & Stop Button (present in all UI modes) */}
      <BottomLeftFadeButton
        fadeSeconds={player.getLastKnownFadeSeconds()}
        isPlaying={effectivePlaying}
        hasActiveTrack={Boolean(currentTrack || ytIsPrimary || audioSnap.playing || audioSnap.duration > 0)}
        onFadeOutStop={() => {
          const dur = player.fadeOutCurrent();
          showNotice(`Fading out & stopping (${dur.toFixed(1)}s)`, 'info');
          return dur;
        }}
      />

      {/* Bottom-Center Hover-Reveal Parti Tab (drops half-screen blind over upper UI so lower player stays interactive) */}
      <BottomPartiHoverTab
        hidden={nativeFullscreen || (socialSettings.chameleonEnabled && socialSettings.chameleonClickThrough)}
        isOpen={miniVisualsFullscreen}
        museBadge={singleMuse.enabled ? singleMuse.mbti : null}
        onToggleParti={() => {
          setVisualMixRoomCmd((prev) => ({
            seq: (prev?.seq ?? 0) + 1,
            open: !miniVisualsFullscreen,
            mode: 'blind',
            parti: true,
          }));
        }}
      />

      {/* Application Tray Mouseover Media-Player-Style Transport Popup Widget */}
      <TrayHoverWidget
        currentTrack={currentTrack}
        playing={effectivePlaying}
        currentTime={timePos.currentTime}
        duration={timePos.duration}
        volume={audioSnap.volume}
        muted={audioSnap.muted}
        repeatMode={queueSnap.repeatMode}
        onTogglePlayPause={() => taskbarTransportRef.current.togglePlayPause()}
        onBack={() => void player.prev()}
        onForward={() => void player.next()}
        onSeek={(sec) => player.seek(sec)}
        onVolumeChange={(v) => {
          player.setVolume(v);
          saveSettings({ volume: v });
        }}
        onToggleMute={() => player.setMuted(!audioSnap.muted)}
        onCycleRepeat={() => {
          const nextMode: RepeatMode =
            queueSnap.repeatMode === 'off'
              ? 'all'
              : queueSnap.repeatMode === 'all'
                ? 'one'
                : 'off';
          handleSetRepeatMode(nextMode);
        }}
      />

      {/* Quick Viewing Format Switcher Popover (Desktop / Laptop / Tablet / Mobile / All 4) */}
      {!inViewportPreviewFrame && viewportMenuOpen && (
        <>
          <div
            className="fixed inset-0 z-[210]"
            onClick={() => setViewportMenuOpen(false)}
            aria-hidden="true"
          />
          <div
            role="menu"
            aria-label="Choose viewing format"
            className="fixed top-14 right-3 sm:right-5 z-[220] w-64 max-w-[calc(100vw-1.5rem)] rounded-xl bg-[#11151E] border border-white/15 shadow-[0_20px_50px_rgba(0,0,0,0.82)] p-1.5 text-xs"
          >
            <div className="px-2.5 py-1.5 text-[10px] font-display font-semibold uppercase tracking-wider text-[#9CA3AF] border-b border-white/[0.07] mb-1">
              Display Format Viewer
            </div>
            {(
              [
                ['desktop', 'Desktop', '1440 × 900', Monitor],
                ['laptop', 'Laptop', '1280 × 800', Laptop],
                ['tablet', 'Tablet', '768 × 1024', Tablet],
                ['mobile', 'Mobile', '390 × 844', Smartphone],
                ['all', 'All 4 Formats', 'Side-by-Side', LayoutGrid],
              ] as const
            ).map(([id, label, dims, Icon]) => {
              const active = viewportPreviewMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="menuitem"
                  onClick={() => handleSelectViewportFormat(id)}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg transition-colors text-left ${
                    active
                      ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                      : 'text-[#E5E7EB] hover:bg-white/[0.06]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#0B0C0E]' : 'text-[#E08E45]'}`} />
                    <span>{label}</span>
                  </span>
                  <span
                    className={`font-mono text-[10px] tabular-nums ${
                      active ? 'text-[#0B0C0E]/75' : 'text-[#6B7280]'
                    }`}
                  >
                    {dims}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Multi-Format Live Viewport Showcase (Desktop / Laptop / Tablet / Mobile / All 4) */}
      {!inViewportPreviewFrame && (
        <ViewportFormatShowcase
          brandName={socialSettings.brandName}
          activeFormat={viewportPreviewMode}
          onSelectFormat={handleSelectViewportFormat}
        />
      )}

      {/* Toast Notification */}
      {notice && (
        <div
          role="status"
          className={`fixed bottom-24 left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-2rem)] rounded-xl px-4 py-2.5 text-xs font-medium shadow-2xl border flex items-center gap-2.5 ${
            notice.tone === 'error'
              ? 'bg-[#241214] border-red-500/40 text-red-200'
              : notice.tone === 'warning'
                ? 'bg-[#241C12] border-amber-500/40 text-amber-200'
                : queueFlash
                  ? 'bg-[#171A21] border-[#E08E45]/70 text-[#F3F4F6] shadow-[0_10px_30px_rgba(224,142,69,0.28)]'
                  : 'bg-[#171A21] border-white/15 text-[#F3F4F6]'
          }`}
        >
          {queueFlash && notice.tone === 'info' && (
            <ListMusic className="w-4 h-4 text-[#E08E45] shrink-0" />
          )}
          <span className="truncate">{notice.message}</span>
          {queueFlash && (
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className="lg:hidden px-2 py-0.5 rounded-md bg-[#E08E45] text-[#0B0C0E] font-semibold text-[11px] shrink-0"
            >
              View Queue
            </button>
          )}
        </div>
      )}
    </div>
  );
}
