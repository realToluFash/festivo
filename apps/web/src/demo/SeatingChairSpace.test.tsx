import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { CHOOSE_BOTTOM, ROOM, type Point, fitTop, planFitOf } from './seating.ts';
import { ROOM_ADD_TOP } from '../routes/app/events/seatingCamera.ts';

const tested = config();
const SLOW = { timeout: 30000 };
const WAIT = { timeout: 8000 };
const AT = '/demo/events/evt-wed-4/seating';
const CANVAS = { w: 718, h: 719 };
const SWAP = 'Swap with Funmi Adeyemi';

async function seating(state?: string) {
  cleanup();
  const router = createMemoryRouter(routes, {
    initialEntries: [state == null ? AT : `${AT}?state=${state}`],
  });

  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Seating' }, WAIT);
}

function panel(): HTMLElement {
  return screen.getByRole('complementary', { name: 'Panel' });
}

function room(): HTMLElement {
  return screen.getByRole('group', { name: /^Floor plan, Main hall/u });
}

function chair(at: string): SVGElement {
  const found = document.querySelector<SVGElement>(`[data-chair="${at}"]`);

  expect(found, at).not.toBeNull();
  return found!;
}

function onScreen([x, y]: Point): Point {
  const { s, ox, oy } = planFitOf(
    CANVAS.w,
    CANVAS.h,
    ROOM,
    fitTop(CHOOSE_BOTTOM),
    ROOM_ADD_TOP.usual,
  );

  return [ox + x * s, oy + y * s];
}

function choose(name: RegExp): void {
  const [target] = within(room())
    .getAllByRole('button', { name })
    .filter((one) => (one.getAttribute('aria-label') ?? '').includes('seats taken'));

  fireEvent.pointerDown(target!, { button: 0, pointerId: 1, clientX: 100, clientY: 100 });
  fireEvent.pointerUp(window, { button: 0, pointerId: 1, clientX: 100, clientY: 100 });
}

function spacePan(on: Element): void {
  const at = onScreen([250, 450]);

  fireEvent.keyDown(on, { key: ' ' });
  fireEvent.keyDown(on, { key: ' ', repeat: true });
  expect(
    fireEvent.mouseDown(room(), { button: 0, clientX: at[0], clientY: at[1] }),
    'a press on the floor with Space held moves no focus',
  ).toBe(false);
  fireEvent.pointerDown(room(), { button: 0, pointerId: 1, clientX: at[0], clientY: at[1] });
  fireEvent.pointerMove(window, { pointerId: 1, clientX: at[0] + 60, clientY: at[1] + 40 });
  fireEvent.pointerUp(window, { pointerId: 1, clientX: at[0] + 60, clientY: at[1] + 40 });
  fireEvent.keyDown(on, { key: ' ', repeat: true });
  fireEvent.keyUp(on, { key: ' ' });
}

function floorAt(): [string | null, string | null] {
  const floor = document.querySelector('.st-floor');

  return [floor?.getAttribute('x') ?? null, floor?.getAttribute('y') ?? null];
}

function said(): string {
  return screen
    .getAllByRole('status')
    .map((one) => one.textContent ?? '')
    .join(' | ');
}

function scene() {
  return {
    panel: panel().textContent,
    said: said(),
    pressed: [...document.querySelectorAll('[data-chair][aria-pressed="true"]')].length,
    pick: screen.queryByText(/^Now pick a table for /u)?.textContent ?? null,
    pop: document.querySelector('.st-pop')?.textContent ?? null,
    tab: document.querySelector('[role="tab"][aria-selected="true"]')?.textContent ?? null,
  };
}

function addToChoice(): void {
  fireEvent.click(screen.getByRole('button', { name: 'Add to choice' }));
}

async function swapPicked(): Promise<SVGElement> {
  await seating('swap');
  fireEvent.click(
    within(document.querySelector<HTMLElement>('.st-pop')!).getByRole('button', {
      name: 'Cancel',
    }),
  );
  await waitFor(() => expect(document.activeElement?.getAttribute('data-chair')).toBe('t4:2'));
  expect(screen.getByText('Now pick a table for Lucía Ortega.')).toBeDefined();
  return chair('t4:2');
}

async function pickedNear(at: string, adding: boolean): Promise<SVGElement> {
  await seating('seat');
  if (adding) addToChoice();
  fireEvent.click(within(panel()).getByRole('button', { name: /^Kwame Mensah \+ 1/u }));
  expect(screen.getByText('Now pick a table for Kwame Mensah and 1 guest.')).toBeDefined();
  const zoomIn = screen.getByRole('button', { name: 'Zoom in' });

  for (let n = 0; n < 4; n += 1) fireEvent.click(zoomIn);
  const seat = chair(at);

  seat.focus();
  return seat;
}

async function arrangePicked(at: string): Promise<SVGElement> {
  await seating('seat');
  choose(/^Table 4,/u);
  fireEvent.click(within(panel()).getByRole('button', { name: /^Seat 3 Funmi Adeyemi/u }));
  fireEvent.click(screen.getByRole('tab', { name: 'Arrange' }));
  expect(screen.getByRole('tab', { name: 'Arrange', selected: true })).toBeDefined();
  expect(screen.getByText('Now pick a table for Funmi Adeyemi.')).toBeDefined();
  const zoomIn = screen.getByRole('button', { name: 'Zoom in' });

  for (let n = 0; n < 4; n += 1) fireEvent.click(zoomIn);
  const seat = chair(at);

  seat.focus();
  return seat;
}

async function still(before: [string | null, string | null]) {
  await new Promise((done) => window.setTimeout(done, 50));
  expect(floorAt()).toEqual(before);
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

describe('holding Space pans with a chair focused, and Space on a chair acts on release (sc-117271)', () => {
  it('pans with no guest picked and keeps the chair’s focus and the choice', SLOW, async () => {
    const cases = [
      { state: undefined, owner: /^Table 4,/u, at: 't4:8' },
      { state: undefined, owner: /^Row A,/u, at: 'rowA:6' },
      { state: 'seat', owner: /^Table 4,/u, at: 't4:8' },
      { state: 'seat', owner: /^Row A,/u, at: 'rowA:6' },
    ];

    for (const { state, owner, at } of cases)
      for (const adding of [false, true]) {
        const named = `${state ?? 'arrange'} ${at}, adding ${adding}`;

        await seating(state);
        choose(owner);
        if (adding) addToChoice();
        const seat = chair(at);

        seat.focus();
        const was = { floor: floorAt(), ...scene() };

        spacePan(seat);
        expect(floorAt(), named).not.toEqual(was.floor);
        expect({ floor: was.floor, ...scene() }, named).toEqual(was);
        expect(document.activeElement, named).toBe(chair(at));
        expect(chair(at).getAttribute('aria-pressed'), named).toBe('false');
      }
  });

  it('pans with a guest picked, seating nobody, and is not pulled back', SLOW, async () => {
    const cases: { named: string; reach: () => Promise<SVGElement> }[] = [
      { named: 'swap, adding false', reach: swapPicked },
      { named: 'table chair, adding false', reach: () => pickedNear('t4:8', false) },
      { named: 'table chair, adding true', reach: () => pickedNear('t4:8', true) },
      { named: 'row chair, adding false', reach: () => pickedNear('rowA:6', false) },
      { named: 'row chair, adding true', reach: () => pickedNear('rowA:6', true) },
      { named: 'arrange, table chair', reach: () => arrangePicked('t4:8') },
    ];

    for (const { named, reach } of cases) {
      const seat = await reach();

      seat.focus();
      const was = { floor: floorAt(), ...scene() };

      spacePan(seat);
      const panned = floorAt();

      expect(panned, named).not.toEqual(was.floor);
      expect({ floor: was.floor, ...scene() }, named).toEqual(was);
      expect(screen.queryByRole('button', { name: SWAP }), named).toBeNull();
      expect(document.activeElement, named).toBe(seat);
      await still(panned);
    }
  });

  it(
    'acts on Space when the key comes up, once, and on Enter when it goes down',
    SLOW,
    async () => {
      for (const state of [undefined, 'seat']) {
        for (const [owner, at] of [
          [/^Table 4,/u, 't4:8'],
          [/^Row A,/u, 'rowA:6'],
        ] as const) {
          await seating(state);
          choose(owner);
          const seat = chair(at);

          seat.focus();
          fireEvent.keyDown(seat, { key: ' ' });
          expect(chair(at).getAttribute('aria-pressed'), `${state} ${at}`).toBe('false');
          fireEvent.keyUp(seat, { key: ' ' });
          await waitFor(() => expect(chair(at).getAttribute('aria-pressed')).toBe('true'));
        }

        await seating(state);
        choose(/^Row A,/u);
        const enter = chair('rowA:6');

        enter.focus();
        fireEvent.keyDown(enter, { key: 'Enter' });
        await waitFor(() => expect(chair('rowA:6').getAttribute('aria-pressed')).toBe('true'));
      }

      const picked = await swapPicked();

      fireEvent.keyDown(picked, { key: ' ' });
      for (let n = 0; n < 5; n += 1) fireEvent.keyDown(picked, { key: ' ', repeat: true });
      expect(screen.queryByRole('button', { name: SWAP })).toBeNull();
      fireEvent.keyUp(picked, { key: ' ' });
      expect(await screen.findAllByRole('button', { name: SWAP })).toHaveLength(1);

      for (const at of ['t4:8', 'rowA:6']) {
        const empty = await pickedNear(at, false);

        fireEvent.keyDown(empty, { key: ' ' });
        expect(screen.getByText('Now pick a table for Kwame Mensah and 1 guest.')).toBeDefined();
        fireEvent.keyUp(empty, { key: ' ' });
        await waitFor(() =>
          expect(screen.queryByText('Now pick a table for Kwame Mensah and 1 guest.')).toBeNull(),
        );
        expect(chair(at).getAttribute('aria-label'), at).toMatch(/Kwame Mensah/u);
      }

      const again = await swapPicked();

      fireEvent.keyDown(again, { key: 'Enter' });
      expect(await screen.findAllByRole('button', { name: SWAP })).toHaveLength(1);
    },
  );

  it('does nothing when Space comes up after the focus has left the chair', SLOW, async () => {
    await seating();
    choose(/^Table 4,/u);
    const seat = chair('t4:8');

    seat.focus();
    fireEvent.keyDown(seat, { key: ' ' });
    chair('t4:9').focus();
    fireEvent.keyUp(chair('t4:9'), { key: ' ' });
    await new Promise((done) => window.setTimeout(done, 50));
    expect(document.querySelectorAll('[data-chair][aria-pressed="true"]')).toHaveLength(0);

    const picked = await swapPicked();

    fireEvent.keyDown(picked, { key: ' ' });
    chair('t4:3').focus();
    fireEvent.keyUp(chair('t4:3'), { key: ' ' });
    await new Promise((done) => window.setTimeout(done, 50));
    expect(screen.queryByRole('button', { name: SWAP })).toBeNull();
    expect(screen.getByText('Now pick a table for Lucía Ortega.')).toBeDefined();
  });
});
