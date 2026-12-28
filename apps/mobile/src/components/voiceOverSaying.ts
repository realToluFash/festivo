import { AccessibilityInfo, Platform } from 'react-native';

import { voiceOverSaidByMs } from '../kit/readOut.ts';

const saying: { words: string; until: number }[] = [];
let listening = false;
let moveWaiting: (() => void) | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

const QUIET_CHECK_MS = 100;

function listen(): void {
  if (listening) return;
  listening = true;
  AccessibilityInfo.addEventListener('announcementFinished', ({ announcement }) => {
    const at = saying.findIndex((said) => said.words === announcement);
    if (at >= 0) saying.splice(at, 1);
    if (saying.length === 0) moveNow();
  });
}

function stillSaying(now: number): boolean {
  for (let at = saying.length - 1; at >= 0; at -= 1) {
    if (saying[at]!.until <= now) saying.splice(at, 1);
  }

  return saying.length > 0;
}

function moveNow(): void {
  clearTimeout(timer);
  const move = moveWaiting;
  moveWaiting = null;
  move?.();
}

function check(): void {
  if (stillSaying(Date.now())) timer = setTimeout(check, QUIET_CHECK_MS);
  else moveNow();
}

/** Counts `words` as being said by VoiceOver until it says they are finished, so a focus move waits for them (sc-133512). Nothing is counted elsewhere. */
export function handedToVoiceOver(words: string): void {
  if (Platform.OS !== 'ios') return;
  listen();
  saying.push({ words, until: Date.now() + voiceOverSaidByMs(words) });
}

/** Runs `move` once VoiceOver has said every word handed to it, at once when it has; a later move takes the place of one still waiting. VoiceOver cuts off what it is saying when its focus moves, so a result read out as a sheet closes went unheard behind the move back to its opener (sc-133512). */
export function onceVoiceOverSaid(move: () => void): void {
  clearTimeout(timer);
  moveWaiting = null;
  if (Platform.OS !== 'ios' || !stillSaying(Date.now())) {
    move();
    return;
  }
  moveWaiting = move;
  timer = setTimeout(check, QUIET_CHECK_MS);
}
