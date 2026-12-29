import type { CaptionEventPayload, LanguageCode } from "./contracts.js";

export interface CaptionEntry {
  id: string;
  key: string; // `${source}:${lang}`
  source: "input" | "translated";
  lang: LanguageCode;
  turnId: number;
  sentenceIndex: number;
  text: string;
  isFinal: boolean;
}

export interface CaptionChannelState {
  key: string;
  source: "input" | "translated";
  lang: LanguageCode;
  activeTurnId: number;
  lastSeq: number;
  /** Full accumulated text of the currently active turn (for incremental mode). */
  turnBuffer: string;
  /** Chronological sentence entries for this channel (completed + active). */
  entries: CaptionEntry[];
}

export interface CaptionStore {
  channels: Record<string, CaptionChannelState>;
  maxEntriesPerChannel: number;
}

export function createCaptionStore(maxEntriesPerChannel = 40): CaptionStore {
  return { channels: {}, maxEntriesPerChannel };
}

export function captionChannelKey(source: "input" | "translated", lang: LanguageCode): string {
  return `${source}:${lang}`;
}

/**
 * Splits a turn buffer on sentence-ending punctuation followed by whitespace
 * (`.` / `।` / `?` / `!`), keeping decimals like `3.5` intact and preserving
 * all legitimate repetitions spoken by the teacher.
 */
export function splitCaptionSentences(raw: string): string[] {
  const normalized = raw.replace(/\r\n/g, " ").replace(/\n+/g, " ").trimStart();
  if (!normalized) return [];

  const result: string[] = [];
  const boundaryRe = /([.।?!]+)\s+/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = boundaryRe.exec(normalized)) !== null) {
    const endPos = match.index + match[1].length;
    const sentence = normalized.slice(lastIndex, endPos).trim();
    if (sentence) result.push(sentence);
    lastIndex = match.index + match[0].length;
  }

  const tail = normalized.slice(lastIndex).trim();
  if (tail) result.push(tail);
  return result;
}

/**
 * Immutable reducer for both `cumulative` and `incremental` live caption events.
 * - Independent state per `(source, lang)` channel — alternating events never collide.
 * - Updates the active sentence progressively in-place instead of appending duplicates.
 * - Preserves completed sentences in chronological order and NEVER deduplicates
 *   legitimate spoken repetitions.
 * - Guards against stale out-of-order updates via `seq` per channel.
 */
export function applyCaptionEvent(
  store: CaptionStore,
  event: Pick<
    CaptionEventPayload,
    "source" | "lang" | "text" | "isFinal" | "seq" | "mode" | "turnId"
  >
): CaptionStore {
  if (!event.text || !event.text.trim()) {
    // Still honor turn finalization if text is blank
    if (!event.isFinal) return store;
  }

  const key = captionChannelKey(event.source, event.lang);
  const existingChannel = store.channels[key];

  // Ignore out-of-order stale events for the same channel
  if (
    existingChannel &&
    typeof event.seq === "number" &&
    Number.isFinite(event.seq) &&
    event.seq > 0 &&
    event.seq <= existingChannel.lastSeq
  ) {
    return store;
  }

  const mode = event.mode ?? "cumulative";
  const prevTurnId = existingChannel?.activeTurnId ?? 0;
  const incomingTurnId =
    typeof event.turnId === "number" && Number.isFinite(event.turnId) && event.turnId > 0
      ? event.turnId
      : prevTurnId > 0
        ? prevTurnId
        : 1;

  // Determine whether this event continues the active turn or opens a fresh turn
  const prevTurnEntries =
    existingChannel?.entries.filter((e) => e.turnId === incomingTurnId) ?? [];
  const prevTurnClosed =
    prevTurnEntries.length > 0 && prevTurnEntries[prevTurnEntries.length - 1].isFinal;
  const isNewTurn =
    !existingChannel || incomingTurnId !== prevTurnId || (prevTurnClosed && mode === "incremental");

  const nextTurnId =
    existingChannel && prevTurnClosed && mode === "incremental" && incomingTurnId === prevTurnId
      ? prevTurnId + 1
      : incomingTurnId;

  let nextTurnBuffer: string;
  if (mode === "incremental") {
    const base = isNewTurn ? "" : existingChannel?.turnBuffer ?? "";
    nextTurnBuffer = base + event.text;
  } else {
    // Cumulative mode replaces the active turn's buffer outright
    const trimmedIncoming = event.text ?? "";
    if (!isNewTurn && !trimmedIncoming.trim() && event.isFinal) {
      nextTurnBuffer = existingChannel?.turnBuffer ?? "";
    } else {
      nextTurnBuffer = trimmedIncoming;
    }
  }

  const sentences = splitCaptionSentences(nextTurnBuffer);
  if (sentences.length === 0 && !event.isFinal) {
    return store;
  }

  // Keep all entries from earlier turns intact (chronological history), replace ONLY this turn's entries
  const retainedEntries = (existingChannel?.entries ?? []).filter((e) => e.turnId !== nextTurnId);
  const updatedTurnEntries: CaptionEntry[] = sentences.map((sentence, idx) => {
    const isLast = idx === sentences.length - 1;
    // Earlier sentences followed by whitespace are already complete; trailing sentence finalizes on turnComplete
    return {
      id: `${key}:${nextTurnId}:${idx}`,
      key,
      source: event.source,
      lang: event.lang,
      turnId: nextTurnId,
      sentenceIndex: idx,
      text: sentence,
      isFinal: !isLast || Boolean(event.isFinal),
    };
  });

  const merged = [...retainedEntries, ...updatedTurnEntries];
  const capped =
    merged.length > store.maxEntriesPerChannel
      ? merged.slice(merged.length - store.maxEntriesPerChannel)
      : merged;

  const nextChannel: CaptionChannelState = {
    key,
    source: event.source,
    lang: event.lang,
    activeTurnId: nextTurnId,
    lastSeq:
      typeof event.seq === "number" && Number.isFinite(event.seq) && event.seq > 0
        ? event.seq
        : (existingChannel?.lastSeq ?? 0),
    turnBuffer: nextTurnBuffer,
    entries: capped,
  };

  return {
    ...store,
    channels: {
      ...store.channels,
      [key]: nextChannel,
    },
  };
}

export function clearCaptionChannel(
  store: CaptionStore,
  source: "input" | "translated",
  lang?: LanguageCode
): CaptionStore {
  const nextChannels: Record<string, CaptionChannelState> = {};
  for (const [k, ch] of Object.entries(store.channels)) {
    if (ch.source === source && (!lang || ch.lang === lang)) continue;
    nextChannels[k] = ch;
  }
  return { ...store, channels: nextChannels };
}

export function clearAllCaptions(store: CaptionStore): CaptionStore {
  return createCaptionStore(store.maxEntriesPerChannel);
}

export function getChannelEntries(
  store: CaptionStore,
  source: "input" | "translated",
  lang: LanguageCode
): CaptionEntry[] {
  return store.channels[captionChannelKey(source, lang)]?.entries ?? [];
}

/** Returns joined chronological text for compact single-box views (e.g. Teacher Studio / Learner View). */
export function getChannelText(
  store: CaptionStore,
  source: "input" | "translated",
  lang: LanguageCode
): string {
  return getChannelEntries(store, source, lang)
    .map((e) => e.text)
    .join(" ");
}
