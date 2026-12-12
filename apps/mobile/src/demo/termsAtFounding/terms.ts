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

export type TermsInk = 'plain' | 'name' | 'terms';

/** One word of the line with any punctuation that must stay on its line, as the sibling pieces the app sets it in (a Text never nests). */
export type TermsUnit = readonly { text: string; ink: TermsInk }[];

/** The sentence cut into the units a wrapping row lays out: a unit ends after a space, so "Feiras," never leaves its comma at the start of the next line. */
export function termsUnits(
  name: string,
  words: typeof TERMS_WORDS | typeof TERMS_WORDS_PT = TERMS_WORDS,
): TermsUnit[] {
  const named = termsName(name);
  const pieces: { text: string; ink: TermsInk }[] = [
    { text: words.creating, ink: 'plain' },
    named == null ? { text: words.yours, ink: 'plain' } : { text: named, ink: 'name' },
    { text: words.accept, ink: 'plain' },
    { text: words.terms, ink: 'terms' },
    { text: words.after, ink: 'plain' },
  ];
  const units: { text: string; ink: TermsInk }[][] = [];
  let open: { text: string; ink: TermsInk }[] = [];

  for (const piece of pieces) {
    for (const token of piece.text.match(/\S*\s*/gu) ?? []) {
      if (token === '') continue;
      open.push({ text: token, ink: piece.ink });
      if (/\s$/u.test(token)) {
        units.push(open);
        open = [];
      }
    }
  }
  if (open.length > 0) units.push(open);

  return units;
}

export type AskedView = 'waiting' | 'founding';

/** Your organisation after asking to join (#154223): waiting until Start my own organisation instead withdraws the request, then the founding fields on the same step, as `complete-profile.tsx` swaps them; ?state=withdrawn opens on the fields. */
export function askedViewOf(state: string | undefined, withdrawn: unknown): AskedView | null {
  if (state === 'withdrawn') return 'founding';
  if (state !== 'waiting') return null;

  return withdrawn == null ? 'waiting' : 'founding';
}

/** Where Save and continue lands once it has founded the organisation. */
export const FOUNDED_LANDING = '/demo/today';
