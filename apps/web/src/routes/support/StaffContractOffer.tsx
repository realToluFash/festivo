import { useTranslation } from 'react-i18next';

import { Glyph } from '../../components/Glyph.tsx';
import type { Founding } from './foundingOffer.ts';
import './staffContractOffer.css';

export function StaffContractOffer({
  founding,
  organisation,
  lastStart,
  locale,
  priceWords,
}: {
  founding: Founding;
  organisation: string;
  lastStart: string | null;
  locale: string;
  priceWords: (amount: number) => string;
}) {
  const { t } = useTranslation();
  const date =
    lastStart == null
      ? null
      : new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(
          new Date(`${lastStart}T00:00:00Z`),
        );
  const applies = founding.kind === 'applies';

  return (
    <section
      className="ct-offer"
      aria-label={t('support.contract.founding.title')}
      aria-live="polite"
    >
      {founding.kind === 'no_dates' ? (
        <p className="ct-offer-line">{t('support.contract.founding.noDates')}</p>
      ) : (
        <>
          <p className={applies ? 'ct-offer-mark is-yes' : 'ct-offer-mark'}>
            <Glyph name={applies ? 'tick' : 'minus'} size={16} weight={2.6} />
            {t(applies ? 'support.contract.founding.applies' : 'support.contract.founding.not')}
          </p>
          {founding.kind === 'applies' ? (
            <>
              <p className="ct-offer-line">{t('support.contract.founding.rule', { date })}</p>
              <p className="ct-offer-line">{t('support.contract.founding.record')}</p>
            </>
          ) : (
            founding.reasons.map((reason) => (
              <p key={reason} className="ct-offer-line">
                {t(`support.contract.founding.reasons.${reason}`, { organisation, date })}
              </p>
            ))
          )}
          <dl className="ct-offer-facts">
            <dt>{t('support.contract.founding.catalogueLabel')}</dt>
            <dd>
              {founding.catalogue == null
                ? t('support.contract.founding.noCatalogue')
                : t(
                    founding.catalogue.months === 1
                      ? 'support.contract.founding.catalogueMonth'
                      : 'support.contract.founding.catalogueYear',
                    { price: priceWords(founding.catalogue.amount) },
                  )}
            </dd>
          </dl>
        </>
      )}
    </section>
  );
}
