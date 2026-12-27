import { readFileSync } from 'node:fs';

import { expect, it } from 'vitest';

const route = readFileSync(new URL('../../app/settings/organisation.tsx', import.meta.url), 'utf8');

it('keeps the details editor outside the settings layout and keys it by edit visit', () => {
  const editor = route.indexOf('<DetailsScreen');

  expect(route.slice(0, editor)).toContain('</SettingsSplit>');
  expect(route.slice(editor)).toMatch(
    /^<DetailsScreen\s+key=\{`details-\$\{organisation\.id\}-\$\{editVisit\}`\}/u,
  );
});

it('draws the sections in one place in either layout, so a turn keeps their open forms (sc-201723)', () => {
  expect(route.match(/\{body\}/gu)).toHaveLength(1);
  expect(route).toMatch(
    /\{!alone && \(\s*<RefreshingTitle\b[\s\S]*?<\/RefreshingTitle>\s*\)\}\s*<UnderPaneTitle cap=\{alone \? undefined : paneTitleCap\.cap\}>\{body\}<\/UnderPaneTitle>\s*<\/Screen>/u,
  );
});
