import { Children, Fragment, type ReactNode, isValidElement } from 'react';
import { useTranslation } from 'react-i18next';

import { OnCard } from '../components/SettingsParts.tsx';
import { dateLocale } from '../i18n/index.ts';
import { cardFigure, perHeadPairs, wholeMoney } from '../routes/app/events/budgetArea.ts';
import { shortDay } from '../routes/app/events/quotesArea.ts';
import { CURRENCY, QUOTES } from './budget.ts';
import { BudgetCard, BudgetShell, CardPairs, GlassTags, PageTitle } from './BudgetParts.tsx';
import { budgetAt } from './budgetSample.ts';
import { type SampleEvent } from './events.ts';
import {
  LONG_BUDGET,
  LONG_QUOTE,
  type LongCost,
  bandOf,
  longBudget,
  longQuote,
  partsOf,
  piecesOf,
} from './longAmounts.ts';
import './longAmounts.css';

const VENDOR = 'The Landmark';

/** A card's large amount (sc-215667): a range breaks between its two amounts, and a figure only between groups of digits, once it is at its smallest. */
export function LongFigure({ children }: { children: string }) {
  const { t } = useTranslation();
  const pieces = piecesOf(t, children);

  return (
    <p className="la-figure">
      <span className="desk-unseen">{children}</span>
      <span className={`la-amount ${bandOf(pieces)}`} aria-hidden="true">
        {pieces.map((piece, index) => (
          <Fragment key={piece}>
            {index > 0 && ' '}
            <span className="la-piece">
              {partsOf(piece).map((part, at) => (
                <Fragment key={at}>
                  {at > 0 && <wbr />}
                  <span className="la-part">{part}</span>
                </Fragment>
              ))}
            </span>
          </Fragment>
        ))}
      </span>
    </p>
  );
}

/** The product's own card content with its large amount drawn as LongFigure, so the rest of the card stays live. */
export function withLongFigure(children: ReactNode): ReactNode {
  if (!isValidElement<{ children?: ReactNode; className?: string }>(children)) return children;
  const { className, children: inside } = children.props;
  if (className === 'bt-figure' && typeof inside === 'string')
    return <LongFigure>{inside}</LongFigure>;

  return children.type === Fragment ? Children.map(inside, withLongFigure) : children;
}

function CostCard({
  event,
  cost,
  label,
  head = null,
}: {
  event: SampleEvent;
  cost: LongCost;
  label: string;
  head?: string | null;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const budget = longBudget(cost);
  const { figure, lines } = cardFigure(t, budget, locale);

  return (
    <BudgetCard event={event} label={label}>
      {head != null && <p className="bud-card-label">{head}</p>}
      <LongFigure>{figure}</LongFigure>
      {lines.map((line) => (
        <OnCard key={line}>{line}</OnCard>
      ))}
      <CardPairs pairs={perHeadPairs(t, budget, locale)} />
    </BudgetCard>
  );
}

function QuoteCard({ event, cost }: { event: SampleEvent; cost: LongCost }) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const day = QUOTES.find((one) => one.vendorId === 'v5')?.quotedOn ?? '';

  return (
    <BudgetCard event={event} label={VENDOR}>
      <GlassTags tags={[{ word: t('vendors.categories.venue') }, { word: 'Priya Shah' }]} />
      <OnCard>{t('quotes.quoted')}</OnCard>
      <LongFigure>{wholeMoney(longQuote(cost), CURRENCY, locale)}</LongFigure>
      <OnCard>
        {t('quotes.quotedOn', { day: shortDay(day, locale), difference: t('quotes.matches') })}
      </OnCard>
    </BudgetCard>
  );
}

/** Reports' What it costs on sc-215667's event: the range card alone, whose amount is its first line. */
export function LongCosts({ event, cost }: { event: SampleEvent; cost: LongCost }) {
  const { t } = useTranslation();

  return (
    <section className="desk-block wic" aria-labelledby="wic-title">
      <h2 id="wic-title" className="wic-title">
        {t('reportsCosts.title')}
      </h2>
      <div className="wic-range">
        <CostCard event={event} cost={cost} label={t('reportsCosts.title')} />
      </div>
    </section>
  );
}

/** Budget's card, or a vendor's Quoted card, on sc-215667's event: the page's title and the card, nothing under them. */
export function LongAmountsPage({ event, state }: { event: SampleEvent; state: string }) {
  const { t } = useTranslation();
  const quoted = LONG_QUOTE[state];
  const budget = t('budget.title');

  return (
    <BudgetShell
      event={event}
      trail={
        quoted == null
          ? [{ label: budget }]
          : [{ label: budget, to: budgetAt('budget_long') }, { label: VENDOR }]
      }
    >
      {() => (
        <>
          <PageTitle title={quoted == null ? budget : VENDOR} />
          {quoted == null ? (
            <CostCard
              event={event}
              cost={LONG_BUDGET[state] ?? 'nine'}
              label={budget}
              head={t('budget.willCost')}
            />
          ) : (
            <QuoteCard event={event} cost={quoted} />
          )}
        </>
      )}
    </BudgetShell>
  );
}
