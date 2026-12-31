import {
  type QueueBoardRead,
  type QueuePlaceRead,
  type SectionQueueRead,
  newerBoard,
} from '@soirely/domain';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { type ComponentProps, useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { api } from '../../../api.ts';
import { cssRule, mediaBlock, stylesheet } from '../../../test-styles.ts';
import { SectionQueues } from './SectionQueue.tsx';
import { queueIn, withQueue } from './queueRead.ts';

vi.mock('./useHubTopics.ts', () => ({ useHubTopics: () => {} }));

function place(n: number, more: Partial<QueuePlaceRead> = {}): QueuePlaceRead {
  return {
    key: `table:${n}`,
    kind: 'table',
    name: `Table ${n}`,
    seats: [],
    seated: 8,
    offered: (more.toServe ?? 0) > 0,
    toServe: 0,
    owed: 0,
    owedSince: null,
    served: false,
    trays: [],
    course: { due: 8, served: 0, choice: 0, onTray: 0, kitchen: 0 },
    flags: [],
    ...more,
  };
}

function board(order = [15, 16, 17, 18, 19]): QueueBoardRead {
  const d: Record<number, QueuePlaceRead> = {
    15: place(15, {
      served: true,
      course: { due: 8, served: 8, choice: 0, onTray: 0, kitchen: 0 },
    }),
    16: place(16, {
      trays: [{ id: 'chidi', name: 'Chidi Okafor' }],
      course: { due: 10, served: 3, choice: 0, onTray: 3, kitchen: 0 },
    }),
    17: place(17, {
      toServe: 8,
      flags: [{ allergens: [], allergenOther: null, diet: ['vegan'], dietOther: null }],
    }),
    18: place(18, { toServe: 10, owed: 1, owedSince: '2027-03-06T19:31:00.000Z' }),
    19: place(19, { toServe: 8 }),
  };

  return {
    phase: 'on',
    sections: [
      {
        id: 'd',
        name: 'Section D',
        version: 3,
        ordered: true,
        places: order.map((n) => d[n]!),
        people: [
          {
            id: 's1',
            name: 'Chidi Okafor',
            user: 'u1',
            tray: { table: 'table:16', plates: 3 },
          },
        ],
      },
      {
        id: 'c',
        name: 'Section C',
        version: 1,
        ordered: true,
        places: [place(12, { toServe: 10 })],
        people: [],
      },
      { id: 'e', name: 'Section E', version: 1, ordered: false, places: [], people: [] },
    ],
  };
}

function queue(order: number[], version = 4): SectionQueueRead {
  return {
    section: { id: 'd', name: 'Section D' },
    places: order.map((n) => `table:${n}`),
    version,
    changed: null,
  };
}

let now = [15, 16, 17, 18, 19];

beforeEach(() => {
  vi.restoreAllMocks();
  now = [15, 16, 17, 18, 19];
});

function answers(order: number[], version = 4): SectionQueueRead {
  now = order;

  return queue(order, version);
}

function Queues({ selected, ...props }: Omit<ComponentProps<typeof SectionQueues>, 'onSelect'>) {
  const [chosen, setChosen] = useState<string | null>(null);

  return <SectionQueues {...props} selected={chosen ?? selected} onSelect={setChosen} />;
}

async function show(online = true) {
  const read = vi.spyOn(api, 'queueBoard').mockImplementation(async () => board(now));
  const view = render(<Queues eventId="e1" online={online} selected={null} withList />);
  await screen.findByRole('heading', { level: 2, name: 'Queue' });

  return { read, view };
}

const rows = () =>
  within(screen.getByRole('region', { name: 'Queue' }))
    .getAllByRole('listitem')
    .filter((one) => one.classList.contains('qu-row'));

const said = () => document.querySelector('[aria-live="polite"]')?.textContent;

describe('Before a section’s first order (sc-215894)', () => {
  const nobodyDue = { due: 0, served: 0, choice: 0, onTray: 0, kitchen: 0 };
  const kunle = { id: 'k', name: 'Kunle Ajayi', user: 'k', tray: null };

  async function showing(ordered: boolean, places: QueuePlaceRead[]) {
    vi.spyOn(api, 'queueBoard').mockResolvedValue({
      phase: 'on',
      sections: [{ id: 'a', name: 'Section A', version: 1, ordered, places, people: [kunle] }],
    });
    render(<Queues eventId="e1" online selected={null} withList={false} />);

    return (await screen.findByText('Kunle Ajayi')).closest('.qu-person')?.textContent;
  }

  it('shows a person’s name alone, on a section with tables and on one with none', async () => {
    expect(await showing(false, [place(1, { course: nobodyDue })])).toBe('KAKunle Ajayi');
    cleanup();
    expect(await showing(false, [])).toBe('KAKunle Ajayi');
  });

  it('says Nobody left to serve once the section has had an order', async () => {
    expect(await showing(true, [place(1, { course: nobodyDue })])).toBe(
      'KAKunle AjayiNobody left to serve',
    );
  });

  it('gives a table with nobody due no line, or only its owed plate', async () => {
    await showing(true, [
      place(1, { course: nobodyDue }),
      place(2, { course: nobodyDue, owed: 1 }),
      place(3),
    ]);

    expect(
      rows().map((one) => one.querySelector('.qu-meta')?.textContent?.replaceAll('\u00A0', ' ')),
    ).toEqual([undefined, '1 owed', '0 of 8 served']);
  });

  it('holds a row and a person at their heights with no line under the name', () => {
    const css = stylesheet(import.meta.dirname, 'queue.css');
    expect(cssRule('.qu-person', css)).toContain('min-height: var(--sizeHit);');
    expect(cssRule('.qu-row', css)).toContain(
      'min-height: calc(var(--sizeHit) + 2 * var(--spaceMd));',
    );
  });
});

describe('A section’s Queue (sc-36033)', () => {
  it('numbers each place, as a number and words, with its tags and its line', async () => {
    await show();

    expect(rows().map((one) => one.querySelector('.qu-n')?.textContent)).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
    ]);
    const [first, second, third, fourth] = rows();
    expect(first!.textContent).toContain('1 of 5.');
    expect(within(first!).getByText('Served')).toBeTruthy();
    expect(within(second!).getByText('Now · Chidi’s tray')).toBeTruthy();
    expect(within(second!).getByText('3 of 10 served · 3 on a tray')).toBeTruthy();
    expect(within(third!).getByText('Up next')).toBeTruthy();
    expect(third!.querySelector('.qu-n')?.hasAttribute('data-next')).toBe(true);
    expect(within(third!).getByText('1 flagged')).toBeTruthy();
    expect(within(third!).getByText('1 flagged guest still to serve')).toBeTruthy();
    expect(within(fourth!).getByText('Owed · goes first')).toBeTruthy();
    expect(screen.getByText('Serving Table 16 · 3 plates')).toBeTruthy();
    expect(screen.getByText('Chidi Okafor · 5 tables', { selector: 'p' })).toBeTruthy();
  });

  it('ends the queue without the controls that cannot act, leaving their slots', async () => {
    await show();
    const [first, , , , last] = rows();

    expect(within(first!).queryByRole('button', { name: 'Bring Table 15 forward' })).toBeNull();
    expect(within(first!).queryByRole('button', { name: 'Move Table 15 up' })).toBeNull();
    expect(within(first!).getByRole('button', { name: 'Move Table 15 down' })).toBeTruthy();
    expect(first!.querySelectorAll('.qu-gap')).toHaveLength(2);
    expect(within(last!).queryByRole('button', { name: 'Move Table 19 down' })).toBeNull();
    expect(within(last!).getByRole('button', { name: 'Bring Table 19 forward' })).toBeTruthy();
    expect(last!.querySelectorAll('.qu-gap')).toHaveLength(1);
  });

  it('draws one table with none of the three and no Build the queue, and no Queue with no tables', async () => {
    await show();

    fireEvent.click(screen.getByRole('button', { name: /^Section C/u }));
    expect(rows()).toHaveLength(1);
    expect(rows()[0]!.querySelectorAll('button, .qu-gap')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Build the queue' })).toBeNull();
    expect(screen.getByText('Nobody on Section C')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^Section E/u }));
    expect(screen.queryByRole('heading', { name: 'Queue' })).toBeNull();
    expect(
      screen.getByText(
        'No tables in Section E yet. A table added to it joins the end of its queue.',
      ),
    ).toBeTruthy();
  });

  it('sends a move at once, announces it and keeps focus on the table', async () => {
    await show();
    const moved = vi.spyOn(api, 'moveQueueTable').mockResolvedValue(answers([15, 17, 16, 18, 19]));

    fireEvent.click(screen.getByRole('button', { name: 'Move Table 17 up' }));

    await waitFor(() => expect(said()).toBe('Table 17 moved to 2 of 5'));
    expect(moved).toHaveBeenCalledWith('e1', 'd', 'table:17', 'up');
    expect(rows()[1]!.textContent).toContain('Table 17');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Move Table 17 up' }));
  });

  it('moves focus to the table’s next control still drawn once it is first', async () => {
    await show();
    vi.spyOn(api, 'moveQueueTable').mockResolvedValue(answers([18, 15, 16, 17, 19]));

    fireEvent.click(screen.getByRole('button', { name: 'Bring Table 18 forward' }));

    await waitFor(() => expect(said()).toBe('Table 18 moved to 1 of 5'));
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'Move Table 18 down' }),
      ),
    );
  });

  it('says where the table is when another lead already made the move', async () => {
    await show();
    vi.spyOn(api, 'moveQueueTable').mockResolvedValue(answers([19, 15, 16, 17, 18], 5));

    fireEvent.click(screen.getByRole('button', { name: 'Move Table 19 up' }));

    await waitFor(() => expect(said()).toBe('Table 19 moved to 1 of 5'));
    expect(rows()[0]!.textContent).toContain('Table 19');
  });

  it('refuses a change offline under the heading, and clears it when the connection is back', async () => {
    const { view } = await show(false);
    const moved = vi.spyOn(api, 'moveQueueTable');

    fireEvent.click(screen.getByRole('button', { name: 'Move Table 17 up' }));

    expect(screen.getByRole('alert').textContent).toBe('Changing the queue needs a connection.');
    expect(moved).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Build the queue' }));
    expect(screen.queryByRole('button', { name: /not placed yet/u })).toBeNull();

    view.rerender(<Queues eventId="e1" online selected={null} withList />);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('saves a built queue in the order picked, the rest after, at the version it was built from', async () => {
    await show();
    const save = vi
      .spyOn(api, 'saveQueue')
      .mockResolvedValue({ kind: 'saved', queue: answers([19, 18, 15, 16, 17]) });

    fireEvent.click(screen.getByRole('button', { name: 'Build the queue' }));
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'Table 15, not placed yet' }),
      ),
    );
    const off = screen.getByRole('button', { name: 'Tap a table to start' });
    expect(off.getAttribute('aria-disabled')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'Table 19, not placed yet' }));
    fireEvent.click(screen.getByRole('button', { name: 'Table 18, not placed yet' }));
    expect(screen.getByText('Then Table 15, Table 16 and Table 17, as they are now.')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Table 18, number 2 in the new queue' }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Save the queue · Table 19 first' }));

    await waitFor(() => expect(said()).toBe('Section D queue saved · Table 19 is next'));
    expect(save).toHaveBeenCalledWith(
      'e1',
      'd',
      ['table:19', 'table:18', 'table:15', 'table:16', 'table:17'],
      3,
    );
    expect(rows()[0]!.textContent).toContain('Table 19');
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Build the queue' })),
    );
  });

  it('names as next the first table Next offers, though its only plate waits for a choice (sc-148469)', async () => {
    const read = board();
    read.sections[0]!.places = read.sections[0]!.places.map((one) =>
      one.key === 'table:19'
        ? {
            ...one,
            offered: true,
            toServe: 0,
            course: { due: 8, served: 7, choice: 1, onTray: 0, kitchen: 0 },
          }
        : one,
    );
    vi.spyOn(api, 'queueBoard').mockResolvedValue(read);
    vi.spyOn(api, 'saveQueue').mockResolvedValue({
      kind: 'saved',
      queue: queue([19, 18, 15, 16, 17]),
    });
    render(<Queues eventId="e1" online selected={null} withList />);

    fireEvent.click(await screen.findByRole('button', { name: 'Build the queue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Table 19, not placed yet' }));
    fireEvent.click(screen.getByRole('button', { name: 'Table 18, not placed yet' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save the queue · Table 19 first' }));

    await waitFor(() => expect(said()).toBe('Section D queue saved · Table 19 is next'));
  });

  it('says every table has its place, and Cancel leaves the queue as it was', async () => {
    await show();
    const save = vi.spyOn(api, 'saveQueue');

    fireEvent.click(screen.getByRole('button', { name: 'Build the queue' }));
    for (const n of [19, 18, 17, 16, 15])
      fireEvent.click(screen.getByRole('button', { name: `Table ${n}, not placed yet` }));
    expect(screen.getByText('Every table has its place.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(save).not.toHaveBeenCalled();
    expect(rows()[0]!.textContent).toContain('Table 15');
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Build the queue' })),
    );
  });

  it('shows the queue as it now is and who changed it on a 412, until another section is picked', async () => {
    await show();
    vi.spyOn(api, 'saveQueue').mockResolvedValue({
      kind: 'changed',
      queue: answers([17, 15, 16, 18, 19], 5),
      by: 'Tobi Adeyemi',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Build the queue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Table 19, not placed yet' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save the queue · Table 19 first' }));
    });

    expect(screen.getByRole('alert').textContent).toBe(
      'Tobi Adeyemi changed this queue while you were building it.',
    );
    expect(rows().map((one) => one.querySelector('strong')?.textContent)).toEqual([
      'Table 17',
      'Table 15',
      'Table 16',
      'Table 18',
      'Table 19',
    ]);

    fireEvent.click(screen.getByRole('button', { name: /^Section C/u }));
    fireEvent.click(screen.getByRole('button', { name: /^Section D/u }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows the section How it’s going picked, the first with tables when none is, and lists none itself', async () => {
    vi.spyOn(api, 'queueBoard').mockImplementation(async () => {
      const read = board(now);

      return { ...read, sections: [read.sections[2]!, ...read.sections.slice(0, 2)] };
    });
    const view = render(<Queues eventId="e1" online selected={null} withList={false} />);

    expect(await screen.findByRole('heading', { level: 2, name: 'Section D' })).toBeTruthy();
    expect(screen.queryByRole('navigation')).toBeNull();

    view.rerender(<Queues eventId="e1" online selected="c" withList={false} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Section C' })).toBeTruthy();
  });

  it('says a failed move and a failed save under the heading', async () => {
    await show();
    vi.spyOn(api, 'moveQueueTable').mockRejectedValue(new Error('down'));
    vi.spyOn(api, 'saveQueue').mockRejectedValue(new Error('down'));

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Move Table 17 up' }));
    });
    expect(screen.getByRole('alert').textContent).toBe('Not moved. Try again in a moment.');

    fireEvent.click(screen.getByRole('button', { name: 'Build the queue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Table 19, not placed yet' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save the queue · Table 19 first' }));
    });
    expect(screen.getByRole('alert').textContent).toBe('Not saved. Try again in a moment.');
  });

  it('says the queue did not load in its place, and reads it again on Try again', async () => {
    const read = vi.spyOn(api, 'queueBoard').mockRejectedValue(new Error('down'));
    render(<Queues eventId="e1" online selected={null} withList={false} />);

    expect((await screen.findByRole('alert')).textContent).toContain(
      'The queue did not load. Try again in a moment.',
    );
    read.mockImplementation(async () => board(now));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('heading', { level: 2, name: 'Queue' })).toBeTruthy();
  });
});

describe('the queue board as reads and answers land (sc-36033)', () => {
  it('takes another lead’s move from the message that carries it, with no read after', () => {
    const moved = queue([15, 16, 17, 18, 19]);

    expect(queueIn({ type: 'queue', queue: moved })).toEqual(moved);
    expect(queueIn({ course: 'c1', patch: [] })).toBeNull();
    expect(queueIn({ type: 'room', room: { queue: 1 } })).toBeNull();
    expect(queueIn(null)).toBeNull();
  });

  it('keeps a newer order when an older read lands after it', () => {
    const now = withQueue(board(), queue([19, 18, 17, 16, 15]));
    const older = newerBoard(now, board());

    expect(older.sections[0]?.places[0]?.key).toBe('table:19');
    expect(older.sections[1]).toEqual(board().sections[1]);
  });

  it('keeps a newer order when an older answer lands after it', () => {
    const now = board([19, 18, 17, 16, 15]);
    now.sections[0]!.version = 5;

    expect(withQueue(now, queue([15, 16, 17, 18, 19])).sections[0]?.places[0]?.key).toBe(
      'table:19',
    );
  });
});

describe('Queue in a narrow desk window (sc-156471)', () => {
  const sheet = stylesheet(import.meta.dirname, 'queue.css');
  const desk = mediaBlock('(width > 40rem)', sheet);

  it('wraps a row by its column, the moves under the words at its right edge', () => {
    expect(cssRule('.qu-row', desk)).toContain('flex-wrap: wrap;');
    expect(cssRule('.qu-row > .qu-what', desk)).toContain(
      'flex: 1 1 min(15rem, 100% - 32px - var(--spacePillEnd));',
    );
    expect(cssRule('.qu-controls', desk)).toContain('margin-left: auto;');
  });

  it('keeps a tag inside its card, wrapped at a space', () => {
    const tag = cssRule('.qu-tag', desk);
    expect(tag).toContain('max-width: 100%;');
    expect(tag).toContain('white-space: normal;');
    expect(tag).toContain('overflow-wrap: normal;');
  });

  it('leaves the phone’s row as it was', () => {
    expect(cssRule('.qu-row', mediaBlock('(width <= 40rem)', sheet)).trim()).toBe(
      'align-items: flex-start;',
    );
    expect(cssRule('.qu-row', sheet)).not.toContain('flex-wrap');
  });
});
