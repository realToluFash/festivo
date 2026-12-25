import { formatTimeOfDay } from '@soirely/domain';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { __setConfig, config } from '../../../config.ts';
import { dateLocale } from '../../../i18n/index.ts';
import { browser } from '../../../providerSignIn.ts';
import { holdProof } from '../../../recentProof.ts';
import { __setSessionState, type Session } from '../../../session.ts';
import { membership } from '../../../test-memberships.ts';
import { tokens } from '../../../tokens.ts';
import { routes } from '../../index.tsx';

const HERE = '018f3a4c-0001-7c3d-9e1f-2a3b4c5d6e7f';
const ELSEWHERE = '018f3a4c-0002-7c3d-9e1f-2a3b4c5d6e7f';
const GMAIL = 'folake.adeyemi@gmail.com';

const SESSIONS = {
  sessions: [
    {
      id: HERE,
      thisDevice: true,
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
      ipAddress: '102.89.33.14',
      startedAt: '2026-10-15T08:40:00+00:00',
      renewedAt: '2026-10-15T08:40:00+00:00',
      expiresAt: '2026-11-14T08:40:00+00:00',
    },
    {
      id: ELSEWHERE,
      thisDevice: false,
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
      ipAddress: '197.210.78.3',
      startedAt: '2026-10-05T11:22:00+00:00',
      renewedAt: '2026-10-07T18:30:00+00:00',
      expiresAt: '2026-11-06T11:22:00+00:00',
    },
  ],
};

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
  timezone: null,
  waitingFor: null,
};

const ME = {
  id: 'acc_1',
  name: 'Folake Ire',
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
  providers: [],
  emailAddresses: [{ id: 'a1', address: 'folake@ire.events', verified: true, primary: true }],
  phoneNumbers: [],
};

const ENROLMENT = {
  secret: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP',
  otpauthUri: 'otpauth://totp/Soirely:folake@ire.events?secret=JBSW&issuer=Soirely',
  qrSvg: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
};

const CODES = [
  'a1b2-c3d4',
  'e5f6-g7h8',
  'i9j0-k1l2',
  'm3n4-o5p6',
  'q7r8-s9t0',
  'u1v2-w3x4',
  'y5z6-a7b8',
  'c9d0-e1f2',
  'g3h4-i5j6',
  'k7l8-m9n0',
];

const SIGN_IN = { code: 'the-code', codeVerifier: 'v', redirectUri: 'r', nonce: 'n' };

interface Sent {
  call: string;
  body: unknown;
}

type Answers = Record<string, () => Response | Promise<Response>>;

function answering(answers: Answers, twoFactorOn = false): Sent[] {
  const sent: Sent[] = [];
  const all: Answers = {
    'GET /api/auth/two-factor': () =>
      json({
        on: twoFactorOn,
        recoveryCodesLeft: 10,
        factors: twoFactorOn ? [{ kind: 'app', addedAt: '2026-10-03T10:12:00+00:00' }] : [],
      }),
    'GET /api/auth/sessions': () => json(SESSIONS),
    'GET /api/auth/me': () => json(ME),
    'GET /api/orgs': () => json({ organisations: [MEMBERSHIP] }),
    ...answers,
  };

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const call = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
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

function problem(code: string, status: number, members: Record<string, unknown> = {}): Response {
  return new Response(
    JSON.stringify({ type: `https://soirely.com/errors/${code}`, title: code, status, ...members }),
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );
}

function posts(sent: Sent[]): Sent[] {
  return sent.filter((entry) => !entry.call.startsWith('GET'));
}

/** Past a closing layer's hand-back and its few frames of retries. */
/** jsdom focuses inside an `[inert]` subtree; a browser does not. */
function focusSkipsInert(): void {
  const focus = HTMLElement.prototype.focus;
  vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (
    this: HTMLElement,
    options?: FocusOptions,
  ) {
    if (this.closest('[inert]') == null) focus.call(this, options);
  });
}

async function settled(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve));
  for (let frame = 0; frame < 8; frame += 1) {
    await new Promise((resolve) => window.requestAnimationFrame(resolve));
  }
}

function openSecurity() {
  return render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: ['/app/account/security'] })}
    />,
  );
}

function section(name: string) {
  return within(screen.getByRole('heading', { name }).closest('section') as HTMLElement);
}

function dialog(name: string | RegExp) {
  return within(screen.getByRole('dialog', { name }));
}

function asked(name: string | RegExp) {
  return within(screen.getByRole('alertdialog', { name }));
}

function signedInAs(session: Partial<Session>): void {
  __setSessionState({ status: 'signedIn', session: { ...FOLAKE, ...session } });
}

function holdingProof(): void {
  holdProof({ proof: 'held-proof', expiresAt: new Date(Date.now() + 300_000).toISOString() });
}

function returnedFrom(purpose: unknown, outcome: object = { signIn: SIGN_IN }): void {
  sessionStorage.setItem(
    'soirely.provider.returned',
    JSON.stringify({ provider: 'google', purpose, ...outcome }),
  );
}

const HERE_ALONE = { sessions: [SESSIONS.sessions[0]] };

function droppingReloadsAfter(first: number): () => Response {
  let listed = 0;

  return () => {
    if (listed++ < first) return json(SESSIONS);
    throw new TypeError('Failed to fetch');
  };
}

async function thisDeviceAloneOffline(): Promise<void> {
  await waitFor(() =>
    expect(screen.getByText(/^Offline · as of /, { selector: '.ev-offline-words' })).toBeDefined(),
  );
  expect(screen.getByText('1 way to sign in · 1 device')).toBeDefined();
  expect(section('Signed in on').getByText('Chrome on macOS')).toBeDefined();
  expect(section('Signed in on').queryByText('Chrome on Windows')).toBeNull();
}

const GOOGLE_ONLY: Partial<Session> = {
  hasPassword: false,
  providers: [{ provider: 'google', email: GMAIL }],
};

const BOTH: Partial<Session> = { providers: [{ provider: 'google', email: GMAIL }] };

const tested = config();

beforeEach(() => {
  signedInAs({});
  tokens.save({ accessToken: 'live', refreshExpiresAt: '', sessionId: HERE });
});

afterEach(() => {
  __setConfig(tested);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  sessionStorage.clear();
  tokens.clear();
});

describe('Security at a desk (sc-30411)', () => {
  it('draws the summary card, the ways in, two-factor and the devices', async () => {
    answering({ 'GET /api/auth/two-factor': () => json({ on: false, recoveryCodesLeft: 0 }) });
    openSecurity();

    await screen.findByRole('heading', { level: 1, name: 'Security' });
    expect(await screen.findByText('Two-factor is off')).toBeDefined();
    expect(screen.getByText('1 way to sign in · 2 devices')).toBeDefined();
    expect(
      section('Ways to sign in').getByText('Set up · used with your email to sign in'),
    ).toBeDefined();
    expect(section('Two-factor authentication').getByText('Authenticator app')).toBeDefined();
    expect(section('Signed in on').getByText('This device · in use now')).toBeDefined();
    expect(section('Signed in on').getByText('Chrome on Windows')).toBeDefined();
  });

  it('draws the page in the desk’s look, beside the Settings list', async () => {
    answering({ 'GET /api/auth/two-factor': () => json({ on: false, recoveryCodesLeft: 0 }) });
    openSecurity();

    const card = await screen.findByText('Two-factor is off');
    expect(card.closest('.settings-desk-page .desk')).not.toBeNull();
  });

  it('hides the card and says two-factor did not load, until Try again reads it', async () => {
    let fails = true;
    answering({
      'GET /api/auth/two-factor': () =>
        fails
          ? json({ title: 'Down' }, 500)
          : json({
              on: true,
              recoveryCodesLeft: 8,
              factors: [{ kind: 'app', addedAt: '2026-10-03T10:12:00+00:00' }],
            }),
    });
    openSecurity();

    expect(await screen.findByText('Two-factor did not load')).toBeDefined();
    expect(section('Two-factor authentication').getByRole('alert')).toBeDefined();
    expect(screen.queryByText('Two-factor is off')).toBeNull();
    expect(screen.queryByText('Two-factor is on')).toBeNull();

    fails = false;
    fireEvent.click(
      section('Two-factor authentication').getByRole('button', { name: 'Try again' }),
    );

    expect(await screen.findByText('Two-factor is on')).toBeDefined();
    expect(screen.getByText('Turned on Oct 3')).toBeDefined();
  });

  it('puts focus on Two-factor authentication once Try again shows the card (sc-110203)', async () => {
    let fails = true;
    answering({
      'GET /api/auth/two-factor': () =>
        fails
          ? json({ title: 'Down' }, 500)
          : json({ on: false, recoveryCodesLeft: 0, factors: [] }),
    });
    openSecurity();

    await screen.findByText('Two-factor did not load');
    fails = false;
    fireEvent.click(
      section('Two-factor authentication').getByRole('button', { name: 'Try again' }),
    );

    await screen.findByText('Two-factor is off');
    const heading = screen.getByRole('heading', { name: 'Two-factor authentication' });
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });

  it('puts focus on the two-factor notice when Try again fails again, not as an alert (sc-110203)', async () => {
    let asked = 0;
    answering({
      'GET /api/auth/two-factor': () => {
        asked += 1;
        return json({ title: 'Down' }, 500);
      },
    });
    openSecurity();

    await screen.findByText('Two-factor did not load');
    fireEvent.click(
      section('Two-factor authentication').getByRole('button', { name: 'Try again' }),
    );

    await waitFor(() => expect(asked).toBe(2));
    const notice = (await screen.findByText('Two-factor did not load')).closest('.desk-failed');
    await waitFor(() => expect(document.activeElement).toBe(notice));
    expect(section('Two-factor authentication').queryByRole('alert')).toBeNull();
    expect(
      section('Two-factor authentication').getByRole('group', { name: 'Two-factor did not load' }),
    ).toBe(notice);
  });

  it('says the devices could not be listed', async () => {
    answering({ 'GET /api/auth/sessions': () => json({ title: 'Down' }, 500) });
    openSecurity();

    expect(await screen.findByText('The devices could not be listed')).toBeDefined();
  });
});

describe('changing the password at a desk', () => {
  async function change(current: string, next: string) {
    fireEvent.click(await section('Ways to sign in').findByRole('button', { name: /^Password/ }));
    fireEvent.change(screen.getByLabelText('Current password'), { target: { value: current } });
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: next } });
    fireEvent.click(dialog('Change password').getByRole('button', { name: 'Save' }));
  }

  it('sends both passwords with this session, then says how many were signed out', async () => {
    const sent = answering({ 'PATCH /api/auth/password': () => json({ signedOut: 1 }) });
    openSecurity();

    await change('the old passphrase', 'a brand new passphrase');

    const line = await screen.findByText('Password changed. Your other device is signed out.');
    await settled();
    expect(document.activeElement).toBe(line);
    expect(posts(sent)).toEqual([
      {
        call: 'PATCH /api/auth/password',
        body: {
          currentPassword: 'the old passphrase',
          newPassword: 'a brand new passphrase',
          sessionId: HERE,
        },
      },
    ]);
    await waitFor(() =>
      expect(sent.filter((entry) => entry.call === 'GET /api/auth/sessions')).toHaveLength(2),
    );
  });

  it('lists this device alone when the reload after the change gets no answer (sc-147757)', async () => {
    answering({
      'PATCH /api/auth/password': () => json({ signedOut: 1 }),
      'GET /api/auth/sessions': droppingReloadsAfter(1),
    });
    openSecurity();

    await change('the old passphrase', 'a brand new passphrase');

    expect(
      await screen.findByText('Password changed. Your other device is signed out.'),
    ).toBeDefined();
    await thisDeviceAloneOffline();
  });

  it('reads the failed devices reload as a polite status after the success, never an alert (sc-24201)', async () => {
    let listed = 0;
    answering({
      'PATCH /api/auth/password': () => json({ signedOut: 1 }),
      'GET /api/auth/sessions': () =>
        listed++ === 0 ? json(SESSIONS) : json({ title: 'Down' }, 500),
    });
    openSecurity();

    await change('the old passphrase', 'a brand new passphrase');

    const notice = await screen.findByText('The devices could not be listed');
    expect(notice.closest('[role="status"]')).not.toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('Password changed. Your other device is signed out.')).toBeDefined();
  });

  it('offers no reset while the site is in preview, before or after a wrong password (sc-202137)', async () => {
    __setConfig({ ...tested, paddleReviewPreview: true });
    answering({ 'PATCH /api/auth/password': () => problem('invalid_credentials', 401) });
    openSecurity();

    await change('not it', 'a brand new passphrase');
    expect(await screen.findByText('That is not your current password. Try again.')).toBeDefined();
    expect(document.activeElement).toBe(screen.getByLabelText('Current password'));
    expect(screen.queryByRole('button', { name: 'Forgot it?' })).toBeNull();
  });

  it('says a wrong current password is wrong, and the same password is already the password', async () => {
    let refusal = problem('invalid_credentials', 401);
    answering({ 'PATCH /api/auth/password': () => refusal });
    openSecurity();

    await change('not it', 'a brand new passphrase');
    expect(
      await screen.findByText(
        'That is not your current password. Try again, or reset it by email.',
      ),
    ).toBeDefined();

    refusal = problem('validation_failed', 422, {
      violations: [
        { propertyPath: 'newPassword', code: 'password_unchanged', message: 'Unchanged.' },
      ],
    });
    fireEvent.click(dialog('Change password').getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByText('That is already your password. Choose a different one.'),
    ).toBeDefined();
  });
});

describe('setting a password by emailed code at a desk', () => {
  beforeEach(() => signedInAs(GOOGLE_ONLY));

  it('sends a code, takes it, then the password, and says it was added', async () => {
    const sent = answering({
      'POST /api/auth/password/set/start': () => json({ cooldownSeconds: 60 }),
      'POST /api/auth/password/set/code': () => json({ stepUp: 'the-step-up' }),
      'POST /api/auth/password/set': () => new Response(null, { status: 204 }),
      'GET /api/auth/me': () => json({ ...ME, providers: [{ provider: 'google', email: GMAIL }] }),
    });
    openSecurity();

    fireEvent.click(await section('Ways to sign in').findByRole('button', { name: /^Password/ }));
    fireEvent.change(await screen.findByLabelText('Code from the email'), {
      target: { value: '123456' },
    });
    fireEvent.click(dialog('Check your email').getByRole('button', { name: 'Continue' }));
    fireEvent.change(await screen.findByLabelText('Password'), {
      target: { value: 'a brand new passphrase' },
    });
    fireEvent.click(dialog('Choose a password').getByRole('button', { name: 'Save' }));

    expect(
      await screen.findByText('Password added. You can sign in with it or with Google.'),
    ).toBeDefined();
    expect(posts(sent)).toEqual([
      { call: 'POST /api/auth/password/set/start', body: null },
      { call: 'POST /api/auth/password/set/code', body: { code: '123456' } },
      {
        call: 'POST /api/auth/password/set',
        body: { newPassword: 'a brand new passphrase', stepUp: 'the-step-up' },
      },
    ]);
  });

  it('says a wrong code is wrong, and asks for no password', async () => {
    answering({
      'POST /api/auth/password/set/start': () => json({ cooldownSeconds: 60 }),
      'POST /api/auth/password/set/code': () => problem('verification_code_invalid', 422),
    });
    openSecurity();

    fireEvent.click(await section('Ways to sign in').findByRole('button', { name: /^Password/ }));
    fireEvent.change(await screen.findByLabelText('Code from the email'), {
      target: { value: '123456' },
    });
    fireEvent.click(dialog('Check your email').getByRole('button', { name: 'Continue' }));

    expect(
      await screen.findByText(
        'That code did not match. Check the newest email from Soirely and try again.',
      ),
    ).toBeDefined();
    expect(screen.queryByRole('dialog', { name: 'Choose a password' })).toBeNull();
  });
});

describe('two-factor at a desk', () => {
  it('sets it up, shows the recovery codes once, and says it is on', async () => {
    let on = false;
    const sent = answering({
      'GET /api/auth/two-factor': () =>
        json({
          on,
          recoveryCodesLeft: 10,
          factors: on ? [{ kind: 'app', addedAt: '2026-10-03T10:12:00+00:00' }] : [],
        }),
      'POST /api/auth/two-factor/enrol': () => json(ENROLMENT),
      'POST /api/auth/two-factor/activate': () => {
        on = true;

        return json({ recoveryCodes: CODES });
      },
    });
    openSecurity();

    fireEvent.click(await screen.findByRole('button', { name: 'Turn on two-factor' }));
    fireEvent.change(await screen.findByLabelText('Enter the 6-digit code the app shows'), {
      target: { value: '123456' },
    });
    fireEvent.click(dialog('Turn on two-factor').getByRole('button', { name: 'Turn on' }));

    const codes = await screen.findByRole('list', { name: 'Recovery codes' });
    expect(within(codes).getAllByRole('listitem')).toHaveLength(10);
    fireEvent.click(screen.getByLabelText('I have saved these codes somewhere safe'));
    fireEvent.click(dialog('Save your recovery codes').getByRole('button', { name: 'Finish' }));

    expect(
      await screen.findByText('Two-factor is on. Every sign-in now asks for a code from your app.'),
    ).toBeDefined();
    expect(posts(sent)).toEqual([
      { call: 'POST /api/auth/two-factor/enrol', body: null },
      { call: 'POST /api/auth/two-factor/activate', body: { code: '123456' } },
    ]);
    expect(await screen.findByText('Turned on Oct 3')).toBeDefined();
  });

  it('keeps focus inside Turn on two-factor as Try again loads the key, or fails again (sc-110203)', async () => {
    let enrols = 0;
    answering({
      'POST /api/auth/two-factor/enrol': () =>
        ++enrols === 3 ? json(ENROLMENT) : json({ title: 'Down' }, 500),
    });
    openSecurity();

    fireEvent.click(await screen.findByRole('button', { name: 'Turn on two-factor' }));
    const turnOn = () => dialog('Turn on two-factor');
    await waitFor(() => expect(turnOn().getByText('Two-factor did not load')).toBeDefined());
    const box = screen.getByRole('dialog', { name: 'Turn on two-factor' });
    expect(document.activeElement).toBe(box);
    const retry = turnOn().getByRole('button', { name: 'Try again' });
    retry.focus();
    fireEvent.click(retry);
    expect(document.activeElement).toBe(box);

    await waitFor(() => expect(enrols).toBe(2));
    const notice = (await turnOn().findByText('Two-factor did not load')).closest('.desk-failed');
    await waitFor(() => expect(document.activeElement).toBe(notice));
    expect(turnOn().queryByRole('alert')).toBeNull();

    fireEvent.click(turnOn().getByRole('button', { name: 'Try again' }));
    const field = await turnOn().findByLabelText('Enter the 6-digit code the app shows');
    await waitFor(() => expect(document.activeElement).toBe(field));
  });

  it('holds focus on Turn on two-factor itself while its key loads, then in the code field (sc-110203)', async () => {
    const key: { send?: () => void } = {};
    answering({
      'POST /api/auth/two-factor/enrol': () =>
        new Promise<Response>((resolve) => {
          key.send = () => resolve(json(ENROLMENT));
        }),
    });
    openSecurity();

    fireEvent.click(await screen.findByRole('button', { name: 'Turn on two-factor' }));
    const box = await screen.findByRole('dialog', { name: 'Turn on two-factor' });
    await waitFor(() => expect(key.send).toBeDefined());
    expect(document.activeElement).toBe(box);

    key.send?.();
    const field = await within(box).findByLabelText('Enter the 6-digit code the app shows');
    await waitFor(() => expect(document.activeElement).toBe(field));
  });

  it('opens on two-factor’s set-up when a held step sent the person here', async () => {
    answering({ 'POST /api/auth/two-factor/enrol': () => json(ENROLMENT) });
    render(
      <RouterProvider
        router={createMemoryRouter(routes, {
          initialEntries: [{ pathname: '/app/account/security', state: { opens: 'turnOn' } }],
        })}
      />,
    );

    expect(await screen.findByRole('dialog', { name: 'Turn on two-factor' })).toBeDefined();
  });

  it('opens on the choice when a held step sent the person here and passkeys are offered (sc-86885)', async () => {
    vi.stubGlobal('PublicKeyCredential', class {});
    answering({
      'GET /api/auth/two-factor': () =>
        json({
          on: false,
          recoveryCodesLeft: 0,
          passkeysOffered: true,
          mostPasskeys: 10,
          factors: [],
        }),
    });
    render(
      <RouterProvider
        router={createMemoryRouter(routes, {
          initialEntries: [{ pathname: '/app/account/security', state: { opens: 'turnOn' } }],
        })}
      />,
    );

    const choice = await screen.findByRole('dialog', { name: 'Turn on two-factor' });
    expect(within(choice).getByRole('button', { name: /Use a passkey/ })).toBeDefined();
    expect(within(choice).queryByLabelText('Enter the 6-digit code the app shows')).toBeNull();
  });

  it('opens at rest when a held step sent the person here with two-factor already on', async () => {
    answering({}, true);
    render(
      <RouterProvider
        router={createMemoryRouter(routes, {
          initialEntries: [{ pathname: '/app/account/security', state: { opens: 'turnOn' } }],
        })}
      />,
    );

    expect(await screen.findByText('Turned on Oct 3')).toBeDefined();
    expect(screen.queryByRole('dialog', { name: 'Turn on two-factor' })).toBeNull();
  });

  it('says a setup code that does not match, and stays off', async () => {
    answering({
      'POST /api/auth/two-factor/enrol': () => json(ENROLMENT),
      'POST /api/auth/two-factor/activate': () => problem('two_factor_code_invalid', 422),
    });
    openSecurity();

    fireEvent.click(await screen.findByRole('button', { name: 'Turn on two-factor' }));
    fireEvent.change(await screen.findByLabelText('Enter the 6-digit code the app shows'), {
      target: { value: '123456' },
    });
    fireEvent.click(dialog('Turn on two-factor').getByRole('button', { name: 'Turn on' }));

    expect(await screen.findByText(/That code does not match/)).toBeDefined();
    expect(screen.queryByRole('dialog', { name: 'Save your recovery codes' })).toBeNull();
  });

  async function turnOff(code: string) {
    fireEvent.click(
      await section('Two-factor authentication').findByRole('button', {
        name: /Authenticator app/,
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Turn off two-factor…' }));
    fireEvent.click(asked('Turn off two-factor?').getByRole('button', { name: 'Turn it off' }));
    fireEvent.change(await screen.findByLabelText('Code'), { target: { value: code } });
    fireEvent.click(dialog('Confirm it’s you').getByRole('button', { name: 'Continue' }));
  }

  it('turns it off with a code, and says so', async () => {
    const sent = answering(
      { 'POST /api/auth/two-factor/disable': () => new Response(null, { status: 204 }) },
      true,
    );
    openSecurity();

    await turnOff('123456');

    expect(
      await screen.findByText('Two-factor is off. We emailed folake@ire.events to say so.'),
    ).toBeDefined();
    expect(posts(sent)).toEqual([
      { call: 'POST /api/auth/two-factor/disable', body: { code: '123456' } },
    ]);
  });

  it('lists a passkey beside the app, and removes it with a code (sc-86885)', async () => {
    const sent = answering(
      {
        'GET /api/auth/two-factor': () =>
          json({
            on: true,
            recoveryCodesLeft: 10,
            passkeysOffered: true,
            mostPasskeys: 10,
            factors: [
              {
                kind: 'passkey',
                id: 'pk-1',
                provider: 'Apple Passwords',
                synced: true,
                addedAt: '2026-11-20T10:00:00+00:00',
              },
              { kind: 'app', addedAt: '2026-10-03T10:12:00+00:00' },
            ],
          }),
        'POST /api/auth/two-factor/remove': () => new Response(null, { status: 204 }),
      },
      true,
    );
    openSecurity();

    fireEvent.click(
      await section('Two-factor authentication').findByRole('button', { name: /Apple Passwords/ }),
    );
    expect(screen.getByText('Added Nov 20')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Turn off two-factor…' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: /Remove…/ }));
    fireEvent.click(
      asked('Remove the Apple Passwords passkey?').getByRole('button', {
        name: 'Remove the passkey',
      }),
    );
    fireEvent.change(await screen.findByLabelText('Code'), { target: { value: '123456' } });
    expect(
      dialog('Confirm it’s you').getByText(
        'To remove it, confirm it’s you. We will email folake@ire.events to say it was removed.',
      ),
    ).toBeDefined();
    fireEvent.click(dialog('Confirm it’s you').getByRole('button', { name: 'Continue' }));

    expect(
      await screen.findByText(
        'Passkey removed. It stays in Apple Passwords until you delete it there. We emailed folake@ire.events to say so.',
      ),
    ).toBeDefined();
    expect(posts(sent)).toEqual([
      { call: 'POST /api/auth/two-factor/remove', body: { factor: 'pk-1', code: '123456' } },
    ]);
  });

  const PASSKEY_ONLY = {
    'GET /api/auth/two-factor': () =>
      json({
        on: true,
        recoveryCodesLeft: 10,
        passkeysOffered: true,
        mostPasskeys: 10,
        factors: [
          {
            kind: 'passkey',
            id: 'pk-1',
            provider: 'Apple Passwords',
            synced: true,
            addedAt: '2026-11-20T10:00:00+00:00',
          },
        ],
      }),
  };

  it('says why it asks before turning off a passkey-only two-factor (sc-86885)', async () => {
    answering(PASSKEY_ONLY, true);
    openSecurity();

    fireEvent.click(
      await section('Two-factor authentication').findByRole('button', { name: /Apple Passwords/ }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Turn off two-factor…' }));
    fireEvent.click(asked('Turn off two-factor?').getByRole('button', { name: 'Turn it off' }));

    expect(
      await dialog('Confirm it’s you').findByText(
        'To turn off two-factor, confirm it’s you. We will email folake@ire.events to say it was turned off.',
      ),
    ).toBeDefined();
  });

  it('says why it asks before making new codes for a passkey-only member (sc-86885)', async () => {
    answering(PASSKEY_ONLY, true);
    openSecurity();

    fireEvent.click(
      await section('Two-factor authentication').findByRole('button', { name: /Recovery codes/ }),
    );
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Recovery codes' })).getByRole('button', {
        name: 'Make new codes',
      }),
    );
    fireEvent.click(
      asked('Make new recovery codes?').getByRole('button', { name: 'Make new codes' }),
    );

    expect(
      await dialog('Confirm it’s you').findByText('To make new recovery codes, confirm it’s you.'),
    ).toBeDefined();
  });

  it('opens a new sheet at once on Use a passkey instead, before making new codes (sc-89577)', async () => {
    let sheets = 0;
    vi.stubGlobal('PublicKeyCredential', class {});
    Object.defineProperty(navigator, 'credentials', {
      value: {
        get: async () => {
          sheets += 1;
          if (sheets === 1) throw new DOMException('closed', 'NotAllowedError');
          return new Promise(() => {});
        },
      },
      configurable: true,
    });
    const sent = answering(
      {
        ...PASSKEY_ONLY,
        'POST /api/auth/two-factor/passkeys/options': () => json({ challenge: 'AAEC' }),
      },
      true,
    );
    openSecurity();

    fireEvent.click(
      await section('Two-factor authentication').findByRole('button', { name: /Recovery codes/ }),
    );
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Recovery codes' })).getByRole('button', {
        name: 'Make new codes',
      }),
    );
    fireEvent.click(
      asked('Make new recovery codes?').getByRole('button', { name: 'Make new codes' }),
    );

    fireEvent.click(
      await dialog(/Confirm it.s you/).findByRole('button', { name: 'Use a code instead' }),
    );
    fireEvent.click(dialog(/Confirm it.s you/).getByRole('button', { name: 'Continue' }));
    expect(
      await dialog(/Confirm it.s you/).findByText('Enter one of your recovery codes.'),
    ).toBeDefined();

    fireEvent.click(
      dialog(/Confirm it.s you/).getByRole('button', { name: 'Use a passkey instead' }),
    );

    expect(await dialog(/Confirm it.s you/).findByText('Waiting for your passkey…')).toBeDefined();
    expect(dialog(/Confirm it.s you/).queryByText('Enter one of your recovery codes.')).toBeNull();
    expect(sheets).toBe(2);
    expect(
      sent.filter((one) => one.call === 'POST /api/auth/two-factor/passkeys/options'),
    ).toHaveLength(2);
  });

  it('asks a passkey member for a recovery code where this environment offers no passkeys (sc-89577)', async () => {
    let sheets = 0;
    vi.stubGlobal('PublicKeyCredential', class {});
    Object.defineProperty(navigator, 'credentials', {
      value: {
        get: async () => {
          sheets += 1;
          return new Promise(() => {});
        },
      },
      configurable: true,
    });
    const sent = answering(
      {
        'GET /api/auth/two-factor': () =>
          json({
            on: true,
            recoveryCodesLeft: 10,
            passkeysOffered: false,
            mostPasskeys: 10,
            factors: [
              {
                kind: 'passkey',
                id: 'pk-1',
                provider: 'Apple Passwords',
                synced: true,
                addedAt: '2026-11-20T10:00:00+00:00',
              },
            ],
          }),
      },
      true,
    );
    openSecurity();

    fireEvent.click(
      await section('Two-factor authentication').findByRole('button', { name: /Recovery codes/ }),
    );
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Recovery codes' })).getByRole('button', {
        name: 'Make new codes',
      }),
    );
    fireEvent.click(
      asked('Make new recovery codes?').getByRole('button', { name: 'Make new codes' }),
    );

    expect(
      await dialog(/Confirm it.s you/).findByText(/^Enter one of your recovery codes\. Each/),
    ).toBeDefined();
    expect(dialog(/Confirm it.s you/).queryByText('Waiting for your passkey…')).toBeNull();
    expect(
      dialog(/Confirm it.s you/).queryByRole('button', { name: 'Use a passkey instead' }),
    ).toBeNull();
    expect(sheets).toBe(0);
    expect(sent.filter((one) => one.call.includes('passkeys/options'))).toHaveLength(0);
  });

  it('says a wrong code is wrong, and keeps it on', async () => {
    answering(
      { 'POST /api/auth/two-factor/disable': () => problem('two_factor_code_invalid', 422) },
      true,
    );
    openSecurity();

    await turnOff('000000');

    expect(
      await screen.findByText(
        'That code did not work. Enter the code your app shows now, or an unused recovery code.',
      ),
    ).toBeDefined();
  });

  it('lands a rule that keeps it on under the Authenticator row', async () => {
    answering(
      {
        'POST /api/auth/two-factor/disable': () =>
          problem('two_factor_kept_by_rule', 409, { organisation: 'Ire Events' }),
      },
      true,
    );
    openSecurity();

    await turnOff('123456');

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Confirm it’s you' })).toBeNull(),
    );
    expect(
      within(screen.getByRole('group', { name: 'Authenticator app' })).getByText(
        'Ire Events requires two-factor, so you cannot turn it off.',
      ),
    ).toBeDefined();
  });

  it('makes new recovery codes with a code, shows them, and says the old ones are gone', async () => {
    const sent = answering(
      { 'POST /api/auth/two-factor/recovery-codes': () => json({ recoveryCodes: CODES }) },
      true,
    );
    openSecurity();

    fireEvent.click(
      await section('Two-factor authentication').findByRole('button', { name: /Recovery codes/ }),
    );
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Recovery codes' })).getByRole('button', {
        name: 'Make new codes',
      }),
    );
    fireEvent.click(
      asked('Make new recovery codes?').getByRole('button', { name: 'Make new codes' }),
    );
    fireEvent.change(await screen.findByLabelText('Code'), { target: { value: '123456' } });
    fireEvent.click(dialog('Confirm it’s you').getByRole('button', { name: 'Continue' }));

    expect(await screen.findByRole('list', { name: 'Recovery codes' })).toBeDefined();
    fireEvent.click(screen.getByLabelText('I have saved these codes somewhere safe'));
    fireEvent.click(dialog('Save your recovery codes').getByRole('button', { name: 'Finish' }));

    expect(
      await screen.findByText('New recovery codes made. Your old ones no longer work.'),
    ).toBeDefined();
    expect(posts(sent)).toEqual([
      { call: 'POST /api/auth/two-factor/recovery-codes', body: { code: '123456' } },
    ]);
  });
});

describe("Confirm it's you at a desk, whatever two-factor's state", () => {
  it('opens on Link Google while two-factor has failed to load, and leaves for Google', async () => {
    const sent = answering({
      'GET /api/auth/two-factor': () => json({ title: 'Down' }, 500),
      'POST /api/auth/proof': () =>
        json({ proof: 'the-proof', expiresAt: new Date(Date.now() + 300_000).toISOString() }),
    });
    const leave = vi.spyOn(browser, 'leaveFor').mockImplementation(() => {});
    openSecurity();

    expect(await screen.findByText('Two-factor did not load')).toBeDefined();
    fireEvent.click(section('Ways to sign in').getByRole('button', { name: /Google/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Link Google' }));
    fireEvent.change(dialog('Confirm it’s you').getByLabelText('Your password'), {
      target: { value: 'a decent passphrase' },
    });
    fireEvent.click(dialog('Confirm it’s you').getByRole('button', { name: 'Continue' }));

    await waitFor(() => expect(leave).toHaveBeenCalledOnce());
    expect(posts(sent)).toEqual([
      { call: 'POST /api/auth/proof', body: { password: 'a decent passphrase' } },
    ]);
  });

  it('says a wrong password with no reset while the site is in preview (sc-202137)', async () => {
    __setConfig({ ...tested, paddleReviewPreview: true });
    answering({ 'POST /api/auth/proof': () => problem('invalid_credentials', 401) });
    openSecurity();

    fireEvent.click(await section('Ways to sign in').findByRole('button', { name: /Google/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Link Google' }));
    fireEvent.change(dialog('Confirm it’s you').getByLabelText('Your password'), {
      target: { value: 'not it' },
    });
    fireEvent.click(dialog('Confirm it’s you').getByRole('button', { name: 'Continue' }));

    expect(await screen.findByText('The password is incorrect. Try again.')).toBeDefined();
  });

  it('opens on Unlink while two-factor is still loading', async () => {
    signedInAs(BOTH);
    answering({ 'GET /api/auth/two-factor': () => new Promise<Response>(() => {}) });
    openSecurity();

    fireEvent.click(await section('Ways to sign in').findByRole('button', { name: /Google/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Unlink…' }));
    fireEvent.click(asked('Unlink Google?').getByRole('button', { name: 'Unlink Google' }));

    expect(await screen.findByRole('dialog', { name: 'Confirm it’s you' })).toBeDefined();
  });

  it('asks for the code as well when the server says two-factor is on', async () => {
    const sent = answering({
      'GET /api/auth/two-factor': () => json({ title: 'Down' }, 500),
      'POST /api/auth/proof': () => problem('two_factor_required', 403),
    });
    vi.spyOn(browser, 'leaveFor').mockImplementation(() => {});
    openSecurity();

    expect(await screen.findByText('Two-factor did not load')).toBeDefined();
    fireEvent.click(section('Ways to sign in').getByRole('button', { name: /Google/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Link Google' }));
    fireEvent.change(dialog('Confirm it’s you').getByLabelText('Your password'), {
      target: { value: 'a decent passphrase' },
    });
    fireEvent.click(dialog('Confirm it’s you').getByRole('button', { name: 'Continue' }));

    expect(await dialog('Confirm it’s you').findByLabelText('Code')).toBeDefined();
    expect(posts(sent)).toHaveLength(1);
  });

  it('says this browser can’t use passkeys, and asks a passkey-only member for a recovery code (sc-86885)', async () => {
    answering({
      'GET /api/auth/two-factor': () =>
        json({
          on: true,
          recoveryCodesLeft: 10,
          passkeysOffered: true,
          mostPasskeys: 10,
          factors: [
            {
              kind: 'passkey',
              id: 'pk-1',
              provider: 'Apple Passwords',
              synced: true,
              addedAt: '2026-11-20T10:00:00+00:00',
            },
          ],
        }),
      'POST /api/auth/proof': () => problem('two_factor_required', 403),
    });
    vi.spyOn(browser, 'leaveFor').mockImplementation(() => {});
    openSecurity();

    fireEvent.click(await section('Ways to sign in').findByRole('button', { name: /Google/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Link Google' }));
    fireEvent.change(dialog('Confirm it’s you').getByLabelText('Your password'), {
      target: { value: 'a decent passphrase' },
    });
    fireEvent.click(dialog('Confirm it’s you').getByRole('button', { name: 'Continue' }));

    expect(await dialog('Confirm it’s you').findByLabelText('Recovery code')).toBeDefined();
    expect(dialog('Confirm it’s you').getByText('This browser can’t use passkeys.')).toBeDefined();
    expect(
      dialog('Confirm it’s you').getByText(
        'One of the codes you saved when you turned on two-factor.',
      ),
    ).toBeDefined();
  });

  it('proves a passkey member in two steps: the password, then the passkey or a code (sc-86885)', async () => {
    vi.stubGlobal('PublicKeyCredential', class {});
    Object.defineProperty(navigator, 'credentials', {
      value: { get: () => new Promise(() => {}) },
      configurable: true,
    });
    answering({
      'GET /api/auth/two-factor': () =>
        json({
          on: true,
          recoveryCodesLeft: 10,
          passkeysOffered: true,
          mostPasskeys: 10,
          factors: [
            {
              kind: 'passkey',
              id: 'pk-1',
              provider: null,
              synced: true,
              addedAt: '2026-11-20T10:00:00+00:00',
            },
          ],
        }),
      'POST /api/auth/proof': () => problem('two_factor_required', 403),
      'POST /api/auth/two-factor/passkeys/options': () => json({ challenge: 'AAEC' }),
    });
    vi.spyOn(browser, 'leaveFor').mockImplementation(() => {});
    openSecurity();

    fireEvent.click(await section('Ways to sign in').findByRole('button', { name: /Google/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Link Google' }));
    fireEvent.change(dialog('Confirm it’s you').getByLabelText('Your password'), {
      target: { value: 'a decent passphrase' },
    });
    fireEvent.click(dialog('Confirm it’s you').getByRole('button', { name: 'Continue' }));

    expect(await dialog('Confirm it’s you').findByText('Waiting for your passkey…')).toBeDefined();
    expect(dialog('Confirm it’s you').queryByLabelText('Your password')).toBeNull();

    fireEvent.click(dialog('Confirm it’s you').getByRole('button', { name: 'Use a code instead' }));

    expect(dialog('Confirm it’s you').getByLabelText('Recovery code')).toBeDefined();
    expect(
      dialog('Confirm it’s you').getByText('Enter one of your recovery codes. Each works once.'),
    ).toBeDefined();
    expect(dialog('Confirm it’s you').queryByLabelText('Your password')).toBeNull();
    expect(
      dialog('Confirm it’s you').getByRole('button', { name: 'Use a passkey instead' }),
    ).toBeDefined();
  });

  it('still takes a code when the passkey request fails (sc-86885)', async () => {
    vi.stubGlobal('PublicKeyCredential', class {});
    const sent = answering({
      'GET /api/auth/two-factor': () =>
        json({
          on: true,
          recoveryCodesLeft: 10,
          passkeysOffered: true,
          mostPasskeys: 10,
          factors: [
            {
              kind: 'passkey',
              id: 'pk-1',
              provider: null,
              synced: true,
              addedAt: '2026-11-20T10:00:00+00:00',
            },
          ],
        }),
      'POST /api/auth/proof': () => problem('two_factor_required', 403),
      'POST /api/auth/two-factor/passkeys/options': () => json({ title: 'Down' }, 500),
    });
    vi.spyOn(browser, 'leaveFor').mockImplementation(() => {});
    openSecurity();

    fireEvent.click(await section('Ways to sign in').findByRole('button', { name: /Google/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Link Google' }));
    fireEvent.change(dialog('Confirm it’s you').getByLabelText('Your password'), {
      target: { value: 'a decent passphrase' },
    });
    fireEvent.click(dialog('Confirm it’s you').getByRole('button', { name: 'Continue' }));

    await waitFor(() =>
      expect(dialog('Confirm it’s you').queryByText('Waiting for your passkey…')).toBeNull(),
    );
    fireEvent.click(dialog('Confirm it’s you').getByRole('button', { name: 'Use a code instead' }));
    fireEvent.change(dialog('Confirm it’s you').getByLabelText('Recovery code'), {
      target: { value: 'abcd-efgh' },
    });
    fireEvent.click(dialog('Confirm it’s you').getByRole('button', { name: 'Continue' }));

    await waitFor(() =>
      expect(sent.filter((s) => s.call === 'POST /api/auth/proof')).toHaveLength(2),
    );
  });

  it('back from Google to sign out everywhere else, proves with it although two-factor failed', async () => {
    signedInAs(GOOGLE_ONLY);
    returnedFrom({ kind: 'signOutOthers' });
    const sent = answering({
      'GET /api/auth/two-factor': () => json({ title: 'Down' }, 500),
      'POST /api/auth/proof': () =>
        json({ proof: 'the-proof', expiresAt: new Date(Date.now() + 300_000).toISOString() }),
      'POST /api/auth/sessions/others': () => json({ signedOut: 1, thisDevice: false }),
    });
    openSecurity();

    fireEvent.click(
      (await screen.findByRole('dialog', { name: 'Confirm it’s you' })).querySelector(
        '.desk-nav-verb',
      ) as HTMLElement,
    );
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Confirm it’s you' })).toBeNull(),
    );
    expect(posts(sent)).toEqual([
      { call: 'POST /api/auth/proof', body: { provider: 'google', providerSignIn: SIGN_IN } },
      { call: 'POST /api/auth/sessions/others', body: { proof: 'the-proof', sessionId: HERE } },
    ]);
    expect(sessionStorage.getItem('soirely.provider.returned')).toBeNull();
  });

  it('back from Google to sign out everywhere else, lists this device alone when the reload gets no answer (sc-147757)', async () => {
    signedInAs(GOOGLE_ONLY);
    returnedFrom({ kind: 'signOutOthers' });
    answering({
      'GET /api/auth/sessions': droppingReloadsAfter(2),
      'POST /api/auth/proof': () =>
        json({ proof: 'the-proof', expiresAt: new Date(Date.now() + 300_000).toISOString() }),
      'POST /api/auth/sessions/others': () => json({ signedOut: 1, thisDevice: false }),
    });
    openSecurity();

    fireEvent.click(
      (await screen.findByRole('dialog', { name: 'Confirm it’s you' })).querySelector(
        '.desk-nav-verb',
      ) as HTMLElement,
    );

    expect(await screen.findByText('Your other device is signed out.')).toBeDefined();
    await waitFor(() =>
      expect(
        screen.getByText(/^Offline · as of /, { selector: '.ev-offline-words' }),
      ).toBeDefined(),
    );
    expect(screen.getByText(/ · 1 device$/)).toBeDefined();
    expect(section('Signed in on').queryByText('Chrome on Windows')).toBeNull();
  });

  it('back from Google to sign out everywhere else, a failed devices reload is a polite status, never an alert (sc-24201)', async () => {
    signedInAs(GOOGLE_ONLY);
    returnedFrom({ kind: 'signOutOthers' });
    let listed = 0;
    answering({
      'GET /api/auth/sessions': () =>
        listed++ < 2 ? json(SESSIONS) : json({ title: 'Down' }, 500),
      'POST /api/auth/proof': () =>
        json({ proof: 'the-proof', expiresAt: new Date(Date.now() + 300_000).toISOString() }),
      'POST /api/auth/sessions/others': () => json({ signedOut: 1, thisDevice: false }),
    });
    openSecurity();

    fireEvent.click(
      (await screen.findByRole('dialog', { name: 'Confirm it’s you' })).querySelector(
        '.desk-nav-verb',
      ) as HTMLElement,
    );

    const notice = await screen.findByText('The devices could not be listed');
    expect(notice.closest('[role="status"]')).not.toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('linking and unlinking at a desk', () => {
  it('back from Google, links with the held proof and says so', async () => {
    holdingProof();
    returnedFrom({ kind: 'link' });
    const sent = answering({
      'POST /api/auth/providers/google': () => json({ provider: 'google', email: GMAIL }, 201),
      'GET /api/auth/me': () => json({ ...ME, providers: [{ provider: 'google', email: GMAIL }] }),
    });
    openSecurity();

    expect(
      await screen.findByText('Google is linked. We emailed your verified addresses to say so.'),
    ).toBeDefined();
    expect(posts(sent)).toEqual([
      {
        call: 'POST /api/auth/providers/google',
        body: { proof: 'held-proof', providerSignIn: SIGN_IN },
      },
    ]);
  });

  it("says it is linked in the card's place while two-factor has failed, then inside the card once Try again loads it (sc-119000)", async () => {
    holdingProof();
    returnedFrom({ kind: 'link' });
    let fails = true;
    answering({
      'GET /api/auth/two-factor': () =>
        fails
          ? json({ title: 'Down' }, 500)
          : json({
              on: true,
              recoveryCodesLeft: 8,
              factors: [{ kind: 'app', addedAt: '2026-10-03T10:12:00+00:00' }],
            }),
      'POST /api/auth/providers/google': () => json({ provider: 'google', email: GMAIL }, 201),
      'GET /api/auth/me': () => json({ ...ME, providers: [{ provider: 'google', email: GMAIL }] }),
    });
    openSecurity();

    const words = 'Google is linked. We emailed your verified addresses to say so.';
    const line = await screen.findByText(words);
    expect(await screen.findByText('Two-factor did not load')).toBeDefined();
    expect(section('Two-factor authentication').queryByRole('alert')).toBeNull();
    expect(screen.queryByText('Two-factor is on')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(line));

    fails = false;
    const retry = section('Two-factor authentication').getByRole('button', { name: 'Try again' });
    retry.focus();
    fireEvent.click(retry);

    expect(await screen.findByText('Two-factor is on')).toBeDefined();
    expect(screen.getAllByText(words)).toHaveLength(1);
    const heading = screen.getByRole('heading', { name: 'Two-factor authentication' });
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });

  it('reads no two-factor failure while the link is still on its way', async () => {
    holdingProof();
    returnedFrom({ kind: 'link' });
    let linked: (answer: Response) => void = () => {};
    answering({
      'GET /api/auth/two-factor': () => json({ title: 'Down' }, 500),
      'POST /api/auth/providers/google': () =>
        new Promise<Response>((resolve) => {
          linked = resolve;
        }),
      'GET /api/auth/me': () => json({ ...ME, providers: [{ provider: 'google', email: GMAIL }] }),
    });
    openSecurity();

    expect(await screen.findByText('Two-factor did not load')).toBeDefined();
    expect(section('Two-factor authentication').queryByRole('alert')).toBeNull();

    linked(json({ provider: 'google', email: GMAIL }, 201));
    expect(
      await screen.findByText('Google is linked. We emailed your verified addresses to say so.'),
    ).toBeDefined();
    expect(section('Two-factor authentication').queryByRole('alert')).toBeNull();
  });

  it("reads the two-factor failure when the proof ran out and Confirm it's you is cancelled", async () => {
    returnedFrom({ kind: 'link' });
    answering({ 'GET /api/auth/two-factor': () => json({ title: 'Down' }, 500) });
    openSecurity();

    await screen.findByRole('dialog', { name: 'Confirm it’s you' });
    fireEvent.click(dialog('Confirm it’s you').getByRole('button', { name: 'Cancel' }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Confirm it’s you' })).toBeNull(),
    );

    expect(await screen.findByText('Two-factor did not load')).toBeDefined();
    expect(section('Two-factor authentication').getByRole('alert')).toBeDefined();
  });

  it('gives the card’s arrival after Try again to its heading, not back to the line the user left (sc-110203)', async () => {
    holdingProof();
    returnedFrom({ kind: 'link' });
    let fails = true;
    answering({
      'GET /api/auth/two-factor': () =>
        fails
          ? json({ title: 'Down' }, 500)
          : json({
              on: true,
              recoveryCodesLeft: 8,
              factors: [{ kind: 'app', addedAt: '2026-10-03T10:12:00+00:00' }],
            }),
      'POST /api/auth/providers/google': () => json({ provider: 'google', email: GMAIL }, 201),
      'GET /api/auth/me': () => json({ ...ME, providers: [{ provider: 'google', email: GMAIL }] }),
    });
    openSecurity();

    const line = await screen.findByText(
      'Google is linked. We emailed your verified addresses to say so.',
    );
    await screen.findByText('Two-factor did not load');
    await waitFor(() => expect(document.activeElement).toBe(line));
    const title = screen.getByRole('heading', { level: 1, name: 'Security' });
    title.focus();

    fails = false;
    fireEvent.click(
      section('Two-factor authentication').getByRole('button', { name: 'Try again' }),
    );

    expect(await screen.findByText('Two-factor is on')).toBeDefined();
    const heading = screen.getByRole('heading', { name: 'Two-factor authentication' });
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });

  it("refuses a Google account that is another Soirely account's, under its row", async () => {
    holdingProof();
    returnedFrom({ kind: 'link' });
    answering({ 'POST /api/auth/providers/google': () => problem('provider_taken', 409) });
    openSecurity();

    expect(
      await screen.findByText(
        /That Google account is already linked to another Soirely account\. Nothing changed\./,
      ),
    ).toBeDefined();
  });

  it('says Google didn’t finish under its row when the trip failed, and nothing when it was cancelled', async () => {
    returnedFrom({ kind: 'link' }, { failed: 'failed' });
    answering({});
    const { unmount } = openSecurity();

    expect(
      await screen.findByText('Google didn’t finish, so nothing changed. Try again.'),
    ).toBeDefined();
    unmount();

    returnedFrom({ kind: 'link' }, { failed: 'cancelled' });
    openSecurity();
    await screen.findByText('Two-factor is off');
    expect(screen.queryByText(/didn’t finish/)).toBeNull();
    expect(sessionStorage.getItem('soirely.provider.returned')).toBeNull();
  });

  async function unlink() {
    fireEvent.click(await section('Ways to sign in').findByRole('button', { name: /Google/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Unlink…' }));
    fireEvent.click(asked('Unlink Google?').getByRole('button', { name: 'Unlink Google' }));
  }

  it('unlinks with the held proof, and says so', async () => {
    signedInAs(BOTH);
    holdingProof();
    const sent = answering({
      'POST /api/auth/providers/google/unlink': () => json({ signedOut: 0, thisDevice: false }),
    });
    openSecurity();

    await unlink();

    expect(
      await screen.findByText('Google is unlinked. Devices signed in with it are signed out.'),
    ).toBeDefined();
    expect(posts(sent)).toEqual([
      { call: 'POST /api/auth/providers/google/unlink', body: { proof: 'held-proof' } },
    ]);
  });

  it('lands on sign-in when unlinking signed this device out', async () => {
    signedInAs(BOTH);
    holdingProof();
    answering({
      'POST /api/auth/providers/google/unlink': () => json({ signedOut: 1, thisDevice: true }),
    });
    openSecurity();

    await unlink();

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeDefined();
  });

  it.each([
    ['last_sign_in_method', {}, 'Set a password or link another account before removing this one.'],
    [
      'provider_kept_by_rule',
      { organisation: 'Ire Events' },
      'A rule set by Ire Events: everyone in it signs in with Google or Apple, so your last one cannot be removed. Link Apple first if you want to unlink Google.',
    ],
  ])('says the server refused it as %s, under the row', async (code, members, words) => {
    signedInAs(BOTH);
    holdingProof();
    answering({ 'POST /api/auth/providers/google/unlink': () => problem(code, 409, members) });
    openSecurity();

    await unlink();

    expect(await screen.findByText(words)).toBeDefined();
  });
});

describe('the devices at a desk', () => {
  it('asks before signing another device out, then signs it out and says so', async () => {
    focusSkipsInert();
    const sent = answering({
      [`DELETE /api/auth/sessions/${ELSEWHERE}`]: () => new Response(null, { status: 204 }),
    });
    openSecurity();

    fireEvent.click(await screen.findByRole('button', { name: /Chrome on Windows/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out…' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Sign it out' }));

    const line = await screen.findByText('Chrome on Windows is signed out.');
    await settled();
    expect(document.activeElement).toBe(line);
    expect(posts(sent).map((entry) => entry.call)).toEqual([
      `DELETE /api/auth/sessions/${ELSEWHERE}`,
    ]);
    await waitFor(() =>
      expect(
        section('Signed in on').queryByRole('button', { name: /Chrome on Windows/ }),
      ).toBeNull(),
    );
  });

  it('keeps the device when the ask is declined', async () => {
    const sent = answering({});
    openSecurity();

    fireEvent.click(await screen.findByRole('button', { name: /Chrome on Windows/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out…' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Keep it signed in' }));

    expect(posts(sent)).toEqual([]);
  });

  async function everywhere() {
    fireEvent.click(await screen.findByRole('button', { name: /Sign out everywhere else…/ }));
    fireEvent.click(
      asked('Sign out everywhere else?').getByRole('button', { name: 'Sign it out' }),
    );
  }

  async function provedAndSignedOut() {
    await everywhere();
    fireEvent.change(dialog('Confirm it’s you').getByLabelText('Your password'), {
      target: { value: 'a decent passphrase' },
    });
    fireEvent.click(dialog('Confirm it’s you').getByRole('button', { name: 'Continue' }));
  }

  it('reads the failed devices reload after Sign out everywhere else as a polite status (sc-24201)', async () => {
    let listed = 0;
    answering({
      'GET /api/auth/sessions': () =>
        listed++ === 0 ? json(SESSIONS) : json({ title: 'Down' }, 500),
      'POST /api/auth/proof': () => json({ proof: 'p-1', expiresAt: '2026-10-17T12:05:00+00:00' }),
      'POST /api/auth/sessions/others': () => json({ signedOut: 1, thisDevice: false }),
    });
    openSecurity();

    await provedAndSignedOut();

    const notice = await screen.findByText('The devices could not be listed');
    expect(notice.closest('[role="status"]')).not.toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('Your other device is signed out.')).toBeDefined();
  });

  it('lists this device alone when the reload after Sign out everywhere else gets no answer (sc-147757)', async () => {
    answering({
      'GET /api/auth/sessions': droppingReloadsAfter(1),
      'POST /api/auth/proof': () => json({ proof: 'p-1', expiresAt: '2026-10-17T12:05:00+00:00' }),
      'POST /api/auth/sessions/others': () => json({ signedOut: 6, thisDevice: false }),
    });
    openSecurity();

    await provedAndSignedOut();

    expect(await screen.findByText('Your 6 other devices are signed out.')).toBeDefined();
    await thisDeviceAloneOffline();
  });

  it('still lists this device alone once Soirely answers again (sc-147757)', async () => {
    let reachable = false;
    let listed = 0;
    answering({
      'GET /api/auth/sessions': () => {
        if (listed++ === 0) return json(SESSIONS);
        if (!reachable) throw new TypeError('Failed to fetch');
        return json(HERE_ALONE);
      },
      'POST /api/auth/proof': () => json({ proof: 'p-1', expiresAt: '2026-10-17T12:05:00+00:00' }),
      'POST /api/auth/sessions/others': () => json({ signedOut: 1, thisDevice: false }),
    });
    openSecurity();

    await provedAndSignedOut();
    await thisDeviceAloneOffline();

    reachable = true;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(document.querySelector('.ev-offline-words')).toBeNull());
    expect(screen.getByText('1 way to sign in · 1 device')).toBeDefined();
    expect(section('Signed in on').queryByText('Chrome on Windows')).toBeNull();
  });

  it('puts focus on the devices notice when Try again fails again (sc-24201)', async () => {
    let listed = 0;
    answering({
      'GET /api/auth/sessions': () =>
        listed++ === 0 ? json(SESSIONS) : json({ title: 'Down' }, 500),
      'POST /api/auth/proof': () => json({ proof: 'p-1', expiresAt: '2026-10-17T12:05:00+00:00' }),
      'POST /api/auth/sessions/others': () => json({ signedOut: 1, thisDevice: false }),
    });
    openSecurity();

    await provedAndSignedOut();
    await screen.findByText('The devices could not be listed');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(listed).toBe(3));
    const notice = (await screen.findByText('The devices could not be listed')).closest(
      '.desk-failed',
    );
    await waitFor(() => expect(document.activeElement).toBe(notice));
  });

  it('puts focus on Signed in on once Try again lists the devices (sc-110203)', async () => {
    let fails = true;
    answering({
      'GET /api/auth/sessions': () => (fails ? json({ title: 'Down' }, 500) : json(SESSIONS)),
    });
    openSecurity();

    await screen.findByText('The devices could not be listed');
    fails = false;
    fireEvent.click(section('Signed in on').getByRole('button', { name: 'Try again' }));

    const heading = screen.getByRole('heading', { name: 'Signed in on' });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(section('Signed in on').getAllByRole('listitem').length).toBeGreaterThan(0);
  });

  it('puts focus on Signed in on when Try again lists the devices after signing out everywhere (sc-110203)', async () => {
    let listed = 0;
    answering({
      'GET /api/auth/sessions': () =>
        listed++ === 1 ? json({ title: 'Down' }, 500) : json(SESSIONS),
      'POST /api/auth/proof': () => json({ proof: 'p-1', expiresAt: '2026-10-17T12:05:00+00:00' }),
      'POST /api/auth/sessions/others': () => json({ signedOut: 1, thisDevice: false }),
    });
    openSecurity();

    await provedAndSignedOut();
    await screen.findByText('The devices could not be listed');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    const heading = screen.getByRole('heading', { name: 'Signed in on' });
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });

  it('holds focus on Signed in on from Try again until the devices show (sc-119000)', async () => {
    const list: { send?: () => void } = {};
    let listed = 0;
    answering({
      'GET /api/auth/sessions': () =>
        listed++ === 0
          ? json({ title: 'Down' }, 500)
          : new Promise<Response>((resolve) => {
              list.send = () => resolve(json(SESSIONS));
            }),
    });
    openSecurity();

    await screen.findByText('The devices could not be listed');
    const heading = screen.getByRole('heading', { name: 'Signed in on' });
    fireEvent.click(section('Signed in on').getByRole('button', { name: 'Try again' }));

    expect(document.activeElement).toBe(heading);
    await waitFor(() => expect(list.send).toBeDefined());
    expect(document.activeElement).toBe(heading);

    list.send?.();
    expect(await section('Signed in on').findAllByRole('listitem')).not.toHaveLength(0);
    await settled();
    expect(document.activeElement).toBe(heading);
  });

  it('holds focus on Two-factor authentication from Try again until the card shows (sc-119000)', async () => {
    const card: { send?: () => void } = {};
    let asked = 0;
    answering({
      'GET /api/auth/two-factor': () =>
        asked++ === 0
          ? json({ title: 'Down' }, 500)
          : new Promise<Response>((resolve) => {
              card.send = () => resolve(json({ on: false, recoveryCodesLeft: 0, factors: [] }));
            }),
    });
    openSecurity();

    await screen.findByText('Two-factor did not load');
    const heading = screen.getByRole('heading', { name: 'Two-factor authentication' });
    fireEvent.click(
      section('Two-factor authentication').getByRole('button', { name: 'Try again' }),
    );

    expect(document.activeElement).toBe(heading);
    await waitFor(() => expect(card.send).toBeDefined());
    expect(document.activeElement).toBe(heading);

    card.send?.();
    await screen.findByText('Two-factor is off');
    await settled();
    expect(document.activeElement).toBe(heading);
  });

  it('leaves focus where the person moved it while the devices load, and says a second failure as a status (sc-119000)', async () => {
    const list: { send?: () => void } = {};
    let listed = 0;
    answering({
      'GET /api/auth/sessions': () =>
        listed++ === 0
          ? json({ title: 'Down' }, 500)
          : new Promise<Response>((resolve) => {
              list.send = () => resolve(json({ title: 'Down' }, 500));
            }),
    });
    openSecurity();

    await screen.findByText('The devices could not be listed');
    fireEvent.click(section('Signed in on').getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(list.send).toBeDefined());
    const elsewhere = screen.getByRole('heading', { name: 'Two-factor authentication' });
    elsewhere.focus();

    list.send?.();
    const notice = (await screen.findByText('The devices could not be listed')).closest(
      '.desk-failed',
    );
    await settled();
    expect(document.activeElement).toBe(elsewhere);
    expect(notice?.getAttribute('role')).toBeNull();
    expect(section('Signed in on').getByRole('status').textContent).toContain(
      'The devices could not be listed',
    );
  });

  it('holds focus on Signed in on from Try again after Sign out everywhere else until this device shows (sc-119000)', async () => {
    const list: { send?: () => void } = {};
    let listed = 0;
    answering({
      'GET /api/auth/sessions': () => {
        listed++;
        if (listed === 1) return json(SESSIONS);
        if (listed === 2) return json({ title: 'Down' }, 500);
        return new Promise<Response>((resolve) => {
          list.send = () => resolve(json({ sessions: [SESSIONS.sessions[0]] }));
        });
      },
      'POST /api/auth/proof': () => json({ proof: 'p-1', expiresAt: '2026-10-17T12:05:00+00:00' }),
      'POST /api/auth/sessions/others': () => json({ signedOut: 1, thisDevice: false }),
    });
    openSecurity();

    await provedAndSignedOut();
    await screen.findByText('The devices could not be listed');
    const heading = screen.getByRole('heading', { name: 'Signed in on' });
    fireEvent.click(section('Signed in on').getByRole('button', { name: 'Try again' }));

    expect(document.activeElement).toBe(heading);
    await waitFor(() => expect(list.send).toBeDefined());
    expect(document.activeElement).toBe(heading);

    list.send?.();
    expect(await section('Signed in on').findByText('This device · in use now')).toBeDefined();
    expect(section('Signed in on').getAllByRole('listitem')).toHaveLength(1);
    await settled();
    expect(document.activeElement).toBe(heading);
  });

  it('leaves focus where the person moved it while two-factor loads, and says a second failure as a status (sc-119000)', async () => {
    const card: { send?: () => void } = {};
    let asked = 0;
    answering({
      'GET /api/auth/two-factor': () =>
        asked++ === 0
          ? json({ title: 'Down' }, 500)
          : new Promise<Response>((resolve) => {
              card.send = () => resolve(json({ title: 'Down' }, 500));
            }),
    });
    openSecurity();

    await screen.findByText('Two-factor did not load');
    fireEvent.click(
      section('Two-factor authentication').getByRole('button', { name: 'Try again' }),
    );
    await waitFor(() => expect(card.send).toBeDefined());
    const elsewhere = screen.getByRole('heading', { name: 'Signed in on' });
    elsewhere.focus();

    card.send?.();
    const notice = (await screen.findByText('Two-factor did not load')).closest('.desk-failed');
    await settled();
    expect(document.activeElement).toBe(elsewhere);
    expect(notice?.getAttribute('role')).toBeNull();
    expect(section('Two-factor authentication').getByRole('status').textContent).toContain(
      'Two-factor did not load',
    );
  });

  it('reads the devices notice that takes focus as its title and its line (sc-110203)', async () => {
    answering({ 'GET /api/auth/sessions': () => json({ title: 'Down' }, 500) });
    openSecurity();

    await screen.findByText('The devices could not be listed');
    fireEvent.click(section('Signed in on').getByRole('button', { name: 'Try again' }));

    const notice = await waitFor(() => {
      const focused = document.activeElement as HTMLElement;
      expect(focused.classList.contains('desk-failed')).toBe(true);
      return focused;
    });
    expect(notice.getAttribute('role')).toBe('group');
    expect(document.getElementById(notice.getAttribute('aria-labelledby') ?? '')?.textContent).toBe(
      'The devices could not be listed',
    );
    expect(
      document.getElementById(notice.getAttribute('aria-describedby') ?? '')?.textContent,
    ).toBe('This is about reaching the API rather than about your account. Nothing has changed.');
  });

  it('proves it is you with the password, keeps this session, and says the others are out', async () => {
    const sent = answering({
      'POST /api/auth/proof': () => json({ proof: 'p-1', expiresAt: '2026-10-17T12:05:00+00:00' }),
      'POST /api/auth/sessions/others': () => json({ signedOut: 1, thisDevice: false }),
    });
    openSecurity();

    await everywhere();
    fireEvent.change(dialog('Confirm it’s you').getByLabelText('Your password'), {
      target: { value: 'a decent passphrase' },
    });
    fireEvent.click(dialog('Confirm it’s you').getByRole('button', { name: 'Continue' }));

    expect(await screen.findByText('Your other device is signed out.')).toBeDefined();
    expect(posts(sent)).toEqual([
      { call: 'POST /api/auth/proof', body: { password: 'a decent passphrase' } },
      { call: 'POST /api/auth/sessions/others', body: { proof: 'p-1', sessionId: HERE } },
    ]);
  });

  it('asks a member with a passkey and the app for a code without the sign-in line (sc-86885)', async () => {
    answering({
      'GET /api/auth/two-factor': () =>
        json({
          on: true,
          recoveryCodesLeft: 10,
          passkeysOffered: true,
          mostPasskeys: 10,
          factors: [
            {
              kind: 'passkey',
              id: 'pk-1',
              provider: 'Apple Passwords',
              synced: true,
              addedAt: '2026-11-20T10:00:00+00:00',
            },
            { kind: 'app', addedAt: '2026-10-03T10:12:00+00:00' },
          ],
        }),
      'POST /api/auth/proof': () => problem('two_factor_required', 403),
    });
    openSecurity();

    await everywhere();
    fireEvent.change(dialog('Confirm it’s you').getByLabelText('Your password'), {
      target: { value: 'a decent passphrase' },
    });
    fireEvent.click(dialog('Confirm it’s you').getByRole('button', { name: 'Continue' }));

    expect(await dialog('Confirm it’s you').findByLabelText('Code')).toBeDefined();
    expect(
      dialog('Confirm it’s you').getByText(
        'From your authenticator app, or one of your recovery codes.',
      ),
    ).toBeDefined();
  });

  it('signs the others out with a held proof, without asking for it again', async () => {
    holdingProof();
    const sent = answering({
      'POST /api/auth/sessions/others': () => json({ signedOut: 1, thisDevice: false }),
    });
    openSecurity();

    await everywhere();

    expect(await screen.findByText('Your other device is signed out.')).toBeDefined();
    expect(screen.queryByRole('dialog', { name: 'Confirm it’s you' })).toBeNull();
    expect(posts(sent)).toEqual([
      { call: 'POST /api/auth/sessions/others', body: { proof: 'held-proof', sessionId: HERE } },
    ]);
  });

  it('reads the first two-factor failure after the others were signed out while it loaded', async () => {
    holdingProof();
    let failed: (answer: Response) => void = () => {};
    answering({
      'GET /api/auth/two-factor': () =>
        new Promise<Response>((resolve) => {
          failed = resolve;
        }),
      'POST /api/auth/sessions/others': () => json({ signedOut: 1, thisDevice: false }),
    });
    openSecurity();

    await everywhere();
    expect(await screen.findByText('Your other device is signed out.')).toBeDefined();

    failed(json({ title: 'Down' }, 500));
    expect(await screen.findByText('Two-factor did not load')).toBeDefined();
    expect(section('Two-factor authentication').getByRole('alert')).toBeDefined();
  });

  it('says nothing was signed out when it fails', async () => {
    holdingProof();
    answering({ 'POST /api/auth/sessions/others': () => json({ title: 'Down' }, 500) });
    openSecurity();

    await everywhere();

    expect(
      await screen.findByText(
        'This is about reaching the API rather than about your account. Try again.',
      ),
    ).toBeDefined();
    expect(section('Signed in on').getByText('Chrome on Windows')).toBeDefined();
  });

  it('keeps this device signed in, and says so, when Sign out here cannot reach Soirely', async () => {
    answering({
      'POST /api/auth/logout': () => {
        throw new TypeError('Failed to fetch');
      },
    });
    openSecurity();

    fireEvent.click(await screen.findByRole('button', { name: /Chrome on macOS/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));

    expect(
      await screen.findByText(
        'Soirely could not be reached, so this device was not signed out. Check your connection, then try again.',
      ),
    ).toBeDefined();
    expect(screen.queryByRole('heading', { name: 'Sign in' })).toBeNull();
    expect(tokens.access()).toBe('live');
  });
});

describe('Sign out everywhere else refused for too many tries at a desk (sc-147763)', () => {
  const NOW = new Date('2026-12-10T21:35:15Z');
  const LIFTS = formatTimeOfDay(new Date('2026-12-10T21:36:00Z'), dateLocale());
  const PROOF = () => json({ proof: 'p-1', expiresAt: '2026-12-10T21:40:00+00:00' });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => vi.useRealTimers());

  function limited(headers: Record<string, string> = { 'Retry-After': '45' }): Response {
    return new Response(
      JSON.stringify({
        type: 'https://soirely.com/errors/too_many_attempts',
        title: 'too_many_attempts',
        status: 429,
        detail: 'Too many tries. Try again at 21:36 UTC.',
      }),
      { status: 429, headers: { 'Content-Type': 'application/problem+json', ...headers } },
    );
  }

  async function confirmed(): Promise<void> {
    fireEvent.click(await screen.findByRole('button', { name: /Sign out everywhere else…/ }));
    fireEvent.click(
      asked('Sign out everywhere else?').getByRole('button', { name: 'Sign it out' }),
    );
    fireEvent.change(dialog('Confirm it’s you').getByLabelText('Your password'), {
      target: { value: 'a decent passphrase' },
    });
    fireEvent.click(dialog('Confirm it’s you').getByRole('button', { name: 'Continue' }));
  }

  async function refusedLine(): Promise<HTMLElement> {
    await waitFor(() =>
      expect(document.getElementById('security-everywhere-error')).not.toBeNull(),
    );
    const line = document.getElementById('security-everywhere-error') as HTMLElement;
    await waitFor(() => expect(document.activeElement).toBe(line));

    return line;
  }

  it('says when to try again, and that nothing was signed out, after a password', async () => {
    answering({ 'POST /api/auth/proof': PROOF, 'POST /api/auth/sessions/others': () => limited() });
    openSecurity();

    await confirmed();

    expect((await refusedLine()).textContent).toContain(
      `Try again at ${LIFTS}. Nothing was signed out.`,
    );
    expect(screen.queryByText(/reaching the API/)).toBeNull();
    expect(section('Signed in on').getByText('Chrome on Windows')).toBeDefined();
  });

  it('says the same after a password and a two-factor code', async () => {
    const sent = answering(
      { 'POST /api/auth/proof': PROOF, 'POST /api/auth/sessions/others': () => limited() },
      true,
    );
    openSecurity();

    await confirmed();
    fireEvent.change(await dialog('Confirm it’s you').findByLabelText('Code'), {
      target: { value: '123456' },
    });
    fireEvent.click(dialog('Confirm it’s you').getByRole('button', { name: 'Continue' }));

    expect((await refusedLine()).textContent).toContain(
      `Try again at ${LIFTS}. Nothing was signed out.`,
    );
    expect(posts(sent)[0]).toEqual({
      call: 'POST /api/auth/proof',
      body: { password: 'a decent passphrase', code: '123456' },
    });
    expect(section('Signed in on').getByText('Chrome on Windows')).toBeDefined();
  });

  it('says the same back from Google', async () => {
    signedInAs(GOOGLE_ONLY);
    returnedFrom({ kind: 'signOutOthers' });
    answering({ 'POST /api/auth/proof': PROOF, 'POST /api/auth/sessions/others': () => limited() });
    openSecurity();

    fireEvent.click(
      (await screen.findByRole('dialog', { name: 'Confirm it’s you' })).querySelector(
        '.desk-nav-verb',
      ) as HTMLElement,
    );

    expect((await refusedLine()).textContent).toContain(
      `Try again at ${LIFTS}. Nothing was signed out.`,
    );
  });

  it('never invents a time when the refusal gives none', async () => {
    answering({
      'POST /api/auth/proof': PROOF,
      'POST /api/auth/sessions/others': () => limited({}),
    });
    openSecurity();

    await confirmed();

    const line = await refusedLine();
    expect(line.textContent).toContain('Wait a moment, then try again. Nothing was signed out.');
    expect(line.textContent).not.toMatch(/Try again at|reaching the API/);
  });

  it('clears the line when Sign out everywhere else is pressed again', async () => {
    answering({ 'POST /api/auth/proof': PROOF, 'POST /api/auth/sessions/others': () => limited() });
    openSecurity();

    await confirmed();
    await refusedLine();
    fireEvent.click(screen.getByRole('button', { name: /Sign out everywhere else…/ }));

    expect(document.getElementById('security-everywhere-error')).toBeNull();
  });
});
