import { pluralLocale } from '@soirely/domain';

import { BillingRenewalNotice } from '../components/BillingRenewalNotice.tsx';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';

import { Glyph } from '../components/Glyph.tsx';
import { Card, CardStep, Dialog, OnCard, Says, type Tell } from '../components/SettingsParts.tsx';
import { BILLING_WORDS as W, WAIT_MS, longDate, money, slowIn, waitLook } from './billing.ts';
import { HostedStandIn, WaitInset } from './BillingStandIns.tsx';
import { NOW_WORDS, nowRoute, readAt, sampleLine } from './cancelNow.ts';
import { CancelNow } from './CancelNow.tsx';
import { catalogueCardWords } from './catalogueCompareWords.ts';
import { ComparePlans, PlanAsk, type PlanAskKind, PriceForAsk } from './ComparePlans.tsx';
import {
  compareWords,
  NEXT_MONTH,
  NEXT_YEAR,
  type PaidKey,
  type Period,
  type PlanKey,
  catalogueOf,
  cutoffText,
  moveDate,
  movesOn,
  periodEndAfter,
  renewalAfter,
  renewalInstant,
  renewsOn,
  type Meter,
} from './comparePlans.ts';
import { CREDITS_WORDS, type Lang } from './credits.ts';
import { OutstandingNotice, ProviderStandIn, PurchaseOutcome } from './OutstandingPurchase.tsx';
import type { LegalLang } from './legal.ts';
import { type PurchaseControl, useLanding } from './usePurchase.ts';
import { A_WORDS } from './planBillingA.ts';
import { type Buying, type PlanChangeStart, startFor } from './planChange.ts';
import { priceDiffers, tierOf, tieredCatalogue } from './priceTier.ts';

/** A sample page in the renewal cutoff is read 15 minutes before the renewal. */
const READ_BEFORE_MS = 15 * 60_000;

function cutoffRead(renews: string, clock: PlanChangeStart['clock']): string {
  return new Date(Date.parse(renewalInstant(renews, clock)) - READ_BEFORE_MS).toISOString();
}

function cardWords(lang: LegalLang, pageLocale: string) {
  if (lang === 'en' || lang === 'fr')
    return { w: A_WORDS[lang], cw: CREDITS_WORDS[lang], locale: pageLocale };
  const w = { ...A_WORDS.en, ...catalogueCardWords(lang) };

  return { w, cw: w, locale: pluralLocale(lang) };
}

function firstRenewal(period: Period): string {
  return period === 'year' ? NEXT_YEAR : NEXT_MONTH;
}

/** Your plan on sc-3934's card, with what sc-3935 adds: Change plan, Switch to yearly, Cancel plan, the waits and the scheduled move, and the dialogs they open. */
export function PlanChange({
  start: from,
  lang: pageLang,
  locale: pageLocale,
  manages,
  tell,
  comparing,
  bought = null,
  onPaid,
  onMoved,
  meter,
  called,
  outstanding = null,
  readOnlyTag,
}: {
  start: PlanChangeStart;
  lang: Lang;
  locale: string;
  manages: boolean;
  tell: Tell;
  /** sc-222725: each arrival by `?plans=compare` by its own key, or null on a page opened without it; undefined leaves it to the state. */
  comparing?: string | null;
  /** The plan already paid for when the page opens, in place of the state's own. */
  bought?: Buying | null;
  onPaid?: (plan: Buying) => void;
  /** The plan now in force, for the cards beside this one. */
  onMoved?: (plan: PlanKey) => void;
  /** What the page under the comparison counts, where the state's own count is another organisation's. */
  meter?: Meter;
  called?: string;
  /** sc-223490: a Solo or Agency purchase whose first payment is not confirmed. */
  outstanding?: PurchaseControl;
  readOnlyTag?: ReactNode;
}) {
  const { currency, buyer, country, clock, copy } = from;
  const lang = outstanding == null ? pageLang : copy;
  const { w, cw, locale } = useMemo(() => cardWords(lang, pageLocale), [lang, pageLocale]);
  const pw = useMemo(() => compareWords(lang), [lang]);
  const [start] = useState(() => {
    const opens = startFor(from.state, manages, Date.now(), from.window);

    return bought == null ? opens : { ...opens, ...bought, renews: firstRenewal(bought.period) };
  });
  const [plan, setPlan] = useState(start.plan);
  const [planPaidAt, setPlanPaidAt] = useState(() =>
    start.paidAgo == null ? null : Date.now() - start.paidAgo,
  );
  const [yearPaidAt, setYearPaidAt] = useState<number | null>(null);
  const [declined, setDeclined] = useState(start.declined);
  const [period, setPeriod] = useState(start.period);
  const [renews, setRenews] = useState(start.renews);
  const [today, setToday] = useState(start.today);
  const [scheduled, setScheduled] = useState(start.scheduled);
  const [renewing, setRenewing] = useState(start.renewing);
  const [keepRefused, setKeepRefused] = useState(false);
  const [downgraded, setDowngraded] = useState(start.downgraded);
  const [compare, setCompare] = useState(
    comparing === undefined ? start.compare : manages && comparing != null,
  );
  const [arrival, setArrival] = useState(comparing);
  const [ask, setAsk] = useState(start.ask);
  const [to, setTo] = useState<PlanKey>(start.to);
  const [talk, setTalk] = useState(start.talk);
  const [buying, setBuying] = useState(start.buying);
  const [hosted, setHosted] = useState<'plan' | 'update' | null>(start.checkout ? 'plan' : null);
  const [said, setSaid] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [listed] = useState(() => catalogueOf(start.selfServe, start.fromLine));
  const catalogue = tieredCatalogue(listed, country);
  const [confirm, setConfirm] = useState<Buying | null>(start.confirm);
  const [lookup, setLookup] = useState(() =>
    start.lookup == null || from.shown == null
      ? start.lookup
      : { ...start.lookup, country: from.shown },
  );
  const [shown, setShown] = useState(
    start.lookup == null ? (from.shown ?? start.browsed ?? country) : country,
  );
  const [purchase, setPurchase] = useState(start.purchase);
  const [readsAt, setReadsAt] = useState(() =>
    start.renewing ? cutoffRead(start.renews, clock) : readAt(from.window),
  );
  const route = purchase == null ? null : nowRoute(purchase, readsAt);
  const yearEnds = purchase == null ? NEXT_YEAR : periodEndAfter(readsAt, 'year', readsAt);
  const planName = useRef<HTMLSpanElement>(null);
  const changePlan = useRef<HTMLButtonElement>(null);
  const keepPlan = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const onPlan = plan === 'free' || plan === 'confirming' ? null : plan;
  const current = onPlan ?? 'free';
  const onName =
    onPlan == null ? w.free : onPlan === 'enterprise' ? w.enterprise : pw.names[onPlan];
  if (arrival !== comparing) {
    setArrival(comparing);
    setCompare(manages && comparing != null);
  }
  const [read, setRead] = useState<NonNullable<PurchaseControl>['seen'] | null>(null);
  if (outstanding != null && outstanding.seen !== read) {
    setRead(outstanding.seen);
    const { held: holds, plan: on, period: billed } = outstanding.seen;
    /* The tab that has just paid opens on a read with neither, and stays on Confirming your payment… until the next. */
    if (read != null || holds != null || on !== 'free') {
      setPlan(on);
      setPlanPaidAt(null);
      setBuying(null);
    }
    if (on !== 'free') {
      setPeriod(billed);
      setRenews(firstRenewal(billed));
    }
  }
  const [reloads, setReloads] = useState(0);
  if (outstanding != null && outstanding.reloads !== reloads) {
    setReloads(outstanding.reloads);
    setCompare(false);
    setSaid('');
  }
  const held = outstanding?.seen.held ?? null;
  const yourPlan = useRef<HTMLHeadingElement>(null);
  const heldTitle = useRef<HTMLParagraphElement>(null);
  const payHeld = useRef<HTMLButtonElement>(null);
  useLanding(outstanding, 'page', {
    title: heldTitle,
    pay: payHeld,
    heading: () => yourPlan.current,
  });
  const planWaiting = plan === 'confirming' && planPaidAt != null;
  const pending = scheduled || yearPaidAt != null;
  const planLine = (on: Period = period, until = renews) =>
    (on === 'year' ? w.yearly : w.monthly)(
      money(catalogue[onPlan ?? 'enterprise'].prices[currency][on], currency, locale),
      renewsOn(until, locale, clock),
    );

  useEffect(() => {
    const times = [planWaiting ? planPaidAt : null, yearPaidAt]
      .filter((at) => at != null)
      .map((at) => slowIn(at, Date.now()))
      .filter((ms) => ms > 0);
    if (times.length === 0) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(...times) + 50);

    return () => clearTimeout(timer);
  }, [planWaiting, planPaidAt, yearPaidAt, now]);

  const focusLater = (target: () => HTMLElement | null | undefined) =>
    requestAnimationFrame(() => target()?.focus());

  const openAsk = (kind: PlanAskKind, target: PlanKey = 'free') => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setTo(target);
    setAsk(kind);
  };

  const closeCompare = () => {
    setCompare(false);
    setLookup(null);
    setShown(country);
    focusLater(() => changePlan.current);
  };

  const keepAsk = () => {
    setAsk(null);
    setDeclined(false);
    focusLater(() =>
      opener.current?.isConnected
        ? opener.current
        : compare
          ? document.querySelector<HTMLElement>(`[data-renewing="${to}"]`)
          : planName.current,
    );
  };

  const updateForYearly = () => {
    setAsk(null);
    setDeclined(false);
    setHosted('update');
  };

  const goAsk = () => {
    const kind = ask;
    setAsk(null);
    setCompare(false);
    setLookup(null);
    if (kind === 'upgrade') {
      setBuying(null);
      setHosted('plan');
    } else if (kind === 'move_up' && to !== 'free') {
      setPlan(to);
      onMoved?.(to);
      setDowngraded(false);
      setSaid(
        `${cw.yourPlan}: ${pw.names[to]}. ${(period === 'year' ? w.yearly : w.monthly)(money(tieredCatalogue(listed, country)[to].prices[currency][period], currency, locale), renewsOn(renews, locale, clock))}.`,
      );
      focusLater(() => planName.current);
    } else if (kind === 'yearly') {
      setYearPaidAt(Date.now());
      setSaid(W.confirming);
      focusLater(() => planName.current);
    } else {
      setScheduled(true);
      setSaid(pw.moving(pw.names[to], movesOn(current, to, renews, locale, clock)));
      focusLater(() => keepPlan.current);
    }
  };

  const buy = (target: PaidKey, on: Period, seen: string) => {
    if (outstanding?.refusesBuy() === true) return;
    if (tierOf(country) == null) {
      setConfirm(null);
      setCompare(false);
      setLookup(null);
      setShown(country);
      setSaid(w.notSold);
      focusLater(() => changePlan.current);
      return;
    }
    if (priceDiffers(listed, target, on, country, seen)) {
      setShown(seen);
      setConfirm({ plan: target, period: on });
      return;
    }
    setBuying({ plan: target, period: on });
    setCompare(false);
    setLookup(null);
    setShown(country);
    setHosted('plan');
  };

  const backToPlans = () => {
    setConfirm(null);
    setShown(country);
  };

  const confirmed = () => {
    if (confirm == null) return;
    setConfirm(null);
    buy(confirm.plan, confirm.period, country);
  };

  const closeHosted = () => {
    if (plan !== 'confirming') setBuying(null);
    setHosted(null);
    focusLater(() => changePlan.current);
  };

  const planPaid = () => {
    if (buying != null && buying.plan !== 'enterprise')
      outstanding?.started(buying.plan, buying.period);
    setHosted(null);
    setPlan('confirming');
    setPlanPaidAt(Date.now());
    setSaid(W.confirming);
    focusLater(() => planName.current);
  };

  const planLands = () => {
    const landed = buying?.plan ?? 'enterprise';
    const on = buying?.period ?? 'month';
    const until = firstRenewal(on);
    setPlan(landed);
    onMoved?.(landed);
    onPaid?.({ plan: landed, period: on });
    setPeriod(on);
    setRenews(until);
    setBuying(null);
    setPlanPaidAt(null);
    setDowngraded(false);
    setSaid(
      `${cw.yourPlan}: ${landed === 'enterprise' ? W.enterprise : pw.names[landed]}. ${(on === 'year' ? w.yearly : w.monthly)(money(catalogue[landed].prices[currency][on], currency, locale), renewsOn(until, locale, clock))}.`,
    );
    focusLater(() => changePlan.current);
  };

  const yearLands = () => {
    setYearPaidAt(null);
    setPeriod('year');
    setPurchase((was) => was && { ...was, period: 'year', switchedAt: readsAt });
    setRenews(yearEnds);
    setSaid(`${cw.yourPlan}: ${onName}. ${planLine('year', yearEnds)}.`);
    focusLater(() => changePlan.current);
  };

  const keepEnterprise = () => {
    setScheduled(false);
    setSaid(pw.kept(onName));
    focusLater(() => changePlan.current);
  };

  const keepTooLate = () => {
    setKeepRefused(true);
    focusLater(() => planName.current);
  };

  const cutoffStarts = () => {
    setReadsAt(cutoffRead(renews, clock));
    setRenewing(true);
  };

  const periodEnds = () => {
    setReadsAt(renewalInstant(renews, clock));
    setScheduled(false);
    setRenewing(false);
    setKeepRefused(false);
    setDowngraded(true);
    if (to === 'free') {
      setPlan('free');
      onMoved?.('free');
      setPeriod('month');
      setSaid(`${cw.yourPlan}: ${cw.free}. ${pw.downgraded}`);
    } else {
      setPlan(to);
      onMoved?.(to);
      setToday(renews);
      setRenews(renewalAfter(renews, period));
      setSaid(`${cw.yourPlan}: ${pw.names[to]}. ${pw.downgradedPaid(pw.names[to])}`);
    }
    focusLater(() => changePlan.current);
  };

  const twoMinutes = () => {
    setPlanPaidAt((at) => (at == null ? at : at - WAIT_MS));
    setYearPaidAt((at) => (at == null ? at : at - WAIT_MS));
    setNow(Date.now());
  };

  const steps = manages && plan !== 'confirming' && !pending;
  const hidesCancel = manages && onPlan != null && (scheduled || renewing);
  const selfServeSteps = steps && onPlan != null && catalogue[onPlan].sales === 'self_serve';

  return (
    <>
      <Card>
        <div
          className={
            (ask === 'yearly' || ask === 'move_up') && declined ? 'cp-plan is-refused' : 'cp-plan'
          }
          lang={outstanding == null ? undefined : lang}
        >
          {outstanding == null ? (
            <p className="pb-label is-on-card">{w.yourPlan}</p>
          ) : (
            <h2 ref={yourPlan} className="pb-label is-on-card op-lands" tabIndex={-1}>
              {w.yourPlan}
            </h2>
          )}
          <div className="pb-plan-name">
            <Says>
              <span ref={planName} tabIndex={-1}>
                {onName}
              </span>
            </Says>
            {readOnlyTag}
          </div>
          {onPlan != null && <OnCard>{planLine()}</OnCard>}
          {outstanding != null && held != null && (
            <OutstandingNotice
              control={outstanding}
              held={held}
              view="page"
              manages={manages}
              title={heldTitle}
              pay={payHeld}
            />
          )}
          {outstanding != null && <PurchaseOutcome control={outstanding} view="page" />}
          {downgraded && plan !== 'confirming' && (
            <OnCard>
              {current === 'free' ? pw.downgraded : pw.downgradedPaid(pw.names[current])}
            </OnCard>
          )}
          {onPlan != null && scheduled && (
            <div className="bl-inset cp-plan-inset">
              <Glyph name="clock" size={18} weight={2.2} />
              <div className="bl-inset-words">
                <p>{pw.moving(pw.names[to], movesOn(current, to, renews, locale, clock))}</p>
                {manages && to !== 'free' && !renewing && (
                  <p>{pw.keepUntil(onName, cutoffText(renews, locale, clock))}</p>
                )}
                {manages && to !== 'free' && renewing && !keepRefused && !start.late && (
                  <p>
                    {pw.renewingGoesAhead(
                      pw.names[to],
                      movesOn(current, to, renews, locale, clock),
                    )}
                  </p>
                )}
                {keepRefused && (
                  <p role="alert">
                    {pw.keepLate(onName, pw.names[to], movesOn(current, to, renews, locale, clock))}
                  </p>
                )}
              </div>
              {manages && !keepRefused && (!renewing || start.late) && (
                <button
                  ref={keepPlan}
                  type="button"
                  className="desk-text"
                  onClick={renewing ? keepTooLate : keepEnterprise}
                >
                  {pw.keep(onName)}
                </button>
              )}
            </div>
          )}
          {planWaiting && (
            <WaitInset
              look={waitLook(planPaidAt, now)}
              words={W.confirming}
              onLand={planLands}
              landLabel="Webhook: the plan is paid"
              className="cp-plan-inset"
            />
          )}
          {yearPaidAt != null && (
            <WaitInset
              look={waitLook(yearPaidAt, now)}
              words={W.confirming}
              onLand={yearLands}
              landLabel="Webhook: the year is paid"
              className="cp-plan-inset"
            />
          )}
          {steps && (
            <div className="pb-steps">
              <CardStep ref={changePlan} label={w.changePlan} onClick={() => setCompare(true)} />
              {selfServeSteps && period === 'month' && (
                <button type="button" className="desk-step" onClick={() => openAsk('yearly')}>
                  {w.switchYearly}
                </button>
              )}
              {selfServeSteps && !renewing && (
                <button
                  type="button"
                  className="desk-step"
                  onClick={() => openAsk('cancel', 'free')}
                >
                  {pw.cancelPlan}
                </button>
              )}
              {selfServeSteps && renewing && <BillingRenewalNotice line={NOW_WORDS[copy].cutoff} />}
            </div>
          )}
          {hidesCancel && route != null && (
            <div className="cn-plan">
              <CancelNow route={route} copy={copy} />
            </div>
          )}
        </div>
      </Card>
      <p className="bl-said" role="status" aria-live="polite">
        {said}
      </p>

      {outstanding != null && manages && <ProviderStandIn control={outstanding} />}
      {(start.selfServe || scheduled || planWaiting || purchase != null) && (
        <div className="bl-demo-only">
          {purchase != null && <p>{sampleLine(purchase, readsAt)}</p>}
          {start.selfServe && <p>{W.sandbox}</p>}
          {scheduled && to !== 'free' && !renewing && (
            <button type="button" className="desk-text" onClick={cutoffStarts}>
              {cutoffText(renews, locale, clock)}: the renewal cutoff starts
            </button>
          )}
          {scheduled && (
            <button type="button" className="desk-text" onClick={periodEnds}>
              {to === 'solo' ? moveDate(renews, locale, clock) : longDate(renews, locale)} comes
            </button>
          )}
          {(planWaiting || yearPaidAt != null) && (
            <button type="button" className="desk-text" onClick={twoMinutes}>
              Two minutes pass
            </button>
          )}
        </div>
      )}

      {compare && (
        <ComparePlans
          catalogue={listed}
          current={current}
          meter={meter ?? start.meter}
          currency={currency}
          buyer={buyer}
          lang={lang}
          locale={locale}
          talk={talk}
          billingCountry={country}
          shown={shown}
          onShow={setShown}
          lookup={lookup}
          period={onPlan == null ? (held?.interval ?? start.comparePeriod) : period}
          billed={period}
          moves={start.moves}
          called={called}
          outstanding={outstanding}
          renewing={renewing && !(start.late && ask != null)}
          onTalk={setTalk}
          onUpgrade={() => openAsk('upgrade')}
          onBuy={buy}
          onMoveUp={(target) => openAsk('move_up', target)}
          onDowngrade={(target) => openAsk('downgrade', target)}
          onClose={closeCompare}
        />
      )}

      {confirm != null && (
        <PriceForAsk
          catalogue={listed}
          plan={confirm.plan}
          period={confirm.period}
          billingCountry={country}
          shown={shown}
          currency={currency}
          buyer={buyer}
          lang={lang}
          locale={locale}
          onBack={backToPlans}
          onGo={confirmed}
        />
      )}

      {ask != null && (
        <PlanAsk
          kind={ask}
          catalogue={catalogue}
          current={current}
          meter={meter ?? start.meter}
          currency={currency}
          buyer={buyer}
          lang={lang}
          locale={locale}
          ends={renews}
          yearEnds={yearEnds}
          clock={clock}
          today={today}
          period={period}
          to={to}
          previewed={start.previewed}
          declined={declined}
          phase={start.phase}
          renewing={renewing}
          route={route}
          copy={copy}
          onKeep={keepAsk}
          onGo={goAsk}
          onUpdate={updateForYearly}
        />
      )}

      {hosted != null && (
        <Dialog
          title={hosted === 'update' ? W.pageTitle : W.checkoutTitle}
          verb={null}
          dismiss={W.close}
          onDismiss={closeHosted}
          onConfirm={closeHosted}
        >
          <HostedStandIn
            {...(called != null && { called })}
            hosted={
              hosted === 'plan'
                ? {
                    kind: 'plan',
                    plan: buying?.plan ?? 'enterprise',
                    period: buying?.period ?? 'month',
                  }
                : { kind: 'update' }
            }
            currency={currency}
            catalogue={catalogue}
            country={country}
            locale={locale}
            onPay={planPaid}
            onFail={closeHosted}
            onSave={() => {
              closeHosted();
              tell('The new payment method is saved (sc-3934).');
            }}
          />
        </Dialog>
      )}
    </>
  );
}
