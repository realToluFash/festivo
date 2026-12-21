import { type ClearedGuard } from '../../components/offlineBandBounds.ts';

/** Whether the device has a connection, and whether Soirely answers over it: the demo's stand-in for airplane mode and for an API that never answers (sc-188919). */
export interface Reach {
  device: boolean;
  soirely: boolean;
}

export const REACHED: Reach = { device: true, soirely: true };

export interface Band {
  at: Date;
  unanswered: number;
}

/** The product waits `NO_ANSWER_MS`, 20 s, for an answer; the demo waits this long, so a check can be watched failing. */
export const NO_ANSWER_STAND_IN_MS = 4000;

export const RELOAD_MS = 1200;

export const NO_CONNECTION_MS = 300;

/** In this demo a leads check is out this long, so Soirely can be made unreachable while it is in flight. */
export const REACH_CHECK_MS = 5000;

export function answers(reach: Reach): boolean {
  return reach.device && reach.soirely;
}

export function callTakes(reach: Reach): number {
  if (answers(reach)) return RELOAD_MS;

  return reach.device ? NO_ANSWER_STAND_IN_MS : NO_CONNECTION_MS;
}

export function unanswered(band: Band | null, lastAnswered: Date): Band {
  return band ?? { at: lastAnswered, unanswered: 0 };
}

export function triedAgain(band: Band | null, answered: boolean): Band | null {
  if (band == null || answered) return null;

  return { ...band, unanswered: band.unanswered + 1 };
}

export type Reload = 'pressed' | 'pulled' | 'reopened' | 'itself';

/** A load of the page came back: answered, the band goes; unanswered, a press is said again, a pull or the page opened again brings the band, and a load of its own leaves the band as it was. */
export function reloaded(
  band: Band | null,
  cameIn: boolean,
  how: Reload,
  lastAnswered: Date,
): Band | null {
  if (cameIn) return null;
  if (how === 'pressed') return triedAgain(band, false);
  if (how === 'pulled' || how === 'reopened') return unanswered(band, lastAnswered);

  return band;
}

/** `on` opens a board afresh; `reopen` does too, for the journey through Today, where Soirely answering again reloads the page by itself; `back` is that journey coming back to the page, carrying its connection on. */
export type ReachMode = 'on' | 'reopen' | 'back';

export function reachModeOf(given: string | undefined): ReachMode | null {
  return given === 'on' || given === 'reopen' || given === 'back' ? given : null;
}

export function reachOn(given: string | undefined): boolean {
  return reachModeOf(given) != null;
}

/** The board a session was opened on: coming `back` keeps it, so a trip through Today leaves the board as it was. */
export type ReachBoard = Exclude<ReachMode, 'back'>;

/** What the signed-in session keeps while Today replaces the page: its board, the connection, and when the page last loaded (sc-188919, 20 Dec). */
export interface ReachSession {
  board: ReachBoard;
  reach: Reach;
  loadedAt: Date;
}

/** A board opened afresh starts a session, loaded now; coming `back` carries the one it left, and starts a `reopen` one only if there is none. */
export function sessionOf(held: ReachSession | null, mode: ReachMode, now: Date): ReachSession {
  if (mode === 'back' && held != null) return held;

  return { board: mode === 'back' ? 'reopen' : mode, reach: REACHED, loadedAt: now };
}

/** Soirely answering again is the recovery signal only on the journey through Today: on the `on` board the API comes back with its live connection still up, so Try again has a band to clear, even after a trip through Today. */
export function recoversByItself(board: ReachBoard): boolean {
  return board === 'reopen';
}

/** The dock's line once the band has gone: how many taps where it was were ignored, and whether that area takes taps again. */
export function guardWords(guard: ClearedGuard): string {
  const taps = guard.held === 1 ? '1 tap' : `${guard.held} taps`;

  return guard.open
    ? `Where the band was: open again, ${taps} ignored`
    : `Where the band was: ${taps} ignored`;
}

/** As the product's Settings › Organisation and a member's page do on an Android phone, upright or on its side: the band lies over the page and the scroll view keeps the rows in place (sc-188919, #200412). */
export function anchorsUnderBand(os: string, layout: string, opted: boolean): boolean {
  return opted && os === 'android' && layout === 'phone';
}
