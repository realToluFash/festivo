import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { Brand } from '../components/Brand.tsx';
import { LanguagePicker } from '../components/LanguagePicker.tsx';
import { usePageTitle } from '../pageTitle.ts';
import { PRICING_PATH, PRICING_WORDS, pricingLang } from './pricing.ts';

/** The front page (/) as Home.tsx draws it, with Pricing beside Sign in (sc-131639). Signed in it is the same page: / does not read the session. */
export function FrontPricing() {
  const { t, i18n } = useTranslation();
  usePageTitle(t('app.name'));

  return (
    <div className="front">
      <header className="front-header">
        <Brand />
        <LanguagePicker pill />
        <Link className="link-button" to={PRICING_PATH}>
          {PRICING_WORDS[pricingLang(i18n.resolvedLanguage ?? i18n.language)].pricing}
        </Link>
        <Link className="button" to="/demo/sign-in">
          {t('public.signIn')}
        </Link>
      </header>
      <main id="content" className="front-main">
        <h1>{t('public.tagline')}</h1>
        <p>{t('public.body')}</p>
        <Link className="button button-primary" to="/demo/create-account">
          {t('public.getStarted')}
        </Link>
      </main>
      <footer className="front-footer">
        <Link className="link-button link-button-quiet" to="/status">
          {t('status.title')}
        </Link>
      </footer>
    </div>
  );
}
