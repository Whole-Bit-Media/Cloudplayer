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

export const OWNER_EMAIL = 'terence.r.daniels@gmail.com';
const LEGACY_OWNER_PREAUTH_ID = `owner:${OWNER_EMAIL}`;

const ACCOUNTS_KEY = 'fazer_v08_saved_accounts';
const ACTIVE_ACCOUNT_ID_KEY = 'fazer_v08_active_account_id';
const CODENAME_CONFIRMED_KEY = 'fazer_v08_codename_confirmed_v1';

export function isOwnerEmail(email?: string | null): boolean {
  return (email || '').trim().toLowerCase() === OWNER_EMAIL;
}

export function loadSavedAccounts(): StoredAccountProfile[] {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // Purge any legacy auto-seeded owner placeholder so no visitor is falsely logged in as the owner
    const cleaned = (parsed as StoredAccountProfile[]).filter(
      (acc) => acc.id !== LEGACY_OWNER_PREAUTH_ID
    );
    if (cleaned.length !== parsed.length) {
      saveSavedAccounts(cleaned);
    }
    return cleaned;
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
    const id = localStorage.getItem(ACTIVE_ACCOUNT_ID_KEY);
    if (id === LEGACY_OWNER_PREAUTH_ID) {
      localStorage.removeItem(ACTIVE_ACCOUNT_ID_KEY);
      return null;
    }
    return id;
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

function loadConfirmedCodenameKeys(): string[] {
  try {
    const raw = localStorage.getItem(CODENAME_CONFIRMED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as string[]) : [];
  } catch {
    return [];
  }
}

export function hasConfirmedCodename(key: string, email?: string | null): boolean {
  if (isOwnerEmail(email)) return true;
  if (!key) return false;
  return loadConfirmedCodenameKeys().includes(key);
}

export function markCodenameConfirmed(key: string): void {
  if (!key) return;
  try {
    const existing = loadConfirmedCodenameKeys();
    if (!existing.includes(key)) {
      localStorage.setItem(CODENAME_CONFIRMED_KEY, JSON.stringify([...existing, key]));
    }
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
  const isOwner = isOwnerEmail(input.email);
  const cleanName = (input.displayName || input.email?.split('@')[0] || 'Listener').trim();
  const fallbackHandle =
    normalizeFazeHandle(input.fazeHandle || (isOwner ? 'terence' : cleanName)) ||
    `user${input.uid.slice(0, 6).toLowerCase()}`;
  const prev = existing.find((a) => a.id === id);

  const entry: StoredAccountProfile = {
    id,
    kind: 'google',
    uid: input.uid,
    email: input.email || prev?.email || undefined,
    displayName: prev?.displayName || cleanName,
    fazeHandle: input.fazeHandle
      ? normalizeFazeHandle(input.fazeHandle)
      : prev?.fazeHandle || fallbackHandle,
    photoUrl: input.photoUrl || prev?.photoUrl || undefined,
    lastUsedAt: Date.now(),
  };

  const next = [entry, ...existing.filter((a) => a.id !== id)];
  saveSavedAccounts(next);
  saveActiveAccountId(id);
  if (isOwner) {
    markCodenameConfirmed(input.uid);
    markCodenameConfirmed(id);
  }
  return next;
}

export function updateAccountCodename(
  accountId: string,
  codename: string
): { account: StoredAccountProfile | null; accounts: StoredAccountProfile[] } {
  const trimmed = codename.trim();
  const handle = normalizeFazeHandle(trimmed);
  if (!trimmed || !handle) {
    return { account: null, accounts: loadSavedAccounts() };
  }
  const existing = loadSavedAccounts();
  let updatedAccount: StoredAccountProfile | null = null;
  const next = existing.map((acc) => {
    if (acc.id !== accountId) return acc;
    updatedAccount = {
      ...acc,
      displayName: trimmed,
      fazeHandle: handle,
      lastUsedAt: Date.now(),
    };
    return updatedAccount;
  });
  if (updatedAccount) {
    saveSavedAccounts(next);
    markCodenameConfirmed(accountId);
    if ((updatedAccount as StoredAccountProfile).uid) {
      markCodenameConfirmed((updatedAccount as StoredAccountProfile).uid!);
    }
  }
  return { account: updatedAccount, accounts: next };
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
  markCodenameConfirmed(id);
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
