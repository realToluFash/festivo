import type { CueTexts } from '@soirely/api-client';
import { act, fireEvent, render, screen } from '@testing-library/react';
import i18next from 'i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { setLanguage } from '../i18n/index.ts';
import { TextMeCard } from '../routes/cue/TextMeCard.tsx';
import { routes } from '../routes/index.tsx';
import { __setSessionState } from '../session.ts';
import { tokens } from '../tokens.ts';

const NAME = 'Privacy, opens in a new tab';

const LINK = {
  state: 'open',
  event: { name: 'Joana & Rui’s wedding' },
  job: 'Bar and drinks',
  mobile: { countryCode: 'PT', lastDigits: '4512' },
  reader: null,
  name: null,
  signedOutAt: null,
  timeZone: null,
};

const OPENED = {
  role: 'can_check_in',
  jobLabel: null,
  event: {
    id: 'ev_1',
    name: 'Joana & Rui’s wedding',
    startsAt: '2030-11-14T15:00:00+00:00',
    endsAt: '2030-11-14T23:30:00+00:00',
    timeZone: 'Europe/Lisbon',
    organisation: 'Lumen Feiras',
    country: 'PT',
  },
  standing: null,
};

const TEXTS: CueTexts = {
  cues: [{ id: 'it_1', title: 'Welcome', startsAt: '2027-03-06T19:40:00+01:00', text: null }],
  running: false,
  country: 'NG',
  host: 'Ìrè Events',
  on: null,
  code: null,
  refused: null,
  preview: false,
};

let asked: string[];

beforeEach(() => {
  asked = [];
  tokens.clear();
  __setSessionState({ status: 'signedOut', ended: false });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const { pathname } = new URL(String(input));
    asked.push(`${init?.method ?? 'GET'} ${pathname}`);
    const body = pathname.endsWith('/staff-links/opened')
      ? LINK
      : pathname.includes('/door-codes/')
        ? OPENED
        : pathname.includes('/cue')
          ? { whatsAppFirst: true }
          : null;

    return new Response(JSON.stringify(body ?? { title: 'No', status: 401 }), {
      status: body == null ? 401 : 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });
});

afterEach(async () => {
  vi.restoreAllMocks();
  localStorage.clear();
  await i18next.changeLanguage('en');
});

const at = (path: string) => () =>
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);

const cues =
  (texts: CueTexts, press: string | null = null) =>
  () => {
    render(
      <TextMeCard
        askedAt={0}
        token="tok_tunde"
        texts={texts}
        at="2027-03-06T19:00:00+01:00"
        offline={false}
        onChanged={() => {}}
      />,
    );
    if (press != null) fireEvent.click(screen.getByRole('button', { name: press }));
  };

const ON: CueTexts = { ...TEXTS, on: { number: '+234 •••• 4567' } as CueTexts['on'] };

const PLACES: [string, () => unknown, string, string | null][] = [
  ['Confirm it’s you', at('/w/tok_ada'), 'Send code', 'Not your number?'],
  ['Enter a door code', at('/d'), 'Continue', null],
  ['the name and number', at('/d/Q7KM4XP2'), 'Send code', null],
  ['Your cues, before Text me', cues(TEXTS), 'Text me', null],
  ['Your cues, entering a number', cues(TEXTS, 'Text me'), 'Send code', 'Not now'],
  ['Your cues, changing it', cues(ON, 'Change number'), 'Send code', 'Keep +234 •••• 4567'],
];

describe('Privacy before staff and speakers give their details (sc-206779)', () => {
  it.each(PLACES)('on %s, comes straight after the main button', async (_, open, main, next) => {
    open();

    await screen.findByRole('button', { name: main });
    const link = screen.getByRole('link', { name: NAME });
    expect(link.textContent).toBe('Privacy');
    expect(link.previousElementSibling).toBe(screen.getByRole('button', { name: main }));
    if (next == null) expect(link.nextElementSibling).toBeNull();
    else expect(link.nextElementSibling).toBe(screen.getByRole('button', { name: next }));
  });

  it.each(PLACES)('on %s, carries only the language, no opener, no referrer', async (_, open) => {
    open();

    const link = await screen.findByRole('link', { name: NAME });
    expect(link.getAttribute('href')).toBe('/privacy?lang=en');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it.each([
    ['es', 'Privacidad'],
    ['fr', 'Confidentialité'],
    ['pt', 'Privacidade'],
  ] as const)('follows the page into %s', async (lang, word) => {
    at('/d')();
    await screen.findByRole('link', { name: NAME });

    await act(() => setLanguage(lang));

    const link = screen.getByRole('link', { name: i18next.t('legal.privacyNewTab') });
    expect(link.textContent).toBe(word);
    expect(link.getAttribute('aria-label')).not.toBe(NAME);
    expect(link.getAttribute('href')).toBe(`/privacy?lang=${lang}`);
  });

  it('submits nothing, checks nothing and keeps what was typed', async () => {
    at('/d/Q7KM4XP2')();
    const field = (await screen.findByLabelText('Your name')) as HTMLInputElement;
    const link = screen.getByRole('link', { name: NAME });
    fireEvent.change(field, { target: { value: 'Kemi Okafor' } });
    const before = asked.length;

    fireEvent.click(link);

    expect(field.value).toBe('Kemi Okafor');
    expect(field.getAttribute('aria-invalid')).toBe('false');
    expect(asked).toHaveLength(before);
  });
});
