import { render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();

beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
afterEach(() => __setConfig(tested));

async function open(state?: string): Promise<void> {
  const path = state == null ? '/demo/before-you-come' : `/demo/before-you-come?state=${state}`;
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  await screen.findByRole(
    'heading',
    { level: 1, name: 'Before you come, as the guest gets it' },
    { timeout: 8000 },
  );
}

const mail = () => screen.getByRole('region', { name: 'The email in a desktop mail client' });
const LONG =
  'Chief Olusegun Adebayo-Williams and Dr. Funmilayo Adebayo-Williams: Golden Wedding Thanksgiving is on November 14, 2026, 17:00 at The Lancaster Ballroom, The Savoy.';
const SHORT = 'Ada and Tunde: Our wedding is on November 14, 2026, 17:00 at The Savoy.';
const LINK = ' Your details and check-in code: https://soirely.com/g/k3Vq9TzX2mLp8RwY4nB7cA';
const TAP = ' Tap My page for your details and check-in code.';

describe('/demo/before-you-come (sc-4329)', () => {
  it('opens on the full email: table, places and the programme, with the product’s footer', async () => {
    await open();
    const email = mail();
    expect(
      within(email).getByText('Adaeze and Tobi’s wedding on Saturday, Dec 19: before you come'),
    ).toBeTruthy();
    expect(within(email).getByText('The time, the venue and your check-in code.')).toBeTruthy();
    expect(within(email).getByText('Dear Kwame,')).toBeTruthy();
    expect(
      within(email).getByText(
        'Adaeze and Tobi’s wedding is on Saturday, Dec 19. Here is everything you need on the day.',
      ),
    ).toBeTruthy();
    expect(within(email).getByText('Saturday, Dec 19 at 16:00')).toBeTruthy();
    expect(within(email).getByText('222 Marylebone Road, London NW1 6JQ')).toBeTruthy();
    expect(within(email).getByText('Open in maps')).toBeTruthy();
    expect(within(email).getByRole('heading', { name: 'Your table' })).toBeTruthy();
    expect(within(email).getByText('Table 6')).toBeTruthy();
    expect(within(email).getByText('Esi Mensah')).toBeTruthy();
    expect(within(email).getByText('1 more, not yet named')).toBeTruthy();
    expect(within(email).getByText('Show my check-in code')).toBeTruthy();
    expect(within(email).getByText('See it on your page')).toBeTruthy();
    expect(within(email).getByText('My page')).toBeTruthy();
    expect(
      within(email).getByText('These links are yours alone, so please do not forward this email.'),
    ).toBeTruthy();
    expect(
      within(email).getByText(
        'To answer Adaeze and Tobi, reply on your page. This email cannot take replies.',
      ),
    ).toBeTruthy();
    expect(within(email).getByText('Stop emails from Ire Events')).toBeTruthy();
    expect(screen.getByRole('link', { name: BYC_FULL }).getAttribute('aria-current')).toBe('page');
  });

  it('leaves out the table and places with no table shared, keeping the programme', async () => {
    await open('emailNoTable');
    expect(within(mail()).queryByText('Table 6')).toBeNull();
    expect(within(mail()).queryByText('Esi Mensah')).toBeNull();
    expect(within(mail()).getByRole('heading', { name: 'The day' })).toBeTruthy();
  });

  it('leaves out the table, places and programme in the plain email', async () => {
    await open('emailPlain');
    expect(within(mail()).queryByRole('heading', { name: 'Your table' })).toBeNull();
    expect(within(mail()).queryByRole('heading', { name: 'Coming with you' })).toBeNull();
    expect(within(mail()).queryByRole('heading', { name: 'The day' })).toBeNull();
    expect(within(mail()).getByRole('heading', { name: 'Your check-in code' })).toBeTruthy();
  });

  it('lists where the household sits in place of the guest’s own table (sc-5223)', async () => {
    await open('emailHouseholdSeated');
    expect(within(mail()).queryByRole('heading', { name: 'Your table' })).toBeNull();
    const seats = within(mail()).getByRole('heading', { name: 'Where your household sits' });
    expect(within(mail()).getByText('Esi Mensah: Table 6')).toBeTruthy();
    expect(within(mail()).getByText('Your guest: Table 9')).toBeTruthy();
    const who = within(mail()).getByRole('heading', { name: 'Who’s coming' });
    expect(seats.compareDocumentPosition(who) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(mail()).queryByRole('heading', { name: 'Coming with you' })).toBeNull();
    expect(within(mail()).getByRole('heading', { name: 'The day' })).toBeTruthy();
  });

  it('heads the household’s list Who’s coming with no tables to show, leaving the named guest out (sc-171532)', async () => {
    await open('emailHouseholdNoTable');
    expect(within(mail()).queryByRole('heading', { name: 'Where your household sits' })).toBeNull();
    expect(within(mail()).queryByRole('heading', { name: 'Your table' })).toBeNull();
    expect(within(mail()).queryByRole('heading', { name: 'Coming with you' })).toBeNull();
    expect(within(mail()).getByRole('heading', { name: 'Who’s coming' })).toBeTruthy();
    expect(within(mail()).getByText('Esi Mensah')).toBeTruthy();
    expect(within(mail()).queryByText('Kwame Mensah')).toBeNull();
  });

  it('keeps Coming with you for a guest who is coming themselves (sc-171532)', async () => {
    await open('emailFull');
    expect(within(mail()).getByRole('heading', { name: 'Coming with you' })).toBeTruthy();
    expect(within(mail()).queryByRole('heading', { name: 'Who’s coming' })).toBeNull();
  });

  it('lists what a guest due both still owes between the opening line and When, with the reminder’s link (sc-160229)', async () => {
    await open('emailOwesBoth');
    const owes = within(mail()).getByRole('heading', { name: 'Your hosts still need:' });
    const items = within(mail())
      .getAllByRole('listitem')
      .map((one) => one.textContent);
    expect(items).toEqual([
      'The names of the people coming with you',
      'Your meal choices, by Friday, December 18, 2026',
    ]);
    expect(within(mail()).getByText('Open your invitation')).toBeTruthy();
    const when = within(mail()).getByRole('heading', { name: 'When' });
    expect(owes.compareDocumentPosition(when) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('links Add their names when only names are owed', async () => {
    await open('emailOwesNames');
    expect(
      within(mail())
        .getAllByRole('listitem')
        .map((one) => one.textContent),
    ).toEqual(['The names of the people coming with you']);
    expect(within(mail()).getByText('Add their names')).toBeTruthy();
    expect(within(mail()).getByText('1 more, not yet named')).toBeTruthy();
  });

  it('links Choose your meals when only meal choices are owed', async () => {
    await open('emailOwesMeals');
    expect(
      within(mail())
        .getAllByRole('listitem')
        .map((one) => one.textContent),
    ).toEqual(['Your meal choices, by Friday, December 18, 2026']);
    expect(within(mail()).getByText('Choose your meals')).toBeTruthy();
    expect(within(mail()).queryByText('Open your invitation')).toBeNull();
  });

  it('shows no list for a guest due Before you come alone', async () => {
    await open('emailFull');
    expect(within(mail()).queryByRole('heading', { name: 'Your hosts still need:' })).toBeNull();
  });

  it('counts the SMS at long names: GSM-7, 241 characters, 2 parts, with each language’s parts', async () => {
    await open('smsLong');
    expect(screen.getByText(`${LONG}${LINK}`)).toBeTruthy();
    expect(screen.getByText('SMS · 2 parts · GSM-7 · 241 characters')).toBeTruthy();
    const parts = screen.getByRole('table');
    const row = (language: string) =>
      within(parts).getByRole('rowheader', { name: language }).parentElement?.textContent;
    expect(row('French')).toBe('FrenchGSM-7 · 2 partsGSM-7 · 2 parts');
    expect(row('Spanish')).toBe('SpanishUCS-2 · 4 partsUCS-2 · 3 parts');
    expect(row('Portuguese')).toBe('PortugueseUCS-2 · 4 partsUCS-2 · 3 parts');
  });

  it('counts the SMS at short names: 148 characters in 1 part', async () => {
    await open('smsShort');
    expect(screen.getByText(`${SHORT}${LINK}`)).toBeTruthy();
    expect(screen.getByText('SMS · 1 part · GSM-7 · 148 characters')).toBeTruthy();
  });

  it('sends WhatsApp with no link in its words, and My page as its button', async () => {
    await open('whatsAppLong');
    const phone = screen.getByRole('region', { name: 'The WhatsApp message on the guest’s phone' });
    expect(within(phone).getByText(`${LONG}${TAP}`)).toBeTruthy();
    expect(within(phone).getByText('My page')).toBeTruthy();
    expect(phone.textContent).not.toContain('https://');
  });

  it('sends WhatsApp at short names', async () => {
    await open('whatsAppShort');
    expect(screen.getByText(`${SHORT}${TAP}`)).toBeTruthy();
  });
});

const BYC_FULL = 'The email with a table, a guest’s places and the programme';
