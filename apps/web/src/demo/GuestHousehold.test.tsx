import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();

async function guest(state: string) {
  render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: [`/demo/guest?state=${state}`] })}
    />,
  );
  await screen.findByRole('banner', undefined, { timeout: 15000 });
}

const HOUSEHOLD_DOOR = 'It lets your household in. A screenshot works too.';
const TODAY_DOOR = 'It lets you and anyone coming with you in. A screenshot works too.';

/** A household with everyone Coming answers from Who's coming? and sends. */
async function sendEveryone() {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  await guest('household');
  fireEvent.click(button('Continue'));
  while (screen.queryByRole('button', { name: 'Send my answer' }) == null) {
    fireEvent.click(button('Next'));
  }
  fireEvent.click(button('Send my answer'));
  await act(() => vi.advanceTimersByTimeAsync(3000));
}

const step = () => screen.getByRole('heading', { name: 'Who’s coming?' }).closest('section')!;
const button = (name: string | RegExp) => screen.getByRole('button', { name });

let fetching: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  Element.prototype.scrollIntoView = vi.fn();
  fetching = vi.spyOn(globalThis, 'fetch');
});

afterEach(() => {
  expect(fetching).not.toHaveBeenCalled();
  fetching.mockRestore();
  __setConfig(tested);
  vi.useRealTimers();
});

describe('Who’s coming? for a household (sc-5223)', { timeout: 20000 }, () => {
  it('asks it first, with a toggle on every row, the named guest’s included', async () => {
    await guest('household');

    expect(screen.queryByRole('heading', { name: 'Your answer' })).toBeNull();
    expect(within(step()).getByText('Invitation holder')).toBeDefined();
    expect(within(step()).queryByText('That’s you')).toBeNull();
    expect(within(step()).getAllByText('Named on your invitation')).toHaveLength(2);
    expect(button('Your guest 4 is coming').getAttribute('aria-pressed')).toBe('true');
    expect(within(step()).getByText('4 of 4 coming')).toBeDefined();

    const own = button('Maria Fernanda Albuquerque Santos is coming');
    fireEvent.click(own);
    expect(own.getAttribute('aria-pressed')).toBe('false');
    expect(within(step()).getByText('3 of 4 coming')).toBeDefined();
  });

  it('takes the Chief case through the kitchen step to Check and send', async () => {
    await guest('householdCheckChief');

    const check = screen.getByRole('heading', { name: 'Check and send' }).closest('section')!;
    expect(
      within(check).getByText(
        'Coming: Ifeoma Okonkwo-Williams, Kamsi Okonkwo-Williams and Your guest 4',
      ),
    ).toBeDefined();
    expect(within(check).getByText('Not coming: Maria Fernanda Albuquerque Santos')).toBeDefined();
  });

  it.each(['householdCheckChief', 'householdRefused', 'householdReloadFailed'])(
    'answers with the household’s lines on %s, never the one guest’s I’m coming, and Change reopens Who’s coming?',
    async (state) => {
      await guest(state);

      const check = screen.getByRole('heading', { name: 'Check and send' }).closest('section')!;
      expect(within(check).queryByText('Your answer')).toBeNull();
      const rows = check.querySelectorAll('.gk-row');
      expect(rows[0]!.textContent).toContain('Who’s coming');
      expect(rows[0]!.textContent).toContain('Not coming: Maria Fernanda Albuquerque Santos');
      fireEvent.click(within(check).getByRole('button', { name: 'Change who is coming' }));
      expect(screen.getByRole('heading', { name: 'Who’s coming?' })).toBeDefined();
    },
  );

  it('skips the kitchen with nobody coming, and sends Not coming', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await guest('householdNobody');

    fireEvent.click(button('Continue'));
    expect(screen.getByText('Nobody from your household is coming')).toBeDefined();
    expect(screen.getByText('Your reply will be Not coming.')).toBeDefined();
    fireEvent.click(button('Send my answer'));
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(screen.getByRole('heading', { name: /We’ll miss you/ })).toBeDefined();
  });

  it('sends Not sure yet at once', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await guest('household');

    fireEvent.click(button('I’m not sure yet'));
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(screen.queryByRole('heading', { name: 'Who’s coming?' })).toBeNull();
    expect(screen.getByRole('heading', { name: /Thanks for letting us know/ })).toBeDefined();
    expect(screen.getByText(/You answered Not sure yet on/)).toBeDefined();
    expect(screen.getByText('Your companions are on hold until you decide.')).toBeDefined();
  });

  it('asks when to ask again under a household’s Not sure yet, as sc-1363 does for any guest', async () => {
    await guest('householdNotSure');

    expect(screen.getByText('Your companions are on hold until you decide.')).toBeDefined();
    const asked = screen.getByRole('group', { name: 'When should we ask you again?' });
    expect(within(asked).getAllByRole('radio').length).toBe(4);
  });

  describe('the Chief case’s heading (sc-171838)', () => {
    const NAMED = 'Maria Fernanda Albuquerque Santos';
    const greet = () => document.querySelector('.gp-greet')!;
    const mark = () => greet().querySelector('.gp-mark')!;

    async function sendAgain(toggleOwn: boolean) {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      await guest('householdReturning');
      fireEvent.click(button('Change my answer'));
      if (toggleOwn) fireEvent.click(button(`${NAMED} is coming`));
      fireEvent.click(button('Continue'));
      while (screen.queryByRole('button', { name: 'Send my answer' }) == null) {
        fireEvent.click(button('Next'));
      }
      fireEvent.click(button('Send my answer'));
      await act(() => vi.advanceTimersByTimeAsync(3000));
    }

    it.each(['householdReturning', 'householdChiefSeated'])(
      'misses the named guest, with Not coming’s mark, in %s',
      async (state) => {
        await guest(state);

        expect(screen.getByRole('heading', { name: `We’ll miss you, ${NAMED}.` })).toBeDefined();
        expect(screen.queryByRole('heading', { name: /See you there/ })).toBeNull();
        expect(mark().classList.contains('is-not-coming')).toBe(true);
        expect(screen.getByText(/^You answered Coming on/)).toBeDefined();
        expect(screen.getByText(`Not coming: ${NAMED}`)).toBeDefined();
        expect(button('Change my answer')).toBeDefined();
      },
    );

    it('keeps it after sending again with the named guest still Not coming', async () => {
      await sendAgain(false);

      expect(screen.getByRole('heading', { name: `We’ll miss you, ${NAMED}.` })).toBeDefined();
    });

    it('brings back See you there once the named guest is Coming', async () => {
      await sendAgain(true);

      expect(screen.getByRole('heading', { name: `See you there, ${NAMED}.` })).toBeDefined();
      expect(mark().classList.contains('is-coming')).toBe(true);
    });

    it('keeps the sent heading when the toggles are left without sending', async () => {
      await guest('householdReturning');
      fireEvent.click(button('Change my answer'));
      fireEvent.click(button(`${NAMED} is coming`));
      fireEvent.click(button('Keep my answer'));

      expect(screen.getByRole('heading', { name: `We’ll miss you, ${NAMED}.` })).toBeDefined();
      expect(screen.getByText(`Not coming: ${NAMED}`)).toBeDefined();
      expect(screen.getByText(HOUSEHOLD_DOOR)).toBeDefined();
    });

    it('greets an everyone-Coming household as Coming after toggles it did not send', async () => {
      await sendEveryone();
      fireEvent.click(button('Change my answer'));
      fireEvent.click(button(`${NAMED} is coming`));
      fireEvent.click(button('Keep my answer'));

      expect(screen.getByRole('heading', { name: `See you there, ${NAMED}.` })).toBeDefined();
      expect(screen.getByText(TODAY_DOOR)).toBeDefined();
    });

    it('leaves the hosts’ recorded reply as Your answer is Coming', async () => {
      await guest('householdByHost');

      expect(screen.getByRole('heading', { name: 'Your answer is Coming.' })).toBeDefined();
      expect(mark().classList.contains('is-coming')).toBe(true);
    });
  });

  describe('the Chief case’s door line (sc-171838)', () => {
    const door = () =>
      screen.getByRole('img', { name: /Your code for the door/ }).closest('section')!;

    it.each([
      'householdReturning',
      'householdChiefSeated',
      'householdChiefSeatedOnTheDay',
      'householdByHost',
    ])('says the code lets the household in, in %s', async (state) => {
      await guest(state);

      expect(within(door()).getByText(HOUSEHOLD_DOOR)).toBeDefined();
      expect(screen.queryByText(TODAY_DOOR)).toBeNull();
    });

    it('keeps today’s line for a household with everyone Coming', async () => {
      await sendEveryone();

      expect(within(door()).getByText(TODAY_DOOR)).toBeDefined();
      expect(screen.queryByText(HOUSEHOLD_DOOR)).toBeNull();
    });

    it.each([
      ['coming', TODAY_DOOR],
      ['comingAlone', 'A screenshot works too.'],
    ])('keeps today’s line for a guest who isn’t a household, in %s', async (state, line) => {
      await guest(state);

      expect(within(door()).getByText(line)).toBeDefined();
      expect(screen.queryByText(HOUSEHOLD_DOOR)).toBeNull();
    });
  });

  it('reopens the saved toggles from Change my answer', async () => {
    await guest('householdReturning');

    expect(screen.getByText('Not coming: Maria Fernanda Albuquerque Santos')).toBeDefined();
    fireEvent.click(button('Change my answer'));
    expect(button('Maria Fernanda Albuquerque Santos is coming').getAttribute('aria-pressed')).toBe(
      'false',
    );
    expect(within(step()).getByText('3 of 4 coming')).toBeDefined();
  });

  it('offers Reload the invitation after the 422 with nobody coming, and no Send my answer', async () => {
    await guest('householdRefusedNobody');

    const check = screen.getByRole('heading', { name: 'Check and send' }).closest('section')!;
    expect(within(check).getByText('Nobody from your household is coming')).toBeDefined();
    expect(
      within(check).getByText(/changed this invitation while you were answering/),
    ).toBeDefined();
    expect(within(check).queryByRole('button', { name: 'Send my answer' })).toBeNull();
    fireEvent.click(button('Reload the invitation'));
    expect(screen.getByRole('heading', { name: 'Who’s coming?' })).toBeDefined();
  });

  it('says a failed Reload the invitation didn’t load, and lets it be pressed again', async () => {
    await guest('householdReloadFailed');

    expect(screen.getByText(/changed this invitation while you were answering/)).toBeDefined();
    expect(screen.getByRole('alert').textContent).toBe(
      'The invitation didn’t load. Check your connection and try again.',
    );
    expect(screen.queryByRole('button', { name: 'Send my answer' })).toBeNull();
    fireEvent.click(button('Reload the invitation'));
    expect(screen.getByRole('heading', { name: 'Who’s coming?' })).toBeDefined();
    expect(screen.queryByText(/didn’t load/)).toBeNull();
  });

  it('offers Reload the invitation after the 422, and no Send my answer', async () => {
    await guest('householdRefused');

    expect(screen.queryByRole('button', { name: 'Send my answer' })).toBeNull();
    fireEvent.click(button('Reload the invitation'));
    expect(screen.getByRole('heading', { name: 'Who’s coming?' })).toBeDefined();
  });
});
