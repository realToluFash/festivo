import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { Section } from './guestPageRules.ts';
import { bringsBy, offsetOf, placeAt, placeRead } from './usePlaceOnPage.ts';

const FOLDER = join('src', 'demo', 'guestPage');
const read = (file: string) => readFileSync(join(FOLDER, file), 'utf8');

const TALL = new Map<Section, number>([
  ['needs', 180],
  ['companions', 420],
  ['contact', 640],
  ['reply', 1100],
]);
const ACROSS = new Map<Section, number>([
  ['needs', 200],
  ['companions', 440],
  ['contact', 200],
  ['reply', 520],
]);

describe('an iPad turned on a guest’s page keeps the card being read (sc-190519)', () => {
  it('takes the last card begun at the top edge, and how far into it the edge is', () => {
    expect(placeAt(TALL, 700)).toEqual({ section: 'contact', into: 60 });
    expect(offsetOf(ACROSS, placeAt(TALL, 700))).toBe(260);
  });

  it('keeps the top at the top, and a place above the first card', () => {
    expect(placeAt(TALL, 0)).toBeNull();
    expect(placeAt(TALL, 90)).toBeNull();
    expect(offsetOf(ACROSS, null)).toBe(0);
  });

  it('keeps the card through a turn whose whole page fits, and back again', () => {
    const contact = placeAt(TALL, 700);
    const upright = placeRead(contact, true, ACROSS, 0);

    expect(offsetOf(TALL, upright)).toBe(700);
    expect(placeRead(contact, false, ACROSS, 0)).toBeNull();
  });

  it('goes to the top where the card is no longer on the page', () => {
    expect(offsetOf(new Map(), { section: 'reply', into: 40 })).toBe(0);
  });
});

describe('a companion’s row is brought into view, whichever way it is hidden (sc-190519)', () => {
  const view = { top: 100, height: 600 };

  it('moves down to a row below, and up to a row above', () => {
    expect(bringsBy({ top: 690, height: 48 }, view)).toBe(54);
    expect(bringsBy({ top: -200, height: 48 }, view)).toBe(-316);
  });

  it('stays where a row is already in view', () => {
    expect(bringsBy({ top: 300, height: 48 }, view)).toBe(0);
  });

  it('shows the start of a row taller than the view', () => {
    expect(bringsBy({ top: 200, height: 900 }, view)).toBe(84);
  });
});

describe('an iPad turned keeps what is open and typed on a guest’s page (sc-190519)', () => {
  const screen = read('GuestPageScreen.tsx');
  const drawn = readdirSync(FOLDER).filter((file) => file.endsWith('.tsx'));

  it('lays every sheet beside the list, whose frame changes when the iPad is turned', () => {
    const list = screen.search(/<GuestListPage\b[^]*?\/>\s*<\/View>/u);
    const sheets = [
      'GuestMenu',
      'RecordSheet',
      'AgreeSheet',
      'MarkInvited',
      'TellSheet',
      'MessageSheet',
      'StandInSheet',
      'ReplaceAsk',
    ];

    expect(list).toBeGreaterThan(0);
    for (const sheet of sheets) expect(screen.indexOf(`<${sheet}`), sheet).toBeGreaterThan(list);
  });

  it.each(drawn)('%s draws one tree for every layout', (file) => {
    expect(read(file)).not.toMatch(
      /(?:\bphone|\bupright|\blandscape|layout [!=]== '\w+') (?:\?\s*\(?|&&\s*\(?)\s*</u,
    );
  });

  it('draws the cards once, side by side or one under another', () => {
    expect(read('GuestPage.tsx').match(/<PageCard\b/gu)).toHaveLength(1);
  });
});
