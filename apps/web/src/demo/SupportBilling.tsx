import { type ReactNode, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import { LayersContext, useDeskLayers } from '../layers.ts';
import { NotFound } from '../routes/public/NotFound.tsx';
import { CreditsCard } from './SupportCredits.tsx';
import { OverridesCard } from './SupportOverride.tsx';
import { ChangePlansVersion } from './SupportPlansVersion.tsx';
import { SubscriptionCard } from './SupportTrial.tsx';
import {
  CHANGE_NAMES,
  CHANNEL_NAMES,
  type Change,
  FAILED_SECTION,
  INTERVAL_NAMES,
  INVOICE_NAMES,
  type InvoiceStatus,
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
  invoiceTotal,
  lastCell,
  meterCell,
  paddleLink,
  sampleFor,
  supportBillingStateOf,
} from './supportBilling.ts';
import { type SupportCreditsState, creditsStateOf } from './supportCredits.ts';
import { type SupportOverrideState, overrideStateOf } from './supportOverride.ts';
import {
  type SupportVersionState,
  versionSampleFor,
  versionStateOf,
  versionToldFor,
} from './supportPlansVersion.ts';
import { type SupportTrialState, trialSampleFor, trialStateOf } from './supportTrial.ts';
import './billing.css';
import './contract.css';
import './supportBilling.css';

const CURRENCY_NAMES: Record<Billing['currency'], string> = {
  USD: 'US dollars (USD)',
  EUR: 'Euros (EUR)',
  GBP: 'Pounds sterling (GBP)',
};

/** sc-3952: an organisation's billing in the support console, beside sc-613's contract form (SupportBilling.dc.html). */
export function SupportBilling() {
  const [params] = useSearchParams();
  const overrides = overrideStateOf(params.get('state'));
  const trial = trialStateOf(params.get('state'));
  const version = versionStateOf(params.get('state'));
  const credits = creditsStateOf(params.get('state'));
  const state =
    overrides != null
      ? 'free'
      : trial != null || version != null || credits != null
        ? 'filled'
        : supportBillingStateOf(params.get('state'));
  const org = params.get('org');
  const billing =
    trial != null
      ? trialSampleFor(trial)
      : version != null
        ? versionSampleFor(version)
        : sampleFor(state, org);
  const { layers, covered, setHost } = useDeskLayers();

  if (
    overrides === 'overrideNoBilling' ||
    trial === 'trialNoBilling' ||
    version === 'versionNoBilling' ||
    credits === 'creditsNoBilling'
  )
    return <NotFound />;

  return (
    <LayersContext value={layers}>
      <div className="ct-staff-page">
        <header className="ct-staff-header" inert={covered}>
          <p className="ct-strong">{W.console}</p>
          <p className="desk-line">{W.staff}</p>
        </header>
        {billing == null ? (
          <main className="sb-page" id="content">
            <h1 className="ct-staff-title">{W.notFound}</h1>
          </main>
        ) : (
          <BillingPage
            key={`${params.get('state') ?? ''}:${org ?? ''}`}
            billing={billing}
            state={state}
            overrides={overrides}
            trial={trial}
            version={version}
            credits={credits}
            covered={covered}
            failed={state === 'sectionFailed' ? FAILED_SECTION : null}
          />
        )}
      </div>
      <div ref={setHost} className="desk desk-layers" />
    </LayersContext>
  );
}

function BillingPage({
  billing,
  state,
  overrides,
  trial,
  version,
  credits,
  covered,
  failed,
}: {
  billing: Billing;
  state: string;
  overrides: SupportOverrideState | null;
  trial: SupportTrialState | null;
  version: SupportVersionState | null;
  credits: SupportCreditsState | null;
  covered: boolean;
  failed: Section | null;
}) {
  const [down, setDown] = useState<Section | null>(failed);
  const [loading, setLoading] = useState<Section | null>(null);
  const [asked, setAsked] = useState<string | null>(null);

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
    account: <Account billing={billing} state={state} />,
    rail: <Rail billing={billing} />,
    invoices: <Invoices billing={billing} onDownload={setAsked} />,
    usage: <Usage billing={billing} />,
    credits: null,
    held: <HeldList billing={billing} />,
    overrides: null,
  };

  const fallback = (section: Section): ReactNode =>
    loading === section ? (
      <p className="sb-none" role="status">
        {W.loading(SECTION_NAMES[section])}
      </p>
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
        <h1 className="ct-staff-title">{W.title}</h1>
      </div>
      {SECTION_ORDER.map((section) =>
        section === 'overrides' ? (
          <OverridesCard
            key={section}
            org={billing.organisation.name}
            plan={billing.plan}
            start={overrides}
            fallback={fallback(section)}
          />
        ) : section === 'subscription' ? (
          <SubscriptionCard
            key={section}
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
  return (
    <dl className="ct-facts">
      <Fact name="Currency">{CURRENCY_NAMES[billing.currency]}</Fact>
      <Fact name="Billing contact">{billing.contact}</Fact>
      <Fact name="Organisations on it">
        <ul className="sb-orgs">
          {billing.organisations.map((one) =>
            one.id === billing.organisation.id ? (
              <li key={one.id}>
                {one.name} · <span className="ct-on">{W.thisOne}</span>
              </li>
            ) : (
              <li key={one.id}>
                <Link
                  className="desk-text"
                  to={`/demo/support/billing?state=${state}&org=${one.id}`}
                >
                  {one.name}, Billing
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

const INVOICE_GLYPHS: Record<InvoiceStatus, 'tick' | 'alert' | 'undo' | null> = {
  paid: 'tick',
  due: null,
  failed: 'alert',
  refunded: 'undo',
};

function Invoices({ billing, onDownload }: { billing: Billing; onDownload: (n: string) => void }) {
  if (billing.invoices.length === 0) return <p className="sb-none">{NONE_YET.invoices}</p>;

  return (
    <ul className="sb-rows">
      {billing.invoices.map((invoice) => {
        const glyph = INVOICE_GLYPHS[invoice.status];

        return (
          <li key={invoice.id} className="sb-row sb-invoice">
            <span className="sb-ref">{invoice.number}</span>
            <span className="sb-when">{day(invoice.issued)}</span>
            <span className="ct-amount">{invoiceTotal(invoice.total, billing.currency)}</span>
            <span className={`sb-status is-${invoice.status}`}>
              {glyph == null ? (
                <span className="ct-ring" aria-hidden="true" />
              ) : (
                <Glyph name={glyph} size={15} weight={2.6} />
              )}
              {INVOICE_NAMES[invoice.status]}
            </span>
            <button
              type="button"
              className="desk-text sb-download"
              aria-label={`${W.download} invoice ${invoice.number}`}
              onClick={() => onDownload(invoice.number)}
            >
              <Glyph name="download" size={15} weight={2.2} />
              {W.download}
            </button>
          </li>
        );
      })}
    </ul>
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
