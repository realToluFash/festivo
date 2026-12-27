import i18next from 'i18next';
import {
  fireEvent,
  getDefaultNormalizer,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { setLanguage } from '../../../i18n/index.ts';
import { __setSessionState, type Session } from '../../../session.ts';
import { membership } from '../../../test-memberships.ts';
import { tokens } from '../../../tokens.ts';
import { routes } from '../../index.tsx';

const MEMBERSHIP = membership({ id: 'acc_1', name: 'Ire Events' });

const FOLAKE: Session = {
  name: 'Folake Ire',
  email: 'folake@ire.events',
  verified: true,
  complete: true,
  awaiting: null,
  providers: [],
  userId: 'u1',
  needsOrganisation: false,
  hasPassword: true,
  organisation: MEMBERSHIP,
  organisations: [MEMBERSHIP],
  organisationCountry: null,
  timezone: 'Africa/Lagos',
  waitingFor: null,
};

const ZONES = [
  { id: 'Africa/Lagos', city: 'Lagos', country: 'Nigeria', offset: '+01:00' },
  { id: 'Africa/Kinshasa', city: 'Kinshasa', country: 'Congo - Kinshasa', offset: '+01:00' },
];

const PRIMARY = { id: 'e1', address: 'folake@ire.events', verified: true, primary: true };
const OTHER = { id: 'e2', address: 'folake.adeyemi@gmail.com', verified: true, primary: false };

const ME = {
  id: 'acc_1',
  name: 'Folake Ire',
  businessName: null,
  countryCode: null,
  organisationCountry: 'NG',
  locale: 'en',
  timezone: 'Africa/Lagos',
  waitingFor: null,
  verified: true,
  complete: true,
  userId: 'u1',
  needsOrganisation: false,
  hasPassword: true,
  providers: [],
  emailAddresses: [PRIMARY, OTHER],
  phoneNumbers: [
    {
      id: 'p1',
      number: '+2348035550142',
      countryCode: 'NG',
      verified: true,
      primary: true,
      pending: false,
    },
  ],
};

interface Sent {
  call: string;
  body: unknown;
}

function answering(answers: Record<string, () => Response | Promise<Response>> = {}): Sent[] {
  const sent: Sent[] = [];
  const all: Record<string, () => Response | Promise<Response>> = {
    'GET /api/auth/me': () => json(ME),
    'GET /api/auth/timezones': () => json({ timezones: ZONES }),
    'GET /api/auth/two-factor': () => json({ on: false }),
    'GET /api/orgs': () => json({ organisations: [MEMBERSHIP] }),
    ...answers,
  };

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    const call = `${init?.method ?? 'GET'} ${url.pathname}`;
    sent.push({ call, body: typeof init?.body === 'string' ? JSON.parse(init.body) : null });
    const answer = all[call];
    if (answer == null) throw new Error(`Nothing stubbed for ${call}`);

    return answer();
  });

  return sent;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function problem(code: string, status: number, extra: Record<string, unknown> = {}): Response {
  return new Response(
    JSON.stringify({ type: `https://soirely.com/errors/${code}`, title: code, status, ...extra }),
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );
}

function open(session: Partial<Session> = {}) {
  __setSessionState({ status: 'signedIn', session: { ...FOLAKE, ...session } });

  return render(
    <RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/app/account'] })} />,
  );
}

function card(): HTMLElement {
  return document.querySelector<HTMLElement>('.desk-card')!;
}

function dialog(): HTMLElement {
  return screen.getByRole('dialog');
}

beforeEach(() => {
  tokens.save({ accessToken: 'live', refreshExpiresAt: '', sessionId: 's' });
});

afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
  tokens.clear();
});

describe('Your account at a desk, summary first (sc-30411)', () => {
  it('leads with you, then About you, then the addresses and numbers, the primary first', async () => {
    answering();
    open();

    expect(await screen.findByText('folake.adeyemi@gmail.com')).toBeDefined();
    expect(within(card()).getByText('Folake Ire')).toBeDefined();
    expect(within(card()).getByText('folake@ire.events')).toBeDefined();
    expect(screen.getByRole('heading', { name: 'About you' })).toBeDefined();
    expect(screen.getByRole('button', { name: /Folake Ire\s*Your name/ })).toBeDefined();
    expect(
      screen.getByRole('button', { name: /Lagos \(UTC\+01:00\)\s*Time zone · Africa\/Lagos/ }),
    ).toBeDefined();
    expect(screen.getByText('Primary · signs you in')).toBeDefined();
    expect(screen.getByText('Can reach you, cannot sign you in')).toBeDefined();
    expect(screen.getByText('Primary · on your profile')).toBeDefined();
    expect(
      screen.getByText('You have 2, the most an account can hold. Remove one to add another.'),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Add an email address' })).toBeNull();
    expect(
      screen.getByText(
        'You can add one more. An account holds up to 2 phone numbers, including the primary.',
      ),
    ).toBeDefined();
  });

  it('draws the page in the desk’s look, beside the Settings list', async () => {
    answering();
    open();

    expect(await screen.findByText('folake.adeyemi@gmail.com')).toBeDefined();
    expect(card().closest('.settings-desk-page .desk')).not.toBeNull();
  });

  it('says what is not verified yet on the card, with Verify… as its one step', async () => {
    answering({
      'GET /api/auth/me': () =>
        json({ ...ME, emailAddresses: [PRIMARY, { ...OTHER, verified: false }] }),
    });
    open();

    expect(
      await within(card()).findByText('folake.adeyemi@gmail.com is not verified yet.'),
    ).toBeDefined();
    expect(within(card()).getByRole('button', { name: 'Verify…' })).toBeDefined();
    expect(screen.getByText('Unverified')).toBeDefined();
  });

  it('opens a row in place with its offers; the primary never opens', async () => {
    answering();
    open();

    const row = await screen.findByRole('button', { name: /folake\.adeyemi@gmail\.com/ });
    expect(row.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(row);
    expect(row.getAttribute('aria-expanded')).toBe('true');
    const offers = screen.getByRole('group', { name: 'folake.adeyemi@gmail.com' });
    expect(within(offers).getByRole('button', { name: 'Make primary' })).toBeDefined();
    expect(within(offers).getByRole('button', { name: 'Remove…' })).toBeDefined();
    expect(screen.queryByRole('button', { name: /^folake@ire\.events/ })).toBeNull();
  });

  it('asks, then proves it is you, before an address becomes the one you sign in with', async () => {
    const sent = answering({
      'POST /api/auth/proof': () =>
        json({ proof: 'p-1', expiresAt: new Date(Date.now() + 300_000).toISOString() }),
      'PATCH /api/auth/emails/e2/primary': () => json({ ...OTHER, primary: true }),
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: /folake\.adeyemi@gmail\.com/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Make primary' }));
    const ask = screen.getByRole('alertdialog', { name: 'Make this your primary address?' });
    expect(within(ask).getByRole('button', { name: 'Keep folake@ire.events' })).toBeDefined();
    fireEvent.click(within(ask).getByRole('button', { name: 'Make it primary' }));

    expect(within(dialog()).getByRole('heading', { name: 'Confirm it’s you' })).toBeDefined();
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Continue' }));
    expect(within(dialog()).getByText('Enter your password.')).toBeDefined();
    fireEvent.change(within(dialog()).getByLabelText('Your password'), {
      target: { value: 'secret' },
    });
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Continue' }));

    expect(
      await within(card()).findByText(
        'folake.adeyemi@gmail.com is now your primary address. Sign in with it from now on.',
      ),
    ).toBeDefined();
    expect(sent.find((one) => one.call === 'POST /api/auth/proof')?.body).toEqual({
      password: 'secret',
    });
    expect(sent.some((one) => one.call === 'PATCH /api/auth/emails/e2/primary')).toBe(true);
  });

  it('asks before removing a verified address, and says on the card when it is gone', async () => {
    let removed = false;
    const sent = answering({
      'GET /api/auth/me': () => json(removed ? { ...ME, emailAddresses: [PRIMARY] } : ME),
      'DELETE /api/auth/emails/e2': () => {
        removed = true;
        return new Response(null, { status: 204 });
      },
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: /folake\.adeyemi@gmail\.com/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove…' }));
    const ask = screen.getByRole('alertdialog', { name: 'Remove this address?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Remove it' }));

    expect(
      await within(card()).findByText('folake.adeyemi@gmail.com has been removed.'),
    ).toBeDefined();
    expect(sent.some((one) => one.call === 'DELETE /api/auth/emails/e2')).toBe(true);
  });

  it('keeps the row open with the refusal under its offers when a remove does not go', async () => {
    answering({
      'GET /api/auth/me': () =>
        json({ ...ME, emailAddresses: [PRIMARY, { ...OTHER, verified: false }] }),
      'DELETE /api/auth/emails/e2': () => problem('server_error', 500),
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: /folake\.adeyemi@gmail\.com/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));

    const offers = screen.getByRole('group', { name: 'folake.adeyemi@gmail.com' });
    const refusal = await within(offers).findByRole('alert');
    expect(within(offers).getByText('That did not work. Try again.')).toBeDefined();
    await waitFor(() => expect(document.activeElement).toBe(refusal));
  });

  it('takes focus to the refusal once a confirmed Remove it does not go and its Ask has closed', async () => {
    answering({
      'GET /api/auth/me': () => json({ ...ME, emailAddresses: [PRIMARY, OTHER] }),
      'DELETE /api/auth/emails/e2': () => problem('server_error', 500),
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: /folake\.adeyemi@gmail\.com/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove…' }));
    const ask = screen.getByRole('alertdialog', { name: 'Remove this address?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Remove it' }));

    const offers = await screen.findByRole('group', { name: 'folake.adeyemi@gmail.com' });
    const refusal = await within(offers).findByRole('alert');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(refusal));
  });

  it('changes the name in its dialog, refusing a blank one, and says so on the card', async () => {
    let name = 'Folake Ire';
    const sent = answering({
      'GET /api/auth/me': () => json({ ...ME, name }),
      'PUT /api/auth/name': () => {
        name = 'Folake Ire-Bello';
        return new Response(null, { status: 204 });
      },
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: /Your name/ }));
    const field = within(dialog()).getByLabelText('Full name');
    fireEvent.change(field, { target: { value: '  ' } });
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Save' }));
    expect(within(dialog()).getByText('Enter your name.')).toBeDefined();

    fireEvent.change(field, { target: { value: ' Folake Ire-Bello ' } });
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Save' }));

    expect(await within(card()).findByText('Name changed to Folake Ire-Bello.')).toBeDefined();
    expect(sent.find((one) => one.call === 'PUT /api/auth/name')?.body).toEqual({
      name: 'Folake Ire-Bello',
    });
  });

  it('asks before throwing away a changed name', async () => {
    answering();
    open();

    fireEvent.click(await screen.findByRole('button', { name: /Your name/ }));
    fireEvent.change(within(dialog()).getByLabelText('Full name'), {
      target: { value: 'Folake' },
    });
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancel' }));

    const ask = screen.getByRole('alertdialog', { name: 'Discard your change?' });
    expect(within(ask).getByText('Your name stays Folake Ire.')).toBeDefined();
    fireEvent.click(within(ask).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('finds a time zone, sends nothing until one is picked, then saves it', async () => {
    const sent = answering({
      'PUT /api/auth/timezone': () => new Response(null, { status: 204 }),
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: /Time zone · Africa\/Lagos/ }));
    const field = within(dialog()).getByLabelText('Find your time zone');
    fireEvent.change(field, { target: { value: 'Kin' } });
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Save' }));
    expect(within(dialog()).getByText('Choose a time zone from the list.')).toBeDefined();

    const list = within(dialog()).getByRole('list', { name: 'Time zones' });
    fireEvent.click(within(list).getByRole('button', { name: /Kinshasa/ }));
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Save' }));

    expect(
      await within(card()).findByText(
        'Time zone changed to Kinshasa (UTC+01:00). Times in your emails now use it.',
      ),
    ).toBeDefined();
    expect(sent.find((one) => one.call === 'PUT /api/auth/timezone')?.body).toEqual({
      timezone: 'Africa/Kinshasa',
    });
  });

  it('checks an added address before sending, and keeps it when the server refuses it', async () => {
    answering({
      'GET /api/auth/me': () => json({ ...ME, emailAddresses: [PRIMARY] }),
      'POST /api/auth/emails': () => problem('already_linked', 409),
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Add an email address' }));
    const field = within(dialog()).getByLabelText('Email address to add');
    fireEvent.change(field, { target: { value: 'folake@gmail' } });
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Add' }));
    expect(field.getAttribute('aria-invalid')).toBe('true');

    fireEvent.change(field, { target: { value: 'folake@lumen.studio' } });
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Add' }));
    expect(
      await within(dialog()).findByText('That address is already linked to an account.'),
    ).toBeDefined();
    expect((field as HTMLInputElement).value).toBe('folake@lumen.studio');
  });

  it('reads Adding… on the verb while an address is out (sc-149967)', async () => {
    answering({
      'GET /api/auth/me': () => json({ ...ME, emailAddresses: [PRIMARY] }),
      'POST /api/auth/emails': () => new Promise<Response>(() => undefined),
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Add an email address' }));
    fireEvent.change(within(dialog()).getByLabelText('Email address to add'), {
      target: { value: 'folake@lumen.studio' },
    });
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Add' }));
    const adding = await within(dialog()).findByRole('button', { name: 'Adding…' });
    expect(adding.getAttribute('aria-busy')).toBe('true');
    expect(adding.getAttribute('aria-disabled')).toBe('true');
    expect(within(dialog()).queryByRole('button', { name: 'Add' })).toBeNull();
  });

  it('names the list each section is loading (sc-149967)', async () => {
    answering({ 'GET /api/auth/me': () => new Promise<Response>(() => undefined) });
    open();

    expect(
      await screen.findByRole('status', { name: 'Loading your email addresses…' }),
    ).toBeDefined();
    expect(screen.getByRole('status', { name: 'Loading your phone numbers…' })).toBeDefined();
    expect(screen.queryByRole('status', { name: 'Loading…' })).toBeNull();
  });

  it('verifies an address in place from the card, and says it stays an alternative', async () => {
    let verified = false;
    const sent = answering({
      'GET /api/auth/me': () => json({ ...ME, emailAddresses: [PRIMARY, { ...OTHER, verified }] }),
      'GET /api/auth/verify/resend': () => json({ cooldownSeconds: 30, codeState: 'live' }),
      'POST /api/auth/verify/email': () => {
        verified = true;
        return json({ ...OTHER, verified: true });
      },
    });
    open();

    fireEvent.click(await within(card()).findByRole('button', { name: 'Verify…' }));
    expect(within(dialog()).getByRole('heading', { name: 'Check your email' })).toBeDefined();
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Verify' }));
    expect(within(dialog()).getByText('Enter the 6-digit code from the email.')).toBeDefined();

    fireEvent.change(within(dialog()).getByLabelText('Code from the email'), {
      target: { value: '123 456' },
    });
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Verify' }));

    expect(
      await within(card()).findByText(
        'folake.adeyemi@gmail.com is verified. It stays an alternative address until you make it primary.',
      ),
    ).toBeDefined();
    expect(sent.find((one) => one.call === 'POST /api/auth/verify/email')?.body).toEqual({
      code: '123456',
      address: 'e2',
    });
  });

  it('opens the code dialog from an unverified row’s Verify… without sending a code', async () => {
    const sent = answering({
      'GET /api/auth/me': () =>
        json({ ...ME, emailAddresses: [PRIMARY, { ...OTHER, verified: false }] }),
      'GET /api/auth/verify/resend': () => json({ cooldownSeconds: 30, codeState: 'live' }),
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: /folake\.adeyemi@gmail\.com/ }));
    const offers = screen.getByRole('group', { name: 'folake.adeyemi@gmail.com' });
    fireEvent.click(within(offers).getByRole('button', { name: 'Verify…' }));

    expect(within(dialog()).getByRole('heading', { name: 'Check your email' })).toBeDefined();
    expect(sent.some((one) => one.call === 'POST /api/auth/verify/resend')).toBe(false);
  });

  it('says a wrong code on the field, and a spent one in its place', async () => {
    let tries = 0;
    answering({
      'GET /api/auth/me': () =>
        json({ ...ME, emailAddresses: [PRIMARY, { ...OTHER, verified: false }] }),
      'GET /api/auth/verify/resend': () => json({ cooldownSeconds: 0, codeState: 'live' }),
      'POST /api/auth/verify/email': () => {
        tries += 1;
        return problem(
          tries === 1 ? 'verification_code_invalid' : 'verification_code_expired',
          422,
        );
      },
    });
    open();

    fireEvent.click(await within(card()).findByRole('button', { name: 'Verify…' }));
    const field = within(dialog()).getByLabelText('Code from the email');
    fireEvent.change(field, { target: { value: '111111' } });
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Verify' }));
    expect(
      await within(dialog()).findByText(
        'That code does not match. Check the newest email from Soirely and try again.',
      ),
    ).toBeDefined();

    fireEvent.change(field, { target: { value: '222222' } });
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Verify' }));
    expect(await within(dialog()).findByText('That code has expired')).toBeDefined();
    expect(within(dialog()).queryByLabelText('Code from the email')).toBeNull();
  });

  it('says in each section that it did not load, and loads both again from Try again', async () => {
    let fails = true;
    answering({
      'GET /api/auth/me': () => (fails ? problem('server_error', 500) : json(ME)),
    });
    open();

    expect(
      await screen.findByText('Your email addresses did not load. Try again in a moment.'),
    ).toBeDefined();
    expect(
      screen.getByText('Your phone numbers did not load. Try again in a moment.'),
    ).toBeDefined();

    fails = false;
    fireEvent.click(screen.getAllByRole('button', { name: 'Try again' })[0]!);
    expect(await screen.findByText('folake.adeyemi@gmail.com')).toBeDefined();
  });
});

describe('an address we could not deliver to, at a desk (sc-44949)', () => {
  it('shows nothing while every address takes our mail', async () => {
    answering({
      'GET /api/auth/me': () =>
        json({ ...ME, emailAddresses: [{ ...PRIMARY, undeliverable: false }, OTHER] }),
    });
    open();

    expect(await screen.findByText('folake.adeyemi@gmail.com')).toBeDefined();
    expect(screen.queryByTestId('account.undeliverable')).toBeNull();
  });

  it('names the address with Change email, which opens Add an email address while there is room', async () => {
    answering({
      'GET /api/auth/me': () =>
        json({ ...ME, emailAddresses: [{ ...PRIMARY, undeliverable: true }] }),
    });
    open();

    expect(
      await screen.findByText('We couldn’t deliver email to folake@ire.events.'),
    ).toBeDefined();
    fireEvent.click(
      screen.getByRole('button', { name: 'Change email, instead of folake@ire.events' }),
    );
    expect(within(dialog()).getByRole('textbox')).toBeDefined();
  });

  it('at the most an account holds, one line each, and Change email opens the address that is not primary', async () => {
    answering({
      'GET /api/auth/me': () =>
        json({
          ...ME,
          emailAddresses: [
            { ...OTHER, undeliverable: true },
            { ...PRIMARY, undeliverable: true },
          ],
        }),
    });
    open();

    const lines = within(await screen.findByTestId('account.undeliverable')).getAllByRole(
      'listitem',
    );
    expect(lines.map((line) => line.querySelector('p')?.textContent)).toEqual([
      'We couldn’t deliver email to folake@ire.events.',
      'We couldn’t deliver email to folake.adeyemi@gmail.com.',
    ]);

    fireEvent.click(
      screen.getByRole('button', { name: 'Change email, instead of folake@ire.events' }),
    );

    const row = screen.getByRole('button', { name: /^folake\.adeyemi@gmail\.com/ });
    expect(row.getAttribute('aria-expanded')).toBe('true');
    await waitFor(() => expect(document.activeElement).toBe(row));
    expect(screen.queryByRole('dialog')).toBeNull();
    const offers = screen.getByRole('group', { name: 'folake.adeyemi@gmail.com' });
    expect(within(offers).getByRole('button', { name: 'Remove…' })).toBeDefined();
  });
});

const NEW_PHONE = {
  id: 'p2',
  number: '+2348035550199',
  countryCode: 'NG',
  verified: false,
  primary: false,
  pending: false,
};

describe('codes and proofs at a desk (sc-30411)', () => {
  function handingOverToAText(): void {
    answering({
      'GET /api/auth/me': () => json({ ...ME, phoneNumbers: [...ME.phoneNumbers, NEW_PHONE] }),
      'GET /api/auth/verify/phone/resend': () =>
        json({ cooldownSeconds: 30, codeState: 'live', route: 'whatsapp' }),
      'POST /api/auth/verify/phone/text-instead': () => json({ route: 'sms_chosen' }),
      'POST /api/auth/verify/phone': () => problem('verification_code_invalid', 422),
    });
    open();
  }

  it('rewords a blank code already showing when the code is texted instead (sc-36468)', async () => {
    handingOverToAText();

    fireEvent.click(await within(card()).findByRole('button', { name: 'Verify…' }));
    await within(dialog()).findByLabelText('Code from WhatsApp');
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Verify' }));
    expect(within(dialog()).getByText('Enter the 6-digit code from WhatsApp.')).toBeDefined();

    fireEvent.click(within(dialog()).getByRole('button', { name: 'Text it to me instead' }));
    expect(
      await within(dialog()).findByText('Enter the 6-digit code from the text.'),
    ).toBeDefined();
  });

  it('rewords a wrong code with the label when the code is texted instead (sc-36468)', async () => {
    handingOverToAText();

    fireEvent.click(await within(card()).findByRole('button', { name: 'Verify…' }));
    const field = await within(dialog()).findByLabelText<HTMLInputElement>('Code from WhatsApp');
    fireEvent.change(field, { target: { value: '000000' } });
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Verify' }));
    expect(
      await within(dialog()).findByText(
        'That code does not match. Check the newest WhatsApp message from Soirely and try again.',
      ),
    ).toBeDefined();

    fireEvent.click(within(dialog()).getByRole('button', { name: 'Text it to me instead' }));
    expect(
      await within(dialog()).findByText(
        'That code does not match. Check the newest text from Soirely and try again.',
      ),
    ).toBeDefined();
    expect(within(dialog()).getByLabelText('Code from the text')).toBe(field);
    expect(field.value).toBe('000000');
  });

  it('verifies a number from WhatsApp, saying when Text it to me instead fails and when it goes', async () => {
    let verified = false;
    let texts = 0;
    const sent = answering({
      'GET /api/auth/me': () =>
        json({ ...ME, phoneNumbers: [...ME.phoneNumbers, { ...NEW_PHONE, verified }] }),
      'GET /api/auth/verify/phone/resend': () =>
        json({ cooldownSeconds: 30, codeState: 'live', route: 'whatsapp' }),
      'POST /api/auth/verify/phone/text-instead': () => {
        texts += 1;
        return texts === 1 ? problem('server_error', 500) : json({ route: 'sms_chosen' });
      },
      'POST /api/auth/verify/phone': () => {
        verified = true;
        return json({ ...NEW_PHONE, verified: true });
      },
    });
    open();

    fireEvent.click(await within(card()).findByRole('button', { name: 'Verify…' }));
    expect(within(dialog()).getByRole('heading', { name: 'Check your messages' })).toBeDefined();
    expect(await within(dialog()).findByLabelText('Code from WhatsApp')).toBeDefined();

    const textInstead = within(dialog()).getByRole('button', { name: 'Text it to me instead' });
    textInstead.focus();
    fireEvent.click(textInstead);
    expect(
      await within(dialog()).findByText('The text could not be sent. Try again in a moment.'),
    ).toBeDefined();
    expect(document.activeElement).toBe(textInstead);

    fireEvent.click(textInstead);
    const line = await within(dialog()).findByText(/^We texted the same code to /);
    expect(within(dialog()).queryByRole('button', { name: 'Text it to me instead' })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(line));
    expect(
      within(dialog()).queryByText('The text could not be sent. Try again in a moment.'),
    ).toBeNull();

    fireEvent.change(within(dialog()).getByLabelText('Code from the text'), {
      target: { value: '654321' },
    });
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Verify' }));

    expect(
      await within(card()).findByText(/is verified\. It stays an alternative number until you/),
    ).toBeDefined();
    expect(sent.find((one) => one.call === 'POST /api/auth/verify/phone')?.body).toEqual({
      code: '654321',
      phone: 'p2',
    });
  });

  it('leaves focus in the code field when the text is sent after the person moved there (sc-38373)', async () => {
    answering({
      'GET /api/auth/me': () =>
        json({ ...ME, phoneNumbers: [...ME.phoneNumbers, { ...NEW_PHONE, verified: false }] }),
      'GET /api/auth/verify/phone/resend': () =>
        json({ cooldownSeconds: 30, codeState: 'live', route: 'whatsapp' }),
      'POST /api/auth/verify/phone/text-instead': () => json({ route: 'sms_chosen' }),
    });
    open();

    fireEvent.click(await within(card()).findByRole('button', { name: 'Verify…' }));
    const field = await within(dialog()).findByLabelText('Code from WhatsApp');
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Text it to me instead' }));
    field.focus();

    expect(await within(dialog()).findByText(/^We texted the same code to /)).toBeDefined();
    expect(within(dialog()).getByLabelText('Code from the text')).toBe(field);
    expect(document.activeElement).toBe(field);
  });

  describe('a number no code can reach (sc-201615)', () => {
    const REFUSED = () => problem('phone_code_undeliverable', 422);
    const numbers = () =>
      screen
        .getByRole('heading', { level: 2, name: 'Phone numbers' })
        .closest('section') as HTMLElement;
    const add = (country: string, number: string) => {
      fireEvent.change(within(dialog()).getByRole('combobox'), { target: { value: country } });
      fireEvent.change(within(dialog()).getByLabelText('Mobile number to add'), {
        target: { value: number },
      });
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Add' }));
    };

    it.each([
      [ME.phoneNumbers, 'contacts.noTextSaved'],
      [[], 'contacts.noTextFirst'],
    ])('refuses it under the field, in place of the help', async (phoneNumbers, key) => {
      answering({
        'GET /api/auth/me': () => json({ ...ME, phoneNumbers }),
        'POST /api/auth/phones': REFUSED,
      });
      open();
      const opener = await screen.findByRole('button', { name: 'Add a phone number' });
      opener.focus();
      fireEvent.click(opener);
      add('US', '202 555 0148');

      expect(
        await within(dialog()).findByText(i18next.t(key, { country: 'the United States' })),
      ).toBeDefined();
      expect(within(dialog()).queryByText(/^We text a code to prove/)).toBeNull();
      expect(document.activeElement).toBe(within(dialog()).getByLabelText('Mobile number to add'));
      expect(within(numbers()).queryByText(/\+1/)).toBeNull();

      fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancel' }));
      fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
      expect(screen.queryByRole('dialog')).toBeNull();
      await waitFor(() => expect(document.activeElement).toBe(opener));
    });

    function failedOnWhatsApp(answers: Parameters<typeof answering>[0] = {}): Sent[] {
      const sent = answering({
        'GET /api/auth/me': () => json({ ...ME, phoneNumbers: [...ME.phoneNumbers, NEW_PHONE] }),
        'GET /api/auth/verify/phone/resend': () =>
          json({
            cooldownSeconds: 30,
            codeState: 'live',
            route: 'whatsapp',
            textAvailable: false,
            whatsAppFailed: true,
          }),
        ...answers,
      });
      open();

      return sent;
    }

    it('says WhatsApp failed in the code dialog, and Cancel leaves the number Unverified', async () => {
      failedOnWhatsApp();
      fireEvent.click(await within(card()).findByRole('button', { name: 'Verify…' }));

      const said = await within(dialog()).findByText(
        i18next.t('verifyPhone.undelivered', { number: '+234 803 555 0199' }),
      );
      expect(said.closest('[role=status]')).not.toBeNull();
      expect(within(dialog()).queryByRole('button', { name: 'Text it to me instead' })).toBeNull();
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancel' }));

      const row = within(numbers()).getByRole('button', { name: /803 555 0199/ });
      expect(within(row).getByText('Unverified')).toBeDefined();
      fireEvent.click(row);
      expect(within(numbers()).getByRole('button', { name: 'Remove' })).toBeDefined();
    });

    it('replaces the failed number by id, keeping it while the new one is refused', async () => {
      let refuses = true;
      const sent = failedOnWhatsApp({
        'POST /api/auth/phones': () =>
          refuses
            ? problem('phone_code_undeliverable', 422)
            : json({ ...NEW_PHONE, id: 'p3', number: '+14165550134', countryCode: 'CA' }, 201),
      });
      fireEvent.click(await within(card()).findByRole('button', { name: 'Verify…' }));
      fireEvent.click(
        await within(dialog()).findByRole('button', { name: 'Use a different number' }),
      );

      const field = await within(dialog()).findByLabelText('Mobile number to add');
      expect(field).toHaveProperty('value', '0803 555 0199');
      expect(within(dialog()).getByRole('combobox')).toHaveProperty('value', 'NG');
      add('US', '202 555 0148');
      expect(
        await within(dialog()).findByText(
          i18next.t('contacts.noTextSaved', { country: 'the United States' }),
        ),
      ).toBeDefined();
      expect(within(numbers()).getByText('+234 803 555 0199')).toBeDefined();

      refuses = false;
      add('CA', '416 555 0134');
      expect(await within(card()).findByText(/^Added\. It is unverified until/)).toBeDefined();
      expect(sent.filter((one) => one.call === 'POST /api/auth/phones').at(-1)?.body).toEqual({
        countryCode: 'CA',
        number: '416 555 0134',
        replaces: 'p2',
      });
    });

    it('closes the unchanged number without asking', async () => {
      failedOnWhatsApp();
      fireEvent.click(await within(card()).findByRole('button', { name: 'Verify…' }));
      fireEvent.click(
        await within(dialog()).findByRole('button', { name: 'Use a different number' }),
      );
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancel' }));

      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });

    it('keeps the code and its field once a stale text or a new code is refused', async () => {
      answering({
        'GET /api/auth/me': () => json({ ...ME, phoneNumbers: [...ME.phoneNumbers, NEW_PHONE] }),
        'GET /api/auth/verify/phone/resend': () =>
          json({ cooldownSeconds: 0, codeState: 'live', route: 'whatsapp' }),
        'POST /api/auth/verify/phone/text-instead': REFUSED,
        'POST /api/auth/verify/phone/resend': REFUSED,
      });
      open();
      fireEvent.click(await within(card()).findByRole('button', { name: 'Verify…' }));
      const field = await within(dialog()).findByLabelText('Code from WhatsApp');
      fireEvent.change(field, { target: { value: '482' } });
      const text = within(dialog()).getByRole('button', { name: 'Text it to me instead' });
      text.focus();
      fireEvent.click(text);

      expect(await within(dialog()).findByText(i18next.t('verifyPhone.textRefused'))).toBeDefined();
      expect(within(dialog()).queryByRole('button', { name: 'Text it to me instead' })).toBeNull();
      expect(document.activeElement).toBe(field);

      fireEvent.click(within(dialog()).getByRole('button', { name: 'Send a new code' }));
      expect(
        await within(dialog()).findByText(i18next.t('verifyPhone.resendRefused')),
      ).toBeDefined();
      expect(field).toHaveProperty('value', '482');
      expect(within(dialog()).getByRole('button', { name: 'Send a new code' })).toBeDefined();
    });
  });

  it('sends one new code for two quick presses, and keeps Send a new code when it fails', async () => {
    let answer: (response: Response) => void = () => {};
    const sent = answering({
      'GET /api/auth/me': () =>
        json({ ...ME, emailAddresses: [PRIMARY, { ...OTHER, verified: false }] }),
      'GET /api/auth/verify/resend': () => json({ cooldownSeconds: 0, codeState: 'live' }),
      'POST /api/auth/verify/resend': () =>
        new Promise<Response>((resolve) => {
          answer = resolve;
        }),
    });
    open();

    fireEvent.click(await within(card()).findByRole('button', { name: 'Verify…' }));
    const resend = await within(dialog()).findByRole('button', { name: 'Send a new code' });
    fireEvent.click(resend);
    fireEvent.click(resend);
    await waitFor(() =>
      expect(sent.filter((one) => one.call === 'POST /api/auth/verify/resend')).toHaveLength(1),
    );
    answer(problem('server_error', 500));

    expect(
      await within(dialog()).findByText('Something went wrong on the way. Try again in a moment.'),
    ).toBeDefined();
    expect(within(dialog()).getByRole('button', { name: 'Send a new code' })).toBeDefined();
    expect(within(dialog()).queryByText(/^Send a new code in /)).toBeNull();
  });

  function backFromGoogle(): void {
    sessionStorage.setItem(
      'soirely.provider.returned',
      JSON.stringify({
        provider: 'google',
        purpose: { kind: 'makePrimary', address: 'e2' },
        signIn: { code: 'the-code', codeVerifier: 'v', redirectUri: 'r', nonce: 'n' },
      }),
    );
  }

  const GOOGLE_ONLY = {
    ...ME,
    hasPassword: false,
    providers: [{ provider: 'google', email: 'folake@gmail.com' }],
  };

  it('asks for the two-factor code after Google, keeping the sign-in, then makes it primary', async () => {
    backFromGoogle();
    const answers = [
      () =>
        problem('two_factor_required', 403, {
          pendingProof: 'kept-1',
          providerEmail: 'folake@gmail.com',
        }),
      () => json({ proof: 'p-g', expiresAt: new Date(Date.now() + 300_000).toISOString() }),
    ];
    const sent = answering({
      'GET /api/auth/me': () => json(GOOGLE_ONLY),
      'GET /api/auth/two-factor': () => json({ on: true }),
      'POST /api/auth/proof': () => answers.shift()!(),
      'PATCH /api/auth/emails/e2/primary': () => json({ ...OTHER, primary: true }),
    });
    open({ hasPassword: false });

    expect(
      await within(await screen.findByRole('dialog')).findByText('Signed in with Google'),
    ).toBeDefined();
    fireEvent.change(within(dialog()).getByLabelText('Code'), { target: { value: '123456' } });
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Continue' }));

    expect(
      await within(card()).findByText(
        'folake.adeyemi@gmail.com is now your primary address. Sign in with it from now on.',
      ),
    ).toBeDefined();
    const proofs = sent.filter((one) => one.call === 'POST /api/auth/proof').map((one) => one.body);
    expect(proofs).toHaveLength(2);
    expect(proofs[0]).toEqual(expect.objectContaining({ provider: 'google' }));
    expect(proofs[1]).toEqual({ pendingProof: 'kept-1', code: '123456' });
    expect(sent.find((one) => one.call === 'PATCH /api/auth/emails/e2/primary')?.body).toEqual({
      proof: 'p-g',
    });
  });

  it('says a Google sign-in that came back too late changed nothing, and offers Google again', async () => {
    backFromGoogle();
    const sent = answering({
      'GET /api/auth/me': () => json(GOOGLE_ONLY),
      'POST /api/auth/proof': () => problem('proof_required', 403),
    });
    open({ hasPassword: false });

    expect(
      await within(await screen.findByRole('dialog')).findByText(
        'Your Google sign-in was more than 5 minutes ago, so nothing has changed yet. Continue with Google again to carry on.',
      ),
    ).toBeDefined();
    expect(within(dialog()).getByRole('button', { name: 'Continue with Google' })).toBeDefined();
    expect(sent.some((one) => one.call === 'PATCH /api/auth/emails/e2/primary')).toBe(false);
  });
});

describe('a Verify dialog opened on a spent code (sc-38970)', () => {
  function spentNumber(codeState: 'expired' | 'exhausted', cooldownSeconds = 0): Sent[] {
    return answering({
      'GET /api/auth/me': () => json({ ...ME, phoneNumbers: [...ME.phoneNumbers, NEW_PHONE] }),
      'GET /api/auth/verify/phone/resend': () => json({ cooldownSeconds, codeState, route: 'sms' }),
      'POST /api/auth/verify/phone/resend': () => json({ cooldownSeconds: 30 }),
    });
  }

  it('lands on Send a new code when the number’s code has expired', async () => {
    spentNumber('expired');
    open();

    fireEvent.click(await within(card()).findByRole('button', { name: 'Verify…' }));
    const notice = await within(dialog()).findByRole('alert');
    expect(within(notice).getByText('That code has expired')).toBeDefined();
    expect(within(dialog()).queryByLabelText(/^Code from/)).toBeNull();
    expect(document.activeElement).toBe(
      within(dialog()).getByRole('button', { name: 'Send a new code' }),
    );
  });

  it('lands on Send a new code when the number’s code has had too many wrong tries', async () => {
    spentNumber('exhausted');
    open();

    fireEvent.click(await within(card()).findByRole('button', { name: 'Verify…' }));
    const notice = await within(dialog()).findByRole('alert');
    expect(within(notice).getByText('Too many wrong tries')).toBeDefined();
    expect(document.activeElement).toBe(
      within(dialog()).getByRole('button', { name: 'Send a new code' }),
    );
  });

  it('lands on Send a new code when an address’s code has expired', async () => {
    answering({
      'GET /api/auth/me': () =>
        json({ ...ME, emailAddresses: [PRIMARY, { ...OTHER, verified: false }] }),
      'GET /api/auth/verify/resend': () => json({ cooldownSeconds: 0, codeState: 'expired' }),
    });
    open();

    fireEvent.click(await within(card()).findByRole('button', { name: 'Verify…' }));
    expect(await within(dialog()).findByText('That code has expired')).toBeDefined();
    expect(document.activeElement).toBe(
      within(dialog()).getByRole('button', { name: 'Send a new code' }),
    );
  });

  it('lands on Send a new code still waiting, which sends nothing until the wait ends', async () => {
    const sent = spentNumber('expired', 42);
    open();

    fireEvent.click(await within(card()).findByRole('button', { name: 'Verify…' }));
    const waiting = await within(dialog()).findByRole('button', { name: /^Send a new code in / });
    expect(document.activeElement).toBe(waiting);
    fireEvent.click(waiting);
    expect(sent.some((one) => one.call === 'POST /api/auth/verify/phone/resend')).toBe(false);
  });

  it('leaves focus on Cancel when the person moved there before the notice showed', async () => {
    let opened: ((answer: Response) => void) | null = null;
    const sent = answering({
      'GET /api/auth/me': () => json({ ...ME, phoneNumbers: [...ME.phoneNumbers, NEW_PHONE] }),
      'GET /api/auth/verify/phone/resend': () =>
        new Promise<Response>((resolve) => {
          opened = resolve;
        }),
    });
    open();

    fireEvent.click(await within(card()).findByRole('button', { name: 'Verify…' }));
    const cancel = within(dialog()).getByRole('button', { name: 'Cancel' });
    cancel.focus();
    await waitFor(() =>
      expect(sent.some((one) => one.call === 'GET /api/auth/verify/phone/resend')).toBe(true),
    );
    opened!(json({ cooldownSeconds: 0, codeState: 'expired', route: 'sms' }));

    expect(await within(dialog()).findByText('That code has expired')).toBeDefined();
    expect(document.activeElement).toBe(cancel);
  });

  it('sends a new code from there, and puts focus on the empty code field', async () => {
    const sent = spentNumber('expired');
    open();

    fireEvent.click(await within(card()).findByRole('button', { name: 'Verify…' }));
    await within(dialog()).findByText('That code has expired');
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Send a new code' }));

    const field = await within(dialog()).findByLabelText<HTMLInputElement>(/^Code from/);
    expect(sent.some((one) => one.call === 'POST /api/auth/verify/phone/resend')).toBe(true);
    expect(within(dialog()).queryByText('That code has expired')).toBeNull();
    expect(field.value).toBe('');
    await waitFor(() => expect(document.activeElement).toBe(field));
  });
});

describe('Your account’s language (sc-39509)', () => {
  afterEach(async () => {
    await setLanguage(null);
  });

  function radio(name: string): HTMLInputElement {
    return within(screen.getByRole('group', { name: /^(Language|Langue|Idioma)$/ })).getByRole(
      'radio',
      { name: new RegExp(name) },
    );
  }

  function pick(name: string): void {
    const choice = radio(name);
    choice.focus();
    fireEvent.click(choice);
  }

  it('saves a pick to the account and redraws the page in it, saying so, with focus kept on the pick', async () => {
    const sent = answering({ 'PUT /api/auth/locale': () => new Response(null, { status: 204 }) });
    open();
    await screen.findByText('folake.adeyemi@gmail.com');

    pick('Français');

    expect(await screen.findByRole('heading', { name: 'À propos de vous' })).toBeDefined();
    expect(sent.filter((one) => one.call === 'PUT /api/auth/locale')).toEqual([
      { call: 'PUT /api/auth/locale', body: { locale: 'fr' } },
    ]);
    expect(document.documentElement.lang).toBe('fr');
    expect(
      within(card()).getByText(
        getDefaultNormalizer()(i18next.t('account.languageSaved', { language: 'Français' })),
      ),
    ).toBeDefined();
    expect(radio('Français').checked).toBe(true);
    expect(document.activeElement).toBe(radio('Français'));
  });

  it('keeps the last of several quick picks, as arrowing from English to Português does', async () => {
    const sent = answering({ 'PUT /api/auth/locale': () => new Response(null, { status: 204 }) });
    open();
    await screen.findByText('folake.adeyemi@gmail.com');

    pick('Español');
    pick('Français');
    pick('Português');

    expect(await screen.findByRole('heading', { name: 'Sobre si' })).toBeDefined();
    await waitFor(() =>
      expect(sent.filter((one) => one.call === 'PUT /api/auth/locale').at(-1)?.body).toEqual({
        locale: 'pt',
      }),
    );
    expect(radio('Português').checked).toBe(true);
    expect(radio('Français').checked).toBe(false);
    expect(document.activeElement).toBe(radio('Português'));
  });
});

const TO_DELETE = {
  ways: { password: true, providers: [], sso: null, phone: null, email: 'folake@ire.events' },
  twoFactor: null,
  contact: 'f•••@ire.events',
  canTell: true,
  apple: 'not_linked',
  member: true,
  leads: true,
  terms: true,
  organisations: [],
};
const OWNED = {
  id: 'org_1',
  name: 'Ire Events',
  events: 4,
  guests: 512,
  members: 8,
  canTransfer: false,
};

describe('deleting the account from Your account (sc-206806)', () => {
  it('asks for the password, then once more, and shows the receipt signed out', async () => {
    const sent = answering({
      'GET /api/account/deletion': () => json(TO_DELETE),
      'POST /api/account/deletion/proof': () =>
        json({ proof: 'p1', expiresAt: '2099-01-17T12:05:00Z' }),
      'POST /api/account/deletion': () =>
        json(
          {
            by: '2027-02-16',
            contact: 'f•••@ire.events',
            canTell: true,
            apple: 'not_linked',
            terms: true,
          },
          202,
        ),
    });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Delete your account…' }));
    fireEvent.change(
      await within(await screen.findByRole('dialog')).findByLabelText('Your password'),
      {
        target: { value: 'a long password' },
      },
    );
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Continue' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete my account' }));

    expect(
      await screen.findByRole('heading', { name: 'Your account is being deleted' }),
    ).toBeDefined();
    expect(sent.find((one) => one.call === 'POST /api/account/deletion')?.body).toEqual({
      proof: 'p1',
      withoutApple: false,
    });
    await waitFor(() => expect(tokens.access()).toBeNull());
  });

  it('puts organisations they are the only owner of first, and never deletes past one', async () => {
    const sent = answering({
      'GET /api/account/deletion': () => json({ ...TO_DELETE, organisations: [OWNED] }),
    });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Delete your account…' }));

    expect(await screen.findByText('Ire Events')).toBeDefined();
    expect(screen.queryByRole('button', { name: /^Transfer ownership/u })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(
      await screen.findByText('Transfer or delete Ire Events before you continue.'),
    ).toBeDefined();
    expect(sent.some((one) => one.call === 'POST /api/account/deletion')).toBe(false);
  });
});
