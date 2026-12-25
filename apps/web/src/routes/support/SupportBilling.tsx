import {
  ApiError,
  type SupportBillingAccount,
  type SupportHeld,
  type SupportPaymentRail,
  type SupportSubscription,
  type SupportSubscriptionChange,
  type SupportUsage,
} from '@soirely/api-client';
import { type ReactNode, type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';

import { api } from '../../api.ts';
import { Glyph, type GlyphName } from '../../components/Glyph.tsx';
import { dateLocale } from '../../i18n/index.ts';
import { focusWhenFree, LayersContext, useDeskLayers } from '../../layers.ts';
import { NotFound } from '../public/NotFound.tsx';
import { CancellationsCard } from './SupportCancellations.tsx';
import { ChangePlansVersion } from './ChangePlansVersion.tsx';
import { CreditsCard } from './SupportCredits.tsx';
import { OverridesCard } from './SupportOverrides.tsx';
import { PaymentsCard } from './SupportPayments.tsx';
import { TrialAction, TrialDialog, TrialFact } from './SupportTrial.tsx';
import { CardOf, CardState } from './supportBillingCards.tsx';
import { type CardRead, useCard } from './supportBillingRead.ts';
import { changeValue, lastCell, meterCell, supportDay } from './supportBillingWords.ts';
import '../../components/SettingsParts.css';
import '../../components/desk.css';
import '../app/settings/contract.css';
import './staffContract.css';
import './supportBilling.css';

type Page =
  | { kind: 'loading' }
  | { kind: 'loaded'; name: string }
  | { kind: 'unknown' }
  | { kind: 'refused' }
  | { kind: 'failed' };

/** What one organisation's page holds; `staff` names the reader, so it outlasts a switch. */
interface Visit {
  organisationId: string;
  page: Page;
  staff: string | null;
}

/** A 404 naming no organisation only reaches staff the access layer let through; any other 404 is the access layer's own. */
function isUnknownOrganisation(error: unknown): error is ApiError {
  return (
    error instanceof ApiError && error.status === 404 && error.problem.organisation === 'unknown'
  );
}

/** sc-3952: an organisation's billing for staff with the billing permission; its one change is the plans version (sc-147458). */
export function SupportBilling() {
  const { organisationId = '' } = useParams();
  const [held, setVisit] = useState<Visit>({
    organisationId,
    page: { kind: 'loading' },
    staff: null,
  });
  const [attempt, setAttempt] = useState(0);
  const title = useRef<HTMLHeadingElement>(null);
  // Reset in the render that changes the URL, not in an effect: one frame of the last organisation's name is the fault this guards (sc-207960).
  const visit: Visit =
    held.organisationId === organisationId
      ? held
      : { organisationId, page: { kind: 'loading' }, staff: held.staff };
  if (visit !== held) setVisit(visit);

  useEffect(() => {
    let live = true;
    const answered = (page: Page, staff?: string | null) => {
      if (!live) return;
      setVisit((now) => ({
        organisationId,
        page,
        staff: staff === undefined ? now.staff : staff,
      }));
      focusWhenFree(() => title.current);
    };
    api.supportBillingOrganisation(organisationId).then(
      ({ organisation, staff }) => answered({ kind: 'loaded', name: organisation.name }, staff),
      (error: unknown) => {
        if (isUnknownOrganisation(error))
          answered({ kind: 'unknown' }, error.problem.staff ?? null);
        else if (error instanceof ApiError && error.status === 404)
          answered({ kind: 'refused' }, null);
        else answered({ kind: 'failed' });
      },
    );

    return () => {
      live = false;
    };
  }, [organisationId, attempt]);

  const retry = () => {
    setVisit({ ...visit, page: { kind: 'loading' } });
    setAttempt((n) => n + 1);
    focusWhenFree(() => title.current);
  };

  const { page, staff } = visit;
  if (page.kind === 'refused') return <NotFound />;

  return (
    <Staffed
      organisationId={organisationId}
      page={page}
      staff={staff}
      title={title}
      onRetry={retry}
    />
  );
}

type Title = RefObject<HTMLHeadingElement | null>;

function Staffed({
  organisationId,
  page,
  staff,
  title,
  onRetry,
}: {
  organisationId: string;
  page: Exclude<Page, { kind: 'refused' }>;
  staff: string | null;
  title: Title;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  const { layers, covered, setHost } = useDeskLayers();

  return (
    <LayersContext value={layers}>
      <div className="ct-staff-page">
        <header className="ct-staff-header" inert={covered}>
          <p className="ct-strong">{t('support.contract.console')}</p>
          {staff != null && (
            <p className="desk-line">{t('support.contract.staffLine', { name: staff })}</p>
          )}
        </header>
        {page.kind === 'unknown' ? (
          <main className="sb-page" id="content">
            <h1 ref={title} className="ct-staff-title" tabIndex={-1}>
              {t('support.billing.notFound')}
            </h1>
          </main>
        ) : page.kind === 'loaded' ? (
          <BillingPage
            key={organisationId}
            organisationId={organisationId}
            name={page.name}
            title={title}
            covered={covered}
          />
        ) : (
          <UnconfirmedBilling failed={page.kind === 'failed'} title={title} onRetry={onRetry} />
        )}
      </div>
      <div ref={setHost} className="desk desk-layers" />
    </LayersContext>
  );
}

/** Billing before its organisation is confirmed: it names none, and offers nothing but Try again. */
function UnconfirmedBilling({
  failed,
  title,
  onRetry,
}: {
  failed: boolean;
  title: Title;
  onRetry: () => void;
}) {
  const { t } = useTranslation();

  return (
    <main className="sb-page" id="content" aria-busy={!failed}>
      <h1 ref={title} className="ct-staff-title" tabIndex={-1}>
        {t('support.billing.title')}
      </h1>
      {failed ? (
        <div className="sb-failed" role="alert">
          <p className="sb-failed-line">
            <Glyph name="alert" size={18} weight={2.2} />
            {t('support.billing.failedLine')}
          </p>
          <button type="button" className="button" onClick={onRetry}>
            {t('planAndBilling.tryAgain')}
          </button>
        </div>
      ) : (
        <p className="sb-none" role="status">
          {t('support.billing.loading.page')}
        </p>
      )}
    </main>
  );
}

function BillingPage({
  organisationId,
  name,
  title,
  covered,
}: {
  organisationId: string;
  name: string;
  title: Title;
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
  const cancellations = useCard(
    useCallback(() => api.supportCancellations(organisationId), [organisationId]),
  );
  const usage = useCard(useCallback(() => api.supportUsage(organisationId), [organisationId]));
  const held = useCard(useCallback(() => api.supportHeld(organisationId), [organisationId]));
  const overrides = useCard(
    useCallback(() => api.supportOverrides(organisationId), [organisationId]),
  );

  // A refund, a cancellation and notice evidence each change what both cards say.
  const readBoth = () => {
    invoices.readAgain();
    cancellations.readAgain();
  };

  return (
    <main className="sb-page" id="content" inert={covered}>
      <div className="sb-top">
        <p className="sb-org">{name}</p>
        <h1 ref={title} className="ct-staff-title" tabIndex={-1}>
          {t('support.billing.title')}
        </h1>
      </div>
      <SubscriptionCard organisationId={organisationId} name={name} read={subscription} />
      <CardOf card="account" read={account}>
        {(value) => <Account account={value} organisationId={organisationId} />}
      </CardOf>
      <CardOf card="rail" read={rail}>
        {(value) => <Rail rail={value} />}
      </CardOf>
      <PaymentsCard organisationId={organisationId} read={invoices} onChanged={readBoth} />
      <CancellationsCard
        organisationId={organisationId}
        read={cancellations}
        onChanged={readBoth}
      />
      <CardOf card="usage" read={usage}>
        {(value) => <Usage usage={value} />}
      </CardOf>
      <CreditsCard organisationId={organisationId} organisation={name} />
      <CardOf card="held" read={held}>
        {(value) => <HeldList held={value} />}
      </CardOf>
      <OverridesCard
        organisationId={organisationId}
        organisation={name}
        overrides={overrides.state.kind === 'loaded' ? overrides.state.value : null}
        fallback={<CardState card="overrides" read={overrides} />}
      />
    </main>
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
  read: CardRead<SupportSubscription>;
}) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState<'start' | 'extend' | null>(null);
  const [told, setTold] = useState<string | null>(null);
  const notice = useRef<HTMLDivElement>(null);
  const { readAgain } = read;

  const changed = (words: string) => {
    setAsking(null);
    setTold(words);
    readAgain();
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
        <Fact name={t('support.billing.facts.plan')}>{t(`plan.name.${subscription.plan}`)}</Fact>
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
                <span>
                  {one.name} · <span className="ct-on">{t('support.billing.account.thisOne')}</span>
                </span>
              </li>
            ) : (
              <li key={one.id}>
                <Link
                  className="desk-text is-wraps"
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
