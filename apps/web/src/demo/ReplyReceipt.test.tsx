import { cleanup, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';

const tested = config();
const WAIT = { timeout: 8000 };
const SLOW = { timeout: 20000 };

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  resetSample();
});
afterEach(() => __setConfig(tested));

function open(path: string): void {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
}

async function email(state?: string): Promise<void> {
  open(state == null ? '/demo/reply-receipt' : `/demo/reply-receipt?state=${state}`);
  await screen.findByRole(
    'heading',
    { level: 1, name: 'The reply receipt, as the guest gets it' },
    WAIT,
  );
}

const mail = () => screen.getByRole('region', { name: 'The email in a desktop mail client' });
const opened = (frame: HTMLElement) =>
  frame.querySelector<HTMLElement>('.rr-opened') as HTMLElement;

describe('/demo/reply-receipt (sc-4328)', () => {
  it('opens on Coming: the subject, the answer, when and where, Change my answer and Stop emails', async () => {
    await email();
    const one = mail();
    expect(within(one).getByRole('navigation', { name: 'Folders' }).textContent).toContain('Inbox');
    const inbox = within(one).getByRole('list', { name: 'Inbox' });
    expect(within(inbox).getByText('Ire Events via Soirely')).toBeTruthy();
    expect(within(inbox).getByText('09:36')).toBeTruthy();
    expect(within(inbox).getByText('Adaeze and Tobi’s wedding: you’re coming')).toBeTruthy();
    expect(within(inbox).getByText('What you told us, and your link back.')).toBeTruthy();
    expect(within(one).getAllByText('What you told us, and your link back.')).toHaveLength(1);
    for (const frame of [
      one,
      screen.getByRole('region', { name: 'The email in a window 480 wide' }),
      screen.getByRole('region', { name: 'The email on a phone 402 wide' }),
    ]) {
      const head = within(opened(frame));
      expect(head.getByText('Adaeze and Tobi’s wedding: you’re coming')).toBeTruthy();
      expect(head.getByText('Ire Events via Soirely')).toBeTruthy();
      expect(head.getByText('To Kwame Mensah · 09:36')).toBeTruthy();
      expect(head.queryByText('What you told us, and your link back.')).toBeNull();
    }
    expect(within(one).getByText('Dear Kwame,')).toBeTruthy();
    expect(within(one).getByText('You are coming.')).toBeTruthy();
    expect(within(one).getByText('Saturday, Dec 19 at 16:00')).toBeTruthy();
    expect(within(one).getByText('The Landmark')).toBeTruthy();
    expect(within(one).getByRole('link', { name: 'Change my answer' }).getAttribute('href')).toBe(
      '/demo/guest',
    );
    expect(within(one).getByRole('link', { name: 'Stop emails from Ire Events' })).toBeTruthy();
    expect(within(one).queryByText('Adaeze and Tobi recorded your answer.')).toBeNull();
    expect(screen.getByRole('region', { name: 'The email in a window 480 wide' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'The email on a phone 402 wide' })).toBeTruthy();
    expect(screen.getByText('List-Unsubscribe=One-Click')).toBeTruthy();
  });

  it('says a host recorded it, keeping the answer’s subject', async () => {
    await email('recorded');
    expect(within(mail()).getByText('Adaeze and Tobi recorded your answer.')).toBeTruthy();
    expect(
      within(opened(mail())).getByText('Adaeze and Tobi’s wedding: you’re coming'),
    ).toBeTruthy();
  });

  it('lists the companions with their states', async () => {
    await email('companions');
    expect(within(mail()).getByText('Kofi Mensah · Not coming')).toBeTruthy();
    expect(within(mail()).getByText('Not named yet')).toBeTruthy();
  });

  it('tells a household coming without its named guest that the household is coming, not them (sc-171532)', async () => {
    await email('household');
    expect(
      within(opened(mail())).getByText('Adaeze and Tobi’s wedding: your household is coming'),
    ).toBeTruthy();
    expect(within(mail()).getByText('Dear Kwame,')).toBeTruthy();
    expect(within(mail()).getByText('Your household is coming. You are not.')).toBeTruthy();
    expect(within(mail()).queryByText('You are coming.')).toBeNull();
    expect(within(mail()).queryByRole('heading', { name: 'Coming with you' })).toBeNull();
    const who = within(mail()).getByRole('heading', { name: 'Who’s coming' });
    const lines = [...(who.parentElement?.querySelectorAll('p') ?? [])].map(
      (one) => one.textContent,
    );
    expect(lines).toEqual([
      'Kwame Mensah · Not coming',
      'Esi Mensah · Coming',
      'Kofi Mensah · Not coming',
      'Not named yet',
    ]);
    expect(within(mail()).getByRole('link', { name: 'Change my answer' })).toBeTruthy();
  });

  it('keeps those words when a host recorded the household’s answer (sc-171532)', async () => {
    await email('householdRecorded');
    expect(
      within(opened(mail())).getByText('Adaeze and Tobi’s wedding: your household is coming'),
    ).toBeTruthy();
    expect(within(mail()).getByText('Your household is coming. You are not.')).toBeTruthy();
    expect(within(mail()).getByText('Adaeze and Tobi recorded your answer.')).toBeTruthy();
    expect(within(mail()).getByRole('heading', { name: 'Who’s coming' })).toBeTruthy();
  });

  it('keeps Coming with you for a guest whose own answer is Coming (sc-171532)', async () => {
    await email('companions');
    expect(within(mail()).getByRole('heading', { name: 'Coming with you' })).toBeTruthy();
    expect(within(mail()).queryByRole('heading', { name: 'Who’s coming' })).toBeNull();
    expect(within(mail()).getByText('You are coming.')).toBeTruthy();
  });

  it('says dietary needs were given, and names none', async () => {
    await email('needs');
    expect(within(mail()).getByText('You told us about dietary needs.')).toBeTruthy();
  });

  it('leaves out Where for an event with no venue', SLOW, async () => {
    await email('sparse');
    expect(within(mail()).queryByRole('heading', { name: 'Where' })).toBeNull();
    expect(within(mail()).getByRole('heading', { name: 'When' })).toBeTruthy();
  });

  it('draws French at length', SLOW, async () => {
    await email('longFr');
    expect(
      within(opened(mail())).getByText('Golden Wedding Thanksgiving : vous venez'),
    ).toBeTruthy();
    expect(within(mail()).getByRole('link', { name: 'Modifier ma réponse' })).toBeTruthy();
  });

  it('draws a household at length in French (sc-171532)', SLOW, async () => {
    await email('householdFr');
    expect(
      within(opened(mail())).getByText('Golden Wedding Thanksgiving : votre foyer vient'),
    ).toBeTruthy();
    expect(within(mail()).getByText('Votre foyer vient. Vous ne venez pas.')).toBeTruthy();
    expect(within(mail()).getByRole('heading', { name: 'Qui vient' })).toBeTruthy();
  });

  it('draws a household at length in Portuguese (sc-171532)', SLOW, async () => {
    await email('householdPt');
    expect(
      within(opened(mail())).getByText(
        'Golden Wedding Thanksgiving: o seu agregado vai estar presente',
      ),
    ).toBeTruthy();
    expect(within(mail()).getByText('O seu agregado vai estar presente. Você não.')).toBeTruthy();
    expect(within(mail()).getByRole('heading', { name: 'Quem vem' })).toBeTruthy();
  });
});

async function guests(state: string): Promise<HTMLElement> {
  open(`/demo/guests?state=${state}`);
  await screen.findByRole('heading', { level: 1, name: 'Guests' }, WAIT);

  return screen.getByRole('main').querySelector<HTMLElement>('.gs-column') as HTMLElement;
}

describe('Reply received in a guest’s Reply block (sc-4328)', () => {
  it('shows Delivered under the answer row, with no action and no answer', SLOW, async () => {
    const column = await guests('receiptDelivered');
    const reply = within(column).getByRole('region', { name: 'Reply' });
    const rows = within(reply).getAllByRole('listitem');
    expect(rows[0]?.textContent).toContain('Coming');
    expect(rows[1]?.textContent).toContain('Reply received');
    expect(rows[1]?.textContent).toContain('Delivered · Nov 3, 09:36');
    expect(rows[1]?.textContent).not.toContain('Coming');
    expect(within(rows[1] as HTMLElement).queryByRole('button')).toBeNull();
    expect(within(rows[1] as HTMLElement).queryByRole('link')).toBeNull();
  });

  it('shows Sent, Read and Reported as spam, the provider’s reports', SLOW, async () => {
    for (const [state, words] of [
      ['receiptSent', 'Sent · Nov 3, 09:36'],
      ['receiptRead', 'Read · Nov 3, 09:38'],
      ['receiptSpam', 'Reported as spam · Nov 3, 09:39'],
      ['receiptSpamFr', 'Signalé comme spam · 3 nov., 09:39'],
    ] as const) {
      const column = await guests(state);
      const reply = within(column).getByRole('region', { name: 'Reply' });
      expect(within(reply).getByText(words)).toBeTruthy();
      cleanup();
    }
  });

  it('shows Not sent with Unsubscribed, beside the opted-out row in Details', SLOW, async () => {
    const column = await guests('receiptOptedOut');
    const reply = within(column).getByRole('region', { name: 'Reply' });
    expect(within(reply).getByText('Not sent · Nov 3, 09:36')).toBeTruthy();
    expect(within(reply).getByText('Unsubscribed')).toBeTruthy();
    const details = within(column).getByRole('region', { name: 'Details' });
    expect(details.textContent).toContain('Unsubscribed from email');
  });

  it('keeps each receipt, newest first', SLOW, async () => {
    const column = await guests('receiptTwo');
    const reply = within(column).getByRole('region', { name: 'Reply' });
    const words = within(reply)
      .getAllByText(/^Delivered · /u)
      .map((one) => one.textContent);
    expect(words).toEqual(['Delivered · Nov 3, 09:36', 'Delivered · Oct 2, 18:27']);
  });

  it('shows no row for a receipt still in its 5 minutes', SLOW, async () => {
    const column = await guests('receiptWaiting');
    const reply = within(column).getByRole('region', { name: 'Reply' });
    expect(within(reply).getAllByText(/^Delivered · /u)).toHaveLength(1);
    expect(within(reply).getByText(/^Demo only: the receipt goes at 09:44/u)).toBeTruthy();
  });

  it('shows no Reply received to somebody who can only view guests', SLOW, async () => {
    const column = await guests('viewer');
    const reply = within(column).getByRole('region', { name: 'Reply' });
    expect(within(reply).getAllByRole('listitem')[0]?.textContent).toContain('Coming');
    expect(within(reply).queryByText('Reply received')).toBeNull();
    expect(
      within(reply).queryByText(/^(Delivered|Not sent|Bounced|Failed|Sending) · /u),
    ).toBeNull();
  });

  it('says Not sent with No email address for a guest without one', SLOW, async () => {
    const column = await guests('receiptNoEmail');
    expect(within(column).getByText('No email address')).toBeTruthy();
    expect(within(column).getByText('Not sent · Oct 18, 20:17')).toBeTruthy();
  });
});
