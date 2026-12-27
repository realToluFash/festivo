import { describe, expect, it } from 'vitest';

import { wordsOf } from './wordBreaks.ts';

describe('the words a name column is sized by (sc-125245)', () => {
  it('puts each word on its own line, at spaces only', () => {
    expect(wordsOf('A elección del chef', 'ios')).toBe('A\nelección\ndel\nchef');
    expect(wordsOf('Plantain', 'android')).toBe('Plantain');
  });

  it('wraps after a hyphen that is part of the name on iOS', () => {
    expect(wordsOf('Oluwaseun Adeyemi-Okonkwo', 'ios')).toBe('Oluwaseun\nAdeyemi-\nOkonkwo');
  });

  it('measures a hyphenated word whole on Android, which may decline the break after its hyphen', () => {
    expect(wordsOf('Oluwaseun Adeyemi-Okonkwo', 'android')).toBe('Oluwaseun\nAdeyemi-Okonkwo');
  });

  it('keeps one long word whole, for the row to break where its line ends', () => {
    expect(wordsOf(' Supercalifragilisticexpialidocious ', 'ios')).toBe(
      'Supercalifragilisticexpialidocious',
    );
  });
});
