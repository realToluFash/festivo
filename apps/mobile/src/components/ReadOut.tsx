import { createContext, useContext, useEffect, useRef } from 'react';
import { AccessibilityInfo, Platform, View, type ViewProps } from 'react-native';

import {
  howToReadOutOnFrame,
  lastSayMs,
  settleMs,
  shownAtMount,
  shownBeforeAnswer,
  shownOnceSaid,
  spokenMs,
  talkBackWaitMs,
} from '../kit/readOut.ts';
import { onceKeysDownThen } from './keyboardWatch.ts';

const talkBack = { saidUntil: 0, waiting: 0 };

/** Hands words to the screen reader to say, without moving its focus; the returned function takes them back unsaid. Pass `afterKeysDown` only for words handed over as the keys go down: the wait then runs from their going down, as TalkBack drops words handed over just before the window grows under keys that close late (sc-43907). On Android, words due while others are still being said wait for them, as TalkBack cuts off what it is saying (sc-110091). */
export function readOut(
  words: string,
  {
    interrupts = false,
    afterMs = settleMs(Platform.OS),
    afterKeysDown = false,
    onSaid,
  }: {
    interrupts?: boolean;
    afterMs?: number;
    afterKeysDown?: boolean;
    onSaid?: (() => void) | undefined;
  } = {},
): () => void {
  const android = Platform.OS === 'android';
  let pending = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const settle = () => {
    if (!pending) return;
    pending = false;
    if (android) talkBack.waiting -= 1;
  };
  const say = () => {
    if (android) {
      const wait = talkBackWaitMs(Date.now(), talkBack.saidUntil);
      if (wait > 0) {
        timer = setTimeout(say, wait);
        return;
      }
      talkBack.saidUntil = Date.now() + spokenMs(words);
    }
    settle();
    onSaid?.();
    if (Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibilityWithOptions(words, { queue: !interrupts });
    } else if (android) {
      AccessibilityInfo.announceForAccessibility(words);
    }
  };
  if (android) talkBack.waiting += 1;
  if (afterKeysDown && android) {
    const unsaid = onceKeysDownThen(say, afterMs);

    return () => {
      unsaid();
      clearTimeout(timer);
      settle();
    };
  }
  timer = setTimeout(say, afterMs);

  return () => {
    clearTimeout(timer);
    settle();
  };
}

/** Runs `then` once TalkBack has said in full every word handed to it, so a focus move after it cuts nothing off, or after `atMostMs` whatever is still waiting (sc-110091); at once elsewhere. */
export function onceTalkBackQuiet(then: () => void, atMostMs: number): () => void {
  const giveUpAt = Date.now() + atMostMs;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const check = () => {
    const now = Date.now();
    const wait = talkBackWaitMs(now, talkBack.saidUntil);
    const quiet = wait === 0 && talkBack.waiting === 0;
    if (Platform.OS !== 'android' || quiet || now >= giveUpAt) then();
    else timer = setTimeout(check, Math.min(Math.max(wait, QUIET_CHECK_MS), giveUpAt - now));
  };
  check();

  return () => clearTimeout(timer);
}

const QUIET_CHECK_MS = 100;

/** A button's sending words, said as they replace its label: a screen reader does not say a focused label that changes (WCAG 2.2, 4.1.3). */
export function useSendingWords(sending: string | undefined): void {
  useEffect(() => {
    if (sending != null) readOut(sending);
  }, [sending]);
}

export interface ReadOutOptions {
  /** The field being typed in: the words wait until it has stopped changing, and are said only when they differ from the last said. */
  afterTyping?: string | undefined;
  /** On iOS, said before whatever VoiceOver was saying rather than after it; TalkBack says it after the settle like any other. */
  interrupts?: boolean | undefined;
  /** Words already there as this mounts were not an answer to anything, so they are not said. */
  quietAtMount?: boolean | undefined;
  /** The tap the words answer: a new one says them again, even in the same words. */
  answer?: unknown;
  /** On Android, the words wait for keys going down as they are handed over, as readOut's `afterKeysDown`. */
  afterKeysDown?: boolean | undefined;
  /** Said after what the move that shows them brings on screen has had its say, as "Now working in …" after a pick (sc-110091). */
  last?: boolean | undefined;
}

/** False on a screen that is not in front, as a tab left under the one on show: what it would read waits until it is in front again, and is read then only if it is still showing and was not read before (sc-110091). */
export const ReadsAloud = createContext(true);

/** Applies howToReadOut to a message as its words change. */
export function useReadOut(
  words: string | null,
  {
    afterTyping,
    interrupts = false,
    quietAtMount = false,
    answer,
    afterKeysDown = false,
    last = false,
  }: ReadOutOptions = {},
): void {
  const shown = useRef(shownAtMount(words, quietAtMount));
  const answered = useRef(answer);
  const unsaid = useRef<(() => void) | null>(null);
  const typing = afterTyping !== undefined;
  const aloud = useContext(ReadsAloud);
  const beforeWaiting = useRef<string | null>(null);

  useEffect(() => {
    const reading = { os: Platform.OS, afterTyping: typing, interrupts };
    const before = aloud
      ? shownBeforeAnswer(shown.current, answered.current, answer)
      : shown.current;
    if (aloud) answered.current = answer;
    const waiting = unsaid.current == null ? null : { before: beforeWaiting.current };
    const {
      shown: now,
      handOver,
      takeBack,
    } = howToReadOutOnFrame(aloud, before, words, reading, waiting);
    shown.current = now;

    if (takeBack) {
      unsaid.current?.();
      unsaid.current = null;
    }
    if (handOver != null) {
      beforeWaiting.current = before;
      unsaid.current = readOut(handOver.words, {
        interrupts: !handOver.queue,
        afterMs: handOver.afterMs + (last ? lastSayMs(Platform.OS) : 0),
        afterKeysDown,
        onSaid: () => {
          unsaid.current = null;
          shown.current = shownOnceSaid(shown.current, handOver, reading);
        },
      });
    }
  }, [aloud, words, afterTyping, typing, interrupts, answer, afterKeysDown, last]);

  useEffect(() => () => unsaid.current?.(), []);
}

/** A message read out as it appears; `words` are what it says, without its mark or its actions. With nothing to show it takes no room, not even a gap in its column (sc-21232). */
export function ReadOut({
  words,
  interrupts,
  answer,
  afterKeysDown,
  children,
  ...view
}: ViewProps & { words: string } & Pick<
    ReadOutOptions,
    'interrupts' | 'answer' | 'afterKeysDown'
  >) {
  useReadOut(words, { interrupts, answer, afterKeysDown });

  return children == null ? null : <View {...view}>{children}</View>;
}
