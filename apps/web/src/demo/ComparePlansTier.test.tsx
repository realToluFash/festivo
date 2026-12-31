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

function choose(dialog: HTMLElement, name: string) {
  const field = within(dialog).getByRole('combobox', { name: 'Country' });
  fireEvent.click(field);
  fireEvent.change(field, { target: { value: name } });
  fireEvent.click(within(dialog).getByRole('option', { name }));
}

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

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

  describe.each([
    { country: 'BR', name: 'Brazil' },
    { country: 'NL', name: 'Netherlands' },
  ])('when looking up prices for $name', ({ country, name }) => {
    it('shows the selected country while prices and Buy are hidden', async () => {
      const dialog = within(await compare(`?state=compare_lookup&country=NG&shown=${country}`));
      expect(dialog.getByRole('combobox', { name: 'Country' })).toHaveProperty('value', name);
      expect(dialog.getByRole('status')).toHaveProperty('textContent', `Loading prices (${name})…`);
      expect(dialog.queryByText('$26.88 a month')).toBeNull();
      expect(dialog.queryByRole('button', { name: 'Buy Solo' })).toBeNull();
    });

    it('shows the failed lookup and loads the selected country on retry', async () => {
      const dialog = within(
        await compare(`?state=compare_lookup_failed&country=NG&shown=${country}`),
      );
      expect(dialog.getByRole('alert').textContent).toContain(
        `Prices did not load (${name}). Try again or choose another country.`,
      );
      expect(dialog.queryByRole('button', { name: 'Buy Solo' })).toBeNull();

      fireEvent.click(dialog.getByRole('button', { name: 'Try again' }));
      expect(dialog.getByRole('status')).toHaveProperty('textContent', `Loading prices (${name})…`);
      expect(
        await dialog.findByRole('button', { name: 'Buy Solo' }, { timeout: 3000 }),
      ).toBeDefined();
      expect(dialog.getByRole('combobox', { name: 'Country' })).toHaveProperty('value', name);
      expect(dialog.queryByRole('alert')).toBeNull();
    });
  });

  it('shows the billing country’s prices at once when it is chosen again', async () => {
    const dialog = await compare('?state=compare_lookup&country=NG');
    choose(dialog, 'Nigeria');
    expect(within(dialog).getByText('$26.88 a month')).toBeDefined();
    expect(within(dialog).queryByRole('status')).toBeNull();
  });

  it('drops a lookup in flight when another country is chosen', async () => {
    const dialog = await compare('?state=compare&country=NG');
    choose(dialog, 'Kenya');
    await pause(500);
    choose(dialog, 'Brazil');
    await pause(600);
    expect(within(dialog).getByRole('status').textContent).toContain('Brazil');
    expect(within(dialog).queryByText('$26.88 a month')).toBeNull();

    expect(
      await within(dialog).findByRole('button', { name: 'Buy Solo' }, { timeout: 3000 }),
    ).toBeDefined();
    expect(within(dialog).getByRole('combobox', { name: 'Country' })).toHaveProperty(
      'value',
      'Brazil',
    );
    expect(within(dialog).queryByText('$26.88 a month')).toBeNull();
  });

  it('starts on the billing account’s country again when Compare plans reopens after a lookup', async () => {
    let dialog = await compare('?state=compare_lookup_failed&country=NG');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Try again' }));
    await within(dialog).findByRole('button', { name: 'Buy Solo' }, { timeout: 3000 });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Change plan' }));

    dialog = await screen.findByRole('dialog', { name: 'Compare plans' });
    expect(within(dialog).getByRole('combobox', { name: 'Country' })).toHaveProperty(
      'value',
      'Nigeria',
    );
    expect(within(dialog).queryByRole('alert')).toBeNull();
    expect(within(dialog).getByText('$26.88 a month')).toBeDefined();
  });
});
