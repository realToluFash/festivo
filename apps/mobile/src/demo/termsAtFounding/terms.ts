import { SAMPLE_NAME } from '../createOrg/CreateWalk.ts';

/** Whether founding shows the Terms line: `unpublished` while /terms says the Terms are not published yet (sc-150305). */
export type TermsMode = 'line' | 'unpublished';

export function termsModeOf(raw: string | undefined): TermsMode | null {
  return raw === 'line' || raw === 'long' ? 'line' : raw === 'unpublished' ? 'unpublished' : null;
}

/** The step 3 name for `?terms=long`: exactly the 100 characters step 1 lets through. */
export const NAME_100 =
  'Lumen Feiras, Congressos e Celebrações de Lisboa, do Porto e do Algarve para Empresas e Famílias Lda';

export function termsNameOf(raw: string | undefined): string {
  return raw === 'long' ? NAME_100 : SAMPLE_NAME;
}

/** What ?terms= asks of step 3, or null for the product's own walk. */
export function termsOf(raw: string | undefined): { mode: TermsMode; name: string } | null {
  const mode = termsModeOf(raw);

  return mode == null ? null : { mode, name: termsNameOf(raw) };
}

export const TERMS_WORDS = {
  creating: 'By creating ',
  yours: 'your organisation',
  accept: ', you accept Soirely’s ',
  terms: 'Terms',
  after: ' for it, including their Data Processing Agreement.',
} as const;

/** The [pt] proposal for the board's Portuguese frame, for the linguist to settle; the demo's words are English. */
export const TERMS_WORDS_PT = {
  creating: 'Ao criar ',
  yours: 'a sua organização',
  accept: ', aceita os ',
  terms: 'Termos',
  after: ' da Soirely para ela, incluindo o seu Acordo de Tratamento de Dados.',
} as const;

/** The name the sentence names, or null for "your organisation": Your organisation never names it (pm, #153042). */
export function termsName(name: string): string | null {
  const named = name.trim();

  return named === '' ? null : named;
}

/** The sentence as one string, as a screen reader hears it. */
export function termsSentence(
  name: string,
  words: typeof TERMS_WORDS | typeof TERMS_WORDS_PT = TERMS_WORDS,
): string {
  return `${words.creating}${termsName(name) ?? words.yours}${words.accept}${words.terms}${words.after}`;
}
