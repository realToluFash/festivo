import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { atWideWidth } from '../test-widths.ts';
import { previewSignInPath } from './previewSignIn.ts';
import { CLOSED_WORDS, pricingFromClosed } from './signUpClosed.ts';

const LANGS = ['en', 'es', 'fr', 'pt'] as const;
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

const closedTitle = (lang: (typeof LANGS)[number]) =>
  screen.findByRole('heading', { level: 1, name: CLOSED_WORDS[lang].title });

describe('sign-up closed (sc-202137)', () => {
  it.each(LANGS)(
    'says why in %s, with Pricing, the address, Sign in and the policies',
    async (lang) => {
      open(`/demo/sign-up-closed?state=${lang}`);
      await closedTitle(lang);
      const main = within(screen.getByRole('main'));

      expect(
        main.getByRole('link', { name: CLOSED_WORDS[lang].pricing }).getAttribute('href'),
      ).toBe(pricingFromClosed(lang));
      expect(main.getByRole('link', { name: 'support@soirely.com' }).getAttribute('href')).toBe(
        'mailto:support@soirely.com',
      );
      const links = screen.getAllByRole('link').map((link) => link.getAttribute('href') ?? '');
      expect(links).toContain(previewSignInPath(lang));
      expect(links.some((to) => to.startsWith('/demo/terms'))).toBe(true);
      expect(links.some((to) => to.startsWith('/demo/privacy'))).toBe(true);
      await waitFor(() => expect(document.title).toBe(`${CLOSED_WORDS[lang].title} – Soirely`));
    },
  );

  it('asks for nothing: no field, no form, no date', async () => {
    open('/demo/sign-up-closed');
    await closedTitle('en');
    const main = screen.getByRole('main');

    expect(main.querySelectorAll('form, input, select, textarea')).toHaveLength(0);
    expect(main.textContent).not.toMatch(/\d/u);
  });

  it('is where the front page’s Get started leads, in the page’s language', async () => {
    open('/demo/front-page?state=fr&signUp=closed');
    const main = within(await screen.findByRole('main'));
    fireEvent.click(main.getByRole('link', { name: 'Commencer' }));

    await closedTitle('fr');
  });

  it.each([
    ['en', 'Pricing'],
    ['fr', 'Tarifs'],
  ] as const)(
    'stays closed from both of the front page’s Pricing links in %s',
    async (lang, name) => {
      open(`/demo/front-page?state=${lang}&signUp=closed`);
      await screen.findByRole('main');
      const links = screen.getAllByRole('link', { name });

      expect(links).toHaveLength(2);
      for (const link of links) expect(link.getAttribute('href')).toBe(pricingFromClosed(lang));
    },
  );

  it('is where every Get started on Pricing leads', async () => {
    open('/demo/pricing?state=gb&signUp=closed');
    const starts = await screen.findAllByRole('link', { name: 'Get started' });

    expect(starts).toHaveLength(3);
    for (const start of starts) expect(start.getAttribute('href')).toBe('/demo/sign-up-closed');
  });

  it.each(['Create account', 'Continue with Google', 'Continue with Apple'])(
    'takes the place of a form already open when %s is refused',
    async (name) => {
      const router = open('/demo/create-account?page=register&state=closed');
      fireEvent.click(await screen.findByRole('button', { name }));

      await waitFor(() => expect(router.state.location.pathname).toBe('/demo/sign-up-closed'), {
        timeout: 3000,
      });
      expect(router.state.historyAction).toBe('REPLACE');
    },
  );
});
