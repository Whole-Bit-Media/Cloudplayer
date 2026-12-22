import { useCallback, useEffect, useRef, useState } from 'react';
import type { UiLanguageCode } from '../i18n/translations';
import { cleanSpokenSongQuery } from './voiceMatch';

export type VoiceCommandAction =
  | { type: 'play_query'; query: string; alternatives?: string[] }
  | { type: 'play_resume' }
  | { type: 'search'; query: string; alternatives?: string[] }
  | { type: 'clear_search' }
  | { type: 'stop' }
  | { type: 'pause' }
  | { type: 'fade_out'; seconds?: number }
  | { type: 'fade_in_next'; seconds?: number }
  | { type: 'next' }
  | { type: 'skip' }
  | { type: 'previous' }
  | { type: 'back'; seconds: number }
  | { type: 'forward'; seconds: number }
  | { type: 'volume_up' }
  | { type: 'volume_down' }
  | { type: 'mute' }
  | { type: 'unmute' };

export interface VoiceCommandGuideItem {
  phrase: string;
  description: string;
  sampleAction?: VoiceCommandAction;
}

export const VOICE_COMMAND_GUIDE: VoiceCommandGuideItem[] = [
  { phrase: 'Play <song or artist>', description: 'Find & start playing immediately' },
  { phrase: 'Play / Resume', description: 'Resume current track or start library', sampleAction: { type: 'play_resume' } },
  { phrase: 'Search for <query>', description: 'Filter Library to matching results' },
  { phrase: 'Stop / Pause', description: 'Stop (reset to 0:00) or pause deck', sampleAction: { type: 'stop' } },
  { phrase: 'Fade out', description: 'Smoothly fade out current song & stop', sampleAction: { type: 'fade_out' } },
  { phrase: 'Fade in (next)', description: 'Smoothly fade in the next track', sampleAction: { type: 'fade_in_next' } },
  { phrase: 'Next / Skip', description: 'Next (with fade) or instant skip', sampleAction: { type: 'skip' } },
  { phrase: 'Previous', description: 'Go to previous song / restart', sampleAction: { type: 'previous' } },
  { phrase: 'Back / Rewind', description: 'Jump back 15s (or "back 30s")', sampleAction: { type: 'back', seconds: 15 } },
  { phrase: 'Fwd / Forward', description: 'Jump forward 15s (or "fwd 30s")', sampleAction: { type: 'forward', seconds: 15 } },
];

export function uiLanguageToSpeechLocale(lang: UiLanguageCode | undefined): string {
  switch (lang) {
    case 'es':
      return 'es-ES';
    case 'fr':
      return 'fr-FR';
    case 'de':
      return 'de-DE';
    case 'pt':
      return 'pt-BR';
    case 'ja':
      return 'ja-JP';
    case 'ko':
      return 'ko-KR';
    case 'zh':
      return 'zh-CN';
    case 'it':
      return 'it-IT';
    case 'ar':
      return 'ar-SA';
    case 'en':
    default:
      return 'en-US';
  }
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
  forty: 40,
  'forty five': 45,
  sixty: 60,
};

function parseOptionalSeconds(text: string): number | undefined {
  const numMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:s|sec|secs|second|seconds)?\b/i);
  if (numMatch) {
    const val = Number(numMatch[1]);
    if (Number.isFinite(val) && val > 0) return val;
  }
  const lower = text.toLowerCase();
  for (const [word, val] of Object.entries(NUMBER_WORDS)) {
    if (new RegExp(`\\b${word}\\b`, 'i').test(lower)) {
      return val;
    }
  }
  return undefined;
}

/**
 * Parses a natural spoken utterance into a CloudPlay voice command.
 * Strips optional wake/politeness prefixes ("hey cloudplay", "cloudplay", "fazer", "please", "can you").
 */
export function parseVoiceCommand(rawTranscript: string): VoiceCommandAction | null {
  let text = (rawTranscript || '')
    .trim()
    .replace(/^[.,!?;:"'“”‘’\s]+|[.,!?;:"'“”‘’\s]+$/g, '')
    .replace(/\s+/g, ' ');
  if (!text) return null;

  // Strip optional wake words or polite lead-ins
  text = text
    .replace(/^(?:hey|ok|okay|yo|hi)\s+(?:cloud\s*play|fazer)\b[\s,.:]*/i, '')
    .replace(/^(?:cloud\s*play|fazer)\b[\s,.:]*/i, '')
    .replace(/^(?:please|can you|could you|would you|i want to|let'?s|go ahead and)\s+/i, '')
    .replace(/\s+(?:please|right now)$/i, '')
    .trim();

  if (!text) return null;
  const lower = text.toLowerCase();

  // 1. Fade out (current track)
  if (/^(?:fade\s*out|fadeout)(?:\s+(?:current|this|song|track|music|now|in|over|for)?.*)?$/i.test(lower)) {
    const sec = parseOptionalSeconds(lower);
    return { type: 'fade_out', seconds: sec };
  }

  // 2. Fade in (next track) / Crossfade next
  if (
    /^(?:fade\s*in|fadein|fade\s+to\s+next|fade\s+next|cross\s*fade(?:\s+next)?)(?:\s+(?:next|song|track|music|in|over|for)?.*)?$/i.test(
      lower
    )
  ) {
    const sec = parseOptionalSeconds(lower);
    return { type: 'fade_in_next', seconds: sec };
  }

  // 3. Search for <query> / Search <query> / Find <query>
  if (/^(?:clear\s+search|reset\s+search)$/i.test(lower)) {
    return { type: 'clear_search' };
  }
  const searchMatch = text.match(/^(?:search\s+for|search|find|look\s+for|look\s+up)[\s,.:]+(.+)$/i);
  if (searchMatch && searchMatch[1].trim()) {
    const rawQ = searchMatch[1].trim();
    const cleanedQ = cleanSpokenSongQuery(rawQ) || rawQ;
    return { type: 'search', query: cleanedQ };
  }

  // 4. Stop / Pause
  if (/^(?:stop|stop\s+(?:music|playing|playback|track|song|audio|it|now))$/i.test(lower)) {
    return { type: 'stop' };
  }
  if (/^(?:pause|pause\s+(?:music|playing|playback|track|song|audio|it|now)|hold\s+on)$/i.test(lower)) {
    return { type: 'pause' };
  }

  // 5. Skip (instant) vs Next (honors fade)
  if (/^(?:skip|skip\s+(?:this|song|track|it|now|one)|cut\s+to\s+next)$/i.test(lower)) {
    return { type: 'skip' };
  }
  if (/^(?:next|next\s+(?:song|track|up|one)|go\s+next)$/i.test(lower)) {
    return { type: 'next' };
  }

  // 6. Previous track
  if (
    /^(?:previous|prev|previous\s+(?:song|track|one)|prev\s+(?:song|track)|last\s+(?:song|track)|go\s+to\s+previous)$/i.test(
      lower
    )
  ) {
    return { type: 'previous' };
  }

  // 7. Forward / Fwd / Fast forward (with optional seconds, default 15s)
  if (
    /^(?:fwd|forward|fast\s*forward|ffwd|skip\s+ahead|jump\s+forward|go\s+forward|seek\s+forward)(?:\s+.*)?$/i.test(
      lower
    )
  ) {
    const sec = parseOptionalSeconds(lower) ?? 15;
    return { type: 'forward', seconds: Math.max(3, Math.min(180, Math.round(sec))) };
  }

  // 8. Back / Rewind (with optional seconds, default 15s)
  if (
    /^(?:back|rewind|go\s+back|jump\s+back|skip\s+back|seek\s+back|back\s+up)(?:\s+.*)?$/i.test(
      lower
    )
  ) {
    const sec = parseOptionalSeconds(lower) ?? 15;
    return { type: 'back', seconds: Math.max(3, Math.min(180, Math.round(sec))) };
  }

  // 9. Play <query> or bare Play / Resume
  if (
    /^(?:play|play\s+(?:it|now|music|song|track|something|audio|the\s+music|the\s+song)|resume|resume\s+(?:music|playing|playback|song|track)|unpause|continue|continue\s+playing|start|start\s+(?:music|playing|playback))$/i.test(
      lower
    )
  ) {
    return { type: 'play_resume' };
  }
  const playMatch = text.match(/^(?:play|start\s+playing|put\s+on|listen\s+to)[\s,.:]+(.+)$/i);
  if (playMatch && playMatch[1].trim()) {
    const rawQuery = playMatch[1].trim();
    if (/^(?:next|the\s+next\s+(?:song|track|one))$/i.test(rawQuery)) {
      return { type: 'next' };
    }
    if (/^(?:previous|the\s+previous\s+(?:song|track|one)|last\s+(?:song|track))$/i.test(rawQuery)) {
      return { type: 'previous' };
    }
    if (/^(?:music|song|track|something|it|now|audio)$/i.test(rawQuery)) {
      return { type: 'play_resume' };
    }
    const cleaned = cleanSpokenSongQuery(rawQuery) || rawQuery;
    return { type: 'play_query', query: cleaned };
  }

  // 10. Volume / Mute helpers for hands-free mobile/home listening
  if (/^(?:mute|mute\s+(?:audio|music|sound))$/i.test(lower)) {
    return { type: 'mute' };
  }
  if (/^(?:unmute|unmute\s+(?:audio|music|sound))$/i.test(lower)) {
    return { type: 'unmute' };
  }
  if (/^(?:volume\s+up|turn\s+(?:it\s+)?up|louder)$/i.test(lower)) {
    return { type: 'volume_up' };
  }
  if (/^(?:volume\s+down|turn\s+(?:it\s+)?down|quieter|softer)$/i.test(lower)) {
    return { type: 'volume_down' };
  }

  return null;
}

export function describeVoiceAction(action: VoiceCommandAction): string {
  switch (action.type) {
    case 'play_query':
      return `Play "${action.query}"`;
    case 'play_resume':
      return 'Play / Resume';
    case 'search':
      return `Search "${action.query}"`;
    case 'clear_search':
      return 'Clear search';
    case 'stop':
      return 'Stop';
    case 'pause':
      return 'Pause';
    case 'fade_out':
      return action.seconds ? `Fade out (${action.seconds}s)` : 'Fade out current';
    case 'fade_in_next':
      return action.seconds ? `Fade in next (${action.seconds}s)` : 'Fade in next';
    case 'next':
      return 'Next track';
    case 'skip':
      return 'Skip track';
    case 'previous':
      return 'Previous track';
    case 'back':
      return `Back ${action.seconds}s`;
    case 'forward':
      return `Forward ${action.seconds}s`;
    case 'volume_up':
      return 'Volume up';
    case 'volume_down':
      return 'Volume down';
    case 'mute':
      return 'Mute';
    case 'unmute':
      return 'Unmute';
  }
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  lang: string;
  onstart: (() => void) | null;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * Evaluates all SpeechRecognition alternatives for a result, preserving ALL parsed
 * song/search query alternatives so fuzzy matching can pick the best match in the catalog.
 */
function parseResultAlternatives(res: SpeechRecognitionResultLike): {
  action: VoiceCommandAction | null;
  matchedText: string;
  primaryText: string;
} {
  const primaryText = res[0]?.transcript?.trim() ?? '';
  let firstAction: VoiceCommandAction | null = null;
  let matchedText = primaryText;
  const playQueries: string[] = [];
  const searchQueries: string[] = [];
  const seenPlay = new Set<string>();
  const seenSearch = new Set<string>();

  for (let alt = 0; alt < res.length; alt++) {
    const candidate = res[alt]?.transcript?.trim() ?? '';
    if (!candidate) continue;
    const parsed = parseVoiceCommand(candidate);
    if (!parsed) continue;

    if (!firstAction) {
      firstAction = parsed;
      matchedText = candidate;
    }

    if (parsed.type === 'play_query') {
      const k = parsed.query.toLowerCase();
      if (!seenPlay.has(k)) {
        seenPlay.add(k);
        playQueries.push(parsed.query);
      }
    } else if (parsed.type === 'search') {
      const k = parsed.query.toLowerCase();
      if (!seenSearch.has(k)) {
        seenSearch.add(k);
        searchQueries.push(parsed.query);
      }
    }
  }

  // Prefer a concrete play_query alternative if another alternative only heard bare "play"
  if (playQueries.length > 0 && (!firstAction || firstAction.type === 'play_resume' || firstAction.type === 'play_query')) {
    return {
      action: {
        type: 'play_query',
        query: playQueries[0],
        alternatives: playQueries,
      },
      matchedText: matchedText || `play ${playQueries[0]}`,
      primaryText,
    };
  }

  if (searchQueries.length > 0 && (!firstAction || firstAction.type === 'search')) {
    return {
      action: {
        type: 'search',
        query: searchQueries[0],
        alternatives: searchQueries,
      },
      matchedText: matchedText || `search ${searchQueries[0]}`,
      primaryText,
    };
  }

  return { action: firstAction, matchedText, primaryText };
}

function getInterimStabilizeMs(action: VoiceCommandAction): number {
  switch (action.type) {
    // Unambiguous transport commands — execute snappily once spoken
    case 'stop':
    case 'pause':
    case 'skip':
    case 'next':
    case 'previous':
    case 'fade_out':
    case 'fade_in_next':
    case 'mute':
    case 'unmute':
    case 'volume_up':
    case 'volume_down':
    case 'clear_search':
      return 320;
    // Bare "play" / "back" / "fwd" — wait briefly so "play <song>" or "back 30s" can finish
    case 'play_resume':
    case 'back':
    case 'forward':
      return 720;
    // Open-ended song/search queries — wait longer for user to finish speaking title + artist
    case 'play_query':
    case 'search':
      return 1450;
  }
}

export interface UseVoiceCommandListenerOptions {
  language: UiLanguageCode;
  onCommand: (action: VoiceCommandAction, rawTranscript: string) => void;
  onBeforeStart?: () => void;
  onStatusNotice?: (msg: string, tone?: 'info' | 'warning' | 'error') => void;
}

export interface VoiceCommandListenerState {
  supported: boolean;
  listening: boolean;
  interimTranscript: string;
  lastTranscript: string;
  lastMatchedLabel: string;
  lastMatchedAt: number;
  lastUnmatchedTranscript: string;
  lastUnmatchedAt: number;
  error: string | null;
  duckAudioWhileListening: boolean;
  setDuckAudioWhileListening: (duck: boolean) => void;
  startListening: () => void;
  stopListening: () => void;
  toggleListening: () => void;
  runManualPhrase: (phrase: string) => boolean;
}

const VOICE_DUCK_STORAGE_KEY = 'cloudplay_voice_duck_v1';

export function useVoiceCommandListener({
  language,
  onCommand,
  onBeforeStart,
  onStatusNotice,
}: UseVoiceCommandListenerOptions): VoiceCommandListenerState {
  const supported = Boolean(getSpeechRecognitionCtor());
  const [listening, setListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [lastTranscript, setLastTranscript] = useState('');
  const [lastMatchedLabel, setLastMatchedLabel] = useState('');
  const [lastMatchedAt, setLastMatchedAt] = useState(0);
  const [lastUnmatchedTranscript, setLastUnmatchedTranscript] = useState('');
  const [lastUnmatchedAt, setLastUnmatchedAt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  // Default Duck Audio to ON so loud speakers don't drown out spoken song names
  const [duckAudioWhileListening, setDuckAudioWhileListeningState] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(VOICE_DUCK_STORAGE_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  const setDuckAudioWhileListening = useCallback((duck: boolean) => {
    setDuckAudioWhileListeningState(duck);
    try {
      window.localStorage.setItem(VOICE_DUCK_STORAGE_KEY, String(duck));
    } catch {
      // ignore
    }
  }, []);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const shouldListenRef = useRef(false);
  const restartTimerRef = useRef<number | null>(null);
  const interimTimerRef = useRef<number | null>(null);
  const executedResultIndicesRef = useRef<Set<number>>(new Set());
  const lastDispatchRef = useRef<{ key: string; at: number }>({ key: '', at: 0 });
  const onCommandRef = useRef(onCommand);
  const onBeforeStartRef = useRef(onBeforeStart);
  const onStatusNoticeRef = useRef(onStatusNotice);
  onCommandRef.current = onCommand;
  onBeforeStartRef.current = onBeforeStart;
  onStatusNoticeRef.current = onStatusNotice;

  const clearInterimTimer = useCallback(() => {
    if (interimTimerRef.current !== null) {
      window.clearTimeout(interimTimerRef.current);
      interimTimerRef.current = null;
    }
  }, []);

  const dispatchParsed = useCallback((action: VoiceCommandAction, rawTranscript: string) => {
    const now = Date.now();
    const key =
      action.type === 'play_query' || action.type === 'search'
        ? `${action.type}:${action.query.toLowerCase()}`
        : `${action.type}:${JSON.stringify(action)}`;
    if (lastDispatchRef.current.key === key && now - lastDispatchRef.current.at < 1200) {
      return;
    }
    lastDispatchRef.current = { key, at: now };
    const label = describeVoiceAction(action);
    setLastTranscript(rawTranscript.trim());
    setLastMatchedLabel(label);
    setLastMatchedAt(now);
    setLastUnmatchedTranscript('');
    setLastUnmatchedAt(0);
    onCommandRef.current(action, rawTranscript);
  }, []);

  const clearRestartTimer = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  const stopListening = useCallback(() => {
    shouldListenRef.current = false;
    clearRestartTimer();
    clearInterimTimer();
    executedResultIndicesRef.current.clear();
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      rec.onstart = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.stop();
      } catch {
        try {
          rec.abort();
        } catch {
          // ignore
        }
      }
    }
    setListening(false);
    setInterimTranscript('');
  }, [clearInterimTimer, clearRestartTimer]);

  const startSession = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      const msg =
        'Browser speech recognition is unavailable here — use the quick voice command bar or Chrome/Safari/Edge.';
      setError(msg);
      onStatusNoticeRef.current?.(msg, 'warning');
      setListening(false);
      shouldListenRef.current = false;
      return;
    }

    clearRestartTimer();
    clearInterimTimer();
    executedResultIndicesRef.current.clear();

    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }

    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 5;
    rec.lang = uiLanguageToSpeechLocale(language);

    rec.onstart = () => {
      setError(null);
      setListening(true);
    };

    rec.onresult = (ev) => {
      let interimDisplay = '';
      let latestInterimIdx = -1;
      let latestInterimRes: SpeechRecognitionResultLike | null = null;

      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        if (!res || res.length === 0) continue;

        if (res.isFinal) {
          clearInterimTimer();
          setInterimTranscript('');
          if (executedResultIndicesRef.current.has(i)) {
            continue;
          }
          executedResultIndicesRef.current.add(i);
          const { action, matchedText, primaryText } = parseResultAlternatives(res);
          if (action) {
            dispatchParsed(action, matchedText);
          } else if (primaryText) {
            setLastTranscript(primaryText);
            setLastUnmatchedTranscript(primaryText);
            setLastUnmatchedAt(Date.now());
          }
        } else {
          if (executedResultIndicesRef.current.has(i)) continue;
          const piece = res[0]?.transcript?.trim() ?? '';
          if (piece) {
            interimDisplay = interimDisplay ? `${interimDisplay} ${piece}` : piece;
            latestInterimIdx = i;
            latestInterimRes = res;
          }
        }
      }

      if (interimDisplay) {
        setInterimTranscript(interimDisplay);
      }

      // Stabilized interim execution so commands like "play", "stop", "skip", or "play <song>"
      // never stall indefinitely waiting for Chrome/Safari to emit isFinal under ambient noise.
      if (latestInterimRes && latestInterimIdx >= 0 && !executedResultIndicesRef.current.has(latestInterimIdx)) {
        const parsedInterim = parseResultAlternatives(latestInterimRes);
        clearInterimTimer();
        if (parsedInterim.action) {
          const idxToCommit = latestInterimIdx;
          const actionToCommit = parsedInterim.action;
          const textToCommit = parsedInterim.matchedText;
          const delayMs = getInterimStabilizeMs(actionToCommit);
          interimTimerRef.current = window.setTimeout(() => {
            interimTimerRef.current = null;
            if (!shouldListenRef.current) return;
            if (executedResultIndicesRef.current.has(idxToCommit)) return;
            executedResultIndicesRef.current.add(idxToCommit);
            setInterimTranscript('');
            dispatchParsed(actionToCommit, textToCommit);
          }, delayMs);
        }
      }
    };

    rec.onerror = (ev) => {
      const code = ev.error;
      if (code === 'no-speech' || code === 'aborted') {
        return;
      }
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        const msg = 'Microphone access was blocked. Allow microphone permissions in your browser to use voice commands.';
        setError(msg);
        onStatusNoticeRef.current?.(msg, 'warning');
        shouldListenRef.current = false;
        setListening(false);
        return;
      }
      if (code === 'audio-capture') {
        const msg = 'No microphone detected on this device.';
        setError(msg);
        onStatusNoticeRef.current?.(msg, 'warning');
        shouldListenRef.current = false;
        setListening(false);
        return;
      }
      setError(`Voice mic issue: ${code}`);
    };

    rec.onend = () => {
      if (recognitionRef.current === rec) {
        recognitionRef.current = null;
      }
      clearInterimTimer();
      setInterimTranscript('');
      if (shouldListenRef.current) {
        restartTimerRef.current = window.setTimeout(() => {
          if (shouldListenRef.current) {
            startSession();
          }
        }, 280);
      } else {
        setListening(false);
      }
    };

    recognitionRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      shouldListenRef.current = false;
      setListening(false);
    }
  }, [clearInterimTimer, clearRestartTimer, dispatchParsed, language]);

  const startListening = useCallback(() => {
    // Unlock audio graph & media elements inside this trusted click gesture
    // so subsequent async voice commands like "play" are never autoplay-blocked.
    onBeforeStartRef.current?.();
    setError(null);
    shouldListenRef.current = true;
    startSession();
  }, [startSession]);

  const toggleListening = useCallback(() => {
    if (shouldListenRef.current || listening) {
      stopListening();
    } else {
      startListening();
    }
  }, [listening, startListening, stopListening]);

  // Update recognition locale cleanly if UI language changes while listening
  useEffect(() => {
    if (!shouldListenRef.current) return;
    startSession();
  }, [language, startSession]);

  useEffect(() => {
    return () => {
      stopListening();
    };
  }, [stopListening]);

  const runManualPhrase = useCallback(
    (phrase: string): boolean => {
      onBeforeStartRef.current?.();
      const parsed = parseVoiceCommand(phrase);
      if (!parsed) return false;
      dispatchParsed(parsed, phrase);
      return true;
    },
    [dispatchParsed]
  );

  return {
    supported,
    listening,
    interimTranscript,
    lastTranscript,
    lastMatchedLabel,
    lastMatchedAt,
    lastUnmatchedTranscript,
    lastUnmatchedAt,
    error,
    duckAudioWhileListening,
    setDuckAudioWhileListening,
    startListening,
    stopListening,
    toggleListening,
    runManualPhrase,
  };
}
