import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { headGivesWay } from '../../components/seating/seatingHeadRoom.ts';

describe('Seating’s header on an Android tablet on its side, the keys up (sc-202774)', () => {
  it('stays with nobody else on the plan at 200% text, its one row leaving room for Name', () => {
    expect(headGivesWay(209, 80, 105)).toBe(false);
  });

  it('gives way with a colleague on the plan at 200% text, its three rows leaving too little', () => {
    expect(headGivesWay(209, 187, 105)).toBe(true);
    expect(headGivesWay(256, 187, 105)).toBe(true);
  });

  it('gives way once a wrapped refusal makes Name taller than its one row leaves', () => {
    expect(headGivesWay(209, 80, 105 + 40)).toBe(true);
  });

  it('gives way where the Assistant’s banner takes what its one row left', () => {
    expect(headGivesWay(209, 80 + 48, 105)).toBe(true);
  });

  it('gives way at 150% text and density 420 once a three-line refusal is under Name (sc-209767)', () => {
    expect(headGivesWay(216, 72, 82)).toBe(false);
    expect(headGivesWay(216, 72, 179)).toBe(true);
  });

  it('stays while the keys are down, and until the field is measured', () => {
    expect(headGivesWay(null, 187, 105)).toBe(false);
    expect(headGivesWay(209, 187, 0)).toBe(false);
  });
});

describe('the tablet screen on its side on Android, the keys up (sc-202774)', () => {
  const tablet = readFileSync(join(__dirname, 'SeatingTablet.tsx'), 'utf8');

  it('takes the header off the screen when it gives way', () => {
    expect(tablet).toContain('style={[styles.head, seatingKeyboard.hideHeader && styles.away]}');
    expect(tablet).toContain("away: { display: 'none' },");
  });

  it('watches the keys for the header on Android, and docks on iOS only', () => {
    expect(tablet).toContain(
      "const seatingKeyboard = useSeatingKeyboard(seatingFrame, names && Platform.OS === 'android');",
    );
    expect(tablet).toContain("const docks = adds && Platform.OS === 'ios';");
  });

  it('watches them for a section being edited as for one being added (sc-209767)', () => {
    expect(tablet).toContain(
      "const names = adds || (layout === 'landscape' && panelKey === 'sectionEdit');",
    );
  });

  it('puts the panel in the scroll that follows the focused field, and the dock’s panel on iOS', () => {
    expect(tablet).toMatch(
      /\{Platform\.OS === 'android' \? \(\s*<SeatingKeysPanel key=\{panelKey\}>\{panelBody\}<\/SeatingKeysPanel>\s*\) : docks \? \(\s*<SeatingSidePanel\s+dock=\{/,
    );
  });

  it('measures the Assistant’s banner between the header and the panel', () => {
    expect(tablet).toMatch(
      /<View onLayout=\{seatingKeyboard\.measureBanner\}>\s*<SeatBanner \/>\s*<\/View>/,
    );
  });
});
