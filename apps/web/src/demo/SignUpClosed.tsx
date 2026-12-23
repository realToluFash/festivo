import i18next from 'i18next';
import { useMemo, useState } from 'react';
import { I18nextProvider } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';

import { Brand } from '../components/Brand.tsx';
import { pageTitle, usePageTitle } from '../pageTitle.ts';
import { PageFooter } from './BoardPage.tsx';
import { legalLang, sampleLang } from './legal.ts';
import { type PricingLang, SUPPORT, pageLangOf } from './pricing.ts';
import { CLOSED_WORDS, pricingFromClosed } from './signUpClosed.ts';
import './signUpClosed.css';

/** /register while public sign-up is closed (sc-202137): why, Pricing, and an address for questions. It asks for nothing. */
export function SignUpClosed() {
  const [params] = useSearchParams();
  const lang = pageLangOf(params.get('state') ?? 'en');

  return <ClosedBoard key={lang} opening={lang} />;
}

function ClosedBoard({ opening }: { opening: PricingLang }) {
  const [lang, setLang] = useState(opening);
  const t = i18next.getFixedT(lang);
  const w = CLOSED_WORDS[lang];
  const local = useMemo(() => i18next.cloneInstance({ lng: lang }), [lang]);
  usePageTitle(pageTitle(t, [w.title]));

  return (
    <div className="demo-page" lang={lang}>
      <header className="demo-page-header">
        <Brand lockup />
        <div className="demo-page-new">
          <span>{t('register.haveAccount')}</span>
          <Link className="button demo-dense closed-sign-in" to="/demo/sign-in">
            {t('public.signIn')}
          </Link>
        </div>
      </header>
      <main id="content" className="demo-page-main">
        <section className="demo-column">
          <div className="demo-heading">
            <h1>{w.title}</h1>
            <p className="demo-muted">{w.body}</p>
          </div>
          <Link className="button button-primary demo-wide" to={pricingFromClosed(lang)}>
            {w.pricing}
          </Link>
          <p className="demo-muted closed-questions">
            {w.questions}{' '}
            <a className="closed-email" href={`mailto:${SUPPORT}`}>
              {SUPPORT}
            </a>
          </p>
        </section>
      </main>
      <I18nextProvider i18n={local}>
        <PageFooter
          language={lang}
          onChoose={(code) => setLang(legalLang(code))}
          shown={sampleLang(lang)}
        />
      </I18nextProvider>
      <div className="demo-way-in">
        <Link className="link-button" to="/demo">
          All states in the demo
        </Link>
      </div>
    </div>
  );
}
