import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { BEING_DELETED } from '../../api.ts';
import { __setSessionState } from '../../session.ts';
import { tokens } from '../../tokens.ts';
import { routes } from '../index.tsx';

const PROOF = { proof: 'p1', proofExpiresAt: '2099-01-17T12:05:00Z' };
const OPENED = { accessToken: 'only-deletes', expiresAt: '2099-01-17T12:30:00Z', ...PROOF };
const RECEIPT = {
  by: '2027-02-16',
  contact: 'f•••@ire.events',
  canTell: true,
  apple: 'not_linked',
  terms: true,
};
const ACCOUNT = {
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

interface Sent {
  call: string;
  token: string | null;
  body: unknown;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function problem(code: string, status: number, extra: Record<string, unknown> = {}): Response {
  return json(
    { type: `https://soirely.com/errors/${code}`, title: code, status, ...extra },
    status,
  );
}

function answering(answers: Record<string, () => Response>): Sent[] {
  const sent: Sent[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const call = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    sent.push({
      call,
      token: new Headers(init?.headers).get('Authorization'),
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : null,
    });

    return answers[call]?.() ?? problem('not_found', 404);
  });

  return sent;
}

function open(path = '/delete-account') {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);

  return router;
}

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  __setSessionState({ status: 'signedOut', ended: false });
});

afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
  void tokens.clear();
});

describe('/delete-account signed out (sc-206806)', () => {
  it('drops what was kept for a provider trip nobody came back from', async () => {
    answering({});
    const state = { session: { token: 'only-deletes' }, proof: { proof: 'p1' } };
    sessionStorage.setItem('soirely.deletion.kept', JSON.stringify({ place: 'page', state }));
    open();

    await screen.findByRole('heading', { level: 1, name: 'Delete your Soirely account' });
    expect(JSON.stringify({ ...sessionStorage })).not.toContain('only-deletes');
  });

  it('offers no way to register and asks nobody their age', async () => {
    answering({});
    open();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Delete your Soirely account' }),
    ).toBeDefined();
    expect(document.querySelector('a[href="/register"]')).toBeNull();
    expect(screen.queryByText(/\bage\b|18/u)).toBeNull();
    expect(screen.getByRole('link', { name: 'privacy@soirely.test' }).getAttribute('href')).toBe(
      'mailto:privacy@soirely.test',
    );
  });

  it('deletes with an email address and password, and never keeps the session it used', async () => {
    const sent = answering({
      'POST /api/account-deletion/start': () => json(OPENED),
      'GET /api/account/deletion': () => json(ACCOUNT),
      'POST /api/account/deletion': () => json(RECEIPT, 202),
    });
    open();
    await screen.findByRole('heading', { name: 'Delete your Soirely account' });
    press('Sign in to delete your account');
    type('Email', 'folake@ire.events');
    type('Password', 'a long password');
    press('Sign in');

    expect(await screen.findByRole('heading', { name: 'Delete your account?' })).toBeDefined();
    expect(tokens.access()).toBeNull();
    press('Delete my account');

    expect(
      await screen.findByRole('heading', { name: 'Your account is being deleted' }),
    ).toBeDefined();
    expect(screen.getByText(/Tuesday, Feb 16/u)).toBeDefined();
    expect(sent.find((one) => one.call === 'POST /api/account/deletion')).toEqual({
      call: 'POST /api/account/deletion',
      token: 'Bearer only-deletes',
      body: { proof: 'p1', withoutApple: false },
    });
  });

  it('says which field is blank, then that the two do not match, with the focus on it', async () => {
    const sent = answering({
      'POST /api/account-deletion/start': () => problem('invalid_credentials', 401),
    });
    open();
    await screen.findByRole('heading', { name: 'Delete your Soirely account' });
    press('Sign in to delete your account');
    press('Sign in');
    expect(screen.getByText('Enter your email address.')).toBeDefined();
    expect(screen.getByText('Enter your password.')).toBeDefined();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Email')));
    expect(sent.some((one) => one.call.startsWith('POST /api/account-deletion'))).toBe(false);

    type('Email', 'folake@ire.events');
    type('Password', 'wrong');
    press('Sign in');
    expect(await screen.findByText('That email and password do not match.')).toBeDefined();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Password')));
  });

  it('says when an account already being deleted will be gone', async () => {
    answering({
      'POST /api/account-deletion/start': () =>
        problem('account_being_deleted', 403, { by: '2027-02-16' }),
    });
    open();
    await screen.findByRole('heading', { name: 'Delete your Soirely account' });
    press('Sign in to delete your account');
    type('Email', 'folake@ire.events');
    type('Password', 'a long password');
    press('Sign in');

    expect(
      await screen.findByRole('heading', { name: 'This account is being deleted.' }),
    ).toBeDefined();
    expect(screen.getByText('It will be gone by Tuesday, Feb 16.')).toBeDefined();
  });
});

describe('signing in anywhere else to an account being deleted', () => {
  it('says when it will be gone, and starts no session', async () => {
    answering({
      'POST /api/auth/login': () => problem('account_being_deleted', 403, { by: '2027-02-16' }),
    });
    const router = open('/sign-in');
    type('Email', 'folake@ire.events');
    type('Password', 'a long password');
    press('Sign in');

    expect(await screen.findByText('It will be gone by Tuesday, Feb 16.')).toBeDefined();
    expect(router.state.location.pathname).toBe('/delete-account');
    expect(tokens.access()).toBeNull();
  });

  it('says it with no day when none came', async () => {
    answering({});
    open('/sign-in');
    act(() => {
      window.dispatchEvent(new CustomEvent(BEING_DELETED, { detail: null }));
    });

    expect(
      await screen.findByRole('heading', { name: 'This account is being deleted.' }),
    ).toBeDefined();
    expect(screen.queryByText(/It will be gone by/u)).toBeNull();
  });
});
