import { eventFormat, formatEventClock, formatWallDay, wallDay } from '@soirely/domain';

import { zoneName } from '../clock.ts';
import { DATES, type Language } from './calendarSpeech.ts';
import type { Row } from './dayRules.ts';

/** The hours of a row where it happens, and whose they are to be told in as well. */
export interface TwoClocks {
  zone: string;
  reader: string;
  from: string;
  /** The finish of a booking of one day. */
  until: string | null;
  /** Which end of a longer booking the row shows, or null for a moment of its own. */
  end: 'starts' | 'ends' | null;
  /** The reader's year, whose dates need not say it. */
  year: string;
}

interface Span {
  day: string;
  from: string;
  lastDay: string;
  until: string;
}

const LONDON: Record<Language, string> = {
  en: 'London time',
  es: 'Hora de Londres',
  fr: 'Heure de Londres',
  pt: 'Hora de Londres',
};

function zoneSaid(zone: string, at: string, language: Language): string {
  return zone === 'Europe/London' ? LONDON[language] : zoneName(at, zone);
}

/** The linguist's lines (sc-204992, #205768). A single hour abroad in Spanish, French and Portuguese is put together from them. */
const LINES: Record<
  Language,
  {
    moment: (day: string, at: string) => string;
    oneDay: (span: Span) => string;
    twoDays: (span: Span) => string;
  }
> = {
  en: {
    moment: (day, at) => `${day}, ${at} your\u00a0time`,
    oneDay: ({ day, from, until }) => `${day}, ${from} to ${until} your\u00a0time`,
    twoDays: ({ day, from, lastDay, until }) =>
      `${day}, ${from} to ${lastDay}, ${until} your\u00a0time`,
  },
  es: {
    moment: (day, at) => `${day}, a las ${at} (su hora local)`,
    oneDay: ({ day, from, until }) => `${day}, de ${from} a ${until} (su hora local)`,
    twoDays: ({ day, from, lastDay, until }) =>
      `del ${day}, a las ${from} al ${lastDay}, a las ${until} (su hora local)`,
  },
  fr: {
    moment: (day, at) => `${day} à ${at} (votre heure locale)`,
    oneDay: ({ day, from, until }) => `${day}, de ${from} à ${until} (votre heure locale)`,
    twoDays: ({ day, from, lastDay, until }) =>
      `du ${day} à ${from} au ${lastDay} à ${until} (votre heure locale)`,
  },
  pt: {
    moment: (day, at) => `${day}, às ${at} (no seu fuso horário)`,
    oneDay: ({ day, from, until }) => `${day}, das ${from} às ${until} (no seu fuso horário)`,
    twoDays: ({ day, from, lastDay, until }) =>
      `de ${day}, às ${from} a ${lastDay}, às ${until} (no seu fuso horário)`,
  },
};

type End = 'starts' | 'ends' | null;

/** The same lines aloud (sc-205767, #219397). One end of a longer booking and a moment of its own are proposals in English, and put together from the others elsewhere. */
const ALOUD: Record<
  Language,
  {
    yours: string;
    hours: (span: Span) => string;
    oneDay: (span: Span) => string;
    twoDays: (span: Span) => string;
    moment: (day: string, at: string, end: End) => string;
  }
> = {
  en: {
    yours: 'Your time',
    hours: ({ day, from, until }) => `${day}, ${from} to ${until}`,
    oneDay: ({ day, from, until }) => `${day}. Starts at ${from}. Finishes at ${until}`,
    twoDays: ({ day, from, lastDay, until }) =>
      `Starts on ${day} at ${from}. Finishes on ${lastDay} at ${until}`,
    moment: (day, at, end) =>
      `${end == null ? '' : end === 'starts' ? 'Starts on ' : 'Finishes on '}${day} at ${at}`,
  },
  es: {
    yours: 'Su hora local',
    hours: ({ day, from, until }) => `${day}, de ${from} a ${until}`,
    oneDay: ({ day, from, until }) => `${day}. Inicio, ${from}. Fin, ${until}`,
    twoDays: ({ day, from, lastDay, until }) =>
      `Inicio, ${day}, ${from}. Fin, ${lastDay}, ${until}`,
    moment: (day, at, end) =>
      `${end == null ? '' : end === 'starts' ? 'Inicio, ' : 'Fin, '}${day}, ${at}`,
  },
  fr: {
    yours: 'Votre heure locale',
    hours: ({ day, from, until }) => `${day}, de ${from} à ${until}`,
    oneDay: ({ day, from, until }) => `${day}. Début à ${from}. Fin à ${until}`,
    twoDays: ({ day, from, lastDay, until }) =>
      `Début le ${day} à ${from}. Fin le ${lastDay} à ${until}`,
    moment: (day, at, end) =>
      `${end == null ? '' : end === 'starts' ? 'Début le ' : 'Fin le '}${day} à ${at}`,
  },
  pt: {
    yours: 'No seu fuso horário',
    hours: ({ day, from, until }) => `${day}, das ${from} às ${until}`,
    oneDay: ({ day, from, until }) => `${day}. Início, ${from}. Fim, ${until}`,
    twoDays: ({ day, from, lastDay, until }) =>
      `Início, ${day}, ${from}. Fim, ${lastDay}, ${until}`,
    moment: (day, at, end) =>
      `${end == null ? '' : end === 'starts' ? 'Início, ' : 'Fim, '}${day}, ${at}`,
  },
};

/** A row's hours in both clocks, or null where it has no hour or the reader's clock says the same. */
export function clocksOf(row: Row, reader: string, today: string): TwoClocks | null {
  if (row.clock == null) return null;
  const { zone, from, until, end } = momentsOf(row);
  const same = (at: string) =>
    wallDay(at, zone) === wallDay(at, reader) &&
    formatEventClock(at, zone, 'en-GB') === formatEventClock(at, reader, 'en-GB');
  if (same(from) && (until == null || same(until))) return null;

  return { zone, reader, from, until, end, year: today.slice(0, 4) };
}

function momentsOf(row: Row): Pick<TwoClocks, 'zone' | 'from' | 'until' | 'end'> {
  if (row.kind === 'meeting')
    return { zone: row.meeting.zone, from: row.meeting.startsAt, until: null, end: null };
  if (row.kind === 'milestone') {
    const { event, at } = row.milestone;

    return { zone: event.zone, from: at ?? '', until: null, end: null };
  }
  const { zone, startsAt, endsAt } = row.event;
  if (row.part === 'only') return { zone, from: startsAt, until: endsAt, end: null };

  return row.part === 'ends'
    ? { zone, from: endsAt, until: null, end: 'ends' }
    : { zone, from: startsAt, until: null, end: 'starts' };
}

function spanIn(zone: string, from: string, until: string, dated: (day: string) => string): Span {
  const clock = (at: string) => formatEventClock(at, zone, 'en-GB');

  return {
    day: dated(wallDay(from, zone)),
    from: clock(from),
    lastDay: dated(wallDay(until, zone)),
    until: clock(until),
  };
}

export function readersLine(
  { zone, reader, from, until, year }: TwoClocks,
  language: Language,
): { city: string; yours: string } {
  const dated = (day: string) => formatWallDay(day, DATES[language], !day.startsWith(year));
  const span = spanIn(reader, from, until ?? from, dated);
  const { moment, oneDay, twoDays } = LINES[language];

  return {
    city: zoneSaid(zone, from, language),
    yours:
      until == null
        ? moment(span.day, span.from)
        : span.day === span.lastDay
          ? oneDay(span)
          : twoDays(span),
  };
}

const capital = (words: string) => `${words.charAt(0).toLocaleUpperCase()}${words.slice(1)}`;

/** Both clocks aloud, each date with its weekday and month in full: the hours where it happens first, then the reader's. */
export function clocksAloud(
  { zone, reader, from, until, end }: TwoClocks,
  language: Language,
): string {
  const dated = (day: string) =>
    eventFormat(DATES[language], {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    }).format(new Date(`${day}T00:00:00Z`));
  const there = spanIn(zone, from, until ?? from, dated);
  const here = spanIn(reader, from, until ?? from, dated);
  const { yours, hours, oneDay, twoDays, moment } = ALOUD[language];
  const theirs = until == null ? moment(there.day, there.from, end) : hours(there);
  const own =
    until == null
      ? moment(here.day, here.from, end)
      : here.day === here.lastDay
        ? oneDay(here)
        : twoDays(here);

  return `${[zoneSaid(zone, from, language), capital(theirs), yours, capital(own)].join('. ')}.`;
}
