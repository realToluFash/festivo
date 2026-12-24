import { RESOURCES } from '../i18n/index.ts';

export const UNCONFIRMED_GROUP = 'A follow-up’s Cancel not yet confirmed (sc-203924)';

export const UNCONFIRMED_STATES = [
  { key: 'unconfirmed', name: 'Not yet confirmed: the conversation and its row' },
  { key: 'unconfirmedCancelled', name: 'Not yet confirmed, then Soirely’s late answer: cancelled' },
  { key: 'unconfirmedReread', name: 'Not yet confirmed, then a reread finds it cancelled' },
  { key: 'unconfirmedWent', name: 'Not yet confirmed, then it went' },
  {
    key: 'unconfirmedEarly',
    name: 'Cancel at 9: the countdown resumes, then not yet confirmed, then cancelled',
  },
  { key: 'unconfirmedEs', name: 'Not yet confirmed, in Spanish' },
  { key: 'unconfirmedFr', name: 'Not yet confirmed, in French' },
  { key: 'unconfirmedPt', name: 'Not yet confirmed, in Portuguese' },
] as const;

export type UnconfirmedState = (typeof UNCONFIRMED_STATES)[number]['key'];

export function isUnconfirmedState(state: string | null): state is UnconfirmedState {
  return UNCONFIRMED_STATES.some((one) => one.key === state);
}

export type Language = 'en' | 'es' | 'fr' | 'pt';

export interface Settles {
  by: 'cancelled' | 'went' | 'never';
  language: Language;
}

/** sc-185431's approved words; they move to the web's catalogue with the product's build. */
export const UNCONFIRMED_WORDS: Record<Language, string> = {
  en: 'We cannot yet confirm whether the message was cancelled.',
  es: 'Aún no podemos confirmar si se ha cancelado el mensaje.',
  fr: 'Nous ne savons pas encore si le message a été annulé.',
  pt: 'Ainda não é possível confirmar se a mensagem foi cancelada.',
};

export function unconfirmedRow(language: Language): string {
  return `${RESOURCES[language].eventMessages.followUp} · ${UNCONFIRMED_WORDS[language]}`;
}

/** The browser's wait for an answer to Cancel, which the ten seconds run through. */
export const WAIT_SECONDS = 5;
export const SETTLES_MS = 5000;

const never = (language: Language) => ({ left: 0, settles: { by: 'never', language } }) as const;

/** Where a state opens: with seconds left its Cancel is on its way, with none the status shows. */
export function unconfirmedOf(state: UnconfirmedState): { left: number; settles: Settles } {
  switch (state) {
    case 'unconfirmed':
      return never('en');
    case 'unconfirmedCancelled':
    case 'unconfirmedReread':
      return { left: 1, settles: { by: 'cancelled', language: 'en' } };
    case 'unconfirmedWent':
      return { left: 1, settles: { by: 'went', language: 'en' } };
    case 'unconfirmedEarly':
      return { left: 9, settles: { by: 'cancelled', language: 'en' } };
    case 'unconfirmedEs':
      return never('es');
    case 'unconfirmedFr':
      return never('fr');
    case 'unconfirmedPt':
      return never('pt');
  }
}
