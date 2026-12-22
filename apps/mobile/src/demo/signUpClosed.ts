/** Nobody can create an account yet (sc-202137): Create an account, and any sign-up the server refuses, open this. */

export const CLOSED_LANGS = ['en', 'es', 'fr', 'pt'] as const;
export type ClosedLang = (typeof CLOSED_LANGS)[number];

export interface ClosedWords {
  title: string;
  body: string;
  pricing: string;
  /** The whole line is the link, so it is one target. */
  questions: string;
  signIn: string;
}

export const SUPPORT = 'support@soirely.com';

/** Proposed, the web demo's words; [bracketed] until l10n writes them. No date, no offer, nothing to fill in. */
export const CLOSED_WORDS: Record<ClosedLang, ClosedWords> = {
  en: {
    title: 'Soirely is not open yet',
    body: 'You can’t create an account for now. Pricing shows what each plan includes.',
    pricing: 'See Pricing',
    questions: `Questions? Email ${SUPPORT}`,
    signIn: 'Sign in',
  },
  es: {
    title: '[Soirely todavía no está abierto]',
    body: '[Por ahora no puedes crear una cuenta. En Precios verás qué incluye cada plan.]',
    pricing: '[Ver Precios]',
    questions: `[¿Tienes preguntas? Escribe a ${SUPPORT}]`,
    signIn: 'Iniciar sesión',
  },
  fr: {
    title: '[Soirely n’est pas encore ouvert]',
    body: '[Vous ne pouvez pas créer de compte pour le moment. La page Tarifs montre ce que comprend chaque formule.]',
    pricing: '[Voir les Tarifs]',
    questions: `[Des questions\u00a0? Écrivez à ${SUPPORT}]`,
    signIn: 'Se connecter',
  },
  pt: {
    title: '[O Soirely ainda não está aberto]',
    body: '[Por agora, não é possível criar uma conta. Em Preços pode ver o que cada plano inclui.]',
    pricing: '[Ver Preços]',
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

export type ClosedLink = 'pricing' | 'email';

/** What the demo says a link opens, as it opens nothing itself. */
export function closedLinkNote(link: ClosedLink, os: string): string {
  if (link === 'email') return `A new email to ${SUPPORT} opens in the phone’s mail app.`;

  return os === 'android'
    ? 'The web’s /pricing opens in a Chrome Custom Tab, in the app’s language.'
    : 'The web’s /pricing opens in Safari’s in-app browser, in the app’s language.';
}

export const CLOSED_PATH = '/demo/sign-up-closed';
