import type { ReactNode } from 'react';

import { Glyph } from '../components/Glyph.tsx';
import { BILLING_WORDS as W, type Currency, type Pack, creditsWord, money } from './billing.ts';
import {
  CATALOGUE,
  COMPARE_WORDS,
  type Catalogue,
  type PaidKey,
  type Period,
} from './comparePlans.ts';
import { countryName } from './pricing.ts';
import './billing.css';

export type Hosted =
  | { kind: 'pack'; pack: Pack }
  | { kind: 'plan'; plan?: PaidKey; period?: Period }
  | { kind: 'update' };

export function WaitInset({
  look,
  words,
  onLand,
  landLabel,
  className,
}: {
  look: 'waiting' | 'slow';
  words: string;
  onLand: (() => void) | undefined;
  landLabel: string;
  className?: string;
}) {
  return (
    <div className={className == null ? 'bl-inset bl-drop' : `bl-inset bl-drop ${className}`}>
      {look === 'waiting' ? (
        <span className="pending-spinner" aria-hidden="true" />
      ) : (
        <Glyph name="clock" size={18} weight={2.2} />
      )}
      <div className="bl-inset-words">
        {look === 'waiting' ? (
          <p>{words}</p>
        ) : (
          <>
            <p>{W.slow}</p>
            <p className="bl-inset-under">{W.slowEmail}</p>
          </>
        )}
      </div>
      {onLand != null && (
        <button type="button" className="bl-stand-in" onClick={onLand}>
          {landLabel}
        </button>
      )}
    </div>
  );
}

export function HostedStandIn({
  hosted,
  currency,
  catalogue = CATALOGUE,
  country,
  called = 'Ire Events',
  locale,
  onPay,
  onFail,
  onSave,
}: {
  hosted: Hosted;
  currency: Currency;
  /** The catalogue at the billing account's country's prices (sc-181855). */
  catalogue?: Catalogue;
  /** The billing account's country, which Paddle's checkout opens with filled in. */
  country?: string;
  /** The organisation as the page under the checkout names it. */
  called?: string;
  locale: string;
  onPay: () => void;
  onFail: () => void;
  onSave: () => void;
}) {
  const passed: ReactNode[] =
    hosted.kind === 'update'
      ? [`The customer: the billing account of ${called}`, 'The subscription']
      : hosted.kind === 'plan'
        ? [
            `The catalogue item: ${COMPARE_WORDS.en.names[hosted.plan ?? 'enterprise']}, ${(hosted.period === 'year' ? COMPARE_WORDS.en.perYear : COMPARE_WORDS.en.perMonth)(money(catalogue[hosted.plan ?? 'enterprise'].prices[currency][hosted.period ?? 'month'], currency, locale))}`,
            `The currency: ${currency}`,
            ...(country == null
              ? []
              : [`The address country: ${countryName(country, 'en')}, filled in`]),
            `The customer: the billing account of ${called}`,
            `The organisation: ${called}`,
          ]
        : [
            `The catalogue item: ${creditsWord(hosted.pack.credits, locale)}, ${money(hosted.pack.price[currency], currency, locale)}`,
            `The currency: ${currency}`,
            `The customer: the billing account of ${called}`,
            `The organisation: ${called}`,
          ];

  return (
    <div className="bl-hosted">
      <p className="desk-line">{W.standInLine}</p>
      <ul className="bl-hosted-list">
        {passed.map((line, index) => (
          <li key={index}>{line}</li>
        ))}
      </ul>
      <div className="bl-demo-only">
        <p>Stand-ins for what happens inside Paddle’s page, in the demo only.</p>
        {hosted.kind === 'update' ? (
          <button type="button" className="desk-text" onClick={onSave}>
            Save a new card
          </button>
        ) : (
          <>
            <button type="button" className="desk-text" onClick={onPay}>
              Pay
            </button>
            {hosted.kind === 'pack' && (
              <button type="button" className="desk-text" onClick={onFail}>
                The payment fails
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
