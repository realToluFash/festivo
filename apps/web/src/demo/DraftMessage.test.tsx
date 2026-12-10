import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();

function messages(state: string) {
  render(
    <RouterProvider
      router={createMemoryRouter(routes, {
        initialEntries: [`/demo/events/evt-wed-4/messages?assistant=${state}`],
      })}
    />,
  );
}

const panel = () => screen.getByRole('complementary', { name: 'Assistant' });
const REMINDER = 'Draft a reminder to those who haven’t replied';

describe('the assistant drafts a message (sc-3994)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
  afterEach(() => vi.useRealTimers());

  it('offers the reminder with its cost line under it, and drafts a card with the composer’s To', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    messages('chipsReminder');
    const chip = await screen.findByRole('button', { name: REMINDER });

    expect(within(panel()).getByText('12 of 100 included drafts left this month')).toBeDefined();
    expect(within(panel()).queryByRole('button', { name: /thank-you/ })).toBeNull();

    fireEvent.click(chip);
    await act(() => vi.advanceTimersByTimeAsync(4100));
    expect(within(panel()).getByText(/^Hasn’t replied · \d+$/)).toBeDefined();
    expect(
      within(panel()).getByRole('img', { name: 'Greeting, filled in for each guest' }),
    ).toBeDefined();
    expect(within(panel()).getByRole('button', { name: 'Use it in Messages' })).toBeDefined();
    expect(within(panel()).queryByText(/\{/)).toBeNull();
  });

  it('shows no chips with drafting off, or without messages.manage', async () => {
    messages('questionsOnly');
    await screen.findByRole('complementary', { name: 'Assistant' });
    expect(within(panel()).queryByRole('button', { name: REMINDER })).toBeNull();
    expect(within(panel()).getByText(/Drafting is off until/)).toBeDefined();
  });

  it('opens New message from Use it in Messages, nothing sent', async () => {
    messages('card');
    fireEvent.click(await screen.findByRole('button', { name: 'Use it in Messages' }));

    expect(screen.getByDisplayValue('Can you still make it?')).toBeDefined();
    expect(
      within(panel()).getByText('In New message. Nothing is sent until you send it.', {
        selector: 'p, span',
        ignore: '[aria-live]',
      }),
    ).toBeDefined();
    expect(within(panel()).queryByRole('button', { name: 'Use it in Messages' })).toBeNull();
  });

  it('sits beside typed words: Use this draft replaces all three and Undo puts them back', async () => {
    messages('beside');
    expect(await screen.findByDisplayValue('Parking on the day')).toBeDefined();

    fireEvent.click(within(panel()).getByRole('button', { name: 'Use this draft' }));
    expect(screen.getByDisplayValue('Can you still make it?')).toBeDefined();

    fireEvent.click(within(panel()).getByRole('button', { name: 'Undo' }));
    expect(screen.getByDisplayValue('Parking on the day')).toBeDefined();
  });

  it('keeps the typed words with Keep mine, and removes the draft', async () => {
    messages('beside');
    fireEvent.click(await screen.findByRole('button', { name: 'Keep mine' }));

    expect(screen.getByDisplayValue('Parking on the day')).toBeDefined();
    expect(
      within(panel()).getByText('Kept yours. The draft is gone, and nothing was sent.', {
        selector: 'p, span',
        ignore: '[aria-live]',
      }),
    ).toBeDefined();
  });

  it('discards, and says nothing was sent', async () => {
    messages('card');
    fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));

    expect(
      within(panel()).getByText('Discarded. Nothing was sent.', {
        selector: 'p, span',
        ignore: '[aria-live]',
      }),
    ).toBeDefined();
  });

  it('leaves out a draft it cannot use, with no Use it in Messages', async () => {
    messages('leftOutOutOfReach');
    await screen.findByRole('complementary', { name: 'Assistant' });

    expect(within(panel()).getByText('it names something you can’t see here')).toBeDefined();
    expect(within(panel()).queryByRole('button', { name: 'Use it in Messages' })).toBeNull();
  });
});
