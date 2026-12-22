import type { UiLanguageCode } from '../i18n/translations';

export type PresenceStatus = 'here' | 'busy' | 'gone' | 'bot';
export type AvatarStyle = 'silhouette' | 'monolith' | 'prisma' | 'classic';
export type LooseBrandName =
  | 'FAZER'
  | 'Parti'
  | 'Playa'
  | 'KAI'
  | 'Mello'
  | 'Particle'
  | 'CloudPlay';

export const BRAND_OPTIONS: LooseBrandName[] = [
  'FAZER',
  'Parti',
  'Playa',
  'KAI',
  'Mello',
  'Particle',
  'CloudPlay',
];

export type FurnitureKind =
  | 'sofa'
  | 'monitors'
  | 'lamp'
  | 'vinyl-rack'
  | 'synth-desk'
  | 'rug'
  | 'plant'
  | 'wall-art';

export interface RoomFurnitureItem {
  id: string;
  kind: FurnitureKind;
  x: number;
  z: number;
  rot: number;
  color: string;
}

export interface PublicProfileDoc {
  uid: string;
  displayName: string;
  fazeHandle?: string;
  status: PresenceStatus;
  isPublic: boolean;
  bio: string;
  siteUrl: string;
  dayMood: string;
  avatarStyle: AvatarStyle;
  avatarColor: string;
  nowPlayingTitle: string;
  nowPlayingArtist: string;
  nowPlayingArtwork: string;
  nowPlayingMatchKey: string;
  furnitureItems: string[]; // encoded "kind:x:z:rot:color"
  /** Optional profile photo URL (e.g., Google photoURL or custom avatar image). */
  photoUrl?: string;
  /** User's music taste / genre preference shown on profile cards. */
  musicPreference?: string;
  /** User's proxy area / zone label (e.g. Local Studio, Regional, World Proxy). */
  proxyArea?: string;
  /** Max items another FAZE user can send in a single batch (default 5, user-configurable 1-50). */
  incomingShareLimit?: number;
  lastSeenMs?: number;
}

export const DEFAULT_INCOMING_SHARE_LIMIT = 5;

export function getProfileShareLimit(profile: PublicProfileDoc | null | undefined): number {
  const raw = profile?.incomingShareLimit;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(1, Math.min(50, Math.floor(raw)));
  }
  return DEFAULT_INCOMING_SHARE_LIMIT;
}

/** A FAZE user is treated as online & stream-ready when their status is not 'gone' and heartbeat is within 3 minutes. */
export const ONLINE_PRESENCE_WINDOW_MS = 180_000;

export function isProfileOnline(
  profile: PublicProfileDoc | null | undefined,
  nowMs = Date.now()
): boolean {
  if (!profile) return false;
  if (profile.status === 'gone') return false;
  if (typeof profile.lastSeenMs !== 'number' || profile.lastSeenMs <= 0) {
    return profile.status === 'here' || profile.status === 'busy';
  }
  return nowMs - profile.lastSeenMs <= ONLINE_PRESENCE_WINDOW_MS;
}

export type FazeShareItemType = 'track' | 'video' | 'image' | 'album' | 'artist' | 'playlist';

export type FazeShareStreamStatus =
  | 'queued'
  | 'requested'
  | 'offering'
  | 'streaming'
  | 'completed';

export interface FazeShareTarget {
  itemType: FazeShareItemType;
  title: string;
  artist?: string;
  album?: string;
  sourceName?: string;
  sourceUrl?: string;
  artworkUrl?: string;
  youtubeVideoId?: string;
  youtubePlaylistId?: string;
  matchKey?: string;
  /** True when the item lives only on the sender's device and requires both users online to stream live. */
  requiresLiveStream?: boolean;
  /** Sender's local catalog track ID so their app can stream the raw file on demand. */
  localTrackId?: string;
}

export interface FazeShareDoc {
  id: string;
  senderUid: string;
  senderName: string;
  senderHandle: string;
  recipientHandle: string;
  recipientUid: string;
  itemType: FazeShareItemType;
  title: string;
  artist: string;
  album: string;
  sourceName: string;
  sourceUrl: string;
  artworkUrl: string;
  youtubeVideoId: string;
  youtubePlaylistId: string;
  matchKey: string;
  note: string;
  requiresLiveStream: boolean;
  localTrackId: string;
  streamStatus: FazeShareStreamStatus;
  acknowledged: boolean;
  webrtcOffer: string;
  webrtcAnswer: string;
  createdAtMs: number;
}

export function normalizeFazeHandle(raw: string): string {
  return raw
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 32);
}

export type ChameleonLayer = 'top' | 'bottom' | 'normal';

export type StudioThemeId =
  | 'studio-obsidian'
  | 'film-noir'
  | 'bioluminescent'
  | 'blueprint'
  | 'topographic'
  | 'cosmic-chart'
  | 'holographic-graphite'
  | 'thermal-dusk';

export interface SocialUserSettings {
  brandName: LooseBrandName;
  themeId: StudioThemeId;
  friendRadius: 'local' | 'regional' | 'world';
  auditionSeconds: number;
  suggestionLimit: '1' | '2' | '3' | 'all';
  workPlayMode: 'play' | 'work';
  mcAnnouncerEnabled: boolean;
  chameleonOpacity: number;
  chameleonEnabled: boolean;
  chameleonLayer: ChameleonLayer;
  chameleonClickThrough: boolean;
  chameleonCompact: boolean;
  safetyStrictness: 'family' | 'standard' | 'relaxed';
  fontScale: 'compact' | 'standard' | 'large';
  /** Interval in seconds to blink between playing song title and its attached Jam message (0 = Off). */
  titleMessageBlinkSeconds: number;
  /** Selected front-page interface & translation language. */
  uiLanguage: UiLanguageCode;
  /** When ON, other users' messages are automatically translated into uiLanguage. */
  translateMessagesEnabled: boolean;
}

export const DEFAULT_SOCIAL_SETTINGS: SocialUserSettings = {
  brandName: 'FAZER',
  themeId: 'studio-obsidian',
  friendRadius: 'world',
  auditionSeconds: 12,
  suggestionLimit: '3',
  workPlayMode: 'play',
  mcAnnouncerEnabled: true,
  chameleonOpacity: 0.72,
  chameleonEnabled: false,
  chameleonLayer: 'bottom',
  chameleonClickThrough: true,
  chameleonCompact: false,
  safetyStrictness: 'standard',
  fontScale: 'standard',
  titleMessageBlinkSeconds: 3,
  uiLanguage: 'en',
  translateMessagesEnabled: false,
};

export interface JamRoomDoc {
  id: string;
  hostUid: string;
  hostName: string;
  title: string;
  visibility: 'public' | 'friends' | 'family';
  ageRating: 'all' | '13+' | '18+';
  videosOnly: boolean;
  mentality: string;
  genre: string;
  flirtLevel: 'off' | 'light' | 'open';
  energyLevel: 'chill' | 'groove' | 'peak';
  maxMessageLength: number;
  cooldownSeconds: number;
  scheduleLabel: string;
  promoLabel: string;
  promoUrl: string;
  activeTrackTitle: string;
  activeTrackArtist: string;
  activeTrackArtwork: string;
  activeTrackSource: string;
  activeTrackPurchaseUrl: string;
  activeTrackIsNew: boolean;
  speakerUids: string[];
  mixInRequests: string[]; // "uid:displayName"
  /** Bounded list of "uid:displayName" tokens recording users who joined this Jam (even if they didn't host). */
  participantTokens?: string[];
  status: 'live' | 'scheduled' | 'ghost-train';
  /** Queue ordering strategy: round-robin per requester or genre-matched best mix. */
  queueMode?: 'distribute-evenly' | 'mix-best';
  /** Millisecond timestamp of when the Jam was created (for grouping Sessions by date). */
  createdAtMs?: number;
  /** Millisecond timestamp of the last Jam update. */
  updatedAtMs?: number;
}

export interface JamSessionParticipant {
  uid: string;
  displayName: string;
  role: 'host' | 'speaker' | 'participant';
}

export interface JamSessionTrackEntry {
  id: string;
  title: string;
  artist: string;
  album: string;
  sourceName: string;
  artworkUrl?: string;
  previewUrl?: string;
  youtubeVideoId?: string;
  matchKey?: string;
  requesterUid: string;
  requesterName: string;
  attachedMessage?: string;
  genre?: string;
  addedAtMs?: number;
}

export interface LocalJamSessionRecord {
  id: string;
  kind: 'cloud' | 'local';
  jamId?: string;
  title: string;
  dateKey: string; // YYYY-MM-DD (local date)
  startedAtMs: number;
  updatedAtMs: number;
  genre: string;
  hostUid: string;
  hostName: string;
  isInitiator: boolean;
  participants: JamSessionParticipant[];
  tracks: JamSessionTrackEntry[];
}

export type JamQueueMode = 'distribute-evenly' | 'mix-best';

export interface JamQueueItemDoc {
  id: string;
  jamId: string;
  requesterUid: string;
  requesterName: string;
  title: string;
  artist: string;
  album: string;
  sourceName: string;
  artworkUrl: string;
  previewUrl: string;
  youtubeVideoId: string;
  matchKey: string;
  purchaseUrl: string;
  isNewRelease: boolean;
  queueStatus: 'audition' | 'queued' | 'playing' | 'played';
  upvotes: number;
  voterUids: string[];
  safetyStatus: 'verified' | 'host-review';
  /** Optional message left when adding the track from Krates, displayed blinking with the song title when playing. */
  attachedMessage?: string;
  /** Track genre used by Mix mode to match the Jam's genre restriction. */
  genre?: string;
  /** When true, the requester has greyed out (muted/skipped) their track without removing it. */
  greyedOut?: boolean;
}

export interface JamMessageDoc {
  id: string;
  jamId: string;
  queueItemId: string;
  parentMessageId: string;
  authorUid: string;
  authorName: string;
  authorStatus: PresenceStatus;
  text: string;
  reasonTag: string;
  safetyVerified: boolean;
  createdAtMs: number;
}

export interface WormEntryDoc {
  id: string;
  submitterUid: string;
  submitterName: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  sourceName: string;
  artworkUrl: string;
  matchKey: string;
  upvotes: number;
  voterUids: string[];
  stage: 'worm' | 'virus-station';
}

export interface RehearsalJournalNote {
  id: string;
  trackId: string;
  trackTitle: string;
  trackArtist: string;
  timestampSec: number;
  text: string;
  starred: boolean;
  createdAt: string;
}

export interface VinePlaylistDoc {
  id: string;
  playlistId: string;
  ownerUid: string;
  ownerName: string;
  ownerHandle: string;
  name: string;
  trackCount: number;
  vibeComment: string;
  genreTags: string[];
  /** Compact "Title — Artist" preview lines (up to 10) */
  sampleTracks: string[];
  updatedAtMs: number;
}

export function encodeFurnitureItem(item: RoomFurnitureItem): string {
  return `${item.kind}:${item.x.toFixed(2)}:${item.z.toFixed(2)}:${item.rot.toFixed(2)}:${item.color}`;
}

export function decodeFurnitureItems(raw: string[]): RoomFurnitureItem[] {
  const out: RoomFurnitureItem[] = [];
  raw.forEach((entry, idx) => {
    const parts = entry.split(':');
    if (parts.length < 5) return;
    const kind = parts[0] as FurnitureKind;
    const x = Number(parts[1]);
    const z = Number(parts[2]);
    const rot = Number(parts[3]);
    const color = parts.slice(4).join(':') || '#E08E45';
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    out.push({ id: `f-${idx}-${kind}`, kind, x, z, rot: Number.isFinite(rot) ? rot : 0, color });
  });
  return out;
}

export const DEFAULT_ROOM_FURNITURE: RoomFurnitureItem[] = [
  { id: 'f-0', kind: 'rug', x: 0, z: 0.2, rot: 0, color: '#272B36' },
  { id: 'f-1', kind: 'sofa', x: 0, z: 1.8, rot: 0, color: '#3B3F4C' },
  { id: 'f-2', kind: 'synth-desk', x: -2.1, z: -0.6, rot: 0.35, color: '#E08E45' },
  { id: 'f-3', kind: 'monitors', x: -2.3, z: -1.7, rot: 0.25, color: '#22D3EE' },
  { id: 'f-4', kind: 'vinyl-rack', x: 2.2, z: -0.8, rot: -0.35, color: '#C084FC' },
  { id: 'f-5', kind: 'lamp', x: 2.1, z: 1.5, rot: 0, color: '#F59E0B' },
];
