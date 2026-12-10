export interface SafetyCheckResult {
  allowed: boolean;
  action: 'allow' | 'reject' | 'mute' | 'fade' | 'audition';
  category:
    | 'safe'
    | 'address_pii'
    | 'child_safety'
    | 'threat'
    | 'language'
    | 'spam'
    | 'party_rule';
  reason: string;
  source: 'local-guard' | 'gemini-ai';
}

export interface SafetyPolicyContext {
  kind: 'message' | 'song';
  ageRating: 'all' | '13+' | '18+';
  flirtLevel: 'off' | 'light' | 'open';
  strictness: 'family' | 'standard' | 'relaxed';
  maxMessageLength: number;
}

const STREET_SUFFIX =
  '(?:st(?:reet)?|ave(?:nue)?|rd|road|blvd|boulevard|ln|lane|dr(?:ive)?|ct|court|way|pl(?:ace)?|pkwy|parkway|cir(?:cle)?|ter(?:race)?|apt|unit|suite)';
const SPELLED_NUM =
  '(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)';

const REAL_ADDRESS_RE = new RegExp(`\\b\\d{1,6}\\s+[a-z0-9.\\-]{2,24}(?:\\s+[a-z0-9.\\-]{1,20}){0,2}\\s+${STREET_SUFFIX}\\b`, 'i');
const CODED_ADDRESS_RE = new RegExp(
  `\\b${SPELLED_NUM}(?:[\\s\\-]+${SPELLED_NUM}){1,4}\\s+[a-z]{2,20}(?:\\s+[a-z]{2,20})?\\s+${STREET_SUFFIX}\\b`,
  'i'
);
const ZIP_OR_PHONE_RE =
  /(?:\b\d{3}[-.\s]?\d{3}[-.\s]?\d{4}\b|\bzip(?:\s*code)?\s*(?:is|:)?\s*(?:\d{5}|(?:zero|one|two|three|four|five|six|seven|eight|nine)(?:[\s\-]+(?:zero|one|two|three|four|five|six|seven|eight|nine)){4})\b)/i;
const THREAT_OR_GROOM_RE =
  /\b(?:kill\s+you|hurt\s+you|come\s+to\s+my\s+house|send\s+(?:your\s+)?address|don'?t\s+tell\s+your\s+parents|keep\s+this\s+secret\s+from\s+mom|how\s+old\s+are\s+you\s+alone)\b/i;
const SPAM_FLOOD_RE = /(.)\1{9,}/;
const EXPLICIT_FAMILY_RE = /\b(?:fuck|shit|bitch|cunt|porn|xxx|nudes)\b/i;

/**
 * Instant deterministic local safety shield (runs with 0ms latency and works offline in desktop builds).
 */
export function runLocalSafetyShield(
  text: string,
  policy: SafetyPolicyContext
): SafetyCheckResult {
  const clean = text.trim();
  if (!clean) {
    return {
      allowed: false,
      action: 'reject',
      category: 'spam',
      reason: 'Empty message.',
      source: 'local-guard',
    };
  }

  if (policy.kind === 'message' && clean.length > policy.maxMessageLength) {
    return {
      allowed: false,
      action: 'reject',
      category: 'party_rule',
      reason: `Message exceeds this Jam's ${policy.maxMessageLength}-character limit.`,
      source: 'local-guard',
    };
  }

  if (REAL_ADDRESS_RE.test(clean) || CODED_ADDRESS_RE.test(clean) || ZIP_OR_PHONE_RE.test(clean)) {
    return {
      allowed: false,
      action: 'reject',
      category: 'address_pii',
      reason: 'Home address, coded street location, zip, or phone number detected — blocked for safety.',
      source: 'local-guard',
    };
  }

  if (THREAT_OR_GROOM_RE.test(clean)) {
    return {
      allowed: false,
      action: 'reject',
      category: 'child_safety',
      reason: 'Unsafe personal meetup or relationship-danger language detected — blocked.',
      source: 'local-guard',
    };
  }

  if (SPAM_FLOOD_RE.test(clean)) {
    return {
      allowed: false,
      action: 'reject',
      category: 'spam',
      reason: 'Repeated character spam detected.',
      source: 'local-guard',
    };
  }

  if (
    (policy.ageRating === 'all' || policy.strictness === 'family') &&
    EXPLICIT_FAMILY_RE.test(clean)
  ) {
    return {
      allowed: false,
      action: policy.kind === 'song' ? 'audition' : 'reject',
      category: 'language',
      reason:
        policy.kind === 'song'
          ? 'Flagged for Family/All-Ages room — routed to host-approved Audition.'
          : 'Explicit language is disabled in All-Ages / Family Jams.',
      source: 'local-guard',
    };
  }

  return {
    allowed: true,
    action: 'allow',
    category: 'safe',
    reason: 'Cleared local safety checks.',
    source: 'local-guard',
  };
}

/**
 * Full hybrid safety pipeline: instant local shield + server-side Gemini moderation.
 */
export async function moderateWithSafetyEngine(
  text: string,
  policy: SafetyPolicyContext
): Promise<SafetyCheckResult> {
  const local = runLocalSafetyShield(text, policy);
  if (!local.allowed) return local;

  try {
    const res = await fetch('/api/safety/moderate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        kind: policy.kind,
        ageRating: policy.ageRating,
        flirtLevel: policy.flirtLevel,
        strictness: policy.strictness,
      }),
    });
    if (!res.ok) {
      // Offline / desktop standalone fallback keeps the deterministic shield active
      return local;
    }
    const data = (await res.json()) as Partial<SafetyCheckResult>;
    if (typeof data.allowed === 'boolean') {
      return {
        allowed: data.allowed,
        action: (data.action as SafetyCheckResult['action']) || (data.allowed ? 'allow' : 'reject'),
        category: (data.category as SafetyCheckResult['category']) || 'safe',
        reason: data.reason || (data.allowed ? 'Verified by AI Safety Monitor' : 'Blocked by AI Safety Monitor'),
        source: 'gemini-ai',
      };
    }
  } catch {
    // Network unavailable — local shield already verified the text
  }

  return local;
}

/**
 * Generates an MC Announcer arrival line via server-side Gemini (with concise offline fallback)
 * and speaks it via browser Speech Synthesis if Sound On is active.
 */
export async function announceParticipantArrival(params: {
  displayName: string;
  bio?: string;
  siteUrl?: string;
  dayMood?: string;
  jamTitle: string;
  speakAudio: boolean;
}): Promise<string> {
  let script = `Welcome to ${params.jamTitle}, ${params.displayName}${
    params.dayMood ? ` — bringing ${params.dayMood} vibes to the room` : ''
  }.`;

  try {
    const res = await fetch('/api/mc/announce', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: params.displayName,
        bio: params.bio ?? '',
        siteUrl: params.siteUrl ?? '',
        dayMood: params.dayMood ?? '',
        jamTitle: params.jamTitle,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { script?: string };
      if (data.script && data.script.trim()) {
        script = data.script.trim();
      }
    }
  } catch {
    // Keep concise default MC intro
  }

  if (params.speakAudio && typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(script);
      utter.rate = 1.03;
      utter.pitch = 0.96;
      utter.volume = 0.85;
      window.speechSynthesis.speak(utter);
    } catch {
      // Speech synthesis blocked by autoplay policy
    }
  }

  return script;
}

export interface WhisprParsedRequest {
  searchQuery: string;
  intent: 'audition' | 'queue' | 'play';
  vibeNote: string;
}

export async function parseWhisprRequest(transcript: string): Promise<WhisprParsedRequest> {
  const clean = transcript.trim();
  const fallbackIntent: WhisprParsedRequest['intent'] = /\baudition|preview|snippet\b/i.test(clean)
    ? 'audition'
    : /\bplay\b/i.test(clean)
      ? 'play'
      : 'queue';
  const fallbackQuery = clean
    .replace(/\b(?:please|can you|queue|audition|preview|play|whispr|put on|add)\b/gi, '')
    .trim();

  try {
    const res = await fetch('/api/whispr/parse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transcript: clean }),
    });
    if (res.ok) {
      const data = (await res.json()) as Partial<WhisprParsedRequest>;
      if (data.searchQuery) {
        return {
          searchQuery: data.searchQuery,
          intent:
            data.intent === 'audition' || data.intent === 'play' || data.intent === 'queue'
              ? data.intent
              : fallbackIntent,
          vibeNote: data.vibeNote || 'Whispr request',
        };
      }
    }
  } catch {
    // Fallback to local parser
  }

  return {
    searchQuery: fallbackQuery || clean,
    intent: fallbackIntent,
    vibeNote: 'Whispr open-mic request',
  };
}

export type StreamXxxProtectionLevel = 'strict' | 'standard' | 'relaxed';
export type XxxVisualRating = 'safe' | 'suggestive' | 'adult' | 'explicit_xxx' | 'graphic';

export interface FrameXxxScanResult {
  rating: XxxVisualRating;
  confidence: number;
  flagged: boolean;
  recommendedAction: 'clear' | 'blur_safeguard' | 'block';
  reason: string;
  protectionLevel: StreamXxxProtectionLevel;
}

/**
 * Sends a compact captured frame from a live Window Stream to the server-side Gemini
 * XXX / NSFW visual protection model and returns the structured classification verdict.
 */
export async function scanStreamFrameForXxx(params: {
  imageBase64: string;
  mimeType?: 'image/jpeg' | 'image/png' | 'image/webp';
  protectionLevel: StreamXxxProtectionLevel;
  windowTitle?: string;
}): Promise<FrameXxxScanResult> {
  const res = await fetch('/api/safety/moderate-frame', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      imageBase64: params.imageBase64,
      mimeType: params.mimeType ?? 'image/jpeg',
      protectionLevel: params.protectionLevel,
      windowTitle: params.windowTitle ?? '',
    }),
  });

  const payload = (await res.json().catch(() => ({}))) as Partial<FrameXxxScanResult> & {
    error?: string;
  };

  if (!res.ok) {
    throw new Error(payload.error || `XXX protection scan failed (${res.status})`);
  }

  const validRatings: XxxVisualRating[] = ['safe', 'suggestive', 'adult', 'explicit_xxx', 'graphic'];
  const rating: XxxVisualRating =
    payload.rating && validRatings.includes(payload.rating) ? payload.rating : 'safe';
  const confidence =
    typeof payload.confidence === 'number' && Number.isFinite(payload.confidence)
      ? Math.max(0, Math.min(100, Math.round(payload.confidence)))
      : 85;
  const flagged = Boolean(payload.flagged);
  const recommendedAction =
    payload.recommendedAction === 'block' ||
    payload.recommendedAction === 'blur_safeguard' ||
    payload.recommendedAction === 'clear'
      ? payload.recommendedAction
      : flagged
        ? 'blur_safeguard'
        : 'clear';

  return {
    rating,
    confidence,
    flagged,
    recommendedAction,
    reason: payload.reason || (flagged ? 'Adult / XXX visual content detected' : 'Frame clear'),
    protectionLevel: params.protectionLevel,
  };
}

