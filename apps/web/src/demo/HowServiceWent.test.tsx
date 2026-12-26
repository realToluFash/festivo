import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { cssRule, mediaBlock, stylesheet } from '../test-styles.ts';

const tested = config();

beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
afterEach(() => {
  __setConfig(tested);
  vi.useRealTimers();
});

async function open(state: string): Promise<void> {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/how-service-went?state=${state}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'How service went' }, { timeout: 8000 });
}

const card = (name: string) => screen.getByRole('region', { name });
const download = () => screen.getByRole('button', { name: 'Download CSV' });

describe('/demo/how-service-went (sc-4029)', () => {
  it('reads the night in seven cards, in order, each a table with column headings', async () => {
    await open('populated');
    expect(screen.getByText('Adaeze & Tunde’s wedding · Saturday, Nov 28')).toBeTruthy();
    expect(screen.getByText('Started 19:32 · ended 22:05 · 3 of 4 courses fired')).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Courses',
      'Sent back and owed',
      'The kitchen',
      'What ran out',
      'Flagged guests',
      'Sections and waiters',
      'Requests',
    ]);
    const courses = card('Courses');
    expect(within(courses).getByRole('columnheader', { name: 'Tables behind' })).toBeTruthy();
    const coffee = within(courses).getByRole('row', { name: /Coffee/ });
    expect(within(coffee).getByText('Not fired')).toBeTruthy();
    expect(within(coffee).getAllByText('None')).toHaveLength(6);
  });

  it('carries each figure’s column heading in its own cell, for a row that stands as a block (sc-211473)', async () => {
    await open('populated');
    const starter = within(card('Courses')).getByRole('row', { name: /^Starter/ });
    expect(within(starter).getByRole('cell', { name: 'Median wait 18 min' })).toBeTruthy();
    const mei = within(card('Sections and waiters')).getByRole('row', { name: /Mei Chen/ });
    expect(within(mei).getByRole('rowheader', { name: 'Section A · Mei Chen' })).toBeTruthy();
    expect(within(mei).getByRole('cell', { name: 'Guests served 38' })).toBeTruthy();
    expect(within(mei).queryByRole('cell', { name: /Median wait/ })).toBeNull();
    const total = within(card('Requests')).getByRole('row', { name: /^All requests/ });
    expect(within(total).getByRole('cell', { name: 'Still open 1' })).toBeTruthy();
  });

  it('lists a person on two sections under each, with no wait beside them', async () => {
    await open('populated');
    const sections = card('Sections and waiters');
    expect(within(sections).getAllByRole('rowheader', { name: /Bisi Lawal/ })).toHaveLength(2);
    expect(within(sections).getByText(/do not add up to their section’s/)).toBeTruthy();
  });

  it('ends with the No section row, and lists a helper under the section they helped on', async () => {
    await open('populated');
    const sections = card('Sections and waiters');
    const heads = within(sections)
      .getAllByRole('rowheader')
      .map((h) => h.textContent);
    expect(heads.slice(-2)).toEqual(['No section', 'No section · Grace Udo']);
    expect(heads).toContain('Section C · Tomi Ade');
  });

  it('gives every course its own line in The kitchen on a quiet night', async () => {
    await open('quiet');
    const kitchen = card('The kitchen');
    expect(within(kitchen).getAllByRole('heading', { level: 3 })).toHaveLength(4);
    expect(within(kitchen).getAllByText('No item was preparing.')).toHaveLength(4);
  });

  it('says no request was declined on a night with requests and no decline', async () => {
    await open('quiet');
    const requests = card('Requests');
    expect(
      within(requests).getByRole('heading', { name: 'Why requests were declined' }),
    ).toBeTruthy();
    expect(within(requests).getByText('No request was declined.')).toBeTruthy();
  });

  it('shows what ran out, a diet reading None, and the declined reasons in quotes', async () => {
    await open('populated');
    expect(within(card('What ran out')).getByText('Without Plantain · 8')).toBeTruthy();
    expect(within(card('What ran out')).getByText('Not again')).toBeTruthy();
    const halal = within(card('Flagged guests')).getByRole('row', { name: /Halal/ });
    expect(within(halal).getByText('None')).toBeTruthy();
    const requests = card('Requests');
    expect(within(requests).getByText('AC, not yet built')).toBeTruthy();
    expect(within(requests).getByRole('row', { name: /All requests/ }).textContent).toContain('19');
    expect(
      within(requests).getByText('“Sorry, the kitchen has no more bread rolls.”'),
    ).toBeTruthy();
  });

  it('shows each empty line before any course was fired', async () => {
    await open('notFired');
    expect(screen.getByText('No course was fired.')).toBeTruthy();
    expect(within(card('The kitchen')).getAllByText('No item was preparing.')).toHaveLength(4);
    expect(screen.getByText('Nothing ran out.')).toBeTruthy();
    expect(screen.getByText('No flagged guest was due an order.')).toBeTruthy();
    expect(
      within(card('Flagged guests')).getByText('Counts only. A diet rules nothing out.'),
    ).toBeTruthy();
    expect(screen.getAllByText('Nobody worked this section.')).toHaveLength(4);
    expect(screen.getByText('No requests were raised.')).toBeTruthy();
    expect(within(card('Courses')).getAllByText('Not fired')).toHaveLength(4);
  });

  it('reads None in the times and waits of a course fired with nobody served', async () => {
    await open('nobodyServed');
    const coffee = within(card('Courses')).getByRole('row', { name: /Coffee/ });
    expect(within(coffee).getByText('22:01')).toBeTruthy();
    expect(within(coffee).getByText('0 of 103')).toBeTruthy();
    expect(within(coffee).getAllByText('None')).toHaveLength(4);
  });

  it('says it is working, as a status, with Download CSV unavailable', async () => {
    await open('loading');
    expect(screen.getByText('Working out how service went…').getAttribute('role')).toBe('status');
    expect(download().getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(download());
    expect(screen.queryByText(/Downloaded/)).toBeNull();
  });

  it('says it did not load, as an alert, and Try again reads again', async () => {
    await open('failed');
    vi.useFakeTimers();
    expect(screen.getByRole('alert').textContent).toContain('How service went did not load.');
    expect(download().getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByText('Working out how service went…')).toBeTruthy();
    act(() => vi.advanceTimersByTime(1300));
    expect(screen.getByRole('heading', { level: 2, name: 'Courses' })).toBeTruthy();
  });

  it('downloads one zip and says so politely', async () => {
    await open('populated');
    vi.useFakeTimers();
    fireEvent.click(download());
    act(() => vi.advanceTimersByTime(700));
    const said = screen.getByText('Downloaded how-service-went-2026-11-28.zip · 8 CSV files');
    expect(said.getAttribute('aria-live')).toBe('polite');
  });

  it('says Not downloaded with Try again, leaves the page, and then downloads', async () => {
    await open('downloadFailed');
    vi.useFakeTimers();
    fireEvent.click(download());
    act(() => vi.advanceTimersByTime(700));
    expect(screen.getByText('Not downloaded.')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Courses' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    act(() => vi.advanceTimersByTime(700));
    expect(screen.getByText(/Downloaded how-service-went-2026-11-28.zip/)).toBeTruthy();
  });

  it('shows the erased night with its times and totals and nobody named (sc-207713)', async () => {
    await open('staffErased');
    expect(screen.getByText('Staff names were permanently erased.')).toBeTruthy();
    const ranOut = card('What ran out');
    expect(within(ranOut).getByRole('cell', { name: 'Run out at 20:31' })).toBeTruthy();
    expect(within(ranOut).getByRole('cell', { name: 'Available again at 20:49' })).toBeTruthy();
    expect(within(ranOut).getByRole('cell', { name: 'Available again at Not again' })).toBeTruthy();
    const sections = card('Sections and waiters');
    expect(
      within(sections)
        .getAllByRole('rowheader')
        .map((h) => h.textContent),
    ).toEqual(['Section A', 'Section B', 'Section C', 'No section']);
    expect(within(sections).queryByText('Nobody worked this section.')).toBeNull();
    expect(within(sections).queryByText(/A person’s figures/)).toBeNull();
    const requests = card('Requests');
    expect(within(requests).getByRole('cell', { name: 'Declined at 20:48' })).toBeTruthy();
    expect(within(requests).queryByRole('columnheader', { name: 'Declined by' })).toBeNull();
  });

  it('says guest details were erased in Flagged guests, and still names staff (sc-210687)', async () => {
    await open('guestErased');
    const flagged = card('Flagged guests');
    expect(within(flagged).getByText('Guest details were erased.')).toBeTruthy();
    expect(within(flagged).queryByRole('table')).toBeNull();
    expect(within(flagged).queryByText('Counts only. A diet rules nothing out.')).toBeNull();
    expect(screen.queryByText('No flagged guest was due an order.')).toBeNull();
    expect(screen.queryByText('Staff names were permanently erased.')).toBeNull();
    expect(within(card('What ran out')).getByText('20:52 · Gbenga Salami')).toBeTruthy();
    expect(screen.getByText('Finished')).toBeTruthy();
  });

  it('says both were erased, each in its own place (sc-210687)', async () => {
    await open('guestAndStaffErased');
    expect(screen.getByText('Staff names were permanently erased.')).toBeTruthy();
    const flagged = card('Flagged guests');
    expect(within(flagged).getByText('Guest details were erased.')).toBeTruthy();
    expect(within(flagged).queryByText('Counts only. A diet rules nothing out.')).toBeNull();
    expect(
      within(card('Requests')).queryByRole('columnheader', { name: 'Declined by' }),
    ).toBeNull();
  });

  it('names who acted, and says nothing was erased, on the ordinary night', async () => {
    await open('populated');
    expect(screen.queryByText(/Staff names were permanently erased/)).toBeNull();
    expect(within(card('What ran out')).getByText('20:52 · Gbenga Salami')).toBeTruthy();
    expect(
      within(card('Requests')).getByRole('columnheader', { name: 'Declined by' }),
    ).toBeTruthy();
  });

  it('opens with the confirmation already said', async () => {
    await open('downloaded');
    expect(
      screen.getByText('Downloaded how-service-went-2026-11-28.zip · 8 CSV files'),
    ).toBeTruthy();
  });
});

describe('How service went from 320 px up (sc-211473)', () => {
  const sheet = stylesheet(import.meta.dirname, 'howServiceWent.css');
  const container = (name: string, query: string) =>
    mediaBlock(query, sheet.replace(`@container ${name} ${query} {`, `@media ${query} {`));

  it('measures the card, not the window, since the sidebar takes its own share', () => {
    expect(cssRule('.hsw-card', sheet)).toContain('container: hsw-card / inline-size;');
    const blocks = container('hsw-card', '(width < 46rem)');
    expect(cssRule('.hsw-table thead', blocks)).toContain('display: none;');
    expect(cssRule('.hsw-table tr', blocks)).toContain('display: grid;');
    expect(cssRule('.hsw-col', blocks)).toContain('display: block;');
    expect(cssRule('.hsw-col', sheet)).toContain('display: none;');
  });

  it('drops Download CSV under the words, and never lets a table column break a word', () => {
    expect(cssRule('.hsw-head-row', container('hsw-header', '(width < 34rem)'))).toContain(
      'flex-direction: column;',
    );
    expect(cssRule('.hsw-table :is(th, td, span)', sheet)).toContain('overflow-wrap: break-word;');
  });
});

describe('the How service went row on Overview (sc-4029)', () => {
  it('shows once service has ended and opens the page', async () => {
    const router = createMemoryRouter(routes, {
      initialEntries: ['/demo/events/evt-wed-4?state=serviceEnded'],
    });
    render(<RouterProvider router={router} />);
    const row = await screen.findByRole('link', { name: /How service went/ }, { timeout: 8000 });
    expect(row.textContent).toContain('Service ended Saturday, Nov 28 · 3 of 4 courses fired');
    expect(row.getAttribute('href')).toBe('/demo/how-service-went');
  });

  it('is not there before service has ended', async () => {
    const router = createMemoryRouter(routes, { initialEntries: ['/demo/events/evt-wed-4'] });
    render(<RouterProvider router={router} />);
    await screen.findAllByRole('heading', { level: 1 }, { timeout: 8000 });
    expect(screen.queryByRole('link', { name: /How service went/ })).toBeNull();
  });
});
