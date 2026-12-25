import type {
  CancellationAct,
  CancellationPayment,
  CancellationSaid,
  SupportCancellation,
  SupportCancellations,
} from '@soirely/api-client';
import { type ReactNode, useId, useRef, useState } from 'react';

import { Glyph, type GlyphName } from '../../components/Glyph.tsx';
import { focusWhenFree } from '../../layers.ts';
import { CaseDialog, RecordDialog } from './SupportCancellationDialogs.tsx';
import { CardOf } from './supportBillingCards.tsx';
import type { CardRead } from './supportBillingRead.ts';
import { useCancellationWords } from './supportCancellationWords.ts';
import '../../components/desk.css';
import './supportCancellation.css';

const PAYMENTS = '#sb-invoices';

type Asking = { act: 'record' } | { act: CancellationAct; id: string };

/** sc-202823: one case for each immediate cancellation, after Payments and invoices. */
export function CancellationsCard({
  organisationId,
  read,
  onChanged,
}: {
  organisationId: string;
  read: CardRead<SupportCancellations>;
  onChanged: () => void;
}) {
  const words = useCancellationWords();
  const notice = useRef<HTMLDivElement>(null);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [told, setTold] = useState<CancellationSaid[]>([]);
  const dismiss = () => setAsking(null);
  const saved = (answer: CancellationSaid[]) => {
    setAsking(null);
    setTold(answer);
    onChanged();
    focusWhenFree(() => notice.current);
  };

  return (
    <CardOf
      card="cancellations"
      read={read}
      renderActions={({ purchases }) =>
        purchases.length === 0 ? null : (
          <button type="button" className="button" onClick={() => setAsking({ act: 'record' })}>
            {words.say('record')}
          </button>
        )
      }
    >
      {({ purchases, cases }) => {
        const on =
          asking == null || asking.act === 'record'
            ? undefined
            : cases.find(({ id }) => id === asking.id);

        return (
          <>
            {told.length > 0 && (
              <div ref={notice} className="sw-notice is-done" role="status" tabIndex={-1}>
                <span className="sw-notice-mark" aria-hidden="true">
                  <Glyph name="tick" size={15} weight={3} />
                </span>
                <p className="sw-notice-words">{words.told(told)}</p>
              </div>
            )}
            {cases.length === 0 ? (
              <p className="sb-none">{words.t('support.billing.none.cancellations')}</p>
            ) : (
              <ul className="sx-cases">
                {cases.map((one) => (
                  <Case key={one.id} one={one} onAsk={(act) => setAsking({ act, id: one.id })} />
                ))}
              </ul>
            )}
            {asking?.act === 'record' && (
              <RecordDialog
                organisationId={organisationId}
                purchases={purchases}
                onDismiss={dismiss}
                onSaved={saved}
              />
            )}
            {asking != null && asking.act !== 'record' && on != null && (
              <CaseDialog
                organisationId={organisationId}
                act={asking.act}
                one={on}
                purchases={purchases}
                cases={cases}
                onDismiss={dismiss}
                onSaved={saved}
              />
            )}
          </>
        );
      }}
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

type Look = 'done' | 'waiting' | 'attention' | 'none';

const LOOK_GLYPHS: Readonly<Record<Look, GlyphName>> = {
  done: 'tick',
  waiting: 'hourglass',
  attention: 'warn',
  none: 'minus',
};

function Looked({ look, children }: { look: Look; children: ReactNode }) {
  return (
    <span className={`sx-look is-${look}`}>
      <Glyph name={LOOK_GLYPHS[look]} size={15} weight={2.6} />
      <span>{children}</span>
    </span>
  );
}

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
        <Looked look={look}>{words}</Looked>
        {help != null && <span className="sx-help">{help}</span>}
      </span>
      <span className="sx-acts">{children}</span>
    </li>
  );
}

type Offered = (act: CancellationAct, name?: string) => ReactNode;

function moneyLook(one: SupportCancellation, payment: CancellationPayment): Look {
  if (isClosed(one)) return 'none';
  if (!payment.isLeft) return 'done';

  return payment.its.look === 'requested' || payment.its.look === 'awaiting'
    ? 'waiting'
    : 'attention';
}

function isClosed(one: SupportCancellation): boolean {
  return one.standing === 'closed' || one.standing === 'moved';
}

const STANDING_LOOKS: Readonly<Record<SupportCancellation['standing'], Look>> = {
  open: 'waiting',
  settled: 'done',
  closed: 'none',
  moved: 'none',
};

function Case({ one, onAsk }: { one: SupportCancellation; onAsk: (act: CancellationAct) => void }) {
  const words = useCancellationWords();
  const id = useId();
  const offered: Offered = (act, name) =>
    one.acts.includes(act) && (
      <button type="button" className="desk-text is-wraps" onClick={() => onAsk(act)}>
        {words.say(`act.${name ?? act}`)}
      </button>
    );

  return (
    <li className="sx-case">
      <article aria-labelledby={id} className="sx-case-in">
        <div className="sx-top">
          <h3 id={id} className="sx-name">
            {words.say('name', { plan: words.plan(one), number: one.number })}
          </h3>
          <Looked look={STANDING_LOOKS[one.standing]}>
            {words.say(`standing.${one.standing}`)}
          </Looked>
        </div>
        <Standing one={one} />
        <Facts one={one} />
        <ul className="sb-rows">
          <Steps one={one} offered={offered} />
          <MoneySteps one={one} offered={offered} />
        </ul>
        <History one={one} />
        {one.standing === 'open' && (
          <div className="sx-foot">
            {offered('follow')}
            {offered('match')}
            {offered('close')}
          </div>
        )}
        {one.standing === 'settled' && one.acts.includes('match') && (
          <div className="sx-foot">{offered('match')}</div>
        )}
        {one.standing === 'closed' && (
          <div className="sx-foot">
            {offered('reopen')}
            {offered('match')}
          </div>
        )}
      </article>
    </li>
  );
}

function Standing({ one }: { one: SupportCancellation }) {
  const words = useCancellationWords();
  const [closure] = one.closures;
  if (isClosed(one) && closure != null)
    return (
      <div className="sx-left">
        <p className="ct-strong">
          {one.movedTo == null
            ? words.say('closedLine', { name: words.say(`closed.${closure.what}`) })
            : words.say('movedLine', { number: one.movedTo })}
        </p>
        <p className="sx-reads">{words.closureDetails(closure)}</p>
      </div>
    );
  if (one.standing === 'open')
    return (
      <div className="sx-left">
        <p className="ct-strong">{words.say('stillOpen')}</p>
        <ul>
          {one.left.map((each) => (
            <li key={each.key}>{words.reason(each)}</li>
          ))}
        </ul>
      </div>
    );

  return (
    <p className="sb-none">
      {words.say(one.messages[0].sent == null ? 'settledUnknown' : 'settledLine')}
    </p>
  );
}

function Facts({ one }: { one: SupportCancellation }) {
  const words = useCancellationWords();
  const { origin, sent, sentProof, keptAt } = one.messages[0];
  const { due, effective } = one;
  const fact = (name: string) => words.say(`facts.${name}`);
  const noDate = !isClosed(one)
    ? null
    : one.movedTo == null
      ? words.say('noneClosed')
      : words.say('movedDates', { number: one.movedTo });

  return (
    <dl className="ct-facts">
      <Fact name={fact('origin')}>{words.say(`origin.${origin}`)}</Fact>
      <Fact name={fact('firstSent')}>
        {words.sent(sent)}
        {sentProof != null && (
          <span className="sx-help">{words.say('sent.shownBy', { proof: sentProof })}</span>
        )}
      </Fact>
      <Fact name={fact('effective')}>
        {noDate ??
          (effective == null ? fact('effectiveUnknown') : <strong>{words.day(effective)}</strong>)}
      </Fact>
      <Fact name={fact('due')}>
        {noDate ??
          (due.on == null ? (
            fact('effectiveUnknown')
          ) : (
            <>
              {words.day(due.on)}
              {due.refunding && (
                <span className="sx-help">
                  {[
                    ...(due.overdue ? [fact('overdue')] : []),
                    ...(due.from == null
                      ? []
                      : [words.say('facts.dueEarlier', { number: due.from })]),
                    fact('dueLine'),
                  ].join(' ')}
                </span>
              )}
            </>
          ))}
      </Fact>
      <Fact name={fact('transaction')}>
        <span className="sb-ref">{one.transaction}</span>
      </Fact>
      <Fact name={fact('subscription')}>
        <span className="sb-ref">{one.subscription}</span>
      </Fact>
      <Fact name={fact('message')}>{keptAt}</Fact>
      {one.separate != null && <Fact name={fact('separate')}>{one.separate}</Fact>}
      <Fact name={fact('notice')}>{words.notice(one.notice)}</Fact>
    </dl>
  );
}

function Steps({ one, offered }: { one: SupportCancellation; offered: Offered }) {
  const words = useCancellationWords();
  const [{ origin, sent, received, handoff }] = one.messages;
  const { acknowledged, ended } = one;
  const pending: Look = isClosed(one) ? 'none' : 'waiting';
  const step = (name: string) => words.say(`steps.${name}`);
  const handoffLook = {
    failed: isClosed(one) ? 'none' : 'attention',
    waiting: pending,
    direct: 'none',
    passed: 'done',
  } as const satisfies Record<typeof handoff.kind, Look>;

  return (
    <>
      <Step name={step(`got.${origin}`)} look="done" words={words.at(received)}>
        {offered('sent', sent == null ? 'sent' : 'sentAgain')}
        {offered('purchase')}
      </Step>
      <Step name={step('handoff')} look={handoffLook[handoff.kind]} words={words.handoff(handoff)}>
        {offered('handoff')}
      </Step>
      <Step
        name={step('acknowledged')}
        look={
          acknowledged == null ? pending : one.acts.includes('acknowledged') ? 'attention' : 'done'
        }
        words={
          acknowledged == null ? words.say('acknowledgedNot') : words.acknowledged(acknowledged)
        }
        help={words.say('acknowledgedHelp')}
      >
        {offered('acknowledged')}
      </Step>
      <Step
        name={step('ended')}
        look={ended == null ? pending : 'done'}
        words={ended == null ? words.say('endedNot') : words.at(ended)}
      />
    </>
  );
}

function MoneySteps({ one, offered }: { one: SupportCancellation; offered: Offered }) {
  const words = useCancellationWords();
  const { refund, later, kept, share, proof } = one;
  const laterName = words.say(one.messages[0].sent == null ? 'steps.laterUnknown' : 'steps.later');
  const now = kept?.now ?? 0;
  const keptLook: Look =
    isClosed(one) || now === 0
      ? 'none'
      : now > (share?.cents ?? 0) && refund.isLeft
        ? 'attention'
        : 'done';
  const keptHelp =
    isClosed(one) || (kept == null && !refund.isLeft)
      ? undefined
      : [words.share(one), proof == null ? null : words.say('proofOn', proof)]
          .filter((part) => part != null)
          .join(' ');
  const toPayments = (
    <a className="desk-text is-wraps" href={PAYMENTS}>
      {words.say('act.payments')}
    </a>
  );

  return (
    <>
      <Step
        name={words.say('steps.refund')}
        look={moneyLook(one, refund)}
        words={words.purchaseStatus(refund)}
        help={words.refundHelp(refund)}
      >
        {refund.isLeft && toPayments}
      </Step>
      <Step name={words.say('steps.kept')} look={keptLook} words={words.kept(one)} help={keptHelp}>
        {offered('kept')}
        {offered('proof')}
      </Step>
      {later.length === 0 ? (
        <Step name={laterName} look="none" words={words.say('laterNone')} />
      ) : (
        later.map((charge) => (
          <Step
            key={charge.invoiceId}
            name={laterName}
            look={moneyLook(one, charge)}
            words={words.laterLine(charge)}
            help={words.refundHelp(charge)}
          >
            {charge.isLeft && charge.isShownHere && toPayments}
          </Step>
        ))
      )}
    </>
  );
}

function History({ one }: { one: SupportCancellation }) {
  const words = useCancellationWords();
  const past = isClosed(one) ? one.closures.slice(1) : one.closures;

  return (
    <>
      <Past
        name="repeats"
        lines={one.messages.slice(1).map((message) => ({ line: words.message(message) }))}
      />
      <Past
        name="purchase"
        lines={one.purchaseBefore.map((before) => ({ line: words.purchaseBefore(before) }))}
      />
      <Past
        name="sent"
        lines={one.messages.flatMap((message) =>
          words.sentBefore(message).map((line) => ({ line })),
        )}
      />
      <Past
        name="followUps"
        lines={one.followUps.map((each) => ({ line: words.followUp(each) }))}
      />
      <Past
        name="closures"
        lines={past.map((each) => ({
          line: words.closure(each),
          ...(each.reopened == null ? {} : { help: words.reopening(each.reopened) }),
        }))}
      />
    </>
  );
}

function Past({
  name,
  lines,
}: {
  name: string;
  lines: readonly { line: string; help?: string }[];
}) {
  const words = useCancellationWords();
  if (lines.length === 0) return null;

  return (
    <>
      <h4 className="sb-sub">{words.say(`history.${name}`)}</h4>
      <ul className="sx-list">
        {lines.map(({ line, help }) => (
          <li key={line}>
            {line}
            {help != null && <span className="sx-help">{help}</span>}
          </li>
        ))}
      </ul>
    </>
  );
}
