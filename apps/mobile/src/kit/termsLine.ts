import type { TFunction } from 'i18next';

export type TermsInk = 'plain' | 'name' | 'terms';

export type TermsPiece = { text: string; ink: TermsInk };

/** One word of the line with any punctuation that must stay on its line: a Text never nests, so the words are siblings in a wrapping row. */
export type TermsUnit = readonly TermsPiece[];

const NAME = '\uE000';
const TERMS = '\uE001';

/** sc-150522's line in the shown language, cut where the name and Terms sit: with no name it reads "your organisation" (pm, #153042). */
export function termsPieces(t: TFunction, name: string | null): TermsPiece[] {
  const sentence =
    name == null
      ? t('createOrganisation.termsLineYours', { terms: TERMS })
      : t('createOrganisation.termsLine', { organisation: NAME, terms: TERMS });
  const pieces: TermsPiece[] = [];

  for (const part of sentence.split(new RegExp(`(${NAME}|${TERMS})`, 'u'))) {
    if (part === NAME) pieces.push({ text: name ?? '', ink: 'name' });
    else if (part === TERMS) pieces.push({ text: t('createOrganisation.termsWord'), ink: 'terms' });
    else if (part !== '') pieces.push({ text: part, ink: 'plain' });
  }

  return pieces;
}

/** The sentence as a screen reader hears it. */
export function termsSpoken(pieces: readonly TermsPiece[]): string {
  return pieces.map((piece) => piece.text).join('');
}

/** The pieces cut into the units a wrapping row lays out: a unit ends after a space, so a comma never starts a line. */
export function termsUnits(pieces: readonly TermsPiece[]): TermsUnit[] {
  const units: TermsPiece[][] = [];
  let open: TermsPiece[] = [];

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

/** The web's /terms in the app's language (sc-29938, "Decided, 8 Nov 2026"). */
export function termsAddress(webBase: string, language: string): string {
  return `${webBase}/terms?lang=${encodeURIComponent(language)}`;
}
