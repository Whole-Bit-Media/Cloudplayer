import { useCallback, useEffect, useRef, useState } from 'react';
import type { UiLanguageCode } from '../i18n/translations';
import { HOSTED_STUDIO_URL } from '../social/firebase';
import { transcribeNativeVoiceAudio } from '../utils/tauriWindow';
import { cleanSpokenSongQuery } from './voiceMatch';

export type VoiceUiModeTarget =
  | 'split'
  | 'classic'
  | 'glass_on'
  | 'glass_off'
  | 'compact'
  | 'full_ui'
  | 'click_through_on'
  | 'click_through_off'
  | 'dual_hud_on'
  | 'dual_hud_off'
  | 'dual_hud_toggle'
  | 'work'
  | 'play'
  | 'tab_library'
  | 'tab_visualizer'
  | 'tab_sources'
  | 'tab_jams'
  | 'tab_images'
  | 'tab_dossier'
  | 'settings';

export type VoiceCommandAction =
  | { type: 'play_query'; query: string; alternatives?: string[] }
  | { type: 'play_album'; query?: string; alternatives?: string[] }
  | { type: 'queue_album'; query?: string; alternatives?: string[] }
  | { type: 'play_title_track'; query?: string; alternatives?: string[] }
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
  | { type: 'set_shuffle'; mode: 'on' | 'off' | 'toggle' | 'sources' }
  | { type: 'set_loop'; mode: 'off' | 'one' | 'all' | 'toggle' | 'forever' | 'count'; count?: number }
  | { type: 'set_genre'; genreQuery: string | null }
  | {
      type: 'exclude_queue';
      scope: 'current' | 'artist' | 'genre' | 'query' | 'clear_exclusions' | 'clear_queue';
      target?: string;
    }
  | { type: 'ui_mode'; mode: VoiceUiModeTarget }
  | { type: 'snap_window'; edge: 'left' | 'right' | 'top' | 'bottom' | 'none' }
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
  { phrase: 'Play entire album <name>', description: 'Play full album in order (or current album)', sampleAction: { type: 'play_album' } },
  { phrase: 'Play title track <name>', description: 'Play only the title/single track (not full album)', sampleAction: { type: 'play_title_track' } },
  { phrase: 'Shuffle on / off', description: 'Toggle shuffle or switch back to linear order', sampleAction: { type: 'set_shuffle', mode: 'toggle' } },
  { phrase: 'Loop one / all / off / 3 times', description: 'Control repeat mode or exact loop count', sampleAction: { type: 'set_loop', mode: 'toggle' } },
  { phrase: 'Genre <ambient/techno/house/new age>', description: 'Filter sonic genre or say "all genres"', sampleAction: { type: 'set_genre', genreQuery: 'ambient' } },
  { phrase: 'Exclude from queue / Exclude artist <name>', description: 'Ban current song, artist, or genre from queue', sampleAction: { type: 'exclude_queue', scope: 'current' } },
  { phrase: 'Snap left / right / top / bottom / unsnap', description: 'Dock window to any screen edge', sampleAction: { type: 'snap_window', edge: 'left' } },
  { phrase: 'Glass / Compact / Split / Classic / Dual HUD', description: 'Switch UI modes, click-through, or tabs', sampleAction: { type: 'ui_mode', mode: 'split' } },
  { phrase: 'Fade out / Fade in (next)', description: 'Smoothly fade out current or fade in next', sampleAction: { type: 'fade_out' } },
  { phrase: 'Next / Skip / Previous / Back / Fwd', description: 'Transport & seek controls', sampleAction: { type: 'skip' } },
  { phrase: 'Search for <query>', description: 'Filter Library to matching results' },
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

  // Rescue common far-field / webcam-mic phonetic mishearings on short commands
  text = text
    .replace(/^paws$/i, 'pause')
    .replace(/^paid\s+out\b/i, 'fade out')
    .replace(/^paid\s+in\b/i, 'fade in')
    .replace(/^faded\s+out\b/i, 'fade out')
    .replace(/^faded\s+in\b/i, 'fade in')
    .replace(/^shovel\b/i, 'shuffle')
    .replace(/^loupe\b/i, 'loop')
    .replace(/^luke\s+(on|off|one|all|forever)\b/i, 'loop $1')
    .replace(/^snap\s+laugh\b/i, 'snap left')
    .replace(/^snap\s+write\b/i, 'snap right')
    .replace(/^snapped\s+(left|right|top|bottom)\b/i, 'snap $1')
    .replace(/^on\s+snap$/i, 'unsnap')
    .replace(/^glass\s+(?:boat|mood)\b/i, 'glass mode')
    .replace(/^split\s+(?:boat|mood)\b/i, 'split mode')
    .replace(/^compact\s+(?:boat|mood)\b/i, 'compact mode')
    .replace(/^(?:played|playing)\s+/i, 'play ');

  // Deduplicate natural spoken repeats during a quick burst/gush (e.g. "play play ...", "skip skip", "fade out fade out")
  text = text.replace(
    /^(play|pause|stop|skip|next|previous|back|forward|shuffle|loop|mute|unmute|search|unsnap)\s+\1\b/i,
    '$1'
  );
  const exactHalfRepeat = text.match(/^(.{2,36}?)\s+\1$/i);
  if (exactHalfRepeat && exactHalfRepeat[1]) {
    text = exactHalfRepeat[1].trim();
  }
  // If the user started a command, paused/stumbled, and repeated the full command ("play ... play dark side")
  const restartedPlay = text.match(
    /^(?:play|search|search\s+for)\s+(?:uh|um|er|the)?\s*(play|search\s+for|search)\s+(.+)$/i
  );
  if (restartedPlay) {
    text = `${restartedPlay[1]} ${restartedPlay[2]}`.trim();
  }

  if (!text) return null;
  const lower = text.toLowerCase();

  // 1. Window Snapping to screen edges
  if (/^(?:snap|dock|stick|move|pin)(?:\s+window)?(?:\s+to)?(?:\s+the)?\s+left(?:\s+side|\s+edge)?$/i.test(lower)) {
    return { type: 'snap_window', edge: 'left' };
  }
  if (/^(?:snap|dock|stick|move|pin)(?:\s+window)?(?:\s+to)?(?:\s+the)?\s+right(?:\s+side|\s+edge)?$/i.test(lower)) {
    return { type: 'snap_window', edge: 'right' };
  }
  if (/^(?:snap|dock|stick|move|pin)(?:\s+window)?(?:\s+to)?(?:\s+the)?\s+top(?:\s+side|\s+edge)?$/i.test(lower)) {
    return { type: 'snap_window', edge: 'top' };
  }
  if (/^(?:snap|dock|stick|move|pin)(?:\s+window)?(?:\s+to)?(?:\s+the)?\s+bottom(?:\s+side|\s+edge)?$/i.test(lower)) {
    return { type: 'snap_window', edge: 'bottom' };
  }
  if (/^(?:unsnap|un-snap|undock|un-dock|snap\s+center|center\s+window|restore\s+window|snap\s+off|dock\s+off)$/i.test(lower)) {
    return { type: 'snap_window', edge: 'none' };
  }

  // 2. Shuffle / Play Order controls
  if (/^(?:shuffle\s+on|turn\s+on\s+shuffle|enable\s+shuffle|shuffle\s+mode|randomize(?:\s+on|\s+queue|\s+library)?)$/i.test(lower)) {
    return { type: 'set_shuffle', mode: 'on' };
  }
  if (/^(?:shuffle\s+off|turn\s+off\s+shuffle|disable\s+shuffle|no\s+shuffle|in\s+order|linear(?:\s+mode)?|playlist\s+mode|sequential(?:\s+mode)?|randomize\s+off)$/i.test(lower)) {
    return { type: 'set_shuffle', mode: 'off' };
  }
  if (/^(?:shuffle|toggle\s+shuffle|mix\s+it\s+up)$/i.test(lower)) {
    return { type: 'set_shuffle', mode: 'toggle' };
  }
  if (/^(?:sources\s+mode|all\s+sources\s+mode)$/i.test(lower)) {
    return { type: 'set_shuffle', mode: 'sources' };
  }

  // 3. Loop / Repeat controls
  if (/^(?:loop\s+off|repeat\s+off|no\s+loop|no\s+repeat|turn\s+off\s+(?:loop|repeat)|disable\s+(?:loop|repeat)|stop\s+looping)$/i.test(lower)) {
    return { type: 'set_loop', mode: 'off' };
  }
  if (/^(?:loop\s+(?:one|1|track|song|this|single|current)|repeat\s+(?:one|1|track|song|this|single|current)|loop\s+this\s+(?:track|song)|repeat\s+this\s+(?:track|song))$/i.test(lower)) {
    return { type: 'set_loop', mode: 'one' };
  }
  if (/^(?:loop\s+(?:all|on|playlist|queue|album|everything)|repeat\s+(?:all|on|playlist|queue|album|everything)|turn\s+on\s+(?:loop|repeat)|enable\s+(?:loop|repeat))$/i.test(lower)) {
    return { type: 'set_loop', mode: 'all' };
  }
  if (/^(?:loop\s+forever|infinite\s+loop|repeat\s+forever|loop\s+infinite)$/i.test(lower)) {
    return { type: 'set_loop', mode: 'forever' };
  }
  const loopCountMatch = lower.match(/^(?:loop|repeat)(?:\s+(?:this|track|song|all|queue))?\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+times?$/i);
  if (loopCountMatch) {
    const rawN = loopCountMatch[1];
    const parsedN = /^\d+$/.test(rawN) ? Number(rawN) : NUMBER_WORDS[rawN] ?? 2;
    return { type: 'set_loop', mode: 'count', count: Math.max(1, Math.min(99, parsedN)) };
  }
  if (/^(?:loop|toggle\s+loop|repeat|toggle\s+repeat)$/i.test(lower)) {
    return { type: 'set_loop', mode: 'toggle' };
  }

  // 4. Queue Exclusion controls
  if (/^(?:clear\s+exclusions?|reset\s+exclusions?|unban\s+all|remove\s+exclusions?|restore\s+excluded)$/i.test(lower)) {
    return { type: 'exclude_queue', scope: 'clear_exclusions' };
  }
  if (/^(?:clear\s+(?:the\s+)?queue|empty\s+(?:the\s+)?queue)$/i.test(lower)) {
    return { type: 'exclude_queue', scope: 'clear_queue' };
  }
  if (/^(?:exclude(?:\s+(?:this|current))?(?:\s+(?:song|track))?(?:\s+from\s+(?:the\s+)?queue)?|skip\s+and\s+exclude|remove\s+(?:this|current)(?:\s+(?:song|track))?\s+from\s+(?:the\s+)?queue|ban\s+(?:this|current)(?:\s+(?:song|track))?|don'?t\s+play\s+this(?:\s+again)?)$/i.test(lower)) {
    return { type: 'exclude_queue', scope: 'current' };
  }
  if (/^(?:exclude|ban|remove)\s+(?:this|current)\s+artist(?:\s+from\s+(?:the\s+)?queue)?$/i.test(lower)) {
    return { type: 'exclude_queue', scope: 'artist' };
  }
  const exclArtistMatch = text.match(/^(?:exclude|ban|remove)\s+artist[\s,.:]+(.+?)(?:\s+from\s+(?:the\s+)?queue)?$/i);
  if (exclArtistMatch && exclArtistMatch[1].trim()) {
    return { type: 'exclude_queue', scope: 'artist', target: exclArtistMatch[1].trim() };
  }
  const exclGenreMatch = text.match(/^(?:(?:exclude|ban|remove)\s+genre|no\s+more)[\s,.:]+(.+?)(?:\s+from\s+(?:the\s+)?queue)?$/i);
  if (exclGenreMatch && exclGenreMatch[1].trim()) {
    return { type: 'exclude_queue', scope: 'genre', target: exclGenreMatch[1].trim() };
  }
  const exclGenericMatch = text.match(/^(?:exclude|ban|remove)[\s,.:]+(.+?)\s+from\s+(?:the\s+)?queue$/i);
  if (exclGenericMatch && exclGenericMatch[1].trim()) {
    return { type: 'exclude_queue', scope: 'query', target: exclGenericMatch[1].trim() };
  }

  // 5. Genre / Sonic Filter controls
  if (/^(?:all\s+genres?|clear\s+genre(?:\s+filter)?|reset\s+genre(?:\s+filter)?|any\s+genre|show\s+all\s+music|all\s+music\s+genres?)$/i.test(lower)) {
    return { type: 'set_genre', genreQuery: null };
  }
  const genreMatch = text.match(
    /^(?:(?:set|switch|change|filter(?:\s+by)?)\s+(?:genre|music\s+type)(?:\s+to)?|genre|only\s+play|filter\s+to|switch\s+to\s+genre)[\s,.:]+(.+)$/i
  );
  if (genreMatch && genreMatch[1].trim()) {
    const gq = genreMatch[1].trim().replace(/\s+(?:genre|music|only)$/i, '').trim();
    if (/^(?:all|any|none|clear|reset|everything)$/i.test(gq)) {
      return { type: 'set_genre', genreQuery: null };
    }
    return { type: 'set_genre', genreQuery: gq };
  }
  const bareGenreOnlyMatch = text.match(
    /^(?:only|filter)\s+(ambient|ambience|new\s*age|electronica|techno|house|deep\s*house|tech\s*house|electronic|chill|lo[\s-]?fi|hip[\s-]?hop|rap|jazz|soul|r&b|rock|indie|metal|classical|acoustic|pop|spoken|podcasts?)$/i
  );
  if (bareGenreOnlyMatch && bareGenreOnlyMatch[1]) {
    return { type: 'set_genre', genreQuery: bareGenreOnlyMatch[1].trim() };
  }

  // 6. UI Modes, Glass / Chameleon, Layout & Tabs
  if (/^(?:split\s+(?:mode|view|layout)|side\s+by\s+side\s+(?:mode|view))$/i.test(lower)) {
    return { type: 'ui_mode', mode: 'split' };
  }
  if (/^(?:classic\s+(?:mode|view|layout)|standard\s+(?:mode|view|layout))$/i.test(lower)) {
    return { type: 'ui_mode', mode: 'classic' };
  }
  if (/^(?:glass\s+(?:mode|on)|chameleon\s+(?:mode|on)|turn\s+on\s+(?:glass|chameleon)|enable\s+(?:glass|chameleon)|transparent\s+mode)$/i.test(lower)) {
    return { type: 'ui_mode', mode: 'glass_on' };
  }
  if (/^(?:glass\s+off|chameleon\s+off|exit\s+(?:glass|chameleon)|turn\s+off\s+(?:glass|chameleon)|disable\s+(?:glass|chameleon)|full\s+(?:ui|mode|interface)|normal\s+(?:ui|mode))$/i.test(lower)) {
    return { type: 'ui_mode', mode: 'full_ui' };
  }
  if (/^(?:compact\s+(?:mode|ui|view)|mini\s+(?:mode|player|ui)|reduced\s+(?:mode|glass|chameleon)|minimal\s+(?:mode|ui))$/i.test(lower)) {
    return { type: 'ui_mode', mode: 'compact' };
  }
  if (/^(?:click[\s-]?through\s+on|enable\s+click[\s-]?through|turn\s+on\s+click[\s-]?through)$/i.test(lower)) {
    return { type: 'ui_mode', mode: 'click_through_on' };
  }
  if (/^(?:click[\s-]?through\s+off|disable\s+click[\s-]?through|turn\s+off\s+click[\s-]?through)$/i.test(lower)) {
    return { type: 'ui_mode', mode: 'click_through_off' };
  }
  if (/^(?:dual\s+hud\s+on|enable\s+dual\s+hud|turn\s+on\s+dual\s+hud)$/i.test(lower)) {
    return { type: 'ui_mode', mode: 'dual_hud_on' };
  }
  if (/^(?:dual\s+hud\s+off|disable\s+dual\s+hud|turn\s+off\s+dual\s+hud)$/i.test(lower)) {
    return { type: 'ui_mode', mode: 'dual_hud_off' };
  }
  if (/^(?:dual\s+hud|toggle\s+dual\s+hud)$/i.test(lower)) {
    return { type: 'ui_mode', mode: 'dual_hud_toggle' };
  }
  if (/^(?:work\s+mode|switch\s+to\s+work\s+mode)$/i.test(lower)) {
    return { type: 'ui_mode', mode: 'work' };
  }
  if (/^(?:play\s+mode|switch\s+to\s+play\s+mode)$/i.test(lower)) {
    return { type: 'ui_mode', mode: 'play' };
  }
  if (/^(?:(?:open|show|go\s+to)\s+)?(?:library|music\s+library)$/i.test(lower)) {
    return { type: 'ui_mode', mode: 'tab_library' };
  }
  if (/^(?:(?:open|show|go\s+to)\s+)?(?:visualizer|visuals|equalizer|eq)$/i.test(lower)) {
    return { type: 'ui_mode', mode: 'tab_visualizer' };
  }
  if (/^(?:(?:open|show|go\s+to)\s+)?(?:sources|connected\s+sources)$/i.test(lower)) {
    return { type: 'ui_mode', mode: 'tab_sources' };
  }
  if (/^(?:(?:open|show|go\s+to)\s+)?(?:jams|social|faze|chat)$/i.test(lower)) {
    return { type: 'ui_mode', mode: 'tab_jams' };
  }
  if (/^(?:(?:open|show|go\s+to)\s+)?(?:images|gallery|photos)$/i.test(lower)) {
    return { type: 'ui_mode', mode: 'tab_images' };
  }
  if (/^(?:(?:open|show|go\s+to)\s+)?dossier$/i.test(lower)) {
    return { type: 'ui_mode', mode: 'tab_dossier' };
  }
  if (/^(?:(?:open|show)\s+)?settings$/i.test(lower)) {
    return { type: 'ui_mode', mode: 'settings' };
  }

  // 7. Entire Album vs Title Track commands (checked BEFORE generic Play <query>!)
  if (/^(?:play\s+)?(?:the\s+)?(?:entire|whole|full|complete)\s+album$/i.test(lower) || /^play\s+(?:this\s+|the\s+)?album$/i.test(lower)) {
    return { type: 'play_album' };
  }
  const playAlbumMatch = text.match(/^(?:play|start|listen\s+to)\s+(?:the\s+)?(?:(?:entire|whole|full|complete)\s+)?album[\s,.:]+(.+)$/i);
  if (playAlbumMatch && playAlbumMatch[1].trim()) {
    const cleaned = cleanSpokenSongQuery(playAlbumMatch[1].trim()) || playAlbumMatch[1].trim();
    return { type: 'play_album', query: cleaned };
  }
  const entireAlbumSuffix = text.match(/^(?:play|start)\s+(.+?)\s+(?:entire|whole|full)\s+album$/i);
  if (entireAlbumSuffix && entireAlbumSuffix[1].trim()) {
    const cleaned = cleanSpokenSongQuery(entireAlbumSuffix[1].trim()) || entireAlbumSuffix[1].trim();
    return { type: 'play_album', query: cleaned };
  }
  if (/^(?:queue|add)\s+(?:the\s+)?(?:(?:entire|whole|full|complete)\s+)?(?:this\s+)?album(?:\s+to\s+queue)?$/i.test(lower)) {
    return { type: 'queue_album' };
  }
  const queueAlbumMatch = text.match(/^(?:queue|add)\s+(?:the\s+)?(?:(?:entire|whole|full|complete)\s+)?album[\s,.:]+(.+?)(?:\s+to\s+queue)?$/i);
  if (queueAlbumMatch && queueAlbumMatch[1].trim()) {
    const cleaned = cleanSpokenSongQuery(queueAlbumMatch[1].trim()) || queueAlbumMatch[1].trim();
    return { type: 'queue_album', query: cleaned };
  }
  if (/^(?:(?:play\s+)?(?:only\s+)?(?:the\s+)?title\s+track(?:\s+only)?|title\s+track\s+only|single\s+track\s+only|just\s+the\s+title\s+track)$/i.test(lower)) {
    return { type: 'play_title_track' };
  }
  const titleTrackMatch = text.match(
    /^(?:play\s+(?:only\s+)?(?:the\s+)?(?:title\s+track|single\s+track|track\s+only|song\s+only)|play\s+only)[\s,.:]+(.+)$/i
  );
  if (titleTrackMatch && titleTrackMatch[1].trim()) {
    const cleaned = cleanSpokenSongQuery(titleTrackMatch[1].trim()) || titleTrackMatch[1].trim();
    return { type: 'play_title_track', query: cleaned };
  }

  // 8. Fade out (current track)
  if (/^(?:fade\s*out|fadeout)(?:\s+(?:current|this|song|track|music|now|in|over|for)?.*)?$/i.test(lower)) {
    const sec = parseOptionalSeconds(lower);
    return { type: 'fade_out', seconds: sec };
  }

  // 9. Fade in (next track) / Crossfade next
  if (
    /^(?:fade\s*in|fadein|fade\s+to\s+next|fade\s+next|cross\s*fade(?:\s+next)?)(?:\s+(?:next|song|track|music|in|over|for)?.*)?$/i.test(
      lower
    )
  ) {
    const sec = parseOptionalSeconds(lower);
    return { type: 'fade_in_next', seconds: sec };
  }

  // 10. Search for <query> / Search <query> / Find <query>
  if (/^(?:clear\s+search|reset\s+search)$/i.test(lower)) {
    return { type: 'clear_search' };
  }
  const searchMatch = text.match(/^(?:search\s+for|search|find|look\s+for|look\s+up)[\s,.:]+(.+)$/i);
  if (searchMatch && searchMatch[1].trim()) {
    const rawQ = searchMatch[1].trim();
    const cleanedQ = cleanSpokenSongQuery(rawQ) || rawQ;
    return { type: 'search', query: cleanedQ };
  }

  // 11. Stop / Pause
  if (/^(?:stop|stop\s+(?:music|playing|playback|track|song|audio|it|now))$/i.test(lower)) {
    return { type: 'stop' };
  }
  if (/^(?:pause|pause\s+(?:music|playing|playback|track|song|audio|it|now)|hold\s+on)$/i.test(lower)) {
    return { type: 'pause' };
  }

  // 12. Skip (instant) vs Next (honors fade)
  if (/^(?:skip|skip\s+(?:this|song|track|it|now|one)|cut\s+to\s+next)$/i.test(lower)) {
    return { type: 'skip' };
  }
  if (/^(?:next|next\s+(?:song|track|up|one)|go\s+next)$/i.test(lower)) {
    return { type: 'next' };
  }

  // 13. Previous track
  if (
    /^(?:previous|prev|previous\s+(?:song|track|one)|prev\s+(?:song|track)|last\s+(?:song|track)|go\s+to\s+previous)$/i.test(
      lower
    )
  ) {
    return { type: 'previous' };
  }

  // 14. Forward / Fwd / Fast forward (with optional seconds, default 15s)
  if (
    /^(?:fwd|forward|fast\s*forward|ffwd|skip\s+ahead|jump\s+forward|go\s+forward|seek\s+forward)(?:\s+.*)?$/i.test(
      lower
    )
  ) {
    const sec = parseOptionalSeconds(lower) ?? 15;
    return { type: 'forward', seconds: Math.max(3, Math.min(180, Math.round(sec))) };
  }

  // 15. Back / Rewind (with optional seconds, default 15s)
  if (
    /^(?:back|rewind|go\s+back|jump\s+back|skip\s+back|seek\s+back|back\s+up)(?:\s+.*)?$/i.test(
      lower
    )
  ) {
    const sec = parseOptionalSeconds(lower) ?? 15;
    return { type: 'back', seconds: Math.max(3, Math.min(180, Math.round(sec))) };
  }

  // 16. Play <query> or bare Play / Resume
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

  // 17. Volume / Mute helpers for hands-free mobile/home listening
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
    case 'play_album':
      return action.query ? `Play album "${action.query}"` : 'Play entire album';
    case 'queue_album':
      return action.query ? `Queue album "${action.query}"` : 'Queue entire album';
    case 'play_title_track':
      return action.query ? `Title track "${action.query}"` : 'Play title track only';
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
    case 'set_shuffle':
      return action.mode === 'on'
        ? 'Shuffle ON'
        : action.mode === 'off'
          ? 'Shuffle OFF (In Order)'
          : action.mode === 'sources'
            ? 'All Sources Mode'
            : 'Toggle Shuffle';
    case 'set_loop':
      if (action.mode === 'count') return `Loop ${action.count ?? 2}×`;
      if (action.mode === 'forever') return 'Loop Forever';
      return action.mode === 'off'
        ? 'Loop OFF'
        : action.mode === 'one'
          ? 'Loop One'
          : action.mode === 'all'
            ? 'Loop All'
            : 'Cycle Loop';
    case 'set_genre':
      return action.genreQuery ? `Genre: ${action.genreQuery}` : 'All Genres';
    case 'exclude_queue':
      if (action.scope === 'clear_exclusions') return 'Clear Queue Exclusions';
      if (action.scope === 'clear_queue') return 'Clear Queue';
      if (action.scope === 'artist') return action.target ? `Exclude artist "${action.target}"` : 'Exclude current artist';
      if (action.scope === 'genre') return `Exclude genre "${action.target ?? ''}"`;
      if (action.scope === 'query') return `Exclude "${action.target ?? ''}"`;
      return 'Exclude current from queue';
    case 'ui_mode':
      return `UI: ${action.mode.replace(/_/g, ' ')}`;
    case 'snap_window':
      return action.edge === 'none' ? 'Unsnap window' : `Snap window ${action.edge}`;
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
  const albumQueries: string[] = [];
  const queueAlbumQueries: string[] = [];
  const titleTrackQueries: string[] = [];
  const searchQueries: string[] = [];
  const seenPlay = new Set<string>();
  const seenAlbum = new Set<string>();
  const seenQueueAlbum = new Set<string>();
  const seenTitleTrack = new Set<string>();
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
    } else if (parsed.type === 'play_album' && parsed.query) {
      const k = parsed.query.toLowerCase();
      if (!seenAlbum.has(k)) {
        seenAlbum.add(k);
        albumQueries.push(parsed.query);
      }
    } else if (parsed.type === 'queue_album' && parsed.query) {
      const k = parsed.query.toLowerCase();
      if (!seenQueueAlbum.has(k)) {
        seenQueueAlbum.add(k);
        queueAlbumQueries.push(parsed.query);
      }
    } else if (parsed.type === 'play_title_track' && parsed.query) {
      const k = parsed.query.toLowerCase();
      if (!seenTitleTrack.has(k)) {
        seenTitleTrack.add(k);
        titleTrackQueries.push(parsed.query);
      }
    } else if (parsed.type === 'search') {
      const k = parsed.query.toLowerCase();
      if (!seenSearch.has(k)) {
        seenSearch.add(k);
        searchQueries.push(parsed.query);
      }
    }
  }

  if (albumQueries.length > 0 && (!firstAction || firstAction.type === 'play_album')) {
    return {
      action: {
        type: 'play_album',
        query: albumQueries[0],
        alternatives: albumQueries,
      },
      matchedText: matchedText || `play album ${albumQueries[0]}`,
      primaryText,
    };
  }

  if (queueAlbumQueries.length > 0 && (!firstAction || firstAction.type === 'queue_album')) {
    return {
      action: {
        type: 'queue_album',
        query: queueAlbumQueries[0],
        alternatives: queueAlbumQueries,
      },
      matchedText: matchedText || `queue album ${queueAlbumQueries[0]}`,
      primaryText,
    };
  }

  if (titleTrackQueries.length > 0 && (!firstAction || firstAction.type === 'play_title_track')) {
    return {
      action: {
        type: 'play_title_track',
        query: titleTrackQueries[0],
        alternatives: titleTrackQueries,
      },
      matchedText: matchedText || `play title track ${titleTrackQueries[0]}`,
      primaryText,
    };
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
    // Unambiguous transport, mode, and snap commands — hold long enough so Web Speech finishes
    // resolving the full word (avoiding first-syllable mishears) and allows a natural repeat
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
    case 'snap_window':
    case 'ui_mode':
      return 1050;
    // Short prefix commands ("play", "shuffle", "loop", "back") — hold generously so
    // "play ... <song name>" or "loop ... 3 times" never fires bare "play" mid-breath
    case 'play_resume':
    case 'back':
    case 'forward':
    case 'set_shuffle':
    case 'set_loop':
      return 1650;
    // Open-ended song/album/genre/exclusion/search queries — wait for complete phrase or repeat
    case 'play_query':
    case 'play_album':
    case 'queue_album':
    case 'play_title_track':
    case 'set_genre':
    case 'exclude_queue':
    case 'search':
      return 2100;
  }
}

export interface UseVoiceCommandListenerOptions {
  language: UiLanguageCode;
  onCommand: (action: VoiceCommandAction, rawTranscript: string) => void;
  onBeforeStart?: () => void;
  onStatusNotice?: (msg: string, tone?: 'info' | 'warning' | 'error') => void;
}

export type VoiceMicEngineMode = 'browser' | 'cloud';
export type VoiceMicEnginePreference = 'auto' | 'browser' | 'cloud';
export type VoiceMicMethod =
  | 'browser_classic'
  | 'browser_single'
  | 'media_recorder'
  | 'direct_pcm';
export type VoiceMicSensitivity = 'standard' | 'far_field' | 'boost';

export interface VoiceMethodDescriptor {
  id: VoiceMicMethod;
  step: number;
  label: string;
  shortLabel: string;
  description: string;
  available: boolean;
}

export interface VoiceAudioInputDevice {
  deviceId: string;
  label: string;
}

export interface VoiceCommandListenerState {
  supported: boolean;
  hasBrowserSpeech: boolean;
  listening: boolean;
  engineMode: VoiceMicEngineMode;
  enginePreference: VoiceMicEnginePreference;
  setEnginePreference: (pref: VoiceMicEnginePreference) => void;
  activeMethod: VoiceMicMethod;
  availableMethods: VoiceMethodDescriptor[];
  selectMethod: (method: VoiceMicMethod) => void;
  tryNextMethod: () => VoiceMicMethod;
  interimTranscript: string;
  lastTranscript: string;
  lastMatchedLabel: string;
  lastMatchedAt: number;
  lastUnmatchedTranscript: string;
  lastUnmatchedAt: number;
  error: string | null;
  micLevel: number;
  sensitivity: VoiceMicSensitivity;
  setSensitivity: (level: VoiceMicSensitivity) => void;
  inputDevices: VoiceAudioInputDevice[];
  selectedDeviceId: string;
  setSelectedDeviceId: (deviceId: string) => void;
  duckAudioWhileListening: boolean;
  setDuckAudioWhileListening: (duck: boolean) => void;
  releaseOnBlur: boolean;
  setReleaseOnBlur: (release: boolean) => void;
  startListening: () => void;
  stopListening: () => void;
  toggleListening: () => void;
  runManualPhrase: (phrase: string) => boolean;
}

const VOICE_DUCK_STORAGE_KEY = 'cloudplay_voice_duck_v1';
const VOICE_SENSITIVITY_STORAGE_KEY = 'cloudplay_voice_sensitivity_v2';
const VOICE_DEVICE_STORAGE_KEY = 'cloudplay_voice_device_v1';
const VOICE_METHOD_STORAGE_KEY = 'cloudplay_voice_method_v3';
const VOICE_SHARE_MIC_STORAGE_KEY = 'cloudplay_voice_share_mic_blur_v1';

interface SensitivityProfile {
  startFloor: number;
  startCeiling: number;
  noiseRatio: number;
  sustainFloor: number;
  sustainRatio: number;
  maxDigitalBoost: number;
}

// Clean unity-gain profiles (no stacked preamp/compressor distortion — gentle linear peak leveling only)
const SENSITIVITY_PROFILES: Record<VoiceMicSensitivity, SensitivityProfile> = {
  // Default: clean natural mic audio with minimal digital gain so words stay crisp and un-distorted
  standard: {
    startFloor: 0.011,
    startCeiling: 0.055,
    noiseRatio: 1.85,
    sustainFloor: 0.007,
    sustainRatio: 1.35,
    maxDigitalBoost: 1.8,
  },
  // Moderate boost for quiet desk/webcam mics without soft-clipping distortion
  far_field: {
    startFloor: 0.0075,
    startCeiling: 0.045,
    noiseRatio: 1.65,
    sustainFloor: 0.005,
    sustainRatio: 1.25,
    maxDigitalBoost: 2.8,
  },
  // High boost for distant mics (still linear peak-limited to prevent word garbling)
  boost: {
    startFloor: 0.0055,
    startCeiling: 0.038,
    noiseRatio: 1.5,
    sustainFloor: 0.0038,
    sustainRatio: 1.2,
    maxDigitalBoost: 4.0,
  },
};

function isTauriRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.location.hostname === 'tauri.localhost' ||
    window.location.protocol === 'tauri:' ||
    '__TAURI_INTERNALS__' in window ||
    '__TAURI__' in window
  );
}

function isAuthGatedStudioDevUrl(url: string): boolean {
  return /^https:\/\/ais-dev-[a-z0-9-]+\.[a-z0-9.-]+\.run\.app(?:\/|$)/i.test(url.trim());
}

function getVoiceTranscribeEndpoints(): string[] {
  const configuredBase =
    typeof import.meta !== 'undefined' &&
    typeof (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL ===
      'string'
      ? (import.meta as { env?: Record<string, string | undefined> }).env!.VITE_API_BASE_URL!.replace(
          /\/+$/,
          ''
        )
      : '';

  const customUrl = (() => {
    if (typeof window === 'undefined') return '';
    try {
      return (window.localStorage.getItem('cloudplay_voice_api_url_v1') || '')
        .trim()
        .replace(/\/+$/, '');
    } catch {
      return '';
    }
  })();

  const endpoints: string[] = [];
  const pushUnique = (url: string) => {
    if (url && !endpoints.includes(url)) endpoints.push(url);
  };

  const toTranscribeUrl = (base: string) =>
    base.endsWith('/api/voice/transcribe') ? base : `${base}/api/voice/transcribe`;

  if (customUrl && /^https?:\/\//i.test(customUrl)) {
    pushUnique(toTranscribeUrl(customUrl));
  }
  if (configuredBase && /^https?:\/\//i.test(configuredBase)) {
    pushUnique(toTranscribeUrl(configuredBase));
  }

  if (isTauriRuntime()) {
    // Only add HOSTED_STUDIO_URL if it's a real public backend (AI Studio ais-dev-* URLs redirect cross-origin calls to /__cookie_check.html)
    if (HOSTED_STUDIO_URL && !isAuthGatedStudioDevUrl(HOSTED_STUDIO_URL)) {
      pushUnique(toTranscribeUrl(HOSTED_STUDIO_URL.replace(/\/+$/, '')));
    }
    // Also allow local CloudPlay Express dev server if running alongside the desktop app
    pushUnique('http://127.0.0.1:3000/api/voice/transcribe');
    return endpoints;
  }

  pushUnique('/api/voice/transcribe');
  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  if (
    HOSTED_STUDIO_URL &&
    !HOSTED_STUDIO_URL.startsWith(currentOrigin) &&
    !isAuthGatedStudioDevUrl(HOSTED_STUDIO_URL)
  ) {
    pushUnique(toTranscribeUrl(HOSTED_STUDIO_URL.replace(/\/+$/, '')));
  }
  return endpoints;
}

async function parseJsonResponseSafely(
  res: Response
): Promise<{ okJson: boolean; data: { transcript?: string; error?: string } | null }> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const text = await res.text();
  const trimmed = text.trim();
  if (!trimmed) {
    return { okJson: contentType.includes('application/json'), data: {} };
  }
  if (trimmed.startsWith('<') || (!contentType.includes('application/json') && !trimmed.startsWith('{'))) {
    return { okJson: false, data: null };
  }
  try {
    return { okJson: true, data: JSON.parse(trimmed) as { transcript?: string; error?: string } };
  } catch {
    return { okJson: false, data: null };
  }
}

function canUseCloudMicFallback(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  return (
    typeof navigator.mediaDevices?.getUserMedia === 'function' &&
    typeof AudioCtx === 'function'
  );
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read audio clip'));
    reader.readAsDataURL(blob);
  });
}

function encodePcm16MonoWav(samples: Float32Array, sampleRate: number): Blob {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);
  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };
  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // 16-bit
  writeAscii(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

/**
 * Concatenates captured PCM Float32 chunks, trims dead silence (preserving clean 160ms/180ms
 * speech padding), resamples to 16 kHz mono, and applies soft-knee loudness normalization so
 * quiet far-field camera mic speech reaches crisp, intelligible broadcast levels without clipping.
 */
function buildNormalizedWav16kBlob(
  chunks: Float32Array[],
  inputSampleRate: number,
  maxDigitalBoost: number
): { blob: Blob; durationSec: number; peakBefore: number } | null {
  let totalLen = 0;
  for (let i = 0; i < chunks.length; i += 1) {
    totalLen += chunks[i].length;
  }
  if (totalLen < Math.floor(inputSampleRate * 0.2)) {
    return null;
  }

  const merged = new Float32Array(totalLen);
  let writePos = 0;
  for (let i = 0; i < chunks.length; i += 1) {
    merged.set(chunks[i], writePos);
    writePos += chunks[i].length;
  }

  // Remove DC offset common on USB webcam microphones
  let sum = 0;
  for (let i = 0; i < merged.length; i += 1) {
    sum += merged[i];
  }
  const dcOffset = sum / merged.length;
  let globalPeak = 0;
  for (let i = 0; i < merged.length; i += 1) {
    const centered = merged[i] - dcOffset;
    merged[i] = centered;
    const abs = Math.abs(centered);
    if (abs > globalPeak) globalPeak = abs;
  }
  if (globalPeak < 0.002) {
    return null;
  }

  // Trim excess leading/trailing silence while preserving 160ms pre-pad & 180ms post-pad
  const frameSamples = Math.max(128, Math.floor(inputSampleRate * 0.02));
  const trimGate = Math.max(0.004, globalPeak * 0.09);
  let startSample = 0;
  let endSample = merged.length;

  for (let pos = 0; pos < merged.length; pos += frameSamples) {
    const stop = Math.min(merged.length, pos + frameSamples);
    let sq = 0;
    for (let j = pos; j < stop; j += 1) sq += merged[j] * merged[j];
    const rms = Math.sqrt(sq / (stop - pos));
    if (rms >= trimGate) {
      startSample = Math.max(0, pos - Math.floor(inputSampleRate * 0.16));
      break;
    }
  }
  for (let pos = merged.length; pos > startSample; pos -= frameSamples) {
    const begin = Math.max(startSample, pos - frameSamples);
    let sq = 0;
    for (let j = begin; j < pos; j += 1) sq += merged[j] * merged[j];
    const rms = Math.sqrt(sq / (pos - begin));
    if (rms >= trimGate) {
      endSample = Math.min(merged.length, pos + Math.floor(inputSampleRate * 0.18));
      break;
    }
  }

  const trimmed = merged.subarray(startSample, endSample);
  if (trimmed.length < Math.floor(inputSampleRate * 0.18)) {
    return null;
  }

  // Resample to 16 kHz mono with anti-aliased averaging / linear interpolation
  const targetRate = 16000;
  const ratio = inputSampleRate / targetRate;
  const targetLen = Math.max(1, Math.floor(trimmed.length / ratio));
  const resampled = new Float32Array(targetLen);
  if (ratio > 1.05) {
    for (let i = 0; i < targetLen; i += 1) {
      const srcStart = Math.floor(i * ratio);
      const srcEnd = Math.min(trimmed.length, Math.max(srcStart + 1, Math.floor((i + 1) * ratio)));
      let acc = 0;
      for (let j = srcStart; j < srcEnd; j += 1) acc += trimmed[j];
      resampled[i] = acc / (srcEnd - srcStart);
    }
  } else {
    for (let i = 0; i < targetLen; i += 1) {
      const idx = i * ratio;
      const i0 = Math.floor(idx);
      const i1 = Math.min(trimmed.length - 1, i0 + 1);
      const frac = idx - i0;
      resampled[i] = trimmed[i0] * (1 - frac) + trimmed[i1] * frac;
    }
  }

  // Gentle, distortion-free linear peak normalization (never overdrives or soft-clips speech)
  let peak = 0;
  for (let i = 0; i < resampled.length; i += 1) {
    const a = Math.abs(resampled[i]);
    if (a > peak) peak = a;
  }
  const targetGain = peak > 0.002 ? Math.max(1, Math.min(maxDigitalBoost, 0.78 / peak)) : 1;

  // Apply clean linear gain + 140ms silence lead-in/lead-out so opening/closing syllables stay intact
  const padSamples = Math.floor(targetRate * 0.14);
  const finalSamples = new Float32Array(padSamples + resampled.length + padSamples);
  const fadeLen = Math.min(120, Math.floor(resampled.length * 0.08));
  for (let i = 0; i < resampled.length; i += 1) {
    let env = 1;
    if (i < fadeLen) env = i / fadeLen;
    else if (i > resampled.length - fadeLen) env = (resampled.length - i) / fadeLen;
    const scaled = resampled[i] * targetGain * env;
    finalSamples[padSamples + i] = Math.max(-0.92, Math.min(0.92, scaled));
  }

  return {
    blob: encodePcm16MonoWav(finalSamples, targetRate),
    durationSec: finalSamples.length / targetRate,
    peakBefore: globalPeak,
  };
}

export function useVoiceCommandListener({
  language,
  onCommand,
  onBeforeStart,
  onStatusNotice,
}: UseVoiceCommandListenerOptions): VoiceCommandListenerState {
  const hasBrowserSpeech = Boolean(getSpeechRecognitionCtor());
  const hasMediaRecorder =
    typeof window !== 'undefined' &&
    typeof MediaRecorder !== 'undefined' &&
    canUseCloudMicFallback();
  const hasDirectPcm = canUseCloudMicFallback();
  const supported = Boolean(hasBrowserSpeech || hasMediaRecorder || hasDirectPcm);

  const availableMethods: VoiceMethodDescriptor[] = [
    {
      id: 'browser_classic',
      step: 1,
      label: 'Method 1 · Original Browser Mic',
      shortLabel: 'M1 · Classic',
      description: 'Original lightweight browser Web Speech API (continuous, no backend or Tauri required)',
      available: hasBrowserSpeech,
    },
    {
      id: 'browser_single',
      step: 2,
      label: 'Method 2 · Single-Phrase Mic',
      shortLabel: 'M2 · Single',
      description: 'Browser Web Speech one phrase at a time (best for shared mics & Safari/WebView)',
      available: hasBrowserSpeech,
    },
    {
      id: 'media_recorder',
      step: 3,
      label: 'Method 3 · Simple Clip Recorder',
      shortLabel: 'M3 · Clip',
      description: 'Plain browser MediaRecorder sent to the web transcription route (no DSP/Tauri)',
      available: hasMediaRecorder,
    },
    {
      id: 'direct_pcm',
      step: 4,
      label: isTauriRuntime() ? 'Method 4 · Desktop Direct WAV' : 'Method 4 · Direct WAV Mic',
      shortLabel: 'M4 · Direct',
      description: isTauriRuntime()
        ? 'Direct WAV capture with native desktop / offline fallback'
        : 'Direct WAV capture with voice-activity detection',
      available: hasDirectPcm,
    },
  ];

  const getDefaultMethod = (): VoiceMicMethod => {
    if (hasBrowserSpeech) return 'browser_classic';
    if (hasMediaRecorder) return 'media_recorder';
    return 'direct_pcm';
  };

  const [activeMethod, setActiveMethodState] = useState<VoiceMicMethod>(() => {
    try {
      const saved = window.localStorage.getItem(VOICE_METHOD_STORAGE_KEY);
      if (
        (saved === 'browser_classic' || saved === 'browser_single') &&
        hasBrowserSpeech
      ) {
        return saved;
      }
      if (saved === 'media_recorder' && hasMediaRecorder) return saved;
      if (saved === 'direct_pcm' && hasDirectPcm) return saved;
    } catch {
      // ignore
    }
    return getDefaultMethod();
  });

  const activeMethodRef = useRef<VoiceMicMethod>(activeMethod);
  activeMethodRef.current = activeMethod;

  const enginePreference: VoiceMicEnginePreference =
    activeMethod === 'browser_classic' || activeMethod === 'browser_single' ? 'browser' : 'cloud';

  const [listening, setListening] = useState(false);
  const [engineMode, setEngineMode] = useState<VoiceMicEngineMode>(() =>
    activeMethod === 'browser_classic' || activeMethod === 'browser_single' ? 'browser' : 'cloud'
  );
  const [interimTranscript, setInterimTranscript] = useState('');
  const [lastTranscript, setLastTranscript] = useState('');
  const [lastMatchedLabel, setLastMatchedLabel] = useState('');
  const [lastMatchedAt, setLastMatchedAt] = useState(0);
  const [lastUnmatchedTranscript, setLastUnmatchedTranscript] = useState('');
  const [lastUnmatchedAt, setLastUnmatchedAt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [micLevel, setMicLevel] = useState(0);
  const [inputDevices, setInputDevices] = useState<VoiceAudioInputDevice[]>([]);
  const [sensitivity, setSensitivityState] = useState<VoiceMicSensitivity>(() => {
    try {
      const saved = window.localStorage.getItem(VOICE_SENSITIVITY_STORAGE_KEY);
      if (saved === 'standard' || saved === 'far_field' || saved === 'boost') return saved;
      return 'standard';
    } catch {
      return 'standard';
    }
  });
  const [selectedDeviceId, setSelectedDeviceIdState] = useState<string>(() => {
    try {
      return window.localStorage.getItem(VOICE_DEVICE_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  // Default Duck Audio to ON so loud speakers don't drown out spoken song names
  const [duckAudioWhileListening, setDuckAudioWhileListeningState] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(VOICE_DUCK_STORAGE_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  // Optional Antigravity / shared-mic friendly mode: release mic while window is unfocused
  const [releaseOnBlur, setReleaseOnBlurState] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(VOICE_SHARE_MIC_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const sensitivityRef = useRef<VoiceMicSensitivity>(sensitivity);
  sensitivityRef.current = sensitivity;
  const selectedDeviceIdRef = useRef<string>(selectedDeviceId);
  selectedDeviceIdRef.current = selectedDeviceId;
  const releaseOnBlurRef = useRef<boolean>(releaseOnBlur);
  releaseOnBlurRef.current = releaseOnBlur;
  const pausedForBlurRef = useRef<boolean>(false);

  const setSensitivity = useCallback((level: VoiceMicSensitivity) => {
    sensitivityRef.current = level;
    setSensitivityState(level);
    try {
      window.localStorage.setItem(VOICE_SENSITIVITY_STORAGE_KEY, level);
    } catch {
      // ignore
    }
  }, []);

  const setSelectedDeviceId = useCallback((deviceId: string) => {
    selectedDeviceIdRef.current = deviceId;
    setSelectedDeviceIdState(deviceId);
    try {
      if (deviceId) window.localStorage.setItem(VOICE_DEVICE_STORAGE_KEY, deviceId);
      else window.localStorage.removeItem(VOICE_DEVICE_STORAGE_KEY);
    } catch {
      // ignore
    }
  }, []);

  const setDuckAudioWhileListening = useCallback((duck: boolean) => {
    setDuckAudioWhileListeningState(duck);
    try {
      window.localStorage.setItem(VOICE_DUCK_STORAGE_KEY, String(duck));
    } catch {
      // ignore
    }
  }, []);

  const setReleaseOnBlur = useCallback((release: boolean) => {
    releaseOnBlurRef.current = release;
    setReleaseOnBlurState(release);
    try {
      window.localStorage.setItem(VOICE_SHARE_MIC_STORAGE_KEY, String(release));
    } catch {
      // ignore
    }
  }, []);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const shouldListenRef = useRef(false);
  const preferCloudMicRef = useRef<boolean>(
    activeMethod === 'media_recorder' || activeMethod === 'direct_pcm'
  );
  const browserNetworkFailCountRef = useRef(0);
  const browserContentionCountRef = useRef(0);
  const restartTimerRef = useRef<number | null>(null);
  const interimTimerRef = useRef<number | null>(null);
  // Maps speech result index -> action type already fired on interim/final so a richer isFinal can supersede bare "play"
  const executedResultActionsRef = useRef<Map<number, { type: VoiceCommandAction['type']; isFinal: boolean; textLen: number }>>(new Map());
  const lastDispatchRef = useRef<{ key: string; at: number }>({ key: '', at: 0 });
  const languageRef = useRef(language);
  const onCommandRef = useRef(onCommand);
  const onBeforeStartRef = useRef(onBeforeStart);
  const onStatusNoticeRef = useRef(onStatusNotice);
  languageRef.current = language;
  onCommandRef.current = onCommand;
  onBeforeStartRef.current = onBeforeStart;
  onStatusNoticeRef.current = onStatusNotice;

  // Cloud / Offline Mic refs (clean shared-mode getUserMedia + unity-gain PCM capture)
  const cloudStreamRef = useRef<MediaStream | null>(null);
  const cloudAudioCtxRef = useRef<AudioContext | null>(null);
  const cloudProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const cloudVadTimerRef = useRef<number | null>(null);
  const cloudRecorderRef = useRef<MediaRecorder | null>(null);
  const cloudFetchAbortRef = useRef<AbortController | null>(null);
  const cloudTranscribingRef = useRef(false);
  const cloudSessionIdRef = useRef(0);

  const clearInterimTimer = useCallback(() => {
    if (interimTimerRef.current !== null) {
      window.clearTimeout(interimTimerRef.current);
      interimTimerRef.current = null;
    }
  }, []);

  const clearRestartTimer = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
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

  const stopCloudMicResources = useCallback(() => {
    cloudSessionIdRef.current += 1;
    if (cloudVadTimerRef.current !== null) {
      window.clearInterval(cloudVadTimerRef.current);
      cloudVadTimerRef.current = null;
    }
    if (cloudFetchAbortRef.current) {
      try {
        cloudFetchAbortRef.current.abort();
      } catch {
        // ignore
      }
      cloudFetchAbortRef.current = null;
    }
    cloudTranscribingRef.current = false;
    const proc = cloudProcessorRef.current;
    cloudProcessorRef.current = null;
    if (proc) {
      proc.onaudioprocess = null;
      try {
        proc.disconnect();
      } catch {
        // ignore
      }
    }
    const rec = cloudRecorderRef.current;
    cloudRecorderRef.current = null;
    if (rec) {
      rec.ondataavailable = null;
      rec.onstop = null;
      rec.onerror = null;
      try {
        if (rec.state !== 'inactive') rec.stop();
      } catch {
        // ignore
      }
    }
    const ctx = cloudAudioCtxRef.current;
    cloudAudioCtxRef.current = null;
    if (ctx) {
      void ctx.close().catch(() => {});
    }
    const stream = cloudStreamRef.current;
    cloudStreamRef.current = null;
    if (stream) {
      stream.getTracks().forEach((track) => {
        track.onended = null;
        track.onmute = null;
        track.onunmute = null;
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
    }
    setMicLevel(0);
  }, []);

  const stopBrowserRecognition = useCallback(() => {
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
  }, []);

  const stopListening = useCallback(() => {
    pausedForBlurRef.current = false;
    shouldListenRef.current = false;
    browserContentionCountRef.current = 0;
    clearRestartTimer();
    clearInterimTimer();
    executedResultActionsRef.current.clear();
    stopBrowserRecognition();
    stopCloudMicResources();
    setListening(false);
    setInterimTranscript('');
    setMicLevel(0);
  }, [clearInterimTimer, clearRestartTimer, stopBrowserRecognition, stopCloudMicResources]);

  const startCloudMicSession = useCallback(
    async (notifySwitch = false) => {
      stopBrowserRecognition();
      stopCloudMicResources();
      clearRestartTimer();
      clearInterimTimer();

      if (!canUseCloudMicFallback()) {
        const msg =
          'Microphone capture is unavailable in this browser. Use the voice command bar or allow microphone access.';
        setError(msg);
        onStatusNoticeRef.current?.(msg, 'warning');
        shouldListenRef.current = false;
        setListening(false);
        return;
      }

      const sessionId = ++cloudSessionIdRef.current;
      setEngineMode('cloud');
      setError(null);

      // Shared-mode clean audio constraints: disabling WebRTC AEC/AGC/NS avoids locking the
      // Windows Communications DSP pipeline (which conflicts with apps like Antigravity) and
      // prevents stacked gain/pumping distortion from garbling spoken words.
      const audioConstraints: MediaTrackConstraints = {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: { ideal: 1 },
      };
      const preferredDevice = selectedDeviceIdRef.current.trim();
      if (preferredDevice) {
        audioConstraints.deviceId = { ideal: preferredDevice };
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
      } catch (err) {
        // Retry with default microphone if the previously saved device was unplugged
        if (preferredDevice) {
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              audio: {
                echoCancellation: false,
                noiseSuppression: false,
                autoGainControl: false,
                channelCount: { ideal: 1 },
              },
            });
          } catch (retryErr) {
            err = retryErr;
            stream = null as unknown as MediaStream;
          }
        } else {
          stream = null as unknown as MediaStream;
        }
        if (!stream) {
          if (!shouldListenRef.current || cloudSessionIdRef.current !== sessionId) return;
          const name = err instanceof Error ? err.name : '';
          const msg =
            name === 'NotAllowedError' || name === 'PermissionDeniedError'
              ? 'Microphone access was blocked. Allow microphone permissions in your browser to use voice commands.'
              : name === 'NotFoundError' || name === 'DevicesNotFoundError'
                ? 'No microphone detected on this device.'
                : name === 'NotReadableError' || name === 'AbortError'
                  ? 'Microphone is busy in another app (e.g. Antigravity). Click Retry once the other mic is free.'
                  : 'Could not open your microphone. Check browser audio permissions and try again.';
          setError(msg);
          onStatusNoticeRef.current?.(msg, 'warning');
          shouldListenRef.current = false;
          setListening(false);
          return;
        }
      }

      if (!shouldListenRef.current || cloudSessionIdRef.current !== sessionId) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      // Monitor live track preemption/mute so we never falsely glow "Listening" on a dead/shared track
      const audioTrack = stream.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.onmute = () => {
          if (cloudSessionIdRef.current !== sessionId || !shouldListenRef.current) return;
          setInterimTranscript('Mic paused (shared with another app)…');
        };
        audioTrack.onunmute = () => {
          if (cloudSessionIdRef.current !== sessionId || !shouldListenRef.current) return;
          setInterimTranscript('');
        };
        audioTrack.onended = () => {
          if (cloudSessionIdRef.current !== sessionId || !shouldListenRef.current) return;
          const msg = 'Microphone was claimed by another app. Click Retry to resume listening.';
          setError(msg);
          onStatusNoticeRef.current?.(msg, 'warning');
          shouldListenRef.current = false;
          stopCloudMicResources();
          setListening(false);
          setInterimTranscript('');
        };
      }

      // Refresh available microphone device list now that permission is granted
      if (typeof navigator.mediaDevices?.enumerateDevices === 'function') {
        void navigator.mediaDevices
          .enumerateDevices()
          .then((devices) => {
            if (cloudSessionIdRef.current !== sessionId) return;
            const mics = devices
              .filter((d) => d.kind === 'audioinput')
              .map((d, idx) => ({
                deviceId: d.deviceId,
                label: d.label?.trim() || `Microphone ${idx + 1}`,
              }));
            setInputDevices(mics);
          })
          .catch(() => {});
      }

      cloudStreamRef.current = stream;
      setListening(true);
      setError(null);
      if (notifySwitch) {
        onStatusNoticeRef.current?.(
          'Switched to Clean Direct Mic — speak right away at normal volume.',
          'info'
        );
      }

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) {
        const msg = 'Web Audio is unavailable for microphone voice detection.';
        setError(msg);
        shouldListenRef.current = false;
        setListening(false);
        stopCloudMicResources();
        return;
      }

      const audioCtx = new AudioCtx();
      cloudAudioCtxRef.current = audioCtx;
      if (audioCtx.state === 'suspended') {
        void audioCtx.resume().catch(() => {});
      }

      // Pure unity-gain capture with only a gentle 85 Hz rumble filter (no preamp overdrive,
      // no harsh EQ peak, and no compressor pumping that garbles speech)
      const source = audioCtx.createMediaStreamSource(stream);
      const highpass = audioCtx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = 85;
      highpass.Q.value = 0.707;

      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.25;

      // Continuous clean PCM ring buffer with ~900ms pre-roll so opening words & repeats are never clipped
      const processor = audioCtx.createScriptProcessor(2048, 1, 1);
      cloudProcessorRef.current = processor;
      const muteSink = audioCtx.createGain();
      muteSink.gain.value = 0;

      source.connect(highpass);
      highpass.connect(analyser);
      highpass.connect(processor);
      processor.connect(muteSink);
      muteSink.connect(audioCtx.destination);

      const freqBuf = new Uint8Array(analyser.frequencyBinCount);
      const sampleRate = audioCtx.sampleRate || 48000;
      const binHz = sampleRate / analyser.fftSize;
      const voiceLowBin = Math.max(1, Math.floor(250 / binHz));
      const voiceHighBin = Math.min(freqBuf.length - 1, Math.ceil(3800 / binHz));

      const preRollMaxSamples = Math.floor(sampleRate * 0.9);
      const preRollQueue: Float32Array[] = [];
      let preRollSamples = 0;
      let capturedFrames: Float32Array[] = [];

      const MIN_TRANSCRIBE_COOLDOWN_MS = 350;
      const SILENCE_HOLD_MS = 1450; // Hold longer for a natural repeat or burst/gush of words
      const MAX_UTTERANCE_MS = 11_000;
      const INITIAL_OPEN_GRACE_MS = 2800; // Immediately capture from ms 0 when mic starts
      const IDLE_AUTO_STOP_MS = 180_000;

      let noiseFloor = 0.005;
      // Arm immediately on mic start so the user's very first rush/gush of words is NEVER missed!
      let speechActive = true;
      let initialOpenWindow = true;
      let initialHeardVoice = false;
      let sustainedVoiceFrames = 0;
      let speechStartedAt = Date.now();
      let lastVoiceAt = Date.now();
      let lastRequestAt = 0;
      let nextAllowedCaptureAt = 0;
      let consecutiveEmptyCount = 0;
      let lastMatchedOrSpokenAt = Date.now();
      let lastMeterUpdateAt = 0;
      setInterimTranscript('Ready — speak now…');

      const finalizeUtterance = (pcmChunks: Float32Array[]) => {
        if (!shouldListenRef.current || cloudSessionIdRef.current !== sessionId) return;
        if (pcmChunks.length === 0) {
          setInterimTranscript('');
          return;
        }

        const profile = SENSITIVITY_PROFILES[sensitivityRef.current];
        const normalized = buildNormalizedWav16kBlob(pcmChunks, sampleRate, profile.maxDigitalBoost);
        if (!normalized || normalized.durationSec < 0.35) {
          setInterimTranscript('');
          return;
        }

        const now = Date.now();
        if (now - lastRequestAt < MIN_TRANSCRIBE_COOLDOWN_MS) {
          setInterimTranscript('');
          return;
        }
        lastRequestAt = now;
        nextAllowedCaptureAt = now + MIN_TRANSCRIBE_COOLDOWN_MS;
        cloudTranscribingRef.current = true;
        setInterimTranscript('Recognizing…');

        void (async () => {
          const controller = new AbortController();
          cloudFetchAbortRef.current = controller;
          try {
            const inTauri = isTauriRuntime();
            const base64 = await blobToBase64(normalized.blob);
            if (!shouldListenRef.current || cloudSessionIdRef.current !== sessionId) return;

            const clipMimeType = 'audio/wav';
            const endpoints = getVoiceTranscribeEndpoints();
            const hostedEndpoint = endpoints.find((url) => /^https?:\/\//i.test(url));
            let finalData: { transcript?: string; error?: string } | null = null;
            let hitRateLimit = false;
            let lastErrMsg = '';
            let sawHtmlResponse = false;
            let sawNativeUnavailable = false;
            let nativeErrorMsg = '';

            // Option B: Native Tauri Rust command first (offline Whisper, direct Gemini, hosted API, or Windows Speech)
            if (inTauri) {
              try {
                const nativeTranscript = await transcribeNativeVoiceAudio({
                  audioBase64: base64,
                  mimeType: clipMimeType,
                  language: languageRef.current,
                  hostedUrl: hostedEndpoint,
                });
                if (nativeTranscript !== null) {
                  finalData = { transcript: nativeTranscript };
                } else {
                  sawNativeUnavailable = true;
                }
              } catch (nativeErr) {
                const nativeMsg =
                  nativeErr instanceof Error ? nativeErr.message : String(nativeErr);
                if (/RATE_LIMITED|429/i.test(nativeMsg)) {
                  hitRateLimit = true;
                } else {
                  nativeErrorMsg = nativeMsg;
                  lastErrMsg = nativeMsg;
                }
              }
            }

            if (!finalData && !hitRateLimit) {
              const payload = JSON.stringify({
                audioBase64: base64,
                mimeType: clipMimeType,
                language: languageRef.current,
              });

              for (const endpoint of endpoints) {
                if (!shouldListenRef.current || cloudSessionIdRef.current !== sessionId) return;
                try {
                  const res = await fetch(endpoint, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: endpoint.startsWith('/') ? 'same-origin' : 'omit',
                    body: payload,
                    signal: controller.signal,
                  });
                  if (res.status === 429) {
                    hitRateLimit = true;
                    break;
                  }
                  const parsedRes = await parseJsonResponseSafely(res);
                  if (!parsedRes.okJson || !parsedRes.data) {
                    sawHtmlResponse = true;
                    lastErrMsg = 'Voice transcription endpoint is unavailable on this host.';
                    continue;
                  }
                  if (!res.ok) {
                    lastErrMsg = parsedRes.data.error || `Transcription failed (${res.status})`;
                    if (res.status === 404) {
                      continue;
                    }
                    throw new Error(lastErrMsg);
                  }
                  finalData = parsedRes.data;
                  break;
                } catch (fetchErr) {
                  if (controller.signal.aborted) throw fetchErr;
                  if (!lastErrMsg) {
                    lastErrMsg =
                      fetchErr instanceof Error
                        ? fetchErr.message
                        : 'Voice transcription request failed.';
                  }
                }
              }
            }

            if (hitRateLimit) {
              const msg = 'Voice mic paused briefly to avoid too many requests. Click Mic to resume.';
              setError(msg);
              onStatusNoticeRef.current?.(msg, 'warning');
              shouldListenRef.current = false;
              stopCloudMicResources();
              setListening(false);
              setInterimTranscript('');
              return;
            }

            if (!finalData) {
              if (inTauri) {
                const msg = nativeErrorMsg
                  ? nativeErrorMsg
                  : sawNativeUnavailable
                    ? 'Desktop offline voice requires rebuilding the Windows app with the updated Tauri backend (or use the quick voice text bar).'
                    : 'Desktop voice transcription could not connect. Use the quick voice text bar or set a local Whisper/API backend.';
                setError(msg);
                onStatusNoticeRef.current?.(msg, 'warning');
                shouldListenRef.current = false;
                stopCloudMicResources();
                setListening(false);
                setInterimTranscript('');
                return;
              }
              if (sawHtmlResponse) {
                const msg =
                  'Voice backend is unavailable on this static page. Open the live app or use the quick voice text bar.';
                setError(msg);
                onStatusNoticeRef.current?.(msg, 'warning');
                shouldListenRef.current = false;
                stopCloudMicResources();
                setListening(false);
                setInterimTranscript('');
                return;
              }
              throw new Error(lastErrMsg || 'Could not transcribe voice command.');
            }

            if (!shouldListenRef.current || cloudSessionIdRef.current !== sessionId) return;
            const transcript = (finalData.transcript ?? '').trim();
            setError(null);
            setInterimTranscript('');
            if (transcript) {
              consecutiveEmptyCount = 0;
              lastMatchedOrSpokenAt = Date.now();
              const parsed = parseVoiceCommand(transcript);
              if (parsed) {
                dispatchParsed(parsed, transcript);
              } else {
                setLastTranscript(transcript);
                setLastUnmatchedTranscript(transcript);
                setLastUnmatchedAt(Date.now());
              }
            } else {
              // Mild, short cooldown so a follow-up repeat is never locked out for seconds
              consecutiveEmptyCount += 1;
              noiseFloor = Math.min(0.024, noiseFloor * 1.06 + 0.0008);
              const backoffMs = Math.min(
                900,
                MIN_TRANSCRIBE_COOLDOWN_MS + consecutiveEmptyCount * 180
              );
              nextAllowedCaptureAt = Date.now() + backoffMs;
            }
          } catch (err) {
            if (controller.signal.aborted) return;
            if (!shouldListenRef.current || cloudSessionIdRef.current !== sessionId) return;
            setInterimTranscript('');
            nextAllowedCaptureAt = Date.now() + 1800;
            const msg = err instanceof Error ? err.message : 'Could not transcribe voice command.';
            setError(msg);
          } finally {
            if (cloudFetchAbortRef.current === controller) {
              cloudFetchAbortRef.current = null;
            }
            cloudTranscribingRef.current = false;
          }
        })();
      };

      const startCaptureWithPreRoll = (now: number) => {
        capturedFrames = preRollQueue.slice();
        preRollQueue.length = 0;
        preRollSamples = 0;
        speechActive = true;
        initialOpenWindow = false;
        initialHeardVoice = true;
        sustainedVoiceFrames = 0;
        speechStartedAt = now;
        lastVoiceAt = now;
        setInterimTranscript('Hearing you…');
      };

      const stopCaptureAndTranscribe = () => {
        speechActive = false;
        initialOpenWindow = false;
        sustainedVoiceFrames = 0;
        const collected = capturedFrames;
        capturedFrames = [];
        finalizeUtterance(collected);
      };

      processor.onaudioprocess = (ev) => {
        if (!shouldListenRef.current || cloudSessionIdRef.current !== sessionId) return;
        const input = ev.inputBuffer.getChannelData(0);
        const copy = new Float32Array(input.length);
        copy.set(input);

        let sq = 0;
        for (let i = 0; i < copy.length; i += 1) {
          sq += copy[i] * copy[i];
        }
        const rms = Math.sqrt(sq / copy.length);

        const now = Date.now();
        if (now - lastMeterUpdateAt >= 85) {
          lastMeterUpdateAt = now;
          const visual = Math.min(1, Math.pow(rms / 0.12, 0.65));
          setMicLevel(visual < 0.03 ? 0 : visual);
        }

        if (!speechActive && !cloudTranscribingRef.current && now - lastMatchedOrSpokenAt >= IDLE_AUTO_STOP_MS) {
          shouldListenRef.current = false;
          stopCloudMicResources();
          setListening(false);
          setInterimTranscript('');
          onStatusNoticeRef.current?.('Voice mic turned off after 3 minutes of inactivity.', 'info');
          return;
        }

        // Measure speech-formant band (250 Hz – 3800 Hz)
        analyser.getByteFrequencyData(freqBuf);
        let voiceBinSum = 0;
        for (let b = voiceLowBin; b <= voiceHighBin; b += 1) {
          voiceBinSum += freqBuf[b];
        }
        const voiceBandAvg = voiceBinSum / Math.max(1, voiceHighBin - voiceLowBin + 1) / 255;

        const profile = SENSITIVITY_PROFILES[sensitivityRef.current];
        const startThreshold = Math.max(
          profile.startFloor,
          Math.min(profile.startCeiling, noiseFloor * profile.noiseRatio)
        );
        const sustainThreshold = Math.max(profile.sustainFloor, noiseFloor * profile.sustainRatio);
        const hasVocalPresence = voiceBandAvg >= 0.03 || rms >= startThreshold * 1.25;

        if (!speechActive) {
          // Always keep rolling ~900ms pre-roll buffer (even while transcribing) so repeats are never clipped
          preRollQueue.push(copy);
          preRollSamples += copy.length;
          while (preRollSamples > preRollMaxSamples && preRollQueue.length > 1) {
            const dropped = preRollQueue.shift();
            if (dropped) preRollSamples -= dropped.length;
          }

          // Gently track room noise floor
          const cappedRms = Math.min(rms, 0.025);
          noiseFloor = noiseFloor * 0.94 + cappedRms * 0.06;

          if (
            !cloudTranscribingRef.current &&
            now >= nextAllowedCaptureAt &&
            rms >= startThreshold &&
            hasVocalPresence
          ) {
            sustainedVoiceFrames += 1;
            // Single-frame confirmation (~42ms) + 900ms pre-roll = instant response with 0ms clipped
            if (sustainedVoiceFrames >= 1) {
              startCaptureWithPreRoll(now);
            }
          } else {
            sustainedVoiceFrames = 0;
          }
        } else {
          capturedFrames.push(copy);
          if (initialOpenWindow && !initialHeardVoice) {
            // Still in the immediate-open window waiting for the user's opening words
            if (rms >= startThreshold && hasVocalPresence) {
              initialHeardVoice = true;
              lastVoiceAt = now;
              setInterimTranscript('Hearing you…');
            } else {
              const cappedRms = Math.min(rms, 0.022);
              noiseFloor = noiseFloor * 0.92 + cappedRms * 0.08;
              if (now - speechStartedAt >= INITIAL_OPEN_GRACE_MS) {
                // User stayed quiet after opening mic — drop quietly into standby with full pre-roll
                preRollQueue.length = 0;
                preRollSamples = 0;
                for (let k = Math.max(0, capturedFrames.length - 20); k < capturedFrames.length; k += 1) {
                  preRollQueue.push(capturedFrames[k]);
                  preRollSamples += capturedFrames[k].length;
                }
                capturedFrames = [];
                speechActive = false;
                initialOpenWindow = false;
                setInterimTranscript('');
              }
            }
          } else {
            if (rms >= sustainThreshold || voiceBandAvg >= 0.04) {
              lastVoiceAt = now;
            }
            const elapsed = now - speechStartedAt;
            const silenceFor = now - lastVoiceAt;
            if ((elapsed >= 450 && silenceFor >= SILENCE_HOLD_MS) || elapsed >= MAX_UTTERANCE_MS) {
              stopCaptureAndTranscribe();
            }
          }
        }
      };
    },
    [clearInterimTimer, clearRestartTimer, dispatchParsed, stopBrowserRecognition, stopCloudMicResources]
  );

  // Method 3: Plain browser MediaRecorder -> /api/voice/transcribe (no ScriptProcessor, no DSP, no Tauri required)
  const startMediaRecorderSession = useCallback(async () => {
    stopBrowserRecognition();
    stopCloudMicResources();
    clearRestartTimer();
    clearInterimTimer();

    if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined' || !canUseCloudMicFallback()) {
      setError('Simple MediaRecorder is unavailable in this browser. Try another mic method.');
      shouldListenRef.current = false;
      setListening(false);
      return;
    }

    const sessionId = ++cloudSessionIdRef.current;
    setEngineMode('cloud');
    setError(null);

    const preferredDevice = selectedDeviceIdRef.current.trim();
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: preferredDevice ? { deviceId: { ideal: preferredDevice } } : true,
      });
    } catch (err) {
      if (!shouldListenRef.current || cloudSessionIdRef.current !== sessionId) return;
      const name = err instanceof Error ? err.name : '';
      const msg =
        name === 'NotAllowedError' || name === 'PermissionDeniedError'
          ? 'Microphone access was blocked. Allow microphone permission in your browser.'
          : name === 'NotFoundError' || name === 'DevicesNotFoundError'
            ? 'No microphone detected on this device.'
            : 'Could not open microphone. Try another mic method.';
      setError(msg);
      onStatusNoticeRef.current?.(msg, 'warning');
      shouldListenRef.current = false;
      setListening(false);
      return;
    }

    if (!shouldListenRef.current || cloudSessionIdRef.current !== sessionId) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }

    cloudStreamRef.current = stream;
    setListening(true);
    setError(null);

    const preferredMime =
      typeof MediaRecorder.isTypeSupported === 'function'
        ? [
            'audio/webm;codecs=opus',
            'audio/webm',
            'audio/mp4',
            'audio/ogg;codecs=opus',
          ].find((m) => MediaRecorder.isTypeSupported(m))
        : undefined;

    const recordOneClip = () => {
      if (!shouldListenRef.current || cloudSessionIdRef.current !== sessionId) return;
      const activeStream = cloudStreamRef.current;
      if (!activeStream) return;

      const chunks: Blob[] = [];
      let recorder: MediaRecorder;
      try {
        recorder = preferredMime
          ? new MediaRecorder(activeStream, { mimeType: preferredMime })
          : new MediaRecorder(activeStream);
      } catch {
        setError('Could not start browser clip recorder. Try another mic method.');
        shouldListenRef.current = false;
        setListening(false);
        stopCloudMicResources();
        return;
      }

      cloudRecorderRef.current = recorder;
      setInterimTranscript('Listening (speak your command)…');

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = () => {
        if (cloudRecorderRef.current === recorder) cloudRecorderRef.current = null;
        if (!shouldListenRef.current || cloudSessionIdRef.current !== sessionId) return;
        const mimeType = recorder.mimeType || preferredMime || 'audio/webm';
        const blob = new Blob(chunks, { type: mimeType });
        if (blob.size < 1200) {
          restartTimerRef.current = window.setTimeout(recordOneClip, 250);
          return;
        }

        setInterimTranscript('Recognizing clip…');
        void (async () => {
          const controller = new AbortController();
          cloudFetchAbortRef.current = controller;
          try {
            const base64 = await blobToBase64(blob);
            if (!shouldListenRef.current || cloudSessionIdRef.current !== sessionId) return;
            const endpoints = getVoiceTranscribeEndpoints();
            let transcript = '';
            let backendOk = false;

            for (const endpoint of endpoints) {
              try {
                const res = await fetch(endpoint, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  credentials: endpoint.startsWith('/') ? 'same-origin' : 'omit',
                  body: JSON.stringify({
                    audioBase64: base64,
                    mimeType,
                    language: languageRef.current,
                  }),
                  signal: controller.signal,
                });
                const parsed = await parseJsonResponseSafely(res);
                if (parsed.okJson && parsed.data && res.ok) {
                  backendOk = true;
                  transcript = String(parsed.data.transcript || '').trim();
                  break;
                }
              } catch {
                // try next endpoint
              }
            }

            if (!shouldListenRef.current || cloudSessionIdRef.current !== sessionId) return;
            if (!backendOk) {
              setError('Voice transcription server is unavailable here. Try Method 1 or Method 2.');
              setInterimTranscript('');
              shouldListenRef.current = false;
              setListening(false);
              stopCloudMicResources();
              return;
            }

            setInterimTranscript('');
            if (transcript) {
              const action = parseVoiceCommand(transcript);
              if (action) {
                dispatchParsed(action, transcript);
              } else {
                setLastTranscript(transcript);
                setLastUnmatchedTranscript(transcript);
                setLastUnmatchedAt(Date.now());
              }
            }
            if (shouldListenRef.current && cloudSessionIdRef.current === sessionId) {
              restartTimerRef.current = window.setTimeout(recordOneClip, 220);
            }
          } catch {
            if (!shouldListenRef.current || cloudSessionIdRef.current !== sessionId) return;
            setInterimTranscript('');
            restartTimerRef.current = window.setTimeout(recordOneClip, 500);
          } finally {
            if (cloudFetchAbortRef.current === controller) cloudFetchAbortRef.current = null;
          }
        })();
      };

      try {
        recorder.start();
      } catch {
        setError('Could not record audio clip. Try another mic method.');
        shouldListenRef.current = false;
        setListening(false);
        stopCloudMicResources();
        return;
      }

      // Clean 3.5-second utterance window
      restartTimerRef.current = window.setTimeout(() => {
        if (recorder.state !== 'inactive') {
          try {
            recorder.stop();
          } catch {
            // ignore
          }
        }
      }, 3500);
    };

    recordOneClip();
  }, [clearInterimTimer, clearRestartTimer, dispatchParsed, stopBrowserRecognition, stopCloudMicResources]);

  const startSession = useCallback(() => {
    const method = activeMethodRef.current;

    if (method === 'media_recorder') {
      preferCloudMicRef.current = true;
      void startMediaRecorderSession();
      return;
    }

    if (method === 'direct_pcm') {
      preferCloudMicRef.current = true;
      void startCloudMicSession(false);
      return;
    }

    // Method 1 (browser_classic) & Method 2 (browser_single):
    // Pure, original Browser Web Speech API — zero Tauri gating, zero DSP/AudioContext, zero backend dependency
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      const msg =
        'This browser does not expose Web SpeechRecognition. Click "Try Next Method" to use the Clip Recorder.';
      setError(msg);
      onStatusNoticeRef.current?.(msg, 'warning');
      setListening(false);
      shouldListenRef.current = false;
      return;
    }

    preferCloudMicRef.current = false;
    clearRestartTimer();
    clearInterimTimer();
    executedResultActionsRef.current.clear();
    stopCloudMicResources();
    stopBrowserRecognition();
    setEngineMode('browser');

    const singlePhraseMode = method === 'browser_single';
    const rec = new Ctor();
    rec.continuous = !singlePhraseMode;
    rec.interimResults = true;
    rec.maxAlternatives = 5;
    rec.lang = uiLanguageToSpeechLocale(language);

    rec.onstart = () => {
      browserNetworkFailCountRef.current = 0;
      browserContentionCountRef.current = 0;
      setError(null);
      setListening(true);
    };

    rec.onresult = (ev) => {
      browserNetworkFailCountRef.current = 0;
      browserContentionCountRef.current = 0;
      let interimDisplay = '';
      let latestInterimIdx = -1;
      let latestInterimRes: SpeechRecognitionResultLike | null = null;

      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        if (!res || res.length === 0) continue;

        if (res.isFinal) {
          clearInterimTimer();
          setInterimTranscript('');
          const { action, matchedText, primaryText } = parseResultAlternatives(res);
          if (action) {
            executedResultActionsRef.current.set(i, {
              type: action.type,
              isFinal: true,
              textLen: matchedText.length,
            });
            dispatchParsed(action, matchedText);
          } else if (primaryText) {
            setLastTranscript(primaryText);
            setLastUnmatchedTranscript(primaryText);
            setLastUnmatchedAt(Date.now());
          }
        } else {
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

      // Lightweight fallback only if the browser stalls on an interim result without firing isFinal
      if (!singlePhraseMode && latestInterimRes && latestInterimIdx >= 0) {
        const prevExec = executedResultActionsRef.current.get(latestInterimIdx);
        const parsedInterim = parseResultAlternatives(latestInterimRes);
        clearInterimTimer();
        if (parsedInterim.action && (!prevExec || parsedInterim.matchedText.length > prevExec.textLen + 2)) {
          const idxToCommit = latestInterimIdx;
          const actionToCommit = parsedInterim.action;
          const textToCommit = parsedInterim.matchedText;
          const delayMs = getInterimStabilizeMs(actionToCommit);
          interimTimerRef.current = window.setTimeout(() => {
            interimTimerRef.current = null;
            if (!shouldListenRef.current) return;
            const currentExec = executedResultActionsRef.current.get(idxToCommit);
            if (currentExec?.isFinal) return;
            executedResultActionsRef.current.set(idxToCommit, {
              type: actionToCommit.type,
              isFinal: false,
              textLen: textToCommit.length,
            });
            setInterimTranscript('');
            dispatchParsed(actionToCommit, textToCommit);
          }, delayMs);
        }
      }
    };

    rec.onerror = (ev) => {
      const code = ev.error;
      if (code === 'no-speech' || code === 'aborted') {
        // Original simple behavior: ignore idle pauses/aborts and let onend restart cleanly
        return;
      }
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        const msg = 'Microphone access was blocked. Allow mic permission in your browser, or click Try Next Method.';
        setError(msg);
        onStatusNoticeRef.current?.(msg, 'warning');
        shouldListenRef.current = false;
        setListening(false);
        return;
      }
      if (code === 'audio-capture') {
        const msg = 'Could not capture audio from your microphone. Check your mic or click Try Next Method.';
        setError(msg);
        onStatusNoticeRef.current?.(msg, 'warning');
        shouldListenRef.current = false;
        setListening(false);
        return;
      }
      if (code === 'network') {
        const msg = 'Browser speech service could not connect. Click Try Next Method to test another mic method.';
        setError(msg);
        onStatusNoticeRef.current?.(msg, 'warning');
        shouldListenRef.current = false;
        setListening(false);
        return;
      }
      setError(`Browser mic error (${code}). Click Try Next Method.`);
    };

    rec.onend = () => {
      if (recognitionRef.current === rec) {
        recognitionRef.current = null;
      }
      clearInterimTimer();
      setInterimTranscript('');
      if (shouldListenRef.current && !preferCloudMicRef.current) {
        restartTimerRef.current = window.setTimeout(() => {
          if (shouldListenRef.current && !preferCloudMicRef.current) {
            startSession();
          }
        }, 220);
      } else if (!shouldListenRef.current) {
        setListening(false);
      }
    };

    recognitionRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      const msg = 'Could not start Browser Speech API. Click Try Next Method to try the next option.';
      setError(msg);
      shouldListenRef.current = false;
      setListening(false);
    }
  }, [
    clearInterimTimer,
    clearRestartTimer,
    dispatchParsed,
    language,
    startCloudMicSession,
    startMediaRecorderSession,
    stopBrowserRecognition,
    stopCloudMicResources,
  ]);

  const selectMethod = useCallback(
    (method: VoiceMicMethod) => {
      activeMethodRef.current = method;
      setActiveMethodState(method);
      const isCloud = method === 'media_recorder' || method === 'direct_pcm';
      preferCloudMicRef.current = isCloud;
      setEngineMode(isCloud ? 'cloud' : 'browser');
      try {
        window.localStorage.setItem(VOICE_METHOD_STORAGE_KEY, method);
      } catch {
        // ignore
      }
      setError(null);
      if (shouldListenRef.current) {
        startSession();
      }
    },
    [startSession]
  );

  const tryNextMethod = useCallback((): VoiceMicMethod => {
    const order: VoiceMicMethod[] = [
      'browser_classic',
      'browser_single',
      'media_recorder',
      'direct_pcm',
    ];
    const usable = order.filter((id) => {
      if (id === 'browser_classic' || id === 'browser_single') return Boolean(getSpeechRecognitionCtor());
      if (id === 'media_recorder') {
        return typeof window !== 'undefined' && typeof MediaRecorder !== 'undefined' && canUseCloudMicFallback();
      }
      return canUseCloudMicFallback();
    });
    const curIdx = usable.indexOf(activeMethodRef.current);
    const next = usable.length > 0 ? usable[(curIdx + 1) % usable.length] : 'browser_classic';
    activeMethodRef.current = next;
    setActiveMethodState(next);
    const isCloud = next === 'media_recorder' || next === 'direct_pcm';
    preferCloudMicRef.current = isCloud;
    setEngineMode(isCloud ? 'cloud' : 'browser');
    try {
      window.localStorage.setItem(VOICE_METHOD_STORAGE_KEY, next);
    } catch {
      // ignore
    }
    onBeforeStartRef.current?.();
    setError(null);
    shouldListenRef.current = true;
    startSession();
    return next;
  }, [startSession]);

  const setEnginePreference = useCallback(
    (pref: VoiceMicEnginePreference) => {
      if (pref === 'cloud') {
        selectMethod('media_recorder');
      } else {
        selectMethod('browser_classic');
      }
    },
    [selectMethod]
  );

  const startListening = useCallback(() => {
    onBeforeStartRef.current?.();
    pausedForBlurRef.current = false;
    browserContentionCountRef.current = 0;
    const isCloud =
      activeMethodRef.current === 'media_recorder' || activeMethodRef.current === 'direct_pcm';
    preferCloudMicRef.current = isCloud;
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

  // Share Mic Friendly mode: release OS microphone immediately when switching to another app (e.g. Antigravity)
  // and cleanly resume when CloudPlay regains focus
  useEffect(() => {
    if (!releaseOnBlur) {
      pausedForBlurRef.current = false;
      return;
    }
    const handleBlurOrHide = () => {
      if (!releaseOnBlurRef.current || !shouldListenRef.current) return;
      pausedForBlurRef.current = true;
      clearRestartTimer();
      clearInterimTimer();
      stopBrowserRecognition();
      stopCloudMicResources();
      setListening(false);
      setInterimTranscript('');
    };
    const handleFocusOrShow = () => {
      if (!releaseOnBlurRef.current || !pausedForBlurRef.current) return;
      if (document.visibilityState === 'hidden') return;
      pausedForBlurRef.current = false;
      if (shouldListenRef.current) {
        startSession();
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') handleBlurOrHide();
      else handleFocusOrShow();
    };
    window.addEventListener('blur', handleBlurOrHide);
    window.addEventListener('focus', handleFocusOrShow);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('blur', handleBlurOrHide);
      window.removeEventListener('focus', handleFocusOrShow);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [
    releaseOnBlur,
    clearInterimTimer,
    clearRestartTimer,
    stopBrowserRecognition,
    stopCloudMicResources,
    startSession,
  ]);

  // Update browser recognition locale cleanly if UI language changes while listening
  useEffect(() => {
    if (!shouldListenRef.current || preferCloudMicRef.current) return;
    startSession();
  }, [language, startSession]);

  // If the user switches input microphone while listening in Method 3 or 4, reconnect cleanly
  useEffect(() => {
    if (!shouldListenRef.current) return;
    if (activeMethodRef.current === 'media_recorder') {
      void startMediaRecorderSession();
    } else if (activeMethodRef.current === 'direct_pcm') {
      void startCloudMicSession(false);
    }
  }, [selectedDeviceId, startCloudMicSession, startMediaRecorderSession]);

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
    hasBrowserSpeech,
    listening,
    engineMode,
    enginePreference,
    setEnginePreference,
    activeMethod,
    availableMethods,
    selectMethod,
    tryNextMethod,
    interimTranscript,
    lastTranscript,
    lastMatchedLabel,
    lastMatchedAt,
    lastUnmatchedTranscript,
    lastUnmatchedAt,
    error,
    micLevel,
    sensitivity,
    setSensitivity,
    inputDevices,
    selectedDeviceId,
    setSelectedDeviceId,
    duckAudioWhileListening,
    setDuckAudioWhileListening,
    releaseOnBlur,
    setReleaseOnBlur,
    startListening,
    stopListening,
    toggleListening,
    runManualPhrase,
  };
}
