import type { MessageRate, MessageRates as Rates } from '@soirely/api-client';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { countryName } from '../../public/pricing.ts';
import { CountryField } from '../../../components/CountryField.tsx';
import { Glyph } from '../../../components/Glyph.tsx';
import { Dialog, TextAction } from '../../../components/SettingsParts.tsx';
import { PROVIDER_PAGES, RATE_ROWS, longDay, ruleFigures } from './messageRates.ts';
import './planAndBilling.css';
import './messageRates.css';

type Load = { kind: 'loading' } | { kind: 'failed' } | { kind: 'loaded'; rates: Rates };

/** Message rates (sc-149077): a dialog over Plan and billing that changes nothing, so it has no control that needs billing.manage. It opens on the organisation's country. */
export function MessageRates({
  organisationId,
  country: start,
  locale,
  onClose,
}: {
  organisationId: string;
  country: string;
  locale: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [country, setCountry] = useState(start);
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const picker = useRef<HTMLInputElement>(null);

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    api.messageRates(organisationId).then(
      (rates) => {
        if (live) setLoad({ kind: 'loaded', rates });
      },
      () => {
        if (live) setLoad({ kind: 'failed' });
      },
    );

    return () => {
      live = false;
    };
  }, [organisationId, attempt]);

  const retry = () => {
    setLoad({ kind: 'loading' });
    setAttempt((one) => one + 1);
  };

  const name = countryName(country, locale);

  return (
    <Dialog
      title={t('planAndBilling.rates.title')}
      verb={null}
      dismiss={t('planAndBilling.rates.close')}
      first={picker}
      onDismiss={onClose}
      onConfirm={onClose}
    >
      <div className="mr">
        <CountryField
          inputRef={picker}
          label={t('planAndBilling.rates.country')}
          country={country}
          className="mr-field"
          onChoose={setCountry}
        />
        {load.kind === 'loading' && (
          <p className="mr-loading" role="status">
            <span className="pb-ring" aria-hidden="true" />
            {t('planAndBilling.rates.loading')}
          </p>
        )}
        {load.kind === 'failed' && (
          <div className="pb-failed-in" role="alert">
            <span className="pb-diamond" aria-hidden="true" />
            <div className="desk-failed-words">
              <p className="desk-line is-ink">{t('planAndBilling.rates.failed')}</p>
              <p className="desk-line">{t('planAndBilling.failedLine')}</p>
              <TextAction label={t('planAndBilling.tryAgain')} onClick={retry} />
            </div>
          </div>
        )}
        {load.kind === 'loaded' && (
          <ul className="mr-rates" aria-live="polite">
            {RATE_ROWS.map(({ key, unit }) => (
              <RateRow
                key={key}
                name={t(unit, { country: name })}
                rate={load.rates.rates[country]?.[key] ?? { credits: null, changes: [] }}
                timeZone={load.rates.timeZone}
                locale={locale}
              />
            ))}
          </ul>
        )}
        <Rule
          microDollarsPerCredit={
            load.kind === 'loaded' ? load.rates.providerMicroDollarsPerCredit : null
          }
          locale={locale}
        />
      </div>
    </Dialog>
  );
}

function RateRow({
  name,
  rate,
  timeZone,
  locale,
}: {
  name: string;
  rate: MessageRate;
  timeZone: string;
  locale: string;
}) {
  const { t } = useTranslation();
  const credits = (count: number) => t('planAndBilling.rates.credits', { count });

  return (
    <li className="mr-rate">
      <span className="mr-rate-name">{name}</span>
      {rate.credits == null ? (
        <span className="mr-rate-rule">
          <RuleMark />
          {t('planAndBilling.rates.byRule')}
        </span>
      ) : (
        <span className="mr-rate-figure">{credits(rate.credits)}</span>
      )}
      {rate.changes.length > 0 && (
        <ul className="mr-changes">
          {rate.changes.map((change) => {
            const date = longDay(change.from, locale, timeZone);

            return (
              <li key={change.from} className="mr-change">
                <Glyph name="calendar" size={15} weight={2.2} className="mr-change-mark" />
                {change.credits == null
                  ? t('planAndBilling.rates.fromRule', { date })
                  : t('planAndBilling.rates.from', { date, credits: credits(change.credits) })}
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}

/** A small ruled square: "by the rule" said by its shape and its words, never by colour. */
function RuleMark() {
  return (
    <svg className="mr-rule-mark" width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="1.5" y="1.5" width="13" height="13" rx="3" fill="none" stroke="currentColor" />
      <path d="M4.5 6h7M4.5 10h4.5" stroke="currentColor" strokeLinecap="round" />
    </svg>
  );
}

function ExternalMark() {
  return (
    <svg className="mr-out-mark" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M9 2.5h4.5V7M13.5 2.5 7.5 8.5M11.5 9.5v3a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Rule({
  microDollarsPerCredit,
  locale,
}: {
  microDollarsPerCredit: number | null;
  locale: string;
}) {
  const { t } = useTranslation();
  const figures = microDollarsPerCredit == null ? null : ruleFigures(microDollarsPerCredit, locale);

  return (
    <div className="mr-rule">
      {figures != null && (
        <p>
          {t('planAndBilling.rates.rule', {
            divisor: figures.divisor,
            price: figures.price,
            credits: t('planAndBilling.rates.credits', { count: figures.credits }),
          })}
        </p>
      )}
      <p className="mr-links">
        <a
          className="mr-out"
          href={PROVIDER_PAGES.twilio}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t('planAndBilling.rates.twilio')}
          <ExternalMark />
          <span className="mr-hidden">{t('planAndBilling.rates.newTab')}</span>
        </a>
        <a className="mr-out" href={PROVIDER_PAGES.meta} target="_blank" rel="noopener noreferrer">
          {t('planAndBilling.rates.meta')}
          <ExternalMark />
          <span className="mr-hidden">{t('planAndBilling.rates.newTab')}</span>
        </a>
      </p>
    </div>
  );
}
