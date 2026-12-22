import type { FoundingOffer } from '@soirely/api-client';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useRegistrationSource, withRegistrationSource } from '../../registrationSource.ts';

import { api } from '../../api.ts';
import { Brand } from '../../components/Brand.tsx';
import { LanguagePicker } from '../../components/LanguagePicker.tsx';
import { dateLocale, useShownLanguage } from '../../i18n/index.ts';
import { usePageTitle } from '../../pageTitle.ts';

import { FrontPageContent } from './FrontPageContent.tsx';
import { frontPageWords } from './frontPageWords.ts';
import {
  PRICES_WAIT_MS,
  SUPPORT,
  browserPricingCountry,
  isEnterpriseContract,
  lastStartWords,
} from './pricing.ts';
import { useActiveOffer } from './useActiveOffer.ts';

export function Home() {
  const { t } = useTranslation();
  const source = useRegistrationSource();

  const language = useShownLanguage();
  const [offer, setOffer] = useState<FoundingOffer | null>(null);
  const activeOffer = useActiveOffer(offer);
  usePageTitle(t('app.name'));

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), PRICES_WAIT_MS);

    api
      .publicPricing(browserPricingCountry(), controller.signal)
      .then((pricing) => {
        if (controller.signal.aborted) return;
        if (pricing.sold && pricing.plans.some(isEnterpriseContract)) setOffer(pricing.offer);
      })
      .catch(() => {})
      .finally(() => window.clearTimeout(timer));

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, []);

  return (
    <div className="front">
      <header className="front-header">
        <Brand />
        <LanguagePicker pill />
        <Link className="link-button" to={withRegistrationSource('/pricing', source)}>
          {t('public.pricing')}
        </Link>
        <Link className="button" to={withRegistrationSource('/sign-in', source)}>
          {t('public.signIn')}
        </Link>
      </header>
      <FrontPageContent
        language={language}
        registerPath={withRegistrationSource('/register', source)}
        pricingPath={withRegistrationSource('/pricing', source)}
        founding={
          activeOffer == null
            ? null
            : t('frontPage.founding', { date: lastStartWords(activeOffer.lastStart, dateLocale()) })
        }
        words={frontPageWords(t)}
      />
      <footer className="front-footer fp-footer">
        <p className="fp-contact">
          <a className="link-button fp-contact-link" href={`mailto:${SUPPORT}`}>
            {t('frontPage.contact')}
          </a>
          <span className="fp-address">{SUPPORT}</span>
        </p>
        <nav className="fp-footer-links" aria-label={t('frontPage.footerLinks')}>
          <Link className="link-button link-button-quiet" to="/terms">
            {t('legal.terms')}
          </Link>
          <Link className="link-button link-button-quiet" to="/privacy">
            {t('legal.privacy')}
          </Link>
          <Link className="link-button link-button-quiet" to="/refund-policy">
            {t('legal.refund')}
          </Link>
          <Link className="link-button link-button-quiet" to="/status">
            {t('status.title')}
          </Link>
        </nav>
      </footer>
    </div>
  );
}
