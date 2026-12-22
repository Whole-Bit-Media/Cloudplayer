import { useEffect, useMemo, useRef, useState } from 'react';
import type { UiLanguageCode } from './translations';

export interface TranslatableMessageItem {
  id: string;
  text: string;
  authorUid?: string;
}

export interface TranslatedEntry {
  translatedText: string;
  changed: boolean;
}

// Shared in-memory cache across components: `${targetLang}::${sourceText}` -> TranslatedEntry
const translationCache = new Map<string, TranslatedEntry>();
const inFlightKeys = new Map<string, Promise<TranslatedEntry | null>>();

function cacheKey(targetLang: UiLanguageCode, text: string): string {
  return `${targetLang}::${text.trim()}`;
}

export async function translateMessagesBatch(
  items: Array<{ id: string; text: string }>,
  targetLang: UiLanguageCode
): Promise<Record<string, TranslatedEntry>> {
  const result: Record<string, TranslatedEntry> = {};
  const toFetch: Array<{ id: string; text: string; key: string }> = [];
  const pendingPromises: Array<{ id: string; promise: Promise<TranslatedEntry | null> }> = [];

  for (const item of items) {
    const cleaned = item.text.trim();
    if (!cleaned) continue;
    const key = cacheKey(targetLang, cleaned);
    const cached = translationCache.get(key);
    if (cached) {
      result[item.id] = cached;
      continue;
    }
    const existingFlight = inFlightKeys.get(key);
    if (existingFlight) {
      pendingPromises.push({ id: item.id, promise: existingFlight });
      continue;
    }
    toFetch.push({ id: item.id, text: cleaned, key });
  }

  if (toFetch.length > 0) {
    // Deduplicate identical texts inside the same batch
    const uniqueByKey = new Map<string, { id: string; text: string }>();
    for (const entry of toFetch) {
      if (!uniqueByKey.has(entry.key)) {
        uniqueByKey.set(entry.key, { id: entry.id, text: entry.text });
      }
    }
    const payloadMessages = Array.from(uniqueByKey.values()).slice(0, 25);

    const batchPromise = fetch('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetLang,
        messages: payloadMessages,
      }),
    })
      .then(async (res) => {
        if (!res.ok) return new Map<string, TranslatedEntry>();
        const data = (await res.json()) as {
          translations?: Array<{ id?: string; translatedText?: string; changed?: boolean }>;
        };
        const map = new Map<string, TranslatedEntry>();
        const byId = new Map(payloadMessages.map((m) => [m.id, m.text]));
        for (const tr of data.translations ?? []) {
          if (!tr?.id || typeof tr.translatedText !== 'string') continue;
          const orig = byId.get(tr.id);
          if (!orig) continue;
          const translatedText = tr.translatedText.trim() || orig;
          const changed =
            typeof tr.changed === 'boolean'
              ? tr.changed
              : translatedText.toLowerCase() !== orig.toLowerCase();
          const entry: TranslatedEntry = { translatedText, changed };
          const k = cacheKey(targetLang, orig);
          translationCache.set(k, entry);
          map.set(k, entry);
        }
        return map;
      })
      .catch(() => new Map<string, TranslatedEntry>());

    for (const [k] of uniqueByKey.entries()) {
      const itemPromise = batchPromise.then((map) => map.get(k) ?? null);
      inFlightKeys.set(k, itemPromise);
      void itemPromise.finally(() => {
        if (inFlightKeys.get(k) === itemPromise) {
          inFlightKeys.delete(k);
        }
      });
    }

    const resolvedMap = await batchPromise;
    for (const entry of toFetch) {
      const hit = resolvedMap.get(entry.key);
      if (hit) {
        result[entry.id] = hit;
      }
    }
  }

  if (pendingPromises.length > 0) {
    const settled = await Promise.all(
      pendingPromises.map(async (p) => ({ id: p.id, entry: await p.promise }))
    );
    for (const s of settled) {
      if (s.entry) result[s.id] = s.entry;
    }
  }

  return result;
}

/**
 * React hook that automatically translates other users' messages (authorUid !== myUid)
 * into `targetLang` whenever `enabled` (the Translate radio toggle) is ON.
 */
export function useTranslatedOtherMessages(
  messages: TranslatableMessageItem[],
  options: {
    enabled: boolean;
    targetLang: UiLanguageCode;
    myUid?: string | null;
  }
): {
  translatedById: Record<string, TranslatedEntry>;
  translating: boolean;
} {
  const { enabled, targetLang, myUid } = options;
  const [translatedById, setTranslatedById] = useState<Record<string, TranslatedEntry>>({});
  const [translating, setTranslating] = useState(false);
  const reqIdRef = useRef(0);

  const otherMessages = useMemo(() => {
    if (!enabled) return [];
    return messages.filter((m) => {
      if (!m.text || !m.text.trim()) return false;
      if (myUid && m.authorUid && m.authorUid === myUid) return false;
      return true;
    });
  }, [enabled, messages, myUid]);

  const signature = useMemo(
    () =>
      enabled
        ? `${targetLang}::${otherMessages.map((m) => `${m.id}=${m.text}`).join('|')}`
        : 'off',
    [enabled, targetLang, otherMessages]
  );

  useEffect(() => {
    if (!enabled || otherMessages.length === 0) {
      setTranslatedById({});
      setTranslating(false);
      return;
    }

    // Hydrate any cached entries synchronously first
    const immediate: Record<string, TranslatedEntry> = {};
    let needsNetwork = false;
    for (const m of otherMessages) {
      const hit = translationCache.get(cacheKey(targetLang, m.text));
      if (hit) {
        immediate[m.id] = hit;
      } else {
        needsNetwork = true;
      }
    }
    setTranslatedById(immediate);
    if (!needsNetwork) {
      setTranslating(false);
      return;
    }

    const reqId = ++reqIdRef.current;
    setTranslating(true);
    const timer = window.setTimeout(() => {
      void translateMessagesBatch(otherMessages, targetLang)
        .then((res) => {
          if (reqIdRef.current !== reqId) return;
          setTranslatedById((prev) => ({ ...prev, ...res }));
        })
        .finally(() => {
          if (reqIdRef.current === reqId) {
            setTranslating(false);
          }
        });
    }, 120);

    return () => {
      window.clearTimeout(timer);
    };
  }, [signature, enabled, targetLang, otherMessages]);

  return { translatedById, translating };
}
