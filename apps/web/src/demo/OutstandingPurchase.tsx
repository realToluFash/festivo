import { type Ref, useEffect, useId, useState } from 'react';

import { Glyph } from '../components/Glyph.tsx';
import { Dialog } from '../components/SettingsParts.tsx';
import { BILLING_WORDS } from './billing.ts';
import type { LegalLang } from './legal.ts';
import {
  type BoughtKey,
  type Outstanding,
  type Payment,
  SUPPORT,
  type View,
  outstandingWords,
  payable,
  paymentBecomes,
} from './outstandingPurchase.ts';
import type { PurchaseControl } from './usePurchase.ts';
import '../routes/app/settings/comparePlans.css';
import './outstandingPurchase.css';

const SHAPE = { due: 'clock', failed: 'warn', processing: 'hourglass', unknown: 'info' } as const;

export function OutstandingNotice({
  id,
  control,
  held,
  view,
  manages,
  title,
  pay,
}: {
  id?: string;
  control: NonNullable<PurchaseControl>;
  held: Outstanding;
  view: View;
  manages: boolean;
  title: Ref<HTMLParagraphElement>;
  pay: Ref<HTMLButtonElement>;
}) {
  const w = outstandingWords(control.copy);
  const whose = useId();
  const checking = control.checking != null;
  const support = w.checkOr();

  return (
    <section id={id} className={`pb-inset op is-${view}`} aria-label={w.label} lang={control.copy}>
      <div className="pb-inset-words">
        <p id={whose} className="op-organisation">
          {control.organisation}
        </p>
        {view === 'compare' && control.already && <p className="op-already">{w.already}</p>}
        <p className={`op-status is-${held.payment}`}>
          <Glyph name={SHAPE[held.payment]} size={16} weight={2.3} />
          {w.status[held.payment]}
        </p>
        <p ref={title} className="op-title" tabIndex={-1}>
          {w.title(held)}
        </p>
        <p className="pb-inset-under">{w.starts(held)}</p>
        {manages && held.payment === 'processing' && (
          <p className="pb-inset-under">{w.checkLater}</p>
        )}
        {manages && held.payment === 'unknown' && (
          <p className="pb-inset-under">
            {support.before}
            <a className="op-mail" href={`mailto:${SUPPORT}`}>
              {SUPPORT}
            </a>
            {support.after}
          </p>
        )}
      </div>
      {manages && payable(held) && (
        <button
          ref={pay}
          type="button"
          className="button button-primary op-go"
          aria-label={w.payName(held)}
          aria-describedby={whose}
          onClick={() => control.pay(view)}
        >
          {w.payNow}
        </button>
      )}
      {manages && !payable(held) && (
        <button
          type="button"
          className={checking ? 'button op-go is-busy' : 'button op-go'}
          aria-busy={checking || undefined}
          aria-disabled={checking || undefined}
          onClick={() => control.check(view)}
        >
          {checking && <span className="pending-spinner" aria-hidden="true" />}
          {w.checkAgain}
        </button>
      )}
      {manages && payable(held) && control.notOpened === view && (
        <div className="pb-failed-in op-not-opened" role="alert">
          <span className="pb-diamond" aria-hidden="true" />
          <p className="desk-line is-ink">{w.notOpened}</p>
        </div>
      )}
    </section>
  );
}

/** Longer than the burst of changes a refreshed comparison sends at 320 px, in which Orca drops a status (sc-223490). */
const SPOKEN_AFTER_MS = 700;

/** Mounted empty and not atomic: Orca keeps an atomic region it met empty as having no text, and says nothing. */
export function PurchaseOutcome({
  control,
  view,
}: {
  control: NonNullable<PurchaseControl>;
  view: View;
}) {
  const shown = control.outcome?.view === view ? control.outcome.outcome : null;
  const words =
    shown == null ? '' : outstandingWords(control.copy).outcome(shown, control.organisation);
  const [spoken, setSpoken] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setSpoken(words), words === '' ? 0 : SPOKEN_AFTER_MS);

    return () => clearTimeout(timer);
  }, [words]);

  return (
    <div className="op-outcome" lang={control.copy}>
      {shown != null && (
        <p className={`op-outcome-line is-${shown.kind}`} aria-hidden="true">
          <Glyph name={shown.kind === 'confirmed' ? 'tick' : 'info'} size={18} weight={2.4} />
          <span>{words}</span>
        </p>
      )}
      <p className="visually-hidden" role="status" aria-atomic="false">
        {spoken}
      </p>
    </div>
  );
}

export function HeldPlanLine({
  plan,
  held,
  copy,
  notice,
  onShow,
}: {
  plan: BoughtKey;
  held: Outstanding;
  copy: LegalLang;
  notice: string;
  onShow: () => void;
}) {
  const w = outstandingWords(copy);
  if (plan !== held.plan)
    return (
      <p className="cp-talk-line" lang={copy}>
        {w.boxOther(plan, held)}
      </p>
    );
  const words = w.boxHeld(held);

  return (
    <p className="cp-talk-line" lang={copy}>
      {words.before}
      <a
        className="op-box-link"
        href={`#${notice}`}
        onClick={(click) => {
          click.preventDefault();
          onShow();
        }}
      >
        {words.link}
      </a>
    </p>
  );
}

const PROVIDER: readonly [Payment | 'confirmed' | 'ended', string][] = [
  ['due', 'Due'],
  ['failed', 'It fails'],
  ['processing', 'It is processing'],
  ['unknown', 'It cannot be checked'],
  ['confirmed', 'It is confirmed'],
  ['ended', 'The purchase ends'],
];

export function ProviderStandIn({ control }: { control: NonNullable<PurchaseControl> }) {
  const { server } = control;
  const held = server.held;

  return (
    <div className="bl-demo-only">
      <p>
        In the demo only. At the payment provider, the Enterprise invoice is {server.enterprise},
        and the first payment is{' '}
        {held != null
          ? `${held.plan}, ${held.payment}`
          : server.plan === 'free'
            ? 'not held'
            : `${server.plan}, confirmed`}
        . The page sees a change on Pay now, Check again or a reload.
      </p>
      {held != null &&
        PROVIDER.filter(([to]) => to !== held.payment).map(([to, name]) => (
          <button
            key={to}
            type="button"
            className="desk-text"
            onClick={() => control.setServer(paymentBecomes(server, to))}
          >
            {name}
          </button>
        ))}
      {server.enterprise === 'due' && (
        <button
          type="button"
          className="desk-text"
          onClick={() => control.setServer({ ...server, enterprise: 'paid' })}
        >
          The Enterprise invoice is paid
        </button>
      )}
      <button
        type="button"
        className="desk-text"
        aria-pressed={!control.opens}
        onClick={() => control.setOpens(!control.opens)}
      >
        Pay now does not open
      </button>
      <button type="button" className="desk-text" onClick={() => control.reload(server)}>
        Reload the page
      </button>
    </div>
  );
}

/** Sample, not spec: the transaction the purchase started with, the same one from either view and on every visit. */
const TRANSACTION = 'txn_sample_first_payment';

export function OriginalPayment({ control }: { control: NonNullable<PurchaseControl> }) {
  const { hosted, server } = control;
  const held = server.held;
  if (hosted == null || held == null || !payable(held)) return null;
  const back = (to: Payment | 'confirmed') => control.reload(paymentBecomes(server, to));

  return (
    <Dialog
      title={BILLING_WORDS.pageTitle}
      verb={null}
      dismiss={BILLING_WORDS.close}
      onDismiss={control.leaveHosted}
      onConfirm={control.leaveHosted}
    >
      <div className="bl-hosted">
        <p className="desk-line">{BILLING_WORDS.standInLine}</p>
        <ul className="bl-hosted-list">
          <li>The original transaction: {TRANSACTION}</li>
          <li>The organisation: {control.organisation}</li>
          <li>
            The subscription: {held.plan === 'solo' ? 'Solo' : 'Agency'}
            {held.interval == null ? '' : held.interval === 'month' ? ', monthly' : ', yearly'}, at
            its original terms
          </li>
          <li>Its payment now: {held.payment === 'due' ? 'Due' : 'Failed'}</li>
        </ul>
        <div className="bl-demo-only">
          <p>Stand-ins for what happens inside the provider’s page, in the demo only.</p>
          <button type="button" className="desk-text" onClick={() => back('confirmed')}>
            Pay, and it is confirmed
          </button>
          <button type="button" className="desk-text" onClick={() => back('processing')}>
            Pay, and it is still processing
          </button>
          <button type="button" className="desk-text" onClick={() => back('failed')}>
            The payment fails
          </button>
        </div>
      </div>
    </Dialog>
  );
}
