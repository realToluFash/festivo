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
const COST = /included drafts? left this month|A draft costs/u;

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
    expect(panel().textContent).toContain('12 of 100 included drafts left this month');
    press('Choose a file');
    vi.useFakeTimers();
    press('Send the floor plan');
    expect(panel().textContent).toContain('Nothing is charged until the proposal arrives.');
    for (let step = 0; step < 5; step += 1) pass(400);

    expect(button('Accept all 14')).toBeTruthy();
    expect(panel().textContent).toContain('Used 1 included draft');
    expect(panel().textContent).not.toMatch(COST);
  });

  it('takes a file dropped on it, and Remove takes it away', SLOW, async () => {
    await seating('floorAsk');
    fireEvent.drop(panel().querySelector('.fp-drop')!);
    press('Remove main-hall-plan.jpg');

    expect(button('Choose a file')).toBeTruthy();
  });

  it('is offered with an included draft at 0 credits', SLOW, async () => {
    await seating('floorAskNoCredits');

    expect(button('Choose a file')).toBeTruthy();
    expect(panel().textContent).toContain('1 of 100 included drafts left this month');
  });

  it('speaks of no cost or charge on a plan with unlimited included drafts', SLOW, async () => {
    await seating('floorAskUncapped');
    const silent = () => {
      expect(panel().textContent).not.toMatch(COST);
      expect(panel().textContent).not.toMatch(/charged/iu);
    };

    silent();
    press('Choose a file');
    expect(panel().textContent).toContain('The file is erased 30 days after you send it.');
    silent();
    vi.useFakeTimers();
    press('Send the floor plan');
    expect(within(panel()).getByRole('progressbar')).toBeTruthy();
    silent();
  });

  it('is refused by the server once another draft took the last included one', SLOW, async () => {
    await seating('floorLastDraft');
    expect(panel().textContent).toContain('1 of 100 included drafts left this month');
    vi.useFakeTimers();
    press('Send the floor plan');
    for (let step = 0; step < 5; step += 1) pass(400);

    const refusal = within(panel()).getByRole('alert').textContent;
    expect(refusal).toContain('Not enough credits for a floor plan');
    expect(refusal).toContain('It needs 13 credits and 4 are left. Nothing was charged.');
    expect(panel().textContent).toContain('A draft costs 13 credits · 4 credits left');
    expect(button('Add credits')).toBeTruthy();
    expect(noButton('Try again')).toBeNull();
  });

  it('is offered with exactly 13 credits, and not with 12', SLOW, async () => {
    await seating('floorExactly');
    expect(button('Choose a file')).toBeTruthy();
    await seating('floorShort');
    expect(noButton('Choose a file')).toBeNull();
    expect(panel().textContent).toContain('A draft costs 13 credits · 12 credits left');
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

  it('answers Ask, and Try again after a failed question', SLOW, async () => {
    await seating('floorQuestionFailed');
    press('Try again');
    expect(await screen.findByText(/^A question answers as in/u)).toBeTruthy();
    await seating('floorQuestionFailed');
    press('Ask');

    expect(await screen.findByText(/^A question answers as in/u)).toBeTruthy();
    expect(within(panel()).getByRole<HTMLTextAreaElement>('textbox').value).toBe('');
  });
});

describe('Start again (#218499)', () => {
  const ask = () => screen.queryByRole('alertdialog', { name: 'Discard the proposal?' });
  const answer = (name: string) => fireEvent.click(within(ask()!).getByRole('button', { name }));
  const inRoom = (name: string) =>
    [...document.querySelectorAll('[data-item]')].some((one) =>
      one.getAttribute('aria-label')?.startsWith(name),
    );
  const dashed = () => document.querySelectorAll('[data-proposed]').length;

  it.each([
    ['Keep it', () => answer('Keep it')],
    ['Escape', () => fireEvent.keyDown(ask()!, { key: 'Escape' })],
  ])('%s leaves the proposal, its decisions and its dashes', SLOW, async (_, leave) => {
    await seating('floorDiscarded');
    const before = dashed();

    press('Start again');
    expect(ask()!.textContent).toContain(
      'This proposal used 1 included draft. Discarding it won’t return that draft.',
    );
    leave();

    expect(ask()).toBeNull();
    expect(button('Accept all 13')).toBeTruthy();
    expect(button('Bring back Table 8')).toBeTruthy();
    expect(dashed()).toBe(before);
  });

  it('Discard clears what is undecided and keeps what was added', SLOW, async () => {
    await seating('floorStartAgainCredits');
    expect(panel().textContent).toContain('Charged 13 credits · 227 credits left');
    expect(ask()!.textContent).toContain(
      'This proposal cost 13 credits. Discarding it won’t return those credits.',
    );
    expect(inRoom('Table 4')).toBe(true);
    answer('Discard');

    expect(ask()).toBeNull();
    expect(button('Choose a file')).toBeTruthy();
    expect(noButton('Start again')).toBeNull();
    expect(dashed()).toBe(0);
    expect(inRoom('Table 4')).toBe(true);
    expect(panel().textContent).toContain('A draft costs 13 credits · 227 credits left');
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(within(panel()).getByRole('textbox')),
    );
  });

  it.each(['floorAccepted', 'floorAcceptAll'])(
    '%s hides it while Undo is offered, and asks once Undo proposes the items again',
    SLOW,
    async (state) => {
      await seating(state);
      expect(noButton('Start again')).toBeNull();
      fireEvent.click(document.querySelector('.st-bar [data-act="undo"]')!);
      press('Start again');

      expect(ask()).not.toBeNull();
    },
  );

  it('clears a finished proposal at once', SLOW, async () => {
    await seating('floorAgain');
    press('Start again');

    expect(ask()).toBeNull();
    expect(button('Choose a file')).toBeTruthy();
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(within(panel()).getByRole('textbox')),
    );
  });
});

describe('focus after a press that takes its own button away (#8586)', () => {
  const field = () => within(panel()).getByRole('textbox');
  const pressed = (name: string) => {
    button(name).focus();
    press(name);
  };
  const undo = () => document.querySelector<HTMLElement>('.st-bar [data-act="undo"]');

  it('goes from a row to the next open Accept, round to the first', SLOW, async () => {
    await seating('floorProposed');
    const accepts = () => within(panel()).getAllByRole('button', { name: /^Accept (?!all)/u });
    const names = accepts().map((one) => one.getAttribute('aria-label')!);

    pressed(names[0]!);
    expect(document.activeElement).toBe(button(names[1]!));
    pressed(names[1]!.replace('Accept', 'Discard'));
    expect(document.activeElement).toBe(button(names[2]!));
    pressed(names.at(-1)!);
    expect(document.activeElement).toBe(button(names[2]!));
    pressed(names[1]!.replace('Accept', 'Bring back'));
    expect(document.activeElement).toBe(button(names[1]!));
  });

  it('goes to the question field once no row is open', SLOW, async () => {
    await seating('floorProposed');
    for (let left = 14; left > 0; left -= 1)
      pressed(
        within(panel())
          .getAllByRole('button', { name: /^Accept (?!all)/u })[0]!
          .getAttribute('aria-label')!,
      );

    expect(document.activeElement).toBe(field());
  });

  it.each(['Accept all 14', 'Discard'])('goes to the field after %s', SLOW, async (name) => {
    await seating('floorProposed');
    pressed(name);

    expect(document.activeElement).toBe(field());
  });

  it('stays on the Accept of a row that was refused', SLOW, async () => {
    await seating('floorPlay');
    pressed('Accept Table 7');

    expect(panel().textContent).toContain('Not added');
    expect(document.activeElement).toBe(button('Accept Table 7'));
    pressed('Discard Table 7');
    expect(document.activeElement).toBe(button('Accept Table 8'));
  });

  it('goes to the row Accept all left refused', SLOW, async () => {
    await seating('floorPlay');
    pressed('Accept all 14');

    expect(button('Accept all 1')).toBeTruthy();
    expect(document.activeElement).toBe(button('Accept Table 7'));
  });

  it('follows the upload, then goes to the field as the proposal arrives', SLOW, async () => {
    await seating('floorAsk');
    pressed('Choose a file');
    expect(document.activeElement).toBe(button('Send the floor plan'));
    pressed('Remove main-hall-plan.jpg');
    expect(document.activeElement).toBe(button('Choose a file'));
    pressed('Choose a file');
    vi.useFakeTimers();
    pressed('Send the floor plan');
    expect(document.activeElement).toBe(button('Cancel'));
    pressed('Cancel');
    expect(document.activeElement).toBe(button('Send the floor plan'));
    pressed('Send the floor plan');
    for (let step = 0; step < 5; step += 1) pass(400);

    expect(button('Accept all 14')).toBeTruthy();
    expect(document.activeElement).toBe(field());
  });

  it('leaves focus outside the panel where it is as the proposal arrives', SLOW, async () => {
    await seating('floorAsk');
    press('Choose a file');
    vi.useFakeTimers();
    press('Send the floor plan');
    pass(400);
    const table = document.querySelector<SVGElement>('[data-item]')!;

    table.focus();
    for (let step = 0; step < 4; step += 1) pass(400);

    expect(button('Accept all 14')).toBeTruthy();
    expect(document.activeElement).toBe(table);
  });

  it('goes from the action that comes back to Choose a file', SLOW, async () => {
    await seating('floorProposed');
    press('Discard');
    pressed(ACTION);

    expect(document.activeElement).toBe(button('Choose a file'));
  });

  it('goes to the field when Undo runs out under it, and after Ask an owner', SLOW, async () => {
    await seating('floorProposed');
    vi.useFakeTimers();
    press('Accept all 14');
    pass(100);
    undo()!.focus();
    pass(10_000);
    expect(undo()).toBeNull();
    expect(document.activeElement).toBe(field());
    vi.useRealTimers();

    await seating('floorShortAsk');
    pressed('Ask an owner');
    expect(document.activeElement).toBe(field());
  });
});
