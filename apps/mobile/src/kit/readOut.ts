export interface Reading {
  os: string;
  /** Waits for the typing to stop, and `before` is the words last said rather than last shown. */
  afterTyping: boolean;
  /** On iOS, said before whatever VoiceOver was saying rather than after it; TalkBack says it after the settle like any other. */
  interrupts: boolean;
}

/** Long enough for what TalkBack says as its focus moves, on a new screen or off a button gone busy, to go first. */
export const TALKBACK_SETTLE_MS = 1000;

/** No key for this long and the typing has stopped: a pause neither WAI-ARIA nor WCAG puts a number on (sc-11930). */
export const TYPING_PAUSE_MS = 2000;

/** How long words wait before they are handed over on `os`. */
export function settleMs(os: string): number {
  return os === 'android' ? TALKBACK_SETTLE_MS : 0;
}

// TalkBack's default rate says about fifteen characters a second, in each of the four languages; this errs slow.
const SPOKEN_MS_PER_CHARACTER = 70;

/** What TalkBack says as the keyboard closes, "Keyboard hidden", goes before words handed over meanwhile and pushes them back about this long; errs slow, as "Teclado oculto" is no shorter. */
export const KEYBOARD_HIDDEN_SAID_MS = 1200;

/** How long after it is shown a message is said in full on `os`: TalkBack cuts off what it is saying as its focus moves, so a move that follows the message waits this long, and longer when the keyboard closes as it is shown (sc-43907). */
export function saidInFullMs(os: string, words: string, keyboardClosing = false): number {
  if (os !== 'android') return 0;

  const afterKeyboard = keyboardClosing ? KEYBOARD_HIDDEN_SAID_MS : 0;

  return TALKBACK_SETTLE_MS + afterKeyboard + spokenMs(words);
}

/** What TalkBack says from the press of a button going busy, "disabled" and then "<name>, busy", or as the text changes under the keyboard's Send, is still being said as its sending words are handed over a settle later, and they wait behind it about this long; errs slow, as a French name runs long (sc-166076). */
export const TALKBACK_BUSY_AHEAD_MS = 2500;

/** What VoiceOver says as the control it was on goes or is pressed, said before words queued behind it; errs slow. */
export const VOICEOVER_AHEAD_MS = 1500;

/** How long after they are handed over VoiceOver has surely said `words` in full: a focus move cuts off what VoiceOver is saying, so a move waits for words still being said until VoiceOver says it has finished them, or this long at most (sc-133512). */
export function voiceOverSaidByMs(words: string): number {
  return VOICEOVER_AHEAD_MS + spokenMs(words);
}

/** How long TalkBack, or VoiceOver at its default rate, takes to say `words` once it starts. */
export function spokenMs(words: string): number {
  return words.length * SPOKEN_MS_PER_CHARACTER;
}

/** How much longer words wait on `os` when they are to be said last, after what a move brings on screen has had its say: TalkBack cuts off what it is saying with whatever comes next, so words said first go unheard (sc-110091). */
export function lastSayMs(os: string): number {
  return settleMs(os);
}

/** When words handed over a settle of `afterMs` on are due: words said `last` wait a further settle, for what the move that shows them brings on screen to have its say (sc-110091). */
export function handOverMs(afterMs: number, last: boolean, os: string): number {
  return afterMs + (last ? lastSayMs(os) : 0);
}

/** TalkBack has no queue: words handed to it cut off whatever it is still saying. Words due at `now` therefore wait until `saidUntil`, when those before them are said in full, and are said now otherwise (sc-110091). */
export function talkBackWaitMs(now: number, saidUntil: number): number {
  return Math.max(0, saidUntil - now);
}

export interface HandOver {
  words: string;
  /** VoiceOver waits for what it is saying to finish; TalkBack has no queue to choose. */
  queue: boolean;
  /** TalkBack drops words handed over just before its focus moves, so they wait for it. */
  afterMs: number;
}

export interface ReadAnswer {
  /** What becomes `before` for the next words; with `afterTyping`, the words last said, and `shownOnceSaid` moves it on as words are said. */
  shown: string | null;
  handOver: HandOver | null;
  /** Words handed over before and still waiting are not said: the message has gone or has new words. */
  takeBack: boolean;
}

/** What `before` is as a message mounts: words already there were not an answer to anything, so they are not said. */
export function shownAtMount(words: string | null, quietAtMount: boolean): string | null {
  return quietAtMount ? words : null;
}

/** What `before` is as `now` answers in place of `before`: a new answer is a new tap, so its words are said too, even in the same words. */
export function shownBeforeAnswer(
  shown: string | null,
  answered: unknown,
  answer: unknown,
): string | null {
  return Object.is(answered, answer) ? shown : null;
}

/** The words to say as a message goes from `before` to `now`, or null when there is nothing new to say. */
export function newWords(before: string | null, now: string | null): string | null {
  if (now == null || now === before) return null;

  return now;
}

/** Both screen readers are handed the words: VoiceOver has no live region, and Fabric flattens away a layout-only View along with its live region, so TalkBack never sees it (WCAG 2.2 SC 4.1.3). */
export function howToReadOut(
  before: string | null,
  now: string | null,
  { os, interrupts, afterTyping }: Reading,
): ReadAnswer {
  const said = newWords(before, now);
  const afterMs = afterTyping ? TYPING_PAUSE_MS : settleMs(os);

  return {
    // A key typed while words wait has said nothing yet, so the next pause with those words still says them.
    shown: afterTyping && now != null ? before : now,
    handOver: said == null ? null : { words: said, queue: !interrupts, afterMs },
    // Each key restarts the wait, so words still waiting go with it.
    takeBack: afterTyping || now == null || said != null,
  };
}

/** What `before` becomes as `handOver` is said: once the typing stops, the words said; otherwise it is already what is shown. */
export function shownOnceSaid(
  shown: string | null,
  handOver: HandOver,
  { afterTyping }: Pick<Reading, 'afterTyping'>,
): string | null {
  return afterTyping ? handOver.words : shown;
}

/** Words handed over and not yet said, with what `before` was as they were. */
export interface Waiting {
  before: string | null;
}

/** howToReadOut for a message on a frame that may not be in front: behind, it says nothing, and words still waiting are taken back with `before` as it was, so they are read on return only if still showing (sc-110091). */
export function howToReadOutOnFrame(
  inFront: boolean,
  before: string | null,
  now: string | null,
  reading: Reading,
  waiting: Waiting | null,
): ReadAnswer {
  if (inFront) return howToReadOut(before, now, reading);

  return waiting == null
    ? { shown: before, handOver: null, takeBack: false }
    : { shown: waiting.before, handOver: null, takeBack: true };
}

/** The name a button sending its words is read by: TalkBack says a focused button's new name only now and then, so on Android the button keeps the name it had, and the words are read out on both platforms whichever way the send came (sc-162335). */
export function sendingName(os: string, name: string, sending: string | undefined): string {
  return sending == null || os === 'android' ? name : sending;
}

/** Words handed over as one commit's buttons go busy: a button sending its own words, and buttons showing only the turning mark. */
export interface BusyTurn {
  sent: boolean;
  turning: string[];
}

/** What a button showing only the turning mark has said for it as it goes busy: nothing when a button beside it says its sending words, and once however many turn together (sc-170868). */
export function turningSaid({ sent, turning }: BusyTurn): string | null {
  return sent ? null : (turning[0] ?? null);
}
