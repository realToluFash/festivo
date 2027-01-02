import { formattingLocale } from '@soirely/domain';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import { Dialog, Head, type Tell, TextAction, TitleRow } from '../components/SettingsParts.tsx';
import {
  BILLING_WORDS as W,
  type BillingState,
  type Currency,
  type Method,
  PACKS,
  type Pack,
  UPDATED_CARD,
  WAIT_MS,
  billingAt,
  billingStateOf,
  boughtSaid,
  buyingLine,
  creditsWord,
  currencyOf,
  methodFor,
  methodLine,
  methodShape,
  money,
  slowIn,
  waitLook,
} from './billing.ts';
import { type Hosted, HostedStandIn, WaitInset } from './BillingStandIns.tsx';
import { windowOf } from './cancelNow.ts';
import { buyerOf, moveClockOf } from './comparePlans.ts';
import { rowOf } from './countryRows.ts';
import { legalLang } from './legal.ts';
import { purchaseStartOf } from './outstandingPurchase.ts';
import { buyerIn, providerRate } from './pricing.ts';
import { countryOfCurrency } from './priceTier.ts';
import { CardLedger, LedgerBones } from './Credits.tsx';
import {
  CREDITS_WORDS,
  FEW_ENTRIES,
  type Lang,
  type LedgerEntry,
  RESTORED_ENTRIES,
  REVERSED_ENTRIES,
  SAMPLE_BALANCE,
  SAMPLE_ENTRIES,
  balanceOf,
  boughtNow,
  count,
  creditsIn,
  langOf,
  ledgerLines,
} from './credits.ts';
import { DemoBell } from './DemoBell.tsx';
import { MessageRates } from './MessageRates.tsx';
import { ORG_COUNTRY, RATES_WORDS, TODAY } from './messageRates.ts';
import { OfflineBox } from './DemoOffline.tsx';
import { aStateOf } from './planBillingA.ts';
import {
  type PlanChangeStart,
  type PlanChangeState,
  planChangeOf,
  startsOnEnterprise,
} from './planChange.ts';
import { Settings } from './Settings.tsx';
import { EventsShell } from './EventParts.tsx';
import { SIDEBAR_EVENTS, viewerOf } from './settings.ts';
import { TodaySidebar } from './TodaySidebar.tsx';
import './billing.css';

const REFRESH_MS = 900;

interface Wait {
  id: number;
  credits: number;
  paidAt: number;
}

interface Start {
  balance: number;
  entries: readonly LedgerEntry[];
  page: 'loading' | 'loaded';
  card: 'failed' | 'loaded';
  rereadFails: boolean;
  packsOpen: boolean;
  hosted: Hosted | null;
  waits: readonly Wait[];
  notAdded: boolean;
  method: Method;
  refused: boolean;
  offline: boolean;
  rates: boolean;
}

const FIRST: Pack = PACKS[0] as Pack;

/** What only the tab that opened a checkout shows, which a role that cannot open one never has. */
function startFor(state: BillingState, manages: boolean, now: number): Start {
  const start = startOf(state, now);
  if (manages) return start;

  return {
    ...start,
    packsOpen: false,
    hosted: null,
    waits: [],
    notAdded: false,
  };
}

function startOf(state: BillingState, now: number): Start {
  const waiting = (ago: number, id = 1, credits = FIRST.credits): Wait => ({
    id,
    credits,
    paidAt: now - ago,
  });
  const base: Start = {
    balance: SAMPLE_BALANCE,
    entries: SAMPLE_ENTRIES,
    page: 'loaded',
    card: 'loaded',
    rereadFails: false,
    packsOpen: false,
    hosted: null,
    waits: [],
    notAdded: false,
    method: methodFor(state),
    refused: false,
    offline: false,
    rates: false,
  };

  switch (state) {
    case 'packs':
      return { ...base, packsOpen: true };
    case 'packs_rates':
      return { ...base, packsOpen: true, rates: true };
    case 'checkout_open':
      return { ...base, packsOpen: true, hosted: { kind: 'pack', pack: FIRST } };
    case 'buying':
      return { ...base, waits: [waiting(4000)] };
    case 'buying_two':
      return { ...base, waits: [waiting(40_000), waiting(6000, 2, 5000)] };
    case 'buying_reload':
      return { ...base, waits: [waiting(90_000)] };
    case 'bought':
      return {
        ...base,
        balance: SAMPLE_BALANCE + FIRST.credits,
        entries: [boughtNow(0, FIRST.credits), ...base.entries],
      };
    case 'slow':
      return { ...base, waits: [waiting(WAIT_MS)] };
    case 'slow_one':
      return { ...base, waits: [waiting(WAIT_MS + 5000), waiting(30_000, 2, 5000)] };
    case 'not_added':
      return { ...base, packsOpen: true, notAdded: true };
    case 'update_open':
      return { ...base, hosted: { kind: 'update' } };
    case 'refused':
      return { ...base, refused: true };
    case 'offline_wait':
      return { ...base, waits: [waiting(20_000)], offline: true };
    case 'few':
      return { ...base, entries: FEW_ENTRIES, balance: balanceOf(FEW_ENTRIES) };
    case 'reversed':
      return { ...base, entries: REVERSED_ENTRIES, balance: balanceOf(REVERSED_ENTRIES) };
    case 'restored':
      return { ...base, entries: RESTORED_ENTRIES, balance: balanceOf(RESTORED_ENTRIES) };
    case 'empty':
      return { ...base, entries: [], balance: 0 };
    case 'loading':
      return { ...base, page: 'loading' };
    case 'credits_failed':
      return { ...base, card: 'failed' };
    case 'reread_fails':
      return { ...base, waits: [waiting(4000)], rereadFails: true };
    default:
      return base;
  }
}

const COUNTRY = /^[A-Z]{2}$/;

/** A plan change for the billing account's country (`?country=`, sc-181855), whose row sets the currency and the tax; with none, the country the sample currency stands for. */
function changeStart(
  state: PlanChangeState,
  params: URLSearchParams,
  currency: Currency,
  taxId: boolean,
): PlanChangeStart {
  const given = params.get('country');
  const shownRaw = params.get('shown');
  const shown = shownRaw != null && COUNTRY.test(shownRaw) ? shownRaw : null;
  const clock = moveClockOf(params.get('zone'), params.get('renewal'));
  const window = windowOf(params.get('window'));
  const copy = legalLang(params.get('lang') ?? '');
  if (given == null || !COUNTRY.test(given)) {
    return {
      state,
      currency,
      buyer: buyerOf(currency, taxId),
      country: countryOfCurrency(currency),
      shown,
      clock,
      window,
      copy,
    };
  }
  const row = rowOf(given);
  const buyer = buyerIn(row, providerRate(given));

  return {
    state,
    currency: row.currency,
    buyer: taxId ? { ...buyer, withTax: false } : buyer,
    country: given,
    shown,
    clock,
    window,
    copy,
  };
}

/** Settings › Plan and billing (Billing.dc.html, page 37), Tweak checkout (sc-3933), on sample data. */
export function Billing() {
  const [params] = useSearchParams();
  const raw = params.get('state');
  const as = params.get('as');
  const currency = currencyOf(params.get('currency'));
  const taxId = params.get('taxid') === '1';
  const lang = langOf(params.get('lang'));
  const a = aStateOf(raw);
  const viewer = viewerOf(as);

  const purchase = purchaseStartOf(params);
  if (purchase != null)
    return (
      <Settings
        open="billing"
        billing={{
          state: 'invoices-contract-ended',
          lang,
          change: changeStart(
            purchase.justPaid ? 'buy_confirming' : 'compare',
            params,
            currency,
            taxId,
          ),
          purchase,
        }}
      />
    );

  if (a === 'invoices-contract-ended')
    return (
      <Settings
        open="billing"
        billing={{ state: a, lang, change: changeStart('compare', params, currency, taxId) }}
      />
    );

  if (a != null) return <Settings open="billing" billing={{ state: a, lang }} />;

  const change = planChangeOf(billingStateOf(raw));
  if (change != null)
    return (
      <Settings
        open="billing"
        billing={{
          state: startsOnEnterprise(change) ? 'a' : 'a-free',
          lang,
          change: changeStart(change, params, currency, taxId),
        }}
      />
    );

  return (
    <EventsShell
      renderSide={(tell, covered) => (
        <TodaySidebar events={SIDEBAR_EVENTS} tell={tell} settings inert={covered} />
      )}
    >
      {(tell) => (
        <BillingPage
          key={`${raw ?? ''}:${as ?? ''}:${currency}:${lang}`}
          state={billingStateOf(raw)}
          lang={lang}
          manages={viewer.owns}
          currency={currency}
          tell={tell}
        />
      )}
    </EventsShell>
  );
}

function BillingPage({
  state,
  lang,
  manages,
  currency,
  tell,
}: {
  state: BillingState;
  lang: Lang;
  manages: boolean;
  currency: Currency;
  tell: Tell;
}) {
  const cw = CREDITS_WORDS[lang];
  const locale = useMemo(() => formattingLocale(lang, navigator.language), [lang]);
  const [start] = useState(() => startFor(state, manages, Date.now()));
  const [balance, setBalance] = useState(start.balance);
  const [entries, setEntries] = useState(start.entries);
  const lines = useMemo(() => ledgerLines(entries), [entries]);
  const [page, setPage] = useState(start.page);
  const [card, setCard] = useState(start.card);
  const rereadFails = useRef(start.rereadFails);
  const creditsTitle = useRef<HTMLSpanElement>(null);
  const [packsOpen, setPacksOpen] = useState(start.packsOpen);
  const [hosted, setHosted] = useState(start.hosted);
  const [waits, setWaits] = useState(start.waits);
  const [notAdded, setNotAdded] = useState(start.notAdded);
  const navigate = useNavigate();
  const [method, setMethod] = useState(start.method);
  const [refused] = useState(start.refused);
  const [offline, setOffline] = useState(start.offline);
  const [refreshing, setRefreshing] = useState(false);
  const [said, setSaid] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [dropped, setDropped] = useState<string | null>(null);
  const [rates, setRates] = useState(start.rates);
  const ratesButton = useRef<HTMLButtonElement | null>(null);
  const packsRates = useRef<HTMLButtonElement>(null);
  const openRates = (event: { currentTarget: HTMLButtonElement }) => {
    ratesButton.current = event.currentTarget;
    setRates(true);
  };
  const nextId = useRef(3);
  const live = useRef({ waits, balance });
  const addCredits = useRef<HTMLButtonElement>(null);
  const packButtons = useRef<(HTMLButtonElement | null)[]>([]);
  const update = useRef<HTMLButtonElement>(null);
  const pressed = useRef(0);
  const packsId = useId();
  const can = manages && !refused;

  useEffect(() => {
    const times = waits.map((wait) => slowIn(wait.paidAt, Date.now())).filter((ms) => ms > 0);
    if (times.length === 0) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(...times) + 50);

    return () => clearTimeout(timer);
  }, [waits, now]);

  useEffect(() => {
    live.current = { waits, balance };
  });

  useEffect(() => {
    if (!refreshing) return;
    const timer = setTimeout(() => setRefreshing(false), REFRESH_MS);

    return () => clearTimeout(timer);
  }, [refreshing]);

  const focusLater = (target: () => HTMLElement | null | undefined) =>
    requestAnimationFrame(() => target()?.focus());

  const land = (landing: readonly Wait[]) => {
    const last = landing.at(-1);
    if (last == null) return;
    const ids = new Set(landing.map((wait) => wait.id));
    const credits = landing.reduce((sum, wait) => sum + wait.credits, 0);
    const next = live.current.balance + credits;
    live.current = { waits: live.current.waits.filter((one) => !ids.has(one.id)), balance: next };
    setWaits((all) => all.filter((one) => !ids.has(one.id)));
    setBalance(next);
    setEntries((all) => [
      ...landing.map((wait) => boughtNow(wait.id, wait.credits)).reverse(),
      ...all,
    ]);
    setDropped(`bought-${last.id}`);
    if (rereadFails.current) {
      rereadFails.current = false;
      setCard('failed');
      return;
    }
    setSaid(boughtSaid(credits, next, locale));
  };

  const retryCard = () => {
    setRefreshing(true);
    focusLater(() => creditsTitle.current);
    setTimeout(() => setCard('loaded'), REFRESH_MS);
  };

  const pay = (pack: Pack) => {
    const id = nextId.current++;
    setHosted(null);
    setPacksOpen(false);
    setNotAdded(false);
    setWaits((all) => [...all, { id, credits: pack.credits, paidAt: Date.now() }]);
    setSaid(buyingLine(pack.credits, locale));
    focusLater(() => addCredits.current);
  };

  const notPaid = () => {
    setHosted(null);
    setNotAdded(true);
    setPacksOpen(true);
    setSaid(W.notAdded);
    focusLater(() => packButtons.current[pressed.current]);
  };

  const closeHosted = () => {
    const was = hosted;
    setHosted(null);
    if (was?.kind === 'pack') notPaid();
    else focusLater(() => update.current);
  };

  const cardSaved = () => {
    setHosted(null);
    setRefreshing(true);
    focusLater(() => update.current);
    setTimeout(() => {
      setMethod(UPDATED_CARD);
      setSaid(`${cw.paymentMethod}: ${methodLine(UPDATED_CARD) ?? ''}.`);
    }, REFRESH_MS);
  };

  const backOnline = () => {
    setOffline(false);
    setRefreshing(true);
    setTimeout(() => {
      const at = Date.now();
      land(live.current.waits.filter((wait) => waitLook(wait.paidAt, at) === 'waiting'));
    }, REFRESH_MS);
  };

  const twoMinutes = () => {
    setWaits((all) => all.map((wait) => ({ ...wait, paidAt: wait.paidAt - WAIT_MS })));
    setNow(Date.now());
  };

  const time = now;

  return (
    <div className="desk-page">
      <div className="desk-column bl">
        {offline && <OfflineBox time="14:00" onRetry={backOnline} />}
        <TitleRow
          title={cw.title}
          action={
            refreshing ? (
              <span className="bl-refreshing" role="status">
                <span className="pending-spinner" aria-hidden="true" />
                {W.refreshing}
              </span>
            ) : undefined
          }
          bell={<DemoBell tell={tell} />}
        />
        <p className="bl-said" role="status" aria-live="polite">
          {said}
        </p>

        {page === 'loading' && (
          <>
            <div className="desk-loading" role="status" aria-label={cw.pageLoading}>
              <p className="bl-loading">
                <span className="pending-spinner" aria-hidden="true" />
                {cw.pageLoading}
              </p>
              <div className="desk-block bl-card" aria-hidden="true">
                <span className="desk-sunk is-title b1" />
                <span className="desk-sunk is-line b2" />
              </div>
              <div className="desk-block bl-card" aria-hidden="true">
                <span className="desk-sunk is-title b2" />
                <span className="desk-sunk is-line b1" />
                <LedgerBones rows={4} />
              </div>
            </div>
            <div className="bl-demo-only">
              <p>Stand-in for the read finishing, in the demo only.</p>
              <button type="button" className="desk-text" onClick={() => setPage('loaded')}>
                The page loads
              </button>
            </div>
          </>
        )}

        {page === 'loaded' && (
          <>
            <section className="desk-block bl-card" aria-labelledby="bl-plan">
              <Head title={<span id="bl-plan">{cw.yourPlan}</span>}>
                {can && (
                  <button
                    type="button"
                    className="desk-text"
                    onClick={() => void navigate(billingAt('compare'))}
                  >
                    {cw.changePlan}
                  </button>
                )}
              </Head>
              <p className="bl-plan-name">{cw.free}</p>
            </section>

            <section className="desk-block bl-card" aria-labelledby="bl-credits">
              <Head
                title={
                  <span id="bl-credits" ref={creditsTitle} tabIndex={-1}>
                    {cw.credits}
                  </span>
                }
              />
              {card === 'failed' && (
                <div className="desk-failed" role="alert">
                  <p className="bl-failed">{cw.cardFailed}</p>
                  <TextAction label={cw.tryAgain} onClick={retryCard} />
                </div>
              )}
              {card === 'loaded' && (
                <>
                  <p className="bl-balance" aria-busy={waits.length > 0 || undefined}>
                    {creditsIn(balance, lang, locale)}
                  </p>
                  <p className="desk-line">{cw.included50}</p>
                  <div className="mr-on-card">
                    <button type="button" className="desk-text" onClick={openRates}>
                      {RATES_WORDS[lang].open}
                    </button>
                  </div>
                  {refused && (
                    <div className="bl-inset is-refused" role="alert">
                      <Glyph name="alert" size={18} weight={2.2} />
                      <p>{W.refused}</p>
                    </div>
                  )}
                  {waits.map((wait) => (
                    <WaitInset
                      key={wait.id}
                      look={waitLook(wait.paidAt, time)}
                      words={buyingLine(wait.credits, locale)}
                      onLand={offline ? undefined : () => land([wait])}
                      landLabel={`Webhook: ${count(wait.credits, locale)} credits paid`}
                    />
                  ))}
                  {can && (
                    <>
                      <button
                        ref={addCredits}
                        type="button"
                        className="desk-text bl-disclosure"
                        aria-expanded={packsOpen}
                        aria-controls={packsId}
                        onClick={() => setPacksOpen((open) => !open)}
                      >
                        {cw.addCredits}
                        <Glyph
                          name="chevdown"
                          size={16}
                          weight={2.4}
                          className={packsOpen ? 'bl-chevron is-open' : 'bl-chevron'}
                        />
                      </button>
                      <div id={packsId} className="bl-packs" hidden={!packsOpen}>
                        {notAdded && (
                          <div className="bl-inset" role="status">
                            <span className="bl-ring" aria-hidden="true">
                              –
                            </span>
                            <p>{W.notAdded}</p>
                          </div>
                        )}
                        <ul className="bl-pills">
                          {PACKS.map((pack, index) => (
                            <li key={pack.credits}>
                              <button
                                ref={(node) => {
                                  packButtons.current[index] = node;
                                }}
                                type="button"
                                className="bl-pill"
                                onClick={() => {
                                  pressed.current = index;
                                  setHosted({ kind: 'pack', pack });
                                }}
                              >
                                <span className="bl-pill-credits">
                                  {creditsWord(pack.credits, locale)}
                                </span>
                                <span>{money(pack.price[currency], currency, locale)}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                        <div className="mr-on-card">
                          <p className="bl-note mr-note">
                            {W.packsNote} {RATES_WORDS.en.packsCountry}
                          </p>
                          <button
                            ref={packsRates}
                            type="button"
                            className="desk-text"
                            onClick={openRates}
                          >
                            {RATES_WORDS.en.open}
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                  <CardLedger
                    lines={lines}
                    lang={lang}
                    locale={locale}
                    dropped={dropped}
                    state={state}
                  />
                </>
              )}
            </section>

            <section className="desk-block bl-card" aria-labelledby="bl-method">
              <Head title={<span id="bl-method">{cw.paymentMethod}</span>}>
                {can && (
                  <button
                    ref={update}
                    type="button"
                    className="desk-text"
                    aria-label={cw.updateName}
                    onClick={() => setHosted({ kind: 'update' })}
                  >
                    {cw.update}
                  </button>
                )}
              </Head>
              <MethodLine method={method} lang={lang} />
              <p className="desk-line">{cw.cardNote}</p>
            </section>
          </>
        )}

        {waits.length > 0 && (
          <div className="bl-demo-only">
            <p>Stand-in for time passing, in the demo only.</p>
            <button type="button" className="desk-text" onClick={twoMinutes}>
              Two minutes pass
            </button>
          </div>
        )}
      </div>

      {rates && (
        <MessageRates
          start={{
            world: TODAY,
            country: ORG_COUNTRY,
            load: 'loaded',
            typed: null,
            focus: 'picker',
          }}
          lang={lang}
          locale={locale}
          onClose={() => {
            setRates(false);
            focusLater(() => ratesButton.current ?? packsRates.current);
          }}
        />
      )}

      {hosted != null && (
        <Dialog
          title={hosted.kind === 'update' ? W.pageTitle : W.checkoutTitle}
          verb={null}
          dismiss={W.close}
          onDismiss={closeHosted}
          onConfirm={closeHosted}
        >
          <HostedStandIn
            hosted={hosted}
            currency={currency}
            locale={locale}
            onPay={() => hosted.kind === 'pack' && pay(hosted.pack)}
            onFail={notPaid}
            onSave={cardSaved}
          />
        </Dialog>
      )}
    </div>
  );
}

function MethodLine({ method, lang }: { method: Method; lang: Lang }) {
  const line = methodLine(method, lang);
  const shape = methodShape(method);
  if (line == null || shape == null) return null;

  return (
    <p className="bl-method">
      <span className={`bl-method-shape is-${shape.kind}`} aria-hidden="true">
        {shape.kind === 'brand' ? (
          shape.mark
        ) : (
          <Glyph name={shape.kind === 'wallet' ? 'wallet' : 'cards'} size={18} weight={2} />
        )}
      </span>
      {line}
    </p>
  );
}
