import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { SWITCH_AROUND, halvesHold, stateBeside } from './seatingWordRoom.ts';

const read = (file: string) => readFileSync(join(__dirname, file), 'utf8');
const PANEL = 267;

describe('Arrange and Seat above the side panel (sc-205642)', () => {
  it('share a row while each half holds the wider word', () => {
    expect(halvesHold(PANEL, 60)).toBe(true);
    expect(halvesHold(PANEL, 107)).toBe(true);
  });

  it('go one above the other once a half would split a word', () => {
    expect(halvesHold(PANEL, 108)).toBe(false);
    expect(halvesHold(PANEL, 130)).toBe(false);
  });

  it('share a row until both are measured', () => {
    expect(halvesHold(0, 130)).toBe(true);
    expect(halvesHold(PANEL, 0)).toBe(true);
  });
});

describe('Snap to grid and its On or Off (sc-205642)', () => {
  it('share a row while the label’s widest word fits beside the switch', () => {
    expect(stateBeside(PANEL, 75, 84)).toBe(true);
    expect(stateBeside(PANEL, 100, 267 - 10 - 101 - SWITCH_AROUND - 1)).toBe(true);
  });

  it('put the switch under the label once it would split a word', () => {
    expect(stateBeside(PANEL, 100, 267 - 10 - 101 - SWITCH_AROUND)).toBe(false);
    expect(stateBeside(PANEL, 150, 160)).toBe(false);
  });

  it('share a row until all three are measured', () => {
    expect(stateBeside(0, 150, 160)).toBe(true);
    expect(stateBeside(PANEL, 0, 160)).toBe(true);
    expect(stateBeside(PANEL, 150, 0)).toBe(true);
  });

  it('reckons the switch’s width from both states, so a tap never moves it', () => {
    expect(read('SeatingPanelFit.tsx')).toContain('labels={[words.on, words.off]}');
  });

  it('counts what OnOffSwitch draws around its word', () => {
    const drawn = read('../../components/OnOffSwitch.tsx');

    expect(drawn).toContain('paddingHorizontal: tokens.spaceLg,');
    expect(drawn).toContain('borderWidth: 1,');
    expect(drawn).toContain('dot: { width: 10,');
    expect(drawn).toMatch(/beside: \{[^}]*gap: tokens\.spaceXs,/u);
    expect(SWITCH_AROUND).toBe(42);
  });
});

describe('Add table under the drawing at large text (sc-205642)', () => {
  it('has the room’s width to itself, never the width the zoom leaves', () => {
    const outside = /\nfunction RoomOutside\([\s\S]*?\n\}\n/u.exec(read('SeatingTablet.tsx'))?.[0];

    expect(outside).toMatch(
      /<View style=\{styles\.strip\}>\s*\{addBarShown\(m\) && <AddTools m=\{m\} go=\{go\} \/>\}/u,
    );
    expect(outside).not.toContain('styles.bottomLeft');
  });
});
