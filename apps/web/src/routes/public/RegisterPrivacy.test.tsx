import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18next from 'i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { setLanguage } from '../../i18n/index.ts';
import { cssRule, stylesheet } from '../../test-styles.ts';
import { routes } from '../index.tsx';

const PRIVACY = 'Privacy, opens in a new tab';
const LONG = 'lagos-evening-air';

let sent: string[];

beforeEach(() => {
  sent = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const call = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    sent.push(call);
    if (call !== 'POST /api/auth/register') throw new TypeError('Failed to fetch');

    return new Response(
      JSON.stringify({
        type: 'https://soirely.com/errors/validation_failed',
        title: 'No.',
        status: 422,
        violations: [{ propertyPath: 'password', message: 'No.', code: 'password_breached' }],
      }),
      { status: 422, headers: { 'Content-Type': 'application/problem+json' } },
    );
  });
});

afterEach(async () => {
  vi.restoreAllMocks();
  sessionStorage.clear();
  localStorage.clear();
  await i18next.changeLanguage('en');
});

function open() {
  const router = createMemoryRouter(routes, { initialEntries: ['/register'] });
  render(<RouterProvider router={router} />);

  return router;
}

const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
const typed = () => ['Full name', 'Email', 'Password'].map((label) => field(label).value);
const form = () => screen.getByLabelText('Full name').closest('form')!;
const privacy = () => within(form()).getByRole('link', { name: PRIVACY });
const submit = () => within(form()).getByRole('button', { name: 'Create account' });
const registrations = () => sent.filter((call) => call === 'POST /api/auth/register');

function type(password: string): void {
  fireEvent.change(field('Full name'), { target: { value: 'Folake Adeyemi' } });
  fireEvent.change(field('Email'), { target: { value: 'folake@ire.events' } });
  fireEvent.change(field('Password'), { target: { value: password } });
}

const STATES: [string, () => Promise<void> | void][] = [
  ['untouched', () => {}],
  [
    'sent blank',
    () => {
      fireEvent.click(submit());
      expect(field('Full name').getAttribute('aria-invalid')).toBe('true');
    },
  ],
  [
    'too short',
    () => {
      type('nine char');
      fireEvent.click(submit());
      expect(field('Password').getAttribute('aria-invalid')).toBe('true');
    },
  ],
  [
    'refused for a breached password',
    async () => {
      type(LONG);
      fireEvent.click(submit());
      await waitFor(() => expect(field('Password').getAttribute('aria-invalid')).toBe('true'));
    },
  ],
];

describe('Privacy on Create your account (sc-23907)', () => {
  it.each(STATES)('is in the form, straight before Create account, when %s', async (_, reach) => {
    open();
    await reach();

    expect(privacy().nextElementSibling).toBe(submit());
    expect(privacy().previousElementSibling?.contains(field('Password'))).toBe(true);
  });

  it('shows the new tab by a mark, and carries only the language, no opener, no referrer', () => {
    open();

    expect(privacy().textContent).toBe('Privacy');
    expect(privacy().querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    expect(privacy().getAttribute('href')).toBe('/privacy?lang=en');
    expect(privacy().getAttribute('target')).toBe('_blank');
    expect(privacy().getAttribute('rel')).toBe('noopener noreferrer');
  });

  it.each([
    ['es', 'Privacidad'],
    ['fr', 'Confidentialité'],
    ['pt', 'Privacidade'],
  ] as const)('follows the page into %s', async (lang, word) => {
    open();
    const link = privacy();

    await act(() => setLanguage(lang));

    expect(link.textContent).toBe(word);
    expect(link.getAttribute('aria-label')).toBe(i18next.t('legal.privacyNewTab'));
    expect(link.getAttribute('aria-label')).not.toBe(PRIVACY);
    expect(link.getAttribute('href')).toBe(`/privacy?lang=${lang}`);
  });

  it.each(STATES)('keeps the form as it was and sends nothing, when %s', async (_, reach) => {
    const router = open();
    await reach();
    const before = {
      typed: typed(),
      errors: screen.queryAllByRole('alert').map((alert) => alert.textContent),
      registrations: registrations().length,
    };

    fireEvent.click(privacy());

    expect(typed()).toEqual(before.typed);
    expect(screen.queryAllByRole('alert').map((alert) => alert.textContent)).toEqual(before.errors);
    expect(registrations()).toHaveLength(before.registrations);
    expect(router.state.location.pathname).toBe('/register');
  });

  it('leaves a partly filled form unchecked', () => {
    open();
    fireEvent.change(field('Full name'), { target: { value: 'Folake Adeyemi' } });

    fireEvent.click(privacy());

    expect(typed()).toEqual(['Folake Adeyemi', '', '']);
    expect(field('Email').getAttribute('aria-invalid')).toBe('false');
    expect(registrations()).toHaveLength(0);
  });

  it('leaves the footer its own Privacy, in the same tab', () => {
    open();
    const link = within(screen.getByRole('contentinfo')).getByRole('link', { name: 'Privacy' });

    expect(link.getAttribute('target')).toBeNull();
    expect(link.querySelector('svg')).toBeNull();
  });

  it('is 44 high where the signed-out column makes other links 24', () => {
    const sheet = stylesheet(`${import.meta.dirname}/../../components`, 'privacyLink.css');

    expect(cssRule('form > .link-button.form-privacy', sheet)).toContain(
      'min-height: var(--sizeHit);',
    );
  });
});
