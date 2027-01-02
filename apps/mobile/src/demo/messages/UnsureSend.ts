import en from '../../i18n/locales/en.json';
import es from '../../i18n/locales/es.json';
import fr from '../../i18n/locales/fr.json';
import pt from '../../i18n/locales/pt.json';
import { attemptChannels } from './attemptChannels.ts';
import type { Draft } from './MessagesModel.ts';
import { LEFT_AFTER_SLOW_CHECK, slowSettled } from './SlowCountdown.ts';
import type { Language } from './Unconfirmed.ts';
import { UNSURE_SCHEDULE_WORDS, type UnsureSchedule, scheduleLost } from './UnsureSchedule.ts';

export const UNSURE_SEND_STATES = [
  'sendUnsure',
  'sendUnsureStill',
  'sendUnsureSent',
  'sendUnsureNobody',
  'sendUnsureRefused',
  'sendUnsureRefusedQuiet',
  'sendUnsureRefusedQuietEs',
  'sendUnsureNoAccess',
  'sendUnsureEmailOnly',
  'sendUnsureReopened',
  'sendUnsureReopenedWaiting',
  'sendUnsureReopenedStill',
  'sendUnsureEs',
  'sendUnsureFr',
  'sendUnsurePt',
] as const;

export type UnsureSendState = (typeof UNSURE_SEND_STATES)[number];

export type SendFinds = 'countdown' | 'sent' | 'nobody' | 'nothing' | 'refused' | 'noAccess';

export interface UnsureLook {
  lookIn?: number;
  tries: number;
  language: Language;
}

export interface UnsureSend extends UnsureLook {
  finds: SendFinds;
  /** sc-224837: Soirely said the time to cancel had passed, so it has the message. */
  closed?: true;
  at?: undefined;
}

/** A Send (sc-203546), or with `at` a Schedule for then (sc-219202). */
export type Unsure = UnsureSend | UnsureSchedule;

export const LOOK_SECONDS = 2;
export const FOUND_AT_SECONDS = 6;

export const UNSURE_SEND_WORDS: Record<
  Language,
  Record<'status' | 'still' | 'check' | 'checking', string>
> = {
  en: {
    status: 'We could not confirm whether Soirely accepted your message.',
    still: 'We still cannot confirm whether Soirely accepted your message.',
    check: 'Check status',
    checking: 'Checking message status…',
  },
  es: {
    status: 'No se ha podido confirmar si Soirely ha aceptado su mensaje.',
    still: 'Aún no se puede confirmar si Soirely ha aceptado su mensaje.',
    check: 'Comprobar estado',
    checking: 'Comprobando el estado del mensaje…',
  },
  fr: {
    status: 'Nous n’avons pas pu vérifier si Soirely a accepté votre message.',
    still: 'Nous ne savons toujours pas si Soirely a accepté votre message.',
    check: 'Vérifier le statut',
    checking: 'Vérification du statut du message…',
  },
  pt: {
    status: 'Não foi possível confirmar se a Soirely aceitou a sua mensagem.',
    still: 'Ainda não é possível confirmar se a Soirely aceitou a sua mensagem.',
    check: 'Verificar estado',
    checking: 'A verificar o estado da mensagem…',
  },
};

export const CLOSED_UNREAD =
  'Your message can no longer be cancelled. We could not load its status.';

export const REFUSED_WORDS: Record<Language, string> = {
  en: en.eventMessages.failRefused,
  es: es.eventMessages.failRefused,
  fr: fr.eventMessages.failRefused,
  pt: pt.eventMessages.failRefused,
};

export const UNSURE_SEND_BOARDS: Record<UnsureSendState, readonly [string, string]> = {
  sendUnsure: [
    'the check, the answer to Send lost, still counting',
    'Send waits, then We could not confirm…; Check status finds Sending in 6…, with Cancel',
  ],
  sendUnsureStill: [
    'the check, send unconfirmed, nothing found',
    'Check status cannot tell and is offered again; the second finds it sent',
  ],
  sendUnsureSent: [
    'the check, send unconfirmed, then it went',
    'Check status opens the sent message, with Who it reached',
  ],
  sendUnsureNobody: [
    'the check, send unconfirmed, then nobody matched',
    'Check status opens what Soirely recorded: no guest matched, so it sent nothing',
  ],
  sendUnsureRefused: [
    'the check, send unconfirmed, then never accepted',
    'Not sent. Try again in a moment.; Send, Later… and Change it are back, the message kept',
  ],
  sendUnsureRefusedQuiet: [
    'the check in quiet hours, the answer to Send lost, then never accepted',
    'Press Send, then Check status; the 09:00 line comes back and Not sent. Try again in a moment. is in view. On a tablet on its side at text size 1.35 and up, To, the check and the message box scroll as one page',
  ],
  sendUnsureRefusedQuietEs: [
    'the check in quiet hours, never accepted, the refusal in Spanish',
    'The same steps; No enviado. Inténtelo de nuevo en un momento. is in view, whole',
  ],
  sendUnsureNoAccess: [
    'the check, send unconfirmed, access gone',
    'Check status opens You do not have access to this, with nothing of the message',
  ],
  sendUnsureEmailOnly: [
    'the check at 0 credits in quiet hours, the answer to Send by email only lost',
    'Press Send by email only; the three ticks stay, the wait until 09:00 goes, and Check status finds it going by Email',
  ],
  sendUnsureReopened: [
    'Messages after the app was closed on an unconfirmed send',
    'Its row says We could not confirm…; it opens on the kept check, and Check status cannot tell yet',
  ],
  sendUnsureReopenedWaiting: [
    'Messages after the app was closed while Send waited',
    'The same row and check; nothing is sent again, and Check status finds Sending in 6…',
  ],
  sendUnsureReopenedStill: [
    'Messages after the app was closed on a check that could not tell',
    'Its row says We still cannot confirm…; Check status is offered again and finds it sent',
  ],
  sendUnsureEs: [
    'the check, send unconfirmed, in Spanish',
    'No se ha podido confirmar…; Comprobar estado, then Aún no se puede confirmar…',
  ],
  sendUnsureFr: [
    'the check, send unconfirmed, in French',
    'Nous n’avons pas pu vérifier…; Vérifier le statut, then Nous ne savons toujours pas…',
  ],
  sendUnsurePt: [
    'the check, send unconfirmed, in Portuguese',
    'Não foi possível confirmar…; Verificar estado, then Ainda não é possível confirmar…',
  ],
};

export interface Opens {
  opens: 'check' | 'waiting' | 'unsure';
  finds: SendFinds;
  tries?: number;
  language?: Language;
  reopened?: true;
}

const OPENS: Record<UnsureSendState, Opens> = {
  sendUnsure: { opens: 'waiting', finds: 'countdown' },
  sendUnsureStill: { opens: 'unsure', finds: 'nothing' },
  sendUnsureSent: { opens: 'unsure', finds: 'sent' },
  sendUnsureNobody: { opens: 'unsure', finds: 'nobody' },
  sendUnsureRefused: { opens: 'unsure', finds: 'refused' },
  sendUnsureRefusedQuiet: { opens: 'check', finds: 'refused' },
  sendUnsureRefusedQuietEs: { opens: 'check', finds: 'refused', language: 'es' },
  sendUnsureNoAccess: { opens: 'unsure', finds: 'noAccess' },
  sendUnsureEmailOnly: { opens: 'check', finds: 'countdown' },
  sendUnsureReopened: { opens: 'unsure', finds: 'nothing', reopened: true },
  sendUnsureReopenedWaiting: { opens: 'waiting', finds: 'countdown', reopened: true },
  sendUnsureReopenedStill: { opens: 'unsure', finds: 'sent', tries: 1, reopened: true },
  sendUnsureEs: { opens: 'unsure', finds: 'nothing', language: 'es' },
  sendUnsureFr: { opens: 'unsure', finds: 'nothing', language: 'fr' },
  sendUnsurePt: { opens: 'unsure', finds: 'nothing', language: 'pt' },
};

export function isUnsureSendState(state: string | null): state is UnsureSendState {
  return state != null && (UNSURE_SEND_STATES as readonly string[]).includes(state);
}

export function unsureSendDraft(state: UnsureSendState, check: Draft, answerIn: number): Draft {
  return unsureDraft(OPENS[state], check, answerIn);
}

export function unsureDraft(
  { opens, finds, tries = 0, language = 'en' }: Opens,
  check: Draft,
  answerIn: number,
): Draft {
  if (opens === 'unsure') return { ...check, unsure: { finds, tries, language } };

  return {
    ...check,
    loses: finds,
    losesIn: language,
    ...(opens === 'waiting' ? { going: 'waiting' as const, answerIn } : {}),
  };
}

export function opensReopened(state: UnsureSendState): boolean {
  return OPENS[state].reopened === true;
}

export function sendUnsure(draft: Draft): boolean {
  return draft.step === 'check' && draft.unsure != null;
}

export function looking(draft: Draft): boolean {
  return sendUnsure(draft) && draft.unsure?.lookIn != null;
}

/** The line in the check and its row; unless Soirely said it was too late to cancel, it claims neither that Soirely has the message nor that it does not. */
export function unsureLine(unsure: Unsure): string {
  if (unsure.lookIn != null) return UNSURE_SEND_WORDS[unsure.language].checking;
  if (unsure.at == null && unsure.closed === true) return CLOSED_UNREAD;
  const words = (unsure.at == null ? UNSURE_SEND_WORDS : UNSURE_SCHEDULE_WORDS)[unsure.language];

  return unsure.tries > 0 ? words.still : words.status;
}

/** sc-224837: too late to cancel, and what became of the message could not be read. */
export function closedUnread(draft: Draft): Draft {
  const { slow: _slow, ...rest } = draft;

  return { ...rest, unsure: { finds: 'sent', tries: 0, language: 'en', closed: true } };
}

export function answerLost(draft: Draft, finds: SendFinds): Draft {
  const { loses: _loses, losesIn: language = 'en', ...rest } = draft;

  return { ...rest, unsure: { finds, tries: 0, language } };
}

/** The app closed and opened again: a Send it never heard back from is unconfirmed, and a Check status under way is no longer running. */
export function afterReopen(draft: Draft): Draft {
  if (draft.unsure != null) {
    const { lookIn: _lookIn, ...unsure } = draft.unsure;

    return { ...draft, unsure };
  }
  if (draft.step !== 'check' || draft.going !== 'waiting') return draft;
  if (draft.chosen != null) return scheduleLost(draft);
  const { going: _going, answerIn: _answerIn, ...pressed } = draft;

  return answerLost(pressed, draft.loses ?? 'countdown');
}

export function lookedUp(draft: Draft): Draft {
  return draft.unsure == null || looking(draft)
    ? draft
    : { ...draft, unsure: { ...draft.unsure, lookIn: draft.slow?.seconds ?? LOOK_SECONDS } };
}

export function accessGone(draft: Draft): boolean {
  return draft.unsure?.finds === 'noAccess' && draft.unsure.lookIn === 1;
}

/** A second of a Check status, then what it found of the original attempt; it never makes another. */
export function lookTicked(draft: Draft, today: string, sendingSeconds: number): Draft {
  const { unsure, ...rest } = draft;
  if (unsure?.lookIn == null || unsure.at != null) return draft;
  if (unsure.lookIn > 1) return { ...rest, unsure: { ...unsure, lookIn: unsure.lookIn - 1 } };
  const { without: _without, ...kept } = rest;
  const { lookIn: _lookIn, ...stopped } = unsure;
  const attempt: Draft = { ...kept, channels: attemptChannels(draft), cancelled: false };

  if (draft.slow?.finds === 'unread')
    return {
      ...rest,
      slow: undefined,
      unsure: { ...stopped, finds: 'sent', tries: unsure.tries + 1, closed: true },
    };
  if (draft.slow != null)
    return slowSettled(attempt, { seconds: LEFT_AFTER_SLOW_CHECK, sendingSeconds });

  switch (unsure.finds) {
    case 'countdown':
      return { ...attempt, step: 'countdown', seconds: FOUND_AT_SECONDS };
    case 'sent':
      return { ...attempt, step: 'sent' };
    case 'nobody':
      return {
        ...attempt,
        step: 'scheduled',
        outcome: 'nobody',
        at: { date: today, time: draft.time },
      };
    case 'refused':
      return { ...kept, going: 'refused', refusedIn: unsure.language };
    case 'nothing':
      return { ...rest, unsure: { ...stopped, finds: 'sent', tries: unsure.tries + 1 } };
    case 'noAccess':
      return draft;
  }
}
