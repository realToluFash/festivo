import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { SELECT_SIZE } from '../../kit/seatingValueRoom.ts';
import { SWITCH_AROUND, halvesHold, stateBeside } from '../../kit/seatingWordRoom.ts';

const read = (file: string) => readFileSync(join(__dirname, file), 'utf8');
const PANEL = 267;
const control = (name: string) =>
  new RegExp(`\\nexport function ${name}[<(][\\s\\S]*?\\n\\}\\n`, 'u').exec(
    read('SeatingPanelFit.tsx'),
  )?.[0] ?? '';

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

  it('stack by the wider of the two words, measured', () => {
    const drawn = control('ArrangeSwitch');

    expect(drawn).toContain('setTrack(widthOf(event))');
    expect(drawn).toMatch(
      /<WidestWord\s+labels=\{tabs\.map\(\(\{ label \}\) => label\)\}\s+size=\{SWITCH_SIZE\}\s+onWidth=\{setWord\}\s+\/>/u,
    );
    expect(drawn).toContain('stacked={!halvesHold(track, word)}');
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
    expect(control('SnapRow')).toMatch(
      /<WidestWord labels=\{\[words\.on, words\.off\]\} [^>]*onWidth=\{setState\} \/>/u,
    );
  });

  it('go one under the other by the label’s widest word, measured', () => {
    const drawn = control('SnapRow');

    expect(drawn).toContain('setRow(widthOf(event))');
    expect(drawn).toMatch(/<WidestWord labels=\{\[words\.snap\]\} [^>]*onWidth=\{setWord\} \/>/u);
    expect(drawn).toContain('const beside = stateBeside(row, word, state);');
    expect(drawn).toContain('style={[styles.row, !beside && styles.under]}');
    expect(drawn).toContain('style={beside && styles.label}');
    expect(read('SeatingPanelFit.tsx')).toMatch(/\n {2}under: \{ flexDirection: 'column',/u);
  });

  it('counts what OnOffSwitch draws around its word', () => {
    const drawn = read('../OnOffSwitch.tsx');

    expect(drawn).toContain('paddingHorizontal: tokens.spaceLg,');
    expect(drawn).toContain('borderWidth: 1,');
    expect(drawn).toContain('dot: { width: 10,');
    expect(drawn).toMatch(/beside: \{[^}]*gap: tokens\.spaceXs,/u);
    expect(SWITCH_AROUND).toBe(42);
  });
});

describe('Section with the field beside it (sc-207371)', () => {
  const panel = read('SeatingArrangePanel.tsx');

  it('goes one above the other by the widest word of both values, measured as they draw', () => {
    const drawn = control('SelectPair');

    expect(drawn).toContain('setRow(widthOf(event))');
    expect(drawn).toMatch(
      /words=\{\[onePerLine\(values\)\]\}\s+size=\{SELECT_SIZE\}\s+weight="medium"/u,
    );
    expect(drawn).toContain('const beside = selectsHold(row, word);');
    expect(panel).toMatch(/size=\{SELECT_SIZE\}\s+weight="medium"/u);
    expect(SELECT_SIZE).toBe(15);
  });

  it('pairs a table’s Section with Shape, and a row’s with its label', () => {
    expect(panel).toContain('values={[sectionName, t(SHAPE_KEY[item.one.shape])]}');
    expect(panel).toContain(
      '<SelectPair values={[sectionName]} first={nameField} second={sectionSelect} />',
    );
  });

  it('breaks a value at its hyphens and never cuts it short', () => {
    const select = /\nfunction SelectBox\([\s\S]*?\n\}\n/u.exec(panel)?.[0] ?? '';

    expect(select).toContain('{breakableName(value)}');
    expect(select).not.toContain('numberOfLines');
  });
});

describe('an open List row’s chairs on a tablet (sc-207371)', () => {
  const list = read('SeatingTabletList.tsx');

  it('take one layout from every chair’s own words', () => {
    expect(list).toContain("labels: chairs.map(({ seat }) => t('seating.seatN', { n: seat })),");
    expect(list).toContain('says: chairs.map((one) => chairWord(row.id, one).word),');
    expect(list).toContain('<View onLayout={onRoom}>');
    expect(list).toContain('layout != null && { width: layout.label },');
  });

  it('put the action on the line below only where the chair has one', () => {
    expect(list).toContain('const under = layout?.under === true && offer.pill != null;');
    expect(list).toContain('<View style={under && styles.actionUnder}>');
  });
});
