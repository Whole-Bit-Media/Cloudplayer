import { isQueueMusicTrack } from '../sources/genres';
import { Track } from '../sources/types';

export type TasteMood = 'chill' | 'groove' | 'kinetic' | 'psychedelic';
export type TasteDiscovery = 'new-releases' | 'favorites' | 'subjective-mix';

export interface MusicalTasteProfile {
  completed: boolean;
  genres: string[];
  mood: TasteMood;
  discovery: TasteDiscovery;
  preferStreamingFirst: boolean;
  updatedAt: string;
}

export const TASTE_GENRE_OPTIONS = [
  'Ambient',
  'Electronic',
  'Hip-Hop',
  'Indie & Alt',
  'Jazz & Soul',
  'Rock',
  'Lo-Fi & Chill',
  'House & Techno',
  'Psychedelic',
  'Podcasts',
] as const;

export const TASTE_MOOD_OPTIONS: Array<{ id: TasteMood; label: string; desc: string }> = [
  { id: 'chill', label: 'Chill & Ambient', desc: 'Warm, relaxed, atmospheric flow' },
  { id: 'groove', label: 'Groove & Focus', desc: 'Steady rhythm, soulful pockets' },
  { id: 'kinetic', label: 'Upbeat & Kinetic', desc: 'High energy, driving percussion' },
  { id: 'psychedelic', label: 'Deep & Experimental', desc: 'Textural, trippy, genre-blending' },
];

export const TASTE_DISCOVERY_OPTIONS: Array<{ id: TasteDiscovery; label: string; desc: string }> = [
  { id: 'new-releases', label: 'New Releases First', desc: 'Spotlight your freshest additions' },
  { id: 'subjective-mix', label: 'Subjective Taste Mix', desc: 'Curated blend tailored to your vibe' },
  { id: 'favorites', label: 'Deep Cuts & Classics', desc: 'Familiar comfort tracks and gems' },
];

const TASTE_STORAGE_KEY = 'cloudplay_v04_taste_profile';

export const DEFAULT_TASTE_PROFILE: MusicalTasteProfile = {
  completed: false,
  genres: ['Electronic', 'Lo-Fi & Chill'],
  mood: 'groove',
  discovery: 'new-releases',
  preferStreamingFirst: true,
  updatedAt: '',
};

export function loadTasteProfile(): MusicalTasteProfile {
  try {
    const raw = localStorage.getItem(TASTE_STORAGE_KEY);
    if (!raw) return DEFAULT_TASTE_PROFILE;
    const parsed = JSON.parse(raw) as Partial<MusicalTasteProfile>;
    return {
      completed: Boolean(parsed.completed),
      genres: Array.isArray(parsed.genres) ? parsed.genres.filter((g): g is string => typeof g === 'string') : DEFAULT_TASTE_PROFILE.genres,
      mood:
        parsed.mood === 'chill' ||
        parsed.mood === 'groove' ||
        parsed.mood === 'kinetic' ||
        parsed.mood === 'psychedelic'
          ? parsed.mood
          : 'groove',
      discovery:
        parsed.discovery === 'new-releases' ||
        parsed.discovery === 'favorites' ||
        parsed.discovery === 'subjective-mix'
          ? parsed.discovery
          : 'new-releases',
      preferStreamingFirst: parsed.preferStreamingFirst !== false,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    };
  } catch {
    return DEFAULT_TASTE_PROFILE;
  }
}

export function saveTasteProfile(profile: MusicalTasteProfile): MusicalTasteProfile {
  const next: MusicalTasteProfile = {
    ...profile,
    updatedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(TASTE_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function isStreamingTrack(t: Track): boolean {
  const sid = (t.sourceId || '').toLowerCase();
  const sname = (t.sourceName || '').toLowerCase();
  if (sid === 'local' || sid.startsWith('local-') || sname.includes('local')) {
    return false;
  }
  return Boolean(
    t.youtubeVideoId ||
      t.youtubePlaylistId ||
      t.isLiveStream ||
      sid.includes('youtube') ||
      sid.includes('spotify') ||
      sid.includes('soundcloud') ||
      sid.includes('jamendo') ||
      sid.includes('radio') ||
      sid.includes('rss') ||
      sid.includes('audius') ||
      sid.includes('stream') ||
      sid.includes('internet-archive') ||
      sid !== 'local'
  );
}

const MOOD_KEYWORDS: Record<TasteMood, string[]> = {
  chill: ['ambient', 'chill', 'lofi', 'lo-fi', 'downtempo', 'sleep', 'piano', 'acoustic', 'calm', 'dub', 'drone'],
  groove: ['funk', 'soul', 'jazz', 'house', 'hip-hop', 'hip hop', 'r&b', 'groove', 'disco', 'trip hop', 'indie'],
  kinetic: ['techno', 'drum', 'bass', 'dnb', 'jungle', 'breakbeat', 'rock', 'punk', 'electronic', 'hardcore', 'dance', 'trance'],
  psychedelic: ['psych', 'experimental', 'acid', 'synth', 'space', 'noise', 'industrial', 'cosmic', 'shoegaze', 'krautrock'],
};

function scoreTrackForTaste(track: Track, profile: MusicalTasteProfile, newestTs: number): {
  score: number;
  matchedGenre: string | null;
  matchedMood: boolean;
  isRecent: boolean;
} {
  const hay = `${track.genre || ''} ${track.title || ''} ${track.artist || ''} ${track.album || ''} ${track.sourceName || ''}`.toLowerCase();
  let score = 10;
  let matchedGenre: string | null = null;
  let matchedMood = false;

  for (const g of profile.genres) {
    const tokens = g
      .toLowerCase()
      .split(/[&/\s]+/)
      .filter((tok) => tok.length >= 3);
    if (tokens.some((tok) => hay.includes(tok))) {
      score += 28;
      if (!matchedGenre) matchedGenre = g;
    }
  }

  const moodTokens = MOOD_KEYWORDS[profile.mood] ?? [];
  for (const kw of moodTokens) {
    if (hay.includes(kw)) {
      score += 14;
      matchedMood = true;
      break;
    }
  }

  const ts = track.addedAt ?? track.fileModifiedAt ?? 0;
  const isRecent = newestTs > 0 && ts > 0 && newestTs - ts < 1000 * 60 * 60 * 24 * 14;
  if (profile.discovery === 'new-releases' && isRecent) {
    score += 22;
  } else if (profile.discovery === 'favorites' && track.durationSec && track.durationSec > 120) {
    score += 8;
  }

  // Slight organic variety so repeat launches feel fresh
  score += Math.random() * 14;

  return { score, matchedGenre, matchedMood, isRecent };
}

export interface ListeningPleasurePick {
  track: Track;
  badge: string;
  headline: string;
  reason: string;
  sourceKind: 'streaming' | 'local';
}

/**
 * Picks a track for the listener's immediate pleasure upon launch or sign-in:
 * prefers connected streaming sources first when enabled, then falls back to local files.
 */
export function pickTrackForListeningPleasure(
  catalog: Track[],
  profile: MusicalTasteProfile,
  excludeTrackIds: Set<string> = new Set()
): ListeningPleasurePick | null {
  const audioOnly = catalog.filter((t) => isQueueMusicTrack(t));
  if (audioOnly.length === 0) return null;
  const unexcluded = audioOnly.filter((t) => !excludeTrackIds.has(t.id));
  const fallbackPool = unexcluded.length > 0 ? unexcluded : audioOnly;

  const streamingPool = fallbackPool.filter((t) => isStreamingTrack(t));
  const localPool = fallbackPool.filter((t) => !isStreamingTrack(t));

  let candidatePool: Track[] = fallbackPool;
  let sourceKind: 'streaming' | 'local' = 'local';

  if (profile.preferStreamingFirst && streamingPool.length > 0) {
    candidatePool = streamingPool;
    sourceKind = 'streaming';
  } else if (localPool.length > 0) {
    candidatePool = localPool;
    sourceKind = 'local';
  } else if (streamingPool.length > 0) {
    candidatePool = streamingPool;
    sourceKind = 'streaming';
  }

  let newestTs = 0;
  for (const t of candidatePool) {
    const ts = t.addedAt ?? t.fileModifiedAt ?? 0;
    if (ts > newestTs) newestTs = ts;
  }

  let bestTrack = candidatePool[0];
  let bestMeta = scoreTrackForTaste(bestTrack, profile, newestTs);

  for (let i = 1; i < candidatePool.length; i++) {
    const candidate = candidatePool[i];
    const meta = scoreTrackForTaste(candidate, profile, newestTs);
    if (meta.score > bestMeta.score) {
      bestTrack = candidate;
      bestMeta = meta;
    }
  }

  const moodObj = TASTE_MOOD_OPTIONS.find((m) => m.id === profile.mood);
  const sourceWord = sourceKind === 'streaming' ? `streaming (${bestTrack.sourceName})` : 'your local library';

  let badge = 'For Your Listening Pleasure';
  let reason = '';

  if (profile.discovery === 'new-releases' && bestMeta.isRecent) {
    badge = 'New Release Pick';
    reason = bestMeta.matchedGenre
      ? `Fresh new release matching your ${bestMeta.matchedGenre} taste from ${sourceWord}.`
      : `Fresh new addition from ${sourceWord}, queued automatically for your listening pleasure.`;
  } else if (bestMeta.matchedGenre && bestMeta.matchedMood) {
    reason = `Matched your ${bestMeta.matchedGenre} + ${moodObj?.label || 'custom'} vibe from ${sourceWord}.`;
  } else if (bestMeta.matchedGenre) {
    reason = `Picked from ${sourceWord} for your love of ${bestMeta.matchedGenre}.`;
  } else if (bestMeta.matchedMood) {
    reason = `Curated from ${sourceWord} to fit your ${moodObj?.label || 'current'} listening mood.`;
  } else {
    reason = `Hand-picked from ${sourceWord} for your listening pleasure so you can dive right in.`;
  }

  return {
    track: bestTrack,
    badge,
    headline: `Playing "${bestTrack.title}" by ${bestTrack.artist}`,
    reason,
    sourceKind,
  };
}

/**
 * Subjectively reorganizes a list of tracks using musical taste profile +
 * smooth genre/artist affinity transitions rather than harsh blind shuffling.
 */
export function subjectiveRandomizeTracks(
  tracks: readonly Track[],
  profile: MusicalTasteProfile,
  anchorTrack?: Track | null
): Track[] {
  const audioOnly = tracks.filter((t) => isQueueMusicTrack(t));
  const targetTracks = audioOnly.length > 0 ? audioOnly : [];
  if (targetTracks.length <= 1) return [...targetTracks];

  let newestTs = 0;
  for (const t of targetTracks) {
    const ts = t.addedAt ?? t.fileModifiedAt ?? 0;
    if (ts > newestTs) newestTs = ts;
  }

  const anchorGenre = (anchorTrack?.genre || '').toLowerCase();
  const anchorArtist = (anchorTrack?.artist || '').toLowerCase();

  // Score each track subjectively with organic stochastic jitter
  const scored = targetTracks.map((track) => {
    const base = scoreTrackForTaste(track, profile, newestTs).score;
    const genreBonus =
      anchorGenre && (track.genre || '').toLowerCase() === anchorGenre ? 16 : 0;
    const jitter = Math.random() * 34;
    return { track, weight: base + genreBonus + jitter };
  });

  scored.sort((a, b) => b.weight - a.weight);

  // De-clump identical artists so subjective flow feels curated
  const ordered: Track[] = [];
  const remaining = scored.map((s) => s.track);
  let lastArtist = anchorArtist;

  while (remaining.length > 0) {
    let pickIdx = 0;
    if (lastArtist && remaining.length > 1) {
      const altIdx = remaining.findIndex(
        (t) => (t.artist || '').toLowerCase() !== lastArtist
      );
      if (altIdx >= 0 && altIdx < 6) {
        pickIdx = altIdx;
      }
    }
    const [chosen] = remaining.splice(pickIdx, 1);
    ordered.push(chosen);
    lastArtist = (chosen.artist || '').toLowerCase();
  }

  return ordered;
}
