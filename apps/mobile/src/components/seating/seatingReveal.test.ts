import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'components', 'seating', file), 'utf8');

describe('scrolling a picked party’s Access needs into view (sc-202198)', () => {
  it('reveals in the side panel’s own scroll on an iPad on its side', () => {
    const panel = read('SeatingSidePanel.tsx');

    expect(panel).toContain('scroller: sideScroll, onScroll, reveal } = useReveal(0)');
    expect(panel).toMatch(
      /<RevealContext\.Provider value=\{reveal\}>\s*<ScrollView\s+ref=\{sideScroll\}[\s\S]*?onScroll=\{onScroll\}[\s\S]*?\{children\}/u,
    );
    expect(read('SeatingTablet.tsx')).toContain(
      '<SeatingSidePanel key={panelKey} testID="seating.sidePanel">',
    );
  });

  it('reveals in the Android panel’s own scroll on a tablet on its side', () => {
    const panel = read('SeatingKeysPanel.tsx');

    expect(panel).toContain("from './SeatingReveal.tsx'");
    expect(panel).toMatch(
      /<RevealContext\.Provider value=\{reveal\}>\s*<ScrollView\s+ref=\{scroller\}[\s\S]*?onScroll\(event\)[\s\S]*?\{children\}/u,
    );
    expect(read('SeatingTablet.tsx')).toContain(
      '<SeatingKeysPanel key={panelKey}>{panel}</SeatingKeysPanel>',
    );
    expect(read('SeatingTray.tsx')).toContain("from './SeatingReveal.tsx'");
  });

  it('reveals in the panel or the page on an iPad upright', () => {
    const tablet = read('SeatingTablet.tsx');

    expect(tablet).toContain('<RevealContext.Provider value={revealInPage}>');
    expect(tablet).toContain('<RevealContext.Provider value={revealInPanel}>');
    expect(read('SeatingTray.tsx')).toContain('useContext(RevealContext)');
  });

  it('stops above the keys while a search has them up, and above the system’s bar', () => {
    const reveal = read('SeatingReveal.tsx');

    expect(reveal).toContain(
      'const foot = Math.min(keyboardTopNow(origin) ?? Infinity, barTop.current);',
    );
    expect(reveal).toContain('barTop.current = origin + windowHeight - systemBar;');
    expect(reveal).toContain('height: Math.min(boxY + boxH, foot) - boxY,');
    expect(reveal).toContain('pane: aboveFoot(paneY, paneH)');
    expect(reveal).toContain('column: aboveFoot(columnTop, columnH - pinned)');
  });

  it('scrolls the column the List sits in while the strip is up', () => {
    expect(read('SeatingTabletList.tsx')).toContain(
      'useReveal(top, useContext(ListColumnContext))',
    );
    expect(read('SeatingTablet.tsx')).toContain('<ListColumnContext value={column}>');
    expect(read('SeatingReveal.tsx')).toContain('revealInColumn({');
  });
});
