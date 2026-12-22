import { useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Clock,
  Disc3,
  Eye,
  EyeOff,
  Globe,
  Headphones,
  Heart,
  ListMusic,
  ListPlus,
  Lock,
  MapPin,
  MessageSquare,
  Monitor,
  Music2,
  Pencil,
  Play,
  Plus,
  Send,
  ShieldAlert,
  ShieldCheck,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  ThumbsUp,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { moderateWithSafetyEngine } from '../social/safety';
import { useTranslatedOtherMessages } from '../i18n/messageTranslator';
import { translateUi } from '../i18n/translations';
import {
  addTrackToJamQueue,
  createJamRoom,
  postJamMessage,
  removeJamQueueItem,
  toggleJamQueueItemGreyedOut,
  updateJamSettings,
  upvoteJamQueueItem,
} from '../social/socialService';
import {
  isProfileOnline,
  JamMessageDoc,
  JamQueueItemDoc,
  JamQueueMode,
  JamRoomDoc,
  normalizeFazeHandle,
  PresenceStatus,
  PublicProfileDoc,
  SocialUserSettings,
} from '../social/types';
import { computeMatchKey } from '../sources/match';
import { Track } from '../sources/types';
import { SavedPlaylist } from '../storage/stores';

const STATUS_DOT: Record<PresenceStatus, string> = {
  here: 'bg-emerald-400',
  busy: 'bg-amber-400',
  gone: 'bg-zinc-500',
  bot: 'bg-cyan-400',
};

const ALLOWED_GENRE_OPTIONS = [
  'Electronic',
  'Hip-Hop',
  'Indie',
  'Jazz',
  'Lo-Fi',
  'Pop',
  'R&B',
  'Rock',
  'Ambient',
  'House',
  'Classical',
];

function parseAllowedGenres(genreStr: string): string[] {
  const raw = (genreStr || '').trim();
  if (!raw) return [];
  const lower = raw.toLowerCase();
  if (lower === 'all genres' || lower === 'all' || lower === 'eclectic' || lower === 'any') {
    return [];
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(',')) {
    const clean = part.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (key === 'all genres' || seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

function serializeAllowedGenres(selected: string[]): string {
  if (selected.length === 0 || selected.length >= ALLOWED_GENRE_OPTIONS.length) {
    return 'All Genres';
  }
  return selected.join(', ');
}

function getAllowedGenresLabel(allowed: string[]): string {
  if (allowed.length === 0) return 'All Genres';
  if (allowed.length === 1) return allowed[0];
  if (allowed.length === 2) return `${allowed[0]}, ${allowed[1]}`;
  return `${allowed.length} Genres`;
}

export interface LocalSessionMessage {
  id: string;
  authorName: string;
  authorStatus: PresenceStatus;
  text: string;
  trackTitle?: string;
  queueItemId?: string;
  pending?: boolean;
  safetyVerified: boolean;
  createdAtMs: number;
}

interface JamKratesWorkspaceProps {
  user: User | null;
  myProfile: PublicProfileDoc | null;
  myFazeHandle: string;
  publicProfiles: PublicProfileDoc[];
  jams: JamRoomDoc[];
  activeJam: JamRoomDoc | null;
  jamQueue: JamQueueItemDoc[];
  jamMessages: JamMessageDoc[];
  localJamQueue: JamQueueItemDoc[];
  localSessionMessages: LocalSessionMessage[];
  savedPlaylists: SavedPlaylist[];
  catalog: Track[];
  currentTrack: Track | null;
  settings: SocialUserSettings;
  onSelectJam: (jamId: string | null) => void;
  onUpdateProfileMeta: (patch: {
    bio?: string;
    siteUrl?: string;
    dayMood?: string;
    fazeHandle?: string;
    musicPreference?: string;
    proxyArea?: string;
  }) => void;
  onUpdateSocialSettings: (patch: Partial<SocialUserSettings>) => void;
  onAddLocalQueueItem: (item: JamQueueItemDoc) => void;
  onToggleLocalQueueGreyedOut: (itemId: string) => void;
  onRemoveLocalQueueItem: (itemId: string) => void;
  onUpvoteLocalQueueItem: (itemId: string) => void;
  onAddLocalSessionMessage: (msg: LocalSessionMessage) => void;
  onPlayJamTrack: (track: Track, attachedMessage?: string, queueTracks?: Track[]) => void;
  onAuditionTrack: (track: Track) => void;
  onOpenProxyRoom: (profile?: PublicProfileDoc) => void;
  onOpenSettings: () => void;
  onOpenWindowStream?: () => void;
  windowStreamActive?: boolean;
  windowStreamRecording?: boolean;
  onNotify: (msg: string, tone?: 'info' | 'warning' | 'error') => void;
}

function formatDuration(sec?: number, isLive?: boolean): string {
  if (isLive) return 'LIVE';
  if (!sec || !Number.isFinite(sec)) return '—';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/**
 * Distribute-Evenly: round-robin interleave tracks across requesters so each user gets an equal turn.
 */
function orderDistributeEvenly(items: JamQueueItemDoc[]): JamQueueItemDoc[] {
  const buckets = new Map<string, JamQueueItemDoc[]>();
  const requesterOrder: string[] = [];
  for (const item of items) {
    const key = item.requesterUid || item.requesterName || 'guest';
    let arr = buckets.get(key);
    if (!arr) {
      arr = [];
      buckets.set(key, arr);
      requesterOrder.push(key);
    }
    arr.push(item);
  }
  const out: JamQueueItemDoc[] = [];
  let remaining = true;
  let round = 0;
  while (remaining) {
    remaining = false;
    for (const key of requesterOrder) {
      const arr = buckets.get(key)!;
      if (round < arr.length) {
        out.push(arr[round]);
        if (round + 1 < arr.length) remaining = true;
      }
    }
    round += 1;
  }
  return out;
}

/**
 * Mix (Best Mix for Genre): scores queued tracks by genre restriction affinity + upvotes,
 * then smoothly interleaves artists to avoid back-to-back repeats of the same artist.
 */
function orderBestGenreMix(items: JamQueueItemDoc[], genreRestriction: string): JamQueueItemDoc[] {
  const allowedList = parseAllowedGenres(genreRestriction).map((g) => g.toLowerCase());
  const isAll = allowedList.length === 0;

  const scored = items.map((item, idx) => {
    let score = item.upvotes * 2;
    const itemGenre = (item.genre || '').toLowerCase();
    const haystack = `${itemGenre} ${item.title} ${item.artist} ${item.album}`.toLowerCase();
    if (!isAll) {
      let bestBonus = 0;
      for (const needle of allowedList) {
        if (
          itemGenre &&
          (itemGenre === needle || itemGenre.includes(needle) || needle.includes(itemGenre))
        ) {
          bestBonus = Math.max(bestBonus, 50);
        } else if (haystack.includes(needle)) {
          bestBonus = Math.max(bestBonus, 25);
        }
      }
      score += bestBonus;
    }
    return { item, score, idx };
  });

  scored.sort((a, b) => b.score - a.score || a.idx - b.idx);

  // Artist-interleaved greedy selection so the mix flows smoothly
  const pool = scored.map((s) => s.item);
  const out: JamQueueItemDoc[] = [];
  let lastArtist = '';
  while (pool.length > 0) {
    let pickIdx = pool.findIndex(
      (it) => it.artist.trim().toLowerCase() !== lastArtist
    );
    if (pickIdx < 0) pickIdx = 0;
    const [picked] = pool.splice(pickIdx, 1);
    out.push(picked);
    lastArtist = picked.artist.trim().toLowerCase();
  }
  return out;
}

export function JamKratesWorkspace({
  user,
  myProfile,
  myFazeHandle,
  publicProfiles,
  jams,
  activeJam,
  jamQueue,
  jamMessages,
  localJamQueue,
  localSessionMessages,
  savedPlaylists,
  catalog,
  currentTrack,
  settings,
  onSelectJam,
  onUpdateProfileMeta,
  onUpdateSocialSettings,
  onAddLocalQueueItem,
  onToggleLocalQueueGreyedOut,
  onRemoveLocalQueueItem,
  onUpvoteLocalQueueItem,
  onAddLocalSessionMessage,
  onPlayJamTrack,
  onAuditionTrack,
  onOpenProxyRoom,
  onOpenSettings,
  onOpenWindowStream,
  windowStreamActive,
  windowStreamRecording,
  onNotify,
}: JamKratesWorkspaceProps) {
  // Krate drilldown navigation: null = Krates list, string = drilled-in Krate playlist ID
  const [drilledKrateId, setDrilledKrateId] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<'krates' | 'people'>('krates');
  // Track message composer inside Krate drilldown
  const [expandedMsgTrackId, setExpandedMsgTrackId] = useState<string | null>(null);
  const [trackMsgDrafts, setTrackMsgDrafts] = useState<Record<string, string>>({});
  const [queueingTrackId, setQueueingTrackId] = useState<string | null>(null);

  // Local jam restrictions (used when not inside a Firestore cloud Jam, or synced when host)
  const [localQueueMode, setLocalQueueMode] = useState<JamQueueMode>('distribute-evenly');
  const [localGenreRestriction, setLocalGenreRestriction] = useState<string>('All Genres');
  const [genreDropdownOpen, setGenreDropdownOpen] = useState(false);
  const [bottomGenreDropdownOpen, setBottomGenreDropdownOpen] = useState(false);
  const genreDropdownRef = useRef<HTMLDivElement | null>(null);
  const bottomGenreDropdownRef = useRef<HTMLDivElement | null>(null);
  const [localAgeRating, setLocalAgeRating] = useState<JamRoomDoc['ageRating']>('all');
  const [localVideosOnly, setLocalVideosOnly] = useState(false);
  const [localCooldownSec, setLocalCooldownSec] = useState(0);

  useEffect(() => {
    if (!genreDropdownOpen && !bottomGenreDropdownOpen) return;
    const onMouseDown = (ev: MouseEvent) => {
      const target = ev.target as Node | null;
      if (
        genreDropdownOpen &&
        genreDropdownRef.current &&
        target &&
        !genreDropdownRef.current.contains(target)
      ) {
        setGenreDropdownOpen(false);
      }
      if (
        bottomGenreDropdownOpen &&
        bottomGenreDropdownRef.current &&
        target &&
        !bottomGenreDropdownRef.current.contains(target)
      ) {
        setBottomGenreDropdownOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setGenreDropdownOpen(false);
        setBottomGenreDropdownOpen(false);
      }
    };
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [genreDropdownOpen, bottomGenreDropdownOpen]);

  // Create cloud jam drawer
  const [showCreateJam, setShowCreateJam] = useState(false);
  const [newJamTitle, setNewJamTitle] = useState('Late Night Krate Jam');
  const [creatingJam, setCreatingJam] = useState(false);

  // Session message composer (right rail)
  const [sessionMsgDraft, setSessionMsgDraft] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [safetyBanner, setSafetyBanner] = useState<string | null>(null);

  // Inline edit for own Music Preference & Proxy Area on the right rail
  const [editingMyCard, setEditingMyCard] = useState(false);
  const [myPrefDraft, setMyPrefDraft] = useState(myProfile?.musicPreference || 'Eclectic Mix');
  const [myAreaDraft, setMyAreaDraft] = useState(
    myProfile?.proxyArea ||
      (settings.friendRadius === 'local'
        ? 'Local Circle'
        : settings.friendRadius === 'regional'
          ? 'Regional Proxy'
          : 'World Proxy')
  );

  const isHost = Boolean(activeJam && user && activeJam.hostUid === user.uid);
  const effectiveQueueMode: JamQueueMode = activeJam?.queueMode ?? localQueueMode;
  const effectiveGenre: string = activeJam?.genre || localGenreRestriction;
  const allowedGenres = useMemo(() => parseAllowedGenres(effectiveGenre), [effectiveGenre]);
  const allowedGenresLabel = useMemo(() => getAllowedGenresLabel(allowedGenres), [allowedGenres]);
  const effectiveAgeRating: JamRoomDoc['ageRating'] = activeJam?.ageRating ?? localAgeRating;
  const effectiveVideosOnly: boolean = activeJam?.videosOnly ?? localVideosOnly;
  const effectiveCooldown: number = activeJam?.cooldownSeconds ?? localCooldownSec;

  const myIdentityUid = user?.uid || 'local-user';
  const myDisplayName = myProfile?.displayName || user?.displayName || (myFazeHandle ? `@${myFazeHandle}` : 'You');

  const rawQueue = activeJam ? jamQueue : localJamQueue;

  // Order the queue using Distribute-Evenly OR Mix-Best for the active genre restriction,
  // keeping non-greyed-out active tracks ahead of greyed-out tracks while keeping everything visible.
  const orderedQueue = useMemo(() => {
    const activeItems = rawQueue.filter((q) => !q.greyedOut);
    const greyedItems = rawQueue.filter((q) => Boolean(q.greyedOut));
    const sortedActive =
      effectiveQueueMode === 'mix-best'
        ? orderBestGenreMix(activeItems, effectiveGenre)
        : orderDistributeEvenly(activeItems);
    return [...sortedActive, ...greyedItems];
  }, [rawQueue, effectiveQueueMode, effectiveGenre]);

  const drilledKrate = useMemo(
    () => (drilledKrateId ? savedPlaylists.find((p) => p.id === drilledKrateId) ?? null : null),
    [drilledKrateId, savedPlaylists]
  );

  // Resolve a JamQueueItemDoc back to a playable Track from catalog or Krates
  const resolveTrackForQueueItem = (item: JamQueueItemDoc): Track | null => {
    const allSavedTracks = savedPlaylists.flatMap((p) => p.tracks);
    const matchIn = (list: Track[]) =>
      list.find(
        (t) =>
          (item.matchKey &&
            (t.matchKey || computeMatchKey(t.title, t.artist).key) === item.matchKey) ||
          (t.title.toLowerCase() === item.title.toLowerCase() &&
            t.artist.toLowerCase() === item.artist.toLowerCase()) ||
          t.title.toLowerCase() === item.title.toLowerCase()
      ) ?? null;

    const found = matchIn(catalog) ?? matchIn(allSavedTracks);
    if (found) return found;
    if (item.youtubeVideoId) {
      return {
        id: `jam-yt:${item.id}`,
        sourceId: 'youtube',
        sourceName: item.sourceName || 'YouTube',
        title: item.title,
        artist: item.artist,
        album: item.album || 'Jam Queue',
        artworkUrl: item.artworkUrl || undefined,
        youtubeVideoId: item.youtubeVideoId,
        mediaKind: 'video',
        genre: item.genre || undefined,
        matchKey: item.matchKey || undefined,
      };
    }
    if (item.previewUrl) {
      return {
        id: `jam-stream:${item.id}`,
        sourceId: 'podcasts',
        sourceName: item.sourceName || 'Jam Stream',
        title: item.title,
        artist: item.artist,
        album: item.album || 'Jam Queue',
        artworkUrl: item.artworkUrl || undefined,
        previewUrl: item.previewUrl,
        streamHint: item.previewUrl,
        genre: item.genre || undefined,
        matchKey: item.matchKey || undefined,
      };
    }
    return null;
  };

  const handleSetQueueMode = (mode: JamQueueMode) => {
    setLocalQueueMode(mode);
    if (activeJam && isHost) {
      void updateJamSettings(activeJam.id, { queueMode: mode }).catch(() => {});
    }
    onNotify(
      mode === 'distribute-evenly'
        ? 'Jam Queue set to Distribute Evenly across user requests'
        : `Jam Queue set to Mix (best mix for ${effectiveGenre})`
    );
  };

  const handleSetGenreRestriction = (nextGenre: string) => {
    setLocalGenreRestriction(nextGenre);
    if (activeJam && isHost) {
      // Keep Firestore JamRoom.genre within the 60-char rule limit cleanly
      let cloudValue = nextGenre;
      if (cloudValue.length > 60) {
        const parts = parseAllowedGenres(cloudValue);
        const fitted: string[] = [];
        for (const p of parts) {
          const candidate = [...fitted, p].join(', ');
          if (candidate.length <= 60) fitted.push(p);
        }
        cloudValue = fitted.length > 0 ? fitted.join(', ') : 'All Genres';
      }
      void updateJamSettings(activeJam.id, { genre: cloudValue }).catch(() => {});
    }
  };

  const handleToggleAllowedGenre = (genreName: string) => {
    if (activeJam && !isHost) return;
    const exists = allowedGenres.some((g) => g.toLowerCase() === genreName.toLowerCase());
    let nextList: string[];
    if (exists) {
      nextList = allowedGenres.filter((g) => g.toLowerCase() !== genreName.toLowerCase());
    } else {
      nextList = [...allowedGenres, genreName];
      if (activeJam && serializeAllowedGenres(nextList).length > 60) {
        onNotify(
          'Cloud Jam genre list is full (60-char limit) — uncheck one or pick All Genres.',
          'warning'
        );
        return;
      }
    }
    const serialized = serializeAllowedGenres(nextList);
    handleSetGenreRestriction(serialized);
  };

  const handleSelectAllGenres = () => {
    if (activeJam && !isHost) return;
    handleSetGenreRestriction('All Genres');
  };

  const handleSetAgeRating = (nextAge: JamRoomDoc['ageRating']) => {
    setLocalAgeRating(nextAge);
    if (activeJam && isHost) {
      void updateJamSettings(activeJam.id, { ageRating: nextAge }).catch(() => {});
    }
  };

  const handleSetVideosOnly = (nextVal: boolean) => {
    setLocalVideosOnly(nextVal);
    if (activeJam && isHost) {
      void updateJamSettings(activeJam.id, { videosOnly: nextVal }).catch(() => {});
    }
  };

  const handleSetCooldown = (sec: number) => {
    const clean = Math.max(0, Math.min(600, Math.floor(sec)));
    setLocalCooldownSec(clean);
    if (activeJam && isHost) {
      void updateJamSettings(activeJam.id, { cooldownSeconds: clean }).catch(() => {});
    }
  };

  // Add a track from a Krate drilldown into the Jam Queue with optional AI-checked message
  const handleAddKrateTrackToQueue = async (track: Track) => {
    if (queueingTrackId) return;
    setSafetyBanner(null);

    if (effectiveVideosOnly && track.mediaKind !== 'video' && !track.youtubeVideoId) {
      setSafetyBanner('This Jam is set to Videos Only — choose a video or YouTube track.');
      return;
    }

    // Respect per-user suggestion limit (if not unlimited)
    if (settings.suggestionLimit !== 'all') {
      const cap = Number(settings.suggestionLimit);
      const myActiveCount = rawQueue.filter(
        (q) => q.requesterUid === myIdentityUid && !q.greyedOut
      ).length;
      if (Number.isFinite(cap) && myActiveCount >= cap) {
        setSafetyBanner(
          `Your suggestion limit is ${cap} active ${cap === 1 ? 'track' : 'tracks'} — grey out or unqueue one of your tracks, or raise the limit in the bottom bar.`
        );
        return;
      }
    }

    const rawMsg = (trackMsgDrafts[track.id] || '').trim();
    setQueueingTrackId(track.id);
    try {
      // AI check on song + attached message
      const songCheck = await moderateWithSafetyEngine(`${track.artist} - ${track.title}`, {
        kind: 'song',
        ageRating: effectiveAgeRating,
        flirtLevel: activeJam?.flirtLevel ?? 'off',
        strictness: settings.safetyStrictness,
        maxMessageLength: 200,
      });
      if (!songCheck.allowed && songCheck.action === 'reject') {
        setSafetyBanner(`AI Safety blocked track: ${songCheck.reason}`);
        return;
      }

      if (rawMsg) {
        const msgCheck = await moderateWithSafetyEngine(rawMsg, {
          kind: 'message',
          ageRating: effectiveAgeRating,
          flirtLevel: activeJam?.flirtLevel ?? 'off',
          strictness: settings.safetyStrictness,
          maxMessageLength: activeJam?.maxMessageLength ?? 240,
        });
        if (!msgCheck.allowed) {
          setSafetyBanner(`AI Safety blocked message: ${msgCheck.reason} (${msgCheck.source})`);
          return;
        }
      }

      if (activeJam && user) {
        await addTrackToJamQueue({
          jamId: activeJam.id,
          requesterUid: user.uid,
          requesterName: myDisplayName,
          track,
          queueStatus: 'queued',
          safetyStatus: songCheck.allowed ? 'verified' : 'host-review',
          attachedMessage: rawMsg,
        });
      } else {
        const itemId = `lqi_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        onAddLocalQueueItem({
          id: itemId,
          jamId: 'local-session',
          requesterUid: myIdentityUid,
          requesterName: myDisplayName,
          title: track.title,
          artist: track.artist,
          album: track.album || '',
          sourceName: track.sourceName || 'Library',
          artworkUrl: track.artworkUrl || '',
          previewUrl: track.previewUrl || '',
          youtubeVideoId: track.youtubeVideoId || '',
          matchKey: track.matchKey || computeMatchKey(track.title, track.artist).key,
          purchaseUrl: '',
          isNewRelease: false,
          queueStatus: 'queued',
          upvotes: 1,
          voterUids: [myIdentityUid],
          safetyStatus: songCheck.allowed ? 'verified' : 'host-review',
          attachedMessage: rawMsg,
          genre: track.genre || '',
          greyedOut: false,
        });
      }

      setTrackMsgDrafts((prev) => {
        const next = { ...prev };
        delete next[track.id];
        return next;
      });
      setExpandedMsgTrackId(null);
      onNotify(
        rawMsg
          ? `Queued "${track.title}" with AI-checked message (blinks when song plays)`
          : `Added "${track.title}" to Jam Queue`
      );
    } catch {
      onNotify('Could not add track to Jam Queue.', 'error');
    } finally {
      setQueueingTrackId(null);
    }
  };

  const handleToggleGreyOut = (item: JamQueueItemDoc) => {
    const nextGrey = !item.greyedOut;
    if (activeJam && user) {
      void toggleJamQueueItemGreyedOut(activeJam.id, item.id, nextGrey)
        .then(() =>
          onNotify(
            nextGrey
              ? `Greyed out "${item.title}" (will skip in Jam Queue)`
              : `Restored "${item.title}" in Jam Queue`
          )
        )
        .catch(() => onNotify('Could not update track status.', 'error'));
    } else {
      onToggleLocalQueueGreyedOut(item.id);
      onNotify(
        nextGrey
          ? `Greyed out "${item.title}" (will skip in Jam Queue)`
          : `Restored "${item.title}" in Jam Queue`
      );
    }
  };

  const handleUnqueue = (item: JamQueueItemDoc) => {
    if (activeJam && user) {
      void removeJamQueueItem(activeJam.id, item.id)
        .then(() => onNotify(`Unqueued "${item.title}"`))
        .catch(() => onNotify('Could not remove track from queue.', 'error'));
    } else {
      onRemoveLocalQueueItem(item.id);
      onNotify(`Unqueued "${item.title}"`);
    }
  };

  const handlePlayOrderedQueueItem = (item: JamQueueItemDoc) => {
    if (item.greyedOut) {
      onNotify('That track is greyed out — restore it first to play in the Jam.', 'warning');
      return;
    }
    const targetTrack = resolveTrackForQueueItem(item);
    if (!targetTrack) {
      onNotify(`"${item.title}" is not matched to a local or streamable source yet.`, 'warning');
      return;
    }
    const playableSequence = orderedQueue
      .filter((q) => !q.greyedOut)
      .map((q) => resolveTrackForQueueItem(q))
      .filter((t): t is Track => t !== null);

    onPlayJamTrack(
      targetTrack,
      item.attachedMessage?.trim() || undefined,
      playableSequence.length > 0 ? playableSequence : [targetTrack]
    );
  };

  const handlePlayAllJamQueue = () => {
    const activeEntries = orderedQueue.filter((q) => !q.greyedOut);
    if (activeEntries.length === 0) {
      onNotify('Add tracks from your Krates to start the Jam Queue.', 'warning');
      return;
    }
    const firstPlayable = activeEntries.find((q) => resolveTrackForQueueItem(q) !== null);
    if (!firstPlayable) {
      onNotify('None of the queued items are playable from your current sources.', 'warning');
      return;
    }
    handlePlayOrderedQueueItem(firstPlayable);
  };

  const handleCreateQuickCloudJam = async () => {
    if (!user) {
      onNotify('Sign in with Google first to launch a cloud Jam room (local Jam Queue works right now!).', 'warning');
      return;
    }
    setCreatingJam(true);
    try {
      const id = await createJamRoom({
        hostUid: user.uid,
        hostName: myDisplayName,
        title: newJamTitle.trim() || 'Live Krate Jam',
        visibility: 'public',
        ageRating: effectiveAgeRating,
        videosOnly: effectiveVideosOnly,
        mentality: 'Krate sharing & live discovery',
        genre: effectiveGenre,
        flirtLevel: 'off',
        energyLevel: 'groove',
        maxMessageLength: 240,
        cooldownSeconds: effectiveCooldown,
        scheduleLabel: 'Live Now',
        promoLabel: '',
        promoUrl: '',
        queueMode: effectiveQueueMode,
        activeTrack: currentTrack,
      });
      setShowCreateJam(false);
      onSelectJam(id);
      onNotify(`Cloud Jam "${newJamTitle.trim() || 'Live Krate Jam'}" is live!`);
    } catch {
      onNotify('Could not launch cloud Jam room.', 'error');
    } finally {
      setCreatingJam(false);
    }
  };

  const handleSendSessionMessage = async () => {
    const text = sessionMsgDraft.trim();
    if (!text || sendingMsg) return;
    setSendingMsg(true);
    setSafetyBanner(null);
    try {
      const check = await moderateWithSafetyEngine(text, {
        kind: 'message',
        ageRating: effectiveAgeRating,
        flirtLevel: activeJam?.flirtLevel ?? 'off',
        strictness: settings.safetyStrictness,
        maxMessageLength: activeJam?.maxMessageLength ?? 240,
      });
      if (!check.allowed) {
        setSafetyBanner(`AI Safety blocked message: ${check.reason} (${check.source})`);
        return;
      }

      if (activeJam && user) {
        await postJamMessage({
          jamId: activeJam.id,
          queueItemId: 'room',
          parentMessageId: '',
          authorUid: user.uid,
          authorName: myDisplayName,
          authorStatus: myProfile?.status ?? 'here',
          text,
          reasonTag: 'jam',
          safetyVerified: true,
        });
      } else {
        onAddLocalSessionMessage({
          id: `lmsg_${Date.now().toString(36)}`,
          authorName: myDisplayName,
          authorStatus: myProfile?.status ?? 'here',
          text,
          safetyVerified: true,
          createdAtMs: Date.now(),
        });
      }
      setSessionMsgDraft('');
    } catch {
      onNotify('Could not send message.', 'error');
    } finally {
      setSendingMsg(false);
    }
  };

  // Build right-rail user profiles list (always shows self first + online/public profiles)
  const railProfiles = useMemo(() => {
    const list: PublicProfileDoc[] = [];
    const seen = new Set<string>();

    if (myProfile) {
      list.push(myProfile);
      seen.add(myProfile.uid);
    } else {
      list.push({
        uid: myIdentityUid,
        displayName: myDisplayName,
        fazeHandle: myFazeHandle || 'guest',
        status: 'here',
        isPublic: true,
        bio: '',
        siteUrl: '',
        dayMood: 'In Jams',
        avatarStyle: 'silhouette',
        avatarColor: '#E08E45',
        photoUrl: user?.photoURL || '',
        musicPreference: myPrefDraft,
        proxyArea: myAreaDraft,
        nowPlayingTitle: currentTrack?.title || '',
        nowPlayingArtist: currentTrack?.artist || '',
        nowPlayingArtwork: currentTrack?.artworkUrl || '',
        nowPlayingMatchKey: currentTrack?.matchKey || '',
        furnitureItems: [],
        lastSeenMs: Date.now(),
      });
      seen.add(myIdentityUid);
    }

    const peers = publicProfiles
      .filter((p) => !seen.has(p.uid))
      .sort((a, b) => {
        const aOn = isProfileOnline(a) ? 1 : 0;
        const bOn = isProfileOnline(b) ? 1 : 0;
        if (aOn !== bOn) return bOn - aOn;
        return (b.lastSeenMs ?? 0) - (a.lastSeenMs ?? 0);
      });

    for (const p of peers) {
      list.push(p);
    }
    return list;
  }, [
    myProfile,
    myIdentityUid,
    myDisplayName,
    myFazeHandle,
    user?.photoURL,
    myPrefDraft,
    myAreaDraft,
    currentTrack,
    publicProfiles,
  ]);

  // Combine pending song-attached messages (from queued tracks) + live session/room messages for the right rail
  const sessionMessageFeed = useMemo(() => {
    const pendingTrackMessages: Array<{
      id: string;
      kind: 'pending' | 'active' | 'chat';
      authorUid?: string;
      authorName: string;
      text: string;
      trackTitle?: string;
      greyedOut?: boolean;
      safetyVerified: boolean;
    }> = [];

    const currentMk = currentTrack
      ? currentTrack.matchKey || computeMatchKey(currentTrack.title, currentTrack.artist).key
      : '';

    for (const item of orderedQueue) {
      if (!item.attachedMessage?.trim()) continue;
      const isNowPlaying =
        Boolean(currentTrack) &&
        ((item.matchKey && currentMk && item.matchKey === currentMk) ||
          item.title.toLowerCase() === currentTrack?.title.toLowerCase());
      pendingTrackMessages.push({
        id: `qmsg-${item.id}`,
        kind: isNowPlaying && !item.greyedOut ? 'active' : 'pending',
        authorUid: item.requesterUid,
        authorName: item.requesterName,
        text: item.attachedMessage.trim(),
        trackTitle: item.title,
        greyedOut: Boolean(item.greyedOut),
        safetyVerified: item.safetyStatus === 'verified',
      });
    }

    const chatEntries = activeJam
      ? jamMessages.map((m) => ({
          id: m.id,
          kind: 'chat' as const,
          authorUid: m.authorUid,
          authorName: m.authorName,
          text: m.text,
          trackTitle:
            m.queueItemId !== 'room'
              ? jamQueue.find((q) => q.id === m.queueItemId)?.title
              : undefined,
          greyedOut: false,
          safetyVerified: m.safetyVerified,
        }))
      : localSessionMessages.map((m) => ({
          id: m.id,
          kind: 'chat' as const,
          authorUid: user?.uid,
          authorName: m.authorName,
          text: m.text,
          trackTitle: m.trackTitle,
          greyedOut: false,
          safetyVerified: m.safetyVerified,
        }));

    return [...pendingTrackMessages, ...chatEntries.slice(-24).reverse()];
  }, [orderedQueue, currentTrack, activeJam, jamMessages, jamQueue, localSessionMessages, user?.uid]);

  const uiLang = settings.uiLanguage ?? 'en';
  const translateOn = Boolean(settings.translateMessagesEnabled);
  const { translatedById: translatedMessages, translating: translatingMessages } =
    useTranslatedOtherMessages(sessionMessageFeed, {
      enabled: translateOn,
      targetLang: uiLang,
      myUid: user?.uid ?? null,
    });

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
      {/* Mobile Pane Switcher: Krates & Queue vs. User Profiles & Messages (< lg) */}
      <div className="lg:hidden px-3 py-2 border-b border-white/[0.07] bg-[#0D0F13] grid grid-cols-2 gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => setMobilePane('krates')}
          className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
            mobilePane === 'krates'
              ? 'bg-[#E08E45] text-[#0B0C0E]'
              : 'bg-[#151821] text-[#9CA3AF]'
          }`}
        >
          Krates &amp; Queue ({orderedQueue.length})
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('people')}
          className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
            mobilePane === 'people'
              ? 'bg-[#E08E45] text-[#0B0C0E]'
              : 'bg-[#151821] text-[#9CA3AF]'
          }`}
        >
          Profiles &amp; Chat ({railProfiles.length})
        </button>
      </div>

      {/* LEFT 3/4 WORKSPACE: Krates (Top) + Jam Queue (Middle) + Genre & User Restrictions Bar (Bottom) */}
      <div
        className={`${
          mobilePane === 'krates' ? 'flex' : 'hidden'
        } lg:flex flex-1 min-w-0 min-h-0 flex-col overflow-hidden`}
      >
        {/* Compact Jam Session Header Strip */}
        <div className="px-3 sm:px-6 py-2.5 border-b border-white/[0.06] bg-[#0D0F13] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <h1 className="text-sm font-display font-semibold text-[#F3F4F6] truncate">
              {activeJam ? activeJam.title : 'Jam Session — Krates & Queue'}
            </h1>
            <select
              value={activeJam?.id ?? '__local__'}
              onChange={(e) =>
                onSelectJam(e.target.value === '__local__' ? null : e.target.value)
              }
              aria-label="Switch Jam Room"
              className="rounded-md bg-[#14171F] border border-white/10 px-2.5 py-1 text-xs text-[#D1D5DB] focus:outline-none focus:border-[#E08E45] max-w-[200px]"
            >
              <option value="__local__">Local Jam Session</option>
              {jams.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title} ({j.hostName})
                </option>
              ))}
            </select>
            <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-emerald-400">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>AI Check Active</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePlayAllJamQueue}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] transition-colors"
            >
              <Play className="w-3 h-3 fill-current" />
              <span>Play Jam Queue</span>
            </button>
            <button
              type="button"
              onClick={() => setShowCreateJam((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-[#181B22] border border-white/10 text-[#D1D5DB] hover:text-white hover:border-[#E08E45]/50 transition-colors"
            >
              <Plus className="w-3.5 h-3.5 text-[#E08E45]" />
              <span>{showCreateJam ? 'Close' : 'Host Cloud Jam'}</span>
            </button>
            {onOpenWindowStream && (
              <button
                type="button"
                onClick={onOpenWindowStream}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${
                  windowStreamActive
                    ? 'bg-[#38BDF8]/15 border-[#38BDF8]/60 text-[#38BDF8] hover:bg-[#38BDF8]/25'
                    : 'bg-[#181B22] border-white/10 text-[#D1D5DB] hover:text-white hover:border-[#38BDF8]/50'
                }`}
              >
                <Monitor className="w-3.5 h-3.5 text-[#38BDF8]" />
                <span>Start Window Stream</span>
                {windowStreamRecording ? (
                  <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" title="Recording" />
                ) : windowStreamActive ? (
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" title="Live" />
                ) : null}
              </button>
            )}
          </div>
        </div>

        {/* Optional Quick Host Cloud Jam Form */}
        {showCreateJam && (
          <div className="px-6 py-3 bg-[#12151C] border-b border-[#E08E45]/30 flex flex-wrap items-center gap-2.5 shrink-0 text-xs">
            <input
              type="text"
              value={newJamTitle}
              onChange={(e) => setNewJamTitle(e.target.value)}
              placeholder="Cloud Jam room name…"
              className="flex-1 min-w-[200px] rounded-md bg-[#0B0C0E] border border-white/10 px-3 py-1.5 text-xs text-[#F3F4F6] focus:outline-none focus:border-[#E08E45]"
            />
            <button
              type="button"
              disabled={creatingJam}
              onClick={() => void handleCreateQuickCloudJam()}
              className="px-3.5 py-1.5 rounded-md bg-[#E08E45] text-[#0B0C0E] font-semibold hover:bg-[#EB9F59] disabled:opacity-50"
            >
              {creatingJam ? 'Launching…' : 'Launch Live Jam'}
            </button>
          </div>
        )}

        {/* AI Safety Warning Banner */}
        {safetyBanner && (
          <div className="px-6 py-2 bg-red-500/12 border-b border-red-500/30 flex items-center justify-between gap-3 text-xs text-red-200 shrink-0">
            <span className="inline-flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
              <span>{safetyBanner}</span>
            </span>
            <button
              type="button"
              onClick={() => setSafetyBanner(null)}
              className="text-red-300 hover:text-white text-[11px] shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Scrollable Two-Window Stack: Window 1 = Krates (Playlists) | Window 2 = Jam Queue */}
        <div className="flex-1 min-h-0 overflow-y-auto px-6 py-4 space-y-4">
          {/* ─── WINDOW 1: KRATES (Mirrors Library Playlists UI with Drilldown & Back Arrow) ─── */}
          <section className="rounded-xl bg-[#111318] border border-white/[0.08] overflow-hidden">
            <div className="px-4 py-3 border-b border-white/[0.06] bg-[#13161E] flex flex-wrap items-center justify-between gap-2">
              {drilledKrate ? (
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      setDrilledKrateId(null);
                      setExpandedMsgTrackId(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#1B1F2A] border border-white/10 text-xs font-medium text-[#E08E45] hover:bg-[#232838] transition-colors shrink-0"
                    title="Back to Krates list"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Krates</span>
                  </button>
                  <span className="text-[#4B5563]" aria-hidden="true">/</span>
                  <h2 className="text-sm font-display font-semibold text-[#F3F4F6] truncate">
                    {drilledKrate.name}
                  </h2>
                  <span className="text-xs font-mono tabular-nums text-[#6B7280] shrink-0">
                    {drilledKrate.tracks.length} {drilledKrate.tracks.length === 1 ? 'track' : 'tracks'}
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <Disc3 className="w-4 h-4 text-[#E08E45]" />
                  <h2 className="text-sm font-display font-semibold text-[#F3F4F6]">Krates</h2>
                  <span className="text-xs font-mono tabular-nums text-[#6B7280]">
                    {savedPlaylists.length} {savedPlaylists.length === 1 ? 'krate' : 'krates'} · click to drill in
                  </span>
                </div>
              )}

              {drilledKrate && (
                <span className="text-[11px] text-[#9CA3AF]">
                  Add to Queue &amp; leave a message to blink on title when played
                </span>
              )}
            </div>

            {!drilledKrate ? (
              /* Krates Grid (All user-created playlists + Favorites) */
              <div className="p-4">
                {savedPlaylists.length === 0 ? (
                  <div className="py-8 text-center text-xs text-[#6B7280]">
                    Create playlists in the Library tab and they will appear here as Krates to drill into.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {savedPlaylists.map((pl) => {
                      const coverArt = pl.tracks.find((t) => t.artworkUrl)?.artworkUrl;
                      return (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() => setDrilledKrateId(pl.id)}
                          className="group text-left rounded-xl bg-[#0D0F14] border border-white/[0.07] hover:border-[#E08E45]/60 p-3 flex items-center gap-3 transition-colors"
                        >
                          <div className="w-12 h-12 rounded-lg bg-[#171A23] border border-white/[0.08] overflow-hidden shrink-0 flex items-center justify-center">
                            {coverArt ? (
                              <img
                                src={coverArt}
                                alt={pl.name}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : pl.builtIn ? (
                              <Heart className="w-5 h-5 text-[#E08E45]" />
                            ) : (
                              <ListMusic className="w-5 h-5 text-[#E08E45]/80" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-display font-semibold text-[#F3F4F6] group-hover:text-[#E08E45] truncate transition-colors">
                                {pl.name}
                              </span>
                              {pl.visibility === 'public' ? (
                                <Globe className="w-3 h-3 text-emerald-400 shrink-0" />
                              ) : (
                                <Lock className="w-2.5 h-2.5 text-[#6B7280] shrink-0" />
                              )}
                            </div>
                            <div className="text-[11px] font-mono tabular-nums text-[#6B7280] mt-0.5">
                              {pl.tracks.length} {pl.tracks.length === 1 ? 'track' : 'tracks'}
                            </div>
                            {pl.tracks[0] && (
                              <div className="text-[11px] text-[#9CA3AF] truncate mt-0.5">
                                {pl.tracks[0].title} — {pl.tracks[0].artist}
                              </div>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              /* Drilled-In Krate Track List with Add to Queue + Optional Song Message */
              <div className="max-h-[290px] overflow-y-auto divide-y divide-white/[0.04]">
                {drilledKrate.tracks.length === 0 ? (
                  <div className="py-8 text-center text-xs text-[#6B7280]">
                    This Krate is empty — add tracks to &ldquo;{drilledKrate.name}&rdquo; in the Library tab.
                  </div>
                ) : (
                  drilledKrate.tracks.map((track, idx) => {
                    const isMsgOpen = expandedMsgTrackId === track.id;
                    const draft = trackMsgDrafts[track.id] || '';
                    const isCurrent = currentTrack?.id === track.id;
                    const busy = queueingTrackId === track.id;

                    return (
                      <div
                        key={`${drilledKrate.id}-${track.id}-${idx}`}
                        className={`px-4 py-2.5 space-y-2 transition-colors ${
                          isCurrent ? 'bg-[#E08E45]/[0.09]' : 'hover:bg-white/[0.025]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => onAuditionTrack(track)}
                              className="w-7 h-7 rounded-md bg-[#181B22] border border-white/[0.07] flex items-center justify-center text-[#9CA3AF] hover:text-[#E08E45] hover:border-[#E08E45]/50 shrink-0"
                              title={`Audition (${settings.auditionSeconds}s)`}
                            >
                              <Headphones className="w-3.5 h-3.5" />
                            </button>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-medium text-[#F3F4F6] truncate">
                                {track.title}
                              </div>
                              <div className="text-[11px] text-[#9CA3AF] truncate">
                                {track.artist}
                                {track.genre ? ` · ${track.genre}` : ''}
                                {track.sourceName ? ` · ${track.sourceName}` : ''}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono text-[11px] tabular-nums text-[#6B7280] hidden sm:inline">
                              {formatDuration(track.durationSec, track.isLiveStream)}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedMsgTrackId(isMsgOpen ? null : track.id)
                              }
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] border transition-colors ${
                                isMsgOpen || draft.trim()
                                  ? 'bg-[#E08E45]/15 border-[#E08E45]/50 text-[#E08E45]'
                                  : 'bg-[#171A22] border-white/10 text-[#9CA3AF] hover:text-white'
                              }`}
                              title="Leave a message to blink on the song title when this track plays"
                            >
                              <MessageSquare className="w-3 h-3" />
                              <span className="hidden md:inline">
                                {draft.trim() ? 'Message Ready' : 'Leave Message'}
                              </span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleAddKrateTrackToQueue(track)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] disabled:opacity-50 transition-colors"
                            >
                              <ListPlus className="w-3.5 h-3.5" />
                              <span>{busy ? 'Checking…' : 'Add to Queue'}</span>
                            </button>
                          </div>
                        </div>

                        {isMsgOpen && (
                          <div className="pl-9 flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              maxLength={240}
                              autoFocus
                              value={draft}
                              onChange={(e) =>
                                setTrackMsgDrafts((prev) => ({
                                  ...prev,
                                  [track.id]: e.target.value,
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void handleAddKrateTrackToQueue(track);
                                }
                              }}
                              placeholder="Leave a message for when this song plays (AI checked, blinks on title)…"
                              className="flex-1 min-w-[200px] rounded-md bg-[#0B0C0E] border border-[#E08E45]/40 px-2.5 py-1.5 text-xs text-[#F3F4F6] placeholder-[#6B7280] focus:outline-none focus:border-[#E08E45]"
                            />
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleAddKrateTrackToQueue(track)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-semibold bg-emerald-500 text-[#0B0C0E] hover:bg-emerald-400 disabled:opacity-50"
                            >
                              <Send className="w-3 h-3" />
                              <span>Queue + Message</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </section>

          {/* ─── WINDOW 2: JAM QUEUE (Distribute Evenly / Mix / All Genres Checklist) ─── */}
          <section className="rounded-xl bg-[#111318] border border-white/[0.08] overflow-visible">
            <div className="px-4 py-3 border-b border-white/[0.06] bg-[#13161E] rounded-t-xl flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ListMusic className="w-4 h-4 text-[#E08E45]" />
                <h2 className="text-sm font-display font-semibold text-[#F3F4F6]">
                  Jam Queue
                </h2>
                <span className="text-xs font-mono tabular-nums text-[#6B7280]">
                  {orderedQueue.filter((q) => !q.greyedOut).length} active
                  {orderedQueue.some((q) => q.greyedOut)
                    ? ` · ${orderedQueue.filter((q) => q.greyedOut).length} greyed out`
                    : ''}
                </span>
              </div>

              {/* Queue Ordering Mode Toggle + 3rd Button: All Genres / Allowed Genres Checklist */}
              <div className="inline-flex flex-wrap items-center rounded-lg bg-[#0B0C0E] border border-white/10 p-0.5 text-xs gap-0.5">
                <button
                  type="button"
                  onClick={() => handleSetQueueMode('distribute-evenly')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors ${
                    effectiveQueueMode === 'distribute-evenly'
                      ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                      : 'text-[#9CA3AF] hover:text-white'
                  }`}
                  title="Round-robin evenly among all users' requests"
                >
                  <Users className="w-3 h-3" />
                  <span>Distribute Evenly</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSetQueueMode('mix-best')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors ${
                    effectiveQueueMode === 'mix-best'
                      ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                      : 'text-[#9CA3AF] hover:text-white'
                  }`}
                  title={`Best mix of queue material for allowed genres: ${effectiveGenre}`}
                >
                  <Shuffle className="w-3 h-3" />
                  <span>Mix</span>
                </button>

                {/* Third Button: All Genres / Allowed Genres Checklist Dropdown */}
                <div className="relative" ref={genreDropdownRef}>
                  <button
                    type="button"
                    onClick={() => setGenreDropdownOpen((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors ${
                      allowedGenres.length > 0
                        ? 'bg-[#1D2230] text-[#E08E45] border border-[#E08E45]/40'
                        : 'text-[#D1D5DB] hover:text-white hover:bg-white/[0.05]'
                    }`}
                    title={
                      allowedGenres.length === 0
                        ? 'All Genres allowed — click to checklist specific allowed genres'
                        : `Allowed Genres: ${allowedGenres.join(', ')}`
                    }
                  >
                    <Music2 className="w-3 h-3 text-[#E08E45]" />
                    <span>{allowedGenresLabel}</span>
                    <ChevronDown
                      className={`w-3 h-3 transition-transform ${
                        genreDropdownOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {genreDropdownOpen && (
                    <div className="absolute right-0 mt-1.5 w-60 rounded-xl bg-[#131722] border border-white/15 shadow-2xl shadow-black/70 z-30 overflow-hidden">
                      <div className="px-3 py-2 border-b border-white/[0.08] flex items-center justify-between gap-2 bg-[#0F1219]">
                        <span className="text-[11px] font-display font-semibold text-[#F3F4F6]">
                          Allowed Genres
                        </span>
                        {allowedGenres.length > 0 && !(activeJam && !isHost) && (
                          <button
                            type="button"
                            onClick={handleSelectAllGenres}
                            className="text-[10px] font-medium text-[#E08E45] hover:underline"
                          >
                            Reset to All
                          </button>
                        )}
                      </div>

                      <div className="p-1.5 max-h-64 overflow-y-auto space-y-0.5">
                        <label
                          className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition-colors ${
                            allowedGenres.length === 0
                              ? 'bg-[#E08E45]/15 text-[#F3F4F6] font-medium'
                              : 'text-[#D1D5DB] hover:bg-white/[0.05]'
                          } ${activeJam && !isHost ? 'opacity-60 cursor-not-allowed' : ''}`}
                        >
                          <span className="inline-flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={allowedGenres.length === 0}
                              disabled={Boolean(activeJam && !isHost)}
                              onChange={handleSelectAllGenres}
                              className="accent-[#E08E45] rounded"
                            />
                            <span>All Genres</span>
                          </span>
                          <span className="text-[10px] font-mono text-[#6B7280]">Any</span>
                        </label>

                        <div className="my-1 border-t border-white/[0.07]" />

                        {ALLOWED_GENRE_OPTIONS.map((genreName) => {
                          const checked = allowedGenres.some(
                            (g) => g.toLowerCase() === genreName.toLowerCase()
                          );
                          return (
                            <label
                              key={genreName}
                              className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition-colors ${
                                checked
                                  ? 'bg-[#E08E45]/15 text-[#F3F4F6] font-medium'
                                  : 'text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-white/[0.04]'
                              } ${activeJam && !isHost ? 'opacity-60 cursor-not-allowed' : ''}`}
                            >
                              <span className="inline-flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={Boolean(activeJam && !isHost)}
                                  onChange={() => handleToggleAllowedGenre(genreName)}
                                  className="accent-[#E08E45] rounded"
                                />
                                <span>{genreName}</span>
                              </span>
                              {checked && <Check className="w-3 h-3 text-[#E08E45]" />}
                            </label>
                          );
                        })}
                      </div>

                      <div className="px-3 py-2 border-t border-white/[0.08] bg-[#0F1219] text-[10px] text-[#9CA3AF]">
                        {activeJam && !isHost
                          ? 'Host sets allowed genres for this cloud Jam.'
                          : allowedGenres.length === 0
                            ? 'All genres welcome in Mix & Jam Queue.'
                            : `Allowed: ${allowedGenres.join(', ')}`}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {orderedQueue.length === 0 ? (
              <div className="px-6 py-10 text-center space-y-1.5">
                <p className="text-xs font-medium text-[#D1D5DB]">Jam Queue is empty</p>
                <p className="text-xs text-[#6B7280] max-w-md mx-auto">
                  Drill into any Krate above to add songs to the Jam Queue and attach a message that blinks with the song title when it plays.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.04] max-h-[300px] overflow-y-auto">
                {orderedQueue.map((item, idx) => {
                  const isMine =
                    item.requesterUid === myIdentityUid ||
                    (Boolean(user) && item.requesterUid === user?.uid) ||
                    isHost ||
                    !activeJam;
                  const isGrey = Boolean(item.greyedOut);
                  const isCurrent =
                    Boolean(currentTrack) &&
                    ((item.matchKey &&
                      currentTrack?.matchKey &&
                      item.matchKey === currentTrack.matchKey) ||
                      item.title.toLowerCase() === currentTrack?.title.toLowerCase());

                  return (
                    <div
                      key={item.id}
                      className={`px-4 py-2.5 flex items-center justify-between gap-3 transition-all ${
                        isGrey
                          ? 'opacity-45 bg-[#0A0C10]'
                          : isCurrent
                            ? 'bg-[#E08E45]/[0.11]'
                            : 'hover:bg-white/[0.025]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <span className="w-5 text-right font-mono text-[11px] tabular-nums text-[#6B7280] shrink-0">
                          {isGrey ? '—' : idx + 1}
                        </span>
                        <button
                          type="button"
                          disabled={isGrey}
                          onClick={() => handlePlayOrderedQueueItem(item)}
                          className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 transition-colors ${
                            isGrey
                              ? 'bg-[#14171F] text-[#4B5563] cursor-not-allowed'
                              : isCurrent
                                ? 'bg-[#E08E45] text-[#0B0C0E]'
                                : 'bg-[#181B22] text-[#D1D5DB] hover:bg-[#E08E45] hover:text-[#0B0C0E]'
                          }`}
                          title={isGrey ? 'Track is greyed out' : `Play "${item.title}"`}
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                        </button>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`text-xs font-medium truncate ${
                                isGrey
                                  ? 'line-through text-[#6B7280]'
                                  : isCurrent
                                    ? 'text-[#E08E45]'
                                    : 'text-[#F3F4F6]'
                              }`}
                            >
                              {item.title}
                            </span>
                            {isGrey && (
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400 shrink-0">
                                Greyed Out
                              </span>
                            )}
                            {item.genre && (
                              <span className="text-[10px] font-mono text-[#6B7280] hidden sm:inline shrink-0">
                                {item.genre}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#9CA3AF] truncate">
                            {item.artist} · requested by{' '}
                            <span className="text-[#D1D5DB]">{item.requesterName}</span>
                          </div>
                          {item.attachedMessage && (
                            <div className="mt-1 inline-flex items-center gap-1.5 text-[11px] text-[#E08E45]/90 max-w-full">
                              <MessageSquare className="w-3 h-3 shrink-0" />
                              <span className="truncate">
                                &ldquo;{item.attachedMessage}&rdquo;
                              </span>
                              <span className="text-[10px] text-emerald-400/90 shrink-0">
                                · {isCurrent && !isGrey ? 'Blinking on Title' : 'Pending'}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            if (activeJam && user) {
                              void upvoteJamQueueItem(activeJam.id, item, user.uid).then(
                                (ok) => ok && onNotify(`Upvoted "${item.title}"`)
                              );
                            } else {
                              onUpvoteLocalQueueItem(item.id);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#181B22] border border-white/[0.06] text-[11px] font-mono text-[#E08E45] hover:border-[#E08E45]/40"
                          title="Upvote track"
                        >
                          <ThumbsUp className="w-3 h-3" />
                          <span>{item.upvotes}</span>
                        </button>

                        {/* Users can grey out OR unqueue their tracks whenever */}
                        {isMine && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleToggleGreyOut(item)}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] border transition-colors ${
                                isGrey
                                  ? 'bg-[#1A1F2B] border-emerald-400/40 text-emerald-300 hover:bg-emerald-500/15'
                                  : 'bg-[#181B22] border-white/10 text-[#9CA3AF] hover:text-white'
                              }`}
                              title={
                                isGrey
                                  ? 'Restore track to active Jam Queue'
                                  : 'Grey out (skip without removing)'
                              }
                            >
                              {isGrey ? (
                                <>
                                  <Eye className="w-3 h-3" />
                                  <span className="hidden md:inline">Restore</span>
                                </>
                              ) : (
                                <>
                                  <EyeOff className="w-3 h-3" />
                                  <span className="hidden md:inline">Grey Out</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUnqueue(item)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] bg-[#181B22] border border-white/10 text-[#9CA3AF] hover:text-red-400 hover:border-red-400/40 transition-colors"
                              title="Unqueue (remove track)"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span className="hidden md:inline">Unqueue</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* ─── BOTTOM BAR: JAM GENRE RESTRICTION & USER RESTRICTION LEVELS (Preferred at Bottom) ─── */}
        <div className="px-6 py-3 border-t border-white/[0.08] bg-[#0F1218] shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              {/* Genre Jam Restriction (Synced Checklist Dropdown) */}
              <div
                className="relative inline-flex items-center gap-1.5 text-[#9CA3AF]"
                ref={bottomGenreDropdownRef}
              >
                <Music2 className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
                <span className="text-[11px] font-medium text-[#D1D5DB]">Allowed Genres:</span>
                <button
                  type="button"
                  onClick={() => setBottomGenreDropdownOpen((v) => !v)}
                  disabled={Boolean(activeJam && !isHost)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#161A23] border border-white/10 px-2.5 py-1 text-xs text-[#F3F4F6] hover:border-[#E08E45]/50 focus:outline-none disabled:opacity-60"
                >
                  <span>{allowedGenresLabel}</span>
                  <ChevronDown className="w-3 h-3 text-[#9CA3AF]" />
                </button>

                {bottomGenreDropdownOpen && (
                  <div className="absolute left-0 bottom-full mb-2 w-60 rounded-xl bg-[#131722] border border-white/15 shadow-2xl shadow-black/70 z-30 overflow-hidden">
                    <div className="px-3 py-2 border-b border-white/[0.08] flex items-center justify-between bg-[#0F1219]">
                      <span className="text-[11px] font-display font-semibold text-[#F3F4F6]">
                        Allowed Genres Checklist
                      </span>
                      {allowedGenres.length > 0 && (
                        <button
                          type="button"
                          onClick={handleSelectAllGenres}
                          className="text-[10px] font-medium text-[#E08E45] hover:underline"
                        >
                          All Genres
                        </button>
                      )}
                    </div>
                    <div className="p-1.5 max-h-56 overflow-y-auto space-y-0.5">
                      <label className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-[#F3F4F6] hover:bg-white/[0.05] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={allowedGenres.length === 0}
                          onChange={handleSelectAllGenres}
                          className="accent-[#E08E45]"
                        />
                        <span>All Genres</span>
                      </label>
                      <div className="my-1 border-t border-white/[0.07]" />
                      {ALLOWED_GENRE_OPTIONS.map((genreName) => {
                        const checked = allowedGenres.some(
                          (g) => g.toLowerCase() === genreName.toLowerCase()
                        );
                        return (
                          <label
                            key={genreName}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-[#D1D5DB] hover:bg-white/[0.05] cursor-pointer"
                          >
                            <span className="inline-flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => handleToggleAllowedGenre(genreName)}
                                className="accent-[#E08E45]"
                              />
                              <span>{genreName}</span>
                            </span>
                            {checked && <Check className="w-3 h-3 text-[#E08E45]" />}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Age Restriction Level */}
              <label className="inline-flex items-center gap-1.5 text-[#9CA3AF]">
                <span className="text-[11px] font-medium text-[#D1D5DB]">Age Level:</span>
                <select
                  value={effectiveAgeRating}
                  onChange={(e) =>
                    handleSetAgeRating(e.target.value as JamRoomDoc['ageRating'])
                  }
                  disabled={Boolean(activeJam && !isHost)}
                  className="rounded-md bg-[#161A23] border border-white/10 px-2 py-1 text-xs text-[#F3F4F6] focus:outline-none focus:border-[#E08E45] disabled:opacity-60"
                >
                  <option value="all">All Ages</option>
                  <option value="13+">13+</option>
                  <option value="18+">18+</option>
                </select>
              </label>

              {/* AI Message Check Strictness (User Restriction Level) */}
              <label className="inline-flex items-center gap-1.5 text-[#9CA3AF]">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="text-[11px] font-medium text-[#D1D5DB]">AI Check:</span>
                <select
                  value={settings.safetyStrictness}
                  onChange={(e) =>
                    onUpdateSocialSettings({
                      safetyStrictness: e.target.value as SocialUserSettings['safetyStrictness'],
                    })
                  }
                  className="rounded-md bg-[#161A23] border border-white/10 px-2 py-1 text-xs text-[#F3F4F6] focus:outline-none focus:border-[#E08E45]"
                >
                  <option value="family">Family (Strict)</option>
                  <option value="standard">Standard</option>
                  <option value="relaxed">Relaxed</option>
                </select>
              </label>

              {/* Per-User Queue Limit */}
              <label className="inline-flex items-center gap-1.5 text-[#9CA3AF]">
                <span className="text-[11px] font-medium text-[#D1D5DB]">User Limit:</span>
                <select
                  value={settings.suggestionLimit}
                  onChange={(e) =>
                    onUpdateSocialSettings({
                      suggestionLimit: e.target.value as SocialUserSettings['suggestionLimit'],
                    })
                  }
                  className="rounded-md bg-[#161A23] border border-white/10 px-2 py-1 text-xs text-[#F3F4F6] focus:outline-none focus:border-[#E08E45]"
                >
                  <option value="1">1 track</option>
                  <option value="2">2 tracks</option>
                  <option value="3">3 tracks</option>
                  <option value="all">Unlimited</option>
                </select>
              </label>

              {/* Videos Only */}
              <label className="inline-flex items-center gap-1.5 text-[11px] text-[#D1D5DB] cursor-pointer">
                <input
                  type="checkbox"
                  checked={effectiveVideosOnly}
                  disabled={Boolean(activeJam && !isHost)}
                  onChange={(e) => handleSetVideosOnly(e.target.checked)}
                  className="accent-[#E08E45]"
                />
                <span>Videos Only</span>
              </label>

              {/* Cooldown */}
              <label className="inline-flex items-center gap-1 text-[11px] text-[#9CA3AF]">
                <Clock className="w-3 h-3" />
                <span>Cooldown:</span>
                <input
                  type="number"
                  min={0}
                  max={600}
                  step={30}
                  disabled={Boolean(activeJam && !isHost)}
                  value={effectiveCooldown}
                  onChange={(e) => handleSetCooldown(Number(e.target.value))}
                  className="w-14 rounded bg-[#161A23] border border-white/10 px-1.5 py-0.5 text-center font-mono text-[11px] text-[#F3F4F6]"
                />
                <span>s</span>
              </label>
            </div>

            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1.5 text-[11px] text-[#E08E45] hover:underline whitespace-nowrap"
              title="Configure Song Title / Message blink rate and safety settings"
            >
              <SlidersHorizontal className="w-3 h-3" />
              <span>
                Blink:{' '}
                {settings.titleMessageBlinkSeconds === 0
                  ? 'Off'
                  : `${settings.titleMessageBlinkSeconds}s`}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* ─── RIGHT 1/4 FULL-HEIGHT RAIL (Same slot as Ad Placement in Library, beside BOTH Krates & Queue) ─── */}
      <aside
        className={`${
          mobilePane === 'people' ? 'flex flex-1 w-full min-h-0' : 'hidden'
        } lg:flex lg:flex-initial lg:w-1/4 shrink-0 lg:min-w-[230px] lg:max-w-[350px] lg:border-l border-white/[0.07] bg-[#0C0E13] flex-col overflow-hidden`}
      >
        {/* TOP HALF: USER PROFILES (Picture, Music Preference, Name, Proxy Area) */}
        <div className="flex-1 min-h-0 flex flex-col border-b border-white/[0.07] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-white/[0.06] bg-[#10131A] flex items-center justify-between gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 text-xs font-display font-semibold text-[#F3F4F6]">
              <Users className="w-3.5 h-3.5 text-[#E08E45]" />
              <span>User Profiles</span>
            </span>
            <span className="text-[10px] font-mono tabular-nums text-emerald-400">
              {railProfiles.filter((p) => isProfileOnline(p)).length} online
            </span>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2.5">
            {railProfiles.map((person) => {
              const isSelf = person.uid === myIdentityUid || (Boolean(user) && person.uid === user?.uid);
              const online = isProfileOnline(person);
              const dot = online ? STATUS_DOT[person.status] || 'bg-emerald-400' : 'bg-zinc-600';
              const handle = normalizeFazeHandle(person.fazeHandle || person.displayName);
              const musicPref =
                person.musicPreference ||
                (person.nowPlayingArtist ? `Listening to ${person.nowPlayingArtist}` : 'Eclectic Mix');
              const proxyArea = person.proxyArea || 'World Proxy';

              return (
                <div
                  key={person.uid}
                  className={`rounded-xl border p-2.5 space-y-2 transition-colors ${
                    isSelf
                      ? 'bg-[#141822] border-[#E08E45]/35'
                      : 'bg-[#111318] border-white/[0.07] hover:border-white/15'
                  }`}
                >
                  {/* Format: Picture | Music Preference | Name | Proxy Area */}
                  <div className="flex items-start gap-2.5">
                    {/* 1. Picture */}
                    <div className="relative shrink-0">
                      {person.photoUrl ? (
                        <img
                          src={person.photoUrl}
                          alt={person.displayName}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-full object-cover border border-white/15"
                        />
                      ) : (
                        <div
                          className="w-10 h-10 rounded-full flex items-center justify-center text-sm font-display font-bold text-[#0B0C0E] border border-white/15"
                          style={{ backgroundColor: person.avatarColor || '#E08E45' }}
                        >
                          {person.displayName.slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <span
                        className={`w-2.5 h-2.5 rounded-full border-2 border-[#111318] absolute -bottom-0.5 -right-0.5 ${dot}`}
                        title={online ? 'Online' : 'Offline'}
                      />
                    </div>

                    {/* 2. Music Preference, 3. Name, 4. Proxy Area */}
                    <div className="min-w-0 flex-1 space-y-0.5">
                      {/* Music Preference */}
                      <div className="inline-flex items-center gap-1 text-[10px] font-medium text-[#E08E45] max-w-full">
                        <Music2 className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate">{musicPref}</span>
                      </div>

                      {/* Name */}
                      <div className="flex items-center justify-between gap-1">
                        <div className="text-xs font-display font-semibold text-[#F3F4F6] truncate">
                          {person.displayName}
                          {isSelf && (
                            <span className="ml-1 text-[10px] font-normal text-[#9CA3AF]">(You)</span>
                          )}
                        </div>
                        {isSelf && (
                          <button
                            type="button"
                            onClick={() => setEditingMyCard((v) => !v)}
                            className="p-0.5 text-[#6B7280] hover:text-[#E08E45] shrink-0"
                            title="Edit your Music Preference & Proxy Area"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                        )}
                      </div>

                      {/* Handle + Proxy Area */}
                      <div className="flex items-center justify-between gap-1.5 text-[10px] text-[#9CA3AF]">
                        <span className="font-mono truncate">@{handle}</span>
                        <button
                          type="button"
                          onClick={() => onOpenProxyRoom(isSelf ? undefined : person)}
                          className="inline-flex items-center gap-0.5 text-[#9CA3AF] hover:text-[#E08E45] truncate shrink-0"
                          title={`Proxy Area: ${proxyArea} — click to open 3D Proxy Room`}
                        >
                          <MapPin className="w-2.5 h-2.5 text-[#E08E45] shrink-0" />
                          <span className="truncate max-w-[90px]">{proxyArea}</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Inline Editor for Self (Music Preference + Proxy Area) */}
                  {isSelf && editingMyCard && (
                    <div className="pt-2 border-t border-white/[0.07] space-y-1.5 text-[11px]">
                      <input
                        type="text"
                        maxLength={80}
                        value={myPrefDraft}
                        onChange={(e) => setMyPrefDraft(e.target.value)}
                        placeholder="Music preference (e.g. Synthwave / Jazz)…"
                        className="w-full rounded bg-[#0B0C0E] border border-white/10 px-2 py-1 text-[11px] text-[#F3F4F6] focus:outline-none focus:border-[#E08E45]"
                      />
                      <input
                        type="text"
                        maxLength={60}
                        value={myAreaDraft}
                        onChange={(e) => setMyAreaDraft(e.target.value)}
                        placeholder="Proxy area (e.g. West Coast, Local Studio)…"
                        className="w-full rounded bg-[#0B0C0E] border border-white/10 px-2 py-1 text-[11px] text-[#F3F4F6] focus:outline-none focus:border-[#E08E45]"
                      />
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingMyCard(false)}
                          className="px-2 py-0.5 text-[#9CA3AF] hover:text-white"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateProfileMeta({
                              musicPreference: myPrefDraft.trim() || 'Eclectic Mix',
                              proxyArea: myAreaDraft.trim() || 'World Proxy',
                            });
                            setEditingMyCard(false);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-[#E08E45] text-[#0B0C0E] font-semibold"
                        >
                          <Check className="w-3 h-3" />
                          <span>Save</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* BOTTOM HALF: SESSION MESSAGES (Pending Song Messages + Live Session Chat, AI Checked) */}
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="px-4 py-2 border-b border-white/[0.06] bg-[#10131A] space-y-1.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-display font-semibold text-[#F3F4F6]">
                <MessageSquare className="w-3.5 h-3.5 text-[#E08E45]" />
                <span>{translateUi(uiLang, 'jams.sessionMessages')}</span>
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-400">
                <Sparkles className="w-2.5 h-2.5" />
                <span>
                  {translatingMessages
                    ? translateUi(uiLang, 'lang.translating')
                    : translateUi(uiLang, 'jams.aiChecked')}
                </span>
              </span>
            </div>

            <fieldset className="flex items-center justify-between gap-2 text-[10px] text-[#9CA3AF]">
              <span className="inline-flex items-center gap-1 truncate">
                <Globe className="w-3 h-3 text-cyan-400 shrink-0" />
                <span className="truncate">{translateUi(uiLang, 'lang.translateMessages')}</span>
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <label className="inline-flex items-center gap-1 cursor-pointer select-none">
                  <input
                    type="radio"
                    name="jam-session-translate-msgs"
                    checked={translateOn}
                    onChange={() => onUpdateSocialSettings({ translateMessagesEnabled: true })}
                    className="accent-cyan-400 w-3 h-3 cursor-pointer"
                  />
                  <span className={translateOn ? 'text-cyan-300 font-semibold' : 'text-[#9CA3AF]'}>
                    {translateUi(uiLang, 'lang.translateOn')}
                  </span>
                </label>
                <label className="inline-flex items-center gap-1 cursor-pointer select-none">
                  <input
                    type="radio"
                    name="jam-session-translate-msgs"
                    checked={!translateOn}
                    onChange={() => onUpdateSocialSettings({ translateMessagesEnabled: false })}
                    className="accent-[#E08E45] w-3 h-3 cursor-pointer"
                  />
                  <span className={!translateOn ? 'text-[#F3F4F6] font-semibold' : 'text-[#9CA3AF]'}>
                    {translateUi(uiLang, 'lang.translateOff')}
                  </span>
                </label>
              </div>
            </fieldset>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2">
            {sessionMessageFeed.length === 0 ? (
              <div className="py-8 text-center text-[11px] text-[#6B7280] leading-relaxed px-2">
                Pending song messages from Krates and live session notes appear here — checked by AI before delivery.
              </div>
            ) : (
              sessionMessageFeed.map((m) => {
                const tr = translateOn ? translatedMessages[m.id] : undefined;
                const displayText = tr?.translatedText || m.text;
                const wasTranslated = Boolean(tr?.changed);
                return (
                  <div
                    key={m.id}
                    className={`rounded-lg border p-2.5 space-y-1 text-xs ${
                      m.greyedOut
                        ? 'opacity-45 bg-[#0A0C10] border-white/[0.04]'
                        : m.kind === 'active'
                          ? 'bg-[#E08E45]/12 border-[#E08E45]/50'
                          : m.kind === 'pending'
                            ? 'bg-[#121621] border-amber-400/25'
                            : 'bg-[#111318] border-white/[0.06]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5 text-[10px]">
                      <span className="font-semibold text-[#F3F4F6] truncate">
                        {m.authorName}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {wasTranslated && (
                          <span className="font-mono px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300">
                            {translateUi(uiLang, 'lang.translatedTag')}
                          </span>
                        )}
                        <span
                          className={`font-mono px-1.5 py-0.5 rounded shrink-0 ${
                            m.kind === 'active'
                              ? 'bg-[#E08E45] text-[#0B0C0E] font-bold'
                              : m.kind === 'pending'
                                ? 'bg-amber-500/15 text-amber-300'
                                : 'bg-emerald-500/12 text-emerald-300'
                          }`}
                        >
                          {m.kind === 'active'
                            ? 'BLINKING'
                            : m.kind === 'pending'
                              ? 'PENDING'
                              : m.safetyVerified
                                ? 'AI OK'
                                : 'CHECK'}
                        </span>
                      </div>
                    </div>
                    {m.trackTitle && (
                      <div className="text-[10px] text-[#9CA3AF] truncate">
                        On track: <span className="text-[#D1D5DB]">{m.trackTitle}</span>
                      </div>
                    )}
                    <p className="text-[11px] text-[#E5E7EB] leading-snug break-words">
                      {displayText}
                    </p>
                    {wasTranslated && (
                      <p className="text-[10px] text-[#6B7280] leading-snug break-words">
                        {translateUi(uiLang, 'lang.showOriginal')}: {m.text}
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Quick AI-Checked Session Message Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSendSessionMessage();
            }}
            className="p-2.5 border-t border-white/[0.07] bg-[#0F1218] flex items-center gap-1.5 shrink-0"
          >
            <input
              type="text"
              maxLength={activeJam?.maxMessageLength ?? 240}
              value={sessionMsgDraft}
              onChange={(e) => setSessionMsgDraft(e.target.value)}
              placeholder={translateUi(uiLang, 'jams.notePlaceholder')}
              className="flex-1 min-w-0 rounded-md bg-[#0B0C0E] border border-white/10 px-2.5 py-1.5 text-xs text-[#F3F4F6] placeholder-[#4B5563] focus:outline-none focus:border-[#E08E45]"
            />
            <button
              type="submit"
              disabled={sendingMsg || !sessionMsgDraft.trim()}
              className="p-1.5 rounded-md bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] disabled:opacity-40 shrink-0"
              title="Send AI-checked session message"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      </aside>
    </div>
  );
}
