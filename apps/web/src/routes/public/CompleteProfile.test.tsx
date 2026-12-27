import { join } from 'node:path';

import i18next from 'i18next';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { rememberedFor } from '@soirely/domain';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { __setSessionState, type Session } from '../../session.ts';
import { membership } from '../../test-memberships.ts';
import { cssRule, stylesheet } from '../../test-styles.ts';
import { breaksAnywhere } from '../../test-wrapping.ts';
import { routes } from '../index.tsx';

const FOLAKE: Session = {
  name: 'Folake Adeyemi',
  email: 'folake@ire.events',
  verified: true,
  complete: false,
  awaiting: 'details' as const,
  providers: [],
  userId: 'u1',
  needsOrganisation: true,
  hasPassword: true,
  organisation: null,
  organisations: [],
  organisationCountry: null,
  timezone: null,
  waitingFor: null,
};

const ACCOUNT = {
  id: 'acc_1',
  name: 'Folake Adeyemi',
  businessName: null,
  countryCode: null,
  organisationCountry: null,
  locale: 'en',
  timezone: null,
  waitingFor: null,
  verified: true,
  complete: true,
  userId: 'u1',
  needsOrganisation: false,
  hasPassword: true,
  emailAddresses: [{ id: 'a1', address: 'folake@ire.events', verified: true, primary: true }],
  phoneNumbers: [],
};

function at(path: string, session: Session = FOLAKE) {
  __setSessionState({ status: 'signedIn', session });

  return render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);
}

function answering(answers: Record<string, (body: unknown) => Response | Promise<Response>>) {
  const sent: { method: string; path: string; body: unknown }[] = [];

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const method = init?.method ?? 'GET';
    const path = new URL(String(input)).pathname;
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
    sent.push({ method, path, body });

    const answer = answers[`${method} ${path}`];
    if (answer == null) throw new TypeError('Failed to fetch');

    return answer(body);
  });

  return sent;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a few details', () => {
  it('shows the strip, the name from registration, and the organisation for a self-registered account', () => {
    at('/complete-profile');

    expect(screen.getByRole('heading', { level: 1, name: 'A few details' })).toBeDefined();
    expect(screen.getByText('Step 2 of 2')).toBeDefined();
    expect((screen.getByLabelText('Full name') as HTMLInputElement).value).toBe('Folake Adeyemi');
    expect((screen.getByLabelText('Full name') as HTMLInputElement).maxLength).toBe(-1);
    expect(screen.getByLabelText('Organisation name')).toBeDefined();
    expect(screen.getByText('Your events belong to it. You can rename it later.')).toBeDefined();
    expect(screen.getByLabelText('Country')).toBeDefined();
    expect(within(screen.getByRole('banner')).getByText('folake@ire.events')).toBeDefined();
    expect(
      within(screen.getByRole('banner')).getByRole('button', { name: 'Sign out' }),
    ).toBeDefined();
  });

  it('starts in an empty Full name when Apple sent no name, under the line that says so', () => {
    at('/complete-profile', {
      ...FOLAKE,
      name: '',
      providers: [{ provider: 'apple', email: null }],
    });

    const name = screen.getByLabelText('Full name') as HTMLInputElement;
    expect(name.value).toBe('');
    expect(document.activeElement).toBe(name);
    expect(screen.getByRole('status').textContent).toMatch(/^Signed in with Apple\./u);
  });

  it('stays signed in and says so when signing out cannot reach Soirely', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    answering({});
    at('/complete-profile');

    const button = screen.getByRole('button', { name: 'Sign out' });
    button.focus();
    fireEvent.click(button);

    expect((await screen.findByRole('alert')).textContent).toMatch(/You are still signed in/);
    expect(document.activeElement).toBe(button);
    expect(screen.queryByRole('heading', { name: 'Sign in' })).toBeNull();
  });

  it('starts blank when the browser names no country, and refuses it blank before sending', () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['es-419']);
    const sent = answering({});
    at('/complete-profile');

    expect((screen.getByLabelText('Country') as HTMLSelectElement).value).toBe('');
    expect((screen.getByLabelText('Code') as HTMLSelectElement).value).toBe('');

    fireEvent.change(screen.getByLabelText('Organisation name'), {
      target: { value: 'Ìrè Events' },
    });
    fireEvent.change(screen.getByLabelText(/Mobile number/), { target: { value: '803 555 0142' } });
    fireEvent.click(screen.getByRole('button', { name: /Save/ }));

    expect(screen.getAllByText('Choose a country.')).toHaveLength(2);
    expect(document.activeElement).toBe(screen.getByLabelText('Country'));
    expect(sent.filter((request) => request.method !== 'GET')).toEqual([]);

    fireEvent.change(screen.getByLabelText('Country'), { target: { value: 'GH' } });
    expect((screen.getByLabelText('Code') as HTMLSelectElement).value).toBe('GH');
    expect(screen.queryByText('Choose a country.')).toBeNull();
  });

  it('puts focus in the first field a refusal names, in the form, after Enter in another (sc-11588)', async () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-NG']);
    let answer: (response: Response) => void = () => {};
    answering({
      'PATCH /api/auth/complete-profile': () =>
        new Promise<Response>((resolve) => (answer = resolve)),
    });
    at('/complete-profile');

    fireEvent.change(screen.getByLabelText('Organisation name'), {
      target: { value: 'Ìrè Events' },
    });
    fireEvent.change(screen.getByLabelText('Country'), { target: { value: 'GB' } });
    fireEvent.change(screen.getByLabelText('Code'), { target: { value: 'NG' } });
    fireEvent.change(screen.getByLabelText(/Mobile number/), { target: { value: '803 555 0142' } });
    const name = screen.getByLabelText<HTMLInputElement>('Full name');
    name.focus();
    fireEvent.submit(name);

    await waitFor(() => expect(name.readOnly).toBe(true));
    expect(document.activeElement).toBe(name);

    answer(
      json(
        {
          type: 'https://soirely.com/errors/validation_failed',
          title: 'No.',
          status: 422,
          violations: [
            { propertyPath: 'phoneNumber', message: 'Not a number.', code: 'x' },
            { propertyPath: 'countryCode', message: 'Not a country.', code: 'x' },
          ],
        },
        422,
      ),
    );

    expect(await screen.findByText('Not a country.')).toBeDefined();
    expect(document.activeElement).toBe(screen.getByLabelText('Country'));
  });

  it('opens on Venezuela from an English (Venezuela) browser with its line, plain, and saves nothing (sc-158854)', () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-VE']);
    const sent = answering({});
    at('/complete-profile');

    const country = screen.getByLabelText<HTMLSelectElement>('Country');
    const line = document.getElementById('country-error');
    expect(country.value).toBe('VE');
    expect(line?.textContent).toBe('Soirely isn’t available in this country.');
    expect(line?.querySelector('svg')).not.toBeNull();
    expect(line?.getAttribute('role')).toBeNull();
    expect(country.closest('.field')?.className).toBe('field field-wrong');
    expect(country.getAttribute('aria-describedby')).toBe('country-error');
    expect(country.getAttribute('aria-invalid')).toBe('true');

    fireEvent.change(screen.getByLabelText('Organisation name'), {
      target: { value: 'Ìrè Events' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));

    expect(document.activeElement).toBe(country);
    expect(screen.getByLabelText<HTMLInputElement>('Organisation name').value).toBe('Ìrè Events');
    expect(sent.filter((request) => request.method !== 'GET')).toEqual([]);
  });

  it('shows the line as an alert on choosing a country not sold, and takes it away on Nigeria (sc-158854)', () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
    answering({});
    at('/complete-profile');

    expect(document.getElementById('country-error')).toBeNull();
    fireEvent.change(screen.getByLabelText('Country'), { target: { value: 'CU' } });
    expect(screen.getByRole('alert').textContent).toBe('Soirely isn’t available in this country.');

    fireEvent.change(screen.getByLabelText('Country'), { target: { value: 'NG' } });
    expect(document.getElementById('country-error')).toBeNull();
    expect(screen.getByLabelText('Country').closest('.field')?.className).toBe('field');
  });

  it('does not ask an invited account for an organisation', () => {
    at('/complete-profile', { ...FOLAKE, needsOrganisation: false });

    expect(screen.queryByLabelText('Organisation name')).toBeNull();
    expect(screen.queryByLabelText('Country')).toBeNull();
  });

  it('refuses a blank name and a blank organisation together, before sending anything', () => {
    const sent = answering({});
    at('/complete-profile');

    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: '  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));

    expect(screen.getByText('Add your name to carry on.')).toBeDefined();
    expect(screen.getByText('Add your organisation’s name to carry on.')).toBeDefined();
    expect(screen.getByLabelText('Full name').getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(screen.getByLabelText('Full name'));
    expect(sent.filter((request) => request.path !== '/api/terms')).toEqual([]);
  });

  it('saves the name and founds the organisation, then opens the product', async () => {
    const sent = answering({
      'PATCH /api/auth/complete-profile': () =>
        json({ account: ACCOUNT, verificationNeeded: false }),
      'GET /api/orgs': () => json({ organisations: [membership({ name: 'Ìrè Events' })] }),
    });
    at('/complete-profile');

    fireEvent.change(screen.getByLabelText('Organisation name'), {
      target: { value: ' Ìrè Events ' },
    });
    fireEvent.change(screen.getByLabelText('Country'), { target: { value: 'GH' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));

    await waitFor(() => expect(screen.getByRole('link', { name: 'Events' })).toBeDefined());

    const saved = sent.find((request) => request.method === 'PATCH');
    expect(saved?.body).toMatchObject({
      name: 'Folake Adeyemi',
      organisationName: 'Ìrè Events',
      countryCode: 'GH',
      phoneNumber: '',
    });
    expect(typeof (saved?.body as { timezone?: unknown }).timezone).toBe('string');
  });

  it('starts the phone code on the Country, follows it, and stays once picked by hand', () => {
    answering({});
    at('/complete-profile');

    fireEvent.change(screen.getByLabelText('Country'), { target: { value: 'NG' } });
    expect((screen.getByLabelText('Code') as HTMLSelectElement).value).toBe('NG');

    fireEvent.change(screen.getByLabelText('Country'), { target: { value: 'GH' } });
    expect((screen.getByLabelText('Code') as HTMLSelectElement).value).toBe('GH');

    fireEvent.change(screen.getByLabelText('Code'), { target: { value: 'KE' } });
    fireEvent.change(screen.getByLabelText('Country'), { target: { value: 'NG' } });
    expect((screen.getByLabelText('Code') as HTMLSelectElement).value).toBe('KE');
  });

  it("starts an invited person's phone code on the organisation's country, not the browser's", () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
    at('/complete-profile', { ...FOLAKE, needsOrganisation: false, organisationCountry: 'GH' });

    expect((screen.getByLabelText('Code') as HTMLSelectElement).value).toBe('GH');
  });

  it('marks the mobile optional and checks a typed one for its country before sending', () => {
    const sent = answering({});
    at('/complete-profile', { ...FOLAKE, needsOrganisation: false });

    expect(screen.getByText('Optional')).toBeDefined();
    expect(screen.getByText(/we text it a code to check it/)).toBeDefined();

    fireEvent.change(screen.getByLabelText('Code'), { target: { value: 'NG' } });
    fireEvent.change(screen.getByLabelText(/Mobile number/), { target: { value: '803 55' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));

    expect(
      screen.getByText('That number looks too short for Nigeria. Check it and try again.'),
    ).toBeDefined();
    expect(document.activeElement).toBe(screen.getByLabelText(/Mobile number/));
    expect(sent.filter((request) => request.path !== '/api/terms')).toEqual([]);
  });

  it('saves a typed mobile and opens Verify phone for it', async () => {
    const phone = {
      id: 'p1',
      number: '+2348035550142',
      countryCode: 'NG',
      verified: false,
      primary: true,
    };
    const texted = { ...ACCOUNT, verified: false, phoneNumbers: [phone] };
    const sent = answering({
      'PATCH /api/auth/complete-profile': () => json({ account: texted, verificationNeeded: true }),
      'GET /api/orgs': () => json({ organisations: [] }),
      'GET /api/auth/me': () => json(texted),
      'GET /api/auth/verify/phone/resend': () => json({ cooldownSeconds: 60 }),
    });
    at('/complete-profile', { ...FOLAKE, needsOrganisation: false });

    fireEvent.change(screen.getByLabelText('Code'), { target: { value: 'NG' } });
    fireEvent.change(screen.getByLabelText(/Mobile number/), {
      target: { value: '0803 555 0142' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));

    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'Check your messages' })).toBeDefined(),
    );
    expect(screen.getByText('Carry on without it')).toBeDefined();
    expect(sent.find((request) => request.method === 'PATCH')?.body).toMatchObject({
      phoneCountryCode: 'NG',
      phoneNumber: '0803 555 0142',
    });
  });

  it('says a number verified on another account is taken, under the field', async () => {
    answering({
      'PATCH /api/auth/complete-profile': () =>
        json({ type: 'https://soirely.com/errors/phone_taken', title: 'No.', status: 409 }, 409),
    });
    at('/complete-profile', { ...FOLAKE, needsOrganisation: false });

    fireEvent.change(screen.getByLabelText('Code'), { target: { value: 'NG' } });
    fireEvent.change(screen.getByLabelText(/Mobile number/), {
      target: { value: '0803 555 0142' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));

    await waitFor(() =>
      expect(screen.getByText(/already linked to another account/)).toBeDefined(),
    );
    expect(screen.getByLabelText(/Mobile number/).getAttribute('aria-invalid')).toBe('true');
  });

  describe('a mobile no code can reach (sc-201615)', () => {
    const NO_TEXT = i18next.t('verifyPhone.noText', { country: 'the United States' });

    function refusing(): ReturnType<typeof answering> {
      const sent = answering({
        'PATCH /api/auth/complete-profile': (body) =>
          (body as { phoneNumber: string }).phoneNumber === ''
            ? json({ account: ACCOUNT, verificationNeeded: false })
            : json(
                {
                  type: 'https://soirely.com/errors/phone_code_undeliverable',
                  title: 'No.',
                  status: 422,
                },
                422,
              ),
        'GET /api/orgs': () => json({ organisations: [] }),
        'GET /api/auth/me': () => json(ACCOUNT),
      });
      at('/complete-profile', { ...FOLAKE, needsOrganisation: false });
      fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Folake A.' } });
      fireEvent.change(screen.getByLabelText('Code'), { target: { value: 'US' } });
      fireEvent.change(screen.getByLabelText(/Mobile number/), {
        target: { value: '202 555 0148' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));

      return sent;
    }

    it('says so in place of the help, with every entry kept, until the number changes', async () => {
      refusing();

      expect(await screen.findByText(NO_TEXT)).toBeDefined();
      const field = screen.getByLabelText(/Mobile number/);
      expect(document.activeElement).toBe(field);
      expect(field.closest('.field')?.classList).toContain('field-wrong');
      expect(screen.getByLabelText('Code').closest('.field-wrong')).toBeNull();
      expect(field).toHaveProperty('value', '202 555 0148');
      expect(screen.getByLabelText('Full name')).toHaveProperty('value', 'Folake A.');
      expect(document.getElementById(field.getAttribute('aria-describedby')!)?.textContent).toMatch(
        NO_TEXT,
      );
      expect(screen.getByRole('heading', { name: 'A few details' })).toBeDefined();

      fireEvent.change(field, { target: { value: '416 555 0134' } });
      expect(screen.queryByText(NO_TEXT)).toBeNull();
      expect(field.closest('.field-wrong')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Carry on without it' })).toBeNull();
      expect(document.getElementById('phone-help')).not.toBeNull();
    });

    it('finishes with the other details and no phone from Carry on without it', async () => {
      const sent = refusing();
      fireEvent.click(await screen.findByRole('button', { name: 'Carry on without it' }));

      await waitFor(() =>
        expect(sent.filter((one) => one.method === 'PATCH').at(-1)?.body).toMatchObject({
          name: 'Folake A.',
          phoneNumber: '',
        }),
      );
      await waitFor(() =>
        expect(screen.queryByRole('heading', { name: 'A few details' })).toBeNull(),
      );
    });
  });

  it('sends an unverified account to verify first', async () => {
    answering({});
    at('/complete-profile', { ...FOLAKE, verified: false, awaiting: 'email' });

    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'Check your email' })).toBeDefined(),
    );
  });

  it('leaves out still signed in when the account itself could not be read (sc-29065)', () => {
    __setSessionState({ status: 'unreachable', retrying: false });

    render(
      <RouterProvider
        router={createMemoryRouter(routes, { initialEntries: ['/complete-profile'] })}
      />,
    );

    expect(screen.getByText('Cannot reach Soirely')).toBeDefined();
    expect(screen.queryByText(/You are still signed in/)).toBeNull();
  });

  it('keeps an incomplete account out of the product', async () => {
    at('/app/settings');

    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'A few details' })).toBeDefined(),
    );
  });

  it('follows the API when it says the account is behind the gate after all', async () => {
    answering({
      'GET /api/auth/me': () => json({ ...ACCOUNT, complete: false, needsOrganisation: true }),
      'PATCH /api/orgs/org_1': () =>
        json(
          { type: 'https://soirely.com/errors/profile_incomplete', title: 'No.', status: 403 },
          403,
        ),
    });
    const organisation = membership();
    at('/app/settings', {
      ...FOLAKE,
      complete: true,
      awaiting: null,
      providers: [],
      userId: 'u1',
      needsOrganisation: false,
      hasPassword: true,
      organisation,
      organisations: [organisation],
      organisationCountry: null,
      timezone: null,
      waitingFor: null,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Edit details' }));
    const details = await screen.findByRole('dialog', { name: 'Organisation details' });
    fireEvent.change(within(details).getByLabelText('Name'), { target: { value: 'Renamed' } });
    fireEvent.click(within(details).getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'A few details' })).toBeDefined(),
    );
  });
});

describe('an organisation at the domain of the address (sc-561)', () => {
  const ADA: Session = { ...FOLAKE, name: 'Ada Okeke', email: 'ada@ire.events' };
  const OFFERS = {
    domain: 'ire.events',
    offers: [{ id: 'org_ire', name: 'Ìrè Events' }],
    request: null,
  };
  const REQUEST = {
    organisation: { id: 'org_ire', name: 'Ìrè Events' },
    askedAt: '2026-10-17T14:20:00+00:00',
  };

  it('offers each organisation listing it instead of the organisation fields', async () => {
    answering({ 'GET /api/join-offers': () => json(OFFERS) });
    at('/complete-profile', ADA);

    expect(await screen.findByText('Ìrè Events uses Soirely')).toBeDefined();
    expect(
      screen.getByText(
        'Your address is at ire.events. Ask to join your company’s organisation, or start your own.',
      ),
    ).toBeDefined();
    expect(screen.getByRole('button', { name: 'Ask to join Ìrè Events' })).toBeDefined();
    expect(screen.queryByLabelText('Organisation name')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save and continue' })).toBeNull();
  });

  it('names a 60-character organisation in a title that can break inside the word (sc-486)', async () => {
    const name = 'Événements'.padEnd(60, 'E');
    answering({
      'GET /api/join-offers': () => json({ ...OFFERS, offers: [{ id: 'org_ire', name }] }),
    });
    at('/complete-profile', ADA);

    const title = await screen.findByText(`${name} uses Soirely`);

    expect(breaksAnywhere(title)).toBe(true);
  });

  it('shows the organisation fields after Start my own, with a way back', async () => {
    answering({ 'GET /api/join-offers': () => json(OFFERS) });
    at('/complete-profile', ADA);

    fireEvent.click(await screen.findByRole('button', { name: 'Start my own organisation' }));

    expect(screen.getByLabelText('Organisation name')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Save and continue' })).toBeDefined();

    fireEvent.click(
      screen.getByRole('button', { name: 'Ask to join an organisation at ire.events instead' }),
    );
    expect(screen.getByText('Ìrè Events uses Soirely')).toBeDefined();
  });

  it('sends no number typed before going back to ask, since its field is hidden (sc-201615)', async () => {
    const sent = answering({
      'GET /api/join-offers': () => json(OFFERS),
      'PATCH /api/auth/complete-profile': () =>
        json({
          account: { ...ACCOUNT, name: 'Ada Okeke', waitingFor: REQUEST },
          verificationNeeded: false,
        }),
      'GET /api/orgs': () => json({ organisations: [] }),
    });
    at('/complete-profile', ADA);
    fireEvent.click(await screen.findByRole('button', { name: 'Start my own organisation' }));
    fireEvent.change(screen.getByLabelText(/Mobile number/), { target: { value: '202 555 0148' } });
    fireEvent.click(
      screen.getByRole('button', { name: 'Ask to join an organisation at ire.events instead' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Ask to join Ìrè Events' }));

    await waitFor(() =>
      expect(sent.find((request) => request.method === 'PATCH')?.body).toMatchObject({
        askToJoin: 'org_ire',
        phoneNumber: '',
      }),
    );
  });

  it('checks the name before asking, and sends nothing without it', async () => {
    const sent = answering({ 'GET /api/join-offers': () => json(OFFERS) });
    at('/complete-profile', ADA);

    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: '  ' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Ask to join Ìrè Events' }));

    expect(screen.getByText('Add your name to carry on.')).toBeDefined();
    expect(sent.filter((request) => request.method !== 'GET')).toEqual([]);
  });

  it('saves the details with the request, then waits for approval', async () => {
    const sent = answering({
      'GET /api/join-offers': () => json(OFFERS),
      'PATCH /api/auth/complete-profile': () =>
        json({
          account: { ...ACCOUNT, name: 'Ada Okeke', waitingFor: REQUEST },
          verificationNeeded: false,
        }),
      'GET /api/orgs': () => json({ organisations: [] }),
    });
    at('/complete-profile', ADA);

    fireEvent.click(await screen.findByRole('button', { name: 'Ask to join Ìrè Events' }));

    const waiting = await screen.findByRole('heading', {
      level: 1,
      name: 'Waiting for Ìrè Events to approve you',
    });
    await waitFor(() => expect(document.activeElement).toBe(waiting));
    expect(screen.getByText(/Waiting for approval/).closest('[role]')).toBeNull();
    expect(sent.find((request) => request.method === 'PATCH')?.body).toEqual({
      name: 'Ada Okeke',
      askToJoin: 'org_ire',
      phoneCountryCode: expect.any(String) as string,
      phoneNumber: '',
    });
  });

  it('starts their own instead by withdrawing the request', async () => {
    const sent = answering({
      'DELETE /api/join-offers/request': () => new Response(null, { status: 204 }),
      'GET /api/auth/me': () => json(ACCOUNT),
      'GET /api/orgs': () => json({ organisations: [] }),
    });
    at('/complete-profile', {
      ...ADA,
      complete: true,
      awaiting: 'approval',
      waitingFor: REQUEST,
    });

    expect(
      screen.getByText('We’ll email ada@ire.events when somebody there answers.'),
    ).toBeDefined();
    expect(
      screen
        .getByText(/Waiting for approval/)
        .closest('[role]')
        ?.getAttribute('role'),
    ).toBe('status');
    expect(document.activeElement).toBe(document.body);
    expect(
      screen.getByText(
        'Your details are saved. Until somebody at Ìrè Events approves you, there is nothing of theirs to see.',
      ),
    ).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Start my own organisation instead' }));

    await waitFor(() => expect(sent.some((request) => request.method === 'DELETE')).toBe(true));
  });

  describe('a managed account (sc-563)', () => {
    const MANAGED = {
      domain: 'ire.events',
      organisation: { id: 'org_ire', name: 'Ìrè Events' },
      message:
        'Your ire.events address is managed by Ìrè Events, so you can only be a member there.',
    };

    it('asks to join with the banner in place of Start my own, and no intro', async () => {
      answering({ 'GET /api/join-offers': () => json({ ...OFFERS, managed: MANAGED }) });
      at('/complete-profile', ADA);

      expect(await screen.findByText('Managed by Ìrè Events')).toBeDefined();
      expect(screen.getByRole('button', { name: 'Ask to join Ìrè Events' })).toBeDefined();
      expect(screen.queryByText(/Your address is at ire\.events/u)).toBeNull();
      expect(screen.queryByRole('button', { name: 'Start my own organisation' })).toBeNull();
      expect(screen.queryByText('Change your main email address')).toBeNull();
    });

    it('marks the offer with the organisation’s tile, and asks for no mobile number', async () => {
      answering({ 'GET /api/join-offers': () => json({ ...OFFERS, managed: MANAGED }) });
      at('/complete-profile', ADA);

      const title = await screen.findByText('Ìrè Events uses Soirely');
      expect(title.closest('.join-offer')?.querySelector('.org-tile')?.textContent).toBe('ÌE');
      expect(screen.queryByLabelText(/Mobile number/u)).toBeNull();
    });

    it('with nothing to join, saves the name alone, with no organisation', async () => {
      const sent = answering({
        'GET /api/join-offers': () => json({ ...OFFERS, offers: [], managed: MANAGED }),
        'PATCH /api/auth/complete-profile': () =>
          json({ account: { ...ACCOUNT, name: 'Ada Okeke' }, verificationNeeded: false }),
        'GET /api/orgs': () => json({ organisations: [] }),
      });
      at('/complete-profile', ADA);

      expect(await screen.findByText('Managed by Ìrè Events')).toBeDefined();
      expect(screen.queryByLabelText('Organisation name')).toBeNull();
      expect(screen.queryByText('Change your main email address')).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));

      await waitFor(() =>
        expect(sent.find((request) => request.method === 'PATCH')?.body).toEqual({
          name: 'Ada Okeke',
          phoneCountryCode: expect.any(String) as string,
          phoneNumber: '',
        }),
      );
    });
  });
});

// Every key InvitationsController::preview writes, as GET /api/invitations lists them.
function preview(id: string, organisation: { id: string; name: string }, inviter: string | null) {
  return {
    id,
    organisation,
    email: 'folake@ire.events',
    role: { id: 'role_3', seededAs: 'administrator', name: null },
    invitedBy: inviter == null ? null : { name: inviter },
    expiresAt: '2026-10-23T09:00:00+00:00',
    refusal: null,
    forYou: true,
    signedInAs: 'folake@ire.events',
    managed: null,
  };
}

const ADUNNI = { id: 'org_7', name: 'Adunni Weddings' };
const KOLA = { id: 'org_9', name: 'Kola Bello Catering' };
const ROLE = { id: 'role_3', seededAs: 'administrator', name: null };

function invited(...invitations: unknown[]) {
  return { 'GET /api/invitations': () => json({ invitations }) };
}

describe('a few details, with invitations waiting (sc-3353)', () => {
  it('lists each invitation after the name and above the organisation, with a rule between', async () => {
    answering(invited(preview('inv_1', ADUNNI, 'Bisi Adeyemi')));
    at('/complete-profile');

    const group = await screen.findByRole('group', { name: 'Adunni Weddings' });
    expect(within(group).getByText('Invitation from Bisi Adeyemi · Admin')).toBeDefined();
    expect(
      within(group).getByRole('button', { name: 'Accept and join Adunni Weddings' }),
    ).toBeDefined();
    expect(
      within(group).getByRole('button', { name: 'Decline the invitation to Adunni Weddings' }),
    ).toBeDefined();
    expect(
      screen.getByText(
        'You have an invitation waiting. Accept it to join that organisation, or start your own below.',
      ),
    ).toBeDefined();
    expect(screen.getByText('Or start your own organisation').parentElement?.className).toBe(
      'auth-or',
    );

    const name = screen.getByLabelText('Full name');
    const organisation = screen.getByLabelText('Organisation name');
    expect(name.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      group.compareDocumentPosition(organisation) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('counts two waiting in the plural', async () => {
    answering(
      invited(preview('inv_1', ADUNNI, 'Bisi Adeyemi'), preview('inv_2', KOLA, 'Kola Bello')),
    );
    at('/complete-profile');

    expect(
      await screen.findByText(
        'You have 2 invitations waiting. Accept one to join that organisation, or start your own below.',
      ),
    ).toBeDefined();
  });

  it('lists those a managed account cannot accept as on any other, until a press is refused (sc-73668)', async () => {
    const managed = {
      domain: 'ire.events',
      organisation: { id: 'org_1', name: 'Ìrè Events' },
      message:
        'Your ire.events address is managed by Ìrè Events, so you can only be a member there.',
    };
    answering(
      invited(
        { ...preview('inv_1', ADUNNI, 'Bisi Adeyemi'), managed },
        { ...preview('inv_2', KOLA, 'Kola Bello'), managed },
      ),
    );
    at('/complete-profile');

    expect(
      await screen.findByText(
        'You have 2 invitations waiting. Accept one to join that organisation, or start your own below.',
      ),
    ).toBeDefined();
    const group = screen.getByRole('group', { name: 'Adunni Weddings' });
    expect(
      within(group).getByRole('button', { name: 'Accept and join Adunni Weddings' }),
    ).toBeDefined();
    expect(
      within(group).getByRole('button', { name: 'Decline the invitation to Adunni Weddings' }),
    ).toBeDefined();
    expect(screen.queryByRole('heading', { name: 'Managed by Ìrè Events' })).toBeNull();
  });

  it('asks for an organisation or an invitation when Save is pressed with neither', async () => {
    const sent = answering(invited(preview('inv_1', ADUNNI, 'Bisi Adeyemi')));
    at('/complete-profile');
    await screen.findByRole('group', { name: 'Adunni Weddings' });

    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));

    expect(
      screen.getByText('Name your organisation, or accept an invitation above.'),
    ).toBeDefined();
    expect(sent.filter((request) => request.method !== 'GET')).toEqual([]);
  });

  it('accepting drops the organisation fields, keeps the rest, and finishing lands in it', async () => {
    window.localStorage.removeItem('soirely.organisation');
    const sent = answering({
      ...invited(preview('inv_1', ADUNNI, 'Bisi Adeyemi')),
      'POST /api/invitations/inv_1/accept': () =>
        json({ organisation: membership({ ...ADUNNI, role: ROLE }) }),
      'PATCH /api/auth/complete-profile': () =>
        json({ account: ACCOUNT, verificationNeeded: false }),
      'GET /api/orgs': () => json({ organisations: [membership({ ...ADUNNI, role: ROLE })] }),
    });
    at('/complete-profile');

    fireEvent.change(await screen.findByLabelText('Organisation name'), {
      target: { value: 'Typed then dropped' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Accept and join Adunni Weddings' }));

    expect(await screen.findByText('You joined Adunni Weddings as Admin.')).toBeDefined();
    expect(screen.getByText('Save and continue takes you there.')).toBeDefined();
    expect(screen.getByText('You do not need to start an organisation now.')).toBeDefined();
    expect(screen.queryByLabelText('Organisation name')).toBeNull();
    expect(screen.queryByLabelText('Country')).toBeNull();
    expect(screen.queryByText('Or start your own organisation')).toBeNull();
    expect(screen.getByLabelText('Full name')).toBeDefined();
    expect(screen.getByLabelText(/Mobile number/)).toBeDefined();
    expect(sent.filter((request) => request.path === '/api/invitations')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));

    await waitFor(() => expect(screen.getByRole('link', { name: 'Events' })).toBeDefined());
    const saved = sent.find((request) => request.method === 'PATCH');
    expect(saved?.body).toEqual({
      name: 'Folake Adeyemi',
      phoneCountryCode: expect.any(String),
      phoneNumber: '',
    });
    expect(rememberedFor(window.localStorage.getItem('soirely.organisation'), 'acc_1')).toBe(
      'org_7',
    );
  });

  it('holds Save while an accept is in flight, so a typed organisation is never sent beside it', async () => {
    let accepted: (response: Response) => void = () => {};
    const sent = answering({
      ...invited(preview('inv_1', ADUNNI, 'Bisi Adeyemi')),
      'POST /api/invitations/inv_1/accept': () =>
        new Promise<Response>((resolve) => {
          accepted = resolve;
        }),
      'PATCH /api/auth/complete-profile': () =>
        json({ account: ACCOUNT, verificationNeeded: false }),
      'GET /api/orgs': () => json({ organisations: [membership({ ...ADUNNI, role: ROLE })] }),
    });
    at('/complete-profile');

    fireEvent.change(await screen.findByLabelText('Organisation name'), {
      target: { value: 'Typed then dropped' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Accept and join Adunni Weddings' }));
    await waitFor(() => expect(sent.some((request) => request.method === 'POST')).toBe(true));

    const save = screen.getByRole('button', { name: 'Save and continue' });
    expect(save).toHaveProperty('disabled', true);
    fireEvent.submit(save.closest('form')!);
    expect(sent.filter((request) => request.method === 'PATCH')).toEqual([]);

    accepted(json({ organisation: membership({ ...ADUNNI, role: ROLE }) }));
    expect(await screen.findByText('You joined Adunni Weddings as Admin.')).toBeDefined();
    expect(save).toHaveProperty('disabled', false);

    fireEvent.click(save);

    await waitFor(() => expect(screen.getByRole('link', { name: 'Events' })).toBeDefined());
    expect(sent.find((request) => request.method === 'PATCH')?.body).not.toHaveProperty(
      'organisationName',
    );
  });

  it('with two accepted, finishing lands in the first and the second can be switched to later', async () => {
    window.localStorage.removeItem('soirely.organisation');
    answering({
      ...invited(preview('inv_1', ADUNNI, 'Bisi Adeyemi'), preview('inv_2', KOLA, 'Kola Bello')),
      'POST /api/invitations/inv_2/accept': () =>
        json({ organisation: membership({ ...KOLA, role: ROLE }) }),
      'POST /api/invitations/inv_1/accept': () =>
        json({ organisation: membership({ ...ADUNNI, role: ROLE }) }),
      'PATCH /api/auth/complete-profile': () =>
        json({ account: ACCOUNT, verificationNeeded: false }),
      'GET /api/orgs': () =>
        json({
          organisations: [
            membership({ ...ADUNNI, role: ROLE }),
            membership({ ...KOLA, role: ROLE }),
          ],
        }),
    });
    at('/complete-profile');

    fireEvent.click(
      await screen.findByRole('button', { name: 'Accept and join Kola Bello Catering' }),
    );
    await screen.findByText('You joined Kola Bello Catering as Admin.');
    fireEvent.click(screen.getByRole('button', { name: 'Accept and join Adunni Weddings' }));
    await screen.findByText('You joined Adunni Weddings as Admin.');

    const kola = screen.getByRole('group', { name: 'Kola Bello Catering' });
    const adunni = screen.getByRole('group', { name: 'Adunni Weddings' });
    expect(within(kola).getByText('Save and continue takes you there.')).toBeDefined();
    expect(
      within(adunni).getByText('It is in your organisations. You can switch to it later.'),
    ).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));

    await waitFor(() => expect(screen.getByRole('link', { name: 'Events' })).toBeDefined());
    expect(rememberedFor(window.localStorage.getItem('soirely.organisation'), 'acc_1')).toBe(
      'org_9',
    );
  });

  it('declining every one leaves the organisation fields as they were, and the row says so', async () => {
    answering({
      ...invited(preview('inv_1', ADUNNI, 'Bisi Adeyemi')),
      'POST /api/invitations/inv_1/decline': () => new Response(null, { status: 204 }),
    });
    at('/complete-profile');

    fireEvent.click(
      await screen.findByRole('button', { name: 'Decline the invitation to Adunni Weddings' }),
    );

    expect(
      await screen.findByText('You declined. Bisi Adeyemi will see that you said no.'),
    ).toBeDefined();
    expect(screen.getByText('Nothing is waiting. Name your organisation below.')).toBeDefined();
    expect(screen.queryByText('Or start your own organisation')).toBeNull();
    expect(screen.getByLabelText('Organisation name')).toBeDefined();
    expect(screen.getByRole('group', { name: 'Adunni Weddings' })).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    expect(screen.getByText('Add your organisation’s name to carry on.')).toBeDefined();
  });

  it('keeps the organisation fields when a press is refused', async () => {
    answering({
      ...invited(preview('inv_1', ADUNNI, 'Bisi Adeyemi')),
      'POST /api/invitations/inv_1/accept': () =>
        json(
          { type: 'https://soirely.com/errors/invitation_expired', title: 'No.', status: 409 },
          409,
        ),
    });
    at('/complete-profile');

    fireEvent.click(await screen.findByRole('button', { name: 'Accept and join Adunni Weddings' }));

    expect(await screen.findByText('Expired')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Accept and join Adunni Weddings' })).toBeNull();
    expect(screen.getByLabelText('Organisation name')).toBeDefined();
  });

  it('with none waiting, shows no invitations group', async () => {
    const sent = answering(invited());
    at('/complete-profile');

    await waitFor(() =>
      expect(sent.some((request) => request.path === '/api/invitations')).toBe(true),
    );
    expect(screen.queryByText('Invitations')).toBeNull();
    expect(screen.queryByText('Or start your own organisation')).toBeNull();
    expect(screen.getByLabelText('Organisation name')).toBeDefined();
  });

  it('does not ask an account that needs no organisation for its invitations', () => {
    const sent = answering(invited(preview('inv_1', ADUNNI, 'Bisi Adeyemi')));
    at('/complete-profile', { ...FOLAKE, needsOrganisation: false });

    expect(sent.filter((request) => request.path === '/api/invitations')).toEqual([]);
  });

  it('never shows the joined line while the organisation can still be founded (sc-9210)', async () => {
    answering({
      ...invited(preview('inv_1', ADUNNI, 'Bisi Adeyemi')),
      'POST /api/invitations/inv_1/accept': () =>
        json({ organisation: membership({ ...ADUNNI, role: ROLE }) }),
    });
    at('/complete-profile');
    fireEvent.change(await screen.findByLabelText('Organisation name'), {
      target: { value: 'Typed then dropped' },
    });

    const torn: string[] = [];
    const observer = new MutationObserver(() => {
      if (screen.queryByText('You joined Adunni Weddings as Admin.') == null) return;
      if (screen.queryByLabelText('Organisation name') != null) torn.push('Organisation name');
      if (screen.queryByText('Or start your own organisation') != null) torn.push('Or start');
      if (screen.queryByText('You do not need to start an organisation now.') == null) {
        torn.push('intro');
      }
      if (screen.getByRole('button', { name: 'Save and continue' }).hasAttribute('disabled')) {
        torn.push('Save held');
      }
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });

    fireEvent.click(screen.getByRole('button', { name: 'Accept and join Adunni Weddings' }));

    expect(await screen.findByText('You joined Adunni Weddings as Admin.')).toBeDefined();
    observer.disconnect();
    expect(torn).toEqual([]);
  });

  it('stops offering the organisation at the domain once an invitation is accepted', async () => {
    const sent = answering({
      ...invited(preview('inv_1', ADUNNI, 'Bisi Adeyemi')),
      'GET /api/join-offers': () =>
        json({
          domain: 'ire.events',
          offers: [{ id: 'org_ire', name: 'Ìrè Events' }],
          request: null,
        }),
      'POST /api/invitations/inv_1/accept': () =>
        json({ organisation: membership({ ...ADUNNI, role: ROLE }) }),
      'PATCH /api/auth/complete-profile': () =>
        json({ account: ACCOUNT, verificationNeeded: false }),
      'GET /api/orgs': () => json({ organisations: [membership({ ...ADUNNI, role: ROLE })] }),
    });
    at('/complete-profile');

    expect(await screen.findByRole('button', { name: 'Ask to join Ìrè Events' })).toBeDefined();
    fireEvent.click(await screen.findByRole('button', { name: 'Accept and join Adunni Weddings' }));

    expect(await screen.findByText('You joined Adunni Weddings as Admin.')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Ask to join Ìrè Events' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Start my own organisation' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));

    await waitFor(() => expect(sent.some((request) => request.method === 'PATCH')).toBe(true));
    expect(sent.find((request) => request.method === 'PATCH')?.body).not.toHaveProperty(
      'askToJoin',
    );
  });
});

describe('where focus goes on a few details (sc-11369)', () => {
  const ADA: Session = { ...FOLAKE, name: 'Ada Okeke', email: 'ada@ire.events' };
  const OFFERS = {
    domain: 'ire.events',
    offers: [{ id: 'org_ire', name: 'Ìrè Events' }],
    request: null,
  };

  afterEach(() => sessionStorage.clear());

  it('takes Start my own organisation to Organisation name, and the way back to Start my own', async () => {
    answering({ 'GET /api/join-offers': () => json(OFFERS) });
    at('/complete-profile', ADA);

    fireEvent.click(await screen.findByRole('button', { name: 'Start my own organisation' }));
    expect(document.activeElement).toBe(screen.getByLabelText('Organisation name'));

    fireEvent.click(
      screen.getByRole('button', { name: 'Ask to join an organisation at ire.events instead' }),
    );
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Start my own organisation' }),
    );
  });

  it('takes a refused Ask to join to the line that says why, read once', async () => {
    answering({
      'GET /api/join-offers': () => json(OFFERS),
      'PATCH /api/auth/complete-profile': () =>
        json(
          { type: 'https://soirely.com/errors/join_offer_unavailable', title: 'No.', status: 409 },
          409,
        ),
    });
    at('/complete-profile', ADA);

    fireEvent.click(await screen.findByRole('button', { name: 'Ask to join Ìrè Events' }));

    const line = await screen.findByText(
      'You cannot ask to join that organisation. Start your own, or ask somebody there to invite you.',
    );
    await waitFor(() => expect(document.activeElement).toBe(line.closest('.auth-notice')));
    expect(line.closest('[role]')).toBeNull();
  });

  it('takes Dismiss under the linked notice to A few details', async () => {
    sessionStorage.setItem('soirely.provider.linked', 'Google');
    answering({});
    at('/complete-profile');

    fireEvent.click(await screen.findByRole('button', { name: 'Dismiss' }));

    expect(document.activeElement).toBe(
      screen.getByRole('heading', { level: 1, name: 'A few details' }),
    );
  });

  it.each([
    [
      'Decline',
      'POST /api/invitations/inv_1/decline',
      () => new Response(null, { status: 204 }),
      'You declined. Bisi Adeyemi will see that you said no.',
    ],
    [
      'Accept and join',
      'POST /api/invitations/inv_1/accept',
      () => json({ organisation: membership({ ...ADUNNI, role: ROLE }) }),
      'You joined Adunni Weddings as Admin.',
    ],
    [
      'Accept and join',
      'POST /api/invitations/inv_1/accept',
      () =>
        json(
          { type: 'https://soirely.com/errors/invitation_expired', title: 'No.', status: 409 },
          409,
        ),
      'Expired',
    ],
  ])('takes %s to what answers it, read once (%#)', async (button, line, answer, said) => {
    answering({ ...invited(preview('inv_1', ADUNNI, 'Bisi Adeyemi')), [line]: answer });
    at('/complete-profile');

    fireEvent.click(
      await screen.findByRole('button', {
        name: `${button === 'Decline' ? 'Decline the invitation to' : 'Accept and join'} Adunni Weddings`,
      }),
    );

    const answered = (await screen.findByText(said)).closest<HTMLElement>('[tabindex="-1"]');
    await waitFor(() => expect(document.activeElement).toBe(answered));
    expect(answered?.closest('[role="status"]')).toBeNull();
  });
});

describe('the Terms at founding (sc-150522)', () => {
  const LINE =
    'By creating your organisation, you accept Soirely’s Terms (opens in a new tab) for it, including their Data Processing Agreement.';

  function saving(effectiveOn: string | null) {
    return answering({
      'GET /api/terms': () => json({ effectiveOn }),
      'PATCH /api/auth/complete-profile': () =>
        json({ account: ACCOUNT, verificationNeeded: false }),
      'GET /api/orgs': () => json({ organisations: [membership({ name: 'Ìrè Events' })] }),
    });
  }

  it('says over Save and continue that founding accepts the Terms, never naming the organisation', async () => {
    saving('2027-01-15');
    at('/complete-profile');

    const line = await screen.findByText(/you accept Soirely’s/);
    expect(line.textContent).toBe(LINE);
    expect(
      within(line).getByRole('link', { name: 'Terms (opens in a new tab)' }).getAttribute('href'),
    ).toBe('/terms');
    const save = screen.getByRole('button', { name: 'Save and continue' });
    expect(save.getAttribute('aria-describedby')).toBe(line.id);
    expect(line.nextElementSibling).toBe(save);

    fireEvent.change(screen.getByLabelText('Organisation name'), { target: { value: 'Ìrè Ev' } });
    expect(line.textContent).toBe(LINE);
  });

  it('sends the Terms it showed with the organisation it founds', async () => {
    const sent = saving('2027-01-15');
    at('/complete-profile');
    await screen.findByText(/you accept Soirely’s/);

    fireEvent.change(screen.getByLabelText('Organisation name'), {
      target: { value: 'Ìrè Events' },
    });
    fireEvent.change(screen.getByLabelText('Country'), { target: { value: 'GH' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));

    await waitFor(() => expect(screen.getByRole('link', { name: 'Events' })).toBeDefined());
    expect(sent.find((request) => request.method === 'PATCH')?.body).toMatchObject({
      organisationName: 'Ìrè Events',
      termsAccepted: '2027-01-15',
    });
  });

  it('shows no line while the Terms are not published, and accepts none', async () => {
    const sent = saving(null);
    at('/complete-profile');
    await waitFor(() => expect(sent.some((request) => request.path === '/api/terms')).toBe(true));

    expect(screen.queryByText(/you accept Soirely’s/)).toBeNull();
  });

  it('keeps Save and continue full width with no line, in the column that stretches it', async () => {
    const sent = saving(null);
    at('/complete-profile');
    await waitFor(() => expect(sent.some((request) => request.path === '/api/terms')).toBe(true));

    const save = screen.getByRole('button', { name: 'Save and continue' });
    expect(save.parentElement?.className).toBe('tf-close');
    expect(
      cssRule(
        '.tf-close',
        stylesheet(join(import.meta.dirname, '../../components'), 'termsLine.css'),
      ),
    ).toMatch(/flex-direction: column;/u);
  });

  it('founds nothing when the Terms did not load, then shows the line they name and founds on the next press (sc-158263)', async () => {
    let presses = 0;
    const sent = answering({
      'GET /api/terms': () => json({}, 500),
      'PATCH /api/auth/complete-profile': () =>
        ++presses === 1
          ? json(
              {
                type: 'https://soirely.com/errors/terms_not_accepted',
                title: 'The Terms in force were not accepted.',
                status: 409,
                termsInForce: '2027-01-15',
              },
              409,
            )
          : json({ account: ACCOUNT, verificationNeeded: false }),
      'GET /api/orgs': () => json({ organisations: [membership({ name: 'Ìrè Events' })] }),
    });
    at('/complete-profile');
    await waitFor(() => expect(sent.some((request) => request.path === '/api/terms')).toBe(true));
    expect(screen.queryByText(/you accept Soirely’s/)).toBeNull();

    fireEvent.change(screen.getByLabelText('Organisation name'), {
      target: { value: 'Ìrè Events' },
    });
    fireEvent.change(screen.getByLabelText('Country'), { target: { value: 'GB' } });
    const save = screen.getByRole('button', { name: 'Save and continue' });
    save.focus();
    fireEvent.click(save);

    const told = await screen.findByText(
      'Nothing was created. Creating your organisation accepts Soirely’s Terms, so check them, then try again.',
    );
    const line = screen.getByText(/you accept Soirely’s/);
    expect(told.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(line.nextElementSibling).toBe(screen.getByRole('button', { name: 'Save and continue' }));
    expect((screen.getByLabelText('Organisation name') as HTMLInputElement).value).toBe(
      'Ìrè Events',
    );
    expect(screen.queryByText(/did not work/)).toBeNull();
    expect(sent.find((request) => request.method === 'PATCH')?.body).toMatchObject({
      termsAccepted: null,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));

    await waitFor(() => expect(screen.getByRole('link', { name: 'Events' })).toBeDefined());
    expect(sent.filter((request) => request.method === 'PATCH')[1]?.body).toMatchObject({
      organisationName: 'Ìrè Events',
      termsAccepted: '2027-01-15',
    });
  });

  it('shows no line for an account that founds nothing', async () => {
    saving('2027-01-15');
    at('/complete-profile', { ...FOLAKE, needsOrganisation: false });

    await screen.findByRole('button', { name: 'Save and continue' });
    expect(screen.queryByText(/you accept Soirely’s/)).toBeNull();
  });
});
