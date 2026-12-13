import {
  ApiError,
  type SupportBillingAccount,
  type SupportBillingOrganisation,
  type SupportCredits,
  type SupportHeld,
  type SupportInvoice,
  type SupportInvoices,
  type SupportPaymentRail,
  type SupportSubscription,
  type SupportSubscriptionChange,
  type SupportUsage,
} from '@soirely/api-client';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';

import { api } from '../../api.ts';
import { Glyph, type GlyphName } from '../../components/Glyph.tsx';
import { dateLocale } from '../../i18n/index.ts';
import { LayersContext, focusWhenFree, useDeskLayers } from '../../layers.ts';
import { lineWords, signedCredits } from '../app/settings/creditLines.ts';
import { money } from '../app/settings/planAndBilling.ts';
import { NotFound } from '../public/NotFound.tsx';
import { ChangePlansVersion } from './ChangePlansVersion.tsx';
import { OverridesCard } from './SupportOverrides.tsx';
import { TrialAction, TrialDialog, TrialFact } from './SupportTrial.tsx';
import { changeValue, lastCell, meterCell, supportDay } from './supportBillingWords.ts';
import '../../components/SettingsParts.css';
import '../../components/desk.css';
import '../app/settings/contract.css';
import './staffContract.css';
import './supportBilling.css';

type Card =
  'subscription' | 'account' | 'rail' | 'invoices' | 'usage' | 'credits' | 'held' | 'overrides';

type Read<T> = { kind: 'loading' } | { kind: 'failed' } | { kind: 'loaded'; value: T };

type Page =
  | { kind: 'loading' }
  | { kind: 'loaded'; value: SupportBillingOrganisation }
  | { kind: 'unknown' }
  | { kind: 'refused' }
  | { kind: 'failed' };

/** A 404 naming no organisation only reaches staff the access layer let through; any other 404 is the access layer's own. */
function isUnknownOrganisation(error: unknown): boolean {
  return (
    error instanceof ApiError && error.status === 404 && error.problem.organisation === 'unknown'
  );
}

/** One card's read: it loads and fails on its own, so one card down leaves the others showing. */
function useCard<T>(read: () => Promise<T>): [Read<T>, () => void, () => void] {
  const [state, setState] = useState<Read<T>>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    read().then(
      (value) => {
        if (live) setState({ kind: 'loaded', value });
      },
      () => {
        if (live) setState({ kind: 'failed' });
      },
    );

    return () => {
      live = false;
    };
  }, [read, attempt]);

  const retry = useCallback(() => {
    setState({ kind: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  /** Reads again keeping what shows, as after a change made on the card. */
  const refresh = useCallback(() => setAttempt((n) => n + 1), []);

  return [state, retry, refresh];
}

/** sc-3952: an organisation's billing for staff with the billing permission; its one change is the plans version (sc-147458). */
export function SupportBilling() {
  const { organisationId = '' } = useParams();
  const [page, setPage] = useState<Page>({ kind: 'loading' });

  useEffect(() => {
    let live = true;
    api.supportBillingOrganisation(organisationId).then(
      (value) => {
        if (live) setPage({ kind: 'loaded', value });
      },
      (error: unknown) => {
        if (!live) return;
        if (isUnknownOrganisation(error)) setPage({ kind: 'unknown' });
        else if (error instanceof ApiError && error.status === 404) setPage({ kind: 'refused' });
        else setPage({ kind: 'failed' });
      },
    );

    return () => {
      live = false;
    };
  }, [organisationId]);

  if (page.kind === 'refused') return <NotFound />;
  if (page.kind === 'loading') return <div className="ct-staff-page" aria-busy="true" />;

  return <Staffed page={page} organisationId={organisationId} />;
}

function Staffed({
  page,
  organisationId,
}: {
  page: Exclude<Page, { kind: 'loading' } | { kind: 'refused' }>;
  organisationId: string;
}) {
  const { t } = useTranslation();
  const { layers, covered, setHost } = useDeskLayers();

  return (
    <LayersContext value={layers}>
      <div className="ct-staff-page">
        <header className="ct-staff-header" inert={covered}>
          <p className="ct-strong">{t('support.contract.console')}</p>
          {page.kind === 'loaded' && (
            <p className="desk-line">
              {t('support.contract.staffLine', { name: page.value.staff })}
            </p>
          )}
        </header>
        {page.kind === 'unknown' ? (
          <main className="sb-page" id="content">
            <h1 className="ct-staff-title">{t('support.billing.notFound')}</h1>
          </main>
        ) : page.kind === 'failed' ? (
          <main className="sb-page" id="content">
            <h1 className="ct-staff-title">{t('support.billing.title')}</h1>
            <p className="sb-failed-line" role="alert">
              {t('support.billing.failedLine')}
            </p>
          </main>
        ) : (
          <BillingPage
            key={organisationId}
            organisationId={organisationId}
            name={page.value.organisation.name}
            covered={covered}
          />
        )}
      </div>
      <div ref={setHost} className="desk desk-layers" />
    </LayersContext>
  );
}

function BillingPage({
  organisationId,
  name,
  covered,
}: {
  organisationId: string;
  name: string;
  covered: boolean;
}) {
  const { t } = useTranslation();
  const subscription = useCard(
    useCallback(() => api.supportBillingSubscription(organisationId), [organisationId]),
  );
  const account = useCard(
    useCallback(() => api.supportBillingAccount(organisationId), [organisationId]),
  );
  const rail = useCard(useCallback(() => api.supportPaymentRail(organisationId), [organisationId]));
  const invoices = useCard(
    useCallback(() => api.supportInvoices(organisationId), [organisationId]),
  );
  const usage = useCard(useCallback(() => api.supportUsage(organisationId), [organisationId]));
  const credits = useCard(useCallback(() => api.supportCredits(organisationId), [organisationId]));
  const held = useCard(useCallback(() => api.supportHeld(organisationId), [organisationId]));
  const overrides = useCard(
    useCallback(() => api.supportOverrides(organisationId), [organisationId]),
  );

  return (
    <main className="sb-page" id="content" inert={covered}>
      <div className="sb-top">
        <p className="sb-org">{name}</p>
        <h1 className="ct-staff-title">{t('support.billing.title')}</h1>
      </div>
      <SubscriptionCard organisationId={organisationId} name={name} read={subscription} />
      <CardOf card="account" read={account}>
        {(value) => <Account account={value} organisationId={organisationId} />}
      </CardOf>
      <CardOf card="rail" read={rail}>
        {(value) => <Rail rail={value} />}
      </CardOf>
      <CardOf card="invoices" read={invoices}>
        {(value) => <Invoices organisationId={organisationId} invoices={value} />}
      </CardOf>
      <CardOf card="usage" read={usage}>
        {(value) => <Usage usage={value} />}
      </CardOf>
      <CardOf card="credits" read={credits}>
        {(value) => <Credits credits={value} />}
      </CardOf>
      <CardOf card="held" read={held}>
        {(value) => <HeldList held={value} />}
      </CardOf>
      <OverridesCard
        organisationId={organisationId}
        organisation={name}
        overrides={overrides[0].kind === 'loaded' ? overrides[0].value : null}
        fallback={<CardState card="overrides" read={overrides} />}
      />
    </main>
  );
}

function Section({
  card,
  actions,
  children,
}: {
  card: Card;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation();

  return (
    <section className="sb-card" aria-labelledby={`sb-${card}`}>
      <div className="sb-head">
        <h2 id={`sb-${card}`} className="sb-title">
          {t(`support.billing.sections.${card}`)}
        </h2>
        {actions != null && <div className="sb-actions">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

function CardOf<T>({
  card,
  read: [state, retry],
  renderActions,
  children,
}: {
  card: Card;
  read: [Read<T>, () => void, () => void];
  renderActions?: (value: T) => ReactNode;
  children: (value: T) => ReactNode;
}) {
  return (
    <Section
      card={card}
      actions={state.kind === 'loaded' ? renderActions?.(state.value) : undefined}
    >
      {state.kind === 'loaded' ? (
        children(state.value)
      ) : (
        <CardState card={card} read={[state, retry]} />
      )}
    </Section>
  );
}

/** A card's read while it loads, or once it failed with Try again; nothing once it has loaded. */
function CardState<T>({
  card,
  read: [state, retry],
}: {
  card: Card;
  read: readonly [Read<T>, () => void, ...unknown[]];
}) {
  const { t } = useTranslation();
  if (state.kind === 'loaded') return null;

  return (
    <>
      {state.kind === 'loading' ? (
        <p className="sb-none" role="status">
          {t(`support.billing.loading.${card}`)}
        </p>
      ) : state.kind === 'failed' ? (
        <div className="sb-failed" role="alert">
          <p className="sb-failed-line">
            <Glyph name="alert" size={18} weight={2.2} />
            {t(`support.billing.didNotLoad.${card}`)}
          </p>
          <button type="button" className="button" onClick={retry}>
            {t('planAndBilling.tryAgain')}
          </button>
        </div>
      ) : null}
    </>
  );
}

/** The Subscription card: the trial (sc-147457) and Change plans version… (sc-147458) in its header, and the notice either leaves. */
function SubscriptionCard({
  organisationId,
  name,
  read,
}: {
  organisationId: string;
  name: string;
  read: [Read<SupportSubscription>, () => void, () => void];
}) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState<'start' | 'extend' | null>(null);
  const [told, setTold] = useState<string | null>(null);
  const notice = useRef<HTMLDivElement>(null);
  const refresh = read[2];

  const changed = (words: string) => {
    setAsking(null);
    setTold(words);
    refresh();
    focusWhenFree(() => notice.current);
  };

  return (
    <CardOf
      card="subscription"
      read={read}
      renderActions={(value) => (
        <>
          <TrialAction trial={value.trial} onAsk={setAsking} />
          <ChangePlansVersion
            organisationId={organisationId}
            organisation={name}
            on={value.plansVersion.name}
            timeZone={value.timeZone}
            onMoved={(to) =>
              changed(t('support.billing.plansVersion.moved', { organisation: name, name: to }))
            }
          />
        </>
      )}
    >
      {(value) => (
        <>
          {told != null && (
            <div ref={notice} className="sw-notice is-done" role="status" tabIndex={-1}>
              <span className="sw-notice-mark" aria-hidden="true">
                <Glyph name="tick" size={15} weight={3} />
              </span>
              <p className="sw-notice-words">{told}</p>
            </div>
          )}
          <Subscription subscription={value} />
          {asking != null && (
            <TrialDialog
              asking={asking}
              organisationId={organisationId}
              organisation={name}
              timeZone={value.timeZone}
              trial={value.trial}
              onDismiss={() => setAsking(null)}
              onDone={changed}
            />
          )}
        </>
      )}
    </CardOf>
  );
}

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="ct-fact">
      <dt>{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}

const STATUS_GLYPHS: Record<SupportSubscription['status'], GlyphName> = {
  active: 'tick',
  past_due: 'alert',
  read_only: 'lock',
  cancelled: 'clear',
};

function Subscription({ subscription }: { subscription: SupportSubscription }) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const day = (iso: string) => supportDay(iso, locale, subscription.timeZone);
  const period =
    subscription.periodEnd == null
      ? t('support.billing.facts.periodOpen', { start: day(subscription.periodStart) })
      : t('support.billing.facts.periodLine', {
          start: day(subscription.periodStart),
          end: day(subscription.periodEnd),
        });

  return (
    <>
      <dl className="ct-facts">
        <Fact name={t('support.billing.facts.plan')}>
          {t(`planAndBilling.planName.${subscription.plan}`)}
        </Fact>
        <Fact name={t('support.billing.facts.status')}>
          <span className={`sb-status is-${subscription.status.replace('_', '-')}`}>
            <Glyph name={STATUS_GLYPHS[subscription.status]} size={15} weight={2.6} />
            {t(`support.billing.status.${subscription.status}`)}
          </span>
        </Fact>
        <Fact name={t('support.billing.facts.plansVersion')}>
          {t('support.billing.facts.plansVersionLine', {
            name: subscription.plansVersion.name,
            date: day(subscription.plansVersion.effectiveFrom),
          })}
        </Fact>
        <Fact name={t('support.billing.facts.interval')}>
          {t(`support.billing.interval.${subscription.interval ?? 'none'}`)}
        </Fact>
        <Fact name={t('support.billing.facts.period')}>{period}</Fact>
        <Fact name={t('support.billing.facts.source')}>
          {t(`support.billing.source.${subscription.source}`)}
        </Fact>
        <Fact name={t('support.billing.facts.trial')}>
          <TrialFact trial={subscription.trial} />
        </Fact>
      </dl>
      <h3 className="sb-sub">{t('support.billing.facts.history')}</h3>
      {subscription.history.length === 0 ? (
        <p className="sb-none">{t('support.billing.none.history')}</p>
      ) : (
        <ul className="sb-rows">
          {subscription.history.map((change) => (
            <HistoryRow key={change.id} change={change} timeZone={subscription.timeZone} />
          ))}
        </ul>
      )}
    </>
  );
}

function HistoryRow({ change, timeZone }: { change: SupportSubscriptionChange; timeZone: string }) {
  const { t } = useTranslation();
  const locale = dateLocale();

  return (
    <li className="sb-row sb-history">
      <span className="sb-when">{supportDay(change.at, locale, timeZone)}</span>
      <span className="ct-strong">{t(`support.billing.change.${change.kind}`)}</span>
      <span className="sb-change">
        {changeValue(change, change.from, locale, timeZone, t)}
        <span aria-hidden="true"> → </span>
        <span className="visually-hidden"> {t('support.billing.changeTo')} </span>
        {changeValue(change, change.to, locale, timeZone, t)}
      </span>
      {change.agent != null && (
        <span className="sb-agent">
          {t('support.billing.agentLine', {
            name: change.agent.name,
            reason: change.agent.reason,
          })}
        </span>
      )}
    </li>
  );
}

function Account({
  account,
  organisationId,
}: {
  account: SupportBillingAccount;
  organisationId: string;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const currencyName =
    new Intl.DisplayNames([locale], { type: 'currency' }).of(account.currency) ?? account.currency;

  return (
    <dl className="ct-facts">
      <Fact name={t('support.billing.account.currency')}>
        {t('support.billing.account.currencyLine', { name: currencyName, code: account.currency })}
      </Fact>
      <Fact name={t('support.billing.account.contact')}>{account.contactEmail}</Fact>
      <Fact name={t('support.billing.account.organisations')}>
        <ul className="sb-orgs">
          {account.organisations.map((one) =>
            one.id === organisationId ? (
              <li key={one.id}>
                {one.name} · <span className="ct-on">{t('support.billing.account.thisOne')}</span>
              </li>
            ) : (
              <li key={one.id}>
                <Link
                  className="desk-text"
                  to={`/support/organisations/${encodeURIComponent(one.id)}/billing`}
                >
                  {t('support.billing.account.otherBilling', { name: one.name })}
                </Link>
              </li>
            ),
          )}
        </ul>
      </Fact>
    </dl>
  );
}

function Rail({ rail }: { rail: SupportPaymentRail }) {
  const { t } = useTranslation();
  if (rail.source === 'manual' && rail.customerRef == null && rail.subscriptionRef == null)
    return <p className="sb-none">{t('support.billing.none.rail')}</p>;

  return (
    <>
      <dl className="ct-facts">
        <Fact name={t('support.billing.rail.provider')}>
          {rail.source === 'manual'
            ? t('support.billing.rail.manual')
            : t(`support.billing.source.${rail.source}`)}
        </Fact>
        {rail.customerRef != null && (
          <Fact name={t('support.billing.rail.customer')}>
            <span className="sb-ref">{rail.customerRef}</span>
          </Fact>
        )}
        {rail.subscriptionRef != null && (
          <Fact name={t('support.billing.rail.subscription')}>
            <span className="sb-ref">{rail.subscriptionRef}</span>
          </Fact>
        )}
      </dl>
      {rail.source === 'paddle' && rail.paddleUrl != null && (
        <a
          className="desk-text sb-out"
          href={rail.paddleUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t('support.billing.rail.open')}
          <Glyph name="arrow" size={15} weight={2.2} />
          <span className="visually-hidden"> ({t('support.billing.rail.newTab')})</span>
        </a>
      )}
    </>
  );
}

const INVOICE_GLYPHS: Record<NonNullable<SupportInvoice['status']>, GlyphName | null> = {
  paid: 'tick',
  due: null,
  failed: 'alert',
  refunded: 'clear',
};

/** How long a download may take before the tab it opened closes and the row says so, as on Tax and invoices. */
const BOUND_MS = 10_000;

function Invoices({
  organisationId,
  invoices,
}: {
  organisationId: string;
  invoices: SupportInvoices;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const [failedOn, setFailedOn] = useState<string | null>(null);

  if (invoices.invoices.length === 0)
    return <p className="sb-none">{t('support.billing.none.invoices')}</p>;

  const download = (invoice: SupportInvoice) => {
    const tab = window.open('', '_blank');
    let over = false;
    const fail = () => {
      over = true;
      window.clearTimeout(bound);
      tab?.close();
      setFailedOn(invoice.id);
    };
    const bound = window.setTimeout(fail, BOUND_MS);
    api.supportInvoicePdf(organisationId, invoice.id).then(
      (url) => {
        if (over) return;
        window.clearTimeout(bound);
        setFailedOn((was) => (was === invoice.id ? null : was));
        if (tab == null) window.location.assign(url);
        else {
          tab.opener = null;
          tab.location.href = url;
        }
      },
      () => {
        if (!over) fail();
      },
    );
  };

  return (
    <ul className="sb-rows">
      {invoices.invoices.map((invoice) => {
        const glyph = invoice.status == null ? null : INVOICE_GLYPHS[invoice.status];

        return (
          <li key={invoice.id} className="sb-row sb-invoice">
            <span className="sb-ref">{invoice.number}</span>
            <span className="sb-when">
              {supportDay(invoice.issuedAt, locale, invoices.timeZone)}
            </span>
            <span className="sb-amount">
              {money(invoice.total.amount, invoice.total.currency, locale)}
            </span>
            <span className={`sb-status is-${invoice.status ?? 'due'}`}>
              {glyph == null ? (
                <span className="sb-ring" aria-hidden="true" />
              ) : (
                <Glyph name={glyph} size={15} weight={2.6} />
              )}
              {t(`support.billing.invoice.${invoice.status ?? 'due'}`)}
            </span>
            <button
              type="button"
              className="desk-text sb-download"
              aria-label={t('support.billing.invoice.downloadName', { number: invoice.number })}
              onClick={() => download(invoice)}
            >
              <Glyph name="download" size={15} weight={2.2} />
              {t('support.billing.invoice.download')}
            </button>
            {failedOn === invoice.id && (
              <p className="sb-download-failed" role="alert">
                {t('planAndBilling.taxInvoices.downloadFailed')}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Usage({ usage }: { usage: SupportUsage }) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const day = (iso: string) => supportDay(iso, locale, usage.timeZone);
  if (usage.kinds.every((row) => row.now === 0 && (row.last ?? 0) === 0))
    return <p className="sb-none">{t('support.billing.none.usage')}</p>;
  const now = t('support.billing.usage.now', { date: day(usage.current.start) });
  const last = t('support.billing.usage.last', {
    start: day(usage.last.start),
    end: day(usage.last.end),
  });

  return (
    <>
      <table className="sb-meter">
        <thead>
          <tr>
            <th scope="col">{t('support.billing.usage.meter')}</th>
            <th scope="col">{now}</th>
            <th scope="col">{last}</th>
          </tr>
        </thead>
        <tbody>
          {usage.kinds.map((row) => (
            <tr key={row.kind}>
              <th scope="row">{t(`support.billing.usage.kinds.${row.kind}`)}</th>
              <td data-label={now}>{meterCell(row.kind, row.now, row.nowLimit, locale, t)}</td>
              <td data-label={last}>{lastCell(row, locale, t)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="ct-on">{t('support.billing.usage.storageLine')}</p>
      <p className="ct-on">{t('support.billing.usage.noLimitLine')}</p>
    </>
  );
}

function Credits({ credits }: { credits: SupportCredits }) {
  const { t } = useTranslation();
  const locale = dateLocale();

  return (
    <>
      <p className="sb-balance">
        <span className="ct-on">{t('support.billing.credits.balance')}</span>
        <span className="sb-balance-n">
          {t('support.billing.credits.count', { count: credits.balance })}
        </span>
      </p>
      {credits.lines.length === 0 ? (
        <p className="sb-none">{t('support.billing.none.credits')}</p>
      ) : (
        <ul className="sb-rows">
          {credits.lines.map((line) => (
            <li key={line.key} className="sb-row sb-ledger">
              <span className="sb-when">{supportDay(line.at, locale, credits.timeZone)}</span>
              <span>{lineWords(line, t)}</span>
              <span className="sb-amount sb-credits">{signedCredits(line.credits, locale)}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function HeldList({ held }: { held: SupportHeld[] }) {
  const { t } = useTranslation();
  if (held.length === 0) return <p className="sb-none">{t('support.billing.none.held')}</p>;

  return (
    <ul className="sb-rows">
      {held.map((one) => (
        <li key={`${one.eventId}:${one.channel}`} className="sb-row sb-held">
          <span>{one.event}</span>
          <span>{t(`support.billing.held.channel.${one.channel}`)}</span>
          <span className="sb-amount">{t('support.billing.held.count', { count: one.count })}</span>
        </li>
      ))}
    </ul>
  );
}
