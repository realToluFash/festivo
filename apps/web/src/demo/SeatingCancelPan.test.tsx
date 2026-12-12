import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const AT = '/demo/events/evt-wed-4/seating';

type Rect = [number, number, number, number];

const CHAIR = 't4:2';
const ZOOM_BAR: Rect = [423, 656, 706, 708];
const HALF_UNDER: Rect = [600, 640, 644, 684];
const GONE: Rect = [1341, -3625, 1385, -3581];
const IN_VIEW: Rect = [300, 300, 344, 344];

let boxes: { chair?: Rect; table?: Rect } = {};

function measure() {
  return vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: Element,
  ) {
    const [left, top, right, bottom] = this.classList.contains('st-canvas')
      ? [0, 0, 718, 719]
      : this.classList.contains('st-zoom')
        ? ZOOM_BAR
        : this.getAttribute('data-chair') === CHAIR
          ? (boxes.chair ?? [0, 0, 0, 0])
          : this.getAttribute('data-item') === 't4'
            ? (boxes.table ?? [0, 0, 0, 0])
            : [0, 0, 0, 0];

    return {
      left,
      top,
      right,
      bottom,
      x: left,
      y: top,
      width: right - left,
      height: bottom - top,
    } as DOMRect;
  });
}

function hideRing() {
  const matches = Element.prototype.matches;

  return vi.spyOn(Element.prototype, 'matches').mockImplementation(function (
    this: Element,
    selector: string,
  ) {
    return selector === ':focus-visible' ? false : matches.call(this, selector);
  });
}

async function seating(state: string) {
  cleanup();
  render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: [`${AT}?state=${state}`] })}
    />,
  );
  await screen.findByRole('heading', { level: 1, name: 'Seating' }, WAIT);
}

function panel(): HTMLElement {
  return screen.getByRole('complementary', { name: 'Panel' });
}

async function picking() {
  await seating('tableGuests');
  fireEvent.click(within(panel()).getByRole('button', { name: /^Seat 3 Funmi Adeyemi/u }));
}

function cancelPick() {
  const bar = screen.getByText(/^Now pick a table for /u).closest('.st-bar');

  fireEvent.click(within(bar as HTMLElement).getByRole('button', { name: 'Cancel' }));
}

function cancelChoice() {
  const pop = document.querySelector<HTMLElement>('.st-pop');

  expect(pop).not.toBeNull();
  fireEvent.click(within(pop!).getByRole('button', { name: 'Cancel' }));
}

function floor(): [number, number] {
  const box = document.querySelector('.st-floor[y]');

  return [Number(box?.getAttribute('x')), Number(box?.getAttribute('y'))];
}

async function landsOn(attribute: string, value: string) {
  await waitFor(() => expect(document.activeElement?.getAttribute(attribute)).toBe(value), WAIT);
}

async function still(before: [number, number]) {
  await new Promise((done) => window.setTimeout(done, 50));
  expect(floor()).toEqual(before);
}

let measured: ReturnType<typeof measure> | null = null;

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  resetSample();
  boxes = {};
});

afterEach(() => {
  measured?.mockRestore();
  measured = null;
  vi.restoreAllMocks();
});

describe('a focus the product moves pans the Floor plan as Tab does (sc-115743)', () => {
  it(
    'a keyboard Cancel on a chair half under the bottom bars slides it just clear',
    SLOW,
    async () => {
      await picking();
      boxes = { chair: HALF_UNDER };
      measured = measure();
      const [, y] = floor();

      cancelPick();
      await landsOn('data-chair', CHAIR);
      // 684 down to 719 - 84 of bars - 8 clear: 57 up, and nothing across.
      await waitFor(() => expect(y - floor()[1]).toBeCloseTo(57, 1), WAIT);
    },
  );

  it('a keyboard Cancel brings back a chair panned wholly out of view', SLOW, async () => {
    await picking();
    boxes = { chair: GONE };
    measured = measure();
    const [x, y] = floor();

    cancelPick();
    await landsOn('data-chair', CHAIR);
    // Across to 718 - 16 - 8 = 694; down to 84 + 8 = 92.
    await waitFor(() => expect(floor()[0] - x).toBeCloseTo(694 - 1385, 1), WAIT);
    expect(floor()[1] - y).toBeCloseTo(92 + 3625, 1);
  });

  it('a keyboard Cancel below 50% slides the table into view', SLOW, async () => {
    await picking();
    const zoomOut = screen.getByRole('button', { name: 'Zoom out' });

    while (zoomOut.getAttribute('aria-disabled') !== 'true') fireEvent.click(zoomOut);
    boxes = { table: [800, 300, 900, 400] };
    measured = measure();
    const [x] = floor();

    cancelPick();
    await landsOn('data-item', 't4');
    await waitFor(() => expect(floor()[0]).toBeLessThan(x), WAIT);
  });

  it('leaves the view where it is when the chair is already clear', SLOW, async () => {
    await picking();
    boxes = { chair: IN_VIEW };
    measured = measure();
    const before = floor();

    cancelPick();
    await landsOn('data-chair', CHAIR);
    await still(before);
  });

  it('the short-party Cancel goes back to the table and pans it clear', SLOW, async () => {
    await seating('short');
    boxes = { table: [600, 600, 700, 700] };
    measured = measure();
    const [, y] = floor();

    cancelChoice();
    await landsOn('data-item', 't4');
    await waitFor(() => expect(floor()[1]).toBeLessThan(y), WAIT);
  });

  it('the swap Cancel goes back to the chair and pans it clear', SLOW, async () => {
    await seating('swap');
    boxes = { chair: HALF_UNDER };
    measured = measure();
    const [, y] = floor();

    cancelChoice();
    await landsOn('data-chair', CHAIR);
    await waitFor(() => expect(y - floor()[1]).toBeCloseTo(57, 1), WAIT);
  });

  it('a pointer Cancel moves nothing until a key press shows the ring', SLOW, async () => {
    await picking();
    boxes = { chair: GONE };
    measured = measure();
    const ring = hideRing();
    const before = floor();

    cancelPick();
    await landsOn('data-chair', CHAIR);
    await still(before);

    ring.mockRestore();
    fireEvent.keyDown(document.activeElement!, { key: 'Shift' });
    await waitFor(() => expect(floor()[1] - before[1]).toBeCloseTo(92 + 3625, 1), WAIT);

    const after = floor();

    fireEvent.keyDown(document.activeElement!, { key: 'Shift' });
    await still(after);
  });

  it('a click on a table, then a key press, still moves nothing (sc-4007)', SLOW, async () => {
    await seating('tableGuests');
    boxes = { table: [800, 300, 900, 400] };
    measured = measure();
    const ring = hideRing();
    const table = document.querySelector<SVGElement>('[data-item="t4"]')!;
    const before = floor();

    fireEvent.pointerDown(table, { button: 0, pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerUp(window, { button: 0, pointerId: 1, clientX: 100, clientY: 100 });
    table.focus();
    await still(before);
    ring.mockRestore();
    fireEvent.keyDown(table, { key: 'Shift' });
    await still(before);
  });
});
