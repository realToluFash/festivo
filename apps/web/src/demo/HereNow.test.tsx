import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';

const tested = config();
const AT = '/demo/events/evt-wed-4/seating';
const WAIT = { timeout: 8000 };

async function open(state: string) {
  render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: [`${AT}?state=${state}`] })}
    />,
  );
  await screen.findByRole('heading', { level: 1, name: 'Seating' }, WAIT);
}

const panel = () => within(screen.getByRole('complementary', { name: 'Panel' }));
const group = (name = /^Here now · /u) => screen.queryByRole('region', { name });
const rows = () =>
  within(group()!)
    .getAllByRole('listitem')
    .map((row) => row.querySelector('.st-row-name')?.textContent);
const row = (name: RegExp) => within(group()!).getByRole('button', { name });
const tab = (name: string) => screen.getByRole('tab', { name }).getAttribute('aria-selected');
const said = () =>
  screen
    .getAllByRole('status')
    .map((one) => one.textContent ?? '')
    .join(' | ');
const doorOpens = () => act(() => vi.advanceTimersByTimeAsync(5100));

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  __setConfig({ ...tested, environment: 'development' });
  resetSample();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  __setConfig(tested);
});

describe('Here now on the web', () => {
  it('opens on Seat, earliest first, over the ordinary list whatever people replied', async () => {
    await open('hereNow');

    expect(tab('Seat')).toBe('true');
    expect(group()).toHaveAccessibleName('Here now · 7');
    expect(rows()).toEqual([
      'Hugo Lambert',
      'Kwame Mensah',
      'Guest of Kwame Mensah',
      'Tobi Adeoye',
      'Kemi Bassey',
      'Inês Duarte',
      'Rui Duarte',
    ]);
    expect(row(/Hugo Lambert/u)).toHaveTextContent('Arrived at 17:52');
    fireEvent.change(panel().getByRole('searchbox'), { target: { value: 'Marta' } });
    expect(rows()).toHaveLength(7);
  });

  it('marks the party here, and seats just the one pressed when a table is short', async () => {
    await open('hereNow');
    fireEvent.click(row(/^Kwame Mensah/u));
    expect(row(/^Guest of Kwame/u)).toHaveAttribute('aria-pressed', 'true');
    expect(said()).toContain('Now pick a table for Kwame Mensah and 1 guest.');
    cleanup();

    await open('hereShort');
    fireEvent.click(screen.getByRole('button', { name: 'Seat just Kwame Mensah' }));
    expect(rows()).not.toContain('Kwame Mensah');
    expect(rows()).toContain('Guest of Kwame Mensah');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(rows()[1]).toBe('Kwame Mensah');
  });

  it('keeps Arrange and its focus through the first arrival', async () => {
    await open('hereFirst');
    const arrange = screen.getByRole('tab', { name: 'Arrange' });
    arrange.focus();
    await doorOpens();

    expect(tab('Arrange')).toBe('true');
    expect(arrange).toHaveFocus();
    fireEvent.click(screen.getByRole('tab', { name: 'Seat' }));
    expect(rows()).toEqual(['Kemi Bassey']);
  });

  it('puts a new arrival last and keeps the pick', async () => {
    await open('hereArrives');
    await doorOpens();

    expect(rows().at(-1)).toBe('Sophie Laurent');
    expect(row(/^Kwame Mensah/u)).toHaveAttribute('aria-pressed', 'true');
  });

  it('goes with the last person, and Seat stays', async () => {
    await open('hereLast');
    expect(rows()).toEqual(['Kemi Bassey']);
    await doorOpens();

    expect(group()).toBeNull();
    expect(tab('Seat')).toBe('true');
  });

  it('is read and not pressed offline, and comes back with the connection', async () => {
    await open('hereOffline');

    expect(rows()).toHaveLength(7);
    expect(within(group()!).queryAllByRole('button')).toHaveLength(0);
    for (const one of panel().getAllByRole('button')) expect(one).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /try again/iu }));
    expect(row(/Hugo Lambert/u)).toBeEnabled();
  });

  it.each([
    ['hereTaken', 'Someone just took that seat. Hugo Lambert is still without a seat.', true],
    ['hereHasSeat', 'Kemi Bassey is at Table 7, seat ', false],
    ['hereNotComing', 'Tobi Adeoye is not coming or is off the list', false],
  ])('explains a refusal: %s', async (state, words, picked) => {
    await open(state);

    expect(said()).toContain(words);
    expect(within(group()!).queryAllByRole('button', { pressed: true })).toHaveLength(
      picked ? 1 : 0,
    );
  });

  it('is absent for a member who can only view, and before the day', async () => {
    await open('hereView');
    fireEvent.click(screen.getByRole('tab', { name: 'Seat' }));
    expect(group()).toBeNull();
    cleanup();

    await open('plan');
    expect(tab('Arrange')).toBe('true');
  });

  it.each([
    ['hereEs', 'Ya en el evento · 7'],
    ['hereFr', 'Déjà sur place · 7'],
    ['herePt', 'Já no local · 7'],
  ])('carries the settled heading: %s', async (state, heading) => {
    await open(state);

    expect(screen.getByRole('heading', { level: 2, name: heading })).toBeInTheDocument();
  });
});
