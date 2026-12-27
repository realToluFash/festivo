import i18next from 'i18next';
import { type ReactNode, useState } from 'react';
import { I18nextProvider } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';

import { Brand } from '../components/Brand.tsx';
import { SignupClosedContent } from '../components/SignupClosedContent.tsx';
import { PageFooter } from './BoardPage.tsx';
import { legalLang, sampleLang } from './legal.ts';
import { type PricingLang, SUPPORT, pageLangOf } from './pricing.ts';
import { previewSignInPath } from './previewSignIn.ts';
import { pricingFromClosed } from './signUpClosed.ts';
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

  return (
    <div className="demo-page" lang={lang}>
      <header className="demo-page-header">
        <Brand lockup />
        <div className="demo-page-new">
          <span>{t('register.haveAccount')}</span>
          <Link className="button demo-dense closed-sign-in" to={previewSignInPath(lang)}>
            {t('public.signIn')}
          </Link>
        </div>
      </header>
      <main id="content" className="demo-page-main">
        <section className="demo-column">
          <BoardLanguage key={lang} lang={lang}>
            <SignupClosedContent pricing={pricingFromClosed(lang)} address={SUPPORT} />
          </BoardLanguage>
        </section>
      </main>
      <BoardLanguage key={lang} lang={lang}>
        <PageFooter
          language={lang}
          onChoose={(code) => setLang(legalLang(code))}
          shown={sampleLang(lang)}
        />
      </BoardLanguage>
      <div className="demo-way-in">
        <Link className="link-button" to="/demo">
          All states in the demo
        </Link>
      </div>
    </div>
  );
}

function BoardLanguage({ lang, children }: { lang: PricingLang; children: ReactNode }) {
  const [local] = useState(() => i18next.cloneInstance({ lng: lang }));

  return <I18nextProvider i18n={local}>{children}</I18nextProvider>;
}
