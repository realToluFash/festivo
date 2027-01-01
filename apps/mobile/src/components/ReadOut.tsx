import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AccessibilityInfo, Platform, View, type ViewProps } from 'react-native';

import { PICK_FOCUS_STALE_MS, pickFocusBackMs } from '../kit/focusBack.ts';
import {
  handOverMs,
  howToReadOutOnFrame,
  settleMs,
  shownAtMount,
  shownBeforeAnswer,
  shownOnceSaid,
  spokenMs,
  TALKBACK_BUSY_AHEAD_MS,
  TALKBACK_SETTLE_MS,
  type BusyTurn,
  talkBackWaitMs,
  turningSaid,
} from '../kit/readOut.ts';
import { onceKeysDownThen } from './keyboardWatch.ts';
import { handedToVoiceOver, onceVoiceOverSaid } from './voiceOverSaying.ts';

const talkBack = { saidUntil: 0, waiting: 0, holdsLast: 0 };

/** Hands words to the screen reader to say, without moving its focus; the returned function takes them back unsaid. Pass `aheadMs` for how long TalkBack is still saying something of its own as they are handed over, so they count as said only after it. Pass `afterKeysDown` only for words handed over as the keys go down: the wait then runs from their going down, as TalkBack drops words handed over just before the window grows under keys that close late (sc-43907). On Android, words due while others are still being said wait for them, as TalkBack cuts off what it is saying, and words said `last` wait while `holdLastWords` holds them (sc-110091). */
export function readOut(
  words: string,
  {
    interrupts = false,
    afterMs = settleMs(Platform.OS),
    afterKeysDown = false,
    last = false,
    aheadMs = 0,
    onSaid,
  }: {
    interrupts?: boolean;
    afterMs?: number;
    afterKeysDown?: boolean;
    last?: boolean;
    aheadMs?: number;
    onSaid?: (() => void) | undefined;
  } = {},
): () => void {
  const android = Platform.OS === 'android';
  const counted = android && !last;
  let pending = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const settle = () => {
    if (!pending) return;
    pending = false;
    if (counted) talkBack.waiting -= 1;
  };
  const say = () => {
    if (android) {
      if (last && talkBack.holdsLast > 0) {
        timer = setTimeout(say, QUIET_CHECK_MS);
        return;
      }
      const wait = talkBackWaitMs(Date.now(), talkBack.saidUntil);
      if (wait > 0) {
        timer = setTimeout(say, wait);
        return;
      }
      talkBack.saidUntil = Date.now() + aheadMs + spokenMs(words);
    }
    if (Platform.OS === 'ios') {
      handedToVoiceOver(words);
      AccessibilityInfo.announceForAccessibilityWithOptions(words, { queue: !interrupts });
    } else if (android) {
      AccessibilityInfo.announceForAccessibility(words);
    }
    settle();
    onSaid?.();
  };
  if (counted) talkBack.waiting += 1;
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

/** Runs `then` once TalkBack has said in full every word handed to it, so a focus move after it cuts nothing off, and never if that takes longer than `atMostMs` (sc-110091); at once elsewhere. */
export function onceTalkBackQuiet(then: () => void, atMostMs: number): () => void {
  const giveUpAt = Date.now() + atMostMs;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const check = () => {
    const now = Date.now();
    const wait = talkBackWaitMs(now, talkBack.saidUntil);
    if (Platform.OS !== 'android' || (wait === 0 && talkBack.waiting === 0)) then();
    else if (now < giveUpAt)
      timer = setTimeout(check, Math.min(Math.max(wait, QUIET_CHECK_MS), giveUpAt - now));
  };
  check();

  return () => clearTimeout(timer);
}

/** Holds words said `last` on Android until the returned function lets them go, and lets them go by itself after `atMostMs`: a focus move clears what TalkBack has waiting, so the notice a pick shows waits for the move back to the pill and then waits behind what the pill says (sc-110091). Nothing is held elsewhere. */
export function holdLastWords(atMostMs: number): () => void {
  if (Platform.OS !== 'android') return () => {};
  talkBack.holdsLast += 1;
  let held = true;
  const letGo = () => {
    if (!held) return;
    held = false;
    clearTimeout(timer);
    talkBack.holdsLast -= 1;
  };
  const timer = setTimeout(letGo, atMostMs);

  return letGo;
}

/** Moves focus back after a pick, and not at all once the opener is no longer where the member is (sc-46032). On Android the move comes first, once what the pick brought on screen is said, and the notice held by `holdLastWords` is let go behind what TalkBack says on the move; elsewhere the move waits for the notice, said in full by `saidUntil` (sc-110091). */
export function moveThenLetNoticeGo(
  move: () => void,
  saidUntil: number,
  settledMs: number,
  letNoticeGo: () => void,
): () => void {
  const android = Platform.OS === 'android';
  let quiet = () => {};
  const timer = setTimeout(
    () => {
      quiet = onceTalkBackQuiet(
        () => {
          move();
          talkBack.saidUntil = Math.max(talkBack.saidUntil, Date.now() + TALKBACK_SETTLE_MS);
          letNoticeGo();
        },
        saidUntil + PICK_FOCUS_STALE_MS - Date.now(),
      );
    },
    android ? settledMs : pickFocusBackMs(saidUntil, Date.now(), settledMs),
  );

  return () => {
    clearTimeout(timer);
    quiet();
    letNoticeGo();
  };
}

const QUIET_CHECK_MS = 100;
const MOVE_GIVES_UP_MS = 5000;

/** Says a refusal over whatever was being said, then runs `move`, the focus move to what needs fixing, once the screen reader has said it in full, as a move cuts off what is being said (WCAG 2.2, 4.1.3; sc-149070). A move TalkBack keeps waiting past what it would take to say them is dropped, and the focus stays where it was. The returned function takes back both. */
export function sayThenMove(words: string, move: () => void): () => void {
  let gone = false;
  let quiet = () => {};
  const moveIfWanted = () => {
    if (!gone) move();
  };
  const unsaid = readOut(words, {
    interrupts: true,
    onSaid: () => {
      if (Platform.OS === 'ios') onceVoiceOverSaid(moveIfWanted);
      else quiet = onceTalkBackQuiet(moveIfWanted, spokenMs(words) + MOVE_GIVES_UP_MS);
    },
  });

  return () => {
    gone = true;
    unsaid();
    quiet();
  };
}

/** Moves the focus to `move`'s target and says `words` behind it on Android, where what had the focus has gone and TalkBack is reading whatever it fell to: a move after the words would clear them from its queue unsaid (sc-203546). Elsewhere it is `sayThenMove`. The returned function takes back both, and lets the next words go without waiting for these. */
export function moveThenSay(words: string, move: () => void): () => void {
  if (Platform.OS !== 'android') return sayThenMove(words, move);
  let unsaid = () => {};
  let saidUntil: number | null = null;
  const timer = setTimeout(
    () => {
      move();
      unsaid = readOut(words, {
        aheadMs: TALKBACK_SETTLE_MS,
        onSaid: () => {
          saidUntil = talkBack.saidUntil;
        },
      });
    },
    Math.max(TALKBACK_SETTLE_MS, talkBackWaitMs(Date.now(), talkBack.saidUntil)),
  );

  return () => {
    clearTimeout(timer);
    unsaid();
    if (saidUntil === talkBack.saidUntil) talkBack.saidUntil = Math.min(saidUntil, Date.now());
  };
}

/** Runs `move`, a focus move onto something TalkBack reads out as `words`, and counts them as being said, so words handed over meanwhile wait for them rather than cut them off (sc-217523). */
export function moveOnto(words: string, move: () => void): void {
  move();
  if (Platform.OS !== 'android') return;
  talkBack.saidUntil = Math.max(
    talkBack.saidUntil,
    Date.now() + TALKBACK_SETTLE_MS + spokenMs(words),
  );
}

/** A button's sending words, read out as they replace its label: VoiceOver does not say a focused label that changes, and TalkBack does only now and then, so the button keeps its name there (`sendingName`, sc-162335). The returned wait is awaited before an answer replaces the screen, as TalkBack drops words still waiting when the button goes (sc-166076). */
export function useSendingWords(sending: string | undefined): () => Promise<void> {
  const said = useRef('');
  useEffect(() => {
    if (sending == null) return;
    said.current = sending;
    inThisTurn().sent = true;
    readOut(sending, { aheadMs: TALKBACK_BUSY_AHEAD_MS });
  }, [sending]);

  return useCallback(() => onceSendingSaid(said.current), []);
}

/** Resolves once TalkBack has said `words` in full, behind what it says of the button going busy; at once with no screen reader. A TalkBack that stays busy is waited for a further `MOVE_GIVES_UP_MS`, so "Sending…" can hold the screen about 9 s at most. */
export async function onceSendingSaid(words: string): Promise<void> {
  if (Platform.OS !== 'android' || !(await AccessibilityInfo.isScreenReaderEnabled())) return;

  await new Promise<void>((done) => {
    const atMostMs =
      TALKBACK_SETTLE_MS + TALKBACK_BUSY_AHEAD_MS + spokenMs(words) + MOVE_GIVES_UP_MS;
    const timer = setTimeout(done, atMostMs);
    onceTalkBackQuiet(() => {
      clearTimeout(timer);
      done();
    }, atMostMs);
  });
}

let busyTurn: BusyTurn | null = null;

/** The buttons going busy in this commit: their effects run together, and what they say is settled once they all have. */
function inThisTurn(): BusyTurn {
  if (busyTurn == null) {
    const turn: BusyTurn = { sent: false, turning: [] };
    busyTurn = turn;
    queueMicrotask(() => {
      busyTurn = null;
      const said = turningSaid(turn);
      if (said != null) readOut(said);
    });
  }

  return busyTurn;
}

/** A button showing only the turning mark says, once as it turns, that the press was taken: `heard`, or "One moment…", never shown. A button that goes busy showing its sending words says only those (sc-170868, WCAG 2.2 SC 1.1.1 and 4.1.3). */
export function useTurningWords(
  busy: boolean,
  sending: string | undefined,
  heard?: string | undefined,
): void {
  const { t } = useTranslation();
  const words = sending == null ? (heard ?? t('pending.oneMoment')) : null;
  const wasBusy = useRef(false);

  useEffect(() => {
    if (busy && !wasBusy.current && words != null) inThisTurn().turning.push(words);
    wasBusy.current = busy;
  }, [busy, words]);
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
        afterMs: handOverMs(handOver.afterMs, last, Platform.OS),
        afterKeysDown,
        last,
        onSaid: () => {
          unsaid.current = null;
          shown.current = shownOnceSaid(shown.current, handOver, reading);
        },
      });
    }
  }, [aloud, words, afterTyping, typing, interrupts, answer, afterKeysDown, last]);

  useEffect(() => () => unsaid.current?.(), []);
}

/** Says each line it is given, even one in the same words as the last. */
export function useAnnounce(): (words: string) => void {
  const [said, setSaid] = useState<{ words: string } | null>(null);
  useReadOut(said?.words ?? null, { answer: said });

  return useCallback((words: string) => setSaid({ words }), []);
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
