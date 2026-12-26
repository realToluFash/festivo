import { fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { RESOURCES } from '../i18n/index.ts';
import { routes } from '../routes/index.tsx';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const TITLE = 'Start from an earlier schedule';

beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
afterEach(() => {
  vi.restoreAllMocks();
  __setConfig(tested);
});

async function open(path: string, heading: string | RegExp) {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/events/evt-wed-4/schedule${path}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: heading }, WAIT);

  return router;
}

const start = (state: string, extra = '') => open(`/start-from?state=${state}${extra}`, TITLE);
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const tick = (name: RegExp) => screen.getByRole('checkbox', { name }) as HTMLInputElement;

describe('Schedule’s empty card (sc-206154 AC 1)', () => {
  it('opens the page beside Add item', SLOW, async () => {
    await open('?state=empty', /^Schedule · /);
    fireEvent.click(screen.getByRole('link', { name: TITLE }));
    expect(await screen.findByRole('heading', { level: 1, name: TITLE }, WAIT)).toBeTruthy();
  });

  it.each(['emptyDay', 'emptyNoEarlier', 'emptyReadOnly'])('is not on %s', SLOW, async (state) => {
    await open(`?state=${state}`, /^Schedule · /);
    expect(screen.getByRole('heading', { name: 'Nothing scheduled yet' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: TITLE })).toBeNull();
  });
});

describe('/demo/events/evt-wed-4/schedule/start-from', () => {
  it('previews the event chosen, focus on its name', SLOW, async () => {
    await start('list');
    fireEvent.click(screen.getByRole('button', { name: /^Rafael & Inês’s wedding/ }));
    const name = await screen.findByRole('heading', { level: 2, name: /^Rafael/ }, WAIT);
    await vi.waitFor(() => expect(document.activeElement).toBe(name), WAIT);
    expect(screen.getByRole('button', { name: 'Add 13 items' })).toBeTruthy();
    expect(tick(/^19:15\s*Speeches$/).checked).toBe(true);
  });

  it('scrolls a checkbox out from behind the Add area (AC 12)', SLOW, async () => {
    await start('chosen');
    const target = tick(/Speeches$/);
    const foot = document.querySelector<HTMLElement>('.sfe-foot')!;
    foot.style.position = 'sticky';
    vi.spyOn(foot, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 480, 320, 160));
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 500, 24, 24));
    vi.spyOn(target, 'matches').mockImplementation((selector) => selector === ':focus-visible');
    const scroll = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
    target.focus();

    expect(scroll).toHaveBeenCalledOnce();
  });

  it('counts the ticks down to none, where Add says why it is unavailable', SLOW, async () => {
    await start('oneTicked');
    expect(screen.getByRole('button', { name: 'Add 1 item' })).toBeTruthy();
    fireEvent.click(tick(/Set up the terrace$/));
    const add = screen.getByRole('button', { name: 'Add items' });
    expect(add.getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByText('Tick at least one item to add.').id).toBe(
      add.getAttribute('aria-describedby'),
    );
  });

  it('uses how long Speeches ran, warns once, and goes back to the plan', SLOW, async () => {
    await start('chosen');
    const warning = 'Now ends 17 min after First dance starts';
    expect(screen.getByText('Planned 30 min · ran 47 min')).toBeTruthy();
    press('Use 47 min for Speeches');
    expect(screen.getByText(warning)).toBeTruthy();
    expect(screen.getByText(`Speeches: ${warning}.`).getAttribute('role')).toBe('status');
    fireEvent.click(tick(/First dance$/));
    expect(screen.getByText('Now ends 2 min after Cake starts')).toBeTruthy();
    press('Go back to 30 min for Speeches');
    expect(screen.queryByText(/^Now ends/)).toBeNull();
    expect(screen.getByText('Planned 30 min · ran 47 min')).toBeTruthy();
  });

  it('leaves a line out with its reason and no tick', SLOW, async () => {
    await start('chosen');
    const left = within(screen.getByRole('region', { name: 'Left out' }));
    expect(left.getByText('Sat 7 Nov, 15:30 · Send-off')).toBeTruthy();
    expect(left.getByText(/it starts outside the event’s times/)).toBeTruthy();
    expect(left.queryByRole('checkbox')).toBeNull();
  });

  it('offers no Add when every item is left out', SLOW, async () => {
    await start('allLeftOut');
    expect(screen.getByRole('heading', { name: 'Nothing to add' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Add / })).toBeNull();
  });

  it('adds the ticked items to Schedule and says how many', SLOW, async () => {
    await start('chosen');
    fireEvent.click(tick(/Cake$/));
    press('Add 12 items');
    const title = await screen.findByRole('heading', { level: 1, name: /^Schedule · / }, WAIT);
    await vi.waitFor(() => expect(document.activeElement).toBe(title), WAIT);
    expect(await screen.findByText('12 items added.', {}, WAIT)).toBeTruthy();
    expect(screen.getAllByRole('tab').map((one) => one.textContent)).toEqual([
      'Thu 5 Nov · 3 items',
      'Fri 6 Nov · 8 items',
      'Sat 7 Nov · 1 item',
    ]);
    expect(screen.queryByText('Shown to guests')).toBeNull();
    expect(screen.getAllByText('No owner').length).toBeGreaterThan(0);
  });

  it('opens Schedule on the first day that got an item', SLOW, async () => {
    await start('chosen');
    [/Set up the terrace$/, /Welcome drinks$/, /Fado singers$/].forEach((name) =>
      fireEvent.click(tick(name)),
    );
    press('Add 10 items');
    await screen.findByRole('heading', { level: 1, name: /^Schedule · / }, WAIT);
    const open = screen.getByRole('tab', { selected: true });
    expect(open.textContent).toBe('Fri 6 Nov · 9 items');
    expect(screen.getByRole('button', { name: 'Speeches' })).toBeTruthy();
    expect(screen.queryByText('Nothing scheduled yet')).toBeNull();
  });

  it('keeps the choices when nothing was added, and Add tries again', SLOW, async () => {
    await start('addFails');
    fireEvent.click(tick(/Cake$/));
    press('Add 12 items');
    const alert = await screen.findByRole('alert', {}, WAIT);
    expect(alert.textContent).toBe('Not added. Nothing was changed. Try again.');
    await vi.waitFor(() => expect(document.activeElement).toBe(alert), WAIT);
    press('Add 12 items');
    expect(await screen.findByRole('heading', { name: /^Schedule · / }, WAIT)).toBeTruthy();
  });

  it('does not say nothing changed when no answer came back', SLOW, async () => {
    await start('answerLost');
    press('Add 13 items');
    const alert = await screen.findByRole('alert', {}, WAIT);
    expect(alert.textContent).toBe('Could not confirm whether the items were added. Try again.');
    await vi.waitFor(() => expect(document.activeElement).toBe(alert), WAIT);
    press('Add 13 items');
    expect(await screen.findByRole('heading', { name: /^Schedule · / }, WAIT)).toBeTruthy();
  });

  it.each([
    ['es-ES', RESOURCES.es],
    ['fr-FR', RESOURCES.fr],
    ['pt-BR', RESOURCES.pt],
  ])('reads the signed-in page’s catalogue in %s', SLOW, async (locale, words) => {
    const { scheduleStart, schedule } = words;
    await open(`/start-from?state=noneTicked&locale=${locale}`, scheduleStart.title);
    expect(screen.getByText(scheduleStart.intro)).toBeTruthy();
    expect(screen.getByText(scheduleStart.tickOne)).toBeTruthy();
    expect(screen.getByRole('heading', { level: 4, name: schedule.main })).toBeTruthy();
    expect(screen.queryByText('Main')).toBeNull();
  });

  it('shows the new preview when the earlier schedule changed', SLOW, async () => {
    await start('changesNext');
    expect(screen.queryByText('Group photo')).toBeNull();
    press('Add 13 items');
    expect((await screen.findByRole('alert', {}, WAIT)).textContent).toContain('new preview');
    expect(screen.getByText('Group photo')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add 14 items' })).toBeTruthy();
  });

  it('goes back to Schedule with the reason when someone else added first', SLOW, async () => {
    const router = await start('filledNext');
    press('Add 13 items');
    const alert = await screen.findByRole('alert', {}, WAIT);
    expect(alert.textContent).toContain('Someone else added to this schedule');
    expect(screen.getByRole('heading', { level: 1, name: /^Schedule · / })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Guests seated' })).toBeTruthy();
    expect(router.state.historyAction).toBe('REPLACE');
  });

  it('drops an earlier schedule that can no longer be opened', SLOW, async () => {
    await start('goneNext');
    press('Add 13 items');
    expect((await screen.findByRole('alert', {}, WAIT)).textContent).toContain('Choose another');
    expect(screen.queryByRole('button', { name: /^Rafael/ })).toBeNull();
  });

  it.each([
    ['listFailed', 'The earlier schedules did not load'],
    ['previewFailed', 'This schedule did not load'],
  ])('tries %s again', SLOW, async (state, words) => {
    await start(state);
    expect(screen.getByRole('alert').textContent).toContain(words);
    press('Try again');
    await screen.findByRole('button', { name: /^Rafael/ }, WAIT);
    await vi.waitFor(() => expect(screen.queryByRole('alert')).toBeNull(), WAIT);
  });
});
