import { currencyLabel, formattingLocale, narrowLocale } from '@soirely/domain';
import i18next from 'i18next';
import { type ReactNode, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import { LayersContext, useDeskLayers } from '../layers.ts';
import { NotFound } from '../routes/public/NotFound.tsx';
import { CancellationsCard, NoticeEvidence } from './SupportCancellation.tsx';
import { CreditsCard } from './SupportCredits.tsx';
import { OverridesCard } from './SupportOverride.tsx';
import { ChangePlansVersion } from './SupportPlansVersion.tsx';
import { PaymentsCard } from './SupportRefund.tsx';
import { LeftAnswer, SlowCardAnswer, UnconfirmedBilling } from './SupportSwitch.tsx';
import { SubscriptionCard } from './SupportTrial.tsx';
import {
  CHANGE_NAMES,
  CHANNEL_NAMES,
  type Change,
  FAILED_SECTION,
  INTERVAL_NAMES,
  METER_NAMES,
  NONE_YET,
  PLAN_NAMES,
  SECTION_NAMES,
  SECTION_ORDER,
  SOURCE_NAMES,
  STATUS_NAMES,
  SUPPORT_BILLING_WORDS as W,
  type Section,
  type Status,
  type SupportBilling as Billing,
  changeValue,
  day,
  heldCount,
  lastCell,
  meterCell,
  neverOnEnterprise,
  paddleLink,
  sampleFor,
  supportBillingAt,
  supportBillingStateOf,
} from './supportBilling.ts';
import {
  type SupportCancellationState,
  cancellationSampleFor,
  cancellationStateOf,
  caseFor,
  movedToFree,
  withReopenings,
} from './supportCancellation.ts';
import { type SupportCreditsState, creditsSampleFor, creditsStateOf } from './supportCredits.ts';
import { type SupportOverrideState, overrideStateOf } from './supportOverride.ts';
import {
  type SupportVersionState,
  versionSampleFor,
  versionStateOf,
  versionToldFor,
} from './supportPlansVersion.ts';
import {
  type SupportRefundState,
  refundStateOf,
  samplePayments,
  sampleRefundAsked,
} from './supportRefund.ts';
import { switchStateOf } from './supportSwitch.ts';
import { AGENT, type SupportTrialState, trialSampleFor, trialStateOf } from './supportTrial.ts';
import { type Switching, useSwitching } from './useSwitching.ts';
import './billing.css';
import './contract.css';
import '../routes/support/staffContract.css';
import '../routes/support/supportBilling.css';

/** sc-3952: an organisation's billing in the support console, beside sc-613's contract form (SupportBilling.dc.html). */
export function SupportBilling() {
  const [params] = useSearchParams();
  const overrides = overrideStateOf(params.get('state'));
  const trial = trialStateOf(params.get('state'));
  const version = versionStateOf(params.get('state'));
  const credits = creditsStateOf(params.get('state'));
  const refund = refundStateOf(params.get('state'));
  const cancel = cancellationStateOf(params.get('state'));
  const state =
    overrides != null || refund === 'refundEur'
      ? 'free'
      : trial != null || version != null || credits != null || refund != null || cancel != null
        ? 'filled'
        : supportBillingStateOf(params.get('state'));
  const org = params.get('org');
  const switchState = switchStateOf(params.get('state'));
  const switching = useSwitching(switchState, org);
  const { identity } = switching.visit;
  const t = i18next.getFixedT(narrowLocale(params.get('lang')));
  const sampled =
    cancel != null
      ? cancellationSampleFor(cancel).billing
      : trial != null
        ? trialSampleFor(trial)
        : version != null
          ? versionSampleFor(version)
          : sampleFor(state, org);
  const billing = credits == null || sampled == null ? sampled : creditsSampleFor(credits, sampled);
  const { layers, covered, setHost } = useDeskLayers();

  if (
    overrides === 'overrideNoBilling' ||
    trial === 'trialNoBilling' ||
    version === 'versionNoBilling' ||
    credits === 'creditsNoBilling' ||
    refund === 'refundNoBilling' ||
    cancel === 'cancelNoBilling'
  )
    return <NotFound />;

  return (
    <LayersContext value={layers}>
      <div className="ct-staff-page sx-page">
        <header className="ct-staff-header" inert={covered}>
          <p className="ct-strong">{t('support.contract.console')}</p>
          <p className="desk-line">{t('support.contract.staffLine', { name: AGENT })}</p>
        </header>
        {identity === 'loading' || identity === 'failed' ? (
          <UnconfirmedBilling key={switching.visit.at} {...switching} />
        ) : billing == null || identity === 'gone' ? (
          <main className="sb-page" id="content">
            <h1 className="ct-staff-title" tabIndex={-1}>
              {t('support.billing.notFound')}
            </h1>
          </main>
        ) : (
          <BillingPage
            key={`${params.get('state') ?? ''}:${org ?? ''}`}
            billing={billing}
            state={switchState == null ? state : 'switch'}
            switching={switching}
            overrides={overrides}
            trial={trial}
            version={version}
            credits={credits}
            refund={refund}
            cancel={cancel}
            covered={covered}
            failed={
              state === 'sectionFailed'
                ? FAILED_SECTION
                : cancel === 'cancelSectionFailed'
                  ? 'cancellations'
                  : null
            }
          />
        )}
      </div>
      <div ref={setHost} className="desk desk-layers" />
    </LayersContext>
  );
}

function BillingPage({
  billing: first,
  state,
  switching,
  overrides,
  trial,
  version,
  credits,
  refund,
  cancel,
  covered,
  failed,
}: {
  billing: Billing;
  state: string;
  switching: Switching;
  overrides: SupportOverrideState | null;
  trial: SupportTrialState | null;
  version: SupportVersionState | null;
  credits: SupportCreditsState | null;
  refund: SupportRefundState | null;
  cancel: SupportCancellationState | null;
  covered: boolean;
  failed: Section | null;
}) {
  const [params] = useSearchParams();
  const t = i18next.getFixedT(narrowLocale(params.get('lang')));
  const [down, setDown] = useState<Section | null>(failed);
  const [loading, setLoading] = useState<Section | null>(null);
  const [asked, setAsked] = useState<string | null>(null);
  const [sample] = useState(() => (cancel == null ? null : cancellationSampleFor(cancel)));
  const [payments, setPayments] = useState(
    () => sample?.payments ?? samplePayments(refund, first.invoices, first.currency),
  );
  const [evidence, setEvidence] = useState(sample?.evidence ?? {});
  const [ended, setEnded] = useState<string | null>(null);
  const billing = ended == null ? first : movedToFree(first, ended);
  const purchases = sample?.purchases ?? [];
  const [held, setCases] = useState(sample?.cases ?? []);
  const cases = withReopenings(held, purchases, payments, evidence);
  if (cases !== held) setCases(cases);

  useEffect(() => {
    if (loading == null) return;
    const done = window.setTimeout(() => setLoading(null), 600);

    return () => window.clearTimeout(done);
  }, [loading]);

  const retry = (section: Section) => {
    setDown(null);
    setLoading(section);
  };

  const body: Record<Section, ReactNode> = {
    subscription: null,
    account: <Account billing={billing} state={credits === 'nothingLeft' ? credits : state} />,
    rail: <Rail billing={billing} />,
    invoices: null,
    cancellations: null,
    usage: <Usage billing={billing} />,
    credits: null,
    held: <HeldList billing={billing} />,
    overrides: null,
  };

  const fallback = (section: Section): ReactNode =>
    loading === section || switching.visit.slow === section ? (
      <>
        <p className="sb-none" role="status">
          {t(`support.billing.loading.${section}`)}
        </p>
        {switching.visit.slow === section && <SlowCardAnswer answer={switching.answer} />}
      </>
    ) : down === section ? (
      <div className="sb-failed" role="alert">
        <p className="sb-failed-line">
          <Glyph name="alert" size={18} weight={2.2} />
          {W.didNotLoad(SECTION_NAMES[section])}
        </p>
        <button type="button" className="button" onClick={() => retry(section)}>
          {W.tryAgain}
        </button>
      </div>
    ) : null;

  return (
    <main className="sb-page" id="content" inert={covered}>
      <div className="sb-top">
        <p className="sb-org">{billing.organisation.name}</p>
        <h1 className="ct-staff-title" tabIndex={-1}>
          {t('support.billing.title')}
        </h1>
      </div>
      {SECTION_ORDER.map((section) =>
        section === 'overrides' ? (
          <OverridesCard
            key={section}
            org={billing.organisation.name}
            plan={billing.plan}
            neverEnterprise={neverOnEnterprise(billing)}
            start={overrides}
            fallback={fallback(section)}
          />
        ) : section === 'subscription' ? (
          <SubscriptionCard
            key={`${section}:${ended ?? ''}`}
            billing={billing}
            start={trial}
            actions={[
              {
                key: 'plans-version',
                render: (now, done) => (
                  <ChangePlansVersion billing={now} start={version} onDone={done} />
                ),
              },
            ]}
            told={versionToldFor(version, billing)}
            scroll={version != null}
            fallback={fallback(section)}
          >
            {(now, trialFact) => <Subscription billing={now} trial={trialFact} />}
          </SubscriptionCard>
        ) : section === 'credits' ? (
          <CreditsCard
            key={section}
            billing={billing}
            start={credits}
            fallback={fallback(section)}
          />
        ) : section === 'invoices' ? (
          <PaymentsCard
            key={section}
            billing={billing}
            start={refund}
            payments={payments}
            askedFirst={sample?.asked ?? sampleRefundAsked(refund)}
            fallback={fallback(section)}
            caseOn={(payment) => caseFor(payment, cases, payments, purchases)}
            renderBelow={(payment) => {
              const { id } = payment.invoice;
              const purchase = purchases.find((one) => one.invoiceId === id);
              if (purchase == null) return null;

              return (
                <NoticeEvidence
                  purchase={purchase}
                  entries={evidence[id] ?? []}
                  start={cancel}
                  onAdd={(entry) =>
                    setEvidence((now) => ({ ...now, [id]: [entry, ...(now[id] ?? [])] }))
                  }
                />
              );
            }}
            onPayments={setPayments}
            onDownload={setAsked}
          />
        ) : section === 'cancellations' ? (
          <CancellationsCard
            key={section}
            billing={billing}
            purchases={purchases}
            payments={payments}
            cases={cases}
            evidence={evidence}
            coverage={sample?.coverage ?? null}
            start={cancel}
            fallback={fallback(section)}
            onCases={setCases}
            onPayments={setPayments}
            onEnded={setEnded}
          />
        ) : (
          <section key={section} className="sb-card" aria-labelledby={`sb-${section}`}>
            <div className="sb-head">
              <h2 id={`sb-${section}`} className="sb-title">
                {SECTION_NAMES[section]}
              </h2>
            </div>
            {fallback(section) ?? body[section]}
          </section>
        ),
      )}
      <LeftAnswer {...switching} />
      {asked != null && (
        <div className="bl-demo-only">
          <p>
            Stand-in, in the demo only: the product downloads invoice {asked} as Paddle issued it.
          </p>
        </div>
      )}
    </main>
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

const STATUS_GLYPHS: Record<Status, 'tick' | 'alert' | 'lock' | 'clear'> = {
  active: 'tick',
  past_due: 'alert',
  read_only: 'lock',
  cancelled: 'clear',
};

function Subscription({ billing, trial }: { billing: Billing; trial: ReactNode }) {
  const period =
    billing.periodEnd == null
      ? `From ${day(billing.periodStart)}, no end date`
      : `${day(billing.periodStart)} to ${day(billing.periodEnd)}`;

  return (
    <>
      <dl className="ct-facts">
        <Fact name="Plan">{PLAN_NAMES[billing.plan]}</Fact>
        <Fact name="Status">
          <span className={`sb-status is-${billing.status.replace('_', '-')}`}>
            <Glyph name={STATUS_GLYPHS[billing.status]} size={15} weight={2.6} />
            {STATUS_NAMES[billing.status]}
          </span>
        </Fact>
        <Fact name="Plans version">
          {billing.plansVersion.name}, in force from {day(billing.plansVersion.from)}
        </Fact>
        <Fact name="Billing interval">
          {billing.interval == null ? 'None' : INTERVAL_NAMES[billing.interval]}
        </Fact>
        <Fact name="Current period">{period}</Fact>
        <Fact name="Source">{SOURCE_NAMES[billing.source]}</Fact>
        <Fact name="Trial">{trial}</Fact>
      </dl>
      <h3 className="sb-sub">History</h3>
      {billing.history.length === 0 ? (
        <p className="sb-none">{NONE_YET.subscription}</p>
      ) : (
        <ul className="sb-rows">
          {billing.history.map((change) => (
            <HistoryRow key={change.id} change={change} />
          ))}
        </ul>
      )}
    </>
  );
}

function HistoryRow({ change }: { change: Change }) {
  return (
    <li className="sb-row sb-history">
      <span className="sb-when">{day(change.at)}</span>
      <span className="ct-strong">{CHANGE_NAMES[change.kind]}</span>
      <span className="sb-change">
        {changeValue(change.kind, change.from)}
        <span aria-hidden="true"> → </span>
        <span className="visually-hidden"> to </span>
        {changeValue(change.kind, change.to)}
      </span>
      {change.agent != null && (
        <span className="sb-agent">
          By {change.agent.name} · Reason: {change.agent.reason}
        </span>
      )}
    </li>
  );
}

function Account({ billing, state }: { billing: Billing; state: string }) {
  const [params] = useSearchParams();
  const lang = narrowLocale(params.get('lang'));
  const t = i18next.getFixedT(lang);

  return (
    <dl className="ct-facts">
      <Fact name={t('support.billing.account.currency')}>
        {currencyLabel(billing.currency, formattingLocale(lang, null))}
      </Fact>
      <Fact name={t('support.billing.account.contact')}>{billing.contact}</Fact>
      <Fact name={t('support.billing.account.organisations')}>
        <ul className="sb-orgs">
          {billing.organisations.map((one) =>
            one.id === billing.organisation.id ? (
              <li key={one.id}>
                <span>
                  {one.name} · <span className="ct-on">{t('support.billing.account.thisOne')}</span>
                </span>
              </li>
            ) : (
              <li key={one.id}>
                <Link
                  className="desk-text is-wraps"
                  to={supportBillingAt(state, { org: one.id, lang: params.get('lang') })}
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

function Rail({ billing }: { billing: Billing }) {
  const link = paddleLink(billing.source, billing.subscriptionRef);
  if (billing.source === 'manual' && billing.customerRef == null) {
    return <p className="sb-none">{NONE_YET.rail}</p>;
  }

  return (
    <>
      <dl className="ct-facts">
        <Fact name="Provider">
          {billing.source === 'manual'
            ? 'None, the subscription is manual'
            : SOURCE_NAMES[billing.source]}
        </Fact>
        {billing.customerRef != null && (
          <Fact name="Paddle customer">
            <span className="sb-ref">{billing.customerRef}</span>
          </Fact>
        )}
        {billing.subscriptionRef != null && (
          <Fact name="Subscription reference">
            <span className="sb-ref">{billing.subscriptionRef}</span>
          </Fact>
        )}
      </dl>
      {link != null && (
        <a className="desk-text sb-out" href={link} target="_blank" rel="noopener noreferrer">
          {W.openInPaddle}
          <Glyph name="arrow" size={15} weight={2.2} />
          <span className="visually-hidden"> ({W.newTab})</span>
        </a>
      )}
    </>
  );
}

function Usage({ billing }: { billing: Billing }) {
  if (billing.meter.length === 0) return <p className="sb-none">{NONE_YET.usage}</p>;
  const now = `This period, from ${day(billing.periodStart)}`;
  const last = `Last period, ${day(billing.lastPeriodStart)} to ${day(billing.periodStart)}`;

  return (
    <>
      <table className="sb-meter">
        <thead>
          <tr>
            <th scope="col">Meter</th>
            <th scope="col">{now}</th>
            <th scope="col">{last}</th>
          </tr>
        </thead>
        <tbody>
          {billing.meter.map((row) => (
            <tr key={row.kind}>
              <th scope="row">{METER_NAMES[row.kind]}</th>
              <td data-label={now}>{meterCell(billing.plan, row.kind, row.now)}</td>
              <td data-label={last}>{lastCell(billing.plan, row)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="ct-on">{W.storageLine}</p>
      <p className="ct-on">{W.noLimitLine}</p>
    </>
  );
}

function HeldList({ billing }: { billing: Billing }) {
  if (billing.held.length === 0) return <p className="sb-none">{NONE_YET.held}</p>;

  return (
    <ul className="sb-rows">
      {billing.held.map((held) => (
        <li key={held.id} className="sb-row sb-held">
          <span>{held.event}</span>
          <span>{CHANNEL_NAMES[held.channel]}</span>
          <span className="ct-amount">{heldCount(held)}</span>
        </li>
      ))}
    </ul>
  );
}
