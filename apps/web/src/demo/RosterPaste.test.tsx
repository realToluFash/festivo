import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { CW, LISTS } from './rosterPaste.ts';

const tested = config();
const ROSTER = '/demo/events/evt-wed-4/staff/roster';

beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
afterEach(() => {
  vi.useRealTimers();
  __setConfig(tested);
});

async function open(to: string) {
  const router = createMemoryRouter(routes, { initialEntries: [`${ROSTER}${to}`] });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1 }, { timeout: 8000 });

  return router;
}

const button = (name: string) => screen.queryByRole('button', { name });
const press = (name: string) => fireEvent.click(button(name) as HTMLElement);
const box = () => screen.getByLabelText('Names and numbers') as HTMLTextAreaElement;
const paste = (text: string) => fireEvent.change(box(), { target: { value: text } });
const title = () => screen.getByRole('heading', { level: 1 }).textContent;
const person = (name: string) => within(screen.getByRole('group', { name }));
const live = () =>
  screen.getAllByRole('status').find((one) => one.classList.contains('visually-hidden'))
    ?.textContent;

function add(name: string) {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  press(name);
  act(() => vi.advanceTimersByTime(600));
  vi.useRealTimers();
}

describe('the way in', () => {
  it('is beside Add a person, on a populated and an empty roster, and not when read-only', async () => {
    await open('');
    expect(button('Paste a list')).toBeTruthy();
    expect(button('Add a person')).toBeTruthy();
  });

  it('is on an empty roster', async () => {
    await open('?state=empty');
    expect(button('Paste a list')).toBeTruthy();
    expect(button('Add a person')).toBeTruthy();
  });

  it('is not there without permission to manage staff', async () => {
    await open('?state=readOnly');
    expect(button('Paste a list')).toBeNull();
    expect(button('Add a person')).toBeNull();
  });
});

describe('the paste box', () => {
  it('shows the 18+ guidance, and refuses a list of spaces with focus kept in the field', async () => {
    await open('/paste');
    expect(screen.getByText('Only add and invite staff aged 18 or older.')).toBeTruthy();
    paste('  \n ');
    press('Read the list');
    expect(screen.getByRole('alert').textContent).toContain('Nothing to read.');
    expect(document.activeElement).toBe(box());
    expect(title()).toBe('Paste a list');
  });

  it('Back keeps the text and the corrections, and changed text starts again', async () => {
    await open('/paste');
    paste(LISTS.noName);
    press('Read the list');
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
    expect(live()).toBe('2 rows read. 1 row needs a look.');
    fireEvent.change(person('No name').getByLabelText('Name'), { target: { value: 'Ben Carter' } });
    press('Back');
    expect(box().value).toBe(LISTS.noName);
    press('Read the list');
    expect(screen.getByRole('group', { name: 'Ben Carter' })).toBeTruthy();
    press('Back');
    paste(`${LISTS.noName}\n+44 7700 900524`);
    press('Read the list');
    expect(screen.queryByRole('group', { name: 'Ben Carter' })).toBeNull();
    expect(screen.getAllByRole('group', { name: 'No name' })).toHaveLength(2);
  });

  it('says before reading that a changed list starts a new check', async () => {
    await open('/paste?state=back');
    expect(screen.queryByText(CW.changed)).toBeNull();
    paste(`${LISTS.noName}\nChioma Okafor`);
    expect(screen.getByText(CW.changed, { selector: '.desk-help' })).toBeTruthy();
    expect(live()).toBe(CW.changed);
    paste(LISTS.noName);
    expect(screen.queryByText(CW.changed, { selector: '.desk-help' })).toBeNull();
  });

  it('keeps a list over 200 lines in the field, and reads it once it is cut to 200', async () => {
    await open('/paste');
    paste(LISTS.tooMany);
    press('Read the list');
    expect(screen.getByRole('alert').textContent).toBe(
      'That list has 230 lines. Paste up to 200 at a time.',
    );
    expect(document.activeElement).toBe(box());
    expect(box().value).toBe(LISTS.tooMany);
    expect(title()).toBe('Paste a list');
    const first = (n: number) => LISTS.tooMany.split('\n').slice(0, n).join('\n\n');
    paste(first(210));
    expect(screen.getByRole('alert').textContent).toBe(
      'That list has 210 lines. Paste up to 200 at a time.',
    );
    expect(box().getAttribute('aria-invalid')).toBe('true');
    paste(first(201));
    expect(screen.getByRole('alert').textContent).toContain('That list has 201 lines.');
    paste(first(200));
    expect(screen.queryByRole('alert')).toBeNull();
    press('Read the list');
    expect(title()).toBe('Check 200 people');
  });

  it('Cancel goes back to the roster with nobody added, and the text is gone', async () => {
    const router = await open('/paste');
    paste(LISTS.crew);
    press('Cancel');
    await screen.findByRole('table', { name: 'Roster' });
    expect(document.activeElement).toBe(button('Paste a list'));
    expect(screen.queryByRole('rowheader', { name: 'Ben Carter' })).toBeNull();
    press('Paste a list');
    await screen.findByLabelText('Names and numbers');
    expect(router.state.location.pathname).toBe(`${ROSTER}/paste`);
    expect(box().value).toBe('');
  });
});

describe('the rows', () => {
  it('refuses Add while a row needs a look, with focus on it', async () => {
    await open('/paste?state=noCode');
    press('Add 5 people');
    expect(screen.getByRole('alert').textContent).toBe(
      'Nobody was added. 4 rows need a look first.',
    );
    expect(document.activeElement?.id).toBe('rp-2-noCode');
    press('Add +44: Ben Carter');
    expect(live()).toBe('3 rows need a look.');
    expect(document.activeElement?.textContent).toBe('Ben Carter');
    press('Add +44 to 2 more rows');
    expect(live()).toBe('+44 added to 2 more rows. 1 row needs a look.');
    expect(screen.queryByRole('button', { name: /more row/ })).toBeNull();
  });

  it('closes a fine row to one line; Edit opens it and only Done closes it', async () => {
    await open('/paste?state=noName');
    const ada = () => person('Adaeze Nwankwo');
    expect(ada().queryByLabelText('Name')).toBeNull();
    expect(ada().getByText('+44 7700 900521')).toBeTruthy();
    press('Edit: Adaeze Nwankwo');
    await vi.waitFor(() => expect(document.activeElement).toBe(ada().getByLabelText('Name')));
    press('Done: Adaeze Nwankwo');
    await vi.waitFor(() => expect(document.activeElement).toBe(button('Edit: Adaeze Nwankwo')));
    expect(button('Done: Row 2')).toBeNull();
    fireEvent.change(person('No name').getByLabelText('Name'), { target: { value: 'Ben Carter' } });
    expect(person('Ben Carter').getByLabelText('Name')).toBeTruthy();
    expect(button('Done: Ben Carter')).toBeTruthy();
  });

  it.each(['tooFew', 'staleJob'])(
    'says the choice for everyone needs a look in %s',
    async (state) => {
      await open(`/paste?state=${state}`);
      expect(screen.queryByText(/Nothing needs a look/)).toBeNull();
      expect(screen.getByText(/^The job and shift for everyone need a look before/)).toBeTruthy();
    },
  );

  it('ties the mobile field to what is wrong with it', async () => {
    await open('/paste?state=invalid');
    const field = person('Ben Carter').getByLabelText(/Mobile/);
    expect(field.getAttribute('aria-invalid')).toBe('true');
    const told = document.getElementById(field.getAttribute('aria-describedby') ?? '');
    expect(told?.textContent).toContain('too short for United Kingdom');
  });

  it('removes a row and undoes it; with none left there is no Add', async () => {
    await open('/paste?state=twoNumbers');
    press('Remove row: Adaeze Nwankwo');
    expect(title()).toBe('Check 1 person');
    press('Undo: Adaeze Nwankwo');
    expect(title()).toBe('Check 2 people');
    press('Remove row: Adaeze Nwankwo');
    press('Remove row: Ben Carter');
    expect(title()).toBe('Nobody to add');
    expect(screen.queryByRole('button', { name: /^Add \d/ })).toBeNull();
  });

  it('gives one person their own job and shift, and hands them back to everyone’s', async () => {
    await open('/paste?state=member');
    fireEvent.change(screen.getByLabelText('Job'), { target: { value: 'Waiter' } });
    fireEvent.change(screen.getByLabelText('Shift'), {
      target: { value: 'Waiter|17:00 to 00:00' },
    });
    expect(person('Adaeze Nwankwo').getByText('Waiter · 17:00 to 00:00')).toBeTruthy();
    press('Edit: Adaeze Nwankwo');
    const job = () => screen.getByLabelText('Job, Adaeze Nwankwo') as HTMLSelectElement;
    expect(job().selectedOptions[0]?.textContent).toBe('As everyone (Waiter)');
    fireEvent.change(job(), { target: { value: 'Runner' } });
    expect(person('Adaeze Nwankwo').getByText(/17:00 to 00:00 is a Waiter shift/)).toBeTruthy();
    press('Confirm no shift: Adaeze Nwankwo');
    expect(person('Adaeze Nwankwo').queryByText(/is a Waiter shift/)).toBeNull();
    expect(person('Adaeze Nwankwo').getAllByText('Set on this row')).toHaveLength(2);
    fireEvent.change(job(), { target: { value: 'everyone' } });
    expect(person('Adaeze Nwankwo').queryByText('Set on this row')).toBeNull();
    press('Done: Adaeze Nwankwo');
    expect(person('Adaeze Nwankwo').getByText('Waiter · 17:00 to 00:00')).toBeTruthy();
  });
});

describe('Add', () => {
  it('adds the crew once, says how many, and focuses Paste a list on the roster', async () => {
    await open('');
    press('Paste a list');
    await screen.findByLabelText('Names and numbers');
    paste(LISTS.crew);
    press('Read the list');
    add('Add 15 people');
    await screen.findByRole('table', { name: 'Roster' });
    expect(live()).toBe('15 people added to the roster.');
    expect(document.activeElement).toBe(button('Paste a list'));
    expect(screen.getAllByRole('rowheader')).toHaveLength(12 + 15);
    expect(screen.getByRole('rowheader', { name: 'Ope Salami' })).toBeTruthy();
  });

  it('adds nobody when the shift filled meanwhile, and keeps the review', async () => {
    await open('/paste?state=check');
    fireEvent.change(screen.getByLabelText('Job'), { target: { value: 'Waiter' } });
    fireEvent.change(screen.getByLabelText('Shift'), {
      target: { value: 'Waiter|17:00 to 00:00' },
    });
    press('Places filled since');
    add('Add 15 people');
    expect(screen.getByRole('alert').textContent).toBe(
      'Nobody was added. The 17:00 to 00:00 Waiter shift now has 10 open places. The rest is as you left it.',
    );
    expect(screen.getByText(/15 people for 17:00 to 00:00, which has 10 open places/)).toBeTruthy();
    expect(document.activeElement?.id).toBe('rp-all-issue');
    expect(screen.getByRole('group', { name: 'Ope Salami' })).toBeTruthy();
  });

  it('offers a change at Add only while it touches somebody in the list', async () => {
    await open('/paste?state=check');
    const changes = ['Places filled since', 'The shift was removed', 'The job was removed'];
    const offered = () => changes.filter((name) => button(name) != null);
    expect(offered()).toEqual([]);
    expect(button('A number joined the roster')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Job'), { target: { value: 'Waiter' } });
    expect(offered()).toEqual(['The job was removed']);
    fireEvent.change(screen.getByLabelText('Shift'), {
      target: { value: 'Waiter|17:00 to 00:00' },
    });
    expect(offered()).toEqual(changes);
    press('Places filled since');
    fireEvent.change(screen.getByLabelText('Job'), { target: { value: '' } });
    press('Confirm no shift');
    expect(button('Everyone is added')?.getAttribute('aria-pressed')).toBe('true');
    add('Add 15 people');
    await screen.findByRole('table', { name: 'Roster' });
    expect(screen.getAllByRole('rowheader')).toHaveLength(12 + 15);
  });

  it('stays in place when it does not go through, and the next press adds everyone', async () => {
    await open('/paste?state=check');
    press('No answer comes back');
    add('Add 15 people');
    expect(screen.getByRole('alert').textContent).toContain('It is safe to press Add again');
    expect(document.activeElement?.id).toBe('rp-refused');
    add('Add 15 people');
    await screen.findByRole('table', { name: 'Roster' });
    expect(screen.getAllByRole('rowheader')).toHaveLength(12 + 15);
  });
});
