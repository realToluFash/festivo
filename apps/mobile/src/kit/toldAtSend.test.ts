import { describe, expect, it } from 'vitest';

import { toldAtSend } from './toldAtSend.ts';

const cancelled = 'Cancelled. Nothing was sent; your message is back in the box.';

describe('toldAtSend (sc-170623)', () => {
  it('takes the Cancelled banner down', () => {
    expect(toldAtSend({ words: cancelled, n: 2 }, cancelled)).toBeNull();
  });

  it('leaves any other banner up', () => {
    const saved = { words: 'Saved', n: 1 };

    expect(toldAtSend(saved, cancelled)).toBe(saved);
    expect(toldAtSend({ words: 'Link copied', n: 3 }, cancelled)).toEqual({
      words: 'Link copied',
      n: 3,
    });
  });

  it('leaves no banner as none', () => {
    expect(toldAtSend(null, cancelled)).toBeNull();
  });
});
