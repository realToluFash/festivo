import { type RefObject, useEffect, useId, useMemo, useRef, useState } from 'react';

import { useComboboxKeys } from '../comboboxKeys.ts';
import { Dialog, TextAction } from '../components/SettingsParts.tsx';
import { Glyph } from '../components/Glyph.tsx';
import type { Lang } from './credits.ts';
import {
  type Load,
  PROVIDER_PAGES,
  RATES_WORDS,
  type Rate,
  type RatesStart,
  longDay,
  ratesOf,
  ruleFigures,
} from './messageRates.ts';
import { A_WORDS } from './planBillingA.ts';
import { PRICING_WORDS, countryName, countryOptions } from './pricing.ts';
import '../routes/app/settings/planAndBilling.css';
import './messageRates.css';

const LOAD_MS = 900;

/** Message rates (sc-149077): a dialog over Plan and billing that changes nothing, so it has no control that needs billing.manage. */
export function MessageRates({
  start,
  lang,
  locale,
  onClose,
}: {
  start: RatesStart;
  lang: Lang;
  locale: string;
  onClose: () => void;
}) {
  const w = RATES_WORDS[lang];
  const [country, setCountry] = useState(start.country);
  const [load, setLoad] = useState<Load>(start.load);
  const picker = useRef<HTMLInputElement>(null);
  const twilio = useRef<HTMLAnchorElement>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    if (start.focus !== 'link') return;
    const frame = requestAnimationFrame(() => twilio.current?.focus());

    return () => cancelAnimationFrame(frame);
  }, [start.focus]);

  const retry = () => {
    setLoad('loading');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setLoad('loaded');
      picker.current?.focus();
    }, LOAD_MS);
  };

  return (
    <Dialog
      title={w.title}
      verb={null}
      dismiss={w.close}
      first={picker}
      onDismiss={onClose}
      onConfirm={onClose}
    >
      <div className="mr">
        <CountryPicker
          ref={picker}
          lang={lang}
          country={country}
          typed={start.typed}
          onChoose={setCountry}
        />
        {load === 'loading' && (
          <p className="mr-loading" role="status">
            <span className="pb-ring" aria-hidden="true" />
            {w.loading}
          </p>
        )}
        {load === 'failed' && (
          <div className="pb-failed-in" role="alert">
            <span className="pb-diamond" aria-hidden="true" />
            <div className="desk-failed-words">
              <p className="desk-line is-ink">{w.failed}</p>
              <p className="desk-line">{A_WORDS[lang].failedLine}</p>
              <TextAction label={A_WORDS[lang].tryAgain} onClick={retry} />
            </div>
          </div>
        )}
        {load === 'loaded' && (
          <ul className="mr-rates" aria-live="polite">
            {ratesOf(start.world, country).map((rate) => (
              <RateRow
                key={rate.key}
                rate={rate}
                name={w.rate[rate.key](countryName(country, lang))}
                lang={lang}
                locale={locale}
              />
            ))}
          </ul>
        )}
        <RulePara lang={lang} locale={locale} twilioRef={twilio} />
      </div>
      {start.load === 'loading' && load === 'loading' && (
        <div className="bl-demo-only mr-demo-only">
          <p>Stand-in for the read finishing, in the demo only.</p>
          <button type="button" className="desk-text" onClick={() => setLoad('loaded')}>
            The rates load
          </button>
        </div>
      )}
    </Dialog>
  );
}

function RateRow({
  rate,
  name,
  lang,
  locale,
}: {
  rate: Rate;
  name: string;
  lang: Lang;
  locale: string;
}) {
  const w = RATES_WORDS[lang];

  return (
    <li className="mr-rate">
      <span className="mr-rate-name">{name}</span>
      {rate.figure == null ? (
        <span className="mr-rate-rule">
          <RuleMark />
          {w.byRule}
        </span>
      ) : (
        <span className="mr-rate-figure">{w.credits(rate.figure, locale)}</span>
      )}
      {rate.changes.length > 0 && (
        <ul className="mr-changes">
          {rate.changes.map((change) => {
            const day = longDay(change.from, locale);

            return (
              <li key={change.from} className="mr-change">
                <Glyph name="calendar" size={15} weight={2.2} className="mr-change-mark" />
                {change.figure == null
                  ? w.fromRule(day)
                  : w.from(day, w.credits(change.figure, locale))}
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

function RulePara({
  lang,
  locale,
  twilioRef,
}: {
  lang: Lang;
  locale: string;
  twilioRef: RefObject<HTMLAnchorElement | null>;
}) {
  const w = RATES_WORDS[lang];
  const figures = ruleFigures(lang, locale);

  return (
    <div className="mr-rule">
      <p>{w.rule(figures.divisor, figures.price, figures.credits)}</p>
      <p className="mr-links">
        <a
          ref={twilioRef}
          className="mr-out"
          href={PROVIDER_PAGES.twilio}
          target="_blank"
          rel="noopener noreferrer"
        >
          {w.twilio}
          <ExternalMark />
          <span className="mr-hidden">{w.newTab}</span>
        </a>
        <a className="mr-out" href={PROVIDER_PAGES.meta} target="_blank" rel="noopener noreferrer">
          {w.meta}
          <ExternalMark />
          <span className="mr-hidden">{w.newTab}</span>
        </a>
      </p>
    </div>
  );
}

/** Pricing's country combobox (sc-127912), on Plan and billing: type to narrow, arrows to move, Enter or a click to choose. */
function CountryPicker({
  ref,
  lang,
  country,
  typed: startTyped,
  onChoose,
}: {
  ref: RefObject<HTMLInputElement | null>;
  lang: Lang;
  country: string;
  typed: string | null;
  onChoose: (country: string) => void;
}) {
  const w = RATES_WORDS[lang];
  const id = useId();
  const [open, setOpen] = useState(startTyped != null);
  const [typed, setTyped] = useState<string | null>(startTyped);
  const options = useMemo(() => countryOptions(lang, typed ?? ''), [lang, typed]);
  const shown = typed ?? countryName(country, lang);

  function close() {
    setOpen(false);
    setTyped(null);
  }

  function choose(code: string) {
    onChoose(code);
    close();
    ref.current?.focus();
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
    <div className="mr-field">
      <label className="mr-label" htmlFor={`${id}-input`}>
        {w.country}
      </label>
      <div className="mr-combo">
        <input
          ref={ref}
          id={`${id}-input`}
          className="mr-combo-input"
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
            if (open && event.key === 'Escape') event.stopPropagation();
            keys.onKeyDown(event);
          }}
          onBlur={(event) => {
            if (!event.currentTarget.parentElement?.contains(event.relatedTarget)) close();
          }}
        />
        <Glyph name="chevdown" size={18} weight={2.3} className="mr-combo-chev" />
        {open && (
          <ul
            id={`${id}-list`}
            className="mr-combo-list"
            role="listbox"
            aria-label={PRICING_WORDS[lang].countries}
          >
            {options.length === 0 && (
              <li className="mr-combo-none" role="presentation">
                {PRICING_WORDS[lang].noCountry(typed ?? '')}
              </li>
            )}
            {options.map((option, index) => (
              <li
                key={option.code}
                id={`${id}-${index}`}
                role="option"
                aria-selected={index === keys.active}
                className={index === keys.active ? 'mr-combo-option is-active' : 'mr-combo-option'}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(option.code)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') choose(option.code);
                }}
              >
                <span>{option.name}</span>
                {option.code === country && (
                  <Glyph name="tick" size={18} weight={2.6} className="mr-combo-tick" />
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
