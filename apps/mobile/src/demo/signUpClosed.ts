/** Nobody can create an account yet (sc-202137): Create an account, and any sign-up the server refuses, open this. */

export const CLOSED_LANGS = ['en', 'es', 'fr', 'pt'] as const;
export type ClosedLang = (typeof CLOSED_LANGS)[number];

export interface ClosedWords {
  title: string;
  body: string;
  /** The whole line is the link, so it is one target. */
  questions: string;
  signIn: string;
}

export const SUPPORT = 'support@soirely.com';

/** Proposed; [bracketed] until l10n writes them. The web's page also links Pricing; the app never links to plans or prices (sc-3948). */
export const CLOSED_WORDS: Record<ClosedLang, ClosedWords> = {
  en: {
    title: 'Soirely is not open yet',
    body: 'You can’t create an account for now.',
    questions: `Questions? Email ${SUPPORT}`,
    signIn: 'Sign in',
  },
  es: {
    title: '[Soirely todavía no está abierto]',
    body: '[Por ahora no puedes crear una cuenta.]',
    questions: `[¿Tienes preguntas? Escribe a ${SUPPORT}]`,
    signIn: 'Iniciar sesión',
  },
  fr: {
    title: '[Soirely n’est pas encore ouvert]',
    body: '[Vous ne pouvez pas créer de compte pour le moment.]',
    questions: `[Des questions\u00a0? Écrivez à ${SUPPORT}]`,
    signIn: 'Se connecter',
  },
  pt: {
    title: '[O Soirely ainda não está aberto]',
    body: '[Por agora, não é possível criar uma conta.]',
    questions: `[Tem perguntas? Escreva para ${SUPPORT}]`,
    signIn: 'Iniciar sessão',
  },
};

/** The board's language, or the app's own when the address names none. */
export function closedLang(asked: string | undefined, app: string): ClosedLang {
  return (
    CLOSED_LANGS.find((one) => one === asked) ?? CLOSED_LANGS.find((one) => one === app) ?? 'en'
  );
}

/** What the demo says the address opens, as it opens nothing itself. */
export const EMAIL_NOTE = `A new email to ${SUPPORT} opens in the device’s mail app.`;

export const CLOSED_PATH = '/demo/sign-up-closed';

/** Sign in from the closed screen, still going on to `after`: a join link says you come back to it. */
export function signInFromClosed(after: string | undefined) {
  return after
    ? (`/demo/sign-in?after=${encodeURIComponent(after)}` as const)
    : ('/demo/sign-in' as const);
}

export function closedPath(after: string | undefined) {
  return after ? (`${CLOSED_PATH}?after=${encodeURIComponent(after)}` as const) : CLOSED_PATH;
}
