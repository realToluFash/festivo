import i18next from 'i18next';
import { type FormEvent, type ReactNode, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { I18nextProvider, Trans, useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { Brand } from '../components/Brand.tsx';
import { FieldError } from '../components/FieldError.tsx';
import { PasswordField } from '../components/PasswordField.tsx';
import '../components/signupClosed.css';
import { emailMessage, useFormChecks } from '../formChecks.ts';
import { offField } from '../offField.ts';
import { pageTitle, usePageTitle } from '../pageTitle.ts';
import { OrLine, PageFooter, Providers } from './BoardPage.tsx';
import { legalLang, sampleLang } from './legal.ts';
import { useBusy } from './parts.tsx';
import { REFUSED, REVIEWER, previewSignInPath, signsIn } from './previewSignIn.ts';
import { type PricingLang, SUPPORT, pageLangOf } from './pricing.ts';
import { closedPath } from './signUpClosed.ts';
import './signUpClosed.css';

export function PreviewSignIn() {
  const [params] = useSearchParams();
  const lang = pageLangOf(params.get('lang') ?? 'en');
  const refused = params.get('state') === 'refused';

  return (
    <PreviewPage key={`${lang}:${refused}`} opening={lang}>
      {(shown) => <SignInForm lang={shown} opensRefused={refused} />}
    </PreviewPage>
  );
}

export function PreviewReset() {
  const [params] = useSearchParams();
  const lang = pageLangOf(params.get('lang') ?? 'en');

  return (
    <PreviewPage key={lang} opening={lang}>
      {(shown) => <ResetClosed lang={shown} />}
    </PreviewPage>
  );
}

function PreviewPage({
  opening,
  children,
}: {
  opening: PricingLang;
  children: (lang: PricingLang) => ReactNode;
}) {
  const [lang, setLang] = useState(opening);
  const local = useMemo(() => i18next.cloneInstance({ lng: lang }), [lang]);

  return (
    <I18nextProvider i18n={local}>
      <div className="demo-page" lang={lang}>
        {children(lang)}
        <PageFooter
          language={lang}
          onChoose={(code) => setLang(legalLang(code))}
          shown={sampleLang(lang)}
        />
        <div className="demo-way-in">
          <Link className="link-button" to="/demo">
            All states in the demo
          </Link>
        </div>
      </div>
    </I18nextProvider>
  );
}

function PageHeader({ question, to, action }: { question: string; to: string; action: string }) {
  return (
    <header className="demo-page-header">
      <Brand lockup />
      <div className="demo-page-new">
        <span>{question}</span>
        <Link className="button demo-dense closed-sign-in" to={to}>
          {action}
        </Link>
      </div>
    </header>
  );
}

function SupportLine() {
  return (
    <p className="signup-closed-support">
      <Trans
        i18nKey="signupClosed.support"
        values={{ address: SUPPORT }}
        components={{ email: <a href={`mailto:${SUPPORT}`}>{SUPPORT}</a> }}
      />
    </p>
  );
}

function SignInForm({ lang, opensRefused }: { lang: PricingLang; opensRefused: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [email, setEmail] = useState(opensRefused ? REFUSED[0]!.email : '');
  const [password, setPassword] = useState(opensRefused ? REFUSED[0]!.password : '');
  const [refusals, setRefusals] = useState(0);
  const [refused, setRefused] = useState(opensRefused);
  const [busy, after] = useBusy();
  const notice = useRef<HTMLDivElement>(null);
  const checks = useFormChecks(
    ['email', 'password'] as const,
    (field, value) =>
      field === 'email' ? emailMessage(value, t) : value === '' ? t('signIn.passwordBlank') : null,
    (field) => document.getElementById(field)?.focus(),
  );

  useLayoutEffect(() => {
    if (refusals > 0) notice.current?.focus();
  }, [refusals]);

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (busy || !checks.passes({ email, password })) return;

    setRefused(false);
    after(() => {
      if (signsIn(email, password)) {
        void navigate('/demo/today');
        return;
      }

      setRefused(true);
      setRefusals((count) => count + 1);
    });
  }

  function change(field: 'email' | 'password', value: string): void {
    (field === 'email' ? setEmail : setPassword)(value);
    checks.edited(field, value);
  }

  return (
    <>
      <PageHeader
        question={t('auth.newTo')}
        to={closedPath(lang)}
        action={t('signIn.createAccount')}
      />
      <main id="content" className="demo-page-main">
        <section className="demo-column">
          <div className="demo-heading">
            <h1>{t('signIn.title')}</h1>
            {refused && (
              <div className="demo-notice" ref={notice} tabIndex={-1}>
                <p className="demo-notice-title">{t('signupClosed.title')}</p>
                <SupportLine />
              </div>
            )}
          </div>

          <form className="demo-form" noValidate onSubmit={submit}>
            <div className="demo-fields">
              <div
                className={
                  checks.errors.email == null ? 'demo-field' : 'demo-field demo-field-wrong'
                }
              >
                <label htmlFor="email">{t('signIn.email')}</label>
                <input
                  className="demo-input"
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  autoCorrect="off"
                  spellCheck={false}
                  value={email}
                  {...offField(busy)}
                  aria-invalid={checks.errors.email != null}
                  aria-describedby={checks.errors.email == null ? undefined : 'email-error'}
                  onBlur={(event) => checks.left('email', event.target.value)}
                  onChange={(event) => change('email', event.target.value)}
                />
                {checks.errors.email != null && (
                  <FieldError id="email-error" message={checks.errors.email} />
                )}
              </div>
              <div
                className={
                  checks.errors.password == null ? 'demo-field' : 'demo-field demo-field-wrong'
                }
              >
                <label htmlFor="password">{t('signIn.password')}</label>
                <PasswordField
                  id="password"
                  autoComplete="current-password"
                  value={password}
                  wrong={checks.errors.password != null}
                  disabled={busy}
                  submitting={busy}
                  describedBy={checks.errors.password == null ? undefined : 'password-error'}
                  onBlur={(value) => checks.left('password', value)}
                  onChange={(value) => change('password', value)}
                />
                {checks.errors.password != null && (
                  <FieldError id="password-error" message={checks.errors.password} />
                )}
              </div>
            </div>
            <button className="button button-primary demo-wide" type="submit" aria-busy={busy}>
              {busy ? t('signIn.submitting') : t('signIn.submit')}
            </button>
          </form>

          <OrLine words={t('signIn.or')} />
          <Providers
            busy={busy}
            label={(provider) => t('signIn.withGoogle', { provider })}
            onChoose={() => after(() => void navigate(closedPath(lang)))}
          />
        </section>
      </main>
      <div className="demo-way-in">
        {[REVIEWER, ...REFUSED].map((attempt) => (
          <button
            key={attempt.name}
            className="link-button"
            type="button"
            lang="en"
            onClick={() => {
              change('email', attempt.email);
              change('password', attempt.password);
            }}
          >
            Demo: fill in {attempt.name}
          </button>
        ))}
      </div>
    </>
  );
}

function ResetClosed({ lang }: { lang: PricingLang }) {
  const { t } = useTranslation();
  const heading = useRef<HTMLHeadingElement>(null);
  const title = t('signupClosed.title');
  usePageTitle(pageTitle(t, [title]));

  useLayoutEffect(() => heading.current?.focus(), []);

  return (
    <>
      <PageHeader
        question={t('register.haveAccount')}
        to={previewSignInPath(lang)}
        action={t('public.signIn')}
      />
      <main id="content" className="demo-page-main">
        <section className="demo-column">
          <div className="signup-closed-heading">
            <h1 tabIndex={-1} ref={heading}>
              {title}
            </h1>
            <SupportLine />
          </div>
        </section>
      </main>
    </>
  );
}
