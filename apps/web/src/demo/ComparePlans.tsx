import { BillingRenewalNotice } from '../components/BillingRenewalNotice.tsx';
import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from 'react';

import { BillingCountryConfirmation } from '../components/BillingCountryConfirmation.tsx';
import { ComparePriceLookup } from '../components/ComparePriceLookup.tsx';
import { Glyph } from '../components/Glyph.tsx';
import { Ask, Dialog } from '../components/SettingsParts.tsx';
import { type Currency, money } from './billing.ts';
import { NOW_WORDS, type NowRoute } from './cancelNow.ts';
import { CancelNow } from './CancelNow.tsx';
import {
  type Buyer,
  compareWords,
  type MoveClock,
  type MoveTerms,
  RECHECK_DRIFT,
  type TermChange,
  cutoffText,
  movesOn,
  moveTerms,
  termText,
  termsChanged,
  type Catalogue,
  SHOWN_FEATURES,
  LIMIT_ORDER,
  type Meter,
  NEXT_MONTH,
  type PaidKey,
  type Period,
  PLAN_ORDER,
  type PlanKey,
  type PlanTerms,
  answerTalk,
  changesFor,
  houseDate,
  includes,
  moveDue,
  limitCell,
  periodLines,
  priceText,
  sentWhen,
  TODAY,
  stepOf,
  taxLine,
  upgradeDue,
  yearlyDue,
} from './comparePlans.ts';
import { ORG } from './dataControl.ts';
import { count } from './credits.ts';
import { CountryPicker } from './CountryPicker.tsx';
import { rowOf } from './countryRows.ts';
import type { LegalLang } from './legal.ts';
import { HeldPlanLine, OutstandingNotice, PurchaseOutcome } from './OutstandingPurchase.tsx';
import { type PurchaseControl, useLanding } from './usePurchase.ts';
import { buyerIn, countryName, providerRate } from './pricing.ts';
import { tieredCatalogue } from './priceTier.ts';
import './comparePlans.css';

const PREVIEW_MS = 900;
const LOOKUP_MS = 900;
const SEND_MS = 700;

export type TalkSay = 'thanks' | { already: number; at: number } | null;

/** A country chosen on the picker whose prices are still being looked up, or whose lookup failed (sc-181855). */
export interface Lookup {
  country: string;
  failed: boolean;
  /** The demo's state holds the lookup in flight, so it can be looked at; a choice on the picker answers after LOOKUP_MS. */
  held?: boolean;
}

export interface Talk {
  lastAt: number | null;
  say: TalkSay;
}

interface Shared {
  catalogue: Catalogue;
  current: PlanKey;
  meter: Meter;
  currency: Currency;
  lang: LegalLang;
  locale: string;
}

/** Compare plans (sc-3935), opened by Change plan: the plans side by side, then what changes for the organisation under each. */
export function ComparePlans({
  catalogue,
  current,
  meter,
  currency,
  buyer,
  lang,
  locale,
  talk,
  billingCountry,
  shown,
  onShow,
  lookup: startLookup = null,
  period: startPeriod = 'month',
  billed = startPeriod,
  moves = true,
  renewing = false,
  called = ORG,
  outstanding = null,
  onTalk,
  onUpgrade,
  onBuy,
  onMoveUp,
  onDowngrade,
  onClose,
}: Shared & {
  buyer: Buyer;
  talk: Talk;
  /** The billing account's country, which prices checkout (sc-181855): the Country picker starts on it. */
  billingCountry: string;
  /** The country the picker shows: the billing account's when Compare plans opens, unless the buyer browsed another. */
  shown: string;
  onShow: (country: string) => void;
  /** A country change whose prices are still loading, or did not load, when Compare plans opens. */
  lookup?: Lookup | null;
  period?: Period;
  /** The interval a paid organisation is billed in: a move between Solo and Agency is offered only in it (sc-181853). */
  billed?: Period;
  /** Whether a move between Solo and Agency is offered (sc-181853); without it the other plan's box reads as sc-181851 drew it. */
  moves?: boolean;
  /** From 30 minutes before the renewal: Compare plans stays readable and offers no move between paid plans (sc-181853). */
  renewing?: boolean;
  /** The organisation's name as the page under this has it. */
  called?: string | undefined;
  outstanding?: PurchaseControl;
  onTalk: (talk: Talk) => void;
  onUpgrade: () => void;
  /** Solo or Agency at the interval chosen, with the country whose prices were shown: Paddle's hosted checkout opens at the billing country's price (sc-181851, sc-181855). */
  onBuy: (plan: PaidKey, period: Period, shown: string) => void;
  onMoveUp: (plan: PaidKey) => void;
  onDowngrade: (plan: PlanKey) => void;
  onClose: () => void;
}) {
  const w = compareWords(lang);
  const captionId = useId();
  const noticeId = useId();
  const held = outstanding?.seen.held ?? null;
  const body = useRef<HTMLDivElement>(null);
  const inDialog = useCallback(
    (node: HTMLDivElement | null) => {
      body.current = node;
      node?.closest('.desk-dialog')?.setAttribute('lang', lang);
    },
    [lang],
  );
  const heldTitle = useRef<HTMLParagraphElement>(null);
  const payHeld = useRef<HTMLButtonElement>(null);
  useLanding(outstanding, 'compare', {
    title: heldTitle,
    pay: payHeld,
    heading: () => dialogTitle(body.current),
  });
  const onCompare = outstanding?.onCompare;
  useEffect(() => {
    onCompare?.(true);

    return () => onCompare?.(false);
  }, [onCompare]);
  const [period, setPeriod] = useState<Period>(startPeriod);
  const [lookup, setLookup] = useState<Lookup | null>(startLookup);
  const own = shown === billingCountry;
  const row = rowOf(shown);
  const shownBuyer = own ? buyer : buyerIn(row, providerRate(shown));
  const shownCurrency = own ? currency : row.currency;
  const priced = row.sold && lookup == null;
  const tax = priced ? taxLine(shownBuyer, lang) : null;
  const asked = lookup == null ? null : countryName(lookup.country, lang);

  useEffect(() => {
    if (lookup == null || lookup.failed || lookup.held === true) return;
    const timer = setTimeout(() => {
      setLookup(null);
      onShow(lookup.country);
    }, LOOKUP_MS);

    return () => clearTimeout(timer);
  }, [lookup, onShow]);

  const choose = (country: string) => {
    if (country === billingCountry) {
      setLookup(null);
      onShow(country);
      return;
    }
    setLookup({ country, failed: false });
  };
  const plans = PLAN_ORDER.map((key) => tieredCatalogue(catalogue, shown)[key]);
  const selfServe = plans.some((plan) => plan.key !== 'free' && plan.sales === 'self_serve');

  return (
    <Dialog title={w.title} verb={null} dismiss={w.close} onDismiss={onClose} onConfirm={onClose}>
      <div ref={inDialog} className="cp">
        {outstanding != null && <PurchaseOutcome control={outstanding} view="compare" />}
        {outstanding != null && held != null && (
          <OutstandingNotice
            id={noticeId}
            control={outstanding}
            held={held}
            view="compare"
            manages
            title={heldTitle}
            pay={payHeld}
          />
        )}
        {selfServe && <p className="cp-test">{w.testCatalogue}</p>}
        <div className="cp-for">
          <CountryPicker
            lang={lang}
            label={w.country}
            country={lookup?.country ?? shown}
            className="cp-country"
            onChoose={choose}
          />
          <PeriodChoice period={period} lang={lang} onChoose={setPeriod} />
          <p className="cp-billing-line">{w.billingLine}</p>
          {lookup != null && asked != null && (
            <ComparePriceLookup
              message={lookup.failed ? w.pricesFailed(asked) : w.pricesLoading(asked)}
              retry={
                lookup.failed
                  ? {
                      label: w.tryAgain,
                      run: () => setLookup({ country: lookup.country, failed: false }),
                    }
                  : undefined
              }
            />
          )}
          {lookup == null && !row.sold && (
            <p className="cp-not-sold">
              <Glyph name="info" size={18} weight={2.2} />
              <span>{w.notSold(countryName(shown, lang))}</span>
            </p>
          )}
        </div>
        <div className="cp-table-wrap">
          <table className="cp-table" aria-describedby={tax == null ? undefined : captionId}>
            <caption className="cp-hidden">{w.caption}</caption>
            <thead>
              <tr>
                <td className="cp-corner" />
                {plans.map((plan) => (
                  <PlanHead
                    key={plan.key}
                    plan={plan}
                    current={current}
                    period={period}
                    currency={shownCurrency}
                    buyer={shownBuyer}
                    sold={priced}
                    lang={lang}
                    locale={locale}
                  />
                ))}
              </tr>
            </thead>
            <tbody>
              {LIMIT_ORDER.map((key) => (
                <tr key={key}>
                  <th scope="row">{w.limits[key]}</th>
                  {plans.map((plan) => (
                    <td key={plan.key} className="cp-amount" data-plan={w.names[plan.key]}>
                      {limitCell(plan, key, locale, lang)}
                    </td>
                  ))}
                </tr>
              ))}
              {SHOWN_FEATURES.map((feature) => (
                <tr key={feature}>
                  <th scope="row">{w.features[feature]}</th>
                  {plans.map((plan) => (
                    <td key={plan.key} data-plan={w.names[plan.key]}>
                      {includes(plan, feature) ? (
                        <span className="cp-mark is-in">
                          <Glyph name="tick" size={16} weight={2.6} className="cp-tick" />
                          {w.included}
                        </span>
                      ) : (
                        <span className="cp-mark is-out">
                          <span className="cp-empty" aria-hidden="true" />
                          {w.notIncluded}
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {tax != null && (
          <p id={captionId} className="cp-tax">
            {tax}
          </p>
        )}

        <h3 className="cp-changes-title">{w.changes.replace(ORG, called)}</h3>
        <div className="cp-boxes">
          {plans.map((plan) => (
            <PlanBox
              key={plan.key}
              plan={plan}
              catalogue={catalogue}
              current={current}
              meter={meter}
              period={period}
              billed={billed}
              moves={moves}
              renewing={renewing}
              called={called}
              heldLine={
                outstanding != null &&
                held != null &&
                (plan.key === 'solo' || plan.key === 'agency') ? (
                  <HeldPlanLine
                    plan={plan.key}
                    held={held}
                    copy={outstanding.copy}
                    notice={noticeId}
                    onShow={() => outstanding.land('compare', 'title')}
                  />
                ) : null
              }
              currency={shownCurrency}
              buyer={shownBuyer}
              sold={priced}
              offered={lookup == null}
              lang={lang}
              locale={locale}
              talk={talk}
              onTalk={onTalk}
              onUpgrade={onUpgrade}
              onBuy={(paid, on) => onBuy(paid, on, shown)}
              onMoveUp={onMoveUp}
              onDowngrade={onDowngrade}
            />
          ))}
        </div>
      </div>
    </Dialog>
  );
}

function dialogTitle(inside: HTMLElement | null): HTMLElement | null {
  const title = inside?.closest('.desk-dialog')?.querySelector<HTMLElement>('.desk-nav-title');
  if (title == null) return null;
  title.tabIndex = -1;
  title.classList.add('op-lands');

  return title;
}

/** Monthly or yearly, for every price in the table and for what Buy charges. */
function PeriodChoice({
  period,
  lang,
  onChoose,
}: {
  period: Period;
  lang: LegalLang;
  onChoose: (period: Period) => void;
}) {
  const w = compareWords(lang);
  const name = useId();
  const choices: readonly [Period, string][] = [
    ['month', w.monthlyChoice],
    ['year', w.yearlyChoice],
  ];

  return (
    <fieldset className="cp-period">
      <legend className="cp-period-legend">{w.interval}</legend>
      <div className="cp-period-choices">
        {choices.map(([value, label]) => (
          <label key={value} className={value === period ? 'cp-period-one is-on' : 'cp-period-one'}>
            <input
              type="radio"
              name={name}
              value={value}
              checked={value === period}
              onChange={() => onChoose(value)}
            />
            {value === period && <Glyph name="tick" size={16} weight={2.6} />}
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function PlanHead({
  plan,
  current,
  period,
  currency,
  buyer,
  sold,
  lang,
  locale,
}: {
  plan: PlanTerms;
  current: PlanKey;
  period: Period;
  currency: Currency;
  buyer: Buyer;
  sold: boolean;
  lang: LegalLang;
  locale: string;
}) {
  const w = compareWords(lang);
  const price = periodLines(plan, period, currency, locale, lang, buyer);

  return (
    <th scope="col" className={plan.key === current ? 'cp-head is-current' : 'cp-head'}>
      <span className="cp-head-name">{w.names[plan.key]}</span>
      {plan.key === current && <span className="cp-now">{w.yourPlan}</span>}
      {sold && <span className="cp-head-price">{price.main}</span>}
      {sold && price.under != null && <span className="cp-head-under">{price.under}</span>}
    </th>
  );
}

function PlanBox({
  plan,
  catalogue,
  current,
  meter,
  period,
  billed,
  moves,
  renewing,
  called,
  heldLine,
  currency,
  buyer,
  sold,
  offered,
  lang,
  locale,
  talk,
  onTalk,
  onUpgrade,
  onBuy,
  onMoveUp,
  onDowngrade,
}: Shared & {
  plan: PlanTerms;
  period: Period;
  billed: Period;
  moves: boolean;
  renewing: boolean;
  called: string;
  /** Said where Buy stood, while a purchase is held (sc-223490). */
  heldLine: ReactNode;
  buyer: Buyer;
  sold: boolean;
  /** Whether Buy is offered: not while the prices for a country just chosen are loading or did not load (sc-181855). */
  offered: boolean;
  talk: Talk;
  onTalk: (talk: Talk) => void;
  onUpgrade: () => void;
  onBuy: (plan: PaidKey, period: Period) => void;
  onMoveUp: (plan: PaidKey) => void;
  onDowngrade: (plan: PlanKey) => void;
}) {
  const w = compareWords(lang);
  const step = stepOf(plan, current, period, billed, moves, renewing);
  const paid: PaidKey | null = plan.key === 'free' ? null : plan.key;
  const lines = changesFor(plan, catalogue[current], meter, locale, lang).map((line) =>
    line.replace(ORG, called),
  );

  return (
    <section
      className={step === 'current' ? 'cp-box is-current' : 'cp-box'}
      aria-label={`${w.names[plan.key]}: ${w.changes.replace(ORG, called)}`}
    >
      <p className="cp-box-name">
        {w.names[plan.key]}
        {step === 'current' && <span className="cp-now">{w.yourPlan}</span>}
      </p>
      <ul className="cp-lines">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {step === 'talk' && (
        <TalkStep called={called} lang={lang} locale={locale} talk={talk} onTalk={onTalk} />
      )}
      {step === 'upgrade' && (
        <button type="button" className="button button-primary cp-go" onClick={onUpgrade}>
          {w.upgrade}
        </button>
      )}
      {step === 'buy' && heldLine}
      {step === 'buy' && heldLine == null && paid != null && offered && (
        <>
          {sold && (
            <p className="cp-talk-line">
              {w.buyLine(periodLines(plan, period, currency, locale, lang, buyer).main)}
            </p>
          )}
          <button
            type="button"
            className="button button-primary cp-go"
            onClick={() => onBuy(paid, period)}
          >
            {w.buy(w.names[plan.key])}
          </button>
        </>
      )}
      {step === 'move_up' && paid != null && (
        <>
          <p className="cp-talk-line">{w.moveUpLine}</p>
          <button
            type="button"
            className="button button-primary cp-go"
            onClick={() => onMoveUp(paid)}
          >
            {w.moveUp(w.names[plan.key])}
          </button>
        </>
      )}
      {step === 'other_interval' && (
        <p className="cp-talk-line">{billed === 'month' ? w.otherMonthly : w.otherYearly}</p>
      )}
      {step === 'elsewhere' && <p className="cp-talk-line">{w.elsewhere}</p>}
      {(step === 'renewing' || step === 'cancel_renewing') && (
        <BillingRenewalNotice
          target={plan.key}
          line={step === 'renewing' ? w.renewingLine : w.cancelRenewing}
        />
      )}
      {step === 'downgrade' && (
        <button type="button" className="button cp-go" onClick={() => onDowngrade(plan.key)}>
          {w.downgrade}
        </button>
      )}
    </section>
  );
}

function TalkStep({
  lang,
  locale,
  talk,
  called,
  onTalk,
}: {
  lang: LegalLang;
  locale: string;
  talk: Talk;
  called: string;
  onTalk: (talk: Talk) => void;
}) {
  const w = compareWords(lang);
  const [sending, setSending] = useState(false);
  const said = useRef<HTMLParagraphElement>(null);
  const { say } = talk;

  useEffect(() => {
    if (!sending) return;
    const timer = setTimeout(() => {
      const at = Date.now();
      const answer = answerTalk(talk.lastAt, at);
      setSending(false);
      onTalk(
        'sent' in answer
          ? { lastAt: answer.sent, say: 'thanks' }
          : { lastAt: talk.lastAt, say: { already: answer.already, at } },
      );
    }, SEND_MS);

    return () => clearTimeout(timer);
  }, [sending, talk.lastAt, onTalk]);

  useEffect(() => {
    if (say != null) said.current?.focus();
  }, [say]);

  if (say === 'thanks') {
    return (
      <div className="cp-said-region" role="status">
        <p ref={said} className="cp-said" tabIndex={-1}>
          <Glyph name="tick" size={18} weight={2.4} className="cp-said-icon" />
          {w.thanks}
        </p>
      </div>
    );
  }

  if (say != null) {
    return (
      <div className="cp-said-region" role="status">
        <p ref={said} className="cp-said" tabIndex={-1}>
          <Glyph name="clock" size={18} weight={2.2} className="cp-said-icon" />
          {w.already(sentWhen(say.already, say.at, locale, lang))}
        </p>
      </div>
    );
  }

  return (
    <>
      <p className="cp-talk-line">{w.talkLine.replace(ORG, called)}</p>
      <button
        type="button"
        className={sending ? 'button button-primary cp-go is-busy' : 'button button-primary cp-go'}
        aria-busy={sending || undefined}
        aria-disabled={sending || undefined}
        onClick={() => {
          if (!sending) setSending(true);
        }}
      >
        {sending && <span className="pending-spinner" aria-hidden="true" />}
        {sending ? w.talkSending : w.talk}
      </button>
    </>
  );
}

export type PlanAskKind = 'upgrade' | 'move_up' | 'downgrade' | 'cancel' | 'yearly';

/** Where a move's confirmation stands (sc-181853): asking; the fresh preview's terms differ from those shown; today's charge could not be confirmed; or refused by the renewal cutoff. */
export type AskPhase = 'ask' | 'changed' | 'unconfirmed' | 'late';

/** The one question each plan change asks: Upgrade with the provider's amount for today, Move to Agency with its prorated amount (sc-181853), Switch to yearly, and Downgrade or Cancel plan at the period's end. */
export function PlanAsk({
  kind,
  catalogue,
  current,
  meter,
  currency,
  buyer,
  lang,
  locale,
  ends,
  yearEnds,
  clock,
  today = TODAY,
  period = 'month',
  to = 'free',
  previewed,
  declined,
  phase: startPhase = 'ask',
  renewing = false,
  route = null,
  copy = lang,
  onKeep,
  onGo,
  onUpdate,
}: Shared & {
  kind: PlanAskKind;
  buyer: Buyer;
  /** The interval the organisation is billed in, which a move between Solo and Agency keeps. */
  period?: Period;
  /** The plan a move up or a downgrade goes to; a cancellation always goes to Free. */
  to?: PlanKey;
  /** The day the period ends: when a downgrade takes effect, and what a switch to yearly credits back. */
  ends: string;
  /** The day a year paid for now would end. */
  yearEnds: string;
  /** The viewer's zone and the period end's time, which date a move between Solo and Agency (sc-191451). */
  clock: MoveClock;
  /** The sample's today, from which a move up counts the days left. */
  today?: string;
  previewed: boolean;
  /** The provider refused the charge on the saved payment method: the yearly one (pm, 28 Nov) or a move up's (sc-181853). */
  declined: boolean;
  /** Where a move up or down opens: the sample's fresh preview at confirmation, or the cutoff reached. */
  phase?: AskPhase;
  /** The renewal cutoff has started, so a confirmation sent now, from a dialog opened earlier, is refused. */
  renewing?: boolean;
  /** The way to cancel now, while the cooling-off window may be open (sc-201662): only a move to Free shows it. */
  route?: NowRoute | null;
  /** The language of its words. */
  copy?: LegalLang;
  onKeep: () => void;
  onGo: () => void;
  onUpdate: () => void;
}) {
  const w = compareWords(lang);
  const [ready, setReady] = useState(previewed || kind === 'downgrade' || kind === 'cancel');
  const [phase, setPhase] = useState<AskPhase>(startPhase);
  const listId = useId();
  const nowId = useId();
  const confirm = () => (renewing ? setPhase('late') : onGo());

  useEffect(() => {
    if (ready) return;
    const timer = setTimeout(() => setReady(true), PREVIEW_MS);

    return () => clearTimeout(timer);
  }, [ready]);

  const now = w.names[current];
  const target = kind === 'cancel' ? 'free' : to;
  const enterprise = catalogue.enterprise;
  const onPlan = catalogue[current];
  const end = movesOn(current, target, ends, locale, clock);
  const showsNow = target === 'free' && route != null;
  const cancelNow = showsNow ? <CancelNow route={route} copy={copy} wordsId={nowId} /> : null;

  if (kind === 'upgrade') {
    return (
      <Ask
        title={w.askUpgrade(w.names.enterprise)}
        line={ready ? undefined : w.previewing}
        keep={w.notNow}
        go={w.toPayment}
        red={false}
        off={!ready}
        describedBy={listId}
        onKeep={onKeep}
        onGo={() => {
          if (ready) onGo();
        }}
      >
        <div id={listId} className="cp-ask">
          {ready && (
            <>
              <p className="cp-due">
                <span>{w.dueToday}</span>
                <span className="cp-due-amount">
                  {priceText(upgradeDue(enterprise, currency), currency, buyer, locale, lang)}
                </span>
              </p>
              <p>{w.newPeriod(houseDate(NEXT_MONTH, locale))}</p>
              <p>{w.appliesOnPayment}</p>
            </>
          )}
          <ChangeList
            lines={changesFor(enterprise, catalogue[current], meter, locale, lang)}
            lang={lang}
          />
        </div>
      </Ask>
    );
  }

  if ((kind === 'cancel' || (kind === 'downgrade' && target === 'free')) && phase === 'late') {
    return (
      <Ask
        key="late"
        title={kind === 'cancel' ? w.askCancel(now) : w.askDowngrade(w.names[target])}
        line={NOW_WORDS[copy].late}
        told
        titleFirst={showsNow}
        keep={w.close}
        describedBy={showsNow ? nowId : undefined}
        onKeep={onKeep}
      >
        {cancelNow}
      </Ask>
    );
  }

  if ((kind === 'move_up' || kind === 'downgrade') && phase === 'late') {
    return (
      <Ask
        title={kind === 'move_up' ? w.askMove(w.names[target]) : w.askDowngrade(w.names[target])}
        line={kind === 'move_up' ? w.moveLate(now) : w.downgradeLate(now, end)}
        told
        keep={w.close}
        onKeep={onKeep}
      />
    );
  }

  if (kind === 'move_up' && phase === 'unconfirmed') {
    return (
      <Ask
        title={w.askMove(w.names[target])}
        line={w.unconfirmed(now)}
        told
        keep={w.close}
        go={w.tryAgain}
        red={false}
        onKeep={onKeep}
        onGo={() => {
          setReady(false);
          setPhase('ask');
        }}
      />
    );
  }

  if (kind === 'move_up' && declined) {
    return (
      <Ask
        title={w.askMove(w.names[target])}
        line={w.moveRefused(now)}
        told
        keep={w.keep(now)}
        go={w.updateMethod}
        red={false}
        wraps
        onKeep={onKeep}
        onGo={onUpdate}
      />
    );
  }

  if (kind === 'move_up') {
    const up = catalogue[target];
    const { due, days } = moveDue(onPlan, up, currency, period, ends, today);
    const next = priceText(up.prices[currency][period], currency, buyer, locale, lang);
    const terms = (amount: number) =>
      moveTerms(amount, buyer, currency, ends, up.prices[currency][period]);
    const seen = terms(due);
    const changed = phase === 'changed';
    const shown = changed ? terms(due - RECHECK_DRIFT) : seen;
    const said = (change: TermChange, at: MoveTerms) => termText(change, at, locale, clock);

    return (
      <Ask
        title={w.askMove(w.names[target])}
        line={changed ? w.termsChanged(now) : ready ? undefined : w.previewing}
        told={changed || undefined}
        keep={w.keep(now)}
        go={w.goMove(w.names[target])}
        red={false}
        off={!ready}
        wraps
        describedBy={listId}
        onKeep={onKeep}
        onGo={() => {
          if (ready) confirm();
        }}
      >
        <div id={listId} className="cp-ask">
          {changed && (
            <>
              <p className="cp-ask-title">{w.whatChanged}</p>
              <ul className="cp-lines">
                {termsChanged(seen, shown).map((change) => (
                  <li key={change}>
                    {w.changedLine[change](said(change, seen), said(change, shown))}
                  </li>
                ))}
              </ul>
            </>
          )}
          {ready && (
            <>
              <p className="cp-due">
                <span>{w.dueToday}</span>
                <span className="cp-due-amount">{money(shown.total, currency, locale)}</span>
              </p>
              <p>{taxText(shown, buyer, locale, lang)}</p>
              <p>{w.moveDays(days, count(days, locale), w.names[target])}</p>
              <p>
                {w.moveNext(
                  said('next_date', shown),
                  period === 'month' ? w.perMonth(next) : w.perYear(next),
                )}
              </p>
            </>
          )}
          <ChangeList lines={changesFor(up, onPlan, meter, locale, lang)} lang={lang} />
        </div>
      </Ask>
    );
  }

  if (kind === 'yearly' && declined) {
    return (
      <Ask
        title={w.askYearly}
        line={w.yearlyRefused(now)}
        told
        keep={w.keepMonthly}
        go={w.updateMethod}
        red={false}
        wraps
        onKeep={onKeep}
        onGo={onUpdate}
      />
    );
  }

  if (kind === 'yearly') {
    return (
      <Ask
        title={w.askYearly}
        line={
          ready
            ? w.yearlyLine(
                priceText(onPlan.prices[currency].year, currency, buyer, locale, lang),
                priceText(yearlyDue(onPlan, currency, ends, today), currency, buyer, locale, lang),
                houseDate(yearEnds, locale),
              )
            : w.previewing
        }
        keep={w.keepMonthly}
        go={w.switchYearly}
        red={false}
        off={!ready}
        onKeep={onKeep}
        onGo={() => {
          if (ready) onGo();
        }}
      />
    );
  }

  return (
    <Ask
      title={kind === 'cancel' ? w.askCancel(now) : w.askDowngrade(w.names[target])}
      line={w.askLine(now, w.names[target], end)}
      keep={w.keep(now)}
      go={kind === 'cancel' ? w.goCancel : w.goDowngrade}
      red={false}
      titleFirst={showsNow}
      describedBy={showsNow ? `${nowId} ${listId}` : listId}
      onKeep={onKeep}
      onGo={kind === 'downgrade' || kind === 'cancel' ? confirm : onGo}
    >
      {cancelNow}
      <div id={listId} className="cp-ask">
        {kind === 'downgrade' && target !== 'free' && (
          <p>{w.keepUntilAsk(now, cutoffText(ends, locale, clock))}</p>
        )}
        <ChangeList
          lines={changesFor(catalogue[target], catalogue[current], meter, locale, lang)}
          lang={lang}
        />
      </div>
    </Ask>
  );
}

function taxText(terms: MoveTerms, buyer: Buyer, locale: string, lang: LegalLang): string {
  const w = compareWords(lang);
  const tax = money(terms.tax, terms.currency, locale);
  const name = w.taxNames[buyer.tax];

  return terms.added
    ? w.taxAdded(
        money(Math.round((terms.total - terms.tax) * 100) / 100, terms.currency, locale),
        tax,
        name,
      )
    : w.taxIn(tax, name);
}

function ChangeList({ lines, lang }: { lines: readonly string[]; lang: LegalLang }) {
  return (
    <>
      <p className="cp-ask-title">{compareWords(lang).changes}</p>
      <ul className="cp-lines">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </>
  );
}

/** The step before Paddle's checkout when the billing country's price differs from the one shown (sc-181855): it names the country and the price paid, and nothing is charged until Continue to payment. */
export function PriceForAsk({
  catalogue,
  plan,
  period,
  billingCountry,
  shown,
  currency,
  buyer,
  lang,
  locale,
  onBack,
  onGo,
}: {
  catalogue: Catalogue;
  plan: PaidKey;
  period: Period;
  billingCountry: string;
  shown: string;
  currency: Currency;
  buyer: Buyer;
  lang: LegalLang;
  locale: string;
  onBack: () => void;
  onGo: () => void;
}) {
  const w = compareWords(lang);
  const billing = countryName(billingCountry, lang);
  const terms = tieredCatalogue(catalogue, billingCountry)[plan];
  const price = priceText(terms.prices[currency][period], currency, buyer, locale, lang);

  return (
    <BillingCountryConfirmation
      title={w.priceFor}
      line={w.priceForLine(billing, countryName(shown, lang))}
      youPay={w.youPay(w.names[plan])}
      amount={period === 'month' ? w.perMonth(price) : w.perYear(price)}
      billingLine={w.billingLine}
      keep={w.backToPlans}
      go={w.toPayment}
      onBack={onBack}
      onGo={onGo}
    />
  );
}
