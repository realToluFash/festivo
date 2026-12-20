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
import {
  PRICES_WAIT_MS,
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
        words={{
          headline: t('frontPage.headline'),
          line: t('frontPage.line'),
          supports: [
            { heading: t('frontPage.answersHeading'), proof: t('frontPage.answersProof') },
            { heading: t('frontPage.seatingHeading'), proof: t('frontPage.seatingProof') },
            { heading: t('frontPage.doorHeading'), proof: t('frontPage.doorProof') },
          ],
          getStarted: t('public.getStarted'),
          pricing: t('public.pricing'),
          secondHeading: t('frontPage.secondHeading'),
          secondOrder: [
            t('frontPage.budget'),
            t('frontPage.returningClient'),
            t('frontPage.languages'),
          ],
        }}
      />
      <footer className="front-footer">
        <Link className="link-button link-button-quiet" to="/status">
          {t('status.title')}
        </Link>
      </footer>
    </div>
  );
}
