import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const product = read('./GuestRecord.tsx');
const demo = read('../demo/guests/GuestEdit.tsx');

describe('Record a reply on a tablet (sc-164526)', () => {
  it('opts into docking in the product and the demo', () => {
    const recordScreen = /<FocusedScreen\b[^>]*\bdocked\b[^>]*testID="guest\.record"/u;

    expect(product).toMatch(recordScreen);
    expect(demo).toMatch(recordScreen);
  });
});
