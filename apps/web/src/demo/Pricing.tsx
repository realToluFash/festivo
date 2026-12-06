import i18next from 'i18next';
import { useId, useMemo, useRef, useState } from 'react';
import { I18nextProvider } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';

import { useComboboxKeys } from '../comboboxKeys.ts';
import { Brand } from '../components/Brand.tsx';
import { Glyph } from '../components/Glyph.tsx';
import { pageTitle, usePageTitle } from '../pageTitle.ts';
import { PageFooter } from './BoardPage.tsx';
import {
  FEATURE_ORDER,
  LIMIT_KEYS,
  LIMIT_ORDER,
  PLANS,
  PRICING_WORDS,
  type PlanKey,
  type PricingLang,
  type PricingState,
  SAMPLE_TODAY,
  countryName,
  countryOptions,
  foundingPrice,
  hasFeature,
  lastStartDate,
  limitText,
  offerShows,
  pageLangOf,
  percentOff,
  planPrice,
  pricingLang,
  pricingStateOf,
  rowOf,
  startCountry,
  talkHref,
  writtenIn,
} from './pricing.ts';
import './pricing.css';

const COMPARE = 'planAndBilling.compare';

/** /pricing (sc-131639): the two plans in the visitor's country's currency, for somebody with no account. */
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
  const locale = writtenIn(lang, browser);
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
        <div className="pr-column">
          <h1 className="pr-title">{w.title}</h1>
          <CountryField
            lang={lang}
            country={country}
            startOpen={state.picker === true}
            onChoose={setCountry}
          />
          <Plans state={state} lang={lang} locale={locale} country={country} />
        </div>
      </main>
      <I18nextProvider i18n={local}>
        <PageFooter language={lang} onChoose={(code) => setLang(pricingLang(code))} shown={lang} />
      </I18nextProvider>
      <div className="demo-way-in">
        <Link className="link-button" to="/demo">
          All states in the demo
        </Link>
      </div>
    </div>
  );
}

/** A combobox: type to narrow the list, arrows to move, Enter or a click to choose. Leaving it puts the chosen country's name back. */
function CountryField({
  lang,
  country,
  startOpen,
  onChoose,
}: {
  lang: PricingLang;
  country: string;
  startOpen: boolean;
  onChoose: (country: string) => void;
}) {
  const w = PRICING_WORDS[lang];
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(startOpen);
  const [typed, setTyped] = useState<string | null>(null);
  const options = useMemo(() => countryOptions(lang, typed ?? ''), [lang, typed]);
  const shown = typed ?? countryName(country, lang);

  function close() {
    setOpen(false);
    setTyped(null);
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

  return (
    <div className="pr-country">
      <label className="pr-label" htmlFor={`${id}-input`}>
        {w.country}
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
          aria-activedescendant={keys.active >= 0 ? `${id}-${keys.active}` : undefined}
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
            if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
              setOpen(true);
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
          <ul id={`${id}-list`} className="pr-combo-list" role="listbox" aria-label={w.countries}>
            {options.length === 0 && (
              <li className="pr-combo-none" role="presentation">
                {w.noCountry(typed ?? '')}
              </li>
            )}
            {options.map((option, index) => (
              <li
                key={option.code}
                id={`${id}-${index}`}
                role="option"
                aria-selected={index === keys.active}
                className={index === keys.active ? 'pr-combo-option is-active' : 'pr-combo-option'}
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

function Plans({
  state,
  lang,
  locale,
  country,
}: {
  state: PricingState;
  lang: PricingLang;
  locale: string;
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
      <div className="pr-plans" aria-busy="true">
        <p className="visually-hidden" role="status">
          {w.loading}
        </p>
        {PLANS.map((plan) => (
          <LoadingPlan key={plan} />
        ))}
      </div>
    );
  }

  return (
    <div className="pr-plans">
      {PLANS.map((plan) => (
        <Plan
          key={plan}
          plan={plan}
          lang={lang}
          locale={locale}
          country={country}
          today={state.today ?? SAMPLE_TODAY}
          published={state.published ?? true}
        />
      ))}
    </div>
  );
}

function Plan({
  plan,
  lang,
  locale,
  country,
  today,
  published,
}: {
  plan: PlanKey;
  lang: PricingLang;
  locale: string;
  country: string;
  today: number;
  published: boolean;
}) {
  const t = i18next.getFixedT(lang);
  const w = PRICING_WORDS[lang];
  const id = useId();
  const row = rowOf(country);
  const price = planPrice(plan, row.currency, locale, published);
  const enterprise = plan === 'enterprise';
  const offer = enterprise && offerShows(country, today);
  const founding = foundingPrice(row.currency, locale);

  return (
    <section className={`pr-plan pr-plan-${plan}`} aria-labelledby={id}>
      <h2 id={id} className="pr-plan-name">
        {t(`planAndBilling.planName.${plan}`)}
      </h2>
      {row.sold ? (
        <>
          <div className="pr-price">
            {price != null && (
              <>
                <p className="pr-month">
                  <span className="pr-amount">{price.month}</span> <span>{w.aMonth}</span>
                </p>
                <p className="pr-year">{w.aYear(price.year)}</p>
              </>
            )}
            {enterprise && <p className="pr-contract">{t(`${COMPARE}.soldByContract`)}</p>}
            {enterprise && price != null && row.withTax && (
              <p className="pr-tax">{t(`${COMPARE}.taxIncluded.${row.tax}`)}</p>
            )}
          </div>
          {offer && (
            <div className="pr-offer">
              <p className="pr-offer-title">{w.offerTitle(percentOff(locale))}</p>
              {price != null && (
                <p className="pr-offer-price">{w.offerPrice(founding.month, founding.year)}</p>
              )}
              <p>{w.offerTerm(lastStartDate(locale))}</p>
            </div>
          )}
          {enterprise ? (
            <a className="button pr-go" href={talkHref(offer)}>
              {t(`${COMPARE}.talk`)}
            </a>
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
              {hasFeature(plan, feature) ? (
                <span className="pr-mark is-in">
                  <Glyph name="tick" size={16} weight={2.6} className="pr-tick" />
                  {t(`${COMPARE}.included`)}
                </span>
              ) : (
                <span className="pr-mark is-out">
                  <span className="pr-empty" aria-hidden="true" />
                  {t(`${COMPARE}.notIncluded`)}
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** The plan's shape while the catalogue loads: a bar the height of each price line, the button and each row. */
function LoadingPlan() {
  return (
    <div className="pr-plan pr-plan-loading" aria-hidden="true">
      <span className="pr-bar pr-bar-name" />
      <div className="pr-price">
        <span className="pr-bar pr-bar-month" />
        <span className="pr-bar pr-bar-line" />
      </div>
      <span className="pr-bar pr-bar-go" />
      <div className="pr-rows">
        {[...LIMIT_ORDER, ...FEATURE_ORDER].map((key) => (
          <div key={key} className="pr-row">
            <span className="pr-bar pr-bar-row" />
          </div>
        ))}
      </div>
    </div>
  );
}
