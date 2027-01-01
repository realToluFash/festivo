import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18next from 'i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { setLanguage } from '../../i18n/index.ts';
import { __setSessionState, restoreSession, type Session } from '../../session.ts';
import { routes } from '../index.tsx';

function openRouter(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });

  return { router, ...render(<RouterProvider router={router} />) };
}

const open = (path: string) => openRouter(path);

function footer(): HTMLElement {
  return screen.getByRole('contentinfo');
}

afterEach(async () => {
  await act(() => setLanguage('en'));
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('Terms and Privacy before their documents are published (sc-150305)', () => {
  it('opens /terms signed out with its heading and the one line, and nothing else', async () => {
    __setSessionState({ status: 'signedOut', ended: false });
    open('/terms');

    const heading = await screen.findByRole('heading', { level: 1, name: 'Terms' });
    const article = heading.closest('article');

    expect(article?.textContent).toBe('TermsSoirely’s Terms are not published yet.');
    expect(screen.getByRole('link', { name: 'Create an account' })).toBeDefined();
    await waitFor(() => expect(document.title).toBe('Terms – Soirely'));
  });

  it('opens /privacy with its own heading, line and tab title', async () => {
    __setSessionState({ status: 'signedOut', ended: false });
    open('/privacy');

    const heading = await screen.findByRole('heading', { level: 1, name: 'Privacy' });

    expect(heading.closest('article')?.textContent).toBe(
      'PrivacySoirely’s Privacy notice is not published yet.',
    );
    await waitFor(() => expect(document.title).toBe('Privacy – Soirely'));
  });

  it('opens /refund-policy signed out with its own heading, line and tab title (sc-201508)', async () => {
    __setSessionState({ status: 'signedOut', ended: false });
    open('/refund-policy');

    const heading = await screen.findByRole('heading', { level: 1, name: 'Refund policy' });

    expect(heading.closest('article')?.textContent).toBe(
      'Refund policySoirely’s Refund policy is not published yet.',
    );
    await waitFor(() => expect(document.title).toBe('Refund policy – Soirely'));
  });

  it('stays on Refund policy when the reader changes the language', async () => {
    __setSessionState({ status: 'signedOut', ended: false });
    const { router } = openRouter('/refund-policy?lang=fr');
    await waitFor(() => expect(i18next.resolvedLanguage).toBe('fr'));

    fireEvent.click(within(footer()).getByRole('button', { name: /Français/u }));
    fireEvent.click(await screen.findByRole('menuitemradio', { name: /Español/u }));

    await waitFor(() => expect(i18next.resolvedLanguage).toBe('es'));
    expect(router.state.location.pathname).toBe('/refund-policy');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(i18next.t('legal.refund'));
  });

  it('stays on the page signed in, without "New to Soirely?" or Create an account', async () => {
    __setSessionState({ status: 'signedIn', session: { organisations: [] } as unknown as Session });
    const { container } = open('/terms');

    await screen.findByRole('heading', { level: 1, name: 'Terms' });

    expect(screen.queryByRole('link', { name: 'Create an account' })).toBeNull();
    expect(container.textContent).not.toMatch('New to Soirely?');
    expect(screen.queryByRole('heading', { name: 'Sign in' })).toBeNull();
  });

  it('shows the language a lang in the address asks for over the browser’s', async () => {
    __setSessionState({ status: 'signedOut', ended: false });
    open('/privacy?lang=fr-CA');

    await waitFor(() => expect(i18next.resolvedLanguage).toBe('fr'));
  });

  it('keeps the reader’s language for a lang Soirely does not offer', async () => {
    await act(() => setLanguage('fr'));
    __setSessionState({ status: 'signedOut', ended: false });
    open('/terms?lang=de');

    await screen.findByRole('heading', { level: 1, name: 'Conditions' });
    expect(i18next.resolvedLanguage).toBe('fr');
    expect(within(footer()).getByRole('link', { name: 'Conditions' }).getAttribute('href')).toBe(
      '/terms',
    );
  });

  it('keeps the lang in the address on the footer’s links, so Privacy still reads French', async () => {
    __setSessionState({ status: 'signedOut', ended: false });
    open('/terms?lang=fr');
    await waitFor(() => expect(i18next.resolvedLanguage).toBe('fr'));

    const privacy = within(footer()).getByRole('link', { name: 'Confidentialité' });
    expect(privacy.getAttribute('href')).toBe('/privacy?lang=fr');
    fireEvent.click(privacy);

    await screen.findByRole('heading', { level: 1, name: 'Confidentialité' });
    expect(i18next.resolvedLanguage).toBe('fr');
  });

  it('drops the lang from the footer’s links once the reader chooses another language', async () => {
    __setSessionState({ status: 'signedOut', ended: false });
    open('/terms?lang=fr');
    await waitFor(() => expect(i18next.resolvedLanguage).toBe('fr'));

    fireEvent.click(within(footer()).getByRole('button', { name: /Français/u }));
    fireEvent.click(await screen.findByRole('menuitemradio', { name: /Español/u }));
    await waitFor(() => expect(i18next.resolvedLanguage).toBe('es'));

    expect(within(footer()).getByRole('link', { name: 'Privacidad' }).getAttribute('href')).toBe(
      '/privacy',
    );
  });
});

describe('The signed-out footer (sc-150305)', () => {
  it('reads © Soirely, Terms, Privacy and the language, in that order', () => {
    __setSessionState({ status: 'signedOut', ended: false });
    open('/sign-in');

    expect(screen.getByRole('navigation', { name: 'Legal and language' })).toBe(
      footer().querySelector('nav'),
    );
    const parts = [...footer().querySelectorAll('a, button')].map((part) =>
      part.textContent?.trim(),
    );

    expect(footer().textContent).toMatch(/^© \d{4} Soirely/);
    expect(parts.slice(0, 2)).toEqual(['Terms', 'Privacy']);
    expect(parts).toHaveLength(3);
  });

  it('opens Terms in the same tab, and Privacy from there', async () => {
    __setSessionState({ status: 'signedOut', ended: false });
    open('/register');

    const terms = within(footer()).getByRole('link', { name: 'Terms' });
    expect(terms.getAttribute('target')).toBeNull();
    fireEvent.click(terms);
    await screen.findByRole('heading', { level: 1, name: 'Terms' });

    fireEvent.click(within(footer()).getByRole('link', { name: 'Privacy' }));
    await screen.findByRole('heading', { level: 1, name: 'Privacy' });
  });
});

describe('The three policies in the footers (sc-201508)', () => {
  const policies = () =>
    within(footer())
      .getAllByRole('link')
      .map((link) => [link.textContent, link.getAttribute('href'), link.getAttribute('target')]);

  it.each(['/terms', '/privacy', '/refund-policy', '/pricing'])(
    'reads Terms, Privacy, Refund policy on %s, each in the same tab',
    (path) => {
      vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise(() => {}));
      __setSessionState({ status: 'signedOut', ended: false });
      open(path);

      expect(policies()).toEqual([
        ['Terms', '/terms', null],
        ['Privacy', '/privacy', null],
        ['Refund policy', '/refund-policy', null],
      ]);
    },
  );

  it('keeps the lang in the address on Refund policy too', async () => {
    __setSessionState({ status: 'signedOut', ended: false });
    open('/terms?lang=fr');
    await waitFor(() => expect(i18next.resolvedLanguage).toBe('fr'));

    expect(policies().map(([, href]) => href)).toEqual([
      '/terms?lang=fr',
      '/privacy?lang=fr',
      '/refund-policy?lang=fr',
    ]);
  });

  it.each(['/sign-in', '/register', '/forgot-password'])('keeps two links on %s', (path) => {
    __setSessionState({ status: 'signedOut', ended: false });
    open(path);

    expect(policies().map(([name]) => name)).toEqual(['Terms', 'Privacy']);
  });
});

describe('Terms and Privacy opened by a page load (sc-150305)', () => {
  it('finds the session on a load signed in, and never offers Create an account', async () => {
    __setSessionState({ status: 'unknown' });
    let answer: (response: Response) => void = () => {};
    const account = new Promise<Response>((resolve) => (answer = resolve));
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
      new URL(String(input)).pathname === '/api/orgs'
        ? new Response(JSON.stringify({ organisations: [] }), { status: 200 })
        : account,
    );
    const { container } = open('/privacy');

    expect(container.textContent).not.toMatch('New to Soirely?');
    await screen.findByRole('heading', { level: 1, name: 'Privacy' });
    expect(screen.queryByRole('link', { name: 'Create an account' })).toBeNull();

    answer(
      new Response(
        JSON.stringify({
          id: 'acc_1',
          name: 'Ada Okonkwo',
          locale: null,
          verified: true,
          complete: true,
          userId: 'u1',
          needsOrganisation: false,
          hasPassword: true,
          emailAddresses: [{ id: 'a1', address: 'ada@example.com', verified: true, primary: true }],
          phoneNumbers: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    await act(() => restoreSession());

    expect(container.textContent).not.toMatch('New to Soirely?');
    expect(screen.getByRole('heading', { level: 1, name: 'Privacy' })).toBeDefined();
  });

  it('offers Create an account on a load signed out, once the API says so', async () => {
    __setSessionState({ status: 'unknown' });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ title: 'No.', status: 401 }), { status: 401 }),
    );
    open('/terms');

    expect(await screen.findByRole('link', { name: 'Create an account' })).toBeDefined();
  });
  it('keeps the lang in the address once a signed-in session lands in another language', async () => {
    __setSessionState({ status: 'unknown' });
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
      new URL(String(input)).pathname === '/api/orgs'
        ? new Response(JSON.stringify({ organisations: [] }), { status: 200 })
        : new Response(
            JSON.stringify({
              id: 'acc_1',
              name: 'Ada Okonkwo',
              locale: 'es',
              verified: true,
              complete: true,
              userId: 'u1',
              needsOrganisation: false,
              hasPassword: true,
              emailAddresses: [
                { id: 'a1', address: 'ada@example.com', verified: true, primary: true },
              ],
              phoneNumbers: [],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
    );
    open('/terms?lang=fr');

    await act(() => restoreSession());

    await waitFor(() => expect(i18next.resolvedLanguage).toBe('fr'));
  });
});
