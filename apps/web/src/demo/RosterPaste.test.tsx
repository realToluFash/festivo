import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
const box = () => screen.getByLabelText('The crew list') as HTMLTextAreaElement;
const paste = (text: string) => fireEvent.change(box(), { target: { value: text } });
const helped = () => {
  const ids = box().getAttribute('aria-describedby')?.split(' ') ?? [];
  return ids.map((id) => document.getElementById(id)?.textContent).join(' ');
};
const everyones = (what: 'job' | 'shift') =>
  within(screen.getByRole('region', { name: 'Job and shift for everyone' })).getByLabelText(
    what === 'job' ? /^Job/ : /^Shift/,
  );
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
    paste(' \n   \n');
    expect(screen.getByRole('alert')).toBeTruthy();
    paste('Ben');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('Back keeps the text and the corrections, and changed text starts again', async () => {
    await open('/paste');
    paste(LISTS.noName);
    press('Read the list');
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
    expect(live()).toBe('2 rows read. 1 row needs a look.');
    fireEvent.change(person('No name yet').getByLabelText('Name'), {
      target: { value: 'Ben Carter' },
    });
    press('Back');
    expect(helped()).toContain(CW.same);
    expect(box().value).toBe(LISTS.noName);
    press('Read the list');
    expect(screen.getByRole('group', { name: 'Ben Carter' })).toBeTruthy();
    press('Back');
    paste(`${LISTS.noName}\n+44 7700 900524`);
    press('Read the list');
    expect(screen.queryByRole('group', { name: 'Ben Carter' })).toBeNull();
    expect(screen.getAllByRole('group', { name: 'No name yet' })).toHaveLength(2);
  });

  it('says before reading that a changed list starts a new check', async () => {
    await open('/paste?state=back');
    expect(helped()).not.toContain(CW.changed);
    paste(`${LISTS.noName}\nChioma Okafor`);
    expect(helped()).toContain(CW.changed);
    expect(live()).toBe(CW.changed);
    paste(LISTS.noName);
    expect(helped()).toContain(CW.same);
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
    expect(title()).toBe('200 people to add');
  });

  it('Cancel goes back to the roster with nobody added, and the text is gone', async () => {
    const router = await open('/paste');
    paste(LISTS.crew);
    press('Cancel');
    await screen.findByRole('table', { name: 'Roster' });
    expect(document.activeElement).toBe(button('Paste a list'));
    expect(screen.queryByRole('rowheader', { name: 'Ben Carter' })).toBeNull();
    press('Paste a list');
    await screen.findByLabelText('The crew list');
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
    expect(document.activeElement).toBe(button('Undo: Added +44: +44 7700 900522'));
    press('Done: Ben Carter');
    expect(button('Add +44 to 2 more rows')).toBeNull();
    press('Edit: Ben Carter');
    press('Add +44 to 2 more rows');
    expect(live()).toBe('+44 added to 2 more rows. 1 row needs a look.');
    expect(screen.queryByRole('button', { name: /more row/ })).toBeNull();
    expect(screen.getAllByRole('button', { name: /^Undo: Added \+44/ })).toHaveLength(3);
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
    fireEvent.change(person('No name yet').getByLabelText('Name'), {
      target: { value: 'Ben Carter' },
    });
    expect(person('Ben Carter').getByLabelText('Name')).toBeTruthy();
    expect(button('Done: Ben Carter')).toBeTruthy();
  });

  it.each([
    ['tooFew', 'rp-all-shift'],
    ['sharedCleared', 'rp-all-shift'],
    ['staleShift', 'rp-all-shift'],
    ['staleJob', 'rp-all-job'],
    ['rowCleared', 'rp-2-own-shift'],
  ])('Add moves focus to the choice to settle in %s', async (state, control) => {
    await open(`/paste?state=${state}`);
    press('Add 15 people');
    expect(document.activeElement?.id).toBe(control);
    const told = document.activeElement?.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(told)?.querySelector('h3')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe(
      control.startsWith('rp-all')
        ? 'Nobody was added. Look at Job and shift for everyone first.'
        : 'Nobody was added. 1 row needs a look first.',
    );
  });

  it('names a job cleared to none at the Job control, which is where it is settled', async () => {
    await open('/paste?state=assigned');
    fireEvent.change(everyones('job'), {
      target: { value: '' },
    });
    press('Add 15 people');
    expect(document.activeElement?.id).toBe('rp-all-job');
  });

  it('ties the mobile field to what is wrong with it', async () => {
    await open('/paste?state=invalid');
    const field = person('Ben Carter').getByLabelText(/Mobile/);
    expect(field.getAttribute('aria-invalid')).toBe('true');
    const told = document.getElementById(field.getAttribute('aria-describedby') ?? '');
    expect(told?.textContent).toContain('too short for United Kingdom');
  });

  it('removes a row and undoes it; with none left there is no Add', async () => {
    await open('/paste?state=twoNumbers');
    press('Remove: Adaeze Nwankwo');
    expect(title()).toBe('1 of 1 row needs a look');
    expect(document.activeElement).toBe(button('Undo: Adaeze Nwankwo'));
    expect(screen.getByText('Removed. It will not be added.')).toBeTruthy();
    press('Undo: Adaeze Nwankwo');
    expect(title()).toBe('1 of 2 rows needs a look');
    press('Remove: Adaeze Nwankwo');
    press('Remove: Ben Carter');
    expect(title()).toBe('Nothing to add');
    expect(screen.queryByRole('button', { name: /^Add \d/ })).toBeNull();
  });

  it('gives one person their own job and shift, and hands them back to everyone’s', async () => {
    await open('/paste?state=member');
    fireEvent.change(everyones('job'), { target: { value: 'Waiter' } });
    fireEvent.change(everyones('shift'), {
      target: { value: 'Waiter|17:00 to 00:00' },
    });
    expect(person('Adaeze Nwankwo').getByText('Waiter · 17:00 to 00:00')).toBeTruthy();
    press('Edit: Adaeze Nwankwo');
    const job = () => screen.getByLabelText('Job, Adaeze Nwankwo') as HTMLSelectElement;
    expect(job().selectedOptions[0]?.textContent).toBe('As everyone: Waiter');
    fireEvent.change(job(), { target: { value: 'Runner' } });
    expect(
      person('Adaeze Nwankwo').getByText(/17:00 to 00:00, which belongs to Waiter/),
    ).toBeTruthy();
    press('Confirm no shift: Adaeze Nwankwo');
    expect(person('Adaeze Nwankwo').queryByText(/which belongs to Waiter/)).toBeNull();
    expect(person('Adaeze Nwankwo').queryByText('Set on this row')).toBeNull();
    press('Done: Adaeze Nwankwo');
    expect(person('Adaeze Nwankwo').getAllByText('Set on this row')).toHaveLength(1);
    press('Edit: Adaeze Nwankwo');
    fireEvent.change(job(), { target: { value: 'everyone' } });
    press('Done: Adaeze Nwankwo');
    expect(person('Adaeze Nwankwo').queryByText('Set on this row')).toBeNull();
    expect(person('Adaeze Nwankwo').getByText('Waiter · 17:00 to 00:00')).toBeTruthy();
  });
});

describe('Add', () => {
  it('adds the crew once, says how many, and focuses Paste a list on the roster', async () => {
    await open('');
    press('Paste a list');
    await screen.findByLabelText('The crew list');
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
    fireEvent.change(everyones('job'), { target: { value: 'Waiter' } });
    fireEvent.change(everyones('shift'), {
      target: { value: 'Waiter|17:00 to 00:00' },
    });
    press('Places filled since');
    add('Add 15 people');
    const box = within(screen.getByRole('alert'));
    expect(box.getByText('Nobody was added')).toBeTruthy();
    expect(box.getByRole('listitem').textContent).toBe(
      'Waiter, 17:00 to 00:00 now has 10 open places, and 15 people are set for it.',
    );
    expect(screen.getByText(/^15 people are set for Waiter, 17:00 to 00:00, and 10/)).toBeTruthy();
    expect(document.activeElement?.id).toBe('rp-all-shift');
    expect(screen.getByRole('group', { name: 'Ope Salami' })).toBeTruthy();
  });

  it('offers a change at Add only while it touches somebody in the list', async () => {
    await open('/paste?state=check');
    const changes = ['Places filled since', 'The shift was removed', 'The job was removed'];
    const offered = () => changes.filter((name) => button(name) != null);
    expect(offered()).toEqual([]);
    expect(button('A number joined the roster')).toBeTruthy();
    fireEvent.change(everyones('job'), { target: { value: 'Waiter' } });
    expect(offered()).toEqual(['The job was removed']);
    fireEvent.change(everyones('shift'), {
      target: { value: 'Waiter|17:00 to 00:00' },
    });
    expect(offered()).toEqual(changes);
    press('Places filled since');
    fireEvent.change(everyones('job'), { target: { value: '' } });
    press('Confirm no shift for everyone');
    expect(button('Everyone is added')?.getAttribute('aria-pressed')).toBe('true');
    add('Add 15 people');
    await screen.findByRole('table', { name: 'Roster' });
    expect(screen.getAllByRole('rowheader')).toHaveLength(12 + 15);
  });

  it('stays in place when it does not go through, and the next press adds everyone', async () => {
    await open('/paste?state=check');
    press('No answer comes back');
    add('Add 15 people');
    expect(screen.getByRole('alert').textContent).toContain('Press Add again without changing');
    expect(document.activeElement).toBe(button('Add 15 people'));
    add('Add 15 people');
    await screen.findByRole('table', { name: 'Roster' });
    expect(screen.getAllByRole('rowheader')).toHaveLength(12 + 15);
  });

  it('says so when staff may no longer be managed, and keeps the review', async () => {
    await open('/paste?state=check');
    press('No longer allowed');
    add('Add 15 people');
    const box = within(screen.getByRole('alert'));
    expect(box.getByText('Nobody was added')).toBeTruthy();
    expect(box.getByText(CW.notAllowed)).toBeTruthy();
    expect(document.activeElement).toBe(button('Add 15 people'));
    expect(screen.getByRole('group', { name: 'Ope Salami' })).toBeTruthy();
  });

  it('empties the page when the staff details were erased, and Close shows the roster erased', async () => {
    await open('/paste?state=check');
    press('Staff details erased');
    add('Add 15 people');
    expect(screen.getByRole('alert').textContent).toBe(`Nobody was added${CW.erased}`);
    expect(document.activeElement).toBe(screen.getByRole('alert'));
    expect(title()).toBe('Paste a list');
    expect(document.body.textContent).not.toMatch(/Ope Salami|7700/);
    expect(button('Back')).toBeNull();
    press('Close');
    const heading = await screen.findByRole('heading', { name: 'Staff details were erased' });
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });

  it('leaves the erased page by the Roster crumb to the same erased roster', async () => {
    await open('/paste?state=erased');
    const crumbs = within(screen.getByRole('navigation', { name: 'Breadcrumb' }));
    fireEvent.click(crumbs.getByRole('link', { name: 'Roster' }));
    expect(await screen.findByRole('heading', { name: 'Staff details were erased' })).toBeTruthy();
  });
});

describe('before the paste box', () => {
  it('keeps the page’s title while the roster loads', async () => {
    await open('/paste?state=loading');
    expect(title()).toBe('Paste a list');
    expect(document.querySelector('[aria-busy="true"]')).toBeTruthy();
    expect(screen.queryByLabelText('The crew list')).toBeNull();
  });

  it('says the roster did not load, and Try again opens the box with focus in it', async () => {
    await open('/paste?state=loadFailed');
    expect(screen.getByRole('alert').textContent).toContain(CW.loadFailed);
    add('Try again');
    expect(document.activeElement).toBe(box());
  });
});
