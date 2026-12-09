import { fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { A_STATES, periodRange, rowsOf, sampleOf, size } from './planBillingA.ts';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };
const AT = '/demo/settings/plan-and-billing';

async function billing(query: string, title = 'Plan and billing') {
  const router = createMemoryRouter(routes, { initialEntries: [`${AT}${query}`] });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: title }, FIRST_LOAD);
}

function card(name: string): HTMLElement {
  return screen.getByRole('heading', { level: 2, name }).closest('section') as HTMLElement;
}

const figures = (state: Parameters<typeof sampleOf>[0]) =>
  rowsOf(sampleOf(state), 'en', 'en-US').map((row) => [row.name, row.line ?? row.figure, row.over]);

describe('Plan and billing in A (sc-3934): the words', () => {
  it('lists the rows in the catalogue’s order, Unlimited and Included with no bar', () => {
    const rows = rowsOf(sampleOf('a'), 'en', 'en-US');

    expect(rows.map((row) => row.name)).toEqual([
      'Live events',
      'Team seats',
      'People per event',
      'Email',
      'SMS',
      'WhatsApp',
      'Assistant drafts',
      'Storage',
    ]);
    expect(rows.filter((row) => row.meter != null).map((row) => row.key)).toEqual([
      'drafts',
      'storage',
    ]);
    expect(figures('a')).toEqual([
      ['Live events', '3 live events · Unlimited', null],
      ['Team seats', '7 team seats · Unlimited', null],
      ['People per event', 'Largest event: 412 people · Up to 10,000 people per event', null],
      ['Email', 'Included · 1,840 sent', null],
      ['SMS', 'None included · 126 sent from credits', null],
      ['WhatsApp', 'None included · 318 sent from credits', null],
      ['Assistant drafts', '63 of 100 assistant drafts', null],
      ['Storage', '18.4 GB of 100 GB storage', null],
    ]);
  });

  it('says Full on a hard limit and All used on an allowance, on Free at its limits', () => {
    expect(figures('a-free-full')).toEqual([
      ['Live events', '2 of 2 live events', 'full'],
      ['Team seats', '3 of 3 team seats', 'full'],
      ['People per event', 'Largest event: 100 of 100 people · Adaeze & Tunde’s wedding', 'full'],
      ['Email', 'Included · 486 sent', null],
      ['SMS', 'None included · 9 sent from credits', null],
      ['WhatsApp', 'None included · 40 sent from credits', null],
      ['Assistant drafts', '7 of 5 assistant drafts', 'allUsed'],
      ['Storage', '2.4 GB of 2 GB storage', 'allUsed'],
    ]);
  });

  it('reads Enterprise at 10,000 as Full, never Unlimited', () => {
    const people = rowsOf(sampleOf('a-ent-full'), 'en', 'en-US')[2];

    expect(people?.line).toBe('Largest event: 10,000 people · Up to 10,000 people per event');
    expect(people?.over).toBe('full');
    expect(people?.meter).toBeNull();
  });

  it('counts 1 person and 0 people in the reader’s plural, the AC’s strings', () => {
    const line = (state: 'a-ent-one' | 'a-ent-zero', lang: 'en' | 'fr', locale: string) =>
      rowsOf(sampleOf(state), lang, locale)[2]?.line?.replace(/\s/gu, ' ');

    expect(line('a-ent-one', 'en', 'en-US')).toBe(
      'Largest event: 1 person · Up to 10,000 people per event',
    );
    expect(line('a-ent-zero', 'en', 'en-US')).toBe(
      'Largest event: 0 people · Up to 10,000 people per event',
    );
    expect(line('a-ent-one', 'fr', 'fr-FR')).toBe(
      'Plus grand événement : 1 personne · Jusqu’à 10 000 personnes par événement',
    );
    expect(line('a-ent-zero', 'fr', 'fr-FR')).toBe(
      'Plus grand événement : 0 personne · Jusqu’à 10 000 personnes par événement',
    );
  });

  it('reads the allowance alone with no live or draft event', () => {
    expect(rowsOf(sampleOf('a-no-event'), 'en', 'en-US')[2]?.line).toBe(
      'Up to 100 people per event',
    );
  });

  it('rounds storage down, so 1.99 GB is 1.9 GB with no word', () => {
    const storage = rowsOf(sampleOf('a-storage-edge'), 'en', 'en-US')[7];

    expect(storage?.figure).toBe('1.9 GB of 2 GB storage');
    expect(storage?.over).toBeNull();
    expect(size(0, 'en-US')).toBe('0 MB');
    expect(size(1.6e9, 'fr-FR').replace(/\s/gu, ' ')).toBe('1,6 Go');
  });

  it('writes the period as one range in the reader’s language', () => {
    expect(periodRange('2026-11-02', '2026-12-01', 'en-US').replace(/\s/gu, ' ')).toBe(
      'November 2 – December 1',
    );
    expect(periodRange('2026-11-01', '2026-11-30', 'fr-FR')).toBe('1–30 novembre');
  });
});

describe('Plan and billing in A (sc-3934): the page', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  it('shows the cards in order to an Owner, with On this account (sc-3944), with Change plan and Switch to yearly', async () => {
    await billing('?state=a');

    const column = screen
      .getByRole('heading', { level: 1, name: 'Plan and billing' })
      .closest('.desk-column') as HTMLElement;
    expect(
      within(column)
        .getAllByRole('heading', { level: 2 })
        .map((h) => h.textContent),
    ).toEqual(['Usage this period', 'On this account', 'Credits', 'Payment method']);
    expect(screen.getByText('$249 a month, renews Dec 2, 2026')).toBeDefined();
    expect(screen.getByRole('button', { name: /Change plan/u })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Switch to yearly' })).toBeDefined();
    expect(
      within(card('Payment method')).getByText('Visa ending 5556 · Expires 03/2030'),
    ).toBeDefined();
    expect(screen.getByRole('button', { name: 'Update the payment method' })).toBeDefined();
  });

  it('opens in the Settings list, Plan and billing the open last row of Organisation settings for an Owner', async () => {
    await billing('?state=a');

    const list = screen.getByRole('navigation', { name: 'Settings' });
    const rows = within(list)
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(rows.at(-1)).toBe('Plan and billing');
    expect(rows.at(-2)).toBe('Data and control');
    expect(
      within(list).getByRole('link', { name: 'Plan and billing' }).getAttribute('aria-current'),
    ).toBe('page');
  });

  it('lists Plan and billing for an Administrator', async () => {
    await billing('?state=a&as=julien');

    const list = screen.getByRole('navigation', { name: 'Settings' });
    expect(within(list).getByRole('link', { name: 'Plan and billing' })).toBeDefined();
  });

  it('leaves Plan and billing out of a Member’s list', async () => {
    await billing('?state=a&as=ana', 'You do not have access to this');

    const list = screen.getByRole('navigation', { name: 'Settings' });
    expect(within(list).queryByRole('link', { name: 'Plan and billing' })).toBeNull();
    expect(within(list).getByRole('link', { name: 'General' })).toBeDefined();
  });

  it('shows 1 person on the page', async () => {
    await billing('?state=a-ent-one');
    expect(screen.getByText(/Largest event: 1 person ·/u)).toBeDefined();
  });

  it('shows 0 personne on the page in French', async () => {
    await billing('?state=a-ent-zero&lang=fr', 'Forfait et facturation');
    expect(screen.getByText(/Plus grand événement : 0 personne ·/u)).toBeDefined();
  });

  it('hides every change control from an Administrator', async () => {
    await billing('?state=a&as=julien');

    expect(screen.queryByRole('button', { name: /Change plan/u })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Switch to yearly' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Update the payment method' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add an organisation' })).toBeNull();
    expect(screen.getAllByText('Enterprise')).toHaveLength(2);
  });

  it('gives an Owner Add credits on Credits, on Free and on Enterprise, as the product does (sc-138979)', async () => {
    for (const state of ['a', 'a-free', 'ba-free-left-self']) {
      const router = createMemoryRouter(routes, { initialEntries: [`${AT}?state=${state}`] });
      const { unmount } = render(<RouterProvider router={router} />);
      await screen.findByRole('heading', { level: 1, name: 'Plan and billing' }, FIRST_LOAD);
      fireEvent.click(within(card('Credits')).getByRole('button', { name: 'Add credits' }));
      expect(router.state.location.search).toBe('?state=packs');
      unmount();
    }
  });

  it('leaves Add credits out for an Administrator', async () => {
    await billing('?state=a&as=julien');
    expect(within(card('Credits')).queryByRole('button', { name: 'Add credits' })).toBeNull();
  });

  it('leaves Add credits out where Soirely does not sell', async () => {
    await billing('?state=a-not-sold');
    expect(within(card('Credits')).queryByRole('button', { name: 'Add credits' })).toBeNull();
  });

  it('gives a Member the forbidden page with the owner line', async () => {
    await billing('?state=a&as=ana', 'You do not have access to this');

    expect(screen.getByText('Ask an owner about the plan.')).toBeDefined();
    expect(screen.queryByText(/ask an admin/u)).toBeNull();
  });

  it('reads a contract with no price, no Change plan and Talk to us', async () => {
    await billing('?state=a-contract');

    expect(screen.getByText('Your contract runs until Sep 30, 2027')).toBeDefined();
    expect(screen.queryByRole('button', { name: /Change plan/u })).toBeNull();
    expect(screen.getByRole('button', { name: 'Talk to us' })).toBeDefined();
    expect(screen.getByText('Paid by invoice under your contract.')).toBeDefined();
    expect(screen.queryByText(/No payment method/u)).toBeNull();
  });

  it('reads Free where plans are not sold with Talk to us and no payment method needed', async () => {
    await billing('?state=a-not-sold');

    expect(screen.getByText('Plans are not available in your country yet.')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Talk to us' })).toBeDefined();
    expect(screen.getByText('The Free plan does not need a payment method.')).toBeDefined();
  });

  it('marks a failed payment beside the plan’s name, with the banner above the title', async () => {
    await billing('?state=a-failed');

    expect(screen.getByText('Payment failed')).toBeDefined();
    expect(screen.getByText(/^Your last payment failed\./u)).toBeDefined();
    expect(screen.getByRole('button', { name: 'Update payment method' })).toBeDefined();
  });

  it('marks a contract overdue, and read-only with its own word', async () => {
    await billing('?state=a-overdue');
    expect(screen.getByText('Payment overdue')).toBeDefined();
  });

  it('names the card that did not load, and Try again loads it alone through Refreshing…', async () => {
    await billing('?state=a-credits-failed');

    const credits = card('Credits');
    expect(within(credits).getByRole('alert').textContent).toContain('Credits did not load.');
    expect(within(card('Payment method')).queryByRole('alert')).toBeNull();
    fireEvent.click(within(credits).getByRole('button', { name: 'Try again' }));

    expect(screen.getByRole('status', { name: 'Plan and billing' }).textContent).toContain(
      'Refreshing…',
    );
    expect(await screen.findByText('2,140 credits', {}, { timeout: 3000 })).toBeDefined();
  });

  it('says in the card when the payment page did not open, focus kept on Update', async () => {
    await billing('?state=a-update-failed');

    const method = card('Payment method');
    const update = within(method).getByRole('button', { name: 'Update the payment method' });
    update.focus();
    fireEvent.click(update);

    const alert = await within(method).findByRole('alert', {}, { timeout: 3000 });
    expect(alert.textContent).toContain('The payment page did not open.');
    expect(alert.textContent).toContain(
      'Try again in a few minutes. Your payment method has not changed.',
    );
    expect(within(alert).queryByRole('button')).toBeNull();
    expect(document.activeElement).toBe(update);
    expect(within(method).getByText('Visa ending 5556 · Expires 03/2030')).toBeDefined();

    fireEvent.click(update);
    expect(within(method).queryByRole('alert')).toBeNull();
    expect(await within(method).findByRole('alert', {}, { timeout: 3000 })).toBeDefined();
  });

  it('shows no change control on a plan card that did not load', async () => {
    await billing('?state=a-plan-failed');

    expect(screen.getByText('Your plan did not load.')).toBeDefined();
    expect(screen.queryByRole('button', { name: /Change plan/u })).toBeNull();
  });

  it('shows one card for the page when nothing loaded', async () => {
    await billing('?state=a-nothing');

    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByText('Plan and billing did not load.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByRole('status', { name: 'Plan and billing' }).textContent).toContain(
      'Loading plan and billing…',
    );
  });

  it('lists the rise in credit costs under the balance', async () => {
    await billing('?state=a-rise');

    expect(screen.getByText('SMS, United Kingdom, per part: from 8 to 10 credits')).toBeDefined();
  });
});

describe('Usage this period’s lines (sc-134121)', () => {
  const parts = (state: Parameters<typeof sampleOf>[0], key: string, lang: 'en' | 'fr' = 'en') =>
    rowsOf(sampleOf(state), lang, lang === 'fr' ? 'fr-FR' : 'en-US')
      .find((row) => row.key === key)
      ?.parts?.map((part) => [part.name, part.count]);

  it('splits SMS and WhatsApp in the AC’s order, a line at 0 not shown', () => {
    expect(parts('a', 'sms')).toEqual([
      ['Messages to guests', '58'],
      ['Reminders to answer', '24'],
      ['Cue links', '12'],
      ['Staff link', '18'],
      ['Staff briefing', '14'],
    ]);
    expect(parts('a', 'whatsapp')).toEqual([
      ['Messages to guests', '196'],
      ['Reminders to answer', '64'],
      ['Staff link', '27'],
      ['Staff briefing', '31'],
    ]);
  });

  it('shows Other last when a paid message is in none of the lines', () => {
    expect(parts('a-lines-other', 'sms')?.at(-1)).toEqual(['Other', '5']);
    expect(parts('a-lines-other', 'whatsapp')?.at(-1)).toEqual(['Other', '7']);
  });

  it('shows no lines under a row at 0', () => {
    expect(parts('a-free', 'sms')).toEqual([]);
    expect(parts('a-free', 'whatsapp')).toEqual([
      ['Messages to guests', '10'],
      ['Reminders to answer', '4'],
    ]);
  });

  it('adds the lines up to their row in every state', () => {
    for (const state of A_STATES) {
      const usage = sampleOf(state).usage;
      for (const key of ['sms', 'whatsapp'] as const) {
        const sum = Object.values(usage.lines[key]).reduce((a, b) => a + b, 0);
        expect([state, key, sum]).toEqual([state, key, usage[key]]);
      }
    }
  });

  it('gives no lines to any other row', () => {
    const others = rowsOf(sampleOf('a'), 'en', 'en-US').filter(
      (row) => row.key !== 'sms' && row.key !== 'whatsapp',
    );

    expect(others.every((row) => row.parts == null)).toBe(true);
  });

  it('formats a count for the locale, the name apart from it', () => {
    expect(parts('a-lines-other', 'whatsapp', 'fr')?.[0]).toEqual(['Messages aux invités', '189']);
  });

  it('reads each line inside its row, name then count', async () => {
    __setConfig({ ...tested, environment: 'development' });
    await billing('?state=a-lines-other');

    const sms = within(card('Usage this period'))
      .getByText('None included · 126 sent from credits')
      .closest('li') as HTMLElement;
    const lines = within(within(sms).getByRole('list')).getAllByRole('listitem');

    expect(lines.map((line) => line.textContent)).toEqual([
      'Messages to guests58',
      'Reminders to answer24',
      'Cue links12',
      'Staff link18',
      'Staff briefing9',
      'Other5',
    ]);
  });
});
