import type { HoursRow } from '@soirely/api-client';
import { formatWallDay, wallOfZoned } from '@soirely/domain';

import { type TimesDraft, recordedHints } from '../../kit/staffHours.ts';
import { clockAt } from '../../kit/myNight.ts';
import { RECOVERY_WORDS } from '../hoursRecovery/recoveryWords.ts';
import type { Speech } from '../replyBy/replyByWords.ts';
import type { Language } from '../writeToGuests/writeWords.ts';

/** sc-190515's copy of 29 Dec. The words sc-203599 has settled too are read from its demo, and all the others from the app's catalogue. */
const STORY = {
  en: {
    clockedOut:
      'A clock-out was recorded while you were editing. Review the latest times before saving.',
    unavailable: 'Recorded. Time unavailable.',
  },
  es: {
    clockedOut:
      'Se ha registrado la hora de salida mientras editaba. Revise las horas actualizadas antes de guardar.',
    unavailable: 'Salida fichada. Hora no disponible.',
  },
  fr: {
    clockedOut:
      'L’heure de départ a été enregistrée pendant votre modification. Vérifiez les heures mises à jour avant d’enregistrer.',
    unavailable: 'Départ pointé. Heure indisponible.',
  },
  pt: {
    clockedOut:
      'A hora de saída foi registada enquanto editava. Reveja as horas atualizadas antes de guardar.',
    unavailable: 'Saída registada. Hora indisponível.',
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

export function shiftLine({ t, locale }: Speech, row: HoursRow): string {
  const dayOf = (at: string) => wallOfZoned(at).slice(0, 10);
  const whole = (at: string) => `${formatWallDay(dayOf(at), locale)}, ${clockAt(at, locale)}`;
  const { job, startsAt, endsAt } = row;

  return t('staffHours.correctSub', {
    job,
    range: t('staffHours.range', {
      start: whole(startsAt),
      end: dayOf(startsAt) === dayOf(endsAt) ? clockAt(endsAt, locale) : whole(endsAt),
    }),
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
