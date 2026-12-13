import type { Freshness, RunOutPanelRead } from '@soirely/domain';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { api } from '../../../api.ts';
import { RunOutPanel } from './RunOutPanel.tsx';

const FLAGS = { allergens: [], allergenOther: null, diet: [], dietOther: null };

function guest(id: string, name: string, askedAt: string | null = null) {
  return {
    guestId: id,
    name,
    table: { key: 'table:14', name: 'Table 14' },
    seat: '1',
    flags: FLAGS,
    has: ['rice'],
    refused: {},
    askedAt,
  };
}

function panel(over: Partial<RunOutPanelRead> = {}): RunOutPanelRead {
  return {
    item: {
      key: 'chicken',
      name: 'Chicken',
      course: { id: 'main', name: 'Mains' },
      station: { id: 'g', name: 'Grill' },
    },
    runOut: { at: '2027-03-06T19:20:00.000Z', by: { id: 'u', name: 'Chef Ade' } },
    standing: null,
    choices: [{ key: 'beef', name: 'Beef', covers: 2 }],
    without: { covers: 2 },
    ask: { covers: 2 },
    asking: null,
    waiting: [guest('tb', 'Tunde Bakare'), guest('ya', 'Yemi Alabi')],
    changed: [],
    ...over,
  };
}

const FRESH: Freshness = { state: 'connected', asOf: new Date('2027-03-06T19:20:00.000Z') };

function show(read: RunOutPanelRead, online = true) {
  vi.spyOn(api, 'runOutChoices').mockResolvedValue(read);

  return render(
    <RunOutPanel
      eventId="e1"
      target={{ course: 'main', item: 'chicken', name: 'Chicken' }}
      online={online}
      freshness={FRESH}
      onClose={vi.fn()}
      onChanged={vi.fn()}
      onAvailable={vi.fn()}
    />,
  );
}

beforeEach(() => vi.restoreAllMocks());

describe('Asking each guest at their table (sc-59426)', () => {
  it('offers Ask each guest last and confirms it for the guests not asked yet', async () => {
    show(panel());
    const ask = await screen.findByRole('button', { name: 'Ask each guest' });
    const bulk = within(screen.getByRole('region', { name: 'Everyone at once' }))
      .getAllByRole('button')
      .map((one) => one.textContent);
    expect(bulk.at(-1)).toBe('Ask each guest');

    const send = vi.spyOn(api, 'askRunOut').mockResolvedValue({ asked: 2, service: null });
    fireEvent.click(ask);
    const dialog = screen.getByRole('alertdialog', { name: 'Ask 2 guests at their tables?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ask each guest' }));
    await waitFor(() =>
      expect(send).toHaveBeenCalledWith(
        'e1',
        'main',
        { item: 'chicken', guest: null },
        expect.any(String),
      ),
    );
  });

  it('asks guests still to come when nobody is left to ask', async () => {
    show(panel({ ask: { covers: 0 } }));
    fireEvent.click(await screen.findByRole('button', { name: 'Ask each guest' }));
    expect(
      screen.getByRole('alertdialog', { name: 'Ask guests still to come at their tables?' }),
    ).toBeTruthy();
  });

  it('shows a standing ask as a line with its words and no button', async () => {
    show(
      panel({
        standing: { with: null, ask: true, at: '2027-03-06T19:21:00.000Z', by: null },
        ask: { covers: 0 },
      }),
    );
    await screen.findByText('Applies to guests still to come');
    expect(screen.queryByRole('button', { name: 'Ask each guest' })).toBeNull();
    expect(screen.getByText('Ask each guest').tagName).toBe('STRONG');
    expect(screen.getByRole('button', { name: 'Serve without Chicken' })).toBeTruthy();
  });

  it('asks one guest with no confirmation, and an asked guest reads Asking at the table', async () => {
    show(
      panel({
        waiting: [
          guest('tb', 'Tunde Bakare', '2027-03-06T19:21:00.000Z'),
          guest('ya', 'Yemi Alabi'),
        ],
      }),
    );
    await screen.findByText('Asking at the table');
    expect(screen.queryByRole('button', { name: 'Ask Tunde Bakare' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Choose for Tunde Bakare' })).toBeTruthy();

    const send = vi.spyOn(api, 'askRunOut').mockResolvedValue({ asked: 1, service: null });
    fireEvent.click(screen.getByRole('button', { name: 'Ask Yemi Alabi' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await waitFor(() =>
      expect(send).toHaveBeenCalledWith(
        'e1',
        'main',
        { item: 'chicken', guest: 'ya' },
        expect.any(String),
      ),
    );
  });

  it('reads how many of those asked have chosen, only while anyone is asked', async () => {
    const { unmount } = show(panel());
    await screen.findByRole('button', { name: 'Ask each guest' });
    expect(screen.queryByText(/have chosen at the table/u)).toBeNull();
    unmount();

    show(panel({ asking: { chosen: 1, asked: 9 } }));
    expect(await screen.findByText('1 of 9 guests have chosen at the table')).toBeTruthy();
  });

  it('says asked guests stay asked on a Serve confirmation while anyone is asked', async () => {
    show(
      panel({
        waiting: [
          guest('tb', 'Tunde Bakare', '2027-03-06T19:21:00.000Z'),
          guest('ya', 'Yemi Alabi'),
        ],
        choices: [{ key: 'beef', name: 'Beef', covers: 1 }],
      }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Serve Beef' }));
    const dialog = screen.getByRole('alertdialog', {
      name: 'Serve Beef to 1 guest instead of Chicken?',
    });
    expect(dialog.getAttribute('aria-describedby')).toBe('rout-confirm-note');
    expect(
      within(dialog).getByText('Guests already asked at their tables stay asked'),
    ).toBeTruthy();
  });

  it('refuses asking with no connection and keeps nothing', async () => {
    const send = vi.spyOn(api, 'askRunOut');
    show(panel(), false);
    fireEvent.click(await screen.findByRole('button', { name: 'Ask Tunde Bakare' }));
    expect(screen.getByRole('alert').textContent).toBe(
      'Needs a connection to ask. Nothing is kept to send later.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Ask each guest' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(send).not.toHaveBeenCalled();
  });
});
