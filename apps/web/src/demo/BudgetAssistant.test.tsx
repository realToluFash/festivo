import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();

function wait(seconds: number) {
  for (let second = 0; second < seconds; second += 1) act(() => vi.advanceTimersByTime(1000));
}

function open(state: string) {
  render(
    <RouterProvider
      router={createMemoryRouter(routes, {
        initialEntries: [`/demo/events/evt-wed-4/assistant/budget?state=${state}`],
      })}
    />,
  );
}

const panel = () => screen.getByRole('complementary', { name: 'Assistant' });

describe('the assistant drafts a budget (sc-108)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
  afterEach(() => vi.useRealTimers());

  it('answers a question asked in the panel, and drafts when the Draft chip is pressed', async () => {
    open('ready');
    await screen.findByRole('heading', { name: 'Budget', level: 1 });
    vi.useFakeTimers();

    fireEvent.click(
      within(panel()).getByRole('button', { name: 'What would 20 more guests cost?' }),
    );
    wait(3);
    expect(
      within(panel()).getByText('20 more guests invited, 142 to 162. Coming stays at 96.'),
    ).toBeDefined();

    fireEvent.click(within(panel()).getByRole('button', { name: /Draft a budget/u }));
    wait(3);
    expect(screen.getByText(/proposed costs are not counted until you accept them/u)).toBeDefined();
  });

  it('counts no pending line until it is accepted, and Undo makes it pending again', async () => {
    open('mixed');
    await screen.findByRole('heading', { name: 'Budget', level: 1 });

    expect(
      screen.getByText('6 proposed costs are not counted until you accept them.'),
    ).toBeDefined();
    expect(screen.getAllByText('Not counted').length).toBeGreaterThan(0);
    expect(within(panel()).getAllByText('From your 3 past weddings')).toHaveLength(1);
    expect(
      within(panel()).getByText('Left out: Photographer, because it is already in the budget.'),
    ).toBeDefined();
    expect(
      within(panel()).getByText(
        'Left out: Bar staff, because staff hours are costed from Staff rates.',
      ),
    ).toBeDefined();
    expect(within(panel()).getByRole('button', { name: 'Accept Security' })).toBeDefined();
    expect(within(panel()).queryByRole('button', { name: /Draft a budget/u })).toBeNull();

    fireEvent.click(within(panel()).getByRole('button', { name: 'Accept Main course' }));
    expect(screen.getByText('Main course added to the budget.')).toBeDefined();
    expect(screen.getByText('Proposed by the assistant')).toBeDefined();
    expect(
      screen.getByText('5 proposed costs are not counted until you accept them.'),
    ).toBeDefined();

    fireEvent.click(within(panel()).getByRole('button', { name: 'Undo Main course' }));
    expect(
      screen.getByText('6 proposed costs are not counted until you accept them.'),
    ).toBeDefined();
  });

  it('collapses the card when every line is discarded', async () => {
    open('mixed');
    await screen.findByRole('heading', { name: 'Budget', level: 1 });
    fireEvent.click(within(panel()).getByRole('button', { name: 'Discard' }));

    expect(within(panel()).getByText('Discarded. Nothing was added to the budget.')).toBeDefined();
    expect(screen.getByText('Discarded. Nothing was added.')).toBeDefined();
  });

  it('refuses every pending line once the budget changed, keeping the accepted one', async () => {
    open('stale');
    await screen.findByRole('heading', { name: 'Budget', level: 1 });

    expect(within(panel()).getAllByText('Not added: the budget changed')).toHaveLength(5);
    expect(screen.getByText('Added at 14:05, after the draft was made')).toBeDefined();
    expect(within(panel()).getByRole('button', { name: 'Draft again' })).toBeDefined();
  });

  it('offers no Draft chip to a person who can only read the budget', async () => {
    open('no_manage');
    await screen.findByRole('heading', { name: 'Budget', level: 1 });

    expect(within(panel()).getByText('Explains only')).toBeDefined();
    expect(within(panel()).queryByRole('button', { name: /Draft a budget/u })).toBeNull();
    expect(
      within(panel()).getByRole('button', { name: 'What would 20 more guests cost?' }),
    ).toBeDefined();
  });

  it('disables the Draft chip when out of credits and keeps the cost questions', async () => {
    open('out_of_credits');
    await screen.findByRole('heading', { name: 'Budget', level: 1 });

    expect(within(panel()).getByText('Questions only')).toBeDefined();
    const chip = within(panel()).getByRole('button', { name: /Draft a budget/u });
    expect((chip as HTMLButtonElement).disabled).toBe(true);
    expect(within(panel()).getByRole('button', { name: 'Add credits' })).toBeDefined();
  });

  it('answers a cost question with sc-86’s figures only', async () => {
    open('cost_not_known');
    await screen.findByRole('heading', { name: 'Budget', level: 1 });

    expect(
      within(panel()).getByText('The figures come from your budget, not from me.'),
    ).toBeDefined();
    expect(within(panel()).getByText('At least +£1,360, full cost not known')).toBeDefined();
    expect(within(panel()).getByText('Not known')).toBeDefined();
  });

  it('reads No change when the question moves no cost', async () => {
    open('cost_no_change');
    await screen.findByRole('heading', { name: 'Budget', level: 1 });

    expect(within(panel()).getByText('No change')).toBeDefined();
    expect(within(panel()).getByText('Nothing in this budget is counted per day.')).toBeDefined();
  });

  it('says it looked at the budget for a change it cannot cost, as the app does', async () => {
    open('cost_unmatched');
    await screen.findByRole('heading', { name: 'Budget', level: 1 });

    const looked = within(panel()).getByText(
      (_, node) => node?.classList.contains('ap-looked') ?? false,
    );
    expect(looked.textContent).toBe('Looked at: the budget');
  });
});
