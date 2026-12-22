import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FolderGit2,
  Mail,
  RotateCcw,
  Send,
  X,
} from 'lucide-react';
import { openExternalUrl, openMailtoUrl } from '../utils/tauriWindow';

interface EmailInviterSectionProps {
  senderLabel?: string | null;
  senderEmail?: string | null;
}

const MAX_INVITES_PER_BATCH = 10;
const GITHUB_URL_STORAGE_KEY = 'cloudplay_invite_github_url_v1';
const DEFAULT_GITHUB_URL = 'https://github.com/cloudplay-desktop/cloudplay-desktop';
const EMAIL_RE =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

function loadStoredGithubUrl(): string {
  try {
    const raw = window.localStorage.getItem(GITHUB_URL_STORAGE_KEY);
    if (raw && /^https?:\/\//i.test(raw.trim())) {
      return raw.trim();
    }
  } catch {
    // Ignore storage restriction
  }
  return DEFAULT_GITHUB_URL;
}

function getAppAccessUrl(): string {
  if (typeof window === 'undefined') return '';
  const origin = window.location.origin;
  if (/^https?:\/\//i.test(origin) && !/localhost|127\.0\.0\.1|tauri\.localhost/i.test(origin)) {
    return origin;
  }
  return '';
}

function buildStandardInviteLetter(params: {
  senderLabel?: string | null;
  githubUrl: string;
  appUrl: string;
}): string {
  const cleanGithub = params.githubUrl.trim() || DEFAULT_GITHUB_URL;
  const senderLine = params.senderLabel?.trim()
    ? `${params.senderLabel.trim()} invited you to join FAZE / CloudPlay.`
    : "You've been invited to join FAZE / CloudPlay.";

  const lines = [
    'Hi there,',
    '',
    senderLine,
    '',
    'FAZE / CloudPlay is a unified music & media hub for local folders (FLAC, MP3, WAV, video & images), live cloud streams, shared playlists, 3D visualizers, and real-time jam sessions.',
    '',
    `GitHub Repository (Source Code & Windows/macOS Desktop Builds):`,
    cleanGithub,
  ];

  if (params.appUrl) {
    lines.push('', 'Launch Web App:', params.appUrl);
  }

  lines.push(
    '',
    'How to get started:',
    '1. Visit the GitHub repository above for the source code and Windows/macOS desktop releases.',
    '2. Sign in or pick a local codename to sync playlists, visualizers, and jam rooms.',
    '',
    params.senderLabel?.trim() ? `See you there,\n${params.senderLabel.trim()}` : 'See you there,\nThe FAZE / CloudPlay Crew'
  );

  return lines.join('\n');
}

function parseEmailListInput(raw: string): {
  valid: string[];
  invalid: string[];
  duplicateCount: number;
} {
  // Split on commas, semicolons, or newlines; also handle `"Name" <user@domain.com>` format
  const rawTokens = raw
    .split(/[,;\n\r]+/)
    .map((part) => part.trim())
    .filter(Boolean);

  const valid: string[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  let duplicateCount = 0;

  for (const token of rawTokens) {
    const angleMatch = token.match(/<([^<>]+)>/);
    const candidate = (angleMatch ? angleMatch[1] : token).trim().toLowerCase();
    // If multiple space-separated emails were pasted without commas, split on whitespace
    const subParts = !angleMatch && /\s+/.test(candidate) ? candidate.split(/\s+/) : [candidate];
    for (const piece of subParts) {
      const cleaned = piece.replace(/^["'<(\[]+|["'>)\]]+$/g, '').trim();
      if (!cleaned) continue;
      if (cleaned.length <= 254 && EMAIL_RE.test(cleaned)) {
        if (seen.has(cleaned)) {
          duplicateCount += 1;
        } else {
          seen.add(cleaned);
          valid.push(cleaned);
        }
      } else {
        invalid.push(token.slice(0, 60));
      }
    }
  }

  return { valid, invalid, duplicateCount };
}

export function EmailInviterSection({ senderLabel, senderEmail }: EmailInviterSectionProps) {
  const appUrl = useMemo(() => getAppAccessUrl(), []);
  const [recipientInput, setRecipientInput] = useState('');
  const [githubUrl, setGithubUrl] = useState<string>(() => loadStoredGithubUrl());
  const [subject, setSubject] = useState(() =>
    senderLabel?.trim()
      ? `${senderLabel.trim()} invited you to FAZE / CloudPlay`
      : "You're invited to FAZE / CloudPlay"
  );
  const [letterCustomized, setLetterCustomized] = useState(false);
  const [letterBody, setLetterBody] = useState(() =>
    buildStandardInviteLetter({
      senderLabel,
      githubUrl: loadStoredGithubUrl(),
      appUrl,
    })
  );
  const [showLetterEditor, setShowLetterEditor] = useState(true);
  const [sending, setSending] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<{
    tone: 'success' | 'info' | 'error';
    text: string;
    mailtoFallback?: string;
  } | null>(null);
  const [sentHistory, setSentHistory] = useState<Array<{ count: number; emails: string[]; at: number }>>([]);

  // Keep standard letter synced with GitHub URL & sender unless user customized the text
  useEffect(() => {
    if (letterCustomized) return;
    setLetterBody(
      buildStandardInviteLetter({
        senderLabel,
        githubUrl,
        appUrl,
      })
    );
  }, [githubUrl, senderLabel, appUrl, letterCustomized]);

  const parsed = useMemo(() => parseEmailListInput(recipientInput), [recipientInput]);
  const activeBatch = parsed.valid.slice(0, MAX_INVITES_PER_BATCH);
  const overflowEmails = parsed.valid.slice(MAX_INVITES_PER_BATCH);

  const handleGithubUrlChange = (next: string) => {
    setGithubUrl(next);
    try {
      if (next.trim()) {
        window.localStorage.setItem(GITHUB_URL_STORAGE_KEY, next.trim());
      }
    } catch {
      // Ignore storage error
    }
  };

  const handleRemoveRecipient = (emailToRemove: string) => {
    const remaining = parsed.valid.filter((e) => e !== emailToRemove);
    setRecipientInput(remaining.join(', '));
  };

  const handleResetLetter = () => {
    setLetterCustomized(false);
    setSubject(
      senderLabel?.trim()
        ? `${senderLabel.trim()} invited you to FAZE / CloudPlay`
        : "You're invited to FAZE / CloudPlay"
    );
    setLetterBody(
      buildStandardInviteLetter({
        senderLabel,
        githubUrl,
        appUrl,
      })
    );
  };

  const handleCopyInvite = async () => {
    const recipientLine =
      activeBatch.length > 0 ? `To/BCC: ${activeBatch.join(', ')}\n` : '';
    const fullText = `${recipientLine}Subject: ${subject}\n\n${letterBody}`;
    try {
      await navigator.clipboard.writeText(fullText);
      setCopiedKey('letter');
      window.setTimeout(() => setCopiedKey((c) => (c === 'letter' ? null : c)), 2000);
    } catch {
      setStatusNotice({
        tone: 'error',
        text: 'Clipboard access was blocked in this browser.',
      });
    }
  };

  const handleSendInvites = async () => {
    if (activeBatch.length === 0) {
      setStatusNotice({
        tone: 'error',
        text: 'Enter an email address or paste a comma-separated list of up to 10 emails.',
      });
      return;
    }

    setSending(true);
    setStatusNotice(null);

    try {
      const res = await fetch('/api/invites/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipients: activeBatch,
          senderName: senderLabel || senderEmail || undefined,
          githubUrl: githubUrl.trim(),
          subject: subject.trim(),
          message: letterBody.trim(),
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        mode?: 'server' | 'mailto';
        sent?: string[];
        failed?: Array<{ email: string; reason: string }>;
        recipients?: string[];
        mailtoUrl?: string;
        error?: string;
      };

      if (!res.ok) {
        setStatusNotice({
          tone: 'error',
          text: data.error || 'Could not send invites right now.',
        });
        return;
      }

      if (data.mode === 'server') {
        const sentList = data.sent ?? activeBatch;
        const failedCount = data.failed?.length ?? 0;
        setSentHistory((prev) => [
          { count: sentList.length, emails: sentList, at: Date.now() },
          ...prev.slice(0, 4),
        ]);
        // Advance queue to any remaining overflow recipients (next batch of up to 10)
        setRecipientInput(overflowEmails.join(', '));
        setStatusNotice({
          tone: failedCount > 0 ? 'info' : 'success',
          text:
            failedCount > 0
              ? `Sent ${sentList.length} invite${sentList.length === 1 ? '' : 's'} (${failedCount} failed to deliver).`
              : `Sent ${sentList.length} email invite${sentList.length === 1 ? '' : 's'}!${
                  overflowEmails.length > 0
                    ? ` ${overflowEmails.length} remaining email${overflowEmails.length === 1 ? '' : 's'} loaded for your next batch.`
                    : ''
                }`,
        });
        return;
      }

      // mailto: fallback mode — opens pre-addressed standard letter draft immediately
      const mailtoUrl = data.mailtoUrl || '';
      if (mailtoUrl) {
        await openMailtoUrl(mailtoUrl);
      }
      setSentHistory((prev) => [
        { count: activeBatch.length, emails: activeBatch, at: Date.now() },
        ...prev.slice(0, 4),
      ]);
      if (overflowEmails.length > 0) {
        setRecipientInput(overflowEmails.join(', '));
      }
      setStatusNotice({
        tone: 'success',
        text: `Opened email draft for ${activeBatch.length} recipient${
          activeBatch.length === 1 ? '' : 's'
        } with the standard letter & GitHub link.${
          overflowEmails.length > 0
            ? ` Loaded the remaining ${overflowEmails.length} email${
                overflowEmails.length === 1 ? '' : 's'
              } for the next batch.`
            : ''
        }`,
        mailtoFallback: mailtoUrl || undefined,
      });
    } catch {
      // Offline / desktop fallback: construct mailto directly so it still works
      const toPart = activeBatch.length === 1 ? activeBatch[0] : '';
      const params: string[] = [];
      if (activeBatch.length > 1) {
        params.push(`bcc=${encodeURIComponent(activeBatch.join(','))}`);
      }
      params.push(`subject=${encodeURIComponent(subject.trim())}`);
      params.push(`body=${encodeURIComponent(letterBody.trim())}`);
      const mailtoUrl = `mailto:${encodeURIComponent(toPart)}?${params.join('&')}`;
      await openMailtoUrl(mailtoUrl);
      setSentHistory((prev) => [
        { count: activeBatch.length, emails: activeBatch, at: Date.now() },
        ...prev.slice(0, 4),
      ]);
      setStatusNotice({
        tone: 'info',
        text: `Prepared email draft for ${activeBatch.length} recipient${
          activeBatch.length === 1 ? '' : 's'
        }. You can also copy the letter below.`,
        mailtoFallback: mailtoUrl,
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="rounded-xl bg-[#0D1016] border border-white/[0.08] p-4 space-y-3">
      {/* Section Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5 min-w-0">
          <div className="text-xs font-semibold text-[#F3F4F6] flex items-center gap-1.5">
            <Mail className="w-3.5 h-3.5 text-[#E08E45] shrink-0" />
            <span>Invite Friends by Email</span>
          </div>
          <p className="text-[11px] text-[#9CA3AF] leading-relaxed">
            Paste one email or a comma-separated list to send up to{' '}
            <span className="text-[#E5E7EB] font-medium">10 invites at a time</span> with a
            standard invitation letter and GitHub repository location.
          </p>
        </div>
        <span
          className={`px-2 py-0.5 rounded font-mono text-[10px] tabular-nums shrink-0 border ${
            overflowEmails.length > 0
              ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
              : activeBatch.length > 0
                ? 'bg-[#E08E45]/15 border-[#E08E45]/40 text-[#F5CFA0]'
                : 'bg-white/[0.04] border-white/10 text-[#9CA3AF]'
          }`}
        >
          {activeBatch.length} / {MAX_INVITES_PER_BATCH}
        </span>
      </div>

      {/* Recipient Email Input */}
      <div className="space-y-1.5">
        <label className="block text-[11px] font-medium text-[#D1D5DB]">
          Recipient Emails (single or comma-separated list)
        </label>
        <textarea
          rows={2}
          value={recipientInput}
          onChange={(e) => setRecipientInput(e.target.value)}
          placeholder="friend@example.com, alex@studio.io, sam@band.org"
          className="w-full rounded-lg bg-[#090B10] border border-white/12 px-3 py-2 text-xs text-[#F3F4F6] placeholder-[#6B7280] focus:outline-none focus:border-[#E08E45] resize-none font-mono"
        />

        {/* Parsed Recipient Chips */}
        {activeBatch.length > 0 && (
          <div className="flex flex-wrap gap-1 pt-0.5">
            {activeBatch.map((email) => (
              <span
                key={email}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#161B26] border border-white/10 text-[11px] text-[#E5E7EB] font-mono max-w-full"
              >
                <span className="truncate max-w-[190px]">{email}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveRecipient(email)}
                  className="text-[#6B7280] hover:text-red-300 shrink-0"
                  aria-label={`Remove ${email}`}
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}

        {/* Overflow (>10) & Invalid Warnings */}
        {overflowEmails.length > 0 && (
          <div className="text-[11px] text-amber-200 bg-amber-500/10 border border-amber-400/30 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
            <span>
              Batch capped at 10 invites — {overflowEmails.length} extra email
              {overflowEmails.length === 1 ? '' : 's'} queued for the next send.
            </span>
          </div>
        )}

        {parsed.invalid.length > 0 && (
          <div className="text-[11px] text-red-300/90 flex items-start gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>
              Ignored invalid {parsed.invalid.length === 1 ? 'entry' : 'entries'}:{' '}
              {parsed.invalid.slice(0, 3).join(', ')}
              {parsed.invalid.length > 3 ? ` (+${parsed.invalid.length - 3} more)` : ''}
            </span>
          </div>
        )}
      </div>

      {/* GitHub Repository Location */}
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <label className="text-[11px] font-medium text-[#D1D5DB] inline-flex items-center gap-1.5">
            <FolderGit2 className="w-3.5 h-3.5 text-[#E08E45]" />
            <span>GitHub Repository Location</span>
          </label>
          {/^https?:\/\//i.test(githubUrl.trim()) && (
            <button
              type="button"
              onClick={() => void openExternalUrl(githubUrl.trim())}
              className="text-[10px] text-[#9CA3AF] hover:text-[#E08E45] inline-flex items-center gap-1"
            >
              <span>Open Repo</span>
              <ExternalLink className="w-3 h-3" />
            </button>
          )}
        </div>
        <input
          type="url"
          value={githubUrl}
          onChange={(e) => handleGithubUrlChange(e.target.value)}
          placeholder="https://github.com/your-org/cloudplay-desktop"
          className="w-full rounded-lg bg-[#090B10] border border-white/12 px-3 py-1.5 text-xs font-mono text-[#E5E7EB] placeholder-[#6B7280] focus:outline-none focus:border-[#E08E45]"
        />
      </div>

      {/* Standard Invitation Letter Preview / Editor */}
      <div className="rounded-lg bg-[#090B10] border border-white/[0.08] overflow-hidden">
        <div className="px-3 py-2 border-b border-white/[0.06] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowLetterEditor((v) => !v)}
            className="text-[11px] font-medium text-[#E5E7EB] hover:text-white inline-flex items-center gap-1.5"
          >
            <span>Standard Invitation Letter</span>
            <span className="text-[10px] text-[#9CA3AF]">
              {showLetterEditor ? '▾ Hide' : '▸ Edit / Preview'}
            </span>
          </button>
          <div className="flex items-center gap-2">
            {letterCustomized && (
              <button
                type="button"
                onClick={handleResetLetter}
                className="text-[10px] text-[#9CA3AF] hover:text-[#E08E45] inline-flex items-center gap-1"
                title="Reset to standard letter"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleCopyInvite()}
              className="text-[10px] text-[#E08E45] hover:text-[#F5CFA0] inline-flex items-center gap-1"
            >
              {copiedKey === 'letter' ? (
                <>
                  <Check className="w-3 h-3 text-emerald-400" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  <span>Copy Letter</span>
                </>
              )}
            </button>
          </div>
        </div>

        {showLetterEditor && (
          <div className="p-2.5 space-y-2">
            <input
              type="text"
              value={subject}
              onChange={(e) => {
                setSubject(e.target.value);
                setLetterCustomized(true);
              }}
              placeholder="Email subject…"
              className="w-full rounded bg-[#11151E] border border-white/10 px-2.5 py-1.5 text-[11px] font-medium text-[#F3F4F6] placeholder-[#6B7280] focus:outline-none focus:border-[#E08E45]"
            />
            <textarea
              rows={7}
              value={letterBody}
              onChange={(e) => {
                setLetterBody(e.target.value);
                setLetterCustomized(true);
              }}
              className="w-full rounded bg-[#11151E] border border-white/10 px-2.5 py-2 text-[11px] leading-relaxed text-[#D1D5DB] focus:outline-none focus:border-[#E08E45] resize-y"
            />
          </div>
        )}
      </div>

      {/* Status Notice */}
      {statusNotice && (
        <div
          className={`rounded-lg px-3 py-2 text-[11px] flex items-start gap-2 border ${
            statusNotice.tone === 'error'
              ? 'bg-red-500/10 border-red-400/30 text-red-200'
              : statusNotice.tone === 'success'
                ? 'bg-emerald-500/10 border-emerald-400/30 text-emerald-200'
                : 'bg-[#E08E45]/10 border-[#E08E45]/30 text-[#F5CFA0]'
          }`}
        >
          {statusNotice.tone === 'error' ? (
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          )}
          <div className="min-w-0 flex-1 space-y-1">
            <div className="leading-relaxed">{statusNotice.text}</div>
            {statusNotice.mailtoFallback && (
              <button
                type="button"
                onClick={() => void openMailtoUrl(statusNotice.mailtoFallback!)}
                className="underline text-[#F5CFA0] hover:text-white text-[10px]"
              >
                Re-open Email Draft
              </button>
            )}
          </div>
        </div>
      )}

      {/* Action Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <button
          type="button"
          onClick={() => void handleCopyInvite()}
          className="px-3 py-2 rounded-lg text-xs font-medium bg-[#171B24] border border-white/10 text-[#CBD5E1] hover:text-white hover:bg-white/[0.06] transition-colors inline-flex items-center gap-1.5"
        >
          {copiedKey === 'letter' ? (
            <Check className="w-3.5 h-3.5 text-emerald-400" />
          ) : (
            <Copy className="w-3.5 h-3.5 text-[#E08E45]" />
          )}
          <span>{copiedKey === 'letter' ? 'Copied Invite' : 'Copy Invite & Emails'}</span>
        </button>

        <button
          type="button"
          disabled={sending || activeBatch.length === 0}
          onClick={() => void handleSendInvites()}
          className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#E08E45] text-[#0B0C0E] hover:bg-[#EB9F59] transition-colors disabled:opacity-45 inline-flex items-center gap-1.5"
        >
          <Send className="w-3.5 h-3.5" />
          <span>
            {sending
              ? 'Sending…'
              : activeBatch.length > 0
                ? `Send ${activeBatch.length} Invite${activeBatch.length === 1 ? '' : 's'}`
                : 'Send Invites (up to 10)'}
          </span>
        </button>
      </div>

      {/* Recent Sent Batches */}
      {sentHistory.length > 0 && (
        <div className="pt-2 border-t border-white/[0.06] space-y-1">
          <div className="text-[10px] uppercase tracking-wider text-[#6B7280] font-medium">
            Recent Invites This Session
          </div>
          {sentHistory.map((item) => (
            <div
              key={item.at}
              className="text-[11px] text-[#9CA3AF] flex items-center justify-between gap-2"
            >
              <span className="truncate font-mono">
                {item.emails.slice(0, 2).join(', ')}
                {item.emails.length > 2 ? ` +${item.emails.length - 2} more` : ''}
              </span>
              <span className="text-[10px] text-emerald-400 shrink-0">
                {item.count} sent
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
