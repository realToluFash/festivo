import { type ReactNode, useEffect, useLayoutEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet, useParams } from 'react-router';

import lockupUrl from '../../brand/lockup.svg';
import { holdScheme } from '../../colourScheme.ts';
import { LanguageMenu } from '../../components/LanguageMenu.tsx';
import { config } from '../../config.ts';
import { currentLocale, showLanguage } from '../../i18n/index.ts';
import { useSessionState } from '../../session.ts';
import { InvalidInvitation } from './InvalidInvitation.tsx';
import { chooseGuestLanguage, leaveGuestPage, useGuestLanguage } from './guestLanguage.ts';
import '../../components/desk.css';
import '../../components/eventsDesk.css';
import '../../components/EventsList.css';
import './guestPage.css';

/** Shape only: whether a token opens a guest is the API's answer. */
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{16,128}$/;

export function GuestLayout() {
  const { token } = useParams<{ token: string }>();
  const valid = token != null && TOKEN_SHAPE.test(token);

  return (
    <GuestShell token={valid ? token : null}>
      {valid ? <Outlet context={token} /> : <InvalidInvitation />}
    </GuestShell>
  );
}

/** The guest's shell, with no sign-in: a guest's link token saves the language chosen, and a page without one only shows it. */
export function GuestShell({ token, children }: { token: string | null; children: ReactNode }) {
  const { t } = useTranslation();
  const signedIn = useSessionState().status === 'signedIn';
  const { said } = useGuestLanguage();

  useLayoutEffect(() => holdScheme(config().scheme), []);
  useEffect(() => leaveGuestPage, []);

  return (
    <div className="guest-page desk">
      <meta name="robots" content="noindex, nofollow" />
      <meta name="referrer" content="no-referrer" />
      <header className="gp-header">
        <img className="gp-lockup" src={lockupUrl} alt={t('app.name')} />
        <LanguageMenu
          look="guest"
          current={currentLocale()}
          onChoose={(code) => {
            if (token != null) void chooseGuestLanguage(token, code, signedIn);
            else void showLanguage(code);
          }}
        />
      </header>
      <p className="visually-hidden" aria-live="polite" aria-atomic="true">
        {said > 0 && <span key={said}>{t('guest.languageSwitched')}</span>}
      </p>
      <main id="content" className="gp-main">
        {children}
      </main>
      <GuestFooter />
    </div>
  );
}

/** Terms and Privacy open in a new tab, so a guest's unsent answer or an opened share stays as it was; the address carries the shown language and never the page's token. */
function GuestFooter() {
  const { t } = useTranslation();
  const lang = currentLocale();

  return (
    <footer className="gp-footer">
      <span>{t('auth.copyright', { year: new Date().getFullYear() })}</span>
      <span className="gp-footer-links">
        <a
          href={`/terms?lang=${lang}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t('legal.termsNewTab')}
        >
          {t('legal.terms')}
        </a>
        <a
          href={`/privacy?lang=${lang}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t('legal.privacyNewTab')}
        >
          {t('legal.privacy')}
        </a>
      </span>
    </footer>
  );
}
