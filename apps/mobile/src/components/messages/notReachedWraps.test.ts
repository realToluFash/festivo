import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const messages = readFileSync(join('src', 'components', 'messages', 'EventMessages.tsx'), 'utf8');
const rows = readFileSync(join('src', 'components', 'SummaryRows.tsx'), 'utf8');

describe('A Messages row’s tag beside its date (sc-32077, on qa4’s #107380 and qa3’s #110088)', () => {
  it('is never cut, so Not reached keeps its count in every language', () => {
    expect(messages).toContain('tag={tag == null ? undefined : { ...tag, wraps: true }}');
    expect(rows).toContain('numberOfLines={wraps ? undefined : 1}');
  });

  it('goes whole under its title rather than shrinking beside it and breaking over two lines', () => {
    expect(rows).toContain('wraps && (grown ? styles.tagWraps : styles.tagWhole),');
    expect(rows).toContain("tagWhole: { maxWidth: '100%' },");
  });
});
