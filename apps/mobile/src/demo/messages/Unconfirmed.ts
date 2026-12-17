import type { Draft } from './MessagesModel.ts';

/** sc-185392: a follow-up's Cancel held past the app's wait, with no reread to say what happened, then each way it settles. */
export const UNCONFIRMED_STATES = [
  'unconfirmedCancelled',
  'unconfirmedReread',
  'unconfirmedWent',
  'unconfirmedEs',
  'unconfirmedFr',
  'unconfirmedPt',
] as const;

export type UnconfirmedState = (typeof UNCONFIRMED_STATES)[number];

export type Language = 'en' | 'es' | 'fr' | 'pt';

/** What settles it: Soirely's 204 arriving late, a reread confirming the cancel, a reread finding it went, or nothing, for the wording boards. */
export type SettledBy = 'answer' | 'reread' | 'went' | 'never';

export interface Unconfirmed {
  by: SettledBy;
  /** Seconds the status stays before what settles it arrives. */
  in: number;
  language: Language;
}

/** The approved status from l10n (sc-185392 #185433), until sc-185431 puts it in the catalogue. */
export const UNCONFIRMED_WORDS: Record<Language, string> = {
  en: 'We cannot yet confirm whether the message was cancelled.',
  es: 'Aún no podemos confirmar si se ha cancelado el mensaje.',
  fr: 'Nous ne savons pas encore si le message a été annulé.',
  pt: 'Ainda não é possível confirmar se a mensagem foi cancelada.',
};

export const UNCONFIRMED_SECONDS = 5;

const START: Record<UnconfirmedState, Unconfirmed> = {
  unconfirmedCancelled: { by: 'answer', in: UNCONFIRMED_SECONDS, language: 'en' },
  unconfirmedReread: { by: 'reread', in: UNCONFIRMED_SECONDS, language: 'en' },
  unconfirmedWent: { by: 'went', in: UNCONFIRMED_SECONDS, language: 'en' },
  unconfirmedEs: { by: 'never', in: 0, language: 'es' },
  unconfirmedFr: { by: 'never', in: 0, language: 'fr' },
  unconfirmedPt: { by: 'never', in: 0, language: 'pt' },
};

export function isUnconfirmedState(state: string): state is UnconfirmedState {
  return (UNCONFIRMED_STATES as readonly string[]).includes(state);
}

export function unconfirmedOf(state: UnconfirmedState): Unconfirmed {
  return START[state];
}

/** The wording boards open on the status; the three that settle open with Cancel held at "Sending in 1…". */
export function opensHeld(state: UnconfirmedState): boolean {
  return START[state].by !== 'never';
}

/** The status shows once the app's wait for the Cancel has run out, and until something confirms what happened. */
export function unconfirmedShown(draft: Draft): boolean {
  return draft.unconfirmed != null && draft.step === 'countdown' && draft.answerIn == null;
}

/** The Cancel's wait ran out with no answer: no countdown, no Cancel, nothing claimed. */
export function waitRanOut(draft: Draft): Draft {
  const { answerIn: _answerIn, ...rest } = draft;

  return { ...rest, seconds: 0 };
}

/** A second of the status; once settled it goes, and a later answer finds nothing left to settle. */
export function unconfirmedTicked(draft: Draft): Draft {
  const status = draft.unconfirmed;
  if (status == null || status.by === 'never') return draft;
  if (status.in > 1) return { ...draft, unconfirmed: { ...status, in: status.in - 1 } };
  const { unconfirmed: _unconfirmed, ...rest } = draft;

  return status.by === 'went'
    ? { ...rest, step: 'sent', notCancelled: 'went' }
    : { ...rest, step: 'write', cancelled: true };
}
