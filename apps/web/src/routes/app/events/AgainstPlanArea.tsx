import {
  type EventBudget,
  type OrganisationEvent,
  type AgainstPlanComparison,
  realtimeTopic,
} from '@soirely/api-client';
import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal, flushSync } from 'react-dom';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { CardStep, OnCard, Says, TextAction } from '../../../components/SettingsParts.tsx';
import { useDeskTop } from '../../../deskTop.ts';
import { dateLocale } from '../../../i18n/index.ts';
import { useOwnOfflineNotice } from '../../../offline.ts';
import { pageTitle, usePageTitle } from '../../../pageTitle.ts';
import { useAnsweredAgain } from '../../../tabKept.ts';
import {
  type AcrossRow,
  type CategoryRow,
  type Fact,
  type Pair,
  type QuoteRow,
  acrossRows,
  afterPairs,
  categoryRows,
  planPairs,
  printedLine,
} from './againstPlan.ts';
import { CostEnd, Loading, NotLive } from './BudgetArea.tsx';
import { BudgetWithheld } from './BudgetWithheld.tsx';
import { wholeMoney } from './budgetArea.ts';
import { Amount, Block, BudgetRow, CoverCard, Rows } from './QuoteParts.tsx';
import { budgetPath, vendorPagePath } from './quotesArea.ts';
import { useHubTopics } from './useHubTopics.ts';
import { MovedHere } from './MovedHere.tsx';
import '../../../components/SettingsParts.css';
import '../../../components/eventsDesk.css';
import '../../../components/eventPage.css';
import './budget.css';
import './plan.css';

type Load =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'withheld' }
  | { kind: 'loaded'; plan: AgainstPlanComparison; budget: EventBudget };

/** Against plan (sc-89). Without `vendors` the read carries no comparison, and the page is not found, as without budget.read. */
export function AgainstPlanArea({ event }: { event: OrganisationEvent }) {
  const { t } = useTranslation();
  const desk = useDeskTop();
  const locale = dateLocale();
  const stale = useOwnOfflineNotice();
  const answeredAgain = useAnsweredAgain();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const { printing, print } = usePrint();
  const title = useRef<HTMLHeadingElement>(null);
  const home = budgetPath(event.id);

  const read = useCallback(
    (current: () => boolean = () => true) =>
      Promise.all([api.againstPlan(event.id), api.budget(event.id)]).then(
        ([plan, budget]) =>
          current() &&
          setLoad(plan.entitled ? { kind: 'loaded', plan, budget } : { kind: 'withheld' }),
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

  useScrolledToCategory(load.kind === 'loaded');

  const name = t('againstPlan.title');
  usePageTitle(pageTitle(t, [name, t('budget.title'), event.name]));

  if (load.kind === 'withheld') return <BudgetWithheld event={event} />;

  const empty =
    load.kind === 'loaded' && load.budget.lines.length === 0 && load.plan.across.length === 0;

  return (
    <div className="desk ev desk-page ev-page bt">
      <div className="ev-wide bt-page">
        <div className="ev-crumb-row">
          <nav className="ev-crumb" aria-label={t('budget.crumb')}>
            <ol>
              <li className="ev-crumb-part">
                <Link to="/app/events">{t('budget.events')}</Link>
              </li>
              <li className="ev-crumb-part">
                <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
                <Link className="ev-crumb-name" to={`/app/events/${encodeURIComponent(event.id)}`}>
                  {event.name}
                </Link>
              </li>
              <li className="ev-crumb-part">
                <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
                <Link className="ev-crumb-name" to={home}>
                  {t('budget.title')}
                </Link>
              </li>
              <li className="ev-crumb-part" aria-current="page">
                <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
                <span className="ev-crumb-name">{name}</span>
              </li>
            </ol>
          </nav>
          {desk.bell}
        </div>
        <MovedHere />
        <PageTitle title={name} titleRef={title}>
          {load.kind === 'loaded' && !empty && <PrintAction onPrint={print} />}
        </PageTitle>
        {load.kind === 'loading' && <Loading words={t('againstPlan.loading')} />}
        {load.kind === 'failed' && (
          <>
            <p className="desk-line is-ink">{t('againstPlan.failed')}</p>
            <TextAction label={t('budget.tryAgain')} onClick={() => setAttempt((n) => n + 1)} />
          </>
        )}
        {load.kind === 'loaded' && (
          <>
            {stale != null && <NotLive at={stale.at} onTry={stale.retry} />}
            {empty ? (
              <Empty event={event} line={t('againstPlan.emptyLine')} home={home} />
            ) : (
              <Comparison event={event} plan={load.plan} onPrint={print} />
            )}
            {printing && !empty && (
              <OnPaper>
                <ComparisonSheet event={event} plan={load.plan} locale={locale} />
              </OnPaper>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** Against plan on the Budget's home: the event's four, each opening the comparison. */
export function AgainstPlanBlock({ plan, to }: { plan: AgainstPlanComparison; to: string }) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const money = (amount: string) => wholeMoney(amount, plan.currency, locale);
  const rows: readonly [string, string, string][] = [
    [
      t('againstPlan.planned'),
      plan.notPriced === 0 ? '' : t('budget.notPricedCount', { count: plan.notPriced }),
      plan.planned,
    ],
    [t('againstPlan.committed'), t('againstPlan.quoted'), plan.committed],
    [t('againstPlan.paid'), t('againstPlan.markedPaid', { count: plan.payments.paid }), plan.paid],
    [
      t('againstPlan.stillToPay'),
      t('againstPlan.scheduled', { count: plan.payments.outstanding }),
      plan.outstanding,
    ],
  ];

  return (
    <Block title={t('againstPlan.title')}>
      <Rows>
        {rows.map(([name, said, amount]) => (
          <li key={name}>
            <BudgetRow
              title={name}
              lines={said === '' ? [] : [said]}
              end={<Amount value={money(amount)} />}
              to={to}
            />
          </li>
        ))}
      </Rows>
    </Block>
  );
}

const categoryAnchor = (category: string): string => `plan-category-${category}`;

/** Opened from a category's row on Reports (sc-106): once the comparison is drawn, its row is scrolled to the top, once. */
function useScrolledToCategory(drawn: boolean): void {
  const [params] = useSearchParams();
  const category = params.get('category');
  const done = useRef(false);

  useEffect(() => {
    if (!drawn || category == null || done.current) return;
    done.current = true;
    document.getElementById(categoryAnchor(category))?.scrollIntoView({ block: 'start' });
  }, [drawn, category]);
}

/** The sheet renders only while the browser prints, from the header's Print or the browser's own. */
function usePrint(): { printing: boolean; print: () => void } {
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    const before = () => flushSync(() => setPrinting(true));
    const after = () => setPrinting(false);

    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);

    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
    };
  }, []);

  return {
    printing,
    print: () => {
      flushSync(() => setPrinting(true));
      window.print();
    },
  };
}

function PageTitle({
  title,
  titleRef,
  children,
}: {
  title: string;
  titleRef: RefObject<HTMLHeadingElement | null>;
  children?: ReactNode;
}) {
  return (
    <div className="bt-title-row">
      <h1 ref={titleRef} className="bt-title" tabIndex={-1}>
        {title}
      </h1>
      {children != null && children !== false && <div className="bt-title-actions">{children}</div>}
    </div>
  );
}

function Empty({ event, line, home }: { event: OrganisationEvent; line: string; home: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  return (
    <CoverCard event={event}>
      <Says>{t('budget.noCosts')}</Says>
      <OnCard>{line}</OnCard>
      <div className="bt-card-foot">
        <CardStep label={t('againstPlan.openBudget')} onClick={() => void navigate(home)} />
      </div>
    </CoverCard>
  );
}

function PrintAction({ onPrint }: { onPrint: () => void }) {
  const { t } = useTranslation();

  return (
    <button type="button" className="desk-text" onClick={onPrint}>
      <PrintMark size={17} />
      {t('againstPlan.print')}
    </button>
  );
}

function OnPaper({ children }: { children: ReactNode }) {
  return createPortal(
    <div className="plan-print" aria-hidden="true">
      {children}
    </div>,
    document.body,
  );
}

function Pairs({ pairs }: { pairs: readonly Pair[] }) {
  return (
    <dl className="bt-pairs">
      {pairs.map((one) => (
        <div key={one.label} className="bt-pair">
          <dt>{one.label}</dt>
          <dd className="bt-pair-figure">{one.figure}</dd>
          {one.sub !== '' && <dd className="bt-pair-sub">{one.sub}</dd>}
        </div>
      ))}
    </dl>
  );
}

function InfoLine({ children }: { children: ReactNode }) {
  return (
    <p className="plan-info">
      <Glyph name="info" size={16} weight={2.2} />
      <span>{children}</span>
    </p>
  );
}

function Comparison({
  event,
  plan,
  onPrint,
}: {
  event: OrganisationEvent;
  plan: AgainstPlanComparison;
  onPrint: () => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const { after } = plan;
  const unrecorded = after != null && after.perHead.attended == null;
  const pairs =
    after == null ? planPairs(t, plan, locale) : afterPairs(t, after, plan.currency, locale);

  return (
    <>
      {unrecorded && <InfoLine>{t('againstPlan.unrecorded')}</InfoLine>}
      <div className="plan-card">
        <CoverCard event={event} label={t('againstPlan.title')}>
          <ul className="desk-glass-tags">
            <li className="desk-glass">{t('againstPlan.title')}</li>
          </ul>
          <Pairs pairs={pairs} />
        </CoverCard>
      </div>
      <div className="ev-columns">
        <div className="ev-left">
          <ByCategory
            eventId={event.id}
            rows={categoryRows(t, plan, locale)}
            currency={plan.currency}
          />
          <Across eventId={event.id} rows={acrossRows(t, plan, locale)} currency={plan.currency} />
        </div>
        <div className="ev-right">
          <Rows>
            <li>
              <BudgetRow
                title={t('againstPlan.print')}
                lines={[t('againstPlan.printLine')]}
                lead={<PrintMark size={20} quiet />}
                onOpen={onPrint}
              />
            </li>
          </Rows>
        </div>
      </div>
    </>
  );
}

function Facts({ facts }: { facts: readonly Fact[] }) {
  return facts.map((fact, index) => (
    <span
      key={`${index}-${fact.words}`}
      className={fact.notKnown === true ? 'plan-not-known' : undefined}
    >
      {index > 0 && ' · '}
      {fact.notKnown === true && <span className="bt-dashed" aria-hidden="true" />}
      {fact.words}
    </span>
  ));
}

function ByCategory({
  eventId,
  rows,
  currency,
  paper = false,
}: {
  eventId: string;
  rows: readonly CategoryRow[];
  currency: string;
  paper?: boolean;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();

  if (rows.length === 0) return null;

  return (
    <Block title={t('againstPlan.byCategory')}>
      <Rows>
        {rows.map((row) => {
          const said = {
            title: row.name,
            lines: [<Facts key="facts" facts={row.facts} />],
            end: (
              <>
                <span className="visually-hidden">{t('againstPlan.planned')}</span>
                {row.notPriced === 0 ? (
                  <Amount value={wholeMoney(row.planned, currency, locale)} />
                ) : (
                  <Amount
                    value={
                      row.unpriced ? (
                        <span className="bt-mark-word">
                          <span className="bt-dashed" aria-hidden="true" />
                          {t('budget.notPriced')}
                        </span>
                      ) : (
                        wholeMoney(row.planned, currency, locale)
                      )
                    }
                    line={t('budget.notPricedCount', { count: row.notPriced })}
                  />
                )}
              </>
            ),
          };

          return (
            <li key={row.category} id={paper ? undefined : categoryAnchor(row.category)}>
              {paper || row.vendorId == null ? (
                <BudgetRow {...said} />
              ) : (
                <BudgetRow {...said} to={vendorPagePath(eventId, row.vendorId)} />
              )}
              {row.quotes.length > 0 && (
                <div className="plan-costs">
                  <Rows label={t('againstPlan.quotesIn', { category: row.name })}>
                    {row.quotes.map((quote) => (
                      <li key={quote.id}>
                        <QuoteLine
                          eventId={eventId}
                          row={quote}
                          lines={quoteLines(t, quote)}
                          currency={currency}
                          paper={paper}
                        />
                      </li>
                    ))}
                  </Rows>
                </div>
              )}
            </li>
          );
        })}
      </Rows>
    </Block>
  );
}

function quoteEnd(t: TFunction, row: QuoteRow, money: (amount: string) => string): ReactNode {
  if (row.planned == null)
    return <span className="plan-nothing">{t('againstPlan.nothingPlannedShort')}</span>;

  const planned = <span className="visually-hidden">{t('againstPlan.planned')}</span>;

  if (row.unpriced)
    return (
      <>
        {planned}
        <span className="bt-mark-word">
          <span className="bt-dashed" aria-hidden="true" />
          {t('budget.notPriced')}
        </span>
      </>
    );

  return (
    <>
      {planned}
      {row.notPriced === 0 ? (
        <Amount value={money(row.planned)} />
      ) : (
        <Amount
          value={money(row.planned)}
          line={t('budget.notPricedCount', { count: row.notPriced })}
        />
      )}
    </>
  );
}

function quoteLines(t: TFunction, row: QuoteRow): ReactNode[] {
  return [
    row.figures,
    <span key="against">
      {t('againstPlan.againstPlanIs')} <Facts facts={row.against} />
    </span>,
  ];
}

/** A quote's own row: it opens that quote's vendor, and on paper it is text. */
function QuoteLine({
  eventId,
  row,
  lines,
  currency,
  paper,
}: {
  eventId: string;
  row: QuoteRow;
  lines: readonly ReactNode[];
  currency: string;
  paper: boolean;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const said = {
    title: row.vendor,
    lines: [...lines],
    end: quoteEnd(t, row, (amount) => wholeMoney(amount, currency, locale)),
  };

  return paper ? (
    <BudgetRow {...said} />
  ) : (
    <BudgetRow {...said} to={vendorPagePath(eventId, row.vendorId)} />
  );
}

/** A quote over costs in two or more categories, or over none: a row of its own, by vendor name, in no category. */
function Across({
  eventId,
  rows,
  currency,
  paper = false,
}: {
  eventId: string;
  rows: readonly AcrossRow[];
  currency: string;
  paper?: boolean;
}) {
  const { t } = useTranslation();
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const id = useId();

  if (rows.length === 0) return null;

  function flip(quoteId: string): void {
    setOpened((was) => {
      const next = new Set(was);
      if (!next.delete(quoteId)) next.add(quoteId);
      return next;
    });
  }

  return (
    <Block title={t('againstPlan.across')}>
      <Rows>
        {rows.map((row) => {
          const opens = row.costs.length > 0;
          const open = paper || opened.has(row.id);
          const costsId = `${id}-${row.id}`;

          return (
            <li key={row.id}>
              <div className="plan-quote">
                <QuoteLine
                  eventId={eventId}
                  row={row}
                  lines={[row.categories, ...quoteLines(t, row)]}
                  currency={currency}
                  paper={paper}
                />
                {opens && !paper && (
                  <button
                    type="button"
                    className="plan-open"
                    aria-label={t('againstPlan.costsOf', { vendor: row.vendor })}
                    aria-expanded={open}
                    aria-controls={costsId}
                    onClick={() => flip(row.id)}
                  >
                    <Glyph name={open ? 'chevup' : 'chevdown'} size={18} weight={2.3} />
                  </button>
                )}
              </div>
              {opens && open && (
                <div id={costsId} className="plan-costs">
                  <ul
                    className="desk-rows bt-rows"
                    aria-label={t('againstPlan.costsOf', { vendor: row.vendor })}
                  >
                    {row.costs.map((cost) => (
                      <li key={cost.id}>
                        <BudgetRow
                          title={cost.name}
                          lines={[cost.line]}
                          end={<CostEnd line={cost.budgetLine} />}
                        />
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </li>
          );
        })}
      </Rows>
    </Block>
  );
}

/** The A4 sheet: client figures only, never internal cost or margin; no navigation, no buttons. */
function ComparisonSheet({
  event,
  plan,
  locale,
}: {
  event: OrganisationEvent;
  plan: AgainstPlanComparison;
  locale: string;
}) {
  const { t } = useTranslation();
  const figures = planPairs(t, plan, locale);

  return (
    <article className="plan-sheet">
      <h1 className="plan-sheet-title">{t('againstPlan.sheetTitle', { event: event.name })}</h1>
      <p className="plan-sheet-line">{printedLine(t, new Date(), event.timeZone, locale)}</p>
      <Rows>
        {figures.map((one) => (
          <li key={one.label}>
            <BudgetRow
              title={one.label}
              lines={one.sub === '' ? [] : [one.sub]}
              end={<Amount value={one.figure} />}
            />
          </li>
        ))}
        {plan.after != null &&
          afterPairs(t, plan.after, plan.currency, locale).map((one) => (
            <li key={one.label}>
              <BudgetRow title={one.label} lines={[one.sub]} end={<Amount value={one.figure} />} />
            </li>
          ))}
      </Rows>
      <ByCategory
        eventId={event.id}
        rows={categoryRows(t, plan, locale)}
        currency={plan.currency}
        paper
      />
      <Across
        eventId={event.id}
        rows={acrossRows(t, plan, locale)}
        currency={plan.currency}
        paper
      />
    </article>
  );
}

/** Print, drawn here: the product's icon set has none. */
function PrintMark({ size, quiet = false }: { size: number; quiet?: boolean }) {
  return (
    <svg
      className={quiet ? 'plan-mark is-quiet' : 'plan-mark'}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6 9V2h12v7" />
      <rect x={6} y={14} width={12} height={8} rx={1} />
      <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
    </svg>
  );
}
