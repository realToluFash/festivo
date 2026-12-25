import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { LISTS } from './rosterPaste.ts';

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
    press('Add 3 people');
    expect(screen.getByRole('alert').textContent).toBe(
      'Nobody was added. 2 rows need a look first.',
    );
    expect(document.activeElement?.id).toBe('rp-2-noCode');
    press('Add +44: Ben Carter');
    expect(live()).toBe('1 row needs a look.');
    expect(document.activeElement?.textContent).toBe('Ben Carter');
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
    press('Change job or shift: Adaeze Nwankwo');
    fireEvent.change(screen.getByLabelText('Job, Adaeze Nwankwo'), { target: { value: 'Runner' } });
    expect(person('Adaeze Nwankwo').getByText(/17:00 to 00:00 was cleared/)).toBeTruthy();
    press('Leave without a shift: Adaeze Nwankwo');
    expect(person('Adaeze Nwankwo').queryByText(/was cleared/)).toBeNull();
    press('Use the job and shift for everyone: Adaeze Nwankwo');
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
    expect(screen.getByRole('alert').textContent).toContain('Nobody was added.');
    expect(screen.getByText(/15 people for 17:00 to 00:00, which has 10 open places/)).toBeTruthy();
    expect(document.activeElement?.id).toBe('rp-all-issue');
    expect(screen.getByRole('group', { name: 'Ope Salami' })).toBeTruthy();
  });

  it('stays in place when it does not go through, and the next press adds everyone', async () => {
    await open('/paste?state=check');
    press('It does not go through');
    add('Add 15 people');
    expect(screen.getByRole('alert').textContent).toContain('What you checked is still here.');
    add('Add 15 people');
    await screen.findByRole('table', { name: 'Roster' });
    expect(screen.getAllByRole('rowheader')).toHaveLength(12 + 15);
  });
});
