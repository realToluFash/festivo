import { LOCALES, formattingLocale } from '@soirely/domain';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { Brand } from '../components/Brand.tsx';
import { usePageTitle } from '../pageTitle.ts';
import { FrontPageContent } from '../routes/public/FrontPageContent.tsx';
import { type FrontState, frontStateOf, frontWords } from './frontPage.ts';
import { legalPath } from './legal.ts';
import {
  type PricingLang,
  SUPPORT,
  foundingLineShows,
  lastStartDate,
  pageLangOf,
} from './pricing.ts';
import { signInPathFrom } from './previewSignIn.ts';
import { getStartedPath, pricingPathFrom } from './signUpClosed.ts';
import './frontPage.css';

/** / as sc-166422 draws it: the guest list that keeps up, three supports, the ask, the second order. Signed in it is the same page. */
export function FrontPage() {
  const [params] = useSearchParams();
  const state = frontStateOf(params.get('state'));
  const browser = params.get('browser') ?? state.browser;

  return <FrontPageBoard key={`${state.key}:${browser}`} state={state} browser={browser} />;
}

function FrontPageBoard({ state, browser }: { state: FrontState; browser: string }) {
  const [params] = useSearchParams();
  const [chosen, setChosen] = useState<PricingLang | null>(null);
  const lang = chosen ?? pageLangOf(browser);
  const w = frontWords(lang);
  usePageTitle('Soirely');

  const founding = foundingLineShows(state.today)
    ? w.founding(lastStartDate(formattingLocale(lang, browser)))
    : null;

  return (
    <div className="front" lang={lang}>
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
        <Link className="link-button" to={pricingPathFrom(params, lang)}>
          {w.pricing}
        </Link>
        <Link className="button" to={signInPathFrom(params, lang)}>
          {w.signIn}
        </Link>
      </header>
      <FrontPageContent
        words={w}
        language={lang}
        registerPath={getStartedPath(params, lang)}
        pricingPath={pricingPathFrom(params, lang)}
        founding={founding}
        forceAskFirst={state.askUp === true}
      />
      <footer className="front-footer fp-footer">
        <p className="fp-contact">
          <a className="link-button fp-contact-link" href={`mailto:${SUPPORT}`}>
            {w.contact}
          </a>
          <span className="fp-address">{SUPPORT}</span>
        </p>
        <nav className="fp-footer-links" aria-label={w.footerLinks}>
          <Link className="link-button link-button-quiet" to={legalPath('terms', lang)}>
            {w.terms}
          </Link>
          <Link className="link-button link-button-quiet" to={legalPath('privacy', lang)}>
            {w.privacy}
          </Link>
          <Link className="link-button link-button-quiet" to={legalPath('refund-policy', lang)}>
            {w.refund}
          </Link>
          <Link className="link-button link-button-quiet" to="/status">
            {w.status}
          </Link>
        </nav>
      </footer>
      <div className="fp-demo-only">
        <p>
          Demo only. Every word comes from the production catalogue, the keys the front page (/)
          reads, in each language as it stands, but Refund policy, Contact and the footer links’
          spoken name, new here and in [brackets] until they are translated. The language pill is
          drawn here so each state can hold its own language; the product keeps the header’s
          LanguagePicker pill as it is, Automatic first. Automatic follows the sample browser (
          {browser}), and the founding date is written as Pricing writes it for that browser.
        </p>
        <Link className="link-button" to="/demo">
          All states in the demo
        </Link>
      </div>
    </div>
  );
}
