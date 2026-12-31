import { describe, expect, it } from 'vitest';

import type { Language } from './addingGuestsWords.ts';
import { syllabled } from './syllables.ts';

describe('a word wider than its line', () => {
  it.each([
    ['en', 'unconfirmed.', 'uncon-firmed.'],
    ['en', 'companions', 'compan-ions'],
    ['es', 'Comprobado', 'Compro-bado'],
    ['es', 'Comprobando…', 'Compro-bando…'],
    ['es', 'acompañantes', 'acompa-ñantes'],
    ['es', 'confirmarse.', 'confir-marse.'],
    ['es', 'guardado', 'guar-dado'],
    ['fr', 'accompagnants', 'accompa-gnants'],
    ['fr', 'Vérification', 'Vérifi-cation'],
    ['pt', 'acompanhantes', 'acompa-nhantes'],
    ['pt', 'confirmação.', 'confir-mação.'],
    ['pt', 'verificação', 'verifi-cação'],
    ['pt', 'conseguiu', 'conse-guiu'],
  ] as const)('breaks where it was agreed to, in %s: %s', (language, word, broken) => {
    expect(syllabled(language, word)).toBe(broken.replace('-', '-\n'));
  });

  it.each([
    ['en', 'Oluwakemi'],
    ['es', 'Descartar'],
    ['fr', 'companions'],
  ] as const)('stays as it is where no break was agreed, in %s: %s', (language: Language, word) => {
    expect(syllabled(language, word)).toBe(word);
  });
});
