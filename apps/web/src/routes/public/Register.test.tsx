import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { __setConfig, config } from '../../config.ts';
import { cssRule } from '../../test-styles.ts';
import { routes } from '../index.tsx';

function at(path: string) {
  return render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);
}

const ACCOUNT = {
  id: '018f3a4c-7b2e-7c3d-9e1f-2a3b4c5d6e7f',
  name: 'Folake Adeyemi',
  businessName: null,
  countryCode: null,
  locale: 'en',
  verified: false,
  complete: false,
  emailAddresses: [{ id: 'a1', address: 'folake@ire.events', verified: false, primary: true }],
  phoneNumbers: [],
};

const ISSUED = {
  accessToken: 'an-access-token',
  refreshExpiresAt: '2026-11-14T00:00:00+00:00',
  sessionId: '018f3a4c-0001-7c3d-9e1f-2a3b4c5d6e7f',
};

function answering(answers: Record<string, () => Response>) {
  const sent: { path: string; body: string | null }[] = [];

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const { pathname } = new URL(String(input));
    const method = init?.method ?? 'GET';

    sent.push({ path: pathname, body: typeof init?.body === 'string' ? init.body : null });

    const answer = answers[`${method} ${pathname}`];

    if (answer == null) throw new TypeError('Failed to fetch');

    return answer();
  });

  return sent;
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function problem(
  status: number,
  code: string,
  extra: Record<string, unknown> = {},
  headers: Record<string, string> = {},
): Response {
  return json(
    { type: `https://soirely.com/errors/${code}`, title: 'No.', status, ...extra },
    status,
    headers,
  );
}

function typePassword(value: string) {
  fireEvent.change(screen.getByLabelText('Password'), { target: { value } });
}

function fillIn(password = 'lagos-evening-air') {
  fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Folake Adeyemi' } });
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: '  folake@ire.events ' } });
  typePassword(password);
  fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
}

const originalConfig = config();

afterEach(() => {
  __setConfig(originalConfig);
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe('the way back from Create your account (sc-23277)', () => {
  function from(entries: string[]) {
    const router = createMemoryRouter(routes, {
      initialEntries: entries,
      initialIndex: entries.length - 1,
    });
    render(<RouterProvider router={router} />);

    return router;
  }

  it('keeps the brand in the header, with Already have an account? Sign in at its end (sc-29065)', () => {
    from(['/register']);

    const header = screen.getByRole('banner');
    expect(within(header).getByText('Already have an account?')).toBeTruthy();
    expect(within(header).getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe(
      '/sign-in',
    );
    expect(screen.queryByRole('button', { name: 'Back to sign in' })).toBeNull();
  });

  it('keeps the header button on one line beside its question', () => {
    const rule = cssRule('.button.auth-new-button');

    expect(rule, 'without these, Se connecter wraps from 320 to 352 px').toContain('flex: none;');
    expect(rule).toContain('white-space: nowrap;');
  });

  it('opens Sign in from the header', async () => {
    const router = from(['/register']);

    fireEvent.click(within(screen.getByRole('banner')).getByRole('link', { name: 'Sign in' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/sign-in'));
  });
});

describe('creating an account', () => {
  it('carries only the allowed source to Sign in and the registration request', async () => {
    const sent = answering({
      'POST /api/auth/register': () =>
        json({ registration: 'held', email: 'folake@ire.events' }, 202),
    });
    at('/register?utm_source=EMAIL-CO&fbclid=abc&utm_campaign=x');

    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe(
      '/sign-in?utm_source=email-co',
    );
    fillIn();
    await waitFor(() => expect(sessionStorage.getItem('soirely.registration')).toContain('held'));

    const request = sent.find(({ path }) => path === '/api/auth/register');
    expect(JSON.parse(request?.body ?? '{}')).toEqual({
      email: 'folake@ire.events',
      name: 'Folake Adeyemi',
      password: 'lagos-evening-air',
      source: 'email-co',
    });
    expect(JSON.parse(sessionStorage.getItem('soirely.registration') ?? '{}')).toEqual({
      registration: 'held',
      email: 'folake@ire.events',
    });
  });

  it('asks for a name, an email and a password, and states the rule before submit', () => {
    at('/register');

    expect(screen.getByRole('heading', { level: 1, name: 'Create your account' })).toBeDefined();
    expect(
      screen.getByText('Next, we email you a code to check the address is yours.'),
    ).toBeDefined();
    expect(screen.getByLabelText('Full name').getAttribute('autocomplete')).toBe('name');
    expect((screen.getByLabelText('Full name') as HTMLInputElement).maxLength).toBe(-1);
    expect(screen.getByLabelText('Email').getAttribute('autocomplete')).toBe('email');
    expect(screen.getByLabelText('Password').getAttribute('autocomplete')).toBe('new-password');
    expect(screen.getByText('At least 15 characters')).toBeDefined();
    expect(screen.getByText(/That is the only rule\./)).toBeDefined();
  });

  it('marks the rule Met at fifteen characters, with a word as well as a mark', () => {
    const sent = answering({});
    at('/register');

    typePassword('lagos-evening-');
    expect(screen.getByText('Not yet')).toBeDefined();

    typePassword('lagos-evening-a');
    expect(screen.getByText('Met')).toBeDefined();
    expect(sent).toEqual([]);
  });

  it('never sends a password shorter than the rule', () => {
    const sent = answering({});
    at('/register');

    fillIn('lagos-evening-');

    expect(sent).toEqual([]);
    expect(screen.getByText('Not yet')).toBeDefined();
  });

  it('offers Google and Apple, and a way back to sign in', () => {
    at('/register');

    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Continue with Apple' })).toBeDefined();
    expect(screen.getByText('Already have an account?')).toBeDefined();
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/sign-in');
  });

  it('is reached from sign-in', () => {
    at('/sign-in');

    expect(screen.getByRole('link', { name: 'Create an account' }).getAttribute('href')).toBe(
      '/register',
    );
  });
});

describe('creating an account, for real', () => {
  it('opens the closed page directly in a preview', async () => {
    __setConfig({ ...originalConfig, paddleReviewPreview: true });
    at('/register');

    const heading = await screen.findByRole('heading', { name: 'Soirely is not open yet' });
    expect(document.activeElement).toBe(heading);
    expect(screen.getByRole('link', { name: 'See Pricing' }).getAttribute('href')).toBe('/pricing');
    expect(
      screen.getByRole('link', { name: originalConfig.supportAddress }).getAttribute('href'),
    ).toBe(`mailto:${originalConfig.supportAddress}`);
    expect(screen.queryByLabelText('Email')).toBeNull();
  });

  it('replaces an open form when the server closes sign-up', async () => {
    answering({ 'POST /api/auth/register': () => problem(403, 'signup_closed') });
    const router = createMemoryRouter(routes, { initialEntries: ['/sign-in', '/register'] });
    render(<RouterProvider router={router} />);
    fillIn();

    const heading = await screen.findByRole('heading', { name: 'Soirely is not open yet' });
    expect(document.activeElement).toBe(heading);
    expect(router.state.historyAction).toBe('REPLACE');
    expect(screen.queryByLabelText('Password')).toBeNull();
  });

  it('registers once and lands on Check your email by its handle, signed in to nothing', async () => {
    const sent = answering({
      'POST /api/auth/register': () =>
        json({ registration: 'the-handle', email: 'folake@ire.events' }, 202),
      'GET /api/auth/register/resend': () => json({ cooldownSeconds: 60 }),
    });

    at('/register');
    fillIn();

    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'Check your email' })).toBeDefined(),
    );
    expect(screen.getByText(/We sent a code to folake@ire\.events\./)).toBeDefined();

    const registrations = sent.filter((request) => request.path === '/api/auth/register');
    expect(registrations).toHaveLength(1);
    expect(JSON.parse(registrations[0]?.body ?? '{}')).toMatchObject({
      email: 'folake@ire.events',
      name: 'Folake Adeyemi',
      password: 'lagos-evening-air',
    });
    expect(sent.some((request) => request.path === '/api/auth/me')).toBe(false);
  });

  it('makes the account only when the code is entered, then goes on', async () => {
    const sent = answering({
      'POST /api/auth/register': () =>
        json({ registration: 'the-handle', email: 'folake@ire.events' }, 202),
      'GET /api/auth/register/resend': () => json({ cooldownSeconds: 0 }),
      'POST /api/auth/register/verify': () => json({ ...ISSUED, account: ACCOUNT }, 201),
      'GET /api/orgs': () => json({ organisations: [] }),
    });

    at('/register');
    fillIn();
    fireEvent.change(await screen.findByLabelText('Code from the email'), {
      target: { value: '123456' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Verify email' }));

    await waitFor(
      () => expect(screen.getByRole('heading', { level: 1, name: 'Email verified' })).toBeDefined(),
      { timeout: 3000 },
    );
    expect(
      JSON.parse(
        sent.find((request) => request.path === '/api/auth/register/verify')?.body ?? '{}',
      ),
    ).toEqual({ registration: 'the-handle', code: '123456', refreshTokenIn: 'cookie' });
    expect(sessionStorage.getItem('soirely.registration')).toBeNull();
  });

  it('comes Back from the email code with the name and email kept, and the password empty (sc-29065)', async () => {
    answering({
      'POST /api/auth/register': () =>
        json({ registration: 'the-handle', email: 'folake@ire.events' }, 202),
      'GET /api/auth/register/resend': () => json({ cooldownSeconds: 0 }),
    });

    at('/register');
    fillIn();
    fireEvent.click(await screen.findByRole('button', { name: 'Back' }));

    await screen.findByRole('heading', { level: 1, name: 'Create your account' });
    expect(sessionStorage.getItem('soirely.registration')).toBeNull();
    expect((screen.getByLabelText('Full name') as HTMLInputElement).value).toBe('Folake Adeyemi');
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe('folake@ire.events');
    expect((screen.getByLabelText('Password') as HTMLInputElement).value).toBe('');
    expect(screen.queryByText('Register again with the right one')).toBeNull();
  });

  it('says nothing under the title when Back from the email code reaches it (sc-29923)', async () => {
    answering({
      'POST /api/auth/register': () =>
        json({ registration: 'the-handle', email: 'folake@ire.events' }, 202),
      'GET /api/auth/register/resend': () => json({ cooldownSeconds: 0 }),
    });

    at('/register');
    fillIn();
    fireEvent.click(await screen.findByRole('button', { name: 'Back' }));

    await screen.findByRole('heading', { level: 1, name: 'Create your account' });
    expect(screen.getByText(/Next, we email you a code/)).toBeDefined();
    expect(screen.queryByText(TIMED_OUT)).toBeNull();
  });

  it('keeps Register again with the right one under the resend line, going where Back goes (sc-29065)', async () => {
    answering({
      'POST /api/auth/register': () =>
        json({ registration: 'the-handle', email: 'folake@ire.events' }, 202),
      'GET /api/auth/register/resend': () => json({ cooldownSeconds: 0 }),
    });

    at('/register');
    fillIn();
    const again = await screen.findByRole('button', { name: 'Register again with the right one' });
    expect(again.closest('p')?.textContent).toMatch(/^Not your address\?/);
    expect(
      screen.getByText('A new code replaces the last one.').compareDocumentPosition(again) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    fireEvent.click(again);

    await screen.findByRole('heading', { level: 1, name: 'Create your account' });
    expect(sessionStorage.getItem('soirely.registration')).toBeNull();
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe('folake@ire.events');
    expect((screen.getByLabelText('Password') as HTMLInputElement).value).toBe('');
  });

  it('says a short password is short on submit, and sends nothing (sc-29065)', () => {
    const sent = answering({});
    at('/register');

    fillIn('lagos-evening-');

    expect(screen.getByText('Use at least 15 characters.')).toBeDefined();
    expect(document.activeElement).toBe(screen.getByLabelText('Password'));
    expect(sent).toEqual([]);
  });

  /** A taken address gets no code, so its every code reads like this one: there is no "taken" to show. */
  it('says a wrong code is wrong, as it says to a taken address', async () => {
    answering({
      'POST /api/auth/register': () =>
        json({ registration: 'the-handle', email: 'folake@ire.events' }, 202),
      'GET /api/auth/register/resend': () => json({ cooldownSeconds: 0 }),
      'POST /api/auth/register/verify': () => problem(422, 'verification_code_invalid'),
    });

    at('/register');
    fillIn();
    fireEvent.change(await screen.findByLabelText('Code from the email'), {
      target: { value: '000000' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Verify email' }));

    await waitFor(() =>
      expect(
        screen.getByText(
          'That code does not match. Check the newest email from Soirely and try again.',
        ),
      ).toBeDefined(),
    );
    expect(screen.queryByText(/already registered/)).toBeNull();
  });

  it('says a breached password is breached, under the password', async () => {
    answering({
      'POST /api/auth/register': () =>
        problem(422, 'validation_failed', {
          violations: [
            { propertyPath: 'password', message: 'Breached.', code: 'password_breached' },
          ],
        }),
    });

    at('/register');
    fillIn();

    await waitFor(() =>
      expect(
        screen.getByText('This password has appeared in a known data breach. Choose another.'),
      ).toBeDefined(),
    );
    expect(screen.getByLabelText('Password').getAttribute('aria-invalid')).toBe('true');
  });

  it('shows any other refusal in the API’s own words, under its field', async () => {
    answering({
      'POST /api/auth/register': () =>
        problem(422, 'validation_failed', {
          violations: [
            {
              propertyPath: 'email',
              message: 'Esa dirección no es válida.',
              code: 'validation_failed',
            },
          ],
        }),
    });

    at('/register');
    fillIn();

    await waitFor(() => expect(screen.getByText('Esa dirección no es válida.')).toBeDefined());
  });

  it('names the time to try again when the network is out of sign-ups', async () => {
    answering({
      'POST /api/auth/register': () =>
        problem(429, 'too_many_attempts', {}, { 'Retry-After': '900' }),
    });

    at('/register');
    fillIn();

    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toMatch(/Too many sign-ups from this network/),
    );
    expect(screen.getByRole('alert').textContent).toMatch(/Try again at \d{2}:\d{2}\./);
  });
});

const TIMED_OUT =
  'Your sign-up timed out, so we did not keep the password. Enter it again to get a new code.';

describe('a sign-up that runs out on the email code (sc-29923)', () => {
  function signUp(answers: Record<string, () => Response>) {
    const sent = answering({
      'POST /api/auth/register': () =>
        json({ registration: 'the-handle', email: 'folake@ire.events' }, 202),
      'GET /api/auth/register/resend': () => json({ cooldownSeconds: 0, codeState: 'live' }),
      ...answers,
    });

    at('/register');
    fillIn();

    return sent;
  }

  async function timedOut() {
    await screen.findByRole('heading', { level: 1, name: 'Create your account' });
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe(TIMED_OUT));
    expect(sessionStorage.getItem('soirely.registration')).toBeNull();
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe('folake@ire.events');
    expect((screen.getByLabelText('Password') as HTMLInputElement).value).toBe('');
    expect(document.activeElement).toBe(screen.getByLabelText('Password'));
  }

  it('goes back to Create your account from Verify email, keeping the name and email', async () => {
    signUp({ 'POST /api/auth/register/verify': () => problem(410, 'registration_expired') });

    fireEvent.change(await screen.findByLabelText('Code from the email'), {
      target: { value: '123456' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Verify email' }));

    await timedOut();
    expect((screen.getByLabelText('Full name') as HTMLInputElement).value).toBe('Folake Adeyemi');
    expect(screen.getByText(TIMED_OUT).className).toBe('auth-notice-title');
    expect(screen.queryByText(/Next, we email you a code/)).toBeNull();
  });

  it('sends a short code nowhere, and says so under the field instead', async () => {
    const sent = signUp({
      'POST /api/auth/register/verify': () => problem(410, 'registration_expired'),
    });

    fireEvent.change(await screen.findByLabelText('Code from the email'), {
      target: { value: '123' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Verify email' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Check your email' }),
    ).toBeDefined();
    expect(sent.some((request) => request.path === '/api/auth/register/verify')).toBe(false);
  });

  it('goes back to Create your account from Send a new code', async () => {
    signUp({ 'POST /api/auth/register/resend': () => problem(410, 'registration_expired') });

    fireEvent.click(await screen.findByRole('button', { name: 'Send a new code' }));

    await timedOut();
    expect((screen.getByLabelText('Full name') as HTMLInputElement).value).toBe('Folake Adeyemi');
  });

  it('opens on Create your account, with the name empty, when the tab no longer has it', async () => {
    sessionStorage.setItem(
      'soirely.registration',
      JSON.stringify({ registration: 'the-handle', email: 'folake@ire.events' }),
    );
    answering({ 'GET /api/auth/register/resend': () => problem(410, 'registration_expired') });

    at('/verify-email');

    await timedOut();
    expect((screen.getByLabelText('Full name') as HTMLInputElement).value).toBe('');
  });

  it('lets the line go once Create account is pressed, even when a field check refuses', async () => {
    signUp({ 'POST /api/auth/register/verify': () => problem(410, 'registration_expired') });

    fireEvent.change(await screen.findByLabelText('Code from the email'), {
      target: { value: '123456' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Verify email' }));
    await timedOut();

    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText('Enter a password.')).toBeDefined();
    expect(screen.queryByText(TIMED_OUT)).toBeNull();
  });
  it('keeps the line gone on Back from the new sign-up, and on a reload after a refused check', async () => {
    answering({
      'POST /api/auth/register': () =>
        json({ registration: 'the-handle', email: 'folake@ire.events' }, 202),
      'GET /api/auth/register/resend': () => json({ cooldownSeconds: 0, codeState: 'live' }),
      'POST /api/auth/register/verify': () => problem(410, 'registration_expired'),
    });
    const router = createMemoryRouter(routes, { initialEntries: ['/register'] });
    const { unmount } = render(<RouterProvider router={router} />);
    fillIn();

    fireEvent.change(await screen.findByLabelText('Code from the email'), {
      target: { value: '123456' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Verify email' }));
    await timedOut();

    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('Enter a password.')).toBeDefined();
    unmount();
    render(<RouterProvider router={router} />);
    await screen.findByRole('heading', { level: 1, name: 'Create your account' });
    expect(screen.queryByRole('status')).toBeNull();
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe('folake@ire.events');

    typePassword('lagos-evening-air');
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    await screen.findByRole('heading', { level: 1, name: 'Check your email' });

    await act(() => router.navigate(-1));
    await screen.findByRole('heading', { level: 1, name: 'Create your account' });
    expect(screen.queryByRole('status')).toBeNull();
  });
});
