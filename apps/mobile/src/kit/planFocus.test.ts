import { type FloorRead, type ServiceTableRead, planOrder, roomSections } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import {
  PAGE_TOP,
  PANEL_CLOSE,
  TAB_BAR,
  focusChain,
  intoPlan,
  lower,
  planStops,
  roomViews,
  strayed,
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

/** A model of FocusFinder and React Native's ScrollView, not the platform: a device's Tab is QA's proof. */
function press(
  page: readonly string[],
  outside: readonly string[],
  next: ReadonlyMap<string, string>,
  from: string,
  back: boolean,
): string {
  const screen = [...page, ...outside];
  const before = [...next].find(([, to]) => to === from)?.[0];
  let answer: string;
  if (!back && next.has(from)) answer = next.get(from)!;
  else if (back && before != null) answer = before;
  else {
    const pointedAt = new Set(next.values());
    const chained = (stop: string) => next.has(stop) || pointedAt.has(stop);
    const sorted: string[] = [];
    for (const stop of screen) {
      if (!chained(stop)) sorted.push(stop);
      else if (!pointedAt.has(stop)) {
        for (let at: string | undefined = stop; at != null; at = next.get(at)) sorted.push(at);
      }
    }
    const at = sorted.indexOf(from);
    answer = sorted[(at + (back ? sorted.length - 1 : 1)) % sorted.length]!;
  }
  if (!page.includes(from) || page.includes(answer)) return answer;
  const on = page.indexOf(from);

  return (back ? page.slice(0, on).at(-1) : page[on + 1]) ?? answer;
}

function walk(
  screen: { page: readonly string[]; outside?: readonly string[] },
  stops: readonly string[],
  from: string,
  presses: number,
  back = false,
  sendOn = true,
  top: readonly string[] = [],
  heard: readonly string[] = [...ORDER, ...GO],
): string[] {
  const outside = screen.outside ?? [];
  const tags = new Map([...screen.page, ...outside].map((stop, at) => [stop, at + 1]));
  const byTag = new Map([...tags].map(([stop, tag]) => [tag, stop]));
  const next = new Map(
    [stops, top].flatMap((run) =>
      [...focusChain(run, tags)].map(([stop, tag]) => [stop, byTag.get(tag)!] as const),
    ),
  );
  const seen = [from];
  for (let at = 0; at < presses; at += 1) {
    const was = seen.at(-1)!;
    const landed = press(screen.page, outside, next, was, back);
    const listens = heard.includes(was) && heard.includes(landed);
    const down = screen.page.indexOf(landed) > screen.page.indexOf(was);
    seen.push(sendOn && listens && strayed(stops, was, landed, down) ? stops.at(-1)! : landed);
  }

  return seen;
}

/** Sections A and B side by side, each wrapping onto rows, Alerts' buttons beside and below. */
const UPRIGHT = {
  page: [
    'header.back',
    'bar.fire',
    'view.going',
    'Table 1',
    'Table 6',
    'Table 2',
    'go.1',
    'go.2',
    'view.plan',
    'Table 7',
    'Table 10',
    'view.list',
    'Table 8',
    'Row A',
    'Table 12',
    'go.3',
  ],
  outside: [TAB_BAR],
};

/** The page scrolls under the header; Alerts' last button sits above the plan's last rows. */
const ON_ITS_SIDE = {
  page: [
    'header.back',
    'bar.fire',
    'Table 1',
    'Table 2',
    'Table 8',
    'view.plan',
    'Table 6',
    'view.list',
    'go.1',
    'Table 10',
    'view.going',
    'go.2',
    'go.3',
    'Row A',
    'Table 7',
    'Table 12',
  ],
  outside: [TAB_BAR],
};

/** On its side with one alert, its Go to table above the plan's last table and nothing between them on screen. */
const ONE_ALERT_ABOVE_LAST = {
  page: [
    ...ON_ITS_SIDE.page.filter((stop) => !GO.includes(stop) && stop !== 'Table 12'),
    'go.1',
    'Table 12',
  ],
  outside: [TAB_BAR],
};

/** On its side with one alert, its Go to table under the plan's last table. */
const ONE_ALERT_UNDER_LAST = {
  page: [...ON_ITS_SIDE.page.filter((stop) => !GO.includes(stop)), 'go.1'],
  outside: [TAB_BAR],
};

/** On its side with the panel docked beside the page: Alerts gives way to it, and the last table has tables to its right. */
const DOCKED = {
  page: [
    'header.back',
    'bar.fire',
    'view.going',
    'view.plan',
    'view.list',
    'Table 1',
    'Table 2',
    'Table 6',
    'Table 10',
    'Row A',
    'Table 12',
    'Table 7',
    'Table 8',
  ],
  outside: [PANEL_CLOSE, 'panel.take', TAB_BAR],
};

const PLAN = planStops(roomViews(true), ORDER, GO, TAB_BAR);
const DOCKED_PLAN = planStops(roomViews(true), ORDER, [], PANEL_CLOSE);
const TOP_STOPS = ['header.back', 'bar.fire', 'bar.end', 'bar.thresholds'];

/** As the tablet sorted it on Plan: Fire starter before the plan's chain, End service after it (qa8, #151847). */
const BAR_SPLIT = { page: [...UPRIGHT.page, 'bar.end'], outside: [TAB_BAR] };

/** As the tablet sorted it on Plan, When to suggest the next course after End service (qa6, #154970). */
const THRESHOLDS_LAST = {
  page: [...UPRIGHT.page.slice(0, 2), 'bar.end', 'bar.thresholds', ...UPRIGHT.page.slice(2)],
  outside: [TAB_BAR],
};

/** What When to suggest opens and a cue draws, after it on the page: each course's − and +, then Not now and Fire now. */
const UNDER_THRESHOLDS = ['step.down', 'step.up', 'cue.later', 'cue.go'];

/** As THRESHOLDS_LAST, with the steppers open and a cue up (lead, PR #6283). */
const STEPS_AND_CUE = {
  page: [
    ...THRESHOLDS_LAST.page.slice(0, 4),
    ...UNDER_THRESHOLDS,
    ...THRESHOLDS_LAST.page.slice(4),
  ],
};

/** As the tablet sorted it on Plan, When to suggest the next course beside Fire starter (qa8, #152286). */
const THRESHOLDS_BY_FIRE = {
  page: [...UPRIGHT.page.slice(0, 2), 'bar.thresholds', ...UPRIGHT.page.slice(2), 'bar.end'],
  outside: [TAB_BAR],
};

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

  it.each([
    ['upright', UPRIGHT],
    ['on its side', ON_ITS_SIDE],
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
    ['on its side', ON_ITS_SIDE],
  ])('takes them back in the reverse order with Shift-Tab, %s', (_, screen) => {
    expect(walk(screen, PLAN, 'Table 12', 10, true)).toEqual([
      ...[...ORDER].reverse(),
      'view.list',
      'view.plan',
      'view.going',
    ]);
  });

  it('leaves the last table for the docked panel, and goes on through the panel and out', () => {
    expect(walk(DOCKED, DOCKED_PLAN, 'Table 8', 4)).toEqual([
      'Table 8',
      'Table 12',
      PANEL_CLOSE,
      'panel.take',
      'tab.bar',
    ]);
  });

  it('names each stop above the plan by its place, Back first', () => {
    expect(topStops(3)).toEqual([PAGE_TOP, 'page.1', 'page.2']);
  });

  it('goes on from Back to Fire starter and End service, however Android sorted the bar against the plan', () => {
    expect(walk(BAR_SPLIT, PLAN, 'header.back', 2, false, true, TOP_STOPS)).toEqual([
      'header.back',
      'bar.fire',
      'bar.end',
    ]);
  });

  it('goes back from When to suggest the next course to End service, then Fire starter and Back', () => {
    expect(walk(THRESHOLDS_BY_FIRE, PLAN, 'bar.thresholds', 3, true, true, TOP_STOPS)).toEqual([
      'bar.thresholds',
      'bar.end',
      'bar.fire',
      'header.back',
    ]);
  });

  it('leads from the bar’s last button, When to suggest the next course, to the first view chip', () => {
    const top = intoPlan(TOP_STOPS, PLAN);

    expect(walk(THRESHOLDS_LAST, PLAN, 'header.back', 5, false, true, top)).toEqual([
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

    expect(walk(STEPS_AND_CUE, PLAN, 'header.back', 8, false, true, top)).toEqual([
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
    expect(walk(STEPS_AND_CUE, PLAN, 'view.going', 5, true, true, top)).toEqual([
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

    expect(walk(THRESHOLDS_LAST, PLAN, 'bar.thresholds', 1, false, true, top)).toEqual([
      'bar.thresholds',
      'view.going',
    ]);
    expect(walk(THRESHOLDS_LAST, PLAN, 'view.going', 1, true, true, top)).toEqual([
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
      const top = intoPlan(TOP_STOPS, PLAN);

      expect(walk(screen, PLAN, 'header.back', 2, true, true, top)).toEqual([
        'header.back',
        TAB_BAR,
        'go.3',
      ]);
    },
  );

  it('without Alerts’ buttons heard, Tab from the last Go to table on its side runs back into the plan, as the review found', () => {
    expect(walk(ON_ITS_SIDE, PLAN, 'go.3', 2, false, true, [], ORDER)).toEqual([
      'go.3',
      'Row A',
      'Table 6',
    ]);
  });

  it.each([
    ['above', ONE_ALERT_ABOVE_LAST],
    ['under', ONE_ALERT_UNDER_LAST],
  ])(
    'with one alert, its Go to table %s the last table, Tab goes from it to the tab bar and Shift-Tab back from the tab bar to it',
    (_, screen) => {
      const one = planStops(roomViews(true), ORDER, ['go.1'], TAB_BAR);

      expect(walk(screen, one, 'Table 12', 2, false, true, [], [...ORDER, 'go.1'])).toEqual([
        'Table 12',
        'go.1',
        TAB_BAR,
      ]);
      expect(walk(screen, one, TAB_BAR, 1, true, true, [], [...ORDER, 'go.1'])).toEqual([
        TAB_BAR,
        'go.1',
      ]);
    },
  );

  it('with one alert, Shift-Tab goes from its Go to table back to the last table when that table is above it, and on to the tab bar when it is lower down, where Tab’s stray lands', () => {
    const one = planStops(roomViews(true), ORDER, ['go.1'], TAB_BAR);
    const heard = [...ORDER, 'go.1'];

    expect(walk(ONE_ALERT_UNDER_LAST, one, 'go.1', 1, true, true, [], heard)).toEqual([
      'go.1',
      'Table 12',
    ]);
    expect(walk(ONE_ALERT_ABOVE_LAST, one, 'go.1', 1, true, true, [], heard)).toEqual([
      'go.1',
      TAB_BAR,
    ]);
  });

  it('runs the stops above the plan into it only when both are drawn', () => {
    expect(intoPlan(['a', 'b'], ['c', 'd'])).toEqual(['a', 'b', 'c']);
    expect(intoPlan([], ['c'])).toEqual([]);
  });

  it('without the plan run ending on a stop it names, leaves the page’s ScrollView back into the plan, as QA found', () => {
    const bare = planStops(roomViews(true), ORDER, [], PANEL_CLOSE).slice(0, -1);

    const inPlan = (stops: string[]) => stops.slice(1).some((stop) => ORDER.includes(stop));

    expect(inPlan(walk(ON_ITS_SIDE, bare, 'Table 12', 6, false, false))).toBe(true);
    expect(walk(DOCKED, bare, 'Table 12', 1, false, false)).toEqual(['Table 12', 'Table 7']);
  });

  it('goes on from a table to the next in the plan’s order, wherever focus came back to', () => {
    expect(walk(UPRIGHT, PLAN, 'Row A', 1)).toEqual(['Row A', 'Table 6']);
    expect(walk(ON_ITS_SIDE, PLAN, 'Table 10', 1)).toEqual(['Table 10', 'Row A']);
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

  it('counts a focus as strayed only when it comes from the stop before the exit and is neither that stop, one back nor the exit', () => {
    const stops = ['a', 'b', 'c', 'exit'];

    expect(strayed(stops, 'c', 'a')).toBe(true);
    expect(strayed(stops, 'c', 'b')).toBe(false);
    expect(strayed(stops, 'c', 'c')).toBe(false);
    expect(strayed(stops, 'c', 'exit')).toBe(false);
    expect(strayed(stops, 'b', 'a')).toBe(false);
    expect(strayed(stops, null, 'a')).toBe(false);
  });

  it('counts a focus on the stop one back as strayed only when it lies lower down, where the ScrollView sends Tab', () => {
    const stops = ['a', 'b', 'c', 'exit'];

    expect(strayed(stops, 'c', 'b', true)).toBe(true);
    expect(strayed(stops, 'c', 'b', false)).toBe(false);
    expect(strayed(stops, 'c', 'exit', true)).toBe(false);
  });

  it('takes a stop as lower down only when it starts and ends below the one focus left', () => {
    expect(lower({ top: 0, bottom: 40 }, { top: 60, bottom: 100 })).toBe(true);
    expect(lower({ top: 60, bottom: 100 }, { top: 0, bottom: 40 })).toBe(false);
    expect(lower({ top: 0, bottom: 40 }, { top: 0, bottom: 40 })).toBe(false);
  });
});
