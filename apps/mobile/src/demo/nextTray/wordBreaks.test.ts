import { describe, expect, it } from 'vitest';

import { wordsOf } from './wordBreaks.ts';

describe('the places a name may wrap (sc-125245)', () => {
  it('puts each word on its own line, at spaces only', () => {
    expect(wordsOf('A elección del chef')).toBe('A\nelección\ndel\nchef');
    expect(wordsOf('Plantain')).toBe('Plantain');
  });

  it('wraps after a hyphen that is part of the name', () => {
    expect(wordsOf('Oluwaseun Adeyemi-Okonkwo')).toBe('Oluwaseun\nAdeyemi-\nOkonkwo');
  });

  it('keeps one long word whole, for the row to break where its line ends', () => {
    expect(wordsOf(' Supercalifragilisticexpialidocious ')).toBe(
      'Supercalifragilisticexpialidocious',
    );
  });
});
