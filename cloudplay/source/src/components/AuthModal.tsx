import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  Headphones,
  LogIn,
  LogOut,
  Music2,
  Pencil,
  ShieldAlert,
  Sparkles,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  FirebaseAuthDiagnostic,
  HOSTED_STUDIO_URL,
  isEmbeddedIframe,
  isTauriDesktopHost,
} from '../social/firebase';
import { isOwnerEmail, StoredAccountProfile } from '../social/accountVault';
import {
  MusicalTasteProfile,
  TASTE_DISCOVERY_OPTIONS,
  TASTE_GENRE_OPTIONS,
  TASTE_MOOD_OPTIONS,
} from '../social/tasteProfile';
import { openExternalUrl } from '../utils/tauriWindow';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  user: FirebaseUser | null;
  myFazeHandle: string;
  authError: FirebaseAuthDiagnostic | null;
  savedAccounts: StoredAccountProfile[];
  activeAccount: StoredAccountProfile | null;
  needsCodenamePrompt?: boolean;
  onSaveCodename: (codename: string) => Promise<void> | void;
  tasteProfile: MusicalTasteProfile;
  onSaveTasteProfile: (profile: MusicalTasteProfile, startListeningNow: boolean) => void;
  onSignInGoogle: (loginHint?: string) => Promise<void>;
  onSignInRedirect: (loginHint?: string) => Promise<void>;
  onSignInEmail: (email: string, password: string) => Promise<void>;
  onSignUpEmail: (email: string, password: string, codename?: string) => Promise<void>;
  onSignOut: () => Promise<void>;
  onCreateLocalAccount: (username: string) => void;
  onSwitchAccount: (account: StoredAccountProfile) => void;
  onRemoveAccount: (accountId: string) => void;
  onClearAuthError: () => void;
}

export function AuthModal({
  open,
  onClose,
  user,
  myFazeHandle,
  authError,
  savedAccounts,
  activeAccount,
  needsCodenamePrompt = false,
  onSaveCodename,
  tasteProfile,
  onSaveTasteProfile,
  onSignInGoogle,
  onSignInRedirect,
  onSignInEmail,
  onSignUpEmail,
  onSignOut,
  onCreateLocalAccount,
  onSwitchAccount,
  onRemoveAccount,
  onClearAuthError,
}: AuthModalProps) {
  const [step, setStep] = useState<'taste' | 'account'>('account');
  const [draftTaste, setDraftTaste] = useState<MusicalTasteProfile>(tasteProfile);
  const [localHandle, setLocalHandle] = useState('');
  const [codenameInput, setCodenameInput] = useState('');
  const [editingCodename, setEditingCodename] = useState(false);
  const [emailMode, setEmailMode] = useState<'signin' | 'signup'>('signin');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [emailCodenameInput, setEmailCodenameInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [copiedHost, setCopiedHost] = useState(false);

  const isCloudSignedIn = Boolean(user);
  const hasActiveLocalProfile = !user && Boolean(activeAccount);
  const activeEmail = user?.email || activeAccount?.email || '';
  const activeDisplay =
    activeAccount?.displayName || user?.displayName || activeEmail || 'Listener';
  const activeCodename = activeAccount?.fazeHandle || myFazeHandle || 'listener';

  useEffect(() => {
    if (open) {
      setDraftTaste(tasteProfile);
      setStep('account');
      setCodenameInput(
        needsCodenamePrompt
          ? ''
          : activeAccount?.displayName || activeAccount?.fazeHandle || myFazeHandle || ''
      );
      setEditingCodename(false);
    }
  }, [open, tasteProfile, needsCodenamePrompt, activeAccount?.displayName, activeAccount?.fazeHandle, myFazeHandle]);

  if (!open) return null;

  const toggleTasteGenre = (genre: string) => {
    setDraftTaste((prev) => {
      const exists = prev.genres.includes(genre);
      const nextGenres = exists
        ? prev.genres.filter((g) => g !== genre)
        : [...prev.genres, genre];
      return { ...prev, genres: nextGenres.length > 0 ? nextGenres : [genre] };
    });
  };

  const handleFinishTasteStep = (continueToAccount: boolean) => {
    const finalized: MusicalTasteProfile = {
      ...draftTaste,
      completed: true,
    };
    onSaveTasteProfile(finalized, true);
    if (continueToAccount) {
      setStep('account');
    } else {
      onClose();
    }
  };

  const isTauri = isTauriDesktopHost();
  const inIframe = isEmbeddedIframe();
  const currentHost =
    typeof window !== 'undefined' ? window.location.hostname || window.location.origin : '';

  const handleGooglePopup = (hint?: string) => {
    // Invoke popup synchronously in click handler before React re-renders so browser preserves user gesture
    const promise = onSignInGoogle(hint);
    setBusy(true);
    void promise.finally(() => {
      setBusy(false);
    });
  };

  const handleGoogleRedirect = () => {
    const promise = onSignInRedirect();
    setBusy(true);
    void promise.finally(() => {
      setBusy(false);
    });
  };

  const handleCodenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = codenameInput.trim();
    if (!trimmed) return;
    setBusy(true);
    try {
      await onSaveCodename(trimmed);
      setEditingCodename(false);
    } finally {
      setBusy(false);
    }
  };

  const handleCopyHost = () => {
    const hostToCopy = authError?.currentHost || currentHost;
    if (!hostToCopy) return;
    void navigator.clipboard?.writeText(hostToCopy).then(() => {
      setCopiedHost(true);
      window.setTimeout(() => setCopiedHost(false), 1800);
    });
  };

  const handleCreateLocal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!localHandle.trim()) return;
    onCreateLocalAccount(localHandle.trim());
    setLocalHandle('');
    onClose();
  };

  const handleEmailAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = emailInput.trim();
    if (!cleanEmail || !passwordInput) return;
    setBusy(true);
    try {
      if (emailMode === 'signup') {
        await onSignUpEmail(cleanEmail, passwordInput, emailCodenameInput.trim() || undefined);
      } else {
        await onSignInEmail(cleanEmail, passwordInput);
      }
      setPasswordInput('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[95] bg-black/75 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-[#111318] border border-white/15 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.08] bg-[#14171E] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {step === 'taste' ? (
              <Headphones className="w-4 h-4 text-[#E08E45] shrink-0" />
            ) : (
              <Users className="w-4 h-4 text-[#E08E45] shrink-0" />
            )}
            <div className="min-w-0">
              <h2 className="text-sm font-display font-semibold text-[#F3F4F6] truncate">
                {needsCodenamePrompt
                  ? 'Choose Your UI Codename'
                  : step === 'taste'
                    ? 'What Do You Like to Hear?'
                    : isCloudSignedIn || hasActiveLocalProfile
                      ? 'Account & UI Codename'
                      : 'Sign In & Profiles'}
              </h2>
              <p className="text-[11px] text-[#9CA3AF] truncate">
                {needsCodenamePrompt
                  ? 'First-time sign-in — pick the codename displayed across the UI and Parti room.'
                  : step === 'taste'
                    ? 'Tells the player what to spin automatically for your listening pleasure.'
                    : isCloudSignedIn
                      ? `Signed into Google as ${activeEmail || activeDisplay} · @${activeCodename}`
                      : hasActiveLocalProfile
                        ? `Using local codename @${activeAccount!.fazeHandle}`
                        : 'Sign in with Google or set an instant UI codename profile'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {!needsCodenamePrompt && (
              <button
                type="button"
                onClick={() => setStep((s) => (s === 'taste' ? 'account' : 'taste'))}
                className="px-2.5 py-1 rounded-md bg-[#181B22] border border-white/10 text-[11px] text-[#D1D5DB] hover:text-[#E08E45] hover:border-[#E08E45]/50 transition-colors whitespace-nowrap"
              >
                {step === 'taste' ? 'Account' : 'Musical Taste'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-[#9CA3AF] hover:text-white hover:bg-white/[0.06]"
              aria-label="Close sign in dialog"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto text-xs">
          {needsCodenamePrompt ? (
            /* First-Time Sign-In Codename Setup (skipped automatically for terence.r.daniels@gmail.com) */
            <form onSubmit={(e) => void handleCodenameSubmit(e)} className="space-y-4">
              <div className="rounded-xl bg-[#E08E45]/12 border border-[#E08E45]/40 p-3.5 space-y-1.5">
                <div className="font-semibold text-[#F3F4F6]">
                  Welcome{activeEmail ? `, ${activeEmail}` : ''}!
                </div>
                <p className="text-[11px] text-[#D1D5DB] leading-relaxed">
                  Give yourself a <strong className="text-[#E08E45]">UI Codename</strong> for this
                  first sign-in. It appears on your header badge, avatar nameplate, and room chat.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold text-[#D1D5DB]">
                  Your UI Codename
                </label>
                <div className="flex items-center rounded-lg bg-[#0B0C0E] border border-white/15 focus-within:border-[#E08E45] px-3 py-2">
                  <span className="font-mono text-[#E08E45] mr-1.5">@</span>
                  <input
                    type="text"
                    autoFocus
                    required
                    maxLength={24}
                    value={codenameInput}
                    onChange={(e) => setCodenameInput(e.target.value)}
                    placeholder="e.g. velvetwave, nightowl, nova…"
                    className="flex-1 bg-transparent text-xs text-[#F3F4F6] placeholder-[#4B5563] focus:outline-none font-mono"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="submit"
                  disabled={busy || !codenameInput.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#E08E45] hover:bg-[#EB9F59] text-[#0B0C0E] text-xs font-semibold disabled:opacity-40"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{busy ? 'Saving…' : 'Save Codename & Enter'}</span>
                </button>
              </div>
            </form>
          ) : step === 'taste' ? (
            <div className="space-y-4">
              <div className="rounded-xl bg-[#E08E45]/10 border border-[#E08E45]/35 px-3.5 py-2.5 flex items-start gap-2.5">
                <Sparkles className="w-4 h-4 text-[#E08E45] shrink-0 mt-0.5" />
                <div className="text-[11px] text-[#F3F4F6] leading-relaxed">
                  <strong>For your listening pleasure:</strong> pick your favorite sounds and mood
                  once so the player can queue something right away.
                </div>
              </div>

              {/* Genres Multi-Select */}
              <div className="space-y-2">
                <div className="font-semibold text-[#F3F4F6] flex items-center gap-1.5">
                  <Music2 className="w-3.5 h-3.5 text-[#E08E45]" />
                  <span>1. Pick sounds &amp; genres you enjoy</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {TASTE_GENRE_OPTIONS.map((genre) => {
                    const selected = draftTaste.genres.includes(genre);
                    return (
                      <button
                        key={genre}
                        type="button"
                        onClick={() => toggleTasteGenre(genre)}
                        className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                          selected
                            ? 'bg-[#E08E45] border-[#E08E45] text-[#0B0C0E] font-semibold'
                            : 'bg-[#151821] border-white/10 text-[#D1D5DB] hover:border-white/25'
                        }`}
                      >
                        {genre}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Mood / Energy */}
              <div className="space-y-2">
                <div className="font-semibold text-[#F3F4F6]">2. Typical opening vibe</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {TASTE_MOOD_OPTIONS.map((m) => {
                    const active = draftTaste.mood === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setDraftTaste((prev) => ({ ...prev, mood: m.id }))}
                        className={`p-2.5 rounded-xl border text-left transition-colors ${
                          active
                            ? 'bg-[#E08E45]/15 border-[#E08E45] text-[#F3F4F6]'
                            : 'bg-[#0C0E13] border-white/[0.08] text-[#9CA3AF] hover:text-[#F3F4F6]'
                        }`}
                      >
                        <div className="font-semibold text-[#F3F4F6]">{m.label}</div>
                        <div className="text-[11px] text-[#9CA3AF] mt-0.5">{m.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Discovery Preference */}
              <div className="space-y-2">
                <div className="font-semibold text-[#F3F4F6]">3. What should we queue up first?</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {TASTE_DISCOVERY_OPTIONS.map((d) => {
                    const active = draftTaste.discovery === d.id;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setDraftTaste((prev) => ({ ...prev, discovery: d.id }))}
                        className={`p-2.5 rounded-xl border text-left transition-colors ${
                          active
                            ? 'bg-[#E08E45]/15 border-[#E08E45] text-[#F3F4F6]'
                            : 'bg-[#0C0E13] border-white/[0.08] text-[#9CA3AF] hover:text-[#F3F4F6]'
                        }`}
                      >
                        <div className="font-semibold text-[#F3F4F6]">{d.label}</div>
                        <div className="text-[10px] text-[#9CA3AF] mt-0.5">{d.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Streaming First Checkbox */}
              <label className="flex items-start gap-2.5 rounded-xl bg-[#151821] border border-white/10 p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draftTaste.preferStreamingFirst}
                  onChange={(e) =>
                    setDraftTaste((prev) => ({
                      ...prev,
                      preferStreamingFirst: e.target.checked,
                    }))
                  }
                  className="accent-[#E08E45] w-4 h-4 mt-0.5 shrink-0"
                />
                <div>
                  <div className="font-semibold text-[#F3F4F6]">
                    Start with a song from my streaming library first (then local if available)
                  </div>
                  <div className="text-[11px] text-[#9CA3AF] mt-0.5">
                    Checks connected streaming sources first; falls back to local tracks if needed.
                  </div>
                </div>
              </label>

              {/* Step Actions */}
              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => handleFinishTasteStep(false)}
                  className="px-3.5 py-2 rounded-lg bg-[#181B22] border border-white/10 text-xs font-medium text-[#F3F4F6] hover:border-[#E08E45]/50"
                >
                  Save &amp; Start Playing
                </button>
                <button
                  type="button"
                  onClick={() => handleFinishTasteStep(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#E08E45] hover:bg-[#EB9F59] text-[#0B0C0E] text-xs font-semibold"
                >
                  <span>Save &amp; Back to Account</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Active Session Card (Google Cloud or Local Profile — ALWAYS includes working Sign Out) */}
              {(isCloudSignedIn || hasActiveLocalProfile) && (
                <div
                  className={`rounded-xl p-4 space-y-3 border ${
                    isCloudSignedIn
                      ? 'bg-emerald-500/10 border-emerald-400/35'
                      : 'bg-[#E08E45]/10 border-[#E08E45]/35'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UserCheck
                        className={`w-5 h-5 shrink-0 ${
                          isCloudSignedIn ? 'text-emerald-400' : 'text-[#E08E45]'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-[#F3F4F6] truncate">
                          {isCloudSignedIn ? activeEmail || activeDisplay : activeDisplay}
                        </div>
                        <div
                          className={`text-[11px] font-mono truncate ${
                            isCloudSignedIn ? 'text-emerald-300' : 'text-[#F5CFA0]'
                          }`}
                        >
                          @{activeCodename} · {isCloudSignedIn ? 'Google Cloud Synced' : 'Local Profile'}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setCodenameInput(activeAccount?.displayName || activeCodename);
                          setEditingCodename((v) => !v);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#181B22] border border-white/10 text-[#D1D5DB] hover:text-white"
                        title="Edit your UI codename"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Codename</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void onSignOut()}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#181B22] border border-white/10 text-[#D1D5DB] hover:text-white hover:border-red-400/50"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  </div>

                  {editingCodename && (
                    <form
                      onSubmit={(e) => void handleCodenameSubmit(e)}
                      className="flex items-center gap-2 pt-2 border-t border-white/10"
                    >
                      <div className="flex-1 flex items-center rounded-lg bg-[#0B0C0E] border border-white/15 focus-within:border-[#E08E45] px-2.5 py-1.5">
                        <span className="font-mono text-[#E08E45] mr-1">@</span>
                        <input
                          type="text"
                          autoFocus
                          maxLength={24}
                          value={codenameInput}
                          onChange={(e) => setCodenameInput(e.target.value)}
                          placeholder="New UI codename…"
                          className="flex-1 bg-transparent text-xs text-[#F3F4F6] placeholder-[#4B5563] focus:outline-none font-mono"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={busy || !codenameInput.trim()}
                        className="px-3 py-1.5 rounded-lg bg-[#E08E45] text-[#0B0C0E] font-semibold hover:bg-[#EB9F59] disabled:opacity-40"
                      >
                        Save
                      </button>
                    </form>
                  )}
                </div>
              )}

              {/* Cloud Sign-In (Email & Password works natively inside Desktop App + Google Sign-In) */}
              {!isCloudSignedIn && (
                <div className="space-y-3">
                  {/* Email & Password Firebase Cloud Sign-In (Works 100% natively in Desktop App without popups) */}
                  <div className="rounded-xl bg-[#151821] border border-white/[0.08] p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-[#F3F4F6]">
                        1. Cloud Account (Email &amp; Password)
                      </div>
                      <div className="inline-flex rounded-lg bg-[#0B0C0E] border border-white/10 p-0.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setEmailMode('signin')}
                          className={`px-2 py-0.5 rounded-md transition-colors ${
                            emailMode === 'signin'
                              ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                              : 'text-[#9CA3AF] hover:text-white'
                          }`}
                        >
                          Sign In
                        </button>
                        <button
                          type="button"
                          onClick={() => setEmailMode('signup')}
                          className={`px-2 py-0.5 rounded-md transition-colors ${
                            emailMode === 'signup'
                              ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                              : 'text-[#9CA3AF] hover:text-white'
                          }`}
                        >
                          Create Account
                        </button>
                      </div>
                    </div>
                    <p className="text-[11px] text-[#9CA3AF] leading-relaxed">
                      Works directly inside the Windows desktop app and browser with full cloud sync &amp; live Jams — no popup required.
                    </p>
                    <form onSubmit={(e) => void handleEmailAuthSubmit(e)} className="space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="email"
                          required
                          autoComplete="email"
                          value={emailInput}
                          onChange={(e) => setEmailInput(e.target.value)}
                          placeholder="Email address…"
                          className="rounded-lg bg-[#0B0C0E] border border-white/15 focus:border-[#E08E45] px-2.5 py-2 text-xs text-[#F3F4F6] placeholder-[#4B5563] focus:outline-none"
                        />
                        <input
                          type="password"
                          required
                          minLength={6}
                          autoComplete={emailMode === 'signup' ? 'new-password' : 'current-password'}
                          value={passwordInput}
                          onChange={(e) => setPasswordInput(e.target.value)}
                          placeholder="Password (6+ chars)…"
                          className="rounded-lg bg-[#0B0C0E] border border-white/15 focus:border-[#E08E45] px-2.5 py-2 text-xs text-[#F3F4F6] placeholder-[#4B5563] focus:outline-none"
                        />
                      </div>
                      {emailMode === 'signup' && (
                        <div className="flex items-center rounded-lg bg-[#0B0C0E] border border-white/15 focus-within:border-[#E08E45] px-2.5 py-1.5">
                          <span className="font-mono text-[#E08E45] mr-1">@</span>
                          <input
                            type="text"
                            maxLength={24}
                            value={emailCodenameInput}
                            onChange={(e) => setEmailCodenameInput(e.target.value)}
                            placeholder="Optional UI codename…"
                            className="flex-1 bg-transparent text-xs text-[#F3F4F6] placeholder-[#4B5563] focus:outline-none font-mono"
                          />
                        </div>
                      )}
                      <button
                        type="submit"
                        disabled={busy || !emailInput.trim() || passwordInput.length < 6}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] transition-colors disabled:opacity-45"
                      >
                        <LogIn className="w-3.5 h-3.5" />
                        <span>
                          {busy
                            ? 'Signing in…'
                            : emailMode === 'signup'
                              ? 'Create Cloud Account'
                              : 'Sign In with Email'}
                        </span>
                      </button>
                    </form>
                  </div>

                  {/* Google OAuth Sign-In */}
                  <div className="rounded-xl bg-[#151821] border border-white/[0.08] p-4 space-y-2.5">
                    <div className="font-semibold text-[#F3F4F6]">
                      2. Sign In with Google
                    </div>
                    <p className="text-[11px] text-[#9CA3AF] leading-relaxed">
                      {isTauri
                        ? 'Windows WebView2 blocks Google OAuth popups on tauri.localhost. Use Email & Password above right inside the app, or open the live web studio in Chrome/Edge.'
                        : inIframe
                          ? 'Sign in with Google for cloud sync & live Jams. First-time users will pick a UI codename right after signing in.'
                          : 'Sign in with Google to sync cloud profiles and live Jams. First-time sign-ins choose a UI codename.'}
                    </p>

                    <div className="flex flex-wrap items-center gap-2">
                      {!isTauri ? (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleGooglePopup()}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#1E2430] border border-[#E08E45]/60 text-[#E08E45] hover:bg-[#E08E45] hover:text-[#0B0C0E] transition-colors disabled:opacity-50"
                          >
                            <LogIn className="w-3.5 h-3.5" />
                            <span>{busy ? 'Opening Google…' : 'Sign In with Google'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleGoogleRedirect()}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#1C212C] border border-white/10 text-[#E5E7EB] hover:text-white disabled:opacity-50"
                          >
                            <span>Redirect Sign-In</span>
                          </button>
                          {inIframe && (
                            <a
                              href={window.location.href}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#1C212C] border border-[#E08E45]/45 text-[#E08E45] hover:bg-[#E08E45]/15"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>Open Full Tab</span>
                            </a>
                          )}
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => void openExternalUrl(HOSTED_STUDIO_URL)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#1E2430] border border-[#E08E45]/60 text-[#E08E45] hover:bg-[#E08E45] hover:text-[#0B0C0E] transition-colors"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Open Web Studio in Chrome / Edge</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleGooglePopup()}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#1C212C] border border-white/10 text-[#D1D5DB] hover:text-white"
                          >
                            <span>Try In-App Popup</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Live Error Diagnostic Card */}
              {authError && !user && (
                <div className="rounded-xl bg-[#261614] border border-red-500/40 p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 text-red-200 font-semibold">
                      <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
                      <span>{authError.title}</span>
                      <span className="font-mono text-[10px] text-red-300/80">
                        ({authError.code})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={onClearAuthError}
                      className="text-red-300/70 hover:text-white"
                      aria-label="Dismiss auth error"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-[11px] text-red-100/85 leading-relaxed">{authError.detail}</p>
                  <p className="text-[11px] text-amber-200/90 leading-relaxed">
                    {authError.actionHint}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {inIframe && (
                      <a
                        href={window.location.href}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#E08E45] text-[#0B0C0E] text-[11px] font-semibold"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Open in Full Tab for Google Sign-In</span>
                      </a>
                    )}
                    {authError.currentHost && (
                      <button
                        type="button"
                        onClick={handleCopyHost}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-black/35 border border-white/15 text-[11px] font-mono text-[#F3F4F6] hover:border-white/30"
                      >
                        {copiedHost ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3 text-[#9CA3AF]" />
                        )}
                        <span>{copiedHost ? 'Copied!' : authError.currentHost}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Instant Local UI Codename Profile / Switcher */}
              <div className="rounded-xl bg-[#151821] border border-white/[0.08] p-4 space-y-3">
                <div className="font-semibold text-[#F3F4F6]">
                  {isCloudSignedIn || hasActiveLocalProfile
                    ? 'Switch or Add UI Codename Profile'
                    : '3. Instant UI Codename Profile'}
                </div>
                <form onSubmit={handleCreateLocal} className="flex items-center gap-2">
                  <div className="flex-1 flex items-center rounded-lg bg-[#0B0C0E] border border-white/15 focus-within:border-[#E08E45] px-2.5 py-1.5">
                    <span className="font-mono text-[#E08E45] mr-1">@</span>
                    <input
                      type="text"
                      maxLength={24}
                      value={localHandle}
                      onChange={(e) => setLocalHandle(e.target.value)}
                      placeholder="Enter a UI codename…"
                      className="flex-1 bg-transparent text-xs text-[#F3F4F6] placeholder-[#4B5563] focus:outline-none font-mono"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={!localHandle.trim()}
                    className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#1E2430] border border-[#E08E45]/60 text-[#E08E45] hover:bg-[#E08E45] hover:text-[#0B0C0E] transition-colors disabled:opacity-40 whitespace-nowrap"
                  >
                    Use Codename
                  </button>
                </form>

                {savedAccounts.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
                    <div className="text-[11px] text-[#9CA3AF]">Saved Profiles on This Device</div>
                    <div className="flex flex-wrap gap-1.5">
                      {savedAccounts.map((acc) => {
                        const isCurrent = activeAccount?.id === acc.id;
                        const isCurrentCloud = Boolean(user && acc.uid === user.uid);
                        return (
                          <div
                            key={acc.id}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border ${
                              isCurrent
                                ? 'bg-[#E08E45]/15 border-[#E08E45]/60 text-[#F3F4F6]'
                                : 'bg-[#0B0C0E] border-white/10 text-[#9CA3AF]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                onSwitchAccount(acc);
                                onClose();
                              }}
                              className="flex items-center gap-1 hover:text-white"
                            >
                              <span className="font-mono text-[#E08E45]">@{acc.fazeHandle}</span>
                              <span className="text-[10px] text-[#6B7280]">
                                ({acc.kind === 'google' ? 'Google' : 'Local'})
                              </span>
                            </button>
                            {!isCurrentCloud && (
                              <button
                                type="button"
                                onClick={() => onRemoveAccount(acc.id)}
                                className="text-[#6B7280] hover:text-red-400 ml-0.5"
                                title="Remove saved profile"
                              >
                                ×
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
