import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { VW } from './dishVariants.ts';
import { resetSample } from './events.ts';
import {
  CW,
  type CoursesStateName,
  costFromLibrary,
  costSavedLine,
  coursesAt,
  offersLibrary,
} from './menuCourses.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };

async function menu(state: CoursesStateName, more = '') {
  cleanup();
  const router = createMemoryRouter(routes, { initialEntries: [coursesAt(state, more)] });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: CW.title }, WAIT);
}

const panel = (): HTMLElement => screen.getByRole('complementary');
const said = (): string => document.getElementById('mc-said')?.textContent ?? '';
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const pressLast = (name: string) =>
  fireEvent.click(screen.getAllByRole('button', { name }).at(-1) as HTMLElement);
const field = (id: string) => document.getElementById(id) as HTMLInputElement;
const type = (id: string, value: string) => fireEvent.change(field(id), { target: { value } });

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  resetSample();
});

describe('a dish’s cost on the event Menu (sc-100)', () => {
  it('fills from a Last price in the event’s currency and leaves another blank', () => {
    expect(costFromLibrary({ minor: 1400, currency: 'EUR' }, 'EUR')).toEqual({
      cost: { minor: 1400, currency: 'EUR' },
      filled: true,
    });
    expect(costFromLibrary({ minor: 550, currency: 'GBP' }, 'EUR')).toEqual({ pricedIn: 'GBP' });
    expect(costFromLibrary(null, 'EUR')).toEqual({});
  });

  it('offers the library only a cost that would change it', () => {
    const library = { inLibrary: true, price: { minor: 1400, currency: 'EUR' } };
    expect(offersLibrary({ minor: 1400, currency: 'EUR' }, library)).toBe(false);
    expect(offersLibrary({ minor: 1600, currency: 'EUR' }, library)).toBe(true);
    expect(offersLibrary({ minor: 1400, currency: 'EUR' }, { inLibrary: true, price: null })).toBe(
      true,
    );
    expect(offersLibrary({ minor: 1600, currency: 'EUR' }, { ...library, inLibrary: false })).toBe(
      false,
    );
    expect(offersLibrary(null, library)).toBe(false);
  });

  it('says what happened to the library, and nothing when the cost is the same', () => {
    const library = { inLibrary: true, price: { minor: 1400, currency: 'EUR' } };
    const how = { toLibrary: false, library, lang: 'en' as const };
    const cost = { minor: 1600, currency: 'EUR' };
    expect(costSavedLine('Suya', cost, cost, how)).toBeNull();
    expect(costSavedLine('Suya', cost, cost, { ...how, toLibrary: true })).toBe(
      CW.costToLibrary('Suya', 'EUR 16.00'),
    );
    expect(costSavedLine('Suya', null, cost, how)).toBe(
      'Suya now costs EUR 16.00 a cover at this event. Its last price in the library stays EUR 14.00.',
    );
    expect(costSavedLine('Suya', null, cost, { ...how, toLibrary: true })).toBe(
      CW.costToLibrary('Suya', 'EUR 16.00'),
    );
    expect(costSavedLine('Suya', cost, null, how)).toBe(CW.costCleared('Suya'));
  });

  it('shows a filled cost, then saves a new one to the library', SLOW, async () => {
    await menu('costFilled');

    expect(field('lib-amount').value).toBe('14.00');
    expect(within(panel()).getByText(CW.costFilled)).toBeTruthy();
    expect(document.getElementById('mc-to-library')).toBeNull();
    type('lib-amount', '16.00');
    expect(within(panel()).queryByText(CW.costFilled)).toBeNull();
    expect(within(panel()).getByText(CW.toLibraryReplaces('EUR 14.00'))).toBeTruthy();
    fireEvent.click(field('mc-to-library'));
    press(CW.saveChanges);
    expect(said()).toContain(CW.costToLibrary('Beef suya skewers', 'EUR 16.00'));
  });

  it('leaves a cost from another currency blank, and names it', SLOW, async () => {
    await menu('costOther');

    expect(field('lib-amount').value).toBe('');
    expect(field('lib-amount').placeholder).toBe(CW.noCostYet);
    expect(within(panel()).getByText(VW.pricedIn('GBP'))).toBeTruthy();
    type('lib-amount', '6.00');
    expect(within(panel()).getByText(CW.pricedInTyped('GBP'))).toBeTruthy();
    expect(within(panel()).getByText(CW.toLibraryReplaces('GBP 5.50'))).toBeTruthy();
    press(CW.saveChanges);
    expect(said()).toContain('Coconut rice now costs EUR 6.00 a cover at this event.');
  });

  it('refuses a cost that is not a number, and saves nothing', SLOW, async () => {
    await menu('costWrong');

    expect(within(panel()).getByText(VW.costWrong('12.50'))).toBeTruthy();
    expect(document.activeElement?.id).toBe('lib-amount');
    expect(said()).toBe('');
  });

  it('refuses a cost in the event’s old currency once, keeping the number', SLOW, async () => {
    await menu('costStale');

    press(CW.saveChanges);
    expect(within(panel()).getByText(VW.staleCurrency('GBP'))).toBeTruthy();
    expect(field('lib-amount').value).toBe('16.00');
    expect(document.activeElement?.id).toBe('lib-amount');
    expect(said()).toBe('');
    press(CW.saveChanges);
    expect(said()).toContain('Catfish pepper soup now costs GBP 16.00 a cover at this event.');
  });

  it('refuses a variant’s cost in the old currency the same way', SLOW, async () => {
    await menu('costStaleVariant');

    press(VW.saveVariant);
    expect(within(panel()).getByText(VW.staleCurrency('GBP'))).toBeTruthy();
    expect(field('vb0-amount').value).toBe('12.00');
    expect(document.activeElement?.id).toBe('vb0-amount');
  });

  it('adds a library dish priced in another currency unpriced, and says so', SLOW, async () => {
    await menu('costAddLibrary');

    press(CW.addAria('Beef suya skewers'));
    expect(within(panel()).queryByRole('button', { name: CW.setTheCost })).toBeNull();
    press(CW.addAria('Jollof rice'));
    expect(within(panel()).getByText(/Last priced in GBP\. Set this event’s cost\./)).toBeTruthy();
    press(CW.setTheCost);
    expect(within(panel()).getByRole('heading', { name: CW.editDish })).toBeTruthy();
    expect(field('lib-amount').value).toBe('');
    expect(within(panel()).getByText(VW.pricedIn('GBP'))).toBeTruthy();
    expect(document.activeElement?.id).toBe('lib-amount');
  });

  it('drops a dish’s cost once it takes variants', SLOW, async () => {
    await menu('costOther');

    press(CW.cancel);
    pressLast('Add variant to Coconut rice');
    type('vb0-name', 'Chicken');
    fireEvent.click(field('vb0-none'));
    type('vb1-name', 'Fish');
    fireEvent.click(field('vb1-has-fish'));
    press(VW.addVariants);
    press('Remove Fish…');
    press(VW.makeSingle);
    pressLast(CW.editAria('Coconut rice'));
    expect(field('lib-amount').value).toBe('');
    expect(within(panel()).queryByText(VW.pricedIn('GBP'))).toBeNull();
    expect(within(panel()).queryByText(CW.costFilled)).toBeNull();
  });

  it('has no Cost section without budget.read', SLOW, async () => {
    await menu('costFilled', '&budget=no');

    expect(document.getElementById('lib-amount')).toBeNull();
    expect(within(panel()).queryByText(CW.costPerCover)).toBeNull();
  });
});
