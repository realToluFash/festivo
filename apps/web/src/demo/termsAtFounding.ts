import { NEW_ORG } from './createOrg.ts';

/** Whether founding shows the Terms line: `unpublished` while /terms says the Terms are not published yet (sc-150305). */
export type TermsMode = 'line' | 'unpublished';

export function termsModeOf(raw: string | null): TermsMode | null {
  return raw === 'line' || raw === 'long' ? 'line' : raw === 'unpublished' ? 'unpublished' : null;
}

/** The step 3 name for `?terms=long`: exactly the 100 characters step 1 lets through. */
export const NAME_100 =
  'Lumen Feiras, Congressos e Celebrações de Lisboa, do Porto e do Algarve para Empresas e Famílias Lda';

export function termsNameOf(raw: string | null): string {
  return raw === 'long' ? NAME_100 : NEW_ORG.name;
}

/** The name the sentence names, or null for "your organisation": A few details never names it (pm, #153042). */
export function termsName(name: string): string | null {
  const named = name.trim();

  return named === '' ? null : named;
}

/** The sentence as one string, as a screen reader hears it. */
export function termsSentence(name: string): string {
  const named = termsName(name) ?? TERMS_WORDS.yours;

  return `${TERMS_WORDS.creating}${named}${TERMS_WORDS.accept}${TERMS_WORDS.terms}${TERMS_WORDS.after}`;
}

export const TERMS_WORDS = {
  creating: 'By creating ',
  yours: 'your organisation',
  accept: ', you accept Soirely’s ',
  terms: 'Terms',
  after: ' for it, including their Data Processing Agreement.',
  newTab: ' (opens in a new tab)',
} as const;

/** Where Terms goes in the demo: sc-28982's page, which stands in for /terms. */
export const TERMS_HREF = '/demo/terms';

const at = (create: string, terms: string) => `/demo/events?create=${create}&terms=${terms}`;

export const TERMS_AT_FOUNDING_PAGES: readonly {
  name: string;
  states: readonly { to: string; name: string }[];
}[] = [
  {
    name: 'Ready to create it? · step 3 alone, Back and Cancel close it',
    states: [
      { to: at('ready', 'line'), name: 'The Terms line over Create organisation' },
      { to: at('ready', 'long'), name: 'A 100-character name, wrapped' },
      { to: at('creating', 'line'), name: 'Creating…' },
      { to: at('limited', 'line'), name: 'Too many new organisations for now' },
      { to: at('failed', 'line'), name: 'Did not work, nothing created' },
      { to: at('ready', 'unpublished'), name: 'Terms not published yet: no line' },
      { to: '/demo/events?create=name-long', name: 'Step 1, over 100: refused as today' },
    ],
  },
  {
    name: 'A few details',
    states: [
      {
        to: '/demo/create-account?page=details&state=terms-typed',
        name: 'Founding, “Lumen Feiras” typed: the line names no organisation',
      },
      { to: '/demo/create-account?page=details', name: 'Founding, the name blank: the same line' },
      { to: '/demo/ways-in?page=details&state=accepted', name: 'An invitation accepted: no line' },
      {
        to: '/demo/ways-in?page=details&state=managedNone',
        name: 'Managed by Ire Events: no fields, no line',
      },
      {
        to: '/demo/create-account?page=details&state=terms-unpublished',
        name: 'Terms not published yet: no line',
      },
    ],
  },
];
