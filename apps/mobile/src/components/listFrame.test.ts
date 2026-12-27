import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { SETTINGS_LIST_WIDTH, classifyLayout, listAndPageKind } from '../layout/classify.ts';
import {
  LIST_GAP,
  PANE_TITLE_ROW,
  SETTINGS_PAGE,
  pageBackReplacesFrameTop,
  titleFoot,
} from './listFrame.ts';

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

describe('the Back row on the Members detail (sc-201069)', () => {
  it('replaces the frame top and leaves 16 to the card on an upright tablet', () => {
    expect(pageBackReplacesFrameTop('tabletPortrait', true, false)).toBe(true);
    expect(titleFoot({ gap: LIST_GAP }).marginBottom).toBe(16 - LIST_GAP);
  });

  it('keeps the frame top on a 1024 × 768 landscape tablet that shows one pane at a time', () => {
    const window = { width: 1024, height: 768, fontScale: 1 };
    const frame = classifyLayout(window);
    const pane = listAndPageKind(window, 'settingsList', {
      margins: 60,
      list: SETTINGS_LIST_WIDTH,
      between: 0,
    });

    expect(frame).toBe('tabletLandscape');
    expect(pane).toBe('tabletPortrait');
    expect(pageBackReplacesFrameTop(frame, true, false)).toBe(false);
  });

  it.each([
    ['on a phone', 'phone', true, false],
    ['on an upright tablet when the screen has not opted in', 'tabletPortrait', false, false],
    ['when the frame already shows Back', 'tabletPortrait', true, true],
  ] as const)('keeps the frame top %s', (_label, frame, optedIn, backInFrame) => {
    expect(pageBackReplacesFrameTop(frame, optedIn, backInFrame)).toBe(false);
  });
});

describe("a Settings page's title in the pane on its side (sc-39471, #88680)", () => {
  it('stands 40 from the pane’s top and 34 above the first block, as SummaryPage draws it', () => {
    const top = SETTINGS_PAGE.tabletLandscape.paddingTop + PANE_TITLE_ROW.paddingTop;
    const under = PANE_TITLE_ROW.paddingBottom + SETTINGS_PAGE.tabletLandscape.gap;

    expect([top, under]).toEqual([40, 34]);
  });

  it('Personalisation puts its pane title in that row', () => {
    expect(readFileSync(join(settings, 'personalisation.tsx'), 'utf8')).toContain(
      '<View style={[besideRow.row, PANE_TITLE_ROW]}>',
    );
  });

  it.each(['account', 'security', 'notifications', 'sign-in-rules'])(
    '%s gives both layouts the same refresh state',
    (page) => {
      const route = readFileSync(join(settings, `${page}.tsx`), 'utf8');

      expect(route).toContain('titleRefresh={alone ? titleRefresh : undefined}');
      expect(route).toMatch(/<SettingsPaneTitle\b[^>]*\brefresh=\{titleRefresh\}/);
    },
  );

  it.each(['account', 'security'])('%s reserves refresh space when its card can render', (page) => {
    const route = readFileSync(join(settings, `${page}.tsx`), 'utf8');

    expect(route).toMatch(/const titleRefresh\s*=\s*account != null\s*\?/);
  });

  it('uses the shared refreshing row for Data and control and keeps the row spacing', () => {
    const hub = readFileSync(join(settings, 'data-and-control', 'index.tsx'), 'utf8');
    const frame = readFileSync(join('src', 'components', 'DataAndControl.tsx'), 'utf8');
    const pane = readFileSync(join('src', 'components', 'SettingsPaneTitle.tsx'), 'utf8');

    expect(hub).toContain('titleRefresh={titleRefresh}');
    expect(frame).toContain('titleRefresh={alone ? titleRefresh : undefined}');
    expect(frame).toMatch(/<SettingsPaneTitle\b[^>]*\brefresh=\{titleRefresh\}/);
    expect(pane).toMatch(/<RefreshingTitle\b[^>]*\browStyle=\{PANE_TITLE_ROW\}/);
  });

  it('gives Organisation the title row shared with the demo on both layouts', () => {
    const organisation = readFileSync(join(settings, 'organisation.tsx'), 'utf8');
    const frame = readFileSync(join('src', 'components', 'AppFrame.tsx'), 'utf8');
    const demo = readFileSync(join('src', 'demo', 'settings', 'SummaryPage.tsx'), 'utf8');
    const refresh = readFileSync(join('src', 'components', 'Refreshing.tsx'), 'utf8');

    expect(organisation).toMatch(/<RefreshingTitle\b[^>]*\browStyle=\{PANE_TITLE_ROW\}/);
    expect(organisation).toContain('titleRefresh={alone ? titleRefresh : undefined}');
    expect(frame).toMatch(/titleRefresh != null \? \(\s*<RefreshingTitle\b/);
    expect(demo.match(/reloading=\{reloading\}/g)).toHaveLength(2);
    expect(demo).toContain('<RefreshingTitle');
    expect(refresh).toMatch(/titleRow: \{[^}]*flexWrap: 'wrap'[^}]*rowGap: tokens\.spaceXxs/);
    expect(refresh).toContain("title: { flexGrow: 1, maxWidth: '100%' }");
    expect(refresh).toContain('!refresh.visible && styles.idle');
    expect(refresh).toContain('accessibilityElementsHidden={!refresh.visible}');
    expect(refresh).toContain("refresh.visible ? 'auto' : 'no-hide-descendants'");
  });

  it('keeps the Organisation refresh mark still while its space is hidden', () => {
    const refresh = readFileSync(join('src', 'components', 'Refreshing.tsx'), 'utf8');

    expect(refresh).toMatch(/<Refreshing\b[^>]*\bactive=\{refresh\.visible\}/);
    expect(refresh).toMatch(/if \(reduced \|\| !active\) return;\s*const run = Animated\.loop/);
    expect(refresh).toContain('return () => run.stop();');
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
      /<AppFrame\b[^>]*\banchorOfflineRows=\{anchorsUnderBand\(\s*Platform\.OS,\s*kind,\s*page != null && \(landscape \|\| listBehind\),?\s*\)\}/,
    );
    expect(readFileSync(join('src', 'components', 'ListAndPage.tsx'), 'utf8')).toMatch(
      /<FrameTop\b[^>]*\bholdTopControls=\{holdsPage && \(kind === 'phone' \|\| backInFrame\)\}\s*\/>/,
    );
  });

  it('holds both Settings detail panes at the top on a tablet on its side', () => {
    const organisation = readFileSync(join(settings, 'organisation.tsx'), 'utf8');
    const listAndPage = readFileSync(join('src', 'components', 'ListAndPage.tsx'), 'utf8');

    expect(organisation).toMatch(/<Screen\b[^>]*\bholdOfflineScroll\s+holdOfflineAtTop=\{!alone\}/);
    expect(listAndPage).toMatch(
      /<ScrollColumn\b[^>]*\bholdOfflineScroll=\{holdsPage\}\s+holdOfflineAtTop=\{landscape\}/,
    );
  });

  it('passes the hold at the top to the Offline anchor in both scroll paths', () => {
    const screen = readFileSync(join('src', 'components', 'Screen.tsx'), 'utf8');

    expect(screen).toContain(
      'const pageAnchor = useOfflinePageAnchor(pageInset, screenScroll.ref, holdOfflineAtTop);',
    );
    expect(screen).toContain(
      'const anchor = useOfflinePageAnchor(bandInset, screenScroll.ref, holdOfflineAtTop);',
    );
  });

  it('measures the viewport of both held scroll paths so short pages can scroll past the band', () => {
    const screen = readFileSync(join('src', 'components', 'Screen.tsx'), 'utf8');

    expect(screen).toMatch(
      /onLayout: \(event: LayoutChangeEvent\) => \{\s*scrollProps\.onLayout\(event\);\s*if \(holdOfflineAtTop\) pageAnchor\.onViewport\(event\);/,
    );
    expect(screen).toMatch(
      /onLayout: \(event: LayoutChangeEvent\) => \{\s*scrollProps\.onLayout\(event\);\s*if \(holdOfflineAtTop\) anchor\.onViewport\(event\);/,
    );
  });

  it('keeps the Settings and Members list columns clear of the band over the held pane', () => {
    const settingsList = readFileSync(join('src', 'components', 'SettingsList.tsx'), 'utf8');
    const listAndPage = readFileSync(join('src', 'components', 'ListAndPage.tsx'), 'utf8');

    expect(settingsList).toContain('const inset = useContext(OfflineBandMeasure)?.inset;');
    expect(settingsList).toContain(
      'style={[styles.columnFrame, columnStyle, inset != null && { marginTop: inset }]}',
    );
    expect(listAndPage).toMatch(
      /const listInset = split && holdsPage \? \(band\?\.inset \?\? 0\) : 0;/,
    );
    expect(listAndPage).toMatch(
      /listInset > 0 && \{ marginTop: listInset \},\s*\]\}\s*>\s*<ScrollColumn\b/,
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

  it('uses the shared Offline page anchor on opted-in iPhone pages and Android layouts', () => {
    const summaryPage = readFileSync(join(demoSettings, 'SummaryPage.tsx'), 'utf8');

    expect(summaryPage).toMatch(
      /demoAnchorsUnderBand\(\s*Platform\.OS,\s*kindOf\(shell\.layout\),\s*anchorsBand,?\s*\)/,
    );
    expect(summaryPage).toContain(
      'useOfflinePageAnchor(anchored ? scrollInset.inset : undefined, scroll, landscape)',
    );
    expect(summaryPage).toContain('maintainVisibleContentPosition={anchored ?');
    expect(summaryPage).toContain('<OfflineBandOverlay {...scrollInset}>');
    expect(summaryPage).toMatch(
      /\{anchored \? \(\s*<OfflineAnchoredPage inset=\{scrollInset\.inset\} onLayout=\{anchor\.onRowsLayout\}>/,
    );
  });

  it('puts the band across both landscape columns and gives the inactive column room', () => {
    const summaryPage = readFileSync(join(demoSettings, 'SummaryPage.tsx'), 'utf8');
    const frame = readFileSync(join(demoSettings, 'Frame.tsx'), 'utf8');

    expect(summaryPage).toMatch(
      /anchored\s*\? null\s*:\s*reaching\s*\? \(\s*<BandSlot onLayout=\{hold\.onBand\}>/,
    );
    expect(summaryPage).toMatch(
      /<Landscape\b[^>]*\bband=\{slot\}[^>]*\bbandOverlay=\{bandOverlay\}[^>]*\bcolumnInset=\{scrollInset\.inset\}/,
    );
    expect(frame).toContain('{ width: columnWidth, marginTop: columnInset }');
    expect(frame).toMatch(/\{columns\}\s*\{bandOverlay\}/);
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
