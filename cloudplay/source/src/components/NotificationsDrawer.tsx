import { useMemo } from 'react';
import {
  Bell,
  BellRing,
  Check,
  CheckCircle2,
  Disc3,
  EyeOff,
  Film,
  Image as ImageIcon,
  ListMusic,
  Monitor,
  Music2,
  Play,
  Radio,
  Send,
  ShieldCheck,
  Trash2,
  User,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  FazeShareDoc,
  isProfileOnline,
  normalizeFazeHandle,
  PublicProfileDoc,
} from '../social/types';
import {
  EyeballSafeguardMode,
  STREAM_DETECTION_META,
  WindowStreamInvite,
} from './WindowStreamStudio';

export interface ActiveTransferState {
  shareId: string;
  role: 'sender' | 'receiver';
  progress: number;
  statusText: string;
  error?: string;
}

interface NotificationsDrawerProps {
  open: boolean;
  onClose: () => void;
  isSignedIn: boolean;
  myFazeHandle: string;
  myIncomingShareLimit: number;
  inbox: FazeShareDoc[];
  sent: FazeShareDoc[];
  publicProfiles: PublicProfileDoc[];
  activeTransfers: Record<string, ActiveTransferState>;
  streamedBlobUrls: Record<string, string>;
  desktopAlertPermission: NotificationPermission | 'unsupported';
  onRequestDesktopAlerts: () => void;
  onUpdateIncomingShareLimit: (limit: number) => void;
  onSignInRequest: () => void;
  onOpenShare: (share: FazeShareDoc) => void;
  onRequestLiveStream: (share: FazeShareDoc) => void;
  onStartSenderStream: (share: FazeShareDoc) => void;
  onMarkAcknowledged: (share: FazeShareDoc) => void;
  onDeleteShare: (shareId: string) => void;
  activeStreamInvite?: WindowStreamInvite | null;
  onJoinWindowStream?: (safeguardMode: EyeballSafeguardMode) => void;
}

function ItemBadgeIcon({ type }: { type: FazeShareDoc['itemType'] }) {
  switch (type) {
    case 'video':
      return <Film className="w-3.5 h-3.5 text-[#E08E45]" />;
    case 'image':
      return <ImageIcon className="w-3.5 h-3.5 text-[#E08E45]" />;
    case 'album':
      return <Disc3 className="w-3.5 h-3.5 text-[#E08E45]" />;
    case 'artist':
      return <User className="w-3.5 h-3.5 text-[#E08E45]" />;
    case 'playlist':
      return <ListMusic className="w-3.5 h-3.5 text-[#E08E45]" />;
    default:
      return <Music2 className="w-3.5 h-3.5 text-[#E08E45]" />;
  }
}

export function NotificationsDrawer({
  open,
  onClose,
  isSignedIn,
  myFazeHandle,
  myIncomingShareLimit,
  inbox,
  sent,
  publicProfiles,
  activeTransfers,
  streamedBlobUrls,
  desktopAlertPermission,
  onRequestDesktopAlerts,
  onUpdateIncomingShareLimit,
  onSignInRequest,
  onOpenShare,
  onRequestLiveStream,
  onStartSenderStream,
  onMarkAcknowledged,
  onDeleteShare,
  activeStreamInvite,
  onJoinWindowStream,
}: NotificationsDrawerProps) {
  const profileLookup = useMemo(() => {
    const byUid = new Map<string, PublicProfileDoc>();
    const byHandle = new Map<string, PublicProfileDoc>();
    for (const p of publicProfiles) {
      byUid.set(p.uid, p);
      const h = normalizeFazeHandle(p.fazeHandle || p.displayName);
      if (h) byHandle.set(h, p);
    }
    return { byUid, byHandle };
  }, [publicProfiles]);

  const isPeerOnline = (uid: string, handle: string): boolean => {
    const byUid = uid ? profileLookup.byUid.get(uid) : undefined;
    if (byUid) return isProfileOnline(byUid);
    const norm = normalizeFazeHandle(handle);
    const byHandle = norm ? profileLookup.byHandle.get(norm) : undefined;
    return isProfileOnline(byHandle);
  };

  if (!open) return null;

  const readyToStreamOutbound = sent.filter((s) => {
    if (!s.requiresLiveStream || s.streamStatus === 'completed') return false;
    return s.streamStatus === 'requested' || isPeerOnline(s.recipientUid, s.recipientHandle);
  });

  const readyToReceiveInbound = inbox.filter((s) => {
    if (!s.requiresLiveStream || streamedBlobUrls[s.id]) return false;
    return isPeerOnline(s.senderUid, s.senderHandle);
  });

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 flex justify-end"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md h-full bg-[#111318] border-l border-white/10 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.08] bg-[#14171E] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <BellRing className="w-4 h-4 text-[#E08E45]" />
            <div>
              <h2 className="text-sm font-display font-semibold text-[#F3F4F6]">
                FAZE Live Drops &amp; Stream Alerts
              </h2>
              <div className="text-[11px] text-[#9CA3AF] flex items-center gap-1.5">
                {isSignedIn ? (
                  <>
                    <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    <span>
                      Online as <span className="font-mono text-[#E08E45]">@{myFazeHandle}</span> · Ready to stream
                    </span>
                  </>
                ) : (
                  <>
                    <span className="inline-block w-1.5 h-1.5 rounded-full bg-amber-400" />
                    <span>Sign in to send/receive live online alerts</span>
                  </>
                )}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#9CA3AF] hover:text-white hover:bg-white/[0.06]"
            aria-label="Close notifications"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Desktop OS Alert Permission + Configurable Incoming Limit Bar */}
        <div className="px-5 py-2.5 border-b border-white/[0.06] bg-[#0D1016] space-y-2 text-[11px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#9CA3AF]">
              {desktopAlertPermission === 'granted'
                ? 'Desktop notifications enabled for online drops & stream requests.'
                : desktopAlertPermission === 'denied'
                  ? 'Browser notifications blocked — in-app live alerts remain active.'
                  : desktopAlertPermission === 'unsupported'
                    ? 'In-app live alerts & chime active.'
                    : 'Get alerted the moment a peer comes online to stream their data.'}
            </span>
            {desktopAlertPermission === 'default' && (
              <button
                type="button"
                onClick={onRequestDesktopAlerts}
                className="px-2.5 py-1 rounded bg-[#E08E45]/20 border border-[#E08E45]/50 text-[#E08E45] hover:bg-[#E08E45]/30 font-medium whitespace-nowrap shrink-0"
              >
                Enable OS Alerts
              </button>
            )}
          </div>
          {isSignedIn && (
            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/[0.05]">
              <span className="text-[#9CA3AF]">
                Max items others can send you at once (default 5):
              </span>
              <div className="inline-flex items-center gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={myIncomingShareLimit}
                  onChange={(e) => {
                    const n = Math.floor(Number(e.target.value));
                    if (Number.isFinite(n)) {
                      onUpdateIncomingShareLimit(Math.max(1, Math.min(50, n)));
                    }
                  }}
                  aria-label="Max incoming tracks per drop"
                  className="w-14 rounded bg-[#0B0C0E] border border-white/15 px-2 py-0.5 text-center font-mono text-xs text-[#F3F4F6] focus:outline-none focus:border-[#E08E45]"
                />
                <span className="text-[10px] font-mono text-[#6B7280]">tracks</span>
              </div>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {!isSignedIn && (
            <div className="rounded-xl bg-[#1A1410] border border-[#E08E45]/35 p-4 space-y-2.5 text-xs">
              <div className="font-semibold text-[#F5CFA0]">
                Both Users Must Be Online to Stream Local Data
              </div>
              <p className="text-[#D1D5DB] leading-relaxed">
                Sign in with your Google FAZE account to broadcast your live online status, alert friends when you send items, and stream local audio, video, or images peer-to-peer whenever you&apos;re both online.
              </p>
              <button
                type="button"
                onClick={onSignInRequest}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59]"
              >
                Sign In to Go Online
              </button>
            </div>
          )}

          {/* Live Window Stream Attendee Invite Card (Click to Join + Safeguard Eyeballs) */}
          {activeStreamInvite && onJoinWindowStream && (
            <div className="rounded-xl bg-[#101A26] border border-[#38BDF8]/45 p-3.5 space-y-2.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#38BDF8]/15 border border-[#38BDF8]/40 flex items-center justify-center shrink-0">
                    <Monitor className="w-4 h-4 text-[#38BDF8]" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-semibold text-[#F3F4F6] truncate">
                      {activeStreamInvite.hostName} started a Window Stream
                    </div>
                    <div className="text-[11px] text-[#9CA3AF] truncate">
                      {activeStreamInvite.windowTitle}
                      {activeStreamInvite.jamTitle ? ` · ${activeStreamInvite.jamTitle}` : ''}
                    </div>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-400/35 shrink-0">
                  <ShieldCheck className="w-3 h-3" />
                  {STREAM_DETECTION_META[activeStreamInvite.detectionLevel].shortLabel}
                </span>
              </div>
              <p className="text-[11px] text-[#CBD5E1] leading-relaxed">
                Click to join the live stream. XXX Protection Level:{' '}
                <strong className="text-white">
                  {STREAM_DETECTION_META[activeStreamInvite.detectionLevel].label}
                </strong>{' '}
                — you can safeguard your eyeballs before viewing.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onJoinWindowStream('blur');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/30"
                >
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>Safeguard Eyeballs &amp; Join</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onJoinWindowStream('off');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-[#38BDF8] text-[#0B0C0E] hover:bg-[#7DD3FC]"
                >
                  <Play className="w-3 h-3 fill-current" />
                  <span>Click to Join</span>
                </button>
              </div>
            </div>
          )}

          {/* Both-Online Action Banner */}
          {isSignedIn && (readyToStreamOutbound.length > 0 || readyToReceiveInbound.length > 0) && (
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/35 p-3.5 space-y-1 text-xs">
              <div className="flex items-center gap-2 font-semibold text-emerald-300">
                <Radio className="w-4 h-4 animate-pulse" />
                <span>Both Online — Live Data Streaming Ready!</span>
              </div>
              <p className="text-[11px] text-emerald-200/80">
                {readyToStreamOutbound.length > 0
                  ? `${readyToStreamOutbound.length} recipient${readyToStreamOutbound.length === 1 ? ' is' : 's are'} online now to receive your local stream.`
                  : `${readyToReceiveInbound.length} sender${readyToReceiveInbound.length === 1 ? ' is' : 's are'} online right now and can stream their file to you.`}
              </p>
            </div>
          )}

          {/* Incoming Drops */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF] flex items-center gap-1.5">
                <Bell className="w-3.5 h-3.5 text-[#E08E45]" />
                <span>Incoming Drops ({inbox.length})</span>
              </h3>
            </div>

            {inbox.length === 0 ? (
              <div className="rounded-xl bg-[#0D1016] border border-white/[0.06] p-4 text-xs text-[#6B7280]">
                No incoming FAZE drops yet. Share your handle{' '}
                <span className="font-mono text-[#D1D5DB]">@{myFazeHandle || 'username'}</span> so friends can alert &amp; stream items to you.
              </div>
            ) : (
              <div className="space-y-2.5">
                {inbox.map((item) => {
                  const senderOnline = isPeerOnline(item.senderUid, item.senderHandle);
                  const transfer = activeTransfers[item.id];
                  const receivedBlobUrl = streamedBlobUrls[item.id];
                  const needsStream = item.requiresLiveStream && !receivedBlobUrl;

                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl border p-3.5 space-y-2.5 transition-colors ${
                        !item.acknowledged
                          ? 'bg-[#171B24] border-[#E08E45]/45'
                          : 'bg-[#0E1117] border-white/[0.07]'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <div className="w-9 h-9 rounded-lg bg-[#1C212C] border border-white/[0.08] flex items-center justify-center shrink-0 overflow-hidden">
                          {item.artworkUrl ? (
                            <img
                              src={item.artworkUrl}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <ItemBadgeIcon type={item.itemType} />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[#F3F4F6] truncate">
                              {item.title}
                            </span>
                            <button
                              type="button"
                              onClick={() => onDeleteShare(item.id)}
                              className="p-1 text-[#6B7280] hover:text-red-400 shrink-0"
                              title="Remove drop"
                              aria-label="Remove drop"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <div className="text-[11px] text-[#9CA3AF] truncate">
                            from <span className="font-mono text-[#E08E45]">@{item.senderHandle || item.senderName}</span>
                            {item.artist ? ` · ${item.artist}` : ''}
                          </div>
                          {item.note && (
                            <div className="text-[11px] text-[#D1D5DB] italic mt-1 line-clamp-2">
                              &ldquo;{item.note}&rdquo;
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Sender Live Presence Status */}
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span
                          className={`inline-flex items-center gap-1.5 font-medium ${
                            senderOnline ? 'text-emerald-400' : 'text-[#6B7280]'
                          }`}
                        >
                          {senderOnline ? (
                            <>
                              <Wifi className="w-3 h-3" />
                              <span>
                                @{item.senderHandle || 'sender'} is online
                                {needsStream ? ' & can stream now' : ''}
                              </span>
                            </>
                          ) : (
                            <>
                              <WifiOff className="w-3 h-3" />
                              <span>
                                {needsStream
                                  ? 'Sender offline — will alert when they come online'
                                  : 'Sender offline (cloud link playable anytime)'}
                              </span>
                            </>
                          )}
                        </span>
                        {!item.acknowledged && (
                          <button
                            type="button"
                            onClick={() => onMarkAcknowledged(item)}
                            className="inline-flex items-center gap-1 text-[10px] text-[#9CA3AF] hover:text-white"
                          >
                            <Check className="w-3 h-3" />
                            <span>Mark read</span>
                          </button>
                        )}
                      </div>

                      {/* Active Transfer Progress */}
                      {transfer && (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className={transfer.error ? 'text-red-400' : 'text-emerald-300'}>
                              {transfer.error || transfer.statusText}
                            </span>
                            <span className="font-mono text-[#9CA3AF]">{transfer.progress}%</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                            <div
                              className={`h-full transition-all ${
                                transfer.error ? 'bg-red-500' : 'bg-emerald-400'
                              }`}
                              style={{ width: `${Math.max(4, transfer.progress)}%` }}
                            />
                          </div>
                        </div>
                      )}

                      {/* Action Row */}
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        {needsStream ? (
                          <>
                            {item.streamStatus === 'requested' && !transfer && (
                              <span className="text-[11px] text-amber-300 font-medium">
                                Stream requested — waiting for @{item.senderHandle} to send data…
                              </span>
                            )}
                            {item.streamStatus !== 'requested' && !transfer && (
                              <button
                                type="button"
                                disabled={!senderOnline}
                                onClick={() => onRequestLiveStream(item)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-500 text-[#0B0C0E] hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed"
                              >
                                <Radio className="w-3.5 h-3.5" />
                                <span>
                                  {senderOnline ? 'Request Live Stream' : 'Waiting for Sender Online'}
                                </span>
                              </button>
                            )}
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              onOpenShare(item);
                              onClose();
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59]"
                          >
                            <Play className="w-3.5 h-3.5" />
                            <span>{receivedBlobUrl ? 'Play Streamed File' : 'Play / Open Now'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Outgoing Drops (Your Stream Queue) */}
          <section className="space-y-2.5 pt-2 border-t border-white/[0.07]">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF] flex items-center gap-1.5">
              <Send className="w-3.5 h-3.5 text-[#E08E45]" />
              <span>Sent by You ({sent.length})</span>
            </h3>

            {sent.length === 0 ? (
              <div className="rounded-xl bg-[#0D1016] border border-white/[0.06] p-4 text-xs text-[#6B7280]">
                Items you send to another FAZE user appear here so you can stream local data as soon as you&apos;re both online.
              </div>
            ) : (
              <div className="space-y-2.5">
                {sent.map((item) => {
                  const recipientOnline = isPeerOnline(item.recipientUid, item.recipientHandle);
                  const transfer = activeTransfers[item.id];
                  const isRequested = item.streamStatus === 'requested';
                  const isCompleted = item.streamStatus === 'completed';

                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl border p-3.5 space-y-2 ${
                        isRequested
                          ? 'bg-[#14201B] border-emerald-400/50'
                          : 'bg-[#0E1117] border-white/[0.07]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#F3F4F6] truncate">
                            {item.title}
                          </div>
                          <div className="text-[11px] text-[#9CA3AF] truncate">
                            to <span className="font-mono text-[#E08E45]">@{item.recipientHandle}</span>
                            {item.requiresLiveStream ? ' · Local file stream' : ' · Cloud / Link'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onDeleteShare(item.id)}
                          className="p-1 text-[#6B7280] hover:text-red-400 shrink-0"
                          title="Cancel / remove sent drop"
                          aria-label="Cancel sent drop"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span
                          className={`inline-flex items-center gap-1.5 font-medium ${
                            recipientOnline ? 'text-emerald-400' : 'text-[#6B7280]'
                          }`}
                        >
                          {recipientOnline ? (
                            <>
                              <Wifi className="w-3 h-3" />
                              <span>
                                @{item.recipientHandle} is ONLINE now
                                {isRequested ? ' & requested stream!' : ''}
                              </span>
                            </>
                          ) : (
                            <>
                              <WifiOff className="w-3 h-3" />
                              <span>@{item.recipientHandle} is offline — alert queued</span>
                            </>
                          )}
                        </span>
                      </div>

                      {transfer && (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className={transfer.error ? 'text-red-400' : 'text-emerald-300'}>
                              {transfer.error || transfer.statusText}
                            </span>
                            <span className="font-mono text-[#9CA3AF]">{transfer.progress}%</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                            <div
                              className={`h-full transition-all ${
                                transfer.error ? 'bg-red-500' : 'bg-emerald-400'
                              }`}
                              style={{ width: `${Math.max(4, transfer.progress)}%` }}
                            />
                          </div>
                        </div>
                      )}

                      {item.requiresLiveStream && (
                        <div className="pt-0.5">
                          {isCompleted ? (
                            <span className="inline-flex items-center gap-1.5 text-[11px] text-emerald-400 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Streamed live to @{item.recipientHandle}</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={!recipientOnline || Boolean(transfer && !transfer.error)}
                              onClick={() => onStartSenderStream(item)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-500 text-[#0B0C0E] hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <Radio className="w-3.5 h-3.5" />
                              <span>
                                {isRequested
                                  ? 'Accept & Stream Data Now'
                                  : recipientOnline
                                    ? 'Stream Data Now'
                                    : 'Waiting for Recipient Online'}
                              </span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
