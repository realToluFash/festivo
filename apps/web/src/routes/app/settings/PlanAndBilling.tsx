import {
  ApiError,
  type BillingAccount,
  type BillingContract,
  type BillingCredits,
  type BillingPlan,
  type BillingUsage,
  type Membership,
  realtimeTopic,
} from '@soirely/api-client';
import { type TFunction } from 'i18next';
import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate, useSearchParams } from 'react-router';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { Switched } from '../../../components/Switched.tsx';
import {
  Card,
  DeskPage,
  Head,
  OnCard,
  Says,
  TextAction,
  TitleRow,
} from '../../../components/SettingsParts.tsx';
import { dateLocale } from '../../../i18n/index.ts';
import { useDeskLayers } from '../../../layers.ts';
import { openHostedCheckout } from '../../../paddle.ts';
import { can, switchOrganisation, useSession } from '../../../session.ts';
import { useHubTopics } from '../events/useHubTopics.ts';
import { Forbidden } from '../Forbidden.tsx';
import { ContractPlan } from './ContractBilling.tsx';
import { useBillingContract } from './useBillingContract.ts';
import {
  type CardKey,
  type Row,
  type Rule,
  fillStep,
  money,
  periodRange,
  rowsOf,
  shortDate,
} from './planAndBilling.ts';
import { BillingAccountCard } from './BillingAccountCard.tsx';
import { CreditsCard } from './CreditsCard.tsx';
import { type PlanChange, PlanChangeLayers, PlanSteps, usePlanChange } from './PlanChangeSteps.tsx';
import { browserZone } from './renewal.ts';
import { TaxInvoices } from './TaxInvoices.tsx';
import '../../../components/SettingsParts.css';
import './planAndBilling.css';

type Slot<T> = { kind: 'loading' } | { kind: 'failed' } | { kind: 'loaded'; value: T };

interface Cards {
  plan: Slot<BillingPlan>;
  usage: Slot<BillingUsage>;
  credits: Slot<BillingCredits>;
  method: Slot<BillingAccount>;
}

const KEYS: readonly CardKey[] = ['plan', 'usage', 'credits', 'method'];

const LOADING: Cards = {
  plan: { kind: 'loading' },
  usage: { kind: 'loading' },
  credits: { kind: 'loading' },
  method: { kind: 'loading' },
};

/** Settings › Plan and billing (sc-3934), for billing.read, as the web demo's /demo/settings/plan-and-billing draws direction A. A usage warning's link names its organisation, and the page switches to it first. */
export function PlanAndBilling() {
  const { t } = useTranslation();
  const session = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const named = params.get('organisation');
  const into = named == null ? null : session.organisations.find(({ id }) => id === named);
  const organisation = session.organisation;
  const switching = into != null && into.id !== organisation?.id;

  const followed = useRef<string | null>(null);

  // Once per link: the switch re-renders this with the address unchanged, and a second pass would drop the notice.
  useEffect(() => {
    if (into == null || followed.current === location.key) return;
    followed.current = location.key;
    if (switching) switchOrganisation(into.id);
    const kept = new URLSearchParams(location.search);
    kept.delete('organisation');
    void navigate(
      { pathname: location.pathname, search: kept.toString(), hash: location.hash },
      { replace: true, state: switching ? { switchedTo: into.name } : null },
    );
  }, [into, switching, location.key, location.pathname, location.search, location.hash, navigate]);

  // Somebody no longer in the organisation a warning names never reads the current one's figures under it.
  if (named != null && into == null) return <Forbidden line={t('planAndBilling.askOwner')} />;
  if (organisation == null || named != null) return null;
  if (!can(session, 'billing.read')) return <Forbidden line={t('planAndBilling.askOwner')} />;

  return (
    <BillingDesk
      key={organisation.id}
      organisation={organisation}
      switchedTo={switchedOf(location.state)}
    />
  );
}

function switchedOf(state: unknown): string | null {
  const name =
    typeof state === 'object' && state != null && 'switchedTo' in state ? state.switchedTo : null;

  return typeof name === 'string' ? name : null;
}

function readerOf(organisationId: string, card: CardKey): () => Promise<unknown> {
  switch (card) {
    case 'plan':
      return () => api.billingPlan(organisationId);
    case 'usage':
      return () => api.billingUsage(organisationId);
    case 'credits':
      return () => api.billingCredits(organisationId);
    default:
      return () => api.billingAccount(organisationId);
  }
}

function BillingDesk({
  organisation,
  switchedTo,
}: {
  organisation: Membership;
  switchedTo: string | null;
}) {
  const { t } = useTranslation();
  const session = useSession();
  const manages = can(session, 'billing.manage');
  const locale = dateLocale();
  const { hash } = useLocation();
  const [cards, setCards] = useState<Cards>(LOADING);
  const [pending, setPending] = useState(0);
  const [forbidden, setForbidden] = useState(false);
  const [notOpened, setNotOpened] = useState(false);
  const [packNotOpened, setPackNotOpened] = useState(false);
  const [onAccount, setOnAccount] = useState<number | null>(null);
  const [accountLoading, setAccountLoading] = useState(true);
  const usageHead = useRef<HTMLSpanElement>(null);
  const creditsHead = useRef<HTMLSpanElement>(null);
  const [creditsRetried, setCreditsRetried] = useState(0);
  const live = useRef(true);
  const { layers, covered, setHost } = useDeskLayers();

  useEffect(() => {
    live.current = true;

    return () => {
      live.current = false;
    };
  }, []);

  const fetchCards = useCallback(
    (which: readonly CardKey[], settled: () => void = () => undefined) => {
      for (const card of which)
        readerOf(organisation.id, card)().then(
          (value) => {
            if (!live.current) return;
            setCards((before) => ({ ...before, [card]: { kind: 'loaded', value } }));
            settled();
          },
          (error: unknown) => {
            if (!live.current) return;
            if (error instanceof ApiError && error.status === 403) setForbidden(true);
            // A figure on screen stays when a later read fails; only a card with none says it did not load. Credits is the exception: a balance never stands beside a list that did not load with it (sc-99054).
            setCards((before) =>
              before[card].kind === 'loaded' && card !== 'credits'
                ? before
                : { ...before, [card]: { kind: 'failed' } },
            );
            settled();
          },
        );
    },
    [organisation.id],
  );

  const load = useCallback(
    (which: readonly CardKey[]) => {
      setPending((count) => count + which.length);
      fetchCards(which, () => setPending((count) => count - 1));
    },
    [fetchCards],
  );

  useEffect(() => fetchCards(KEYS), [fetchCards]);

  const refreshCredits = useCallback(() => fetchCards(['credits']), [fetchCards]);
  const refreshAll = useCallback(() => fetchCards(KEYS), [fetchCards]);

  useEffect(() => {
    const back = () => load(KEYS);
    window.addEventListener('online', back);

    return () => window.removeEventListener('online', back);
  }, [load]);

  useHubTopics(
    [realtimeTopic('OrganisationUsage', organisation.id)],
    () => api.usageSubscription(organisation.id),
    () => fetchCards(['usage', 'credits']),
    () => fetchCards(['usage', 'credits']),
  );

  // Try again on Credits says Refreshing… in the title row and puts focus on the card's heading.
  useEffect(() => {
    if (creditsRetried > 0) creditsHead.current?.focus();
  }, [creditsRetried]);

  const usageLoaded = cards.usage.kind === 'loaded';
  useEffect(() => {
    if (hash !== '#usage-this-period' || !usageLoaded) return;
    usageHead.current?.scrollIntoView({ block: 'start' });
    usageHead.current?.focus();
  }, [hash, usageLoaded]);

  const billingContract = useBillingContract(
    organisation.id,
    cards.plan.kind === 'loaded' && cards.plan.value.invoiced,
  );

  const {
    change: planChange,
    planTitle,
    changeButton,
  } = usePlanChange({
    organisationId: organisation.id,
    plan: cards.plan.kind === 'loaded' ? cards.plan.value : null,
    manages,
    refresh: useCallback(() => fetchCards(['plan', 'usage', 'credits', 'method']), [fetchCards]),
  });

  if (forbidden) return <Forbidden line={t('planAndBilling.askOwner')} />;

  const sharedBy = (read: number) => {
    const count = onAccount ?? read;

    return count > 1 ? (
      <p className="desk-line">{t('planAndBilling.account.shared', { count })}</p>
    ) : null;
  };

  const shown = KEYS.some((card) => cards[card].kind === 'loaded');
  const first = !shown && KEYS.some((card) => cards[card].kind === 'loading');
  const nothing = KEYS.every((card) => cards[card].kind === 'failed');
  const failure = (card: CardKey) => (
    <Failed
      words={t(`planAndBilling.didNotLoad.${card}`)}
      onRetry={() => {
        load([card]);
        if (card === 'credits') setCreditsRetried((count) => count + 1);
      }}
    />
  );

  return (
    <DeskPage layers={layers}>
      <div className="desk-page" inert={covered}>
        <div className="desk-column pb">
          <TitleRow title={t('planAndBilling.title')} />
          {switchedTo != null && <Switched name={switchedTo} />}
          <p className="pb-status-line" role="status">
            {(first || (shown && pending > 0)) && (
              <>
                <span className="pb-ring" aria-hidden="true" />
                {first ? t('planAndBilling.loading') : t('planAndBilling.refreshing')}
              </>
            )}
          </p>

          {first && <Bones />}

          {nothing && (
            <section className="pb-failed is-page" aria-label={t('planAndBilling.title')}>
              <Failed
                words={t('planAndBilling.didNotLoad.page')}
                onRetry={() => {
                  setCards(LOADING);
                  load(KEYS);
                }}
              />
            </section>
          )}

          {!first && !nothing && (
            <>
              {cards.plan.kind === 'loaded' ? (
                <PlanCard
                  plan={cards.plan.value}
                  contract={billingContract}
                  organisation={organisation.name}
                  locale={locale}
                  organisationId={organisation.id}
                  manages={manages}
                  change={planChange}
                  planTitle={planTitle}
                  changeButton={changeButton}
                />
              ) : (
                <section className="pb-failed" aria-labelledby="pb-plan-failed">
                  <p id="pb-plan-failed" className="pb-label">
                    {t('planAndBilling.yourPlan')}
                  </p>
                  {cards.plan.kind === 'failed' && failure('plan')}
                </section>
              )}

              <section
                className="desk-block pb-card"
                aria-labelledby="usage-this-period-title"
                id="usage-this-period"
              >
                <Head
                  title={
                    <span id="usage-this-period-title" ref={usageHead} tabIndex={-1}>
                      {t('planAndBilling.usage')}
                    </span>
                  }
                />
                {cards.usage.kind === 'failed' && failure('usage')}
                {cards.usage.kind === 'loaded' && (
                  <>
                    <p className="desk-line pb-period">{periodRange(cards.usage.value, locale)}</p>
                    <ul className="desk-rows pb-rows">
                      {rowsOf(cards.usage.value, t, locale).map((row) => (
                        <UsageRow key={row.key} row={row} />
                      ))}
                    </ul>
                  </>
                )}
              </section>

              <BillingAccountCard
                organisationId={organisation.id}
                account={cards.method.kind === 'loaded' ? cards.method.value : null}
                locale={locale}
                onCount={setOnAccount}
                onLoading={setAccountLoading}
                onAlone={refreshAll}
              />

              <section className="desk-block pb-card" aria-labelledby="pb-credits">
                <Head
                  title={
                    <span id="pb-credits" ref={creditsHead} tabIndex={-1}>
                      {t('planAndBilling.credits')}
                    </span>
                  }
                />
                {cards.credits.kind === 'failed' && failure('credits')}
                {cards.credits.kind === 'loaded' && (
                  <>
                    {sharedBy(cards.credits.value.organisations)}
                    <CreditsCard
                      organisationId={organisation.id}
                      organisation={organisation.name}
                      country={organisation.countryCode}
                      sharedBy={onAccount ?? cards.credits.value.organisations}
                      credits={cards.credits.value}
                      manages={manages}
                      locale={locale}
                      refresh={refreshCredits}
                      onNotOpened={setPackNotOpened}
                    />
                    {packNotOpened && <NotOpened />}
                  </>
                )}
              </section>

              <section className="desk-block pb-card" aria-labelledby="pb-method">
                <Head title={<span id="pb-method">{t('planAndBilling.paymentMethod')}</span>}>
                  {manages &&
                    cards.method.kind === 'loaded' &&
                    cards.method.value.paymentMethod != null &&
                    !(
                      cards.plan.kind === 'loaded' &&
                      (cards.plan.value.invoiced || cards.plan.value.awaitsTerm)
                    ) &&
                    !(cards.plan.kind === 'loaded' && cards.plan.value.trial) &&
                    !(
                      cards.plan.kind === 'loaded' &&
                      cards.plan.value.plan === 'free' &&
                      !cards.plan.value.sold
                    ) && (
                      <UpdateMethod
                        organisationId={organisation.id}
                        onOpening={() => setNotOpened(false)}
                        onNotOpened={() => setNotOpened(true)}
                        onClosed={() => fetchCards(['method'])}
                      />
                    )}
                </Head>
                {cards.method.kind === 'failed' && failure('method')}
                {cards.method.kind === 'loaded' && (
                  <>
                    {sharedBy(cards.method.value.organisations)}
                    <MethodLines
                      account={cards.method.value}
                      plan={cards.plan.kind === 'loaded' ? cards.plan.value : null}
                    />
                    {notOpened && <NotOpened />}
                  </>
                )}
              </section>

              <TaxInvoices
                organisationId={organisation.id}
                manages={manages}
                locale={locale}
                cardsLoading={accountLoading || KEYS.some((card) => cards[card].kind === 'loading')}
              />
            </>
          )}
        </div>
      </div>
      <PlanChangeLayers
        organisation={organisation}
        plan={cards.plan.kind === 'loaded' ? cards.plan.value : null}
        change={planChange}
      />
      <div ref={setHost} className="desk-layers" />
    </DeskPage>
  );
}

function PlanCard({
  plan,
  contract: billingContract,
  organisation,
  locale,
  organisationId,
  manages,
  change,
  planTitle,
  changeButton,
}: {
  planTitle: RefObject<HTMLSpanElement | null>;
  changeButton: RefObject<HTMLButtonElement | null>;
  plan: BillingPlan;
  contract: BillingContract | null;
  organisation: string;
  locale: string;
  organisationId: string;
  manages: boolean;
  change: PlanChange;
}) {
  const { t } = useTranslation();
  const status = statusOf(plan, t);
  const term = billingContract?.contract ?? null;
  const contract = plan.invoiced || plan.onContract;
  const renews = plan.periodEnd == null ? null : shortDate(plan.periodEnd, locale, browserZone());
  const line =
    plan.plan === 'free'
      ? plan.sold
        ? plan.status === 'cancelled'
          ? t('planAndBilling.compare.downgraded')
          : null
        : t('planAndBilling.notSold')
      : plan.trial
        ? renews == null
          ? null
          : t('planAndBilling.trial.ends', { date: renews })
        : contract
          ? renews == null || plan.awaitsTerm
            ? null
            : t('planAndBilling.contractUntil', { date: renews })
          : plan.price == null || renews == null
            ? null
            : t(plan.interval === 'year' ? 'planAndBilling.yearly' : 'planAndBilling.monthly', {
                price: money(plan.price.amount, plan.price.currency, locale),
                date: renews,
              });

  const statusPill = status != null && (
    <span className={status.shape === 'hourglass' ? 'pb-status is-trial' : 'pb-status'}>
      {status.shape === 'lock' || status.shape === 'hourglass' ? (
        <Glyph name={status.shape} size={13} weight={2.4} />
      ) : (
        <span className="pb-diamond" aria-hidden="true" />
      )}
      {status.word}
    </span>
  );
  const planName = (
    <span ref={planTitle} tabIndex={-1}>
      {t(`plan.name.${plan.plan}`)}
    </span>
  );

  if (term != null && billingContract != null)
    return (
      <section className="desk-block pb-card" aria-labelledby="pb-your-plan">
        <Head title={<span id="pb-your-plan">{t('planAndBilling.yourPlan')}</span>} />
        <div className="pb-plan-name">
          <p className="ct-plan-name">
            {planName} <span className="ct-on">· {t('planAndBilling.contract.onContract')}</span>
          </p>
          {statusPill}
        </div>
        <ContractPlan
          term={term}
          today={billingContract.today}
          organisation={organisation}
          organisationId={organisationId}
          plan={plan}
          manages={manages}
          locale={locale}
        />
      </section>
    );

  return (
    <Card>
      <p className="pb-label is-on-card">{t('planAndBilling.yourPlan')}</p>
      <div className="pb-plan-name">
        <Says>{planName}</Says>
        {statusPill}
      </div>
      {line != null && <OnCard>{line}</OnCard>}
      {plan.movedFromAgency && (
        <OnCard>{t('planAndBilling.compare.downgradedPaid', { plan: t('plan.name.solo') })}</OnCard>
      )}
      {plan.trial && <OnCard>{t('planAndBilling.trial.after')}</OnCard>}
      <PlanSteps
        plan={plan}
        organisationId={organisationId}
        contract={contract}
        manages={manages}
        change={change}
        changeButton={changeButton}
      />
    </Card>
  );
}

function statusOf(
  plan: BillingPlan,
  t: TFunction,
): { shape: 'diamond' | 'lock' | 'hourglass'; word: string } | null {
  if (plan.status === 'read_only')
    return { shape: 'lock', word: t('planAndBilling.status.readOnly') };
  if (plan.status === 'past_due')
    return {
      shape: 'diamond',
      word: plan.invoiced ? t('planAndBilling.status.overdue') : t('planAndBilling.status.failed'),
    };
  if (plan.trial) return { shape: 'hourglass', word: t('planAndBilling.status.trial') };

  return null;
}

function UsageRow({ row }: { row: Row }) {
  const { t } = useTranslation();

  return (
    <li className="pb-row">
      <div className="pb-row-top">
        <span className="desk-row-name">{row.name}</span>
        {row.over != null && (
          <span className="pb-over">
            <span className="pb-diamond" aria-hidden="true" />
            {row.over === 'full' ? t('planAndBilling.full') : t('planAndBilling.allUsed')}
          </span>
        )}
      </div>
      {row.lines.map((line) => (
        <span key={line} className="pb-figure">
          {line}
        </span>
      ))}
      {row.parts != null && row.parts.length > 0 && (
        <ul className="pb-parts">
          {row.parts.map((part) => (
            <li key={part.key} className="pb-part">
              <span className="pb-part-name">{part.name}</span>
              <span className="pb-part-count">{part.count}</span>
            </li>
          ))}
        </ul>
      )}
      {row.meter != null && (
        <span className={row.over == null ? 'pb-meter' : 'pb-meter is-over'} aria-hidden="true">
          <span className={`pb-fill w${String(fillStep(row.meter.used, row.meter.of))}`} />
        </span>
      )}
      {row.rule != null && <RuleLine rule={row.rule} />}
    </li>
  );
}

function RuleLine({ rule }: { rule: Rule }) {
  const { t } = useTranslation();

  return (
    <span className="pb-rule">
      <span className={`pb-shape is-${rule}`} aria-hidden="true">
        {rule === 'waits' && (
          <>
            <span />
            <span />
          </>
        )}
      </span>
      {t(`planAndBilling.rules.${rule}`)}
    </span>
  );
}

const BRANDS: Readonly<Record<string, string>> = {
  visa: 'Visa',
  mastercard: 'Mastercard',
  amex: 'American Express',
  american_express: 'American Express',
  discover: 'Discover',
  diners_club: 'Diners Club',
  jcb: 'JCB',
  union_pay: 'UnionPay',
  maestro: 'Maestro',
};

const WALLETS: Readonly<Record<string, string>> = {
  paypal: 'PayPal',
  apple_pay: 'Apple Pay',
  google_pay: 'Google Pay',
};

/** Two-digit month and four-digit year in every language, as on the card itself. */
function expiry(month: number | null, year: number | null): string {
  return `${String(month ?? 0).padStart(2, '0')}/${String(year ?? 0)}`;
}

function MethodLines({ account, plan }: { account: BillingAccount; plan: BillingPlan | null }) {
  const { t } = useTranslation();
  const method = account.paymentMethod;

  if (plan?.invoiced === true || plan?.awaitsTerm === true)
    return (
      <>
        <p className="desk-line is-ink">{t('planAndBilling.invoice')}</p>
        <p className="desk-line">{t('planAndBilling.invoiceNote')}</p>
      </>
    );
  if (plan?.plan === 'free' && !plan.sold)
    return <p className="desk-line">{t('planAndBilling.freeNeedsNone')}</p>;
  if (plan?.trial === true)
    return <p className="desk-line">{t('planAndBilling.trial.needsNone')}</p>;
  if (method == null) return <p className="desk-line">{t('planAndBilling.noMethod')}</p>;

  const brand = method.brand == null ? undefined : BRANDS[method.brand];
  const line =
    method.type === 'card'
      ? brand == null
        ? t('planAndBilling.cardNoBrand', {
            last4: method.last4 ?? '',
            expiry: expiry(method.expiryMonth, method.expiryYear),
          })
        : t('planAndBilling.card', {
            brand,
            last4: method.last4 ?? '',
            expiry: expiry(method.expiryMonth, method.expiryYear),
          })
      : (WALLETS[method.type] ?? null);

  return (
    <>
      {line != null && <p className="desk-line is-ink pb-method">{line}</p>}
      <p className="desk-line">{t('planAndBilling.cardNote')}</p>
    </>
  );
}

function UpdateMethod({
  organisationId,
  onOpening,
  onNotOpened,
  onClosed,
}: {
  organisationId: string;
  onOpening: () => void;
  onNotOpened: () => void;
  onClosed: () => void;
}) {
  const { t } = useTranslation();
  const button = useRef<HTMLButtonElement>(null);
  const [opening, setOpening] = useState(false);

  const open = () => {
    if (opening) return;
    setOpening(true);
    onOpening();
    api
      .paymentMethodCheckout(organisationId)
      .then((transactionId) =>
        openHostedCheckout(transactionId, () => {
          button.current?.focus();
          onClosed();
        }),
      )
      .catch(() => {
        onNotOpened();
        button.current?.focus();
      })
      .finally(() => setOpening(false));
  };

  return (
    <button
      ref={button}
      type="button"
      className="desk-text"
      aria-label={t('planAndBilling.updateName')}
      onClick={open}
    >
      {t('planAndBilling.update')}
    </button>
  );
}

function NotOpened() {
  const { t } = useTranslation();

  return (
    <div className="pb-failed-in pb-not-opened" role="alert">
      <span className="pb-diamond" aria-hidden="true" />
      <div className="desk-failed-words">
        <p className="desk-line is-ink">{t('planAndBilling.notOpened')}</p>
        <p className="desk-line">{t('planAndBilling.notOpenedLine')}</p>
      </div>
    </div>
  );
}

function Failed({ words, onRetry }: { words: string; onRetry: () => void }) {
  const { t } = useTranslation();

  return (
    <div className="pb-failed-in" role="alert">
      <span className="pb-diamond" aria-hidden="true" />
      <div className="desk-failed-words">
        <p className="desk-line is-ink">{words}</p>
        <p className="desk-line">{t('planAndBilling.failedLine')}</p>
        <TextAction label={t('planAndBilling.tryAgain')} onClick={onRetry} />
      </div>
    </div>
  );
}

function Bones() {
  return (
    <div className="desk-loading" aria-hidden="true">
      <span className="desk-sunk is-card" />
      {[0, 1, 2].map((card) => (
        <div key={card} className="desk-block pb-card">
          <span className="desk-sunk is-title b2" />
          {[1, 2, 3, 4].map((row) => (
            <span key={row} className={`desk-sunk is-line b${String(row)}`} />
          ))}
        </div>
      ))}
    </div>
  );
}
