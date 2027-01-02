import i18next from 'i18next';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { __setSessionState, type Session } from '../../session.ts';
import { cssRule } from '../../test-styles.ts';
import { routes } from '../index.tsx';

const SIGNED_IN: Session = {
  name: 'Folake Adeyemi',
  email: 'folake@ire.events',
  verified: true,
  complete: false,
  awaiting: 'phone' as const,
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

const PHONE = {
  id: 'p1',
  number: '+2348035550142',
  countryCode: 'NG',
  verified: false,
  primary: true,
};

function account(phoneNumbers: unknown[] = [PHONE]) {
  return {
    id: 'acc_1',
    name: 'Folake Adeyemi',
    businessName: null,
    countryCode: null,
    organisationCountry: null,
    locale: 'en',
    timezone: null,
    verified: false,
    complete: false,
    userId: 'u1',
    needsOrganisation: true,
    hasPassword: true,
    emailAddresses: [{ id: 'a1', address: 'folake@ire.events', verified: true, primary: true }],
    phoneNumbers,
  };
}

function at(path: string) {
  return render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);
}

function routedAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);

  return router;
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

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function problem(status: number, code: string): Response {
  return json({ type: `https://soirely.com/errors/${code}`, title: 'No.', status }, status);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  __setSessionState({ status: 'unknown' });
});

describe('check your messages', () => {
  it('names the number as people read it, and counts down from the server', async () => {
    answering({
      'GET /api/auth/me': () => json(account()),
      'GET /api/auth/verify/phone/resend': () => json({ cooldownSeconds: 42 }),
    });
    at('/verify-phone');

    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'Check your messages' })).toBeDefined(),
    );
    expect(screen.getByText('We texted a code to +234 803 555 0142.')).toBeDefined();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Send a new code in 0:42' })).toBeDefined(),
    );
    expect(screen.getByLabelText('Code from the text').getAttribute('autocomplete')).toBe(
      'one-time-code',
    );
  });

  it('opens on the banner when the code is already spent or expired, and on the field while it is live', async () => {
    for (const [codeState, title] of [
      ['exhausted', 'Too many wrong tries'],
      ['expired', 'That code has expired'],
    ] as const) {
      answering({
        'GET /api/auth/me': () => json(account()),
        'GET /api/auth/verify/phone/resend': () => json({ cooldownSeconds: 0, codeState }),
      });
      const view = at('/verify-phone');

      expect(await screen.findByText(title)).toBeDefined();
      expect(screen.queryByLabelText('Code from the text')).toBeNull();
      expect(screen.getByRole('button', { name: 'Send a new code' })).toBeDefined();
      view.unmount();
      vi.restoreAllMocks();
    }

    answering({
      'GET /api/auth/me': () => json(account()),
      'GET /api/auth/verify/phone/resend': () => json({ cooldownSeconds: 0, codeState: 'live' }),
    });
    at('/verify-phone');
    expect(await screen.findByLabelText('Code from the text')).toBeDefined();
  });

  it('says the code went to WhatsApp, and texts the same code when asked', async () => {
    const sent = answering({
      'GET /api/auth/me': () => json(account()),
      'GET /api/auth/verify/phone/resend': () =>
        json({ cooldownSeconds: 60, codeState: 'live', route: 'whatsapp' }),
      'POST /api/auth/verify/phone/text-instead': () => json({ route: 'sms_chosen' }),
    });
    at('/verify-phone');

    expect(
      await screen.findByText('We sent a code to your WhatsApp on +234 803 555 0142.'),
    ).toBeDefined();
    expect(screen.getByLabelText('Code from WhatsApp')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Verify number' }));
    expect(screen.getByText('Enter the 6-digit code from WhatsApp.')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Text it to me instead' }));

    expect(
      await screen.findByText(
        'We texted the same code to +234 803 555 0142. The one on WhatsApp works too.',
      ),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Text it to me instead' })).toBeNull();
    expect(sent.filter((request) => request.method === 'POST').length).toBe(1);
  });

  it('changes the line in place when WhatsApp hands the code to SMS', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let route = 'whatsapp';
    answering({
      'GET /api/auth/me': () => json(account()),
      'GET /api/auth/verify/phone/resend': () =>
        json({ cooldownSeconds: 60, codeState: 'live', route }),
    });
    at('/verify-phone');

    const line = await screen.findByText('We sent a code to your WhatsApp on +234 803 555 0142.');
    expect(line.getAttribute('aria-live')).toBe('polite');

    route = 'sms_fallback';
    await vi.advanceTimersByTimeAsync(5000);

    await waitFor(() =>
      expect(line.textContent).toBe(
        'WhatsApp didn’t reach you, so we texted it to +234 803 555 0142.',
      ),
    );
    vi.useRealTimers();
  });

  it('rewords the field error with the label when WhatsApp hands the code to SMS (sc-36468)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let route = 'whatsapp';
    answering({
      'GET /api/auth/me': () => json(account()),
      'GET /api/auth/verify/phone/resend': () =>
        json({ cooldownSeconds: 60, codeState: 'live', route }),
      'POST /api/auth/verify/phone': () => problem(422, 'verification_code_invalid'),
    });
    at('/verify-phone');

    fireEvent.click(await screen.findByRole('button', { name: 'Verify number' }));
    expect(screen.getByText('Enter the 6-digit code from WhatsApp.')).toBeDefined();
    const field = screen.getByLabelText<HTMLInputElement>('Code from WhatsApp');
    expect(document.activeElement).toBe(field);

    route = 'sms_fallback';
    await vi.advanceTimersByTimeAsync(5000);

    await waitFor(() => expect(screen.getByLabelText('Code from the text')).toBe(field));
    expect(screen.getByText('Enter the 6-digit code from the text.')).toBeDefined();
    expect(screen.queryByText('Enter the 6-digit code from WhatsApp.')).toBeNull();
    expect(document.activeElement).toBe(field);
    vi.useRealTimers();
  });

  it('rewords a wrong code, and keeps "The code is 6 digits.", when the code is texted instead (sc-36468)', async () => {
    answering({
      'GET /api/auth/me': () => json(account()),
      'GET /api/auth/verify/phone/resend': () =>
        json({ cooldownSeconds: 60, codeState: 'live', route: 'whatsapp' }),
      'POST /api/auth/verify/phone': () => problem(422, 'verification_code_invalid'),
      'POST /api/auth/verify/phone/text-instead': () => json({ route: 'sms_chosen' }),
    });
    at('/verify-phone');

    const field = await screen.findByLabelText<HTMLInputElement>('Code from WhatsApp');
    fireEvent.change(field, { target: { value: '000000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify number' }));
    expect(
      await screen.findByText(
        'That code does not match. Check the newest WhatsApp message from Soirely and try again.',
      ),
    ).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Text it to me instead' }));

    expect(
      await screen.findByText(
        'That code does not match. Check the newest text from Soirely and try again.',
      ),
    ).toBeDefined();
    expect(field.value).toBe('000000');

    fireEvent.change(field, { target: { value: '1234' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify number' }));
    expect(screen.getByText('The code is 6 digits.')).toBeDefined();
  });

  it('checks the code is six digits before sending', async () => {
    const sent = answering({
      'GET /api/auth/me': () => json(account()),
      'GET /api/auth/verify/phone/resend': () => json({ cooldownSeconds: 0 }),
    });
    at('/verify-phone');
    await screen.findByLabelText('Code from the text');

    fireEvent.click(screen.getByRole('button', { name: 'Verify number' }));
    expect(screen.getByText('Enter the 6-digit code from the text.')).toBeDefined();

    fireEvent.change(screen.getByLabelText('Code from the text'), { target: { value: '1234' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify number' }));
    expect(screen.getByText('The code is 6 digits.')).toBeDefined();

    expect(sent.filter((request) => request.method === 'POST')).toEqual([]);
  });

  it('keeps only the first six digits of what is typed into the code (sc-29065)', async () => {
    answering({
      'GET /api/auth/me': () => json(account()),
      'GET /api/auth/verify/phone/resend': () => json({ cooldownSeconds: 0 }),
    });
    at('/verify-phone');

    const field = await screen.findByLabelText<HTMLInputElement>('Code from the text');
    fireEvent.change(field, { target: { value: '12ab34567' } });

    expect(field.value).toBe('123456');
  });

  it('says a wrong code is wrong, and a right one verifies the number', async () => {
    let tries = 0;
    answering({
      'GET /api/auth/me': () => json(account()),
      'GET /api/auth/verify/phone/resend': () => json({ cooldownSeconds: 0 }),
      'POST /api/auth/verify/phone': () =>
        ++tries === 1
          ? problem(422, 'verification_code_invalid')
          : json({ ...PHONE, verified: true }),
    });
    at('/verify-phone');
    await screen.findByLabelText('Code from the text');

    fireEvent.change(screen.getByLabelText('Code from the text'), { target: { value: '000000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify number' }));
    await waitFor(() => expect(screen.getByText(/That code does not match/)).toBeDefined());
    const field = screen.getByLabelText<HTMLInputElement>('Code from the text');
    expect(field.value).toBe('000000');
    expect(document.activeElement).toBe(field);
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 6]);

    fireEvent.change(screen.getByLabelText('Code from the text'), { target: { value: '184231' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify number' }));
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { level: 1, name: 'Number verified' }),
      ),
    );
    expect(screen.getByText(/Soirely can reach you on \+234 803 555 0142/)).toBeDefined();
  });

  it('lets the wrong-code line go once the code changes, a found paste included (sc-110350)', async () => {
    let tries = 0;
    answering({
      'GET /api/auth/me': () => json(account()),
      'GET /api/auth/verify/phone/resend': () => json({ cooldownSeconds: 0 }),
      'POST /api/auth/verify/phone': () => {
        tries += 1;
        return problem(422, 'verification_code_invalid');
      },
    });
    at('/verify-phone');
    const field = await screen.findByLabelText<HTMLInputElement>('Code from the text');
    const verify = async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Verify number' }));
      await waitFor(() => expect(screen.getByText(/That code does not match/)).toBeDefined());
    };
    const paste = async (copied: string) => {
      vi.stubGlobal('navigator', {
        ...navigator,
        clipboard: { readText: () => Promise.resolve(copied) },
      });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Paste code' }));
        await Promise.resolve();
      });
    };

    fireEvent.change(field, { target: { value: '000000' } });
    await verify();

    fireEvent.change(field, { target: { value: '000000x' } });
    expect(screen.getByText(/That code does not match/)).toBeDefined();
    await paste('+234 801 234 5678');
    expect(screen.getByText(/That code does not match/)).toBeDefined();
    expect(field.getAttribute('aria-invalid')).toBe('true');

    await paste('000000 is your Soirely code');
    expect(field.value).toBe('000000');
    expect(screen.queryByText(/That code does not match/)).toBeNull();
    expect(field.getAttribute('aria-invalid')).toBe('false');

    await verify();
    fireEvent.change(field, { target: { value: '00000' } });
    expect(screen.queryByText(/That code does not match/)).toBeNull();
    expect(tries).toBe(2);
  });

  it('offers a fresh code when the last one expired or was spent', async () => {
    answering({
      'GET /api/auth/me': () => json(account()),
      'GET /api/auth/verify/phone/resend': () => json({ cooldownSeconds: 0 }),
      'POST /api/auth/verify/phone': () => problem(422, 'verification_code_exhausted'),
    });
    at('/verify-phone');
    await screen.findByLabelText('Code from the text');

    fireEvent.change(screen.getByLabelText('Code from the text'), { target: { value: '000000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify number' }));

    await waitFor(() => expect(screen.getByText('Too many wrong tries')).toBeDefined());
    expect(screen.getAllByRole('button', { name: 'Send a new code' }).length).toBeGreaterThan(0);
  });

  it('carries on without the phone by saving the details with none', async () => {
    let removed = false;
    const sent = answering({
      'GET /api/auth/me': () =>
        json(
          removed
            ? { ...account([]), verified: true, complete: true, needsOrganisation: false }
            : { ...account(), complete: true, needsOrganisation: false },
        ),
      'GET /api/auth/verify/phone/resend': () => json({ cooldownSeconds: 0 }),
      'PATCH /api/auth/complete-profile': () => {
        removed = true;
        return json({ account: account([]), verificationNeeded: false });
      },
      'GET /api/orgs': () => json({ organisations: [] }),
    });
    at('/verify-phone?from=onboarding');

    fireEvent.click(await screen.findByRole('button', { name: 'Carry on without it' }));

    await waitFor(() => expect(removed).toBe(true));
    expect(sent.find((request) => request.method === 'PATCH')?.body).toEqual({
      name: 'Folake Adeyemi',
    });
  });

  it('asks for the code sent to a replacement, not the number it will replace', async () => {
    const current = { ...PHONE, verified: true };
    const replacement = {
      id: 'p2',
      number: '+233244123456',
      countryCode: 'GH',
      verified: false,
      primary: false,
      pending: true,
    };
    answering({
      'GET /api/auth/me': () => json(account([current, replacement])),
      'GET /api/auth/verify/phone/resend': () => json({ cooldownSeconds: 60 }),
    });
    at('/verify-phone');

    await waitFor(() =>
      expect(screen.getByText('We texted a code to +233 24 412 3456.')).toBeDefined(),
    );
    expect(screen.getByLabelText('Code from the text')).toBeDefined();
  });

  it('asks for a number first when there is none', async () => {
    answering({
      'GET /api/auth/me': () => json(account([])),
      'GET /api/auth/verify/phone/resend': () => problem(404, 'not_found'),
    });
    at('/verify-phone');

    await waitFor(() =>
      expect(
        screen.getByRole('heading', { level: 1, name: 'Change your mobile number' }),
      ).toBeDefined(),
    );
  });
});

describe('the sign-up code screen beside its demo (sc-201615, qa2 #217512)', () => {
  const opened = async () => {
    answering({
      'GET /api/auth/me': () => json(account()),
      'GET /api/auth/verify/phone/resend': () => json({ cooldownSeconds: 0 }),
    });
    at('/verify-phone?from=onboarding');

    return screen.findByRole('button', { name: 'Carry on without it' });
  };

  it('underlines "Carry on without it", as "Change it" is', async () => {
    const carryOn = await opened();

    expect(carryOn.matches('.auth-asides .link-button')).toBe(true);
    expect(cssRule('.auth-column .auth-asides .link-button')).toContain(
      'text-decoration: underline;',
    );
  });

  it('keeps the status line a WhatsApp failure fills in the page, with no gap while it is empty', async () => {
    await opened();

    expect(document.querySelector(".auth-heading > [role='status']:empty")).not.toBeNull();
    expect(cssRule(".auth-heading > [role='status']:empty")).toContain('position: absolute;');
  });

  it('leaves the code field unfocused as it arrives, and as the route comes in after it', async () => {
    let routed = (): void => {};
    const waited = new Promise<void>((go) => {
      routed = go;
    });
    answering({
      'GET /api/auth/me': () => json(account()),
      'GET /api/auth/verify/phone/resend': async () => {
        await waited;
        return json({
          cooldownSeconds: 40,
          codeState: 'live',
          route: 'whatsapp',
          textAvailable: false,
        });
      },
    });
    at('/verify-phone?from=onboarding');
    await screen.findByLabelText('Code from the text');
    expect(document.activeElement).toBe(document.body);

    routed();

    await screen.findByLabelText('Code from WhatsApp');
    expect(document.activeElement).toBe(document.body);
  });
});

describe('verifying a number added from Settings > Account', () => {
  const ALTERNATIVE = {
    id: 'p2',
    number: '+2347015550188',
    countryCode: 'NG',
    verified: false,
    primary: false,
  };
  const SET_UP = {
    ...account([{ ...PHONE, verified: true }, ALTERNATIVE]),
    verified: true,
    complete: true,
    userId: 'u1',
    needsOrganisation: false,
  };

  it("texts the code to that number, with Account's way back instead of the onboarding steps", async () => {
    const sent = answering({
      'GET /api/auth/me': () => json(SET_UP),
      'GET /api/auth/verify/phone/resend': () => json({ cooldownSeconds: 0 }),
    });
    at('/verify-phone?phone=p2');

    expect(await screen.findByText('We texted a code to +234 701 555 0188.')).toBeDefined();
    expect(screen.queryByRole('list', { name: 'Before you start' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Back to Account' }).getAttribute('href')).toBe(
      '/app/account',
    );
    expect(screen.getByText('Wrong number?')).toBeDefined();
    expect(screen.getByRole('link', { name: 'Remove it in Account' }).getAttribute('href')).toBe(
      '/app/account',
    );
    expect(screen.queryByRole('link', { name: 'Change it' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Carry on without it' })).toBeNull();
    expect(sent.some((request) => request.path === '/api/auth/verify/phone/resend')).toBe(true);
  });

  it.each([
    ['a wrong code', 'verification_code_invalid', /That code does not match/],
    ['an expired code', 'verification_code_expired', 'That code has expired'],
    ['too many wrong tries', 'verification_code_exhausted', 'Too many wrong tries'],
  ])("keeps Account's way back at the top after %s", async (_, code, says) => {
    answering({
      'GET /api/auth/me': () => json(SET_UP),
      'GET /api/auth/verify/phone/resend': () => json({ cooldownSeconds: 0 }),
      'POST /api/auth/verify/phone': () => problem(422, code),
    });
    at('/verify-phone?phone=p2');
    await screen.findByLabelText('Code from the text');

    fireEvent.change(screen.getByLabelText('Code from the text'), { target: { value: '000000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify number' }));

    expect(await screen.findByText(says)).toBeDefined();
    expect(
      screen
        .getAllByRole('link', { name: 'Back to Account' })
        .map((link) => link.getAttribute('href')),
    ).toEqual(['/app/account']);
  });

  it('ends on Back to Account, with the number still an alternative', async () => {
    const sent = answering({
      'GET /api/auth/me': () => json(SET_UP),
      'GET /api/auth/verify/phone/resend': () => json({ cooldownSeconds: 0 }),
      'POST /api/auth/verify/phone': () => json({ ...ALTERNATIVE, verified: true }),
    });
    at('/verify-phone?phone=p2');
    await screen.findByLabelText('Code from the text');

    fireEvent.change(screen.getByLabelText('Code from the text'), { target: { value: '184231' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify number' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Number verified' })).toBeDefined();
    expect(
      screen.getByText(
        '+234 701 555 0188 is verified. It stays an alternative number until you make it primary in Account.',
      ),
    ).toBeDefined();
    expect(
      screen
        .getAllByRole('link', { name: 'Back to Account' })
        .map((link) => link.getAttribute('href')),
    ).toEqual(['/app/account?verified=p2']);
    expect(screen.getByRole('link', { name: 'Back to Account' }).className).toMatch(
      /button-primary/,
    );
    expect(screen.queryByRole('button', { name: 'Continue to Soirely' })).toBeNull();
    expect(sent.find((request) => request.method === 'POST')?.body).toEqual({
      code: '184231',
      phone: 'p2',
    });
  });

  it('says the number is now primary when the server made it so, on an account with no primary phone', async () => {
    answering({
      'GET /api/auth/me': () => json({ ...SET_UP, phoneNumbers: [ALTERNATIVE] }),
      'GET /api/auth/verify/phone/resend': () => json({ cooldownSeconds: 0 }),
      'POST /api/auth/verify/phone': () => json({ ...ALTERNATIVE, verified: true, primary: true }),
    });
    at('/verify-phone?phone=p2');
    await screen.findByLabelText('Code from the text');

    fireEvent.change(screen.getByLabelText('Code from the text'), { target: { value: '184231' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify number' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Number verified' })).toBeDefined();
    expect(
      screen.getByText('+234 701 555 0188 is verified and is now your primary number.'),
    ).toBeDefined();
    expect(screen.queryByText(/It stays an alternative number/)).toBeNull();
    expect(
      screen
        .getAllByRole('link', { name: 'Back to Account' })
        .map((link) => link.getAttribute('href')),
    ).toEqual(['/app/account?verified=p2']);
  });

  it('keeps the onboarding steps and Continue to Soirely during sign-up', async () => {
    answering({
      'GET /api/auth/me': () => json(account()),
      'GET /api/auth/verify/phone/resend': () => json({ cooldownSeconds: 0 }),
      'POST /api/auth/verify/phone': () => json({ ...PHONE, verified: true }),
    });
    at('/verify-phone?from=onboarding');
    await screen.findByLabelText('Code from the text');

    expect(screen.getByText('Step 2 of 2')).toBeDefined();
    expect(screen.queryByRole('link', { name: 'Back to Account' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Code from the text'), { target: { value: '184231' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify number' }));

    expect(await screen.findByRole('button', { name: 'Continue to Soirely' })).toBeDefined();
    expect(screen.getByText('Step 2 of 2')).toBeDefined();
  });
});

describe('the address and Sign out at the header’s end (sc-29065)', () => {
  it.each(['/verify-phone', '/phone'])('on %s', async (path) => {
    answering({
      'GET /api/auth/me': () => json(account()),
      'GET /api/auth/verify/phone/resend': () => json({ cooldownSeconds: 0 }),
    });
    at(path);

    const address = await screen.findByText('folake@ire.events');
    const header = screen.getByRole('banner');
    expect(header.contains(address)).toBe(true);
    expect(within(header).getByRole('button', { name: 'Sign out' })).toBeDefined();
  });
});

describe('change your mobile number', () => {
  it('goes Back to the code, keeping the onboarding route, when a number is held (sc-29065)', async () => {
    answering({
      'GET /api/auth/me': () => json(account()),
      'GET /api/auth/verify/phone/resend': () => json({ cooldownSeconds: 0 }),
    });
    const router = routedAt('/phone?from=onboarding');

    fireEvent.click(await screen.findByRole('button', { name: 'Back' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/verify-phone'));
    expect(router.state.location.search).toBe('?from=onboarding');
    expect(await screen.findByLabelText('Code from the text')).toBeDefined();
  });

  it('has no Back on a first number (sc-29065)', async () => {
    answering({ 'GET /api/auth/me': () => json(account([])) });
    at('/phone');

    await screen.findByLabelText('Mobile number');
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
  });

  it('says Soirely cannot be reached rather than signing out, and Try again reads the account again (sc-29065)', async () => {
    let reachable = false;
    const sent = answering({
      'GET /api/auth/me': () => {
        if (!reachable) throw new TypeError('Failed to fetch');
        return json(account());
      },
    });
    const router = routedAt('/phone');

    expect(await screen.findByText('Cannot reach Soirely')).toBeDefined();
    expect(router.state.location.pathname).toBe('/phone');
    // This tab never read the account, so it cannot say the session is still there (sc-29065).
    expect(screen.queryByText(/You are still signed in/)).toBeNull();

    reachable = true;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByLabelText('Mobile number')).toBeDefined();
    expect(sent.filter((request) => request.path === '/api/auth/me').length).toBeGreaterThan(1);
  });

  it.each(['/phone', '/verify-phone'])(
    'says still signed in on %s when this tab had read the account as signed in (sc-29065)',
    async (path) => {
      __setSessionState({ status: 'signedIn', session: SIGNED_IN });
      answering({});
      at(path);

      expect(await screen.findByText(/You are still signed in\./)).toBeDefined();
    },
  );

  it('shows the current number, says it keeps working until the new one is verified, and starts on its country', async () => {
    answering({ 'GET /api/auth/me': () => json(account([{ ...PHONE, verified: true }])) });
    at('/phone');

    await waitFor(() =>
      expect(screen.getByText('Now: +234 803 555 0142 · verified')).toBeDefined(),
    );
    expect(screen.getByText(/keeps working until the new one is verified/)).toBeDefined();
    expect((screen.getByLabelText('Code') as HTMLSelectElement).value).toBe('NG');
    expect(screen.getByRole('button', { name: 'Keep my current number' })).toBeDefined();
  });

  it('starts with no code when the browser names no country, and refuses it blank', async () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['es-419']);
    const sent = answering({ 'GET /api/auth/me': () => json(account([])) });
    at('/phone');
    await screen.findByLabelText('Mobile number');

    expect((screen.getByLabelText('Code') as HTMLSelectElement).value).toBe('');
    fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '803 555 0142' } });
    fireEvent.click(screen.getByRole('button', { name: 'Text a code to this number' }));

    expect(screen.getByText('Choose a country.')).toBeDefined();
    expect(document.activeElement).toBe(screen.getByLabelText('Code'));
    expect(sent.filter((request) => request.method === 'PUT')).toEqual([]);
  });

  it('starts on the Country from "A few details" when there is no number, ahead of the browser\'s', async () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-NG']);
    // As /me answers once Ghana is chosen: saved to the organisation, never to the account itself.
    answering({
      'GET /api/auth/me': () =>
        json({ ...account([]), countryCode: null, organisationCountry: 'GH' }),
    });
    at('/phone');
    await screen.findByLabelText('Mobile number');

    expect((screen.getByLabelText('Code') as HTMLSelectElement).value).toBe('GH');
    expect(
      screen.getByText('Choose the country code, then type the number any way you like.'),
    ).toBeDefined();
  });

  it('checks the length for the chosen country before sending', async () => {
    const sent = answering({ 'GET /api/auth/me': () => json(account([])) });
    at('/phone');
    await screen.findByLabelText('Mobile number');

    fireEvent.click(screen.getByRole('button', { name: 'Text a code to this number' }));
    expect(screen.getByText('Enter your mobile number.')).toBeDefined();
    expect(document.activeElement).toBe(screen.getByLabelText('Mobile number'));

    fireEvent.change(screen.getByLabelText('Code'), { target: { value: 'NG' } });
    fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '803 55' } });
    fireEvent.click(screen.getByRole('button', { name: 'Text a code to this number' }));
    expect(
      screen.getByText('That number looks too short for Nigeria. Check it and try again.'),
    ).toBeDefined();

    expect(sent.filter((request) => request.method === 'PUT')).toEqual([]);
  });

  it('texts a code to the new number and opens the code screen', async () => {
    let saved = false;
    const sent = answering({
      'GET /api/auth/me': () => json(account(saved ? [PHONE] : [])),
      'PUT /api/auth/phone': () => {
        saved = true;
        return json({ phone: PHONE, verificationNeeded: true, cooldownSeconds: 60 });
      },
      'GET /api/auth/verify/phone/resend': () => json({ cooldownSeconds: 60 }),
    });
    at('/phone');
    await screen.findByLabelText('Mobile number');

    fireEvent.change(screen.getByLabelText('Code'), { target: { value: 'NG' } });
    fireEvent.change(screen.getByLabelText('Mobile number'), {
      target: { value: '0803 555 0142' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Text a code to this number' }));

    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'Check your messages' })).toBeDefined(),
    );
    expect(sent.find((request) => request.method === 'PUT')?.body).toEqual({
      countryCode: 'NG',
      number: '0803 555 0142',
    });
  });

  it('says a number verified on another account is taken, with a way out', async () => {
    answering({
      'GET /api/auth/me': () => json(account([{ ...PHONE, verified: true }])),
      'PUT /api/auth/phone': () => problem(409, 'phone_taken'),
    });
    at('/phone');
    await screen.findByLabelText('Mobile number');

    fireEvent.change(screen.getByLabelText('Code'), { target: { value: 'GH' } });
    fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '024 412 3456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Text a code to this number' }));

    await waitFor(() =>
      expect(
        screen.getByText(/already linked to another account\. Your current number is unchanged\./),
      ).toBeDefined(),
    );
    expect(screen.getByLabelText('Mobile number').getAttribute('aria-invalid')).toBe('true');
  });
});

describe('where focus goes once a code is refused or sent again (sc-11369)', () => {
  function enter(code: string): void {
    fireEvent.change(screen.getByLabelText('Code from the text'), { target: { value: code } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify number' }));
  }

  it.each([
    ['verification_code_expired', 'That code has expired', /in the newest text/],
    ['verification_code_exhausted', 'Too many wrong tries', /Send a new one to carry on/],
  ])('takes Verify number refused as %s to its notice, read once', async (code, title, body) => {
    answering({
      'GET /api/auth/me': () => json(account()),
      'POST /api/auth/verify/phone': () => problem(422, code),
    });
    at('/verify-phone');

    await screen.findByLabelText('Code from the text');
    enter('123456');

    const heading = await screen.findByText(title);
    expect(document.activeElement).toBe(heading);
    expect(
      document.getElementById(heading.getAttribute('aria-describedby') ?? '')?.textContent,
    ).toMatch(body);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('takes Send a new code, in place of the code, to Code from the text', async () => {
    answering({
      'GET /api/auth/me': () => json(account()),
      'GET /api/auth/verify/phone/resend': () => json({ cooldownSeconds: 0, codeState: 'expired' }),
      'POST /api/auth/verify/phone/resend': () => json({ cooldownSeconds: 60 }),
    });
    at('/verify-phone');

    await screen.findByText('That code has expired');
    fireEvent.click(screen.getByRole('button', { name: 'Send a new code' }));

    const field = await screen.findByLabelText('Code from the text');
    await waitFor(() => expect(document.activeElement).toBe(field));
  });

  it('takes Send a new code with no connection to "That did not work"', async () => {
    answering({
      'GET /api/auth/me': () => json(account()),
      'GET /api/auth/verify/phone/resend': () =>
        json({ cooldownSeconds: 0, codeState: 'exhausted' }),
    });
    at('/verify-phone');

    await screen.findByText('Too many wrong tries');
    fireEvent.click(screen.getByRole('button', { name: 'Send a new code' }));

    const notice = (await screen.findByText('That did not work')).closest('.auth-notice');
    await waitFor(() => expect(document.activeElement).toBe(notice));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('takes Text it to me instead to the line that says the code was texted, not announced', async () => {
    answering({
      'GET /api/auth/me': () => json(account()),
      'GET /api/auth/verify/phone/resend': () =>
        json({ cooldownSeconds: 60, codeState: 'live', route: 'whatsapp' }),
      'POST /api/auth/verify/phone/text-instead': () => json({ route: 'sms_chosen' }),
    });
    at('/verify-phone');

    fireEvent.click(await screen.findByRole('button', { name: 'Text it to me instead' }));

    const line = await screen.findByText(
      'We texted the same code to +234 803 555 0142. The one on WhatsApp works too.',
    );
    await waitFor(() => expect(document.activeElement).toBe(line));
    expect(line.getAttribute('aria-live')).toBe('off');
  });
});

describe('a number whose texts are closed (sc-201615)', () => {
  const WHATSAPP = {
    cooldownSeconds: 40,
    codeState: 'live',
    route: 'whatsapp',
    textAvailable: false,
    whatsAppFailed: false,
  };
  const REFUSED = () => problem(422, 'phone_code_undeliverable');
  const TEXT_REFUSED = i18next.t('verifyPhone.textRefused');
  const RESEND_REFUSED = i18next.t('verifyPhone.resendRefused');
  const FAILED = i18next.t('verifyPhone.undelivered', { number: '+234 803 555 0142' });
  const NO_TEXT = i18next.t('verifyPhone.noText', { country: 'the United States' });
  const offered = (name: string) => screen.queryByRole('button', { name });

  it('offers no text once the server says none can go', async () => {
    answering({
      'GET /api/auth/me': () => json(account()),
      'GET /api/auth/verify/phone/resend': () => json(WHATSAPP),
    });
    at('/verify-phone');

    expect(await screen.findByText(/^We sent a code to your WhatsApp/)).toBeDefined();
    expect(offered('Text it to me instead')).toBeNull();
  });

  it('says in place that WhatsApp failed, keeping the code, focus and the countdown', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let opening = WHATSAPP;
    answering({
      'GET /api/auth/me': () => json(account()),
      'GET /api/auth/verify/phone/resend': () => json(opening),
    });
    at('/verify-phone?from=onboarding');
    const field = await screen.findByLabelText('Code from WhatsApp');
    field.focus();
    fireEvent.change(field, { target: { value: '482' } });

    opening = { ...WHATSAPP, whatsAppFailed: true };
    await act(() => vi.advanceTimersByTimeAsync(5000));

    expect((await screen.findByText(FAILED)).closest('[role=status]')).not.toBeNull();
    expect(screen.queryByText(/^We sent a code to your WhatsApp/)).toBeNull();
    expect(document.activeElement).toBe(field);
    expect(field).toHaveProperty('value', '482');
    expect(screen.getByRole('button', { name: /^Send a new code in 0:/ })).toBeDefined();
    expect(offered('Carry on without it')).not.toBeNull();
    vi.useRealTimers();
  });

  it('opens the failed number to edit, and refuses one no code can reach there too', async () => {
    const saved = { ...account([]), verified: true, complete: true };
    const sent = answering({
      'GET /api/auth/me': () => json(account()),
      'GET /api/auth/verify/phone/resend': () => json({ ...WHATSAPP, whatsAppFailed: true }),
      'PUT /api/auth/phone': REFUSED,
      'PATCH /api/auth/complete-profile': () => json({ account: saved, verificationNeeded: false }),
      'GET /api/orgs': () => json({ organisations: [] }),
    });
    const router = routedAt('/verify-phone?from=onboarding');
    fireEvent.click(await screen.findByRole('link', { name: 'Use a different number' }));

    const field = await screen.findByLabelText('Mobile number');
    expect(field).toHaveProperty('value', '0803 555 0142');
    expect(document.activeElement).toBe(field);
    fireEvent.change(screen.getByLabelText('Code'), { target: { value: 'US' } });
    fireEvent.change(field, { target: { value: '202 555 0148' } });
    fireEvent.click(screen.getByRole('button', { name: 'Text a code to this number' }));

    expect(await screen.findByText(NO_TEXT)).toBeDefined();
    expect(field).toHaveProperty('value', '202 555 0148');
    expect(document.activeElement).toBe(field);
    expect(screen.queryByText(/then type the number any way you like/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Carry on without it' }));
    await waitFor(() =>
      expect(sent.find((one) => one.method === 'PATCH')?.body).toEqual({ name: 'Folake Adeyemi' }),
    );
    await waitFor(() => expect(router.state.location.pathname).not.toBe('/phone'));
  });

  it('takes a stale Text it to me instead away, saying why, and the code still verifies', async () => {
    answering({
      'GET /api/auth/me': () => json(account()),
      'GET /api/auth/verify/phone/resend': () => json({ ...WHATSAPP, textAvailable: true }),
      'POST /api/auth/verify/phone/text-instead': REFUSED,
      'POST /api/auth/verify/phone': () => json({ ...PHONE, verified: true }),
    });
    Element.prototype.scrollIntoView = vi.fn();
    at('/verify-phone');
    fireEvent.click(await screen.findByRole('button', { name: 'Text it to me instead' }));

    expect((await screen.findByText(TEXT_REFUSED)).closest('[role=status]')).not.toBeNull();
    expect(screen.queryByText('The text could not be sent. Try again in a moment.')).toBeNull();
    expect(offered('Text it to me instead')).toBeNull();
    const field = screen.getByLabelText('Code from WhatsApp');
    expect(document.activeElement).toBe(field);
    expect(screen.getByRole('button', { name: /^Send a new code in 0:/ })).toBeDefined();

    fireEvent.change(field, { target: { value: '482913' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify number' }));
    expect(await screen.findByRole('heading', { name: 'Number verified' })).toBeDefined();
  });

  it('drops the promise of a WhatsApp code once WhatsApp has failed', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let opening = { ...WHATSAPP, textAvailable: true };
    answering({
      'GET /api/auth/me': () => json(account()),
      'GET /api/auth/verify/phone/resend': () => json(opening),
      'POST /api/auth/verify/phone/text-instead': REFUSED,
    });
    at('/verify-phone');
    fireEvent.click(await screen.findByRole('button', { name: 'Text it to me instead' }));
    expect(await screen.findByText(TEXT_REFUSED)).toBeDefined();

    opening = { ...WHATSAPP, whatsAppFailed: true };
    await act(() => vi.advanceTimersByTimeAsync(5000));

    expect(await screen.findByText(FAILED)).toBeDefined();
    expect(screen.queryByText(TEXT_REFUSED)).toBeNull();
    vi.useRealTimers();
  });

  it('starts no countdown for a new code that cannot go, and keeps the last one', async () => {
    answering({
      'GET /api/auth/me': () => json(account()),
      'GET /api/auth/verify/phone/resend': () =>
        json({ ...WHATSAPP, cooldownSeconds: 0, route: 'sms_only' }),
      'POST /api/auth/verify/phone/resend': REFUSED,
    });
    at('/verify-phone');
    const field = await screen.findByLabelText('Code from the text');
    fireEvent.change(field, { target: { value: '482' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Send a new code' }));

    expect(await screen.findByText(RESEND_REFUSED)).toBeDefined();
    await waitFor(() => expect(document.activeElement).toBe(field));
    expect(offered('Send a new code')).not.toBeNull();
    expect(field).toHaveProperty('value', '482');
    expect(screen.queryByText('That did not work')).toBeNull();
  });

  it('promises nothing of a code that has expired', async () => {
    answering({
      'GET /api/auth/me': () => json(account()),
      'GET /api/auth/verify/phone/resend': () =>
        json({ ...WHATSAPP, cooldownSeconds: 0, codeState: 'expired', route: 'sms_only' }),
      'POST /api/auth/verify/phone/resend': REFUSED,
    });
    at('/verify-phone');
    fireEvent.click(await screen.findByRole('button', { name: 'Send a new code' }));

    expect(await screen.findByText(i18next.t('verifyPhone.cannotText'))).toBeDefined();
    expect(screen.queryByText(RESEND_REFUSED)).toBeNull();
  });
});
