import { LOCALES, formattingLocale } from '@soirely/domain';
import { type RefObject, useLayoutEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { Brand } from '../components/Brand.tsx';
import { usePageTitle } from '../pageTitle.ts';
import { usePhoneWidth } from '../phoneWidth.ts';
import { FRONT_WORDS, type FrontState, type FrontWords, frontStateOf } from './frontPage.ts';
import {
  PRICING_PATH,
  type PricingLang,
  foundingLineShows,
  lastStartDate,
  pageLangOf,
} from './pricing.ts';
import { supportsFitAboveAsk } from './rules.ts';
import './frontPage.css';

/** / as sc-166422 draws it: the guest list that keeps up, three supports, the ask, the second order. Signed in it is the same page. */
export function FrontPage() {
  const [params] = useSearchParams();
  const state = frontStateOf(params.get('state'));
  const browser = params.get('browser') ?? state.browser;

  return <FrontPageBoard key={`${state.key}:${browser}`} state={state} browser={browser} />;
}

/** Whether the ask goes above the supports: when `forced`, or when, laid after them, it would end below the window. Measured from the parts' heights, so it reads the same whichever order is shown, and again whenever a part's height changes, as when the web font swaps in. */
function useAskFirst(
  lead: RefObject<HTMLElement | null>,
  supports: RefObject<HTMLElement | null>,
  ask: RefObject<HTMLElement | null>,
  lang: PricingLang,
  forced: boolean,
): boolean {
  const [fits, setFits] = useState(true);
  const askFirst = forced || !fits;

  useLayoutEffect(() => {
    const measure = () => {
      if (lead.current == null || supports.current == null || ask.current == null) return;
      const gap = parseFloat(getComputedStyle(lead.current.parentElement!).rowGap) || 0;
      setFits(
        supportsFitAboveAsk({
          leadBottom: lead.current.getBoundingClientRect().bottom + window.scrollY,
          supports: supports.current.getBoundingClientRect().height,
          ask: ask.current.getBoundingClientRect().height,
          gap,
          window: window.innerHeight,
        }),
      );
    };
    measure();
    window.addEventListener('resize', measure);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    for (const part of [lead.current, supports.current, ask.current])
      if (part != null) observer?.observe(part);

    return () => {
      window.removeEventListener('resize', measure);
      observer?.disconnect();
    };
  }, [lead, supports, ask, lang, askFirst]);

  return askFirst;
}

function FrontPageBoard({ state, browser }: { state: FrontState; browser: string }) {
  const [chosen, setChosen] = useState<PricingLang | null>(null);
  const lang = chosen ?? pageLangOf(browser);
  const phone = usePhoneWidth();
  const lead = useRef<HTMLDivElement>(null);
  const supports = useRef<HTMLDivElement>(null);
  const askRef = useRef<HTMLDivElement>(null);
  const askFirst = useAskFirst(lead, supports, askRef, lang, phone || state.askUp === true);
  const w = FRONT_WORDS[lang];
  usePageTitle('Soirely');

  const working = lang === 'en' ? '' : ' fp-working';
  const ask = (
    <Ask
      w={w}
      lang={lang}
      date={lastStartDate(formattingLocale(lang, browser))}
      today={state.today}
      at={askRef}
    />
  );

  return (
    <div className="front fp" lang={lang}>
      <header className="front-header">
        <Brand />
        <label className="button language-pill">
          <span className="visually-hidden">{w.language}</span>
          <span className="language-pill-face" aria-hidden="true">
            <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor">
              <circle cx="8" cy="8" r="6.25" />
              <path d="M1.75 8h12.5M8 1.75c1.75 1.9 2.5 4 2.5 6.25S9.75 12.35 8 14.25C6.25 12.35 5.5 10.25 5.5 8S6.25 3.65 8 1.75Z" />
            </svg>
            <span className="language-pill-name">
              {LOCALES.find((one) => one.code === lang)?.nativeName}
            </span>
            <span className="language-pill-code">{lang.toUpperCase()}</span>
            <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor">
              <path d="m4 6 4 4 4-4" strokeWidth="1.5" />
            </svg>
          </span>
          <select
            value={chosen ?? ''}
            onChange={(e) =>
              setChosen(e.target.value === '' ? null : (e.target.value as PricingLang))
            }
            aria-label={w.language}
          >
            <option value="">
              {w.automatic} ({lang})
            </option>
            {LOCALES.map((one) => (
              <option key={one.code} value={one.code} lang={one.code}>
                {one.nativeName}
              </option>
            ))}
          </select>
        </label>
        <Link className="link-button" to={PRICING_PATH}>
          {w.pricing}
        </Link>
        <Link className="button" to="/demo/sign-in">
          {w.signIn}
        </Link>
      </header>
      <main id="content" className="fp-main">
        <div ref={lead} className={`fp-lead${working}`}>
          <h1 className="fp-headline">{w.headline}</h1>
          <p className="fp-line">{w.line}</p>
        </div>
        {askFirst && ask}
        <div ref={supports} className={`fp-supports${working}`}>
          {w.supports.map((one) => (
            <section key={one.heading} className="fp-support">
              <h2>{one.heading}</h2>
              <p>{one.proof}</p>
            </section>
          ))}
        </div>
        {!askFirst && ask}
        <section className={`fp-second${working}`}>
          <h2>{w.secondHeading}</h2>
          <ul>
            {w.secondOrder.map((one) => (
              <li key={one}>{one}</li>
            ))}
          </ul>
        </section>
      </main>
      <footer className="front-footer">
        <Link className="link-button link-button-quiet" to="/status">
          {w.status}
        </Link>
      </footer>
      <div className="fp-demo-only">
        <p>
          Demo only. The English is sc-166422’s Words section, word for word. Spanish, French and
          Portuguese are the demo’s own, outlined dashed, until l10n’s translation ticket. The
          language pill is drawn here so each state can hold its own language; the product keeps the
          header’s LanguagePicker pill as it is, Automatic first. Automatic follows the sample
          browser ({browser}), and the founding date is written as Pricing writes it for that
          browser.
        </p>
        <Link className="link-button" to="/demo">
          All states in the demo
        </Link>
      </div>
    </div>
  );
}

function Ask({
  w,
  lang,
  date,
  today,
  at,
}: {
  w: FrontWords;
  lang: PricingLang;
  date: string;
  today: number;
  at: RefObject<HTMLDivElement | null>;
}) {
  return (
    <div ref={at} className="fp-ask">
      <div className="fp-ask-buttons">
        <Link className="button button-primary fp-ask-button" to="/demo/create-account">
          {w.getStarted}
        </Link>
        <Link className="button fp-ask-button" to={PRICING_PATH}>
          {w.pricing}
        </Link>
      </div>
      {foundingLineShows(today) && (
        <p className={`fp-founding${lang === 'en' ? '' : ' fp-working'}`}>{w.founding(date)}</p>
      )}
    </div>
  );
}
