import { useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Archive,
  BookOpen,
  CalendarClock,
  Check,
  Copy,
  ExternalLink,
  Flame,
  Globe,
  Headphones,
  ListMusic,
  Lock,
  LogIn,
  LogOut,
  Mail,
  MessageSquare,
  Mic,
  Play,
  Plus,
  Radio,
  Send,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  ThumbsUp,
  UserCheck,
  Users,
  Volume2,
} from 'lucide-react';
import {
  announceParticipantArrival,
  moderateWithSafetyEngine,
  parseWhisprRequest,
} from '../social/safety';
import {
  addTrackToJamQueue,
  archiveJamToGhostTrain,
  approveSpeakerMixIn,
  createJamRoom,
  postJamMessage,
  promoteJamQueueItem,
  requestMixIn,
  submitWormTrack,
  upvoteJamQueueItem,
  upvoteWormTrack,
} from '../social/socialService';
import { FirebaseAuthDiagnostic, HOSTED_STUDIO_URL } from '../social/firebase';
import { StoredAccountProfile } from '../social/accountVault';
import {
  FazeShareDoc,
  JamMessageDoc,
  JamQueueItemDoc,
  JamRoomDoc,
  normalizeFazeHandle,
  PresenceStatus,
  PublicProfileDoc,
  RehearsalJournalNote,
  SocialUserSettings,
  VinePlaylistDoc,
  WormEntryDoc,
} from '../social/types';
import { computeMatchKey } from '../sources/match';
import { Track } from '../sources/types';
import { PlaylistVisibility, SavedPlaylist } from '../storage/stores';
import { isRunningInTauri, openExternalUrl } from '../utils/tauriWindow';

interface JamsAndSocialViewProps {
  brandName: string;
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
  worms: WormEntryDoc[];
  fazeInbox: FazeShareDoc[];
  fazeSent: FazeShareDoc[];
  catalog: Track[];
  currentTrack: Track | null;
  currentTimeSec: number;
  settings: SocialUserSettings;
  rehearsalNotes: RehearsalJournalNote[];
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
  onUpdateProfileMeta: (patch: { bio?: string; siteUrl?: string; dayMood?: string; fazeHandle?: string }) => void;
  onOpenFazeShare: (share: FazeShareDoc) => void;
  onDeleteFazeShare: (shareId: string) => void;
  onAuditionTrack: (track: Track) => void;
  onPlayTrack: (track: Track) => void;
  onPlayPlaylistTracks: (tracks: Track[]) => void;
  onUsePlaylistAsQueue: (playlist: SavedPlaylist) => void;
  onTogglePlaylistVisibility: (playlistId: string, visibility: PlaylistVisibility) => void;
  onAddRehearsalNote: (text: string, starred: boolean) => void;
  onToggleRehearsalStar: (noteId: string) => void;
  onOpenSettings: () => void;
  onOpenProxyRoom: (profile?: PublicProfileDoc) => void;
  onNotify: (msg: string, tone?: 'info' | 'warning' | 'error') => void;
}

type SocialSubtab = 'jams' | 'drops' | 'rehearsal' | 'stations' | 'people';

const STATUS_META: Record<PresenceStatus, { label: string; dot: string }> = {
  here: { label: 'Here', dot: 'bg-emerald-400' },
  busy: { label: 'Busy', dot: 'bg-amber-400' },
  gone: { label: 'Gone', dot: 'bg-zinc-500' },
  bot: { label: 'AI Bot', dot: 'bg-cyan-400' },
};

export function JamsAndSocialView({
  brandName,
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
  worms,
  fazeInbox,
  fazeSent,
  catalog,
  currentTrack,
  currentTimeSec,
  settings,
  rehearsalNotes,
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
  onOpenFazeShare,
  onDeleteFazeShare,
  onAuditionTrack,
  onPlayTrack,
  onPlayPlaylistTracks,
  onUsePlaylistAsQueue,
  onTogglePlaylistVisibility,
  onAddRehearsalNote,
  onToggleRehearsalStar,
  onOpenSettings,
  onOpenProxyRoom,
  onNotify,
}: JamsAndSocialViewProps) {
  const [subtab, setSubtab] = useState<SocialSubtab>('jams');
  const [showCreateJam, setShowCreateJam] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showAccountsPanel, setShowAccountsPanel] = useState(false);
  const [newLocalAccountName, setNewLocalAccountName] = useState('');
  const [quickSignupHandle, setQuickSignupHandle] = useState('');
  const [handleDraft, setHandleDraft] = useState(myFazeHandle);
  const isTauriDesktop = isRunningInTauri();

  // Create Jam Party List state
  const [jamTitle, setJamTitle] = useState('Late Night Studio Jam');
  const [visibility, setVisibility] = useState<JamRoomDoc['visibility']>('public');
  const [ageRating, setAgeRating] = useState<JamRoomDoc['ageRating']>('all');
  const [videosOnly, setVideosOnly] = useState(false);
  const [mentality, setMentality] = useState('Relaxed focus & discovery');
  const [genre, setGenre] = useState('Eclectic');
  const [flirtLevel, setFlirtLevel] = useState<JamRoomDoc['flirtLevel']>('off');
  const [energyLevel, setEnergyLevel] = useState<JamRoomDoc['energyLevel']>('groove');
  const [maxMsgLen, setMaxMsgLen] = useState(240);
  const [cooldownSec, setCooldownSec] = useState(300);
  const [scheduleLabel, setScheduleLabel] = useState('Live Now');
  const [promoLabel, setPromoLabel] = useState('');
  const [promoUrl, setPromoUrl] = useState('');
  const [creatingJam, setCreatingJam] = useState(false);

  // Messaging + Sub Talks state
  const [selectedQueueItemId, setSelectedQueueItemId] = useState<string>('room');
  const [replyParentId, setReplyParentId] = useState<string>('');
  const [chatDraft, setChatDraft] = useState('');
  const [reasonTag, setReasonTag] = useState('vibe');
  const [sendingChat, setSendingChat] = useState(false);
  const [safetyBanner, setSafetyBanner] = useState<string | null>(null);

  // Whispr open-mic & track queueing state
  const [whisprInput, setWhisprInput] = useState('');
  const [whisprListening, setWhisprListening] = useState(false);
  const [purchaseUrlDraft, setPurchaseUrlDraft] = useState('');
  const [isNewReleaseDraft, setIsNewReleaseDraft] = useState(false);
  const [lastRequestAt, setLastRequestAt] = useState<number>(0);

  // Connect & Spread invite email
  const [inviteEmail, setInviteEmail] = useState('');
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Rehearsal Haunted House journal
  const [journalDraft, setJournalDraft] = useState('');
  const [journalStarred, setJournalStarred] = useState(false);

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

  const isHost = Boolean(activeJam && user && activeJam.hostUid === user.uid);
  const isSpeaker = Boolean(
    activeJam &&
      user &&
      (activeJam.hostUid === user.uid || activeJam.speakerUids.includes(user.uid))
  );

  const cooldownRemainingSec = useMemo(() => {
    if (!activeJam || isSpeaker || lastRequestAt === 0) return 0;
    const elapsed = Math.floor((Date.now() - lastRequestAt) / 1000);
    return Math.max(0, activeJam.cooldownSeconds - elapsed);
  }, [activeJam, isSpeaker, lastRequestAt, jamQueue.length]);

  const handleCreateJamSubmit = async () => {
    if (!user) {
      onNotify('Sign in with Google first to host a live Jam', 'warning');
      return;
    }
    setCreatingJam(true);
    try {
      const id = await createJamRoom({
        hostUid: user.uid,
        hostName: myProfile?.displayName || user.displayName || 'Host',
        title: jamTitle,
        visibility,
        ageRating,
        videosOnly,
        mentality,
        genre,
        flirtLevel,
        energyLevel,
        maxMessageLength: maxMsgLen,
        cooldownSeconds: cooldownSec,
        scheduleLabel,
        promoLabel,
        promoUrl,
        activeTrack: currentTrack,
      });
      setShowCreateJam(false);
      onSelectJam(id);
      onNotify(`Jam "${jamTitle}" is live!`);
    } catch {
      onNotify('Could not create Jam — verify your sign-in status.', 'error');
    } finally {
      setCreatingJam(false);
    }
  };

  const handleSendMessage = async () => {
    if (!activeJam || !user || !chatDraft.trim() || sendingChat) return;
    setSendingChat(true);
    setSafetyBanner(null);
    try {
      const check = await moderateWithSafetyEngine(chatDraft, {
        kind: 'message',
        ageRating: activeJam.ageRating,
        flirtLevel: activeJam.flirtLevel,
        strictness: settings.safetyStrictness,
        maxMessageLength: activeJam.maxMessageLength,
      });

      if (!check.allowed) {
        setSafetyBanner(`${check.reason} (${check.source})`);
        return;
      }

      await postJamMessage({
        jamId: activeJam.id,
        queueItemId: selectedQueueItemId || 'room',
        parentMessageId: replyParentId,
        authorUid: user.uid,
        authorName: myProfile?.displayName || user.displayName || 'Listener',
        authorStatus: myProfile?.status || 'here',
        text: chatDraft.trim(),
        reasonTag,
        safetyVerified: true,
      });
      setChatDraft('');
      setReplyParentId('');
    } catch {
      onNotify('Message could not be posted (room may be archived or over limit).', 'error');
    } finally {
      setSendingChat(false);
    }
  };

  const handleSubmitTrackToJam = async (track: Track, mode: 'audition' | 'queued') => {
    if (!activeJam || !user) return;
    if (activeJam.videosOnly && track.mediaKind !== 'video' && !track.youtubeVideoId) {
      setSafetyBanner('This Jam is set to Videos Only — choose a video or YouTube track.');
      return;
    }
    if (mode === 'queued' && !isSpeaker && cooldownRemainingSec > 0) {
      setSafetyBanner(
        `Request cooldown active (${Math.ceil(cooldownRemainingSec / 60)}m remaining). Click "Hey, mix me in?" or submit an Audition.`
      );
      return;
    }

    const check = await moderateWithSafetyEngine(`${track.artist} - ${track.title}`, {
      kind: 'song',
      ageRating: activeJam.ageRating,
      flirtLevel: activeJam.flirtLevel,
      strictness: settings.safetyStrictness,
      maxMessageLength: 200,
    });

    const finalMode: 'audition' | 'queued' =
      !check.allowed && check.action === 'audition' ? 'audition' : mode;
    if (!check.allowed && check.action === 'reject') {
      setSafetyBanner(check.reason);
      return;
    }

    try {
      await addTrackToJamQueue({
        jamId: activeJam.id,
        requesterUid: user.uid,
        requesterName: myProfile?.displayName || user.displayName || 'Listener',
        track,
        queueStatus: finalMode,
        purchaseUrl: purchaseUrlDraft.trim(),
        isNewRelease: isNewReleaseDraft,
        safetyStatus: check.allowed ? 'verified' : 'host-review',
      });
      if (!isSpeaker && finalMode === 'queued') {
        setLastRequestAt(Date.now());
      }
      setPurchaseUrlDraft('');
      setIsNewReleaseDraft(false);
      onNotify(
        finalMode === 'audition'
          ? `Added "${track.title}" as an Audition`
          : `Queued "${track.title}" in ${activeJam.title}`
      );
    } catch {
      onNotify('Could not add track to Jam.', 'error');
    }
  };

  const handleRunWhispr = async (rawText?: string) => {
    const queryText = (rawText ?? whisprInput).trim();
    if (!queryText) return;
    const parsed = await parseWhisprRequest(queryText);
    const needle = parsed.searchQuery.toLowerCase();
    const matched =
      catalog.find(
        (t) =>
          t.title.toLowerCase().includes(needle) || t.artist.toLowerCase().includes(needle)
      ) ?? catalog[0];

    if (!matched) {
      onNotify(`Whispr could not find "${parsed.searchQuery}" in your library.`, 'warning');
      return;
    }

    setWhisprInput('');
    if (parsed.intent === 'audition') {
      onAuditionTrack(matched);
      if (activeJam && user) {
        await handleSubmitTrackToJam(matched, 'audition');
      }
    } else if (parsed.intent === 'play') {
      onPlayTrack(matched);
    } else if (activeJam && user) {
      await handleSubmitTrackToJam(matched, 'queued');
    } else {
      onAuditionTrack(matched);
    }
  };

  const handleWhisprVoiceMic = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
      };
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) {
      onNotify('Voice mic not available in this browser — type your Whispr request instead.', 'warning');
      return;
    }
    const rec = new Rec();
    rec.lang = 'en-US';
    rec.interimResults = false;
    setWhisprListening(true);
    rec.onresult = (e) => {
      const transcript = e.results[0]?.[0]?.transcript ?? '';
      if (transcript) {
        setWhisprInput(transcript);
        void handleRunWhispr(transcript);
      }
    };
    rec.onerror = () => setWhisprListening(false);
    rec.onend = () => setWhisprListening(false);
    rec.start();
  };

  const handleCopyInvite = async () => {
    const url = `${window.location.origin}${window.location.pathname}?jam=${activeJam?.id ?? ''}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 2000);
      onNotify('Visual music party invite link copied!');
    } catch {
      onNotify('Copy link: ' + url);
    }
  };

  const handleSendInviteEmail = () => {
    if (!inviteEmail.trim()) return;
    const subject = encodeURIComponent(
      `Join my ${brandName} Visual Music Party${activeJam ? `: ${activeJam.title}` : ''}`
    );
    const body = encodeURIComponent(
      `Jump into our live listening room or grab the app:\n${window.location.origin}${window.location.pathname}?jam=${activeJam?.id ?? ''}`
    );
    window.location.href = `mailto:${encodeURIComponent(inviteEmail.trim())}?subject=${subject}&body=${body}`;
    setInviteEmail('');
    onNotify('Opened invite draft in your mail app.');
  };

  // Partition Jam messages into top-level & nested Sub Talks for selected track/room
  const filteredTopMessages = useMemo(() => {
    return jamMessages.filter(
      (m) =>
        m.parentMessageId === '' &&
        (selectedQueueItemId === 'room' || m.queueItemId === selectedQueueItemId)
    );
  }, [jamMessages, selectedQueueItemId]);

  const subTalksByParent = useMemo(() => {
    const map = new Map<string, JamMessageDoc[]>();
    for (const m of jamMessages) {
      if (!m.parentMessageId) continue;
      const arr = map.get(m.parentMessageId) ?? [];
      arr.push(m);
      map.set(m.parentMessageId, arr);
    }
    return map;
  }, [jamMessages]);

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#0B0C0E]">
      {/* Top Social Bar */}
      <div className="px-7 py-3.5 border-b border-white/[0.07] bg-[#0D0F13] flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-2 overflow-x-auto">
          {(
            [
              ['jams', 'Live Jams & Party Lists'],
              ['drops', `FAZE Drops${fazeInbox.length > 0 ? ` (${fazeInbox.length})` : ''}`],
              ['people', 'Proxy Vine & Rooms'],
              ['stations', 'Stations & Worms Pool'],
              ['rehearsal', 'Solo Rehearsal'],
            ] as Array<[SocialSubtab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubtab(id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                subtab === id
                  ? 'bg-[#1D212B] text-[#F3F4F6] border border-white/10'
                  : 'text-[#9CA3AF] hover:text-[#F3F4F6] border border-transparent'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5">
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

      {/* Main Content Scroll */}
      <div className="flex-1 min-h-0 overflow-y-auto px-7 py-6">
        <div className="max-w-6xl mx-auto space-y-6">
          {/* ─── TAB 1: LIVE JAMS & PARTY LISTS ─── */}
          {subtab === 'jams' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-xl font-display font-semibold text-[#F3F4F6]">
                    {activeJam ? activeJam.title : 'Live & Scheduled Music Jams'}
                  </h1>
                  <p className="text-xs text-[#9CA3AF] mt-0.5">
                    {activeJam
                      ? `${activeJam.scheduleLabel} · Hosted by ${activeJam.hostName} · Age: ${activeJam.ageRating.toUpperCase()} · Flirt: ${activeJam.flirtLevel} · ${activeJam.genre}`
                      : 'Host a Pool Party, Hot Tub, Hot Mic, or Deep-Work session with custom Party Lists, Auditions, and AI safety guards.'}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {activeJam && (
                    <button
                      type="button"
                      onClick={() => onSelectJam(null)}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#181B22] border border-white/10 text-[#D1D5DB] hover:text-white"
                    >
                      All Jams
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowCreateJam((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{showCreateJam ? 'Close Form' : 'Host / Schedule Jam'}</span>
                  </button>
                </div>
              </div>

              {/* Create / Schedule Jam Form (Party Lists) */}
              {showCreateJam && (
                <div className="rounded-xl bg-[#111318] border border-white/10 p-5 space-y-4">
                  <div className="text-sm font-display font-semibold text-[#F3F4F6]">
                    Party List &amp; Jam Controls
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                    <label className="space-y-1">
                      <span className="text-[#9CA3AF]">Jam Name</span>
                      <input
                        type="text"
                        value={jamTitle}
                        onChange={(e) => setJamTitle(e.target.value)}
                        className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[#F3F4F6]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[#9CA3AF]">Schedule / Theme</span>
                      <select
                        value={scheduleLabel}
                        onChange={(e) => setScheduleLabel(e.target.value)}
                        className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[#F3F4F6]"
                      >
                        <option value="Live Now">Live Now</option>
                        <option value="Pool Party · Tonight 8PM">Pool Party · Tonight 8PM</option>
                        <option value="Hot Tub Session · Late Night">Hot Tub Session · Late Night</option>
                        <option value="Hot Mic Open Floor">Hot Mic Open Floor</option>
                        <option value="Deep Work Focus Block">Deep Work Focus Block</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[#9CA3AF]">Party List Audience</span>
                      <select
                        value={visibility}
                        onChange={(e) => setVisibility(e.target.value as JamRoomDoc['visibility'])}
                        className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[#F3F4F6]"
                      >
                        <option value="public">Public (Anyone)</option>
                        <option value="friends">Friends Only</option>
                        <option value="family">Family Only</option>
                      </select>
                    </label>

                    <label className="space-y-1">
                      <span className="text-[#9CA3AF]">Age Restriction</span>
                      <select
                        value={ageRating}
                        onChange={(e) => setAgeRating(e.target.value as JamRoomDoc['ageRating'])}
                        className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[#F3F4F6]"
                      >
                        <option value="all">All Ages (Strict Child Safeguard)</option>
                        <option value="13+">13+</option>
                        <option value="18+">18+</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[#9CA3AF]">Flirt Level</span>
                      <select
                        value={flirtLevel}
                        onChange={(e) => setFlirtLevel(e.target.value as JamRoomDoc['flirtLevel'])}
                        className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[#F3F4F6]"
                      >
                        <option value="off">Off (Music &amp; Work Only)</option>
                        <option value="light">Light</option>
                        <option value="open">Open (18+)</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[#9CA3AF]">Energy Level</span>
                      <select
                        value={energyLevel}
                        onChange={(e) => setEnergyLevel(e.target.value as JamRoomDoc['energyLevel'])}
                        className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[#F3F4F6]"
                      >
                        <option value="chill">Chill</option>
                        <option value="groove">Groove</option>
                        <option value="peak">Peak</option>
                      </select>
                    </label>

                    <label className="space-y-1">
                      <span className="text-[#9CA3AF]">Genre Focus</span>
                      <input
                        type="text"
                        value={genre}
                        onChange={(e) => setGenre(e.target.value)}
                        className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[#F3F4F6]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[#9CA3AF]">Mentality / Vibe</span>
                      <input
                        type="text"
                        value={mentality}
                        onChange={(e) => setMentality(e.target.value)}
                        className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[#F3F4F6]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[#9CA3AF]">Max Message Length / Cooldown</span>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={60}
                          max={500}
                          value={maxMsgLen}
                          onChange={(e) => setMaxMsgLen(Number(e.target.value))}
                          className="w-1/2 rounded-lg bg-[#0B0C0E] border border-white/10 px-2.5 py-2 text-[#F3F4F6] font-mono"
                          title="Max characters per message"
                        />
                        <input
                          type="number"
                          min={0}
                          max={600}
                          value={cooldownSec}
                          onChange={(e) => setCooldownSec(Number(e.target.value))}
                          className="w-1/2 rounded-lg bg-[#0B0C0E] border border-white/10 px-2.5 py-2 text-[#F3F4F6] font-mono"
                          title="Non-speaker cooldown seconds (300 = 5 min)"
                        />
                      </div>
                    </label>

                    <label className="space-y-1">
                      <span className="text-[#9CA3AF]">Creator Showcase / Merch Slot (Optional)</span>
                      <input
                        type="text"
                        value={promoLabel}
                        onChange={(e) => setPromoLabel(e.target.value)}
                        placeholder="New vinyl drop / Indie EP…"
                        className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[#F3F4F6]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[#9CA3AF]">Showcase Link (Optional)</span>
                      <input
                        type="url"
                        value={promoUrl}
                        onChange={(e) => setPromoUrl(e.target.value)}
                        placeholder="https://…"
                        className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[#F3F4F6]"
                      />
                    </label>
                    <label className="flex items-center gap-2 pt-5 text-[#D1D5DB] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={videosOnly}
                        onChange={(e) => setVideosOnly(e.target.checked)}
                        className="accent-[#E08E45]"
                      />
                      <span>Videos Only room</span>
                    </label>
                  </div>

                  <div className="flex justify-end gap-2 pt-2 border-t border-white/[0.06]">
                    <button
                      type="button"
                      onClick={() => setShowCreateJam(false)}
                      className="px-3 py-1.5 text-xs text-[#9CA3AF] hover:text-white"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={creatingJam}
                      onClick={() => void handleCreateJamSubmit()}
                      className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] disabled:opacity-50"
                    >
                      {creatingJam ? 'Launching…' : 'Launch Jam Room'}
                    </button>
                  </div>
                </div>
              )}

              {/* Active Jam Workspace OR Directory of Jams */}
              {!activeJam ? (
                <div className="space-y-4">
                  {!user && (
                    <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-6 text-center space-y-3">
                      <Users className="w-8 h-8 text-[#E08E45] mx-auto" />
                      <h2 className="text-base font-display font-semibold text-[#F3F4F6]">
                        Sign in to join live Jams &amp; real-time song chat
                      </h2>
                      <p className="text-xs text-[#9CA3AF] max-w-md mx-auto leading-relaxed">
                        Solo Rehearsals, local music, and 3D visualizers work offline right now. Sign in with Google to host or enter live cloud Jam rooms with friends.
                      </p>
                      <button
                        type="button"
                        onClick={() => void onSignIn()}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59]"
                      >
                        <LogIn className="w-3.5 h-3.5" />
                        <span>Sign In with Google</span>
                      </button>
                    </div>
                  )}

                  {user && jams.length === 0 ? (
                    <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-8 text-center space-y-2">
                      <p className="text-sm font-medium text-[#F3F4F6]">No active Jams yet</p>
                      <p className="text-xs text-[#9CA3AF]">
                        Click &ldquo;Host / Schedule Jam&rdquo; above to launch the first room.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {jams.map((jam) => (
                        <div
                          key={jam.id}
                          className="rounded-xl bg-[#111318] border border-white/[0.08] p-5 flex flex-col justify-between gap-4 hover:border-[#E08E45]/50 transition-colors"
                        >
                          <div className="space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="text-sm font-display font-semibold text-[#F3F4F6]">
                                {jam.title}
                              </h3>
                              <span
                                className={`text-[10px] font-mono px-2 py-0.5 rounded shrink-0 ${
                                  jam.status === 'ghost-train'
                                    ? 'bg-zinc-800 text-zinc-400'
                                    : 'bg-emerald-500/15 text-emerald-300'
                                }`}
                              >
                                {jam.status === 'ghost-train' ? 'GHOST TRAIN' : jam.scheduleLabel}
                              </span>
                            </div>
                            <div className="text-xs text-[#9CA3AF]">
                              Host: {jam.hostName} · {jam.genre} · Age {jam.ageRating}
                            </div>
                            {jam.activeTrackTitle && (
                              <div className="text-xs text-[#D1D5DB] truncate bg-[#0B0C0E] rounded px-2.5 py-1.5 border border-white/[0.06]">
                                Playing: {jam.activeTrackTitle} — {jam.activeTrackArtist}
                              </div>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => onSelectJam(jam.id)}
                            className="w-full py-2 rounded-lg text-xs font-semibold bg-[#1B1F28] border border-white/10 text-[#F3F4F6] hover:border-[#E08E45] transition-colors"
                          >
                            {jam.status === 'ghost-train' ? 'Read Archived Ghost Train' : 'Enter Jam Room'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                /* ─── INSIDE ACTIVE JAM ROOM ─── */
                <div className="space-y-5">
                  {safetyBanner && (
                    <div className="rounded-lg bg-red-500/12 border border-red-500/30 px-4 py-2.5 text-xs text-red-200 flex items-center justify-between gap-3">
                      <span className="inline-flex items-center gap-2">
                        <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
                        <span>{safetyBanner}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setSafetyBanner(null)}
                        className="text-red-300 hover:text-white text-[11px]"
                      >
                        Dismiss
                      </button>
                    </div>
                  )}

                  {/* Top Jam Action Strip: Creator Promo, Mix-In Requests, Connect & Spread, Ghost Train */}
                  <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>AI Safety Active</span>
                      </span>
                      {activeJam.promoLabel && (
                        <a
                          href={activeJam.promoUrl || '#'}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#E08E45]/15 text-[#E08E45] hover:bg-[#E08E45]/25 transition-colors"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>{activeJam.promoLabel}</span>
                          {activeJam.promoUrl && <ExternalLink className="w-3 h-3" />}
                        </a>
                      )}
                      {!isSpeaker && activeJam.status !== 'ghost-train' && user && (
                        <button
                          type="button"
                          onClick={() =>
                            void requestMixIn(
                              activeJam,
                              user.uid,
                              myProfile?.displayName || user.displayName || 'Listener'
                            ).then(() => onNotify('Sent "Hey, mix me in?" request to host!'))
                          }
                          className="px-2.5 py-1 rounded bg-[#1B1F27] border border-white/10 text-[#F3F4F6] hover:border-[#E08E45]"
                        >
                          Hey, mix me in?
                        </button>
                      )}
                      {isHost && activeJam.mixInRequests.length > 0 && (
                        <div className="flex items-center gap-1.5">
                          {activeJam.mixInRequests.map((tok) => {
                            const [reqUid, reqName] = tok.split(':');
                            return (
                              <button
                                key={tok}
                                type="button"
                                onClick={() =>
                                  void approveSpeakerMixIn(activeJam, reqUid).then(() =>
                                    onNotify(`Mixed in ${reqName || 'listener'} as Speaker!`)
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                              >
                                <UserCheck className="w-3 h-3" />
                                <span>Mix in {reqName || 'user'}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {/* Connect & Spread */}
                      <button
                        type="button"
                        onClick={() => void handleCopyInvite()}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs bg-[#171A21] border border-white/10 text-[#D1D5DB] hover:text-white"
                      >
                        {copiedInvite ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                        <span>Invite Link</span>
                      </button>
                      <div className="flex items-center gap-1">
                        <input
                          type="email"
                          value={inviteEmail}
                          onChange={(e) => setInviteEmail(e.target.value)}
                          placeholder="Friend email…"
                          className="w-36 rounded bg-[#0B0C0E] border border-white/10 px-2 py-1 text-xs text-[#F3F4F6]"
                        />
                        <button
                          type="button"
                          onClick={handleSendInviteEmail}
                          className="p-1.5 rounded bg-[#171A21] border border-white/10 text-[#E08E45] hover:bg-[#1E222D]"
                          title="Send Visual Music Party email invite"
                        >
                          <Mail className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {isHost && activeJam.status !== 'ghost-train' && (
                        <button
                          type="button"
                          onClick={() =>
                            void archiveJamToGhostTrain(activeJam.id).then(() =>
                              onNotify('Jam archived as a Ghost Train with conversations intact!')
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs bg-[#1B1F27] text-[#9CA3AF] hover:text-white"
                          title="Lock and preserve this session & chat as a Ghost Train archive"
                        >
                          <Archive className="w-3.5 h-3.5" />
                          <span>Archive Ghost Train</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Whispr Open-Mic Request Bar + Quick Queue Current Track */}
                  {activeJam.status !== 'ghost-train' && (
                    <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 space-y-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={handleWhisprVoiceMic}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                            whisprListening
                              ? 'bg-cyan-400 text-[#0B0C0E]'
                              : 'bg-[#181B22] border border-cyan-400/40 text-cyan-300 hover:bg-cyan-400/15'
                          }`}
                        >
                          <Mic className="w-3.5 h-3.5" />
                          <span>{whisprListening ? 'Listening…' : 'Whispr Mic'}</span>
                        </button>
                        <input
                          type="text"
                          value={whisprInput}
                          onChange={(e) => setWhisprInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void handleRunWhispr();
                          }}
                          placeholder='Whispr a request… e.g. "audition Midnight Groove" or "queue Miles Davis"'
                          className="flex-1 min-w-[220px] rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-1.5 text-xs text-[#F3F4F6] placeholder-[#4B5563]"
                        />
                        <button
                          type="button"
                          onClick={() => void handleRunWhispr()}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#1D212B] text-[#F3F4F6] hover:bg-[#272C3A]"
                        >
                          Send Whispr
                        </button>
                      </div>

                      {currentTrack && (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06] text-xs">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <span className="text-[#9CA3AF]">Your Deck:</span>
                            <span className="text-[#F3F4F6] font-medium truncate max-w-[200px]">
                              {currentTrack.title}
                            </span>
                            <input
                              type="url"
                              value={purchaseUrlDraft}
                              onChange={(e) => setPurchaseUrlDraft(e.target.value)}
                              placeholder="Optional album/buy link…"
                              className="w-40 rounded bg-[#0B0C0E] border border-white/10 px-2 py-1 text-[11px] text-[#F3F4F6]"
                            />
                            <label className="inline-flex items-center gap-1 text-[11px] text-[#9CA3AF]">
                              <input
                                type="checkbox"
                                checked={isNewReleaseDraft}
                                onChange={(e) => setIsNewReleaseDraft(e.target.checked)}
                                className="accent-[#E08E45]"
                              />
                              <span>NEW / On Sale</span>
                            </label>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleSubmitTrackToJam(currentTrack, 'audition')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#181B22] border border-white/10 text-[#F3F4F6] hover:border-[#E08E45]"
                            >
                              <Headphones className="w-3 h-3 text-[#E08E45]" />
                              <span>Drop Audition</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleSubmitTrackToJam(currentTrack, 'queued')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#E08E45] text-[#0B0C0E] font-semibold hover:bg-[#EB9F59]"
                            >
                              <Plus className="w-3 h-3" />
                              <span>Queue to Jam</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Two-Column Split: Left = Jam Queue & Auditions | Right = Song-Attached Messages & Sub Talks */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                    {/* Queue & Auditions Column */}
                    <div className="lg:col-span-5 rounded-xl bg-[#111318] border border-white/[0.08] p-4 space-y-3">
                      <div className="flex items-center justify-between border-b border-white/[0.06] pb-2.5">
                        <span className="text-xs font-display font-semibold text-[#F3F4F6]">
                          Jam Queue &amp; Auditions ({jamQueue.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedQueueItemId('room')}
                          className={`text-[11px] px-2 py-0.5 rounded ${
                            selectedQueueItemId === 'room'
                              ? 'bg-[#E08E45] text-[#0B0C0E] font-semibold'
                              : 'text-[#9CA3AF] hover:text-white'
                          }`}
                        >
                          All Room Chat
                        </button>
                      </div>

                      {jamQueue.length === 0 ? (
                        <p className="text-xs text-[#6B7280] py-6 text-center">
                          Drop an Audition or Whispr a song above to start the shared queue.
                        </p>
                      ) : (
                        <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                          {jamQueue.map((item) => {
                            const selected = selectedQueueItemId === item.id;
                            const msgCount = jamMessages.filter((m) => m.queueItemId === item.id).length;
                            const matchedLocal = catalog.find(
                              (t) =>
                                (item.matchKey &&
                                  (t.matchKey || computeMatchKey(t.title, t.artist).key) ===
                                    item.matchKey) ||
                                t.title.toLowerCase() === item.title.toLowerCase()
                            );
                            return (
                              <div
                                key={item.id}
                                className={`rounded-lg border p-3 space-y-2 transition-colors ${
                                  selected
                                    ? 'bg-[#1A1E28] border-[#E08E45]/60'
                                    : 'bg-[#0D0F14] border-white/[0.06]'
                                }`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedQueueItemId(item.id)}
                                    className="text-left min-w-0 flex-1"
                                  >
                                    <div className="text-xs font-medium text-[#F3F4F6] truncate">
                                      {item.title}
                                      {item.isNewRelease && (
                                        <span className="ml-1.5 text-[10px] font-mono text-[#E08E45]">
                                          NEW
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[11px] text-[#9CA3AF] truncate">
                                      {item.artist} · by {item.requesterName} · {item.queueStatus}
                                    </div>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!user}
                                    onClick={() =>
                                      user &&
                                      void upvoteJamQueueItem(activeJam.id, item, user.uid).then(
                                        (ok) => ok && onNotify(`Upvoted "${item.title}"!`)
                                      )
                                    }
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#181B22] text-[11px] font-mono text-[#E08E45] hover:bg-[#222733] shrink-0"
                                  >
                                    <ThumbsUp className="w-3 h-3" />
                                    <span>{item.upvotes}</span>
                                  </button>
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/[0.05] text-[11px]">
                                  <div className="flex items-center gap-2">
                                    {matchedLocal && (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => onAuditionTrack(matchedLocal)}
                                          className="inline-flex items-center gap-1 text-[#E08E45] hover:underline"
                                        >
                                          <Headphones className="w-3 h-3" />
                                          <span>Audition ({settings.auditionSeconds}s)</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => onPlayTrack(matchedLocal)}
                                          className="inline-flex items-center gap-1 text-[#D1D5DB] hover:text-white"
                                        >
                                          <Play className="w-3 h-3 fill-current" />
                                          <span>Play</span>
                                        </button>
                                      </>
                                    )}
                                    {item.purchaseUrl && (
                                      <a
                                        href={item.purchaseUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex items-center gap-0.5 text-emerald-400 hover:underline"
                                      >
                                        <span>Buy</span>
                                        <ExternalLink className="w-2.5 h-2.5" />
                                      </a>
                                    )}
                                  </div>

                                  <div className="flex items-center gap-2">
                                    {isHost && item.queueStatus === 'audition' && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void promoteJamQueueItem(activeJam.id, item.id, 'queued')
                                        }
                                        className="text-emerald-400 hover:underline"
                                      >
                                        Approve
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => setSelectedQueueItemId(item.id)}
                                      className="inline-flex items-center gap-1 text-[#9CA3AF] hover:text-white"
                                    >
                                      <MessageSquare className="w-3 h-3" />
                                      <span>{msgCount}</span>
                                    </button>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Song-Attached Messaging & Nested Sub Talks Column */}
                    <div className="lg:col-span-7 rounded-xl bg-[#111318] border border-white/[0.08] p-4 flex flex-col justify-between gap-3">
                      <div className="space-y-3">
                        <div className="flex items-center justify-between border-b border-white/[0.06] pb-2.5">
                          <span className="text-xs font-display font-semibold text-[#F3F4F6]">
                            {selectedQueueItemId === 'room'
                              ? 'Live Jam Messages & Sub Talks (Mirrored in Visualizer)'
                              : `Track Thread: ${
                                  jamQueue.find((q) => q.id === selectedQueueItemId)?.title || 'Song'
                                }`}
                          </span>
                          <span className="text-[11px] font-mono text-[#6B7280]">
                            Max {activeJam.maxMessageLength} chars
                          </span>
                        </div>

                        <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
                          {filteredTopMessages.length === 0 ? (
                            <p className="text-xs text-[#6B7280] py-10 text-center">
                              No messages on this track yet. Start the conversation below — live messages also scroll cleanly across the 3D visualizer.
                            </p>
                          ) : (
                            filteredTopMessages.map((msg) => {
                              const replies = subTalksByParent.get(msg.id) ?? [];
                              return (
                                <div
                                  key={msg.id}
                                  className="rounded-lg bg-[#0D0F14] border border-white/[0.06] p-3 space-y-2"
                                >
                                  <div className="flex items-center justify-between gap-2 text-[11px]">
                                    <div className="flex items-center gap-1.5">
                                      <span
                                        className={`w-1.5 h-1.5 rounded-full ${
                                          STATUS_META[msg.authorStatus]?.dot || 'bg-emerald-400'
                                        }`}
                                      />
                                      <span className="font-semibold text-[#F3F4F6]">
                                        {msg.authorName}
                                      </span>
                                      {msg.reasonTag && (
                                        <span className="font-mono text-[#E08E45]">
                                          #{msg.reasonTag}
                                        </span>
                                      )}
                                    </div>
                                    {activeJam.status !== 'ghost-train' && (
                                      <button
                                        type="button"
                                        onClick={() => setReplyParentId(msg.id)}
                                        className="text-[#9CA3AF] hover:text-[#E08E45]"
                                      >
                                        Sub Talk ({replies.length})
                                      </button>
                                    )}
                                  </div>
                                  <p className="text-xs text-[#D1D5DB] leading-relaxed">{msg.text}</p>

                                  {replies.length > 0 && (
                                    <div className="pl-3 border-l border-[#E08E45]/30 space-y-1.5 pt-1">
                                      {replies.map((sub) => (
                                        <div key={sub.id} className="text-[11px] space-y-0.5">
                                          <span className="font-medium text-[#E08E45]">
                                            {sub.authorName}:{' '}
                                          </span>
                                          <span className="text-[#D1D5DB]">{sub.text}</span>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              );
                            })
                          )}
                        </div>
                      </div>

                      {activeJam.status !== 'ghost-train' && (
                        <div className="pt-2 border-t border-white/[0.07] space-y-2">
                          {replyParentId && (
                            <div className="flex items-center justify-between text-[11px] text-[#E08E45]">
                              <span>Replying in Sub Talk…</span>
                              <button
                                type="button"
                                onClick={() => setReplyParentId('')}
                                className="text-[#9CA3AF] hover:text-white"
                              >
                                Cancel
                              </button>
                            </div>
                          )}
                          <div className="flex items-center gap-2">
                            <select
                              value={reasonTag}
                              onChange={(e) => setReasonTag(e.target.value)}
                              className="rounded-lg bg-[#0B0C0E] border border-white/10 px-2 py-2 text-xs text-[#9CA3AF]"
                              aria-label="Message reason tag"
                            >
                              <option value="vibe">#vibe</option>
                              <option value="memory">#memory</option>
                              <option value="work">#work</option>
                              <option value="shoutout">#shoutout</option>
                            </select>
                            <input
                              type="text"
                              maxLength={activeJam.maxMessageLength}
                              value={chatDraft}
                              onChange={(e) => setChatDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') void handleSendMessage();
                              }}
                              placeholder={
                                replyParentId
                                  ? 'Add to Sub Talk (address & safety monitored)…'
                                  : 'Comment on this track (no home addresses)…'
                              }
                              className="flex-1 rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-xs text-[#F3F4F6] placeholder-[#4B5563]"
                            />
                            <button
                              type="button"
                              disabled={sendingChat || !chatDraft.trim()}
                              onClick={() => void handleSendMessage()}
                              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] disabled:opacity-40"
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>Send</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ─── TAB 2: SOLO REHEARSAL ("HAUNTED HOUSE" JOURNAL) ─── */}
          {subtab === 'rehearsal' && (
            <div className="space-y-5">
              <div>
                <h1 className="text-xl font-display font-semibold text-[#F3F4F6]">
                  Solo Rehearsal &amp; Haunted House Journal
                </h1>
                <p className="text-xs text-[#9CA3AF] mt-0.5">
                  Stay completely solo and capture timestamped sub-thoughts, production notes, or starred memories on whatever track is playing — saved locally offline.
                </p>
              </div>

              <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-5 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#D1D5DB] font-medium">
                    {currentTrack
                      ? `Now Rehearsing: ${currentTrack.title} — ${currentTrack.artist}`
                      : 'Play any track to stamp notes with its exact playback time'}
                  </span>
                  <span className="font-mono text-[#E08E45] tabular-nums">
                    @{Math.floor(currentTimeSec / 60)}:{String(Math.floor(currentTimeSec % 60)).padStart(2, '0')}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={journalDraft}
                    onChange={(e) => setJournalDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && journalDraft.trim()) {
                        onAddRehearsalNote(journalDraft.trim(), journalStarred);
                        setJournalDraft('');
                        setJournalStarred(false);
                      }
                    }}
                    placeholder="Jot a solo rehearsal note or starred memory…"
                    className="flex-1 min-w-[240px] rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-xs text-[#F3F4F6]"
                  />
                  <button
                    type="button"
                    onClick={() => setJournalStarred((v) => !v)}
                    className={`p-2 rounded-lg border transition-colors ${
                      journalStarred
                        ? 'bg-[#E08E45]/20 border-[#E08E45] text-[#E08E45]'
                        : 'bg-[#181B22] border-white/10 text-[#9CA3AF]'
                    }`}
                    title="Star this rehearsal moment"
                  >
                    <Star className={`w-4 h-4 ${journalStarred ? 'fill-current' : ''}`} />
                  </button>
                  <button
                    type="button"
                    disabled={!journalDraft.trim()}
                    onClick={() => {
                      onAddRehearsalNote(journalDraft.trim(), journalStarred);
                      setJournalDraft('');
                      setJournalStarred(false);
                    }}
                    className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] disabled:opacity-40"
                  >
                    Save Note
                  </button>
                </div>
              </div>

              {rehearsalNotes.length === 0 ? (
                <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-10 text-center text-xs text-[#6B7280] space-y-2">
                  <BookOpen className="w-7 h-7 mx-auto text-[#4B5563]" />
                  <p>No solo Haunted House journal notes saved yet.</p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {rehearsalNotes.map((note) => (
                    <div
                      key={note.id}
                      className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 flex items-start justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="text-xs font-medium text-[#F3F4F6]">
                          {note.trackTitle}{' '}
                          <span className="text-[#6B7280] font-normal">· {note.trackArtist}</span>{' '}
                          <span className="font-mono text-[#E08E45] ml-1">
                            @{Math.floor(note.timestampSec / 60)}:
                            {String(Math.floor(note.timestampSec % 60)).padStart(2, '0')}
                          </span>
                        </div>
                        <p className="text-xs text-[#D1D5DB]">{note.text}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onToggleRehearsalStar(note.id)}
                        className={note.starred ? 'text-[#E08E45]' : 'text-[#6B7280] hover:text-white'}
                      >
                        <Star className={`w-4 h-4 ${note.starred ? 'fill-current' : ''}`} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ─── TAB 3: STATIONS & WORMS -> VIRUS POOL ─── */}
          {subtab === 'stations' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-xl font-display font-semibold text-[#F3F4F6]">
                    Community Stations &amp; Worms Discovery Pool
                  </h1>
                  <p className="text-xs text-[#9CA3AF] mt-0.5">
                    Drop a &ldquo;Worm&rdquo; — a song you want others to hear. Upvoted tracks rise into hybrid Stations, and a bucket reaching 100+ Worms becomes a &ldquo;Virus&rdquo; Station candidate.
                  </p>
                </div>
                {currentTrack && user && (
                  <button
                    type="button"
                    onClick={() =>
                      void submitWormTrack({
                        submitterUid: user.uid,
                        submitterName: myProfile?.displayName || user.displayName || 'Listener',
                        track: currentTrack,
                      }).then(() => onNotify(`Dropped "${currentTrack.title}" into the Worms pool!`))
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59]"
                  >
                    <Flame className="w-3.5 h-3.5" />
                    <span>Drop Current Track as Worm</span>
                  </button>
                )}
              </div>

              {!user ? (
                <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-8 text-center text-xs text-[#9CA3AF]">
                  Sign in with Google to view and upvote community Worms &amp; hybrid Stations.
                </div>
              ) : worms.length === 0 ? (
                <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-8 text-center text-xs text-[#6B7280]">
                  The Worms pool is open — play a song and click &ldquo;Drop Current Track as Worm&rdquo; to seed the first station candidate!
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {worms.map((worm) => {
                    const pct = Math.min(100, worm.upvotes);
                    return (
                      <div
                        key={worm.id}
                        className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-[#F3F4F6] truncate">
                              {worm.title}
                            </div>
                            <div className="text-xs text-[#9CA3AF] truncate">
                              {worm.artist} · {worm.genre} · shared by {worm.submitterName}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              void upvoteWormTrack(worm, user.uid).then(
                                (ok) => ok && onNotify(`Upvoted Worm "${worm.title}"`)
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#181B22] text-xs font-mono text-[#E08E45] hover:bg-[#232834] shrink-0"
                          >
                            <ThumbsUp className="w-3 h-3" />
                            <span>{worm.upvotes}</span>
                          </button>
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] font-mono text-[#6B7280]">
                            <span>
                              {worm.stage === 'virus-station' ? 'VIRUS STATION ACTIVE' : 'WORM POOL'}
                            </span>
                            <span>{pct} / 100 to Virus Station</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-[#0B0C0E] overflow-hidden">
                            <div
                              className="h-full bg-[#E08E45] transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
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
    </div>
  );
}
