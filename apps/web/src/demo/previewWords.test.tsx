import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import en from '../i18n/locales/en.json';
import es from '../i18n/locales/es.json';
import fr from '../i18n/locales/fr.json';
import pt from '../i18n/locales/pt.json';
import { routes } from '../routes/index.tsx';
import { atWideWidth } from '../test-widths.ts';
import { PREVIEW_WRONG } from './previewWords.ts';
import { SAMPLE } from './rules.ts';

const CATALOGUES = { en, es, fr, pt };
const LANGS = ['en', 'es', 'fr', 'pt'] as const;
const RESET = /reset|restabl|réinitialis|repon/iu;
const WAIT = { timeout: 3000 };
const tested = config();

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  atWideWidth();
});

afterEach(() => {
  cleanup();
  __setConfig(tested);
});

const FLOWS = LANGS.flatMap((lang) => {
  const words = CATALOGUES[lang];
  const lines = PREVIEW_WRONG[lang];

  return [
    {
      path: `security?state=previewChangeWrong&lang=${lang}`,
      title: words.passwordCard.change,
      field: words.passwordCard.current,
      line: lines['passwordCard.wrongCurrent'],
      today: words.passwordCard.wrongCurrent,
    },
    {
      path: `security?state=previewConfirmWrong&lang=${lang}`,
      title: words.waysCard.proveTitle,
      field: words.waysCard.yourPassword,
      line: lines['waysCard.passwordWrong'],
      today: words.waysCard.passwordWrong,
    },
    {
      path: `security?state=previewEverywhereWrong&lang=${lang}`,
      title: words.waysCard.proveTitle,
      field: words.waysCard.yourPassword,
      line: lines['waysCard.passwordWrong'],
      today: words.waysCard.passwordWrong,
    },
    {
      path: `general?state=previewTransferWrong&lang=${lang}`,
      title: words.ownership.transfer,
      field: words.ownership.password,
      line: lines['ownership.passwordWrong'],
      today: words.ownership.passwordWrong,
    },
  ];
});

async function open(path: string): Promise<HTMLElement> {
  const router = createMemoryRouter(routes, { initialEntries: [`/demo/settings/${path}`] });
  render(<RouterProvider router={router} />);

  return screen.findByRole('dialog', undefined, WAIT);
}

describe('a wrong password while the site is in preview (sc-202137)', () => {
  it.each(FLOWS)('offers another try and no reset at $path', async (flow) => {
    const dialog = await open(flow.path);
    await within(dialog).findByText(flow.line, undefined, WAIT);

    expect(within(dialog).getByRole('heading', { level: 2, name: flow.title })).toBeTruthy();
    expect(document.activeElement).toBe(within(dialog).getByLabelText(flow.field));
    expect(flow.today).toMatch(RESET);
    expect(dialog.textContent).not.toMatch(RESET);
  });

  it.each([
    { path: 'security?state=previewConfirmWrong', verb: 'Continue', done: /^Apple is linked/u },
    {
      path: 'security?state=previewEverywhereWrong',
      verb: 'Continue',
      done: /other devices are signed out/u,
    },
  ])('goes through with the right password at $path', async ({ path, verb, done }) => {
    const dialog = await open(path);
    await within(dialog).findByText(PREVIEW_WRONG.en['waysCard.passwordWrong'], undefined, WAIT);
    fireEvent.change(within(dialog).getByLabelText('Your password'), {
      target: { value: SAMPLE.password },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: verb }));

    expect(await screen.findByText(done, undefined, WAIT)).toBeTruthy();
  });

  it('transfers with the right password and code after a wrong one', async () => {
    const dialog = await open('general?state=previewTransferWrong');
    fireEvent.change(within(dialog).getByLabelText('Your password'), {
      target: { value: SAMPLE.password },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Transfer' }));
    fireEvent.change(await within(dialog).findByLabelText('Code', undefined, WAIT), {
      target: { value: SAMPLE.authenticator },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Transfer' }));

    expect(await screen.findByText(/is now the owner$/u, undefined, WAIT)).toBeTruthy();
  });
});
