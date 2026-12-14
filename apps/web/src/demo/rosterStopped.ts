import { ORGANISATION } from './events.ts';
import { refusalWords, stoppedWhen } from './sendingStopped.ts';

/** The same moment the event's Messages give, on the roster's own clock (Tuesday, Nov 3, 09:41). */
export const ROSTER_STOPPED_AT = '2026-11-03T09:20:00Z';

export function rosterStoppedWhen(timeZone: string): string {
  return stoppedWhen(ROSTER_STOPPED_AT, timeZone);
}

export const LINK_REFUSAL = refusalWords('staffLink', ORGANISATION, { copyLink: true });
export const BRIEFING_REFUSAL = refusalWords('briefing', ORGANISATION, { copyLink: true });

/** Text the link and Text links to: refused where the roster says a send did not go, and no check opens. */
export function textPressed(
  stopped: boolean,
  target: string,
): { check: string | null; refused: string | null } {
  return stopped ? { check: null, refused: target } : { check: target, refused: null };
}

/** Send the briefing, Send to changed and Send again: the same, on the briefing card. */
export function briefingPressed(
  stopped: boolean,
  target: string,
): { check: string | null; refused: boolean } {
  return stopped ? { check: null, refused: true } : { check: target, refused: false };
}

export function refusalFocus(target: string): string {
  return `rs-stopped-${target}`;
}

export const BRIEFING_REFUSAL_ID = 'bf-stopped';
