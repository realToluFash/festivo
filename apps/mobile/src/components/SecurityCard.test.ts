import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const card = readFileSync(join('src', 'components', 'SecurityCard.tsx'), 'utf8');

describe('the Security card’s done line, on Android (sc-147569)', () => {
  it('takes TalkBack’s focus on its own, so the card’s other words are not said with it', () => {
    expect(card).toContain('<OnCard ref={lineRef} text={line.text} strong accessible />');
  });
});
