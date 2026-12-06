import { fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();

beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

afterEach(() => __setConfig(tested));

async function open(path: string, title = 'Pricing') {
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);
  await screen.findByRole('heading', { level: 1, name: title });
}

function plan(name: string) {
  return within(screen.getByRole('region', { name }));
}

describe('Pricing (sc-131639)', () => {
  it('opens on the United Kingdom for en-GB: £, VAT, and the founding offer under Enterprise', async () => {
    await open('/demo/pricing?state=gb');

    expect(screen.getByRole<HTMLInputElement>('combobox', { name: 'Country' }).value).toBe(
      'United Kingdom',
    );
    const names = screen.getAllByRole('heading', { level: 2 }).map((one) => one.textContent);
    expect(names).toEqual(['Free', 'Enterprise']);

    expect(plan('Free').getByText('£0')).toBeDefined();
    expect(plan('Free').getByRole('link', { name: 'Get started' })).toBeDefined();
    expect(plan('Enterprise').getByText('£199')).toBeDefined();
    expect(plan('Enterprise').getByText('£1,990 a year')).toBeDefined();
    expect(plan('Enterprise').getByText('Sold by contract')).toBeDefined();
    expect(plan('Enterprise').getByText('Prices include VAT.')).toBeDefined();
    expect(plan('Enterprise').getByText('Founding offer: 40% off')).toBeDefined();
    expect(plan('Enterprise').getByText('£119.40 a month · £1,194 a year')).toBeDefined();
    expect(
      plan('Enterprise').getByText(
        'For a contract of up to 12 months that starts on or before 31 March 2027.',
      ),
    ).toBeDefined();
    expect(plan('Enterprise').getByRole('link', { name: 'Talk to us' }).getAttribute('href')).toBe(
      'mailto:support@soirely.com?subject=Soirely%20Enterprise%2C%20founding%20offer',
    );
  });

  it('shows the rows Compare plans names, Unlimited where there is no limit', async () => {
    await open('/demo/pricing?state=gb');

    const free = plan('Free');
    expect(free.getByText('Live events').nextSibling?.textContent).toBe('2');
    expect(free.getByText('Storage').nextSibling?.textContent).toBe('2 GB');
    expect(free.getByText('Audit log').nextSibling?.textContent).toBe('Not included');
    const enterprise = plan('Enterprise');
    expect(enterprise.getByText('Live events').nextSibling?.textContent).toBe('Unlimited');
    expect(enterprise.getByText('Credits each month').nextSibling?.textContent).toBe('3,000');
    expect(enterprise.getByText('Audit log').nextSibling?.textContent).toBe('Included');
  });

  it('opens on the United States for es-419, in Spanish, with no tax line and no offer', async () => {
    await open('/demo/pricing?state=es-419', 'Precios');

    expect(screen.getByRole<HTMLInputElement>('combobox', { name: 'País' }).value).toBe(
      'Estados Unidos',
    );
    expect(screen.queryByText(/incluyen/)).toBeNull();
    expect(screen.queryByText(/Oferta fundacional/)).toBeNull();
    expect(
      plan('Enterprise').getByRole('link', { name: 'Hablar con nosotros' }).getAttribute('href'),
    ).toBe('mailto:support@soirely.com?subject=Soirely%20Enterprise');
  });

  it('says a country is not sold to in place of both plans’ prices and buttons, and keeps the rows', async () => {
    await open('/demo/pricing?state=not-sold');

    for (const name of ['Free', 'Enterprise']) {
      expect(plan(name).getByText('Soirely’s plans are not sold in Russia.')).toBeDefined();
      expect(plan(name).queryByRole('link')).toBeNull();
      expect(plan(name).getByText('Live events')).toBeDefined();
    }
  });

  it('drops the offer from 1 Apr 2027, with nothing in its place', async () => {
    await open('/demo/pricing?state=after-offer');

    expect(screen.queryByText(/Founding offer/)).toBeNull();
    expect(plan('Enterprise').getByRole('link', { name: 'Talk to us' }).getAttribute('href')).toBe(
      'mailto:support@soirely.com?subject=Soirely%20Enterprise',
    );
  });

  it('changes every price when another country is chosen, with no reload', async () => {
    await open('/demo/pricing?state=gb');

    const field = screen.getByRole('combobox', { name: 'Country' });
    fireEvent.click(field);
    fireEvent.change(field, { target: { value: 'nige' } });
    const options = within(screen.getByRole('listbox')).getAllByRole('option');
    expect(options.map((one) => one.textContent)).toEqual(['Niger', 'Nigeria']);
    fireEvent.click(options[1]!);

    expect(screen.queryByRole('listbox')).toBeNull();
    expect(plan('Enterprise').getByText('US$249')).toBeDefined();
    expect(plan('Enterprise').getByText('US$149.40 a month · US$1,494 a year')).toBeDefined();

    fireEvent.click(field);
    fireEvent.change(field, { target: { value: 'France' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(plan('Enterprise').getByText('€229')).toBeDefined();
    expect(screen.queryByText(/Founding offer/)).toBeNull();
  });

  it('writes French amounts in the French pattern, with the tax line in French', async () => {
    await open('/demo/pricing?state=fr', 'Tarifs');

    expect(plan('Enterprise').getByText(/^229\s€$/)).toBeDefined();
    expect(plan('Enterprise').getByText('Les prix incluent la TVA.')).toBeDefined();
  });

  it('holds the plans’ shape while loading, with the Country picker usable', async () => {
    await open('/demo/pricing?state=loading');

    expect(screen.getByRole('status').textContent).toBe('Loading the plans…');
    expect(screen.queryByText('£199')).toBeNull();
    fireEvent.click(screen.getByRole('combobox', { name: 'Country' }));
    expect(screen.getByRole('listbox')).toBeDefined();
  });

  it('says the plans did not load, and shows no price of its own', async () => {
    await open('/demo/pricing?state=failed');

    expect(screen.getByRole('alert').textContent).toBe(
      'The plans did not load. Reload the page to try again.',
    );
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
  });
});

describe('The front page’s header with Pricing (sc-131639)', () => {
  it('puts Pricing beside Sign in, and changes nothing else', async () => {
    render(
      <RouterProvider
        router={createMemoryRouter(routes, { initialEntries: ['/demo/front-pricing'] })}
      />,
    );
    const header = within(await screen.findByRole('banner'));

    const pricing = header.getByRole('link', { name: 'Pricing' });
    const signIn = header.getByRole('link', { name: 'Sign in' });
    expect(pricing.getAttribute('href')).toBe('/demo/pricing');
    expect(pricing.nextElementSibling).toBe(signIn);
    expect(header.getByRole('combobox', { name: 'Language' })).toBeDefined();
    expect(screen.getByRole('link', { name: 'Get started' }).getAttribute('href')).toBe(
      '/demo/create-account',
    );
  });
});
