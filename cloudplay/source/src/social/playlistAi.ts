import { isQueueMusicTrack, isTrackVideo } from '../sources/genres';
import { Track } from '../sources/types';

export interface SimilarTracksResult {
  tracks: Track[];
  vibeReason: string;
}

export interface PlaylistVibeNote {
  personality: string;
  comment: string;
  genreTags: string[];
  trackCount: number;
  updatedAt: string;
}

export const TRACK_DRAG_MIME = 'application/x-fazer-track';

export interface DraggedTrackPayload {
  trackId: string;
  trackIds?: string[];
  source: 'library' | 'queue' | 'playlist' | 'now-playing';
}

export interface ActiveDraggedTracks {
  track: Track;
  tracks: Track[];
  source: DraggedTrackPayload['source'];
}

let activeDraggedTrack: ActiveDraggedTracks | null = null;
const dragListeners = new Set<(active: ActiveDraggedTracks | null) => void>();

function emitDragChange(): void {
  for (const listener of dragListeners) {
    listener(activeDraggedTrack);
  }
}

export function subscribeDraggedTrack(
  listener: (active: ActiveDraggedTracks | null) => void
): () => void {
  dragListeners.add(listener);
  return () => {
    dragListeners.delete(listener);
  };
}

export function setActiveDraggedTracks(
  tracks: Track[],
  source: DraggedTrackPayload['source']
): void {
  if (!tracks || tracks.length === 0) return;
  const deduped: Track[] = [];
  const seen = new Set<string>();
  for (const t of tracks) {
    if (!t || seen.has(t.id)) continue;
    seen.add(t.id);
    deduped.push(t);
  }
  if (deduped.length === 0) return;
  activeDraggedTrack = { track: deduped[0], tracks: deduped, source };
  emitDragChange();
}

export function setActiveDraggedTrack(
  track: Track,
  source: DraggedTrackPayload['source']
): void {
  setActiveDraggedTracks([track], source);
}

export function getActiveDraggedTrack(): ActiveDraggedTracks | null {
  return activeDraggedTrack;
}

export function clearActiveDraggedTrack(): void {
  if (!activeDraggedTrack) return;
  activeDraggedTrack = null;
  emitDragChange();
}

export function isTrackDragEvent(dt: DataTransfer | null | undefined): boolean {
  if (activeDraggedTrack) return true;
  if (!dt) return false;
  try {
    return Array.from(dt.types).includes(TRACK_DRAG_MIME);
  } catch {
    return false;
  }
}

export function serializeDraggedTrack(payload: DraggedTrackPayload): string {
  return JSON.stringify(payload);
}

export function parseDraggedTrack(dt: DataTransfer): DraggedTrackPayload | null {
  try {
    const raw = dt.getData(TRACK_DRAG_MIME) || dt.getData('text/plain');
    if (raw && raw.startsWith('{')) {
      const parsed = JSON.parse(raw) as Partial<DraggedTrackPayload>;
      const ids = Array.isArray(parsed.trackIds)
        ? parsed.trackIds.filter((id): id is string => typeof id === 'string' && id.length > 0)
        : undefined;
      const primaryId =
        typeof parsed.trackId === 'string' && parsed.trackId
          ? parsed.trackId
          : ids && ids.length > 0
            ? ids[0]
            : '';
      if (primaryId) {
        return {
          trackId: primaryId,
          trackIds: ids && ids.length > 0 ? ids : [primaryId],
          source: parsed.source ?? 'library',
        };
      }
    }
  } catch {
    // Fall through to in-memory active drag track
  }
  if (activeDraggedTrack) {
    return {
      trackId: activeDraggedTrack.track.id,
      trackIds: activeDraggedTrack.tracks.map((t) => t.id),
      source: activeDraggedTrack.source,
    };
  }
  return null;
}

/**
 * Attaches a compact, crisp drag ghost badge ("♪ Title" or "♪ N tracks")
 * to an HTML5 drag DataTransfer and cleans up the temporary node on the next frame.
 */
export function attachTrackDragGhost(dt: DataTransfer | null | undefined, tracks: Track[]): void {
  if (!dt || typeof dt.setDragImage !== 'function' || tracks.length === 0) return;
  try {
    const ghost = document.createElement('div');
    ghost.textContent =
      tracks.length === 1
        ? `♪ ${tracks[0].title.slice(0, 34)}`
        : `♪ ${tracks.length} tracks`;
    ghost.style.position = 'fixed';
    ghost.style.top = '-999px';
    ghost.style.left = '-999px';
    ghost.style.padding = '5px 11px';
    ghost.style.borderRadius = '8px';
    ghost.style.background = '#151923';
    ghost.style.color = '#F5CFA0';
    ghost.style.border = '1px solid rgba(224, 142, 69, 0.75)';
    ghost.style.fontSize = '12px';
    ghost.style.fontWeight = '600';
    ghost.style.fontFamily = 'system-ui, -apple-system, sans-serif';
    ghost.style.boxShadow = '0 8px 24px rgba(0, 0, 0, 0.55)';
    ghost.style.pointerEvents = 'none';
    ghost.style.whiteSpace = 'nowrap';
    document.body.appendChild(ghost);
    dt.setDragImage(ghost, 14, 14);
    requestAnimationFrame(() => {
      if (ghost.parentNode) ghost.parentNode.removeChild(ghost);
    });
  } catch {
    // Fallback to browser default drag image
  }
}

function tokenize(text: string | undefined): Set<string> {
  if (!text) return new Set();
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3)
  );
}

function buildLocalSimilarFallback(
  seedTrack: Track,
  playableCandidates: Track[],
  maxPicks: number
): SimilarTracksResult {
  const seedGenre = (seedTrack.genre || '').trim().toLowerCase();
  const seedArtist = (seedTrack.artist || '').trim().toLowerCase();
  const seedAlbum = (seedTrack.album || '').trim().toLowerCase();
  const seedWords = new Set([
    ...tokenize(seedTrack.title),
    ...tokenize(seedTrack.genre),
    ...tokenize(seedTrack.album),
  ]);

  const scored = playableCandidates.map((cand) => {
    let score = Math.random() * 0.6;
    const g = (cand.genre || '').trim().toLowerCase();
    const a = (cand.artist || '').trim().toLowerCase();
    const alb = (cand.album || '').trim().toLowerCase();

    if (seedGenre && g && (g === seedGenre || g.includes(seedGenre) || seedGenre.includes(g))) {
      score += 4.5;
    }
    if (seedArtist && a && a === seedArtist) {
      score += 3.2;
    }
    if (seedAlbum && alb && alb === seedAlbum) {
      score += 2.0;
    }
    const candWords = new Set([...tokenize(cand.title), ...tokenize(cand.genre), ...tokenize(cand.album)]);
    for (const w of seedWords) {
      if (candWords.has(w)) score += 1.2;
    }
    if (cand.sourceId === seedTrack.sourceId) score += 0.4;
    return { cand, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const picked = scored.slice(0, Math.max(1, Math.min(maxPicks, scored.length))).map((s) => s.cand);
  const sharedGenre = seedTrack.genre?.trim() || picked.find((p) => p.genre)?.genre?.trim();
  const vibeReason = sharedGenre
    ? `Matched ${sharedGenre} flow & energy`
    : seedTrack.artist
      ? `Matched vibe around ${seedTrack.artist}`
      : 'Matched energy and flow';

  return { tracks: picked, vibeReason };
}

interface GenrePersonality {
  pattern: RegExp;
  tag: string;
  personality: string;
  comments: string[];
}

const LOCAL_GENRE_PERSONALITIES: GenrePersonality[] = [
  {
    pattern: /\b(dnb|drum\s*&?\s*bass|jungle|trance|techno|house|edm|electro|rave|dubstep|synth|cyber)\b/i,
    tag: 'Electronic',
    personality: 'Rave Crate Friend',
    comments: [
      'High-energy club & synth flow — these transitions hit hard!!',
      'Late-night electronic energy with serious momentum!! Great mix.',
    ],
  },
  {
    pattern: /\b(ambient|chill|lo-?fi|downtempo|nocturne|dream|ethereal|piano|classical|soundtrack)\b/i,
    tag: 'Ambient / Chill',
    personality: 'Midnight Vinyl Friend',
    comments: [
      'Smooth late-night atmosphere — pure headphones bliss!!',
      'Dreamy, unhurried vibe that locks right into focus mode.',
    ],
  },
  {
    pattern: /\b(hip-?hop|rap|trap|boom\s*bap|r&b|soul|funk|jazz|groove)\b/i,
    tag: 'Groove / Hip-Hop',
    personality: 'Crate-Digger Friend',
    comments: [
      'Heavy pocket and warm groove all the way through!!',
      'Certified head-nodder crate — every track sits right in the pocket.',
    ],
  },
  {
    pattern: /\b(rock|indie|alt|punk|metal|grunge|guitar|folk|acoustic|analog)\b/i,
    tag: 'Indie / Rock',
    personality: 'Backstage Guitar Friend',
    comments: [
      'Great guitars and raw energy — feels like a proper road-trip tape!!',
      'Killer blend of textures and grit — would spin this front to back.',
    ],
  },
];

function buildLocalVibeNoteFallback(playlistName: string, tracks: Track[]): PlaylistVibeNote {
  const combinedText = tracks
    .map((t) => `${t.genre || ''} ${t.title} ${t.artist} ${t.album || ''}`)
    .join(' ');

  const matchedPersonas = LOCAL_GENRE_PERSONALITIES.filter((p) => p.pattern.test(combinedText));
  const explicitGenres = Array.from(
    new Set(
      tracks
        .map((t) => (t.genre || '').trim())
        .filter((g) => g.length > 0 && g.toLowerCase() !== 'unknown')
    )
  ).slice(0, 3);

  const primary = matchedPersonas[0];
  const secondary = matchedPersonas[1];
  const genreTags =
    explicitGenres.length > 0
      ? explicitGenres
      : matchedPersonas.length > 0
        ? matchedPersonas.map((p) => p.tag).slice(0, 3)
        : ['Eclectic Mix'];

  let personality = primary?.personality || 'Eclectic Crate Friend';
  let comment: string;
  if (primary && secondary) {
    comment = `${primary.tag} meets ${secondary.tag} energy!! Awesome blend on ${playlistName}.`;
  } else if (primary) {
    comment = primary.comments[tracks.length % primary.comments.length];
  } else if (explicitGenres.length >= 2) {
    comment = `${explicitGenres[0]} & ${explicitGenres[1]} mix with great flow!!`;
  } else {
    comment = `Great mix coming together — love the range across these ${tracks.length} tracks!!`;
  }

  return {
    personality,
    comment,
    genreTags,
    trackCount: tracks.length,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Selects musically similar tracks from the listener's checked/connected catalog
 * via /api/ai/similar-tracks when available, with a seamless local crate-digger
 * fallback for standalone desktop MSI / offline use (never surfaces raw 404/HTML errors).
 */
export async function requestSimilarTracksFromAi(
  seedTrack: Track,
  catalog: Track[],
  existingIds: string[],
  maxPicks = 3
): Promise<SimilarTracksResult> {
  const seedIsVideo = isTrackVideo(seedTrack);
  const playableCandidates = catalog.filter(
    (t) =>
      (seedIsVideo ? isTrackVideo(t) : isQueueMusicTrack(t)) &&
      t.id !== seedTrack.id &&
      !existingIds.includes(t.id)
  );

  if (playableCandidates.length === 0) {
    return { tracks: [], vibeReason: '' };
  }

  try {
    const res = await fetch('/api/ai/similar-tracks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        seedTrack: {
          id: seedTrack.id,
          title: seedTrack.title,
          artist: seedTrack.artist,
          album: seedTrack.album,
          genre: seedTrack.genre,
        },
        existingIds,
        maxPicks,
        candidates: playableCandidates.slice(0, 120).map((t) => ({
          id: t.id,
          title: t.title,
          artist: t.artist,
          album: t.album,
          genre: t.genre,
        })),
      }),
    });

    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = (await res.json()) as {
        selectedIds?: string[];
        vibeReason?: string;
      };
      const byId = new Map(playableCandidates.map((t) => [t.id, t]));
      const picked = (data.selectedIds ?? [])
        .map((id) => byId.get(id))
        .filter((t): t is Track => Boolean(t));
      if (picked.length > 0) {
        return {
          tracks: picked,
          vibeReason: data.vibeReason || 'Matched energy and vibe',
        };
      }
    }
  } catch {
    // Standalone desktop MSI or offline: fall back silently to local similarity matcher
  }

  return buildLocalSimilarFallback(seedTrack, playableCandidates, maxPicks);
}

/**
 * Writes a warm friend-style reaction note about a playlist via /api/ai/playlist-vibe
 * when online with the backend, falling back cleanly to the local genre-matched
 * music-friend persona engine in standalone desktop MSI / offline builds.
 */
export async function requestPlaylistVibeNote(
  playlistName: string,
  tracks: Track[]
): Promise<PlaylistVibeNote> {
  try {
    const res = await fetch('/api/ai/playlist-vibe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playlistName,
        tracks: tracks.slice(0, 30).map((t) => ({
          title: t.title,
          artist: t.artist,
          album: t.album,
          genre: t.genre,
        })),
      }),
    });

    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = (await res.json()) as {
        personality?: string;
        comment?: string;
        genreTags?: string[];
      };
      if (data.comment && data.comment.trim()) {
        return {
          personality: data.personality?.trim() || 'Eclectic Crate Friend',
          comment: data.comment.trim(),
          genreTags: Array.isArray(data.genreTags) ? data.genreTags.slice(0, 3) : [],
          trackCount: tracks.length,
          updatedAt: new Date().toISOString(),
        };
      }
    }
  } catch {
    // Standalone desktop MSI or offline: fall back cleanly to local genre persona
  }

  return buildLocalVibeNoteFallback(playlistName, tracks);
}
