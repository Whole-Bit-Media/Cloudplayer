import { useCallback, useEffect, useRef, useState } from 'react';
import type { UiLanguageCode } from '../i18n/translations';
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
    // Unambiguous transport, mode, and snap commands — execute snappily once spoken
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
      return 340;
    // Short toggles/modifiers — brief pause so "shuffle off", "loop 3 times", "play album <name>" can finish
    case 'play_resume':
    case 'back':
    case 'forward':
    case 'set_shuffle':
    case 'set_loop':
      return 680;
    // Open-ended song/album/genre/exclusion/search queries — wait longer for user to finish speaking
    case 'play_query':
    case 'play_album':
    case 'queue_album':
    case 'play_title_track':
    case 'set_genre':
    case 'exclude_queue':
    case 'search':
      return 1350;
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
