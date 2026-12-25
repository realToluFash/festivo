import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = readFileSync(join('src', 'components', 'AskLayer.tsx'), 'utf8');

describe('TalkBack finds an ask’s actions by touch (sc-202131)', () => {
  it('keeps the ask’s one scroll view enabled on Android, even when everything fits', () => {
    expect(source.match(/<ScrollView\b/gu)).toHaveLength(1);
    expect(source.match(/scrollEnabled=\{[^}]*\}/gu)).toEqual([
      "scrollEnabled={tall || Platform.OS === 'android'}",
    ]);
  });
});
