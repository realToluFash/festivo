import { useNavigate } from 'react-router';

import { CardStep, OnCard, Says } from '../components/SettingsParts.tsx';
import { CostsTable } from '../routes/app/events/CostsTable.tsx';
import { CURRENCY } from './budget.ts';
import { BudgetCard, CardPairs, DashedMark, Figure, GlassTags, InfoLine } from './BudgetParts.tsx';
import { budgetAt } from './budgetSample.ts';
import { BUDGET_WORDS } from './budgetWords.ts';
import { type SampleEvent } from './events.ts';
import { PLAN_WORDS as W } from './planWords.ts';
import { type CostsView, afterOf, rangeOf, tableOf } from './whatItCosts.ts';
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
      {view.vendors && <CostsTable table={tableOf(view)} name={event.name} currency={CURRENCY} />}
      {open}
    </section>
  );
}
