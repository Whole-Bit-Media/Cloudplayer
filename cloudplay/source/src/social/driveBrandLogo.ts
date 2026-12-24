import { getDriveAccessToken, signInWithGoogleDrive } from './firebase';

const DRIVE_BRAND_LOGO_CACHE_KEY = 'cloudplay_drive_brand_logo_v1';
const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const MAX_CACHED_DATA_URL_BYTES = 450_000;

export interface CachedDriveBrandLogo {
  dataUrl: string;
  fileId: string;
  fileName: string;
  mimeType: string;
  syncedAt: number;
}

export interface DriveLogoCandidate {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  score: number;
}

export interface DriveLogoSyncResult {
  logo: CachedDriveBrandLogo | null;
  candidates: DriveLogoCandidate[];
  error?: string;
}

export function loadCachedDriveBrandLogo(): CachedDriveBrandLogo | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(DRIVE_BRAND_LOGO_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedDriveBrandLogo>;
    if (
      typeof parsed.dataUrl === 'string' &&
      parsed.dataUrl.startsWith('data:image/') &&
      typeof parsed.fileName === 'string'
    ) {
      return {
        dataUrl: parsed.dataUrl,
        fileId: parsed.fileId || '',
        fileName: parsed.fileName,
        mimeType: parsed.mimeType || 'image/png',
        syncedAt: typeof parsed.syncedAt === 'number' ? parsed.syncedAt : Date.now(),
      };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function saveCachedDriveBrandLogo(logo: CachedDriveBrandLogo): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DRIVE_BRAND_LOGO_CACHE_KEY, JSON.stringify(logo));
  } catch {
    // ignore quota errors
  }
}

export function clearCachedDriveBrandLogo(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(DRIVE_BRAND_LOGO_CACHE_KEY);
  } catch {
    // ignore storage errors
  }
}

function scoreDriveLogoFile(name: string, mimeType: string): number {
  const lower = name.toLowerCase();
  const mime = mimeType.toLowerCase();
  let score = 0;

  if (lower.includes('cloudplay') || lower.includes('cloud_play') || lower.includes('cloud-play') || lower.includes('cloud play')) {
    score += 100;
  }
  if (lower.includes('transparent') || lower.includes('transp') || lower.includes('alpha') || lower.includes('nobg') || lower.includes('no-bg') || lower.includes('no_bg')) {
    score += 60;
  }
  if (lower.includes('logo') || lower.includes('mark') || lower.includes('emblem') || lower.includes('icon')) {
    score += 40;
  }
  if (mime === 'image/png' || lower.endsWith('.png')) {
    score += 25;
  } else if (mime === 'image/svg+xml' || lower.endsWith('.svg')) {
    score += 24;
  } else if (mime === 'image/webp' || lower.endsWith('.webp')) {
    score += 18;
  } else if (mime.startsWith('image/')) {
    score += 5;
  }

  // Deprioritize screenshots or unrelated large captures
  if (lower.includes('screenshot') || lower.includes('capture') || lower.includes('screen shot')) {
    score -= 80;
  }

  return score;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to decode logo image'));
      }
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to read logo blob'));
    reader.readAsDataURL(blob);
  });
}

async function optimizeTransparentLogoDataUrl(blob: Blob, mimeType: string): Promise<string> {
  const rawUrl = await blobToDataUrl(blob);
  if (mimeType === 'image/svg+xml' || rawUrl.length <= MAX_CACHED_DATA_URL_BYTES) {
    return rawUrl;
  }

  // Resize oversized transparent PNG/WebP cleanly while preserving full alpha transparency
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 512;
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        const width = Math.max(1, Math.round((img.naturalWidth || maxDim) * scale));
        const height = Math.max(1, Math.round((img.naturalHeight || maxDim) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawUrl);
          return;
        }
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const pngDataUrl = canvas.toDataURL('image/png');
        resolve(pngDataUrl.length < rawUrl.length ? pngDataUrl : rawUrl);
      } catch {
        resolve(rawUrl);
      }
    };
    img.onerror = () => resolve(rawUrl);
    img.src = rawUrl;
  });
}

async function listDriveLogoCandidates(accessToken: string): Promise<DriveLogoCandidate[]> {
  const query =
    "trashed = false and (mimeType contains 'image/' or name contains '.png' or name contains '.svg' or name contains '.webp') and (name contains 'cloudplay' or name contains 'CloudPlay' or name contains 'cloud_play' or name contains 'cloud-play' or name contains 'logo' or name contains 'Logo' or name contains 'transparent')";

  const params = new URLSearchParams({
    q: query,
    fields: 'files(id,name,mimeType,modifiedTime,size)',
    pageSize: '30',
    orderBy: 'modifiedTime desc',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const resp = await fetch(`${DRIVE_FILES_API}?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!resp.ok) {
    const detail = await resp.text().catch(() => '');
    throw new Error(`Google Drive query failed (${resp.status})${detail ? `: ${detail.slice(0, 140)}` : ''}`);
  }

  const data = (await resp.json()) as {
    files?: Array<{
      id?: string;
      name?: string;
      mimeType?: string;
      modifiedTime?: string;
      size?: string;
    }>;
  };

  const files = Array.isArray(data.files) ? data.files : [];
  return files
    .filter((f): f is { id: string; name: string; mimeType?: string; modifiedTime?: string; size?: string } =>
      Boolean(f.id && f.name)
    )
    .map((f) => {
      const mimeType = f.mimeType || 'image/png';
      return {
        id: f.id,
        name: f.name,
        mimeType,
        modifiedTime: f.modifiedTime,
        size: f.size,
        score: scoreDriveLogoFile(f.name, mimeType),
      };
    })
    .filter((f) => f.score > 20)
    .sort((a, b) => b.score - a.score);
}

export async function downloadDriveBrandLogoById(
  accessToken: string,
  file: Pick<DriveLogoCandidate, 'id' | 'name' | 'mimeType'>
): Promise<CachedDriveBrandLogo> {
  const resp = await fetch(`${DRIVE_FILES_API}/${encodeURIComponent(file.id)}?alt=media&supportsAllDrives=true`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  if (!resp.ok) {
    throw new Error(`Failed to download "${file.name}" from Google Drive (${resp.status})`);
  }
  const blob = await resp.blob();
  const effectiveMime = blob.type || file.mimeType || 'image/png';
  const dataUrl = await optimizeTransparentLogoDataUrl(blob, effectiveMime);
  const cached: CachedDriveBrandLogo = {
    dataUrl,
    fileId: file.id,
    fileName: file.name,
    mimeType: effectiveMime,
    syncedAt: Date.now(),
  };
  saveCachedDriveBrandLogo(cached);
  return cached;
}

/**
 * Finds and downloads the CloudPlay transparent logo from the signed-in user's Google Drive.
 * When `promptIfMissingToken` is true, invokes Google Drive OAuth sign-in if no token is cached.
 */
export async function syncCloudPlayLogoFromDrive(options?: {
  promptIfMissingToken?: boolean;
  loginHint?: string;
  fileId?: string;
}): Promise<DriveLogoSyncResult> {
  let token = getDriveAccessToken();
  if (!token && options?.promptIfMissingToken) {
    try {
      const auth = await signInWithGoogleDrive(options.loginHint);
      token = auth.accessToken || getDriveAccessToken();
      if (!token) {
        return {
          logo: null,
          candidates: [],
          error: 'Google Drive access was not granted.',
        };
      }
    } catch (err) {
      return {
        logo: null,
        candidates: [],
        error: err instanceof Error ? err.message : 'Google Drive sign-in was cancelled.',
      };
    }
  }

  if (!token) {
    return {
      logo: null,
      candidates: [],
      error: 'Connect Google Drive to load your CloudPlay transparent logo.',
    };
  }

  try {
    const candidates = await listDriveLogoCandidates(token);
    if (candidates.length === 0) {
      return {
        logo: null,
        candidates: [],
        error: 'No CloudPlay transparent logo PNG/SVG found in Google Drive.',
      };
    }

    const chosen =
      (options?.fileId ? candidates.find((c) => c.id === options.fileId) : undefined) ??
      candidates[0];
    const logo = await downloadDriveBrandLogoById(token, chosen);
    return { logo, candidates };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to sync logo from Google Drive.';
    return { logo: null, candidates: [], error: message };
  }
}
