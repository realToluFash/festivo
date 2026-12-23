import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'components', 'seating', file), 'utf8');

describe('scrolling a picked party’s Access needs into view (sc-202198)', () => {
  it('reveals in the side panel’s own scroll on an iPad on its side', () => {
    const panel = read('SeatingSidePanel.tsx');

    expect(panel).toContain('scroller: sideScroll, onScroll, reveal } = useSeatingReveal(0)');
    expect(panel).toMatch(
      /<SeatingRevealContext\.Provider value=\{reveal\}>\s*<ScrollView\s+ref=\{sideScroll\}[\s\S]*?onScroll=\{onScroll\}[\s\S]*?\{children\}/u,
    );
    expect(read('SeatingTablet.tsx')).toContain(
      '<SeatingSidePanel testID="seating.sidePanel">{panel}</SeatingSidePanel>',
    );
  });

  it('reveals in the panel or the page on an iPad upright', () => {
    const tablet = read('SeatingTablet.tsx');

    expect(tablet).toContain('<SeatingRevealContext.Provider value={revealInPage}>');
    expect(tablet).toContain('<SeatingRevealContext.Provider value={revealInPanel}>');
    expect(read('SeatingTray.tsx')).toContain('useContext(SeatingRevealContext)');
  });

  it('stops above the keys while a search has them up', () => {
    expect(read('seatingReveal.ts')).toContain(
      'Math.min(paneY + paneH, keyboardTopNow(origin) ?? Infinity)',
    );
  });
});
