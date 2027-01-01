import { ApiError } from '@soirely/api-client';
import type { HowItsGoingRead } from '@soirely/domain';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { api } from '../../../api.ts';
import { cssRule, mediaBlock, stylesheet } from '../../../test-styles.ts';
import { HowItsGoing } from './HowItsGoing.tsx';

const read = vi.hoisted(() => ({ now: null as unknown, again: vi.fn() }));

vi.mock('./howItsGoingRead.ts', async (original) => ({
  ...(await original<typeof import('./howItsGoingRead.ts')>()),
  useHowItsGoing: () => ({ seen: { kind: 'shown', read: read.now }, readAgain: read.again }),
}));

const SINCE = '2027-03-06T19:20:00.000Z';

function going(): HowItsGoingRead {
  return {
    phase: 'on',
    course: { id: 'main', name: 'Mains' },
    counts: { due: 10, served: 4, onTray: 2, kitchen: 1, choice: 0, toServe: 3, notHere: 2 },
    sections: [
      {
        id: 'c',
        name: 'Section C',
        people: 0,
        due: 3,
        served: 0,
        toServe: 3,
        behind: true,
        leftEach: null,
        waiters: [],
      },
      {
        id: 'a',
        name: 'Section A',
        people: 2,
        due: 7,
        served: 4,
        toServe: 0,
        behind: false,
        leftEach: 1,
        waiters: [
          {
            id: 's1',
            name: 'Kunle Ajayi',
            user: 'u1',
            trays: [
              {
                id: 't9',
                table: 'table:9',
                plates: 2,
                stage: 'checked',
                paused: false,
                waiter: { id: 'u1', name: 'Kunle Ajayi' },
                expected: { p1: 'checked', p2: 'checked' },
              },
            ],
          },
          { id: 's2', name: 'Bisi Lawal', user: 'u2', trays: [] },
        ],
      },
    ],
    kitchen: [
      {
        key: 'fish',
        name: 'Grilled fish',
        station: { id: 'g', name: 'Grill' },
        people: [],
        state: 'preparing',
        readyIn: null,
        waiting: 1,
        heldUp: 18,
        course: null,
        runOut: null,
      },
      {
        key: 'bread',
        name: 'Bread',
        station: null,
        people: [],
        state: 'ready',
        readyIn: null,
        waiting: 0,
        heldUp: null,
        course: null,
        runOut: null,
      },
    ],
    alerts: [
      {
        kind: 'paused',
        id: 'paused:t9',
        table: 'table:9',
        tray: 't9',
        waiter: { id: 'u1', name: 'Kunle Ajayi' },
        pausedBy: { id: 'lead', name: 'Ifeoma Nduka' },
        since: SINCE,
      },
      { kind: 'nobody', id: 'nobody:c', section: { id: 'c', name: 'Section C' }, since: SINCE },
      {
        kind: 'behind',
        id: 'behind:c',
        table: 'table:12',
        section: { id: 'c', name: 'Section C' },
        wait: 24,
        since: SINCE,
      },
    ],
    earlier: [{ course: { id: 'starter', name: 'Starters' }, served: 10, due: 10, minutes: 22 }],
    tables: [
      { key: 'table:9', kind: 'table', name: 'Table 9', seats: [], section: 'a' },
      { key: 'table:12', kind: 'table', name: 'Table 12', seats: [], section: 'c' },
    ],
  };
}

beforeEach(() => {
  read.now = going();
  read.again.mockReset();
  vi.restoreAllMocks();
});

const show = (online = true, onGoToTable = vi.fn()) =>
  render(<HowItsGoing eventId="e1" online={online} onGoToTable={onGoToTable} onChoose={vi.fn()} />);

describe('How it’s going (sc-34107)', () => {
  it('reads the course line, the four counts and Not here yet as the API worked them out', () => {
    show();

    expect(
      screen.getByRole('heading', { level: 2, name: '4 of 10 guests have had Mains' }),
    ).toBeTruthy();
    const counts = screen
      .getAllByRole('listitem')
      .filter((one) => one.classList.contains('hg-count'));
    expect(counts.map((one) => one.textContent)).toEqual([
      'On a tray2',
      'Waiting on the kitchen1',
      'To serve3',
      'Served4',
    ]);
    expect(screen.getByText('Not here yet').nextSibling?.textContent).toBe('2');
  });

  it('lists the sections in the API’s order, nobody on it first, with each waiter’s line', () => {
    show();

    expect(screen.getByText('Section C')).toBeTruthy();
    expect(screen.getByText('Nobody on it', { selector: '.hg-chip' })).toBeTruthy();
    expect(screen.getAllByText('C', { selector: '.hg-tile' })).toHaveLength(1);
    expect(screen.getByText('Section A · 2 people')).toBeTruthy();
    expect(screen.getByText('1 left each')).toBeTruthy();
    expect(screen.getByText('Kunle Ajayi · Table 9 · 2 plates · Checked')).toBeTruthy();
    expect(screen.getByText('Bisi Lawal · No tray')).toBeTruthy();
  });

  it('leaves out a section’s counts while nobody is due there, and keeps its name, people and order (sc-223966)', () => {
    const [c, a] = going().sections;
    const words = () =>
      [...document.querySelectorAll('.hg-section')].map((row) => [
        row.querySelector('.hg-title')?.textContent,
        row.querySelector('.hg-meta')?.textContent ?? null,
        row.querySelector('.hg-left')?.textContent ?? null,
      ]);
    const showing = (sections: HowItsGoingRead['sections']) => {
      read.now = { ...going(), sections };

      return <HowItsGoing eventId="e1" online onGoToTable={vi.fn()} onChoose={vi.fn()} />;
    };
    const quiet = { due: 0, served: 0, toServe: 0, behind: false };

    const { rerender } = render(
      showing([
        { ...c!, due: 8, served: 0 },
        { ...a!, due: 8, served: 8, leftEach: 0 },
      ]),
    );
    expect(words()).toEqual([
      ['Section CNobody on itBehind', '0 of 8', null],
      ['Section A · 2 people', '8 of 8', '0 left each'],
    ]);

    rerender(
      showing([
        { ...c!, ...quiet },
        { ...a!, ...quiet, leftEach: 0 },
      ]),
    );
    expect(words()).toEqual([
      ['Section CNobody on it', null, null],
      ['Section A · 2 people', null, null],
    ]);
    expect(screen.getByText('Bisi Lawal · No tray')).toBeTruthy();
  });

  it('lists each finished course under Earlier courses, and draws no card before one has finished', () => {
    const { unmount } = show();

    expect(screen.getByRole('region', { name: 'Earlier courses' })).toBeTruthy();
    expect(screen.getByText('Starters · 10 of 10 served · 22 min')).toBeTruthy();

    unmount();
    read.now = { ...going(), earlier: [] };
    const { container } = show();

    expect(screen.queryByRole('heading', { name: 'Earlier courses' })).toBeNull();
    expect(container.querySelector('.hg-grid')?.hasAttribute('data-first')).toBe(true);
  });

  it('says Held up with its minutes, and lists an item no station dishes under No station', () => {
    show();

    expect(screen.getByText('Grilled fish · Grill · Nobody on Grill')).toBeTruthy();
    expect(screen.getByText('Held up · 18 min')).toBeTruthy();
    expect(screen.getByText('1 waiting')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'No station' })).toBeTruthy();
  });

  it('gives each alert its one button, and none to Team’s until Team lands', () => {
    const onGoToTable = vi.fn();
    show(true, onGoToTable);
    const alerts = within(screen.getByRole('region', { name: 'Alerts' })).getAllByRole('listitem');

    expect(within(alerts[0]!).getByRole('button').textContent).toBe('Give to…');
    expect(within(alerts[1]!).queryByRole('button')).toBeNull();
    fireEvent.click(within(alerts[2]!).getByRole('button', { name: 'Go to table' }));
    expect(onGoToTable).toHaveBeenCalledWith(expect.objectContaining({ table: 'table:12' }));
  });

  it('names nobody in a paused alert once the waiter is erased, and keeps the table and who paused it', () => {
    const now = going();
    read.now = {
      ...now,
      alerts: now.alerts.map((one) => (one.kind === 'paused' ? { ...one, waiter: null } : one)),
    };
    show();
    const alerts = within(screen.getByRole('region', { name: 'Alerts' }));

    expect(alerts.getByText('The tray is paused')).toBeTruthy();
    expect(alerts.getByText('Table 9 · paused by Ifeoma Nduka')).toBeTruthy();
  });

  it('pauses a tray at once, with its waiter and every plate on it as the lead saw them', async () => {
    const pause = vi.spyOn(api, 'leadPauseTray').mockResolvedValue();
    show();

    fireEvent.click(screen.getByRole('button', { name: 'Pause Kunle Ajayi’s tray for Table 9' }));

    await waitFor(() =>
      expect(pause).toHaveBeenCalledWith(
        'e1',
        't9',
        'u1',
        { plates: { p1: 'checked', p2: 'checked' } },
        expect.any(String),
      ),
    );
    expect(await screen.findByText('Kunle Ajayi’s tray for Table 9 is paused.')).toBeTruthy();
  });

  it('refuses the pause and Give to… offline, and keeps nothing to send', () => {
    const pause = vi.spyOn(api, 'leadPauseTray');
    show(false);

    fireEvent.click(screen.getByRole('button', { name: 'Pause Kunle Ajayi’s tray for Table 9' }));
    fireEvent.click(screen.getByRole('button', { name: 'Give to…' }));

    expect(pause).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe(
      'Pausing a tray and Give to… need a connection. Nothing is kept to send later.',
    );
  });

  it('drops the offline line once back online, with nothing sent, and sends the next press', async () => {
    const pause = vi.spyOn(api, 'leadPauseTray').mockResolvedValue();
    const { rerender, container } = show(false);
    const view = (online: boolean) => (
      <HowItsGoing eventId="e1" online={online} onGoToTable={vi.fn()} onChoose={vi.fn()} />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Pause Kunle Ajayi’s tray for Table 9' }));
    expect(container.querySelector('.hg-refused')?.textContent).toMatch(/need a connection/u);
    rerender(view(true));

    expect(container.querySelector('.hg-refused')).toBeNull();
    expect(pause).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Pause Kunle Ajayi’s tray for Table 9' }));
    await waitFor(() => expect(pause).toHaveBeenCalledTimes(1));
  });

  it('keeps a refused give’s line when the connection comes back', async () => {
    vi.spyOn(api, 'giveServiceTray').mockRejectedValue(
      new ApiError({
        type: 'https://soirely.com/errors/tray_given',
        title: 'Grace Udo has this tray now.',
        status: 409,
        waiter: { id: 'u3', name: 'Grace Udo' },
        givenBy: null,
      } as never),
    );
    const { rerender } = show();

    fireEvent.click(screen.getByRole('button', { name: 'Give to…' }));
    fireEvent.click(screen.getByRole('button', { name: /Bisi Lawal/u }));
    expect((await screen.findAllByText('Grace Udo has this tray now.')).length).toBeGreaterThan(0);
    rerender(<HowItsGoing eventId="e1" online={false} onGoToTable={vi.fn()} onChoose={vi.fn()} />);
    rerender(<HowItsGoing eventId="e1" online onGoToTable={vi.fn()} onChoose={vi.fn()} />);

    expect(screen.getAllByText('Grace Udo has this tray now.').length).toBeGreaterThan(0);
  });

  it('gives the paused tray to a waiter on its section by name', async () => {
    const give = vi.spyOn(api, 'giveServiceTray').mockResolvedValue();
    show();

    fireEvent.click(screen.getByRole('button', { name: 'Give to…' }));
    const dialog = screen.getByRole('dialog', { name: 'Give Table 9’s tray to…' });
    expect(
      within(dialog).getByText('Kunle Ajayi · Section A · paused by Ifeoma Nduka'),
    ).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: /Bisi Lawal/u }));

    await waitFor(() => expect(give).toHaveBeenCalledWith('e1', 't9', 'u2', 'u1'));
    expect(await screen.findByText('Table 9’s tray is Bisi Lawal’s now.')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says who has the tray when another lead gave it first, in the dialog and under the header', async () => {
    vi.spyOn(api, 'giveServiceTray').mockRejectedValue(
      new ApiError({
        type: 'https://soirely.com/errors/tray_given',
        title: 'Grace Udo has this tray now.',
        status: 409,
        waiter: { id: 'u3', name: 'Grace Udo' },
        givenBy: { id: 'lead2', name: 'Tobi Adeyemi' },
      } as never),
    );
    show();

    fireEvent.click(screen.getByRole('button', { name: 'Give to…' }));
    fireEvent.click(screen.getByRole('button', { name: /Bisi Lawal/u }));

    const said = 'Grace Udo has this tray now. Tobi Adeyemi gave it first.';
    const dialog = screen.getByRole('dialog');
    expect(await within(dialog).findByText(said)).toBeTruthy();
    expect(screen.getAllByText(said)).toHaveLength(2);
  });

  it('clears a refused give once a retry gives the tray', async () => {
    vi.spyOn(api, 'giveServiceTray')
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce();
    const { container } = show();

    fireEvent.click(screen.getByRole('button', { name: 'Give to…' }));
    fireEvent.click(screen.getByRole('button', { name: /Bisi Lawal/u }));
    await waitFor(() => expect(container.querySelector('.hg-refused')).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: /Bisi Lawal/u }));

    expect(await screen.findByText('Table 9’s tray is Bisi Lawal’s now.')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(container.querySelector('.hg-refused')).toBeNull();
  });

  it('asks the floor to read again when a pause or give goes unanswered, and not when it is answered', async () => {
    vi.spyOn(api, 'leadPauseTray').mockRejectedValue(new Error('down'));
    vi.spyOn(api, 'giveServiceTray').mockRejectedValue(
      new ApiError({
        type: 'https://soirely.com/errors/tray_given',
        title: 'Grace Udo has this tray now.',
        status: 409,
        waiter: { id: 'u3', name: 'Grace Udo' },
        givenBy: null,
      } as never),
    );
    const onUnanswered = vi.fn();
    render(
      <HowItsGoing
        eventId="e1"
        online
        onGoToTable={vi.fn()}
        onChoose={vi.fn()}
        onUnanswered={onUnanswered}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Pause Kunle Ajayi’s tray for Table 9' }));
    await waitFor(() => expect(onUnanswered).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'Give to…' }));
    fireEvent.click(screen.getByRole('button', { name: /Bisi Lawal/u }));

    expect(await within(screen.getByRole('dialog')).findByText(/Grace Udo/u)).toBeTruthy();
    expect(onUnanswered).toHaveBeenCalledTimes(1);
  });

  it('says nobody else is on the section, and moves nobody', () => {
    const now = going();
    now.sections[1]!.waiters = now.sections[1]!.waiters.slice(0, 1);
    read.now = now;
    show();

    fireEvent.click(screen.getByRole('button', { name: 'Give to…' }));

    expect(screen.getByText('Nobody else is on Section A.')).toBeTruthy();
  });

  it('closes Give to… and opens Team on the section when nobody else is on it', () => {
    const now = going();
    now.sections[1]!.waiters = now.sections[1]!.waiters.slice(0, 1);
    read.now = now;
    const give = vi.spyOn(api, 'giveServiceTray');
    const onTeam = vi.fn();
    render(
      <HowItsGoing eventId="e1" online onGoToTable={vi.fn()} onTeam={onTeam} onChoose={vi.fn()} />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Give to…' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Team' }));

    expect(onTeam).toHaveBeenCalledExactlyOnceWith('a');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(give).not.toHaveBeenCalled();
  });

  it('offers no Team in Give to… while someone else is on the section', () => {
    render(
      <HowItsGoing eventId="e1" online onGoToTable={vi.fn()} onTeam={vi.fn()} onChoose={vi.fn()} />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Give to…' }));

    expect(within(screen.getByRole('dialog')).queryByRole('button', { name: 'Team' })).toBeNull();
  });

  it('picks the section Queue shows from the Sections card, marked with a tick and a word (sc-36033)', () => {
    const onSelect = vi.fn();
    render(
      <HowItsGoing
        eventId="e1"
        online
        onGoToTable={vi.fn()}
        onChoose={vi.fn()}
        queue={{
          selected: 'a',
          onSelect,
          renderPanel: () => <p>The queue</p>,
        }}
      />,
    );

    const a = screen.getByRole('button', { name: 'Show Section A in Queue' });
    expect(a.getAttribute('aria-pressed')).toBe('true');
    expect(a.closest('li')?.textContent).toContain('Selected');
    const c = screen.getByRole('button', { name: 'Show Section C in Queue' });
    expect(c.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getAllByText('Selected')).toHaveLength(1);
    expect(screen.getByText('The queue')).toBeTruthy();

    fireEvent.click(c);
    expect(onSelect).toHaveBeenCalledWith('c');
  });

  it('reads how many asked guests have chosen under a run-out alert (sc-59426)', () => {
    const now = going();
    now.alerts = [
      {
        kind: 'runOut',
        id: 'runOut:chicken',
        item: { key: 'chicken', name: 'Chicken' },
        course: { id: 'main', name: 'Mains' },
        station: { id: 'g', name: 'Grill' },
        waiting: 8,
        asking: { chosen: 1, asked: 9 },
        since: SINCE,
      },
    ];
    read.now = now;
    show();

    expect(screen.getByText('Choices at the table: 1 of 9')).toBeTruthy();
  });

  it('passes the run-out alert count to Choose offline', () => {
    const now = going();
    now.alerts = [
      {
        kind: 'runOut',
        id: 'runOut:chicken',
        item: { key: 'chicken', name: 'Chicken' },
        course: { id: 'main', name: 'Mains' },
        station: { id: 'g', name: 'Grill' },
        waiting: 8,
        since: SINCE,
      },
    ];
    read.now = now;
    const onChoose = vi.fn();
    render(<HowItsGoing eventId="e1" online={false} onGoToTable={vi.fn()} onChoose={onChoose} />);

    fireEvent.click(screen.getByRole('button', { name: 'Choose' }));
    expect(onChoose).toHaveBeenCalledWith(
      { course: 'main', item: 'chicken', name: 'Chicken', waiting: 8 },
      expect.any(String),
    );
  });

  it('names the guest beside the table under an allergy concern, and their flag', () => {
    const now = going();
    now.alerts = [
      {
        kind: 'allergy',
        id: 'allergy:p1',
        table: 'table:9',
        plate: 'p1',
        guest: {
          id: 'g1',
          name: 'Adaora Eze',
          seat: '3',
          flags: { allergens: ['peanuts'], allergenOther: null, diet: [], dietOther: null },
        },
        since: SINCE,
      },
    ];
    read.now = now;
    show();

    const alert = within(screen.getByRole('region', { name: 'Alerts' })).getByRole('listitem');
    expect(within(alert).getByText('Table 9 · Adaora Eze')).toBeTruthy();
    expect(within(alert).getByText('Peanut allergy')).toBeTruthy();
  });

  it('names an unnamed guest by their seat under an allergy concern, and words an other allergy as the app does', () => {
    const now = going();
    now.alerts = [
      {
        kind: 'allergy',
        id: 'allergy:p2',
        table: 'table:9',
        plate: 'p2',
        guest: {
          id: 'g2',
          name: null,
          seat: '3',
          flags: { allergens: ['other'], allergenOther: 'Kiwi', diet: [], dietOther: null },
        },
        since: SINCE,
      },
    ];
    read.now = now;
    show();

    const alert = within(screen.getByRole('region', { name: 'Alerts' })).getByRole('listitem');
    expect(within(alert).getByText('Table 9 · Seat 3')).toBeTruthy();
    expect(within(alert).getByText('Other allergy · Kiwi')).toBeTruthy();
  });
});

it('uses secondary small text for service metadata (sc-59384)', () => {
  const metadata = cssRule('.hg-meta', stylesheet(import.meta.dirname, 'going.css'));
  expect(metadata).toContain('color: var(--colorInkSecondary);');
  expect(metadata).toContain('font: var(--typeSmall);');
});

describe('How it’s going, a refused request’s notice (sc-215200)', () => {
  it('keeps the icon its own size, however long the words beside it', () => {
    expect(cssRule('.hg-refused > svg', stylesheet(import.meta.dirname, 'going.css'))).toContain(
      'flex: none;',
    );
  });
});

describe('How it’s going in a narrow desk window (sc-156471)', () => {
  const sheet = stylesheet(import.meta.dirname, 'going.css');
  const narrow = mediaBlock('(40rem < width <= 60rem)', sheet);

  it('stands in one column from 641 to 960 px, each card the full width', () => {
    const grid = cssRule('.hg-grid', narrow);
    expect(grid).toContain('flex-direction: column;');
    expect(grid).toContain('align-items: stretch;');
    expect(narrow).not.toMatch(/\border:|-reverse/u);
  });

  it('draws the cards in the order they are read: Sections, Queue, The kitchen', () => {
    const { container } = render(
      <HowItsGoing
        eventId="e1"
        online
        onGoToTable={vi.fn()}
        onChoose={vi.fn()}
        queue={{
          selected: 'a',
          onSelect: vi.fn(),
          renderPanel: () => <p>Panel</p>,
        }}
      />,
    );
    const cards = [...container.querySelector('.hg-grid')!.children].map(
      (card) => card.classList[card.classList.length - 1],
    );
    expect(cards).toEqual([
      'hg-course',
      'hg-sections',
      'hg-queue',
      'hg-kitchen',
      'hg-alerts',
      'hg-earlier',
    ]);
  });

  it('sets the counts two by two up to 1056 px, an odd last one across both, and five in a row from 1057 (sc-157847)', () => {
    const counts = mediaBlock('(40rem < width <= 66rem)', sheet);
    expect(cssRule('.hg-counts', counts)).toContain('flex-direction: column;');
    expect(cssRule('.hg-count-list', counts)).toContain('repeat(2, minmax(0, 1fr))');
    expect(cssRule('.hg-count:last-child:nth-child(odd)', counts)).toContain(
      'grid-column: 1 / -1;',
    );
    expect(cssRule('.hg-not-here', counts)).toContain('min-width: 0;');
    expect(cssRule('.hg-count-list', narrow)).toBe('');
  });

  it('keeps a waiter’s words beside their initials at every width (sc-160540)', () => {
    expect(cssRule('.hg-waiter-line', sheet)).toContain(
      'flex: 1 1 min(12rem, 100% - var(--sizeAvatar) - var(--spaceMd));',
    );
    expect(sheet).not.toContain('@media (width > 40rem)');
  });
});

describe('How it’s going at 320 px, after Show this page anyway (sc-160540)', () => {
  const sheet = stylesheet(import.meta.dirname, 'going.css');
  const at320 = mediaBlock('(width <= 40rem)', sheet);

  it('leaves the shell’s 16 px as the only gutter and lets the trail wrap whole', () => {
    expect(cssRule('.sf.desk-page', at320)).toContain('padding: var(--spaceXl) 0 48px;');
    expect(cssRule('.sf .ev-crumb ol', at320)).toContain('flex-wrap: wrap;');
    expect(cssRule('.sf .ev-crumb-name', at320)).toContain('white-space: normal;');
  });

  it('keeps the trail inside the page: a name breaks only where a line cannot hold it, and a link’s box is its words’ width (sc-219607)', () => {
    expect(cssRule('.sf .ev-crumb-name', at320)).toContain('overflow: visible;');
    expect(cssRule('.sf .ev-crumb-name', at320)).toContain('overflow-wrap: anywhere;');
    expect(cssRule('.sf .ev-crumb a', at320)).toContain('margin-inline: 0;');
    expect(cssRule('.sf .ev-crumb a', at320)).toContain('padding-inline: 0;');
  });

  it('stands in one column, each card the page’s width', () => {
    expect(cssRule('.hg-grid', at320)).toContain('flex-direction: column;');
    expect(cssRule('.hg-grid', at320)).toContain('align-items: stretch;');
    expect(cssRule('.hg-card', at320)).toContain('padding: var(--spaceXl);');
  });

  it('sets the course’s counts one under another, shape, words and count on a row', () => {
    expect(cssRule('.hg-counts', at320)).toContain('flex-direction: column;');
    expect(cssRule('.hg-count-list', at320)).toContain('grid-template-columns: minmax(0, 1fr);');
    expect(cssRule('.hg-count', at320)).toContain(
      'grid-template-columns: auto minmax(0, 1fr) auto;',
    );
    expect(cssRule('.hg-not-here', at320)).toContain('min-width: 0;');
  });

  it('steps an alert’s button under its words, lined up with them', () => {
    expect(cssRule('.hg-alert', at320)).toContain('flex-wrap: wrap;');
    const button = cssRule('.hg-alert > .hg-alert-button', at320);
    expect(button).toContain('white-space: normal;');
    expect(button).toContain('margin-left: calc(var(--sizeAvatar) + var(--spaceMd));');
  });

  it('puts a Queue row’s moves under its words, in a row at the right edge', () => {
    expect(cssRule('.hg-queue .qu-row', at320)).toContain('flex-wrap: wrap;');
    const moves = cssRule('.hg-queue .qu-controls', at320);
    expect(moves).toContain('flex-direction: row;');
    expect(moves).toContain('margin-left: auto;');
  });
});
