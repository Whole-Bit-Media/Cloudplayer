import { Track } from '../sources/types';

export type TrackRecoveryCategory =
  | 'named-song'
  | 'library-duplicate'
  | 'sample-library'
  | 'beat-collection'
  | 'generic-labeled';

export interface TrackLabelOverride {
  trackId: string;
  title: string;
  artist: string;
  album: string;
  genre?: string;
  artworkUrl?: string;
  category?: TrackRecoveryCategory;
  updatedAt: string;
}

const OVERRIDES_KEY = 'cloudplay_v04_track_label_overrides';
const DELETED_IDS_KEY = 'cloudplay_v04_deleted_track_ids';

export function loadTrackLabelOverrides(): Record<string, TrackLabelOverride> {
  try {
    const raw = localStorage.getItem(OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, TrackLabelOverride>;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed;
  } catch {
    return {};
  }
}

export function saveTrackLabelOverride(override: TrackLabelOverride): Record<string, TrackLabelOverride> {
  const current = loadTrackLabelOverrides();
  current[override.trackId] = {
    ...override,
    updatedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(OVERRIDES_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage quota errors
  }
  return current;
}

export function removeTrackLabelOverride(trackId: string): Record<string, TrackLabelOverride> {
  const current = loadTrackLabelOverrides();
  delete current[trackId];
  try {
    localStorage.setItem(OVERRIDES_KEY, JSON.stringify(current));
  } catch {
    // Ignore
  }
  return current;
}

export function loadDeletedTrackIds(): Set<string> {
  try {
    const raw = localStorage.getItem(DELETED_IDS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((id): id is string => typeof id === 'string'));
  } catch {
    return new Set();
  }
}

export function markTrackDeleted(trackId: string): Set<string> {
  const set = loadDeletedTrackIds();
  set.add(trackId);
  try {
    localStorage.setItem(DELETED_IDS_KEY, JSON.stringify(Array.from(set)));
  } catch {
    // Ignore
  }
  return set;
}

export function restoreDeletedTrack(trackId: string): Set<string> {
  const set = loadDeletedTrackIds();
  set.delete(trackId);
  try {
    localStorage.setItem(DELETED_IDS_KEY, JSON.stringify(Array.from(set)));
  } catch {
    // Ignore
  }
  return set;
}

export function applyTrackRecoveryOverrides(
  tracks: Track[],
  overrides: Record<string, TrackLabelOverride>,
  deletedIds: Set<string>
): Track[] {
  const out: Track[] = [];
  for (const t of tracks) {
    if (deletedIds.has(t.id)) continue;
    const ov = overrides[t.id];
    if (!ov) {
      out.push(t);
      continue;
    }
    const isVarious = ov.artist.trim().toLowerCase() === 'various' || ov.category === 'beat-collection';
    out.push({
      ...t,
      title: ov.title.trim() || t.title,
      artist: ov.artist.trim() || t.artist,
      album: ov.album.trim() || t.album,
      genre: ov.genre?.trim() || t.genre,
      genreSource: ov.genre?.trim() ? 'tag' : t.genreSource,
      artworkUrl: ov.artworkUrl || t.artworkUrl,
      isUntitledOrNumbered: false,
      isVariousArtists: isVarious,
    });
  }
  return out;
}
