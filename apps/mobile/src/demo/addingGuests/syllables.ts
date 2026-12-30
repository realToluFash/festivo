import type { Language } from './addingGuestsWords.ts';

const SOFT_HYPHEN = '\u00ad';

/** Where the linguist lets a word break that is wider than a whole line (#221031 on sc-217228). */
const BREAKS: Readonly<Record<Language, readonly string[]>> = {
  en: ['uncon|firmed', 'compan|ion'],
  es: ['compro|bado', 'acompa|ñante', 'confir|marse', 'guar|dado'],
  fr: ['accompa|gnant', 'vérifi|cation'],
  pt: ['acompa|nhante', 'confir|mação', 'verifi|cação', 'conse|guiu'],
};

/** The word with a hyphen that shows only where a line ends in it, or as it is where no break is agreed. */
export function syllabled(language: Language, word: string): string {
  const lower = word.toLocaleLowerCase(language);
  for (const one of BREAKS[language]) {
    const at = lower.indexOf(one.replace('|', ''));
    if (at === -1) continue;
    const end = at + one.indexOf('|');

    return `${word.slice(0, end)}${SOFT_HYPHEN}${word.slice(end)}`;
  }

  return word;
}
