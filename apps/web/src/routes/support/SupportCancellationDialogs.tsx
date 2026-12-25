import type {
  CancellationAct,
  CancellationForm,
  CancellationPurchase,
  CancellationQuestion,
  CancellationSaid,
  SupportCancellation,
} from '@soirely/api-client';
import { useEffect, useMemo, useState } from 'react';

import { api } from '../../api.ts';
import { type Answers, useAnswers } from './supportCancellationAnswers.ts';
import { refundAmountOf } from './supportRefundAmount.ts';
import { AnswersDialog, Listed, Picked, Typed, Written } from './supportCancellationForm.tsx';
import { type CancellationWords, useCancellationWords } from './supportCancellationWords.ts';

/** As the API names them (CaseChecks, MessageFiler). */
const ZONES = ['Europe/London', 'Europe/Paris', 'Europe/Madrid', 'Africa/Lagos', 'UTC'];
const NOT_LISTED = 'not-listed';
const OTHER_REFUND = 'other';
const SEPARATE = 'separate';
const UNSURE = 'unsure';

const QUESTION_WAIT_MS = 250;
const MESSAGE_FIELDS = [
  'origin',
  'purchase',
  'known',
  'date',
  'time',
  'zone',
  'gotDate',
  'gotTime',
  'keptAt',
];

type Saved = (told: CancellationSaid[]) => void;

function purchaseLine(one: CancellationPurchase, words: CancellationWords): string {
  return words.say('form.purchaseLine', {
    plan: words.plan(one),
    day: words.day(one.from),
    amount: words.money(one.paid, one.currency),
    number: one.number,
  });
}

/** An amount as the reader's language writes it, sent plain; one that does not read as money goes as typed, for the API to refuse. */
function plainAmount(typed: string, currency: string, locale: string): string {
  const read = refundAmountOf(typed, currency, locale, Number.MAX_SAFE_INTEGER);

  return 'amount' in read ? read.amount : typed;
}

function pick(answers: Answers, name: string) {
  return {
    picked: answers.form[name] ?? '',
    error: answers.errors[name],
    onPick: answers.set(name),
  };
}

function SentFields({ answers, dayAlone }: { answers: Answers; dayAlone: boolean }) {
  const words = useCancellationWords();

  return (
    <>
      <div className="sx-pair">
        <Typed
          answers={answers}
          name="date"
          type="date"
          label={words.say('form.sentDate')}
          help={words.say('form.sentHelp')}
        />
        <Typed
          answers={answers}
          name="time"
          type="time"
          label={words.say('form.sentTime')}
          help={dayAlone ? words.say('form.sentTimeHelp') : undefined}
        />
      </div>
      <Listed
        answers={answers}
        name="zone"
        label={words.say('form.zone')}
        choices={ZONES.map((zone) => [zone, words.zone(zone)] as const)}
      />
    </>
  );
}

function WhenFields({ answers }: { answers: Answers }) {
  const words = useCancellationWords();

  return (
    <div className="sx-pair">
      <Typed answers={answers} name="date" type="date" label={words.say('form.date')} />
      <Typed answers={answers} name="time" type="time" label={words.say('form.gotTime')} />
    </div>
  );
}

/** Which cancellation the message as typed is for, when the API has to be told. */
function useQuestion(organisationId: string, form: CancellationForm): CancellationQuestion | null {
  const [answer, setAnswer] = useState<{ asked: string; question: CancellationQuestion | null }>();
  const purchase = form.purchase ?? '';
  const asked = useMemo(
    () =>
      JSON.stringify(Object.fromEntries(MESSAGE_FIELDS.map((name) => [name, form[name] ?? '']))),
    [form],
  );
  const hasPurchase = purchase !== '' && purchase !== NOT_LISTED;

  useEffect(() => {
    if (!hasPurchase) return undefined;
    let live = true;
    const wait = window.setTimeout(() => {
      api.supportCancellationQuestion(organisationId, JSON.parse(asked) as CancellationForm).then(
        (question) => {
          if (live) setAnswer({ asked, question });
        },
        () => undefined,
      );
    }, QUESTION_WAIT_MS);

    return () => {
      live = false;
      window.clearTimeout(wait);
    };
  }, [organisationId, asked, hasPurchase]);

  return hasPurchase ? (answer?.question ?? null) : null;
}

export function RecordDialog({
  organisationId,
  purchases,
  onDismiss,
  onSaved,
}: {
  organisationId: string;
  purchases: readonly CancellationPurchase[];
  onDismiss: () => void;
  onSaved: Saved;
}) {
  const words = useCancellationWords();
  const answers = useAnswers({});
  const { form } = answers;
  const question = useQuestion(organisationId, form);
  const chosen = question?.choices.find(({ id }) => id === form.belongs);
  const isPaddle = form.origin === 'paddle';
  const isSeparate = question?.separate === 'offered' && form.belongs === SEPARATE;
  const isMoving = chosen?.how === 'moves';

  return (
    <AnswersDialog
      title={words.say('recordTitle')}
      verb={words.say('recordGo')}
      answers={answers}
      loose={[
        ...(question == null ? ['belongs'] : []),
        ...(isSeparate ? [] : ['separate']),
        ...(isMoving ? [] : ['link']),
      ]}
      onDismiss={onDismiss}
      onConfirm={() =>
        answers.send(
          async () => api.recordSupportCancellation(organisationId, form),
          onSaved,
          words.say('form.recordSilent'),
        )
      }
    >
      <Picked
        {...pick(answers, 'origin')}
        legend={words.say('form.origin')}
        choices={[
          {
            id: 'soirely',
            name: words.say('origin.soirely'),
            line: words.say('form.originSoirely'),
          },
          { id: 'paddle', name: words.say('origin.paddle'), line: words.say('form.originPaddle') },
        ]}
      />
      <Listed
        answers={answers}
        name="purchase"
        label={words.say('form.purchase')}
        help={words.say('form.purchaseHelp')}
        choices={[
          ...purchases.map((one) => [one.invoiceId, purchaseLine(one, words)] as const),
          [NOT_LISTED, words.say('form.notListed')] as const,
        ]}
      />
      {question != null && (
        <Picked
          {...pick(answers, 'belongs')}
          legend={words.say('form.belongs')}
          choices={belongsChoices(question, words)}
        />
      )}
      {isSeparate && (
        <Written
          answers={answers}
          name="separate"
          label={words.say('form.separateEvidence')}
          help={words.say('form.separateHelp')}
        />
      )}
      {isMoving && (
        <Written
          answers={answers}
          name="link"
          label={words.say('form.link')}
          help={words.say(chosen.first ? 'form.linkFirst' : 'form.linkRepeat')}
        />
      )}
      {isPaddle && (
        <Picked
          {...pick(answers, 'known')}
          legend={words.say('form.known')}
          choices={[
            { id: 'yes', name: words.say('form.knownYes') },
            { id: 'no', name: words.say('form.knownNo'), line: words.say('form.knownNoLine') },
          ]}
        />
      )}
      {!(isPaddle && form.known === 'no') && <SentFields answers={answers} dayAlone={isPaddle} />}
      <div className="sx-pair">
        <Typed
          answers={answers}
          name="gotDate"
          type="date"
          label={words.say(`form.gotDate.${isPaddle ? 'paddle' : 'soirely'}`)}
        />
        <Typed answers={answers} name="gotTime" type="time" label={words.say('form.gotTime')} />
      </div>
      <Written
        answers={answers}
        name="keptAt"
        label={words.say('form.keptAt')}
        help={words.say('form.keptHelp')}
      />
    </AnswersDialog>
  );
}

function belongsChoices(question: CancellationQuestion, words: CancellationWords) {
  const { number, separate, interval, where } = question;

  return [
    ...question.choices.map(({ id, number: on, sent, closed, how, first }) => ({
      id,
      name: words.say('form.belongsTo', { number: on }),
      line: [
        words.say('form.firstSent', { sent: words.sent(sent) }),
        ...(closed ? [words.say('form.isClosed')] : []),
        words.say(`form.how.${how === 'moves' && first ? 'movesFirst' : how}`, { number }),
      ].join(' '),
    })),
    ...(separate === 'no'
      ? []
      : [
          {
            id: SEPARATE,
            name: words.say('form.separate'),
            line:
              separate === 'refused'
                ? words.say(`form.separateNo.${interval}.${where}`, { number })
                : words.say('form.separateLine'),
          },
        ]),
    { id: UNSURE, name: words.say('form.unsure'), line: words.say('form.unsureLine') },
  ];
}

interface Bodied {
  one: SupportCancellation;
  answers: Answers;
  purchases: readonly CancellationPurchase[];
  cases: readonly SupportCancellation[];
}

export function CaseDialog({
  organisationId,
  act,
  one,
  purchases,
  cases,
  onDismiss,
  onSaved,
}: Omit<Bodied, 'answers'> & {
  organisationId: string;
  act: CancellationAct;
  onDismiss: () => void;
  onSaved: Saved;
}) {
  const words = useCancellationWords();
  const answers = useAnswers(firstAnswers(act, one));
  const Body = BODIES[act];
  const isRedated = act === 'sent' && one.messages[0].sent != null;

  const save = () => {
    const { form } = answers;
    const currency =
      one.matching.direct.find(({ invoiceId }) => invoiceId === form.payment)?.currency ??
      one.refund.currency;
    const sent =
      form.amount == null
        ? form
        : { ...form, amount: plainAmount(form.amount, currency, words.locale) };
    answers.send(
      async () => api.actOnSupportCancellation(organisationId, one.id, act, sent),
      onSaved,
    );
  };

  return (
    <AnswersDialog
      title={words.say(isRedated ? 'title.sentAgain' : `title.${act}`)}
      verb={words.say(act === 'close' || act === 'reopen' ? `go.${act}` : 'go.save')}
      answers={answers}
      loose={act === 'close' && !one.closing.legal ? ['legal', 'review'] : []}
      onDismiss={onDismiss}
      onConfirm={save}
    >
      <Body one={one} answers={answers} purchases={purchases} cases={cases} />
    </AnswersDialog>
  );
}

function firstAnswers(act: CancellationAct, one: SupportCancellation): CancellationForm {
  if (act === 'sent') return { message: '0' };
  if (act !== 'match') return {};
  const { listed, direct } = one.matching;

  return {
    ...(listed.length === 0 ? { which: OTHER_REFUND } : {}),
    ...(direct.length === 1 ? { payment: direct[0]?.invoiceId ?? '' } : {}),
  };
}

function SentBody({ one, answers }: Bodied) {
  const words = useCancellationWords();
  const dating = one.messages[Number(answers.form.message ?? 0)] ?? one.messages[0];

  return (
    <>
      {one.messages.length > 1 && (
        <Listed
          answers={answers}
          name="message"
          label={words.say('form.message')}
          choices={one.messages.map((each, index) => [String(index), words.message(each)] as const)}
        />
      )}
      {dating.sent != null && (
        <div className="sx-left">
          <p className="ct-strong">{words.say('form.now')}</p>
          <p className="sx-reads">
            {[words.sent(dating.sent), dating.sentProof ?? dating.keptAt].join(' · ')}
          </p>
          <p className="sx-help">{words.say('form.sentNowLine')}</p>
        </div>
      )}
      <SentFields answers={answers} dayAlone={dating.origin === 'paddle'} />
      <Written
        answers={answers}
        name="proof"
        label={words.say('form.proof')}
        help={words.say('form.proofHelp')}
      />
      {dating.sent != null && (
        <Written answers={answers} name="why" label={words.say('form.sentWhy')} />
      )}
    </>
  );
}

function PurchaseBody({ one, answers, purchases, cases }: Bodied) {
  const words = useCancellationWords();
  const now = purchases.find(({ invoiceId }) => invoiceId === one.invoiceId);
  const joins = cases.find(
    ({ invoiceId, standing }) =>
      invoiceId === answers.form.purchase && (standing === 'open' || standing === 'settled'),
  );

  return (
    <>
      <div className="sx-left">
        <p className="ct-strong">{words.say('form.now')}</p>
        <p className="sx-reads">{now == null ? '' : purchaseLine(now, words)}</p>
        <p className="sx-help">{words.say('form.purchaseNowLine')}</p>
      </div>
      <Listed
        answers={answers}
        name="purchase"
        label={words.say('form.purchaseTo')}
        choices={purchases
          .filter(({ invoiceId }) => invoiceId !== one.invoiceId)
          .map((each) => [each.invoiceId, purchaseLine(each, words)] as const)}
      />
      {joins != null && (
        <p className="desk-help">{words.say('form.purchaseJoins', { number: joins.number })}</p>
      )}
      <Written answers={answers} name="why" label={words.say('form.purchaseWhy')} />
      <Written
        answers={answers}
        name="proof"
        label={words.say('form.proof')}
        help={words.say('form.purchaseProofHelp')}
      />
    </>
  );
}

function HandoffBody({ answers }: Bodied) {
  const words = useCancellationWords();

  return (
    <>
      <Picked
        {...pick(answers, 'how')}
        legend={words.say('form.handoffHow')}
        choices={[
          {
            id: 'passed',
            name: words.say('form.handoffPassed'),
            line: words.say('form.handoffPassedLine'),
          },
          {
            id: 'failed',
            name: words.say('form.handoffNo'),
            line: words.say('form.handoffNoLine'),
          },
        ]}
      />
      <WhenFields answers={answers} />
      {answers.form.how === 'failed' && (
        <Written
          answers={answers}
          name="why"
          label={words.say('form.handoffWhy')}
          help={words.say('form.keptHelp')}
        />
      )}
    </>
  );
}

function AcknowledgedBody({ answers }: Bodied) {
  const words = useCancellationWords();

  return (
    <>
      <Picked
        {...pick(answers, 'by')}
        legend={words.say('form.by')}
        choices={(['paddle', 'soirely'] as const).map((id) => ({
          id,
          name: words.say(`origin.${id}`),
        }))}
      />
      <WhenFields answers={answers} />
      <Listed
        answers={answers}
        name="channel"
        label={words.say('form.channel')}
        choices={(['email', 'page', 'letter'] as const).map(
          (id) => [id, words.say(`channel.${id}`)] as const,
        )}
      />
      <Typed answers={answers} name="states" type="date" label={words.say('form.states')} />
      <p className="desk-help">{words.say('acknowledgedHelp')}</p>
    </>
  );
}

function KeptBody({ answers }: Bodied) {
  const words = useCancellationWords();

  return (
    <>
      <Written
        answers={answers}
        name="amount"
        label={words.say('form.kept')}
        help={words.say('form.keptAmountHelp')}
      />
      <Written
        answers={answers}
        name="evidence"
        label={words.say('form.keptEvidence')}
        help={words.say('form.keptHelp')}
      />
    </>
  );
}

function ProofBody({ answers }: Bodied) {
  const words = useCancellationWords();

  return (
    <>
      <p className="desk-help">{words.say('form.proofLine')}</p>
      <Written answers={answers} name="information" label={words.say('form.proofInformation')} />
      <Written
        answers={answers}
        name="request"
        label={words.say('form.proofRequest')}
        help={words.say('form.keptHelp')}
      />
    </>
  );
}

function FollowBody({ answers }: Bodied) {
  const words = useCancellationWords();

  return (
    <>
      <Listed
        answers={answers}
        name="did"
        label={words.say('form.did')}
        choices={(['paddle', 'legal', 'buyer'] as const).map(
          (id) => [id, words.say(`did.${id}`)] as const,
        )}
      />
      <Written
        answers={answers}
        name="keptAt"
        label={words.say('form.whereKept')}
        help={words.say('form.keptHelp')}
      />
    </>
  );
}

function MatchBody({ one, answers }: Bodied) {
  const words = useCancellationWords();
  const { listed, direct } = one.matching;

  return (
    <>
      <p className="desk-help">{words.say('form.matchLine')}</p>
      {one.standing === 'closed' && one.closures[0]?.what === 'mistake' && (
        <p className="desk-help">{words.say('form.matchOpens')}</p>
      )}
      {listed.length > 0 && (
        <Listed
          answers={answers}
          name="which"
          label={words.say('form.which')}
          choices={[
            ...listed.map((each) => [each.key, words.unmatched(each)] as const),
            ...(direct.length === 0 ? [] : [[OTHER_REFUND, words.say('form.whichOther')] as const]),
          ]}
        />
      )}
      {answers.form.which === OTHER_REFUND && (
        <>
          <Picked
            {...pick(answers, 'outcome')}
            legend={words.say('form.outcome')}
            choices={[
              { id: 'refunded', name: words.say('form.outcomeRefunded') },
              { id: 'declined', name: words.say('form.outcomeDeclined') },
            ]}
          />
          <Listed
            answers={answers}
            name="payment"
            label={words.say('form.payment')}
            choices={direct.map(
              (each) =>
                [
                  each.invoiceId,
                  words.say('form.paymentLeft', {
                    number: each.number,
                    day: words.day(each.issued),
                    amount: words.money(each.left, each.currency),
                  }),
                ] as const,
            )}
          />
          <Written
            answers={answers}
            name="adjustment"
            label={words.say('form.adjustment')}
            help={words.say('form.adjustmentHelp')}
          />
          <Written answers={answers} name="amount" label={words.say('form.amount')} />
        </>
      )}
    </>
  );
}

function CloseBody({ one, answers, purchases }: Bodied) {
  const words = useCancellationWords();
  const { legal, reviewedIn, unmatched } = one.closing;
  const { what } = answers.form;
  const country =
    reviewedIn == null
      ? null
      : (new Intl.DisplayNames([words.locale], { type: 'region' }).of(reviewedIn) ?? reviewedIn);

  return (
    <>
      <p className="desk-help">{words.say('form.closeLine')}</p>
      <Picked
        {...pick(answers, 'what')}
        legend={words.say('form.closeWhat')}
        choices={[
          { id: 'late', name: words.say('closed.late'), line: words.say('form.closeLate') },
          {
            id: 'mistake',
            name: words.say('closed.mistake'),
            line: words.say(purchases.length > 1 ? 'form.closeMistakeOthers' : 'form.closeMistake'),
          },
        ]}
      />
      {what === 'mistake' && unmatched.length > 0 && (
        <p className="desk-help">
          {words.say('form.closeUnmatched', { list: words.unmatchedList(unmatched) })}
        </p>
      )}
      {what === 'late' && (
        <Typed
          answers={answers}
          name="lastDay"
          type="date"
          label={words.say('form.lastDay')}
          help={words.say('form.lastDayHelp')}
        />
      )}
      {what === 'late' && legal && (
        <>
          <Written
            answers={answers}
            name="legal"
            label={words.say('form.legal')}
            help={
              country == null
                ? words.say('form.legalNotice')
                : words.say('form.legalCountry', { country })
            }
          />
          <Picked
            {...pick(answers, 'review')}
            legend={words.say('form.review')}
            choices={[
              { id: 'confirms', name: words.say('form.reviewConfirms') },
              { id: 'open', name: words.say('form.reviewOpen') },
            ]}
          />
        </>
      )}
      <Written answers={answers} name="reason" label={words.say('form.reason')} />
      <Written
        answers={answers}
        name="keptAt"
        label={words.say('form.closeKept')}
        help={words.say('form.keptHelp')}
      />
    </>
  );
}

function ReopenBody({ answers }: Bodied) {
  const words = useCancellationWords();

  return (
    <>
      <p className="desk-help">{words.say('form.reopenLine')}</p>
      <Written answers={answers} name="why" label={words.say('form.reopenWhy')} />
      <Written
        answers={answers}
        name="keptAt"
        label={words.say('form.whereKept')}
        help={words.say('form.keptHelp')}
      />
    </>
  );
}

const BODIES: Readonly<Record<CancellationAct, (props: Bodied) => React.JSX.Element>> = {
  sent: SentBody,
  purchase: PurchaseBody,
  handoff: HandoffBody,
  acknowledged: AcknowledgedBody,
  kept: KeptBody,
  proof: ProofBody,
  follow: FollowBody,
  match: MatchBody,
  close: CloseBody,
  reopen: ReopenBody,
};
