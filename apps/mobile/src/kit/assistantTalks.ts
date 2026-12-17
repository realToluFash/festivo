import { AssistantCutOff } from '@soirely/api-client';
import {
  type AssistantTurn,
  type Conversation,
  type Notice,
  type Refusal,
  type TurnEnd,
  messagesOf,
  noticeAfterTyping,
  readConversation,
  refusalOf,
  turnOf,
} from '@soirely/domain';

import type { RunConversation, RunTurn } from './runningOrderDraft.ts';

export interface Asking {
  question: string;
  written: string;
  names: Readonly<Record<string, string>>;
  startedAt: number;
}

export interface Talk {
  conversation: RunConversation;
  asking: Asking | null;
  typed: string;
  notice: Notice | null;
  /** The notice answers a cut-off turn's Try again, so it offers none of its own (sc-165763). */
  again: boolean;
  /** Try again waits out a 429's Retry-After; the store lifts it when that time has passed. */
  held: boolean;
}

export type TalkEnd =
  | { kind: 'answered'; turn: RunTurn }
  | { kind: 'stopped' }
  | { kind: 'cutOff' }
  | { kind: 'refused'; refusal: Refusal };

interface Answer {
  text: string;
  lookedAt: readonly string[];
  references: Readonly<Record<string, { name: string }>>;
}

/** One request for a turn: `onText` for each fragment, aborting `signal` closes the stream. */
export type Streamer<A extends Answer = Answer> = (
  ask: { messages: ReturnType<typeof messagesOf>; sessionId: string },
  onText: (fragment: string, references: Readonly<Record<string, { name: string }>>) => void,
  signal: AbortSignal,
) => Promise<A>;

/** What a written answer still needs before its turn lands, such as the running order or the message its tool call proposes; null lands it as it is. */
export type FollowUp<A extends Answer> = (
  answer: A,
  sessionId: string,
) => Promise<TurnCards> | null;

/** A card a turn carries beside its answer: Schedule's running order, or an area's own, such as Messages' draft. */
export type TurnCards = Pick<RunTurn, 'schedule'> & Readonly<Record<string, unknown>>;

/** What is kept on the device: the conversation, and a turn in progress, which reads back as cut off once the app that was writing it has gone. */
export interface Kept extends Conversation {
  asking?: { question: string; written: string; names: Readonly<Record<string, string>> };
}

export function readKept(raw: string | null): Conversation | null {
  const conversation = readConversation(raw);
  if (conversation == null || raw == null) return conversation;
  const { asking } = JSON.parse(raw) as { asking?: unknown };
  const lost = askingOf(asking);
  if (lost == null) return conversation;

  return {
    ...conversation,
    turns: [...conversation.turns, endedTurn(lost.question, lost.written, lost.names, 'cutOff')],
  };
}

function askingOf(value: unknown): Kept['asking'] | null {
  if (typeof value !== 'object' || value == null) return null;
  const { question, written, names } = value as Record<string, unknown>;
  if (typeof question !== 'string' || typeof written !== 'string') return null;
  if (typeof names !== 'object' || names == null) return null;

  return { question, written, names: names as Record<string, string> };
}

function endedTurn(
  question: string,
  answer: string,
  names: Readonly<Record<string, string>>,
  end: TurnEnd,
): AssistantTurn {
  return { question, answer, lookedAt: [], names, end };
}

function namesOf(references: Readonly<Record<string, { name: string }>>): Record<string, string> {
  return Object.fromEntries(Object.entries(references).map(([ref, guest]) => [ref, guest.name]));
}

interface Held {
  talk: Talk;
  loaded: boolean;
  asked: AbortController | null;
  listeners: Set<() => void>;
  watchers: Set<(end: TalkEnd) => void>;
  lift: (() => void) | null;
}

function later(ms: number, then: () => void): () => void {
  const timer = setTimeout(then, ms);

  return () => clearTimeout(timer);
}

/** Every event's conversation, held above the screens (sc-160678): an answer goes on being written while its sheet is closed or its event left, and ends only with Stop, Start again or sign-out. */
export function assistantTalks({
  keep,
  fresh,
  now = Date.now,
  after = later,
}: {
  keep: (key: string, kept: Kept) => void;
  fresh: () => string;
  now?: () => number;
  after?: (ms: number, then: () => void) => () => void;
}) {
  const held = new Map<string, Held>();

  const heldAt = (key: string): Held => {
    let one = held.get(key);
    if (one == null) {
      one = {
        talk: {
          conversation: { sessionId: fresh(), turns: [] },
          asking: null,
          typed: '',
          notice: null,
          again: false,
          held: false,
        },
        loaded: false,
        asked: null,
        listeners: new Set(),
        watchers: new Set(),
        lift: null,
      };
      held.set(key, one);
    }

    return one;
  };

  const set = (key: string, change: (talk: Talk) => Talk, kept = true) => {
    const one = heldAt(key);
    const before = one.talk;
    one.talk = change(before);
    if (
      kept &&
      one.loaded &&
      (one.talk.conversation !== before.conversation || one.talk.asking !== before.asking)
    ) {
      const { conversation, asking } = one.talk;
      keep(
        key,
        asking == null
          ? conversation
          : {
              ...conversation,
              asking: { question: asking.question, written: asking.written, names: asking.names },
            },
      );
    }
    for (const listener of one.listeners) listener();
  };

  const hold = (key: string, ms: number) => {
    const one = heldAt(key);
    one.lift?.();
    one.lift =
      ms > 0
        ? after(ms, () => {
            one.lift = null;
            set(key, (talk) => ({ ...talk, held: false }), false);
          })
        : null;
  };

  const tell = (key: string, end: TalkEnd) => {
    for (const watcher of heldAt(key).watchers) watcher(end);
  };

  const ended = (key: string, end: TurnEnd) => {
    const one = heldAt(key);
    const { asking } = one.talk;
    if (asking == null) return;
    one.asked = null;
    set(key, (talk) => ({
      ...talk,
      asking: null,
      conversation: {
        ...talk.conversation,
        turns: [
          ...talk.conversation.turns,
          endedTurn(asking.question, asking.written, asking.names, end),
        ],
      },
    }));
    tell(key, { kind: end });
  };

  return {
    talk: (key: string): Talk => heldAt(key).talk,

    subscribe: (key: string, listener: () => void): (() => void) => {
      const { listeners } = heldAt(key);
      listeners.add(listener);

      return () => listeners.delete(listener);
    },

    /** The mounted assistant hears how each turn ends, to announce it and to act on Off and Unavailable. */
    watch: (key: string, watcher: (end: TalkEnd) => void): (() => void) => {
      const { watchers } = heldAt(key);
      watchers.add(watcher);

      return () => watchers.delete(watcher);
    },

    loaded: (key: string): boolean => heldAt(key).loaded,

    /** Read back from the device once per launch; what this launch already holds is newer. */
    load: (key: string, kept: Conversation | null) => {
      const one = heldAt(key);
      if (one.loaded) return;
      one.loaded = true;
      if (kept == null || one.talk.asking != null || one.talk.conversation.turns.length > 0) {
        set(key, (talk) => ({ ...talk }));
        return;
      }
      set(key, (talk) => ({ ...talk, conversation: kept }));
    },

    type: (key: string, text: string) =>
      set(key, (talk) => ({ ...talk, typed: text, notice: noticeAfterTyping(talk.notice) }), false),

    ask: <A extends Answer>(
      key: string,
      question: string,
      stream: Streamer<A>,
      { again = false, follow }: { again?: boolean; follow?: FollowUp<A> } = {},
    ) => {
      const one = heldAt(key);
      if (!one.loaded || one.talk.asking != null) return;
      const { sessionId, turns } = one.talk.conversation;
      const asked = new AbortController();
      const mine = () =>
        !asked.signal.aborted &&
        one.asked === asked &&
        heldAt(key).talk.conversation.sessionId === sessionId;
      one.asked = asked;
      set(key, (talk) => ({
        ...talk,
        asking: { question, written: '', names: {}, startedAt: now() },
        typed: again ? talk.typed : '',
        notice: null,
        again: false,
      }));

      const refused = (error: unknown) => {
        if (!mine()) return undefined;
        if (error instanceof AssistantCutOff) return ended(key, 'cutOff');
        one.asked = null;
        const refusal = refusalOf(error, now());
        set(key, (talk) =>
          refusal.kind === 'notice'
            ? {
                ...talk,
                asking: null,
                typed: again ? talk.typed : question,
                notice: refusal.notice,
                again,
                held: refusal.holdMs > 0,
              }
            : { ...talk, asking: null },
        );
        if (refusal.kind === 'notice') hold(key, refusal.holdMs);
        tell(key, { kind: 'refused', refusal });
        return undefined;
      };

      stream(
        { messages: messagesOf(turns, question), sessionId },
        (fragment, references) => {
          if (!mine()) return;
          set(key, (talk) =>
            talk.asking == null
              ? talk
              : {
                  ...talk,
                  asking: {
                    ...talk.asking,
                    written: talk.asking.written + fragment,
                    names: { ...talk.asking.names, ...namesOf(references) },
                  },
                },
          );
        },
        asked.signal,
      ).then((answer) => {
        if (!mine()) return;
        const land = (more: TurnCards = {}) => {
          if (!mine()) return;
          one.asked = null;
          const turn: RunTurn = { ...turnOf(question, answer), ...more };
          set(key, (talk) => ({
            ...talk,
            asking: null,
            conversation: { ...talk.conversation, turns: [...talk.conversation.turns, turn] },
          }));
          tell(key, { kind: 'answered', turn });
        };
        const following = follow?.(answer, sessionId) ?? null;
        if (following == null) return land();
        following.then(land, refused);
        return undefined;
      }, refused);
    },

    update: (key: string, change: (conversation: RunConversation) => RunConversation) =>
      set(key, (talk) => ({ ...talk, conversation: change(talk.conversation) })),

    /** Closes the stream, which ends the turn on the server; what was already written stays. */
    stop: (key: string) => {
      const one = heldAt(key);
      if (one.talk.asking == null) return;
      one.asked?.abort();
      ended(key, 'stopped');
    },

    restart: (key: string) => {
      const one = heldAt(key);
      one.asked?.abort();
      one.asked = null;
      hold(key, 0);
      set(key, () => ({
        conversation: { sessionId: fresh(), turns: [] },
        asking: null,
        typed: '',
        notice: null,
        again: false,
        held: false,
      }));
    },

    /** Sign-out: every answer still arriving ends, and its conversation goes with it. */
    forget: () => {
      for (const one of held.values()) {
        one.asked?.abort();
        one.lift?.();
      }
      held.clear();
    },
  };
}

export type AssistantTalks = ReturnType<typeof assistantTalks>;
