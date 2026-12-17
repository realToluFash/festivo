import { type FloorRead, type ServiceTableRead, planOrder, roomSections } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import {
  PAGE_TOP,
  PANEL_BACK,
  PANEL_CLOSE,
  PANEL_END,
  TAB_BAR,
  PLAN_END,
  focusChain,
  intoPlan,
  keyRound,
  listOrder,
  lastPlanStop,
  panelStops,
  tabStops,
  pastPlanEnd,
  planEndOpen,
  planStops,
  requestStop,
  requestStops,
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

interface Screen {
  page: readonly string[];
  at: ReadonlyMap<string, Rect>;
  outside?: readonly string[];
  /** The docked panel: a ScrollView of its own beside the page's, its stops placed in `at` too. */
  panel?: readonly string[];
  /** The order Android sorted every stop in for a Tab no chain names, where it is not the page's, the panel's, then those outside. */
  sorted?: readonly string[];
}

/** A model of FocusFinder and React Native's ScrollView, not the platform: a device's Tab is QA's proof. A next named outside the ScrollView holding focus, the page's or the docked panel's, is traded for the view inside it that the ScrollView's search picks. A `closed` stop does not take focus, and a chain naming it goes on past it, as FocusFinder's user-specified search does. */
function press(
  screen: Screen & { outside: readonly string[] },
  next: ReadonlyMap<string, string>,
  from: string,
  back: boolean,
  closed: ReadonlySet<string> = new Set(),
): string {
  const { page, at, outside, panel = [], sorted: order = [...page, ...panel, ...outside] } = screen;
  const scrollOf = (stop: string) => [page, panel].find((view) => view.includes(stop));
  // Shift-Tab looks for the stop naming this one inside out, from the focused view's parents, so one in the same ScrollView is found first.
  const along = (stop: string) => {
    if (!back) return next.get(stop);
    const naming = [...next].filter(([, to]) => to === stop).map(([by]) => by);

    return (
      naming.find((by) => scrollOf(by) === scrollOf(stop) && scrollOf(by) != null) ?? naming[0]
    );
  };
  let named = along(from);
  while (named != null && closed.has(named)) named = along(named);
  let answer: string;
  if (named != null) answer = named;
  else {
    const open = order.filter((stop) => stop === from || !closed.has(stop));
    const ordinal = new Map(open.map((stop, at) => [stop, at]));
    // Fitted to qa6's docked walk on the device (#164156), not to AOSP: there UserSpecifiedFocusComparator keeps every link, backward ones too, and merges chains that meet under the head it set first. The device is the proof; this filter only reproduces it.
    const link = new Map(
      [...next].filter(
        ([stop, to]) => ordinal.has(stop) && (ordinal.get(to) ?? -1) > ordinal.get(stop)!,
      ),
    );
    const linked = new Set(link.values());
    const sorted: string[] = [];
    for (const stop of open) {
      if (linked.has(stop)) continue;
      for (let on: string | undefined = stop; on != null; on = link.get(on)) sorted.push(on);
    }
    const on = sorted.indexOf(from);
    answer = sorted[(on + (back ? sorted.length - 1 : 1)) % sorted.length]!;
  }
  const scroll = scrollOf(from);
  if (scroll == null || scroll.includes(answer)) return answer;
  const source = at.get(from)!;
  let found: string | undefined;
  for (const stop of scroll) {
    if (stop === from || closed.has(stop)) continue;
    const rect = at.get(stop)!;
    if (
      found == null ? isCandidate(source, rect, back) : isBetter(source, at.get(found)!, rect, back)
    )
      found = stop;
  }

  return found ?? answer;
}

/** List sorted by Table: a row of chairs and a block of seats first (sc-157423). */
const ROWS = ['Row A', 'Seats 1 to 6', 'Table 1', 'Table 2', 'Table 3', 'Table 10'];
const SORTS = ['sort.table', 'sort.section', 'sort.wait'];

const HEARD = [...ORDER, ...GO, 'go.only', ...ROWS, ...SORTS];

/** Tab or Shift-Tab pressed `presses` times; a landing on `PLAN_END` is handed on at once, as the room does, by the last stop heard leaving. */
function walk(
  screen: Screen,
  stops: readonly string[],
  from: string,
  presses: number,
  back = false,
  beside: readonly string[] = [],
): string[] {
  const outside = screen.outside ?? [TAB_BAR];
  const tags = new Map(
    [...screen.page, ...(screen.panel ?? []), ...outside].map((stop, at) => [stop, at + 1]),
  );
  const byTag = new Map([...tags].map(([stop, tag]) => [tag, stop]));
  const next = new Map(
    [stops, beside].flatMap((run) =>
      [...focusChain(run, tags)].map(([stop, tag]) => [stop, byTag.get(tag)!] as const),
    ),
  );
  const shown = stops.filter((stop) => tags.has(stop));
  const shownBeside = beside.filter((stop) => tags.has(stop));
  const seen = [from];
  for (let at = 0; at < presses; at += 1) {
    const was = seen.at(-1)!;
    const closed = closedFrom(shown, was);
    if (was !== PANEL_CLOSE) closed.add(PANEL_BACK);
    if (!planEndOpen(shownBeside, was, PANEL_END)) closed.add(PANEL_END);
    const landed = press({ ...screen, outside }, next, was, back, closed);
    seen.push(
      landed === PANEL_END
        ? pastPlanEnd(shownBeside, was, PANEL_END)!
        : handedOn(shown, was, landed),
    );
  }

  return seen;
}

function closedFrom(shown: readonly string[], focused: string): Set<string> {
  return planEndOpen(shown, focused) ? new Set() : new Set([PLAN_END]);
}

function handedOn(shown: readonly string[], was: string, landed: string): string {
  if (landed === PANEL_BACK) return lastPlanStop(shown)!;

  return landed === PLAN_END ? pastPlanEnd(shown, HEARD.includes(was) ? was : null)! : landed;
}

function arrow(
  screen: { page: readonly string[]; at: ReadonlyMap<string, Rect> },
  stops: readonly string[],
  from: string,
  down: boolean,
  closed?: ReadonlySet<string>,
): string {
  const { page, at } = screen;
  const foot = Math.max(...page.map((stop) => at.get(stop)!.y + at.get(stop)!.h));
  const tabs: Rect = { x: 0, y: foot + 40, w: 200, h: 60 };
  const shown = stops.filter((stop) => page.includes(stop));
  const shut = closed ?? closedFrom(shown, from);
  const source = from === TAB_BAR ? tabs : at.get(from)!;
  const ranked = page
    .filter((stop) => stop !== from && !shut.has(stop))
    .map((stop) => ({ stop, rect: at.get(stop)! }))
    .filter(({ rect }) =>
      down
        ? (source.y < rect.y || source.y + source.h <= rect.y) &&
          source.y + source.h < rect.y + rect.h
        : (source.y + source.h > rect.y + rect.h || source.y >= rect.y + rect.h) &&
          source.y > rect.y,
    )
    .map(({ stop, rect }) => {
      const inBeam = rect.x < source.x + source.w && rect.x + rect.w > source.x;
      const major = Math.max(
        0,
        down ? rect.y - (source.y + source.h) : source.y - (rect.y + rect.h),
      );
      const minor = rect.x + rect.w / 2 - (source.x + source.w / 2);

      return { stop, rank: [inBeam ? 0 : 1, 13 * major * major + minor * minor] as const };
    })
    .sort((one, two) => one.rank[0] - two.rank[0] || one.rank[1] - two.rank[1]);
  const landed = ranked[0]?.stop ?? (from === TAB_BAR ? from : TAB_BAR);

  return handedOn(shown, from, landed);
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

const UPRIGHT_NONE = drawn(...UPRIGHT_TOP, END_ROW);

const ONE_ABOVE_WIDE_LAST = drawn(
  ['view.going', 'view.plan', 'view.list'],
  ['Table 1', 'Table 2', 'Table 10', 'Row A', ['go.only', 900, 140]],
  ['Table 6', 'Table 7', 'Table 8', ['Table 12', 450, 600]],
  END_ROW,
);

/** On its side with the panel docked beside the page: Alerts gives way to it, and the last table has tables to its right. */
const DOCKED_PAGE = drawn(
  ['view.going', 'view.plan', 'view.list'],
  ['Table 1', 'Table 2', 'Table 10', 'Row A'],
  ['Table 6', 'Table 12', 'Table 7', 'Table 8'],
  END_ROW,
);

type Button = readonly [stop: string, x: number, y: number, w: number];

/** The docked panel right of the page, estimated from its styles: the heading, and Close at the panel's right edge, then a card's buttons inset two paddings from it and lower down, then `PANEL_END` across its foot. `sorted` is the order Android drew its stops in. */
function docked(buttons: readonly Button[], sorted?: readonly string[]): Screen {
  const panel = new Map<string, Rect>([
    ['panel.heading', { x: 1016, y: 0, w: 280, h: 60 }],
    [PANEL_BACK, { x: 1323, y: 0, w: 1, h: 1 }],
    [PANEL_CLOSE, { x: 1340, y: 0, w: 60, h: 60 }],
    ...buttons.map(([stop, x, y, w]) => [stop, { x, y, w, h: 48 }] as const),
    [PANEL_END, { x: 1000, y: 400, w: 400, h: 1 }],
  ]);

  return {
    page: DOCKED_PAGE.page,
    at: new Map([...DOCKED_PAGE.at, ...panel]),
    panel: sorted ?? [...panel.keys()],
    outside: [TAB_BAR],
  };
}

const DOCKED = docked([['panel.take', 1040, 200, 110]]);
const DOCKED_BACK = panelStops(['panel.take'], 1);

const r1 = (part: Parameters<typeof requestStop>[1]) => requestStop('r1', part);

/** A card's buttons in the panel: three, two once taken, Decline alone, and the reason, Keep and Send while declining (lead, PR #6810). */
const CARDS: readonly (readonly [string, readonly Button[]])[] = [
  [
    'Take, Done and Decline',
    [
      [r1('take'), 1040, 200, 110],
      [r1('done'), 1160, 200, 110],
      [r1('decline'), 1280, 200, 90],
    ],
  ],
  [
    'Done and Decline, once taken',
    [
      [r1('done'), 1040, 200, 110],
      [r1('decline'), 1160, 200, 110],
    ],
  ],
  ['Decline alone', [[r1('decline'), 1040, 200, 110]]],
  [
    'the reason, Keep and Send, declining',
    [
      [r1('reason'), 1040, 200, 330],
      [r1('keep'), 1040, 280, 110],
      [r1('declineSend'), 1160, 280, 110],
    ],
  ],
];

const BAR = tabStops(4);

/** The docked screen with Back above the page and the tab bar under it, `tabs` of Next, Floor, Service and Team shown. For a Tab no chain names, Android sorted Floor and Service before the panel's heading and Team after it (qa7, #169074). */
function withBar(buttons: readonly Button[], tabs: number): Screen {
  const { at, panel = [] } = docked(buttons);
  const shown = tabStops(tabs);
  const bar = shown.map((stop, step) => [stop, { x: step * 350, y: 500, w: 330, h: 60 }] as const);
  const page = [PAGE_TOP, ...DOCKED_PAGE.page];

  return {
    page,
    at: new Map([[PAGE_TOP, { x: 0, y: -100, w: 60, h: 60 }], ...at, ...bar]),
    panel,
    outside: shown,
    sorted: [...page, ...shown.slice(1, 3), ...panel, ...shown.slice(0, 1), ...shown.slice(3)],
  };
}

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
    expect(walk(DOCKED, DOCKED_PLAN, 'Table 8', 4, false, DOCKED_BACK)).toEqual([
      'Table 8',
      'Table 12',
      PANEL_CLOSE,
      'panel.take',
      TAB_BAR,
    ]);
    expect(walk(DOCKED, DOCKED_PLAN, PANEL_CLOSE, 1, true, DOCKED_BACK)).toEqual([
      PANEL_CLOSE,
      'Table 12',
    ]);
  });

  it.each(CARDS)(
    'goes from Close through the docked panel’s buttons and out to the tab bar, and back with Shift-Tab, %s (qa7, #169074; lead, PR #6810)',
    (_, buttons) => {
      const screen = docked(buttons);
      const named = buttons.map(([stop]) => stop);
      const run = panelStops(named, 1);

      expect(walk(screen, DOCKED_PLAN, PANEL_CLOSE, named.length + 1, false, run)).toEqual([
        PANEL_CLOSE,
        ...named,
        TAB_BAR,
      ]);
      expect(walk(screen, DOCKED_PLAN, TAB_BAR, named.length + 2, true, run)).toEqual([
        TAB_BAR,
        ...[...named].reverse(),
        PANEL_CLOSE,
        'Table 12',
      ]);
    },
  );

  it.each(CARDS)(
    'without the stop at the panel’s end its ScrollView trades Tab from the last button for Close, and with it Tab reaches the tab bar, %s (lead, PR #6810)',
    (_, buttons) => {
      const screen = docked(buttons);
      const named = buttons.map(([stop]) => stop);
      const last = named.at(-1)!;
      const run = panelStops(named, 1);

      expect(
        walk(
          screen,
          DOCKED_PLAN,
          last,
          1,
          false,
          run.filter((stop) => stop !== PANEL_END),
        ),
      ).toEqual([last, PANEL_CLOSE]);
      expect(walk(screen, DOCKED_PLAN, last, 1, false, run)).toEqual([last, TAB_BAR]);
    },
  );

  it('goes from Close out to the tab bar, and back, when no request has a button', () => {
    expect(walk(docked([]), DOCKED_PLAN, PANEL_CLOSE, 1, false, panelStops([], 1))).toEqual([
      PANEL_CLOSE,
      TAB_BAR,
    ]);
    expect(walk(docked([]), DOCKED_PLAN, TAB_BAR, 2, true, panelStops([], 1))).toEqual([
      TAB_BAR,
      PANEL_CLOSE,
      'Table 12',
    ]);
  });

  it('goes from Close through the panel’s buttons in their order, however Android sorted them round Close (qa7, #169074)', () => {
    const [, buttons] = CARDS[0]!;
    const named = buttons.map(([stop]) => stop);
    const sortedRound = docked(buttons, [
      'panel.heading',
      r1('done'),
      PANEL_BACK,
      PANEL_CLOSE,
      r1('decline'),
      r1('take'),
      PANEL_END,
    ]);

    expect(walk(sortedRound, DOCKED_PLAN, PANEL_CLOSE, 4, false, panelStops(named, 1))).toEqual([
      PANEL_CLOSE,
      ...named,
      TAB_BAR,
    ]);
    expect(walk(sortedRound, DOCKED_PLAN, PANEL_CLOSE, 1, true, panelStops(named, 1))).toEqual([
      PANEL_CLOSE,
      'Table 12',
    ]);
  });

  it.each(CARDS)(
    'goes from the last table through Close, the panel’s buttons and each tab to Back, and back with Shift-Tab, %s (Decided, 14 Dec)',
    (_, buttons) => {
      const screen = withBar(buttons, 4);
      const named = buttons.map(([stop]) => stop);
      const round = ['Table 12', PANEL_CLOSE, ...named, ...BAR, PAGE_TOP];
      const run = panelStops(named, 4);

      expect(walk(screen, DOCKED_PLAN, 'Table 12', round.length - 1, false, run)).toEqual(round);
      expect(walk(screen, DOCKED_PLAN, PAGE_TOP, round.length - 1, true, run)).toEqual(
        [...round].reverse(),
      );
    },
  );

  it('goes from the last tab shown to Back for a person without Team', () => {
    const run = panelStops([r1('take')], 3);

    expect(
      walk(withBar([[r1('take'), 1040, 200, 110]], 3), DOCKED_PLAN, 'tab.1', 2, false, run),
    ).toEqual(['tab.1', 'tab.2', PAGE_TOP]);
  });

  it('without a name on each tab, Tab from Service goes back into the panel, as qa7 saw (#169074)', () => {
    const screen = withBar([[r1('take'), 1040, 200, 110]], 4);
    const firstOnly = panelStops([r1('take')], 1);

    expect(walk(screen, DOCKED_PLAN, 'tab.2', 1, false, firstOnly)[1]).toBe('panel.heading');
    expect(walk(screen, DOCKED_PLAN, 'tab.2', 1, false, panelStops([r1('take')], 4))).toEqual([
      'tab.2',
      'tab.3',
    ]);
  });

  it.each([
    ['upright, no alerts', UPRIGHT_NONE, NONE, 'Table 10', 'Table 12'],
    ['on its side, Alerts beside', ON_ITS_SIDE, PLAN, 'Table 8', 'go.3'],
    ['on its side, the panel docked', DOCKED, DOCKED_PLAN, 'Table 6', 'Table 12'],
  ])(
    'leaves the arrow keys as the platform has them, passing the stop at the page’s end by, %s',
    (_, screen, stops, bottomLeft, last) => {
      expect(arrow(screen, stops, bottomLeft, true, new Set())).toBe(last);
      expect(arrow(screen, stops, TAB_BAR, false, new Set())).toBe(last);

      expect(arrow(screen, stops, bottomLeft, true)).toBe(TAB_BAR);
      expect(arrow(screen, stops, TAB_BAR, false)).toBe(bottomLeft);
      expect(arrow(screen, stops, last, false)).not.toBe(PLAN_END);
    },
  );

  it('opens the stop at the page’s end to focus only while the plan’s last stop holds it', () => {
    const stops = ['a', 'b', PLAN_END, 'exit'];

    expect(planEndOpen(stops, 'b')).toBe(true);
    expect(planEndOpen(stops, 'a')).toBe(false);
    expect(planEndOpen(stops, 'exit')).toBe(false);
    expect(planEndOpen(stops, null)).toBe(false);
    expect(planEndOpen([PLAN_END, 'exit'], null)).toBe(false);
  });

  it('opens the stop at the page’s end beside a last table that keeps focus while Alerts goes, docked or cleared', () => {
    const withAlert = planStops([], ['t11', 't12'], ['go.a1'], TAB_BAR);

    expect(planEndOpen(withAlert, 't12')).toBe(false);
    expect(planEndOpen(planStops([], ['t11', 't12'], [], PANEL_CLOSE), 't12')).toBe(true);
    expect(planEndOpen(planStops([], ['t11', 't12'], [], TAB_BAR), 't12')).toBe(true);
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

  it('names the plan’s last drawn stop, where Shift-Tab from the docked panel’s Close goes back to', () => {
    expect(lastPlanStop(['a', 'b', PLAN_END, PANEL_CLOSE])).toBe('b');
    expect(lastPlanStop([PLAN_END, PANEL_CLOSE])).toBeNull();
    expect(lastPlanStop(['a', 'b'])).toBeNull();
  });
});

const LIST = planStops(roomViews(true), listOrder(ROWS), GO, TAB_BAR);
const LIST_NONE = planStops(roomViews(true), listOrder(ROWS), [], TAB_BAR);
const LIST_HEADS: Place[] = [
  ['sort.table', 0, 100],
  ['sort.section', 120, 110],
  ['sort.wait', 560, 110],
];
const listRows = (width: number): Place[][] => ROWS.map((row) => [[row, 0, width]]);

/** Upright: the list across the page, Alerts under it (qa6, #157319). */
const LIST_UPRIGHT = drawn(
  ...UPRIGHT_TOP.slice(0, 2),
  LIST_HEADS,
  ...listRows(800),
  ['go.1'],
  ['go.2'],
  ['go.3'],
  END_ROW,
);

/** On its side: Alerts' Go to table beside the list's first rows, which Android took before them (qa6, #157319). */
const LIST_SIDE = drawn(
  [
    ['header.back', 0, 60],
    ['bar.fire', 600, 100],
    ['bar.end', 720, 100],
    ['bar.thresholds', 840, 140],
  ],
  ['view.going', 'view.plan', 'view.list'],
  [...LIST_HEADS, ['go.1', 900, 140]],
  [
    [ROWS[0]!, 0, 760],
    ['go.2', 900, 140],
  ],
  [
    [ROWS[1]!, 0, 760],
    ['go.3', 900, 140],
  ],
  ...listRows(760).slice(2),
  END_ROW,
);

const LIST_SIDE_NONE = drawn(
  ['header.back', 'bar.fire', 'bar.end', 'bar.thresholds'],
  ['view.going', 'view.plan', 'view.list'],
  LIST_HEADS,
  ...listRows(760),
  END_ROW,
);

describe('Tab on List with a hardware keyboard (sc-157423)', () => {
  it('runs the headings that sort, then the rows in the sort shown, in Plan’s place', () => {
    expect(listOrder(['Table 2', 'Row A'])).toEqual([...SORTS, 'Table 2', 'Row A']);
    expect(LIST).toEqual([
      'view.going',
      'view.plan',
      'view.list',
      ...SORTS,
      ...ROWS,
      ...GO,
      PLAN_END,
      TAB_BAR,
    ]);
  });

  it.each([
    ['upright, Alerts showing', LIST_UPRIGHT, LIST, GO],
    ['on its side, Alerts showing', LIST_SIDE, LIST, GO],
    ['on its side, no alerts', LIST_SIDE_NONE, LIST_NONE, []],
  ])(
    'goes once round from Back to Back: the bar, the views, the headings, every row, Alerts, the tab bar, %s',
    (_, screen, stops, alerts) => {
      const round = [
        'header.back',
        'bar.fire',
        'bar.end',
        'bar.thresholds',
        'view.going',
        'view.plan',
        'view.list',
        ...SORTS,
        ...ROWS,
        ...alerts,
        TAB_BAR,
        'header.back',
      ];
      const top = intoPlan(TOP_STOPS, stops);

      expect(walk(screen, stops, 'header.back', round.length - 1, false, top)).toEqual(round);
      expect(walk(screen, stops, 'header.back', round.length - 1, true, top)).toEqual(
        [...round].reverse(),
      );
    },
  );

  it('without the chain, Android takes Go to table before the list’s first rows on its side, as qa6 saw', () => {
    const top = intoPlan(TOP_STOPS, LIST);
    const unchained = walk(LIST_SIDE, [], 'sort.wait', 2, false, top);

    expect(unchained).toEqual(['sort.wait', 'go.1', 'Row A']);
  });

  it('goes from the last row to Alerts, and from Alerts’ last button out to the tab bar', () => {
    expect(walk(LIST_SIDE, LIST, 'Table 10', 4)).toEqual(['Table 10', ...GO, TAB_BAR]);
    expect(walk(LIST_SIDE_NONE, LIST_NONE, 'Table 10', 1)).toEqual(['Table 10', TAB_BAR]);
    expect(walk(LIST_UPRIGHT, LIST, TAB_BAR, 1, true)).toEqual([TAB_BAR, 'go.3']);
  });

  it('follows a new sort: the first heading leads to whichever row the sort puts first', () => {
    const waited = ['Table 3', 'Row A', 'Table 1', 'Seats 1 to 6', 'Table 10', 'Table 2'];
    const stops = planStops(roomViews(true), listOrder(waited), GO, TAB_BAR);

    expect(walk(LIST_SIDE, stops, 'sort.wait', 3)).toEqual(['sort.wait', ...waited.slice(0, 3)]);
  });
});

describe('Tab through the docked panel’s requests (sc-146603)', () => {
  it('takes each open request’s buttons in the order its card draws them', () => {
    expect(
      requestStops(
        [
          { id: 'r1', actions: ['decline', 'take', 'done'] },
          { id: 'r2', actions: [] },
          { id: 'r3', actions: ['done', 'decline'] },
        ],
        null,
      ),
    ).toEqual([
      'request.r1.decline',
      'request.r1.take',
      'request.r1.done',
      'request.r3.done',
      'request.r3.decline',
    ]);
  });

  it('takes the reason, Keep and Send in place of the buttons of the request being declined', () => {
    expect(
      requestStops(
        [
          { id: 'r1', actions: ['decline', 'take'] },
          { id: 'r2', actions: ['take'] },
        ],
        'r1',
      ),
    ).toEqual([
      'request.r1.reason',
      'request.r1.keep',
      'request.r1.declineSend',
      'request.r2.take',
    ]);
  });

  it('runs from the stop before Close, through Close and the buttons, out through each tab shown to Back', () => {
    expect(panelStops(['request.r1.take'], 3)).toEqual([
      PANEL_BACK,
      PANEL_CLOSE,
      'request.r1.take',
      PANEL_END,
      TAB_BAR,
      'tab.1',
      'tab.2',
      PAGE_TOP,
    ]);
    expect(panelStops([], 1)).toEqual([PANEL_BACK, PANEL_CLOSE, PANEL_END, TAB_BAR, PAGE_TOP]);
    expect(tabStops(0)).toEqual([]);
  });
});

/** SoirelyKeyOrder's step: the next or previous drawn stop in the round, round again past either end. */
function keyStep(
  round: readonly string[],
  from: string,
  back: boolean,
  shown: (stop: string) => boolean = () => true,
): string | null {
  const at = round.indexOf(from);
  if (at < 0) return null;
  for (let step = 1; step < round.length; step++) {
    const to = round[(at + (back ? round.length - step : step)) % round.length]!;
    if (shown(to)) return to;
  }

  return null;
}

function keyWalk(round: readonly string[], from: string, presses: number, back = false): string[] {
  const went = [from];
  for (let press = 0; press < presses; press++) went.push(keyStep(round, went.at(-1)!, back)!);

  return went;
}

const TABS = tabStops(3);

describe('Tab on the iPad, walked by the app (sc-164484)', () => {
  it('takes the tables in the plan’s order, not where they sit: Table 2 before Table 10, the row after its section’s tables, No section last', () => {
    const round = keyRound(TOP_STOPS, PLAN, null, TABS);

    expect(keyWalk(round, 'view.list', ORDER.length)).toEqual(['view.list', ...ORDER]);
    expect(keyStep(round, 'Table 12', false)).toBe('go.1');
  });

  it('goes once round from Back to Back on Plan, and back the same way with Shift-Tab', () => {
    const round = [
      ...TOP_STOPS,
      'view.going',
      'view.plan',
      'view.list',
      ...ORDER,
      ...GO,
      ...TABS,
      'header.back',
    ];
    const keys = keyRound(TOP_STOPS, PLAN, null, TABS);

    expect(keyWalk(keys, 'header.back', round.length - 1)).toEqual(round);
    expect(keyWalk(keys, 'header.back', round.length - 1, true)).toEqual([...round].reverse());
  });

  it('puts no other stop between the first table and the last with Shift-Tab', () => {
    const round = keyRound(TOP_STOPS, PLAN, null, TABS);

    expect(keyWalk(round, 'Table 12', ORDER.length - 1, true)).toEqual([...ORDER].reverse());
  });

  it('leaves the stops only Android draws out of the round', () => {
    const round = keyRound(TOP_STOPS, PLAN, [], TABS);

    expect(round).not.toContain(PLAN_END);
    expect(round).not.toContain(PANEL_BACK);
    expect(round).not.toContain(PANEL_END);
  });

  it.each([
    ['Alerts showing', LIST, GO],
    ['no alerts', LIST_NONE, []],
  ])(
    'goes once round on List from Back to Back: the bar, the views, the headings, every row, Alerts, the tab bar, %s',
    (_, stops, alerts) => {
      const round = [
        ...TOP_STOPS,
        'view.going',
        'view.plan',
        'view.list',
        ...SORTS,
        ...ROWS,
        ...alerts,
        ...TABS,
        'header.back',
      ];
      const keys = keyRound(TOP_STOPS, stops, null, TABS);

      expect(keyWalk(keys, 'header.back', round.length - 1)).toEqual(round);
      expect(keyWalk(keys, 'header.back', round.length - 1, true)).toEqual([...round].reverse());
    },
  );

  it('takes a row of chairs and a block of seats first on List when the sort puts them first', () => {
    const round = keyRound(TOP_STOPS, LIST, null, TABS);

    expect(keyWalk(round, 'sort.wait', 3)).toEqual([
      'sort.wait',
      'Row A',
      'Seats 1 to 6',
      'Table 1',
    ]);
  });

  it('follows a new sort: the last heading leads to whichever row the sort puts first', () => {
    const waited = ['Table 3', 'Row A', 'Table 1', 'Seats 1 to 6', 'Table 10', 'Table 2'];
    const stops = planStops(roomViews(true), listOrder(waited), GO, TAB_BAR);

    expect(keyStep(keyRound(TOP_STOPS, stops, null, TABS), 'sort.wait', false)).toBe('Table 3');
  });

  it('puts the docked panel in Alerts’ place: the last table to Close, through its buttons, out to the tab bar, and Shift-Tab from Close back to the last table', () => {
    const buttons = requestStops([{ id: 'r1', actions: ['take', 'done'] }], null);
    const round = keyRound(TOP_STOPS, DOCKED_PLAN, buttons, TABS);

    expect(keyWalk(round, 'Table 12', 2 + buttons.length)).toEqual([
      'Table 12',
      PANEL_CLOSE,
      ...buttons,
      TAB_BAR,
    ]);
    expect(keyStep(round, PANEL_CLOSE, true)).toBe('Table 12');
  });

  it('passes over a stop not drawn, so the round still closes', () => {
    const round = keyRound(TOP_STOPS, PLAN, null, TABS);
    const shown = (stop: string) => !GO.includes(stop);

    expect(keyStep(round, 'Table 12', false, shown)).toBe(TAB_BAR);
    expect(keyStep(round, TAB_BAR, true, shown)).toBe('Table 12');
  });

  it('sets no round on How it’s going or without a plan, so Tab is iPadOS’s there', () => {
    expect(keyRound(TOP_STOPS, [], null, TABS)).toEqual([]);
  });
});
