import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
const home = read('./Home.tsx');
const landing = read('./TodayLanding.tsx');
const screen = read('./TodayScreen.tsx');
const parts = read('./TodayParts.tsx');
const block = (source: string, name: string) =>
  new RegExp(`\\n(?:export )?function ${name}\\([\\s\\S]*?\\n\\}\\n`, 'u').exec(source)?.[0] ?? '';

describe('closing Today’s last notice leaves screen reader focus on a heading (sc-169200)', () => {
  it('hands Today its first heading as the place focus goes', () => {
    expect(block(home, 'TodayBody')).toContain('firstHeading={giveHeading}');
    expect(block(landing, 'TodayLanding')).toContain('firstHeading={firstHeading}');
    expect(block(screen, 'TodayScreen').match(/firstHeading=\{firstHeading\}/gu)).toHaveLength(2);
    expect(block(screen, 'Scrolled')).toMatch(/<Body[^>]*firstHeading=\{firstHeading\}/u);
  });

  it('attaches it to First run and Needs you, upright and in landscape', () => {
    for (const layout of ['Body', 'Landscape']) {
      const body = block(screen, layout);

      expect(body).toMatch(/<FirstRun [^>]*headingRef=\{firstHeading\}/u);
      expect(body).toMatch(/<NeedsYou [^>]*headingRef=\{firstHeading\}/u);
    }
  });

  it('attaches it to This week only when Needs you is not shown', () => {
    const body = block(screen, 'Body');

    expect(body).toContain('const weekHeading = moment.needs == null ? firstHeading : undefined;');
    expect(body.match(/<ThisWeek [^>]*headingRef=\{weekHeading\}/gu)).toHaveLength(2);
    expect(block(screen, 'Landscape')).toMatch(
      /<ThisWeek[\s\S]*?headingRef=\{moment\.needs == null \? firstHeading : undefined\}/u,
    );
  });

  it('passes it down to the heading each section draws', () => {
    expect(block(parts, 'FirstRun')).toMatch(/<SectionHead[\s\S]*?headingRef=\{headingRef\}/u);
    expect(block(parts, 'ThisWeek')).toMatch(/<SectionHead[\s\S]*?headingRef=\{headingRef\}/u);
    const needs = block(parts, 'NeedsYou');

    expect(needs).toMatch(/<SectionHead [^>]*headingRef=\{headingRef\}/u);
    expect(needs).toMatch(/<View\s+ref=\{headingRef\}\s+accessible\s+accessibilityRole="header"/u);
    expect(block(parts, 'SectionHead').match(/ref=\{headingRef\}/gu)).toHaveLength(2);
  });
});
