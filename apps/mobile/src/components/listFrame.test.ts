import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { LIST_GAP, PANE_TITLE_ROW, SETTINGS_PAGE, titleFoot } from './listFrame.ts';

vi.mock('react', () => ({ useMemo: vi.fn() }));
vi.mock('react-native', () => ({
  StyleSheet: {
    create: <T>(styles: T) => styles,
    flatten: (style: unknown) => (Array.isArray(style) ? Object.assign({}, ...style) : style),
  },
}));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: vi.fn() }));

const settings = join('app', 'settings');
const pages = readdirSync(settings).filter(
  (file) =>
    file.endsWith('.tsx') &&
    readFileSync(join(settings, file), 'utf8').includes('alone && <FrameTop'),
);

describe("a Settings page's title", () => {
  it('stands 16 above the first block on every page that scrolls its own top (sc-49170)', () => {
    expect(pages.length).toBeGreaterThan(0);
    for (const page of pages)
      expect(readFileSync(join(settings, page), 'utf8')).toMatch(
        /alone && <FrameTop style=\{titleFoot\(/,
      );
  });

  it("stands 16 above Members' card too, whose top ListAndPage draws (sc-49170)", () => {
    expect(readFileSync(join(settings, 'members.tsx'), 'utf8')).toMatch(/settingsTitle: true/);
    expect(readFileSync(join('src', 'components', 'ListAndPage.tsx'), 'utf8')).toMatch(
      /<FrameTop\s+style=\{topStyle\}[^>]*\/>/,
    );
  });
});

describe("a Settings page's title in the pane on its side (sc-39471, #88680)", () => {
  const panes = [
    'organisation',
    'sign-in-rules',
    'account',
    'security',
    'notifications',
    'personalisation',
  ];

  it('stands 40 from the pane’s top and 34 above the first block, as SummaryPage draws it', () => {
    const top = SETTINGS_PAGE.tabletLandscape.paddingTop + PANE_TITLE_ROW.paddingTop;
    const under = PANE_TITLE_ROW.paddingBottom + SETTINGS_PAGE.tabletLandscape.gap;

    expect([top, under]).toEqual([40, 34]);
  });

  it.each(panes)('%s puts its pane title in that row', (page) => {
    expect(readFileSync(join(settings, `${page}.tsx`), 'utf8')).toContain(
      '<View style={[besideRow.row, PANE_TITLE_ROW]}>',
    );
  });

  it('DataFrame puts it there too, for Plan and the Data and control pages (sc-3948, #117177)', () => {
    expect(readFileSync(join('src', 'components', 'DataAndControl.tsx'), 'utf8')).toContain(
      '<View style={[besideRow.row, PANE_TITLE_ROW]}>',
    );
  });

  it('leaves Members out: its title heads the list column, and a person’s page has none', () => {
    expect(readFileSync(join(settings, 'members.tsx'), 'utf8')).not.toContain('PANE_TITLE_ROW');
  });
});

describe('room for Settings controls below the Offline band (sc-188919)', () => {
  it('measures the Organisation top inside its scroller', () => {
    const organisation = readFileSync(join(settings, 'organisation.tsx'), 'utf8');

    expect(organisation).toMatch(/<FrameTop\b[^>]*\bholdTopControls\s*\/>/);
    expect(organisation).toMatch(
      /<AppFrame\b[^>]*\banchorOfflineRows=\{anchorsUnderBand\(Platform\.OS, kind, true\)\}/,
    );
  });

  it('holds the Members page and measures its FrameTop controls', () => {
    const members = readFileSync(join(settings, 'members.tsx'), 'utf8');

    expect(members).toMatch(/<ListAndPage\b[^>]*\bholdOfflineScroll="page"/);
    expect(members).toMatch(
      /<AppFrame\b[^>]*\banchorOfflineRows=\{anchorsUnderBand\(Platform\.OS, kind, listBehind && page != null\)\}/,
    );
    expect(readFileSync(join('src', 'components', 'ListAndPage.tsx'), 'utf8')).toMatch(
      /<FrameTop\b[^>]*\bholdTopControls=\{holdsPage && \(kind === 'phone' \|\| backInFrame\)\}\s*\/>/,
    );
  });

  it('also measures the separate Back row on a held tablet portrait page', () => {
    const listAndPage = readFileSync(join('src', 'components', 'ListAndPage.tsx'), 'utf8');

    expect(listAndPage).toContain('const PageBackRow = holdsPage ? BandTopControls : View;');
    expect(listAndPage).toMatch(/kind === 'tabletPortrait' && !backInFrame && \(\s*<PageBackRow\b/);
  });

  const demoSettings = join('src', 'demo', 'settings');

  it.each(['Organisation', 'MembersPerson'])(
    '%s opts into the shared Offline page hold',
    (page) => {
      expect(readFileSync(join(demoSettings, `${page}.tsx`), 'utf8')).toMatch(
        /<SummaryPage\b[^>]*\sanchorsBand(?=[\s>])/,
      );
    },
  );

  it('uses the shared Offline page hold only when the Android phone gate allows it', () => {
    const summaryPage = readFileSync(join(demoSettings, 'SummaryPage.tsx'), 'utf8');

    expect(summaryPage).toContain(
      'const anchored = reaching && anchorsUnderBand(Platform.OS, shell.layout, anchorsBand);',
    );
    expect(summaryPage).toContain(
      'useOfflinePageAnchor(anchored ? scrollInset.inset : undefined, scroll)',
    );
    expect(summaryPage).toContain('maintainVisibleContentPosition={anchored ?');
    expect(summaryPage).toContain('<OfflineBandOverlay {...scrollInset}>');
    expect(summaryPage).toMatch(
      /\{anchored \? \(\s*<OfflineAnchoredPage inset=\{scrollInset\.inset\} onLayout=\{anchor\.onRowsLayout\}>/,
    );
  });

  it('keeps the measured slot above both Settings demo landscape columns', () => {
    const summaryPage = readFileSync(join(demoSettings, 'SummaryPage.tsx'), 'utf8');
    const frame = readFileSync(join(demoSettings, 'Frame.tsx'), 'utf8');

    expect(summaryPage).toMatch(
      /reaching && !anchored \? \(\s*<BandSlot onLayout=\{hold\.onBand\}>/,
    );
    expect(summaryPage).toContain('<Landscape column={column ?? shell.listColumn} band={slot}>');
    expect(frame).toMatch(/\{band\}\s*<View style=\{styles\.main\}>\{columns\}<\/View>/);
  });
});

describe('titleFoot', () => {
  it("takes the page's gap from 16, so the title stands 16 above the first block (sc-49170)", () => {
    expect(titleFoot(SETTINGS_PAGE.phone)).toEqual({ marginBottom: 4 });
    expect(titleFoot({ gap: LIST_GAP })).toEqual({ marginBottom: -2 });
    expect(titleFoot({ paddingTop: 4 })).toEqual({ marginBottom: 16 });
  });
});
