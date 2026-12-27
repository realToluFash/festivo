import { createInstance } from 'i18next';
import { describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import {
  type Naming,
  type Walk,
  answered,
  boxWords,
  countries,
  factsOf,
  forward,
  scrollsToPick,
  firstTurn,
  freshWalk,
  nameInSight,
  nameRow,
  nameScroll,
  offsetToPick,
  rowLabel,
  turnEnded,
  turnTo,
  walkNav,
} from './createWalk.ts';

const i18n = createInstance();
void i18n.init({
  resources: { en: { translation: en } },
  lng: 'en',
  interpolation: { escapeValue: false },
  initAsync: false,
});
const t = i18n.t;
const LISBON = { country: 'PT', zone: 'Europe/Lisbon' };
const READY: Walk = { ...freshWalk(LISBON), step: 3, name: 'Lumen Feiras', sent: 'creating' };

describe('what Create is answered', () => {
  it('says too many for now, until the time the server gave', () => {
    const until = new Date(2026, 10, 3, 10, 41);

    expect(answered(READY, { kind: 'limited', until })).toMatchObject({
      step: 3,
      sent: 'limited',
      lifts: until,
    });
  });

  it('tells a press refused for the Terms which they are, on the same step (sc-158263)', () => {
    expect(answered(READY, { kind: 'termsRefused', terms: '2027-01-15' })).toMatchObject({
      step: 3,
      sent: 'terms',
      termsNamed: '2027-01-15',
    });
  });

  it('says it did not work, on the same step', () => {
    expect(answered(READY, { kind: 'failed' })).toMatchObject({ step: 3, sent: 'failed' });
  });

  it('takes a refused name back to the name, with the server’s reason', () => {
    expect(answered(READY, { kind: 'refused', errors: { name: 'Too long.' } })).toMatchObject({
      step: 1,
      name: 'Lumen Feiras',
      refusal: 'Too long.',
      sent: 'idle',
    });
  });

  it('takes a refused country back to the country, keeping the pick', () => {
    expect(
      answered(READY, { kind: 'refused', errors: { countryCode: 'Choose a country.' } }),
    ).toMatchObject({ step: 2, country: 'PT', refusal: 'Choose a country.', sent: 'idle' });
  });
});

describe('before the currencies are read', () => {
  const unread: Naming = { locale: 'en', currencies: null };
  const country = { ...READY, step: 2 as const };

  it('names the country alone', () => {
    expect(rowLabel({ code: 'PT', name: 'Portugal' }, unread, t)).toBe('Portugal');
    expect(factsOf(country, '', t, false, unread).map((fact) => fact.key)).toEqual([
      'country',
      'timezone',
    ]);
  });

  it('says only the time zone the country brings', () => {
    expect(boxWords(country, t, unread)).toBe(
      'Time zone, from this device, Lisbon · Europe/Lisbon.',
    );
  });
});

describe('the countries', () => {
  it('are named in the reader’s language', () => {
    expect(countries('pt').find((each) => each.code === 'DE')?.name).toBe('Alemanha');
    expect(countries('en').find((each) => each.code === 'DE')?.name).toBe('Germany');
  });
});

describe('nameInSight', () => {
  const group = { top: 200, fieldEnd: 77, field: 52, bottom: 320, margin: 16 };

  it('leaves the step where it is when the whole group fits', () => {
    expect(nameInSight({ ...group, viewport: 400 })).toBeNull();
  });

  it('brings the help above the keys when the label still shows', () => {
    expect(nameInSight({ ...group, viewport: 300 })).toBe(36);
  });

  it('stops with the field and its margin below in sight when the help does not fit with them', () => {
    expect(nameInSight({ ...group, viewport: 100 })).toBe(193);
  });

  it('stops at the margin above the label when the help does not fit with it', () => {
    expect(nameInSight({ ...group, viewport: 140 })).toBe(184);
  });

  it('keeps the field whole when the label and field do not both fit, splitting what is left', () => {
    expect(nameInSight({ ...group, viewport: 60 })).toBe(221);
  });

  it('waits for the step to be laid out', () => {
    expect(nameInSight({ ...group, viewport: 0 })).toBeNull();
  });
});

describe('nameScroll', () => {
  it('asks again once the content the first letter grew is mounted, from the group’s new place', () => {
    const asked: number[] = [];
    const frames: (() => void)[] = [];
    const inSight = nameScroll(12, (run) => frames.push(run));
    inSight.scrollWith((y) => asked.push(y));
    inSight.viewport(100);
    inSight.group(200, 120);
    inSight.row(0, 52, 52);
    const placed = { viewport: 100, fieldEnd: 52, field: 52, margin: 12 };

    // Fabric's order: the content's new size, then the group a row lower, both before the mount.
    inSight.contentSized();
    inSight.group(228, 120);
    const beforeMount = asked.length;
    frames.splice(0).forEach((run) => run());

    expect(asked.slice(beforeMount)).toEqual([nameInSight({ ...placed, top: 228, bottom: 348 })]);
    expect(asked.at(-1)).not.toBe(nameInSight({ ...placed, top: 200, bottom: 320 }));
  });
});

describe('Organisation name on a phone on its side with the keys up', () => {
  // QA #39307 measured about 69 above the keys on Soirely_QA2_Phone, under the upright nav.
  const strip = 69 + walkNav(false) - walkNav(true);
  const margin = 12;

  it('fits the label and field with 12 above and below, under the shorter nav', () => {
    expect(walkNav(true)).toBe(44);
    expect(nameRow({ sideways: true, large: false }).height + 2 * margin).toBeLessThanOrEqual(
      strip,
    );
  });

  it('puts the label beside the field only there', () => {
    expect(nameRow({ sideways: true, large: false }).beside).toBe(true);
    expect(nameRow({ sideways: false, large: false })).toMatchObject({ beside: false });
    expect(walkNav(false)).toBe(52);
  });

  it('keeps the label above at the accessibility sizes, where the field comes first', () => {
    expect(nameRow({ sideways: true, large: true }).beside).toBe(false);
  });

  it('keeps the field in sight with its margins on arrival, the help one scroll down', () => {
    const row = nameRow({ sideways: true, large: false }).height;
    const scroll = nameInSight({
      viewport: strip,
      top: 200,
      fieldEnd: row,
      field: row,
      bottom: 300,
      margin,
    });
    expect(scroll).not.toBeNull();
    expect(200 - (scroll ?? 0)).toBeGreaterThanOrEqual(margin);
    expect(strip - (200 + row - (scroll ?? 0))).toBeGreaterThanOrEqual(margin);
  });

  it('shows the field whole with no margin where the strip is only the field (QA #40574)', () => {
    // Soirely_QA1_Phone: 52 between the 44 nav's rule and the keys.
    const row = nameRow({ sideways: true, large: false }).height;
    expect(
      nameInSight({ viewport: row, top: 200, fieldEnd: row, field: row, bottom: 300, margin }),
    ).toBe(200);
  });
});

describe('the walk turning between steps (qa3, #39178)', () => {
  const name: Walk = { ...freshWalk(LISBON), name: 'Lumen Feiras' };
  const country: Walk = { ...name, step: 2 };

  it('gives the arriving step a new turn, with the step it leaves as the one before', () => {
    expect(turnTo(firstTurn(name), country)).toEqual({
      walk: country,
      turn: 1,
      leaving: name,
      dir: 1,
    });
  });

  it('replaces a walk at the same step in place, so no second copy of it leaves', () => {
    const refused: Walk = { ...name, refusal: 'Give it a name' };
    const turned = turnTo(firstTurn(name), refused);

    expect(turned).toEqual({ walk: refused, turn: 0, leaving: null, dir: 1 });
  });

  it('turns back with the step it leaves behind it', () => {
    const back: Walk = { ...name, toPick: true };

    expect(turnTo(turnTo(firstTurn(name), country), back)).toEqual({
      walk: back,
      turn: 2,
      leaving: country,
      dir: -1,
    });
  });

  it('brings a picked country into view when Continue reaches the country step again (sc-100878)', () => {
    const zambia: Walk = { ...name, country: 'ZM' };

    expect(forward(zambia, t).toPick).toBe(true);
    expect(forward(name, t).toPick).toBe(true);
    expect(forward({ ...name, country: null, step: 1 }, t).refusal).toBeNull();
    expect(forward({ ...country, country: 'ZM' }, t).toPick).toBe(false);
  });

  it('stays on the country step with a country not sold, and moves on once a sold one is picked (sc-158854)', () => {
    const cuba: Walk = { ...country, country: 'CU' };

    expect(forward(cuba, t)).toBe(cuba);
    expect(forward({ ...cuba, country: 'NG' }, t).step).toBe(3);
    expect(forward({ ...name, country: 'CU' }, t).step).toBe(2);
  });

  it('never scrolls to the pick on the phone with a screen reader on (sc-100878)', () => {
    expect(scrollsToPick(true, false, { phone: true, readerOn: true })).toBe(false);
    expect(scrollsToPick(false, true, { phone: true, readerOn: true })).toBe(false);
    expect(scrollsToPick(true, false, { phone: true, readerOn: false })).toBe(true);
    expect(scrollsToPick(false, true, { phone: false, readerOn: true })).toBe(true);
    expect(scrollsToPick(false, false, { phone: true, readerOn: false })).toBe(false);
  });

  it('lets the leaving step go only at the end of the turn on screen', () => {
    const twice = turnTo(turnTo(firstTurn(name), country), { ...country, step: 3 });

    expect(turnEnded(twice, 1)).toBe(twice);
    expect(turnEnded(twice, 2).leaving).toBeNull();
  });
});

describe('the list after a cleared search (sc-186095)', () => {
  const heights = { header: 140, heading: 34, row: 61, list: 420 };

  it('stops with All countries on a row edge, so no country under it is cut', () => {
    for (const index of [10, 37, 38, 39, 120]) {
      const offset = offsetToPick(heights, index);
      const firstRow = heights.header + heights.heading;
      expect((offset + heights.heading - firstRow) % heights.row).toBe(0);
    }
  });

  it('keeps the picked row whole and near the middle', () => {
    const index = 38;
    const offset = offsetToPick(heights, index);
    const top = heights.header + heights.heading + index * heights.row;
    expect(top).toBeGreaterThanOrEqual(offset + heights.heading);
    expect(top + heights.row).toBeLessThanOrEqual(offset + heights.list);
    expect(Math.abs(top + heights.row / 2 - (offset + heights.list / 2))).toBeLessThanOrEqual(
      heights.row / 2,
    );
  });

  it('does not scroll for a row already in view at the top', () => {
    expect(offsetToPick(heights, 0)).toBe(0);
  });
});
