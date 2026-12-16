import { fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };
const AT = '/demo/settings/plan-and-billing';

async function compare(query: string) {
  const router = createMemoryRouter(routes, { initialEntries: [`${AT}${query}`] });
  render(<RouterProvider router={router} />);

  return screen.findByRole('dialog', { name: 'Compare plans' }, FIRST_LOAD);
}

describe('Compare plans at the billing country’s tier (sc-181855)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  it('starts the Country picker on the billing account’s country, with its tier prices', async () => {
    const dialog = await compare('?state=compare&country=NG');
    expect(within(dialog).getByRole('combobox', { name: 'Country' })).toHaveProperty(
      'value',
      'Nigeria',
    );
    expect(
      within(dialog).getByText('Prices depend on the country of your billing address.'),
    ).toBeDefined();
    expect(within(dialog).getByText('$26.88 a month')).toBeDefined();
  });

  it('asks before checkout when the prices shown were another country’s', async () => {
    const dialog = await compare('?state=compare_elsewhere&country=NG');
    expect(within(dialog).getByText('£46.80 a month')).toBeDefined();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Buy Solo' }));

    const ask = await screen.findByRole('alertdialog', {
      name: 'The price for your billing address',
    });
    expect(
      within(ask).getByText(
        'Nigeria is the country of your billing address. The prices you were looking at were for another country: United Kingdom.',
      ),
    ).toBeDefined();
    expect(within(ask).getByText('$26.88 a month')).toBeDefined();

    fireEvent.click(within(ask).getByRole('button', { name: 'Back to plans' }));
    expect(within(dialog).getByRole('combobox', { name: 'Country' })).toHaveProperty(
      'value',
      'Nigeria',
    );
  });

  it('goes straight to checkout where the price shown is the billing country’s', async () => {
    const dialog = await compare('?state=compare&country=GB');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Buy Solo' }));
    expect(screen.queryByRole('alertdialog', { name: /^The price for/u })).toBeNull();
    const checkout = await screen.findByRole('dialog', {
      name: 'Paddle’s hosted checkout, not ours',
    });
    expect(
      within(checkout).getByText('The address country: United Kingdom, filled in'),
    ).toBeDefined();
  });

  it('goes straight to checkout with Kenya shown on a Nigerian account, as the tier is the same', async () => {
    const dialog = await compare('?state=compare&country=NG&shown=KE');
    expect(within(dialog).getByRole('combobox', { name: 'Country' })).toHaveProperty(
      'value',
      'Kenya',
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Buy Solo' }));
    expect(screen.queryByRole('alertdialog', { name: /^The price for/u })).toBeNull();
    const checkout = await screen.findByRole('dialog', {
      name: 'Paddle’s hosted checkout, not ours',
    });
    expect(within(checkout).getByText('The address country: Nigeria, filled in')).toBeDefined();
  });

  it('refuses checkout for a billing account where plans are not sold, without asking', async () => {
    const dialog = await compare('?state=compare&country=RU');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Buy Solo' }));
    expect(screen.queryByRole('alertdialog', { name: /^The price for/u })).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'Paddle’s hosted checkout, not ours' })).toBeNull();
    expect(screen.getByText('Plans are not available in your country yet.')).toBeDefined();
  });

  it('loads the prices for a country chosen on the picker, with no prices or Buy meanwhile', async () => {
    const dialog = await compare('?state=compare_lookup&country=NG');
    expect(within(dialog).getByRole('combobox', { name: 'Country' })).toHaveProperty(
      'value',
      'Brazil',
    );
    expect(within(dialog).getByRole('status')).toHaveProperty(
      'textContent',
      'Loading the prices for Brazil…',
    );
    expect(within(dialog).queryByText('$26.88 a month')).toBeNull();
    expect(within(dialog).queryByRole('button', { name: 'Buy Solo' })).toBeNull();
  });

  it('says the prices did not load, and Try again loads them', async () => {
    const dialog = await compare('?state=compare_lookup_failed&country=NG');
    expect(within(dialog).getByRole('alert').textContent).toContain(
      'The prices for Brazil did not load. Try again, or choose another country.',
    );
    expect(within(dialog).queryByRole('button', { name: 'Buy Solo' })).toBeNull();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Try again' }));
    expect(within(dialog).getByText('Loading the prices for Brazil…')).toBeDefined();
    expect(
      await within(dialog).findByRole('button', { name: 'Buy Solo' }, { timeout: 3000 }),
    ).toBeDefined();
    expect(within(dialog).queryByRole('alert')).toBeNull();
  });
});
