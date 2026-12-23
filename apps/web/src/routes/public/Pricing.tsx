import {
  PLANS,
  type FoundingOffer,
  type Plan as PlanKey,
  type PricedPlan,
  type PublicPricing,
  type PublicPrice,
} from '@soirely/api-client';
import { numberFormat } from '@soirely/domain';
import type { TFunction } from 'i18next';
import { Fragment, useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { api } from '../../api.ts';
import { AuthPage } from '../../components/AuthPage.tsx';
import { CountryField } from '../../components/CountryField.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { currentLocale, dateLocale } from '../../i18n/index.ts';
import { pageTitle, usePageTitle } from '../../pageTitle.ts';
import { PLAN_FEATURE_ORDER, orderPlanFeatures } from '../../planFeatures.ts';
import { money } from '../app/settings/planAndBilling.ts';
import { LIMITS, amountWords } from '../app/settings/planChange.ts';
import {
  PRICES_WAIT_MS,
  SUPPORT,
  TAX_ADDED_IN,
  browserPricingCountry,
  countryName,
  isEnterpriseContract,
  lastStartWords,
  talkHref,
} from './pricing.ts';
import { EnterpriseOfferBlock } from './EnterpriseOfferBlock.tsx';
import { useActiveOffer } from './useActiveOffer.ts';
import { useRegistrationSource, withRegistrationSource } from '../../registrationSource.ts';
import './pricing.css';
import './pricingCountry.css';

const COMPARE = 'planAndBilling.compare';
const AMOUNT = '⁣';
const GAP = '\u00a0';
const FIGURES = '\u2007'.repeat(7);

type Load = { kind: 'loading' } | { kind: 'failed' } | { kind: 'ok'; pricing: PublicPricing };

/** /pricing (sc-131639): the two plans in the visitor's country's currency, for somebody with no account. */
export function Pricing() {
  const { t } = useTranslation();
  const source = useRegistrationSource();
  const [country, setCountry] = useState(browserPricingCountry);
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [features, setFeatures] = useState<readonly string[]>(PLAN_FEATURE_ORDER);
  const [loadingOffer, setLoadingOffer] = useState<FoundingOffer | null>(null);
  const offer = useActiveOffer(load.kind === 'ok' ? load.pricing.offer : loadingOffer);
  usePageTitle(pageTitle(t, [t('pricing.title')]));

  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), PRICES_WAIT_MS);

    const offerRequest = api.publicPricingOffer(country, controller.signal).then(
      (offer) => {
        if (live) setLoadingOffer(offer);
      },
      () => {},
    );

    const pricesRequest = api
      .publicPricing(country, controller.signal)
      .then((pricing) => {
        if (!live) return;
        const orderedFeatures = orderPlanFeatures(pricing.features);
        setLoad({ kind: 'ok', pricing: { ...pricing, features: orderedFeatures } });
        setFeatures(orderedFeatures);
      })
      .catch(() => {
        if (live) setLoad({ kind: 'failed' });
      });

    void Promise.all([offerRequest, pricesRequest]).finally(() => window.clearTimeout(timer));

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
      refund
      end={
        <Link className="button" to={withRegistrationSource('/sign-in', source)}>
          {t('public.signIn')}
        </Link>
      }
    >
      <div className="pr-column pr-four-column">
        <h1 className="pr-title">{t('pricing.title')}</h1>
        <div className="pr-for">
          <CountryField
            label={t('pricing.country')}
            country={country}
            onChoose={(chosen) => {
              if (chosen === country) return;
              setCountry(chosen);
              setLoad({ kind: 'loading' });
              setLoadingOffer(null);
            }}
          />
          <p className="pr-billing-line">{t('pricing.billingAddress')}</p>
        </div>
        {load.kind === 'failed' && (
          <>
            <div className="pr-failed" role="alert">
              <Glyph name="alert" size={20} weight={2.2} className="pr-failed-mark" />
              <p>{t('pricing.failed')}</p>
            </div>
            {offer != null && (
              <div className="pr-plans pr-four-plans">
                <OfferWithoutPrices countryCode={country} offer={offer} />
              </div>
            )}
          </>
        )}
        {load.kind === 'loading' && (
          <div className="pr-plans pr-four-plans" aria-busy="true">
            <p className="visually-hidden" role="status">
              {t('pricing.loading')}
            </p>
            {PLANS.map((plan) => (
              <LoadingPlan
                key={plan}
                plan={plan}
                country={country}
                offer={offer}
                features={features}
              />
            ))}
          </div>
        )}
        {load.kind === 'ok' && (
          <div className="pr-plans pr-four-plans">
            {load.pricing.plans.map((plan) => (
              <Plan
                key={plan.plan}
                plan={plan}
                pricing={load.pricing}
                offer={offer}
                source={source}
              />
            ))}
          </div>
        )}
      </div>
    </AuthPage>
  );
}

function EnterpriseContact({ country, offer }: { country: string; offer: FoundingOffer | null }) {
  const { t } = useTranslation();

  return (
    <div className="pr-talk">
      <a
        className="button pr-go"
        href={talkHref(t(offer == null ? 'pricing.subject' : 'pricing.subjectOffer', { country }))}
      >
        {t(`${COMPARE}.talk`)}
      </a>
      <p className="pr-support">{SUPPORT}</p>
    </div>
  );
}

function OfferWithoutPrices({ countryCode, offer }: { countryCode: string; offer: FoundingOffer }) {
  const { t } = useTranslation();
  const id = useId();
  const date = lastStartWords(offer.lastStart, dateLocale());

  return (
    <section className="pr-plan pr-plan-enterprise" aria-labelledby={id}>
      <h2 id={id} className="pr-plan-name">
        {t('plan.name.enterprise')}
      </h2>
      <EnterpriseOfferBlock
        heading={t('pricing.offerTitle')}
        price={null}
        terms={<Written text={offerTerms(offer, t, AMOUNT)} amount={date} />}
        after={null}
      />
      <EnterpriseContact country={countryName(countryCode, currentLocale())} offer={offer} />
    </section>
  );
}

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
  line: 'perMonth' | 'orYear' | 'perYear',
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
    text: t(line === 'perYear' ? 'pricing.perYear' : `${COMPARE}.${line}`, { price: frame }),
  };
}

function PriceLines({ price, pricing }: { price: PublicPrice; pricing: PublicPricing }) {
  const { t } = useTranslation();
  const { month, year } = price;
  const primary = month ?? year;

  if (primary == null) return null;

  return (
    <>
      <p className="pr-month">
        <Written
          {...priceSentence(primary, month == null ? 'perYear' : 'perMonth', pricing, t)}
          amountClass="pr-amount"
          wordsClass={addsTax(primary, pricing) ? 'pr-month-words' : undefined}
        />
      </p>
      {month != null && year != null && year !== 0 && (
        <p className="pr-year">
          <Written {...priceSentence(year, 'orYear', pricing, t)} />
        </p>
      )}
    </>
  );
}

function offerWords(offer: FoundingOffer, t: TFunction) {
  return {
    heading: t('pricing.offerTitleOff', {
      off: numberFormat(dateLocale(), { style: 'percent' }).format(
        offer.discountBasisPoints / 10000,
      ),
    }),
    terms: (date: string) => offerTerms(offer, t, date),
  };
}

function offerTerms(offer: FoundingOffer, t: TFunction, date: string) {
  return t('pricing.offerTerm', { date, months: numberFormat(dateLocale()).format(offer.months) });
}

function EnterpriseOffer({
  offer,
  pricing,
  standard,
  introductory,
}: {
  offer: FoundingOffer;
  pricing: PublicPricing;
  standard: PublicPrice | null;
  introductory: PublicPrice | null;
}) {
  const { t } = useTranslation();
  const price = {
    month: standard?.month == null ? null : (introductory?.month ?? null),
    year: standard?.year == null ? null : (introductory?.year ?? null),
  };
  const month =
    price.month != null && standard?.month != null
      ? priceSentence(standard.month, 'perMonth', pricing, t)
      : null;
  const year =
    price.year != null && standard?.year != null
      ? priceSentence(standard.year, month == null ? 'perYear' : 'orYear', pricing, t)
      : null;
  const date = lastStartWords(offer.lastStart, dateLocale());
  const words = offerWords(offer, t);
  const amounts = [date, month?.amount, year?.amount].filter((amount) => amount != null);
  const after = t('pricing.offerAfter', {
    date: AMOUNT,
    prices: [month?.text, year?.text].filter((text) => text != null).join(' '),
  });

  return (
    <EnterpriseOfferBlock
      heading={month != null && year != null ? words.heading : t('pricing.offerTitle')}
      price={month != null || year != null ? <PriceLines price={price} pricing={pricing} /> : null}
      terms={<Written text={words.terms(AMOUNT)} amount={date} />}
      after={
        month == null && year == null
          ? null
          : after.split(AMOUNT).map((part, i) => (
              <Fragment key={i}>
                {i > 0 && <span className="pr-whole">{amounts[i - 1]}</span>}
                {part}
              </Fragment>
            ))
      }
    />
  );
}

function Plan({
  source,
  plan,
  pricing,
  offer: activeOffer,
}: {
  source: string | undefined;
  plan: PricedPlan;
  pricing: PublicPricing;
  offer: FoundingOffer | null;
}) {
  const { t } = useTranslation();
  const id = useId();
  const locale = dateLocale();
  const contract = plan.sales === 'contract';
  const enterprise = isEnterpriseContract(plan);
  const offer = enterprise ? activeOffer : null;
  const country = countryName(pricing.country, currentLocale());
  const price = plan.price;
  const presentation: PublicPricing =
    enterprise && pricing.country === 'GB'
      ? { ...pricing, tax: { name: 'vat', shown: 'included' } }
      : pricing;
  const taxLine =
    presentation.tax.shown === 'included' &&
    (offer == null
      ? (price?.month ?? price?.year ?? 0) !== 0
      : (price?.month != null && plan.foundingPrice?.month != null) ||
        (price?.year != null && plan.foundingPrice?.year != null));

  return (
    <section className={`pr-plan pr-plan-${plan.plan}`} aria-labelledby={id}>
      <h2 id={id} className="pr-plan-name">
        {t(`plan.name.${plan.plan}`)}
      </h2>
      {pricing.sold ? (
        <>
          {offer != null && (
            <EnterpriseOffer
              offer={offer}
              pricing={presentation}
              standard={price}
              introductory={plan.foundingPrice}
            />
          )}
          <div className="pr-price">
            {offer == null && price != null && <PriceLines price={price} pricing={presentation} />}
            {contract && <p className="pr-contract">{t(`${COMPARE}.soldByContract`)}</p>}
            {taxLine && (
              <p className="pr-tax">{t(`${COMPARE}.taxIncluded.${presentation.tax.name}`)}</p>
            )}
          </div>
          {contract ? (
            <EnterpriseContact country={country} offer={offer} />
          ) : (
            <Link
              className="button button-primary pr-go"
              to={withRegistrationSource('/register', source)}
            >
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
  offer: activeOffer,
  features,
}: {
  plan: PlanKey;
  country: string;
  offer: FoundingOffer | null;
  features: readonly string[];
}) {
  const { t } = useTranslation();
  const enterprise = plan === 'enterprise';
  const paid = plan !== 'free';
  const plus = paid ? TAX_ADDED_IN[country] : undefined;
  const frame =
    plus == null
      ? AMOUNT
      : t(`${COMPARE}.plusTax`, { price: AMOUNT, tax: t(`planAndBilling.taxNames.${plus}`) });
  const month = t(`${COMPARE}.perMonth`, { price: frame });
  const year = t(`${COMPARE}.orYear`, { price: frame });

  const offer = enterprise ? activeOffer : null;
  const priceBars = (
    <>
      <p className="pr-month">
        <BarWritten
          text={month}
          amountClass="pr-amount pr-ghost-amount"
          wordsClass={plus == null ? undefined : 'pr-month-words'}
        />
      </p>
      {paid && (
        <p className="pr-year">
          <BarWritten text={year} amountClass="pr-ghost-year" />
        </p>
      )}
    </>
  );
  const words = offer == null ? null : offerWords(offer, t);
  const date = offer == null ? '' : lastStartWords(offer.lastStart, dateLocale());

  return (
    <div className={`pr-plan pr-plan-${plan} pr-plan-loading`} aria-hidden="true">
      <p className="pr-plan-name">
        <Bar text={t(`plan.name.${plan}`)} />
      </p>
      {words != null && (
        <EnterpriseOfferBlock
          heading={<Bar text={words.heading} />}
          price={priceBars}
          terms={<Bar text={words.terms(date)} />}
          after={
            <Bar
              text={t('pricing.offerAfter', { date, prices: `${month} ${year}` }).replaceAll(
                AMOUNT,
                FIGURES,
              )}
            />
          }
        />
      )}
      <div className="pr-price">
        {words == null && priceBars}
        {enterprise && (
          <p className="pr-contract">
            <Bar text={t(`${COMPARE}.soldByContract`)} />
          </p>
        )}
        {paid && plus == null && (
          <p className="pr-tax">
            <Bar className="pr-ghost-tax" />
          </p>
        )}
      </div>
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
