/**
 * Artist Artwork Store
 * - Persists user-uploaded artist portraits (resized JPEG data URLs) in localStorage.
 * - Fetches real public artist images from Wikipedia/Wikimedia REST API with iTunes Search fallback
 *   (free, zero API keys required) and caches results cleanly.
 */

const CUSTOM_ARTWORK_KEY = 'cloudplay.v6.artistArtworkCustom';
const WEB_ARTWORK_CACHE_KEY = 'cloudplay.v6.artistArtworkWeb';

export type ArtistPhotoSize = 'sm' | 'md' | 'lg' | 'xl';

export interface ArtistPhotoMap {
  [normalizedArtist: string]: string;
}

export function normalizeArtistKey(artist: string): string {
  return artist.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function isGenericArtistName(artist: string): boolean {
  const k = normalizeArtistKey(artist);
  return (
    !k ||
    k === 'unknown artist' ||
    k === 'various artists' ||
    k === 'various' ||
    k === 'compilations' ||
    k === 'untitled' ||
    k === 'local imports' ||
    /^(?:track|audio|disc|cd)\s*\d+$/i.test(k) ||
    /^\d+$/.test(k)
  );
}

function readMap(storageKey: string): ArtistPhotoMap {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as ArtistPhotoMap) : {};
  } catch {
    return {};
  }
}

function writeMap(storageKey: string, map: ArtistPhotoMap): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(map));
  } catch {
    // Quota full — trim oldest cached web entries if needed
    if (storageKey === WEB_ARTWORK_CACHE_KEY) {
      const keys = Object.keys(map).slice(-60);
      const trimmed: ArtistPhotoMap = {};
      for (const k of keys) trimmed[k] = map[k];
      try {
        localStorage.setItem(storageKey, JSON.stringify(trimmed));
      } catch {
        // Ignore storage errors
      }
    }
  }
}

export function loadAllArtistPhotos(): ArtistPhotoMap {
  const web = readMap(WEB_ARTWORK_CACHE_KEY);
  const custom = readMap(CUSTOM_ARTWORK_KEY);
  return { ...web, ...custom };
}

export function saveCustomArtistPhoto(artist: string, dataUrl: string): ArtistPhotoMap {
  const key = normalizeArtistKey(artist);
  const custom = readMap(CUSTOM_ARTWORK_KEY);
  custom[key] = dataUrl;
  writeMap(CUSTOM_ARTWORK_KEY, custom);
  return loadAllArtistPhotos();
}

export function clearCustomArtistPhoto(artist: string): ArtistPhotoMap {
  const key = normalizeArtistKey(artist);
  const custom = readMap(CUSTOM_ARTWORK_KEY);
  delete custom[key];
  writeMap(CUSTOM_ARTWORK_KEY, custom);
  return loadAllArtistPhotos();
}

/**
 * Downscales an uploaded image file cleanly to a 360x360 square JPEG data URL
 * so custom artist photos persist reliably without bloating localStorage.
 */
export async function resizeUploadedArtistImage(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image file'));
      el.src = objectUrl;
    });
    const maxDim = 360;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.84);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Queries free public web sources (Wikipedia REST summary thumbnail + iTunes Search album art)
 * for an artist portrait without requiring any API key.
 */
export async function fetchArtistPhotoFromWeb(artist: string): Promise<string | null> {
  if (isGenericArtistName(artist)) return null;
  const key = normalizeArtistKey(artist);
  const cached = readMap(WEB_ARTWORK_CACHE_KEY);
  if (cached[key]) return cached[key];

  // 1. Wikipedia REST Summary API (CORS-enabled, returns high-res artist portraits)
  const wikiCandidates = [
    `${artist.trim()} (band)`,
    `${artist.trim()} (musician)`,
    artist.trim(),
  ];

  for (const title of wikiCandidates) {
    try {
      const res = await fetch(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/\s+/g, '_'))}`,
        { headers: { Accept: 'application/json' } }
      );
      if (!res.ok) continue;
      const data = (await res.json()) as {
        type?: string;
        description?: string;
        extract?: string;
        thumbnail?: { source?: string };
      };
      if (data.type === 'disambiguation') continue;
      const thumb = data.thumbnail?.source;
      const desc = `${data.description ?? ''} ${data.extract ?? ''}`.toLowerCase();
      const looksMusical =
        title.includes('(') ||
        /(band|singer|musician|composer|rapper|dj|producer|duo|trio|orchestra|record|album|guitarist|vocalist|electronic)/i.test(
          desc
        );
      if (thumb && looksMusical) {
        cached[key] = thumb;
        writeMap(WEB_ARTWORK_CACHE_KEY, cached);
        return thumb;
      }
    } catch {
      // Ignore network/CORS errors and try fallback
    }
  }

  // 2. Free public iTunes Search API fallback (album artwork for the artist)
  try {
    const res = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(artist.trim())}&entity=album&limit=1`
    );
    if (res.ok) {
      const json = (await res.json()) as {
        results?: Array<{ artworkUrl100?: string }>;
      };
      const art = json.results?.[0]?.artworkUrl100;
      if (art) {
        const hiRes = art.replace('100x100bb', '400x400bb');
        cached[key] = hiRes;
        writeMap(WEB_ARTWORK_CACHE_KEY, cached);
        return hiRes;
      }
    }
  } catch {
    // Offline or blocked
  }

  return null;
}
