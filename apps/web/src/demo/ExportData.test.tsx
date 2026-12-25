import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };
const AT = '/demo/settings/data-and-control/export';

async function exporting(query = '') {
  const router = createMemoryRouter(routes, { initialEntries: [`${AT}${query}`] });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Export all data' }, FIRST_LOAD);
}

const STAFF_ROW =
  'For each event, staff names, mobile numbers, email addresses, linked organisation members, jobs, hours worked, individual hourly rates and flat fees. Also includes all event jobs and their shifts, with shift times, how many people are needed and who is assigned.';

describe('Data and control › Export all data (sc-612)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  it('says what the archive holds, under the card', async () => {
    await exporting();

    expect(screen.getByText('Take everything Ire Events holds')).toBeDefined();
    expect(screen.getByRole('heading', { level: 2, name: 'What the archive holds' })).toBeDefined();
    expect(screen.getByText('Events with their People')).toBeDefined();
    expect(
      within(
        screen
          .getByRole('heading', { level: 2, name: 'What the archive holds' })
          .closest('section') as HTMLElement,
      )
        .getAllByRole('listitem')
        .map((row) => row.textContent?.split(':')[0]),
    ).toEqual([
      'The organisation',
      'Members with their role, state and when they joined; invitations and requests to join',
      'Events with their People',
      'Each event’s guests and companions',
      'Each event’s seating',
      'Each event’s menu',
      'Each event’s run of show',
      STAFF_ROW,
      'Each event’s cost lines',
      'The organisation’s vendors',
      'Enquiries',
    ]);
    expect(screen.getByText(/^One \.zip: a JSON file of everything/u).textContent).toContain(
      'notification deliveries; the assistant’s log; photos; each event’s change history; and the audit log, which Audit log exports.',
    );
  });

  it.each(['', '?state=not_owner&as=julien'])(
    'names hours, hourly rates and flat fees among the staff records (sc-206777) %s',
    async (query) => {
      await exporting(query);

      expect(screen.getByText(/^For each event, staff names/u).textContent).toBe(STAFF_ROW);
    },
  );

  it('keeps the ten rows, with no enquiries, in a Free organisation (sc-31226)', async () => {
    await exporting('?plan=free');

    const rows = within(
      screen
        .getByRole('heading', { level: 2, name: 'What the archive holds' })
        .closest('section') as HTMLElement,
    ).getAllByRole('listitem');

    expect(rows).toHaveLength(10);
    expect(rows.at(-1)?.textContent).toMatch(/^The organisation’s vendors/u);
  });

  it('exports, prepares, is ready, and is used up by its one download', async () => {
    await exporting();
    fireEvent.click(screen.getByRole('button', { name: 'Export all data' }));

    expect(screen.getByText('Preparing your export')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Download' })).toBeNull();
    await waitFor(() => expect(screen.getByText('Your export is ready')).toBeDefined(), {
      timeout: 4000,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Download' }));

    expect(screen.getByText('Your export was downloaded')).toBeDefined();
    expect(
      screen.getByText('Downloaded Monday, Oct 19 at 10:05 BST. Its link is used up.'),
    ).toBeDefined();
  });

  it.each([
    ['ex_ready_other', 'Ire Events’s export is ready'],
    ['ex_expired', 'Your export’s link has ended'],
    ['ex_failed', 'Your export did not finish'],
    ['not_owner', 'Only an owner exports Ire Events’s data'],
    ['ex_used_link', 'This download has been used. It downloads nothing now.'],
    [
      'ex_limited',
      'The next export can start on Tuesday, Oct 20 at 09:30 BST. Nothing was started.',
    ],
  ])('opens %s with its words', async (state, words) => {
    await exporting(`?state=${state}`);

    expect(screen.getByText(words)).toBeDefined();
  });

  it('gives an admin no step, ever', async () => {
    await exporting('?state=ex_ready_other');

    expect(screen.queryByRole('button', { name: 'Download' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Export all data' })).toBeNull();
  });

  it('says a refused second export above the card, as an alert', async () => {
    await exporting('?state=ex_limited');

    expect(screen.getByRole('alert').textContent).toContain('Nothing was started.');
    expect(screen.getByText('Your export was downloaded')).toBeDefined();
  });

  it('tries again from a failed export', async () => {
    await exporting('?state=ex_failed');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(screen.getByText('Preparing your export')).toBeDefined();
  });

  it('loads, and fails with a way to try again', async () => {
    await exporting('?state=failed');

    expect(screen.getByText('We could not load Export all data.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByText('Loading Export all data…')).toBeDefined();
  });
});
