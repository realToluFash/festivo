import type { Language } from './addingGuestsWords.ts';

/** Not a soft hyphen: iOS breaks a word that has one by its own rules, elsewhere in it. */
const LINE_ENDS = '-\n';

/** Where the linguist lets a word break that is wider than a whole line (#221031 and #221810 on sc-217228). */
const BREAKS: Readonly<Record<Language, readonly string[]>> = {
  en: ['uncon|firmed', 'compan|ion'],
  es: ['compro|bado', 'compro|bando', 'acompa|ñante', 'confir|marse', 'guar|dado'],
  fr: ['accompa|gnant', 'vérifi|cation'],
  pt: ['acompa|nhante', 'confir|mação', 'verifi|cação', 'conse|guiu'],
};

/** A word too wide for any line, ended where it may be, or as it is where no break is agreed. */
export function syllabled(language: Language, word: string): string {
  const lower = word.toLocaleLowerCase(language);
  for (const one of BREAKS[language]) {
    const at = lower.indexOf(one.replace('|', ''));
    if (at === -1) continue;
    const end = at + one.indexOf('|');

    return `${word.slice(0, end)}${LINE_ENDS}${word.slice(end)}`;
  }

  return word;
}
