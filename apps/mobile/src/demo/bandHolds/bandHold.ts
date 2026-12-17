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

export type Reload = 'pressed' | 'pulled' | 'itself';

/** A load of the page came back: answered, the band goes; unanswered, a press is said again, a pull brings the band, and a load of its own leaves the band as it was. */
export function reloaded(
  band: Band | null,
  cameIn: boolean,
  how: Reload,
  lastAnswered: Date,
): Band | null {
  if (cameIn) return null;
  if (how === 'pressed') return triedAgain(band, false);
  if (how === 'pulled') return unanswered(band, lastAnswered);

  return band;
}

/** The band takes its height from the page's viewport, so the page can always scroll on by it as it comes (sc-188919). */
export function heldOffset(offset: number, was: number, now: number): number {
  return Math.max(0, offset + now - was);
}

export type Heights = Map<string, number>;

/** The band, and anything inside the page above its rows that comes and goes with it (Events' "Search is off" line), each moves the page on by its change in height, so the rows hold still. A slot heard first is recorded and moves nothing, since the page was scrolled with it already there; the band's slot starts recorded at nothing (sc-188919). */
export function heldAcross(offset: number, heights: Heights, slot: string, now: number): number {
  const was = heights.get(slot);
  heights.set(slot, now);
  if (was == null) return offset;

  return was === now ? offset : heldOffset(offset, was, now);
}

export function reachOn(given: string | undefined): boolean {
  return given === 'on';
}
