import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { LISTS, listStart } from './seatListSample.ts';
import type { Chair } from './seating.ts';
import type { Ui } from './seatingSeed.ts';

const tested = config();
const SEATING = '/demo/events/evt-wed-4/seating';

beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
afterEach(() => {
  vi.useRealTimers();
  __setConfig(tested);
});

async function open(to: string, seating?: Ui) {
  const [pathname = '', search] = `${SEATING}${to}`.split('?');
  const router = createMemoryRouter(routes, {
    initialEntries: [
      { pathname, search: search == null ? '' : `?${search}`, state: seating && { seating } },
    ],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1 }, { timeout: 8000 });

  return router;
}

const button = (name: string | RegExp) => screen.queryByRole('button', { name });
const press = (name: string | RegExp) => fireEvent.click(button(name) as HTMLElement);
const box = () => screen.getByLabelText('The table list') as HTMLTextAreaElement;
const title = () => screen.getByRole('heading', { level: 1 }).textContent;
const paste = (text: string) => {
  fireEvent.change(box(), { target: { value: text } });
  press('Read the list');
};
const leftOut = () =>
  within(screen.getByRole('region', { name: /^Left out/u }))
    .getAllByRole('listitem')
    .map((one) => one.querySelector('b')?.textContent);

function seat(name: string) {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  press(name);
  act(() => vi.advanceTimersByTime(700));
  act(() => vi.advanceTimersByTime(50));
  vi.useRealTimers();
}

/** Inês already sits at Table 9, every other chair there is taken, and Rui has no seat. */
function inesAtFullTable9(): Ui {
  const { ui } = listStart('box', null);
  const items = ui.plan.items.map((item) => {
    if (item.id !== 't9') return item;
    const first = item.chairs.findIndex((chair) => chair.state === 'empty');

    return {
      ...item,
      chairs: item.chairs.map((chair, at): Chair => {
        if (chair.state !== 'empty') return chair;
        return at === first
          ? { state: 'taken', who: 'Inês Duarte', party: 'ines' }
          : { state: 'taken', who: `Neighbour ${at}`, party: `n${at}` };
      }),
    };
  });
  const tray = ui.tray.map((party) =>
    party.id === 'ines' ? { ...party, behind: true as const } : party,
  );

  return { ...ui, plan: { ...ui.plan, items }, tray };
}

describe('the way in', () => {
  it('stays when everyone is seated', async () => {
    await open('?state=fromListAllSeated');
    expect(button('Seat from a list')).toBeTruthy();
  });

  it.each(['fromListNoTables', 'fromListReadOnly'])('is not there in %s', async (state) => {
    await open(`?state=${state}`);
    expect(button('Seat from a list')).toBeNull();
  });

  it('opens the box, and Close comes back to it', async () => {
    const router = await open('?state=fromListEntry');
    press('Seat from a list');
    await waitFor(() => expect(title()).toBe('Seat from a list'));
    expect(document.activeElement).toBe(box());
    press('Close');
    await waitFor(() => expect(router.state.location.pathname).toBe(SEATING));
    await waitFor(() => expect(document.activeElement).toBe(button('Seat from a list')));
  });
});

describe('the box', () => {
  it('refuses an empty list with focus kept, and clears once there is text', async () => {
    await open('/list');
    press('Read the list');
    expect(screen.getByRole('alert').textContent).toContain('Nothing to read.');
    expect(document.activeElement).toBe(box());
    expect(box().getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(box(), { target: { value: 'Table 8' } });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps the text and the choices on Back, until the text changes', async () => {
    await open('/list');
    paste(LISTS.heading);
    press('Leave all 4 out: “Mesa 10”');
    press('Back');
    expect(box().value).toBe(LISTS.heading);
    press('Read the list');
    expect(screen.getByText('All 4 left out.')).toBeTruthy();
    press('Back');
    paste(`${LISTS.heading}\nMarta Silva`);
    expect(screen.queryByText('All 4 left out.')).toBeNull();
  });
});

describe('the worked example', () => {
  it('asks three things, then seats 4 guests with 2 lines left out, and undoes it', async () => {
    const router = await open('/list?state=exampleCheck');
    expect(title()).toBe('3 lines need a look');
    expect(button('Seat 2 guests')?.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(screen.getByRole('radio', { name: /On their own/u }));
    fireEvent.change(screen.getByLabelText('Table for all 3 people'), { target: { value: 't5' } });
    press('Leave out: Uncle Segun');
    expect(title()).toBe('Check the tables');
    expect(leftOut()).toEqual(['Ngozi Eze', 'Uncle Segun']);
    seat('Seat 4 guests');
    await waitFor(() => expect(router.state.location.pathname).toBe(SEATING));
    const said = await screen.findByText('Seated 4 guests at 2 tables. 2 lines left out.');
    await waitFor(() => expect(document.activeElement).toBe(said));
    fireEvent.click(document.querySelector('[data-act="undo"]') as HTMLElement);
    expect(screen.getByText('Undone. 4 people are back where they were.')).toBeTruthy();
  });

  it('counts the 3 people under a heading left out, not the heading', async () => {
    await open('/list?state=exampleCheck');
    fireEvent.click(screen.getByRole('radio', { name: /On their own/u }));
    press('Leave all 3 out: “Mesa 5”');
    expect(document.activeElement).toBe(button('Undo: “Mesa 5”'));
    expect(screen.getByRole('heading', { name: 'Left out 3' })).toBeTruthy();
    expect(leftOut()).toEqual(['Ngozi Eze', 'Kemi Ade', 'Uncle Segun']);
    seat('Seat 3 guests');
    expect(await screen.findByText('Seated 3 guests at 1 table. 3 lines left out.')).toBeTruthy();
  });
});

describe('the check', () => {
  it('goes to each line still to settle, and does not seat meanwhile', async () => {
    const router = await open('/list?state=blocked');
    press(/^Seat \d+ guests$/u);
    expect(router.state.location.pathname).toBe(`${SEATING}/list`);
    press('Go to the next one');
    const first = document.activeElement;
    press('Go to the next one');
    expect(document.activeElement).not.toBe(first);
    expect(document.activeElement?.tagName).toBe('H3');
  });

  it('finds a person from the keyboard', async () => {
    await open('/list?state=nobody');
    const who = screen.getByRole('combobox', { name: 'Who is it?' });
    expect(document.activeElement).toBe(who);
    fireEvent.keyDown(who, { key: 'ArrowDown' });
    fireEvent.keyDown(who, { key: 'Enter' });
    expect((who as HTMLInputElement).value).toBe('Inês Duarte');
    expect(title()).toBe('Check the tables');
  });

  it('turns an unmatched line into a heading, and back', async () => {
    await open('/list?state=nobody');
    press('It is a table’s name: Ines D');
    expect(screen.getByLabelText('Table for 1 person')).toBeTruthy();
    press('Undo: It is a table’s name');
    expect(screen.getByRole('combobox', { name: 'Who is it?' })).toBeTruthy();
  });

  it('settles a full table, and gives the way back', async () => {
    await open('/list?state=over');
    press('Leave out: Lucía Ortega');
    expect(screen.getByText('1 person too many')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Table for Tomás Ferreira'), {
      target: { value: 't10' },
    });
    expect(screen.getByText('2 people moved or left out.')).toBeTruthy();
    press('Undo: Table 9');
    expect(screen.getByText('2 people too many')).toBeTruthy();
  });

  const moveTo = (name: string, value: string) =>
    fireEvent.change(screen.getByLabelText(`Table for ${name}`), { target: { value } });
  const card = (name: string) =>
    within(
      within(screen.getByRole('region', { name: /^Needs a look/u }))
        .getByRole('heading', { name })
        .closest('li') as HTMLElement,
    );

  it('counts the companion who goes along with a moved or left-out guest', async () => {
    await open('/list');
    paste('Table 9\nInês Duarte\nLucía Ortega\nTomás Ferreira');
    moveTo('Inês Duarte', 't10');
    expect(screen.getByText('2 people moved or left out.')).toBeTruthy();
    press('Undo: Table 9');
    press('Leave out: Inês Duarte');
    expect(screen.getByText('2 people moved or left out.')).toBeTruthy();
  });

  it('keeps both full tables settled when people are moved on from the second', async () => {
    await open('/list');
    paste('Table 9\nInês Duarte\nRui Duarte\nLucía Ortega\nTomás Ferreira');
    for (const table of ['t1', 't10'])
      for (const name of ['Lucía Ortega', 'Tomás Ferreira']) moveTo(name, table);
    expect(card('Table 9').getByText('2 people moved or left out.')).toBeTruthy();
    expect(card('Table 1').getByText('2 people moved or left out.')).toBeTruthy();
    press('Undo: Table 1');
    expect(card('Table 1').getByText('2 people too many')).toBeTruthy();
    expect(card('Table 9').getByText('2 people moved or left out.')).toBeTruthy();
    press('Undo: Table 9');
    expect(card('Table 9').getByText('2 people too many')).toBeTruthy();
    expect(screen.queryByText('Settled')).toBeNull();
  });

  it('takes back “It is a person and a table” with what was chosen for them', async () => {
    await open('/list?state=header');
    press(/^It is a person and a table: /u);
    expect(document.activeElement).toBe(button('Undo: “Name · Table”'));
    press('Leave out: Name');
    press('Undo: “Name · Table”');
    expect(document.activeElement?.textContent).toBe('“Name · Table”');
    press(/^It is a person and a table: /u);
    expect(button('Leave out: Name')).toBeTruthy();
  });

  it.each(['move', 'leave out'])(
    'seats a person where they were last put after a %s',
    async (how) => {
      await open('/list');
      paste(
        'Table 9\nInês Duarte\nRui Duarte\nLucía Ortega\nTomás Ferreira\n\nTable 10\nLucía Ortega',
      );
      fireEvent.click(screen.getByRole('radio', { name: /^Table 9/u }));
      if (how === 'move')
        fireEvent.change(screen.getByLabelText('Table for Lucía Ortega'), {
          target: { value: 't8' },
        });
      else
        fireEvent.click(
          within(
            screen.getByLabelText('Table for Lucía Ortega').closest('li') as HTMLElement,
          ).getByRole('button', { name: 'Leave out: Lucía Ortega' }),
        );
      fireEvent.click(screen.getByRole('radio', { name: /^Table 10/u }));
      const table = screen.getByRole('region', { name: 'Table 10' });
      expect(within(table).getByText('Lucía Ortega')).toBeTruthy();
      expect(screen.queryByRole('region', { name: /^Left out/u })).toBeNull();
    },
  );

  it.each(['move', 'leave out'])(
    'seats a person at the line last chosen for them after a %s',
    async (how) => {
      await open('/list');
      paste('Table 9\nInês Duarte\nRui Duarte\nLucy O\n\nTable 10\nLu Ortega');
      const choose = (at: number) => {
        const who = screen.getAllByRole('combobox', { name: 'Who is it?' })[at] as HTMLElement;
        fireEvent.change(who, { target: { value: 'Lucía Ortega' } });
        fireEvent.keyDown(who, { key: 'Enter' });
      };
      choose(0);
      const table9 = screen.getByLabelText('Table for Lucía Ortega');
      if (how === 'move') fireEvent.change(table9, { target: { value: 't8' } });
      else
        fireEvent.click(
          within(table9.closest('li') as HTMLElement).getByRole('button', {
            name: 'Leave out: Lucía Ortega',
          }),
        );
      expect(screen.getByText('1 person moved or left out.')).toBeTruthy();
      press('Leave out: Lucy O');
      expect(screen.queryByText('1 person moved or left out.')).toBeNull();
      choose(0);
      const table10 = screen.getByRole('region', { name: 'Table 10' });
      expect(within(table10).getByText('Lucía Ortega')).toBeTruthy();
      expect(leftOut()).toEqual(['Lucy O']);
    },
  );

  it('gives a companion a row when their guest already sits at the full table', async () => {
    await open('/list', inesAtFullTable9());
    paste('Table 9\nInês Duarte');
    expect(screen.getByText('1 person too many')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Table for Rui Duarte'), { target: { value: 't10' } });
    expect(button('Seat 1 guest')?.getAttribute('aria-disabled')).toBeNull();
    press('Undo: Table 9');
    press('Leave out: Rui Duarte');
    expect(title()).toBe('Check the tables');
    expect(leftOut()).toEqual(['Rui Duarte']);
  });

  it('goes back to the full table when Undo in Left out brings someone back', async () => {
    await open('/list?state=over');
    press('Leave out: Lucía Ortega');
    press('Undo: Lucía Ortega');
    expect(document.activeElement?.textContent).toBe('Table 9');
  });

  it('goes back to the table someone was last left out of, even one they returned to', async () => {
    await open('/list');
    paste('Table 9\nInês Duarte\nLucía Ortega\nTomás Ferreira');
    moveTo('Tomás Ferreira', 't1');
    moveTo('Tomás Ferreira', 't9');
    fireEvent.click(card('Table 9').getByRole('button', { name: 'Leave out: Tomás Ferreira' }));
    expect(leftOut()).toEqual(['Tomás Ferreira']);
    press('Undo: Tomás Ferreira');
    expect(document.activeElement?.textContent).toBe('Table 9');
    expect(
      card('Table 9').getByRole<HTMLSelectElement>('combobox', { name: 'Table for Tomás Ferreira' })
        .value,
    ).toBe('t9');
  });

  it('says access needs only to someone allowed to see them', async () => {
    await open('/list?state=broken');
    expect(screen.getByText(/^Marta Silva: Needs a seat near an exit/u)).toBeTruthy();
    expect(screen.getByText(/^Together: Inês Duarte/u)).toBeTruthy();
  });

  it('hides access needs without that permission', async () => {
    await open('/list?state=brokenNoNeeds');
    expect(screen.queryByText(/Needs a seat near an exit/u)).toBeNull();
    expect(screen.getByText(/^Together: Inês Duarte/u)).toBeTruthy();
  });
});

describe('the save', () => {
  it('seats nobody when the plan changed, names what changed and keeps the choices', async () => {
    const router = await open('/list?state=sharedTables');
    press('A colleague changed the plan');
    seat('Seat 13 guests');
    expect(router.state.location.pathname).toBe(`${SEATING}/list`);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Table 10 is now called Garden table.');
    expect(alert.textContent).toContain('Lucía Ortega is now Not coming.');
    expect(alert.textContent).toContain('Tomás Ferreira is no longer on the guest list.');
    expect(alert.textContent).toContain('Zoe Martin now sits at Table 3.');
    expect(leftOut()).toContain('Uncle Segun');
    expect(document.activeElement?.textContent).toBe('“Table 10”');
  });

  it('keeps the check when no answer comes back, and tries again', async () => {
    await open('/list?state=failed');
    expect(document.activeElement).toBe(button('Try again'));
    seat('Try again');
    expect(await screen.findByText('Seated 13 guests at 4 tables. 2 lines left out.')).toBeTruthy();
  });

  it('asks before closing once a choice was made, starting on Keep checking', async () => {
    const router = await open('/list?state=closing');
    expect(document.activeElement).toBe(button('Keep checking'));
    press('Keep checking');
    expect(button('Keep checking')).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: 'Seating', current: false }));
    press('Close without seating');
    await waitFor(() => expect(router.state.location.pathname).toBe(SEATING));
  });
});
