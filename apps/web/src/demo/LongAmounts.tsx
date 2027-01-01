import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import { CardStep, OnCard } from '../components/SettingsParts.tsx';
import { dateLocale } from '../i18n/index.ts';
import { cardFigure, perHeadPairs, wholeMoney } from '../routes/app/events/budgetArea.ts';
import { CardFigure } from '../routes/app/events/BudgetParts.tsx';
import { CostsTable } from '../routes/app/events/CostsTable.tsx';
import { shortDay } from '../routes/app/events/quotesArea.ts';
import { CURRENCY, QUOTES } from './budget.ts';
import { BudgetCard, BudgetShell, CardPairs, GlassTags, PageTitle } from './BudgetParts.tsx';
import { budgetAt } from './budgetSample.ts';
import { type SampleEvent } from './events.ts';
import {
  LONG_BUDGET,
  LONG_QUOTE,
  type LongCost,
  type TableCost,
  longBudget,
  longQuote,
  longTable,
} from './longAmounts.ts';
import './longAmounts.css';
import './whatItCosts.css';

const VENDOR = 'The Landmark';

function CostCard({
  event,
  cost,
  label,
  head = null,
}: {
  event: SampleEvent;
  cost: TableCost;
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
      <CardFigure figure={figure} />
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
      <CardFigure figure={wholeMoney(longQuote(cost), CURRENCY, locale)} />
      <OnCard>
        {t('quotes.quotedOn', { day: shortDay(day, locale), difference: t('quotes.matches') })}
      </OnCard>
    </BudgetCard>
  );
}

/** Reports' What it costs on sc-215667's event: the range card, whose amount is its first line, and sc-220651's table where the state asks for it. */
export function LongCosts({
  event,
  cost,
  table = false,
}: {
  event: SampleEvent;
  cost: TableCost;
  table?: boolean;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  return (
    <section className="desk-block wic" aria-labelledby="wic-title">
      <h2 id="wic-title" className="wic-title">
        {t('reportsCosts.title')}
      </h2>
      <div className="wic-range">
        <CostCard event={event} cost={cost} label={t('reportsCosts.title')} />
      </div>
      {table && (
        <>
          <CostsTable table={longTable(t, cost)} name={event.name} currency={CURRENCY} />
          <div className="wic-foot">
            <CardStep
              label={t('againstPlan.openBudget')}
              onClick={() => void navigate(budgetAt())}
            />
          </div>
        </>
      )}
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
