import { narrowLocale } from '@soirely/domain';
import i18next from 'i18next';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import { Ask, AskAlert, Dialog, Field } from '../components/SettingsParts.tsx';
import { useBusy } from './parts.tsx';
import type { SupportBilling as Billing } from './supportBilling.ts';
import {
  NONE_YET,
  creditsWord,
  day,
  ledgerRows,
  signedCredits,
  wholeIn,
} from './supportBilling.ts';
import {
  AGENT,
  type Action,
  type Asked,
  BLANK_FORM,
  type Behind,
  CREDITS_SUPPORT_WORDS as W,
  type CreditErrors,
  type CreditField,
  type CreditForm,
  type Happened,
  type Made,
  NOW,
  SAMPLE_DECLINE,
  type SendPhase,
  type Sent,
  type SupportCreditsState,
  actionName,
  atLine,
  auditLine,
  checkCredits,
  dialogAt,
  formFor,
  leftOn,
  lineAction,
  lineAt,
  madeOf,
  onlyLeft,
  phaseAt,
  refusedLeft,
  sampleAsked,
  sampleBehind,
  sampleMade,
  sampleReturned,
  sendRefusal,
  sentLines,
  sentName,
  waitsForApproval,
} from './supportCredits.ts';
import '../components/SettingsParts.css';
import '../components/desk.css';
import './supportCredits.css';

interface Told {
  words: string;
  audit: string;
  customer: string | null;
  emailed: boolean;
}

type Deciding = {
  asked: Asked;
  how: 'approve' | 'decline' | 'withdraw';
  refused: number | null;
  /** Opened by the state, so it opens on the state's phase. */
  from?: boolean;
};

function decidingAt(
  start: SupportCreditsState | null,
  asked: readonly Asked[],
  sent: ReadonlyMap<string, Sent>,
): Deciding | null {
  const find = (id: string) => asked.find((each) => each.id === id);
  if (start === 'approveRefused') {
    const one = find('a1');

    return one == null ? null : { asked: one, how: 'approve', refused: refusedLeft(one, sent) };
  }
  const how =
    start === 'approveSending' || start === 'approveFailed'
      ? 'approve'
      : start === 'declineFailed'
        ? 'decline'
        : start === 'withdrawFailed'
          ? 'withdraw'
          : null;
  const one = how == null ? undefined : find(how === 'withdraw' ? 'a3' : 'a2');

  return how == null || one == null ? null : { asked: one, how, refused: null, from: true };
}

/** A send out while useBusy is, then its answer; held stays out, as a state that shows the busy words does. */
function useSend(start: SendPhase) {
  const [busy, after] = useBusy();
  const [settled, setSettled] = useState<SendPhase>(start);
  const phase: SendPhase = busy ? 'busy' : settled;

  const out = (land: () => void) => {
    setSettled('idle');
    after(land);
  };
  const waits = phase === 'busy' || phase === 'held';

  return { phase, waits, out };
}

/** sc-147455: the Credits card on sc-3952's Billing page, with Grant credits…, Credit back… and Awaiting approval (SupportCredits.dc.html). */
export function CreditsCard({
  billing,
  start,
  fallback,
}: {
  billing: Billing;
  start: SupportCreditsState | null;
  fallback: ReactNode;
}) {
  const card = useRef<HTMLElement>(null);
  const [params] = useSearchParams();
  const entriesT = i18next.getFixedT(narrowLocale(params.get('lang')));
  const [returned, setReturned] = useState<Readonly<Record<string, number>>>(
    start == null ? {} : sampleReturned(start),
  );
  const [behind, setBehind] = useState<Behind | null>(start == null ? null : sampleBehind(start));
  const sent = sentLines(billing.ledger, returned);
  const truth =
    behind == null ? sent : sentLines(billing.ledger, { ...returned, ...behind.returned });
  const [made, setMade] = useState<readonly Made[]>(start == null ? [] : sampleMade(start));
  const [balance, setBalance] = useState(billing.balance);
  const [asked, setAsked] = useState<readonly Asked[]>(() =>
    start == null ? [] : sampleAsked(start, sent),
  );
  const [acting, setActing] = useState<Action | null>(() => {
    const opens = dialogAt(start);
    if (opens === 'grant') return { kind: 'grant' };
    const line = start == null ? undefined : sent.get(lineAt(start));
    if (opens === 'creditBack' && line != null) return { kind: 'creditBack', sent: line };

    return null;
  });
  const [deciding, setDeciding] = useState<Deciding | null>(() => decidingAt(start, asked, sent));
  const [opening, setOpening] = useState<SendPhase>(
    dialogAt(start) == null ? 'idle' : phaseAt(start),
  );
  const nextAsked = useRef(10);
  const [told, setTold] = useState<Told | null>(() =>
    start === 'awaiting'
      ? {
          words: W.saved(12_000),
          audit: auditLine(
            'asked',
            { action: { kind: 'grant' }, credits: 12_000 },
            billing.balance,
            'Credits promised with their Enterprise renewal, ticket 4251',
          ),
          customer: null,
          emailed: true,
        }
      : null,
  );
  const waiting = asked.reduce((sum, one) => sum + one.credits, 0);
  const rows = [
    ...made.map((one) => ({
      id: one.id,
      at: one.at,
      credits: one.credits,
      words: one.words,
      corrects: one.corrects,
    })),
    ...ledgerRows(billing.ledger).map((row) => ({ ...row, corrects: null })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  useEffect(() => {
    const here = card.current;
    if (start == null || here == null || !('scrollIntoView' in here)) return;
    here.scrollIntoView({ block: 'start' });
  }, [start]);

  const apply = (action: Action, credits: number, happened: Happened, reason: string) => {
    const line = madeOf(action, credits, `m${String(made.length + 1)}`, NOW);
    setMade((now) => [line, ...now]);
    if (action.kind === 'creditBack') {
      setReturned((now) => ({
        ...now,
        [action.sent.id]: (now[action.sent.id] ?? 0) + credits,
      }));
    }
    setBalance(balance + credits);
    setTold({
      words:
        happened === 'approved'
          ? W.approved(credits, balance + credits)
          : W.applied(credits, balance + credits),
      audit: auditLine(happened, { action, credits }, balance, reason),
      customer: `${day(NOW)} · ${line.words} · ${signedCredits(credits)}`,
      emailed: false,
    });
  };

  /** What the server says to a credit back when the line has less left than this page read (sc-169426); null when it goes through. */
  const refuse = (action: Action, credits: number): string | null => {
    if (action.kind !== 'creditBack') return null;
    const line = truth.get(action.sent.id);

    return sendRefusal(credits, line == null ? 0 : leftOn(line));
  };

  /** After a refusal, Cancel reads the card again: what the server had that this page had not. */
  const readAgain = () => {
    if (behind == null) return;
    setReturned((now) => ({ ...now, ...behind.returned }));
    setMade((now) => [...behind.made, ...now]);
    setBalance((now) => now + behind.made.reduce((sum, one) => sum + one.credits, 0));
    setBehind(null);
  };

  const send = (action: Action, credits: number, reason: string) => {
    setOpening('idle');
    setActing(null);
    if (!waitsForApproval(credits)) {
      apply(action, credits, 'applied', reason);
      return;
    }
    nextAsked.current += 1;
    const mine: Asked = {
      id: `a${String(nextAsked.current)}`,
      action,
      credits,
      agent: AGENT,
      reason,
      at: NOW,
    };
    setAsked((now) => [mine, ...now]);
    setTold({
      words: W.saved(credits),
      audit: auditLine('asked', { action, credits }, balance, reason),
      customer: null,
      emailed: true,
    });
  };

  const decide = (reason: string) => {
    if (deciding == null) return;
    const { asked: one, how } = deciding;
    if (how === 'approve') {
      const refused = refusedLeft(one, sent);
      if (refused != null) {
        setDeciding({ ...deciding, refused });
        return;
      }
    }
    setAsked((now) => now.filter((each) => each.id !== one.id));
    setDeciding(null);
    if (how === 'approve') {
      apply(one.action, one.credits, 'approved', one.reason);
      return;
    }
    setTold({
      words: how === 'decline' ? W.declined : W.withdrawn,
      audit:
        how === 'decline'
          ? auditLine('declined', one, balance, one.reason, reason)
          : auditLine('withdrawn', one, balance, one.reason),
      customer: null,
      emailed: false,
    });
  };

  return (
    <section ref={card} className="sb-card" aria-labelledby="sb-credits">
      <div className="sb-head">
        <h2 id="sb-credits" className="sb-title">
          Credits
        </h2>
        {fallback == null && (
          <button type="button" className="button" onClick={() => setActing({ kind: 'grant' })}>
            {W.grant}
          </button>
        )}
      </div>
      {fallback ?? (
        <>
          {told != null && (
            <div className="sw-notice is-done" role="status">
              <span className="sw-notice-mark" aria-hidden="true">
                <Glyph name="tick" size={15} weight={3} />
              </span>
              <p className="sw-notice-words">{told.words}</p>
            </div>
          )}
          <div className="sc-balance">
            <p className="sb-balance">
              <span className="ct-on">Balance</span>
              <span className="sb-balance-n">{creditsWord(balance)}</span>
            </p>
            {waiting > 0 && <p className="sc-waiting">{W.notInBalance(waiting)}</p>}
          </div>
          {asked.length > 0 && (
            <>
              <h3 className="sb-sub">{W.awaiting}</h3>
              <ul className="sb-rows">
                {asked.map((one) => (
                  <AskedRow
                    key={one.id}
                    asked={one}
                    onDecide={(how) => setDeciding({ asked: one, how, refused: null })}
                  />
                ))}
              </ul>
              <h3 className="sb-sub">{W.entries}</h3>
            </>
          )}
          {rows.length === 0 ? (
            <p className="sb-none">{NONE_YET.credits}</p>
          ) : (
            <ul className="sb-rows sc-entries">
              {rows.map((row) => {
                const line = sent.get(row.id);
                const does = lineAction(line);

                return (
                  <li key={row.id} className="sb-row sc-ledger">
                    <span className="sb-when sc-when">{day(row.at)}</span>
                    <span className="sc-words">
                      {row.words}
                      {row.corrects != null && (
                        <span className="sc-for">{W.forLine(row.corrects)}</span>
                      )}
                    </span>
                    <span className="ct-amount sb-credits">{signedCredits(row.credits)}</span>
                    {line != null && does === 'creditBack' ? (
                      <button
                        type="button"
                        className="desk-text sc-act"
                        aria-label={entriesT('support.billing.credits.creditBackName', {
                          line: sentName(line),
                        })}
                        onClick={() => setActing({ kind: 'creditBack', sent: line })}
                      >
                        {entriesT('support.billing.credits.creditBack')}
                      </button>
                    ) : does === 'creditedBackInFull' ? (
                      <span className="sc-act sc-spent">{W.creditedBackInFull}</span>
                    ) : (
                      <span className="sc-no-action" />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {told != null && (
            <div className="bl-demo-only">
              {told.emailed && <p>{W.emailedStandIn}</p>}
              <p>{W.auditStandIn}</p>
              <p>{told.audit}</p>
              {told.customer != null && (
                <>
                  <p>{W.customerStandIn}</p>
                  <p>{told.customer}</p>
                </>
              )}
            </div>
          )}
        </>
      )}
      {acting != null && (
        <CreditDialog
          action={acting}
          start={start}
          phase={opening}
          refuse={(credits) => refuse(acting, credits)}
          onDismiss={(refused) => {
            setOpening('idle');
            setActing(null);
            if (refused) readAgain();
          }}
          onSend={(credits, reason) => send(acting, credits, reason)}
        />
      )}
      {deciding != null && (
        <DecideAsk
          org={billing.organisation.name}
          phase={deciding.from ? phaseAt(start) : 'idle'}
          typed={deciding.from && start === 'declineFailed' ? SAMPLE_DECLINE : ''}
          balance={balance}
          deciding={deciding}
          onKeep={() => setDeciding(null)}
          onGo={decide}
        />
      )}
    </section>
  );
}

function AskedRow({ asked, onDecide }: { asked: Asked; onDecide: (how: Deciding['how']) => void }) {
  const what = actionName(asked);
  const mine = asked.agent === AGENT;

  return (
    <li className="sb-row sc-asked">
      <span className="ct-strong sc-what">{what}</span>
      <span className="sc-acts">
        {mine ? (
          <button
            type="button"
            className="desk-text"
            aria-label={W.withdrawName(what)}
            onClick={() => onDecide('withdraw')}
          >
            {W.withdraw}
          </button>
        ) : (
          <>
            <button
              type="button"
              className="desk-text"
              aria-label={W.declineName(what)}
              onClick={() => onDecide('decline')}
            >
              {W.decline}
            </button>
            <button
              type="button"
              className="desk-text"
              aria-label={W.approveName(what)}
              onClick={() => onDecide('approve')}
            >
              {W.approve}
            </button>
          </>
        )}
      </span>
      {asked.action.kind === 'creditBack' && (
        <span className="sc-line">{W.forLine(sentName(asked.action.sent))}</span>
      )}
      <span className="sc-line sc-who">
        {W.askedBy(asked.agent, atLine(asked.at), asked.reason)}
      </span>
      {mine && <span className="sc-line sc-who">{W.yours}</span>}
    </li>
  );
}

const SHOWN_AT_START: readonly (SupportCreditsState | null)[] = ['grantInvalid', 'creditInvalid'];

/** A state that opens on the server's refusal, as the page left open gets it (sc-169426). */
const REFUSED_AT_START: readonly (SupportCreditsState | null)[] = ['leftOpen'];

function CreditDialog({
  action,
  start,
  phase: opening,
  refuse,
  onDismiss,
  onSend,
}: {
  action: Action;
  start: SupportCreditsState | null;
  phase: SendPhase;
  refuse: (credits: number) => string | null;
  onDismiss: (refused: boolean) => void;
  onSend: (credits: number, reason: string) => void;
}) {
  const fromStart = dialogAt(start) === action.kind;
  const { phase, waits, out } = useSend(opening);
  const left = action.kind === 'creditBack' ? leftOn(action.sent) : null;
  const [form, setForm] = useState<CreditForm>(
    fromStart && start != null ? formFor(start) : BLANK_FORM,
  );
  const refusedAtStart = fromStart && REFUSED_AT_START.includes(start);
  const [pressed, setPressed] = useState(
    fromStart && (SHOWN_AT_START.includes(start) || refusedAtStart),
  );
  const [refused, setRefused] = useState(refusedAtStart);
  const [errors, setErrors] = useState<CreditErrors>(() => {
    if (!fromStart || start == null) return {};
    if (refusedAtStart) {
      const said = refuse(wholeIn(formFor(start).amount) ?? 0);

      return said == null ? {} : { amount: said };
    }

    return SHOWN_AT_START.includes(start) ? checkCredits(formFor(start), left) : {};
  });
  const [focusFirst, setFocusFirst] = useState(0);
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (focusFirst === 0) return;
    document.querySelector<HTMLElement>('.desk-dialog [aria-invalid="true"]')?.focus();
  }, [focusFirst]);

  const change = (next: CreditForm) => {
    setForm(next);
    if (!pressed) return;
    const now = checkCredits(next, left);
    setErrors((shown) => {
      const kept: CreditErrors = {};
      for (const key of Object.keys(now) as CreditField[]) {
        const said = now[key];
        if (shown[key] != null && said != null) kept[key] = said;
      }

      return kept;
    });
  };

  const save = () => {
    if (waits) return;
    const found = checkCredits(form, left);
    setPressed(true);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      setFocusFirst((n) => n + 1);
      return;
    }
    const credits = wholeIn(form.amount) ?? 0;
    out(() => {
      const said = refuse(credits);
      if (said == null) {
        onSend(credits, form.reason.trim());
        return;
      }
      setErrors({ amount: said });
      setRefused(true);
      setFocusFirst((n) => n + 1);
    });
  };

  const grant = action.kind === 'grant';

  return (
    <Dialog
      title={grant ? W.grantTitle : W.creditBackTitle}
      verb={grant ? W.grantVerb : W.creditBackVerb}
      busy={waits ? (grant ? W.granting : W.creditingBack) : undefined}
      locked={waits}
      first={first}
      onDismiss={() => {
        if (!waits) onDismiss(refused);
      }}
      onConfirm={save}
    >
      {phase === 'failed' && <AskAlert>{W.sendFailed}</AskAlert>}
      {action.kind === 'creditBack' && <LineFacts sent={action.sent} />}
      <Field
        label={W.amount}
        value={form.amount}
        inputRef={first}
        onChange={(amount) => change({ ...form, amount })}
        inputMode="numeric"
        help={left == null ? W.grantHelp : W.backHelp(left)}
        error={errors.amount ?? null}
      />
      <Field
        label={W.reason}
        value={form.reason}
        onChange={(reason) => change({ ...form, reason })}
        help={W.reasonHelp}
        error={errors.reason ?? null}
      />
      <p className="desk-help">{grant ? W.grantSeen : W.backSeen}</p>
    </Dialog>
  );
}

function LineFacts({ sent }: { sent: Sent }) {
  return (
    <dl className="ct-facts sc-facts">
      <div className="ct-fact">
        <dt>{W.line}</dt>
        <dd>{sentName(sent)}</dd>
      </div>
      <div className="ct-fact">
        <dt>{W.used}</dt>
        <dd className="sc-figure">{creditsWord(sent.used)}</dd>
      </div>
      <div className="ct-fact">
        <dt>{W.returned}</dt>
        <dd className="sc-figure">{creditsWord(sent.returned)}</dd>
      </div>
      <div className="ct-fact">
        <dt>{W.left}</dt>
        <dd className="sc-figure ct-strong">{creditsWord(leftOn(sent))}</dd>
      </div>
    </dl>
  );
}

function DecideAsk({
  org,
  balance,
  deciding,
  phase: opening,
  typed,
  onKeep,
  onGo,
}: {
  org: string;
  balance: number;
  deciding: Deciding;
  phase: SendPhase;
  typed: string;
  onKeep: () => void;
  onGo: (reason: string) => void;
}) {
  const { phase, waits, out } = useSend(opening);
  const [reason, setReason] = useState(typed);
  const [error, setError] = useState<string | null>(null);
  const [pressed, setPressed] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const { asked, how, refused } = deciding;
  const needsReason = how === 'decline';

  const go = () => {
    if (waits) return;
    setPressed(true);
    if (needsReason && reason.trim() === '') {
      setError('Enter the reason.');
      input.current?.focus();
      return;
    }
    const given = reason.trim();
    out(() => onGo(given));
  };

  const title =
    how === 'approve'
      ? W.approveTitle(asked.credits)
      : how === 'decline'
        ? W.declineTitle(asked.credits)
        : W.withdrawTitle(asked.credits);
  const line =
    how === 'approve'
      ? W.approveLine(org, balance, asked.credits)
      : how === 'decline'
        ? W.declineLine
        : W.withdrawLine;

  return (
    <Ask
      title={title}
      line={line}
      keep={W.keepWaiting}
      go={how === 'approve' ? W.approveGo : how === 'decline' ? W.declineGo : W.withdrawGo}
      red={false}
      busy={
        waits
          ? how === 'approve'
            ? W.approving
            : how === 'decline'
              ? W.declining
              : W.withdrawing
          : undefined
      }
      failed={refused != null ? onlyLeft(refused) : phase === 'failed' ? W.sendFailed : undefined}
      first={needsReason ? input : undefined}
      onKeep={onKeep}
      onGo={go}
    >
      <p className="sc-ask-what">
        {actionName(asked)}
        {asked.action.kind === 'creditBack' && ` · ${W.forLine(sentName(asked.action.sent))}`}
      </p>
      <p className="sc-ask-who">{W.askedBy(asked.agent, atLine(asked.at), asked.reason)}</p>
      {needsReason && (
        <Field
          label={W.reason}
          value={reason}
          inputRef={input}
          onChange={(next) => {
            setReason(next);
            if (pressed) setError(next.trim() === '' ? 'Enter the reason.' : null);
          }}
          help={W.reasonHelp}
          error={error}
        />
      )}
    </Ask>
  );
}
