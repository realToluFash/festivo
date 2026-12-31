import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { SEND_MS, startOf } from './guest.ts';
import {
  type EventDates,
  GUEST_DATES_PAGES,
  GUEST_DATES_STATES,
  daysOf,
  lastMoment,
} from './guestDates.ts';

const SLOW = { timeout: 15000 };
const tested = config();
const LONDON = 'Europe/London';

const dates = (startsAt: string, endsAt: string | null, timeZone = LONDON): EventDates => ({
  startsAt,
  endsAt,
  timeZone,
});
const days = (event: EventDates) => {
  const { firstDay, lastDay, last } = daysOf(event, 'en-GB', false);

  return [firstDay, last == null ? null : lastDay];
};

async function guest(state: string) {
  render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: [`/demo/guest?state=${state}`] })}
    />,
  );
  await screen.findByRole('banner');
}

const cover = () => document.querySelector('.gp-cover-line') as HTMLElement;
const row = () => document.querySelector('.gp-details .gp-row') as HTMLElement;
const shown = (within: HTMLElement) =>
  [...within.querySelectorAll('time')].map((one) => one.dateTime);

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  __setConfig(tested);
  vi.useRealTimers();
});

describe('the last day that counts (sc-4330)', () => {
  it('gives an end at 00:00 in the event’s zone to the day before', () => {
    expect(days(dates('2027-06-12T15:00:00Z', '2027-06-13T23:00:00Z'))).toEqual([
      '2027-06-12',
      '2027-06-13',
    ]);
    expect(days(dates('2027-06-12T15:00:00Z', '2027-06-12T23:00:00Z'))).toEqual([
      '2027-06-12',
      null,
    ]);
  });

  it('keeps the day of an end one minute, or one second, past midnight', () => {
    expect(days(dates('2027-06-12T15:00:00Z', '2027-06-13T23:01:00Z'))[1]).toBe('2027-06-14');
    expect(days(dates('2027-06-12T15:00:00Z', '2027-06-13T23:00:01Z'))[1]).toBe('2027-06-14');
  });

  it('reads midnight in the event’s zone, not in UTC', () => {
    expect(days(dates('2027-06-12T15:00:00Z', '2027-06-14T00:00:00Z'))[1]).toBe('2027-06-14');
    expect(days(dates('2027-06-12T15:00:00Z', '2027-06-14T04:00:00Z', 'America/New_York'))[1]).toBe(
      '2027-06-13',
    );
  });

  it('shows the start alone when the end is missing or not after it', () => {
    const start = '2027-06-12T15:00:00Z';

    expect(days(dates(start, null))).toEqual(['2027-06-12', null]);
    expect(lastMoment(dates(start, '2027-06-11T15:00:00Z'))).toEqual(new Date(start));
  });
});

describe('the range in the reader’s language', () => {
  it.each(['en-GB', 'es-ES', 'fr-FR', 'pt-PT'])(
    '%s: the two days are the browser’s own range, cut at its dash',
    (locale) => {
      for (const { starts } of Object.values(GUEST_DATES_STATES)) {
        const event = 'dates' in starts ? starts.dates : null;
        if (event == null) continue;
        const { first, last, firstDay, lastDay } = daysOf(event, locale, true);
        if (last == null) continue;
        const whole = new Intl.DateTimeFormat(locale, {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
          year: 'numeric',
          timeZone: event.timeZone,
        }).formatRange(new Date(event.startsAt), lastMoment(event));

        expect(whole.startsWith(first)).toBe(true);
        expect(whole.endsWith(last)).toBe(true);
        expect(whole.slice(first.length, -last.length)).toMatch(/^\s*[–-]\s*$/u);
        expect(last).toContain(lastDay.slice(0, 4));
        if (firstDay.slice(0, 4) !== lastDay.slice(0, 4))
          expect(first).toContain(firstDay.slice(0, 4));
      }
    },
  );

  it('names both years across a year even where the year is left out', () => {
    const { first, last } = daysOf(
      dates('2026-12-30T18:00:00Z', '2027-01-02T15:00:00Z'),
      'en-GB',
      false,
    );

    expect(first).toContain('2026');
    expect(last).toContain('2027');
  });
});

describe('the days on the guest’s page (sc-219529)', () => {
  it('is linked from the demo home under its own heading', SLOW, async () => {
    render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/demo'] })} />);
    fireEvent.click(
      await screen.findByRole('button', { name: '29 · Today · where signing in lands' }, SLOW),
    );
    const head = screen.getByRole('heading', { level: 3, name: /first and last day/u });
    const links = within(head.nextElementSibling as HTMLElement)
      .getAllByRole('link')
      .map((one) => one.getAttribute('href'));

    expect(links).toEqual(GUEST_DATES_PAGES.flatMap((one) => one.states).map((one) => one.to));
  });

  it.each(['open', 'openNoDate', 'coming', 'replyByClosed', 'paused', 'calledOff', 'over', 'zone'])(
    '%s: first day, last day, then the start time once, in the cover and in the row',
    async (state) => {
      await guest(state);

      for (const place of [cover(), row()]) {
        expect(shown(place)).toEqual(['2026-11-05', '2026-11-07']);
        expect(place.textContent).toMatch(/5.*–.*7.*18:00/u);
        expect(place.textContent?.match(/18:00/gu)).toHaveLength(1);
      }
    },
  );

  it('keeps both days on the confirmation, straight after sending', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await guest('check');
    fireEvent.click(screen.getByRole('button', { name: 'Send my answer' }));
    await act(() => vi.advanceTimersByTimeAsync(SEND_MS + 100));

    expect(screen.getByRole('heading', { name: /^See you there/u })).toBeDefined();
    expect(shown(cover())).toEqual(['2026-11-05', '2026-11-07']);
    expect(shown(row())).toEqual(['2026-11-05', '2026-11-07']);
  });

  it('keeps the days at the head on the event’s day, the time only where there is no Where', async () => {
    await guest('onTheDay');
    expect(shown(cover())).toEqual(['2026-11-05', '2026-11-07']);
    expect(cover().textContent).not.toContain('18:00');
  });

  it('puts the time beside the days on the event’s day with no Where', async () => {
    await guest('onTheDayNoWhere');

    expect(shown(cover())).toEqual(['2026-11-05', '2026-11-07']);
    expect(cover().textContent).toContain('18:00');
  });

  it.each(['openOneDay', 'openNoEnd'])('%s: one date and the start time', async (state) => {
    await guest(state);

    expect(shown(cover())).toEqual(['2026-11-05']);
    expect(shown(row())).toEqual(['2026-11-05']);
    expect(row().textContent).toBe('Thursday, November 5, 202618:00');
  });

  it('openNoStart: no date and no time, the venue still there', async () => {
    await guest('openNoStart');

    expect(startOf('openNoStart').dates).toBeNull();
    expect(cover().textContent).toBe('The Landmark');
    expect(document.querySelector('.gp-details time')).toBeNull();
    expect(row().textContent).toContain('The Landmark');
  });

  it('counts the days in the event’s zone for a reader whose own date differs', async () => {
    await guest('openMidnightAway');

    expect(shown(cover())).toEqual(['2027-06-12', '2027-06-13']);
    expect(row().textContent).toContain('16:00 Europe/London');
  });
});
