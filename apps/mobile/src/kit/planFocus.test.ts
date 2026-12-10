import { type FloorRead, type ServiceTableRead, planOrder, roomSections } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { focusChain, planStops, roomViews } from './planFocus.ts';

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

/** A model of Android's FocusFinder, not the platform itself: a stop's own next first, else screen order with a chain drawn where its head sits. A device's Tab is QA's proof. */
function press(
  screen: readonly string[],
  next: ReadonlyMap<string, string>,
  from: string,
  back: boolean,
): string {
  if (!back && next.has(from)) return next.get(from)!;
  const before = [...next].find(([, to]) => to === from)?.[0];
  if (back && before != null) return before;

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

  return sorted[(at + (back ? sorted.length - 1 : 1)) % sorted.length]!;
}

function walk(screen: readonly string[], from: string, presses: number, back = false): string[] {
  const stops = planStops(roomViews(true), ORDER);
  const tags = new Map(screen.map((stop, at) => [stop, at + 1]));
  const byTag = new Map([...tags].map(([stop, tag]) => [tag, stop]));
  const next = new Map(
    [...focusChain(stops, tags)].map(([stop, tag]) => [stop, byTag.get(tag)!] as const),
  );
  const seen = [from];
  for (let at = 0; at < presses; at += 1) seen.push(press(screen, next, seen.at(-1)!, back));

  return seen;
}

/** Sections A and B side by side, each wrapping onto rows, Alerts' buttons beside and below. */
const UPRIGHT = [
  'header.back',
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
];

const ON_ITS_SIDE = [
  'header.back',
  'Table 1',
  'Table 2',
  'Table 8',
  'view.plan',
  'Table 6',
  'view.list',
  'Table 10',
  'view.going',
  'Row A',
  'Table 7',
  'go.1',
  'Table 12',
  'go.2',
];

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
    'takes the views, then every table in the plan’s order, then leaves the plan, %s',
    (_, screen) => {
      const tabs = walk(screen, 'view.going', 12);

      expect(tabs.slice(0, 11)).toEqual(['view.going', 'view.plan', 'view.list', ...ORDER]);
      expect(tabs[11]).not.toMatch(/^(Table|Row|view\.)/u);
    },
  );

  it.each([
    ['upright', UPRIGHT],
    ['on its side', ON_ITS_SIDE],
  ])('takes them back in the reverse order with Shift-Tab, %s', (_, screen) => {
    expect(walk(screen, 'Table 12', 10, true)).toEqual([
      ...[...ORDER].reverse(),
      'view.list',
      'view.plan',
      'view.going',
    ]);
  });

  it('goes on from a table to the next in the plan’s order, wherever focus came back to', () => {
    expect(walk(UPRIGHT, 'Row A', 1)).toEqual(['Row A', 'Table 6']);
    expect(walk(ON_ITS_SIDE, 'Table 10', 1)).toEqual(['Table 10', 'Row A']);
  });

  it('chains only the stops it has a native tag for, so a stop not yet drawn breaks no link', () => {
    const chain = focusChain(
      ['a', 'b', 'c'],
      new Map([
        ['a', 1],
        ['c', 3],
      ]),
    );

    expect([...chain]).toEqual([['b', 3]]);
  });
});
