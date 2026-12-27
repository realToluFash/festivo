import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';

import { chooseLanguage } from '../accountLanguage.ts';
import { DemoLink } from '../demo/DemoEntry.tsx';
import { currentLocale } from '../i18n/index.ts';
import { useRegistrationSource, withRegistrationSource } from '../registrationSource.ts';
import { useSessionState } from '../session.ts';
import { Brand } from './Brand.tsx';
import { LanguageMenu } from './LanguageMenu.tsx';
import { HaveAccount } from './Onboarding.tsx';

/** Every signed-out page's frame; `bare` drops the card, as sign-in does, and `wide` widens its column to a page's, as Pricing's; `end` replaces the header's right end; `lang` is kept on the footer's policy links while the page still shows it; `refund` adds Refund policy after Privacy, on Pricing and the policies, never on an account page (sc-201508). */
export function AuthPage({
  bare = false,
  wide = false,
  end,
  lang,
  refund = false,
  children,
}: {
  bare?: boolean;
  wide?: boolean;
  end?: ReactNode;
  lang?: string | undefined;
  refund?: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const source = useRegistrationSource();
  const status = useSessionState().status;
  const signedIn = status === 'signedIn';
  const kept = lang === undefined || currentLocale() !== lang ? '' : `?lang=${lang}`;

  return (
    <div className={bare ? 'auth auth-bare' : 'auth'}>
      <header className="auth-header">
        <Brand lockup />
        {end !== undefined
          ? end
          : !signedIn &&
            status !== 'checking' &&
            status !== 'unreachable' &&
            (pathname === '/register' ? (
              <HaveAccount />
            ) : (
              <div className="auth-new">
                <span>{t('auth.newTo')}</span>
                <Link
                  className="button auth-new-button"
                  to={withRegistrationSource('/register', source)}
                >
                  {t('signIn.createAccount')}
                </Link>
              </div>
            ))}
      </header>

      <main id="content" className="auth-main">
        <section
          className={bare ? (wide ? 'auth-column auth-column-wide' : 'auth-column') : 'auth-card'}
        >
          {children}
        </section>
      </main>

      <footer className="auth-footer">
        <span>{t('auth.copyright', { year: new Date().getFullYear() })}</span>
        <nav className="auth-footer-links" aria-label={t('legal.footerLinks')}>
          <Link className="link-button auth-footer-link" to={`/terms${kept}`}>
            {t('legal.terms')}
          </Link>
          <Link className="link-button auth-footer-link" to={`/privacy${kept}`}>
            {t('legal.privacy')}
          </Link>
          {refund && (
            <Link className="link-button auth-footer-link" to={`/refund-policy${kept}`}>
              {t('legal.refund')}
            </Link>
          )}
          <LanguageMenu
            current={currentLocale()}
            onChoose={(code) => void chooseLanguage(code, signedIn)}
          />
        </nav>
      </footer>

      <DemoLink />
    </div>
  );
}
