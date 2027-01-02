import i18next from 'i18next';
import { type ReactNode, useState } from 'react';
import { Link } from 'react-router';

import { Brand } from '../components/Brand.tsx';
import { LanguageMenu } from '../components/LanguageMenu.tsx';
import { AppleMark, GoogleMark } from '../components/ProviderSignIn.tsx';
import { offButton } from '../offButton.ts';
import { type LegalLang, legalPath, legalWords } from './legal.ts';
import { continueWith, LINKED, type Provider, providerNames } from './providerOnly.ts';
import { SAMPLE } from './rules.ts';

/** The board's page: the lockup and the header's right end, the form's column, the footer, and the way back under it. */
export function BoardPage({
  children,
  end = <NewHere />,
  back,
  controls,
  tall = false,
  language,
  onLanguage,
}: {
  children: ReactNode;
  /** The header's right end; null leaves it empty. */
  end?: ReactNode;
  /** GOV.UK's back link, above the step line, where the board draws one. */
  back?: { to: string; state?: unknown };
  /** Demo-only switches, under the page with the way back. */
  controls?: ReactNode;
  /** Sits higher and tighter, for the board's tallest page. */
  tall?: boolean;
  /** The language the page's words are in, on a page that follows the footer's choice. */
  language?: LegalLang;
  onLanguage?: (language: LegalLang) => void;
}) {
  const [named, setNamed] = useState('en');

  return (
    <div className="demo-page" lang={language}>
      <header className="demo-page-header">
        <Brand lockup />
        {end != null && <div className="demo-page-new">{end}</div>}
      </header>
      <main
        id="content"
        className={['demo-page-main', back != null && 'demo-backed', tall && 'demo-tall']
          .filter(Boolean)
          .join(' ')}
      >
        <section className="demo-column">
          {back != null && (
            <Link className="demo-back" to={back.to} state={back.state}>
              <svg
                aria-hidden="true"
                width="14"
                height="14"
                viewBox="0 0 24 24"
                className="demo-chevron"
              >
                <path d="M15 5l-7 7 7 7" />
              </svg>
              Back
            </Link>
          )}
          {children}
        </section>
      </main>
      {/* Without `onLanguage`, choosing renames the button only: that page's words stay English. */}
      <PageFooter
        language={language ?? named}
        {...(language != null && { shown: language })}
        onChoose={(code) => (onLanguage == null ? setNamed(code) : onLanguage(code as LegalLang))}
      />
      <div className="demo-way-in" lang="en">
        {controls}
        <Link className="link-button" to="/demo">
          All states in the demo
        </Link>
      </div>
    </div>
  );
}

/** Every signed-out page's footer: the copyright, Terms, Privacy and the language, in that order (sc-28982); `refund` puts Refund policy after Privacy, on Pricing and the three policies, never on an account page (sc-201508). */
export function PageFooter({
  language,
  onChoose,
  shown = 'en',
  refund = false,
}: {
  language: string;
  onChoose: (code: string) => void;
  /** The language the page's words are in, which the links keep. */
  shown?: LegalLang;
  refund?: boolean;
}) {
  const words = legalWords(shown);

  return (
    <footer className="demo-page-footer">
      <span>© 2026 Soirely</span>
      <nav className="demo-page-links" aria-label="Legal and language">
        <Link className="link-button demo-link" to={legalPath('terms', shown)}>
          {words.terms}
        </Link>
        <Link className="link-button demo-link" to={legalPath('privacy', shown)}>
          {words.privacy}
        </Link>
        {refund && (
          <Link className="link-button demo-link" to={legalPath('refund-policy', shown)}>
            {words['refund-policy']}
          </Link>
        )}
        <LanguageMenu current={language} onChoose={onChoose} />
      </nav>
    </footer>
  );
}

export function NewHere({ language = 'en' }: { language?: LegalLang }) {
  const t = i18next.getFixedT(language);

  return (
    <>
      <span>{t('auth.newTo')}</span>
      <Link className="button demo-dense" to="/demo/create-account">
        {t('signIn.createAccount')}
      </Link>
    </>
  );
}

export function HaveAccount({ question = 'Already have an account?' }: { question?: string }) {
  return (
    <>
      <span>{question}</span>
      <Link className="button demo-dense" to="/demo/sign-in">
        Sign in
      </Link>
    </>
  );
}

/** From the email code on: who is signed in, where desktop pages keep the account. */
export function SignedInAs({ email = SAMPLE.email }: { email?: string }) {
  return (
    <>
      <span>{email}</span>
      <Link className="button demo-dense" to="/demo/sign-in?state=signed-out">
        Sign out
      </Link>
    </>
  );
}

export function Tick({ size = 14 }: { size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" className="demo-tick">
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  );
}

/** Google, then Apple, `only` the ones an account has linked, as the product's `ProviderSignIn only` draws them. Apple is white with its outline beside Google, or black in a column of its own (sc-94849). */
export function Providers({
  busy,
  onChoose,
  only = LINKED.both,
  apple = 'white',
  className = 'demo-providers',
  buttonClassName = 'demo-wide',
  label,
}: {
  busy: boolean;
  onChoose: (name: string) => void;
  only?: readonly Provider[];
  apple?: 'white' | 'black';
  className?: string;
  buttonClassName?: string;
  /** The button's words in another language than the demo's English. */
  label?: (name: string) => string;
}) {
  return (
    <div className={className}>
      {only.includes('google') && (
        <button
          className={`button button-google ${buttonClassName}`}
          type="button"
          aria-busy={busy || undefined}
          {...offButton(busy, { dim: false })}
          onClick={() => onChoose(providerNames(['google']))}
        >
          <GoogleMark />
          <span>{label?.('Google') ?? continueWith('google')}</span>
        </button>
      )}
      {only.includes('apple') && (
        <button
          className={`button ${apple === 'white' ? 'demo-apple' : 'button-apple'} ${buttonClassName}`}
          type="button"
          aria-busy={busy || undefined}
          {...offButton(busy, { dim: false })}
          onClick={() => onChoose(providerNames(['apple']))}
        >
          <AppleMark onLight={apple === 'white'} />
          <span>{label?.('Apple') ?? continueWith('apple')}</span>
        </button>
      )}
    </div>
  );
}

export function OrLine({ words = 'or' }: { words?: string }) {
  return (
    <div className="auth-or">
      <span className="auth-or-rule" />
      <span>{words}</span>
      <span className="auth-or-rule" />
    </div>
  );
}
