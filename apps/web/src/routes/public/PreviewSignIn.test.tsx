import i18next from 'i18next';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../../config.ts';
import en from '../../i18n/locales/en.json';
import es from '../../i18n/locales/es.json';
import fr from '../../i18n/locales/fr.json';
import pt from '../../i18n/locales/pt.json';
import { routes } from '../index.tsx';

const CATALOGUES = [
  { lang: 'en', words: en },
  { lang: 'es', words: es },
  { lang: 'fr', words: fr },
  { lang: 'pt', words: pt },
] as const;
const REFUSALS = [
  { why: 'an unapproved account', status: 403, code: 'forbidden' },
  { why: 'an unknown email or a wrong password', status: 401, code: 'invalid_credentials' },
  {
    why: 'the rate limit',
    status: 429,
    code: 'too_many_attempts',
    headers: { 'Retry-After': '60' },
  },
  {
    why: 'required single sign-on',
    status: 403,
    code: 'sso_sign_in_required',
    members: { organisation: 'Ìrè Events', provider: 'Okta' },
  },
  {
    why: 'a provider-only account',
    status: 403,
    code: 'oauth_only',
    members: { organisation: 'Ìrè Events', providers: ['google'] },
  },
];
const CHALLENGE = {
  twoFactorChallenge: 'the-challenge',
  challengeExpiresAt: '2026-10-17T12:05:00+00:00',
  email: 'reviewer@example.com',
};
const WAIT = { timeout: 3000 };
const tested = config();

function problem(
  code: string,
  status: number,
  { headers = {}, members = {} }: { headers?: Record<string, string>; members?: object } = {},
): Response {
  return new Response(
    JSON.stringify({
      type: `https://soirely.com/errors/${code}`,
      title: 'No.',
      status,
      ...members,
    }),
    { status, headers: { 'Content-Type': 'application/json', ...headers } },
  );
}

function answering(answers: Record<string, () => Response>): string[] {
  const sent: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const call = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    sent.push(call);
    const answer = answers[call];
    if (answer == null) throw new TypeError('Failed to fetch');

    return answer();
  });

  return sent;
}

function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);

  return router;
}

const field = (id: string) => document.querySelector<HTMLInputElement>(`#${id}`);

function send(): void {
  fireEvent.change(field('email')!, { target: { value: 'someone@example.com' } });
  fireEvent.change(field('password')!, { target: { value: 'a decent passphrase' } });
  fireEvent.submit(field('email')!.form!);
}

async function refusal(title: string): Promise<HTMLElement> {
  return (await screen.findByText(title, undefined, WAIT)).parentElement!;
}

const plain = (text: string | null) => (text ?? '').replace(/\s+/gu, ' ');
const support = (line: string) =>
  plain(line.replace(/<\/?email>/gu, '').replace('{{address}}', tested.supportAddress));

beforeEach(() => __setConfig({ ...tested, paddleReviewPreview: true }));

afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  sessionStorage.clear();
  __setConfig(tested);
  await i18next.changeLanguage('en');
});

describe('signing in while the site is in preview (sc-202137)', () => {
  it.each(CATALOGUES)(
    'refuses every attempt in the same words in $lang',
    async ({ lang, words }) => {
      await i18next.changeLanguage(lang);

      for (const { status, code, headers, members } of REFUSALS) {
        answering({
          'POST /api/auth/login': () =>
            problem(code, status, { ...(headers && { headers }), ...(members && { members }) }),
        });
        open('/sign-in');
        send();
        const notice = await refusal(words.signupClosed.title);

        expect(document.activeElement).toBe(notice);
        expect(plain(notice.textContent)).toBe(
          words.signupClosed.title + support(words.signupClosed.support),
        );
        expect(field('email')?.value).toBe('someone@example.com');
        expect(field('password')?.value).toBe('a decent passphrase');
        expect(document.querySelectorAll('[aria-invalid="true"]')).toHaveLength(0);
        expect(
          screen.getByRole('button', { name: words.signIn.submit }).getAttribute('aria-disabled'),
        ).not.toBe('true');
        expect(document.querySelector('a[href="/forgot-password"]')).toBeNull();
        cleanup();
      }
    },
  );

  it('takes focus again when the next try is refused too', async () => {
    const sent = answering({ 'POST /api/auth/login': () => problem('forbidden', 403) });
    open('/sign-in');
    send();
    await refusal(en.signupClosed.title);
    field('password')!.focus();
    send();

    await waitFor(() => {
      expect(sent.filter((call) => call === 'POST /api/auth/login')).toHaveLength(2);
      expect(document.activeElement).toBe(screen.getByText(en.signupClosed.title).parentElement);
    }, WAIT);
  });

  it('keeps the usual words for a failure that is not a refusal', async () => {
    answering({ 'POST /api/auth/login': () => problem('internal', 500) });
    open('/sign-in');
    send();

    expect(await screen.findByText(en.signIn.failedTitle, undefined, WAIT)).toBeDefined();
    expect(screen.queryByText(en.signupClosed.title)).toBeNull();
  });

  it.each(['google', 'apple'])('refuses an unapproved account back from %s', async (provider) => {
    sessionStorage.setItem(
      `soirely.${provider}.attempt`,
      JSON.stringify({ state: 'the-state', nonce: 'the-nonce', codeVerifier: 'the-verifier' }),
    );
    window.history.replaceState(null, '', `/oauth/${provider}?code=the-code&state=the-state`);
    answering({ [`POST /api/auth/oauth/${provider}`]: () => problem('forbidden', 403) });
    const router = open(`/oauth/${provider}?code=the-code&state=the-state`);
    const notice = await refusal(en.signupClosed.title);

    expect(document.activeElement).toBe(notice);
    expect(router.state.location.pathname + router.state.location.search).toBe('/sign-in');
    expect(notice.textContent).not.toMatch(/google|apple/iu);
    expect(field('email')?.value).toBe('');
  });

  it.each(['/forgot-password', '/reset-password?token=t1'])(
    'puts the explanation in place of %s and asks the API nothing',
    async (path) => {
      const sent = answering({});
      open(path);
      const heading = await screen.findByRole('heading', { level: 1, name: en.signupClosed.title });

      expect(document.activeElement).toBe(heading);
      expect(screen.getByRole('main').querySelectorAll('form, input, button')).toHaveLength(0);
      expect(screen.getByRole('link', { name: tested.supportAddress }).getAttribute('href')).toBe(
        `mailto:${tested.supportAddress}`,
      );
      expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/sign-in');
      expect(sent.filter((call) => call.includes('/password/'))).toEqual([]);
    },
  );

  it.each(CATALOGUES)(
    'offers no reset at the two-factor step in $lang',
    async ({ lang, words }) => {
      await i18next.changeLanguage(lang);
      answering({
        'POST /api/auth/login': () =>
          new Response(JSON.stringify(CHALLENGE), {
            status: 202,
            headers: { 'Content-Type': 'application/json' },
          }),
        'POST /api/auth/two-factor/verify': () =>
          problem('too_many_attempts', 429, { headers: { 'Retry-After': '600' } }),
      });
      open('/sign-in');
      send();
      await screen.findByRole('heading', { level: 1, name: words.twoFactor.title }, WAIT);
      const main = screen.getByRole('main');
      expect(main.querySelectorAll('a')).toHaveLength(0);

      fireEvent.click(screen.getByRole('button', { name: words.twoFactor.useRecovery }));
      expect(main.querySelectorAll('a')).toHaveLength(0);

      fireEvent.click(screen.getByRole('button', { name: words.twoFactor.useApp }));
      fireEvent.change(screen.getByRole('textbox'), { target: { value: '000000' } });
      fireEvent.submit(field('code')!.form!);
      await screen.findByText(words.twoFactor.pausedTitle, undefined, WAIT);
      expect(screen.queryByText(words.twoFactor.notYou)).toBeNull();
      expect(main.querySelectorAll('a')).toHaveLength(0);
      expect(screen.getByRole('button', { name: words.twoFactor.useRecovery })).toBeDefined();
    },
  );
});
