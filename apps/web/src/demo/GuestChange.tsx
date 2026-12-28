import { EVENT, type HostNote, type Visit, type Words, eventTime, timeIn } from './guest.ts';
import { CHANGE_WAS, type ChangeLine } from './guestChange.ts';

function lineOf(line: ChangeLine, visit: Visit, words: Words): string {
  if (line === 'calledOff') return words.changeLine(line, { event: visit.eventName });
  if (line === 'venue') {
    return words.changeLine(line, { new: EVENT.venue?.name ?? '', old: CHANGE_WAS.venue });
  }

  return words.changeLine(line, {
    new: eventTime(visit.lang),
    old: timeIn(CHANGE_WAS.start, visit.lang, EVENT.timeZone),
  });
}

/** sc-4330: Soirely's prepared lines above a change's note, as this guest was sent them, in the page's language. */
export function changeLines(note: HostNote, visit: Visit, words: Words): string[] {
  return note.lines.map((line) => lineOf(line, visit, words));
}
