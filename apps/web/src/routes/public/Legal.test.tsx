import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18next from 'i18next';
import { afterEach, describe, expect, it } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { setLanguage } from '../../i18n/index.ts';
import { __setSessionState, type Session } from '../../session.ts';
import { routes } from '../index.tsx';

function open(path: string) {
  return render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);
}

function footer(): HTMLElement {
  return screen.getByRole('contentinfo');
}

afterEach(async () => {
  await act(() => setLanguage('en'));
  localStorage.clear();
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

  it('keeps the browser’s language for a lang Soirely does not offer', async () => {
    __setSessionState({ status: 'signedOut', ended: false });
    open('/terms?lang=de');

    await screen.findByRole('heading', { level: 1, name: 'Terms' });
    expect(i18next.resolvedLanguage).toBe('en');
  });
});

describe('The signed-out footer (sc-150305)', () => {
  it('reads © Soirely, Terms, Privacy and the language, in that order', () => {
    __setSessionState({ status: 'signedOut', ended: false });
    open('/sign-in');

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
