import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
const service = read('./ServiceTab.tsx');
const floor = read('./FloorScreen.tsx');
const team = read('./TeamTab.tsx');
const row = (source: string) => /\n {2}backTo: (\{[^}]*\}),/u.exec(source)?.[1];

describe('The way back above Service and Team (sc-210803)', () => {
  it('keeps the chevron beside its label in a row that never wraps, laid out as Floor’s', () => {
    const link = /export function BackLink\([\s\S]*?\n\}/u.exec(service)?.[0] ?? '';

    expect(link).toMatch(/<View style=\{styles\.backTo\}>[\s\S]*‹[\s\S]*\{back\.label\}/u);
    expect(row(service)).toContain("flexDirection: 'row'");
    expect(row(service)).not.toContain('flexWrap');
    expect(row(service)).toBe(row(floor));
  });

  it('is the one link Team draws too', () => {
    expect(team).toContain("import { type BackTo, BackLink } from './ServiceTab.tsx';");
    expect(team).toContain('<BackLink back={back} />');
  });
});
