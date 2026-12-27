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
    initialEntries: [`/demo/events/evt-wed-4/schedule?assistant=${state}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: /^Schedule · / }, { timeout: 8000 });

  return screen.getByRole('complementary', { name: 'Assistant' });
}

const live = (panel: HTMLElement) =>
  within(panel)
    .getAllByRole('status')
    .find((one) => one.getAttribute('aria-live') === 'polite');

describe('/demo/events/evt-wed-4/schedule?assistant= (sc-3995)', () => {
  it('offers both chips and the cost line while the conversation is empty', SLOW, async () => {
    const panel = await open('runEmpty');
    expect(within(panel).getByRole('button', { name: 'Draft a running order' })).toBeTruthy();
    expect(
      within(panel).getByRole('button', { name: 'Fit a 30-minute speech before dinner' }),
    ).toBeTruthy();
    expect(within(panel).getByText('12 of 100 included drafts left this month')).toBeTruthy();
  });

  it('shows no chips, no cost line and no card to a reader (Explains only)', SLOW, async () => {
    const panel = await open('runExplainsOnly');
    expect(within(panel).queryByRole('button', { name: 'Draft a running order' })).toBeNull();
    expect(within(panel).queryByText(/included drafts/u)).toBeNull();
    expect(within(panel).getByText(/I do not draft or change anything/u)).toBeTruthy();
  });

  it('shows Questions only in the chips’ place when drafting is off', SLOW, async () => {
    const panel = await open('runQuestionsOnly');
    expect(within(panel).queryByRole('button', { name: 'Draft a running order' })).toBeNull();
    expect(within(panel).getByRole('button', { name: 'Ask an owner' })).toBeTruthy();
  });

  it(
    'names each Accept with its line and saves it to the Schedule beside the panel',
    SLOW,
    async () => {
      const panel = await open('runProposed');
      expect(within(panel).getByText('the event’s details')).toBeTruthy();
      expect(within(panel).getByText('12 schedule items')).toBeTruthy();
      fireEvent.click(within(panel).getByRole('button', { name: 'Accept Cake cutting, 19:00' }));
      expect(screen.getAllByText('Cake cutting').length).toBeGreaterThan(1);
      expect(screen.getByText('Cake cutting added.')).toBeTruthy();
      expect(within(panel).getByText('Added')).toBeTruthy();
    },
  );

  it('takes a discarded line off the card and says so once', SLOW, async () => {
    const panel = await open('runProposed');
    fireEvent.click(within(panel).getByRole('button', { name: 'Discard Photos, 15:05' }));
    expect(within(panel).queryByRole('button', { name: 'Accept Photos, 15:05' })).toBeNull();
    expect(live(panel)?.textContent).toBe('Photos discarded.');
  });

  it('keeps a line refused at Accept with its words and no Accept', SLOW, async () => {
    const panel = await open('runChanged');
    expect(within(panel).getByText('Changed since this was proposed')).toBeTruthy();
    expect(within(panel).queryByRole('button', { name: /^Accept Photos/u })).toBeNull();
    expect(within(panel).getByRole('button', { name: 'Accept Speeches, 19:10' })).toBeTruthy();
  });

  it('answers in words with no card when there is nothing to place', SLOW, async () => {
    const panel = await open('runNothing');
    expect(within(panel).getByText(/This schedule has no dinner/u)).toBeTruthy();
    expect(within(panel).queryByRole('button', { name: 'Accept all' })).toBeNull();
  });

  it('opens each undone line again with Accept, and focuses the first', SLOW, async () => {
    const panel = await open('runProposed');
    fireEvent.click(within(panel).getByRole('button', { name: 'Accept all' }));
    expect(within(panel).queryByRole('button', { name: 'Accept Photos, 15:05' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Undo/u }));
    const first = within(panel).getByRole('button', { name: 'Accept Signing the register, 14:45' });
    expect(within(panel).getByRole('button', { name: 'Accept Photos, 15:05' })).toBeTruthy();
    expect(document.activeElement).toBe(first);
    expect(live(panel)?.textContent).toBe('5 changes undone.');
  });

  it('keeps a line Undo could not put back as Saved, and says so', SLOW, async () => {
    const panel = await open('runUndoRefused');
    expect(within(panel).getByText('Speeches was not put back.')).toBeTruthy();
    expect(within(panel).getByText('Saved')).toBeTruthy();
    expect(within(panel).getByRole('button', { name: 'Accept Photos, 15:05' })).toBeTruthy();
  });

  it('discards every line from the card and focuses the input', SLOW, async () => {
    const panel = await open('runProposed');
    const acts = panel.querySelector('.ra-card-acts') as HTMLElement;
    fireEvent.click(within(acts).getByRole('button', { name: 'Discard' }));
    const card = panel.querySelector('.ra-card') as HTMLElement;
    expect(within(card).getByText('Every line was discarded. Nothing changed.')).toBeTruthy();
    expect(live(panel)?.textContent).toBe('Every line was discarded. Nothing changed.');
    expect(within(panel).queryByRole('button', { name: 'Accept all' })).toBeNull();
    expect(document.activeElement).toBe(within(panel).getByRole('textbox'));
  });

  it('says the rest was discarded once a line was saved', SLOW, async () => {
    const panel = await open('runDiscardedAfterSave');
    expect(within(panel).getByText('The rest of this draft was discarded.')).toBeTruthy();
    expect(within(panel).getByText('Added')).toBeTruthy();
    expect(within(panel).queryByRole('button', { name: 'Accept all' })).toBeNull();
  });

  it('drops the rest-discarded words when Undo reopens the only saved line', SLOW, async () => {
    const panel = await open('runProposed');
    fireEvent.click(
      within(panel).getByRole('button', { name: 'Accept Signing the register, 14:45' }),
    );
    const acts = panel.querySelector('.ra-card-acts') as HTMLElement;
    fireEvent.click(within(acts).getByRole('button', { name: 'Discard' }));
    const card = panel.querySelector('.ra-card') as HTMLElement;
    expect(within(card).getByText('The rest of this draft was discarded.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Undo/u }));
    expect(
      within(panel).getByRole('button', { name: 'Accept Signing the register, 14:45' }),
    ).toBeTruthy();
    expect(within(panel).getByRole('button', { name: 'Accept all' })).toBeTruthy();
    expect(within(card).queryByText('The rest of this draft was discarded.')).toBeNull();
  });

  it('says every line was discarded when nothing was saved', SLOW, async () => {
    const panel = await open('runDiscarded');
    expect(within(panel).getByText('Every line was discarded. Nothing changed.')).toBeTruthy();
    expect(within(panel).queryByText('Added')).toBeNull();
  });

  it('drafts from a chip after Working', SLOW, async () => {
    const panel = await open('runEmpty');
    vi.useFakeTimers();
    fireEvent.click(within(panel).getByRole('button', { name: 'Draft a running order' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4100);
    });
    expect(within(panel).getByRole('heading', { name: '5 changes for the schedule' })).toBeTruthy();
    expect(within(panel).getByRole('button', { name: 'Accept all' })).toBeTruthy();
  });
});
