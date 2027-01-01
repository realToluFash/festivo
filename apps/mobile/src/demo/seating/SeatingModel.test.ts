import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { padFor, rowPlace } from '../../kit/seatingCaption.ts';
import { type Action, LIST_EMPTY, reduce, tight, readRoom } from './SeatingActs.ts';
import {
  CARD_GAP,
  CARD_ROOM,
  CARD_ROOM_TOP,
  CHAIR_HIT,
  cardPillTop,
  cardRingReach,
  CHAIR_R,
  PILL_W,
  cardPillLeft,
  HANDLE_HIT,
  bounds,
  cardNames,
  extent,
  ringPlaces,
  PAD_FRAME,
  clearCorner,
  wordsBox,
  PAD_UNDER_TOOLS,
  chairPoints,
  chairTarget,
  chairSides,
  handlePoints,
  handleReach,
  inside,
  keepsClear,
  detailOf,
  feetInches,
  fit,
  free,
  heldInside,
  metres,
  nearestFree,
  overlapping,
  overlaps,
  parseMetres,
  pct,
  reachOf,
  sideFrom,
  turn,
  CARD_DRAWING_H,
  CARD_DRAWING_W,
  CARD_W,
  PILL_H,
  PILL_STEP,
  cardScale,
  chairPillAt,
  wordsAt,
  nameAt,
  ringAbout,
  litAbout,
  roomWords,
  drawnBodies,
  lettersBox,
  platedNames,
  plateLabels,
  wordsApart,
  ROOM_RING_STEP,
  clearStack,
  ringPills,
  stackPlaces,
  ringAt,
  outWords,
  ringOut,
  stackOn,
  tipPlace,
  tipArea,
} from './SeatingGeometry.ts';
import {
  SEATING_STATES,
  type Seating,
  type Choice,
  accName,
  addBarShown,
  cardMarks,
  chairChosenWords,
  chairMarks,
  onChair,
  choicesOn,
  ringsOf,
  editable,
  freeCount,
  handlesLive,
  itemOf,
  isTable,
  litNow,
  listed,
  sectionDeleteLine,
  nobodyComing,
  placedCount,
  roomLine,
  sectionContents,
  seatedCount,
  seatingStateOf,
  summaryLine,
  tableCount,
  trayCount,
  whatGoes,
  withoutCount,
  withSpace,
  ofWords,
  partyOf,
  groupCounts,
  trayShown,
  seatedId,
  seatOf,
  swapLine,
  cardChairTargets,
  namedOn,
  sheetPaper,
} from './SeatingModel.ts';
import { ANA, COMING, PRIYA, ROOM, SADE } from './SeatingSample.ts';
import { assistantFor, blank, startOf } from './SeatingStart.ts';
import { SEATING_BOARDS } from './SeatingBoards.ts';
import { W, say } from './SeatingWords.ts';
import { tokens } from '../../theme/tokens.ts';
import { LABEL_LINE, wholeLineHeight } from '../../layout/textSize.ts';

const run = (m: Seating, ...actions: Action[]) => actions.reduce(reduce, m);
const moved = (m: Seating, id: string, change: Partial<Seating['items'][number]>): Seating => ({
  ...m,
  items: m.items.map((it) => (it.id === id ? { ...it, ...change } : it)),
});
const pad = startOf(null, 'landscape');
const phone = startOf(null, 'phone');
const item = (m: Seating, id: string) => {
  const it = itemOf(m, id);
  if (it == null) throw new Error(id);
  return it;
};

describe('the states', () => {
  it('are seating-a-spec §6’s, by the names both demos use', () => {
    expect(SEATING_STATES).toHaveLength(192);
    expect(new Set(SEATING_STATES).size).toBe(SEATING_STATES.length);
    expect(SEATING_STATES.slice(0, 5)).toEqual([
      'plan',
      'noPlan',
      'startBlank',
      'startRange',
      'newPlan',
    ]);
    expect(SEATING_STATES.slice(-7)).toEqual([
      'guestSeat',
      'guestNoSeat',
      'guestCanView',
      'changePlan',
      'changePlanNear',
      'changeTables',
      'changeList',
    ]);
    expect(seatingStateOf('corner')).toBe('corner');
    expect(seatingStateOf('Corner')).toBeNull();
  });

  it('each open on the iPad on its side, upright and the iPhone', () => {
    for (const state of SEATING_STATES)
      for (const layout of ['landscape', 'portrait', 'phone'] as const)
        expect(startOf(state, layout).layout, `${state} ${layout}`).toBe(layout);
  });

  it('a state the app does not have opens the plan in use', () => {
    for (const state of ['tabOrder', 'arrows', 'duplicateKey', 'screenReader', 'several'] as const)
      expect(startOf(state, 'landscape').items).toEqual(pad.items);
    expect(startOf('rect', 'phone').chosen).toBeNull();
    expect(startOf('refresh', 'landscape').refreshing).toBe(false);
  });

  it('are each a board on the demo home, deep-linked into the wedding', () => {
    expect(SEATING_BOARDS.map((board) => board.state)).toEqual([...SEATING_STATES]);
    expect(SEATING_BOARDS[0]?.href).toBe('/demo/events/evt-wed-4?area=seating&state=plan');
  });
});

describe('the sample agrees with Messaging B (142 invited, 96 coming)', () => {
  it('planning: 13 tables, 122 seats, 84 seated, 12 without a seat, 36 free', () => {
    expect(tableCount(pad.items)).toBe(13);
    expect(pad.items.reduce((n, it) => n + it.chairs.length, 0)).toBe(122);
    expect(seatedCount(pad.items)).toBe(84);
    expect(trayCount(pad.tray)).toBe(12);
    expect(seatedCount(pad.items) + trayCount(pad.tray)).toBe(COMING);
    expect(freeCount(pad.items)).toBe(36);
  });

  it('Without a seat counts the rows it lists, the undecided too while Not sure yet is on (sc-177723)', () => {
    expect(withoutCount({ ...pad, showNotYet: true })).toBe(15);
    expect(withoutCount({ ...pad, showNotYet: false })).toBe(12);
  });

  it('the tray and the phone’s fold row both show that count (sc-177723)', () => {
    const at = (file: string) => readFileSync(join('src', 'demo', 'seating', file), 'utf8');
    expect(at('SeatingPanel.tsx')).toMatch(
      /export function Tray\([\s\S]*?const count = withoutCount\(m\);/u,
    );
    expect(at('SeatingPhone.tsx')).toMatch(
      /function Without\([\s\S]*?const rows = unseated\(m\);\s*const n = withoutCount\(m\);/u,
    );
  });

  it('on the day: 93 seated, Joaquín Ruiz + 1 and Marta Silva without, 27 free', () => {
    expect(summaryLine(phone, COMING)).toBe('13 tables · 93 of 96 seated · 27 seats free');
    expect(phone.tray.map((p) => p.lead)).toEqual(['Joaquín Ruiz', 'Marta Silva']);
    expect(withSpace(phone.items).map((it) => it.name)).toEqual([
      'Table 4',
      'Table 8',
      'Table 9',
      'Table 10',
      'Bar 1',
      'Bar 2',
      'Row A',
      'Interpreter',
    ]);
  });

  it('seats nobody twice, and nobody seated is also without a seat', () => {
    for (const day of [false, true]) {
      const m = day ? phone : pad;
      const seated = m.items.flatMap((it) =>
        it.chairs.flatMap((c) => (c.state === 'taken' && c.who != null ? [c.who] : [])),
      );
      expect(new Set(seated).size, day ? 'on the day' : 'planning').toBe(seated.length);
      expect(seated.filter((who) => m.tray.some((p) => p.lead === who))).toEqual([]);
    }
  });

  it('counts what stands in each section, and in none', () => {
    expect(sectionContents(pad, 'stage')).toEqual({
      tables: 5,
      rows: 0,
      singleSeats: 0,
      seats: 50,
    });
    expect(sectionContents({ ...pad, items: [] }, 'stage')).toMatchObject({ tables: 0, seats: 0 });
    expect(sectionContents(pad, null)).toEqual({ tables: 1, rows: 1, singleSeats: 2, seats: 16 });
    expect(roomLine(pad)).toBe('Main hall · 24 m × 18 m');
    expect(roomLine({ ...pad, units: 'us' })).toBe('Main hall · 78 ft 9 in × 59 ft 1 in');
  });
});

describe("a colleague's initials", () => {
  const corners = [
    { x: 100, y: 100 },
    { x: 200, y: 100 },
    { x: 100, y: 200 },
  ];

  it("move to the next corner rather than cover a neighbour's count", () => {
    const count = wordsBox(115, 111, '10 of 10', 12, false);
    expect(clearCorner(corners, 30, 22, [count])).toEqual({ x: 200, y: 100 });
  });

  it('keep the first corner when it is clear, and when every corner is covered', () => {
    expect(clearCorner(corners, 30, 22, [wordsBox(400, 400, 'Table 2', 12, false)])).toEqual(
      corners[0],
    );
    const everywhere = { x: 0, y: 0, w: 1000, h: 1000 };
    expect(clearCorner(corners, 30, 22, [everywhere])).toEqual(corners[0]);
  });
});

describe('a colleague’s initials on a round table (sc-31783)', () => {
  const upright = startOf(null, 'portrait');
  const t7 = upright.items.find((it) => it.id === 't7');

  it('cover no table’s name or count from 40%, Table 2’s "10 of 10" above included', () => {
    expect(t7).toBeDefined();
    if (t7 == null) return;
    [0.2, 0.23, 0.25, 0.335, 0.5, 0.75, 1].forEach((s) => {
      const floor = upright.room.l * s;
      const words = upright.items.flatMap((it) => {
        if (it.kind === 'single') return [];
        const cx = it.x * s;
        const cy = it.y * s;
        if (detailOf(s) === 'out') {
          const by = wordsAt(it, cy, s, floor);
          return [
            wordsBox(cx, by, it.name, 12, false),
            wordsBox(cx, by + 25, '10 of 10', 12, false),
          ];
        }
        return it.kind === 'row'
          ? []
          : [wordsBox(cx, nameAt(it, cy, s, floor), it.name, 12, false)];
      });
      const r = extent(t7).x * s + 2 + 5;
      const at = clearCorner(ringPlaces(t7.x * s, t7.y * s, r, 30, 22), 30, 22, words);
      const mark = { x: at.x, y: at.y, w: 30, h: 22 };
      words.forEach((b) =>
        expect(
          mark.x < b.x + b.w &&
            b.x < mark.x + mark.w &&
            mark.y < b.y + b.h &&
            b.y < mark.y + mark.h,
          `at ${pct(s)}%`,
        ).toBe(false),
      );
    });
  });

  it('take the place that covers least when every place covers a word', () => {
    const places = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ];
    const words = [
      { x: 0, y: 0, w: 30, h: 22 },
      { x: 120, y: 0, w: 30, h: 22 },
    ];
    expect(clearCorner(places, 30, 22, words)).toEqual({ x: 100, y: 0 });
  });
});

describe('the iPad room’s words below 50% (sc-31783)', () => {
  const upright = startOf(null, 'portrait');
  const t7 = upright.items.find((it) => it.id === 't7');
  const t9 = upright.items.find((it) => it.id === 't9');
  const marksOf = (m: Seating) => {
    const marks: Record<string, { rings?: readonly Choice[]; lit?: true }> = {};
    const add = (id: string, mark: { rings?: readonly Choice[]; lit?: true }) =>
      (marks[id] = { ...marks[id], ...mark });
    [...m.lit, ...(m.chosen == null ? [] : [m.chosen])].forEach((id) => add(id, { lit: true }));
    Object.keys(m.rings).forEach((id) => add(id, { rings: choicesOn(m, id) }));
    return marks;
  };
  const says = (m: Seating, s: number) =>
    roomWords(m.items, marksOf(m), { s, ox: 0, oy: 0 }, m.room, ofWords).says;
  const UPRIGHT = [0.229, 0.235, 0.24, 0.249];

  it('say every name and count from the upright iPad’s 46% with Priya’s ring on Table 7', () => {
    const m = startOf('presenceChose', 'portrait');
    UPRIGHT.forEach((s) => expect(says(m, s), `at ${pct(s)}%`).toBe('all'));
  });

  const kept = (m: Seating, s: number, marks = marksOf(m)) => {
    const said = roomWords(m.items, marks, { s, ox: 0, oy: 0 }, m.room, ofWords);
    return said.says === 'all' ? null : said.words;
  };
  const apart = (m: Seating, s: number, marks = marksOf(m)) => {
    const words = kept(m, s, marks) ?? [];
    const boxes = words.flatMap((w) => {
      const it = item(m, w.id);
      const name = { id: w.id, box: lettersBox(w.name.x, w.name.y, it.name, 12, false) };
      if (w.count == null) return [name];
      const count = { id: w.id, box: lettersBox(w.count.x, w.count.y, ofWords(it), 12, false) };
      const bar = { id: w.id, box: { x: w.count.x - 22, y: w.name.y + 10, w: 44, h: 5 } };
      return [name, count, bar];
    });
    const meet = (a: { x: number; y: number; w: number; h: number }, b: typeof a) =>
      a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    const bodies = m.items.flatMap((it) =>
      drawnBodies(it, { s, ox: 0, oy: 0 }).map((box) => ({ id: it.id, box })),
    );
    const rings = m.items.flatMap((it) => {
      const deep = stackOn(marks[it.id]?.rings ?? [], detailOf(s)).length;
      if (deep === 0) return [];
      const size = ringAbout(it, s, detailOf(s), marks[it.id]?.lit === true);
      return [ringAt(it, it.x * s, it.y * s, size, deep)];
    });
    const walls = { x: 0, y: 0, w: m.room.w * s, h: m.room.l * s };
    const inWalls = (b: typeof walls) =>
      b.x >= walls.x &&
      b.y >= walls.y &&
      b.x + b.w <= walls.x + walls.w &&
      b.y + b.h <= walls.y + walls.h;
    return (
      wordsApart(
        boxes.map((b) => b.box),
        rings,
      ) &&
      boxes.every(
        (a) => inWalls(a.box) && bodies.every((b) => b.id === a.id || !meet(a.box, b.box)),
      )
    );
  };

  it('keep each name clear of her ring where her ring about a lit table reaches the count above it, the 412 refusal included', () => {
    (['presenceBoth', 'stepRefused'] as const).forEach((state) => {
      const m = startOf(state, 'portrait');
      expect(m.chosen != null && m.rings[m.chosen] != null, state).toBe(true);
      UPRIGHT.forEach((s) => {
        const words = kept(m, s);
        expect(words, `${state} at ${pct(s)}%`).not.toBeNull();
        expect(words?.length, `${state} at ${pct(s)}%`).toBeGreaterThan(m.items.length / 2);
        expect(apart(m, s), `${state} at ${pct(s)}%`).toBe(true);
      });
    });
  });

  it('drop a count whose bar a colleague’s ring crosses, though its letters are clear (sc-5033)', () => {
    const s = 0.2;
    const t1 = item(upright, 't1');
    const t9 = item(upright, 't9');
    const a = { ...t1, name: 'T', x: 1000, y: 1000 };
    const by = outWords(a, a.x * s, a.y * s, s, upright.room.l * s, 0).name.y;
    const b = {
      ...t9,
      name: 'B',
      rot: 0,
      x: (a.x * s - 10) / s - t9.w / 2,
      y: (by + 8) / s - t9.l / 2,
    };
    const room: Seating = { ...upright, items: [a, b] };
    const chose = startOf('presenceChose', 'portrait');
    const priya = Object.keys(chose.rings).flatMap((id) => choicesOn(chose, id))[0];
    if (priya == null) throw new Error('sample');
    const marks = { [b.id]: { rings: [priya] } };
    const said = roomWords(room.items, marks, { s, ox: 0, oy: 0 }, room.room, ofWords);
    expect(said.says).toBe('some');
    const words = said.says === 'some' ? said.words : [];
    expect(words.find((w) => w.id === a.id)?.name).toEqual({ x: a.x * s, y: by });
    expect(words.find((w) => w.id === a.id)?.count).toBeNull();
    expect(apart(room, s, marks)).toBe(true);
  });

  it('drop only the words that meet, each item keeping what is clear and none on another item, down to the smallest Fit (sc-5033)', () => {
    expect(says(upright, 0.229)).toBe('all');
    [0.13, 0.1, 0.055].forEach((s) => {
      expect(apart(upright, s, {}), `at ${pct(s)}%`).toBe(true);
    });
    expect(kept(upright, 0.13, {})?.length).toBeGreaterThan(upright.items.length / 2);
  });

  describe('in qa7’s denser room (#142490): ten round tables 3.3 m apart, a 10-seat Row A at the back wall', () => {
    const round = upright.items.find((it) => it.kind === 'round');
    const row = upright.items.find((it) => it.kind === 'row');
    if (round == null || row == null) throw new Error('sample');
    const tables = Array.from({ length: 10 }, (_, i) => ({
      ...round,
      id: `d${i + 1}`,
      name: `Table ${i + 1}`,
      x: 540 + (i % 5) * 330,
      y: 1040 + Math.floor(i / 5) * 330,
      sec: null,
    }));
    const rowA = {
      ...row,
      x: 1200,
      y: 1700,
      chairs: Array.from({ length: 10 }, (_, k) => row.chairs[k % row.chairs.length]!),
    };
    const dense: Seating = { ...upright, items: [...tables, rowA] };

    it('names every item at the upright Fit, and the tables whose count is clear keep it', () => {
      const words = kept(dense, 0.23, {}) ?? [];
      expect(words.map((w) => w.id).sort()).toEqual(dense.items.map((it) => it.id).sort());
      const counted = words.filter((w) => w.count != null).map((w) => w.id);
      expect(counted).toEqual(['d6', 'd7', 'd8', 'd9', 'd10']);
      expect(apart(dense, 0.23, {})).toBe(true);
    });

    it('still names the room at a smaller Fit, no name over another item', () => {
      [0.2, 0.17, 0.14].forEach((at) => {
        expect(kept(dense, at, {})?.length, `at ${pct(at)}%`).toBeGreaterThan(
          dense.items.length / 2,
        );
        expect(apart(dense, at, {}), `at ${pct(at)}%`).toBe(true);
      });
    });
  });

  it('say everything from 50%, where the room draws its chairs', () => {
    expect(says(startOf('presenceBoth', 'portrait'), 0.25)).toBe('all');
  });

  it('put a ringed table’s name below its ring from 50%, and draw a neighbour’s name its ring meets on white', () => {
    const at52 = 0.26;
    const chose = startOf('presenceChoseFit', 'portrait');
    const t7c = item(chose, 't7');
    const ring = ringAbout(t7c, at52, detailOf(at52), false);
    const y = nameAt(t7c, t7c.y * at52, at52, chose.room.l * at52, ring.hy);
    expect(y - 10, 'letters start past the ring').toBeGreaterThan(t7c.y * at52 + ring.hy);
    const view = { s: at52, ox: 0, oy: 0 };
    expect([...platedNames(chose.items, marksOf(chose), view, chose.room)]).toEqual([]);
    const both = startOf('presenceBothFit', 'portrait');
    expect([...platedNames(both.items, marksOf(both), view, both.room)]).toEqual(['t2']);
    expect([...platedNames(both.items, marksOf(both), { ...view, s: 0.229 }, both.room)]).toEqual(
      [],
    );
  });

  it('plate only the name of a table a ring meets, and draw the room’s words with that plate', () => {
    const both = startOf('presenceBothFit', 'portrait');
    const labels = ['t2.name', 't2.seats', 't7.name'].map(
      (key): { key: string; plate?: boolean } => ({ key }),
    );
    plateLabels(
      labels,
      platedNames(both.items, marksOf(both), { s: 0.26, ox: 0, oy: 0 }, both.room),
    );
    expect(labels.filter((l) => l.plate === true).map((l) => l.key)).toEqual(['t2.name']);
    const room = readFileSync(join(__dirname, 'SeatingRoom.tsx'), 'utf8');
    expect(room).toContain('plateLabels(labels, platedNames(items, looks, v, m.room))');
    expect(room).toContain('label.plate === true && styles.plate]');
  });

  it('go round the table alone below 50%, where its chairs are not drawn, and round its chairs from 50%', () => {
    if (t7 == null) return;
    expect(ringAbout(t7, 0.2, 'out', false).r).toBeCloseTo(90 * 0.2 + 3.5);
    expect(ringAbout(t7, 0.3, 'fit', false).r).toBeCloseTo(extent(t7).x * 0.3 + 2 + 3.5);
  });

  it('keep a lit table’s Tint inside its colleague’s ring, the ring hugging it, below 50% and from it', () => {
    expect(t7).toBeDefined();
    expect(t9).toBeDefined();
    if (t7 == null || t9 == null) return;
    [0.229, 0.3, 0.6].forEach((s) => {
      const detail = detailOf(s);
      const lit = litAbout(t7, s, detail);
      const gapInside = ringAbout(t7, s, detail, true).r - 2;
      expect(gapInside, `round at ${pct(s)}%`).toBeGreaterThanOrEqual(lit.x);
      expect(gapInside - lit.x, `round at ${pct(s)}%`).toBeLessThan(2);
      const square = litAbout(t9, s, detail);
      const ring = ringAbout(t9, s, detail, true);
      expect(ring.gw, `square at ${pct(s)}%`).toBeGreaterThanOrEqual(square.x);
      expect(ring.gh, `square at ${pct(s)}%`).toBeGreaterThanOrEqual(square.y);
      expect(ring.gw - square.x, `square at ${pct(s)}%`).toBeLessThan(3);
    });
    expect(litAbout(t7, 0.229, 'out').x).toBeCloseTo(90 * 0.229 + 10);
  });

  it('count a ring as running through a word only where its stroke crosses it', () => {
    const ring = { cx: 100, cy: 100, hx: 30, hy: 30, round: true, stroke: 5 };
    expect(wordsApart([{ x: 90, y: 90, w: 20, h: 16 }], [ring])).toBe(true);
    expect(wordsApart([{ x: 90, y: 125, w: 20, h: 16 }], [ring])).toBe(false);
    expect(wordsApart([{ x: 90, y: 140, w: 20, h: 16 }], [ring])).toBe(true);
    const square = { ...ring, round: false, stroke: 3 };
    expect(wordsApart([{ x: 60, y: 92, w: 20, h: 16 }], [square])).toBe(false);
    expect(
      wordsApart(
        [
          { x: 0, y: 0, w: 20, h: 16 },
          { x: 10, y: 8, w: 20, h: 16 },
        ],
        [],
      ),
    ).toBe(false);
  });
});

describe('the iPhone room card (sc-31783)', () => {
  const room = startOf(null, 'phone');
  const meet = (
    a: { x: number; y: number; w: number; h: number },
    b: { x: number; y: number; w: number; h: number },
  ) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

  it('says each name once, inside the walls, crossing no other name and no other item, from the SE to the Pro Max', () => {
    [319, 337, 345, 362, 374].forEach((inner) => {
      const s = (inner - 12) / room.room.w;
      const v = { s, ox: 6, oy: 6 };
      const names = cardNames(room.items, v, room.room);
      expect(names.map((n) => n.id)).toEqual(room.items.map((it) => it.id));
      const boxes = names.map((n) => {
        const it = room.items.find((one) => one.id === n.id);
        const w = wordsBox(0, 0, it?.name ?? '', 12, false).w;
        return { id: n.id, x: n.x - w / 2, y: n.y - 8, w, h: 16 };
      });
      boxes.forEach((b, i) => {
        const said = `${b.id} at ${inner}`;
        expect(b.x, said).toBeGreaterThanOrEqual(v.ox);
        expect(b.y, said).toBeGreaterThanOrEqual(v.oy);
        expect(b.x + b.w, said).toBeLessThanOrEqual(v.ox + room.room.w * s);
        expect(b.y + b.h, said).toBeLessThanOrEqual(v.oy + room.room.l * s);
        boxes.slice(i + 1).forEach((o) => expect(meet(b, o), `${said} and ${o.id}`).toBe(false));
        room.items
          .filter((it) => it.id !== b.id)
          .forEach((it) => {
            const e = bounds(it);
            const body = {
              x: v.ox + (it.x - e.x) * s,
              y: v.oy + (it.y - e.y) * s,
              w: 2 * e.x * s,
              h: 2 * e.y * s,
            };
            expect(meet(b, body), `${said} over ${it.id}`).toBe(false);
          });
      });
    });
  });

  it('keeps a row of tables’ names on one side of the row, at every phone width', () => {
    for (let inner = 310; inner <= 380; inner += 1) {
      const s = (inner - 12) / room.room.w;
      const names = cardNames(room.items, { s, ox: 6, oy: 6 }, room.room);
      const sides = (ids: string[]) =>
        new Set(
          ids.map((id) => {
            const it = room.items.find((one) => one.id === id);
            const at = names.find((n) => n.id === id);
            return it == null || at == null ? 'none' : at.y > 6 + it.y * s ? 'below' : 'above';
          }),
        );
      expect([...sides(['t1', 't2', 't3', 't4', 't5'])], `row 1 at ${inner}`).toHaveLength(1);
      expect([...sides(['t6', 't7', 't8', 't9', 't10'])], `row 2 at ${inner}`).toHaveLength(1);
      expect([...sides(['bar1', 'bar2'])], `the bars at ${inner}`).toHaveLength(1);
    }
  });
});

describe('the room to scale', () => {
  it('fits at 50% on its side and 46% upright, as the boards draw', () => {
    expect(pct(fit(632, 730, ROOM).s)).toBe(50);
    expect(pct(fit(786, 560, ROOM).s)).toBe(46);
  });

  it('keeps the walls clear of the tools, and fills its box once the tools sit outside it', () => {
    const under = run(pad, { type: 'laid', w: 786, h: 560, pad: PAD_UNDER_TOOLS });
    expect(under.shown).toEqual(fit(786, 560, ROOM, PAD_UNDER_TOOLS));
    const out = run(under, { type: 'laid', w: 786, h: 560, pad: PAD_FRAME });
    expect(out.shown).toEqual(fit(786, 560, ROOM, PAD_FRAME));
    expect(out.shown?.s ?? 0).toBeGreaterThan(under.shown?.s ?? 0);
    expect(run(out, { type: 'fit' }).shown).toEqual(out.shown);
  });

  it('opens a room at 25% with its caption above the wall while the room ends inside the drawing', () => {
    const caption = { w: 142, h: 18 };
    const row = padFor(caption.h);
    const opens = (h: number, l: number) => {
      const v = fit(412, h, { ...ROOM, l }, row);
      return { percent: pct(v.s), oy: v.oy, over: rowPlace(caption, v, 412, null).over };
    };

    for (const h of [330, 354, 374])
      expect(opens(h, 1800), `18 m in ${h}`).toEqual({ percent: 25, oy: row[0], over: false });
    expect(opens(354, 1500)).toEqual({ percent: 25, oy: row[0], over: false });
    expect(opens(374, 3000)).toMatchObject({ percent: 25, over: true });
  });

  it('slides a longer room up to the centre with no jump', () => {
    const row = padFor(18);
    const at = (l: number) => fit(412, 374, { ...ROOM, l }, row).oy;
    const centred = (l: number) => row[0] + (374 - row[0] - row[2] - l * 0.125) / 2;

    for (let l = 1600; l < 3600; l += 10) {
      expect(at(l) - at(l + 10), `${l} cm`).toBeGreaterThanOrEqual(0);
      expect(at(l) - at(l + 10), `${l} cm`).toBeLessThanOrEqual(1.25 + 1e-9);
    }
    expect(at(3600)).toBeCloseTo(centred(3600));
  });

  it('draws outlines under 50% and each chair a target from 150%', () => {
    expect(detailOf(0.2)).toBe('out');
    expect(detailOf(0.25)).toBe('fit');
    expect(detailOf(0.75)).toBe('near');
  });

  it('writes sizes in the organisation’s units and reads them back', () => {
    expect(metres(1590)).toBe('15.90 m');
    expect(metres(2400)).toBe('24 m');
    expect(feetInches(1590)).toBe('52 ft 2 in');
    expect(parseMetres('15.9')).toBe(1590);
    expect(parseMetres('15,90 m')).toBe(1590);
    expect(parseMetres('far')).toBeNull();
  });

  it('keeps side by side on one side of a long table', () => {
    expect(chairSides(item(pad, 't9'))).toEqual([0, 0, 0, 1, 2, 2, 2, 3]);
  });

  it('stops a drag at the wall and places a new item in free space', () => {
    expect(heldInside({ ...item(pad, 't5'), x: 2600 }, ROOM).x).toBe(2260);
    const at = nearestFree(item(pad, 't10'), pad.items, ROOM, { x: 1200, y: 1020 });
    expect(overlapping({ ...item(pad, 't10'), ...at }, pad.items)).toEqual([]);
  });
});

describe('new rows and seats land clear of each other (sc-4003)', () => {
  const empty = { ...pad, items: [] };

  it('puts rows 90 cm apart and a single seat clear of the last one and its name', () => {
    const rows = run(empty, { type: 'addRow' }, { type: 'addRow' }).items;
    expect((rows[1]?.y ?? 0) - (rows[0]?.y ?? 0)).toBe(90);

    const seats = run(empty, { type: 'addSeat' }, { type: 'addSeat' }).items;
    expect(seats[0]).toMatchObject({ x: 1200, y: 900 });
    expect(seats[1]).toMatchObject({ x: 1200, y: 990 });
    expect(keepsClear(seats[1]!, seats)).toBe(true);
    expect(keepsClear({ ...seats[1]!, x: 1260, y: 900 }, seats)).toBe(false);
  });

  it('places every add quickly, even once the hall is full', () => {
    let m: Seating = empty;
    let slowest = 0;
    for (let n = 0; n < 120; n += 1) {
      const began = performance.now();
      m = run(m, { type: n % 3 === 2 ? 'addSeat' : 'addRow' });
      slowest = Math.max(slowest, performance.now() - began);
    }
    expect(m.items).toHaveLength(120);
    expect(m.items.every((it) => inside(it, ROOM))).toBe(true);
    expect(slowest).toBeLessThan(500);
  }, 30_000);
});

describe('a tap', () => {
  it('with nobody picked, in Arrange on the Floor plan, chooses the table', () => {
    const m = run(pad, { type: 'tapItem', id: 't4' });
    expect(m.chosen).toBe('t4');
    expect(m.tab).toBe('Arrange');
    expect(m.sheet).toBeNull();
  });

  it.each([
    ['in Seat', { tab: 'Seat' as const }],
    ['on Tables', { view: 'Tables' as const }],
    ['read only', { readOnly: true }],
  ])('with nobody picked, %s, opens the table’s sheet and keeps the tab', (_, extra) => {
    const from = { ...pad, ...extra };
    const m = run(from, { type: 'tapItem', id: 't4' });
    expect(m.sheet).toEqual({ kind: 'table', id: 't4' });
    expect(m.chosen).toBeNull();
    expect(m.tab).toBe(from.tab);
  });

  it('on a chair in Seat opens its table’s sheet at that seat', () => {
    const m = run({ ...pad, tab: 'Seat' }, { type: 'tapChair', id: 't4', chair: 2 });
    expect(m.sheet).toEqual({ kind: 'table', id: 't4' });
    expect(m.chair).toBe(2);
    expect(m.tab).toBe('Seat');
  });

  it('on the floor lets go', () => {
    expect(
      run(pad, { type: 'tapItem', id: 't4' }, { type: 'tapFloor', at: { x: 10, y: 10 } }).chosen,
    ).toBeNull();
  });
});

describe('a chosen table’s handles', () => {
  it('are live only in Arrange on the floor plan, with nobody picked and the plan writable', () => {
    const chosen = run(pad, { type: 'tapItem', id: 't4' });
    expect(handlesLive(chosen)).toBe(true);
    expect(handlesLive({ ...chosen, tab: 'Seat' })).toBe(false);
    expect(handlesLive({ ...chosen, view: 'Tables' })).toBe(false);
    expect(handlesLive({ ...chosen, picked: 'p1' })).toBe(false);
    expect(handlesLive({ ...chosen, readOnly: true })).toBe(false);
    expect(handlesLive({ ...chosen, offline: true })).toBe(false);
  });
});

describe('seating a party', () => {
  const kwame = run(pad, { type: 'pick', id: 'kwame' });

  it('says what to do next, then seats them side by side with Undo', () => {
    expect(kwame.bar?.words).toBe('Now pick a table for Kwame Mensah and 1 guest.');
    const m = run(kwame, { type: 'tapItem', id: 't8' });
    expect(m.bar).toMatchObject({
      kind: 'white',
      words: 'Kwame Mensah and 1 guest are at Table 8.',
      undo: true,
    });
    expect(
      item(m, 't8')
        .chairs.slice(5, 7)
        .map((c) => c.who),
    ).toEqual(['Kwame Mensah', 'Guest of Kwame Mensah']);
    expect(trayCount(m.tray)).toBe(10);
    const undone = run(m, { type: 'undo' });
    expect(undone.items).toEqual(pad.items);
    expect(trayCount(undone.tray)).toBe(12);
    expect(undone.bar).toEqual({ kind: 'white', words: 'Undone. Everything is back as it was.' });
  });

  it('lights every place the party fits at whole while picked, and lets them go on Cancel (sc-145124)', () => {
    const fits = pad.items.filter((it) => free(it) >= 2).map((it) => it.id);
    expect(fits.length).toBeGreaterThan(0);
    expect(fits.length).toBeLessThan(pad.items.length);
    expect(litNow(kwame)).toEqual(fits);
    expect(litNow(run(kwame, { type: 'cancelPick' }))).toEqual([]);
    const room = readFileSync(join(__dirname, 'SeatingRoom.tsx'), 'utf8');
    expect(room).toContain('litNow(m).forEach((id) => add(id, { lit: true }));');
    const views = readFileSync(join(__dirname, 'SeatingViews.tsx'), 'utf8');
    expect(views).toContain('const lit = litNow(m);');
  });

  it('never twice: a full table is refused and nothing changes', () => {
    const m = run(pad, { type: 'pick', id: 'lucia' }, { type: 'tapItem', id: 't1' });
    expect(m.bar?.words).toBe('Table 1 is full. Pick another table, or move someone off it first.');
    expect(m.items).toEqual(pad.items);
  });

  it('a short table offers Seat just {full name}', () => {
    const m = run(pad, { type: 'pick', id: 'amaka' }, { type: 'tapItem', id: 't4' });
    expect(m.pop).toEqual({ kind: 'short', id: 't4' });
    const just = run(m, { type: 'seatJust' });
    expect(just.bar?.words).toBe('Amaka Eze is at Table 4.');
    expect(just.tray.find((p) => p.lead === 'Guest of Amaka Eze')).toMatchObject({ plus: 1 });
  });

  it('Cancel on a tablet choice keeps the pick and its instruction (sc-187723)', () => {
    const picked = run(pad, { type: 'pick', id: 'amaka' });
    const short = run(picked, { type: 'tapItem', id: 't4' });
    expect(short.pop).toEqual({ kind: 'short', id: 't4' });
    const kept = run(short, { type: 'closeChoice' });
    expect(kept.picked).toBe('amaka');
    expect(kept.pop).toBeNull();
    expect(kept.bar).toEqual(picked.bar);
    expect(kept.items).toEqual(pad.items);
    expect(kept.tray).toEqual(pad.tray);
    expect(run(kept, { type: 'tapItem', id: 't4' }).pop).toEqual({ kind: 'short', id: 't4' });
  });

  it('on Tables a taken chair offers the swap, and Cancel keeps the pick (sc-187723)', () => {
    const tables = run(pad, { type: 'setView', view: 'Tables' }, { type: 'pick', id: 'lucia' });
    expect(tables.view).toBe('Tables');
    const asked = run(tables, { type: 'tapChair', id: 't4', chair: 2 });
    expect(asked.pop).toEqual({ kind: 'swap', id: 't4', chair: 2 });
    const kept = run(asked, { type: 'closeChoice' });
    expect(kept.picked).toBe('lucia');
    expect(kept.bar).toEqual(tables.bar);
    expect(kept.items).toEqual(pad.items);
    const swapped = run(asked, { type: 'swapDo', id: 't4', chair: 2 });
    expect(item(swapped, 't4').chairs[2]?.who).toBe('Lucía Ortega');
    expect(run(swapped, { type: 'undo' }).items).toEqual(pad.items);
  });

  it('a Tables card draws a target on every taken chair once someone is picked (sc-187723)', () => {
    const t4 = item(pad, 't4');
    const takenAt = t4.chairs.flatMap((c, i) => (c.state === 'taken' ? [i] : []));
    expect(takenAt).toContain(2);
    expect(cardChairTargets(pad, t4)).toEqual([]);
    const tables = run(pad, { type: 'setView', view: 'Tables' }, { type: 'pick', id: 'lucia' });
    expect(cardChairTargets(tables, item(tables, 't4'))).toEqual(
      takenAt.map((chair) => ({ chair, mine: false })),
    );
    const seated = seatOf(tables, 'Funmi Adeyemi');
    if (seated == null) throw new Error('Funmi Adeyemi is seated in the sample');
    const fromChair = run(
      pad,
      { type: 'setView', view: 'Tables' },
      { type: 'pick', id: seatedId(seated.item, seated.chair) },
    );
    const own = cardChairTargets(fromChair, item(fromChair, seated.item));
    expect(own[0]).toEqual({ chair: seated.chair, mine: true });
    expect(own.filter((t) => t.chair === seated.chair)).toHaveLength(1);
    const views = readFileSync(join(__dirname, 'SeatingViews.tsx'), 'utf8');
    expect(views).toContain('cardChairTargets(m, it).map(({ chair, mine }) =>');
    expect(views).toContain('testID={`seating.card.${it.id}.chair.${chair}`}');
  });

  it('a party seated apart says so', () => {
    expect(startOf('apart', 'landscape').bar?.words).toBe(
      'Inês Duarte and 1 guest are at Table 9, not all side by side.',
    );
  });

  it('swap sends the other guest back to Without a seat', () => {
    const m = run(pad, { type: 'pick', id: 'lucia' }, { type: 'swapDo', id: 't4', chair: 2 });
    expect(item(m, 't4').chairs[2]?.who).toBe('Lucía Ortega');
    expect(m.tray.some((p) => p.lead === 'Funmi Adeyemi')).toBe(true);
  });

  it('an Undo refused changes nothing back', () => {
    const m = run({ ...startOf('seated', 'landscape'), undoRefuses: true }, { type: 'undo' });
    expect(m.bar?.words).toBe('These seats changed since. Nothing was undone.');
  });

  it('on the iPhone: Seat here, Move to… and Mark unusable', () => {
    const seated = startOf('seated', 'phone');
    expect(seated.bar?.words).toBe('Joaquín Ruiz and 1 guest are at Table 8.');
    expect(summaryLine(seated, COMING)).toBe('13 tables · 95 of 96 seated · 25 seats free');
    const short = startOf('short', 'phone');
    expect(short.sheet).toEqual({ kind: 'short', id: 't9' });
    const moved = run(phone, { type: 'moveTo', id: 't8', chair: 1, to: 't10' });
    expect(moved.bar?.words).toBe('Moussa Diallo is at Table 10.');
    expect(startOf('unusableRefused', 'phone').fields.errors.chair).toBe(
      'Amara Diallo is in this seat. Move them first.',
    );
    expect(item(startOf('unusable', 'phone'), 't8').chairs[9]?.state).toBe('unusable');
  });

  it('unseating says so, with Undo', () => {
    const one = run(phone, { type: 'unseat', id: 't8', chair: 1 });
    expect(one.bar).toMatchObject({ words: 'Moussa Diallo has no seat now.', undo: true });
    expect(one.tray.some((p) => p.lead === 'Moussa Diallo')).toBe(true);
    expect(run(one, { type: 'undo' }).items).toEqual(phone.items);
  });

  it('a step refused is one table, snapped to where the colleague put it', () => {
    const m = startOf('stepRefused', 'landscape');
    expect(m.bar?.words).toBe('Priya Shah just moved Table 8. Your change was not saved.');
    expect(m.chosen).toBe('t8');
    expect(item(m, 't8').y).toBe(980);
  });

  it('gives each guest sent back an id of their own, so seating one seats only that one', () => {
    const amaka = run(pad, { type: 'pick', id: 'amaka' }, { type: 'seatAt', id: 't10' });
    const back = run(
      amaka,
      { type: 'unseat', id: 't10', chair: 0 },
      { type: 'unseat', id: 't10', chair: 1 },
      { type: 'unseat', id: 't10', chair: 2 },
    );
    const twins = back.tray.filter((p) => p.lead === 'Guest of Amaka Eze');
    expect(twins).toHaveLength(2);
    expect(new Set(back.tray.map((p) => p.id)).size).toBe(back.tray.length);
    const one = run(back, { type: 'pick', id: twins[0]?.id ?? '' }, { type: 'seatAt', id: 't8' });
    expect(one.tray.filter((p) => p.lead === 'Guest of Amaka Eze')).toHaveLength(1);
    expect(seatedCount(one.items) + trayCount(one.tray)).toBe(COMING);
  });

  it('Undo undoes the seating only until the next change', () => {
    const seated = run(pad, { type: 'pick', id: 'kwame' }, { type: 'seatAt', id: 't8' });
    const moved = run(seated, { type: 'moved', id: 't5', at: { x: 1980, y: 1380 } });
    expect(moved.undo).toBeNull();
    expect(moved.bar).toBeNull();
    const after = run(moved, { type: 'undo' });
    expect(item(after, 't5').y).toBe(1380);
    expect(item(after, 't8').chairs[5]?.who).toBe('Kwame Mensah');
    const undone = run(seated, { type: 'undo' });
    expect(undone.items).toEqual(pad.items);
    expect(undone.save).toBe('saving');
  });

  it('everyone seated empties the tray', () => {
    expect(startOf('everyoneSeated', 'landscape').tray).toEqual([]);
    expect(startOf('everyoneSeated', 'phone').tray).toEqual([]);
    expect(nobodyComing(startOf('everyoneSeated', 'phone'))).toBe(false);
  });

  it('with everyone coming seated, Also show lists the undecided, and one can be seated (sc-5033, 12 Dec)', () => {
    const seated = startOf('everyoneSeated', 'landscape');
    expect(trayShown(seated)).toEqual([]);
    const on = run(seated, { type: 'notYet' });
    expect(trayShown(on).map((p) => p.id)).toEqual(['hugo', 'nadia']);
    expect(groupCounts(on)).toEqual([
      { group: 'Work', n: 1 },
      { group: 'Friends', n: 2 },
    ]);
    const picked = run(on, { type: 'pick', id: 'hugo' });
    expect(picked.picked).toBe('hugo');
    const table = picked.items.find((it) => isTable(it) && free(it) >= 1);
    if (table == null) throw new Error('no free seat');
    const hugo = run(picked, { type: 'seatAt', id: table.id });
    expect(seatOf(hugo, 'Hugo Lambert')?.item).toBe(table.id);
    expect(hugo.notYet.map((p) => p.id)).toEqual(['nadia']);
    expect(trayShown(hugo).map((p) => p.id)).toEqual(['nadia']);
    expect(run(hugo, { type: 'undo' }).notYet.map((p) => p.id)).toEqual(['hugo', 'nadia']);
  });

  it('a seated undecided guest counts as neither seated nor coming, and No seat lists them as undecided (sc-4016)', () => {
    const seatHugo = (m: Seating) => {
      const picked = run(m, { type: 'notYet' }, { type: 'pick', id: 'hugo' });
      const table = picked.items.find((it) => isTable(it) && free(it) >= 1);
      if (table == null) throw new Error('no free seat');
      return run(picked, { type: 'seatAt', id: table.id });
    };
    const seated = startOf('everyoneSeated', 'phone');
    const hugo = seatHugo(seated);
    expect(seatedCount(hugo.items)).toBe(seatedCount(seated.items));
    expect(summaryLine(hugo, COMING)).toBe('13 tables · 96 of 96 seated · 23 seats free');

    const none = seatHugo(startOf('nobodyComing', 'landscape'));
    expect(nobodyComing(run(none, { type: 'notYet' }))).toBe(true);
    expect(summaryLine(none, 0)).toBe(
      say.summary(tableCount(none.items), 0, 0, freeCount(none.items)),
    );

    const at = seatOf(hugo, 'Hugo Lambert');
    if (at == null) throw new Error('Hugo has no seat');
    const back = run(hugo, { type: 'unseat', id: at.item, chair: at.chair });
    expect(back.tray).toEqual([]);
    expect(back.notYet.map((p) => [p.lead, p.reply])).toEqual([
      ['Nadia Rahman', 'No reply'],
      ['Hugo Lambert', 'Not sure yet'],
    ]);
  });

  it('Also show off lets go of an undecided pick, and hides them from a pick', () => {
    const picked = run(pad, { type: 'notYet' }, { type: 'pick', id: 'nadia' });
    expect(picked.picked).toBe('nadia');
    const off = run(picked, { type: 'notYet' });
    expect(off.picked).toBeNull();
    expect(run(off, { type: 'pick', id: 'nadia' }).picked).toBeNull();
  });

  it('nobody coming yet empties the tray and every chair', () => {
    for (const layout of ['landscape', 'phone'] as const) {
      const m = startOf('nobodyComing', layout);
      expect(m.tray).toEqual([]);
      expect(m.items.every((it) => it.chairs.every((c) => c.who === null))).toBe(true);
      expect(nobodyComing(m)).toBe(true);
      expect(summaryLine(m, 0)).toBe(say.summary(tableCount(m.items), 0, 0, freeCount(m.items)));
    }
    expect(nobodyComing(pad)).toBe(false);
  });
});

describe('a table’s fields apply as each is entered', () => {
  const t4 = run(pad, { type: 'tapItem', id: 't4' });

  it('refuse a name already used, beside the field', () => {
    expect(startOf('nameTaken', 'landscape').fields.errors.Name).toBe(
      'This plan already has a table called Table 2.',
    );
  });

  it('refuse fewer seats than are seated', () => {
    expect(startOf('belowSeated', 'landscape').fields.errors.Seats).toBe(
      '8 guests are seated here. Move them first, or keep 8 seats.',
    );
  });

  it('refuse a place outside the room, and move to one inside', () => {
    expect(startOf('acrossRefused', 'landscape').fields.errors.Across).toBe(
      'Table 5 would sit outside the room.',
    );
    const m = run(
      t4,
      { type: 'draft', key: 'Across', text: '16.9' },
      { type: 'apply', key: 'Across' },
    );
    expect(item(m, 't4').x).toBe(1690);
    expect(m.save).toBe('saving');
  });

  it('warn a squeeze and save it all the same', () => {
    const m = startOf('squeeze', 'landscape');
    expect(m.fields.warn).toBe('10 seats will be tight at a 150 cm table.');
    expect(item(m, 't10').d).toBe(150);
    expect(tight(item(pad, 't9'))).toBe(false);
  });

  it('say a shape change resets the size and keeps the seats', () => {
    expect(startOf('shapeChanged', 'landscape').fields).toMatchObject({
      note: 'Size reset to the rectangular default, 180 × 76 cm. Seats kept at 10.',
      warn: '10 seats will be tight at a 180 × 76 cm table.',
    });
  });

  it('refuse a row label used and a row shortened past a guest', () => {
    expect(startOf('rowLabelTaken', 'landscape').fields.errors.Label).toBe(
      'This plan already has a row labelled A.',
    );
    expect(startOf('rowBelowSeated', 'landscape').fields.errors.Seats).toBe(
      'Lars Johansson is in seat 4. Move them first, or keep 4 seats.',
    );
    expect(startOf('seatNameTaken', 'landscape').fields.errors.Name).toBe(
      'This plan already has a seat called By the door.',
    );
  });

  it('say a colleague changed the row or the seat first (412)', () => {
    const row = startOf('rowChanged', 'landscape');
    expect(row.fields.changedBy).toBe(
      'Priya Shah just changed this row. Your change was not saved.',
    );
    expect(row.rings.rowA?.[0]?.who.name).toBe('Priya Shah');
    const seat = startOf('seatChanged', 'portrait');
    expect(seat.fields.changedBy).toBe(
      'Priya Shah just changed this seat. Your change was not saved.',
    );
    expect(seat.rings.door?.[0]?.who.name).toBe('Priya Shah');
  });

  it('take sizes in feet and inches where the organisation is US customary', () => {
    const us = { ...pad, units: 'us' as const };
    const t9 = run(
      us,
      { type: 'tapItem', id: 't9' },
      { type: 'draft', key: 'Width', text: '9 ft' },
      { type: 'apply', key: 'Width' },
    );
    expect(item(t9, 't9').w).toBe(274);
    const t4 = run(
      us,
      { type: 'tapItem', id: 't4' },
      { type: 'draft', key: 'Diameter', text: '6 ft' },
      { type: 'apply', key: 'Diameter' },
    );
    expect(item(t4, 't4').d).toBe(183);
  });

  it('show and take a row’s Spacing in feet and inches on a US plan', () => {
    const us = run(startOf('usCustomary', 'landscape'), { type: 'tapItem', id: 'rowA' });
    const m = run(
      us,
      { type: 'draft', key: 'Spacing', text: '2 ft' },
      { type: 'apply', key: 'Spacing' },
    );
    expect(item(m, 'rowA').spacing).toBe(61);
    expect(feetInches(item(m, 'rowA').spacing)).toBe('2 ft 0 in');
  });

  it('refuse a size it cannot read, or outside 40 cm to 10 m, beside the field', () => {
    const us = run(
      startOf('usCustomary', 'landscape'),
      { type: 'draft', key: 'Diameter', text: '6' },
      { type: 'apply', key: 'Diameter' },
    );
    expect(us.fields.errors.Diameter).toBe('Type 12′ 4″, 12 ft 4 in, 12.5 ft or 148 in.');
    expect(item(us, 't4').d).toBe(180);
    const small = run(
      pad,
      { type: 'tapItem', id: 't4' },
      { type: 'draft', key: 'Diameter', text: '20' },
      { type: 'apply', key: 'Diameter' },
    );
    expect(small.fields.errors.Diameter).toBe('Enter a size from 40 cm to 10 m.');
    const unread = run(
      pad,
      { type: 'tapItem', id: 't4' },
      { type: 'draft', key: 'Diameter', text: 'wide' },
      { type: 'apply', key: 'Diameter' },
    );
    expect(unread.fields.errors.Diameter).toBe('Enter a size from 40 cm to 10 m.');
    const big = run(
      pad,
      { type: 'tapItem', id: 't4' },
      { type: 'draft', key: 'Diameter', text: '1001' },
      { type: 'apply', key: 'Diameter' },
    );
    expect(big.fields.errors.Diameter).toBe('Enter a size from 40 cm to 10 m.');
    expect(item(big, 't4').d).toBe(180);
    const feet = run(
      startOf('usCustomary', 'landscape'),
      { type: 'draft', key: 'Diameter', text: '15 in' },
      { type: 'apply', key: 'Diameter' },
    );
    expect(feet.fields.errors.Diameter).toBe('Enter a size from 1 ft 4 in to 32 ft 9 in.');
  });

  it('refuse a blank name, seats outside 1 to 30, and ends past the seats', () => {
    const typed = (id: string, key: string, text: string) =>
      run(pad, { type: 'tapItem', id }, { type: 'draft', key, text }, { type: 'apply', key });
    expect(typed('t4', 'Name', ' ').fields.errors.Name).toBe('Enter a name for the table.');
    expect(typed('t4', 'Seats', '31').fields.errors.Seats).toBe(
      'Enter a number of seats from 1 to 30.',
    );
    expect(typed('t4', 'Seats', '').fields.errors.Seats).toBe(
      'Enter a number of seats from 1 to 30.',
    );
    expect(typed('bar1', 'Seats', '0').fields.errors.Seats).toBe(
      'Enter a number of places from 1 to 30.',
    );
    const ends = typed('t9', 'Ends', '9');
    expect(ends.fields.errors.Ends).toBe('Enter 0 to 8, no more than the table has seats.');
    expect(item(ends, 't9').ends).toBe(2);
    expect(typed('t9', 'Ends', 'two').fields.errors.Ends).toBe(
      'Enter 0 to 8, no more than the table has seats.',
    );
    expect(startOf('fieldBlank', 'landscape').fields.errors.Name).toBe(
      'Enter a name for the table.',
    );
    expect(startOf('seatsRange', 'landscape').fields.errors.Seats).toBe(
      'Enter a number of seats from 1 to 30.',
    );
    expect(startOf('sizeRange', 'landscape').fields.errors.Diameter).toBe(
      'Enter a size from 40 cm to 10 m.',
    );
    expect(startOf('notNumber', 'landscape').fields.errors.Width).toBe(
      'Enter a size from 40 cm to 10 m.',
    );
    expect(startOf('endsRange', 'landscape').fields.errors.Ends).toBe(
      'Enter 0 to 8, no more than the table has seats.',
    );
  });

  it('keep a table chosen when what was typed is refused on leaving, then let go on a second tap', () => {
    const typed = run(
      pad,
      { type: 'tapItem', id: 't4' },
      { type: 'draft', key: 'Name', text: 'Table 5' },
    );
    const held = run(typed, { type: 'tapItem', id: 't6' });
    expect(held.chosen).toBe('t4');
    expect(held.fields.errors.Name).toBe('This plan already has a table called Table 5.');
    const left = run(held, { type: 'tapItem', id: 't6' });
    expect(left.chosen).toBe('t6');
    expect(item(left, 't4').name).toBe('Table 4');
  });

  it('apply what was typed when another table is chosen', () => {
    const m = run(
      pad,
      { type: 'tapItem', id: 't4' },
      { type: 'draft', key: 'Name', text: 'Family' },
      { type: 'tapItem', id: 't5' },
    );
    expect(item(m, 't4').name).toBe('Family');
    expect(m.chosen).toBe('t5');
    expect(m.fields.drafts).toEqual({});
  });

  it('refuse a taken chair marked unusable', () => {
    expect(startOf('unusableRefused', 'landscape').fields.errors.chair).toBe(
      'Chidi Obi is in this seat. Move them first.',
    );
  });
});

describe('adding, placing and deleting', () => {
  it('places a table at the centre in the nearest free space, its fields open', () => {
    const m = run(pad, { type: 'startPlacing', kind: 'round' }, { type: 'placeCentre' });
    expect(m.chosen).not.toBeNull();
    expect(m.fields.added).toBe('Table 11 added in the nearest free space.');
    expect(overlapping(item(m, m.chosen ?? ''), m.items)).toEqual([]);
  });

  it.each([
    ['round', 'round table'],
    ['rect', 'rectangular table'],
    ['head', 'head table'],
    ['cocktail', 'cocktail table'],
  ] as const)('names the grid for a %s only while Snap to grid is on', (kind, shape) => {
    const on = run(pad, { type: 'startPlacing', kind });
    expect(on.bar?.words).toBe(`Tap the floor to place a ${shape}. It snaps to the grid.`);
    const off = run(on, { type: 'snap' });
    expect([off.placing, off.bar?.placing]).toEqual([kind, true]);
    expect(off.bar?.words).toBe(`Tap the floor to place a ${shape}.`);
    expect(run(pad, { type: 'snap' }, { type: 'startPlacing', kind }).bar).toEqual(off.bar);
    expect(run(off, { type: 'snap' }).bar).toEqual(on.bar);
  });

  it('opens placingFree with Snap to grid off and no grid in the line', () => {
    for (const layout of ['landscape', 'portrait'] as const) {
      const free = startOf('placingFree', layout);
      expect(free.snap).toBe(false);
      expect(free.bar?.words).toBe('Tap the floor to place a round table.');
    }
  });

  it.each(['placing', 'placingFree'] as const)(
    'opens %s with no table drawn and nothing saving before the tap',
    (state) => {
      for (const layout of ['landscape', 'portrait'] as const) {
        const m = startOf(state, layout);
        expect([m.placing, m.ghost, m.save]).toEqual(['round', null, 'saved']);
      }
    },
  );

  it('leaves the bar alone when Snap to grid turns with nothing being placed', () => {
    expect(run(pad, { type: 'snap' }).bar).toEqual(pad.bar);
  });

  it('adds a row with the next free letter', () => {
    expect(run(pad, { type: 'addRow' }).fields.added).toBe(
      'Row B added in the nearest free space, with 10 seats.',
    );
  });

  it('never gives two items one id, even after a delete', () => {
    const one = run(pad, { type: 'tapItem', id: 't1' }, { type: 'duplicate' });
    const gone = run(
      one,
      { type: 'tapItem', id: 't10' },
      { type: 'ask', ask: { kind: 'deleteItem', id: 't10' } },
      { type: 'confirm' },
    );
    const two = run(
      gone,
      { type: 'tapItem', id: 't3' },
      { type: 'duplicate' },
      { type: 'addRow' },
      { type: 'addSeat' },
    );
    expect(new Set(two.items.map((it) => it.id)).size).toBe(two.items.length);
    const sections = run(
      two,
      { type: 'arrange', shows: 'sectionAdd' },
      { type: 'sectionName', name: 'Terrace' },
      { type: 'sectionAdd' },
    );
    expect(new Set(sections.sections.map((s) => s.key)).size).toBe(4);
  });

  it('holds a resize and a turn inside the walls, and refuses a turn that cannot fit', () => {
    const wide = run(pad, { type: 'resized', id: 't5', d: 400 });
    expect(inside(item(wide, 't5'), ROOM)).toBe(true);
    const near = moved(pad, 'top', { y: 120 });
    const turned = run(near, { type: 'turned', id: 'top', rot: 90 });
    expect(inside(item(turned, 'top'), ROOM)).toBe(true);
    const field = run(
      { ...near, chosen: 'top' },
      { type: 'choose', field: 'Rotation', value: '90°' },
    );
    expect(field.fields.errors.Rotation).toBe('Top table would sit outside the room.');
    expect(item(field, 'top').rot).toBe(0);
  });

  it('clears a refused resize from the screen once a move saves', () => {
    const refused = run(pad, { type: 'resized', id: 't5', d: 100000 });
    expect(refused.bar?.kind).toBe('amber');
    const saved = run(refused, { type: 'moved', id: 't5', at: { x: 3000, y: 3000 } });
    expect(saved.save).toBe('saving');
    expect(saved.bar).toBeNull();
  });

  it('deletes a table and sends its guests back to Without a seat', () => {
    const m = run(startOf('deleteTable', 'landscape'), { type: 'confirm' });
    expect(itemOf(m, 't4')).toBeNull();
    expect(trayCount(m.tray)).toBe(20);
  });
});

describe('sections', () => {
  it('pick the least-used colour, and refuse a blank or used name', () => {
    expect(startOf('sectionAdd', 'landscape').sectionForm.colour).toBe('Blue');
    expect(startOf('sectionKeysUp', 'landscape')).toMatchObject({
      arrange: 'sectionAdd',
      sectionForm: { name: 'Window side', error: null, keysUp: true },
    });
    expect(startOf('sectionTaken', 'landscape').sectionForm.error).toBe(
      'This plan already has a section called Stage side.',
    );
    expect(startOf('sectionBlank', 'landscape').sectionForm.error).toBe(
      'Enter a name for the section.',
    );
    expect(startOf('sectionLimit', 'landscape').arrange).toBe('sectionLimit');
  });

  it('refuse a name over 40 characters rather than cutting it off', () => {
    const long = 'The long table by the windows on the garden side';
    const m = run(
      startOf('sectionAdd', 'landscape'),
      { type: 'sectionName', name: long },
      { type: 'sectionAdd' },
    );
    expect(m.sectionForm.error).toBe('Use 40 characters or fewer.');
    expect(m.sections).toHaveLength(3);
  });

  it('delete one, its tables staying with no section', () => {
    const m = run(startOf('sectionDelete', 'landscape'), { type: 'confirm' });
    expect(m.sections.map((s) => s.key)).toEqual(['garden', 'bar']);
    expect(item(m, 't1').sec).toBeNull();
  });

  it('names each kind it leaves with no section, the verb from the total (sc-54060)', () => {
    expect(say.sectionDeleteBody(5, 0, 0)).toBe(
      'Its 5 tables stay where they are, with no section.',
    );
    expect(say.sectionDeleteBody(1, 0, 0)).toBe('Its 1 table stays where it is, with no section.');
    expect(say.sectionDeleteBody(0, 1, 0)).toBe('Its 1 row stays where it is, with no section.');
    expect(say.sectionDeleteBody(0, 0, 1)).toBe(
      'Its 1 single seat stays where it is, with no section.',
    );
    expect(say.sectionDeleteBody(0, 0, 2)).toBe(
      'Its 2 single seats stay where they are, with no section.',
    );
    expect(say.sectionDeleteBody(3, 2, 1)).toBe(
      'Its 3 tables, 2 rows and 1 single seat stay where they are, with no section.',
    );
    expect(say.sectionDeleteBody(1, 1, 0)).toBe(
      'Its 1 table and 1 row stay where they are, with no section.',
    );
    expect(say.sectionDeleteBody(0, 0, 0)).toBe('');
    expect(W.sectionStays).toBe(
      'Its tables, rows and single seats stay where they are, with no section.',
    );
  });

  it('asks about Quiet corner, a section of a row and a single seat, which keep their places', () => {
    const m = startOf('sectionDeleteRows', 'landscape');
    expect(m.ask).toEqual({ kind: 'deleteSection', key: 'quiet' });
    expect(m.items.filter((it) => it.sec === 'quiet').map((it) => it.id)).toEqual(['rowA', 'door']);
    expect(sectionDeleteLine(m, 'quiet')).toBe(
      'Its 1 row and 1 single seat stay where they are, with no section.',
    );
    const t = m.items.find((it) => isTable(it) && it.sec !== 'quiet');
    const more = {
      ...m,
      items: [
        ...m.items.map((it) => (it === t ? { ...it, sec: 'quiet' } : it)),
        { ...item(m, 'door'), id: 'door2' },
      ],
    };
    expect(sectionDeleteLine(more, 'quiet')).toBe(
      'Its 1 table, 1 row and 2 single seats stay where they are, with no section.',
    );
    const done = run(m, { type: 'confirm' });
    expect(done.sections.map((s) => s.key)).not.toContain('quiet');
    expect(item(done, 'rowA').sec).toBeNull();
    expect(item(done, 'door').sec).toBeNull();
    expect(item(done, 'rowA').chairs).toEqual(item(m, 'rowA').chairs);
  });

  it('asks about Quiet corner, an empty section, with its state (pm, 9 Nov)', () => {
    const m = startOf('sectionDeleteEmpty', 'landscape');
    expect(m.ask).toEqual({ kind: 'deleteSection', key: 'quiet' });
    expect(m.items.some((it) => it.sec === 'quiet')).toBe(false);
    const done = run(m, { type: 'confirm' });
    expect(done.sections.map((s) => s.key)).not.toContain('quiet');
  });
});

describe('the room and the plan', () => {
  it('refuses a smaller room that leaves items outside', () => {
    const m = startOf('shrinkRefused', 'landscape');
    expect(m.roomDraft.error).toBe('3 items sit outside 20 m × 18 m. Move them first.');
    expect(m.outside).toEqual(['t5', 't10', 'bar2']);
  });

  it('says it for one item outside the room, as the product does (sc-4000)', () => {
    expect(say.outside(1, '20 m', '18 m')).toBe('1 item sits outside 20 m × 18 m. Move it first.');
  });

  it('asks before deleting the plan with what it deletes, then who loses a seat, held chairs too (pm, 8 Nov)', () => {
    const m = startOf('deletePlan', 'landscape');
    expect(say.deletePlanBody(whatGoes(m), placedCount(m.items))).toBe(
      'This also deletes 3 sections, 13 tables, 1 row and 2 single seats. 85 seated guests move to Without a seat; the guest list does not change.',
    );
    expect(say.deletePlanBody('1 table', 1)).toBe(
      'This also deletes 1 table. 1 seated guest moves to Without a seat; the guest list does not change.',
    );
    expect(say.deletePlanBody(whatGoes({ ...m, sections: [], items: [] }), 0)).toBe(
      'The guest list does not change.',
    );
  });

  it('says why the sizes are in metres or feet, and the plan’s other settled words', () => {
    expect(say.startLine('The Ashcombe Rooms', 'London', 'Ire Events')).toBe(
      'At The Ashcombe Rooms, London. Sizes are in metres, the units used where Ire Events is based.',
    );
    expect(say.startLineFeet('The Ashcombe Rooms', 'London', 'Ire Events')).toBe(
      'At The Ashcombe Rooms, London. Sizes are in feet and inches, the units used where Ire Events is based.',
    );
    expect(W.readOnly).toBe('You can view and print this plan, but not change it.');
    expect(W.failed).toBe('Could not load the seating plan.');
    expect(W.failedLine).toBe(
      'Check your connection and try again. Nothing on the plan has changed.',
    );
  });

  it('deletes the plan, everyone seated back to Without a seat', () => {
    const m = run(startOf('deletePlan', 'landscape'), { type: 'confirm' });
    expect(m.load).toBe('noPlan');
    expect(trayCount(m.tray)).toBe(COMING);
  });

  it('sizes the room in feet on a US plan, in Room settings and Start the plan', () => {
    const settings = run(startOf('usCustomary', 'landscape'), {
      type: 'arrange',
      shows: 'roomSettings',
    });
    expect(settings.roomDraft.width).toBe('78 ft 9 in');
    const wider = run(
      settings,
      { type: 'roomDraft', key: 'width', text: '80 ft' },
      { type: 'roomApply' },
    );
    expect(wider.room.w).toBe(2438);
    const tiny = run(
      settings,
      { type: 'roomDraft', key: 'width', text: '5' },
      { type: 'roomApply' },
    );
    expect(tiny.roomDraft.error).toBe('Use 7 to 1,640 ft.');
    const started = run(
      { ...blank('landscape'), units: 'us' },
      { type: 'openStart' },
      { type: 'startDraft', key: 'width', text: '80' },
      { type: 'startDraft', key: 'length', text: '60 ft' },
      { type: 'startPlan' },
    );
    expect(started.room).toMatchObject({ w: 2438, l: 1829 });
  });

  it('takes its own minimums in feet, and keeps an untouched room as it is', () => {
    const row = run(startOf('usCustomary', 'landscape'), { type: 'tapItem', id: 'rowA' });
    for (const text of ['1 ft', '12 in']) {
      const m = run(
        row,
        { type: 'draft', key: 'Spacing', text },
        { type: 'apply', key: 'Spacing' },
      );
      expect(m.fields.errors.Spacing).toBeUndefined();
      expect(item(m, 'rowA').spacing).toBe(30);
    }
    const settings = run(startOf('usCustomary', 'landscape'), {
      type: 'arrange',
      shows: 'roomSettings',
    });
    const seven = run(settings, { type: 'roomDraft', key: 'width', text: '7 ft' });
    expect(readRoom('7 ft', 'width', 'us')).toEqual({ cm: 213 });
    expect(readRoom('7', 'width', 'us')).toEqual({ cm: 213 });
    expect(seven.roomDraft.error).toBeNull();
    const untouched = run(settings, { type: 'roomApply' });
    expect(untouched.room.l).toBe(settings.room.l);
    expect(untouched.room.w).toBe(settings.room.w);
  });

  it('refuses a blank or out-of-range room, then starts the plan', () => {
    expect(startOf('startBlank', 'landscape').start.errors.length).toBe('Enter the room’s length.');
    expect(startOf('startRange', 'landscape').start.errors.length).toBe(
      'The room must be between 2 m and 500 m.',
    );
    const m = run(
      blank('landscape'),
      { type: 'openStart' },
      { type: 'startDraft', key: 'width', text: '24' },
      { type: 'startDraft', key: 'length', text: '18' },
      { type: 'startPlan' },
    );
    expect(m.load).toBe('ready');
    expect(m.items).toEqual([]);
    expect(m.bar?.words).toBe('Add your first table, row or seat from the bar below.');
  });
});

describe('print', () => {
  it('prepares a document, then says it opened in the share sheet', () => {
    const m = run(startOf('print', 'phone'), { type: 'printDoc', doc: 'Table lists' });
    expect(m.preparing).toBe('Table lists');
    expect(run(m, { type: 'printed' }).bar?.words).toBe(
      'Table lists is ready. It opened in the share sheet.',
    );
  });

  it('needs a connection', () => {
    expect(
      run(startOf('printOffline', 'phone'), { type: 'printDoc', doc: 'Floor plan' }).preparing,
    ).toBeNull();
  });

  it('opens on the organisation’s country’s paper, never the phone’s language (sc-127585)', () => {
    expect([startOf('print', 'phone').country, startOf('print', 'phone').paper]).toEqual([
      'GB',
      'A4',
    ]);
    expect(startOf('printLetter', 'portrait').paper).toBe('Letter');
    expect(['US', 'ca', 'PH', 'GB', 'NG', 'FR', 'BR', 'XX'].map(sheetPaper)).toEqual([
      'Letter',
      'Letter',
      'Letter',
      'A4',
      'A4',
      'A4',
      'A4',
      'A4',
    ]);
    expect(say.usualPaper(W.letter, 'Ire Events', 'United States')).toBe(
      'US Letter is the usual size where Ire Events is based (United States).',
    );
  });

  it('makes the Floor plan as an image too, and tries the same file again (sc-5034)', () => {
    const png = run(startOf('print', 'landscape'), {
      type: 'printDoc',
      doc: 'Floor plan',
      as: 'png',
    });
    expect([png.preparing, png.printAs]).toEqual(['Floor plan', 'png']);
    expect(startOf('printImage', 'phone').printAs).toBe('png');
    const pdf = run(startOf('print', 'landscape'), { type: 'printDoc', doc: 'Who sits where' });
    expect([pdf.preparing, pdf.printAs]).toEqual(['Who sits where', 'pdf']);
  });
});

describe('offline, then back (sc-5034)', () => {
  it.each(['phone', 'portrait', 'landscape'] as const)(
    'on the %s, the banner goes and the plan refreshes once the connection is back',
    (layout) => {
      const off = startOf('backOnline', layout);
      expect([off.offline, off.comingBack, editable(off)]).toEqual([true, true, false]);
      const on = run(off, { type: 'online' });
      expect([on.offline, on.comingBack, on.refreshing, editable(on)]).toEqual([
        false,
        false,
        true,
        true,
      ]);
      expect(on.bar?.words).not.toBe(W.changesNeedConnection);
      expect(run(on, { type: 'refreshed' }).refreshing).toBe(false);
    },
  );

  it('stays offline where the connection does not come back on its own', () => {
    expect(startOf('offline', 'phone').comingBack).toBe(false);
  });
});

describe('offline with a form open on a tablet (sc-5034, #154413, #154509)', () => {
  it.each(['portrait', 'landscape'] as const)(
    'on the %s, a dropped connection leaves Add a section open with what was typed',
    (layout) => {
      const m = startOf('offlineSectionDrops', layout);
      expect([m.offline, m.goingOff, m.arrange, m.sectionForm.name]).toEqual([
        false,
        true,
        'sectionAdd',
        'Window si',
      ]);
      const off = run(m, { type: 'offline' });
      expect([off.offline, off.goingOff, off.arrange, off.sectionForm.name]).toEqual([
        true,
        false,
        'sectionAdd',
        'Window si',
      ]);
      expect(off.bar?.words).toBe(W.changesNeedConnection);
      const tried = run(off, { type: 'sectionName', name: 'Window side' }, { type: 'sectionAdd' });
      expect([tried.sectionForm.name, tried.sections]).toEqual(['Window si', off.sections]);
      expect(run(off, { type: 'arrange', shows: 'room' }).arrange).toBe('room');
    },
  );

  it('keeps the half-typed name when the connection is back, and adds it only when asked', () => {
    const back = run(startOf('offlineSectionBack', 'landscape'), { type: 'online' });
    expect([back.offline, back.arrange, back.sectionForm.name]).toEqual([
      false,
      'sectionAdd',
      'Window si',
    ]);
    expect(back.sections).toEqual(startOf('plan', 'landscape').sections);
    const added = run(back, { type: 'sectionName', name: 'Window side' }, { type: 'sectionAdd' });
    expect(added.sections.map((s) => s.name)).toContain('Window side');
  });

  it('applies nothing in Room settings, a section or the ask, and keeps them open', () => {
    const room = startOf('offlineRoom', 'landscape');
    expect([room.arrange, room.roomDraft.width]).toEqual(['roomSettings', '26']);
    const left = run(room, { type: 'roomApply' });
    expect([left.room, left.roomDraft.width]).toEqual([room.room, '26']);
    const edit = startOf('offlineSectionEdit', 'portrait');
    expect(run(edit, { type: 'sectionColour', colour: 'Blue' }).sectionForm).toEqual(
      edit.sectionForm,
    );
    const ask = startOf('offlineDeletePlan', 'landscape');
    const confirmed = run(ask, { type: 'confirm' });
    expect([confirmed.ask, confirmed.items]).toEqual([{ kind: 'deletePlan' }, ask.items]);
  });

  it.each([
    ['Enter', { type: 'apply', key: 'Name' }],
    ['tapping the floor', { type: 'tapFloor', at: { x: 10, y: 10 } }],
  ] as const)('saves no half-typed table field on %s after the drop', (_, leave) => {
    const typed = run(
      startOf('offlineSectionDrops', 'landscape'),
      { type: 'tapItem', id: 't4' },
      { type: 'draft', key: 'Name', text: 'Renamed' },
      { type: 'offline' },
    );
    const left = run(typed, leave);
    expect([left.offline, left.save, item(left, 't4').name]).toEqual([true, typed.save, 'Table 4']);
    expect(left.fields.errors).toEqual({});
  });

  const section = startOf('offlineSectionDrops', 'landscape').sections[1]?.name ?? '';
  const emptyAt4 = item(startOf('offlineSectionDrops', 'landscape'), 't4').chairs.findIndex(
    (c) => c.state === 'empty',
  );
  it("closes Add table's menu at the drop", () => {
    const open = run(startOf('offlineSectionDrops', 'landscape'), {
      type: 'pop',
      pop: { kind: 'addMenu' },
    });
    expect(run(open, { type: 'offline' }).pop).toBeNull();
  });

  it.each([
    [
      "Add table's menu, then a round table",
      [{ type: 'pop', pop: { kind: 'addMenu' } }],
      { type: 'startPlacing', kind: 'round' },
    ],
    [
      'placing a round table, then the floor',
      [{ type: 'startPlacing', kind: 'round' }],
      { type: 'tapFloor', at: { x: 300, y: 300 } },
    ],
    [
      'a Section picked from its list',
      [
        { type: 'tapItem', id: 't4' },
        { type: 'pop', pop: { kind: 'select', field: 'Section' } },
      ],
      { type: 'choose', field: 'Section', value: section },
    ],
    [
      'Kwame, then Table 8',
      [
        { type: 'tab', tab: 'Seat' },
        { type: 'pick', id: 'kwame' },
      ],
      { type: 'tapItem', id: 't8' },
    ],
    [
      'Kwame, then a chair at Table 8',
      [
        { type: 'tab', tab: 'Seat' },
        { type: 'pick', id: 'kwame' },
      ],
      { type: 'tapChair', id: 't8', chair: 5 },
    ],
    ['Lucia, then a swap', [{ type: 'pick', id: 'lucia' }], { type: 'swapDo', id: 't4', chair: 2 }],
    [
      'Undo of a seat',
      [
        { type: 'pick', id: 'kwame' },
        { type: 'seatAt', id: 't8' },
      ],
      { type: 'undo' },
    ],
    [
      'a drag',
      [{ type: 'tapItem', id: 't5' }],
      { type: 'moved', id: 't5', at: { x: 900, y: 900 } },
    ],
    ['a resize', [{ type: 'tapItem', id: 't5' }], { type: 'resized', id: 't5', d: 200 }],
    ['a turn', [{ type: 'tapItem', id: 't5' }], { type: 'turned', id: 't5', rot: 45 }],
    ['Duplicate', [{ type: 'tapItem', id: 't1' }], { type: 'duplicate' }],
    [
      'marking a chair',
      [{ type: 'tapItem', id: 't4' }],
      { type: 'mark', id: 't4', chair: emptyAt4 },
    ],
    ['taking a guest out', [], { type: 'unseat', id: 't8', chair: 1 }],
    ['moving a guest', [], { type: 'moveTo', id: 't8', chair: 1, to: 't10' }],
  ] as const satisfies readonly (readonly [string, readonly Action[], Action])[])(
    'changes nothing on the plan for %s after the drop',
    (_, before, after) => {
      const off = run(startOf('offlineSectionDrops', 'landscape'), ...before, { type: 'offline' });
      const left = run(off, after);
      expect([left.offline, left.save, left.placing]).toEqual([true, off.save, null]);
      expect([left.items, left.tray, left.room, left.sections]).toEqual([
        off.items,
        off.tray,
        off.room,
        off.sections,
      ]);
    },
  );

  it('cannot start a plan offline, and keeps what the Start form holds', () => {
    const none = startOf('offlineNoPlan', 'landscape');
    expect([none.load, none.offline]).toEqual(['noPlan', true]);
    expect(run(none, { type: 'openStart' }).load).toBe('noPlan');
    const start = startOf('offlineStart', 'portrait');
    const tried = run(
      start,
      { type: 'startDraft', key: 'length', text: '18' },
      { type: 'startPlan' },
    );
    expect([tried.load, tried.start.width, tried.start.length]).toEqual(['start', '24', '']);
    expect(startOf('offlineNoPlan', 'phone').load).toBe('noPlan');
  });
});

describe('a colleague’s change lands live (sc-5034, pm 8 Dec)', () => {
  it.each(['portrait', 'landscape'] as const)(
    'on the %s List, the open row stays open through a change to another table',
    (layout) => {
      const m = startOf('liveListOpen', layout);
      expect([m.view, m.listOpen, m.incoming == null]).toEqual(['List', 't4', false]);
      const out = run(m, { type: 'arrive' });
      expect([out.listOpen, out.incoming]).toEqual(['t4', null]);
      expect(out.items).not.toEqual(m.items);
      expect(out.tray.some((p) => p.id === 'kwame')).toBe(false);
    },
  );

  it.each(['portrait', 'landscape'] as const)(
    'on the %s List, a change that takes the open row off its tab closes it',
    (layout) => {
      const m = startOf('liveListLeaves', layout);
      expect([m.listTab, m.listOpen]).toEqual(['With space', 't6']);
      const out = run(m, { type: 'arrive' });
      expect(listed(out.items, out.listTab).some((it) => it.id === 't6')).toBe(false);
      expect([out.listOpen, out.listFocus?.to == null]).toEqual([null, false]);
    },
  );

  it('lands nothing while offline', () => {
    const m = startOf('liveListOpen', 'landscape');
    expect(run({ ...m, offline: true }, { type: 'arrive' }).items).toBe(m.items);
  });

  it('lands on top of a seat you made before it, and on the plan your Undo returns to', () => {
    const m = startOf('liveListOpen', 'landscape');
    const mine = run(m, { type: 'pick', id: 'tomas' }, { type: 'seatAt', id: 't4' });
    expect(mine.tray.some((p) => p.id === 'tomas')).toBe(false);
    const out = run(mine, { type: 'arrive' });
    expect(out.tray.some((p) => p.id === 'tomas')).toBe(false);
    expect(out.tray.some((p) => p.id === 'kwame')).toBe(false);
    expect(out.undo?.tray.some((p) => p.id === 'kwame')).toBe(false);
    expect(out.undo?.tray.some((p) => p.id === 'tomas')).toBe(true);
    const undone = run(out, { type: 'undo' });
    expect(undone.tray.some((p) => p.id === 'tomas')).toBe(true);
    expect(undone.tray.some((p) => p.id === 'kwame')).toBe(false);
  });

  it('keeps your pick of someone else, and drops a pick of the party they seated', () => {
    const m = startOf('liveListOpen', 'landscape');
    expect(run(m, { type: 'pick', id: 'amaka' }, { type: 'arrive' }).picked).toBe('amaka');
    const theirs = run(m, { type: 'pick', id: 'kwame' }, { type: 'arrive' });
    expect([theirs.picked, theirs.bar]).toEqual([null, null]);
  });
});

describe('free seats', () => {
  it('count usable chairs only', () => {
    expect(free(item(pad, 't3'))).toBe(1);
    expect(free(item(pad, 't7'))).toBe(2);
  });
});

describe('the room’s words and handles (qa3, 11 Nov)', () => {
  const at46 = 0.23;

  it('puts a name, bar and count above an item when below would cross the bottom wall', () => {
    const bar = item(pad, 'bar1');
    const cy = bar.y * at46;
    const top = wordsAt(bar, cy, at46, ROOM.l * at46);
    expect(top).toBeLessThan(cy);
    expect(top + 35).toBeLessThan(cy - (bar.d / 2) * at46);
  });

  it('keeps the words below an item with room under it', () => {
    const t4 = item(pad, 't4');
    expect(wordsAt(t4, t4.y * at46, at46, ROOM.l * at46)).toBeGreaterThan(t4.y * at46);
  });

  const scales = [0.25, 0.335, 0.375, 0.5, 0.75, 1, 1.5, 2];

  it('keeps every name, bar and count inside the bottom wall at every zoom', () => {
    [pad, phone].forEach((m) =>
      [0.125, at46, ...scales].forEach((s) =>
        m.items
          .filter((it) => it.kind !== 'single' && it.kind !== 'row')
          .forEach((it) => {
            const cy = it.y * s;
            const floor = m.room.l * s;
            const out = detailOf(s) === 'out';
            const y = out ? wordsAt(it, cy, s, floor) : nameAt(it, cy, s, floor);
            const said = `${it.id} at ${pct(s)}%`;
            expect(y + (out ? 35 : 6), said).toBeLessThanOrEqual(floor);
            expect(y - 10, said).toBeGreaterThanOrEqual(0);
          }),
      ),
    );
  });
  const chosen = (m: Seating) =>
    m.items.filter((it) => ['round', 'cocktail', 'rect', 'head'].includes(it.kind));
  const at = (it: Seating['items'][number], s: number, m: Seating) =>
    handlePoints(it, s, m).map((h) => ({ x: it.x * s + h.x, y: it.y * s + h.y }));

  it('keeps every handle off its own chairs’ targets from 150%', () => {
    scales
      .filter((s) => pct(s) >= 150)
      .forEach((s) =>
        chosen(pad).forEach((it) => {
          const chairs = chairPoints(it).map((p) => ({ x: (it.x + p.x) * s, y: (it.y + p.y) * s }));
          at(it, s, pad).forEach((h) =>
            chairs.forEach((c) =>
              expect(
                Math.max(Math.abs(h.x - c.x), Math.abs(h.y - c.y)),
                `${it.id} at ${pct(s)}%`,
              ).toBeGreaterThanOrEqual(HANDLE_HIT / 2 + CHAIR_HIT / 2 - 1e-9),
            ),
          );
        }),
      );
  });

  it('keeps a chosen table’s handle targets off every other item’s chairs from 50%', () => {
    [pad, phone].forEach((m) =>
      scales.forEach((s) =>
        chosen(m).forEach((it) =>
          m.items
            .filter((o) => o.id !== it.id)
            .forEach((o) =>
              chairPoints(o).forEach((p) => {
                const c = { x: (o.x + p.x) * s, y: (o.y + p.y) * s };
                at(it, s, m).forEach((h) => {
                  const dx = Math.max(0, Math.abs(h.x - c.x) - HANDLE_HIT / 2);
                  const dy = Math.max(0, Math.abs(h.y - c.y) - HANDLE_HIT / 2);
                  const near = pct(s) >= 150;
                  expect(
                    near ? Math.max(dx, dy) : Math.hypot(dx, dy),
                    `${it.id} on ${o.id} at ${pct(s)}%`,
                  ).toBeGreaterThanOrEqual(near ? CHAIR_HIT / 2 : CHAIR_R * s);
                });
              }),
            ),
        ),
      ),
    );
  }, 30_000);

  it('keeps every handle inside the room, the bars by the bottom wall too', () => {
    [...scales, at46].forEach((s) =>
      chosen(pad).forEach((it) =>
        at(it, s, pad).forEach((h) => {
          expect(h.y + 12, `${it.id} at ${pct(s)}%`).toBeLessThanOrEqual(ROOM.l * s);
          expect(h.y - 12, `${it.id} at ${pct(s)}%`).toBeGreaterThanOrEqual(0);
          expect(h.x + 12, `${it.id} at ${pct(s)}%`).toBeLessThanOrEqual(ROOM.w * s);
          expect(h.x - 12, `${it.id} at ${pct(s)}%`).toBeGreaterThanOrEqual(0);
        }),
      ),
    );
  });

  const walls = (m: Seating) =>
    [
      { x: -1e4, y: null },
      { x: 1e4, y: null },
      { x: null, y: -1e4 },
      { x: null, y: 1e4 },
      { x: -1e4, y: -1e4 },
      { x: 1e4, y: -1e4 },
      { x: -1e4, y: 1e4 },
      { x: 1e4, y: 1e4 },
    ].flatMap((w) =>
      chosen(m).flatMap((it0) => {
        const it = { ...it0, ...heldInside({ ...it0, x: w.x ?? it0.x, y: w.y ?? it0.y }, m.room) };
        const others = m.items.filter((o) => o.id !== it.id);
        if (others.some((o) => overlaps(it, o))) return [];
        return [{ it, plan: { ...m, items: [...others, it] } }];
      }),
    );

  it('keeps every handle inside the walls with a table held against each wall and corner', () => {
    [pad, phone].forEach((m) => {
      const held = walls(m);
      expect(held.length).toBeGreaterThan(20);
      [...scales, at46].forEach((s) =>
        held.forEach(({ it, plan }) =>
          at(it, s, plan).forEach((h) => {
            const said = `${it.id} at (${it.x}, ${it.y}), ${pct(s)}%`;
            expect(h.x - 12, said).toBeGreaterThanOrEqual(-1e-9);
            expect(h.y - 12, said).toBeGreaterThanOrEqual(-1e-9);
            expect(h.x + 12, said).toBeLessThanOrEqual(m.room.w * s + 1e-9);
            expect(h.y + 12, said).toBeLessThanOrEqual(m.room.l * s + 1e-9);
          }),
        ),
      );
    });
  });

  it('does not resize a table held against a wall when its handle is picked up', () => {
    [pad, phone].forEach((m) =>
      [at46, 0.5, 2].forEach((s) =>
        walls(m).forEach(({ it, plan }) =>
          handlePoints(it, s, plan).forEach((h, i) => {
            const r = reachOf(it, s, h);
            const q = turn(h, -it.rot);
            const size = (n: number, reach: number) => (2 * (Math.abs(n) - reach)) / s;
            if (it.kind === 'round' || it.kind === 'cocktail')
              expect(size(Math.max(Math.abs(q.x), Math.abs(q.y)), Math.max(r.x, r.y))).toBeCloseTo(
                it.d,
              );
            else {
              if (i % 4 !== 1) expect(size(q.x, r.x), `${it.id} ${i}`).toBeCloseTo(it.w);
              if (i % 4 !== 3) expect(size(q.y, r.y), `${it.id} ${i}`).toBeCloseTo(it.l);
            }
          }),
        ),
      ),
    );
  });

  it('pulls a chosen table’s handles in only as far as a neighbour needs', () => {
    const t9 = item(pad, 't9');
    expect(handleReach(t9, 0.5, pad)).toEqual(handleReach(t9, 0.5));
    expect(handleReach(t9, 0.25, pad).x).toBeLessThan(handleReach(t9, 0.25).x);
  });

  it('keeps a placed table’s handles off its body at 46%', () => {
    const t4 = item(pad, 't4');
    handlePoints(t4, at46).forEach((h) =>
      expect(Math.hypot(Math.abs(h.x) - 12, Math.abs(h.y) - 12)).toBeGreaterThan((t4.d / 2) * at46),
    );
  });

  it('does not grow a table when a handle is picked up', () => {
    [at46, 0.25, 1].forEach((s) => {
      const t4 = item(pad, 't4');
      const [corner] = handlePoints(t4, s, pad);
      expect(sideFrom(corner?.x ?? 0, handleReach(t4, s, pad).x, s)).toBe(t4.d);
    });
  });
});

describe('a colleague’s choice on Tables and the List (sc-60717)', () => {
  const names = (m: Seating, id: string) => choicesOn(m, id).map((one) => one.who.name);

  it('open on the iPad with View set, both ways up', () => {
    for (const layout of ['landscape', 'portrait'] as const) {
      expect(startOf('presenceSeatTables', layout).view).toBe('Tables');
      expect(startOf('presenceTwoTables', layout).view).toBe('Tables');
      expect(startOf('presenceBothTables', layout).view).toBe('Tables');
      const list = startOf('presenceSeatList', layout);
      expect([list.view, list.listTab, list.listOpen]).toEqual(['List', 'All', 't9']);
      expect(startOf('presenceTwoList', layout).listTab).toBe('All');
    }
  });

  it('ring four of five colleagues on Table 9 and count the fifth, the screen reader naming each', () => {
    for (const layout of ['landscape', 'portrait'] as const) {
      const m = startOf('presenceFiveTables', layout);
      expect(m.view).toBe('Tables');
      const nine = cardMarks(choicesOn(m, 't9'));
      expect(nine.rings.map((one) => one.who.name)).toEqual([
        'Priya Shah',
        'Ana Souza',
        'Julien Moreau',
        'Tom Baker',
      ]);
      expect(nine.more).toBe(1);
      expect(accName(m, item(m, 't9'))).toMatch(
        /, chosen by Priya Shah, Ana Souza, Julien Moreau, Tom Baker and Ngozi Eze$/u,
      );
      for (const id of ['t6', 't10']) {
        const four = cardMarks(choicesOn(m, id));
        expect([four.rings.length, four.more]).toEqual([4, 0]);
      }
    }
  });

  it('count seven as four rings and +3, and give the fifth a ring when one of the first four clears', () => {
    const m = startOf('presenceFiveTables', 'landscape');
    const five = choicesOn(m, 't9');
    const seven = [...five, ...choicesOn(m, 't10').slice(0, 2)];
    expect(cardMarks(seven).more).toBe(3);
    const cleared = cardMarks(five.filter((one) => one.who.name !== 'Ana Souza'));
    expect(cleared.rings.map((one) => one.who.name)).toEqual([
      'Priya Shah',
      'Julien Moreau',
      'Tom Baker',
      'Ngozi Eze',
    ]);
    expect(cleared.more).toBe(0);
  });

  it('keep two full cards’ rings and pills apart, side by side and row above row', () => {
    const fourth = cardRingReach(3);
    expect(2 * fourth).toBeLessThan(2 * CARD_ROOM + CARD_GAP);
    const pillsAbove = -cardPillTop(3);
    expect(fourth + pillsAbove).toBeLessThan(CARD_ROOM + CARD_ROOM_TOP + CARD_GAP);
  });

  it('keep each colleague in the order they chose it', () => {
    const m = startOf('presenceTwoTables', 'landscape');
    expect(names(m, 't7')).toEqual(['Priya Shah', 'Ana Souza']);
    expect(names(m, 't9')).toEqual(['Julien Moreau', 'Tom Baker', 'Ngozi Eze']);
  });

  it('name one, two and three colleagues as English joins a list, and a seat by its number', () => {
    const chose = startOf('presenceChose', 'landscape');
    expect(accName(chose, item(chose, 't7'))).toMatch(/, chosen by Priya Shah$/u);
    const two = startOf('presenceTwoList', 'portrait');
    expect(accName(two, item(two, 't7'))).toMatch(/, chosen by Priya Shah and Ana Souza$/u);
    expect(accName(two, item(two, 't9'))).toMatch(
      /, chosen by Julien Moreau, Tom Baker and Ngozi Eze$/u,
    );
    const seat = startOf('presenceSeatList', 'landscape');
    expect(accName(seat, item(seat, 't9'))).toMatch(/, seat 2 chosen by Julien Moreau$/u);
    expect(chairChosenWords(choicesOn(seat, 't9'), 1)).toBe(', chosen by Julien Moreau');
    expect(chairChosenWords(choicesOn(seat, 't9'), 0)).toBe('');
  });

  it('carry every mark across a View switch, and expanding a row chooses nothing', () => {
    for (const state of ['presenceChose', 'presenceBoth', 'presenceTwoTables'] as const) {
      const m = startOf(state, 'landscape');
      const away = run(m, { type: 'setView', view: 'List' }, { type: 'setView', view: 'Tables' });
      expect(away.rings, state).toEqual(m.rings);
      expect(run(m, { type: 'setView', view: 'Floor plan' }).rings, state).toEqual(m.rings);
    }
    const list = run(startOf('presenceTwoList', 'landscape'), { type: 'listOpen', id: 't4' });
    expect([list.chosen, list.lit]).toEqual([null, []]);
  });

  it('show both your Tint and her ring on one card', () => {
    const m = startOf('presenceBothTables', 'portrait');
    expect(m.chosen).toBe('t7');
    expect(names(m, 't7')).toEqual(['Priya Shah']);
  });

  it('never mark a viewer’s choice, and mark nothing while reconnecting', () => {
    const viewer = startOf('presenceViewer', 'landscape');
    expect(viewer.rings.t2?.length).toBe(1);
    expect(choicesOn(viewer, 't2')).toEqual([]);
    expect(accName(viewer, item(viewer, 't2'))).not.toMatch(/chosen by/u);
    const down = {
      ...startOf('presenceTwoTables', 'landscape'),
      presence: 'reconnecting' as const,
    };
    expect(choicesOn(down, 't7')).toEqual([]);
    expect(accName(down, item(down, 't7'))).not.toMatch(/chosen by/u);
    expect(choicesOn(startOf('left', 'landscape'), 't7')).toEqual([]);
  });
});

describe('the List (sc-4016)', () => {
  it('reads the room top to bottom, then left to right, not by section', () => {
    expect(listed(pad.items, 'All').map((it) => it.name)).toEqual([
      'Top table',
      'Interpreter',
      'Table 1',
      'Table 2',
      'Table 3',
      'Table 4',
      'Table 5',
      'Table 6',
      'Table 7',
      'Table 8',
      'Table 9',
      'Table 10',
      'Row A',
      'By the door',
      'Bar 1',
      'Bar 2',
    ]);
  });

  it('reads a table a little out of line on its neighbours’ line', () => {
    const round = pad.items.find((it) => it.kind === 'round')!;
    const at = (name: string, x: number, y: number) => ({ ...round, id: name, name, x, y });
    const line = [at('Left', 300, 600), at('Middle', 600, 610), at('Right', 900, 600)];

    expect(listed(line, 'All').map((it) => it.name)).toEqual(['Left', 'Middle', 'Right']);
  });

  it('keeps that order on With space and Full', () => {
    const all = listed(phone.items, 'All').map((it) => it.id);
    const inOrder = (tab: 'With space' | 'Full') =>
      listed(phone.items, tab).map((it) => all.indexOf(it.id));

    for (const tab of ['With space', 'Full'] as const)
      expect(inOrder(tab)).toEqual([...inOrder(tab)].sort((a, b) => a - b));
  });
});

describe('the iPad List’s rows open in place (sc-138425)', () => {
  const list = { ...startOf('seat', 'landscape'), view: 'List' as const, listTab: 'All' as const };

  it('opens one row at a time, and a second tap closes it', () => {
    const one = run(list, { type: 'listOpen', id: 't4' });
    expect(one.listOpen).toBe('t4');
    expect(run(one, { type: 'listOpen', id: 't8' }).listOpen).toBe('t8');
    expect(run(one, { type: 'listOpen', id: 't4' }).listOpen).toBeNull();
    expect([one.items, one.chosen, one.lit, one.sheet]).toEqual([list.items, null, [], null]);
  });

  it('opens every new state both ways up, on List', () => {
    for (const layout of ['landscape', 'portrait'] as const)
      for (const state of ['listSwap', 'listChair', 'listRefused', 'listReadOnly'] as const) {
        const m = startOf(state, layout);
        expect([m.view, m.listOpen], `${state} ${layout}`).toEqual(['List', 't4']);
      }
  });

  it('chooses a chair with nobody picked, and a second tap lets it go', () => {
    const open = run(list, { type: 'listOpen', id: 't4' });
    const chair = run(open, { type: 'sheetChair', chair: 1 });
    expect(chair.chair).toBe(1);
    expect(run(chair, { type: 'sheetChair', chair: 1 }).chair).toBeNull();
    expect(run(chair, { type: 'listOpen', id: 't8' }).chair).toBeNull();
  });

  it('unseats a chair and keeps the row open, with Undo', () => {
    const m = startOf('listChair', 'landscape');
    const who = item(m, 't4').chairs[1]?.who;
    const out = run(m, { type: 'unseat', id: 't4', chair: 1 });
    expect(item(out, 't4').chairs[1]?.state).toBe('empty');
    expect(out.listOpen).toBe('t4');
    expect(out.bar?.undo).toBe(true);
    expect(out.tray.some((p) => p.lead === who)).toBe(true);
    expect(run(out, { type: 'undo' }).items).toEqual(m.items);
  });

  it('moves a chair’s guest to another table and keeps the row open', () => {
    const m = startOf('listChair', 'landscape');
    const to = withSpace(m.items).find((t) => t.id !== 't4')!;
    const out = run(
      m,
      { type: 'sheet', sheet: { kind: 'move', id: 't4', chair: 1 } },
      { type: 'moveTo', id: 't4', chair: 1, to: to.id },
    );
    expect(item(out, 't4').chairs[1]?.state).toBe('empty');
    expect(out.listOpen).toBe('t4');
    expect(out.bar?.undo).toBe(true);
  });

  it('closes Move to… with no choice to the row still open and the chair still chosen', () => {
    const m = startOf('listChair', 'landscape');
    const out = run(
      m,
      { type: 'sheet', sheet: { kind: 'move', id: 't4', chair: 1 } },
      { type: 'sheet', sheet: null },
    );
    expect([out.sheet, out.listOpen, out.chair, out.items]).toEqual([null, 't4', 1, m.items]);
  });

  it('says where a picked guest a colleague seated is, keeping them picked on their own chair', () => {
    for (const [state, layout, lead] of [
      ['raceSeated', 'landscape', 'Lucía Ortega'],
      ['listRaceSeated', 'portrait', 'Lucía Ortega'],
      ['raceSeated', 'phone', 'Joaquín Ruiz'],
    ] as const) {
      const m = startOf(state, layout);
      const t8 = item(m, 't8');
      const chair = t8.chairs.findIndex((c) => c.who === lead);
      expect(m.bar?.words).toBe(say.raceSeated(lead, t8.name));
      expect(m.picked).toBe(`seat:t8:${chair}`);
      expect(m.tray.some((p) => p.lead === lead)).toBe(false);
      expect(m.undo).toBeNull();
    }
    const long = startOf('raceSeatedLong', 'phone');
    expect(item(long, 't8').name).toHaveLength(40);
    expect(long.bar?.words).toBe(say.raceSeated('Joaquín Ruiz', item(long, 't8').name));
  });

  it('refuses Mark unusable on a taken chair, saying who is there', () => {
    const m = startOf('listRefused', 'landscape');
    const who = item(m, 't4').chairs[1]?.who ?? '';
    expect(m.fields.errors.chair).toBe(say.inThisSeat(who));
    expect(m.chair).toBe(1);
    expect(item(m, 't4').chairs[1]?.state).toBe('taken');
  });

  it('marks an empty chair unusable and back', () => {
    const open = run(list, { type: 'listOpen', id: 't4' });
    const empty = item(open, 't4').chairs.findIndex((c) => c.state === 'empty');
    const out = run(
      open,
      { type: 'sheetChair', chair: empty },
      { type: 'mark', id: 't4', chair: empty },
    );
    expect(item(out, 't4').chairs[empty]?.state).toBe('unusable');
    const back = run(out, { type: 'mark', id: 't4', chair: empty });
    expect(item(back, 't4').chairs[empty]?.state).toBe('empty');
    expect(back.listOpen).toBe('t4');
  });

  it('asks before a Swap, then swaps and keeps the row open', () => {
    const m = startOf('listSwap', 'landscape');
    const taken = item(m, 't4').chairs.findIndex((c) => c.state === 'taken');
    const asked = run(m, { type: 'ask', ask: { kind: 'swap', id: 't4', chair: taken } });
    expect(asked.ask).toEqual({ kind: 'swap', id: 't4', chair: taken });
    const out = run(asked, { type: 'confirm' });
    expect(item(out, 't4').chairs[taken]?.who).toBe('Lucía Ortega');
    expect(out.listOpen).toBe('t4');
  });

  it('offers the party choice on a row too small for the party', () => {
    const m = startOf('listShort', 'landscape');
    expect(m.pop).toEqual({ kind: 'short', id: 't4' });
    expect(m.picked).toBe('amaka');
    const just = run(m, { type: 'seatJust' });
    expect(item(just, 't4').chairs.filter((c) => c.who === 'Amaka Eze')).toHaveLength(1);
    expect(just.bar?.undo).toBe(true);
  });

  it('gives a member without seating.manage nothing to change', () => {
    expect(editable(startOf('listReadOnly', 'portrait'))).toBe(false);
    expect(editable(startOf('listChair', 'portrait'))).toBe(true);
  });

  it('keeps the open row through an update, and closes it once it leaves the List', () => {
    const open = run(list, { type: 'listOpen', id: 't4' });
    expect(run(open, { type: 'refresh' }, { type: 'refreshed' }).listOpen).toBe('t4');
    expect(run(open, { type: 'listTab', tab: 'Full' }).listOpen).toBeNull();
    const back = run(open, { type: 'listTab', tab: 'Full' }, { type: 'listTab', tab: 'All' });
    expect(back.listOpen).toBeNull();
    const gone = run(
      open,
      { type: 'ask', ask: { kind: 'deleteItem', id: 't4' } },
      { type: 'confirm' },
    );
    expect(gone.listOpen).toBeNull();
  });
});

describe('an open row that stops matching its tab leaves it, closed (sc-138425, pm 8 Dec)', () => {
  const spaces = { ...startOf('seat', 'landscape'), view: 'List' as const };
  const full = { ...spaces, listTab: 'Full' as const };
  const ids = (m: Seating) => listed(m.items, m.listTab).map((it) => it.id);

  it('takes a row filled on With space off the tab, and Undo puts it back closed', () => {
    const lucia = { ...startOf('listSwap', 'landscape'), listOpen: 't6' };
    const last = item(lucia, 't6').chairs.findIndex((c) => c.state === 'empty');
    const out = run(lucia, { type: 'seatAt', id: 't6', chair: last });
    expect(item(out, 't6').chairs[last]?.who).toBe('Lucía Ortega');
    expect([out.listOpen, ids(out).includes('t6')]).toEqual([null, false]);
    expect(out.listFocus?.to).toBe('t7');
    expect(out.bar?.undo).toBe(true);
    const back = run(out, { type: 'undo' });
    expect([back.listOpen, ids(back).includes('t6')]).toEqual([null, true]);
  });

  it('takes a row off With space when its last Empty chair is marked unusable', () => {
    const open = run(spaces, { type: 'listOpen', id: 't6' });
    const last = item(open, 't6').chairs.findIndex((c) => c.state === 'empty');
    const out = run(
      open,
      { type: 'sheetChair', chair: last },
      { type: 'mark', id: 't6', chair: last },
    );
    expect([out.listOpen, out.chair, ids(out).includes('t6')]).toEqual([null, null, false]);
    expect(out.listFocus?.to).toBe('t7');
  });

  it('takes a row off Full on Unseat, Move to… and Mark usable', () => {
    const open = run(full, { type: 'listOpen', id: 't1' });
    const unseated = run(
      open,
      { type: 'sheetChair', chair: 0 },
      { type: 'unseat', id: 't1', chair: 0 },
    );
    expect([unseated.listOpen, ids(unseated).includes('t1')]).toEqual([null, false]);
    expect(unseated.listFocus?.to).toBe('t2');
    expect(run(unseated, { type: 'undo' }).listOpen).toBeNull();

    const moved = run(
      open,
      { type: 'sheetChair', chair: 0 },
      { type: 'sheet', sheet: { kind: 'move', id: 't1', chair: 0 } },
      { type: 'moveTo', id: 't1', chair: 0, to: 't10' },
    );
    expect([moved.listOpen, ids(moved).includes('t1')]).toEqual([null, false]);

    const unusable = { ...full, items: run(spaces, { type: 'mark', id: 't6', chair: 9 }).items };
    const usable = run(
      unusable,
      { type: 'listOpen', id: 't6' },
      { type: 'sheetChair', chair: 9 },
      { type: 'mark', id: 't6', chair: 9 },
    );
    expect([usable.listOpen, ids(usable).includes('t6')]).toEqual([null, false]);
  });

  it('sends a screen reader to the row before when the last row leaves, or to the empty line', () => {
    const last = ids(full).at(-1)!;
    const before = ids(full).at(-2);
    const out = run(full, { type: 'listOpen', id: last }, { type: 'unseat', id: last, chair: 0 });
    expect(out.listFocus?.to).toBe(before);

    const alone = { ...full, items: full.items.filter((it) => it.id === last || free(it) > 0) };
    const none = run(alone, { type: 'listOpen', id: last }, { type: 'unseat', id: last, chair: 0 });
    expect([none.listOpen, ids(none), none.listFocus?.to]).toEqual([null, [], LIST_EMPTY]);
  });

  it('moves no row on a Swap, and nobody’s focus on a tab switch', () => {
    const m = startOf('listSwap', 'landscape');
    const taken = item(m, 't4').chairs.findIndex((c) => c.state === 'taken');
    const out = run(
      m,
      { type: 'ask', ask: { kind: 'swap', id: 't4', chair: taken } },
      { type: 'confirm' },
    );
    expect([out.listOpen, out.listFocus]).toEqual(['t4', null]);
    expect(run(m, { type: 'listTab', tab: 'Full' }).listFocus).toBeNull();
  });
});

describe('a guest’s Seat card opens Seating with the guest picked (sc-4027)', () => {
  it('Change picks the seated guest, with no sheet open and the tray folded', () => {
    const m = run(startOf('guestSeat', 'phone'), {
      type: 'fromGuest',
      pick: seatedId('t8', 5),
      seated: true,
    });
    expect(m).toMatchObject({ guest: null, sheet: null, chair: null, trayOpen: false });
    expect(partyOf(m, m.picked)?.lead).toBe('Kwame Mensah');
    expect(m.bar?.words).toBe('Now pick a table for Kwame Mensah.');
  });

  it('Seat here moves only them, freeing their chair, with Undo', () => {
    const picked = run(startOf('guestSeat', 'phone'), {
      type: 'fromGuest',
      pick: seatedId('t8', 5),
      seated: true,
    });
    const free9 = item(picked, 't9').chairs.findIndex((c) => c.state === 'empty');
    const m = run(picked, { type: 'seatAt', id: 't9' });
    expect(item(m, 't8').chairs[5]).toEqual({ state: 'empty', who: null });
    expect(item(m, 't8').chairs[6]?.who).toBe('Efua Mensah');
    expect(item(m, 't9').chairs[free9]?.who).toBe('Kwame Mensah');
    expect(m.picked).toBeNull();
    const back = run(m, { type: 'undo' });
    expect(item(back, 't8').chairs[5]?.who).toBe('Kwame Mensah');
  });

  it('Swap trades their chairs', () => {
    const picked = run(startOf('guestSeat', 'phone'), {
      type: 'fromGuest',
      pick: seatedId('t8', 5),
      seated: true,
    });
    const other = item(picked, 't9').chairs.findIndex((c) => c.state === 'taken');
    const name = item(picked, 't9').chairs[other]?.who;
    const m = run(picked, { type: 'swapDo', id: 't9', chair: other });
    expect(item(m, 't9').chairs[other]?.who).toBe('Kwame Mensah');
    expect(item(m, 't8').chairs[5]?.who).toBe(name);
    expect(m.tray).toEqual(picked.tray);
  });

  it('the Swap confirm says where the other guest goes', () => {
    const picked = run(startOf('guestSeat', 'phone'), {
      type: 'fromGuest',
      pick: seatedId('t8', 5),
      seated: true,
    });
    const other = item(picked, 't9').chairs.findIndex((c) => c.state === 'taken');
    const name = item(picked, 't9').chairs[other]?.who ?? '';
    expect(swapLine(picked, 't9', other)).toBe(`${name} takes Table 8, seat 6.`);
    expect(swapLine(run(pad, { type: 'pick', id: 'lucia' }), 't4', 2)).toBe(
      'Funmi Adeyemi goes back to Without a seat.',
    );
  });

  it('their own chair offers no Swap and a tap on it changes nothing', () => {
    const picked = run(startOf('guestSeat', 'phone'), {
      type: 'fromGuest',
      pick: seatedId('t8', 5),
      seated: true,
    });
    expect(run(picked, { type: 'tapChair', id: 't8', chair: 5 })).toEqual(picked);
    expect(run(picked, { type: 'swapDo', id: 't8', chair: 5 })).toEqual(picked);
  });

  it('Seat picks the unseated guest in the open tray', () => {
    const m = run(startOf('guestNoSeat', 'phone'), {
      type: 'fromGuest',
      pick: 'marta',
      seated: false,
    });
    expect(m).toMatchObject({ guest: null, picked: 'marta', sheet: null, trayOpen: true });
  });
});

describe('on a tablet, a guest’s Seat card opens Seating with the guest picked (sc-145124)', () => {
  const tablets = ['landscape', 'portrait'] as const;
  const kwame = (m: Seating) => seatOf(m, 'Kwame Mensah');

  it('the details hold Kwame Mensah at Table 8, with nobody picked', () => {
    for (const layout of tablets) {
      const m = startOf('guestSeat', layout);
      expect(m).toMatchObject({ guest: 'seat', picked: null, bar: null, readOnly: false });
      expect(kwame(m)).toEqual({ item: 't8', chair: 5 });
      expect(startOf('guestCanView', layout)).toMatchObject({ guest: 'seat', readOnly: true });
      expect(startOf('guestNoSeat', layout).tray.some((p) => p.id === 'marta')).toBe(true);
    }
  });

  it('Change opens the view the device kept, the panel on Seat, nothing open, him picked', () => {
    const views = { changePlan: 'Floor plan', changeTables: 'Tables', changeList: 'List' } as const;
    for (const layout of tablets)
      for (const [state, view] of Object.entries(views)) {
        const m = startOf(state as keyof typeof views, layout);
        expect(m, `${state} ${layout}`).toMatchObject({
          guest: null,
          view,
          tab: 'Seat',
          sheet: null,
          listOpen: null,
          chosen: null,
          picked: seatedId('t8', 5),
        });
        expect(m.bar).toMatchObject({ words: 'Now pick a table for Kwame Mensah.', cancel: true });
      }
  });

  it('Change keeps the view: from the details on Tables, it opens Tables', () => {
    const m = run(
      { ...startOf('guestSeat', 'landscape'), view: 'Tables' },
      {
        type: 'fromGuest',
        pick: seatedId('t8', 5),
        seated: true,
      },
    );
    expect([m.view, m.tab, m.guest]).toEqual(['Tables', 'Seat', null]);
  });

  it('Seat picks the guest without a seat the same way', () => {
    const m = run(startOf('guestNoSeat', 'portrait'), {
      type: 'fromGuest',
      pick: 'marta',
      seated: false,
    });
    expect(m).toMatchObject({ guest: null, picked: 'marta', tab: 'Seat', view: 'Floor plan' });
    expect(m.bar?.words).toBe('Now pick a table for Marta Silva.');
  });

  it('a tap on his own chair changes nothing, and he stays picked', () => {
    for (const state of ['changePlanNear', 'changeTables'] as const) {
      const m = startOf(state, 'landscape');
      expect(run(m, { type: 'tapChair', id: 't8', chair: 5 })).toEqual({ ...m, held: false });
    }
  });

  it('with him picked, the Floor plan shows the zoom and no Add bar, as the app does', () => {
    for (const layout of tablets) {
      for (const state of ['changePlan', 'changePlanNear'] as const)
        expect(addBarShown(startOf(state, layout)), `${state} ${layout}`).toBe(false);
      expect(addBarShown(startOf('plan', layout)), `plan ${layout}`).toBe(true);
      expect(addBarShown(run(startOf('changePlan', layout), { type: 'cancelPick' }))).toBe(true);
    }
  });

  it('his own chair on its Tables card is a target of its own, inside the Floor plan CHAIR_HIT and short of the next chair', () => {
    const t8 = item(startOf('changeTables', 'landscape'), 't8');
    const s = cardScale(t8);
    const at = chairPoints(t8).map((p) => turn(p, t8.rot));
    const own = chairTarget(t8, 5, s);
    const next = Math.min(
      ...at
        .filter((_, i) => i !== 5)
        .map((p) => Math.hypot(p.x - (at[5]?.x ?? 0), p.y - (at[5]?.y ?? 0)) * s),
    );
    expect(own.x).toBeCloseTo((at[5]?.x ?? 0) * s);
    expect(own.y).toBeCloseTo((at[5]?.y ?? 0) * s);
    expect(own.side).toBeLessThanOrEqual(CHAIR_HIT);
    expect(own.side).toBeGreaterThanOrEqual(Math.min(2 * 22 * s, CHAIR_HIT));
    expect(own.side).toBeLessThanOrEqual(Math.max(next, 2 * 22 * s));
  });

  it('a tap on his own table moves him alone to its first free chair, with Undo', () => {
    const m = run(startOf('changeTables', 'landscape'), { type: 'seatAt', id: 't8' });
    expect(item(m, 't8').chairs[5]).toEqual({ state: 'empty', who: null });
    expect(item(m, 't8').chairs[6]?.who).toBe('Guest of Kwame Mensah');
    expect(kwame(m)?.item).toBe('t8');
    expect(m.bar).toMatchObject({ words: 'Kwame Mensah is at Table 8.', undo: true });
    expect(kwame(run(m, { type: 'undo' }))).toEqual({ item: 't8', chair: 5 });
  });

  it('his own table full refuses it, and nothing changes', () => {
    const m = startOf('changePlan', 'landscape');
    const full = {
      ...m,
      items: m.items.map((it) =>
        it.id === 't8'
          ? {
              ...it,
              chairs: it.chairs.map((c) =>
                c.state === 'empty' ? { state: 'taken' as const, who: 'Someone' } : c,
              ),
            }
          : it,
      ),
    };
    const out = run(full, { type: 'seatAt', id: 't8' });
    expect(out.items).toEqual(full.items);
    expect(out.bar?.words).toBe(
      'Table 8 is full. Pick another table, or move someone off it first.',
    );
  });

  it('Cancel drops the pick and leaves his seat as it was', () => {
    const m = run(startOf('changeList', 'portrait'), { type: 'cancelPick' });
    expect([m.picked, m.bar]).toEqual([null, null]);
    expect(kwame(m)).toEqual({ item: 't8', chair: 5 });
  });

  it('Seating in the nav goes back to the plan from the details', () => {
    expect(run(startOf('guestSeat', 'landscape'), { type: 'closeGuest' }).guest).toBeNull();
  });
});

describe('a chair on an iPad card with four or more colleagues (sc-139836)', () => {
  const names = (marks: { rings: readonly Choice[] }) => marks.rings.map((one) => one.who.name);

  it('rings two of five on seat 1 of Table 9, counts +3, and still names all five', () => {
    for (const layout of ['landscape', 'portrait'] as const) {
      const m = startOf('presenceChairFive', layout);
      expect(m.view).toBe('Tables');
      const seat = chairMarks(choicesOn(m, 't9'), 0);
      expect(names(seat)).toEqual(['Priya Shah', 'Ana Souza']);
      expect(seat.more).toBe(3);
      expect(onChair(choicesOn(m, 't9'), 0).map((one) => one.who.name)).toEqual([
        'Priya Shah',
        'Ana Souza',
        'Julien Moreau',
        'Tom Baker',
        'Ngozi Eze',
      ]);
      expect(chairChosenWords(choicesOn(m, 't9'), 0)).toBe(
        ', chosen by Priya Shah, Ana Souza, Julien Moreau, Tom Baker and Ngozi Eze',
      );
      expect(cardMarks(choicesOn(m, 't9')).more).toBe(1);
      expect(cardMarks(choicesOn(m, 't6')).rings).toHaveLength(2);
    }
  });

  it('rings one to three with no +n, and four as two rings and +2', () => {
    const five = choicesOn(startOf('presenceChairFive', 'landscape'), 't9');
    for (const n of [1, 2, 3]) {
      expect(chairMarks(five.slice(0, n), 0).more).toBe(0);
      expect(chairMarks(five.slice(0, n), 0).rings).toHaveLength(n);
    }
    expect(names(chairMarks(five.slice(0, 4), 0))).toEqual(['Priya Shah', 'Ana Souza']);
    expect(chairMarks(five.slice(0, 4), 0).more).toBe(2);
  });

  it('rings all three left and drops the +n when one of the first two clears from four', () => {
    const four = choicesOn(startOf('presenceChairFive', 'landscape'), 't9').slice(0, 4);
    const cleared = chairMarks(
      four.filter((one) => one.who.name !== 'Ana Souza'),
      0,
    );
    expect(names(cleared)).toEqual(['Priya Shah', 'Julien Moreau', 'Tom Baker']);
    expect(cleared.more).toBe(0);
  });

  it('counts only that chair: another seat’s colleagues are neither rings nor +n', () => {
    const five = choicesOn(startOf('presenceChairFive', 'landscape'), 't9');
    const mixed = [...five.slice(0, 2), { ...five[2]!, seat: 3 }, ...five.slice(3)];
    expect(chairMarks(mixed, 0).rings).toHaveLength(2);
    expect(chairMarks(mixed, 0).more).toBe(2);
    expect(chairMarks(mixed, 3).rings).toHaveLength(1);
    expect(chairMarks(mixed, 3).more).toBe(0);
  });

  it('names the card’s chair once, with every colleague on it joined as a list', () => {
    const m = startOf('presenceChairFive', 'landscape');
    expect(accName(m, item(m, 't9'))).toMatch(
      /, seat 1 chosen by Priya Shah, Ana Souza, Julien Moreau, Tom Baker and Ngozi Eze$/u,
    );
  });
});

describe('a chair’s +n on an iPad card (sc-139836)', () => {
  type Box = { x: number; y: number; w: number; h: number };
  const apart = (a: Box, b: Box) =>
    a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
  const line = (size: number) => wholeLineHeight(size, size, LABEL_LINE);
  const drawingLeft = 1 + tokens.spaceLg;
  const drawingTop =
    drawingLeft + line(16) + tokens.spaceXs + Math.max(12, line(13)) + tokens.spaceXs;
  const cardH = drawingTop + CARD_DRAWING_H + tokens.spaceLg + 1;
  const cardPills: Box[] = [
    ...[0, 1, 2, 3].map((k) => ({ x: cardPillLeft(k), y: cardPillTop(k), w: PILL_W, h: PILL_H })),
    { x: cardPillLeft(3) + PILL_STEP, y: cardPillTop(3), w: PILL_W, h: PILL_H },
  ];
  const plusOn = (it: Parameters<typeof cardScale>[0], seat: number): Box => {
    const pill = chairPillAt(it, cardScale(it), CARD_DRAWING_W, CARD_DRAWING_H, seat, 2);
    return {
      x: drawingLeft + pill.x,
      y: drawingTop + pill.y,
      w: PILL_W,
      h: PILL_H,
    };
  };

  it('stays inside Table 9’s card and clear of its ring pills for seat 1, both ways up', () => {
    for (const layout of ['landscape', 'portrait'] as const) {
      const m = startOf('presenceChairFive', layout);
      const box = plusOn(item(m, 't9'), 0);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.w).toBeLessThanOrEqual(CARD_W);
      expect(box.y + box.h).toBeLessThanOrEqual(cardH);
      for (const pill of cardPills) expect(apart(box, pill)).toBe(true);
    }
  });
});

describe('a colleague’s pill on an iPad card (sc-60717)', () => {
  it('starts at or after the previous pill’s right edge, for the four rings a card holds', () => {
    for (const k of [0, 1, 2]) {
      expect(cardPillLeft(k + 1)).toBeGreaterThanOrEqual(cardPillLeft(k) + PILL_W);
    }
  });
});

describe('the tablet Floor plan’s stacked rings (sc-140932)', () => {
  const stack = startOf('presenceStack', 'landscape');
  const names = (choices: readonly Choice[]) => choices.map((one) => one.who.name);

  it('ring every colleague on an item, in the order they chose it, with no cap', () => {
    const rings = ringsOf(stack);
    expect(names(rings['t7'] ?? [])).toEqual(['Priya Shah', 'Ana Souza']);
    expect(stackOn(rings['t10'] ?? [], 'fit')).toHaveLength(5);
    expect(stackOn(rings['t10'] ?? [], 'out')).toHaveLength(5);
  });

  it('put a seat’s choosers on its chair from 50%, and in the table’s stack below it, in the order they chose', () => {
    const t4 = choicesOn(stack, 't4');
    expect(names(stackOn(t4, 'fit'))).toEqual(['Lena Fischer']);
    expect(names(onChair(t4, 1))).toEqual(['Sofia Rossi', 'Yuki Tanaka']);
    expect(names(stackOn(t4, 'out'))).toEqual(['Lena Fischer', 'Sofia Rossi', 'Yuki Tanaka']);
    expect(accName(stack, item(stack, 't4'))).toMatch(
      /, chosen by Lena Fischer, seat 2 chosen by Sofia Rossi and Yuki Tanaka$/u,
    );
  });

  it('draw each ring 5 px outside the one before, a 2 px white gap between, the same at every zoom', () => {
    const t7 = item(stack, 't7');
    const t9 = item(stack, 't9');
    for (const s of [0.13, 0.2, 0.26, 0.375, 1]) {
      const detail = detailOf(s);
      const round = ringAbout(t7, s, detail, false);
      const square = ringAbout(t9, s, detail, true);
      for (let k = 1; k < 5; k += 1) {
        expect(ringOut(round, k).r - ringOut(round, k - 1).r).toBeCloseTo(ROOM_RING_STEP);
        expect(ringOut(square, k).gw - ringOut(square, k - 1).gw).toBeCloseTo(ROOM_RING_STEP);
        expect(ringOut(round, k).r - (ringOut(round, k - 1).r + 3)).toBeCloseTo(2);
      }
      expect(ringAt(t7, 0, 0, round, 5).hy).toBeCloseTo(round.hy + 4 * ROOM_RING_STEP);
    }
  });

  it('move every outer ring one place in when the inner of two clears, keeping its order', () => {
    const t7 = item(stack, 't7');
    const size = ringAbout(t7, 0.375, 'fit', false);
    const pills = (choices: readonly Choice[]) =>
      choices.map((_, k) => ringPills(t7, 0, 0, size, k, 30, 22));
    const before = stackOn(ringsOf(stack)['t7'] ?? [], 'fit');
    const cleared = { ...stack, rings: { ...stack.rings, t7: [{ who: ANA }] } };
    const after = stackOn(ringsOf(cleared)['t7'] ?? [], 'fit');
    expect(names(after)).toEqual(['Ana Souza']);
    expect(ringAt(t7, 0, 0, size, before.length).hx).toBeCloseTo(ringOut(size, 1).hx);
    expect(ringAt(t7, 0, 0, size, after.length).hx).toBeCloseTo(ringOut(size, 0).hx);
    expect(ringAt(t7, 0, 0, size, after.length).stroke).toBe(5);
    expect(pills(before)[1]).not.toEqual(pills(before)[0]);
    expect(pills(after)[names(after).indexOf('Ana Souza')]).toEqual(pills(before)[0]);

    const t10 = item(stack, 't10');
    const square = ringAbout(t10, 0.375, 'fit', false);
    const left = {
      ...stack,
      rings: {
        ...stack.rings,
        t10: (stack.rings['t10'] ?? []).filter((one) => one.who.name !== 'Tom Baker'),
      },
    };
    const rest = stackOn(ringsOf(left)['t10'] ?? [], 'fit');
    expect(names(rest)).toEqual(['Julien Moreau', 'Ngozi Eze', 'Diego Ruiz', 'Bea Costa']);
    expect(ringAt(t10, 0, 0, square, rest.length).hx).toBeCloseTo(ringOut(square, 3).hx);
  });

  it('stack the pills, each at least a pill and a 2 px gap further out than the one inside it, at every place the stack may take', () => {
    const t7 = item(stack, 't7');
    const t9 = item(stack, 't9');
    const round = ringAbout(t7, 0.375, 'fit', false);
    const square = ringAbout(t9, 0.375, 'fit', false);
    const stacks = (deep: number) => [
      Array.from({ length: deep }, (_, k) => ringPills(t7, 400, 400, round, k, 30, 22)),
      Array.from({ length: deep }, (_, k) => ringPills(t9, 400, 400, square, k, 30, 22)),
      Array.from({ length: deep }, (_, k) =>
        ringPlaces(400, 400, 9 + ROOM_RING_STEP * k + 1.5, 30, 22),
      ),
    ];
    for (const deep of [2, 5]) {
      for (const corners of stacks(deep)) {
        for (let i = 0; i < 6; i += 1) {
          const placed = stackPlaces(corners, i, 22);
          expect(placed).toHaveLength(deep);
          const down = i === 2 || i === 3;
          placed.slice(1).forEach((p, k) => {
            const inner = placed[k]?.y ?? 0;
            expect(down ? p.y - inner : inner - p.y).toBeGreaterThanOrEqual(24);
          });
        }
      }
    }
    for (const corners of stacks(2).slice(0, 2)) {
      const tops = corners.flatMap((places) =>
        places.slice(0, 2).map((p) => ({ x: p.x, y: p.y, w: 30, h: 22 })),
      );
      const i = clearStack(corners, 30, 22, tops);
      expect(i).toBeGreaterThanOrEqual(2);
      const [inner, outer] = stackPlaces(corners, i, 22);
      expect(Math.abs((inner?.y ?? 0) - (outer?.y ?? 0))).toBeGreaterThanOrEqual(24);
      for (const p of [inner, outer])
        for (const word of tops)
          expect(
            (p?.x ?? 0) >= word.x + word.w ||
              word.x >= (p?.x ?? 0) + 30 ||
              (p?.y ?? 0) >= word.y + word.h ||
              word.y >= (p?.y ?? 0) + 22,
          ).toBe(true);
      expect(clearStack(corners, 30, 22, [])).toBe(0);
    }
  });

  it('keep your own Tint nearest the item, every colleague’s ring outside it', () => {
    const mine = startOf('presenceStackChosen', 'landscape');
    expect(mine.chosen).toBe('t4');
    const t4 = item(mine, 't4');
    const lit = ringAbout(t4, 0.26, 'fit', true);
    expect(lit.r - 2).toBeGreaterThan(litAbout(t4, 0.26, 'fit').x);
  });

  it('ring nobody while reconnecting, and only from who has chosen what now after', () => {
    const down = { ...stack, presence: 'reconnecting' as const };
    for (const id of ['t4', 't7', 't10']) expect(choicesOn(down, id)).toEqual([]);
    expect(names(choicesOn({ ...down, presence: 'chips' }, 't7'))).toEqual([
      'Priya Shah',
      'Ana Souza',
    ]);
  });

  it('never ring a viewer, however many editors share the item', () => {
    const shared = { ...stack, rings: { t7: [{ who: PRIYA }, { who: SADE }, { who: ANA }] } };
    expect(names(choicesOn(shared, 't7'))).toEqual(['Priya Shah', 'Ana Souza']);
  });

  it('give the panel one “has chosen this too” for each whole-table chooser, in the order they chose', () => {
    expect(namedOn(choicesOn(stack, 't7'))).toEqual(['Priya Shah', 'Ana Souza']);
    const mine = startOf('presenceStackChosen', 'portrait');
    expect(names(choicesOn(mine, 't4'))).toEqual(['Lena Fischer', 'Sofia Rossi', 'Yuki Tanaka']);
    expect(namedOn(choicesOn(mine, 't4'))).toEqual(['Lena Fischer']);
    const panel = readFileSync(join(__dirname, 'SeatingPanel.tsx'), 'utf8');
    expect(panel).toContain('const names = namedOn(choicesOn(m, it.id));');
    expect(panel).toContain('names.map((name) => <Notice key={name} words={say.bothChose(name)}');
  });

  it('keep a stack on the canvas: a place that would cut a pill is passed over, and a bottom place grows down (#144101)', () => {
    const t7 = item(stack, 't7');
    const ring = ringAbout(t7, 0.41, 'near', false);
    const corners = Array.from({ length: 5 }, (_, k) => ringPills(t7, 300, 60, ring, k, 30, 22));
    const canvas = { x: 0, y: 0, w: 800, h: 600 };
    const i = clearStack(corners, 30, 22, [], canvas);
    expect(i).toBe(2);
    const placed = stackPlaces(corners, i, 22);
    placed.forEach((p) => expect(p.y).toBeGreaterThanOrEqual(0));
    placed.slice(1).forEach((p, k) => expect(p.y - (placed[k]?.y ?? 0)).toBe(24));
    expect(clearStack(corners, 30, 22, [])).toBe(0);
    const tools = [{ x: 0, y: 0, w: 800, h: 72 }];
    const low = Array.from({ length: 5 }, (_, k) => ringPills(t7, 300, 200, ring, k, 30, 22));
    expect(clearStack(low, 30, 22, tools, canvas)).toBe(2);
    for (const layout of ['landscape', 'portrait'] as const) {
      const wall = startOf('presenceStackWall', layout);
      expect(item(wall, 't2').y).toBe(130);
      expect(choicesOn(wall, 't2')).toHaveLength(5);
    }
  });

  it('open in the iPad’s two layouts', () => {
    for (const state of [
      'presenceStack',
      'presenceStackOut',
      'presenceStackSeat',
      'presenceStackChosen',
    ] as const)
      for (const layout of ['landscape', 'portrait'] as const)
        expect(names(choicesOn(startOf(state, layout), 't4'))).toHaveLength(3);
    expect(detailOf(startOf('presenceStackOut', 'landscape').zoom?.s ?? 1)).toBe('out');
    expect(detailOf(startOf('presenceStackSeat', 'landscape').zoom?.s ?? 0)).toBe('fit');
  });
});

describe('the drag label flips rather than be cut off (sc-150266)', () => {
  const area = { x: 0, y: 0, w: 1000, h: 600 };

  it('sits right of and below its point where it fits', () => {
    expect(tipPlace({ x: 400, y: 200 }, 280, 30, area)).toEqual({ x: 426, y: 230 });
  });

  it('flips left by the right edge, above by the bottom, both in the corner, at the same distance', () => {
    expect(tipPlace({ x: 900, y: 200 }, 280, 30, area)).toEqual({ x: 594, y: 230 });
    expect(tipPlace({ x: 400, y: 580 }, 280, 30, area)).toEqual({ x: 426, y: 520 });
    expect(tipPlace({ x: 900, y: 580 }, 280, 30, area)).toEqual({ x: 594, y: 520 });
  });

  it('flips back once its usual place is whole again', () => {
    expect(tipPlace({ x: 694, y: 200 }, 280, 30, area).x).toBe(720);
    expect(tipPlace({ x: 695, y: 200 }, 280, 30, area).x).toBe(389);
  });

  it('sits against the edge it would cross where neither side fits', () => {
    expect(tipPlace({ x: 300, y: 200 }, 900, 30, area).x).toBe(100);
    expect(tipPlace({ x: 300, y: 200 }, 1200, 30, area).x).toBe(0);
  });

  it('stays below a bar over the room', () => {
    expect(tipPlace({ x: 400, y: 50 }, 280, 30, { x: 0, y: 60, w: 1000, h: 540 }).y).toBe(80);
  });

  it('sits whole against the edge where its point is past it', () => {
    expect(tipPlace({ x: 1085, y: 200 }, 280, 30, area).x).toBe(720);
    expect(tipPlace({ x: 400, y: 640 }, 280, 30, area).y).toBe(570);
  });

  it('flips above at the top of the controls at the foot, not at the bottom wall', () => {
    const overFoot = { x: 0, y: 0, w: 1000, h: 528 };

    expect(tipPlace({ x: 400, y: 460 }, 280, 30, overFoot).y).toBe(490);
    expect(tipPlace({ x: 400, y: 470 }, 280, 30, overFoot).y).toBe(410);
    expect(tipPlace({ x: 400, y: 470 }, 280, 30, area).y).toBe(500);
  });

  it('is held to the room between its bar and the top of the measured controls at its foot', () => {
    expect(tipArea(1000, 600, null, null)).toEqual({ x: 0, y: 0, w: 1000, h: 600 });
    expect(tipArea(1000, 600, null, 528)).toEqual({ x: 0, y: 0, w: 1000, h: 528 });
    expect(tipArea(1000, 600, { bottom: 60 }, 528)).toEqual({ x: 0, y: 60, w: 1000, h: 468 });
    expect(tipArea(1000, 600, null, 700).h).toBe(600);
    expect(tipArea(1000, 600, { bottom: 60 }, 40).h).toBe(0);
    const room = readFileSync(join(__dirname, 'SeatingRoom.tsx'), 'utf8');
    expect(room).toContain('area={tipArea(width, height, bar, foot)}');
    const tablet = readFileSync(join(__dirname, 'SeatingTablet.tsx'), 'utf8');
    expect(tablet).toContain('const foot = tops.length === 0 ? null : Math.min(...tops);');
    expect(tablet).toContain('foot={foot}');
    expect(tablet).toContain(
      '<View style={style} onLayout={(e) => onFoot(part, e.nativeEvent.layout.y)}>',
    );
    for (const part of ['add', 'zoom', 'map', 'addMenu'])
      expect(tablet, part).toMatch(new RegExp(`<FootPart\\s+part="${part}"\\s+onFoot={onFoot}`));
    expect(
      tablet.match(/<Pop m={m} go={go} out(={false})? onFoot={onFoot} tablesTop={[^}]+} \/>/g),
    ).toHaveLength(2);
    expect(tablet.match(/<FootPart\b/g)).toHaveLength(4);
    expect(tablet).toMatch(/<RoomOutside[^>]*\sinside={inside}[^>]*\sonFoot={onFoot}\s+\/>/);
    expect(tablet).toMatch(/onBar={setBarBox}\s+onFoot={onFoot}/);
  });

  it('opens Add table’s menu above its own bar, however many rows the bar wraps to', () => {
    const tablet = readFileSync(join(__dirname, 'SeatingTablet.tsx'), 'utf8');

    expect(tablet).toMatch(
      /part="add"[^/]*{m\.pop\?\.kind === 'addMenu' && <AddMenu go={go} \/>}\s+<AddTools /,
    );
  });

  const TABLETS = [
    ['landscape', 880, 700],
    ['landscape', 1066, 900],
    ['portrait', 772, 560],
    ['portrait', 976, 560],
    ['portrait', 772, 380],
  ] as const;
  const FRENCH_FEET = 'Horizontal 70 pi 6 po · Vertical 29 pi 6 po';
  const FLIPS = [
    ['dragRight', 'left', 'below', FRENCH_FEET],
    ['dragBottom', 'right', 'above', FRENCH_FEET],
    ['dragCorner', 'left', 'above', FRENCH_FEET],
    ['resizeRight', 'left', 'below', 'Largeur 13 pi 1 po'],
  ] as const;
  const FOOT = tokens.spaceXl + 48 + 2 * tokens.spaceXxs;
  const tipSize = (words: string) => ({ w: words.length * 13 * 0.6 + 2 * tokens.spaceMd, h: 30 });

  it.each(FLIPS)(
    '%s shows the label %s and %s, whole, on every tablet in English and French',
    (state, across, down, french) => {
      for (const [layout, w, h] of TABLETS) {
        const m = run(startOf(state, layout), { type: 'laid', w, h, pad: PAD_UNDER_TOOLS });
        const v = m.shown!;
        const point = { x: v.ox + m.tip!.at.x * v.s, y: v.oy + m.tip!.at.y * v.s };
        for (const words of [m.tip!.words, french]) {
          const size = tipSize(words);
          const p = tipPlace(point, size.w, size.h, tipArea(w, h, null, h - FOOT));
          expect(p.x < point.x ? 'left' : 'right', `${state} ${w}×${h} ${words}`).toBe(across);
          expect(p.y < point.y ? 'above' : 'below', `${state} ${w}×${h} ${words}`).toBe(down);
          expect(p.x).toBeGreaterThanOrEqual(0);
          expect(p.x + size.w).toBeLessThanOrEqual(w);
          expect(p.y).toBeGreaterThanOrEqual(0);
          expect(p.y + size.h).toBeLessThanOrEqual(h - FOOT);
        }
      }
    },
  );

  it('keeps the wall it is by, and the table, in view', () => {
    for (const [layout, w, h] of TABLETS) {
      for (const [state] of FLIPS) {
        const m = run(startOf(state, layout), { type: 'laid', w, h, pad: PAD_UNDER_TOOLS });
        const v = m.shown!;
        const it = item(m, m.chosen!);
        const reach = bounds(it).y * v.s;
        const across = bounds(it).x * v.s;
        if (m.zoom?.from?.right != null)
          expect(v.ox + ROOM.w * v.s, `${state} ${w}×${h}`).toBeLessThanOrEqual(w);
        if (m.zoom?.from?.bottom != null)
          expect(v.oy + ROOM.l * v.s, `${state} ${w}×${h}`).toBeLessThanOrEqual(h);
        expect(v.oy + it.y * v.s - reach, `${state} ${w}×${h}`).toBeGreaterThanOrEqual(0);
        expect(v.oy + it.y * v.s + reach, `${state} ${w}×${h}`).toBeLessThanOrEqual(h);
        expect(v.ox + it.x * v.s - across, `${state} ${w}×${h}`).toBeGreaterThanOrEqual(0);
        expect(v.ox + it.x * v.s + across, `${state} ${w}×${h}`).toBeLessThanOrEqual(w);
      }
    }
  });
});

describe('a stack measured off the canvas by its edges (sc-152731)', () => {
  const canvas = { x: -0.3, y: 0.3, w: 400.1, h: 300.3 };
  const off = { x: 12.3, y: -40 };
  const clean = { x: 33.3, y: 100.1 };

  it('takes bottom left when it is wholly on the canvas at a fractional pan', () => {
    const one = [off, off, { x: 12.3, y: 100.1 }, clean, clean, clean];

    expect(clearStack([one], 30, 22, [], canvas)).toBe(2);
  });

  it('counts a pill whose edge lies on the canvas’s edge as on it', () => {
    const one = [off, off, { x: 12.3, y: 0.3 }, clean, clean, clean];

    expect(clearStack([one], 30, 22, [], canvas)).toBe(2);
  });

  it('still counts the part of a pill past the canvas’s edge', () => {
    const one = [
      { x: -10.3, y: 100.1 },
      { x: -4.3, y: 100.1 },
    ];

    expect(clearStack([one], 30, 22, [], canvas)).toBe(1);
  });
});

describe('a household coming without its named guest in Without a seat (sc-5223)', () => {
  const title = (m: Seating) => say.party(m.tray[0]!.lead, m.tray[0]!.plus);

  it.each(['phone', 'portrait', 'landscape'] as const)(
    'reads as its first named companion’s party, then as its unnamed place, on %s',
    (layout) => {
      expect(title(startOf('householdWithout', layout))).toBe('Ifeoma Okonkwo-Williams + 2');

      const left = startOf('householdPlaceLeft', layout);
      expect(title(left)).toBe('Guest of Chief Okonkwo-Williams');
      expect(
        left.items.flatMap((it) => it.chairs).filter((c) => c.who?.includes('Okonkwo')),
      ).toHaveLength(2);
    },
  );
});

describe('a seated lead’s unnamed companions in Without a seat (sc-177723)', () => {
  const title = (p: { lead: string; plus: number }) => say.party(p.lead, p.plus);
  const theirs = (m: Seating) => m.tray.filter((p) => p.lead === 'Guest of Amaka Eze');

  it.each(['phone', 'portrait', 'landscape'] as const)(
    'wait as one party of 2, counted as the rows list them, on %s',
    (layout) => {
      const m = startOf('companionsLeft', layout);
      expect(title(m.tray[0]!)).toBe('Guest of Amaka Eze + 1');
      expect(theirs(m)).toHaveLength(1);
      expect(trayCount(theirs(m))).toBe(2);
      expect(m.items.flatMap((it) => it.chairs).filter((c) => c.who === 'Amaka Eze')).toHaveLength(
        1,
      );
    },
  );

  it('move from the tray to the plan one person at a time', () => {
    const before = startOf('seat', 'landscape');
    const m = startOf('companionsLeft', 'landscape');
    expect(trayCount(m.tray)).toBe(trayCount(before.tray) - 1);
    expect(seatedCount(m.items)).toBe(seatedCount(before.items) + 1);
  });

  it('seat together as a party, and the row leaves the tray', () => {
    const m = startOf('companionsLeft', 'landscape');
    const id = m.tray[0]!.id;
    const room = m.items.find((it) => it.kind !== 'row' && it.kind !== 'single' && free(it) >= 2)!;
    const done = run(m, { type: 'pick', id }, { type: 'seatAt', id: room.id });
    expect(done.bar?.words).toBe(`Guest of Amaka Eze and 1 guest are at ${room.name}.`);
    expect(theirs(done)).toHaveLength(0);
    expect(trayCount(done.tray)).toBe(trayCount(m.tray) - 2);
  });

  it('a table short of room offers Seat just, which leaves one, read as Guest of Amaka Eze', () => {
    const m = startOf('companionsLeft', 'landscape');
    const room = m.items.find((it) => it.kind !== 'row' && it.kind !== 'single' && free(it) >= 1)!;
    const picked = run(m, { type: 'pick', id: m.tray[0]!.id });
    const just = run({ ...picked, pop: { kind: 'short', id: room.id } }, { type: 'seatJust' });
    expect(just.bar?.words).toBe(`Guest of Amaka Eze is at ${room.name}.`);
    expect(theirs(just).map(title)).toEqual(['Guest of Amaka Eze']);
    expect(trayCount(just.tray)).toBe(trayCount(m.tray) - 1);
  });

  it.each(['phone', 'portrait', 'landscape'] as const)(
    'reach Seat just by picking a table with exactly 1 free seat, on %s (#185312)',
    (layout) => {
      const m = startOf('companionsLeft', layout);
      const one = m.items.find((it) => it.kind !== 'row' && it.kind !== 'single' && free(it) === 1);
      expect(one).toBeDefined();
      const tapped = run(m, { type: 'pick', id: m.tray[0]!.id }, { type: 'seatAt', id: one!.id });
      expect(layout === 'phone' ? tapped.sheet : tapped.pop).toEqual({
        kind: 'short',
        id: one!.id,
      });
      expect(trayCount(run(tapped, { type: 'seatJust' }).tray)).toBe(trayCount(m.tray) - 1);
    },
  );

  it.each(['portrait', 'landscape'] as const)(
    'leave Table 4 with 1 free seat on the iPad %s, as the board’s line reads',
    (layout) => {
      const m = startOf('companionsLeft', layout);
      expect(free(m.items.find((it) => it.id === 't4')!)).toBe(1);
    },
  );

  it('carry the Assistant closed on companionsLeft’s top, and none on seat (#185312)', () => {
    expect(assistantFor('companionsLeft')).toMatchObject({ open: false, area: 'seating' });
    expect(assistantFor('seat')).toBeNull();
    expect(assistantFor(null)).toBeNull();
  });
});

describe('Add a section’s buttons at a large text size (sc-202773)', () => {
  const buttons = readFileSync(
    join(__dirname, '..', '..', 'components', 'seating', 'SeatingSectionActions.tsx'),
    'utf8',
  );

  it('lets Add section go under Cancel above the default text size, each label whole', () => {
    expect(buttons).toContain("pairWraps: { flexWrap: 'wrap' }");
    expect(buttons.match(/^ +grows$/gm)).toHaveLength(2);
  });

  it('gives each button the demo’s spaceXl sides, so French ends inside Name (sc-204195)', () => {
    expect(buttons.match(/^ +sides=\{tokens\.spaceXl\}$/gm)).toHaveLength(2);
  });

  it('keeps the two in one row at the default text size in every language', () => {
    expect(buttons).toContain("pair: { flexDirection: 'row', gap: tokens.spaceMd }");
    expect(buttons).toContain('style={[styles.pair, fontScale > 1 && styles.pairWraps]}');
  });
});

describe('the section colours at a large text size (sc-203932)', () => {
  const panel = readFileSync(join(__dirname, 'SeatingPanel.tsx'), 'utf8');
  const grid = panel.slice(
    panel.indexOf('function ColourGrid('),
    panel.indexOf('export function SectionButtons('),
  );
  const fit =
    /\{\.\.\.\(!alone && \{\s*numberOfLines: linesFor\(colours\[name\]\),\s*adjustsFontSizeToFit: true,\s*minimumFontScale: 0\.75,\s*\}\)\}/;

  it('gives each colour its own row above the default text size, with no line limit or fit', () => {
    expect(grid).toContain('const alone = fontScale > 1;');
    expect(grid).toContain('style={[styles.colour, alone && styles.colourAlone]}');
    expect(panel).toContain("colourAlone: { width: '100%' }");
    expect(grid.replace(fit, '')).not.toMatch(
      /numberOfLines|adjustsFontSizeToFit|minimumFontScale/,
    );
  });

  it('keeps two columns at the default text size, each name fitted as the app fits one', () => {
    expect(panel).toMatch(/colours: \{ flexDirection: 'row', flexWrap: 'wrap'/);
    expect(panel).toMatch(/colour: \{\s*width: '46%'/);
    expect(grid).toMatch(fit);
  });
});

describe('on its side with the keys up, Name stays put and Colour scrolls (sc-189648, #190126)', () => {
  const tablet = readFileSync(join(__dirname, 'SeatingTablet.tsx'), 'utf8');
  const panel = readFileSync(join(__dirname, 'SeatingPanel.tsx'), 'utf8');
  const seating = join(__dirname, '..', '..', 'components', 'seating');
  const sidePanel = readFileSync(join(seating, 'SeatingSidePanel.tsx'), 'utf8');

  it('keeps Name under the same side scroll whether or not the dock is visible', () => {
    expect(tablet).toMatch(/<SeatingSidePanel[\s\S]*?\{panelBody\}\s*<\/SeatingSidePanel>/);
    expect(tablet).toContain(
      "const panelBody = <PanelBody m={m} go={go} upright={layout !== 'landscape'} docked={docked} />;",
    );
    expect(sidePanel).toMatch(
      /<ScrollView\s+ref=\{sideScroll\}\s+style=\{docked \? styles\.pinned : styles\.grow\}[\s\S]*?>\s*\{children\}\s*<\/ScrollView>/,
    );
  });

  it('puts Colour and the buttons in the docked layout only while the keys cover the panel', () => {
    expect(panel).toContain('{!docked && <SectionColour m={m} go={go} />}');
    expect(tablet).toMatch(
      /docks \? \(\s*<SeatingSidePanel\s+dock=\{\{\s*colourField: <SectionColour m=\{m\} go=\{go\} \/>/,
    );
    expect(sidePanel).toMatch(
      /\{docked && \(\s*<>\s*<ScrollView\s+style=\{styles\.colourScroll\}[^>]*>\s*\{dock\.colourField\}\s*<\/ScrollView>/,
    );
    expect(sidePanel).toContain('style={[styles.dock, { marginBottom: dock.keyboardCover }]}');
  });

  it('lets the pinned block give way and scroll before Colour or the dock do', () => {
    expect(sidePanel).toContain('pinned: { flexGrow: 0, flexShrink: 1 },');
    expect(sidePanel).toContain('colourScroll: { flex: 1, minHeight: tokens.sizeHit * 2 },');
    expect(sidePanel).toContain('scrollEnabled={!docked || nameOverflow > 1}');
  });
});
