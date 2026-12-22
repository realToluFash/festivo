import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const page = readFileSync(join('src', 'demo', 'settings', 'SummaryPage.tsx'), 'utf8');
const title = page.slice(page.indexOf('function PageTitle('), page.indexOf('const styles ='));

describe('Refreshing… beside a Settings page’s title (sc-188919)', () => {
  it('keeps its place while no load is out, hidden from the eye and the screen reader', () => {
    expect(title).toMatch(/\{reloading != null && \(/u);
    expect(title).toContain('!reloading && styles.idle');
    expect(title).toContain('accessibilityElementsHidden={!reloading}');
    expect(title).toContain(
      "importantForAccessibility={reloading ? 'auto' : 'no-hide-descendants'}",
    );
  });

  it('turns the mark only while a load is out, and keeps its room still the rest of the time', () => {
    expect(title).toMatch(
      /\{reloading \? \(\s*<Refreshing [^>]*\/>\s*\) : \(\s*<RefreshingPlace \/>/u,
    );
    expect(title.match(/<Refreshing /gu)).toHaveLength(1);
  });

  it('takes the line under the title where the two do not fit, never the title’s width', () => {
    expect(page).toMatch(/titleRow: \{[^}]*flexWrap: 'wrap'/u);
    expect(page).toMatch(/titleRow: \{[^}]*rowGap: tokens\.spaceXxs/u);
    expect(page).toMatch(/\n {2}title: \{ flexGrow: 1, maxWidth: '100%' \}/u);
  });

  it('is told of the loads on both the pane and the page', () => {
    expect(page.match(/reloading=\{reach\?\.reloading\}/gu)).toHaveLength(2);
  });
});
