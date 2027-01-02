import { LOCALES } from '@soirely/domain';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import i18next from 'i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { PRIYA, alreadyMember } from './members.ts';

const tested = config();

function at(path: string): void {
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);
}

function choose(nativeName: string): void {
  const footer = within(screen.getByRole('contentinfo'));
  fireEvent.click(footer.getByRole('button'));
  fireEvent.click(
    footer.getByText(nativeName, { selector: '[role^="menuitem"] *, [role^="menuitem"]' }),
  );
}

beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
afterEach(() => {
  __setConfig(tested);
  vi.useRealTimers();
});

describe('Sign in’s errors in the language chosen (sc-190501)', () => {
  it.each(LOCALES.filter(({ code }) => code !== 'en'))(
    'refuses and corrects in $name, and a line already shown follows the choice',
    async ({ code, nativeName }) => {
      const t = i18next.getFixedT(code);
      at('/demo/sign-in');
      await screen.findByRole('heading', { level: 1, name: 'Sign in' });
      fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
      expect(screen.getByText('Enter your email address.')).toBeDefined();
      for (const id of ['email-line', 'password-line'])
        expect(document.getElementById(id)?.querySelector('svg')).not.toBeNull();

      choose(nativeName);
      expect(screen.queryByText('Enter your email address.')).toBeNull();
      expect(screen.getByText(t('forms.emailBlank'))).toBeDefined();
      expect(screen.getByText(t('signIn.passwordBlank'))).toBeDefined();

      const email = screen.getByLabelText(t('signIn.email'));
      fireEvent.change(email, { target: { value: 'folake@' } });
      expect(screen.queryByText(t('forms.emailBlank'))).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: t('signIn.submit') }));
      expect(screen.getByText(t('forms.emailShape'))).toBeDefined();
      expect(document.activeElement).toBe(email);

      fireEvent.change(email, { target: { value: 'folake@ire.events' } });
      fireEvent.blur(email);
      expect(screen.queryByText(t('forms.emailShape'))).toBeNull();
    },
  );
});

describe('Single sign-on in the language chosen (sc-190501)', () => {
  const names = { organisation: 'Ire Events', provider: 'Okta' };

  it.each(LOCALES.filter(({ code }) => code !== 'en'))(
    'hands over in $name, and marks the demo’s own note as English',
    async ({ code, nativeName }) => {
      const t = i18next.getFixedT(code);
      at('/demo/sign-in?state=sso_handoff');
      await screen.findByText('Ire Events signs in through Okta.');
      choose(nativeName);

      expect(screen.getByText(t('signIn.ssoLine', names))).toBeDefined();
      expect(screen.getByRole('button', { name: t('signIn.ssoAnother') })).toBeDefined();
      fireEvent.click(screen.getByRole('button', { name: t('signIn.ssoContinue', names) }));
      expect(screen.getByText(/^Demo: in the product/u).closest<HTMLElement>('[lang]')?.lang).toBe(
        'en',
      );
      expect(screen.getByText('Come back signed in').closest<HTMLElement>('[lang]')?.lang).toBe(
        'en',
      );
    },
  );

  it('refuses a password in French', async () => {
    const t = i18next.getFixedT('fr');
    at('/demo/sign-in?state=sso_required');
    await screen.findByText('Ire Events signs you in through Okta.');
    choose('Français');

    expect(screen.getByText(t('signIn.ssoNotice', names))).toBeDefined();
    expect(screen.getByRole('button', { name: t('signIn.ssoContinue', names) })).toBeDefined();
  });

  it('marks the notice with no translation as English', async () => {
    at('/demo/sign-in?state=being-deleted');
    await screen.findByText('This account is being deleted.');
    choose('Français');

    const notice = screen.getByText('This account is being deleted.');
    expect(notice.closest<HTMLElement>('[lang]')?.lang).toBe('en');
    expect(notice.closest<HTMLElement>('.demo-page')?.lang).toBe('fr');
  });
});

describe('Invite somebody, refused while the address is being replaced (sc-190501)', () => {
  async function sent(): Promise<HTMLElement> {
    at('/demo/settings/members?state=invite');
    const email = await screen.findByLabelText('Email');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.change(email, { target: { value: PRIYA } });
    fireEvent.click(screen.getByRole('button', { name: 'Send invitation' }));

    return email;
  }

  it('leaves the replacement unmarked', async () => {
    const email = await sent();
    fireEvent.change(email, { target: { value: 'chidi.okafor@gmail.com' } });
    await act(() => vi.advanceTimersByTimeAsync(2000));

    expect(email.getAttribute('aria-invalid')).not.toBe('true');
    expect(screen.queryByText(alreadyMember(PRIYA))).toBeNull();
    expect(screen.getByRole('button', { name: 'Send invitation' })).toBeDefined();
  });

  it('marks the address that was sent', async () => {
    const email = await sent();
    await act(() => vi.advanceTimersByTimeAsync(2000));

    expect(email.getAttribute('aria-invalid')).toBe('true');
    const line = screen.getByText(alreadyMember(PRIYA)).closest('p');
    expect(line?.querySelector('svg circle')).toBeNull();
    expect(line?.querySelector('svg path')).not.toBeNull();
    expect(email.getAttribute('aria-describedby')).toBe(line?.id);
  });
});
