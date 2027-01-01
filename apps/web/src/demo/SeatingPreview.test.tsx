import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { clearanceAt, featureNames } from './placingClear.ts';
import type { Box, Feature } from './roomFeatures.ts';
import { drawnAt } from './SeatingRoom.tsx';
import { type Item, type Kind, type Point, landing, samplePlan, snapTo } from './seating.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };

async function seating(state: string) {
  cleanup();
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/events/evt-wed-4/seating?state=${state}`],
  });

  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Seating' }, WAIT);
}

function room(): HTMLElement {
  return screen.getByRole('group', { name: /^Floor plan, Main hall/u });
}

function preview(): string | null {
  return document.querySelector('.st-placing')?.innerHTML ?? null;
}

function shapes(html: string | null): string[] {
  const holder = document.createElement('div');

  holder.innerHTML = `<svg>${html ?? ''}</svg>`;
  return [...holder.querySelectorAll('circle, rect')].map((one) =>
    ['cx', 'cy', 'r', 'x', 'y', 'width', 'height'].map((name) => one.getAttribute(name)).join(' '),
  );
}

function hover([clientX, clientY]: Point): void {
  fireEvent.pointerMove(room(), { pointerId: 1, clientX, clientY });
}

function corner(inside: number): Point {
  const floor = document.querySelector('.st-floor')!;

  return [Number(floor.getAttribute('x')) + inside, Number(floor.getAttribute('y')) + inside];
}

function press([clientX, clientY]: Point): void {
  fireEvent.pointerDown(room(), { button: 0, pointerId: 1, clientX, clientY });
  fireEvent.pointerUp(window, { button: 0, pointerId: 1, clientX, clientY });
}

function pressOn(target: Element): void {
  const at = { button: 0, pointerId: 1, clientX: 300, clientY: 300 };

  fireEvent.pointerDown(target, at);
  fireEvent.pointerUp(window, at);
}

function tables(): number {
  return document.querySelectorAll('.st-item[role="button"]:not(.st-placing *)').length;
}

beforeAll(() => {
  if (!('PointerEvent' in window)) {
    class StandIn extends MouseEvent {
      pointerId: number;
      pointerType: string;

      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 1;
        this.pointerType = init.pointerType ?? 'mouse';
      }
    }
    Object.defineProperty(window, 'PointerEvent', { value: StandIn, configurable: true });
  }
});

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  resetSample();
});

afterEach(cleanup);

describe('the placing preview (sc-224200)', () => {
  it('hides off the floor and comes back at the new position', SLOW, async () => {
    await seating('placing');
    hover([300, 300]);
    const first = preview();

    expect(first).not.toBeNull();
    fireEvent.pointerOut(room(), { pointerId: 1, relatedTarget: document.body });
    expect(preview()).toBeNull();
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 20, clientY: 20 });
    expect(preview()).toBeNull();
    hover([360, 420]);
    expect(preview()).not.toBeNull();
    expect(preview()).not.toBe(first);
  });

  it.each(['placing', 'placingFree'])(
    'places where the preview showed in %s, then waits for the next movement',
    SLOW,
    async (state) => {
      await seating(state);
      for (const at of [[303, 297], [233, 331], corner(4)] as Point[]) {
        hover(at);
        const shown = shapes(preview());
        const before = new Set(shapes(room().innerHTML.replace(preview() ?? '', '')));

        expect(shown.length).toBeGreaterThan(0);
        press(at);
        expect(preview()).toBeNull();
        const after = shapes(room().innerHTML);

        expect(shown.filter((one) => !after.includes(one))).toEqual([]);
        expect(shown.some((one) => !before.has(one))).toBe(true);
      }
    },
  );

  it('shows no preview past the walls, where a click adds nothing', SLOW, async () => {
    await seating('placing');
    hover(corner(4));
    expect(preview()).not.toBeNull();
    hover(corner(-4));
    expect(preview()).toBeNull();
    const before = shapes(room().innerHTML);

    press(corner(-4));
    expect(shapes(room().innerHTML)).toEqual(before);
    hover(corner(4));
    expect(preview()).not.toBeNull();
  });

  it('clears on Stop placing and stays clear when placing starts again', SLOW, async () => {
    await seating('placing');
    hover([300, 300]);
    fireEvent.click(screen.getByRole('button', { name: 'Stop placing' }));
    expect(preview()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add row' }));
    expect(preview()).toBeNull();
    hover([300, 300]);
    expect(preview()).not.toBeNull();
    expect(
      within(room())
        .queryAllByRole('button')
        .some((one) => one.closest('.st-placing') != null),
    ).toBe(false);
  });

  it('places on a table just placed, whose handles wait until placing stops', SLOW, async () => {
    await seating('placing');
    hover([300, 300]);
    press([300, 300]);
    const count = tables();

    expect(document.querySelector('.st-handle-hit')).toBeNull();
    expect(document.querySelector('.st-chair-hit')).toBeNull();
    hover([300, 300]);
    expect(preview()).not.toBeNull();
    pressOn([...document.querySelectorAll('.st-item[aria-pressed="true"]')].at(-1)!);
    expect(tables()).toBe(count + 1);
    fireEvent.click(screen.getByRole('button', { name: 'Stop placing' }));
    expect(document.querySelector('.st-handle-hit')).not.toBeNull();
  });

  it('leaves no faded copy after Place at the centre with Place another off', SLOW, async () => {
    await seating('placing');
    const count = tables();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Place another' }));
    fireEvent.click(screen.getByRole('button', { name: 'Place at the centre' }));
    expect(tables()).toBe(count + 1);
    expect(document.querySelector('[data-item="placing"]')).toBeNull();
    expect(document.querySelector('.st-item.is-faint')).toBeNull();
  });

  it('places on a room feature without choosing or focusing it', SLOW, async () => {
    await seating('rfPlan');
    fireEvent.click(screen.getByRole('button', { name: 'Add row' }));
    const feature = document.querySelector('.rf-feature')!;
    const count = tables();

    pressOn(feature);
    expect(tables()).toBe(count + 1);
    expect(feature.getAttribute('aria-pressed')).toBe('false');
    expect(fireEvent.mouseDown(feature)).toBe(false);
  });
});

describe('landing', () => {
  const plan = samplePlan();
  const floor = { items: plan.items, room: plan.room! };
  const empty = { items: [], room: plan.room! };
  const kinds: Kind[] = ['round', 'rect', 'head', 'cocktail', 'row', 'single'];

  it.each(kinds)('follows the pointer to the centimetre with the grid off for a %s', (kind) => {
    const { x, y } = landing(kind, empty, [1203.4, 897.2], 'metric', false);

    expect([x, y]).toEqual([1203, 897]);
  });

  it.each(['metric', 'us'] as const)('stays on the %s grid, beside a table too', (units) => {
    for (const at of [
      [1203, 897],
      [plan.items[0]!.x + 7, plan.items[0]!.y + 7],
    ] as Point[]) {
      const { x, y } = landing('round', floor, at, units, true);

      expect(x).toBeCloseTo(snapTo(x, units));
      expect(y).toBeCloseTo(snapTo(y, units));
    }
  });

  it.each([0.2, 0.53, 0.75, 1.5])(
    'covers no name, badge or item, and keeps its own name clear, at %s px a cm',
    (s) => {
      const drawnOf = drawnAt(s);
      const beside = (item: Item): Point[] => [
        [item.x, item.y],
        [item.x + 130, item.y + 90],
      ];

      for (const kind of kinds)
        for (const snap of [true, false])
          for (const at of plan.items.flatMap(beside)) {
            const placed = landing(kind, floor, at, 'metric', snap, { drawnOf });
            const mine = drawnOf(placed);

            for (const other of plan.items.map(drawnOf))
              for (const a of [mine.chosen, ...mine.words])
                for (const b of [other.body, ...other.words])
                  expect(a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0).toBe(true);
          }
    },
  );

  const stage: Feature = {
    id: 'stage',
    kind: 'stage',
    name: '',
    shape: 'rect',
    w: 600,
    l: 300,
    x: 500,
    y: 250,
    rot: 0,
  };
  const overlaps = (a: Box, b: Box) => a.x1 > b.x0 && b.x1 > a.x0 && a.y1 > b.y0 && b.y1 > a.y0;

  it.each([true, false])(
    'lands a row on the Stage, whose name moves clear of it, snap %s',
    (snap) => {
      const s = 0.53;
      const on = { ...empty, features: [stage] };
      const row = landing('row', empty, [500, 250], 'metric', snap, clearanceAt(s, on, on.room));
      const [x, y] = featureNames([stage], [row], s, empty.room).get('stage')!;
      const name = { x0: x - 25 / s, y0: y - 11 / s, x1: x + 25 / s, y1: y + 11 / s };
      const { chosen, words } = drawnAt(s)(row);

      expect([row.x, row.y]).toEqual([500, 250]);
      expect([x, y]).not.toEqual([500, 250]);
      expect(Math.abs(y - 250)).toBeLessThan(150);
      for (const box of [chosen, ...words]) expect(overlaps(box, name)).toBe(false);
      expect(featureNames([stage], [], s, empty.room).get('stage')).toEqual([500, 250]);
    },
  );

  it('keeps off a feature too small to give its name another spot', () => {
    const bar: Feature = { ...stage, id: 'bar', kind: 'bar', w: 80, l: 50 };
    const on = { ...empty, features: [bar] };
    const row = landing('row', empty, [500, 250], 'metric', true, clearanceAt(0.53, on, on.room));

    expect([row.x, row.y]).not.toEqual([500, 250]);
  });

  it.each([true, false])('lands where no tool or edge of the canvas hides it, snap %s', (snap) => {
    const s = 0.75;
    const tool = { x0: 12, y0: 330, x1: 400, y1: 390 };
    const view = { ox: 0, oy: 0, w: 860, h: 400, tools: [tool] };
    const at: Point = [400, 470];
    const seen = landing('row', empty, at, 'metric', snap, clearanceAt(s, empty, empty.room, view));
    const { body, words } = drawnAt(s)(seen);

    expect(landing('row', empty, at, 'metric', snap, clearanceAt(s, empty, empty.room)).y).toBe(
      470,
    );
    for (const box of [body, ...words]) {
      const px = { x0: box.x0 * s, y0: box.y0 * s, x1: box.x1 * s, y1: box.y1 * s };

      expect(overlaps(px, tool)).toBe(false);
      expect(px.x0 >= 0 && px.y0 >= 0 && px.x1 <= 860 && px.y1 <= 400).toBe(true);
    }
  });

  it('stays under the pointer on clear floor below 50%, where words outgrow the gaps', () => {
    const room = { ...plan.room!, w: 1000, l: 800 };
    const near = {
      room,
      items: [landing('round', { items: [], room }, [300, 400], 'metric', false)],
    };
    const lands = (s: number, clearance = clearanceAt(s, near, room)) => {
      const { x, y } = landing('round', near, [700, 500], 'metric', false, clearance);

      return [x, y];
    };

    expect(lands(0.2)).toEqual([700, 500]);
    expect(lands(0.2, { drawnOf: drawnAt(0.2) })).not.toEqual([700, 500]);
  });

  it('still places when the view is too small to show the whole row', () => {
    const view = { ox: 0, oy: 0, w: 200, h: 200, tools: [] };
    const row = landing(
      'row',
      empty,
      [600, 470],
      'metric',
      false,
      clearanceAt(1.5, empty, empty.room, view),
    );

    expect([row.x, row.y]).toEqual([600, 470]);
  });
});
