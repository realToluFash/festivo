import { SAMPLE_NAME } from '../createOrg/CreateWalk.ts';

/** Whether founding shows the Terms line: `unpublished` while /terms says the Terms are not published yet (sc-150305); `changed`, `missing` and `refused` are sc-158263's press that did not accept the Terms in force. */
export type TermsMode = 'line' | 'unpublished' | 'changed' | 'missing' | 'refused';

const MODES: readonly TermsMode[] = ['line', 'unpublished', 'changed', 'missing', 'refused'];

export function termsModeOf(raw: string | undefined): TermsMode | null {
  if (raw === 'long') return 'line';

  return MODES.find((mode) => mode === raw) ?? null;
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

/** What a founding screen tells a press the API refused with 409 because it did not accept the Terms in force (sc-158263, pm's words). */
export const REFUSED_WORDS =
  'Nothing was created. Creating your organisation accepts Soirely’s Terms, so check them, then try again.';

/** The [pt] proposal for the board's Portuguese frame, for the linguist to settle. */
export const REFUSED_WORDS_PT =
  'Não foi criado nada. Ao criar a sua organização aceita os Termos da Soirely, por isso consulte-os e tente de novo.';

/** A founding screen's Terms: whether the line shows, whether the refusal's words show over it, and whether the next press is refused (sc-158263). */
export interface TermsAsk {
  line: boolean;
  told: boolean;
  refuses: boolean;
}

/** `changed` shows older Terms and `missing` none, its read of /terms having failed, so their first press is refused; `refused` opens after that press. Without ?terms= the line shows. */
export function termsAskOf(mode: TermsMode | null): TermsAsk {
  return {
    line: mode !== 'unpublished' && mode !== 'missing',
    told: mode === 'refused',
    refuses: mode === 'changed' || mode === 'missing',
  };
}

/** The screen once a press is answered: null when it founds; a refused press founds nothing and leaves the line, with the words over it, and the next press founds. */
export function termsRefusal(ask: TermsAsk): TermsAsk | null {
  return ask.refuses ? { line: true, told: true, refuses: false } : null;
}

/** A press takes the words away until it is answered. */
export function termsPressed(ask: TermsAsk): TermsAsk {
  return { ...ask, told: false };
}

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
