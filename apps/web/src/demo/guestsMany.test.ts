import { describe, expect, it } from 'vitest';

import { cssRule, stylesheet } from '../test-styles.ts';
import { WEDDING_GROUPS, groupedWedding } from './guestGroups.ts';
import { arrivedIn } from './guestRemove.ts';
import { type Reply, WEDDING, sampleGuests, viewOf } from './guests.ts';
import {
  MMW,
  emptyRevealBy,
  listRevealBy,
  lineWords,
  manyStart,
  moveMany,
  onlyCompanions,
  over,
  removeMany,
  removeQuestion,
  shownGuests,
  undoMany,
} from './guestsMany.ts';

const list = () => groupedWedding(sampleGuests(WEDDING));
const groups = [...WEDDING_GROUPS];
const EVERY_REPLY: ReadonlySet<Reply> = new Set<Reply>([
  'coming',
  'notSure',
  'noReply',
  'notComing',
  'notYet',
  'held',
  'walkIn',
]);

describe('select many guests (sc-3776)', () => {
  it('selects only the guests a filter shows, never a companion on their own', () => {
    const { view } = viewOf(list(), 'all', '', EVERY_REPLY, null, true, false, ['g-work']);
    const ids = shownGuests(view);

    expect(ids.length).toBeGreaterThan(0);
    expect(ids.every((id) => list().find((one) => one.id === id)?.group === 'g-work')).toBe(true);
  });

  it('says on the Held tab that companions are selected with their guest', () => {
    const { view } = viewOf(list(), 'held', '', EVERY_REPLY, null);

    expect(shownGuests(view)).toEqual([]);
    expect(onlyCompanions(view)).toBe(true);
  });

  it('moves every selected guest, counting one already there and one removed meanwhile', () => {
    const picked = new Set(['sophie', 'tomas', 'emeka', 'joaquin']);
    const done = moveMany(list(), picked, groups, 'g-bride', ['joaquin']);

    expect(lineWords(done.line)).toEqual([
      '2 moved to Bride’s side.',
      '1 was already in Bride’s side.',
      '1 not changed: someone else removed them.',
    ]);
    expect(done.list.find((one) => one.id === 'sophie')?.group).toBe('g-bride');
    expect(done.list.some((one) => one.id === 'joaquin')).toBe(false);
  });

  it('asks for only the guests it can remove, and names who has arrived', () => {
    const now = arrivedIn(list(), 'kwame', '18:05');
    const asked = removeQuestion(now, new Set(['kwame', 'tomas', 'nadia', 'sophie']));

    expect(asked).toEqual({
      goes: 3,
      companions: 1,
      replied: 1,
      stays: [{ name: 'Kwame Mensah', why: 'arrived' }],
    });
    expect(MMW.removeTitle(asked.goes, asked.companions)).toBe(
      'Remove 3 guests and their 1 companion?',
    );
    expect(MMW.removeTitle(3, 0)).toBe('Remove 3 guests?');
  });

  it('removes as one action, leaves the arrived, and Undo puts them all back as they were', () => {
    const now = arrivedIn(list(), 'kwame', '18:05');
    const done = removeMany(now, new Set(['kwame', 'tomas', 'nadia', 'sophie']));

    expect(lineWords(done.line)).toEqual([
      '3 guests and 1 companion removed.',
      '1 not changed: Kwame Mensah has arrived.',
      'Undo puts them all back as they were.',
    ]);
    expect(done.list.some((one) => one.id === 'kwame')).toBe(true);
    expect(undoMany(done.list, done.removed).map((one) => one.id)).toEqual(
      now.map((one) => one.id),
    );
  });

  it('removes nothing when everyone selected has arrived, and says so', () => {
    const now = arrivedIn(list(), 'kwame', '18:05');
    const done = removeMany(now, new Set(['kwame']));

    expect(done.removed).toEqual([]);
    expect(lineWords(done.line)).toEqual([
      'Nothing removed.',
      'Kwame Mensah has arrived, so they stay on the list.',
    ]);
  });

  it('acts on up to 2,000 at once', () => {
    expect(over(2000)).toBe(false);
    expect(over(2001)).toBe(true);
  });

  it('starts every state', () => {
    expect(manyStart('viewOnly').manages).toBe(false);
    expect(manyStart('removed').undo?.length).toBe(3);
  });

  it('names who stays in the rows’ order, not as ticked or added (sc-184313)', () => {
    const now = ['yusuf', 'sipho-dlamini', 'kwame'].reduce(
      (all, id) => arrivedIn(all, id, '18:05'),
      list(),
    );
    const ticked = new Set(['yusuf', 'sipho-dlamini', 'tomas', 'kwame']);
    const names = (line: ReturnType<typeof removeMany>['line']) =>
      line.kind === 'removed' || line.kind === 'nothingRemoved'
        ? line.stayed.map((one) => one.name)
        : [];

    expect(names(removeMany(now, ticked).line)).toEqual([
      'Kwame Mensah',
      'Sipho Dlamini',
      'Yusuf Ibrahim',
    ]);
    expect(
      names(removeMany(now, ticked, ['yusuf', 'tomas', 'kwame', 'sipho-dlamini']).line),
    ).toEqual(['Yusuf Ibrahim', 'Kwame Mensah', 'Sipho Dlamini']);
    expect(removeQuestion(now, ticked, ['sipho-dlamini']).stays.map((one) => one.name)).toEqual([
      'Sipho Dlamini',
      'Kwame Mensah',
      'Yusuf Ibrahim',
    ]);
  });

  it('starts both demo results naming who stays in its rows’ order, across sections (sc-184313)', () => {
    const nothing = manyStart('nothingRemovedTwelve').line;
    const removed = manyStart('removed').line;

    expect(nothing?.kind === 'nothingRemoved' && nothing.stayed.map((one) => one.name)).toEqual([
      'Amaka Eze',
      'Kwame Mensah',
      'Tomás Ferreira',
      'Bisi Adewale',
      'Catarina Reis',
      'Dami Oladipo',
      'Elif Kaya',
      'Femi Ogundipe',
      'Lina Saleh',
      'Noor Rahman',
      'Sipho Dlamini',
      'Yusuf Ibrahim',
    ]);
    expect(removed?.kind === 'removed' && removed.stayed).toEqual([
      { name: 'Carlos Mendoza', why: 'companionArrived' },
      { name: 'Kwame Mensah', why: 'arrived' },
      { name: 'Sipho Dlamini', why: 'arrived' },
      { name: 'Yusuf Ibrahim', why: 'arrived' },
    ]);
  });

  it('names twelve arrived guests on the tallest lines the dock holds (sc-173674)', () => {
    const nothing = manyStart('nothingRemovedTwelve');
    const kept = manyStart('removedTwelveKept');

    expect(nothing.line).toMatchObject({ kind: 'nothingRemoved' });
    expect(nothing.line?.kind === 'nothingRemoved' && nothing.line.stayed).toHaveLength(12);
    expect(kept.line).toMatchObject({ kind: 'removed', guests: 4 });
    expect(kept.line?.kind === 'removed' && kept.line.stayed).toHaveLength(12);
    expect(kept.undo).toHaveLength(4);
  });

  it("says Nothing removed with one sentence per guest who stays, in sc-1454's words", () => {
    const line = {
      kind: 'nothingRemoved',
      stayed: [
        { name: 'Kwame Mensah', why: 'arrived' },
        { name: 'Ada Obi', why: 'companionArrived' },
      ],
    } as const;

    expect(lineWords({ ...line, stayed: [...line.stayed] })).toEqual([
      'Nothing removed.',
      'Kwame Mensah has arrived, so they stay on the list.',
      'A companion of Ada Obi has arrived, so they stay on the list.',
    ]);
    expect(MMW.notChangedArrived(line.stayed)).toBe(
      '2 not changed: Kwame Mensah has arrived and a companion of Ada Obi has arrived.',
    );
  });

  it("joins three or more in the product's British English, with no comma before and (sc-184313)", () => {
    expect(
      MMW.notChangedArrived([
        { name: 'Carlos Mendoza', why: 'companionArrived' },
        { name: 'Sipho Dlamini', why: 'arrived' },
        { name: 'Yusuf Ibrahim', why: 'arrived' },
      ]),
    ).toBe(
      '3 not changed: a companion of Carlos Mendoza has arrived, Sipho Dlamini has arrived and Yusuf Ibrahim has arrived.',
    );
  });
});

describe('the docked line keeps to half the window and scrolls within (sc-173674)', () => {
  it('caps the line and lets it scroll', () => {
    const said = cssRule('.gb .gm-said', stylesheet(import.meta.dirname, 'guestsMany.css'));

    expect(said).toContain('max-height: 50dvh;');
    expect(said).toContain('overflow-y: auto;');
  });
});

describe('the window after a removal empties the event at 320 (sc-178168, #182972)', () => {
  it('moves up from the foot so Add guest rests 8 px above the line while the heading still fits', () => {
    expect(emptyRevealBy(-180, -296, -188, 118, 8)).toBe(-298);
  });

  it('puts the heading’s top at the window’s top when the gap would clip it but both fit without it (#185794)', () => {
    expect(emptyRevealBy(-180, -300, -188, 118, 8)).toBe(-300);
    expect(emptyRevealBy(-40, -256, -144, 118, 8)).toBe(-256);
  });

  it('keeps the whole of Add guest 8 px above the line when a Draft’s heading and button cannot fit together (17 Dec)', () => {
    expect(emptyRevealBy(-40, -300, -144, 118, 8)).toBe(-254);
  });

  it('leaves the window still while any of the card shows, even with Add guest under the line', () => {
    expect(emptyRevealBy(400, 4, 100, 118, 8)).toBe(0);
    expect(emptyRevealBy(420, 300, 412, 118, 8)).toBe(0);
  });
});

describe('the window after a removal that leaves guests shown at 320 (sc-178168, #187784)', () => {
  it('brings No guests match back with its top at the window’s top', () => {
    expect(listRevealBy(-160, -37, 118, true)).toBe(-160);
  });

  it('brings the last row back with its top at the window’s top', () => {
    expect(listRevealBy(-120, -64, 118, false)).toBe(-120);
  });

  it('keeps a row taller than the room with its foot on the docked line', () => {
    expect(listRevealBy(-300, -20, 118, false)).toBe(-138);
  });

  it('leaves the window still while any of the last row or the panel shows', () => {
    expect(listRevealBy(-40, 12, 118, false)).toBe(0);
    expect(listRevealBy(-100, 23, 118, true)).toBe(0);
  });
});
