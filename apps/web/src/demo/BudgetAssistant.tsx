import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';

import { NAV_AREAS } from '../components/eventSideAreas.ts';
import { Glyph } from '../components/Glyph.tsx';
import { Toast } from '../components/Toast.tsx';
import { Sparkle } from './AssistantPanel.tsx';
import { DemoOnly } from './SingleSignOnParts.tsx';
import { EventsShell } from './EventParts.tsx';
import { EventSidebar } from './EventSidebar.tsx';
import {
  AW,
  DRAFTS_BACK,
  SAMPLE_TODAY,
  lookedAt,
  untilWords,
  workingLine,
} from './assistantPanel.ts';
import { COST_LINES, type CostLine, amounts, categoriesOf, costLine, whole } from './budget.ts';
import {
  ADDED_AT,
  ADDED_MEANWHILE,
  BASIS_NAMES,
  BASIS_UNITS,
  BD,
  type CostAnswer,
  type Draft,
  PAST,
  type PastEvent,
  type Proposed,
  type Raw,
  RAW_COLD,
  RAW_MIXED,
  TWO_COSTS,
  WEDDING_EVENT,
  acceptedOf,
  asCostLine,
  changeOf,
  costAnswer,
  costLineWords,
  countedTotals,
  draftOf,
  everyDiscarded,
  headlineOf,
  historyOf,
  lookedAtHistory,
  movedWords,
  movesNothing,
  pendingOf,
  proposalsOf,
  rateFigure,
  refusedStale,
  sourceWords,
  withFates,
} from './budgetDraft.ts';
import { CLOCKS, sampleEvent } from './events.ts';
import { WEDDING } from './guests.ts';
import { CATEGORY_WORDS } from './vendorsWords.ts';
import './assistantPanel.css';
import './budgetAssistant.css';

const LOCALE = 'en-GB';
const CURRENCY = WEDDING_EVENT.currency;
const ANSWER_MS = 2500;
const AT = (id: string) => `/demo/events/${id}/assistant/budget`;

type Answer =
  | { kind: 'draft' }
  | { kind: 'cost'; cost: CostAnswer }
  | { kind: 'words'; words: readonly string[] };

interface Turn {
  question: string;
  answer: Answer;
  looked: readonly string[];
}

type Credits = 'included' | 'credits' | 'out' | 'outAsk';
type Next = 'answer' | 'notKnown' | 'unmatched' | 'refused' | 'failed';

interface Start {
  budget: readonly CostLine[];
  raws: readonly Raw[];
  past: readonly PastEvent[];
  turns: readonly Turn[];
  draft: Draft | null;
  manage: boolean;
  credits: Credits;
  asking: string | null;
  failed: string | null;
  meanwhile: boolean;
  seesBudget: boolean;
  toast: Toasted | null;
}

interface Toasted {
  words: string;
  ids: readonly string[];
  was: 'accepted' | 'discarded';
}

const ALLOWANCE = { total: 100, included: 12, credits: 240 };

const NOT_KNOWN_LINES = COST_LINES.map((one) =>
  one.id === 'drinks' ? { ...one, rate: null } : one,
);

const NO_DAY_LINES = COST_LINES.filter((one) => one.basis !== 'perDay');

function draftTurn(past: readonly PastEvent[]): Turn {
  return {
    question: BD.draftAsked,
    answer: { kind: 'draft' },
    looked: ['the budget', lookedAtHistory(historyOf(WEDDING_EVENT, past).length)],
  };
}

function costTurn(
  question: string,
  next: Next,
  lines: readonly CostLine[],
  seesBudget = true,
): Turn {
  if (!seesBudget)
    return { question, answer: { kind: 'words', words: [BD.cannotSee] }, looked: [] };
  if (next === 'unmatched')
    return { question, answer: { kind: 'words', words: [BD.unmatched] }, looked: ['the budget'] };
  if (next === 'refused')
    return {
      question,
      answer: { kind: 'words', words: [BD.couldNotCost, BD.overLimit] },
      looked: ['the budget'],
    };
  const days = /day/iu.test(question);
  const cost = days
    ? costAnswer('days', 1, lines)
    : costAnswer('guests', 20, next === 'notKnown' ? NOT_KNOWN_LINES : lines);

  return { question, answer: { kind: 'cost', cost }, looked: ['the budget'] };
}

const Q_GUESTS = BD.costChips[0];
const Q_REMOVE = 'What if 10 guests drop out?';
const Q_HUGE = 'What would 200,000 more guests cost?';

function mixedDraft(): Draft {
  return draftOf(proposalsOf(RAW_MIXED, TWO_COSTS, WEDDING_EVENT, PAST));
}

const BASE: Start = {
  budget: TWO_COSTS,
  raws: RAW_MIXED,
  past: PAST,
  turns: [],
  draft: null,
  manage: true,
  credits: 'included',
  asking: null,
  failed: null,
  meanwhile: false,
  seesBudget: true,
  toast: null,
};

const idOf = (draft: Draft, name: string) => draft.lines.find((one) => one.name === name)?.id ?? '';

export const BUDGET_ASSIST_STATES = {
  ready: 'Ready: the Draft chip, the cost chips, 12 of 100 included drafts left',
  credits: 'Ready, past the included drafts: A draft costs 13 credits · 240 credits left',
  drafting: 'Drafting: Working… with its duration',
  cold_start: 'Cold start: an empty budget, no past budgets, every rate A guess',
  mixed: 'Drafted: history and guesses beside a budget with 2 costs, 3 left out',
  partly_accepted: 'Partly accepted: Main course added, the Undo toast up',
  all_discarded: 'All discarded: Discarded. Nothing was added to the budget.',
  all_left_out: 'Every line left out: only the list, no Accept',
  one_draft: 'A second draft asked for while lines are pending: refused, nothing charged',
  stale: 'Stale: the budget changed, the pending lines refused, Draft again',
  no_manage: 'Read only: Explains only, no Draft chip, cost questions answered',
  out_of_credits: 'Out of credits: Questions only, Add credits (billing.manage)',
  out_of_credits_ask: 'Out of credits: Questions only, Ask an owner',
  draft_failed: 'A draft that failed: the question kept, Try again, nothing charged',
  cost_answered: 'A cost question: 20 more guests, Asked as and What it used',
  cost_days: 'A cost question: one more day, Per day',
  cost_no_change: 'A cost question that moves nothing: one more day, no Per day cost, No change',
  cost_not_known: 'A cost question with an unpriced cost: At least, full cost not known',
  cost_unmatched: 'A change it cannot cost: no figure, nothing charged',
  cost_refused: 'A change sc-86 refuses (422): I could not cost that change, with the limit',
  cost_working: 'A cost question working',
  cost_no_read: 'A cost question with no budget.read, asked in Guests',
} as const;

export type BudgetAssistState = keyof typeof BUDGET_ASSIST_STATES;

function startOf(state: string | null): Start {
  switch (state as BudgetAssistState) {
    case 'credits':
      return { ...BASE, credits: 'credits' };
    case 'drafting':
      return { ...BASE, asking: BD.draftAsked };
    case 'cold_start':
      return {
        ...BASE,
        budget: [],
        raws: RAW_COLD,
        past: [],
        turns: [draftTurn([])],
        draft: draftOf(proposalsOf(RAW_COLD, [], WEDDING_EVENT, [])),
      };
    case 'mixed':
      return { ...BASE, turns: [draftTurn(PAST)], draft: mixedDraft() };
    case 'partly_accepted': {
      const draft = mixedDraft();
      const id = idOf(draft, 'Main course');
      return {
        ...BASE,
        turns: [draftTurn(PAST)],
        draft: withFates(draft, [id], 'accepted'),
        toast: { words: BD.toastOne('Main course'), ids: [id], was: 'accepted' },
      };
    }
    case 'all_discarded': {
      const draft = mixedDraft();
      return {
        ...BASE,
        turns: [draftTurn(PAST)],
        draft: withFates(
          draft,
          draft.lines.map((one) => one.id),
          'discarded',
        ),
      };
    }
    case 'all_left_out': {
      const budget = [...TWO_COSTS, ...mixedDraft().lines.map(asCostLine)];
      return {
        ...BASE,
        budget,
        turns: [draftTurn(PAST)],
        draft: draftOf(proposalsOf(RAW_MIXED, budget, WEDDING_EVENT, PAST)),
      };
    }
    case 'one_draft':
      return {
        ...BASE,
        turns: [
          draftTurn(PAST),
          {
            question: 'Draft the flowers as well.',
            answer: { kind: 'words', words: [BD.oneDraft] },
            looked: [],
          },
        ],
        draft: mixedDraft(),
      };
    case 'stale': {
      const draft = mixedDraft();
      return {
        ...BASE,
        budget: [...TWO_COSTS, ADDED_MEANWHILE],
        turns: [draftTurn(PAST)],
        draft: refusedStale(withFates(draft, [idOf(draft, 'Main course')], 'accepted')),
      };
    }
    case 'no_manage':
      return { ...BASE, manage: false };
    case 'out_of_credits':
      return { ...BASE, credits: 'out' };
    case 'out_of_credits_ask':
      return { ...BASE, credits: 'outAsk' };
    case 'draft_failed':
      return { ...BASE, failed: BD.draftAsked };
    case 'cost_answered':
      return { ...BASE, budget: COST_LINES, turns: [costTurn(Q_GUESTS, 'answer', COST_LINES)] };
    case 'cost_days':
      return {
        ...BASE,
        budget: COST_LINES,
        turns: [costTurn(BD.costChips[1], 'answer', COST_LINES)],
      };
    case 'cost_no_change':
      return {
        ...BASE,
        budget: NO_DAY_LINES,
        turns: [costTurn(BD.costChips[1], 'answer', NO_DAY_LINES)],
      };
    case 'cost_not_known':
      return {
        ...BASE,
        budget: NOT_KNOWN_LINES,
        turns: [costTurn(Q_GUESTS, 'notKnown', NOT_KNOWN_LINES)],
      };
    case 'cost_unmatched':
      return { ...BASE, budget: COST_LINES, turns: [costTurn(Q_REMOVE, 'unmatched', COST_LINES)] };
    case 'cost_refused':
      return { ...BASE, budget: COST_LINES, turns: [costTurn(Q_HUGE, 'refused', COST_LINES)] };
    case 'cost_working':
      return { ...BASE, budget: COST_LINES, asking: Q_GUESTS };
    case 'cost_no_read':
      return {
        ...BASE,
        manage: false,
        seesBudget: false,
        turns: [costTurn(Q_GUESTS, 'answer', COST_LINES, false)],
      };
    default:
      return BASE;
  }
}

function SourceMark({ line }: { line: Proposed }) {
  const words = sourceWords(line, CURRENCY);
  const guess = line.source.kind === 'guess';

  return (
    <div className="bx-source">
      <span className={guess ? 'bx-ring is-guess' : 'bx-ring'} aria-hidden="true" />
      <div>
        <p className={guess ? 'bx-source-words is-guess' : 'bx-source-words'}>{words.source}</p>
        {words.detail != null && <p className="bx-detail">{words.detail}</p>}
      </div>
    </div>
  );
}

function Rate({ line }: { line: Proposed }) {
  const unit = BASIS_UNITS[line.basis];

  return (
    <p className="bx-rate">
      <span className="bx-rate-figure">{rateFigure(line.rate, CURRENCY)}</span>
      {unit !== '' && <span className="bx-rate-unit">{unit}</span>}
    </p>
  );
}

interface CardActions {
  accept: (ids: readonly string[]) => void;
  discard: (ids: readonly string[]) => void;
  undo: () => void;
  again: () => void;
  undoable: readonly string[];
  manage: boolean;
  againLine: string | null;
}

function DraftCard({ draft, act }: { draft: Draft; act: CardActions }) {
  const pending = pendingOf(draft);

  if (everyDiscarded(draft)) return <p className="bx-collapsed">{BD.allDiscarded}</p>;

  return (
    <div className="bx-card">
      {draft.lines.length > 0 && (
        <>
          <p>{BD.draftIntro(draft.lines.length)}</p>
          <p className="bx-no-total">{BD.noTotal}</p>
        </>
      )}
      {draft.stale && (
        <div className="bx-stale" role="status">
          <Glyph name="alert" size={18} weight={2.2} />
          <p>
            {BD.stale} {ADDED_MEANWHILE.name} was added at {ADDED_AT}.
          </p>
        </div>
      )}
      {draft.lines.length > 0 && (
        <ul className="bx-lines">
          {draft.lines.map((line) => {
            const fate = draft.fates[line.id];
            return (
              <li key={line.id} className={`bx-line is-${fate ?? 'pending'}`}>
                <div className="bx-line-top">
                  <div className="bx-line-name">
                    <p className="bx-name">{line.name}</p>
                    <p className="bx-meta">
                      {CATEGORY_WORDS[line.category]} · {BASIS_NAMES[line.basis]}
                    </p>
                  </div>
                  {fate !== 'discarded' && <Rate line={line} />}
                </div>
                {fate === 'pending' && (
                  <>
                    <SourceMark line={line} />
                    <div className="bx-line-acts">
                      <button
                        type="button"
                        className="ap-pill is-secondary bx-small"
                        onClick={() => act.accept([line.id])}
                      >
                        {BD.accept}
                        <span className="visually-hidden"> {line.name}</span>
                      </button>
                      <button
                        type="button"
                        className="ap-text"
                        onClick={() => act.discard([line.id])}
                      >
                        {BD.discard}
                        <span className="visually-hidden"> {line.name}</span>
                      </button>
                    </div>
                  </>
                )}
                {fate === 'accepted' && (
                  <div className="bx-done">
                    <Glyph name="tick" size={18} weight={2.4} />
                    <p>{BD.added}</p>
                    {act.undoable.includes(line.id) && (
                      <button type="button" className="ap-text" onClick={act.undo}>
                        {BD.undo}
                        <span className="visually-hidden"> {line.name}</span>
                      </button>
                    )}
                  </div>
                )}
                {fate === 'discarded' && (
                  <div className="bx-done is-quiet">
                    <p>{BD.discardedLine}</p>
                    {act.undoable.includes(line.id) && (
                      <button type="button" className="ap-text" onClick={act.undo}>
                        {BD.undo}
                        <span className="visually-hidden"> {line.name}</span>
                      </button>
                    )}
                  </div>
                )}
                {fate === 'refused' && (
                  <div className="bx-refused">
                    <span className="bx-ring is-guess" aria-hidden="true" />
                    <p>{BD.notAdded}</p>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {draft.leftOut.length > 0 && (
        <ul className="bx-left-out">
          {draft.leftOut.map((one) => (
            <li key={one.name}>{BD.leftOut(one.name, one.reason)}</li>
          ))}
        </ul>
      )}
      {pending.length > 0 && !draft.stale && (
        <div className="bx-card-acts">
          <button
            type="button"
            className="ap-pill is-primary"
            onClick={() => act.accept(pending.map((one) => one.id))}
          >
            {BD.acceptAll(pending.length)}
          </button>
          <button
            type="button"
            className="ap-pill is-secondary"
            onClick={() => act.discard(pending.map((one) => one.id))}
          >
            {BD.discard}
          </button>
        </div>
      )}
      {draft.stale && act.manage && (
        <div className="bx-again">
          <button type="button" className="ap-pill is-secondary" onClick={act.again}>
            {BD.draftAgain}
          </button>
          {act.againLine != null && <p className="bx-detail">{act.againLine}</p>}
        </div>
      )}
    </div>
  );
}

function CostCard({ cost }: { cost: CostAnswer }) {
  const still = movesNothing(cost);

  return (
    <div className="bx-card">
      <p>{BD.figuresOurs}</p>
      <div className="bx-headline">
        {!still && (
          <span className="bx-up" aria-hidden="true">
            ▲
          </span>
        )}
        <p>
          <span className="bx-headline-figure">{headlineOf(cost, CURRENCY)}</span>
          {!still && <span className="bx-detail"> · {cost.lands}</span>}
        </p>
      </div>
      <p className="bx-asked">
        <span className="bx-label">{BD.askedAs}</span> {cost.askedAs}
      </p>
      {still ? (
        <p className="bx-detail">{BD.nothingPer[cost.kind]}</p>
      ) : (
        <>
          <p className="bx-label">{BD.whatItUsed}</p>
          <ul className="bx-used">
            {cost.answer.moved.map((one) => (
              <li key={one.name}>
                <div>
                  <p className="bx-name">{one.name}</p>
                  <p className="bx-meta">{movedWords(cost, one, CURRENCY)}</p>
                </div>
                <p className="bx-delta">{changeOf(one, CURRENCY)}</p>
              </li>
            ))}
            {cost.answer.unknown.map((name) => (
              <li key={name}>
                <div>
                  <p className="bx-name">{name}</p>
                  <p className="bx-meta">{BD.notPricedYet}</p>
                </div>
                <p className="bx-unknown">
                  <span className="bx-ring is-unknown" aria-hidden="true" />
                  {BD.notKnown}
                </p>
              </li>
            ))}
          </ul>
          <p className="bx-detail">{BD.unmovedAbsent}</p>
        </>
      )}
    </div>
  );
}

function BudgetRow({ line, tag, pending }: { line: CostLine; tag: ReactNode; pending: boolean }) {
  return (
    <li className={pending ? 'bx-row is-pending' : 'bx-row'}>
      <div className="bx-row-words">
        <p className="bx-name">{line.name}</p>
        <p className="bx-meta">{costLine(line)}</p>
        {tag}
      </div>
      <p className={pending ? 'bx-amount is-not' : 'bx-amount'}>
        {pending ? BD.notCounted : whole(amounts(line).settled)}
      </p>
    </li>
  );
}

function BudgetBody({
  budget,
  draft,
  fromAssistant,
  act,
}: {
  budget: readonly CostLine[];
  draft: Draft | null;
  fromAssistant: readonly string[];
  act: CardActions;
}) {
  const pending = pendingOf(draft);
  const accepted = acceptedOf(draft).map(asCostLine);
  const all = [...budget, ...accepted, ...pending.map(asCostLine)];
  const counted = countedTotals(budget, draft);
  const pendingIds = new Set(pending.map((one) => one.id));
  const acceptedIds = new Set(accepted.map((one) => one.id));

  return (
    <>
      {pending.length > 0 && !(draft?.stale ?? false) && (
        <div className="bx-banner">
          <Sparkle />
          <p>{BD.banner(pending.length)}</p>
          <button
            type="button"
            className="ap-pill is-primary"
            onClick={() => act.accept(pending.map((one) => one.id))}
          >
            {BD.acceptAll(pending.length)}
          </button>
          <button
            type="button"
            className="ap-pill is-secondary"
            onClick={() => act.discard(pending.map((one) => one.id))}
          >
            {BD.discard}
          </button>
        </div>
      )}
      <section className="bx-will" aria-label={BD.willCost}>
        <p className="bx-label">{BD.willCost}</p>
        <p className="bx-will-figure">{whole(counted.settled)}</p>
        <p className="bx-meta">
          {BD.settled} · {whole(counted.ifAll)} {BD.ifAllCome}
        </p>
      </section>
      {all.length === 0 ? (
        <p className="bx-empty">No costs yet.</p>
      ) : (
        categoriesOf(all).map((category) => {
          const lines = all.filter((one) => one.category === category);
          const sum = countedTotals(
            lines.filter((one) => !pendingIds.has(one.id) && !acceptedIds.has(one.id)),
            draft == null
              ? null
              : { ...draft, lines: draft.lines.filter((one) => one.category === category) },
          );
          return (
            <section key={category} className="bx-category">
              <h2 className="bx-category-head">
                <span>{CATEGORY_WORDS[category]}</span>
                <span className="bx-amount">{whole(sum.settled)}</span>
              </h2>
              <ul className="bx-rows">
                {lines.map((line) => (
                  <BudgetRow
                    key={line.id}
                    line={line}
                    pending={pendingIds.has(line.id)}
                    tag={
                      pendingIds.has(line.id) ? (
                        <p className="bx-tag is-pending">{BD.proposedTag}</p>
                      ) : acceptedIds.has(line.id) || fromAssistant.includes(line.id) ? (
                        <p className="bx-tag">
                          <Sparkle size={14} />
                          {BD.byAssistant}
                        </p>
                      ) : line.id === ADDED_MEANWHILE.id && (draft?.stale ?? false) ? (
                        <p className="bx-tag">{BD.addedAfter(ADDED_AT)}</p>
                      ) : null
                    }
                  />
                ))}
              </ul>
            </section>
          );
        })
      )}
    </>
  );
}

/** sc-108: the Budget area with the assistant beside it; it drafts lines with bases, and costs a question through sc-86's what-if. */
export function BudgetAssistant() {
  const { id = WEDDING } = useParams();
  const [params] = useSearchParams();
  const state = params.get('state');
  const event = sampleEvent(id) ?? sampleEvent(WEDDING);

  if (event == null) return null;

  return (
    <BudgetAssistantBody
      key={state ?? ''}
      eventId={event.id}
      eventName={event.name}
      state={state}
    />
  );
}

function BudgetAssistantBody({
  eventId,
  eventName,
  state,
}: {
  eventId: string;
  eventName: string;
  state: string | null;
}) {
  const [start] = useState(() => startOf(state));
  const event = sampleEvent(eventId);
  const [open, setOpen] = useState(true);
  const [budget, setBudget] = useState(start.budget);
  const [turns, setTurns] = useState(start.turns);
  const [draft, setDraft] = useState(start.draft);
  const [asking, setAsking] = useState(start.asking);
  const [failed, setFailed] = useState(start.failed);
  const [typed, setTyped] = useState(start.failed ?? '');
  const [elapsed, setElapsed] = useState(state === 'drafting' || state === 'cost_working' ? 4 : 0);
  const [frozen] = useState(state === 'drafting' || state === 'cost_working');
  const [toast, setToast] = useState(start.toast);
  const [allowance, setAllowance] = useState(
    start.credits === 'credits' ? { ...ALLOWANCE, included: 0 } : ALLOWANCE,
  );
  const [meanwhile, setMeanwhile] = useState(start.meanwhile);
  const [next, setNext] = useState<Next>('answer');
  const [draftFails, setDraftFails] = useState(false);
  const [asked, setAsked] = useState(false);
  const [drafts, setDrafts] = useState(0);
  const [fromAssistant, setFromAssistant] = useState<readonly string[]>([]);
  const input = useRef<HTMLTextAreaElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const noticeId = useId();
  const out = start.credits === 'out' || start.credits === 'outAsk';
  const pending = pendingOf(draft);
  const canDraft = start.manage && !out && pending.length === 0;

  const answer = useRef<(question: string) => void>(() => undefined);
  useEffect(() => {
    answer.current = (question: string) => {
      setAsking(null);
      setElapsed(0);
      const isDraft = /draft/iu.test(question);
      if (isDraft ? draftFails : next === 'failed') {
        setFailed(question);
        setTyped(question);
        return;
      }
      if (isDraft) {
        const kept = budgetWithAccepted();
        setFromAssistant((now) => [...now, ...acceptedOf(draft).map((one) => one.id)]);
        setBudget(kept);
        setDrafts((now) => now + 1);
        setDraft(
          draftOf(proposalsOf(start.raws, kept, WEDDING_EVENT, start.past, `d${drafts + 1}-`)),
        );
        setTurns((now) => [...now, draftTurn(start.past)]);
        setAllowance((now) =>
          now.included > 0
            ? { ...now, included: now.included - 1 }
            : { ...now, credits: now.credits - 13 },
        );
        return;
      }
      setTurns((now) => [...now, costTurn(question, next, budgetWithAccepted(), start.seesBudget)]);
    };
  });

  useEffect(() => {
    if (asking == null || frozen) return;
    const tick = setInterval(() => setElapsed((now) => now + 1), 1000);
    const done = setTimeout(() => answer.current(asking), ANSWER_MS);

    return () => {
      clearInterval(tick);
      clearTimeout(done);
    };
  }, [asking, frozen]);

  function budgetWithAccepted(): CostLine[] {
    return [...budget, ...acceptedOf(draft).map(asCostLine)];
  }

  const ask = (question: string) => {
    const words = question.trim();
    if (words === '' || asking != null) return;
    setFailed(null);
    setTyped('');
    if (/draft/iu.test(words)) {
      if (!start.manage || out) {
        setTurns((now) => [
          ...now,
          {
            question: words,
            answer: {
              kind: 'words',
              words: [
                out ? AW.draftingOff(untilWords(DRAFTS_BACK, SAMPLE_TODAY, LOCALE)) : BD.noManage,
              ],
            },
            looked: [],
          },
        ]);
        return;
      }
      if (pending.length > 0) {
        setTurns((now) => [
          ...now,
          { question: words, answer: { kind: 'words', words: [BD.oneDraft] }, looked: [] },
        ]);
        return;
      }
    }
    setAsking(words);
  };

  const accept = (ids: readonly string[]) => {
    if (draft == null) return;
    if (meanwhile) {
      setBudget((now) =>
        now.some((one) => one.id === ADDED_MEANWHILE.id) ? now : [...now, ADDED_MEANWHILE],
      );
      setDraft(refusedStale(draft));
      setToast(null);
      return;
    }
    setDraft(withFates(draft, ids, 'accepted'));
    const first = draft.lines.find((one) => one.id === ids[0]);
    setToast({
      words: ids.length === 1 && first != null ? BD.toastOne(first.name) : BD.toastMany(ids.length),
      ids,
      was: 'accepted',
    });
  };

  const discard = (ids: readonly string[]) => {
    if (draft == null) return;
    setDraft(withFates(draft, ids, 'discarded'));
    setToast({ words: BD.toastDiscarded, ids, was: 'discarded' });
  };

  const undo = () => {
    if (draft == null || toast == null) return;
    setDraft(withFates(draft, toast.ids, 'pending'));
    setToast(null);
  };

  const again = () => {
    setMeanwhile(false);
    setAsking(BD.draftAsked);
  };

  const restart = () => {
    setBudget(budgetWithAccepted());
    setFromAssistant([]);
    setTurns([]);
    setDraft(null);
    setToast(null);
    setFailed(null);
    setAsking(null);
    setTyped('');
    requestAnimationFrame(() => input.current?.focus());
  };

  const act: CardActions = {
    accept,
    discard,
    undo,
    again,
    undoable: toast?.ids ?? [],
    manage: start.manage && !out,
    againLine: costLineWords(allowance).replace(` ${BD.questionsFree}`, ''),
  };

  const working = asking == null ? null : (workingLine(elapsed, LOCALE) ?? AW.working(''));
  const status = !start.manage ? BD.explainsOnlyStatus : out ? BD.questionsOnly : null;
  const area = start.seesBudget ? 'budget' : 'guests';
  const areaName = start.seesBudget ? 'Budget' : 'Guests';

  if (event == null) return null;

  return (
    <EventsShell
      renderSide={(tell, covered) => (
        <EventSidebar
          event={event}
          area={area}
          now={CLOCKS.rest}
          tell={tell}
          inert={covered}
          places={{
            areas: NAV_AREAS,
            on: area,
            pathOf: (one) => `/demo/events/${eventId}/assistant?area=${one}`,
          }}
        />
      )}
      renderAside={(tell, covered) =>
        open ? (
          <aside className="ap" aria-labelledby={titleId} inert={covered}>
            <header className="ap-head">
              <span className="ap-mark" aria-hidden="true">
                <Sparkle size={20} />
              </span>
              <div className="ap-titles">
                <h2 id={titleId} className="ap-title">
                  {AW.assistant}
                </h2>
                <p className="ap-knows">{AW.knows(eventName, areaName)}</p>
              </div>
              {(turns.length > 0 || draft != null) && (
                <button type="button" className="ap-text" onClick={restart}>
                  {AW.startAgain}
                </button>
              )}
              <button
                type="button"
                className="ap-close"
                aria-label={AW.close}
                onClick={() => {
                  setOpen(false);
                  requestAnimationFrame(() => button.current?.focus());
                }}
              >
                <Glyph name="clear" size={20} weight={2.2} />
              </button>
            </header>
            <div className="ap-body">
              <p className="ap-ai">
                <Glyph name="info" size={18} weight={2.2} />
                <span>{AW.aiLine}</span>
              </p>
              {status != null && <p className="bx-status">{status}</p>}
              {!start.manage && (
                <p className="ap-explains">
                  {BD.explainsOnly} {start.seesBudget && BD.noManage}
                </p>
              )}
              {start.manage && out && (
                <div className="ap-credits">
                  <p>{AW.draftingOff(untilWords(DRAFTS_BACK, SAMPLE_TODAY, LOCALE))}</p>
                  {start.credits === 'out' ? (
                    <button
                      type="button"
                      className="ap-pill is-secondary"
                      onClick={() => tell('Plan and billing has its own design.')}
                    >
                      {AW.addCredits}
                    </button>
                  ) : asked ? (
                    <p className="ap-sent" role="status">
                      <Glyph name="tick" size={18} weight={2.4} />
                      <span>{AW.ownerSent(1)}</span>
                    </p>
                  ) : (
                    <button
                      type="button"
                      className="ap-pill is-secondary"
                      onClick={() => setAsked(true)}
                    >
                      {AW.askOwner}
                    </button>
                  )}
                </div>
              )}
              <ol className="ap-talk" aria-label={AW.assistant}>
                {turns.map((turn, at) => (
                  <li key={at} className="ap-turn">
                    <p className="ap-question">
                      <span className="visually-hidden">{AW.you}: </span>
                      {turn.question}
                    </p>
                    <div className="ap-answer bx-answer">
                      <span className="visually-hidden">{AW.answer}: </span>
                      {turn.answer.kind === 'words' &&
                        turn.answer.words.map((words) => <p key={words}>{words}</p>)}
                      {turn.answer.kind === 'cost' && <CostCard cost={turn.answer.cost} />}
                      {turn.answer.kind === 'draft' && draft != null && (
                        <DraftCard draft={draft} act={act} />
                      )}
                      <p className="ap-looked">
                        <span className="ap-looked-label">{AW.lookedAt}</span>{' '}
                        {lookedAt(turn.looked).join(' · ')}
                      </p>
                    </div>
                  </li>
                ))}
                {asking != null && (
                  <li className="ap-turn">
                    <p className="ap-question">
                      <span className="visually-hidden">{AW.you}: </span>
                      {asking}
                    </p>
                    <p className="ap-working">
                      <span className="ap-dots" aria-hidden="true">
                        <span />
                        <span />
                        <span />
                      </span>
                      {working}
                    </p>
                  </li>
                )}
              </ol>
            </div>
            <footer className="ap-foot">
              {failed != null && (
                <div id={noticeId} className="ap-notice" role="status">
                  <Glyph name="alert" size={18} weight={2.2} />
                  <p>{AW.failed}</p>
                  <button
                    type="button"
                    className="ap-pill is-secondary"
                    onClick={() => ask(typed === '' ? failed : typed)}
                  >
                    {AW.tryAgain}
                  </button>
                </div>
              )}
              <div className="bx-chips">
                {start.manage && (pending.length === 0 || out) && (
                  <button
                    type="button"
                    className="bx-chip"
                    disabled={!canDraft || asking != null}
                    onClick={() => ask(BD.draftAsked)}
                  >
                    <Sparkle size={14} />
                    {BD.draftChip}
                  </button>
                )}
                {BD.costChips.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    className="bx-chip"
                    disabled={asking != null}
                    onClick={() => ask(chip)}
                  >
                    {chip}
                  </button>
                ))}
              </div>
              <form
                className="ap-form"
                onSubmit={(submitted) => {
                  submitted.preventDefault();
                  ask(typed);
                }}
              >
                <textarea
                  ref={input}
                  className="ap-input"
                  aria-label={AW.input}
                  placeholder={AW.input}
                  rows={2}
                  value={typed}
                  aria-describedby={failed != null ? noticeId : undefined}
                  onChange={(changed) => setTyped(changed.target.value)}
                  onKeyDown={(key) => {
                    if (key.key === 'Enter' && !key.shiftKey) {
                      key.preventDefault();
                      ask(typed);
                    }
                  }}
                />
                <button
                  type="submit"
                  className="ap-pill is-primary"
                  disabled={typed.trim() === '' || asking != null}
                >
                  {AW.ask}
                </button>
              </form>
              {start.manage && !out && <p className="bx-price">{costLineWords(allowance)}</p>}
              <DemoOnly>
                <label className="ap-demo">
                  <span>The next cost answer</span>
                  <select
                    value={next}
                    onChange={(changed) => setNext(changed.target.value as Next)}
                  >
                    <option value="answer">sc-86 answers</option>
                    <option value="notKnown">A cost it moves has no price</option>
                    <option value="unmatched">A change sc-86 does not take</option>
                    <option value="refused">sc-86 refuses it (422)</option>
                    <option value="failed">The turn fails</option>
                  </select>
                </label>
                <label className="ap-demo">
                  <input
                    type="checkbox"
                    checked={draftFails}
                    onChange={(changed) => setDraftFails(changed.target.checked)}
                  />
                  <span>The next draft fails</span>
                </label>
                <label className="ap-demo">
                  <input
                    type="checkbox"
                    checked={meanwhile}
                    onChange={(changed) => setMeanwhile(changed.target.checked)}
                  />
                  <span>Someone else changes the budget before the next Accept</span>
                </label>
              </DemoOnly>
            </footer>
          </aside>
        ) : null
      }
    >
      {() => (
        <div className="desk-page ev-page">
          <div className="ev-wide">
            <div className="ev-crumb-row">
              <nav className="ev-crumb" aria-label="Breadcrumb">
                <ol>
                  <li className="ev-crumb-part">
                    <Link to="/demo/events">Events</Link>
                  </li>
                  <li className="ev-crumb-part">
                    <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
                    <Link className="ev-crumb-name" to={`/demo/events/${eventId}`}>
                      {eventName}
                    </Link>
                  </li>
                  <li className="ev-crumb-part" aria-current="page">
                    <Glyph name="chevron" size={15} weight={2.4} className="desk-chevron" />
                    <span className="ev-crumb-name">{areaName}</span>
                  </li>
                </ol>
              </nav>
              <button
                ref={button}
                type="button"
                className="ap-button"
                aria-expanded={open}
                onClick={() => setOpen(!open)}
              >
                <Sparkle />
                {AW.assistant}
              </button>
            </div>
            <header className="gs-top ap-area-top">
              <h1 className="gs-title">{areaName}</h1>
            </header>
            {start.seesBudget ? (
              <BudgetBody budget={budget} draft={draft} fromAssistant={fromAssistant} act={act} />
            ) : (
              <div className="ap-stand-in">
                <p>Guests’ own page is its own story’s design. This state shows the panel only.</p>
              </div>
            )}
          </div>
          {toast != null && (
            <Toast
              key={toast.words + toast.ids.join()}
              words={toast.words}
              counted={{ said: BD.undoOpen }}
              onUndo={undo}
              onClose={() => setToast(null)}
            />
          )}
        </div>
      )}
    </EventsShell>
  );
}

export const BUDGET_ASSIST_PAGES: readonly {
  name: string;
  states: readonly { to: string; name: string }[];
}[] = [
  {
    name: 'The assistant drafts a budget and costs a question (sc-108) · 1280 × 800',
    states: (Object.keys(BUDGET_ASSIST_STATES) as BudgetAssistState[]).map((state) => ({
      to: `${AT(WEDDING)}?state=${state}`,
      name: `${BUDGET_ASSIST_STATES[state]} (${state})`,
    })),
  },
];
