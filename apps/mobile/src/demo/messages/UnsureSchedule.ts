import en from '../../i18n/locales/en.json';
import es from '../../i18n/locales/es.json';
import fr from '../../i18n/locales/fr.json';
import pt from '../../i18n/locales/pt.json';
import type { Draft, Moment } from './MessagesModel.ts';
import { CANCELLED_AT, DAYS, FINISHED_AT, SCHEDULE_AT, SOIRELY } from './MessagesSample.ts';
import { W } from './MessagesWords.ts';
import { CHANGED_BY } from './ScheduledSave.ts';
import type { Language } from './Unconfirmed.ts';
import type { UnsureLook } from './UnsureSend.ts';
import { attemptChannels } from './attemptChannels.ts';

export const UNSURE_SCHEDULE_STATES = [
  'scheduleUnsure',
  'scheduleUnsureStill',
  'scheduleUnsureSent',
  'scheduleUnsureCancelled',
  'scheduleUnsureNobody',
  'scheduleUnsureTooLate',
  'scheduleUnsureFinished',
  'scheduleUnsureRefused',
  'scheduleUnsureRefusedPast',
  'scheduleOffline',
  'scheduleUnsureNoAccess',
  'scheduleUnsureReopened',
  'scheduleUnsureReopenedWaiting',
  'scheduleUnsureReopenedStill',
  'scheduleUnsureReopenedStillPt',
  'scheduleUnsureEs',
  'scheduleUnsureFr',
  'scheduleUnsurePt',
] as const;

export type UnsureScheduleState = (typeof UNSURE_SCHEDULE_STATES)[number];

export type ScheduleFinds =
  | 'scheduled'
  | 'sent'
  | 'cancelled'
  | 'nobody'
  | 'tooLate'
  | 'finished'
  | 'nothing'
  | 'refused'
  | 'noAccess';

export interface UnsureSchedule extends UnsureLook {
  finds: ScheduleFinds;
  at: Moment;
}

/** What the demo answers the next Schedule with: offline before it left, or lost, with what Check status then finds. */
export interface ScheduleGoes {
  finds: ScheduleFinds | 'offline';
  language: Language;
}

export const UNSURE_SCHEDULE_WORDS: Record<
  Language,
  Record<'status' | 'still' | 'dateAndTime' | 'zone', string>
> = {
  en: {
    status: 'We could not confirm whether Soirely scheduled your message.',
    still: 'We still cannot confirm whether Soirely scheduled your message.',
    dateAndTime: en.eventMessages.dateAndTime,
    zone: W.londonTime,
  },
  es: {
    status: 'No se ha podido confirmar si Soirely ha programado su mensaje.',
    still: 'Aún no se puede confirmar si Soirely ha programado su mensaje.',
    dateAndTime: es.eventMessages.dateAndTime,
    zone: 'hora de Londres',
  },
  fr: {
    status: 'Nous n’avons pas pu vérifier si Soirely a programmé votre message.',
    still: 'Nous ne savons toujours pas si Soirely a programmé votre message.',
    dateAndTime: fr.eventMessages.dateAndTime,
    zone: 'heure de Londres',
  },
  pt: {
    status: 'Não foi possível confirmar se a Soirely agendou a sua mensagem.',
    still: 'Ainda não se sabe se a Soirely agendou a sua mensagem.',
    dateAndTime: pt.eventMessages.dateAndTime,
    zone: 'hora de Londres',
  },
};

export const UNSURE_SCHEDULE_BOARDS: Record<UnsureScheduleState, readonly [string, string]> = {
  scheduleUnsure: [
    'when it goes, the answer to Schedule lost',
    'Press Schedule: it greys, then the check says We could not confirm…, with the chosen time; Check status opens the Scheduled message. Cancel or Now while it waits shows the check greyed',
  ],
  scheduleUnsureStill: [
    'the check, schedule unconfirmed, nothing found',
    'Check status cannot tell and is offered again; the second finds it scheduled',
  ],
  scheduleUnsureSent: [
    'the check, schedule unconfirmed, then it went',
    'Check status opens the same message, sent at its time',
  ],
  scheduleUnsureCancelled: [
    'the check, schedule unconfirmed, then cancelled',
    'Check status opens the same message, Cancelled by Bisi Okafor',
  ],
  scheduleUnsureNobody: [
    'the check, schedule unconfirmed, then nobody matched',
    'Check status opens what Soirely recorded: no guest matched, so it sent nothing',
  ],
  scheduleUnsureTooLate: [
    'the check, schedule unconfirmed, then too late',
    'Check status opens the same message, not resumed or restored within 48 hours',
  ],
  scheduleUnsureFinished: [
    'the check, schedule unconfirmed, then the event finished',
    'Check status opens the same message, cancelled by Soirely before it was due',
  ],
  scheduleUnsureRefused: [
    'the check, schedule unconfirmed, then never accepted',
    'Not scheduled for…; Send, Later… and Change it are back, and Later… opens on the chosen time',
  ],
  scheduleUnsureRefusedPast: [
    'the check, schedule never accepted, its time now too soon',
    'After Check status, Later… opens on the chosen time with both boxes and the rule in red; Schedule sends nothing until they are valid',
  ],
  scheduleOffline: [
    'when it goes, offline before Schedule could leave',
    'Press Schedule: the check says Not scheduled for…, Check your connection, with no Check status; Later… opens on the chosen time, and Schedule then goes',
  ],
  scheduleUnsureNoAccess: [
    'the check, schedule unconfirmed, access gone',
    'Check status opens You do not have access to this, with nothing of the message',
  ],
  scheduleUnsureReopened: [
    'Messages after the app was closed on an unconfirmed schedule',
    'Its row says We could not confirm…; it opens on the kept check and time, and Check status cannot tell yet',
  ],
  scheduleUnsureReopenedWaiting: [
    'Messages after the app was closed while Schedule waited',
    'The same row and check; nothing is scheduled again, and Check status finds it scheduled',
  ],
  scheduleUnsureReopenedStill: [
    'Messages after the app was closed on a schedule check that could not tell',
    'Its row says We still cannot confirm…; Check status is offered again and finds it scheduled',
  ],
  scheduleUnsureReopenedStillPt: [
    'the same row, still unconfirmed, in Portuguese',
    'Ainda não se sabe se a Soirely agendou a sua mensagem., in the row and in its check',
  ],
  scheduleUnsureEs: [
    'the check, schedule unconfirmed, in Spanish',
    'No se ha podido confirmar…; Comprobar estado, then Aún no se puede confirmar…',
  ],
  scheduleUnsureFr: [
    'the check, schedule unconfirmed, in French',
    'Nous n’avons pas pu vérifier…; Vérifier le statut, then Nous ne savons toujours pas…',
  ],
  scheduleUnsurePt: [
    'the check, schedule unconfirmed, in Portuguese',
    'Não foi possível confirmar…; Verificar estado, then Ainda não se sabe…',
  ],
};

interface Opens {
  opens: 'sheet' | 'waiting' | 'unsure';
  finds: ScheduleFinds | 'offline';
  at?: Moment;
  tries?: number;
  language?: Language;
  reopened?: true;
}

const DUE_TODAY: Moment = { date: DAYS.today, time: '09:00' };

const OPENS: Record<UnsureScheduleState, Opens> = {
  scheduleUnsure: { opens: 'sheet', finds: 'scheduled' },
  scheduleUnsureStill: { opens: 'unsure', finds: 'nothing' },
  scheduleUnsureSent: { opens: 'unsure', finds: 'sent', at: DUE_TODAY },
  scheduleUnsureCancelled: { opens: 'unsure', finds: 'cancelled' },
  scheduleUnsureNobody: { opens: 'unsure', finds: 'nobody', at: DUE_TODAY },
  scheduleUnsureTooLate: {
    opens: 'unsure',
    finds: 'tooLate',
    at: { date: DAYS.tooLate, time: '09:00' },
  },
  scheduleUnsureFinished: { opens: 'unsure', finds: 'finished' },
  scheduleUnsureRefused: { opens: 'unsure', finds: 'refused' },
  scheduleUnsureRefusedPast: {
    opens: 'unsure',
    finds: 'refused',
    at: { date: DAYS.today, time: '09:45' },
  },
  scheduleOffline: { opens: 'sheet', finds: 'offline' },
  scheduleUnsureNoAccess: { opens: 'unsure', finds: 'noAccess' },
  scheduleUnsureReopened: { opens: 'unsure', finds: 'nothing', reopened: true },
  scheduleUnsureReopenedWaiting: { opens: 'waiting', finds: 'scheduled', reopened: true },
  scheduleUnsureReopenedStill: { opens: 'unsure', finds: 'scheduled', tries: 1, reopened: true },
  scheduleUnsureReopenedStillPt: {
    opens: 'unsure',
    finds: 'scheduled',
    tries: 1,
    language: 'pt',
    reopened: true,
  },
  scheduleUnsureEs: { opens: 'unsure', finds: 'nothing', language: 'es' },
  scheduleUnsureFr: { opens: 'unsure', finds: 'nothing', language: 'fr' },
  scheduleUnsurePt: { opens: 'unsure', finds: 'nothing', language: 'pt' },
};

export function isUnsureScheduleState(state: string | null): state is UnsureScheduleState {
  return state != null && (UNSURE_SCHEDULE_STATES as readonly string[]).includes(state);
}

export function unsureScheduleOpens(
  state: UnsureScheduleState,
  check: Draft,
  answerIn: number,
): { draft: Draft; when: boolean; reopened: boolean } {
  const { opens, finds, at = SCHEDULE_AT, tries = 0, language = 'en', reopened } = OPENS[state];
  const ready: Draft = { ...check, scheduleGoes: { finds, language } };
  const pressed = opens === 'sheet' ? ready : schedulePressed(ready, at, answerIn);
  const draft = opens === 'unsure' ? scheduleLost(pressed, tries) : pressed;

  return { draft, when: opens === 'sheet', reopened: reopened === true };
}

/** Offline, the request never leaves: a known failure at once, with the draft and the time kept. */
export function schedulePressed(draft: Draft, at: Moment, answerIn: number): Draft {
  if (draft.scheduleGoes?.finds !== 'offline')
    return { ...draft, chosen: at, going: 'waiting', answerIn };
  const { scheduleGoes: _goes, ...rest } = draft;

  return { ...rest, chosen: at, going: 'offline' };
}

export function scheduleWaits(draft: Draft): boolean {
  return draft.step === 'check' && draft.going === 'waiting' && draft.chosen != null;
}

export function scheduleLost(draft: Draft, tries = 0): Draft {
  const { scheduleGoes, chosen, going: _going, answerIn: _answerIn, ...rest } = draft;
  if (scheduleGoes == null || scheduleGoes.finds === 'offline' || chosen == null) return draft;
  const { finds, language } = scheduleGoes;

  return { ...rest, unsure: { finds, at: chosen, tries, language } };
}

/** The time under the check while its Schedule is unanswered or unconfirmed; it never says the message is scheduled. */
export function chosenShown(draft: Draft): { at: Moment; language: Language } | null {
  if (draft.unsure?.at != null) return { at: draft.unsure.at, language: draft.unsure.language };

  return scheduleWaits(draft) && draft.chosen != null
    ? { at: draft.chosen, language: draft.scheduleGoes?.language ?? 'en' }
    : null;
}

/** A second of a Check status, then the original schedule's own record as it stands now; it never makes another. */
export function scheduleLookTicked(draft: Draft, unsure: UnsureSchedule): Draft {
  const { unsure: _unsure, ...rest } = draft;
  if (unsure.lookIn == null) return draft;
  if (unsure.lookIn > 1) return { ...rest, unsure: { ...unsure, lookIn: unsure.lookIn - 1 } };
  const { lookIn: _lookIn, ...stopped } = unsure;
  const { at } = unsure;
  const record: Draft = {
    ...rest,
    channels: attemptChannels(draft),
    cancelled: false,
    at,
    step: 'scheduled',
    time: '',
  };

  switch (unsure.finds) {
    case 'scheduled':
      return record;
    case 'sent':
      return { ...record, step: 'sent', outcome: 'sent', time: at.time };
    case 'nobody':
      return { ...record, outcome: 'nobody' };
    case 'tooLate':
      return { ...record, outcome: 'tooLate' };
    case 'cancelled':
      return {
        ...record,
        step: 'cancelled',
        cancelledBy: CHANGED_BY,
        cancelledAt: CANCELLED_AT,
        time: CANCELLED_AT,
      };
    case 'finished':
      return {
        ...record,
        step: 'cancelled',
        cancelledBy: SOIRELY,
        cancelledAt: FINISHED_AT,
        time: FINISHED_AT,
        finished: true,
      };
    case 'refused':
      return { ...rest, chosen: at, going: 'refused' };
    case 'nothing':
      return { ...rest, unsure: { ...stopped, finds: 'scheduled', tries: unsure.tries + 1 } };
    case 'noAccess':
      return draft;
  }
}
