import type { TFunction } from 'i18next';

import type { FrontPageWords } from './FrontPageContent.tsx';

export function frontPageWords(t: TFunction): FrontPageWords {
  return {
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
    secondOrder: [t('frontPage.budget'), t('frontPage.returningClient'), t('frontPage.languages')],
  };
}
