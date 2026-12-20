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

/** sc-197443: for this long after the band goes, a touch that starts where it last showed is ignored, so a tap meant for Try again opens nothing it uncovered. */
export const CLEARED_GUARD_MS = 500;

/** The band's box in the demo's layer, as last laid out. */
export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A box with no size is the band still measuring its words, never where it showed. */
export function lastBounds(was: Bounds | null, measured: Bounds): Bounds | null {
  if (measured.width <= 0 || measured.height <= 0) return was;
  if (
    was != null &&
    was.x === measured.x &&
    was.y === measured.y &&
    was.width === measured.width &&
    was.height === measured.height
  )
    return was;

  return measured;
}

/** A box measured in the window, placed in the layer the guard is drawn in. */
export function placedIn(window: Bounds, layer: { x: number; y: number }): Bounds {
  return { ...window, x: window.x - layer.x, y: window.y - layer.y };
}

export interface ClearedGuard {
  at: Bounds;
  held: number;
  open: boolean;
}

/** The band going guards where it last showed; the band coming, or a band never drawn, guards nothing. */
export function guardOnClear(
  wasShowing: boolean,
  showing: boolean,
  last: Bounds | null,
): ClearedGuard | null {
  if (!wasShowing || showing || last == null) return null;

  return { at: last, held: 0, open: false };
}

/** The dock's line once the band has gone: how many taps where it was were ignored, and whether that area takes taps again. */
export function guardWords(guard: ClearedGuard): string {
  const taps = guard.held === 1 ? '1 tap' : `${guard.held} taps`;

  return guard.open
    ? `Where the band was: open again, ${taps} ignored`
    : `Where the band was: ${taps} ignored`;
}
