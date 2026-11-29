import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const messages = readFileSync(join('src', 'components', 'messages', 'EventMessages.tsx'), 'utf8');
const rows = readFileSync(join('src', 'components', 'SummaryRows.tsx'), 'utf8');

describe('A Messages row’s tag beside its date (sc-32077, on qa4’s #107380)', () => {
  it('wraps rather than cuts, so Not reached keeps its count in every language', () => {
    expect(messages).toContain('tag={tag == null ? undefined : { ...tag, wraps: true }}');
    expect(rows).toContain('numberOfLines={wraps ? undefined : 1}');
    expect(rows).toContain('tagWraps: { flexShrink: 1 },');
  });
});
