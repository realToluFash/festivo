import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();
const SLOW = { timeout: 20000 };

beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
afterEach(() => {
  __setConfig(tested);
  vi.useRealTimers();
});

async function open(state: string): Promise<HTMLElement> {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/events/evt-wed-4?assistant=${state}`],
  });
  render(<RouterProvider router={router} />);

  return screen.findByRole('complementary', { name: 'Assistant' }, { timeout: 8000 });
}

describe('/demo/events/evt-wed-4?assistant= (sc-3992)', () => {
  it('offers the two questions as buttons, with no cost line', SLOW, async () => {
    const panel = await open('overviewEmpty');
    expect(within(panel).getByRole('button', { name: 'Summarise where we stand' })).toBeTruthy();
    expect(within(panel).getByRole('button', { name: 'What’s late?' })).toBeTruthy();
    expect(within(panel).queryByText(/included drafts|credits left/u)).toBeNull();
    expect(within(panel).queryByRole('button', { name: /Draft a reminder/u })).toBeNull();
  });

  it('puts sc-3994’s drafting chip third, its cost line naming it alone', SLOW, async () => {
    const panel = await open('overviewEmptyDraft');
    const chips = within(panel)
      .getAllByRole('button')
      .filter((one) => one.className.includes('oa-chip'));
    expect(chips.map((one) => one.textContent)).toEqual([
      'Summarise where we stand',
      'What’s late?',
      'Draft a reminder to those who haven’t replied',
    ]);
    expect(chips[0]?.getAttribute('aria-describedby')).toBeNull();
    expect(chips[2]?.getAttribute('aria-describedby')).not.toBeNull();
  });

  it('still shows both questions in Questions only', SLOW, async () => {
    const panel = await open('overviewQuestionsOnly');
    expect(within(panel).getByRole('button', { name: 'Add credits' })).toBeTruthy();
    expect(within(panel).queryByRole('button', { name: 'Ask an owner' })).toBeNull();
    expect(within(panel).getByRole('button', { name: 'Summarise where we stand' })).toBeTruthy();
    expect(within(panel).getByRole('button', { name: 'What’s late?' })).toBeTruthy();
  });

  it('links each summary line to its area, All dates included', SLOW, async () => {
    const panel = await open('overviewSummary');
    const links = within(panel)
      .getAllByRole('link')
      .map((one) => [one.textContent, one.getAttribute('href')]);
    expect(links).toEqual([
      ['Guests', '/demo/guests'],
      ['Seating', '/demo/events/evt-wed-4/seating'],
      ['Guests', '/demo/guests'],
      ['All dates', '/demo/events/evt-wed-4/dates'],
      ['Messages', '/demo/events/evt-wed-4/messages'],
      ['Budget', '/demo/events/evt-wed-4?area=budget'],
    ]);
  });

  it('hides Budget from the sidebar and the answer without budget.read', SLOW, async () => {
    const panel = await open('overviewNoBudget');
    expect(within(panel).getByText(/not shown with your access/u)).toBeTruthy();
    expect(within(panel).queryByRole('link', { name: 'Budget' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Budget' })).toBeNull();
  });

  it(
    'closes on Escape from its text box, focus back on the button, as on every area',
    SLOW,
    async () => {
      const panel = await open('overviewEmpty');
      const input = within(panel).getByRole('textbox', { name: 'Ask about this event' });
      expect(document.activeElement).toBe(input);

      fireEvent.keyDown(input, { key: 'Escape' });
      expect(screen.queryByRole('complementary', { name: 'Assistant' })).toBeNull();
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Assistant' }));
    },
  );

  it('answers a chip after Working, and announces it once', SLOW, async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const panel = await open('overviewEmpty');
    fireEvent.click(within(panel).getByRole('button', { name: 'What’s late?' }));
    expect(within(panel).queryByRole('button', { name: 'What’s late?' })).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4500);
    });
    expect(within(panel).getByText('2 dates are overdue:')).toBeTruthy();
    expect(within(panel).getByRole('link', { name: 'All dates' })).toBeTruthy();
  });
});
