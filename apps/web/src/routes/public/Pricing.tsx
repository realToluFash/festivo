import type { PricedPlan, PublicPricing } from '@soirely/api-client';
import { numberFormat } from '@soirely/domain';
import type { TFunction } from 'i18next';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { api } from '../../api.ts';
import { useComboboxKeys } from '../../comboboxKeys.ts';
import { AuthPage } from '../../components/AuthPage.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { currentLocale, dateLocale } from '../../i18n/index.ts';
import { pageTitle, usePageTitle } from '../../pageTitle.ts';
import { money } from '../app/settings/planAndBilling.ts';
import { LIMITS, amountWords } from '../app/settings/planChange.ts';
import {
  FEATURES_BEFORE_LOAD,
  FOUNDING_OFFER,
  PRICES_WAIT_MS,
  SUPPORT,
  TAX_ADDED_IN,
  countryName,
  countryOptions,
  lastStartWords,
  offerShowsIn,
  startCountry,
  talkHref,
} from './pricing.ts';
import './pricing.css';

const COMPARE = 'planAndBilling.compare';
const AMOUNT = '⁣';
const GAP = '\u00a0';

type Load = { kind: 'loading' } | { kind: 'failed' } | { kind: 'ok'; pricing: PublicPricing };

/** /pricing (sc-131639): the two plans in the visitor's country's currency, for somebody with no account. */
export function Pricing() {
  const { t } = useTranslation();
  const [country, setCountry] = useState(() =>
    startCountry(navigator.languages.length > 0 ? navigator.languages : [navigator.language]),
  );
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [features, setFeatures] = useState<readonly string[]>(FEATURES_BEFORE_LOAD);
  const [today] = useState(() => Date.now());
  usePageTitle(pageTitle(t, [t('pricing.title')]));

  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), PRICES_WAIT_MS);

    api
      .publicPricing(country, controller.signal)
      .then((pricing) => {
        if (!live) return;
        setLoad({ kind: 'ok', pricing });
        setFeatures(pricing.features);
      })
      .catch(() => {
        if (live) setLoad({ kind: 'failed' });
      })
      .finally(() => window.clearTimeout(timer));

    return () => {
      live = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [country]);

  return (
    <AuthPage
      bare
      wide
      end={
        <Link className="button" to="/sign-in">
          {t('public.signIn')}
        </Link>
      }
    >
      <div className="pr-column">
        <h1 className="pr-title">{t('pricing.title')}</h1>
        <CountryField
          country={country}
          onChoose={(chosen) => {
            if (chosen === country) return;
            setCountry(chosen);
            setLoad({ kind: 'loading' });
          }}
        />
        {load.kind === 'failed' && (
          <div className="pr-failed" role="alert">
            <Glyph name="alert" size={20} weight={2.2} className="pr-failed-mark" />
            <p>{t('pricing.failed')}</p>
          </div>
        )}
        {load.kind === 'loading' && (
          <div className="pr-plans" aria-busy="true">
            <p className="visually-hidden" role="status">
              {t('pricing.loading')}
            </p>
            <LoadingPlan plan="free" country={country} today={today} features={features} />
            <LoadingPlan plan="enterprise" country={country} today={today} features={features} />
          </div>
        )}
        {load.kind === 'ok' && (
          <div className="pr-plans">
            {load.pricing.plans.map((plan) => (
              <Plan key={plan.plan} plan={plan} pricing={load.pricing} />
            ))}
          </div>
        )}
      </div>
    </AuthPage>
  );
}

/** A combobox: type to narrow the list, arrows to move, Enter or a click to choose. Leaving it puts the chosen country's name back. */
function CountryField({
  country,
  onChoose,
}: {
  country: string;
  onChoose: (country: string) => void;
}) {
  const { t } = useTranslation();
  const locale = currentLocale();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState<string | null>(null);
  const options = useMemo(() => countryOptions(locale, typed ?? ''), [locale, typed]);
  const shown = typed ?? countryName(country, locale);

  function close() {
    setOpen(false);
    setTyped(null);
    keys.setActive(-1);
  }

  function choose(code: string) {
    onChoose(code);
    close();
    input.current?.focus();
  }

  const keys = useComboboxKeys({
    count: options.length,
    onPick: (index) => {
      const picked = options[index];
      if (picked != null) choose(picked.code);
    },
    onEscape: close,
  });
  const { active } = keys;

  useEffect(() => {
    if (active < 0) return;
    document.getElementById(`${id}-${active}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [id, active, options]);

  return (
    <div className="pr-country">
      <label className="pr-label" htmlFor={`${id}-input`}>
        {t('pricing.country')}
      </label>
      <div className="pr-combo">
        <input
          ref={input}
          id={`${id}-input`}
          className="pr-combo-input"
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined}
          autoComplete="off"
          spellCheck={false}
          value={shown}
          onClick={() => setOpen(true)}
          onFocus={(event) => event.target.select()}
          onChange={(event) => {
            setTyped(event.target.value);
            setOpen(true);
            keys.setActive(0);
          }}
          onKeyDown={(event) => {
            if (!open) {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                setOpen(true);
              }
              return;
            }
            keys.onKeyDown(event);
          }}
          onBlur={(event) => {
            if (!event.currentTarget.parentElement?.contains(event.relatedTarget)) close();
          }}
        />
        <Glyph name="chevdown" size={18} weight={2.3} className="pr-combo-chev" />
        {open && (
          <ul
            id={`${id}-list`}
            className="pr-combo-list"
            role="listbox"
            aria-label={t('pricing.countries')}
          >
            {options.length === 0 && (
              <li className="pr-combo-none" role="presentation">
                {t('pricing.noCountry', { typed: typed ?? '' })}
              </li>
            )}
            {options.map((option, index) => (
              <li
                key={option.code}
                id={`${id}-${index}`}
                role="option"
                aria-selected={index === active}
                className={index === active ? 'pr-combo-option is-active' : 'pr-combo-option'}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(option.code)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') choose(option.code);
                }}
              >
                <span>{option.name}</span>
                {option.code === country && (
                  <Glyph name="tick" size={18} weight={2.6} className="pr-combo-tick" />
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** A sentence of copy with its amount kept whole: the amount never breaks across two lines, the words around it may. */
function Written({
  text,
  amount,
  amountClass = 'pr-whole',
  wordsClass,
}: {
  text: string;
  amount: string;
  amountClass?: string | undefined;
  wordsClass?: string | undefined;
}) {
  const [before = '', ...after] = text.split(AMOUNT);
  const rest = after.join('');

  return (
    <>
      {before}
      <span className={amountClass}>{amount}</span>
      {wordsClass == null ? rest : <span className={wordsClass}>{rest}</span>}
    </>
  );
}

/** Whether a price is written before tax, followed by the tax's name: 0 has nothing to add tax to. */
const addsTax = (amount: number, pricing: PublicPricing) =>
  pricing.tax.shown === 'plus' && amount !== 0;

/** A price as Compare plans writes it (sc-3940): with `plus`, before tax and followed by the tax's name, except 0, which has nothing to add tax to. */
function priceSentence(
  amount: number,
  line: 'perMonth' | 'orYear',
  pricing: PublicPricing,
  t: TFunction,
) {
  const frame = addsTax(amount, pricing)
    ? t(`${COMPARE}.plusTax`, {
        price: AMOUNT,
        tax: t(`planAndBilling.taxNames.${pricing.tax.name}`),
      })
    : AMOUNT;

  return {
    amount: money(amount, pricing.currency, dateLocale()),
    text: t(`${COMPARE}.${line}`, { price: frame }),
  };
}

function PriceLines({
  price,
  pricing,
  amountClass,
}: {
  price: { month: number; year: number };
  pricing: PublicPricing;
  amountClass?: string | undefined;
}) {
  const { t } = useTranslation();

  return (
    <>
      <p className={amountClass == null ? undefined : 'pr-month'}>
        <Written
          {...priceSentence(price.month, 'perMonth', pricing, t)}
          amountClass={amountClass}
          wordsClass={
            amountClass != null && addsTax(price.month, pricing) ? 'pr-month-words' : undefined
          }
        />
      </p>
      {price.year !== 0 && (
        <p className={amountClass == null ? undefined : 'pr-year'}>
          <Written {...priceSentence(price.year, 'orYear', pricing, t)} />
        </p>
      )}
    </>
  );
}

function Plan({ plan, pricing }: { plan: PricedPlan; pricing: PublicPricing }) {
  const { t } = useTranslation();
  const id = useId();
  const locale = dateLocale();
  const contract = plan.sales === 'contract';
  const offer = contract ? pricing.offer : null;
  const country = countryName(pricing.country, currentLocale());
  const price = plan.price;
  const taxLine =
    contract && pricing.tax.shown === 'included' && price != null && price.month !== 0;

  return (
    <section className={`pr-plan pr-plan-${plan.plan}`} aria-labelledby={id}>
      <h2 id={id} className="pr-plan-name">
        {t(`planAndBilling.planName.${plan.plan}`)}
      </h2>
      {pricing.sold ? (
        <>
          <div className="pr-price">
            {price != null && (
              <PriceLines price={price} pricing={pricing} amountClass="pr-amount" />
            )}
            {contract && <p className="pr-contract">{t(`${COMPARE}.soldByContract`)}</p>}
            {taxLine && <p className="pr-tax">{t(`${COMPARE}.taxIncluded.${pricing.tax.name}`)}</p>}
          </div>
          {offer != null && (
            <div className="pr-offer">
              <p className="pr-offer-title">
                {t('pricing.offerTitle', {
                  off: numberFormat(locale, { style: 'percent' }).format(
                    offer.discountBasisPoints / 10000,
                  ),
                })}
              </p>
              {plan.foundingPrice != null && (
                <div className="pr-offer-price">
                  <PriceLines price={plan.foundingPrice} pricing={pricing} />
                </div>
              )}
              <p>
                {t('pricing.offerTerm', {
                  months: numberFormat(locale).format(offer.months),
                  date: lastStartWords(offer.lastStart, locale),
                })}
              </p>
            </div>
          )}
          {contract ? (
            <div className="pr-talk">
              <a
                className="button pr-go"
                href={talkHref(
                  t(offer == null ? 'pricing.subject' : 'pricing.subjectOffer', { country }),
                )}
              >
                {t(`${COMPARE}.talk`)}
              </a>
              <p className="pr-support">{SUPPORT}</p>
            </div>
          ) : (
            <Link className="button button-primary pr-go" to="/register">
              {t('public.getStarted')}
            </Link>
          )}
        </>
      ) : (
        <p className="pr-not-sold">
          <Glyph name="info" size={18} weight={2.2} className="pr-not-sold-mark" />
          <span>{t('pricing.notSold', { country })}</span>
        </p>
      )}
      <dl className="pr-rows">
        {LIMITS.map((key) => (
          <div key={key} className="pr-row">
            <dt>{t(`${COMPARE}.limits.${key}`)}</dt>
            <dd>{amountWords(plan.limits[key], key, t, locale)}</dd>
          </div>
        ))}
        {pricing.features.map((feature) => (
          <div key={feature} className="pr-row">
            <dt>{t(`${COMPARE}.features.${feature}`)}</dt>
            <dd>
              <FeatureValue shown={plan.features.includes(feature) ? 'in' : 'out'} />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function FeatureMark({ value }: { value: 'in' | 'out' }) {
  const { t } = useTranslation();

  return value === 'in' ? (
    <span className="pr-mark is-in">
      <Glyph name="tick" size={16} weight={2.6} className="pr-tick" />
      {t(`${COMPARE}.included`)}
    </span>
  ) : (
    <span className="pr-mark is-out">
      <span className="pr-empty" aria-hidden="true" />
      {t(`${COMPARE}.notIncluded`)}
    </span>
  );
}

/** The other word stays invisible beside the shown one: which word a row takes comes only from the response. */
function FeatureValue({ shown }: { shown: 'in' | 'out' | null }) {
  return (
    <span className="pr-feature">
      {shown == null ? (
        <span className="pr-mark pr-feature-ghost">
          <span className="pr-ghost pr-ghost-glyph" />
          <Bar className="pr-feature-bar" />
        </span>
      ) : (
        <FeatureMark value={shown} />
      )}
      {(['in', 'out'] as const)
        .filter((value) => value !== shown)
        .map((value) => (
          <span key={value} className="pr-feature-room" aria-hidden="true">
            <FeatureMark value={value} />
          </span>
        ))}
    </span>
  );
}

/** Words the plan will show, as a grey bar of their own size, so each line wraps and stands as it will. */
function Bar({ text = GAP, className = '' }: { text?: string; className?: string }) {
  return <span className={`pr-ghost ${className}`}>{text}</span>;
}

/** A price line's words as bars, its amount a bar of an amount's width. */
function BarWritten({
  text,
  amountClass,
  wordsClass,
}: {
  text: string;
  amountClass: string;
  wordsClass?: string | undefined;
}) {
  const [before = '', ...after] = text.split(AMOUNT);
  const rest = after.join('');

  return (
    <>
      {before !== '' && <Bar text={before} />}
      <Bar className={amountClass} />
      {rest !== '' &&
        (wordsClass == null ? (
          <Bar text={rest} />
        ) : (
          <span className={wordsClass}>
            <Bar text={rest} />
          </span>
        ))}
    </>
  );
}

/** The plan while the prices load: its own lines, as the chosen country will show them, each as a bar, so nothing moves when the prices come. */
function LoadingPlan({
  plan,
  country,
  today,
  features,
}: {
  plan: 'free' | 'enterprise';
  country: string;
  today: number;
  features: readonly string[];
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const enterprise = plan === 'enterprise';
  const plus = enterprise ? TAX_ADDED_IN[country] : undefined;
  const frame =
    plus == null
      ? AMOUNT
      : t(`${COMPARE}.plusTax`, { price: AMOUNT, tax: t(`planAndBilling.taxNames.${plus}`) });
  const month = t(`${COMPARE}.perMonth`, { price: frame });
  const year = t(`${COMPARE}.orYear`, { price: frame });

  return (
    <div className={`pr-plan pr-plan-${plan} pr-plan-loading`} aria-hidden="true">
      <p className="pr-plan-name">
        <Bar text={t(`planAndBilling.planName.${plan}`)} />
      </p>
      <div className="pr-price">
        <p className="pr-month">
          <BarWritten
            text={month}
            amountClass="pr-amount pr-ghost-amount"
            wordsClass={plus == null ? undefined : 'pr-month-words'}
          />
        </p>
        {enterprise && (
          <>
            <p className="pr-year">
              <BarWritten text={year} amountClass="pr-ghost-year" />
            </p>
            <p className="pr-contract">
              <Bar text={t(`${COMPARE}.soldByContract`)} />
            </p>
            {plus == null && (
              <p className="pr-tax">
                <Bar className="pr-ghost-tax" />
              </p>
            )}
          </>
        )}
      </div>
      {enterprise && offerShowsIn(country, today) && (
        <div className="pr-offer">
          <p className="pr-offer-title">
            <Bar
              text={t('pricing.offerTitle', {
                off: numberFormat(locale, { style: 'percent' }).format(
                  FOUNDING_OFFER.discountBasisPoints / 10000,
                ),
              })}
            />
          </p>
          <div className="pr-offer-price">
            <p>
              <BarWritten text={month} amountClass="pr-ghost-year" />
            </p>
            <p>
              <BarWritten text={year} amountClass="pr-ghost-year" />
            </p>
          </div>
          <p>
            <Bar
              text={t('pricing.offerTerm', {
                months: numberFormat(locale).format(FOUNDING_OFFER.months),
                date: lastStartWords(FOUNDING_OFFER.lastStart, locale),
              })}
            />
          </p>
        </div>
      )}
      {enterprise ? (
        <div className="pr-talk">
          <span className="pr-bar pr-bar-go" />
          <p className="pr-support">
            <Bar text={SUPPORT} />
          </p>
        </div>
      ) : (
        <span className="pr-bar pr-bar-go" />
      )}
      <dl className="pr-rows">
        {LIMITS.map((key) => (
          <div key={key} className="pr-row">
            <dt>
              <Bar text={t(`${COMPARE}.limits.${key}`)} />
            </dt>
            <dd>
              <Bar className="pr-ghost-limit" />
            </dd>
          </div>
        ))}
        {features.map((feature) => (
          <div key={feature} className="pr-row">
            <dt>
              <Bar text={t(`${COMPARE}.features.${feature}`)} />
            </dt>
            <dd>
              <FeatureValue shown={null} />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
