import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'components', file), 'utf8');

describe('Show stays with only consultations on the Calendar (sc-205036)', () => {
  it('decides the first-run card from everything loaded, before Show filters it', () => {
    expect(read('CalendarScreen.tsx')).toMatch(
      /empty=\{load\.kind === 'loaded' && nothingToShow\(load\.events, load\.consultations\)\}/u,
    );
    expect(read('CalendarBoard.tsx')).toMatch(/const none = loaded && empty;/u);
  });
});
