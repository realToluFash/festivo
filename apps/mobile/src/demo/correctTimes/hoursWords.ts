import type { HoursRow } from '@soirely/api-client';
import { formatWallDay, wallOfZoned } from '@soirely/domain';

import { hoursWords } from '../../kit/shiftClock.ts';
import { type TimesDraft, recordedHints } from '../../kit/staffHours.ts';
import { clockAt } from '../../kit/myNight.ts';
import { RECOVERY_WORDS } from '../hoursRecovery/recoveryWords.ts';
import { longDay } from '../replyBy/replyByLines.ts';
import type { Speech } from '../replyBy/replyByWords.ts';
import type { Language } from '../writeToGuests/writeWords.ts';

/** sc-190515's copy of 29 and 30 Dec. The words sc-203599 has settled too are read from its demo, and all the others from the app's catalogue. */
const STORY = {
  en: {
    clockedOut:
      'A clock-out was recorded while you were editing. Review the latest times before saving.',
    unavailable: 'Recorded. Time unavailable.',
    onDays: 'shifts on {{count}} days',
    correctShift: 'Correct times, {{name}}, {{day}}, {{start}} to {{end}}',
  },
  es: {
    clockedOut:
      'Se ha registrado la hora de salida mientras editaba. Revise las horas actualizadas antes de guardar.',
    unavailable: 'Salida fichada. Hora no disponible.',
    onDays: 'turnos en {{count}} días',
    correctShift: 'Corregir horas, {{name}}, {{day}}, de {{start}} a {{end}}',
  },
  fr: {
    clockedOut:
      'L’heure de départ a été enregistrée pendant votre modification. Vérifiez les heures mises à jour avant d’enregistrer.',
    unavailable: 'Départ pointé. Heure indisponible.',
    onDays: 'services sur {{count}} jours',
    correctShift: 'Corriger les heures, {{name}}, {{day}}, de {{start}} à {{end}}',
  },
  pt: {
    clockedOut:
      'A hora de saída foi registada enquanto editava. Reveja as horas atualizadas antes de guardar.',
    unavailable: 'Saída registada. Hora indisponível.',
    onDays: 'turnos em {{count}} dias',
    correctShift: 'Corrigir horas, {{name}}, {{day}}, das {{start}} às {{end}}',
  },
} as const;

/** The API's own refusal of a manager's own shift, `staff.hours_own`. */
const OWN_SHIFT = {
  en: 'Somebody else who manages staff for this event has to correct your times.',
  es: 'Sus horas tiene que corregirlas otra persona que gestione el personal de este evento.',
  fr: 'Vos heures doivent être corrigées par une autre personne qui gère le personnel de cet événement.',
  pt: 'As suas horas têm de ser corrigidas por outra pessoa que gira a equipa deste evento.',
} as const;

export function wordsIn(language: Language) {
  const { unconfirmed, loadFailed, leaveTitle, leaveLine, stay, leave } = RECOVERY_WORDS[language];

  return {
    ...STORY[language],
    ownShift: OWN_SHIFT[language],
    unconfirmed,
    loadFailed,
    leaveTitle,
    leaveLine,
    stay,
    leave,
  };
}

/** No line ends on a number whose word starts the next. */
export const withItsWord = (words: string) => words.replace(/(\d) (?=\p{L})/gu, '$1\u00a0');

const dayOf = (at: string) => wallOfZoned(at).slice(0, 10);
const dayAndClock = ({ locale }: Speech, at: string) =>
  `${formatWallDay(dayOf(at), locale)}, ${clockAt(at, locale)}`;

/** Its end names its day where that is not the day it starts on. */
const endWords = (speech: Speech, { startsAt, endsAt }: HoursRow) =>
  dayOf(startsAt) === dayOf(endsAt) ? clockAt(endsAt, speech.locale) : dayAndClock(speech, endsAt);

export function shiftLine(speech: Speech, row: HoursRow): string {
  const { t } = speech;

  return t('staffHours.correctSub', {
    job: row.job,
    range: t('staffHours.range', {
      start: dayAndClock(speech, row.startsAt),
      end: endWords(speech, row),
    }),
  });
}

export function scheduledLine(speech: Speech, row: HoursRow): string {
  const { t, locale } = speech;

  return t('staffHours.scheduledFact', {
    range: t('staffHours.range', {
      start: clockAt(row.startsAt, locale),
      end: endWords(speech, row),
    }),
    hours: hoursWords(t, row.scheduledMinutes).replaceAll(' ', '\u00a0'),
  });
}

export interface ShiftDay {
  day: string;
  rows: readonly HoursRow[];
}

/** Each shift under the day it starts on, the earliest day first. */
export function daysOf(rows: readonly HoursRow[]): ShiftDay[] {
  const days = [...new Set(rows.map(({ startsAt }) => dayOf(startsAt)))].sort();

  return days.map((day) => ({
    day,
    rows: rows.filter(({ startsAt }) => dayOf(startsAt) === day),
  }));
}

export function dayHeading(speech: Speech, day: string): string {
  const words = longDay(speech, day);

  return `${words.charAt(0).toLocaleUpperCase(speech.locale)}${words.slice(1)}`;
}

const filled = (words: string, values: Readonly<Record<string, string>>) =>
  words.replace(/\{\{(\w+)\}\}/gu, (_, name: string) => values[name] ?? '');

/** The Hours worked detail, ending in how many days the shifts start on where that is more than one. */
export function detailWords(
  { language }: Speech,
  rest: string | null,
  days: number,
): string | null {
  const onDays = days > 1 ? filled(STORY[language].onDays, { count: String(days) }) : null;
  const parts = [rest, onDays].filter((part) => part != null);

  return parts.length === 0 ? null : withItsWord(parts.join(' · '));
}

/** Correct times aloud: by name alone, unless that person has another shift on the page. */
export function correctSaid(speech: Speech, row: HoursRow, rows: readonly HoursRow[]): string {
  const { t, locale, language } = speech;
  const { name, staffId, startsAt, endsAt } = row;
  const theirs = rows.filter((other) => other.staffId === staffId);
  if (theirs.length === 1) return t('staffHours.correctLabel', { name });

  return filled(STORY[language].correctShift, {
    name,
    day: longDay(speech, dayOf(startsAt)),
    start: clockAt(startsAt, locale),
    end: clockAt(endsAt, locale),
  });
}

export function recordedLines(speech: Speech, row: HoursRow, unavailable: boolean) {
  const lines = recordedHints(speech.t, row, speech.locale);

  return unavailable ? { ...lines, out: wordsIn(speech.language).unavailable } : lines;
}

export type Side = 'in' | 'out';

export const dateAt = (draft: TimesDraft, side: Side) =>
  side === 'in' ? draft.inDate : draft.outDate;

export const timeAt = (draft: TimesDraft, side: Side) =>
  side === 'in' ? draft.inTime : draft.outTime;
