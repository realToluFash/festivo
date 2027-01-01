import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { LANGUAGES, speechIn } from '../writeToGuests/writeWords.ts';
import { AT, type Laid, SIX, TEN, TWO, TWO_STARTS, at, kitchen } from './stationEvening.ts';
import { type Now, begun, viewOf } from './stationNow.ts';
import { firstOf, seatName, storyWords, traySaid } from './stationWords.ts';
import { flagAdded, plateMarked } from './stationWorld.ts';

const english = speechIn('en');
const { t } = english.i18n;
const evening = (laid: readonly Laid[], station: string = AT.hot) =>
  begun({ at: at('20:21'), stations: [station], server: kitchen({ laid }) });
const front = (now: Now) => {
  const [one] = viewOf(now, t).here;
  if (one == null) throw new Error('No tray is here');

  return one;
};
const first = (now: Now) =>
  firstOf(front(now).faced).map(({ plate, items }) => [
    `${storyWords(english).position(plate.position)} · ${seatName(english, plate)}`,
    items.map((item) => item.name).join(),
  ]);
const said = (now: Now) => traySaid(english, front(now), { arrivedFirst: false, note: null });

describe('the words these screens ask for', () => {
  const asked = ['.', '../serviceNext', '../serviceLead']
    .map((folder) => join(__dirname, folder))
    .flatMap((folder) => readdirSync(folder).map((file) => join(folder, file)))
    .filter((file) => !file.includes('.test.'))
    .map((file) => readFileSync(file, 'utf8'))
    .flatMap((code) => [
      ...[...code.matchAll(/\bt\(([^,)]+)/g)].flatMap(([, asks]) =>
        [...(asks ?? '').matchAll(/'([\w]+\.[\w.]+)'/g)].map(([, key]) => key ?? ''),
      ),
      ...[...code.matchAll(/'(service\.[\w.]+)'/g)].map(([, key]) => key ?? ''),
    ]);

  it.each(LANGUAGES)('are all there, %s', (language) => {
    const { i18n } = speechIn(language);

    expect(asked.length).toBeGreaterThan(50);
    expect([...new Set(asked)].filter((key) => !i18n.exists(key, { count: 2 }))).toEqual([]);
  });
});

describe('what is dished first', () => {
  it('has the place on the tray and the seat as two numbers, for a flagged plate third from the left', () => {
    const last: Laid = {
      ...SIX,
      guests: [
        { seat: 1, dishes: ['jollof'], allergens: ['peanuts'] },
        { seat: 2, dishes: ['jollof'] },
        { seat: 3, dishes: ['curry'] },
      ],
    };

    expect(first(evening([last]))).toEqual([['Position 3 · Seat 1', 'Jollof rice']]);
    expect(said(evening([last]))).toContain(
      'Dish first with clean tools: Position 3 on the tray, Seat 1, Peanut allergy, Jollof rice.',
    );
  });

  it('has two flagged plates in the order they stand in, each with all its flags', () => {
    expect(first(evening([SIX]))).toEqual([
      ['Position 1 · Seat 8', 'Coconut curry'],
      ['Position 3 · Seat 6', 'Jollof rice'],
    ]);
    const lead = said(evening([SIX])).split('From your left')[0];
    expect(lead).toMatch(/Seat 8, .*[Pp]eanut.*, .*[Vv]egetarian.*Seat 6, .*[Ff]ish.*, .*[Mm]ilk/);
  });

  it('says it before the first plate, and each plate by its place on the tray', () => {
    const words = said(evening([SIX]));

    expect(words.indexOf('Dish first')).toBeGreaterThan(-1);
    expect(words.indexOf('Dish first')).toBeLessThan(words.indexOf('From your left'));
    expect(words).toContain('Position 2 on the tray, Seat 7');
  });

  it('leaves out a flagged plate with nothing from here, and says nothing when none is left', () => {
    const elsewhere: Laid = {
      ...TWO,
      guests: [
        {
          seat: 1,
          dishes: ['rolls'],
          allergens: ['peanuts'],
          marks: { rolls: ['on', '20:20'] },
        },
        { seat: 2, dishes: ['jollof'] },
      ],
    };

    expect(first(evening([elsewhere]))).toEqual([]);
    expect(said(evening([elsewhere]))).not.toContain('Dish first');
  });

  it('lets a plate go once all it needs from here is on, and keeps the others', () => {
    const now = plateMarked(evening([SIX]), 6, 8, 'on');
    expect(first(now)).toEqual([['Position 3 · Seat 6', 'Jollof rice']]);

    expect(first(plateMarked(now, 6, 6, 'on'))).toEqual([]);
  });

  it('takes in a plate flagged after the tray arrived, in its place', () => {
    const now = evening([TEN]);
    expect(first(now)).toEqual([]);

    expect(first(flagAdded(now, 10, 4, 'milk'))).toEqual([
      ['Position 1 · Seat 4', 'Jollof rice,Fried plantain'],
    ]);
  });

  it('asks the Pass to mark a flagged plate it has nothing for, and no more', () => {
    const now = evening([TWO_STARTS], AT.pass);
    const flagged = front(now).faced.filter((plate) => plate.flagged);

    expect(flagged.map((plate) => [plate.markThis, plate.items.length])).toEqual([[true, 0]]);
    expect(first(now)).toEqual([]);
    expect(said(now)).toContain('Mark this plate');
  });
});
