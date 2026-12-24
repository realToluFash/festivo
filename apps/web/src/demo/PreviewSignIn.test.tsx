import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { atWideWidth } from '../test-widths.ts';
import { REFUSED, REVIEWER, previewResetPath, previewSignInPath } from './previewSignIn.ts';
import { CLOSED_WORDS } from './signUpClosed.ts';

const PAGES = [
  { lang: 'en', submit: 'Sign in', support: 'Questions? Email support@soirely.com' },
  {
    lang: 'es',
    submit: 'Iniciar sesión',
    support: '¿Alguna pregunta? Escriba a support@soirely.com',
  },
  {
    lang: 'fr',
    submit: 'Se connecter',
    support: 'Des questions ? Écrivez à support@soirely.com',
  },
  {
    lang: 'pt',
    submit: 'Iniciar sessão',
    support: 'Tem dúvidas? Escreva para support@soirely.com',
  },
] as const;
const tested = config();

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  atWideWidth();
});

afterEach(() => {
  cleanup();
  __setConfig(tested);
});

function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);

  return router;
}

const plain = (text: string | null | undefined) => (text ?? '').replace(/\s+/gu, ' ');

async function send(attempt: string, submit: string): Promise<void> {
  fireEvent.click(await screen.findByRole('button', { name: `Demo: fill in ${attempt}` }));
  fireEvent.click(screen.getByRole('button', { name: submit }));
}

describe('sign in while the site is in preview (sc-202137)', () => {
  it.each(PAGES)('refuses every attempt in the same words in $lang', async (page) => {
    const seen: string[] = [];

    for (const attempt of REFUSED) {
      const router = open(previewSignInPath(page.lang));
      await send(attempt.name, page.submit);
      const title = await screen.findByText(CLOSED_WORDS[page.lang].title, undefined, {
        timeout: 3000,
      });
      const notice = title.parentElement;

      expect(document.activeElement).toBe(notice);
      expect(router.state.location.pathname).toBe('/demo/preview-sign-in');
      expect(document.querySelectorAll('[aria-invalid="true"]')).toHaveLength(0);
      seen.push(plain(notice?.textContent));
      cleanup();
    }

    expect(new Set(seen)).toEqual(new Set([CLOSED_WORDS[page.lang].title + page.support]));
  });

  it('keeps focus on the refusal when the next try is refused too', async () => {
    open(previewSignInPath('en', 'refused'));
    await send(REFUSED[1]!.name, 'Sign in');

    await waitFor(
      () =>
        expect(document.activeElement).toBe(screen.getByText(CLOSED_WORDS.en.title).parentElement),
      { timeout: 3000 },
    );
  });

  it('lets the prepared reviewer in', async () => {
    const router = open(previewSignInPath());
    await send(REVIEWER.name, 'Sign in');

    await waitFor(() => expect(router.state.location.pathname).toBe('/demo/today'), {
      timeout: 3000,
    });
  });

  it.each(PAGES)('refuses an account Google or Apple brings back in $lang', async (page) => {
    for (const provider of ['Google', 'Apple']) {
      const router = open(previewSignInPath(page.lang));
      fireEvent.click(await screen.findByRole('button', { name: page.submit }));
      expect(document.querySelectorAll('[aria-invalid="true"]')).toHaveLength(2);
      fireEvent.click(screen.getByRole('button', { name: `Demo: fill in ${REFUSED[1]!.name}` }));
      fireEvent.click(screen.getByRole('button', { name: new RegExp(provider, 'u') }));
      const title = await screen.findByText(CLOSED_WORDS[page.lang].title, undefined, {
        timeout: 3000,
      });

      expect(document.activeElement).toBe(title.parentElement);
      expect(plain(title.parentElement?.textContent)).toBe(
        CLOSED_WORDS[page.lang].title + page.support,
      );
      expect(router.state.location.pathname).toBe('/demo/preview-sign-in');
      expect(document.querySelector<HTMLInputElement>('#email')?.value).toBe('');
      expect(document.querySelector<HTMLInputElement>('#password')?.value).toBe('');
      expect(document.querySelectorAll('[aria-invalid="true"]')).toHaveLength(0);
      cleanup();
    }
  });

  it.each([
    { as: 'nobody', lands: '/demo/sign-up-closed?state=fr' },
    { as: 'reviewer', lands: '/demo/today' },
  ])('takes $as from Google or Apple to $lands', async ({ as, lands }) => {
    for (const provider of ['Google', 'Apple']) {
      const router = open(previewSignInPath('fr'));
      fireEvent.change(await screen.findByRole('combobox'), { target: { value: as } });
      fireEvent.click(screen.getByRole('button', { name: new RegExp(provider, 'u') }));

      await waitFor(
        () => {
          const { pathname, search } = router.state.location;
          expect(pathname + search).toBe(lands);
        },
        { timeout: 3000 },
      );
      cleanup();
    }
  });

  it('opens on the refusal Google or Apple comes back to, with focus on it', async () => {
    open(previewSignInPath('en', 'provider-refused'));
    const title = await screen.findByText(CLOSED_WORDS.en.title);

    expect(document.activeElement).toBe(title.parentElement);
  });

  it('leads nowhere near a password reset, before or after a refusal', async () => {
    for (const state of [undefined, 'refused', 'provider-refused'] as const) {
      open(previewSignInPath('en', state));
      await screen.findByRole('heading', { level: 1, name: 'Sign in' });

      expect(screen.queryByText('Forgot your password?')).toBeNull();
      expect(screen.queryByText('Reset your password')).toBeNull();
      cleanup();
    }
  });

  it('keeps what was typed, and the refusal, when the language changes', async () => {
    open(previewSignInPath('en', 'refused'));
    fireEvent.click(await screen.findByRole('button', { name: /English/u }));
    fireEvent.click(await screen.findByRole('menuitemradio', { name: /Français/u }));

    await screen.findByText(CLOSED_WORDS.fr.title);
    expect(screen.getByRole('heading', { level: 1, name: 'Se connecter' })).toBeTruthy();
    expect(document.querySelector<HTMLInputElement>('#email')?.value).toBe(REFUSED[0]!.email);
    expect(document.querySelector<HTMLInputElement>('#password')?.value).toBe(REFUSED[0]!.password);
  });

  it.each(PAGES)('puts the explanation in place of the reset form in $lang', async (page) => {
    open(previewResetPath(page.lang));
    const title = CLOSED_WORDS[page.lang].title;
    const heading = await screen.findByRole('heading', { level: 1, name: title });
    const main = screen.getByRole('main');

    expect(document.activeElement).toBe(heading);
    expect(plain(main.textContent)).toBe(title + page.support);
    expect(main.querySelectorAll('form, input, button')).toHaveLength(0);
    expect(screen.getByRole('link', { name: 'support@soirely.com' }).getAttribute('href')).toBe(
      'mailto:support@soirely.com',
    );
    expect(screen.getByRole('link', { name: page.submit }).getAttribute('href')).toBe(
      previewSignInPath(page.lang),
    );
    await waitFor(() => expect(document.title).toBe(`${title} – Soirely`));
  });

  it.each(['/demo/front-page?state=fr&signUp=closed', '/demo/pricing?state=fr&signUp=closed'])(
    'is where Sign in leads from %s',
    async (path) => {
      open(path);
      const link = await screen.findByRole('link', { name: 'Se connecter' });

      expect(link.getAttribute('href')).toBe(previewSignInPath('fr'));
    },
  );
});
