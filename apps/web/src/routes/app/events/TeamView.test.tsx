import type { TeamRead } from '@soirely/api-client';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { api } from '../../../api.ts';
import { TeamView } from './TeamView.tsx';

vi.mock('./useHubTopics.ts', () => ({ useHubTopics: () => {} }));

const D = { id: 'd', name: 'Section D' };
const GRILL = { id: 'grill', name: 'Grill' };

function team(): TeamRead {
  return {
    places: [
      {
        id: 'd',
        kind: 'section',
        name: 'Section D',
        people: [{ id: 'grace', name: 'Grace Udo', you: false, stations: [D] }],
      },
      { id: 'e', kind: 'section', name: 'Section E', people: [] },
      { id: 'grill', kind: 'kitchen', name: 'Grill', people: [] },
    ],
    here: [
      {
        id: 'grace',
        name: 'Grace Udo',
        you: false,
        stations: [D],
        works: ['section'],
        tray: { table: 'Table 16' },
      },
      {
        id: 'ike',
        name: 'Ike Obi',
        you: false,
        stations: [],
        works: ['section', 'kitchen'],
        tray: null,
      },
    ],
  };
}

beforeEach(() => {
  vi.restoreAllMocks();
});

describe('Team (sc-36034)', () => {
  it('lists the sections, then the kitchen, each with who is on it', async () => {
    vi.spyOn(api, 'team').mockResolvedValue(team());
    render(<TeamView eventId="e1" online opens={null} />);

    const sections = await screen.findByRole('region', { name: 'Sections' });
    expect(within(sections).getByText('Grace Udo')).toBeTruthy();
    expect(within(sections).getByText('Nobody on Section E')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Kitchen' })).toBeTruthy();
  });

  it('counts one place and one person in the singular', async () => {
    const one = team();
    vi.spyOn(api, 'team').mockResolvedValue({ ...one, places: one.places.slice(0, 1) });
    render(<TeamView eventId="e1" online opens={null} />);

    expect(await screen.findByText('1 place · 1 person on them')).toBeTruthy();
  });

  it('offers those in Here who can work the place, no station first, As well by default', async () => {
    vi.spyOn(api, 'team').mockResolvedValue(team());
    const moved = vi.spyOn(api, 'moveOnTeam').mockResolvedValue({ kind: 'moved', team: team() });
    render(<TeamView eventId="e1" online opens={null} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Move someone to Section E' }));
    const radios = screen.getAllByRole('radio');
    expect(radios.map((one) => one.closest('label')?.textContent)).toEqual([
      expect.stringContaining('Ike Obi'),
      expect.stringContaining('Grace Udo'),
    ]);

    fireEvent.click(radios[1]!);
    expect(screen.getByRole('radio', { name: 'As well' }).getAttribute('aria-checked')).toBe(
      'true',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Put Grace Udo on Section E' }));

    await waitFor(() =>
      expect(moved).toHaveBeenCalledWith('e1', {
        person: 'grace',
        station: 'e',
        instead: false,
        seen: ['d'],
      }),
    );
  });

  it('moves someone on no station without the question', async () => {
    vi.spyOn(api, 'team').mockResolvedValue(team());
    const moved = vi.spyOn(api, 'moveOnTeam').mockResolvedValue({ kind: 'moved', team: team() });
    render(<TeamView eventId="e1" online opens={null} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Move someone to Grill' }));
    fireEvent.click(screen.getByRole('radio', { name: /Ike Obi/u }));
    expect(screen.queryByRole('radio', { name: 'As well' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Put Ike Obi on Grill' }));

    await waitFor(() =>
      expect(moved).toHaveBeenCalledWith('e1', {
        person: 'ike',
        station: 'grill',
        instead: null,
        seen: [],
      }),
    );
  });

  it('says what Instead leaves empty, and that Grace keeps the tray she started', async () => {
    vi.spyOn(api, 'team').mockResolvedValue(team());
    render(<TeamView eventId="e1" online opens={null} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Move someone to Section E' }));
    fireEvent.click(screen.getByRole('radio', { name: /Grace Udo/u }));
    fireEvent.click(screen.getByRole('radio', { name: 'Instead' }));

    expect(screen.getByText('Leaves Section D with nobody.')).toBeTruthy();
    expect(
      screen.getByText(
        'Grace finishes the tray already out to Table 16. Their next tray comes from Section E.',
      ),
    ).toBeTruthy();
  });

  it('tells the lead who moved the person first, and moves nobody', async () => {
    vi.spyOn(api, 'team').mockResolvedValue(team());
    vi.spyOn(api, 'moveOnTeam').mockResolvedValue({
      kind: 'beaten',
      by: 'Ada Bello',
      stations: [GRILL],
    });
    const focused = vi.spyOn(HTMLElement.prototype, 'focus');
    const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView');
    render(<TeamView eventId="e1" online opens={null} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Move someone to Section E' }));
    fireEvent.click(screen.getByRole('radio', { name: /Grace Udo/u }));
    fireEvent.click(screen.getByRole('button', { name: 'Put Grace Udo on Section E' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Grace Udo wasn’t moved');
    expect(alert.textContent).toContain('Ada Bello has just put Grace Udo on Grill.');

    const move = screen.getByRole('button', { name: 'Move someone to Section E' });
    await waitFor(() => {
      expect(document.activeElement).toBe(move);
      expect(focused.mock.contexts.at(-1)).toBe(move);
      expect(focused).toHaveBeenLastCalledWith({ preventScroll: true });
      expect(scrolled.mock.contexts).toEqual([alert]);
      expect(scrolled).toHaveBeenCalledWith({ block: 'nearest' });
      expect(scrolled.mock.invocationCallOrder[0]).toBeGreaterThan(
        focused.mock.invocationCallOrder.at(-1) ?? Infinity,
      );
    });
  });

  it('with no connection opens nothing and says a move needs one', async () => {
    vi.spyOn(api, 'team').mockResolvedValue(team());
    const moved = vi.spyOn(api, 'moveOnTeam');
    render(<TeamView eventId="e1" online={false} opens={null} />);

    const move = await screen.findByRole('button', { name: 'Move someone to Section E' });
    expect(move.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(move);

    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.getAllByText('Needs a connection to move anyone.').length).toBeGreaterThan(0);
    expect(moved).not.toHaveBeenCalled();
  });

  it('opens from an alert on its place, with focus on its Move control', async () => {
    vi.spyOn(api, 'team').mockResolvedValue(team());
    render(<TeamView eventId="e1" online opens={{ place: 'e', at: 1 }} />);

    const move = await screen.findByRole('button', { name: 'Move someone to Section E' });
    await waitFor(() => expect(document.activeElement).toBe(move));
    expect(move.closest('li')?.hasAttribute('data-open')).toBe(true);
  });
});
