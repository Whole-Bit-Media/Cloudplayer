import { useMemo, useState } from 'react';
import {
  Disc3,
  Film,
  Image as ImageIcon,
  ListMusic,
  Music2,
  Radio,
  Send,
  User,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  FazeShareTarget,
  isProfileOnline,
  normalizeFazeHandle,
  PublicProfileDoc,
} from '../social/types';

interface SendToFazeModalProps {
  target: FazeShareTarget | null;
  myUid: string | null;
  myHandle: string;
  publicProfiles: PublicProfileDoc[];
  onSend: (recipientHandle: string, recipientUid: string, note: string) => Promise<void>;
  onSignInRequest: () => Promise<void>;
  onClose: () => void;
}

function itemTypeLabel(type: FazeShareTarget['itemType']): string {
  switch (type) {
    case 'video':
      return 'Video';
    case 'image':
      return 'Image';
    case 'album':
      return 'Album';
    case 'artist':
      return 'Artist';
    case 'playlist':
      return 'Playlist';
    default:
      return 'Track';
  }
}

function ItemTypeIcon({ type }: { type: FazeShareTarget['itemType'] }) {
  switch (type) {
    case 'video':
      return <Film className="w-4 h-4 text-[#E08E45]" />;
    case 'image':
      return <ImageIcon className="w-4 h-4 text-[#E08E45]" />;
    case 'album':
      return <Disc3 className="w-4 h-4 text-[#E08E45]" />;
    case 'artist':
      return <User className="w-4 h-4 text-[#E08E45]" />;
    case 'playlist':
      return <ListMusic className="w-4 h-4 text-[#E08E45]" />;
    default:
      return <Music2 className="w-4 h-4 text-[#E08E45]" />;
  }
}

export function SendToFazeModal({
  target,
  myUid,
  myHandle,
  publicProfiles,
  onSend,
  onSignInRequest,
  onClose,
}: SendToFazeModalProps) {
  const [handleInput, setHandleInput] = useState('');
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const normalizedInput = normalizeFazeHandle(handleInput);

  const matchingProfiles = useMemo(() => {
    const others = publicProfiles
      .filter((p) => p.uid !== myUid)
      .sort((a, b) => Number(isProfileOnline(b)) - Number(isProfileOnline(a)));
    if (!normalizedInput) return others.slice(0, 8);
    return others
      .filter((p) => {
        const h = normalizeFazeHandle(p.fazeHandle || p.displayName);
        return (
          h.includes(normalizedInput) ||
          p.displayName.toLowerCase().includes(normalizedInput)
        );
      })
      .slice(0, 8);
  }, [publicProfiles, myUid, normalizedInput]);

  if (!target) return null;

  const matchedRecipient = publicProfiles.find(
    (p) => normalizeFazeHandle(p.fazeHandle || p.displayName) === normalizedInput
  );
  const recipientIsOnline = isProfileOnline(matchedRecipient);
  const isLocalLiveItem = Boolean(target.requiresLiveStream);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!normalizedInput) {
      setErrorMsg('Enter a FAZE username to send to.');
      return;
    }
    setErrorMsg(null);
    setSending(true);
    try {
      await onSend(normalizedInput, matchedRecipient?.uid ?? '', note.trim());
      setHandleInput('');
      setNote('');
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send drop right now.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl bg-[#111318] border border-white/15 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between bg-[#14171E]">
          <div className="flex items-center gap-2">
            <Send className="w-4 h-4 text-[#E08E45]" />
            <h2 className="text-sm font-display font-semibold text-[#F3F4F6]">
              Send to FAZE User
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-[#9CA3AF] hover:text-white hover:bg-white/[0.06]"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
          {/* Item Preview */}
          <div className="flex items-center gap-3 p-3 rounded-lg bg-[#0B0C0E] border border-white/[0.07]">
            <div className="w-11 h-11 rounded-md bg-[#181B22] border border-white/[0.08] overflow-hidden shrink-0 flex items-center justify-center">
              {target.artworkUrl ? (
                <img
                  src={target.artworkUrl}
                  alt={target.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <ItemTypeIcon type={target.itemType} />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-mono uppercase tracking-wider text-[#E08E45]">
                {itemTypeLabel(target.itemType)}
                {target.sourceName ? ` · ${target.sourceName}` : ''}
                {isLocalLiveItem ? ' · Live Peer Stream' : ''}
              </div>
              <div className="text-sm font-medium text-[#F3F4F6] truncate">{target.title}</div>
              {(target.artist || target.album) && (
                <div className="text-xs text-[#9CA3AF] truncate">
                  {[target.artist, target.album].filter(Boolean).join(' · ')}
                </div>
              )}
            </div>
          </div>

          {!myUid && (
            <div className="rounded-lg bg-[#1A1410] border border-[#E08E45]/35 p-3 text-xs text-[#F5CFA0] flex items-center justify-between gap-3">
              <span>Sign in with Google to alert another FAZE user &amp; stream live when both online.</span>
              <button
                type="button"
                onClick={() => void onSignInRequest()}
                className="px-2.5 py-1.5 rounded bg-[#E08E45] text-[#0B0C0E] font-semibold whitespace-nowrap shrink-0"
              >
                Sign In
              </button>
            </div>
          )}

          {/* Recipient FAZE Handle */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#D1D5DB]">
              Recipient FAZE Username
            </label>
            <div className="flex items-center rounded-lg bg-[#0B0C0E] border border-white/15 focus-within:border-[#E08E45] px-3 py-2">
              <span className="text-sm font-mono text-[#E08E45] mr-1">@</span>
              <input
                type="text"
                autoFocus
                value={handleInput}
                onChange={(e) => setHandleInput(e.target.value)}
                placeholder="faze_username"
                className="flex-1 bg-transparent text-sm text-[#F3F4F6] placeholder-[#4B5563] focus:outline-none font-mono"
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-[#6B7280]">
              <span>
                Your FAZE handle:{' '}
                <span className="font-mono text-[#D1D5DB]">@{myHandle || 'sign-in-to-claim'}</span>
              </span>
              {normalizedInput && (
                <span
                  className={`inline-flex items-center gap-1 font-medium ${
                    recipientIsOnline ? 'text-emerald-400' : 'text-[#9CA3AF]'
                  }`}
                >
                  {recipientIsOnline ? (
                    <>
                      <Wifi className="w-3 h-3" />
                      <span>Online now</span>
                    </>
                  ) : (
                    <>
                      <WifiOff className="w-3 h-3" />
                      <span>Offline (queues alert)</span>
                    </>
                  )}
                </span>
              )}
            </div>
          </div>

          {/* Both-Online Streaming & Notification Explanation */}
          <div
            className={`rounded-lg border px-3 py-2.5 text-[11px] leading-relaxed flex items-start gap-2 ${
              recipientIsOnline
                ? 'bg-emerald-500/10 border-emerald-400/35 text-emerald-200'
                : 'bg-[#141822] border-white/[0.08] text-[#9CA3AF]'
            }`}
          >
            <Radio
              className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                recipientIsOnline ? 'text-emerald-400' : 'text-[#E08E45]'
              }`}
            />
            <span>
              {isLocalLiveItem ? (
                recipientIsOnline ? (
                  <>
                    <strong className="text-emerald-300">Both online!</strong> Sending alerts{' '}
                    <span className="font-mono">@{normalizedInput}</span> right now that you&apos;re online and ready to stream this local file directly.
                  </>
                ) : (
                  <>
                    This is a <strong className="text-[#F3F4F6]">local device file</strong> — both users must be online to stream it. We&apos;ll notify{' '}
                    <span className="font-mono">@{normalizedInput || 'them'}</span> and alert both of you the moment you&apos;re online together.
                  </>
                )
              ) : (
                <>
                  Sends an instant real-time notification to{' '}
                  <span className="font-mono">@{normalizedInput || 'recipient'}</span> and shows your live online status.
                </>
              )}
            </span>
          </div>

          {/* Quick-pick known FAZE users with Live Online Dots */}
          {matchingProfiles.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] text-[#9CA3AF]">FAZE Users (Live Presence)</div>
              <div className="flex flex-wrap gap-1.5">
                {matchingProfiles.map((p) => {
                  const h = normalizeFazeHandle(p.fazeHandle || p.displayName);
                  const online = isProfileOnline(p);
                  return (
                    <button
                      key={p.uid}
                      type="button"
                      onClick={() => setHandleInput(h)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs border transition-colors ${
                        normalizedInput === h
                          ? 'bg-[#E08E45]/20 border-[#E08E45] text-[#F3F4F6]'
                          : 'bg-[#171A21] border-white/[0.08] text-[#D1D5DB] hover:border-white/25'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          online ? 'bg-emerald-400' : 'bg-[#4B5563]'
                        }`}
                        title={online ? 'Online & ready to stream' : 'Offline'}
                      />
                      <span className="font-mono text-[#E08E45]">@{h}</span>
                      <span className="text-[#9CA3AF]">({p.displayName})</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Optional note */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#D1D5DB]">
              Note <span className="text-[#6B7280] font-normal">(optional)</span>
            </label>
            <textarea
              rows={2}
              maxLength={240}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Check out this cut / album / image…"
              className="w-full rounded-lg bg-[#0B0C0E] border border-white/15 px-3 py-2 text-xs text-[#F3F4F6] placeholder-[#4B5563] focus:outline-none focus:border-[#E08E45] resize-none"
            />
          </div>

          {errorMsg && (
            <div className="text-xs text-red-400 bg-red-500/10 border border-red-500/25 rounded-md px-3 py-2">
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg text-xs font-medium bg-[#181B22] border border-white/10 text-[#D1D5DB] hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={sending || !normalizedInput}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] disabled:opacity-40"
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {sending
                  ? 'Sending…'
                  : isLocalLiveItem && !recipientIsOnline
                    ? `Notify @${normalizedInput || 'user'} When Online`
                    : `Alert & Send to @${normalizedInput || 'user'}`}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
