import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';

const tested = config();
const SLOW = { timeout: 20000 };

async function page(to: string) {
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [to] })} />);
  await screen.findByRole(
    'heading',
    { level: 1, name: 'Funmi & Dayo’s after-party' },
    { timeout: 8000 },
  );
}

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  resetSample();
});

const SUMMARY = (from: string, to: string) =>
  `Sat, Mar 20, 2027, ${from} – Sun, Mar 21, 2027, ${to}Dates · 2 days · UTC`;

describe('Dates on a draft whose response has no usable time zone (sc-189079)', () => {
  it('opens with UTC chosen and the stored overnight times', SLOW, async () => {
    await page('/demo/events/evt-utc-1?state=datesUtc');

    const dates = screen.getByRole('group', { name: 'Dates' });

    expect((within(dates).getByLabelText('Starts, Date') as HTMLInputElement).value).toBe(
      '2027-03-20',
    );
    expect((within(dates).getByLabelText('Starts, Time') as HTMLInputElement).value).toBe('18:00');
    expect((within(dates).getByLabelText('Ends, Date') as HTMLInputElement).value).toBe(
      '2027-03-21',
    );
    expect((within(dates).getByLabelText('Ends, Time') as HTMLInputElement).value).toBe('02:00');
    expect(dates.textContent).toContain('UTC (UTC+00:00)');
    expect(document.body.textContent).toContain(SUMMARY('18:00', '02:00'));
  });

  it('carries the end with a start moved to 19:00, as every Dates editor does', SLOW, async () => {
    await page('/demo/events/evt-utc-1?state=datesUtc');

    const dates = screen.getByRole('group', { name: 'Dates' });

    fireEvent.change(within(dates).getByLabelText('Starts, Time'), { target: { value: '19:00' } });
    fireEvent.click(within(dates).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(document.body.textContent).toContain(SUMMARY('19:00', '03:00')));
  });

  it('saves an end moved to 03:00 and keeps the start at 18:00 in UTC', SLOW, async () => {
    await page('/demo/events/evt-utc-1?state=datesUtc');

    const dates = screen.getByRole('group', { name: 'Dates' });

    fireEvent.change(within(dates).getByLabelText('Ends, Time'), { target: { value: '03:00' } });
    fireEvent.click(within(dates).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(document.body.textContent).toContain(SUMMARY('18:00', '03:00')));
  });
});
