import { useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  LogIn,
  LogOut,
  ShieldAlert,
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
import { StoredAccountProfile } from '../social/accountVault';
import { openExternalUrl } from '../utils/tauriWindow';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  user: FirebaseUser | null;
  myFazeHandle: string;
  authError: FirebaseAuthDiagnostic | null;
  savedAccounts: StoredAccountProfile[];
  activeAccount: StoredAccountProfile | null;
  onSignInGoogle: (loginHint?: string) => Promise<void>;
  onSignInRedirect: (loginHint?: string) => Promise<void>;
  onSignInEmail: (email: string, password: string) => Promise<void>;
  onSignUpEmail: (email: string, password: string, displayName?: string) => Promise<void>;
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
  const [localHandle, setLocalHandle] = useState('');
  const [emailMode, setEmailMode] = useState<'signin' | 'signup'>('signin');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [copiedHost, setCopiedHost] = useState(false);

  if (!open) return null;

  const isTauri = isTauriDesktopHost();
  const inIframe = isEmbeddedIframe();
  const currentHost =
    typeof window !== 'undefined' ? window.location.hostname || window.location.origin : '';

  const handleGooglePopup = async () => {
    setBusy(true);
    try {
      await onSignInGoogle();
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleRedirect = async () => {
    setBusy(true);
    try {
      await onSignInRedirect();
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailInput.trim() || passwordInput.length < 6) return;
    setBusy(true);
    try {
      if (emailMode === 'signup') {
        await onSignUpEmail(emailInput.trim(), passwordInput, displayNameInput.trim() || undefined);
      } else {
        await onSignInEmail(emailInput.trim(), passwordInput);
      }
      setPasswordInput('');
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

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-[#111318] border border-white/15 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.08] bg-[#14171E] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Users className="w-4 h-4 text-[#E08E45]" />
            <div>
              <h2 className="text-sm font-display font-semibold text-[#F3F4F6]">
                Sign In &amp; FAZE Accounts
              </h2>
              <p className="text-[11px] text-[#9CA3AF]">
                {user
                  ? `Signed into Cloud as @${myFazeHandle || user.displayName || 'Listener'}`
                  : activeAccount
                    ? `Using local FAZE profile @${activeAccount.fazeHandle}`
                    : 'Sign in with Email or Google for live Jams & streaming, or use a local @FAZE profile'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#9CA3AF] hover:text-white hover:bg-white/[0.06]"
            aria-label="Close sign in dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto text-xs">
          {/* Active Cloud Session Card */}
          {user ? (
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/35 p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <UserCheck className="w-5 h-5 text-emerald-400 shrink-0" />
                <div className="min-w-0">
                  <div className="font-semibold text-[#F3F4F6] truncate">
                    {user.displayName || user.email || 'Signed-in User'}
                  </div>
                  <div className="text-[11px] text-emerald-300 font-mono truncate">
                    @{myFazeHandle} · Online &amp; Cloud Synced
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  void onSignOut();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#181B22] border border-white/10 text-[#D1D5DB] hover:text-white shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          ) : (
            <>
              {/* Email & Password Cloud Sign-In (works everywhere including Desktop MSI & iframe!) */}
              <div className="rounded-xl bg-[#151821] border border-white/[0.08] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-semibold text-[#F3F4F6]">
                    1. Email &amp; Password (Works on Desktop MSI &amp; Web)
                  </div>
                  <div className="inline-flex rounded-md bg-[#0B0C0E] border border-white/10 p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setEmailMode('signin')}
                      className={`px-2 py-0.5 rounded ${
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
                      className={`px-2 py-0.5 rounded ${
                        emailMode === 'signup'
                          ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                          : 'text-[#9CA3AF] hover:text-white'
                      }`}
                    >
                      Create Account
                    </button>
                  </div>
                </div>

                <form onSubmit={(e) => void handleEmailSubmit(e)} className="space-y-2">
                  {emailMode === 'signup' && (
                    <input
                      type="text"
                      value={displayNameInput}
                      onChange={(e) => setDisplayNameInput(e.target.value)}
                      placeholder="Display name / @FAZE handle (optional)"
                      className="w-full rounded-lg bg-[#0B0C0E] border border-white/15 px-3 py-1.5 text-xs text-[#F3F4F6] placeholder-[#4B5563] focus:outline-none focus:border-[#E08E45]"
                    />
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="email"
                      required
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder="Email address"
                      className="rounded-lg bg-[#0B0C0E] border border-white/15 px-3 py-1.5 text-xs text-[#F3F4F6] placeholder-[#4B5563] focus:outline-none focus:border-[#E08E45]"
                    />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={passwordInput}
                      onChange={(e) => setPasswordInput(e.target.value)}
                      placeholder="Password (6+ chars)"
                      className="rounded-lg bg-[#0B0C0E] border border-white/15 px-3 py-1.5 text-xs text-[#F3F4F6] placeholder-[#4B5563] focus:outline-none focus:border-[#E08E45]"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="text-[10px] text-[#6B7280]">
                      Zero popups — requires Email/Password enabled in Firebase Auth.
                    </span>
                    <button
                      type="submit"
                      disabled={busy || !emailInput.trim() || passwordInput.length < 6}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] disabled:opacity-40 whitespace-nowrap"
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      <span>
                        {busy
                          ? 'Working…'
                          : emailMode === 'signup'
                            ? 'Create Cloud Account'
                            : 'Sign In'}
                      </span>
                    </button>
                  </div>
                </form>
              </div>

              {/* Google Sign-In */}
              <div className="rounded-xl bg-[#151821] border border-white/[0.08] p-4 space-y-2.5">
                <div className="font-semibold text-[#F3F4F6]">
                  2. Google Sign-In (Full Browser Tab)
                </div>
                <p className="text-[11px] text-[#9CA3AF] leading-relaxed">
                  {isTauri
                    ? 'Windows WebView2 blocks Google OAuth popups on tauri.localhost. Use Email & Password above inside the desktop app, or open FAZER in Chrome/Edge.'
                    : inIframe
                      ? 'Inside an embedded preview frame, browsers often block Google popups — open in a full tab for 1-click Google Sign-In.'
                      : 'Sign in with Google to go online, alert other FAZE users, and sync public playlists to the Proxy Vine.'}
                </p>

                <div className="flex flex-wrap items-center gap-2">
                  {!isTauri ? (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleGooglePopup()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#1C212C] border border-[#E08E45]/50 text-[#E08E45] hover:bg-[#E08E45] hover:text-[#0B0C0E] transition-colors disabled:opacity-50"
                      >
                        <LogIn className="w-3.5 h-3.5" />
                        <span>{busy ? 'Opening Google…' : 'Sign In with Google'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleGoogleRedirect()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#1C212C] border border-white/10 text-[#E5E7EB] hover:text-white disabled:opacity-50"
                      >
                        <span>Redirect Sign-In</span>
                      </button>
                      {inIframe && (
                        <a
                          href={window.location.href}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#1C212C] border border-[#E08E45]/45 text-[#E08E45] hover:bg-[#E08E45]/15"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Open in Full Tab</span>
                        </a>
                      )}
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => void openExternalUrl(HOSTED_STUDIO_URL)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#1C212C] border border-[#E08E45]/50 text-[#E08E45] hover:bg-[#E08E45] hover:text-[#0B0C0E] transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Open in Chrome / Edge</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleGooglePopup()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#1C212C] border border-white/10 text-[#D1D5DB] hover:text-white"
                      >
                        <span>Try In-App Popup</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            </>
          )}

          {/* Live Error Diagnostic Card */}
          {authError && !user && (
            <div className="rounded-xl bg-[#261614] border border-red-500/40 p-3.5 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 text-red-200 font-semibold">
                  <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
                  <span>{authError.title}</span>
                  <span className="font-mono text-[10px] text-red-300/80">({authError.code})</span>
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
              <p className="text-[11px] text-amber-200/90 leading-relaxed">{authError.actionHint}</p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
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
                {authError.consoleUrl && (
                  <a
                    href={authError.consoleUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-red-500/20 border border-red-400/40 text-[11px] text-red-100 hover:bg-red-500/30"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Open Firebase Auth Settings</span>
                  </a>
                )}
              </div>
            </div>
          )}

          {/* Option 3: Instant Local @FAZE Profile */}
          <div className="rounded-xl bg-[#151821] border border-white/[0.08] p-4 space-y-3">
            <div className="font-semibold text-[#F3F4F6]">
              3. Instant @FAZE Profile (Offline &amp; Local Library)
            </div>
            <form onSubmit={handleCreateLocal} className="flex items-center gap-2">
              <div className="flex-1 flex items-center rounded-lg bg-[#0B0C0E] border border-white/15 focus-within:border-[#E08E45] px-2.5 py-1.5">
                <span className="font-mono text-[#E08E45] mr-1">@</span>
                <input
                  type="text"
                  value={localHandle}
                  onChange={(e) => setLocalHandle(e.target.value)}
                  placeholder="Enter your FAZE username…"
                  className="flex-1 bg-transparent text-xs text-[#F3F4F6] placeholder-[#4B5563] focus:outline-none font-mono"
                />
              </div>
              <button
                type="submit"
                disabled={!localHandle.trim()}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#1E2430] border border-[#E08E45]/60 text-[#E08E45] hover:bg-[#E08E45] hover:text-[#0B0C0E] transition-colors disabled:opacity-40 whitespace-nowrap"
              >
                Use @FAZE Profile
              </button>
            </form>

            {savedAccounts.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
                <div className="text-[11px] text-[#9CA3AF]">Saved Profiles on This Device</div>
                <div className="flex flex-wrap gap-1.5">
                  {savedAccounts.map((acc) => {
                    const isCurrent = activeAccount?.id === acc.id;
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
                            if (acc.kind === 'local') onClose();
                          }}
                          className="flex items-center gap-1 hover:text-white"
                        >
                          <span className="font-mono text-[#E08E45]">@{acc.fazeHandle}</span>
                          <span className="text-[10px] text-[#6B7280]">
                            ({acc.kind === 'google' ? 'Google' : 'Local'})
                          </span>
                        </button>
                        {savedAccounts.length > 1 && (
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
        </div>
      </div>
    </div>
  );
}
