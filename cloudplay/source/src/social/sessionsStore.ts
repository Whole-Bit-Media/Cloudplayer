import { LocalJamSessionRecord } from './types';

const SOLO_OPEN_DAYS_KEY = 'fazer_solo_open_days_v1';
const SAVED_JAM_SESSIONS_KEY = 'fazer_jam_sessions_v1';

/** Returns a local calendar date key in YYYY-MM-DD format. */
export function getLocalDateKey(input: Date | number | string = new Date()): string {
  const d =
    input instanceof Date
      ? input
      : typeof input === 'number'
        ? new Date(input)
        : new Date(input);
  if (Number.isNaN(d.getTime())) {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Formats a YYYY-MM-DD local date key into a friendly label like "Today · Wed, Dec 9, 2026". */
export function formatFriendlyDateKey(dateKey: string): string {
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return dateKey;
  const target = new Date(parts[0], parts[1] - 1, parts[2]);
  const todayKey = getLocalDateKey(new Date());
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = getLocalDateKey(yesterday);

  const formatted = target.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  if (dateKey === todayKey) return `Today · ${formatted}`;
  if (dateKey === yesterdayKey) return `Yesterday · ${formatted}`;
  return formatted;
}

/** Formats an ISO timestamp or ms epoch into local clock time (e.g. "12:48 AM"). */
export function formatPlayClockTime(input: string | number): string {
  const d = typeof input === 'number' ? new Date(input) : new Date(input);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export function loadSoloOpenDays(): string[] {
  try {
    const raw = localStorage.getItem(SOLO_OPEN_DAYS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return Array.from(
      new Set(parsed.filter((v): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)))
    ).sort((a, b) => b.localeCompare(a));
  } catch {
    return [];
  }
}

/** Records today's local date as a day the user opened FAZE and returns the updated sorted date list. */
export function recordSoloOpenDay(date = new Date()): string[] {
  const key = getLocalDateKey(date);
  const existing = loadSoloOpenDays();
  if (!existing.includes(key)) {
    const next = [key, ...existing].slice(0, 400);
    try {
      localStorage.setItem(SOLO_OPEN_DAYS_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
    return next;
  }
  return existing;
}

export function loadSavedJamSessions(): LocalJamSessionRecord[] {
  try {
    const raw = localStorage.getItem(SAVED_JAM_SESSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as LocalJamSessionRecord[])
      .filter((s) => Boolean(s && typeof s.id === 'string' && typeof s.dateKey === 'string'))
      .sort((a, b) => (b.updatedAtMs || b.startedAtMs) - (a.updatedAtMs || a.startedAtMs));
  } catch {
    return [];
  }
}

export function saveSavedJamSessions(sessions: LocalJamSessionRecord[]): void {
  try {
    localStorage.setItem(SAVED_JAM_SESSIONS_KEY, JSON.stringify(sessions.slice(0, 120)));
  } catch {
    // Ignore storage quota errors
  }
}

export function upsertSavedJamSession(
  current: LocalJamSessionRecord[],
  record: LocalJamSessionRecord
): LocalJamSessionRecord[] {
  const idx = current.findIndex((s) => s.id === record.id);
  let next: LocalJamSessionRecord[];
  if (idx >= 0) {
    const prev = current[idx];
    // Merge participants uniquely by uid
    const partMap = new Map(prev.participants.map((p) => [p.uid, p]));
    for (const p of record.participants) {
      const existing = partMap.get(p.uid);
      if (!existing || p.role === 'host' || (p.role === 'speaker' && existing.role === 'participant')) {
        partMap.set(p.uid, p);
      }
    }
    // Merge tracks uniquely by id (preserve latest list + any previously seen tracks)
    const trackMap = new Map(prev.tracks.map((t) => [t.id, t]));
    for (const t of record.tracks) {
      trackMap.set(t.id, t);
    }
    const merged: LocalJamSessionRecord = {
      ...prev,
      ...record,
      startedAtMs: Math.min(prev.startedAtMs || record.startedAtMs, record.startedAtMs),
      updatedAtMs: Math.max(prev.updatedAtMs || 0, record.updatedAtMs),
      participants: Array.from(partMap.values()),
      tracks: Array.from(trackMap.values()),
    };
    next = [...current];
    next[idx] = merged;
  } else {
    next = [record, ...current];
  }
  next.sort((a, b) => (b.updatedAtMs || b.startedAtMs) - (a.updatedAtMs || a.startedAtMs));
  saveSavedJamSessions(next);
  return next;
}
