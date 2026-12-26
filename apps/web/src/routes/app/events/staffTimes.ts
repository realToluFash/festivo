import type { StaffTimes } from '@soirely/domain';

export {
  type StaffTimes,
  clockWords,
  staffDayWords as dayWords,
  rangeWords,
  staffTimes,
  wallOf,
} from '@soirely/domain';

export function weekdayWords(moment: string | number, times: StaffTimes): string {
  return new Intl.DateTimeFormat(times.locale, {
    weekday: 'long',
    timeZone: times.timeZone,
  }).format(new Date(moment));
}

/** A shift's words that wrap only after its day's comma and before its end, as the Roster beside an open person needs (sc-3912). */
export function shiftBreaks(text: string): string {
  const words = text.split(' ');
  const start = words.findIndex((word) => /^\d{1,2}:\d{2}$/.test(word));
  return words.reduce(
    (line, word, i) =>
      i === 0
        ? word
        : `${line}${words[i - 1]?.endsWith(',') === true || (start >= 0 && i === start + 2) ? ' ' : '\u00a0'}${word}`,
    '',
  );
}
