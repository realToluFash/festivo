import {
  type AgainstPlan,
  type EventBudget,
  type OrganisationEvent,
  realtimeTopic,
} from '@soirely/api-client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { CardStep, OnCard, Says, TextAction } from '../../../components/SettingsParts.tsx';
import { dateLocale } from '../../../i18n/index.ts';
import { useAnsweredAgain } from '../../../tabKept.ts';
import { type Pair } from './againstPlan.ts';
import { Loading } from './BudgetArea.tsx';
import { wholeMoney } from './budgetArea.ts';
import { CoverCard } from './QuoteParts.tsx';
import { budgetPath } from './quotesArea.ts';
import { type CostRow, type CostsTable, costsCard } from './reportsCosts.ts';
import { useHubTopics } from './useHubTopics.ts';
import '../../../components/SettingsParts.css';
import './budget.css';
import './plan.css';
import './reportsCosts.css';

type Load =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'loaded'; budget: EventBudget; plan: AgainstPlan };

/** Reports' What it costs (sc-106), in place of the coming panel for anyone with budget.read: Budget's figures, read and never worked out here, and every row a way into Budget. */
export function ReportsCosts({ event }: { event: OrganisationEvent }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const locale = dateLocale();
  const answeredAgain = useAnsweredAgain();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  const read = useCallback(
    (current: () => boolean = () => true) =>
      Promise.all([api.budget(event.id), api.againstPlan(event.id)]).then(
        ([budget, plan]) => current() && setLoad({ kind: 'loaded', budget, plan }),
        () => current() && setLoad((was) => (was.kind === 'loaded' ? was : { kind: 'failed' })),
      ),
    [event.id],
  );

  useEffect(() => {
    let current = true;
    void read(() => current);

    return () => {
      current = false;
    };
  }, [read, attempt, answeredAgain]);

  const topics = useMemo(
    () => [
      realtimeTopic('EventBudget', event.id),
      realtimeTopic('EventHeadcount', event.id),
      realtimeTopic('EventQuotes', event.id),
      realtimeTopic('EventCheckIn', event.id),
    ],
    [event.id],
  );
  useHubTopics(
    topics,
    () => api.budgetSubscription(event.id),
    () => void read(),
    () => void read(),
  );

  const open = (
    <div className="rc-foot">
      <CardStep
        label={t('againstPlan.openBudget')}
        onClick={() => void navigate(budgetPath(event.id))}
      />
    </div>
  );
  const heading = (
    <h2 id="rc-title" className="rc-title">
      {t('reportsCosts.title')}
    </h2>
  );

  if (load.kind === 'loading')
    return (
      <section className="rc" aria-labelledby="rc-title">
        {heading}
        <Loading />
      </section>
    );

  if (load.kind === 'failed')
    return (
      <section className="rc" aria-labelledby="rc-title">
        {heading}
        <p className="desk-line is-ink">{t('budget.failed')}</p>
        <TextAction label={t('budget.tryAgain')} onClick={() => setAttempt((n) => n + 1)} />
      </section>
    );

  const card = costsCard(t, event.id, load.budget, load.plan, locale);

  if (card == null)
    return (
      <section className="rc" aria-labelledby="rc-title">
        {heading}
        <Says>{t('budget.noCosts')}</Says>
        {open}
      </section>
    );

  return (
    <section className="rc" aria-labelledby="rc-title">
      {heading}
      {card.after != null && (
        <div className="rc-after">
          {card.after.unrecorded && (
            <p className="plan-info">
              <Glyph name="info" size={16} weight={2.2} />
              <span>{t('againstPlan.unrecorded')}</span>
            </p>
          )}
          <dl className="rc-pairs">
            {card.after.pairs.map((pair) => (
              <div key={pair.label} className="rc-pair">
                <dt>{pair.label}</dt>
                <dd className="rc-pair-figure">{pair.figure}</dd>
                <dd className="rc-pair-sub">{pair.sub}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      <div className="rc-range">
        <CoverCard event={event}>
          {card.range.notPriced > 0 && (
            <ul className="desk-glass-tags">
              <li className="desk-glass">
                <span className="bt-dashed is-glass" aria-hidden="true" />
                {t('budget.notPricedCount', { count: card.range.notPriced })}
              </li>
            </ul>
          )}
          <p className="bt-figure">{card.range.figure}</p>
          <OnCard>{card.range.line}</OnCard>
          <CardPairs pairs={card.range.pairs} />
        </CoverCard>
      </div>
      {card.table != null && (
        <Table table={card.table} name={event.name} currency={load.budget.currency} />
      )}
      {open}
    </section>
  );
}

function CardPairs({ pairs }: { pairs: readonly Pair[] }) {
  return (
    <dl className="bt-pairs">
      {pairs.map((one) => (
        <div key={one.label} className="bt-pair">
          <dt>{one.label}</dt>
          <dd className="bt-pair-figure">{one.figure}</dd>
          <dd className="bt-pair-sub">{one.sub}</dd>
        </div>
      ))}
    </dl>
  );
}

function Table({ table, name, currency }: { table: CostsTable; name: string; currency: string }) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const money = (amount: string) => wholeMoney(amount, currency, locale);

  return (
    <div className="rc-table">
      <div className="rc-head" aria-hidden="true">
        <span />
        <span>{t('againstPlan.planned')}</span>
        <span>{t('againstPlan.committed')}</span>
        <span>{t('againstPlan.paid')}</span>
      </div>
      <ul className="rc-rows" aria-label={t('reportsCosts.title')}>
        {table.categories.map((row) => (
          <li key={row.key}>
            <Row row={row} money={money} />
          </li>
        ))}
      </ul>
      {table.quotes.length > 0 && (
        <>
          <h3 className="rc-sub">{t('againstPlan.across')}</h3>
          <ul className="rc-rows" aria-label={t('againstPlan.across')}>
            {table.quotes.map((row) => (
              <li key={row.key}>
                <Row row={row} money={money} />
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="rc-row is-total">
        <span className="rc-name">{name}</span>
        <Planned
          planned={table.event.planned}
          notPriced={table.event.notPriced}
          unpriced={false}
          money={money}
        />
        <Figure label={t('againstPlan.committed')} value={money(table.event.committed)} />
        <Figure label={t('againstPlan.paid')} value={money(table.event.paid)} />
        <span />
      </div>
    </div>
  );
}

function Row({ row, money }: { row: CostRow; money: (amount: string) => string }) {
  const { t } = useTranslation();

  return (
    <Link className="rc-row" to={row.to}>
      <span className="rc-name">
        <span>{row.name}</span>
        {row.line != null && <span className="rc-name-line">{row.line}</span>}
      </span>
      {row.planned == null ? (
        <span className="rc-cell">
          <span className="visually-hidden">{t('againstPlan.planned')}</span>
          <span className="rc-quiet">{t('againstPlan.nothingPlannedShort')}</span>
        </span>
      ) : (
        <Planned
          planned={row.planned}
          notPriced={row.notPriced}
          unpriced={row.unpriced}
          money={money}
        />
      )}
      {row.committed == null || row.paid == null ? (
        <span className="rc-cell is-span">
          <span className="rc-quiet">{t('reportsCosts.plannedOnly')}</span>
        </span>
      ) : (
        <>
          <Figure label={t('againstPlan.committed')} value={money(row.committed)} />
          <Figure label={t('againstPlan.paid')} value={money(row.paid)} />
        </>
      )}
      <Glyph name="chevron" size={16} weight={2.4} className="rc-chev" />
    </Link>
  );
}

function Planned({
  planned,
  notPriced,
  unpriced,
  money,
}: {
  planned: string;
  notPriced: number;
  unpriced: boolean;
  money: (amount: string) => string;
}) {
  const { t } = useTranslation();

  return (
    <span className="rc-cell">
      <span className="visually-hidden">{t('againstPlan.planned')}</span>
      <span className="rc-figure">
        {unpriced ? (
          <span className="bt-mark-word">
            <span className="bt-dashed" aria-hidden="true" />
            {t('budget.notPriced')}
          </span>
        ) : (
          money(planned)
        )}
      </span>
      {notPriced > 0 && !unpriced && (
        <span className="rc-count">{t('budget.notPricedCount', { count: notPriced })}</span>
      )}
    </span>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <span className="rc-cell">
      <span className="visually-hidden">{label}</span>
      <span className="rc-figure">{value}</span>
    </span>
  );
}
