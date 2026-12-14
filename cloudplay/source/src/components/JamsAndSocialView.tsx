import { useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  CalendarClock,
  ExternalLink,
  Globe,
  ListMusic,
  Lock,
  LogIn,
  LogOut,
  Play,
  Plus,
  Radio,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Users,
  Volume2,
} from 'lucide-react';
import { announceParticipantArrival } from '../social/safety';
import { FirebaseAuthDiagnostic, HOSTED_STUDIO_URL } from '../social/firebase';
import { StoredAccountProfile } from '../social/accountVault';
import {
  FazeShareDoc,
  JamMessageDoc,
  JamQueueItemDoc,
  JamRoomDoc,
  LocalJamSessionRecord,
  normalizeFazeHandle,
  PresenceStatus,
  PublicProfileDoc,
  SocialUserSettings,
  VinePlaylistDoc,
} from '../social/types';
import { IAudioEngine } from '../audio/types';
import { computeMatchKey } from '../sources/match';
import { Track } from '../sources/types';
import { HistoryEntry, PlaylistVisibility, SavedPlaylist } from '../storage/stores';
import { isRunningInTauri, openExternalUrl } from '../utils/tauriWindow';
import { ChemWorld3DView } from './ChemWorld3DView';
import { JamKratesWorkspace, LocalSessionMessage } from './JamKratesWorkspace';
import { MixProxyDatapanView } from './MixProxyDatapanView';
import { SessionsTabView } from './SessionsTabView';
import { SoloDaysView } from './SoloDaysView';

interface JamsAndSocialViewProps {
  brandName?: string;
  audio: IAudioEngine;
  user: User | null;
  authReady: boolean;
  authError: FirebaseAuthDiagnostic | null;
  myProfile: PublicProfileDoc | null;
  myFazeHandle: string;
  publicProfiles: PublicProfileDoc[];
  jams: JamRoomDoc[];
  activeJam: JamRoomDoc | null;
  jamQueue: JamQueueItemDoc[];
  jamMessages: JamMessageDoc[];
  localJamQueue: JamQueueItemDoc[];
  localSessionMessages: LocalSessionMessage[];
  savedJamSessions: LocalJamSessionRecord[];
  soloOpenDays: string[];
  historyEntries: HistoryEntry[];
  fazeInbox: FazeShareDoc[];
  fazeSent: FazeShareDoc[];
  catalog: Track[];
  currentTrack: Track | null;
  settings: SocialUserSettings;
  savedPlaylists: SavedPlaylist[];
  vinePlaylists: VinePlaylistDoc[];
  savedAccounts: StoredAccountProfile[];
  activeAccount: StoredAccountProfile | null;
  onSignIn: (loginHint?: string) => Promise<void>;
  onSignInRedirect: (loginHint?: string) => Promise<void>;
  onClearAuthError: () => void;
  onSignOut: () => Promise<void>;
  onSwitchAccount: (account: StoredAccountProfile) => void;
  onCreateLocalAccount: (username: string) => void;
  onRemoveAccount: (accountId: string) => void;
  onSelectJam: (jamId: string | null) => void;
  onUpdateStatus: (status: PresenceStatus) => void;
  onUpdateProfileMeta: (patch: {
    bio?: string;
    siteUrl?: string;
    dayMood?: string;
    fazeHandle?: string;
    musicPreference?: string;
    proxyArea?: string;
  }) => void;
  onUpdateSocialSettings: (patch: Partial<SocialUserSettings>) => void;
  onAddLocalQueueItem: (item: JamQueueItemDoc) => void;
  onToggleLocalQueueGreyedOut: (itemId: string) => void;
  onRemoveLocalQueueItem: (itemId: string) => void;
  onUpvoteLocalQueueItem: (itemId: string) => void;
  onAddLocalSessionMessage: (msg: LocalSessionMessage) => void;
  onOpenFazeShare: (share: FazeShareDoc) => void;
  onDeleteFazeShare: (shareId: string) => void;
  onPlayTrack: (track: Track, contextList?: Track[]) => void;
  onAuditionTrack: (track: Track) => void;
  onPlayJamTrack: (track: Track, attachedMessage?: string, queueTracks?: Track[]) => void;
  onPlayPlaylistTracks: (tracks: Track[]) => void;
  onUsePlaylistAsQueue: (playlist: SavedPlaylist) => void;
  onTogglePlaylistVisibility: (playlistId: string, visibility: PlaylistVisibility) => void;
  onCreatePlaylistFromTracks: (name: string, tracks: Track[]) => void;
  onAddTracksToPlaylist: (playlistId: string, tracks: Track[]) => void;
  onSendTracksToFaze: (tracks: Track[]) => void;
  onLoopSelectionInfinitely: (tracks: Track[]) => void;
  onOpenSettings: () => void;
  onOpenProxyRoom: (profile?: PublicProfileDoc) => void;
  onOpenWindowStream?: () => void;
  windowStreamActive?: boolean;
  windowStreamRecording?: boolean;
  onNotify: (msg: string, tone?: 'info' | 'warning' | 'error') => void;
}

type SocialSubtab = 'jams' | 'proxy' | 'chem3d' | 'drops' | 'solo' | 'sessions' | 'people';

const STATUS_META: Record<PresenceStatus, { label: string; dot: string }> = {
  here: { label: 'Here', dot: 'bg-emerald-400' },
  busy: { label: 'Busy', dot: 'bg-amber-400' },
  gone: { label: 'Gone', dot: 'bg-zinc-500' },
  bot: { label: 'AI Bot', dot: 'bg-cyan-400' },
};

export function JamsAndSocialView({
  audio,
  user,
  authReady,
  authError,
  myProfile,
  myFazeHandle,
  publicProfiles,
  jams,
  activeJam,
  jamQueue,
  jamMessages,
  localJamQueue,
  localSessionMessages,
  savedJamSessions,
  soloOpenDays,
  historyEntries,
  fazeInbox,
  fazeSent,
  catalog,
  currentTrack,
  settings,
  savedPlaylists,
  vinePlaylists,
  savedAccounts,
  activeAccount,
  onSignIn,
  onSignInRedirect,
  onClearAuthError,
  onSignOut,
  onSwitchAccount,
  onCreateLocalAccount,
  onRemoveAccount,
  onSelectJam,
  onUpdateStatus,
  onUpdateProfileMeta,
  onUpdateSocialSettings,
  onAddLocalQueueItem,
  onToggleLocalQueueGreyedOut,
  onRemoveLocalQueueItem,
  onUpvoteLocalQueueItem,
  onAddLocalSessionMessage,
  onOpenFazeShare,
  onDeleteFazeShare,
  onPlayTrack,
  onAuditionTrack,
  onPlayJamTrack,
  onPlayPlaylistTracks,
  onUsePlaylistAsQueue,
  onTogglePlaylistVisibility,
  onCreatePlaylistFromTracks,
  onAddTracksToPlaylist,
  onSendTracksToFaze,
  onLoopSelectionInfinitely,
  onOpenSettings,
  onOpenProxyRoom,
  onOpenWindowStream,
  windowStreamActive,
  windowStreamRecording,
  onNotify,
}: JamsAndSocialViewProps) {
  const [subtab, setSubtab] = useState<SocialSubtab>('jams');
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showAccountsPanel, setShowAccountsPanel] = useState(false);
  const [newLocalAccountName, setNewLocalAccountName] = useState('');
  const [quickSignupHandle, setQuickSignupHandle] = useState('');
  const [handleDraft, setHandleDraft] = useState(myFazeHandle);
  const isTauriDesktop = isRunningInTauri();

  // Profile MC Bio foldout
  const [bioDraft, setBioDraft] = useState(myProfile?.bio ?? '');
  const [siteDraft, setSiteDraft] = useState(myProfile?.siteUrl ?? '');
  const [moodDraft, setMoodDraft] = useState(myProfile?.dayMood ?? '');
  const [editingBio, setEditingBio] = useState(false);

  const announcedJamRef = useRef<string | null>(null);

  useEffect(() => {
    if (myProfile) {
      setBioDraft(myProfile.bio);
      setSiteDraft(myProfile.siteUrl);
      setMoodDraft(myProfile.dayMood);
    }
    setHandleDraft(myFazeHandle);
  }, [myProfile?.uid, myFazeHandle]);

  // Trigger MC Announcer once when entering a live Jam with sound on
  useEffect(() => {
    if (!activeJam || !user || activeJam.status === 'ghost-train') return;
    if (announcedJamRef.current === activeJam.id) return;
    announcedJamRef.current = activeJam.id;

    if (settings.mcAnnouncerEnabled) {
      void announceParticipantArrival({
        displayName: myProfile?.displayName || user.displayName || 'Listener',
        bio: myProfile?.bio,
        siteUrl: myProfile?.siteUrl,
        dayMood: myProfile?.dayMood,
        jamTitle: activeJam.title,
        speakAudio: true,
      }).then((script) => {
        onNotify(`MC: ${script}`);
      });
    }
  }, [activeJam?.id, user?.uid, settings.mcAnnouncerEnabled]);

  // "We both heard the same song today" matches
  const sameSongMatches = useMemo(() => {
    if (!currentTrack) return [];
    const mk = currentTrack.matchKey || computeMatchKey(currentTrack.title, currentTrack.artist).key;
    if (!mk) return [];
    return publicProfiles.filter(
      (p) => p.uid !== user?.uid && p.nowPlayingMatchKey && p.nowPlayingMatchKey === mk
    );
  }, [publicProfiles, currentTrack, user?.uid]);

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#0B0C0E]">
      {/* Top Social Bar */}
      <div className="px-3 sm:px-7 py-2.5 sm:py-3.5 border-b border-white/[0.07] bg-[#0D0F13] flex flex-wrap items-center justify-between gap-2.5 sm:gap-4 shrink-0">
        <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar max-w-full">
          {(
            [
              ['jams', 'Jams & Krates'],
              ['proxy', 'Mix Proxy'],
              ['chem3d', 'Chem World 3D'],
              ['drops', `FAZE Drops${fazeInbox.length > 0 ? ` (${fazeInbox.length})` : ''}`],
              ['people', 'Proxy Vine & Rooms'],
              ['sessions', 'Sessions'],
              ['solo', 'Solo'],
            ] as Array<[SocialSubtab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubtab(id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                subtab === id
                  ? 'bg-[#1D212B] text-[#F3F4F6] border border-white/10'
                  : 'text-[#9CA3AF] hover:text-[#F3F4F6] border border-transparent'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {user && myProfile && (
            <div className="flex items-center gap-1.5 bg-[#14171F] border border-white/[0.08] rounded-md px-2.5 py-1">
              <span
                className={`w-2 h-2 rounded-full ${STATUS_META[myProfile.status].dot}`}
                aria-hidden="true"
              />
              <select
                value={myProfile.status}
                onChange={(e) => onUpdateStatus(e.target.value as PresenceStatus)}
                aria-label="Presence status light"
                className="bg-transparent text-xs text-[#D1D5DB] focus:outline-none cursor-pointer"
              >
                <option value="here" className="bg-[#111318]">Here</option>
                <option value="busy" className="bg-[#111318]">Busy</option>
                <option value="gone" className="bg-[#111318]">Gone</option>
                <option value="bot" className="bg-[#111318]">AI Bot</option>
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#181B22] border border-white/10 text-[#D1D5DB] hover:text-white transition-colors"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#E08E45]" />
            <span>Settings</span>
          </button>

          <button
            type="button"
            onClick={() => setShowAccountsPanel((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#181B22] border border-white/10 text-[#F3F4F6] hover:border-[#E08E45]/60 transition-colors whitespace-nowrap"
            title="Switch between multiple signed-in Google or FAZE accounts"
          >
            <Users className="w-3.5 h-3.5 text-[#E08E45]" />
            <span>
              {activeAccount ? `FAZE:${activeAccount.fazeHandle}` : 'Accounts'}
              {savedAccounts.length > 1 ? ` (${savedAccounts.length})` : ''}
            </span>
          </button>

          {!authReady ? (
            <span className="text-xs text-[#6B7280]">Checking sign-in…</span>
          ) : user ? (
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#181B22] border border-white/10 text-[#9CA3AF] hover:text-white"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowOnboarding((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59]"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign In for Live Jams</span>
            </button>
          )}
        </div>
      </div>

      {/* Multi-Account Switcher Drawer (allows signing into multiple Google & local FAZE accounts) */}
      {showAccountsPanel && (
        <div className="px-7 py-4 bg-[#12151C] border-b border-white/[0.08] space-y-3 shrink-0 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-display font-semibold text-[#F3F4F6]">
                Multi-Account Switcher (FAZE Identities)
              </div>
              <div className="text-[11px] text-[#9CA3AF]">
                Sign into multiple Google accounts or local FAZE profiles — your library header automatically updates to{' '}
                <span className="font-mono text-[#E08E45]">
                  FAZE:{activeAccount?.fazeHandle || 'Username'}&apos;s Tracks
                </span>
                .
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void onSignIn()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E08E45] text-[#0B0C0E] font-semibold hover:bg-[#EB9F59]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Google Account</span>
              </button>
              <button
                type="button"
                onClick={() => void onSignInRedirect()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#181B22] border border-white/10 text-[#D1D5DB] hover:text-white"
                title="Use full-window redirect sign-in if desktop WebView blocks popups"
              >
                <LogIn className="w-3.5 h-3.5 text-[#E08E45]" />
                <span>Desktop Redirect Sign-In</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {savedAccounts.map((acc) => {
              const isCurrent = activeAccount?.id === acc.id;
              return (
                <div
                  key={acc.id}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border ${
                    isCurrent
                      ? 'bg-[#E08E45]/15 border-[#E08E45]/60 text-[#F3F4F6]'
                      : 'bg-[#0B0C0E] border-white/10 text-[#9CA3AF]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSwitchAccount(acc)}
                    className="flex items-center gap-1.5 text-left hover:text-white"
                  >
                    <span className="font-mono text-[#E08E45]">@{acc.fazeHandle}</span>
                    <span>· {acc.displayName}</span>
                    <span className="text-[10px] text-[#6B7280]">
                      ({acc.kind === 'google' ? 'Google' : 'Local'})
                    </span>
                  </button>
                  {savedAccounts.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onRemoveAccount(acc.id)}
                      className="text-[#6B7280] hover:text-red-400 ml-1"
                      title="Remove saved account from switcher"
                    >
                      ×
                    </button>
                  )}
                </div>
              );
            })}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newLocalAccountName.trim()) return;
                onCreateLocalAccount(newLocalAccountName.trim());
                setNewLocalAccountName('');
              }}
              className="inline-flex items-center gap-1.5"
            >
              <input
                type="text"
                value={newLocalAccountName}
                onChange={(e) => setNewLocalAccountName(e.target.value)}
                placeholder="Add local FAZE handle…"
                className="w-44 rounded-lg bg-[#0B0C0E] border border-white/10 px-2.5 py-1.5 text-xs text-[#F3F4F6] placeholder-[#4B5563] focus:outline-none focus:border-[#E08E45]"
              />
              <button
                type="submit"
                disabled={!newLocalAccountName.trim()}
                className="px-2.5 py-1.5 rounded-lg bg-[#181B22] border border-white/10 text-[#D1D5DB] hover:text-white disabled:opacity-40"
              >
                Add Profile
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Foldout Guided Onboarding & Desktop Sign-Up Drawer */}
      {showOnboarding && !user && (
        <div className="px-7 py-4 bg-[#12151C] border-b border-[#E08E45]/30 space-y-3 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 max-w-2xl">
              <div className="text-sm font-display font-semibold text-[#F3F4F6]">
                Sign Up or Sign In — Instant Desktop FAZE Profile or Cloud Google Account
              </div>
              <p className="text-xs text-[#9CA3AF] leading-relaxed">
                {isTauriDesktop
                  ? 'On the Windows desktop app, create a local @FAZE profile immediately below (zero popups or redirects), or open the live Web Studio in Chrome/Edge for 1-click Google cloud sync.'
                  : 'Create a local @FAZE profile immediately or sign in with Google to sync your Proxy Vine lists, host live Jams, and send drops to other @FAZE users.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {isTauriDesktop ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      void openExternalUrl(HOSTED_STUDIO_URL);
                      onNotify('Opened FAZER Web Studio in your browser for Google Sign-In');
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59]"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Browser for Google Sign-In</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowOnboarding(false);
                      void onSignIn();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#181B22] border border-white/10 text-[#D1D5DB] hover:text-white"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>Try In-App Google</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setShowOnboarding(false);
                      void onSignIn();
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59]"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>Continue with Google</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowOnboarding(false);
                      void onSignInRedirect();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#181B22] border border-white/10 text-[#D1D5DB] hover:text-white"
                  >
                    <span>Redirect Sign-In</span>
                  </button>
                </>
              )}
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!quickSignupHandle.trim()) return;
              onCreateLocalAccount(quickSignupHandle.trim());
              setQuickSignupHandle('');
              setShowOnboarding(false);
            }}
            className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/[0.06] text-xs"
          >
            <span className="text-[#9CA3AF]">Instant @FAZE Sign-Up (works offline &amp; in MSI):</span>
            <input
              type="text"
              value={quickSignupHandle}
              onChange={(e) => setQuickSignupHandle(e.target.value)}
              placeholder="Choose a FAZE username…"
              className="w-52 rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-1.5 text-xs text-[#F3F4F6] placeholder-[#4B5563] focus:outline-none focus:border-[#E08E45]"
            />
            <button
              type="submit"
              disabled={!quickSignupHandle.trim()}
              className="px-3.5 py-1.5 rounded-lg bg-[#1C212B] border border-[#E08E45]/50 text-[#E08E45] font-semibold hover:bg-[#E08E45] hover:text-[#0B0C0E] transition-colors disabled:opacity-40"
            >
              Create @FAZE Account
            </button>
          </form>
        </div>
      )}

      {/* Firebase Auth Diagnostic Panel — surfaces exact error code & actionable fix */}
      {authError && !user && (
        <div className="px-7 py-3.5 bg-[#261614] border-b border-red-500/35 flex flex-wrap items-start justify-between gap-4 shrink-0 text-xs">
          <div className="space-y-1 max-w-3xl">
            <div className="flex items-center gap-2 text-red-200 font-semibold">
              <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
              <span>{authError.title}</span>
              <span className="font-mono text-[11px] text-red-300/80">({authError.code})</span>
            </div>
            <p className="text-red-100/85 leading-relaxed">{authError.detail}</p>
            <p className="text-amber-200/90 leading-relaxed">
              <strong>Fix:</strong> {authError.actionHint}{' '}
              <span className="font-mono text-[11px] text-amber-100/80">
                [Host: {authError.currentHost} · Project: {authError.projectId}]
              </span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {authError.isTauriDesktop && (
              <button
                type="button"
                onClick={() => {
                  void openExternalUrl(HOSTED_STUDIO_URL);
                  onNotify('Opened FAZER Web Studio in your browser');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E08E45] text-[#0B0C0E] font-semibold hover:bg-[#EB9F59]"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Web Studio in Browser</span>
              </button>
            )}
            {authError.canUseRedirect && !authError.isTauriDesktop && (
              <button
                type="button"
                onClick={() => void onSignInRedirect()}
                className="px-3 py-1.5 rounded-lg bg-[#E08E45] text-[#0B0C0E] font-semibold hover:bg-[#EB9F59]"
              >
                Use Redirect Sign-In
              </button>
            )}
            {authError.consoleUrl && (
              <button
                type="button"
                onClick={() => void openExternalUrl(authError.consoleUrl!)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#181B22] border border-white/15 text-[#F3F4F6] hover:border-[#E08E45]"
              >
                <ExternalLink className="w-3.5 h-3.5 text-[#E08E45]" />
                <span>Open Firebase Auth Settings</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onClearAuthError();
                setShowOnboarding(true);
              }}
              className="px-3 py-1.5 rounded-lg bg-[#181B22] border border-white/15 text-[#F3F4F6] hover:border-[#E08E45]"
            >
              Use @FAZE Account
            </button>
            <button
              type="button"
              onClick={onClearAuthError}
              className="px-2 py-1.5 rounded text-red-200/80 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* "We Both Heard the Same Song Today" Serendipity Banner */}
      {sameSongMatches.length > 0 && currentTrack && (
        <div className="px-7 py-2 bg-[#E08E45]/12 border-b border-[#E08E45]/25 flex items-center justify-between gap-3 text-xs shrink-0">
          <div className="flex items-center gap-2 text-[#F3F4F6]">
            <Sparkles className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
            <span>
              <strong>Same Song Today:</strong> You and{' '}
              <span className="text-[#E08E45]">
                {sameSongMatches.map((m) => m.displayName).join(', ')}
              </span>{' '}
              both played &ldquo;{currentTrack.title}&rdquo;!
            </span>
          </div>
          <button
            type="button"
            onClick={() => onOpenProxyRoom(sameSongMatches[0])}
            className="text-xs font-medium text-[#E08E45] hover:underline whitespace-nowrap"
          >
            Visit Proxy Room →
          </button>
        </div>
      )}

      {/* Main Content: Jams & Krates (full-bleed 3/4 + 1/4 layout) vs. other Social Subtabs */}
      {subtab === 'jams' ? (
        <JamKratesWorkspace
          user={user}
          myProfile={myProfile}
          myFazeHandle={myFazeHandle}
          publicProfiles={publicProfiles}
          jams={jams}
          activeJam={activeJam}
          jamQueue={jamQueue}
          jamMessages={jamMessages}
          localJamQueue={localJamQueue}
          localSessionMessages={localSessionMessages}
          savedPlaylists={savedPlaylists}
          catalog={catalog}
          currentTrack={currentTrack}
          settings={settings}
          onSelectJam={onSelectJam}
          onUpdateProfileMeta={onUpdateProfileMeta}
          onUpdateSocialSettings={onUpdateSocialSettings}
          onAddLocalQueueItem={onAddLocalQueueItem}
          onToggleLocalQueueGreyedOut={onToggleLocalQueueGreyedOut}
          onRemoveLocalQueueItem={onRemoveLocalQueueItem}
          onUpvoteLocalQueueItem={onUpvoteLocalQueueItem}
          onAddLocalSessionMessage={onAddLocalSessionMessage}
          onPlayJamTrack={onPlayJamTrack}
          onAuditionTrack={onAuditionTrack}
          onOpenProxyRoom={onOpenProxyRoom}
          onOpenSettings={onOpenSettings}
          onOpenWindowStream={onOpenWindowStream}
          windowStreamActive={windowStreamActive}
          windowStreamRecording={windowStreamRecording}
          onNotify={onNotify}
        />
      ) : subtab === 'chem3d' ? (
        <div className="flex-1 min-h-0 flex flex-col p-3 sm:p-5 overflow-hidden">
          <ChemWorld3DView
            jams={jams}
            publicProfiles={publicProfiles}
            onSelectJam={(jamId) => {
              onSelectJam(jamId);
              setSubtab('jams');
            }}
            onOpenProxyRoom={onOpenProxyRoom}
            onNotify={onNotify}
          />
        </div>
      ) : (
      <div className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-7 py-4 sm:py-6">
        <div className={`${subtab === 'proxy' ? 'max-w-7xl' : 'max-w-6xl'} mx-auto space-y-6`}>
          {/* ─── TAB: MIX PROXY — MUSICAL GRAVITATION DATAPAN & JEV LIGHTSPEED LISTENER ─── */}
          {subtab === 'proxy' && (
            <MixProxyDatapanView
              audio={audio}
              catalog={catalog}
              currentTrack={currentTrack}
              publicProfiles={publicProfiles}
              jams={jams}
              myUid={user?.uid}
              onPlayTrack={onPlayTrack}
              onPlayPlaylistTracks={onPlayPlaylistTracks}
              onSelectJam={(jamId) => {
                onSelectJam(jamId);
                setSubtab('jams');
              }}
              onOpenProxyRoom={onOpenProxyRoom}
              onNotify={onNotify}
            />
          )}

          {/* ─── TAB 2: SOLO (DAYS YOU OPENED FAZE + WHAT WAS PLAYED) ─── */}
          {subtab === 'solo' && (
            <SoloDaysView
              soloOpenDays={soloOpenDays}
              historyEntries={historyEntries}
              catalog={catalog}
              savedPlaylists={savedPlaylists}
              onPlayTrack={onPlayTrack}
              onAuditionTrack={onAuditionTrack}
              onCreatePlaylistFromTracks={onCreatePlaylistFromTracks}
              onAddTracksToPlaylist={onAddTracksToPlaylist}
              onSendTracksToFaze={onSendTracksToFaze}
              onLoopSelectionInfinitely={onLoopSelectionInfinitely}
              onNotify={onNotify}
            />
          )}

          {/* ─── TAB 3: SESSIONS (JAMS YOU HAD WITH OTHERS BY DATE — DRILL IN FOR TRACKS & PARTICIPANTS) ─── */}
          {subtab === 'sessions' && (
            <SessionsTabView
              user={user}
              myDisplayName={
                myProfile?.displayName ||
                user?.displayName ||
                (myFazeHandle ? `@${myFazeHandle}` : 'You')
              }
              jams={jams}
              savedJamSessions={savedJamSessions}
              publicProfiles={publicProfiles}
              savedPlaylists={savedPlaylists}
              catalog={catalog}
              onEnterJam={(jamId) => {
                onSelectJam(jamId);
                setSubtab('jams');
              }}
              onPlayTrack={onPlayTrack}
              onAuditionTrack={onAuditionTrack}
              onCreatePlaylistFromTracks={onCreatePlaylistFromTracks}
              onAddTracksToPlaylist={onAddTracksToPlaylist}
              onSendTracksToFaze={onSendTracksToFaze}
              onLoopSelectionInfinitely={onLoopSelectionInfinitely}
              onOpenProxyRoom={onOpenProxyRoom}
              onNotify={onNotify}
            />
          )}

          {/* ─── TAB 4: PROXY VINE (PUBLIC LISTS) & PROXY ROOMS ─── */}
          {subtab === 'people' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-xl font-display font-semibold text-[#F3F4F6]">
                    Proxy Vine &amp; Rooms
                  </h1>
                  <p className="text-xs text-[#9CA3AF] mt-0.5">
                    Public playlists appear here on the Proxy Vine (Private lists stay private). Customize your 3D Proxy Room or step inside another listener&apos;s room.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenProxyRoom()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59]"
                >
                  <Radio className="w-3.5 h-3.5" />
                  <span>Open My 3D Proxy Room</span>
                </button>
              </div>

              {/* Proxy Vine — Public Playlists Feed (strictly excludes Private lists) */}
              <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Globe className="w-4 h-4 text-emerald-400" />
                    <h2 className="text-sm font-display font-semibold text-[#F3F4F6]">
                      Proxy Vine — Public Lists
                    </h2>
                    <span className="text-[11px] font-mono text-[#6B7280]">
                      {savedPlaylists.filter((p) => p.visibility === 'public').length} yours public ·{' '}
                      {savedPlaylists.filter((p) => p.visibility !== 'public').length} private
                    </span>
                  </div>
                  <span className="text-[11px] text-[#9CA3AF]">
                    Toggle any list Public or Private in Library → Playlists
                  </span>
                </div>

                {/* Quick toggle bar for user's own lists */}
                {savedPlaylists.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-white/[0.06]">
                    <span className="text-[11px] text-[#6B7280] mr-1">Your lists:</span>
                    {savedPlaylists.map((pl) => {
                      const isPub = pl.visibility === 'public';
                      return (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() => onTogglePlaylistVisibility(pl.id, isPub ? 'private' : 'public')}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] border transition-colors ${
                            isPub
                              ? 'bg-emerald-500/12 border-emerald-400/40 text-emerald-300'
                              : 'bg-[#0B0C0E] border-white/10 text-[#9CA3AF] hover:text-white'
                          }`}
                          title={isPub ? 'Click to make Private (hide from Proxy Vine)' : 'Click to make Public on Proxy Vine'}
                        >
                          {isPub ? <Globe className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                          <span className="truncate max-w-[140px]">{pl.name}</span>
                          <span className="font-mono text-[10px] opacity-75">({pl.tracks.length})</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {(() => {
                  const localPublic = savedPlaylists.filter((p) => p.visibility === 'public');
                  const remotePublic = vinePlaylists.filter(
                    (v) => !(user && v.ownerUid === user.uid && localPublic.some((lp) => lp.id === v.playlistId))
                  );
                  if (localPublic.length === 0 && remotePublic.length === 0) {
                    return (
                      <div className="rounded-lg bg-[#0B0C0E] border border-white/[0.06] px-4 py-6 text-center text-xs text-[#6B7280] space-y-1">
                        <ListMusic className="w-5 h-5 mx-auto text-[#4B5563]" />
                        <p className="text-[#9CA3AF] font-medium">No Public lists on the Proxy Vine yet</p>
                        <p>
                          Click any list above (or toggle <strong className="text-[#D1D5DB]">Public</strong> in Library → Playlists) to share it on the Proxy Vine. Private lists stay hidden.
                        </p>
                      </div>
                    );
                  }
                  return (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {localPublic.map((pl) => (
                        <div
                          key={`local-vine-${pl.id}`}
                          className="rounded-lg bg-[#0B0C0E] border border-emerald-500/25 p-4 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <Globe className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                <span className="text-sm font-display font-semibold text-[#F3F4F6] truncate">
                                  {pl.name}
                                </span>
                              </div>
                              <div className="text-[11px] text-[#9CA3AF] mt-0.5">
                                <span className="font-mono text-[#E08E45]">
                                  @{activeAccount?.fazeHandle || myFazeHandle || 'you'}
                                </span>{' '}
                                · {pl.tracks.length} {pl.tracks.length === 1 ? 'track' : 'tracks'} · Public on Vine
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => onTogglePlaylistVisibility(pl.id, 'private')}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#181B22] border border-white/10 text-[10px] text-[#9CA3AF] hover:text-white shrink-0"
                              title="Switch to Private"
                            >
                              <Lock className="w-3 h-3" />
                              <span>Make Private</span>
                            </button>
                          </div>

                          {pl.vibeNote?.comment && (
                            <p className="text-xs text-[#E08E45]/90 italic">
                              &ldquo;{pl.vibeNote.comment}&rdquo;
                            </p>
                          )}

                          {pl.tracks.length > 0 && (
                            <div className="space-y-1 text-[11px] text-[#D1D5DB]">
                              {pl.tracks.slice(0, 4).map((t, i) => (
                                <div key={`${pl.id}-${t.id}-${i}`} className="truncate text-[#9CA3AF]">
                                  <span className="font-mono text-[10px] text-[#6B7280] mr-1.5">
                                    {i + 1}.
                                  </span>
                                  <span className="text-[#F3F4F6]">{t.title}</span> — {t.artist}
                                </div>
                              ))}
                              {pl.tracks.length > 4 && (
                                <div className="text-[10px] text-[#6B7280]">
                                  +{pl.tracks.length - 4} more tracks
                                </div>
                              )}
                            </div>
                          )}

                          {pl.tracks.length > 0 && (
                            <div className="flex items-center gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => {
                                  onUsePlaylistAsQueue(pl);
                                  onPlayPlaylistTracks(pl.tracks);
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-[#E08E45] text-[#0B0C0E] text-xs font-semibold hover:bg-[#EB9F59]"
                              >
                                <Play className="w-3 h-3 fill-current" />
                                <span>Play Mix</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onUsePlaylistAsQueue(pl)}
                                className="px-2.5 py-1 rounded-md bg-[#181B22] border border-white/10 text-xs text-[#D1D5DB] hover:text-white"
                              >
                                Use as Queue
                              </button>
                            </div>
                          )}
                        </div>
                      ))}

                      {remotePublic.map((vp) => (
                        <div
                          key={vp.id}
                          className="rounded-lg bg-[#0B0C0E] border border-white/[0.08] p-4 space-y-2.5"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <Globe className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                              <span className="text-sm font-display font-semibold text-[#F3F4F6] truncate">
                                {vp.name}
                              </span>
                            </div>
                            <div className="text-[11px] text-[#9CA3AF] mt-0.5">
                              <span className="font-mono text-[#E08E45]">@{vp.ownerHandle || vp.ownerName}</span> ·{' '}
                              {vp.trackCount} {vp.trackCount === 1 ? 'track' : 'tracks'}
                            </div>
                          </div>
                          {vp.vibeComment && (
                            <p className="text-xs text-[#E08E45]/90 italic">&ldquo;{vp.vibeComment}&rdquo;</p>
                          )}
                          {vp.sampleTracks.length > 0 && (
                            <div className="space-y-1 text-[11px] text-[#9CA3AF]">
                              {vp.sampleTracks.slice(0, 4).map((line, i) => (
                                <div key={`${vp.id}-t-${i}`} className="truncate">
                                  <span className="font-mono text-[10px] text-[#6B7280] mr-1.5">{i + 1}.</span>
                                  {line}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>

              {user && myProfile && (
                <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-sm font-display font-semibold text-[#F3F4F6]">
                      <Volume2 className="w-4 h-4 text-[#E08E45]" />
                      <span>Your MC Arrival Card</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingBio((v) => !v)}
                      className="text-xs text-[#E08E45] hover:underline"
                    >
                      {editingBio ? 'Cancel' : 'Edit MC Blurb'}
                    </button>
                  </div>

                  {editingBio ? (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                      <input
                        type="text"
                        value={bioDraft}
                        onChange={(e) => setBioDraft(e.target.value)}
                        placeholder="Who you are / what you work on…"
                        className="rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[#F3F4F6]"
                      />
                      <input
                        type="text"
                        value={siteDraft}
                        onChange={(e) => setSiteDraft(e.target.value)}
                        placeholder="Your site or project link…"
                        className="rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[#F3F4F6]"
                      />
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={moodDraft}
                          onChange={(e) => setMoodDraft(e.target.value)}
                          placeholder="How's your day?"
                          className="flex-1 rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[#F3F4F6]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateProfileMeta({
                              bio: bioDraft,
                              siteUrl: siteDraft,
                              dayMood: moodDraft,
                            });
                            setEditingBio(false);
                          }}
                          className="px-3 py-2 rounded-lg bg-[#E08E45] text-[#0B0C0E] font-semibold"
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs text-[#9CA3AF]">
                      <span className="text-[#F3F4F6] font-medium">{myProfile.displayName}</span> ·{' '}
                      {myProfile.bio || 'No bio set'}
                      {myProfile.dayMood ? ` · Day mood: ${myProfile.dayMood}` : ''}
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {publicProfiles.map((prof) => (
                  <div
                    key={prof.uid}
                    className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                            STATUS_META[prof.status]?.dot || 'bg-emerald-400'
                          }`}
                        />
                        <span className="text-sm font-display font-semibold text-[#F3F4F6] truncate">
                          {prof.displayName}
                        </span>
                        <span className="text-[11px] font-mono text-[#E08E45] truncate">
                          @{normalizeFazeHandle(prof.fazeHandle || prof.displayName)}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-[#6B7280]">
                        {STATUS_META[prof.status]?.label}
                      </span>
                    </div>
                    <p className="text-xs text-[#9CA3AF] line-clamp-2">{prof.bio}</p>
                    <div className="text-xs text-[#D1D5DB] truncate bg-[#0B0C0E] px-2.5 py-1.5 rounded border border-white/[0.06]">
                      {prof.nowPlayingTitle
                        ? `Playing: ${prof.nowPlayingTitle} — ${prof.nowPlayingArtist}`
                        : 'Exploring studio'}
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenProxyRoom(prof)}
                      className="w-full py-1.5 rounded-lg text-xs font-medium bg-[#181B22] border border-white/10 text-[#F3F4F6] hover:border-[#E08E45] transition-colors"
                    >
                      Peek 3D Proxy Room
                    </button>
                  </div>
                ))}
                {publicProfiles.length === 0 && (
                  <div className="col-span-full rounded-xl bg-[#111318] border border-white/[0.08] p-8 text-center text-xs text-[#6B7280]">
                    <CalendarClock className="w-6 h-6 mx-auto mb-2 text-[#4B5563]" />
                    Sign in to publish your Proxy Room and see active silhouettes outside your window.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ─── TAB: FAZE DROPS (DIRECT SHARES BY @USERNAME) ─── */}
          {subtab === 'drops' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-xl font-display font-semibold text-[#F3F4F6]">
                    FAZE Direct Drops
                  </h1>
                  <p className="text-xs text-[#9CA3AF] mt-0.5">
                    Send any track, video, image, artist, album, or playlist directly to another listener&apos;s <span className="font-mono text-[#E08E45]">@FAZE</span> username.
                  </p>
                </div>

                {/* Claim / Edit FAZE Username */}
                <div className="flex items-center gap-2 bg-[#111318] border border-white/10 rounded-lg px-3 py-2 text-xs">
                  <span className="text-[#9CA3AF]">Your FAZE Handle:</span>
                  <div className="flex items-center bg-[#0B0C0E] border border-white/10 rounded px-2 py-1">
                    <span className="font-mono text-[#E08E45] mr-0.5">@</span>
                    <input
                      type="text"
                      value={handleDraft}
                      disabled={!user}
                      onChange={(e) => setHandleDraft(e.target.value)}
                      placeholder="your_handle"
                      className="w-32 bg-transparent font-mono text-[#F3F4F6] focus:outline-none disabled:opacity-50"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={!user || !normalizeFazeHandle(handleDraft)}
                    onClick={() => {
                      const clean = normalizeFazeHandle(handleDraft);
                      if (clean) {
                        setHandleDraft(clean);
                        onUpdateProfileMeta({ fazeHandle: clean });
                      }
                    }}
                    className="px-2.5 py-1 rounded bg-[#E08E45] text-[#0B0C0E] font-semibold hover:bg-[#EB9F59] disabled:opacity-40"
                  >
                    Save
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Inbox */}
                <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-display font-semibold text-[#F3F4F6]">
                      Received for @{myFazeHandle || 'you'}
                    </h2>
                    <span className="font-mono text-xs text-[#6B7280] tabular-nums">
                      {fazeInbox.length}
                    </span>
                  </div>
                  {fazeInbox.length === 0 ? (
                    <p className="text-xs text-[#6B7280] py-6 text-center">
                      {user
                        ? `Nothing in your inbox yet. Share your handle (@${myFazeHandle}) with friends so they can drop songs, videos, images, albums, or artists here.`
                        : 'Sign in with Google to receive live FAZE drops from other users.'}
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {fazeInbox.map((item) => (
                        <div
                          key={item.id}
                          className="rounded-lg bg-[#0B0C0E] border border-white/[0.07] p-3 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-[10px] font-mono uppercase tracking-wider text-[#E08E45]">
                                {item.itemType} · from @{item.senderHandle || item.senderName}
                              </div>
                              <div className="text-sm font-medium text-[#F3F4F6] truncate">
                                {item.title}
                              </div>
                              {(item.artist || item.album) && (
                                <div className="text-xs text-[#9CA3AF] truncate">
                                  {[item.artist, item.album].filter(Boolean).join(' · ')}
                                </div>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => onOpenFazeShare(item)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#E08E45] text-[#0B0C0E] text-xs font-semibold hover:bg-[#EB9F59] shrink-0"
                            >
                              <Play className="w-3 h-3 fill-current" />
                              <span>Open</span>
                            </button>
                          </div>
                          {item.note && (
                            <p className="text-xs text-[#D1D5DB] bg-[#14171E] rounded px-2.5 py-1.5">
                              &ldquo;{item.note}&rdquo;
                            </p>
                          )}
                          <div className="flex items-center justify-between text-[11px] text-[#6B7280]">
                            <span>{item.sourceName || 'FAZER'}</span>
                            <button
                              type="button"
                              onClick={() => onDeleteFazeShare(item.id)}
                              className="hover:text-red-400"
                            >
                              Dismiss
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Sent */}
                <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-display font-semibold text-[#F3F4F6]">
                      Sent Drops
                    </h2>
                    <span className="font-mono text-xs text-[#6B7280] tabular-nums">
                      {fazeSent.length}
                    </span>
                  </div>
                  {fazeSent.length === 0 ? (
                    <p className="text-xs text-[#6B7280] py-6 text-center">
                      Click the Send icon on any track, video, image, artist, album, or playlist to drop it to another FAZE user.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {fazeSent.map((item) => (
                        <div
                          key={item.id}
                          className="rounded-lg bg-[#0B0C0E] border border-white/[0.07] p-3 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="text-[10px] font-mono uppercase tracking-wider text-[#9CA3AF]">
                              {item.itemType} → <span className="text-[#E08E45]">@{item.recipientHandle}</span>
                            </div>
                            <div className="text-sm font-medium text-[#F3F4F6] truncate">
                              {item.title}
                            </div>
                            {item.note && (
                              <div className="text-xs text-[#9CA3AF] truncate">{item.note}</div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => onOpenFazeShare(item)}
                            className="px-2.5 py-1 rounded bg-[#181B22] border border-white/10 text-xs text-[#D1D5DB] hover:text-white shrink-0"
                          >
                            Open
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
      )}
    </div>
  );
}
