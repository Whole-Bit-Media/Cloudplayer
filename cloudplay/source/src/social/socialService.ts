import {
  collection,
  deleteDoc,
  doc,
  DocumentData,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  Query,
  query,
  QuerySnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
  UpdateData,
  updateDoc,
  where,
} from 'firebase/firestore';
import { computeMatchKey } from '../sources/match';
import { Track } from '../sources/types';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  DEFAULT_ROOM_FURNITURE,
  DEFAULT_SOCIAL_SETTINGS,
  encodeFurnitureItem,
  FazeShareDoc,
  FazeShareStreamStatus,
  FazeShareTarget,
  JamMessageDoc,
  JamQueueItemDoc,
  JamRoomDoc,
  normalizeFazeHandle,
  PresenceStatus,
  PublicProfileDoc,
  RehearsalJournalNote,
  RoomFurnitureItem,
  SocialUserSettings,
  VinePlaylistDoc,
  WormEntryDoc,
} from './types';

const SOCIAL_SETTINGS_KEY = 'fazer.socialSettings.v1';
const REHEARSAL_JOURNAL_KEY = 'fazer.rehearsalJournal.v1';
const LOCAL_FURNITURE_KEY = 'fazer.proxyFurniture.v1';
const LOCAL_FAZE_SHARES_KEY = 'fazer.localShares.v1';

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function clampStr(v: string | undefined | null, max: number): string {
  return (v ?? '').trim().slice(0, max);
}

/**
 * Wraps a Firestore `onSnapshot` query with automatic exponential-backoff reconnection
 * and browser `online` / wake recovery so flaky Wi-Fi, sleep/wake, or WebView pauses
 * never permanently kill live presence, jams, queue, or share subscriptions.
 */
function createResilientSnapshot(
  q: Query<DocumentData>,
  onData: (snap: QuerySnapshot<DocumentData>) => void,
  onError?: (err: unknown) => void
): () => void {
  let disposed = false;
  let activeUnsub: (() => void) | null = null;
  let retryTimer: number | null = null;
  let retryDelayMs = 2000;
  let needsReconnect = false;

  const clearRetry = () => {
    if (retryTimer !== null) {
      window.clearTimeout(retryTimer);
      retryTimer = null;
    }
  };

  const attach = () => {
    if (disposed) return;
    clearRetry();
    if (activeUnsub) {
      try {
        activeUnsub();
      } catch {
        // Ignore teardown errors
      }
      activeUnsub = null;
    }
    needsReconnect = false;
    activeUnsub = onSnapshot(
      q,
      (snap) => {
        retryDelayMs = 2000;
        needsReconnect = false;
        onData(snap);
      },
      (err) => {
        if (disposed) return;
        needsReconnect = true;
        onError?.(err);
        // Do not aggressively retry hard permission failures
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code ?? '')
            : '';
        if (code === 'permission-denied') return;
        clearRetry();
        const delay = retryDelayMs;
        retryDelayMs = Math.min(30_000, Math.round(retryDelayMs * 1.8));
        retryTimer = window.setTimeout(() => {
          if (!disposed) attach();
        }, delay);
      }
    );
  };

  const handleOnline = () => {
    if (disposed) return;
    retryDelayMs = 2000;
    if (needsReconnect || !activeUnsub) {
      attach();
    }
  };

  const handleVisibility = () => {
    if (disposed || document.visibilityState !== 'visible') return;
    if (needsReconnect || !activeUnsub) {
      retryDelayMs = 2000;
      attach();
    }
  };

  attach();
  if (typeof window !== 'undefined') {
    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);
  }

  return () => {
    disposed = true;
    clearRetry();
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
    }
    if (activeUnsub) {
      try {
        activeUnsub();
      } catch {
        // Ignore teardown errors
      }
      activeUnsub = null;
    }
  };
}

// ─── Local Persistence for Offline Solo Rehearsal & Loose Branding ───

export function loadLocalSocialSettings(): SocialUserSettings {
  try {
    const raw = localStorage.getItem(SOCIAL_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SOCIAL_SETTINGS };
    return { ...DEFAULT_SOCIAL_SETTINGS, ...(JSON.parse(raw) as Partial<SocialUserSettings>) };
  } catch {
    return { ...DEFAULT_SOCIAL_SETTINGS };
  }
}

export function saveLocalSocialSettings(patch: Partial<SocialUserSettings>): SocialUserSettings {
  const next = { ...loadLocalSocialSettings(), ...patch };
  try {
    localStorage.setItem(SOCIAL_SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function loadRehearsalJournal(): RehearsalJournalNote[] {
  try {
    const raw = localStorage.getItem(REHEARSAL_JOURNAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RehearsalJournalNote[]) : [];
  } catch {
    return [];
  }
}

export function saveRehearsalJournal(notes: RehearsalJournalNote[]): void {
  try {
    localStorage.setItem(REHEARSAL_JOURNAL_KEY, JSON.stringify(notes.slice(0, 200)));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalFurniture(): RoomFurnitureItem[] {
  try {
    const raw = localStorage.getItem(LOCAL_FURNITURE_KEY);
    if (!raw) return DEFAULT_ROOM_FURNITURE;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0
      ? (parsed as RoomFurnitureItem[]).slice(0, 24)
      : DEFAULT_ROOM_FURNITURE;
  } catch {
    return DEFAULT_ROOM_FURNITURE;
  }
}

export function saveLocalFurniture(items: RoomFurnitureItem[]): void {
  try {
    localStorage.setItem(LOCAL_FURNITURE_KEY, JSON.stringify(items.slice(0, 24)));
  } catch {
    // Ignore
  }
}

// ─── Firestore Public Profile & Proxy Room Sync ───

export async function ensurePublicProfile(params: {
  uid: string;
  displayName: string;
  photoUrl?: string | null;
  furniture: RoomFurnitureItem[];
}): Promise<PublicProfileDoc> {
  const path = `publicProfiles/${params.uid}`;
  const ref = doc(db, 'publicProfiles', params.uid);
  try {
    const snap = await getDoc(ref);
    const defaultHandle =
      normalizeFazeHandle(params.displayName || '') || `faze_${params.uid.slice(0, 6).toLowerCase()}`;
    if (snap.exists()) {
      const data = snap.data() as PublicProfileDoc;
      const patch: UpdateData<DocumentData> = {};
      if (!data.fazeHandle) patch.fazeHandle = defaultHandle;
      if (!data.photoUrl && params.photoUrl) patch.photoUrl = clampStr(params.photoUrl, 500);
      if (Object.keys(patch).length > 0) {
        void updateDoc(ref, { ...patch, updatedAt: serverTimestamp() }).catch(() => {});
        return {
          ...data,
          fazeHandle: data.fazeHandle || defaultHandle,
          photoUrl: data.photoUrl || clampStr(params.photoUrl, 500),
        };
      }
      return data;
    }
    const payload = {
      uid: params.uid,
      displayName: clampStr(params.displayName || 'Listener', 60) || 'Listener',
      fazeHandle: defaultHandle,
      status: 'here' as const,
      isPublic: true,
      bio: 'Listening and mixing in the studio.',
      siteUrl: '',
      dayMood: 'Dialed in',
      avatarStyle: 'silhouette' as const,
      avatarColor: '#E08E45',
      photoUrl: clampStr(params.photoUrl, 500),
      musicPreference: 'Eclectic Mix',
      proxyArea: 'World Proxy',
      nowPlayingTitle: '',
      nowPlayingArtist: '',
      nowPlayingArtwork: '',
      nowPlayingMatchKey: '',
      furnitureItems: params.furniture.slice(0, 24).map(encodeFurnitureItem),
      incomingShareLimit: 5,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return {
      ...payload,
      status: 'here',
      avatarStyle: 'silhouette',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updatePublicProfile(
  uid: string,
  patch: Partial<Omit<PublicProfileDoc, 'uid'>>
): Promise<void> {
  const path = `publicProfiles/${uid}`;
  const ref = doc(db, 'publicProfiles', uid);
  try {
    const cleanPatch: UpdateData<DocumentData> = { updatedAt: serverTimestamp() };
    if (patch.displayName !== undefined) cleanPatch.displayName = clampStr(patch.displayName, 60) || 'Listener';
    if (patch.fazeHandle !== undefined) {
      const normalized = normalizeFazeHandle(patch.fazeHandle);
      if (normalized) cleanPatch.fazeHandle = normalized;
    }
    if (patch.status !== undefined) cleanPatch.status = patch.status;
    if (patch.isPublic !== undefined) cleanPatch.isPublic = Boolean(patch.isPublic);
    if (patch.bio !== undefined) cleanPatch.bio = clampStr(patch.bio, 180);
    if (patch.siteUrl !== undefined) cleanPatch.siteUrl = clampStr(patch.siteUrl, 200);
    if (patch.dayMood !== undefined) cleanPatch.dayMood = clampStr(patch.dayMood, 80);
    if (patch.avatarStyle !== undefined) cleanPatch.avatarStyle = patch.avatarStyle;
    if (patch.avatarColor !== undefined) cleanPatch.avatarColor = clampStr(patch.avatarColor, 24) || '#E08E45';
    if (patch.photoUrl !== undefined) cleanPatch.photoUrl = clampStr(patch.photoUrl, 500);
    if (patch.musicPreference !== undefined) cleanPatch.musicPreference = clampStr(patch.musicPreference, 80);
    if (patch.proxyArea !== undefined) cleanPatch.proxyArea = clampStr(patch.proxyArea, 60);
    if (patch.nowPlayingTitle !== undefined) cleanPatch.nowPlayingTitle = clampStr(patch.nowPlayingTitle, 140);
    if (patch.nowPlayingArtist !== undefined) cleanPatch.nowPlayingArtist = clampStr(patch.nowPlayingArtist, 120);
    if (patch.nowPlayingArtwork !== undefined) cleanPatch.nowPlayingArtwork = clampStr(patch.nowPlayingArtwork, 500);
    if (patch.nowPlayingMatchKey !== undefined) cleanPatch.nowPlayingMatchKey = clampStr(patch.nowPlayingMatchKey, 160);
    if (patch.furnitureItems !== undefined) {
      cleanPatch.furnitureItems = patch.furnitureItems.slice(0, 24).map((s) => s.slice(0, 160));
    }
    if (patch.incomingShareLimit !== undefined) {
      const n = Math.floor(Number(patch.incomingShareLimit));
      cleanPatch.incomingShareLimit = Number.isFinite(n) ? Math.max(1, Math.min(50, n)) : 5;
    }
    await updateDoc(ref, cleanPatch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribePublicProfiles(
  onUpdate: (profiles: PublicProfileDoc[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = 'publicProfiles';
  const q = query(collection(db, path), where('isPublic', '==', true), limit(24));
  return createResilientSnapshot(
    q,
    (snap) => {
      const list: PublicProfileDoc[] = snap.docs.map((d) => {
        const data = d.data();
        const ts = data.updatedAt as Timestamp | null | undefined;
        return {
          ...(data as PublicProfileDoc),
          lastSeenMs: ts?.toMillis ? ts.toMillis() : Date.now(),
        };
      });
      onUpdate(list);
    },
    (err) => {
      if (onError) onError(err);
      else handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

/** Refreshes the user's online presence timestamp so peers know they are live and ready to stream. */
export async function heartbeatPresence(
  uid: string,
  status: PresenceStatus = 'here'
): Promise<void> {
  try {
    await updatePublicProfile(uid, { status });
  } catch {
    // Non-blocking heartbeat
  }
}

// ─── Firestore Private User Settings ───

export async function syncUserSettingsToCloud(
  uid: string,
  settings: SocialUserSettings
): Promise<void> {
  const path = `userSettings/${uid}`;
  const ref = doc(db, 'userSettings', uid);
  try {
    const snap = await getDoc(ref);
    const payload = {
      uid,
      brandName: clampStr(settings.brandName, 32) || 'FAZER',
      friendRadius: settings.friendRadius,
      auditionSeconds: Math.min(30, Math.max(5, Math.round(settings.auditionSeconds))),
      suggestionLimit: settings.suggestionLimit,
      workPlayMode: settings.workPlayMode,
      mcAnnouncerEnabled: Boolean(settings.mcAnnouncerEnabled),
      chameleonOpacity: Math.min(1, Math.max(0.25, settings.chameleonOpacity)),
      chameleonClickThrough: Boolean(settings.chameleonClickThrough),
      safetyStrictness: settings.safetyStrictness,
      titleMessageBlinkSeconds: Math.min(15, Math.max(0, Math.round(settings.titleMessageBlinkSeconds ?? 3))),
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ─── Firestore Live & Scheduled Jams ───

export function subscribePublicJams(
  onUpdate: (jams: JamRoomDoc[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = 'jams';
  const q = query(collection(db, path), where('visibility', '==', 'public'), limit(40));
  return createResilientSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => {
          const data = d.data();
          const cTs = data.createdAt as Timestamp | null | undefined;
          const uTs = data.updatedAt as Timestamp | null | undefined;
          const createdAtMs = cTs?.toMillis ? cTs.toMillis() : Date.now();
          const updatedAtMs = uTs?.toMillis ? uTs.toMillis() : createdAtMs;
          return {
            id: d.id,
            ...(data as Omit<JamRoomDoc, 'id'>),
            createdAtMs,
            updatedAtMs,
          };
        })
        .sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0));
      onUpdate(list);
    },
    (err) => {
      if (onError) onError(err);
      else handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function createJamRoom(params: {
  hostUid: string;
  hostName: string;
  title: string;
  visibility: JamRoomDoc['visibility'];
  ageRating: JamRoomDoc['ageRating'];
  videosOnly: boolean;
  mentality: string;
  genre: string;
  flirtLevel: JamRoomDoc['flirtLevel'];
  energyLevel: JamRoomDoc['energyLevel'];
  maxMessageLength: number;
  cooldownSeconds: number;
  scheduleLabel: string;
  promoLabel: string;
  promoUrl: string;
  queueMode?: 'distribute-evenly' | 'mix-best';
  activeTrack?: Track | null;
}): Promise<string> {
  const jamId = makeSafeId('jam');
  const path = `jams/${jamId}`;
  try {
    await setDoc(doc(db, 'jams', jamId), {
      hostUid: params.hostUid,
      hostName: clampStr(params.hostName, 60) || 'Host',
      title: clampStr(params.title, 90) || 'Untitled Jam',
      visibility: params.visibility,
      ageRating: params.ageRating,
      videosOnly: Boolean(params.videosOnly),
      mentality: clampStr(params.mentality, 60),
      genre: clampStr(params.genre, 60),
      flirtLevel: params.flirtLevel,
      energyLevel: params.energyLevel,
      maxMessageLength: Math.min(500, Math.max(60, Math.round(params.maxMessageLength))),
      cooldownSeconds: Math.min(600, Math.max(0, Math.round(params.cooldownSeconds))),
      scheduleLabel: clampStr(params.scheduleLabel, 80) || 'Live Now',
      promoLabel: clampStr(params.promoLabel, 120),
      promoUrl: clampStr(params.promoUrl, 240),
      activeTrackTitle: clampStr(params.activeTrack?.title, 140),
      activeTrackArtist: clampStr(params.activeTrack?.artist, 120),
      activeTrackArtwork: clampStr(params.activeTrack?.artworkUrl, 500),
      activeTrackSource: clampStr(params.activeTrack?.sourceName, 60),
      activeTrackPurchaseUrl: '',
      activeTrackIsNew: false,
      speakerUids: [params.hostUid],
      mixInRequests: [],
      participantTokens: [`${params.hostUid}:${clampStr(params.hostName, 40) || 'Host'}`],
      status: params.scheduleLabel.toLowerCase().includes('live') ? 'live' : 'scheduled',
      queueMode: params.queueMode ?? 'distribute-evenly',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return jamId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateJamSettings(
  jamId: string,
  patch: Partial<
    Pick<
      JamRoomDoc,
      'genre' | 'ageRating' | 'videosOnly' | 'flirtLevel' | 'energyLevel' | 'cooldownSeconds' | 'queueMode'
    >
  >
): Promise<void> {
  const path = `jams/${jamId}`;
  const cleanPatch: UpdateData<DocumentData> = { updatedAt: serverTimestamp() };
  if (patch.genre !== undefined) cleanPatch.genre = clampStr(patch.genre, 60);
  if (patch.ageRating !== undefined) cleanPatch.ageRating = patch.ageRating;
  if (patch.videosOnly !== undefined) cleanPatch.videosOnly = Boolean(patch.videosOnly);
  if (patch.flirtLevel !== undefined) cleanPatch.flirtLevel = patch.flirtLevel;
  if (patch.energyLevel !== undefined) cleanPatch.energyLevel = patch.energyLevel;
  if (patch.cooldownSeconds !== undefined) {
    cleanPatch.cooldownSeconds = Math.min(600, Math.max(0, Math.round(patch.cooldownSeconds)));
  }
  if (patch.queueMode !== undefined) cleanPatch.queueMode = patch.queueMode;
  try {
    await updateDoc(doc(db, 'jams', jamId), cleanPatch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateJamActiveTrack(
  jamId: string,
  track: Track,
  purchaseUrl = '',
  isNew = false
): Promise<void> {
  const path = `jams/${jamId}`;
  try {
    await updateDoc(doc(db, 'jams', jamId), {
      activeTrackTitle: clampStr(track.title, 140),
      activeTrackArtist: clampStr(track.artist, 120),
      activeTrackArtwork: clampStr(track.artworkUrl, 500),
      activeTrackSource: clampStr(track.sourceName, 60),
      activeTrackPurchaseUrl: clampStr(purchaseUrl, 240),
      activeTrackIsNew: Boolean(isNew),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function requestMixIn(
  jam: JamRoomDoc,
  uid: string,
  displayName: string
): Promise<void> {
  const path = `jams/${jam.id}`;
  const token = `${uid}:${clampStr(displayName, 40)}`;
  if (jam.mixInRequests.some((r) => r.startsWith(`${uid}:`))) return;
  const next = [...jam.mixInRequests, token].slice(0, 20);
  try {
    await updateDoc(doc(db, 'jams', jam.id), {
      mixInRequests: next,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function approveSpeakerMixIn(jam: JamRoomDoc, targetUid: string): Promise<void> {
  const path = `jams/${jam.id}`;
  const nextSpeakers = Array.from(new Set([...jam.speakerUids, targetUid])).slice(0, 20);
  const nextRequests = jam.mixInRequests.filter((r) => !r.startsWith(`${targetUid}:`));
  try {
    await updateDoc(doc(db, 'jams', jam.id), {
      speakerUids: nextSpeakers,
      mixInRequests: nextRequests,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function archiveJamToGhostTrain(jamId: string): Promise<void> {
  const path = `jams/${jamId}`;
  try {
    await updateDoc(doc(db, 'jams', jamId), {
      status: 'ghost-train',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/** Records a listener's attendance on a public Jam so it appears in their Sessions history even if they didn't host. */
export async function recordJamParticipant(
  jam: JamRoomDoc,
  uid: string,
  displayName: string
): Promise<void> {
  if (jam.status === 'ghost-train' || jam.visibility !== 'public') return;
  const existing = Array.isArray(jam.participantTokens) ? jam.participantTokens : [];
  if (existing.some((t) => t.startsWith(`${uid}:`))) return;
  const token = `${uid}:${clampStr(displayName, 40) || 'Listener'}`;
  const next = [...existing, token].slice(0, 50);
  try {
    await updateDoc(doc(db, 'jams', jam.id), {
      participantTokens: next,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking attendance log (e.g., if offline or archived)
  }
}

/** One-time read of a Jam session's track list and chat participants for Sessions drill-down. */
export async function fetchJamSessionDetail(
  jamId: string
): Promise<{ queue: JamQueueItemDoc[]; messages: JamMessageDoc[] }> {
  const queueQuery = query(
    collection(db, 'jams', jamId, 'queue'),
    where('jamId', '==', jamId),
    orderBy('createdAt', 'asc'),
    limit(60)
  );
  const msgQuery = query(
    collection(db, 'jams', jamId, 'messages'),
    where('jamId', '==', jamId),
    orderBy('createdAt', 'asc'),
    limit(60)
  );
  const [qSnap, mSnap] = await Promise.all([getDocs(queueQuery), getDocs(msgQuery)]);
  const queue = qSnap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<JamQueueItemDoc, 'id'>),
  }));
  const messages = mSnap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<JamMessageDoc, 'id'>),
  }));
  return { queue, messages };
}

// ─── Jam Queue & Auditions ───

export function subscribeJamQueue(
  jamId: string,
  onUpdate: (items: JamQueueItemDoc[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = `jams/${jamId}/queue`;
  const q = query(
    collection(db, 'jams', jamId, 'queue'),
    where('jamId', '==', jamId),
    orderBy('createdAt', 'asc'),
    limit(40)
  );
  return createResilientSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<JamQueueItemDoc, 'id'>) }));
      onUpdate(items);
    },
    (err) => {
      if (onError) onError(err);
      else handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function addTrackToJamQueue(params: {
  jamId: string;
  requesterUid: string;
  requesterName: string;
  track: Track;
  queueStatus: 'audition' | 'queued';
  purchaseUrl?: string;
  isNewRelease?: boolean;
  safetyStatus?: 'verified' | 'host-review';
  attachedMessage?: string;
}): Promise<string> {
  const itemId = makeSafeId('qi');
  const path = `jams/${params.jamId}/queue/${itemId}`;
  try {
    await setDoc(doc(db, 'jams', params.jamId, 'queue', itemId), {
      jamId: params.jamId,
      requesterUid: params.requesterUid,
      requesterName: clampStr(params.requesterName, 60) || 'Listener',
      title: clampStr(params.track.title, 140) || 'Untitled',
      artist: clampStr(params.track.artist, 120) || 'Unknown Artist',
      album: clampStr(params.track.album, 120),
      sourceName: clampStr(params.track.sourceName, 60) || 'Library',
      artworkUrl: clampStr(params.track.artworkUrl, 500),
      previewUrl: clampStr(params.track.previewUrl, 500),
      youtubeVideoId: clampStr(params.track.youtubeVideoId, 32),
      matchKey: clampStr(
        params.track.matchKey || computeMatchKey(params.track.title, params.track.artist).key,
        160
      ),
      purchaseUrl: clampStr(params.purchaseUrl, 240),
      isNewRelease: Boolean(params.isNewRelease),
      queueStatus: params.queueStatus,
      upvotes: 1,
      voterUids: [params.requesterUid],
      safetyStatus: params.safetyStatus ?? 'verified',
      attachedMessage: clampStr(params.attachedMessage, 240),
      genre: clampStr(params.track.genre, 60),
      greyedOut: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return itemId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function upvoteJamQueueItem(
  jamId: string,
  item: JamQueueItemDoc,
  uid: string
): Promise<boolean> {
  if (item.voterUids.includes(uid)) return false;
  const path = `jams/${jamId}/queue/${item.id}`;
  try {
    await updateDoc(doc(db, 'jams', jamId, 'queue', item.id), {
      upvotes: item.upvotes + 1,
      voterUids: [...item.voterUids, uid].slice(0, 50),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function promoteJamQueueItem(
  jamId: string,
  itemId: string,
  status: JamQueueItemDoc['queueStatus']
): Promise<void> {
  const path = `jams/${jamId}/queue/${itemId}`;
  try {
    await updateDoc(doc(db, 'jams', jamId, 'queue', itemId), {
      queueStatus: status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleJamQueueItemGreyedOut(
  jamId: string,
  itemId: string,
  greyedOut: boolean
): Promise<void> {
  const path = `jams/${jamId}/queue/${itemId}`;
  try {
    await updateDoc(doc(db, 'jams', jamId, 'queue', itemId), {
      greyedOut: Boolean(greyedOut),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeJamQueueItem(jamId: string, itemId: string): Promise<void> {
  const path = `jams/${jamId}/queue/${itemId}`;
  try {
    await deleteDoc(doc(db, 'jams', jamId, 'queue', itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ─── Song-Attached Messages & Nested Sub Talks ───

export function subscribeJamMessages(
  jamId: string,
  onUpdate: (messages: JamMessageDoc[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = `jams/${jamId}/messages`;
  const q = query(
    collection(db, 'jams', jamId, 'messages'),
    where('jamId', '==', jamId),
    orderBy('createdAt', 'desc'),
    limit(60)
  );
  return createResilientSnapshot(
    q,
    (snap) => {
      const list: JamMessageDoc[] = snap.docs
        .map((d) => {
          const data = d.data();
          const ts = data.createdAt as Timestamp | null | undefined;
          return {
            id: d.id,
            jamId: String(data.jamId ?? jamId),
            queueItemId: String(data.queueItemId ?? 'room'),
            parentMessageId: String(data.parentMessageId ?? ''),
            authorUid: String(data.authorUid ?? ''),
            authorName: String(data.authorName ?? 'Listener'),
            authorStatus: (data.authorStatus as JamMessageDoc['authorStatus']) || 'here',
            text: String(data.text ?? ''),
            reasonTag: String(data.reasonTag ?? ''),
            safetyVerified: Boolean(data.safetyVerified),
            createdAtMs: ts?.toMillis ? ts.toMillis() : Date.now(),
          };
        })
        .reverse();
      onUpdate(list);
    },
    (err) => {
      if (onError) onError(err);
      else handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function postJamMessage(params: {
  jamId: string;
  queueItemId: string;
  parentMessageId?: string;
  authorUid: string;
  authorName: string;
  authorStatus: JamMessageDoc['authorStatus'];
  text: string;
  reasonTag?: string;
  safetyVerified: boolean;
}): Promise<string> {
  const msgId = makeSafeId('msg');
  const path = `jams/${params.jamId}/messages/${msgId}`;
  try {
    await setDoc(doc(db, 'jams', params.jamId, 'messages', msgId), {
      jamId: params.jamId,
      queueItemId: clampStr(params.queueItemId || 'room', 128) || 'room',
      parentMessageId: clampStr(params.parentMessageId, 128),
      authorUid: params.authorUid,
      authorName: clampStr(params.authorName, 60) || 'Listener',
      authorStatus: params.authorStatus,
      text: clampStr(params.text, 500),
      reasonTag: clampStr(params.reasonTag, 32),
      safetyVerified: Boolean(params.safetyVerified),
      createdAt: serverTimestamp(),
    });
    return msgId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteJamMessage(jamId: string, msgId: string): Promise<void> {
  const path = `jams/${jamId}/messages/${msgId}`;
  try {
    await deleteDoc(doc(db, 'jams', jamId, 'messages', msgId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ─── Community Worms Pool -> Virus Stations ───

export function subscribeWormsPool(
  onUpdate: (worms: WormEntryDoc[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = 'worms';
  const q = query(
    collection(db, path),
    where('stage', 'in', ['worm', 'virus-station']),
    limit(40)
  );
  return createResilientSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<WormEntryDoc, 'id'>) }))
        .sort((a, b) => b.upvotes - a.upvotes);
      onUpdate(list);
    },
    (err) => {
      if (onError) onError(err);
      else handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function submitWormTrack(params: {
  submitterUid: string;
  submitterName: string;
  track: Track;
}): Promise<string> {
  const wormId = makeSafeId('worm');
  const path = `worms/${wormId}`;
  try {
    await setDoc(doc(db, 'worms', wormId), {
      submitterUid: params.submitterUid,
      submitterName: clampStr(params.submitterName, 60) || 'Listener',
      title: clampStr(params.track.title, 140) || 'Untitled',
      artist: clampStr(params.track.artist, 120) || 'Unknown Artist',
      album: clampStr(params.track.album, 120),
      genre: clampStr(params.track.genre || 'Eclectic', 60),
      sourceName: clampStr(params.track.sourceName, 60) || 'Library',
      artworkUrl: clampStr(params.track.artworkUrl, 500),
      matchKey: clampStr(
        params.track.matchKey || computeMatchKey(params.track.title, params.track.artist).key,
        160
      ),
      upvotes: 1,
      voterUids: [params.submitterUid],
      stage: 'worm',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return wormId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function upvoteWormTrack(worm: WormEntryDoc, uid: string): Promise<boolean> {
  if (worm.voterUids.includes(uid)) return false;
  const path = `worms/${worm.id}`;
  const nextVotes = worm.upvotes + 1;
  const nextStage: WormEntryDoc['stage'] = nextVotes >= 100 ? 'virus-station' : worm.stage;
  try {
    await updateDoc(doc(db, 'worms', worm.id), {
      upvotes: nextVotes,
      voterUids: [...worm.voterUids, uid].slice(0, 120),
      stage: nextStage,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ─── Direct FAZE User Shares (Send anything drilled into or played to @fazeHandle) ───

export function loadLocalFazeShares(): FazeShareDoc[] {
  try {
    const raw = localStorage.getItem(LOCAL_FAZE_SHARES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as FazeShareDoc[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalFazeShare(entry: FazeShareDoc): FazeShareDoc[] {
  const existing = loadLocalFazeShares().filter((s) => s.id !== entry.id);
  const next = [entry, ...existing].slice(0, 100);
  try {
    localStorage.setItem(LOCAL_FAZE_SHARES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export async function sendFazeShare(params: {
  senderUid: string;
  senderName: string;
  senderHandle: string;
  recipientHandle: string;
  recipientUid?: string;
  target: FazeShareTarget;
  note?: string;
}): Promise<FazeShareDoc> {
  const cleanRecipient = normalizeFazeHandle(params.recipientHandle);
  if (!cleanRecipient) {
    throw new Error('Enter a valid FAZE username (letters, numbers, _, ., -)');
  }
  const shareId = makeSafeId('fz');
  const path = `fazeShares/${shareId}`;
  const safeArt =
    params.target.artworkUrl && !params.target.artworkUrl.startsWith('blob:')
      ? clampStr(params.target.artworkUrl, 500)
      : '';
  const payload = {
    senderUid: params.senderUid,
    senderName: clampStr(params.senderName, 60) || 'Listener',
    senderHandle: normalizeFazeHandle(params.senderHandle || params.senderName) || 'listener',
    recipientHandle: cleanRecipient,
    recipientUid: clampStr(params.recipientUid, 128),
    itemType: params.target.itemType,
    title: clampStr(params.target.title, 160) || 'Shared Item',
    artist: clampStr(params.target.artist, 120),
    album: clampStr(params.target.album, 120),
    sourceName: clampStr(params.target.sourceName, 60),
    sourceUrl: clampStr(params.target.sourceUrl, 500),
    artworkUrl: safeArt,
    youtubeVideoId: clampStr(params.target.youtubeVideoId, 32),
    youtubePlaylistId: clampStr(params.target.youtubePlaylistId, 64),
    matchKey: clampStr(
      params.target.matchKey ||
        (params.target.artist ? computeMatchKey(params.target.title, params.target.artist).key : ''),
      160
    ),
    note: clampStr(params.note, 240),
    requiresLiveStream: Boolean(params.target.requiresLiveStream),
    localTrackId: clampStr(params.target.localTrackId, 240),
    streamStatus: 'queued' as FazeShareStreamStatus,
    acknowledged: false,
    webrtcOffer: '',
    webrtcAnswer: '',
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'fazeShares', shareId), payload);
    const localCopy: FazeShareDoc = {
      id: shareId,
      ...payload,
      createdAtMs: Date.now(),
    };
    saveLocalFazeShare(localCopy);
    return localCopy;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateFazeShare(
  shareId: string,
  patch: Partial<
    Pick<
      FazeShareDoc,
      'acknowledged' | 'streamStatus' | 'webrtcOffer' | 'webrtcAnswer' | 'recipientUid'
    >
  >
): Promise<void> {
  const path = `fazeShares/${shareId}`;
  const cleanPatch: UpdateData<DocumentData> = {};
  if (patch.acknowledged !== undefined) cleanPatch.acknowledged = Boolean(patch.acknowledged);
  if (patch.streamStatus !== undefined) cleanPatch.streamStatus = patch.streamStatus;
  if (patch.webrtcOffer !== undefined) cleanPatch.webrtcOffer = patch.webrtcOffer.slice(0, 20000);
  if (patch.webrtcAnswer !== undefined) cleanPatch.webrtcAnswer = patch.webrtcAnswer.slice(0, 20000);
  if (patch.recipientUid !== undefined) cleanPatch.recipientUid = clampStr(patch.recipientUid, 128);
  if (Object.keys(cleanPatch).length === 0) return;
  try {
    await updateDoc(doc(db, 'fazeShares', shareId), cleanPatch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeFazeShares(
  uid: string,
  myHandle: string,
  onUpdate: (shares: { inbox: FazeShareDoc[]; sent: FazeShareDoc[] }) => void,
  onError?: (err: unknown) => void
): () => void {
  let inboxByUid: FazeShareDoc[] = [];
  let inboxByHandle: FazeShareDoc[] = [];
  let sentDocs: FazeShareDoc[] = [];

  const toDoc = (id: string, data: DocumentData): FazeShareDoc => {
    const ts = data.createdAt as Timestamp | null | undefined;
    const rawStatus = String(data.streamStatus ?? 'queued');
    const streamStatus: FazeShareStreamStatus =
      rawStatus === 'requested' ||
      rawStatus === 'offering' ||
      rawStatus === 'streaming' ||
      rawStatus === 'completed'
        ? rawStatus
        : 'queued';
    return {
      id,
      senderUid: String(data.senderUid ?? ''),
      senderName: String(data.senderName ?? 'Listener'),
      senderHandle: String(data.senderHandle ?? ''),
      recipientHandle: String(data.recipientHandle ?? ''),
      recipientUid: String(data.recipientUid ?? ''),
      itemType: (data.itemType as FazeShareDoc['itemType']) || 'track',
      title: String(data.title ?? ''),
      artist: String(data.artist ?? ''),
      album: String(data.album ?? ''),
      sourceName: String(data.sourceName ?? ''),
      sourceUrl: String(data.sourceUrl ?? ''),
      artworkUrl: String(data.artworkUrl ?? ''),
      youtubeVideoId: String(data.youtubeVideoId ?? ''),
      youtubePlaylistId: String(data.youtubePlaylistId ?? ''),
      matchKey: String(data.matchKey ?? ''),
      note: String(data.note ?? ''),
      requiresLiveStream: Boolean(data.requiresLiveStream),
      localTrackId: String(data.localTrackId ?? ''),
      streamStatus,
      acknowledged: Boolean(data.acknowledged),
      webrtcOffer: String(data.webrtcOffer ?? ''),
      webrtcAnswer: String(data.webrtcAnswer ?? ''),
      createdAtMs: ts?.toMillis ? ts.toMillis() : Date.now(),
    };
  };

  const emitMerged = () => {
    const seen = new Map<string, FazeShareDoc>();
    for (const item of [...inboxByUid, ...inboxByHandle]) {
      seen.set(item.id, item);
    }
    const inbox = Array.from(seen.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
    const sent = [...sentDocs].sort((a, b) => b.createdAtMs - a.createdAtMs);
    onUpdate({ inbox, sent });
  };

  const qUid = query(collection(db, 'fazeShares'), where('recipientUid', '==', uid), limit(30));
  const qSent = query(collection(db, 'fazeShares'), where('senderUid', '==', uid), limit(30));

  const unsubs: Array<() => void> = [];
  unsubs.push(
    createResilientSnapshot(
      qUid,
      (snap) => {
        inboxByUid = snap.docs.map((d) => toDoc(d.id, d.data()));
        emitMerged();
      },
      (err) => onError?.(err)
    )
  );
  unsubs.push(
    createResilientSnapshot(
      qSent,
      (snap) => {
        sentDocs = snap.docs.map((d) => toDoc(d.id, d.data()));
        emitMerged();
      },
      (err) => onError?.(err)
    )
  );

  const normHandle = normalizeFazeHandle(myHandle);
  if (normHandle) {
    const qHandle = query(
      collection(db, 'fazeShares'),
      where('recipientHandle', '==', normHandle),
      limit(30)
    );
    unsubs.push(
      createResilientSnapshot(
        qHandle,
        (snap) => {
          inboxByHandle = snap.docs.map((d) => toDoc(d.id, d.data()));
          emitMerged();
        },
        (err) => onError?.(err)
      )
    );
  }

  return () => {
    for (const u of unsubs) u();
  };
}

export async function deleteFazeShare(shareId: string): Promise<void> {
  const path = `fazeShares/${shareId}`;
  try {
    await deleteDoc(doc(db, 'fazeShares', shareId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ─── Proxy Vine Public Playlists ───

function makeVinePlaylistDocId(ownerUid: string, playlistId: string): string {
  const cleanUid = ownerUid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  const cleanPl = playlistId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  return `vine_${cleanUid}_${cleanPl}`;
}

export async function publishVinePlaylist(params: {
  ownerUid: string;
  ownerName: string;
  ownerHandle: string;
  playlistId: string;
  name: string;
  tracks: Track[];
  vibeComment?: string;
  genreTags?: string[];
}): Promise<void> {
  const docId = makeVinePlaylistDocId(params.ownerUid, params.playlistId);
  const path = `vinePlaylists/${docId}`;
  const ref = doc(db, 'vinePlaylists', docId);
  try {
    const existingSnap = await getDoc(ref);
    const sampleTracks = params.tracks
      .slice(0, 10)
      .map((t) => clampStr(`${t.title} — ${t.artist}`, 140))
      .filter(Boolean);
    const genreTags = (params.genreTags ?? [])
      .slice(0, 5)
      .map((g) => clampStr(g, 40))
      .filter(Boolean);

    const payload = {
      playlistId: clampStr(params.playlistId, 64),
      ownerUid: params.ownerUid,
      ownerName: clampStr(params.ownerName || 'Listener', 60) || 'Listener',
      ownerHandle: normalizeFazeHandle(params.ownerHandle || params.ownerName) || 'listener',
      name: clampStr(params.name || 'Public Mix', 80) || 'Public Mix',
      trackCount: Math.max(0, Math.min(5000, params.tracks.length)),
      vibeComment: clampStr(params.vibeComment, 220),
      genreTags,
      sampleTracks,
      updatedAt: serverTimestamp(),
    };

    if (existingSnap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function unpublishVinePlaylist(ownerUid: string, playlistId: string): Promise<void> {
  const docId = makeVinePlaylistDocId(ownerUid, playlistId);
  const path = `vinePlaylists/${docId}`;
  try {
    await deleteDoc(doc(db, 'vinePlaylists', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeVinePlaylists(
  onUpdate: (lists: VinePlaylistDoc[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = 'vinePlaylists';
  const q = query(collection(db, path), limit(40));
  return createResilientSnapshot(
    q,
    (snap) => {
      const lists: VinePlaylistDoc[] = snap.docs
        .map((d) => {
          const data = d.data();
          const ts = data.updatedAt as Timestamp | null | undefined;
          return {
            id: d.id,
            playlistId: String(data.playlistId ?? d.id),
            ownerUid: String(data.ownerUid ?? ''),
            ownerName: String(data.ownerName ?? 'Listener'),
            ownerHandle: String(data.ownerHandle ?? ''),
            name: String(data.name ?? 'Public Mix'),
            trackCount: Number(data.trackCount ?? 0),
            vibeComment: String(data.vibeComment ?? ''),
            genreTags: Array.isArray(data.genreTags) ? data.genreTags.map(String) : [],
            sampleTracks: Array.isArray(data.sampleTracks) ? data.sampleTracks.map(String) : [],
            updatedAtMs: ts?.toMillis ? ts.toMillis() : Date.now(),
          };
        })
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onUpdate(lists);
    },
    (err) => {
      if (onError) onError(err);
      else handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}
