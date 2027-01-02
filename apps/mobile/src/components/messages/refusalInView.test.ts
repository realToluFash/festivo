import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const messages = readFileSync(
  join('src', 'components', 'messages', 'EventMessages.tsx'),
  'utf8',
).replace(/\s+/gu, ' ');
const page = messages.slice(
  messages.indexOf('function NewPage('),
  messages.indexOf('const styles ='),
);
const between = (from: string, to: string) => {
  const start = page.indexOf(from);
  const end = page.indexOf(to, start);
  expect(start, from).toBeGreaterThan(-1);
  expect(end, to).toBeGreaterThan(start);

  return page.slice(start, end);
};

describe('a refusal in view on a tablet on its side (sc-216731)', () => {
  it('settles the check again once the taller one is mounted, on every device', () => {
    expect(between('const settle = useCallback(', '}, [settleNow, checking, onePage]);')).toContain(
      "if (checking) { // Android scrolls before a taller check is mounted, and stops at its old end (sc-216731). pendingSettle.current?.(); if (!onePage || Platform.OS !== 'android') settleNow(); pendingSettle.current = afterMount(() => { pendingSettle.current = null; settleNow(); }); }",
    );
  });

  it.each([
    'const checkOnPage = checkScrollsWhole(landscape, checking, fontScale);',
    'const checkPage = useCheckPage(page, { checking, on: checkOnPage }, lineAtEnd, subjectFocused);',
    'if (checkOnPage) { stream.current?.scrollTo({ y: 0, animated: false }); return; }',
    'checkPage.onStream(event);',
    'checkPage.box({ top: y, foot: y + height });',
    'checkPage.onFoot(event);',
    'onFocus={checkPage.onFootFocus} onBlur={checkPage.onFootBlur}',
    'onScrollBeginDrag={() => { checkPage.keep();',
    'checkPage.onLayout(event);',
    'checkPage.onContentSizeChange(width, height);',
  ])('scrolls as one page at larger text by the hook checkPage.test.tsx runs: %s', (wired) => {
    expect(page).toContain(wired);
  });

  it('lets TalkBack explore the check while the page around it scrolls', () => {
    expect(page).toContain(
      "scrollEnabled={!onePage || ((checkOnPage || stopOnPage) && Platform.OS === 'android')}",
    );
  });

  it('gives the box’s shadow the tablet pane’s own padding to fall in', () => {
    expect(page).toContain(
      'paneSide != null && { marginHorizontal: -paneSide, marginBottom: -PANE_FOOT }',
    );
    expect(page).toContain(
      'paneSide != null && { paddingHorizontal: paneSide, paddingBottom: PANE_FOOT }',
    );
  });
});
