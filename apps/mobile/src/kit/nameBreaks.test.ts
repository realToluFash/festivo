import { describe, expect, it } from 'vitest';

import { breakableName, linesFor } from './nameBreaks.ts';

const BREAK = '\u200B';

describe('breakableName', () => {
  it('lets a double-barrelled name break after its hyphen', () => {
    expect(breakableName('Chief Mrs Adaeze Okonkwo-Williams')).toBe(
      `Chief Mrs Adaeze Okonkwo-${BREAK}Williams`,
    );
  });

  it('breaks after every hyphen between letters, accented ones included', () => {
    expect(breakableName('Jean-Étienne Dubois-Lefèvre')).toBe(
      `Jean-${BREAK}Étienne Dubois-${BREAK}Lefèvre`,
    );
  });

  it('adds nothing a reader sees', () => {
    expect(breakableName('Guest of Chief Mrs Adaeze Okonkwo-Williams').replaceAll(BREAK, '')).toBe(
      'Guest of Chief Mrs Adaeze Okonkwo-Williams',
    );
  });

  it('leaves a name with no hyphen, and a hyphen beside a number or a space, as it is', () => {
    expect(breakableName('Tunde Bakare')).toBe('Tunde Bakare');
    expect(breakableName('Guest of Tunde · 2')).toBe('Guest of Tunde · 2');
    expect(breakableName('Seat 12-14 - by the bar')).toBe('Seat 12-14 - by the bar');
  });
});

describe('linesFor', () => {
  it('counts a single word as one line', () => {
    expect(linesFor('Bordeaux')).toBe(1);
  });

  it('counts each word either side of a space', () => {
    expect(linesFor('Bleu canard')).toBe(2);
  });

  it('counts each side of a hyphen, so a hyphenated name has a line per part', () => {
    expect(linesFor('Verde-azeitona')).toBe(2);
    expect(linesFor(breakableName('Verde-azeitona'))).toBe(2);
  });
});
