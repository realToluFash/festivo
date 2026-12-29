import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { cssRule, stylesheet } from '../test-styles.ts';
import { resetSample } from './events.ts';

const tested = config();
const SLOW = { timeout: 30000 };
const WAIT = { timeout: 10000 };
const AT = '/demo/events/evt-wed-4/seating';

async function seating(state: string) {
  cleanup();
  render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: [`${AT}?state=${state}`] })}
    />,
  );
  await screen.findByRole('heading', { level: 1, name: 'Seating' }, WAIT);
}

function panel(): HTMLElement {
  return screen.getByRole('complementary', { name: 'Assistant' });
}

function card(): HTMLElement {
  return within(panel()).getByRole('region', { name: /^A plan for / });
}

function said(): string {
  return screen
    .getAllByRole('status')
    .map((one) => one.textContent ?? '')
    .join(' | ');
}

let fetched: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  resetSample();
  fetched = vi.spyOn(globalThis, 'fetch');
});

afterEach(() => {
  const calls = [...fetched.mock.calls];

  fetched.mockRestore();
  expect(calls).toEqual([]);
});

describe('companionsLeft’s top carries the Assistant, as the product’s Seating does (sc-177723 #185312)', () => {
  it('shows the Assistant closed, and opens it on the plan the page holds', SLOW, async () => {
    await seating('companionsLeft');
    const button = screen.getByRole('button', { name: 'Assistant' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('complementary', { name: 'Assistant' })).toBeNull();
    fireEvent.click(button);
    expect(await screen.findByRole('complementary', { name: 'Assistant' })).toBeDefined();
  });
});

describe('the assistant proposes seats (sc-3993)', () => {
  it('offers the three chips and the drafts left, and no cost on the card', SLOW, async () => {
    await seating('seatAskEmpty');
    const chips = within(panel())
      .getAllByRole('button')
      .map((one) => one.textContent);

    expect(chips).toEqual(
      expect.arrayContaining([
        'Seat everyone without a seat',
        'Seat the Friends',
        'Fill the tables with space',
      ]),
    );
    expect(panel().textContent).toContain('12 of 100 included drafts left this month');
  });

  it('draws each chip as a bordered pill, as the product does', () => {
    const chip = cssRule('.sa-chip', stylesheet(import.meta.dirname, 'seatAssist.css'));

    expect(chip).toContain('border-radius: var(--radiusPill)');
    expect(chip).toContain('box-shadow: inset 0 0 0 1.5px var(--colorControlBorder)');
  });

  it('accepts a table at a time, tab order Accept then Discard', SLOW, async () => {
    await seating('seatProposed');
    const buttons = within(card())
      .getAllByRole('button')
      .map((one) => one.getAttribute('aria-label') ?? one.textContent);

    expect(buttons).toEqual([
      'Accept Table 4',
      'Discard Table 4',
      'Accept Table 8',
      'Discard Table 8',
      'Accept Table 10',
      'Discard Table 10',
      'Accept all (9 guests)',
      'Discard',
    ]);
    fireEvent.click(within(card()).getByRole('button', { name: 'Accept Table 8' }));

    expect(said()).toContain('3 seated at Table 8. Guests aren’t told until you message them.');
    expect(screen.getByRole('button', { name: 'Undo', description: '' })).toBeTruthy();
    expect(within(card()).queryByRole('button', { name: 'Accept Table 8' })).toBeNull();
  });

  it('keeps an accepted row’s names once another row is accepted', SLOW, async () => {
    await seating('seatProposed');
    fireEvent.click(within(card()).getByRole('button', { name: 'Accept Table 8' }));
    fireEvent.click(within(card()).getByRole('button', { name: 'Accept Table 4' }));
    const eight = within(card()).getByRole('heading', { level: 4, name: 'Table 8' });

    expect(eight.closest('li')?.textContent).toContain('Amaka + 2');
  });

  it('keeps Not placed by name once that guest is seated by hand', SLOW, async () => {
    await seating('seatProposed');
    fireEvent.click(screen.getByRole('button', { name: /^Marta Silva/u }));
    fireEvent.click(screen.getByRole('button', { name: 'List' }));
    const seven = screen
      .getAllByRole('row')
      .find((row) => row.querySelector('th')?.textContent?.startsWith('Table 7'));

    fireEvent.click(within(seven!).getByRole('button', { name: 'Seat here' }));
    expect(await screen.findByText('Marta Silva is at Table 7.')).toBeDefined();
    expect(
      within(within(card()).getByRole('region', { name: 'Not placed' })).getByText('Marta Silva'),
    ).toBeDefined();
  });

  it('keeps Left out by name once that guest is seated by hand, in French too', SLOW, async () => {
    await seating('seatLeftOutFr');
    fireEvent.click(screen.getByRole('button', { name: /^Kwame Mensah/u }));
    fireEvent.click(screen.getByRole('button', { name: 'List' }));
    const seven = screen
      .getAllByRole('row')
      .find((row) => row.querySelector('th')?.textContent?.startsWith('Table 7'));

    fireEvent.click(within(seven!).getByRole('button', { name: 'Seat here' }));
    expect(await screen.findByText(/^Kwame Mensah and 1 guest are at Table 7/u)).toBeDefined();
    const left = within(card()).getByRole('region', { name: 'Left out' });

    expect(left.textContent).toContain('Kwame Mensah + 1');
    expect(left.textContent).not.toMatch(/\bkwame\b/u);
  });

  it('ends the card when a colleague runs Auto-seat by group', SLOW, async () => {
    await seating('seatProposed');
    fireEvent.click(within(panel()).getByRole('button', { name: 'Priya runs Auto-seat by group' }));

    expect(within(panel()).queryByRole('region', { name: /^A plan for / })).toBeNull();
    expect(panel().textContent).toContain(
      'Auto-seat by group proposed since this. Ask again once that proposal is accepted or discarded.',
    );
  });

  it('says over the List that dashed seats are only proposed', SLOW, async () => {
    await seating('seatProposedList');

    expect(
      screen.getByText(
        'Dashed seats are proposed, not seated. Nobody is messaged until you accept.',
      ),
    ).toBeTruthy();
  });

  it('shows no chips without seating.manage, and no cost line', SLOW, async () => {
    await seating('seatExplainsOnly');

    expect(panel().textContent).toContain(
      'I can answer questions here, but I do not draft or change anything.',
    );
    expect(
      within(panel()).queryByRole('button', { name: 'Seat everyone without a seat' }),
    ).toBeNull();
    expect(panel().textContent).not.toContain('drafts left');
  });

  it('steps aside while Auto-seat by group has a proposal', SLOW, async () => {
    await seating('seatAutoHas');

    expect(panel().textContent).toContain(
      'Auto-seat by group has a proposal on this plan. Accept or discard it, then ask me to seat guests.',
    );
    expect(
      within(panel()).queryByRole('button', { name: 'Seat everyone without a seat' }),
    ).toBeNull();
  });
});
