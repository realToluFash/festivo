import { formattingLocale } from '@soirely/domain';
import i18next from 'i18next';
import { useId, useMemo, useState } from 'react';
import { I18nextProvider } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';

import { Brand } from '../components/Brand.tsx';
import { Glyph } from '../components/Glyph.tsx';
import { pageTitle, usePageTitle } from '../pageTitle.ts';
import { PageFooter } from './BoardPage.tsx';
import { CountryPicker } from './CountryPicker.tsx';
import {
  FEATURE_ORDER,
  LIMIT_KEYS,
  LIMIT_ORDER,
  NAMED_PLANS,
  PLANS,
  PRICING_WORDS,
  type PlanKey,
  type PricingLang,
  type PricingState,
  SAMPLE_TODAY,
  SUPPORT,
  type Shown,
  amountText,
  countryName,
  foundingPrice,
  hasFeature,
  lastStartDate,
  limitText,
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
import '../routes/public/pricing.css';
import '../routes/public/pricingCountry.css';

const COMPARE = 'planAndBilling.compare';
const AMOUNT = '\u2063';

/** A sentence of copy with its amount kept whole: the amount never breaks across two lines, the words around it may. */
function Written({
  text,
  amount,
  amountClass = 'pr-whole',
  wordsClass,
}: {
  text: string;
  amount: string;
  amountClass?: string;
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

/** A month line before tax: its words sit under the amount, so the amount's width cannot move them (qa2 #142607). */
const wordsUnder = (plus: string | null | undefined) =>
  plus == null ? undefined : 'pr-month-words';

/** /pricing (sc-131639): the four plans (sc-181851) in the visitor's country's currency, for somebody with no account. */
export function PricingPage() {
  const [params] = useSearchParams();
  const state = pricingStateOf(params.get('state'));
  const browser = params.get('browser') ?? state.browser;

  return <PricingBoard key={`${state.key}:${browser}`} state={state} browser={browser} />;
}

function PricingBoard({ state, browser }: { state: PricingState; browser: string }) {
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
          <Link className="button demo-dense" to="/demo/sign-in">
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
        <PageFooter language={lang} onChoose={(code) => setLang(pageLangOf(code))} shown={lang} />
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
    return (
      <div className="pr-failed" role="alert">
        <Glyph name="alert" size={20} weight={2.2} className="pr-failed-mark" />
        <p>{w.failed}</p>
      </div>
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
          providerSays={state.providerSays ?? true}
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
  providerSays,
}: {
  plan: PlanKey;
  lang: PricingLang;
  dateLocale: string;
  country: string;
  today: number;
  published: boolean;
  providerSays: boolean;
}) {
  const t = i18next.getFixedT(lang);
  const w = PRICING_WORDS[lang];
  const id = useId();
  const locale = numberTag(lang);
  const row = rowOf(country);
  const price = planPrice(plan, row, providerRate(country, providerSays), published, country);
  const enterprise = plan === 'enterprise';
  const paid = plan !== 'free';
  const offer = enterprise && offerShows(country, today);
  const founding = price == null ? null : foundingPrice(price);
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

  return (
    <section className={`pr-plan pr-plan-${plan}`} aria-labelledby={id}>
      <h2 id={id} className="pr-plan-name">
        {NAMED_PLANS[plan] ?? t(`plan.name.${plan}`)}
      </h2>
      {row.sold ? (
        <>
          <div className="pr-price">
            {price != null && (
              <>
                <p className="pr-month">
                  <Written
                    {...month(price.month)}
                    amountClass="pr-amount"
                    wordsClass={wordsUnder(price.month.plus)}
                  />
                </p>
                {price.year.value !== 0 && (
                  <p className="pr-year">
                    <Written {...year(price.year)} />
                  </p>
                )}
              </>
            )}
            {enterprise && <p className="pr-contract">{t(`${COMPARE}.soldByContract`)}</p>}
            {paid && taxLineShows(price, row) && (
              <p className="pr-tax">{t(`${COMPARE}.taxIncluded.${row.tax}`)}</p>
            )}
          </div>
          {offer && (
            <div className="pr-offer">
              <p className="pr-offer-title">{w.offerTitle(percentOff(locale))}</p>
              {founding != null && (
                <div className="pr-offer-price">
                  <p>
                    <Written {...month(founding.month)} />
                  </p>
                  <p>
                    <Written {...year(founding.year)} />
                  </p>
                </div>
              )}
              <p>{w.offerTerm(lastStartDate(dateLocale))}</p>
            </div>
          )}
          {enterprise ? (
            <div className="pr-talk">
              <a className="button pr-go" href={talkHref(offer, lang, country)}>
                {t(`${COMPARE}.talk`)}
              </a>
              <p className="pr-support">{SUPPORT}</p>
            </div>
          ) : (
            <Link className="button button-primary pr-go" to="/demo/create-account">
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
          <div key={key} className="pr-row">
            <dt>{t(`${COMPARE}.limits.${LIMIT_KEYS[key]}`)}</dt>
            <dd>{limitText(plan, key, locale) ?? t(`${COMPARE}.unlimited`)}</dd>
          </div>
        ))}
        {FEATURE_ORDER.map((feature) => (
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
const TAX_ADDED_IN: Readonly<Record<string, string>> = { US: 'sales_tax', CA: 'gst' };
const GAP = '\u00a0';

/** Words the plan will show, drawn as grey bars of their own size, so each line wraps and stands as it will. */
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

/** The plan while the catalogue loads: its own lines, as the chosen country will show them, each as a bar, so nothing moves when the prices come. */
function LoadingPlan({
  plan,
  lang,
  dateLocale,
  country,
  today,
}: {
  plan: PlanKey;
  lang: PricingLang;
  dateLocale: string;
  country: string;
  today: number;
}) {
  const t = i18next.getFixedT(lang);
  const w = PRICING_WORDS[lang];
  const enterprise = plan === 'enterprise';
  const paid = plan !== 'free';
  const plus = paid ? TAX_ADDED_IN[country] : undefined;
  const frame =
    plus == null
      ? AMOUNT
      : t(`${COMPARE}.plusTax`, { price: AMOUNT, tax: t(`planAndBilling.taxNames.${plus}`) });
  const month = t(`${COMPARE}.perMonth`, { price: frame });
  const year = t(`${COMPARE}.orYear`, { price: frame });

  return (
    <div className={`pr-plan pr-plan-${plan} pr-plan-loading`} aria-hidden="true">
      <p className="pr-plan-name">
        <Bar text={NAMED_PLANS[plan] ?? t(`plan.name.${plan}`)} />
      </p>
      <div className="pr-price">
        <p className="pr-month">
          <BarWritten
            text={month}
            amountClass="pr-amount pr-ghost-amount"
            wordsClass={wordsUnder(plus)}
          />
        </p>
        {paid && (
          <>
            <p className="pr-year">
              <BarWritten text={year} amountClass="pr-ghost-year" />
            </p>
            {enterprise && (
              <p className="pr-contract">
                <Bar text={t(`${COMPARE}.soldByContract`)} />
              </p>
            )}
            {plus == null && (
              <p className="pr-tax">
                <Bar className="pr-ghost-tax" />
              </p>
            )}
          </>
        )}
      </div>
      {enterprise && offerShows(country, today) && (
        <div className="pr-offer">
          <p className="pr-offer-title">
            <Bar text={w.offerTitle(percentOff(numberTag(lang)))} />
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
            <Bar text={w.offerTerm(lastStartDate(dateLocale))} />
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
        {LIMIT_ORDER.map((key) => (
          <div key={key} className="pr-row">
            <dt>
              <Bar text={t(`${COMPARE}.limits.${LIMIT_KEYS[key]}`)} />
            </dt>
            <dd>
              <Bar className="pr-ghost-limit" />
            </dd>
          </div>
        ))}
        {FEATURE_ORDER.map((feature) => (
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
