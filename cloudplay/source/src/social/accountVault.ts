import { normalizeFazeHandle } from './types';

export interface StoredAccountProfile {
  id: string;
  kind: 'google' | 'local';
  uid?: string;
  email?: string;
  displayName: string;
  fazeHandle: string;
  photoUrl?: string;
  lastUsedAt: number;
}

const ACCOUNTS_KEY = 'fazer_v08_saved_accounts';
const ACTIVE_ACCOUNT_ID_KEY = 'fazer_v08_active_account_id';

export function loadSavedAccounts(): StoredAccountProfile[] {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as StoredAccountProfile[];
  } catch {
    return [];
  }
}

export function saveSavedAccounts(accounts: StoredAccountProfile[]): void {
  try {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadActiveAccountId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_ACCOUNT_ID_KEY);
  } catch {
    return null;
  }
}

export function saveActiveAccountId(id: string | null): void {
  try {
    if (id) localStorage.setItem(ACTIVE_ACCOUNT_ID_KEY, id);
    else localStorage.removeItem(ACTIVE_ACCOUNT_ID_KEY);
  } catch {
    // Ignore storage quota errors
  }
}

export function upsertGoogleAccount(input: {
  uid: string;
  email?: string | null;
  displayName?: string | null;
  fazeHandle?: string;
  photoUrl?: string | null;
}): StoredAccountProfile[] {
  const existing = loadSavedAccounts();
  const id = `google:${input.uid}`;
  const cleanName = (input.displayName || input.email?.split('@')[0] || 'Listener').trim();
  const fallbackHandle =
    normalizeFazeHandle(input.fazeHandle || cleanName) || `user${input.uid.slice(0, 6).toLowerCase()}`;
  const prev = existing.find((a) => a.id === id);

  const entry: StoredAccountProfile = {
    id,
    kind: 'google',
    uid: input.uid,
    email: input.email || prev?.email || undefined,
    displayName: cleanName,
    fazeHandle: input.fazeHandle ? normalizeFazeHandle(input.fazeHandle) : prev?.fazeHandle || fallbackHandle,
    photoUrl: input.photoUrl || prev?.photoUrl || undefined,
    lastUsedAt: Date.now(),
  };

  const next = [entry, ...existing.filter((a) => a.id !== id)];
  saveSavedAccounts(next);
  saveActiveAccountId(id);
  return next;
}

export function createLocalFazeAccount(username: string): {
  account: StoredAccountProfile;
  accounts: StoredAccountProfile[];
} {
  const cleanName = username.trim() || 'Listener';
  const handle = normalizeFazeHandle(cleanName) || `listener${Date.now().toString(36).slice(-4)}`;
  const id = `local:${handle}`;
  const existing = loadSavedAccounts();
  const account: StoredAccountProfile = {
    id,
    kind: 'local',
    displayName: cleanName,
    fazeHandle: handle,
    lastUsedAt: Date.now(),
  };
  const next = [account, ...existing.filter((a) => a.id !== id)];
  saveSavedAccounts(next);
  saveActiveAccountId(id);
  return { account, accounts: next };
}

export function removeSavedAccount(accountId: string): StoredAccountProfile[] {
  const next = loadSavedAccounts().filter((a) => a.id !== accountId);
  saveSavedAccounts(next);
  if (loadActiveAccountId() === accountId) {
    saveActiveAccountId(next[0]?.id ?? null);
  }
  return next;
}
