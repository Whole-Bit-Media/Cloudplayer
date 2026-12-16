import {
  MBTI_LIST,
  type MbtiType,
  type MuseBiasFilter,
} from './museEngine';

export interface MookDriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
  category: 'mbti' | 'bias' | 'mixed' | 'other';
  extractedSummary: string;
}

export interface MookMbtiOverride {
  type: MbtiType;
  archetype?: string;
  musicStance: string;
  sourceFile: string;
}

export interface MookSyncSnapshot {
  syncedAt: number;
  folderId: string;
  folderName: string;
  isTopLevel: boolean;
  files: MookDriveFileItem[];
  mbtiOverrides: Partial<Record<MbtiType, MookMbtiOverride>>;
  customBiases: MuseBiasFilter[];
}

export class DriveAuthExpiredError extends Error {
  constructor(message = 'Google Drive session expired. Please sign in with Google again.') {
    super(message);
    this.name = 'DriveAuthExpiredError';
  }
}

const MOOK_CACHE_STORAGE_KEY = 'cloudplay_mook_drive_snapshot_v1';
const MBTI_SET = new Set<string>(MBTI_LIST);

const MOOK_ACCENT_PALETTE = [
  '#E08E45',
  '#22D3EE',
  '#A78BFA',
  '#34D399',
  '#F472B6',
  '#FACC15',
  '#FB7185',
  '#38BDF8',
];

export function loadCachedMookSnapshot(): MookSyncSnapshot | null {
  try {
    const raw = localStorage.getItem(MOOK_CACHE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as MookSyncSnapshot;
    if (!parsed || typeof parsed.folderId !== 'string' || !Array.isArray(parsed.files)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveCachedMookSnapshot(snapshot: MookSyncSnapshot | null): void {
  try {
    if (!snapshot) {
      localStorage.removeItem(MOOK_CACHE_STORAGE_KEY);
      return;
    }
    localStorage.setItem(MOOK_CACHE_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // ignore quota errors
  }
}

async function driveFetch(url: string, accessToken: string): Promise<Response> {
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  if (res.status === 401) {
    throw new DriveAuthExpiredError();
  }
  return res;
}

interface RawDriveFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
}

async function findMookFolder(
  accessToken: string
): Promise<{ folder: RawDriveFile; isTopLevel: boolean } | null> {
  // 1. Prefer exact top-level folder named "MOOK" in My Drive root
  const topQuery = encodeURIComponent(
    "name = 'MOOK' and mimeType = 'application/vnd.google-apps.folder' and 'root' in parents and trashed = false"
  );
  const topRes = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?q=${topQuery}&fields=files(id,name,mimeType,modifiedTime,webViewLink)&pageSize=5`,
    accessToken
  );
  if (!topRes.ok) {
    throw new Error(`Google Drive search failed (${topRes.status}).`);
  }
  const topJson = (await topRes.json()) as { files?: RawDriveFile[] };
  if (Array.isArray(topJson.files) && topJson.files.length > 0) {
    return { folder: topJson.files[0], isTopLevel: true };
  }

  // 2. Fallback: case-insensitive / anywhere in Drive if moved or shared
  const anyQuery = encodeURIComponent(
    "name contains 'MOOK' and mimeType = 'application/vnd.google-apps.folder' and trashed = false"
  );
  const anyRes = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?q=${anyQuery}&fields=files(id,name,mimeType,modifiedTime,webViewLink)&pageSize=10`,
    accessToken
  );
  if (!anyRes.ok) {
    throw new Error(`Google Drive search failed (${anyRes.status}).`);
  }
  const anyJson = (await anyRes.json()) as { files?: RawDriveFile[] };
  const exact = anyJson.files?.find((f) => f.name.trim().toLowerCase() === 'mook');
  const candidate = exact ?? anyJson.files?.[0];
  if (!candidate) return null;
  return { folder: candidate, isTopLevel: false };
}

async function listFolderChildren(folderId: string, accessToken: string): Promise<RawDriveFile[]> {
  const q = encodeURIComponent(`'${folderId}' in parents and trashed = false`);
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,mimeType,modifiedTime,size,webViewLink)&orderBy=name&pageSize=100`,
    accessToken
  );
  if (!res.ok) {
    throw new Error(`Could not list files inside MOOK (${res.status}).`);
  }
  const json = (await res.json()) as { files?: RawDriveFile[] };
  return Array.isArray(json.files) ? json.files : [];
}

async function readDriveFileText(file: RawDriveFile, accessToken: string): Promise<string | null> {
  const mime = file.mimeType || '';
  const nameLower = file.name.toLowerCase();

  let url: string | null = null;
  if (mime === 'application/vnd.google-apps.document') {
    url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}/export?mimeType=text%2Fplain`;
  } else if (mime === 'application/vnd.google-apps.spreadsheet') {
    url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}/export?mimeType=text%2Fcsv`;
  } else if (
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    nameLower.endsWith('.json') ||
    nameLower.endsWith('.txt') ||
    nameLower.endsWith('.md') ||
    nameLower.endsWith('.csv') ||
    nameLower.endsWith('.yaml') ||
    nameLower.endsWith('.yml')
  ) {
    url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`;
  }

  if (!url) return null;

  const res = await driveFetch(url, accessToken);
  if (!res.ok) return null;
  const text = await res.text();
  return text.slice(0, 120_000);
}

function slugifyBiasId(label: string): string {
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42);
  return `mook-${slug || 'bias'}`;
}

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

function extractClassificationsFromText(
  fileName: string,
  mimeType: string,
  text: string,
  mbtiOut: Partial<Record<MbtiType, MookMbtiOverride>>,
  biasesOut: Map<string, MuseBiasFilter>
): { mbtiFound: number; biasFound: number } {
  let mbtiFound = 0;
  let biasFound = 0;
  const lowerName = fileName.toLowerCase();
  const isBiasHintFile = /bias|filter|quirk|lens|taste|rule/.test(lowerName);
  const isMbtiHintFile = /mbti|mtbi|persona|type|archetype/.test(lowerName);

  const addMbti = (codeRaw: string, stance: string, archetype?: string) => {
    const code = codeRaw.trim().toUpperCase() as MbtiType;
    if (!MBTI_SET.has(code)) return;
    const cleanStance = stance.replace(/\s+/g, ' ').trim().slice(0, 380);
    if (!cleanStance) return;
    mbtiOut[code] = {
      type: code,
      archetype: archetype?.trim().slice(0, 48) || undefined,
      musicStance: cleanStance,
      sourceFile: fileName,
    };
    mbtiFound++;
  };

  const addBias = (labelRaw: string, descRaw: string, shortTagRaw?: string) => {
    const label = labelRaw.replace(/^[-*•#\d.)\s]+/, '').trim().slice(0, 56);
    if (!label || label.length < 3) return;
    const id = slugifyBiasId(label);
    if (biasesOut.has(id)) return;
    const idx = biasesOut.size;
    const desc = (descRaw || `Imported from MOOK/${fileName}`).replace(/\s+/g, ' ').trim().slice(0, 220);
    const lowerAll = `${label} ${desc}`.toLowerCase();
    const bassDelta = /bass|sub|dub|808|low/.test(lowerAll) ? 0.3 : 0.05;
    const midDelta = /vocal|warm|jazz|groove|analog|vinyl/.test(lowerAll) ? 0.25 : 0.05;
    const trebleDelta = /synth|treble|hi-hat|bright|hyper|laser|glitch/.test(lowerAll) ? 0.3 : 0;

    biasesOut.set(id, {
      id,
      label,
      shortTag: (shortTagRaw?.trim() || label.split(/\s+/).slice(0, 2).join(' ')).slice(0, 18),
      description: desc,
      accentColorHint: MOOK_ACCENT_PALETTE[idx % MOOK_ACCENT_PALETTE.length],
      rigDelta: { bass: bassDelta, mid: midDelta, treble: trebleDelta },
    });
    biasFound++;
  };

  // 1. Try JSON parsing first
  const trimmed = text.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const walkJson = (node: unknown) => {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) {
          for (const item of node) {
            if (typeof item === 'string') {
              const m = item.match(/\b(INTJ|INTP|ENTJ|ENTP|INFJ|INFP|ENFJ|ENFP|ISTJ|ISFJ|ESTJ|ESFJ|ISTP|ISFP|ESTP|ESFP)\b[:\-\s]+(.+)/i);
              if (m) addMbti(m[1], m[2]);
              else if (isBiasHintFile) addBias(item, `MOOK bias from ${fileName}`);
            } else if (item && typeof item === 'object') {
              const obj = item as Record<string, unknown>;
              const code = String(obj.mbti ?? obj.mtbi ?? obj.type ?? obj.code ?? '').toUpperCase();
              if (MBTI_SET.has(code)) {
                addMbti(
                  code,
                  String(obj.musicStance ?? obj.stance ?? obj.description ?? obj.bio ?? obj.prompt ?? ''),
                  typeof obj.archetype === 'string' ? obj.archetype : typeof obj.title === 'string' ? obj.title : undefined
                );
              } else if (typeof obj.label === 'string' || typeof obj.name === 'string' || typeof obj.bias === 'string') {
                addBias(
                  String(obj.label ?? obj.name ?? obj.bias ?? ''),
                  String(obj.description ?? obj.rule ?? obj.effect ?? obj.notes ?? ''),
                  typeof obj.shortTag === 'string' ? obj.shortTag : typeof obj.tag === 'string' ? obj.tag : undefined
                );
              } else {
                walkJson(obj);
              }
            }
          }
          return;
        }
        const rec = node as Record<string, unknown>;
        for (const [k, v] of Object.entries(rec)) {
          if (MBTI_SET.has(k.toUpperCase())) {
            if (typeof v === 'string') {
              addMbti(k, v);
            } else if (v && typeof v === 'object') {
              const vo = v as Record<string, unknown>;
              addMbti(
                k,
                String(vo.musicStance ?? vo.stance ?? vo.description ?? vo.notes ?? JSON.stringify(vo).slice(0, 240)),
                typeof vo.archetype === 'string' ? vo.archetype : typeof vo.name === 'string' ? vo.name : undefined
              );
            }
          } else if (/bias|filter|quirk/i.test(k) && Array.isArray(v)) {
            for (const entry of v) {
              if (typeof entry === 'string') {
                addBias(entry, `MOOK bias from ${fileName}`);
              } else if (entry && typeof entry === 'object') {
                const eo = entry as Record<string, unknown>;
                addBias(
                  String(eo.label ?? eo.name ?? eo.bias ?? ''),
                  String(eo.description ?? eo.rule ?? eo.notes ?? ''),
                  typeof eo.shortTag === 'string' ? eo.shortTag : undefined
                );
              }
            }
          } else if (v && typeof v === 'object') {
            walkJson(v);
          }
        }
      };
      walkJson(parsed);
      if (mbtiFound > 0 || biasFound > 0) return { mbtiFound, biasFound };
    } catch {
      // Fall through to CSV / text parser
    }
  }

  // 2. CSV / Google Sheets export parsing
  if (mimeType === 'application/vnd.google-apps.spreadsheet' || lowerName.endsWith('.csv')) {
    const rows = parseCsvRows(text);
    for (let r = 0; r < rows.length; r++) {
      const cols = rows[r];
      if (cols.length < 1) continue;
      const c0 = cols[0].trim();
      if (r === 0 && /^(mbti|mtbi|type|bias|name|label|category)$/i.test(c0)) continue;
      if (MBTI_SET.has(c0.toUpperCase())) {
        const hasArch = cols.length >= 3 && cols[1].length <= 48;
        addMbti(c0, hasArch ? cols.slice(2).join(' — ') : cols.slice(1).join(' — '), hasArch ? cols[1] : undefined);
      } else if (cols.length >= 2 && (isBiasHintFile || !isMbtiHintFile)) {
        addBias(c0, cols.slice(1).join(' — '));
      }
    }
    if (mbtiFound > 0 || biasFound > 0) return { mbtiFound, biasFound };
  }

  // 3. Plain text / Google Docs / Markdown parser
  const lines = text.split(/\r?\n/);
  let currentSection: 'mbti' | 'bias' | 'unknown' = isBiasHintFile
    ? 'bias'
    : isMbtiHintFile
      ? 'mbti'
      : 'unknown';

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (/^#{1,4}\s+/.test(line) || /^(mbti|mtbi|bias|biases|filters|personas)\b/i.test(line)) {
      if (/bias|filter|quirk|lens/i.test(line)) currentSection = 'bias';
      else if (/mbti|mtbi|persona|type/i.test(line)) currentSection = 'mbti';
    }

    const mbtiLine = line.match(
      /^[-*•#\s]*\b(INTJ|INTP|ENTJ|ENTP|INFJ|INFP|ENFJ|ENFP|ISTJ|ISFJ|ESTJ|ESFJ|ISTP|ISFP|ESTP|ESFP)\b(?:\s*\(([^)]+)\))?\s*[:\-–—|]\s*(.+)$/i
    );
    if (mbtiLine) {
      addMbti(mbtiLine[1], mbtiLine[3], mbtiLine[2]);
      continue;
    }

    if (currentSection === 'bias' || isBiasHintFile) {
      const biasColon = line.match(/^[-*•\d.)\s]*([^:\-–—]{3,56})\s*[:\-–—]\s*(.{4,})$/);
      if (biasColon) {
        addBias(biasColon[1], biasColon[2]);
      } else if (/^[-*•]\s+/.test(line) && line.length >= 6 && line.length <= 80) {
        addBias(line, `MOOK bias from ${fileName}`);
      }
    }
  }

  return { mbtiFound, biasFound };
}

export async function syncMookFolderFromDrive(accessToken: string): Promise<MookSyncSnapshot> {
  const located = await findMookFolder(accessToken);
  if (!located) {
    throw new Error(
      'No folder named "MOOK" was found in your Google Drive. Make sure a top-level folder named MOOK exists in the Google account you signed in with.'
    );
  }

  const topChildren = await listFolderChildren(located.folder.id, accessToken);
  const allReadableFiles: RawDriveFile[] = [];

  for (const item of topChildren) {
    if (item.mimeType === 'application/vnd.google-apps.folder') {
      // Inspect 1 subfolder level inside MOOK (e.g. MOOK/MBTI or MOOK/Biases)
      const subChildren = await listFolderChildren(item.id, accessToken);
      for (const sub of subChildren) {
        if (sub.mimeType !== 'application/vnd.google-apps.folder') {
          allReadableFiles.push({ ...sub, name: `${item.name}/${sub.name}` });
        }
      }
    } else {
      allReadableFiles.push(item);
    }
  }

  const mbtiOverrides: Partial<Record<MbtiType, MookMbtiOverride>> = {};
  const biasMap = new Map<string, MuseBiasFilter>();
  const fileSummaries: MookDriveFileItem[] = [];

  for (const file of allReadableFiles.slice(0, 30)) {
    const content = await readDriveFileText(file, accessToken);
    if (content && content.trim()) {
      const { mbtiFound, biasFound } = extractClassificationsFromText(
        file.name,
        file.mimeType,
        content,
        mbtiOverrides,
        biasMap
      );
      const category: MookDriveFileItem['category'] =
        mbtiFound > 0 && biasFound > 0
          ? 'mixed'
          : mbtiFound > 0
            ? 'mbti'
            : biasFound > 0
              ? 'bias'
              : 'other';

      const parts: string[] = [];
      if (mbtiFound > 0) parts.push(`${mbtiFound} MBTI`);
      if (biasFound > 0) parts.push(`${biasFound} bias${biasFound === 1 ? '' : 'es'}`);

      fileSummaries.push({
        id: file.id,
        name: file.name,
        mimeType: file.mimeType,
        modifiedTime: file.modifiedTime,
        size: file.size,
        webViewLink: file.webViewLink,
        category,
        extractedSummary: parts.length > 0 ? `Parsed ${parts.join(' & ')}` : 'Indexed (reference file)',
      });
    } else {
      fileSummaries.push({
        id: file.id,
        name: file.name,
        mimeType: file.mimeType,
        modifiedTime: file.modifiedTime,
        size: file.size,
        webViewLink: file.webViewLink,
        category: 'other',
        extractedSummary: 'Non-text file in MOOK',
      });
    }
  }

  const snapshot: MookSyncSnapshot = {
    syncedAt: Date.now(),
    folderId: located.folder.id,
    folderName: located.folder.name,
    isTopLevel: located.isTopLevel,
    files: fileSummaries,
    mbtiOverrides,
    customBiases: Array.from(biasMap.values()),
  };

  saveCachedMookSnapshot(snapshot);
  return snapshot;
}
