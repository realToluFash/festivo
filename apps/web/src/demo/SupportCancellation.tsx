import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Select } from '../components/EventFormParts.tsx';
import { Glyph, type GlyphName } from '../components/Glyph.tsx';
import { AskAlert, Choices, Dialog, Field } from '../components/SettingsParts.tsx';
import { focusWhenFree } from '../layers.ts';
import type { SupportBilling as Billing } from './supportBilling.ts';
import { day } from './supportBilling.ts';
import {
  type Acknowledged,
  type Asking,
  BLANK_NEW,
  CANCELLATION_WORDS as W,
  CHANNELS,
  type Cancellation,
  type Channel,
  DIDS,
  type Did,
  type Errors,
  type Evidence,
  type Form,
  NOTICES,
  NOT_LISTED,
  type NoticeKind,
  ORIGIN_NAMES,
  type Origin,
  type Purchase,
  type SupportCancellationState,
  ZONES,
  acknowledgedWords,
  caseAudit,
  centsIn,
  checkAcknowledged,
  checkFollowUp,
  checkHandoff,
  checkKept,
  checkMatch,
  checkNew,
  checkNotice,
  checkSentForm,
  effectiveOn,
  endedAt,
  evidenceWords,
  handoffWords,
  laterCharges,
  mostKept,
  nameIn,
  needsDay,
  newFormAt,
  noticeFormAt,
  outstanding,
  planWords,
  purchaseWords,
  readsAs,
  refundDueOn,
  sentFrom,
  sentWords,
  utc,
  withMessage,
} from './supportCancellation.ts';
import { AGENT, NOW, atLine } from './supportCredits.ts';
import { type Payment, canRefund, cash, leftOf, statusWords } from './supportRefund.ts';
import '../components/desk.css';
import './supportCancellation.css';

interface Told {
  words: string;
  audit: string | null;
}

type ChangePayments = (next: (now: readonly Payment[]) => readonly Payment[]) => void;

/** sc-202823: one case for each immediate cancellation, after Payments and invoices on sc-3952's Billing page. */
export function CancellationsCard({
  billing,
  purchases,
  payments,
  first,
  evidence,
  start,
  fallback,
  onPayments,
  onEnded,
}: {
  billing: Billing;
  purchases: readonly Purchase[];
  payments: readonly Payment[];
  first: readonly Cancellation[];
  evidence: Readonly<Record<string, readonly Evidence[]>>;
  start: SupportCancellationState | null;
  fallback: ReactNode;
  onPayments: ChangePayments;
  onEnded: (at: string) => void;
}) {
  const card = useRef<HTMLElement>(null);
  const notice = useRef<HTMLDivElement>(null);
  const [cases, setCases] = useState(first);
  const [told, setTold] = useState<Told | null>(null);
  const opening = newFormAt(start);
  const [asking, setAsking] = useState<{ what: Asking; id: string | null } | null>(() =>
    opening == null ? null : { what: 'new', id: null },
  );
  const [unanswered, setUnanswered] = useState(start === 'cancelSaveFailed');
  const [sample, setSample] = useState<Form | null>(opening);
  const onCase = cases.find((one) => one.id === asking?.id) ?? null;

  useEffect(() => {
    const here = card.current;
    if (start == null || noticeFormAt(start) != null || start === 'cancelNoticeLater') return;
    if (here != null && 'scrollIntoView' in here) here.scrollIntoView({ block: 'start' });
  }, [start]);

  const dismiss = () => {
    setAsking(null);
    setSample(null);
  };

  const done = (words: Told) => {
    dismiss();
    setTold(words);
    focusWhenFree(() => notice.current);
  };

  const change = (id: string, next: (one: Cancellation) => Cancellation, words: Told) => {
    setCases((now) => now.map((one) => (one.id === id ? next(one) : one)));
    done(words);
  };

  const numberOf = (one: Cancellation) =>
    purchases.find((purchase) => purchase.invoiceId === one.invoiceId)?.number ?? '';

  const record = (form: Form) => {
    const origin: Origin = form['origin'] === 'paddle' ? 'paddle' : 'soirely';
    const invoiceId = form['purchase'] ?? '';
    const message = { origin, sent: sentFrom(form), keptAt: (form['keptAt'] ?? '').trim() };
    const held = cases.find((one) => one.invoiceId === invoiceId);
    if (held != null) {
      const next = withMessage(held, message);
      if (next === held) {
        done({ words: W.already, audit: null });
        return;
      }
      change(held.id, () => next, {
        words: W.added(next.sent == null ? 'not known' : sentWords(next.sent)),
        audit: caseAudit('Added a repeat message', numberOf(held)),
      });
      return;
    }
    const added: Cancellation = {
      id: `k${String(cases.length + 10)}`,
      invoiceId,
      ...message,
      received: utc(form['gotDate'] ?? '', form['gotTime'] ?? ''),
      handoff: origin === 'paddle' ? { kind: 'direct' } : { kind: 'waiting' },
      acknowledged: null,
      ended: null,
      kept: null,
      repeats: [],
      followUps: [],
    };
    setCases((now) => [added, ...now]);
    done({
      words: W.recorded,
      audit: caseAudit(
        `Recorded a request sent to ${ORIGIN_NAMES[origin]}, ${added.sent == null ? 'sending date not known' : sentWords(added.sent)},`,
        numberOf(added),
      ),
    });
  };

  const end = (one: Cancellation) => {
    change(one.id, (now) => endedAt(now, NOW), {
      words: 'Paddle confirmed that the plan has ended.',
      audit: `Paddle ended the plan on ${atLine(NOW)}`,
    });
    onEnded(NOW);
  };

  return (
    <section ref={card} className="sb-card" aria-labelledby="sb-cancellations">
      <div className="sb-head">
        <h2 id="sb-cancellations" className="sb-title">
          {W.title}
        </h2>
        {fallback == null && purchases.length > 0 && (
          <button
            type="button"
            className="button"
            onClick={() => setAsking({ what: 'new', id: null })}
          >
            {W.record}
          </button>
        )}
      </div>
      {fallback ?? (
        <>
          {told != null && (
            <div ref={notice} className="sw-notice is-done" role="status" tabIndex={-1}>
              <span className="sw-notice-mark" aria-hidden="true">
                <Glyph name="tick" size={15} weight={3} />
              </span>
              <p className="sw-notice-words">{told.words}</p>
            </div>
          )}
          {cases.length === 0 ? (
            <p className="sb-none">{W.none}</p>
          ) : (
            <ul className="sx-cases">
              {cases.map((one) => (
                <Case
                  key={one.id}
                  one={one}
                  subscription={billing.subscriptionRef}
                  purchases={purchases}
                  payments={payments}
                  evidence={evidence[one.invoiceId] ?? []}
                  onAsk={(what) => setAsking({ what, id: one.id })}
                  onEnd={() => end(one)}
                />
              ))}
            </ul>
          )}
          {told?.audit != null && (
            <div className="bl-demo-only">
              <p>{W.auditStandIn}</p>
              <p>{told.audit}</p>
            </div>
          )}
        </>
      )}
      {asking?.what === 'new' && (
        <NewDialog
          purchases={purchases}
          payments={payments}
          first={sample ?? BLANK_NEW}
          shown={start === 'cancelInvalid' || start === 'cancelUnmatched' ? sample != null : false}
          failed={unanswered && sample != null ? W.saveFailed : null}
          onDismiss={dismiss}
          onSave={(form) => {
            setUnanswered(false);
            record(form);
          }}
        />
      )}
      {asking != null && onCase != null && (
        <CaseDialog
          what={asking.what}
          one={onCase}
          purchases={purchases}
          payments={payments}
          onDismiss={dismiss}
          onSave={(next, what) =>
            change(onCase.id, next, {
              words: what,
              audit: caseAudit(what.replace(/\.$/u, ''), numberOf(onCase)),
            })
          }
          onPayments={onPayments}
        />
      )}
    </section>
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

type Look = 'done' | 'waiting' | 'attention' | 'none';

const LOOK_GLYPHS: Readonly<Record<Look, GlyphName>> = {
  done: 'tick',
  waiting: 'hourglass',
  attention: 'warn',
  none: 'minus',
};

function Step({
  name,
  look,
  words,
  help,
  children,
}: {
  name: string;
  look: Look;
  words: string;
  help?: string | undefined;
  children?: ReactNode;
}) {
  return (
    <li className="sb-row sx-step">
      <span className="ct-strong">{name}</span>
      <span className="sx-said">
        <span className={`sx-look is-${look}`}>
          <Glyph name={LOOK_GLYPHS[look]} size={15} weight={2.6} />
          <span>{words}</span>
        </span>
        {help != null && <span className="sx-help">{help}</span>}
      </span>
      <span className="sx-acts">{children}</span>
    </li>
  );
}

function Act({ words, onClick }: { words: string; onClick: () => void }) {
  return (
    <button type="button" className="desk-text is-wraps" onClick={onClick}>
      {words}
    </button>
  );
}

function Case({
  one,
  subscription,
  purchases,
  payments,
  evidence,
  onAsk,
  onEnd,
}: {
  one: Cancellation;
  subscription: string | null;
  purchases: readonly Purchase[];
  payments: readonly Payment[];
  evidence: readonly Evidence[];
  onAsk: (what: Asking) => void;
  onEnd: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const left = outstanding(one, payments, purchases);
  const purchase = purchases.find((each) => each.invoiceId === one.invoiceId);
  const bought = payments.find((each) => each.invoice.id === one.invoiceId);
  const effective = effectiveOn(one);
  const due = refundDueOn(one);
  const later = laterCharges(one, payments, purchases);
  const has = (key: string) => left.some((each) => each.key === key);
  const refunding = left.some((each) => each.key === 'refund' || each.key.startsWith('later-'));
  const matching = [bought, ...later].some((each) => each != null && canRefund(each));
  const open = left.length > 0;

  const moneyLook = (payment: Payment, key: string): Look =>
    !has(key)
      ? 'done'
      : payment.open?.look === 'declined' || payment.open?.look === 'unmade'
        ? 'attention'
        : 'waiting';
  const adjustments = (payment: Payment) =>
    payment.adjustments == null ? undefined : `${W.adjustment}: ${payment.adjustments.join(', ')}`;

  return (
    <li className="sx-case">
      <article aria-labelledby={id} className="sx-case-in">
        <div className="sx-top">
          <h3 id={id} className="sx-name">
            {purchase == null ? '' : `${planWords(purchase)} · invoice ${purchase.number}`}
          </h3>
          <span className={open ? 'sx-look is-waiting' : 'sx-look is-done'}>
            <Glyph name={open ? 'hourglass' : 'tick'} size={15} weight={2.6} />
            {open ? W.open : W.settled}
          </span>
        </div>
        {open ? (
          <div className="sx-left">
            <p className="ct-strong">{W.stillOpen}</p>
            <ul>
              {left.map((each) => (
                <li key={each.key}>{each.words}</li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="sb-none">{W.settledLine}</p>
        )}
        <dl className="ct-facts">
          <Fact name={W.origin}>{ORIGIN_NAMES[one.origin]}</Fact>
          <Fact name={W.firstSent}>{sentWords(one.sent)}</Fact>
          <Fact name={W.effective}>
            {effective == null ? W.effectiveUnknown : <strong>{day(effective)}</strong>}
          </Fact>
          <Fact name={W.due}>
            {due == null ? (
              W.effectiveUnknown
            ) : (
              <>
                {day(due)}
                {refunding && (
                  <span className="sx-help">
                    {due < NOW.slice(0, 10) ? `${W.overdue}. ` : ''}
                    {W.dueLine}
                  </span>
                )}
              </>
            )}
          </Fact>
          <Fact name={W.transaction}>
            <span className="sb-ref">{purchase?.transaction}</span>
          </Fact>
          <Fact name={W.subscription}>
            <span className="sb-ref">{subscription}</span>
          </Fact>
          <Fact name={W.message}>{one.keptAt}</Fact>
          <Fact name={W.notice}>{readsAs(evidence)}</Fact>
        </dl>
        <ul className="sb-rows">
          <Step name={W.got[one.origin]} look="done" words={atLine(one.received)}>
            {one.sent == null && <Act words={W.sentAct} onClick={() => onAsk('sent')} />}
          </Step>
          <Step
            name={W.handoff}
            look={
              one.handoff.kind === 'failed'
                ? 'attention'
                : one.handoff.kind === 'waiting'
                  ? 'waiting'
                  : one.handoff.kind === 'direct'
                    ? 'none'
                    : 'done'
            }
            words={handoffWords(one.handoff)}
          >
            {has('handoff') && <Act words={W.handoffAct} onClick={() => onAsk('handoff')} />}
          </Step>
          <Step
            name={W.acknowledged}
            look={one.acknowledged == null ? 'waiting' : has('acknowledged') ? 'attention' : 'done'}
            words={
              one.acknowledged == null ? W.acknowledgedNot : acknowledgedWords(one.acknowledged)
            }
            help={W.acknowledgedHelp}
          >
            {has('acknowledged') && (
              <Act words={W.acknowledgedAct} onClick={() => onAsk('acknowledged')} />
            )}
          </Step>
          <Step
            name={W.ended}
            look={one.ended == null ? 'waiting' : 'done'}
            words={one.ended == null ? W.endedNot : atLine(one.ended)}
          />
          {bought != null && (
            <Step
              name={W.refund}
              look={moneyLook(bought, 'refund')}
              words={
                has('refund')
                  ? `${statusWords(bought, t)} · ${cash(bought.taken - (one.kept?.cents ?? 0), bought.currency)} owed`
                  : bought.refunded >= bought.taken
                    ? `${statusWords(bought, t)} · ${cash(bought.refunded, bought.currency)}`
                    : statusWords(bought, t)
              }
              help={adjustments(bought)}
            >
              {has('refund') && (
                <a className="desk-text is-wraps" href="#sb-invoices">
                  {W.payments}
                </a>
              )}
            </Step>
          )}
          {bought != null && (
            <Step
              name={W.keptBack}
              look={one.kept == null ? 'none' : 'done'}
              words={
                one.kept == null
                  ? W.keptNone
                  : `${cash(one.kept.cents, bought.currency)} · ${one.kept.evidence}`
              }
            >
              {has('refund') && effective != null && canRefund(bought) && (
                <Act words={W.keptAct} onClick={() => onAsk('kept')} />
              )}
            </Step>
          )}
          {later.length === 0 ? (
            <Step
              name={W.later}
              look="none"
              words={effective == null ? W.effectiveUnknown : W.laterNone}
            />
          ) : (
            later.map((charge) => (
              <Step
                key={charge.invoice.id}
                name={W.later}
                look={moneyLook(charge, `later-${charge.invoice.id}`)}
                words={`${day(charge.invoice.issued)} · ${cash(charge.taken, charge.currency)} · invoice ${charge.invoice.number} · ${statusWords(charge, t)}`}
                help={adjustments(charge)}
              >
                {has(`later-${charge.invoice.id}`) && (
                  <a className="desk-text is-wraps" href="#sb-invoices">
                    {W.payments}
                  </a>
                )}
              </Step>
            ))
          )}
        </ul>
        {one.repeats.length > 0 && (
          <>
            <h4 className="sb-sub">{W.repeats}</h4>
            <ul className="sx-list">
              {one.repeats.map((message) => (
                <li key={`${message.origin}-${message.keptAt}`}>
                  {`Sent to ${ORIGIN_NAMES[message.origin]} · ${sentWords(message.sent)} · ${message.keptAt}`}
                </li>
              ))}
            </ul>
          </>
        )}
        {one.followUps.length > 0 && (
          <>
            <h4 className="sb-sub">{W.followUps}</h4>
            <ul className="sx-list">
              {one.followUps.map((each) => (
                <li key={`${each.at}-${each.did}-${each.keptAt}`}>
                  {`${nameIn(DIDS, each.did)} · ${each.agent}, ${atLine(each.at)} · ${each.keptAt}`}
                </li>
              ))}
            </ul>
          </>
        )}
        {open && (
          <div className="sx-foot">
            <Act words={W.followAct} onClick={() => onAsk('follow')} />
            {matching && <Act words={W.matchAct} onClick={() => onAsk('match')} />}
          </div>
        )}
        {one.ended == null && (one.handoff.kind === 'passed' || one.handoff.kind === 'direct') && (
          <div className="bl-demo-only">
            <p>{W.endStandIn}</p>
            <button type="button" className="desk-text" onClick={onEnd}>
              {W.endGo}
            </button>
          </div>
        )}
      </article>
    </li>
  );
}

function useAnswers(first: Form, check: (form: Form) => Errors, shown: boolean) {
  const [form, setForm] = useState(first);
  const [errors, setErrors] = useState<Errors>(() => (shown ? check(first) : {}));
  const [tries, setTries] = useState(0);

  useEffect(() => {
    if (tries === 0) return;
    document
      .querySelector<HTMLElement>(
        '.desk-dialog [aria-invalid="true"], .desk-dialog .sx-pick.is-wrong input',
      )
      ?.focus();
  }, [tries]);

  const set = (key: string) => (value: string) => {
    const next = { ...form, [key]: value };
    const now = check(next);
    setForm(next);
    setErrors((held) =>
      Object.fromEntries(
        Object.keys(held).flatMap((one) => (now[one] == null ? [] : [[one, now[one]]])),
      ),
    );
  };

  const submit = (save: (form: Form) => void) => () => {
    const found = check(form);
    setErrors(found);
    if (Object.keys(found).length > 0) setTries((n) => n + 1);
    else save(form);
  };

  return { form, errors, set, submit };
}

type Answers = ReturnType<typeof useAnswers>;

function Typed({
  answers,
  name,
  type,
  label,
  help,
  inputRef,
}: {
  answers: Answers;
  name: string;
  type: 'date' | 'time';
  label: string;
  help?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
}) {
  const id = useId();
  const error = answers.errors[name];
  const told = [help == null ? null : `${id}-help`, error == null ? null : `${id}-error`]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="desk-field">
      <label htmlFor={id} className="desk-label">
        {label}
      </label>
      <div className={error == null ? 'desk-box' : 'desk-box is-wrong'}>
        <input
          ref={inputRef}
          id={id}
          type={type}
          value={answers.form[name] ?? ''}
          aria-invalid={error != null}
          aria-describedby={told === '' ? undefined : told}
          onChange={(event) => answers.set(name)(event.target.value)}
        />
      </div>
      {help != null && (
        <p id={`${id}-help`} className="desk-help">
          {help}
        </p>
      )}
      {error != null && (
        <p id={`${id}-error`} className="desk-error">
          <Glyph name="alert" size={15} weight={2.2} />
          {error}
        </p>
      )}
    </div>
  );
}

function Written({
  answers,
  name,
  label,
  help,
}: {
  answers: Answers;
  name: string;
  label: string;
  help?: string;
}) {
  return (
    <Field
      label={label}
      value={answers.form[name] ?? ''}
      onChange={answers.set(name)}
      error={answers.errors[name] ?? null}
      {...(help == null ? {} : { help })}
    />
  );
}

function Listed({
  answers,
  name,
  label,
  choices,
  help,
}: {
  answers: Answers;
  name: string;
  label: string;
  choices: readonly (readonly [string, string])[];
  help?: string;
}) {
  return (
    <div className="sx-select">
      <Select
        label={label}
        value={answers.form[name] ?? ''}
        placeholder={W.pick}
        choices={choices}
        error={answers.errors[name]}
        help={help}
        onChange={answers.set(name)}
      />
    </div>
  );
}

function Picked({
  answers,
  name,
  legend,
  choices,
}: {
  answers: Answers;
  name: string;
  legend: string;
  choices: readonly { id: string; name: string; line?: string }[];
}) {
  const id = useId();
  const error = answers.errors[name];

  return (
    <div
      role="group"
      aria-describedby={error == null ? undefined : id}
      className={error == null ? 'sx-pick' : 'sx-pick is-wrong'}
    >
      <Choices
        legend={legend}
        choices={choices}
        picked={answers.form[name] ?? ''}
        onPick={answers.set(name)}
      />
      {error != null && (
        <p id={id} className="desk-error">
          <Glyph name="alert" size={15} weight={2.2} />
          {error}
        </p>
      )}
    </div>
  );
}

function SentFields({ answers }: { answers: Answers }) {
  return (
    <>
      <div className="sx-pair">
        <Typed answers={answers} name="date" type="date" label={W.sentDate} help={W.sentHelp} />
        <Typed answers={answers} name="time" type="time" label={W.sentTime} />
      </div>
      <Listed answers={answers} name="zone" label={W.zone} choices={ZONES} />
    </>
  );
}

function NewDialog({
  purchases,
  payments,
  first,
  shown,
  failed,
  onDismiss,
  onSave,
}: {
  purchases: readonly Purchase[];
  payments: readonly Payment[];
  first: Form;
  shown: boolean;
  failed: string | null;
  onDismiss: () => void;
  onSave: (form: Form) => void;
}) {
  const answers = useAnswers(first, checkNew, shown);
  const paddle = answers.form['origin'] === 'paddle';

  return (
    <Dialog
      title={W.recordTitle}
      verb={W.recordGo}
      onDismiss={onDismiss}
      onConfirm={answers.submit(onSave)}
    >
      {failed != null && <AskAlert>{failed}</AskAlert>}
      <Picked
        answers={answers}
        name="origin"
        legend={W.originHelp}
        choices={[
          { id: 'soirely', name: ORIGIN_NAMES.soirely, line: W.originSoirelyLine },
          { id: 'paddle', name: ORIGIN_NAMES.paddle, line: W.originPaddleLine },
        ]}
      />
      <Listed
        answers={answers}
        name="purchase"
        label={W.purchase}
        help={W.purchaseHelp}
        choices={[
          ...purchases.map(
            (one) =>
              [
                one.invoiceId,
                purchaseWords(
                  one,
                  payments.find((each) => each.invoice.id === one.invoiceId),
                ),
              ] as const,
          ),
          [NOT_LISTED, W.notListed] as const,
        ]}
      />
      {paddle && (
        <Picked
          answers={answers}
          name="known"
          legend={W.known}
          choices={[
            { id: 'yes', name: W.knownYes },
            { id: 'no', name: W.knownNo, line: W.knownNoLine },
          ]}
        />
      )}
      {!(paddle && answers.form['known'] === 'no') && <SentFields answers={answers} />}
      <div className="sx-pair">
        <Typed
          answers={answers}
          name="gotDate"
          type="date"
          label={W.gotDate(answers.form['origin'] ?? '')}
        />
        <Typed answers={answers} name="gotTime" type="time" label={W.gotTime} />
      </div>
      <Written answers={answers} name="keptAt" label={W.keptAt} help={W.keptHelp} />
    </Dialog>
  );
}

const TITLES: Readonly<Record<Exclude<Asking, 'new'>, string>> = {
  sent: W.sentTitle,
  handoff: W.handoffTitle,
  acknowledged: W.acknowledgedTitle,
  kept: W.keptTitle,
  match: W.matchTitle,
  follow: W.followTitle,
};

function CaseDialog({
  what,
  one,
  purchases,
  payments,
  onDismiss,
  onSave,
  onPayments,
}: {
  what: Asking;
  one: Cancellation;
  purchases: readonly Purchase[];
  payments: readonly Payment[];
  onDismiss: () => void;
  onSave: (next: (now: Cancellation) => Cancellation, what: string) => void;
  onPayments: ChangePayments;
}) {
  const bought = payments.find((each) => each.invoice.id === one.invoiceId);
  const purchase = purchases.find((each) => each.invoiceId === one.invoiceId);
  const effective = effectiveOn(one);
  const most =
    bought == null || purchase == null || effective == null
      ? 0
      : mostKept(bought.taken, purchase, effective);
  const mostWords = bought == null ? '' : cash(most, bought.currency);
  const refundable = [bought, ...laterCharges(one, payments, purchases)].filter(
    (each): each is Payment => each != null && canRefund(each),
  );
  const check =
    what === 'sent'
      ? checkSentForm
      : what === 'handoff'
        ? checkHandoff
        : what === 'acknowledged'
          ? checkAcknowledged
          : what === 'kept'
            ? checkKept(most, mostWords)
            : what === 'match'
              ? checkMatch(payments)
              : checkFollowUp;
  const only = refundable.length === 1 ? (refundable[0]?.invoice.id ?? '') : '';
  const answers = useAnswers(what === 'match' ? { payment: only } : {}, check, false);
  if (what === 'new') return null;

  const save = (form: Form) => {
    const of = (key: string) => (form[key] ?? '').trim();
    const at = utc(of('date'), of('time'));
    switch (what) {
      case 'sent':
        onSave((now) => ({ ...now, sent: sentFrom(form) }), 'Recorded when it was sent.');
        return;
      case 'handoff':
        onSave(
          (now) => ({
            ...now,
            handoff:
              of('how') === 'failed'
                ? { kind: 'failed', at, why: of('why') }
                : { kind: 'passed', at },
          }),
          of('how') === 'failed'
            ? 'Recorded a failed handoff to Paddle.'
            : 'Recorded the handoff to Paddle.',
        );
        return;
      case 'acknowledged': {
        const acknowledged: Acknowledged = {
          by: of('by') === 'soirely' ? 'soirely' : 'paddle',
          at,
          channel: of('channel') as Channel,
          states: of('states'),
        };
        onSave((now) => ({ ...now, acknowledged }), 'Recorded the acknowledgement.');
        return;
      }
      case 'kept':
        onSave(
          (now) => ({ ...now, kept: { cents: centsIn(of('amount')), evidence: of('evidence') } }),
          'Recorded an amount kept.',
        );
        return;
      case 'match':
        onPayments((now) =>
          now.map((each) =>
            each.invoice.id === of('payment')
              ? {
                  ...each,
                  refunded: each.refunded + centsIn(of('amount')),
                  adjustments: [...(each.adjustments ?? []), of('adjustment')],
                  open: null,
                }
              : each,
          ),
        );
        onSave((now) => now, 'Matched a refund Paddle made.');
        return;
      case 'follow':
        onSave(
          (now) => ({
            ...now,
            followUps: [
              { at: NOW, agent: AGENT, did: of('did') as Did, keptAt: of('keptAt') },
              ...now.followUps,
            ],
          }),
          'Recorded a follow-up.',
        );
    }
  };

  return (
    <Dialog
      title={TITLES[what]}
      verb={W.save}
      onDismiss={onDismiss}
      onConfirm={answers.submit(save)}
    >
      {what === 'sent' && (
        <>
          <SentFields answers={answers} />
          <Written answers={answers} name="proof" label={W.proof} help={W.proofHelp} />
        </>
      )}
      {what === 'handoff' && (
        <>
          <Picked
            answers={answers}
            name="how"
            legend={W.handoffHow}
            choices={[
              { id: 'passed', name: W.handoffPassed, line: W.handoffPassedLine },
              { id: 'failed', name: W.handoffNo, line: W.handoffNoLine },
            ]}
          />
          <WhenFields answers={answers} />
          {answers.form['how'] === 'failed' && (
            <Written answers={answers} name="why" label={W.why} help={W.keptHelp} />
          )}
        </>
      )}
      {what === 'acknowledged' && (
        <>
          <Picked
            answers={answers}
            name="by"
            legend={W.by}
            choices={[
              { id: 'paddle', name: ORIGIN_NAMES.paddle },
              { id: 'soirely', name: ORIGIN_NAMES.soirely },
            ]}
          />
          <WhenFields answers={answers} />
          <Listed answers={answers} name="channel" label={W.channel} choices={CHANNELS} />
          <Typed answers={answers} name="states" type="date" label={W.states} />
          <p className="desk-help">{W.acknowledgedHelp}</p>
        </>
      )}
      {what === 'kept' && (
        <>
          <Written
            answers={answers}
            name="amount"
            label={W.keptAmount}
            help={W.keptAmountHelp(day(purchase?.from ?? ''), day(effective ?? ''), mostWords)}
          />
          <Written answers={answers} name="evidence" label={W.proof} help={W.keptHelp} />
        </>
      )}
      {what === 'match' && (
        <>
          <p className="desk-help">{W.matchLine}</p>
          <Listed
            answers={answers}
            name="payment"
            label={W.payment}
            choices={refundable.map(
              (each) =>
                [
                  each.invoice.id,
                  `${each.invoice.number} · ${day(each.invoice.issued)} · ${cash(leftOf(each), each.currency)} left`,
                ] as const,
            )}
          />
          <Written
            answers={answers}
            name="adjustment"
            label={W.adjustment}
            help={W.adjustmentHelp}
          />
          <Written answers={answers} name="amount" label={W.amount} />
        </>
      )}
      {what === 'follow' && (
        <>
          <Listed answers={answers} name="did" label={W.did} choices={DIDS} />
          <Written answers={answers} name="keptAt" label={W.followKept} help={W.keptHelp} />
        </>
      )}
    </Dialog>
  );
}

function WhenFields({ answers }: { answers: Answers }) {
  return (
    <div className="sx-pair">
      <Typed answers={answers} name="date" type="date" label="Date" />
      <Typed answers={answers} name="time" type="time" label={W.gotTime} />
    </div>
  );
}

/** Written notice evidence against one Paddle transaction, on its row in Payments and invoices, with or without a cancellation. */
export function NoticeEvidence({
  purchase,
  entries,
  start,
  onAdd,
}: {
  purchase: Purchase;
  entries: readonly Evidence[];
  start: SupportCancellationState | null;
  onAdd: (entry: Evidence) => void;
}) {
  const [first, setFirst] = useState(() => noticeFormAt(start));
  const [asking, setAsking] = useState(first != null);
  const [saved, setSaved] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const here = box.current;
    if (noticeFormAt(start) == null && start !== 'cancelNoticeLater') return;
    if (here != null && 'scrollIntoView' in here) here.scrollIntoView({ block: 'center' });
  }, [start]);

  const dismiss = () => {
    setAsking(false);
    setFirst(null);
  };

  return (
    <div ref={box} className="sx-notice">
      <p className="sx-reads">
        <span className="sx-help">{W.noticeReads}: </span>
        {readsAs(entries)}
      </p>
      {entries.length > 0 && (
        <ul className="sx-list">
          {entries.map((one) => (
            <li key={one.id}>{evidenceWords(one)}</li>
          ))}
        </ul>
      )}
      <button
        ref={opener}
        type="button"
        className="desk-text is-wraps"
        aria-label={W.noticeName(purchase.number)}
        onClick={() => setAsking(true)}
      >
        {W.noticeAct}
      </button>
      <p role="status" className={saved ? 'sx-help' : 'visually-hidden'}>
        {saved ? W.noticeSaved(purchase.number) : ''}
      </p>
      {asking && (
        <NoticeDialog
          number={purchase.number}
          first={first ?? {}}
          shown={start === 'cancelNoticeInvalid' && first != null}
          onDismiss={dismiss}
          onSave={(form) => {
            const kind = form['kind'] as NoticeKind;
            onAdd({
              id: `e${String(entries.length + 10)}`,
              kind,
              on: needsDay(kind) ? (form['on'] ?? null) : null,
              source: (form['source'] ?? '').trim(),
              dated: form['dated'] ?? '',
              at: NOW,
              agent: AGENT,
            });
            dismiss();
            setSaved(true);
            focusWhenFree(() => opener.current);
          }}
        />
      )}
    </div>
  );
}

function NoticeDialog({
  number,
  first,
  shown,
  onDismiss,
  onSave,
}: {
  number: string;
  first: Form;
  shown: boolean;
  onDismiss: () => void;
  onSave: (form: Form) => void;
}) {
  const answers = useAnswers(first, checkNotice, shown);
  const kind = answers.form['kind'] ?? '';

  return (
    <Dialog
      title={W.noticeTitle(number)}
      verb={W.save}
      onDismiss={onDismiss}
      onConfirm={answers.submit(onSave)}
    >
      <Listed answers={answers} name="kind" label={W.noticeKind} choices={NOTICES} />
      {needsDay(kind) && (
        <Typed
          answers={answers}
          name="on"
          type="date"
          label={kind === 'late' ? W.noticeReceived : W.noticeLater}
          {...(kind === 'laterGiven' ? { help: W.noticeLaterHelp } : {})}
        />
      )}
      <Written answers={answers} name="source" label={W.noticeSource} help={W.keptHelp} />
      <Typed answers={answers} name="dated" type="date" label={W.noticeDated} />
    </Dialog>
  );
}
