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

  it('goes to the line of each failed press, over a drag made during the lookup', () => {
    expect(page).toContain(
      "kind: lineAtEnd != null ? 'pressFailed' : 'pressAgain', }); if (lineAtEnd == null) return; writing.current = false; settle(); }, [lineAtEnd, settle]);",
    );
  });

  it('scrolls To, the check and the message box as one page at larger text', () => {
    expect(page).toContain(
      'const checkOnPage = checkScrollsWhole(landscape, checking, fontScale);',
    );
    expect(page).toContain('atFoot: hold.current.failed,');
    expect(page).toContain('if (!writing.current && hold.current.dragged) return;');
    expect(page).toContain('view.current.checkFoot = y + height;');
  });

  it('lets TalkBack explore the check while the page around it scrolls', () => {
    expect(page).toContain(
      "scrollEnabled={!onePage || (checkOnPage && Platform.OS === 'android')}",
    );
  });

  it('keeps the box written in above the keys until the host drags or leaves it', () => {
    expect(between('onFocus={() => {', '{stop != null && (')).toContain(
      'if (!checkOnPage) return; keepBoxInView(); settle();',
    );
    expect(page).toContain(
      'if (checkOnPage && footFocused.current && height < pageView.current.height) keepBoxInView();',
    );
    expect(page).toContain('onScrollBeginDrag={() => { writing.current = false; hold.current');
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
