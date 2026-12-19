import { Link, useNavigate } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import { CardStep, OnCard, Says } from '../components/SettingsParts.tsx';
import {
  BudgetCard,
  CardPairs,
  DashedMark,
  Figure,
  GlassTags,
  InfoLine,
  MarkWord,
} from './BudgetParts.tsx';
import { budgetAt } from './budgetSample.ts';
import { BUDGET_WORDS } from './budgetWords.ts';
import { type SampleEvent } from './events.ts';
import { PLAN_WORDS as W } from './planWords.ts';
import {
  type CostRow,
  type CostsView,
  afterOf,
  costRows,
  eventRow,
  money,
  rangeOf,
} from './whatItCosts.ts';
import { COSTS_WORDS as C } from './whatItCostsWords.ts';
import './whatItCosts.css';

/** Reports' What it costs (sc-106): every figure Budget's, read and never summed, and every row a way into Budget. */
export function WhatItCosts({ event, view }: { event: SampleEvent; view: CostsView }) {
  const navigate = useNavigate();
  const open = (
    <div className="wic-foot">
      <CardStep label={W.openBudget} onClick={() => void navigate(budgetAt())} />
    </div>
  );

  if (view.empty)
    return (
      <section className="desk-block wic" aria-labelledby="wic-title">
        <h2 id="wic-title" className="wic-title">
          {C.title}
        </h2>
        <Says>{W.empty}</Says>
        {open}
      </section>
    );

  const range = rangeOf(view);
  const after = afterOf(view);

  return (
    <section className="desk-block wic" aria-labelledby="wic-title">
      <h2 id="wic-title" className="wic-title">
        {C.title}
      </h2>
      {after != null && (
        <div className="wic-after">
          {view.kind === 'unrecorded' && <InfoLine>{W.unrecorded}</InfoLine>}
          <dl className="wic-pairs">
            {after.map((pair) => (
              <div key={pair.label} className="wic-pair">
                <dt>{pair.label}</dt>
                <dd className="wic-pair-figure">{pair.figure}</dd>
                <dd className="wic-pair-sub">{pair.sub}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      <div className="wic-range">
        <BudgetCard event={event} label={W.planningTitle}>
          <GlassTags
            tags={
              range.notPriced === 0
                ? []
                : [
                    {
                      mark: <DashedMark glass />,
                      word: BUDGET_WORDS.notPricedCount(range.notPriced),
                    },
                  ]
            }
          />
          <Figure>{range.range}</Figure>
          <OnCard>{range.line}</OnCard>
          <CardPairs pairs={range.pairs} />
        </BudgetCard>
      </div>
      {view.vendors && <Table view={view} event={event} />}
      {open}
    </section>
  );
}

function Table({ view, event }: { view: CostsView; event: SampleEvent }) {
  const rows = costRows(view);
  const categories = rows.filter((row) => row.line == null);
  const quotes = rows.filter((row) => row.line != null);
  const total = eventRow(view);

  return (
    <div className="wic-table">
      <div className="wic-head" aria-hidden="true">
        <span />
        <span>{W.planned}</span>
        <span>{W.committed}</span>
        <span>{W.paid}</span>
      </div>
      <ul className="wic-rows" aria-label={C.title}>
        {categories.map((row) => (
          <li key={row.key}>
            <Row row={row} />
          </li>
        ))}
      </ul>
      {quotes.length > 0 && (
        <>
          <h3 className="wic-sub">{W.across}</h3>
          <ul className="wic-rows" aria-label={W.across}>
            {quotes.map((row) => (
              <li key={row.key}>
                <Row row={row} />
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="wic-row is-total">
        <span className="wic-name">{event.name}</span>
        <Planned planned={total.planned} notPriced={total.notPriced} unpriced={false} />
        <Figure2 label={W.committed} value={total.committed} />
        <Figure2 label={W.paid} value={total.paid} />
        <span className="wic-chev" />
      </div>
    </div>
  );
}

function Row({ row }: { row: CostRow }) {
  return (
    <Link className="wic-row" to={row.to}>
      <span className="wic-name">
        <span className="wic-name-title">{row.name}</span>
        {row.line != null && <span className="wic-name-line">{row.line}</span>}
      </span>
      {row.line != null && row.planned == null && !row.unpriced ? (
        <span className="wic-cell">
          <span className="desk-unseen">{W.planned}</span>
          <span className="wic-quiet">{W.nothingPlannedShort}</span>
        </span>
      ) : (
        <Planned planned={row.planned} notPriced={row.notPriced} unpriced={row.unpriced} />
      )}
      {row.committed == null ? (
        <span className="wic-cell is-span">
          <span className="wic-quiet">{C.plannedOnly}</span>
        </span>
      ) : (
        <>
          <Figure2 label={W.committed} value={row.committed} />
          <Figure2 label={W.paid} value={row.paid} />
        </>
      )}
      <Glyph name="chevron" size={16} weight={2.4} className="wic-chev" />
    </Link>
  );
}

function Planned({
  planned,
  notPriced,
  unpriced,
}: {
  planned: number | null;
  notPriced: number;
  unpriced: boolean;
}) {
  return (
    <span className="wic-cell">
      <span className="desk-unseen">{W.planned}</span>
      <span className="wic-figure">
        {unpriced || planned == null ? (
          <MarkWord mark={<DashedMark />} word={BUDGET_WORDS.notPriced} />
        ) : (
          money(planned)
        )}
      </span>
      {notPriced > 0 && !unpriced && (
        <span className="wic-count">{BUDGET_WORDS.notPricedCount(notPriced)}</span>
      )}
    </span>
  );
}

function Figure2({ label, value }: { label: string; value: number | null }) {
  return (
    <span className="wic-cell">
      <span className="desk-unseen">{label}</span>
      <span className="wic-figure">{value == null ? '' : money(value)}</span>
    </span>
  );
}
