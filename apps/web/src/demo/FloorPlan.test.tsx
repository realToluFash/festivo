import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';

const tested = config();
const SLOW = { timeout: 30000 };
const WAIT = { timeout: 10000 };
const ACTION = 'Propose the room from a floor plan';
const COST = /A floor plan costs 40 credits/u;

async function seating(state: string) {
  cleanup();
  render(
    <RouterProvider
      router={createMemoryRouter(routes, {
        initialEntries: [`/demo/events/evt-wed-4/seating?state=${state}`],
      })}
    />,
  );
  await screen.findByRole('heading', { level: 1, name: 'Seating' }, WAIT);
}

const panel = () => screen.getByRole('complementary', { name: 'Assistant' });
const button = (name: string) => within(panel()).getByRole('button', { name });
const noButton = (name: string) => within(panel()).queryByRole('button', { name });
const press = (name: string) => fireEvent.click(button(name));
const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms));

let fetched: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  resetSample();
  fetched = vi.spyOn(globalThis, 'fetch');
});

afterEach(() => {
  const calls = [...fetched.mock.calls];

  vi.useRealTimers();
  fetched.mockRestore();
  expect(calls).toEqual([]);
});

describe('the floor-plan action (sc-3996)', () => {
  it('sends the file chosen and shows the proposal it was charged for', SLOW, async () => {
    await seating('floorAsk');
    expect(panel().textContent).toContain('A floor plan costs 40 credits · 240 credits left');
    press('Choose a file');
    vi.useFakeTimers();
    press('Send the floor plan');
    expect(panel().textContent).toContain('Nothing is charged until the proposal arrives.');
    for (let step = 0; step < 5; step += 1) pass(400);

    expect(button('Accept all 14')).toBeTruthy();
    expect(panel().textContent).toContain('Charged 40 credits · 200 credits left');
    expect(panel().textContent).not.toMatch(COST);
  });

  it('takes a file dropped on it, and Remove takes it away', SLOW, async () => {
    await seating('floorAsk');
    fireEvent.drop(panel().querySelector('.fp-drop')!);
    press('Remove main-hall-plan.jpg');

    expect(button('Choose a file')).toBeTruthy();
  });

  it('is offered with exactly 40 credits, and not with 39', SLOW, async () => {
    await seating('floorExactly');
    expect(button('Choose a file')).toBeTruthy();
    await seating('floorShort');
    expect(noButton('Choose a file')).toBeNull();
    expect(panel().textContent).toContain('A floor plan costs 40 credits · 39 credits left');
    expect(button('Add credits')).toBeTruthy();
    expect(noButton('Ask an owner')).toBeNull();
  });

  it('has Ask an owner without billing.manage, then its confirmation', SLOW, async () => {
    await seating('floorShortAsk');
    expect(noButton('Add credits')).toBeNull();
    press('Ask an owner');

    expect(noButton('Ask an owner')).toBeNull();
    expect(within(panel()).getByRole('status').textContent).toBe(
      'The owner has been sent the link to Plan and billing.',
    );
  });

  it.each(['floorNoSize', 'floorExplainsOnly'])(
    '%s has no action and no cost',
    SLOW,
    async (state) => {
      await seating(state);

      expect(within(panel()).queryByRole('heading', { name: ACTION })).toBeNull();
      expect(noButton(ACTION)).toBeNull();
      expect(panel().textContent).not.toMatch(COST);
    },
  );
});

describe('the action after a proposal (#215353)', () => {
  it('comes back 10 seconds after the last Accept, with its Undo gone', SLOW, async () => {
    await seating('floorProposed');
    expect(noButton(ACTION)).toBeNull();
    vi.useFakeTimers();
    press('Accept all 14');
    pass(9_900);
    expect(screen.getByRole('button', { name: 'Undo', description: '' })).toBeTruthy();
    expect(noButton(ACTION)).toBeNull();
    expect(panel().textContent).not.toMatch(COST);
    pass(200);

    expect(panel().textContent).toMatch(COST);
    press(ACTION);
    expect(button('Choose a file')).toBeTruthy();
  });

  it('proposes an undone item again', SLOW, async () => {
    await seating('floorProposed');
    press('Accept Table 4');
    expect(noButton('Accept Table 4')).toBeNull();
    fireEvent.click(document.querySelector('.st-bar [data-act="undo"]')!);

    expect(button('Accept Table 4')).toBeTruthy();
    expect(button('Accept all 14')).toBeTruthy();
  });

  it('comes back at once after Discard', SLOW, async () => {
    await seating('floorProposed');
    press('Discard');

    expect(button(ACTION)).toBeTruthy();
  });

  it('keeps Undo on a frame opened with it', SLOW, async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    await seating('floorAcceptAll');
    pass(12_000);

    expect(document.querySelector('.st-bar [data-act="undo"]')).not.toBeNull();
    expect(noButton(ACTION)).toBeNull();
  });

  it(
    'Start again clears the proposal, changes nothing in the room and focuses the input',
    SLOW,
    async () => {
      await seating('floorProposed');
      press('Start again');

      expect(button('Choose a file')).toBeTruthy();
      expect(noButton('Start again')).toBeNull();
      await vi.waitFor(() =>
        expect(document.activeElement).toBe(within(panel()).getByRole('textbox')),
      );
    },
  );
});
