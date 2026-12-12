import { type FloorRead, type ServiceTableRead, planOrder, roomSections } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import {
  PAGE_TOP,
  PANEL_CLOSE,
  TAB_BAR,
  PLAN_END,
  focusChain,
  intoPlan,
  pastPlanEnd,
  planStops,
  roomViews,
  topStops,
} from './planFocus.ts';

function table(
  name: string,
  section: string | null,
  kind: ServiceTableRead['kind'] = 'table',
): ServiceTableRead {
  return {
    key: name,
    kind,
    name,
    seats: [],
    section: section == null ? null : { id: section, name: `Section ${section}` },
    people: [],
    firedAt: null,
    guests: [],
  };
}

const READ: FloorRead = {
  event: 'Wedding',
  courses: [
    {
      course: { id: 'c', name: 'Mains' },
      items: [],
      trays: [],
      tables: [
        table('Table 12', null),
        table('Row A', 'A', 'row'),
        table('Table 10', 'A'),
        table('Table 7', 'B'),
        table('Table 2', 'A'),
        table('Table 6', 'B'),
        table('Table 1', 'A'),
        table('Table 8', 'B'),
      ],
    },
  ],
  yours: [],
  floorLead: 'Ifeoma Nduka',
  manage: true,
};

const ORDER = planOrder(roomSections(READ, 'en'));
const GO = ['go.1', 'go.2', 'go.3'];

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Place = string | readonly [stop: string, x: number, w: number];

/** A page drawn as rows top to bottom, each stop 120 wide and 150 apart unless placed; the page's order is the rows'. */
function drawn(...rows: readonly (readonly Place[])[]): { page: string[]; at: Map<string, Rect> } {
  const at = new Map<string, Rect>();
  rows.forEach((row, line) =>
    row.forEach((place, step) => {
      const [stop, x, w] = typeof place === 'string' ? [place, step * 150, 120] : place;
      at.set(stop, { x, y: line * 100, w, h: 60 });
    }),
  );

  return { page: [...at.keys()], at };
}

/** FocusOrderingHelper.cpp's isCandidate and isBetterCandidate, for Tab and Shift-Tab. */
function isCandidate(from: Rect, to: Rect, back: boolean): boolean {
  if (back)
    return (
      ((from.y + from.h > to.y + to.h || from.y >= to.y + to.h) && from.y > to.y) ||
      ((from.x + from.w > to.x + to.w || from.x >= to.x + to.w) && from.x > to.x)
    );

  return (
    ((from.y < to.y || from.y + from.h <= to.y) && from.y + from.h < to.y + to.h) ||
    ((from.x < to.x || from.x + from.w <= to.x) && from.x + from.w < to.x + to.w)
  );
}

function isBetter(from: Rect, now: Rect, to: Rect, back: boolean): boolean {
  if (!isCandidate(from, to, back)) return false;
  const sameRow = to.y < from.y + from.h && to.y + to.h > from.y;
  const by = sameRow
    ? to.x - now.x || to.x + to.w - (now.x + now.w)
    : to.y - now.y || to.y + to.h - (now.y + now.h);

  return (back ? -by : by) < 0;
}

/** A model of FocusFinder and React Native's ScrollView, not the platform: a device's Tab is QA's proof. A next named outside the page is traded for the view inside it that the ScrollView's search picks. */
function press(
  screen: { page: readonly string[]; at: ReadonlyMap<string, Rect>; outside: readonly string[] },
  next: ReadonlyMap<string, string>,
  from: string,
  back: boolean,
): string {
  const { page, at, outside } = screen;
  const before = [...next].find(([, to]) => to === from)?.[0];
  let answer: string;
  if (!back && next.has(from)) answer = next.get(from)!;
  else if (back && before != null) answer = before;
  else {
    const pointedAt = new Set(next.values());
    const chained = (stop: string) => next.has(stop) || pointedAt.has(stop);
    const sorted: string[] = [];
    for (const stop of [...page, ...outside]) {
      if (!chained(stop)) sorted.push(stop);
      else if (!pointedAt.has(stop)) {
        for (let on: string | undefined = stop; on != null; on = next.get(on)) sorted.push(on);
      }
    }
    const on = sorted.indexOf(from);
    answer = sorted[(on + (back ? sorted.length - 1 : 1)) % sorted.length]!;
  }
  if (!page.includes(from) || page.includes(answer)) return answer;
  const source = at.get(from)!;
  let found: string | undefined;
  for (const stop of page) {
    if (stop === from) continue;
    const rect = at.get(stop)!;
    if (
      found == null ? isCandidate(source, rect, back) : isBetter(source, at.get(found)!, rect, back)
    )
      found = stop;
  }

  return found ?? answer;
}

const HEARD = [...ORDER, ...GO, 'go.only'];

/** Tab or Shift-Tab pressed `presses` times; a landing on `PLAN_END` is handed on at once, as the room does, by the last stop heard leaving. */
function walk(
  screen: { page: readonly string[]; at: ReadonlyMap<string, Rect>; outside?: readonly string[] },
  stops: readonly string[],
  from: string,
  presses: number,
  back = false,
  top: readonly string[] = [],
): string[] {
  const outside = screen.outside ?? [TAB_BAR];
  const tags = new Map([...screen.page, ...outside].map((stop, at) => [stop, at + 1]));
  const byTag = new Map([...tags].map(([stop, tag]) => [tag, stop]));
  const next = new Map(
    [stops, top].flatMap((run) =>
      [...focusChain(run, tags)].map(([stop, tag]) => [stop, byTag.get(tag)!] as const),
    ),
  );
  const shown = stops.filter((stop) => tags.has(stop));
  const seen = [from];
  for (let at = 0; at < presses; at += 1) {
    const was = seen.at(-1)!;
    const landed = press({ ...screen, outside }, next, was, back);
    seen.push(landed === PLAN_END ? pastPlanEnd(shown, HEARD.includes(was) ? was : null)! : landed);
  }

  return seen;
}

const END_ROW: Place[] = [[PLAN_END, 0, 800]];

/** Upright: Back and the bar's buttons further right, the views, sections A and B side by side (lead, PR #6339). */
const UPRIGHT_TOP: Place[][] = [
  [
    ['header.back', 0, 60],
    ['bar.fire', 400, 100],
    ['bar.end', 520, 100],
    ['bar.thresholds', 640, 140],
  ],
  ['view.going', 'view.plan', 'view.list'],
  ['Table 1', 'Table 2', 'Table 6', 'Table 7'],
  ['Table 10', 'Row A', 'Table 8', 'Table 12'],
];

const UPRIGHT = drawn(...UPRIGHT_TOP, ['go.1'], ['go.2'], ['go.3'], END_ROW);

const UPRIGHT_ONE = drawn(...UPRIGHT_TOP, ['go.only'], END_ROW);

const UPRIGHT_NARROW_LAST = drawn(
  [
    ['header.back', 0, 60],
    ['bar.fire', 400, 100],
    ['bar.end', 520, 100],
  ],
  ['view.going', 'view.plan', 'view.list'],
  ['Table 1', 'Table 2', 'Table 6', 'Table 7'],
  ['Table 10', 'Row A', 'Table 8'],
  [['Table 12', 0, 60]],
  END_ROW,
);

/** On its side with three alerts beside the plan, and When to suggest the next course open: its steppers at the right edge (lead, PR #6339). */
const ON_ITS_SIDE = drawn(
  [
    ['header.back', 0, 60],
    ['bar.fire', 600, 100],
    ['bar.end', 720, 100],
    ['bar.thresholds', 840, 140],
  ],
  [
    ['step.down', 1100, 40],
    ['step.up', 1160, 40],
  ],
  ['view.going', 'view.plan', 'view.list'],
  ['Table 1', 'Table 2', 'Table 10', ['go.1', 900, 140]],
  ['Row A', 'Table 6', 'Table 7', ['go.2', 900, 140]],
  ['Table 8', 'Table 12', ['go.3', 900, 140]],
  END_ROW,
);

const ONE_ABOVE_WIDE_LAST = drawn(
  ['view.going', 'view.plan', 'view.list'],
  ['Table 1', 'Table 2', 'Table 10', 'Row A', ['go.only', 900, 140]],
  ['Table 6', 'Table 7', 'Table 8', ['Table 12', 450, 600]],
  END_ROW,
);

/** On its side with the panel docked beside the page: Alerts gives way to it, and the last table has tables to its right. */
const DOCKED = {
  ...drawn(
    ['view.going', 'view.plan', 'view.list'],
    ['Table 1', 'Table 2', 'Table 10', 'Row A'],
    ['Table 6', 'Table 12', 'Table 7', 'Table 8'],
    END_ROW,
  ),
  outside: [PANEL_CLOSE, 'panel.take', TAB_BAR],
};

const PLAN = planStops(roomViews(true), ORDER, GO, TAB_BAR);
const ONE = planStops(roomViews(true), ORDER, ['go.only'], TAB_BAR);
const NONE = planStops(roomViews(true), ORDER, [], TAB_BAR);
const DOCKED_PLAN = planStops(roomViews(true), ORDER, [], PANEL_CLOSE);
const TOP_STOPS = ['header.back', 'bar.fire', 'bar.end', 'bar.thresholds'];
const withoutEnd = (stops: readonly string[]) => stops.filter((stop) => stop !== PLAN_END);

/** The bar sorted as the tablet had it on Plan: Fire starter first, End service after the plan (qa8, #151847). */
const BAR_SPLIT = drawn(
  ['header.back', 'bar.fire'],
  ['view.going', 'view.plan', 'view.list'],
  ORDER,
  ['bar.end'],
  END_ROW,
);

/** When to suggest the next course after End service, and what it opens and a cue draws under it: each course's − and +, then Not now and Fire now (qa6, #154970; lead, PR #6283). */
const UNDER_THRESHOLDS = ['step.down', 'step.up', 'cue.later', 'cue.go'];
const THRESHOLDS_LAST = drawn(
  ['header.back', 'bar.fire', 'bar.end', 'bar.thresholds'],
  ['view.going', 'view.plan', 'view.list'],
  ORDER,
  END_ROW,
);
const STEPS_AND_CUE = drawn(
  ['header.back', 'bar.fire', 'bar.end', 'bar.thresholds'],
  UNDER_THRESHOLDS,
  ['view.going', 'view.plan', 'view.list'],
  ORDER,
  END_ROW,
);

const THRESHOLDS_BY_FIRE = drawn(
  ['header.back', 'bar.fire', 'bar.thresholds'],
  ['view.going', 'view.plan', 'view.list'],
  ORDER,
  ['bar.end'],
  END_ROW,
);

describe('Tab on Plan with a hardware keyboard (sc-146603)', () => {
  it('orders the plan as its tiles show it: tables by number, then rows, a section at a time, No section last', () => {
    expect(ORDER).toEqual([
      'Table 1',
      'Table 2',
      'Table 10',
      'Row A',
      'Table 6',
      'Table 7',
      'Table 8',
      'Table 12',
    ]);
  });

  it('ends the plan’s run on the stop at the page’s end, then the way out', () => {
    expect(PLAN.slice(-5)).toEqual([...GO, PLAN_END, TAB_BAR]);
  });

  it.each([
    ['upright', UPRIGHT],
    ['on its side, the steppers open', ON_ITS_SIDE],
  ])(
    'takes the views, every table in the plan’s order, Alerts, then leaves for the tab bar, %s',
    (_, screen) => {
      expect(walk(screen, PLAN, 'view.going', 15)).toEqual([
        'view.going',
        'view.plan',
        'view.list',
        ...ORDER,
        ...GO,
        TAB_BAR,
        'header.back',
      ]);
    },
  );

  it.each([
    ['upright', UPRIGHT],
    ['on its side, the steppers open', ON_ITS_SIDE],
  ])('takes them back in the reverse order with Shift-Tab, from the tab bar, %s', (_, screen) => {
    expect(walk(screen, PLAN, TAB_BAR, 14, true)).toEqual([
      TAB_BAR,
      ...[...GO].reverse(),
      ...[...ORDER].reverse(),
      'view.list',
      'view.plan',
      'view.going',
    ]);
  });

  it.each([
    ['upright, three alerts', UPRIGHT, PLAN, 'go.3'],
    ['upright, one alert', UPRIGHT_ONE, ONE, 'go.only'],
    [
      'upright, no alerts, the last table narrow at the left',
      UPRIGHT_NARROW_LAST,
      NONE,
      'Table 12',
    ],
    ['on its side, the steppers open', ON_ITS_SIDE, PLAN, 'go.3'],
  ])(
    'without the stop at the page’s end the ScrollView sends Tab from the last stop back up the page, and with it Tab reaches the tab bar, %s',
    (_, screen, stops, last) => {
      const [, strayed] = walk(screen, withoutEnd(stops), last, 1);

      expect(strayed).not.toBe(TAB_BAR);
      expect(screen.page).toContain(strayed);
      expect(walk(screen, stops, last, 1)).toEqual([last, TAB_BAR]);
    },
  );

  it('with one alert above a wide last table, Shift-Tab goes from its Go to table to that table, and from the tab bar to it', () => {
    expect(walk(ONE_ABOVE_WIDE_LAST, ONE, 'go.only', 1, true)).toEqual(['go.only', 'Table 12']);
    expect(walk(ONE_ABOVE_WIDE_LAST, ONE, TAB_BAR, 1, true)).toEqual([TAB_BAR, 'go.only']);
    expect(walk(ONE_ABOVE_WIDE_LAST, ONE, 'Table 12', 2)).toEqual(['Table 12', 'go.only', TAB_BAR]);
  });

  it('leaves the last table for the docked panel, and goes on through the panel and out', () => {
    expect(walk(DOCKED, DOCKED_PLAN, 'Table 8', 4)).toEqual([
      'Table 8',
      'Table 12',
      PANEL_CLOSE,
      'panel.take',
      TAB_BAR,
    ]);
    expect(walk(DOCKED, DOCKED_PLAN, PANEL_CLOSE, 1, true)).toEqual([PANEL_CLOSE, 'Table 12']);
  });

  it('names each stop above the plan by its place, Back first', () => {
    expect(topStops(3)).toEqual([PAGE_TOP, 'page.1', 'page.2']);
  });

  it('goes on from Back to Fire starter and End service, however Android sorted the bar against the plan', () => {
    expect(walk(BAR_SPLIT, PLAN, 'header.back', 2, false, TOP_STOPS)).toEqual([
      'header.back',
      'bar.fire',
      'bar.end',
    ]);
  });

  it('goes back from When to suggest the next course to End service, then Fire starter and Back', () => {
    expect(walk(THRESHOLDS_BY_FIRE, PLAN, 'bar.thresholds', 3, true, TOP_STOPS)).toEqual([
      'bar.thresholds',
      'bar.end',
      'bar.fire',
      'header.back',
    ]);
  });

  it('leads from the bar’s last button, When to suggest the next course, to the first view chip', () => {
    const top = intoPlan(TOP_STOPS, PLAN);

    expect(walk(THRESHOLDS_LAST, PLAN, 'header.back', 5, false, top)).toEqual([
      'header.back',
      'bar.fire',
      'bar.end',
      'bar.thresholds',
      'view.going',
      'view.plan',
    ]);
  });

  it('takes the steppers and the cue between When to suggest and the plan, forward and back', () => {
    const top = intoPlan([...TOP_STOPS, ...UNDER_THRESHOLDS], PLAN);

    expect(walk(STEPS_AND_CUE, PLAN, 'header.back', 8, false, top)).toEqual([
      'header.back',
      'bar.fire',
      'bar.end',
      'bar.thresholds',
      'step.down',
      'step.up',
      'cue.later',
      'cue.go',
      'view.going',
    ]);
    expect(walk(STEPS_AND_CUE, PLAN, 'view.going', 5, true, top)).toEqual([
      'view.going',
      'cue.go',
      'cue.later',
      'step.up',
      'step.down',
      'bar.thresholds',
    ]);
  });

  it('passes over the steppers and the cue when neither is drawn', () => {
    const top = intoPlan([...TOP_STOPS, ...UNDER_THRESHOLDS], PLAN);

    expect(walk(THRESHOLDS_LAST, PLAN, 'bar.thresholds', 1, false, top)).toEqual([
      'bar.thresholds',
      'view.going',
    ]);
    expect(walk(THRESHOLDS_LAST, PLAN, 'view.going', 1, true, top)).toEqual([
      'view.going',
      'bar.thresholds',
    ]);
  });

  it.each([
    ['upright', UPRIGHT],
    ['on its side', ON_ITS_SIDE],
  ])(
    'reaches the tab bar with Shift-Tab from Back, and Alerts’ last button from the tab bar, %s',
    (_, screen) => {
      const top = intoPlan([...TOP_STOPS, ...UNDER_THRESHOLDS], PLAN);

      expect(walk(screen, PLAN, 'header.back', 2, true, top)).toEqual([
        'header.back',
        TAB_BAR,
        'go.3',
      ]);
    },
  );

  it('runs the stops above the plan into it only when both are drawn', () => {
    expect(intoPlan(['a', 'b'], ['c', 'd'])).toEqual(['a', 'b', 'c']);
    expect(intoPlan([], ['c'])).toEqual([]);
  });

  it('passes over a stop not yet drawn, so the chain still runs end to end', () => {
    const chain = focusChain(
      ['a', 'b', 'c'],
      new Map([
        ['a', 1],
        ['c', 3],
      ]),
    );

    expect([...chain]).toEqual([['a', 3]]);
  });

  it('hands the stop at the page’s end on to the way out when focus came from the stop before it, and back to that stop otherwise', () => {
    const stops = ['a', 'b', PLAN_END, 'exit'];

    expect(pastPlanEnd(stops, 'b')).toBe('exit');
    expect(pastPlanEnd(stops, null)).toBe('b');
    expect(pastPlanEnd(stops, 'a')).toBe('b');
    expect(pastPlanEnd(['a', PLAN_END], 'a')).toBeNull();
    expect(pastPlanEnd([PLAN_END, 'exit'], null)).toBeNull();
  });
});
