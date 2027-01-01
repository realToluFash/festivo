import { formattingLocale } from '@soirely/domain';
import i18next from 'i18next';
import { type ReactNode, useId, useMemo, useState } from 'react';
import { I18nextProvider } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';

import { Brand } from '../components/Brand.tsx';
import { Glyph } from '../components/Glyph.tsx';
import { pageTitle, usePageTitle } from '../pageTitle.ts';
import { PageFooter } from './BoardPage.tsx';
import type { TaxName } from './comparePlans.ts';
import { CountryPicker } from './CountryPicker.tsx';
import {
  SHOWN_FEATURES,
  LIMIT_KEYS,
  LIMIT_ORDER,
  NAMED_PLANS,
  PLANS,
  PRICING_WORDS,
  OFFER,
  type Period,
  type PlanKey,
  type PricingLang,
  type PricingState,
  SAMPLE_TODAY,
  SUPPORT,
  type Shown,
  amountText,
  amountsHeld,
  countryName,
  enterpriseView,
  hasFeature,
  lastStartDate,
  limitText,
  mayLackRate,
  offerShows,
  pageLangOf,
  percentOff,
  planPrice,
  numberTag,
  pricingStateOf,
  providerRate,
  rowOf,
  startCountry,
  talkHref,
  taxLineShows,
} from './pricing.ts';
import { signInPathFrom } from './previewSignIn.ts';
import { getStartedPath } from './signUpClosed.ts';
import '../routes/public/pricing.css';
import '../routes/public/pricingCountry.css';
import './pricingNoRate.css';
import { EnterpriseOfferBlock } from '../routes/public/EnterpriseOfferBlock.tsx';
import { Bar, BarWritten, OfferAfter, Written } from '../routes/public/PriceWords.tsx';
import { AMOUNT, FIGURES, PRICES, wordsUnder } from '../routes/public/pricing.ts';

const COMPARE = 'planAndBilling.compare';

/** /pricing (sc-131639): the four plans (sc-181851) in the visitor's country's currency, for somebody with no account. */
export function PricingPage() {
  const [params] = useSearchParams();
  const state = pricingStateOf(params.get('state'));
  const browser = params.get('browser') ?? state.browser;

  return <PricingBoard key={`${state.key}:${browser}`} state={state} browser={browser} />;
}

function PricingBoard({ state, browser }: { state: PricingState; browser: string }) {
  const [params] = useSearchParams();
  const [lang, setLang] = useState<PricingLang>(() => pageLangOf(browser));
  const [country, setCountry] = useState(() => startCountry([browser]));
  const t = i18next.getFixedT(lang);
  const w = PRICING_WORDS[lang];
  const locale = formattingLocale(lang, browser);
  const local = useMemo(() => i18next.cloneInstance({ lng: lang }), [lang]);
  usePageTitle(pageTitle(t, [w.title]));

  return (
    <div className="demo-page pr-page" lang={lang}>
      <header className="demo-page-header">
        <Brand lockup />
        <div className="demo-page-new">
          <Link className="button" to={signInPathFrom(params, lang)}>
            {t('public.signIn')}
          </Link>
        </div>
      </header>
      <main id="content" className="demo-page-main pr-main">
        <div className="pr-column pr-four-column">
          <h1 className="pr-title">{w.title}</h1>
          <div className="pr-for">
            <CountryPicker
              lang={lang}
              label={w.country}
              country={country}
              startOpen={state.picker === true}
              onChoose={setCountry}
            />
            <p className="pr-billing-line">{w.billingLine}</p>
          </div>
          <Plans state={state} lang={lang} dateLocale={locale} country={country} />
        </div>
      </main>
      <I18nextProvider i18n={local}>
        <PageFooter
          language={lang}
          onChoose={(code) => setLang(pageLangOf(code))}
          shown={lang}
          refund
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

function Plans({
  state,
  lang,
  dateLocale,
  country,
}: {
  state: PricingState;
  lang: PricingLang;
  dateLocale: string;
  country: string;
}) {
  const w = PRICING_WORDS[lang];
  const load = state.load ?? 'loaded';

  if (load === 'failed') {
    const offer =
      state.offer === 'loaded' &&
      offerShows(
        country,
        state.today ?? SAMPLE_TODAY,
        state.unreleased === true ? null : OFFER.release,
      );

    return (
      <>
        <div className="pr-failed" role="alert">
          <Glyph name="alert" size={20} weight={2.2} className="pr-failed-mark" />
          <p>{w.failed}</p>
        </div>
        {offer && (
          <div className="pr-plans pr-four-plans">
            <OfferWithoutPrices lang={lang} dateLocale={dateLocale} country={country} />
          </div>
        )}
      </>
    );
  }

  if (load === 'loading') {
    return (
      <div className="pr-plans pr-four-plans" aria-busy="true">
        <p className="visually-hidden" role="status">
          {w.loading}
        </p>
        {PLANS.map((plan) => (
          <LoadingPlan
            key={plan}
            plan={plan}
            lang={lang}
            dateLocale={dateLocale}
            country={country}
            today={state.today ?? SAMPLE_TODAY}
            release={state.unreleased === true ? null : OFFER.release}
          />
        ))}
      </div>
    );
  }

  return (
    <div className="pr-plans pr-four-plans">
      {PLANS.map((plan) => (
        <Plan
          key={plan}
          plan={plan}
          lang={lang}
          dateLocale={dateLocale}
          country={country}
          today={state.today ?? SAMPLE_TODAY}
          published={state.published ?? true}
          eurHeld={state.eurHeld ?? false}
          providerSays={state.providerSays ?? true}
          suppliedRate={state.suppliedRate}
          missing={state.missing ?? []}
          release={state.unreleased === true ? null : OFFER.release}
        />
      ))}
    </div>
  );
}

function Plan({
  plan,
  lang,
  dateLocale,
  country,
  today,
  published,
  eurHeld,
  providerSays,
  suppliedRate,
  missing,
  release,
}: {
  plan: PlanKey;
  lang: PricingLang;
  dateLocale: string;
  country: string;
  today: number;
  published: boolean;
  eurHeld: boolean;
  providerSays: boolean;
  suppliedRate: number | undefined;
  missing: readonly Period[];
  release: number | null;
}) {
  const [params] = useSearchParams();
  const t = i18next.getFixedT(lang);
  const w = PRICING_WORDS[lang];
  const id = useId();
  const locale = numberTag(lang);
  const row = rowOf(country);
  const rate = suppliedRate ?? providerRate(country, providerSays);
  const held = amountsHeld(row, eurHeld);
  const price = held ? null : planPrice(plan, row, rate, published, country);
  const enterprise = plan === 'enterprise';
  const paid = plan !== 'free';
  const offer = enterprise && offerShows(country, today, release);
  const view = enterprise
    ? enterpriseView({ country, rate, published: published && !held, missing, offer })
    : null;
  const shownNow: Partial<Record<Period, Shown>> =
    view?.now ?? (price == null ? {} : { month: price.month, year: price.year });
  const anyAmount = shownNow.month != null || shownNow.year != null;
  const written = (shown: Shown) => ({
    amount: amountText(shown.value, row.currency, lang),
    frame:
      shown.plus == null
        ? AMOUNT
        : t(`${COMPARE}.plusTax`, {
            price: AMOUNT,
            tax: t(`planAndBilling.taxNames.${shown.plus}`),
          }),
  });
  const month = (shown: Shown) => {
    const { amount, frame } = written(shown);

    return { amount, text: t(`${COMPARE}.perMonth`, { price: frame }) };
  };
  const year = (shown: Shown) => {
    const { amount, frame } = written(shown);

    return { amount, text: t(`${COMPARE}.orYear`, { price: frame }) };
  };
  const yearAlone = (shown: Shown) => {
    const { amount, frame } = written(shown);

    return { amount, text: w.aYear(frame) };
  };
  const date = lastStartDate(dateLocale);
  const after = view?.after ?? {};
  const afterYear = after.year == null ? null : written(after.year);
  const afterMonth = after.month == null ? null : written(after.month);
  const afterPrices = [
    ...(afterMonth == null
      ? []
      : [
          {
            text: t(`${COMPARE}.perMonth`, { price: afterMonth.frame }),
            amount: afterMonth.amount,
            wordsClass: wordsUnder(after.month?.plus != null),
          },
        ]),
    ...(afterYear == null
      ? []
      : [
          {
            text:
              afterMonth == null
                ? w.aYear(afterYear.frame)
                : t(`${COMPARE}.orYear`, { price: afterYear.frame }),
            amount: afterYear.amount,
            wordsClass: wordsUnder(after.year?.plus != null),
          },
        ]),
  ];
  const amounts = (
    <>
      {shownNow.month != null && (
        <p className="pr-month">
          <Written {...month(shownNow.month)} amountClass="pr-amount" wordsClass="pr-month-words" />
        </p>
      )}
      {shownNow.year != null && shownNow.year.value !== 0 && (
        <p className={shownNow.month == null ? 'pr-month' : 'pr-year'}>
          {shownNow.month == null ? (
            <Written
              {...yearAlone(shownNow.year)}
              amountClass="pr-amount"
              wordsClass="pr-month-words"
            />
          ) : (
            <Written {...year(shownNow.year)} wordsClass={wordsUnder(shownNow.year.plus != null)} />
          )}
        </p>
      )}
    </>
  );

  return (
    <section className={`pr-plan pr-plan-${plan}`} aria-labelledby={id}>
      <h2 id={id} className="pr-plan-name">
        {NAMED_PLANS[plan] ?? t(`plan.name.${plan}`)}
      </h2>
      {row.sold ? (
        <>
          <EitherForm
            plan={plan}
            lang={lang}
            dateLocale={dateLocale}
            country={country}
            offer={offer}
            held={paid && anyAmount && mayLackRate(country)}
          >
            {view != null && view.offer !== 'none' && (
              <EnterpriseOfferBlock
                heading={
                  view.offer === 'percent' ? w.offerTitleOff(percentOff(locale)) : w.offerTitle
                }
                price={anyAmount ? amounts : null}
                terms={<Written text={w.offerTerm(AMOUNT)} amount={date} />}
                after={
                  afterPrices.length === 0 ? null : (
                    <OfferAfter
                      sentence={w.offerAfter(AMOUNT, PRICES)}
                      date={date}
                      prices={afterPrices}
                    />
                  )
                }
              />
            )}
            <div className="pr-price">
              {(view == null || view.offer === 'none') && amounts}
              {enterprise && <p className="pr-contract">{t(`${COMPARE}.soldByContract`)}</p>}
              {paid && anyAmount && taxLineShows(price, row) && (
                <p className="pr-tax">{t(`${COMPARE}.taxIncluded.${row.tax}`)}</p>
              )}
            </div>
          </EitherForm>
          {enterprise ? (
            <TalkToUs offer={offer} lang={lang} country={country} />
          ) : (
            <Link className="button button-primary pr-go" to={getStartedPath(params, lang)}>
              {t('public.getStarted')}
            </Link>
          )}
        </>
      ) : (
        <p className="pr-not-sold">
          <Glyph name="info" size={18} weight={2.2} className="pr-not-sold-mark" />
          <span>{w.notSold(countryName(country, lang))}</span>
        </p>
      )}
      <dl className="pr-rows">
        {LIMIT_ORDER.map((key) => (
          <div key={key} className="pr-row pr-limit">
            <dt>{t(`${COMPARE}.limits.${LIMIT_KEYS[key]}`)}</dt>
            <dd data-room={t(`${COMPARE}.unlimited`)}>
              {limitText(plan, key, locale) ?? t(`${COMPARE}.unlimited`)}
            </dd>
          </div>
        ))}
        {SHOWN_FEATURES.map((feature) => (
          <div key={feature} className="pr-row">
            <dt>{t(`${COMPARE}.features.${feature}`)}</dt>
            <dd>
              <FeatureValue shown={hasFeature(plan, feature) ? 'in' : 'out'} lang={lang} />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Enterprise when the prices failed and the offer's own request did not (lead #197752): only what the offer answers, its terms and Talk to us. */
function OfferWithoutPrices({
  lang,
  dateLocale,
  country,
}: {
  lang: PricingLang;
  dateLocale: string;
  country: string;
}) {
  const t = i18next.getFixedT(lang);
  const w = PRICING_WORDS[lang];
  const id = useId();

  return (
    <section className="pr-plan pr-plan-enterprise" aria-labelledby={id}>
      <h2 id={id} className="pr-plan-name">
        {NAMED_PLANS.enterprise ?? t('plan.name.enterprise')}
      </h2>
      <EnterpriseOfferBlock
        heading={w.offerTitle}
        price={null}
        terms={<Written text={w.offerTerm(AMOUNT)} amount={lastStartDate(dateLocale)} />}
        after={null}
      />
      <TalkToUs offer lang={lang} country={country} />
    </section>
  );
}

/** Enterprise's Talk to us and the support address, in every card that has them; pending draws both as bars. */
function TalkToUs({
  offer,
  lang,
  country,
  pending = false,
}: {
  offer: boolean;
  lang: PricingLang;
  country: string;
  pending?: boolean;
}) {
  const t = i18next.getFixedT(lang);

  return (
    <div className="pr-talk">
      {pending ? (
        <span className="pr-bar pr-bar-go" />
      ) : (
        <a className="button pr-go" href={talkHref(offer, lang, country)}>
          {t(`${COMPARE}.talk`)}
        </a>
      )}
      <p className="pr-support">{pending ? <Bar text={SUPPORT} /> : SUPPORT}</p>
    </div>
  );
}

function FeatureMark({ value, lang }: { value: 'in' | 'out'; lang: PricingLang }) {
  const t = i18next.getFixedT(lang);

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
function FeatureValue({ shown, lang }: { shown: 'in' | 'out' | null; lang: PricingLang }) {
  return (
    <span className="pr-feature">
      {shown == null ? (
        <span className="pr-mark pr-feature-ghost">
          <span className="pr-ghost pr-ghost-glyph" />
          <Bar className="pr-feature-bar" />
        </span>
      ) : (
        <FeatureMark value={shown} lang={lang} />
      )}
      {(['in', 'out'] as const)
        .filter((value) => value !== shown)
        .map((value) => (
          <span key={value} className="pr-feature-room" aria-hidden="true">
            <FeatureMark value={value} lang={lang} />
          </span>
        ))}
    </span>
  );
}

/** The countries whose prices show before tax, with the tax named, as the AC names them: the price's form the page knows before the prices arrive. */
const TAX_ADDED_IN: Readonly<Record<string, TaxName>> = { US: 'sales_tax', CA: 'gst' };

/** A plan's prices and what stands with them, as bars: before tax where plus names one, else with it. */
function PriceBars({
  plan,
  lang,
  dateLocale,
  offer,
  plus,
  taxLine,
}: {
  plan: PlanKey;
  lang: PricingLang;
  dateLocale: string;
  offer: boolean;
  plus?: TaxName | undefined;
  taxLine?: TaxName | undefined;
}) {
  const t = i18next.getFixedT(lang);
  const w = PRICING_WORDS[lang];
  const enterprise = plan === 'enterprise';
  const paid = plan !== 'free';
  const frame =
    plus == null
      ? AMOUNT
      : t(`${COMPARE}.plusTax`, { price: AMOUNT, tax: t(`planAndBilling.taxNames.${plus}`) });
  const month = t(`${COMPARE}.perMonth`, { price: frame });
  const year = t(`${COMPARE}.orYear`, { price: frame });
  const date = lastStartDate(dateLocale);
  const priceBars = (
    <>
      <p className="pr-month">
        <BarWritten
          text={month}
          amountClass="pr-amount pr-ghost-amount"
          wordsClass="pr-month-words"
        />
      </p>
      {paid && (
        <p className="pr-year">
          <BarWritten
            text={year}
            amountClass="pr-ghost-year"
            wordsClass={wordsUnder(plus != null)}
          />
        </p>
      )}
    </>
  );

  return (
    <>
      {offer && (
        <EnterpriseOfferBlock
          heading={<Bar text={w.offerTitleOff(percentOff(numberTag(lang)))} />}
          price={priceBars}
          terms={<Bar text={<Written text={w.offerTerm(AMOUNT)} amount={date} />} />}
          after={
            <OfferAfter
              sentence={w.offerAfter(AMOUNT, PRICES)}
              date={date}
              prices={[month, year].map((text) => ({
                text,
                amount: FIGURES,
                wordsClass: wordsUnder(plus != null),
              }))}
              pending
            />
          }
        />
      )}
      <div className="pr-price">
        {!offer && priceBars}
        {enterprise && (
          <p className="pr-contract">
            <Bar text={t(`${COMPARE}.soldByContract`)} />
          </p>
        )}
        {paid && plus == null && (
          <p className="pr-tax">
            {taxLine == null ? (
              <Bar className="pr-ghost-tax" />
            ) : (
              <Bar text={t(`${COMPARE}.taxIncluded.${taxLine}`)} />
            )}
          </p>
        )}
      </div>
    </>
  );
}

/** Where only the prices say whether they come with tax, both forms keep their room, unseen, loading and loaded: the taller one sets the height, so the rows below hold still (sc-219436). */
function EitherForm({
  plan,
  lang,
  dateLocale,
  country,
  offer,
  held,
  children,
}: {
  plan: PlanKey;
  lang: PricingLang;
  dateLocale: string;
  country: string;
  offer: boolean;
  held: boolean;
  children: ReactNode;
}) {
  if (!held) return children;
  const { tax } = rowOf(country);
  const form = { plan, lang, dateLocale, offer };

  return (
    <div className="pr-either">
      <div className="pr-form">{children}</div>
      <div className="pr-form pr-form-room" aria-hidden="true">
        <PriceBars {...form} taxLine={tax} />
      </div>
      <div className="pr-form pr-form-room" aria-hidden="true">
        <PriceBars {...form} plus={tax} />
      </div>
    </div>
  );
}

/** The plan while the catalogue loads: its own lines, as the chosen country will show them, each as a bar, so nothing moves when the prices come. */
function LoadingPlan({
  plan,
  lang,
  dateLocale,
  country,
  today,
  release,
}: {
  plan: PlanKey;
  lang: PricingLang;
  dateLocale: string;
  country: string;
  today: number;
  release: number | null;
}) {
  const t = i18next.getFixedT(lang);
  const enterprise = plan === 'enterprise';
  const paid = plan !== 'free';
  const offer = enterprise && offerShows(country, today, release);

  return (
    <div className={`pr-plan pr-plan-${plan} pr-plan-loading`} aria-hidden="true">
      <p className="pr-plan-name">
        <Bar text={NAMED_PLANS[plan] ?? t(`plan.name.${plan}`)} />
      </p>
      <EitherForm
        plan={plan}
        lang={lang}
        dateLocale={dateLocale}
        country={country}
        offer={offer}
        held={paid && mayLackRate(country)}
      >
        <PriceBars
          plan={plan}
          lang={lang}
          dateLocale={dateLocale}
          offer={offer}
          plus={paid ? TAX_ADDED_IN[country] : undefined}
        />
      </EitherForm>
      {enterprise ? (
        <TalkToUs offer={offer} lang={lang} country={country} pending />
      ) : (
        <span className="pr-bar pr-bar-go" />
      )}
      <dl className="pr-rows">
        {LIMIT_ORDER.map((key) => (
          <div key={key} className="pr-row pr-limit">
            <dt>
              <Bar text={t(`${COMPARE}.limits.${LIMIT_KEYS[key]}`)} />
            </dt>
            <dd data-room={t(`${COMPARE}.unlimited`)}>
              <Bar className="pr-ghost-limit" />
            </dd>
          </div>
        ))}
        {SHOWN_FEATURES.map((feature) => (
          <div key={feature} className="pr-row">
            <dt>
              <Bar text={t(`${COMPARE}.features.${feature}`)} />
            </dt>
            <dd>
              <FeatureValue shown={null} lang={lang} />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
