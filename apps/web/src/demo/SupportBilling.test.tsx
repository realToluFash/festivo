import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };

const SECTIONS = [
  'Subscription',
  'Billing account',
  'Payment rail',
  'Payments and invoices',
  'Cancellations',
  'Usage',
  'Credits',
  'Held messages',
  'Overrides',
];

async function open(state: string, heading = 'Billing') {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/support/billing?state=${state}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: heading }, FIRST_LOAD);
}

describe('Billing in the support console (sc-3952)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  it('shows every section in the AC’s order, with the organisation at the top', async () => {
    await open('filled');

    expect(screen.getByText('Ìrè Events', { selector: '.sb-org' })).toBeDefined();
    const names = screen.getAllByRole('heading', { level: 2 }).map((one) => one.textContent);
    expect(names).toEqual(SECTIONS);
  });

  it('names the account’s currency as the product does, here and on the contract form', async () => {
    await open('filled');
    expect(screen.getByText('US Dollar (USD)')).toBeDefined();
    cleanup();

    const router = createMemoryRouter(routes, {
      initialEntries: ['/demo/support/contract?state=blank'],
    });
    render(<RouterProvider router={router} />);
    expect(await screen.findByText('Ire Events · US Dollar (USD)', {}, FIRST_LOAD)).toBeDefined();
  });

  it('links to Paddle in a new tab on paddle, and names the agent of a staff change', async () => {
    await open('filled');

    const paddle = screen.getByRole('link', { name: /Open in Paddle/u });
    expect(paddle.getAttribute('target')).toBe('_blank');
    expect(screen.getByText(/By Ada Okafor · Reason:/u)).toBeDefined();
    expect(screen.getByText('12,480 of 100,000')).toBeDefined();
    expect(screen.getByText('Added by Soirely support')).toBeDefined();
    expect(screen.getByText('18.4 GB of 100 GB')).toBeDefined();
    expect(screen.getByText('17.1 GB of 100 GB')).toBeDefined();
    expect(screen.getByText('Storage is the last measurement taken in each period.')).toBeDefined();
  });

  it('has no Paddle link on manual', async () => {
    await open('free');

    expect(screen.getByText('Manual')).toBeDefined();
    expect(screen.getByText('None, the subscription is manual')).toBeDefined();
    expect(screen.getByText('Paddle customer')).toBeDefined();
    expect(screen.getByText('ctm_01jc3n6r9u2x5a8d1g4j7m0p3s')).toBeDefined();
    expect(screen.queryByText('No payment provider. This subscription is manual.')).toBeNull();
    expect(screen.queryByRole('link', { name: /Open in Paddle/u })).toBeNull();
    expect(screen.getByText('No messages held.')).toBeDefined();
  });

  it('says each empty section in one line', async () => {
    await open('empty');

    for (const line of [
      'No changes yet.',
      'No payment provider. This subscription is manual.',
      'No invoices yet.',
      'Nothing used this period or last.',
      'No credit entries yet.',
      'No messages held.',
    ]) {
      expect(screen.getByText(line)).toBeDefined();
    }
    expect(screen.getAllByText('None').length).toBeGreaterThan(0);
    expect(document.querySelector('.sb-rows')).toBeNull();
  });

  it('shows one section failed with Try again and the others loaded', async () => {
    await open('sectionFailed');

    expect(screen.getByRole('alert').textContent).toContain('Usage did not load.');
    expect(screen.getByRole('link', { name: /Open in Paddle/u })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('Loading usage…')).toBeDefined();
    expect(await screen.findByText('12,480 of 100,000')).toBeDefined();
  });

  it('shows Organisation not found and nothing else', async () => {
    await open('notFound', 'Organisation not found');

    expect(screen.queryAllByRole('heading', { level: 2 })).toHaveLength(0);
  });

  it('opens another organisation on the billing account at its own Billing', async () => {
    await open('filled');

    fireEvent.click(screen.getByRole('link', { name: 'Ìrè Weddings, Billing' }));
    expect(await screen.findByText('Ìrè Weddings', { selector: '.sb-org' })).toBeDefined();
  });

  it('lets a long organisation name wrap in the Billing account card, as one link to its Billing', async () => {
    await open('filled');

    for (const name of [
      'Hospitality and Events Collectives of Greater Manchester Ltd',
      'OmotolaCelebrationsAndHospitalityLagosNG',
    ]) {
      expect(screen.getByRole('link', { name: `${name}, Billing` }).className).toBe(
        'desk-text is-wraps',
      );
    }

    fireEvent.click(
      screen.getByRole('link', { name: 'OmotolaCelebrationsAndHospitalityLagosNG, Billing' }),
    );
    expect(
      await screen.findByText('OmotolaCelebrationsAndHospitalityLagosNG', { selector: '.sb-org' }),
    ).toBeDefined();
  });

  it.each([
    ['org-collective', 'Hospitality and Events Collectives of Greater Manchester Ltd', 'en'],
    ['org-collective', 'Hospitality and Events Collectives of Greater Manchester Ltd', 'fr'],
    ['org-omotola', 'OmotolaCelebrationsAndHospitalityLagosNG', 'en'],
    ['org-omotola', 'OmotolaCelebrationsAndHospitalityLagosNG', 'fr'],
  ])('runs the marker on from the name for %s, %s, in %s (sc-205961)', async (org, name, lang) => {
    await open(`filled&org=${org}&lang=${lang}`);

    const marker = screen.getByText(lang === 'fr' ? 'Cette organisation' : 'This organisation');
    expect(marker.classList.contains('sb-this')).toBe(true);
    const row = marker.closest('li');
    expect(row?.children).toHaveLength(1);
    expect(row?.firstElementChild?.textContent).toBe(`${name} · ${marker.textContent}`);
  });

  it('stays in the card’s language when another organisation is opened (sc-205961)', async () => {
    await open('filled&org=org-omotola&lang=fr');

    fireEvent.click(screen.getByRole('link', { name: 'Ìrè Weddings, Facturation' }));
    expect(await screen.findByText('Ìrè Weddings', { selector: '.sb-org' })).toBeDefined();
    expect(screen.getByText('Cette organisation').parentElement?.textContent).toBe(
      'Ìrè Weddings · Cette organisation',
    );
  });
});
