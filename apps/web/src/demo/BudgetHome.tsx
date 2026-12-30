import {
  type ReactNode,
  type RefObject,
  createRef,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import {
  CardStep,
  Field,
  Mark,
  OnCard,
  RowWords,
  Says,
  TextAction,
  type Tell,
} from '../components/SettingsParts.tsx';
import {
  type CostLine,
  type Payment,
  CURRENCY,
  PAYMENTS,
  cldrMoney,
  QUOTES,
  costLine,
  dueList,
  LOCALE,
  lineState,
  onlyErased,
  money,
  overdue,
  owed,
  plan,
  rateWords,
  shortDay,
  TODAY,
  whole,
  wholeRange,
  figureLine,
} from './budget.ts';
import {
  type Heads,
  CEILING_KEYS,
  categoryCeilingsLine,
  ceilingName,
  ceilingOf,
  ceilingProblem,
  ceilingsOf,
  fieldsWrong,
  headsOf,
  lineAmounts,
  isStaffErased,
  linesOf,
  markupProblem,
  minorOf,
  noteProblem,
  priceProblem,
  rateProblem,
  STAFF_LINE,
  STAFF_REFUSED,
  STAFF_REMOVED,
  whatProblem,
  removedWords,
  LAST_REMOVED,
  REMOVED_EMPTYING,
  REMOVED_FILLING,
  REMOVED_LIVE,
  UNDO_REFUSED,
  type UndoRefusal,
  undoRefusalOf,
  sumLines,
  WELCOME_DRINKS,
  type Markups,
  MARKUPS,
  NO_MARKUPS,
  withoutChoice,
  shareOf,
  PLANNING_FEE,
  FEE_LINE,
  FEE_MARKUPS,
  FEE_STATES,
  plainLines,
  chargedOf,
  marginOf,
  markupWords,
  upperLiveWords,
} from './budgetHome.ts';
import {
  MENU_LINE_ID,
  MW,
  canSetCost,
  figuresOf,
  menuLineOf,
  MENU_SAMPLES,
  perHeadHint,
} from './menuLine.ts';
import { MenuLine } from './MenuLine.tsx';
import { STAFF_OPENED, StaffLine } from './StaffLine.tsx';
import { ERASED_BOOK, ERASED_ONLY_BOOK, erasedPayerNames, served } from './payers.ts';
import { toMinor } from '../routes/app/events/payersArea.ts';
import { STAFF_ERASED } from './staffingErased.ts';
import {
  type SwitchRefusal,
  EMPTIED_AFTER_MS,
  SWITCH_DONE,
  SWITCH_EMPTYING,
  SWITCH_OPENED,
  SWM,
  canSwitch,
  onlyPerHeadCatering,
  rateOf,
  switchLinesOf,
  switchedOf,
} from './switchToMenu.ts';
import { SwitchAction, SwitchFromAdd } from './SwitchToMenu.tsx';
import { STAFF_RATES_WORDS as SW } from './staffRatesWords.ts';
import {
  AlertInset,
  Amount,
  Block,
  BudgetCard,
  BudgetDialog,
  BudgetLoading,
  BudgetRow,
  BudgetShell,
  CardLink,
  CardPairs,
  CardStrong,
  CategoryHead,
  Columns,
  DashedMark,
  Figure,
  GlassTags,
  LiveLine,
  MarkWord,
  MoneyField,
  NotLiveStrip,
  OpenMark,
  Opened,
  OpenedFixedLine,
  PageTitle,
  ReadOnlyLine,
  RingMark,
  Rows,
  StateTag,
  UndoBar,
  stateWord,
} from './BudgetParts.tsx';
import {
  type CeilingKey,
  MARGIN,
  PAYERS,
  budgetAt,
  ceilingSentence,
  noPayer,
  planOf,
} from './budgetSample.ts';
import { BUDGET_WORDS as W } from './budgetWords.ts';
import { PLAN_WORDS } from './planWords.ts';
import { PlanLockCard } from './PlanLock.tsx';
import { freeLockOf } from './planLock.ts';
import { type SampleEvent } from './events.ts';
import { typedAmount } from './quotes.ts';
import { coursesAt } from './menuCourses.ts';
import { TEMPLATE_LIST_WORDS as TLW } from './templateListWords.ts';
import { SaveTemplateDialog } from './Templates.tsx';
import { type Category, LONGEST_EVENT_NAME, ONE_WORD_EVENT_NAME } from './vendors.ts';
import { CATEGORY_WORDS } from './vendorsWords.ts';
import './budgetHome.css';

const BUSY_MS = 900;

const VENDOR: Record<string, { name: string; category: string; contact: string }> = {
  v3: { name: 'Bloom & Co', category: 'Flowers', contact: 'Ngozi Eze' },
  v4: { name: 'Savour Kitchen', category: 'Catering', contact: 'Kofi Mensah' },
  v5: { name: 'The Landmark', category: 'Venue', contact: 'Priya Shah' },
  v6: { name: 'Lens & Light', category: 'Photography', contact: 'Marco Rossi' },
};

const vendorName = (id: string): string => VENDOR[id]?.name ?? id;

const FIRST_KNOWS =
  '96 guests have said yes and the event runs 3 days, Thursday, Nov 5 to Saturday, Nov 7. There is no seating plan yet. Each cost you add takes its quantity from these, so nobody types a count in.';

type Dialog = 'addCost' | 'ceiling' | 'markup' | 'dueNow' | 'save' | null;

interface Removed {
  line: CostLine;
  index: number;
  words: string;
  refuse?: UndoRefusal;
  refused?: boolean;
  fresh?: boolean;
  switched?: { refuse: SwitchRefusal | null };
}

function dialogOf(state: string): Dialog {
  if (state === 'staff_add_cost' || state === 'staff_add_cost_picked') return 'addCost';
  if (state.startsWith('add_cost') && state !== 'add_cost_added') return 'addCost';
  if (state.startsWith('markup')) return 'markup';
  if (state.startsWith('due_')) return 'dueNow';
  if (state.startsWith('save_')) return 'save';
  if (
    ['ceiling_set', 'ceiling_change', 'ceiling_negative', 'ceiling_currency'].includes(state) ||
    ['ceiling_nan', 'ceiling_decimals', 'ceiling_saving', 'ceiling_refused'].includes(state)
  )
    return 'ceiling';

  return null;
}

function openedOf(state: string): string | null {
  if (
    state.startsWith('rate_') &&
    !['rate_saved', 'rate_failed', 'rate_first_price'].includes(state)
  )
    return 'dinner';
  if (state === 'add_price' || state === 'rate_first_price') return 'arch';
  if (state === 'margin') return 'dj';
  if (state === 'staff_opened') return STAFF_LINE.id;
  if (state === 'menu_opened') return MENU_LINE_ID;
  if (Object.hasOwn(SWITCH_OPENED, state)) return SWITCH_OPENED[state] ?? null;

  return null;
}

const LIVE_WORDS: Readonly<Record<string, string>> = {
  live_heads: '2 more guests said yes, so the settled total went up by £180.',
  ceiling_live_set: 'The ceiling for the whole event was set in another tab at £22,000.',
  ceiling_live_changed: 'The ceiling for the whole event was changed in another tab to £24,000.',
  ceiling_live_cleared: 'The ceilings were cleared in another tab.',
  margin_live: 'Julien Moreau changed Photography’s markup to 25%, so the margin went up by £240.',
};

const LISTED = [
  'ceiling_saved',
  'ceiling_categories_only',
  'ceiling_cleared_one',
  'staff_erased',
  'staff_erased_range',
  'staff_erased_no_line',
  'staff_erased_only',
];
const MARGIN_HOME = [
  'margin',
  'margin_zero_price',
  'price_negative',
  'price_decimals',
  'margin_locked',
];

function removedOf(state: string, heads: Heads): Removed | null {
  if (STAFF_REMOVED.includes(state)) {
    const refused = state === 'staff_undo_refused';

    return {
      line: { ...STAFF_LINE },
      index: linesOf('populated').length,
      words: refused
        ? UNDO_REFUSED.staff
        : removedWords(STAFF_LINE, lineAmounts(STAFF_LINE, heads).settled),
      ...(refused || state === 'staff_removed_taken' ? { refuse: 'staff' as const } : {}),
      ...(refused ? { refused } : {}),
      fresh: state === 'staff_removed' || state === 'staff_removed_taken',
    };
  }
  if (Object.hasOwn(SWITCH_DONE, state)) {
    const before = switchLinesOf('switch_opened', linesOf('populated')).find(
      (one) => one.id === SWITCH_OPENED.switch_opened,
    );

    return before == null ? null : switchedBar(before, 0, true, SWITCH_DONE[state] ?? null);
  }
  if (state === 'menu_removed' || state === 'menu_undo_refused') {
    const menu = menuLineOf('average');

    return {
      line: menu,
      index: 0,
      words: removedWords(menu, lineAmounts(menu, heads).settled),
      ...(state === 'menu_undo_refused' ? { refuse: 'menu' as const } : {}),
    };
  }
  if (REMOVED_LIVE.includes(state)) {
    const dinner = linesOf('populated')[0];
    if (dinner == null) return null;

    return {
      line: dinner,
      index: 0,
      words: removedWords(dinner, lineAmounts(dinner, heads).settled),
      fresh: true,
    };
  }
  if (LAST_REMOVED.includes(state)) {
    const only = linesOf('populated')[0];
    const refuse = undoRefusalOf(state);
    const refused = refuse != null && state.startsWith('undo_refused');
    if (only == null) return null;

    return {
      line: only,
      index: 0,
      words: refused ? UNDO_REFUSED[refuse] : removedWords(only, lineAmounts(only, heads).settled),
      ...(refuse == null ? {} : { refuse, refused }),
    };
  }
  const id = { removed_priced: 'dj', removed_not_priced: 'arch', removed_nothing_yet: 'centre' }[
    state as 'removed_priced'
  ];
  const all = linesOf('populated');
  const index = all.findIndex((one) => one.id === id);
  const line = all[index];

  return line == null
    ? null
    : { line, index, words: removedWords(line, lineAmounts(line, heads).settled) };
}

const rowButton = (id: string): string => `[data-line="${id}"] button`;

function switchedBar(
  before: CostLine,
  index: number,
  fresh: boolean,
  refuse: SwitchRefusal | null = null,
): Removed {
  return {
    line: before,
    index,
    words: SWM.switched(before.name, rateOf(before.rate ?? 0)),
    fresh,
    switched: { refuse },
  };
}

/** Not on the event's Budget: Can edit, Can view or Can check guests in see the event's not-found page. */
export function NotAvailablePage({ event }: { event: SampleEvent }) {
  return (
    <BudgetShell
      event={event}
      area="overview"
      trail={[{ label: 'Not available' }]}
      without={['budget']}
    >
      {() => <NotAvailable />}
    </BudgetShell>
  );
}

function NotAvailable() {
  return (
    <div className="bud-gone">
      <h1 className="bud-title" tabIndex={-1}>
        This event is not available
      </h1>
      <Link className="desk-text" to="/demo/events">
        <Glyph name="back" size={17} weight={2.4} />
        Back to Events
      </Link>
    </div>
  );
}

/** The event's Budget at a desk in A: the card across, the costs at the left, what is due, the ceiling and the rest at the right. */
export function BudgetHomeContent({
  event,
  state: first,
  tell,
  titleRef,
  dueNext,
  vendorsQuoted,
  payments = PAYMENTS,
  onMark,
  readOnly: readOnlyPlan,
  guard = false,
  noCosts = false,
  quotesBeside = false,
  onCosts,
}: {
  event: SampleEvent;
  state: string;
  tell: Tell;
  titleRef: RefObject<HTMLHeadingElement | null>;
  dueNext: ReactNode;
  vendorsQuoted: ReactNode;
  payments?: readonly Payment[];
  onMark?: ((payment: Payment) => void) | undefined;
  readOnly?: boolean;
  guard?: boolean;
  noCosts?: boolean;
  quotesBeside?: boolean;
  onCosts?: (has: boolean) => void;
}) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const enterprise = planOf(params.get('plan')) === 'enterprise';
  const free = planOf(params.get('plan')) === 'free';
  const holdsMargin = params.get('margin') !== 'no';
  const currency = params.get('currency') ?? CURRENCY;
  const [state, setState] = useState(first);
  const [lines, setLines] = useState(() => (noCosts ? [] : linesOf(first)));
  const heads = headsOf(first);
  const [ceilings, setCeilings] = useState(() => ceilingsOf(first));
  const [listed, setListed] = useState(LISTED.includes(first) || first === 'ceiling_no_costs');
  const [markups, setMarkups] = useState<Markups>(() =>
    first === 'margin_live'
      ? { ...MARKUPS, categories: { ...MARKUPS.categories, photography: 25 } }
      : first === 'margin_unset'
        ? NO_MARKUPS
        : FEE_STATES.includes(first)
          ? FEE_MARKUPS
          : MARKUPS,
  );
  const feeLine = lines.some((one) => one.id === FEE_LINE.id);
  const [planningFee, setFee] = useState<number | null>(
    first === 'margin_zero_price' ? 0 : PLANNING_FEE,
  );
  const fee = feeLine ? 0 : (planningFee ?? 0);
  const ceilingLive = first.startsWith('ceiling_live');
  const [opened, setOpened] = useState<string | null>(() => openedOf(first));
  const [removed, setRemoved] = useState<Removed | null>(() => removedOf(first, heads));
  const [dialog, setDialog] = useState<Dialog>(() => dialogOf(first));
  const [markupStart, setMarkupStart] = useState<MarkupStart>({ scope: 'event', key: '' });
  const addedId = first === 'add_cost_added' ? WELCOME_DRINKS.id : null;
  const [lit, setLit] = useState<string | null>(first === 'rate_saved' ? 'dinner' : addedId);
  const [line, setLine] = useState<{ id: string; words: string; ok: boolean } | null>(() =>
    first === 'rate_saved'
      ? { id: 'dinner', words: 'Saved.', ok: true }
      : first === 'rate_failed'
        ? { id: 'dinner', words: 'Not saved. The rate is back to £68.00 a head.', ok: false }
        : addedId != null
          ? { id: addedId, words: 'Saved.', ok: true }
          : null,
  );
  const [flash, setFlash] = useState<string | null>(addedId);
  const [toFocus, setToFocus] = useState<{ at: string } | null>(
    addedId == null ? null : { at: rowButton(addedId) },
  );
  const [said, setSaid] = useState('');

  useEffect(() => {
    if (toFocus == null) return;
    let tries = 20;
    let timer = 0;
    // The dialog hands focus back to its opener first, so wait until the page is no longer inert.
    const go = () => {
      const target = document.querySelector<HTMLElement>(toFocus.at);
      if (target != null && target.closest('[inert]') == null) target.focus();
      else if (tries-- > 0) timer = window.setTimeout(go, 50);
    };
    timer = window.setTimeout(go, 0);

    return () => window.clearTimeout(timer);
  }, [toFocus]);
  const removedNow = useRef(removed);
  useEffect(() => {
    removedNow.current = removed;
  }, [removed]);
  useEffect(() => {
    const fills = first === REMOVED_FILLING;
    if (!fills && first !== SWITCH_EMPTYING && first !== REMOVED_EMPTYING) return;
    // Another session empties or fills Costs. The bar moves between Costs and the first card, and focus goes with it.
    const timer = window.setTimeout(() => {
      const bar = removedNow.current;
      // Undo pressed first: the other session's change never comes, so the rows stay and keep their focus.
      if (bar == null) return;
      const held = document.activeElement?.classList.contains('bud-undo-do') === true;
      setRemoved({ ...bar, fresh: held });
      setLines(fills ? [{ ...WELCOME_DRINKS }] : []);
    }, EMPTIED_AFTER_MS);

    return () => window.clearTimeout(timer);
  }, [first]);
  // The page opens on the plain Budget every visit; See margin turns it to its margin face (sc-92, 19 Nov).
  const [marginFace, setMarginFace] = useState(
    () =>
      MARGIN_HOME.includes(first) ||
      first.startsWith('markup') ||
      first === 'margin_live' ||
      first === 'margin_unset' ||
      first === 'margin_before_paid',
  );
  const margin = enterprise && marginFace;
  const marginLocked = free && marginFace;

  useEffect(() => {
    if (first === 'ceiling_cleared_one') tell('Ceiling saved.');
  }, [first, tell]);
  const readOnly = readOnlyPlan ?? first === 'read_only';
  const live = first !== 'not_live';
  const liveWords = LIVE_WORDS[first] ?? upperLiveWords(first);
  const empty = lines.length === 0;

  useEffect(() => onCosts?.(!empty), [empty, onCosts]);

  if (state === 'loading')
    return (
      <>
        <PageTitle title={W.budget} titleRef={titleRef} />
        <BudgetLoading />
      </>
    );

  if (state === 'failed')
    return (
      <>
        <PageTitle title={W.budget} titleRef={titleRef} />
        <p className="desk-line is-ink">
          The budget did not load. Check your connection and try again.
        </p>
        <TextAction
          label="Try again"
          onClick={() => {
            setState('loading');
            window.setTimeout(() => setState('populated'), BUSY_MS);
          }}
        />
      </>
    );

  const switchLine = (id: string, fromDialog: boolean) => {
    const index = lines.findIndex((one) => one.id === id);
    const before = lines[index];
    if (before == null) return;
    setLines((now) => now.map((one) => (one.id === id ? switchedOf(one) : one)));
    setOpened(null);
    setDialog(null);
    setLine(null);
    setLit(id);
    setSaid('');
    setRemoved(switchedBar(before, index, !fromDialog));
    if (fromDialog) setToFocus({ at: '.bud-undo-do' });
  };
  const undoSwitch = (bar: Removed & { switched: { refuse: SwitchRefusal | null } }) => {
    const back = bar.line;
    const refuse = bar.switched.refuse ?? (lines.some((one) => one.id === back.id) ? null : 'gone');
    if (refuse === 'failed') {
      setRemoved({ ...bar, words: SWM.refused.failed(), switched: { refuse: null } });
      return;
    }
    if (refuse != null) {
      setRemoved({ ...bar, words: SWM.refused[refuse](back.name), refused: true });
      return;
    }
    setLines((now) => now.map((one) => (one.id === back.id ? back : one)));
    setLit(back.id);
    setRemoved(null);
    setSaid(SWM.back(back.name, rateOf(back.rate ?? 0)));
    setToFocus({ at: rowButton(back.id) });
  };
  const undo = () => {
    if (removed == null) return;
    if (removed.switched != null) {
      undoSwitch({ ...removed, switched: removed.switched });
      return;
    }
    const refuse =
      removed.refuse ??
      (removed.line.basis === 'fromMenu' && lines.some((one) => one.basis === 'fromMenu')
        ? 'menu'
        : undefined);
    if (refuse != null) {
      setRemoved({ ...removed, words: UNDO_REFUSED[refuse], refused: true });
      return;
    }
    setLines((now) => {
      const back = [...now];
      back.splice(removed.index, 0, removed.line);
      return back;
    });
    setLit(removed.line.id);
    setRemoved(null);
    tell(`${removed.line.name} is back.`);
  };
  const plain = plainLines(lines, markups);
  const sum = sumLines(plain, heads);
  const wholeCeiling =
    ceilings.whole == null ? null : ceilingOf('whole', ceilings.whole, plain, heads);
  const staffErased = lines.some((one) => one.erased);
  const staffOnly = onlyErased(lines);
  const due = dueList(payments, vendorName);
  const next = due[0] ?? null;

  return (
    <>
      <PageTitle title={W.budget} titleRef={titleRef}>
        <TextAction label="Add a cost" before="plus" onClick={() => setDialog('addCost')} />
        {!empty && (
          <>
            {(enterprise || free) && holdsMargin && !readOnly && !staffErased && (
              <TextAction
                label={margin || marginLocked ? 'Hide margin' : 'See margin'}
                onClick={() => setMarginFace((now) => !now)}
              />
            )}
            <Link className="desk-text" to={budgetAt('links')}>
              <ShareGlyph />
              Share
            </Link>
          </>
        )}
      </PageTitle>
      <p className="visually-hidden" aria-live="polite">
        {said}
      </p>
      {liveWords != null && <LiveLine words={liveWords} />}
      {!live && (
        <NotLiveStrip
          words="Not live. Figures as of 09:32, 9 minutes ago."
          onTry={() => void navigate(budgetAt('populated'))}
        />
      )}
      {readOnly && !guard && (!empty || quotesBeside) && <ReadOnlyLine />}
      {guard && <p className="desk-note">{SWM.guard}</p>}
      {empty && removed != null && (
        <UndoBar
          words={removed.words}
          onUndo={undo}
          refused={removed.refused === true}
          focus={removed.fresh === true}
        />
      )}
      {empty ? (
        <FirstCard
          event={event}
          start={first !== 'nothing_to_start'}
          onAdd={() => setDialog('addCost')}
          onStart={() => void navigate(budgetAt('start_from'))}
        />
      ) : marginLocked ? (
        <PlanLockCard {...freeLockOf('margin', params)} tell={tell} />
      ) : margin ? (
        <MarginCard
          event={event}
          paid={first !== 'margin_before_paid'}
          washed={first === 'margin_live'}
          figures={marginOf(lines, heads, markups, fee)}
        />
      ) : (
        <SummaryCard
          key={flash ?? 'card'}
          event={event}
          sum={sum}
          heads={heads}
          washed={
            first === 'live_heads' ||
            first.startsWith('live_upper') ||
            first === 'rate_saved' ||
            flash != null
          }
          tagsWashed={ceilingLive}
          ceiling={staffErased ? null : (wholeCeiling?.state ?? null)}
          next={next}
          step={live && !readOnly}
          early={payments.length === 0 && sum.notPriced > 0}
          staffErased={staffErased}
          staffOnly={staffOnly}
          ceilingLine={
            staffErased || wholeCeiling == null || ceilings.whole == null
              ? null
              : ceilingSentence(wholeCeiling.settled, wholeCeiling.ifAll, ceilings.whole)
          }
          onMark={(payment) =>
            onMark != null
              ? onMark(payment)
              : void navigate(budgetAt('mark_paid', { vendor: payment.vendorId }))
          }
          onPrice={() => {
            const unpriced = plain.find((one) => lineState(one) === 'notPriced');
            if (unpriced != null) setOpened(unpriced.id);
          }}
        />
      )}
      {empty ? (
        <Columns
          left={
            <Block title="Who is paying">
              <p className="desk-line">
                No payers yet. Payers are who covers each cost: the couple, both sets of parents, an
                aunt covering the cars.
              </p>
              <Link className="desk-text" to={budgetAt('no_payers')}>
                <Glyph name="plus" size={17} weight={2.3} />
                Add a payer
              </Link>
            </Block>
          }
          right={
            <>
              {quotesBeside && (
                <>
                  {dueNext}
                  {vendorsQuoted}
                </>
              )}
              <Block title="Share">
                <p className="desk-line">No links yet.</p>
                <Link className="desk-text" to={budgetAt('no_links')}>
                  <Glyph name="plus" size={17} weight={2.3} />
                  Create a link
                </Link>
              </Block>
            </>
          }
        />
      ) : (
        <Columns
          left={
            margin ? (
              <MarginCosts
                lines={lines}
                heads={heads}
                first={first}
                markups={markups}
                fee={feeLine ? undefined : planningFee}
                onFee={(price) => setFee(price)}
                onPrice={(id, price) => {
                  setMarkups((now) =>
                    price == null
                      ? withoutChoice(now, 'price', id)
                      : { ...now, prices: { ...now.prices, [id]: price } },
                  );
                }}
              />
            ) : (
              <Costs
                lines={plain}
                heads={heads}
                ceilings={ceilings}
                opened={opened}
                first={first}
                lit={lit}
                line={line}
                removed={removed}
                manage={!readOnly}
                onSwitch={(id) => switchLine(id, false)}
                onOpen={(id) => {
                  setOpened((now) => (now === id ? null : id));
                  setLine(null);
                }}
                onClose={() => setOpened(null)}
                onSaved={(next_, id, words, ok) => {
                  const saved = next_.find((one) => one.id === id);
                  setLines((now) =>
                    now.map((one) => (one.id === id && saved != null ? saved : one)),
                  );
                  setOpened(null);
                  setLit(ok ? id : null);
                  setLine({ id, words, ok });
                  setRemoved(null);
                }}
                onRemove={(gone) => {
                  const stored = lines.find((one) => one.id === gone.line.id);
                  setLines((now) => now.filter((one) => one.id !== gone.line.id));
                  setOpened(null);
                  setRemoved(stored == null ? gone : { ...gone, line: stored });
                }}
                onUndo={undo}
              />
            )
          }
          right={
            margin ? (
              <MarginBlocks
                markups={markups}
                lines={lines}
                feePriced={!feeLine && planningFee != null}
                paid={first !== 'margin_before_paid'}
                onMarkup={(start) => {
                  setMarkupStart(start);
                  setDialog('markup');
                }}
              />
            ) : (
              <>
                {dueNext}
                <CeilingBlock
                  ceilings={ceilings}
                  listed={listed}
                  washed={ceilingLive}
                  lines={plain}
                  heads={heads}
                  onChange={() => setDialog('ceiling')}
                />
                <AgainstPlan lines={plain} payments={payments} />
                <WhoIsPaying erased={staffErased} none={staffOnly} />
                {vendorsQuoted}
                <FromOtherEvents onSave={() => setDialog('save')} />
              </>
            )
          }
        />
      )}
      {dialog === 'addCost' && (
        <AddCostDialog
          first={first}
          lines={plain}
          onDismiss={() => setDialog(null)}
          onAdded={(added) => {
            setLines((now) => [...now, added]);
            setRemoved(null);
            setDialog(null);
            setLit(added.id);
            setLine({ id: added.id, words: 'Saved.', ok: true });
            setFlash(added.id);
            setToFocus({ at: rowButton(added.id) });
          }}
          onSwitch={(id) => switchLine(id, true)}
        />
      )}
      {dialog === 'ceiling' && (
        <CeilingSheet
          first={first}
          currency={currency}
          ceilings={ceilings}
          onDismiss={() => setDialog(null)}
          onSaved={(next_) => {
            if (currency !== CURRENCY) {
              setDialog(null);
              tell('The sample stays in pounds, so nothing changed.');
              return;
            }
            setCeilings(next_);
            setListed(true);
            setDialog(null);
            tell('Ceiling saved.');
          }}
        />
      )}
      {dialog === 'markup' && (
        <MarkupDialog
          first={first}
          lines={lines}
          markups={markups}
          start={markupStart}
          onDismiss={() => setDialog(null)}
          onSaved={(scope, key, percent) => {
            setMarkups((now) =>
              percent == null
                ? withoutChoice(now, scope, key)
                : scope === 'event'
                  ? { ...now, event: percent }
                  : scope === 'category'
                    ? { ...now, categories: { ...now.categories, [key]: percent } }
                    : { ...now, costs: { ...now.costs, [key]: percent } },
            );
            setDialog(null);
            tell(percent == null ? 'Markup removed.' : 'Markup saved.');
          }}
        />
      )}
      {dialog === 'save' && (
        <SaveTemplateDialog
          start={
            first === 'save_taken'
              ? 'taken'
              : first === 'save_blank'
                ? 'blank'
                : first === 'save_long'
                  ? 'long'
                  : null
          }
          onDismiss={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            tell('Template saved.');
          }}
        />
      )}
      {dialog === 'dueNow' && (
        <DueNowDialog event={event} first={first} onClose={() => setDialog(null)} />
      )}
    </>
  );
}

function ShareGlyph() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13"
        stroke="currentColor"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function DownArrow() {
  return <Arrow path="M12 5v14M6 13l6 6 6-6" />;
}

function UpArrow() {
  return <Arrow path="M12 19V5M6 11l6-6 6 6" />;
}

function Arrow({ path }: { path: string }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d={path}
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function possessive(payment: Payment): string {
  return `${vendorName(payment.vendorId)}’s ${payment.what.toLowerCase()}, ${whole(payment.amount)}`;
}

function needsYou(payment: Payment): string {
  if (overdue(payment)) return `${possessive(payment)}, was due ${shortDay(payment.dueOn)}.`;
  const tomorrow = new Date(`${TODAY}T00:00:00Z`);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const when =
    payment.dueOn === TODAY
      ? `today, ${shortDay(payment.dueOn)}`
      : payment.dueOn === tomorrow.toISOString().slice(0, 10)
        ? `tomorrow, ${shortDay(payment.dueOn)}`
        : shortDay(payment.dueOn);

  return `${possessive(payment)}, is due ${when}.`;
}

function SummaryCard({
  event,
  sum,
  heads,
  washed,
  tagsWashed,
  ceiling,
  next,
  step,
  early,
  staffErased,
  staffOnly,
  ceilingLine,
  onMark,
  onPrice,
}: {
  event: SampleEvent;
  sum: { settled: number; ifAll: number; notPriced: number };
  heads: Heads;
  washed: boolean;
  tagsWashed: boolean;
  ceiling: ReturnType<typeof ceilingOf>['state'] | null;
  next: Payment | null;
  step: boolean;
  early: boolean;
  staffErased: boolean;
  staffOnly: boolean;
  ceilingLine: string | null;
  onMark: (payment: Payment) => void;
  onPrice: () => void;
}) {
  const tags = [
    ...(ceiling == null
      ? []
      : [{ mark: <RingMark state={ceiling} glass />, word: stateWord(ceiling) }]),
    ...(sum.notPriced === 0
      ? []
      : [{ mark: <DashedMark glass />, word: W.notPricedCount(sum.notPriced) }]),
  ];

  const coming = (n: number) => (staffErased ? STAFF_ERASED.coming(n) : `${n} coming`);
  const perHeadOf = (minor: number, heads: number) =>
    staffOnly ? STAFF_ERASED.notCounted : whole(Math.round(minor / heads));

  return (
    <BudgetCard event={event} label={W.budget}>
      <GlassTags tags={tags} washed={tagsWashed} />
      <p className="bud-card-label">{W.willCost}</p>
      <Figure flash={washed}>
        {staffOnly ? STAFF_ERASED.notCounted : wholeRange(sum.settled, sum.ifAll)}
      </Figure>
      {!staffOnly && <OnCard>{figureLine(sum.settled, sum.ifAll)}</OnCard>}
      {staffErased && <OnCard>{STAFF_ERASED.excludes}</OnCard>}
      <CardPairs
        pairs={[
          heads.coming === 0
            ? { label: 'Per head, settled', figure: 'No figure yet', sub: 'Nobody has said yes' }
            : {
                label: 'Per head, settled',
                figure: perHeadOf(sum.settled, heads.coming),
                sub: coming(heads.coming),
              },
          {
            label: 'Per head, if all come',
            figure: perHeadOf(sum.ifAll, heads.ifAllCome),
            sub: coming(heads.ifAllCome),
          },
        ]}
      />
      {step && next != null ? (
        <div className="bud-card-foot bud-card-foot-stack">
          <CardStrong>{needsYou(next)}</CardStrong>
          <CardStep label={W.markPaid} onClick={() => onMark(next)} />
        </div>
      ) : step && early ? (
        <div className="bud-card-foot bud-card-foot-stack">
          <CardStrong>{`${W.notPricedCount(sum.notPriced)}.`}</CardStrong>
          <CardStep label="Add a price" onClick={onPrice} />
        </div>
      ) : (
        step && ceilingLine != null && <CardStrong>{ceilingLine}</CardStrong>
      )}
    </BudgetCard>
  );
}

function FirstCard({
  event,
  start,
  onAdd,
  onStart,
}: {
  event: SampleEvent;
  start: boolean;
  onAdd: () => void;
  onStart: () => void;
}) {
  return (
    <BudgetCard event={event} label={W.budget}>
      <Says>No costs yet</Says>
      <OnCard>{FIRST_KNOWS}</OnCard>
      <div className="bud-card-foot">
        <CardStep label="Add the first cost" onClick={onAdd} />
        {start && <CardLink label="Start from an earlier budget" onClick={onStart} />}
      </div>
    </BudgetCard>
  );
}

function MarginCard({
  event,
  paid,
  washed,
  figures,
}: {
  event: SampleEvent;
  paid: boolean;
  washed: boolean;
  figures: ReturnType<typeof marginOf>;
}) {
  const after = [
    figures.margin[0] - MARGIN.quotesOver,
    figures.margin[1] - MARGIN.quotesOver,
  ] as const;

  return (
    <BudgetCard event={event} label={W.budget}>
      <GlassTags
        tags={[
          { word: 'Enterprise' },
          { word: 'Only owners, admins and this event’s lead see this' },
        ]}
      />
      <CardPairs
        flash={washed}
        pairs={[
          {
            label: 'Client total',
            figure: wholeRange(...figures.client),
            sub: 'What the client pays',
          },
          { label: 'Internal cost', figure: wholeRange(...figures.cost), sub: 'What it costs you' },
          {
            label: 'Margin',
            figure: wholeRange(...figures.margin),
            sub: `${figures.share[0]} to ${figures.share[1]} of the client total`,
          },
          ...(paid
            ? [
                {
                  label: 'Margin after payments',
                  figure: wholeRange(...after),
                  sub: `${shareOf(after[0], figures.client[0])} to ${shareOf(after[1], figures.client[1])}`,
                },
              ]
            : []),
        ]}
      />
      <OnCard>Never on a share or a printout.</OnCard>
    </BudgetCard>
  );
}

function costEnd(line: CostLine, heads: Heads): ReactNode {
  if (lineState(line) === 'notPriced') return <MarkWord mark={<DashedMark />} word={W.notPriced} />;
  if (lineState(line) === 'nothingYet') return <MarkWord mark={<OpenMark />} word={W.notCounted} />;

  return <Amount value={whole(lineAmounts(line, heads).settled)} />;
}

function rowLine(line: CostLine, heads: Heads): string {
  return line.basis === 'perHead' && lineState(line) === 'priced'
    ? `${rateWords(line) ?? ''} × ${heads.coming} · said yes, from the guest list`
    : costLine(line);
}

function categoryTag(
  category: Category,
  ceilings: Partial<Record<CeilingKey, number>>,
  lines: readonly CostLine[],
  heads: Heads,
): ReactNode {
  const ceiling = ceilings[category];
  const erased = lines.some((one) => one.erased && one.category === category);

  return ceiling == null || erased ? undefined : (
    <StateTag state={ceilingOf(category, ceiling, lines, heads).state} />
  );
}

function Costs({
  lines,
  heads,
  ceilings,
  opened,
  first,
  lit,
  line,
  removed,
  manage,
  onSwitch,
  onOpen,
  onClose,
  onSaved,
  onRemove,
  onUndo,
}: {
  lines: CostLine[];
  heads: Heads;
  ceilings: Partial<Record<CeilingKey, number>>;
  opened: string | null;
  first: string;
  lit: string | null;
  line: { id: string; words: string; ok: boolean } | null;
  removed: Removed | null;
  manage: boolean;
  onSwitch: (id: string) => void;
  onOpen: (id: string) => void;
  onClose: () => void;
  onSaved: (lines: CostLine[], id: string, words: string, ok: boolean) => void;
  onRemove: (gone: Removed) => void;
  onUndo: () => void;
}) {
  const categories = (Object.keys(CATEGORY_WORDS) as Category[]).filter((category) =>
    lines.some((one) => one.category === category),
  );
  const [backTo, setBackTo] = useState<string | null>(null);
  const removeOf = (one: CostLine) => () =>
    onRemove({
      line: one,
      index: lines.indexOf(one),
      words: removedWords(one, lineAmounts(one, heads).settled),
      fresh: true,
    });

  return (
    <Block title={W.costs}>
      {removed != null && (
        <UndoBar
          key={`${removed.line.id}-${removed.switched == null ? 'removed' : 'switched'}`}
          words={removed.words}
          onUndo={onUndo}
          refused={removed.refused === true}
          focus={removed.fresh === true}
        />
      )}
      {categories.map((category) => (
        <div key={category} className="bud-cat">
          <CategoryHead
            name={CATEGORY_WORDS[category]}
            tag={categoryTag(category, ceilings, lines, heads)}
          />
          <Rows>
            {lines
              .filter((one) => one.category === category)
              .map((one) => (
                <li key={one.id} data-line={one.id}>
                  {(one.basis === 'perStaffHour' || one.basis === 'fromMenu') &&
                  opened === one.id ? (
                    <OpenedFixedLine
                      name={one.name}
                      sentence={
                        one.basis === 'fromMenu'
                          ? MW.opened
                          : one.erased
                            ? STAFF_ERASED.line
                            : STAFF_OPENED
                      }
                      {...(one.erased
                        ? {
                            whoPays: erasedPayerNames(
                              onlyErased(lines) ? ERASED_ONLY_BOOK : ERASED_BOOK,
                            ),
                          }
                        : { onRemove: removeOf(one) })}
                      onCancel={() => {
                        setBackTo(one.id);
                        onClose();
                      }}
                    />
                  ) : one.basis === 'perStaffHour' ? (
                    <StaffLine
                      line={one}
                      lit={lit === one.id}
                      focusName={backTo === one.id}
                      onOpen={() => {
                        setBackTo(null);
                        onOpen(one.id);
                      }}
                    />
                  ) : one.basis === 'fromMenu' ? (
                    <MenuLine
                      line={one}
                      lit={lit === one.id}
                      canSet={canSetCost(first)}
                      focusName={backTo === one.id}
                      onOpen={() => {
                        setBackTo(null);
                        onOpen(one.id);
                      }}
                    />
                  ) : opened === one.id ? (
                    <OpenedCost
                      line={one}
                      lines={lines}
                      heads={heads}
                      ceilings={ceilings}
                      first={first}
                      onCancel={onClose}
                      onSaved={onSaved}
                      onRemove={removeOf(one)}
                      {...(manage && canSwitch(one) ? { onSwitch: () => onSwitch(one.id) } : {})}
                    />
                  ) : (
                    <BudgetRow
                      title={one.name}
                      lines={[rowLine(one, heads)]}
                      end={costEnd(one, heads)}
                      lit={lit === one.id}
                      open={false}
                      label={`${one.name}, ${rowLine(one, heads)}`}
                      onOpen={() => onOpen(one.id)}
                    />
                  )}
                  {line?.id === one.id && opened !== one.id && (
                    <p className={line.ok ? 'bud-said is-ok' : 'bud-said is-wrong'} role="status">
                      <Glyph name={line.ok ? 'tick' : 'clear'} size={15} weight={2.6} />
                      {line.words}
                    </p>
                  )}
                </li>
              ))}
          </Rows>
        </div>
      ))}
    </Block>
  );
}

const UNIT: Record<CostLine['basis'], string | undefined> = {
  perHead: 'a head',
  perTable: 'a table',
  perStaffHour: undefined,
  perDay: 'a day',
  fixed: undefined,
  fromMenu: undefined,
};

function startRate(first: string, line: CostLine): string {
  if (first === 'rate_first_price' && line.id === 'arch') return '1000';
  if (line.id !== 'dinner') return line.rate == null ? '' : (line.rate / 100).toFixed(2);

  return (
    {
      rate_editing: '70',
      rate_blank: '',
      rate_invalid: 'seventy',
      rate_decimals: '70.505',
      rate_saving: '70',
      rate_warning: '72',
      rate_warning_category: '76',
      rate_down_while_over: '66',
    }[first] ?? '68.00'
  );
}

const KEEPS_VIEWER = new Set(['read_only', 'switch_read_only']);

function OpenedCost({
  line,
  lines,
  heads,
  ceilings,
  first,
  onCancel,
  onSaved,
  onRemove,
  onSwitch,
}: {
  line: CostLine;
  lines: CostLine[];
  heads: Heads;
  ceilings: Partial<Record<CeilingKey, number>>;
  first: string;
  onCancel: () => void;
  onSaved: (lines: CostLine[], id: string, words: string, ok: boolean) => void;
  onRemove: () => void;
  onSwitch?: () => void;
}) {
  const [typed, setTyped] = useState(() => startRate(first, line));
  const [problem, setProblem] = useState<string | null>(() =>
    ['rate_blank', 'rate_invalid', 'rate_decimals'].includes(first)
      ? rateProblem(startRate(first, line))
      : null,
  );
  const [busy, setBusy] = useState(first === 'rate_saving');
  const field = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const priced = lineState(line) !== 'notPriced';
  const fixed = line.basis === 'fixed';
  const unit = UNIT[line.basis];
  const label = fixed || !priced ? `Amount for ${line.name}` : `Rate for ${line.name}`;
  const quote = QUOTES.find((one) => one.lineIds.includes(line.id));
  const payers = PAYERS.filter((one) => one.covers.some((cover) => cover.lineId === line.id));
  const warning = warningOf(line, typed, lines, heads, ceilings);

  useEffect(() => field.current?.focus(), []);

  function save(): void {
    if (busy) return;
    const text = typed.trim();
    if (!priced && (text === '' || minorOf(text) === 0)) return onCancel();
    const found = rateProblem(text, fixed ? 'amount' : 'rate');
    setProblem(found);
    if (found != null) return field.current?.focus();
    setBusy(true);
    window.setTimeout(() => {
      const next = lines.map((one) => (one.id === line.id ? { ...one, rate: minorOf(text) } : one));
      onSaved(next, line.id, 'Saved.', true);
    }, BUSY_MS);
  }

  const keyed = useRef<(event: globalThis.KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    keyed.current = (event) => {
      if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
        event.preventDefault();
        save();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        onCancel();
      }
    };
  });

  useEffect(() => {
    const node = box.current;
    if (node == null) return;
    const keys = (event: globalThis.KeyboardEvent) => keyed.current(event);
    node.addEventListener('keydown', keys);

    return () => node.removeEventListener('keydown', keys);
  }, []);

  return (
    <Opened>
      <div ref={box} className="bud-opened-cost" role="group" aria-label={line.name}>
        <p className="bud-opened-name">{line.name}</p>
        <MoneyField
          label={label}
          value={typed}
          {...(fixed || !priced || unit == null ? {} : { unit })}
          error={problem}
          inputRef={field}
          onChange={(value) => {
            setTyped(value);
            if (problem != null) setProblem(rateProblem(value, fixed ? 'amount' : 'rate'));
          }}
        />
        {warning != null && (
          <div className="bud-warn" role="status">
            <RingMark state="overIfAll" />
            <span>
              <strong>{warning[0]}</strong> {warning[1]}
            </span>
          </div>
        )}
        <p className="desk-note">
          {!priced
            ? 'Not priced yet. Saving 0 leaves it not priced.'
            : line.basis === 'perHead'
              ? `× ${heads.coming} · said yes, from the guest list. Up to ${heads.ifAllCome} if all come.`
              : line.basis === 'perTable'
                ? 'No seating plan yet, so 0 for now'
                : line.basis === 'perDay'
                  ? '× 3 · days the event runs'
                  : 'A fixed amount, counted once'}
        </p>
        {onSwitch != null && (
          <SwitchAction taken={lines.some((one) => one.basis === 'fromMenu')} onSwitch={onSwitch} />
        )}
        {(quote != null || payers.length > 0) && (
          <Rows>
            {quote != null && (
              <li>
                <BudgetRow
                  title={`Agreed in the quote from ${vendorName(quote.vendorId)}`}
                  lines={[
                    `${money(quote.amount)} for ${quote.lineIds.map((id) => lines.find((one) => one.id === id)?.name ?? id).join(' and ')}`,
                  ]}
                  to={budgetAt(
                    KEEPS_VIEWER.has(first) || isStaffErased(first) ? first : undefined,
                    {
                      vendor: quote.vendorId,
                    },
                  )}
                />
              </li>
            )}
            <li>
              <div className="desk-row bud-row">
                <span className="desk-row-words">
                  <span className="desk-row-title">
                    <span className="desk-row-name">Who pays</span>
                  </span>
                  <span className="desk-row-line">
                    {payers.length === 0
                      ? 'No payer yet'
                      : payers.length === 1
                        ? `${payers[0]?.name ?? ''}, all of it`
                        : `${payers.map((one) => one.name).join(' and ')}, half each`}
                  </span>
                </span>
                <Link
                  className="desk-text"
                  to={budgetAt(
                    lines.some((one) => one.erased) ? 'choose_staff_erased' : 'choose_one',
                  )}
                >
                  Choose who pays
                </Link>
              </div>
            </li>
          </Rows>
        )}
        <div className="bud-opened-actions">
          <TextAction label={W.cancel} onClick={onCancel} />
          <button
            type="button"
            className={busy ? 'desk-text is-off' : 'desk-text'}
            aria-disabled={busy}
            onClick={save}
          >
            {busy ? W.saving : W.save}
          </button>
          <TextAction label={W.remove} red onClick={onRemove} />
        </div>
      </div>
    </Opened>
  );
}

function warningOf(
  line: CostLine,
  typed: string,
  lines: readonly CostLine[],
  heads: Heads,
  ceilings: Partial<Record<CeilingKey, number>>,
): readonly [string, string] | null {
  if (rateProblem(typed) != null) return null;
  const rate = minorOf(typed);
  if (rate <= (line.rate ?? 0)) return null;
  const changed = lines.map((one) => (one.id === line.id ? { ...one, rate } : one));
  const said = whole(rate);
  const over = (what: string, ceiling: number | undefined, mine: readonly CostLine[]) => {
    if (ceiling == null || mine.some((one) => one.erased)) return null;
    const next = sumLines(mine, heads);
    const figure =
      next.settled > ceiling
        ? `Settled, it would be ${whole(next.settled)}`
        : next.ifAll > ceiling
          ? `If everyone comes, it would be ${whole(next.ifAll)}`
          : null;

    return figure == null
      ? null
      : ([
          `${said} takes ${what} over its ceiling.`,
          `${figure} against ${whole(ceiling)}. You can still save it.`,
        ] as const);
  };

  return (
    over('the event', ceilings.whole, changed) ??
    over(
      CATEGORY_WORDS[line.category],
      ceilings[line.category],
      changed.filter((one) => one.category === line.category),
    )
  );
}

function MarginCosts({
  lines,
  heads,
  first,
  markups,
  fee,
  onFee,
  onPrice,
}: {
  lines: CostLine[];
  heads: Heads;
  first: string;
  markups: Markups;
  fee: number | null | undefined;
  onFee: (price: number | null) => void;
  onPrice: (id: string, price: number | null) => void;
}) {
  const refused = first === 'price_negative' || first === 'price_decimals';
  const [opened, setOpened] = useState<string | null>(
    first === 'margin' ? 'dj' : refused ? 'bridal' : null,
  );
  const [charged, setCharged] = useState(
    first === 'price_negative' ? '−50' : first === 'price_decimals' ? '950.505' : '800',
  );
  const [chargedTried, setChargedTried] = useState(refused);
  const [said, setSaid] = useState<{ id: string; words: string } | null>(null);
  const chargedField = useRef<HTMLInputElement>(null);
  const saidUnder = (id: string) =>
    said?.id === id &&
    opened !== id && (
      <p className="bud-said is-ok" role="status">
        <Glyph name="tick" size={15} weight={2.6} />
        {said.words}
      </p>
    );

  useEffect(() => {
    if (opened != null) chargedField.current?.focus();
  }, [opened]);
  const priced = lines.filter((one) => lineState(one) === 'priced');
  const groups = (Object.keys(CATEGORY_WORDS) as Category[]).filter((category) =>
    priced.some((one) => one.category === category),
  );

  return (
    <Block title={W.costs}>
      {groups.map((category) => (
        <div key={category} className="bud-cat">
          <CategoryHead name={CATEGORY_WORDS[category]} />
          <Rows>
            {priced
              .filter((one) => one.category === category)
              .map((one) => {
                const each = chargedOf(one, heads, markups);
                const [cost, price] = [each.cost[0], each.charged[0]];
                const share = price === 0 ? null : (((price - cost) / price) * 100).toFixed(1);

                return (
                  <li key={one.id}>
                    {opened === one.id ? (
                      <Opened>
                        <p className="bud-opened-name">{one.name}</p>
                        <MoneyField
                          label="Charged at"
                          value={charged}
                          help={
                            markups.prices[one.id] == null
                              ? `Cost ${money(cost)}`
                              : `Cost ${money(cost)}. Leave it empty to charge by the markup.`
                          }
                          error={
                            chargedTried
                              ? priceProblem(charged, CURRENCY, markups.prices[one.id] != null)
                              : null
                          }
                          inputRef={chargedField}
                          onChange={setCharged}
                        />
                        {charged.trim() !== '' &&
                          minorOf(charged) < cost &&
                          priceProblem(charged, CURRENCY, markups.prices[one.id] != null) ==
                            null && (
                            <p className="bud-below" role="status">
                              <DownArrow />
                              Below cost: margin {cldrMoney(minorOf(charged) - cost)}.
                            </p>
                          )}
                        <div className="bud-opened-actions">
                          <TextAction label={W.cancel} onClick={() => setOpened(null)} />
                          <TextAction
                            label={W.save}
                            onClick={() => {
                              setChargedTried(true);
                              if (
                                priceProblem(charged, CURRENCY, markups.prices[one.id] != null) !=
                                null
                              )
                                return chargedField.current?.focus();
                              const price = charged.trim() === '' ? null : minorOf(charged);
                              onPrice(one.id, price);
                              setSaid({
                                id: one.id,
                                words: price == null ? 'Price removed.' : 'Saved.',
                              });
                              setOpened(null);
                            }}
                          />
                        </div>
                      </Opened>
                    ) : (
                      <BudgetRow
                        title={one.name}
                        lines={[
                          `Cost ${money(cost)} · Charged at ${money(price)} · ${markupWords(one, markups)}`,
                        ]}
                        end={<Amount value={share == null ? 'No figure' : `${share}%`} />}
                        onOpen={() => {
                          setChargedTried(false);
                          setCharged(typedAmount(price));
                          setSaid(null);
                          setOpened(one.id);
                        }}
                      />
                    )}
                    {saidUnder(one.id)}
                  </li>
                );
              })}
          </Rows>
        </div>
      ))}
      {fee !== undefined && (
        <div className="bud-cat">
          <CategoryHead name="Other" />
          <Rows>
            <li>
              {opened === 'fee' ? (
                <Opened>
                  <p className="bud-opened-name">Planning fee</p>
                  <MoneyField
                    label="Charged at"
                    value={charged}
                    help={
                      fee == null
                        ? 'Cost £0.00'
                        : 'Cost £0.00. Leave it empty to charge by the markup.'
                    }
                    error={chargedTried ? priceProblem(charged, CURRENCY, fee != null) : null}
                    inputRef={chargedField}
                    onChange={setCharged}
                  />
                  <div className="bud-opened-actions">
                    <TextAction label={W.cancel} onClick={() => setOpened(null)} />
                    <TextAction
                      label={W.save}
                      onClick={() => {
                        setChargedTried(true);
                        if (priceProblem(charged, CURRENCY, fee != null) != null)
                          return chargedField.current?.focus();
                        const price = charged.trim() === '' ? null : minorOf(charged);
                        onFee(price);
                        setSaid({ id: 'fee', words: price == null ? 'Price removed.' : 'Saved.' });
                        setOpened(null);
                      }}
                    />
                  </div>
                </Opened>
              ) : (
                <BudgetRow
                  title="Planning fee"
                  lines={[
                    `Cost £0.00 · Charged at ${money(fee ?? 0)} · ${fee == null ? markupWords(FEE_LINE, markups) : 'its own price'}`,
                  ]}
                  end={<Amount value={(fee ?? 0) === 0 ? 'No figure' : '100.0%'} />}
                  onOpen={() => {
                    setChargedTried(false);
                    setCharged(typedAmount(fee ?? 0));
                    setSaid(null);
                    setOpened('fee');
                  }}
                />
              )}
              {saidUnder('fee')}
            </li>
          </Rows>
        </div>
      )}
    </Block>
  );
}

function MarginBlocks({
  markups,
  lines,
  feePriced,
  paid,
  onMarkup,
}: {
  markups: Markups;
  lines: readonly CostLine[];
  feePriced: boolean;
  paid: boolean;
  onMarkup: (start: MarkupStart) => void;
}) {
  const shown = (percent: number) => (percent === 0 ? 'At cost, chosen' : `${percent}% markup`);
  const rows: [string, string, MarkupStart | null][] = [
    [
      'Whole event',
      markups.event == null ? 'No markup set' : shown(markups.event),
      { scope: 'event', key: '' },
    ],
    ...(Object.keys(CATEGORY_WORDS) as Category[]).flatMap(
      (category): [string, string, MarkupStart][] => {
        const percent = markups.categories[category];

        return percent == null
          ? []
          : [[CATEGORY_WORDS[category], shown(percent), { scope: 'category', key: category }]];
      },
    ),
    ...Object.entries(markups.costs).map(([id, percent]): [string, string, MarkupStart] => [
      lines.find((one) => one.id === id)?.name ?? id,
      shown(percent),
      { scope: 'cost', key: id },
    ]),
    ...Object.keys(markups.prices).map((id): [string, string, null] => [
      lines.find((one) => one.id === id)?.name ?? id,
      'Its own price',
      null,
    ]),
    ...(feePriced ? [['Planning fee', 'Its own price', null] as [string, string, null]] : []),
  ];

  return (
    <>
      <Block title="Markup">
        <Rows>
          {rows.map(([name, how, start]) => (
            <li key={name}>
              <BudgetRow
                title={name}
                lines={[how]}
                {...(start == null ? {} : { onOpen: () => onMarkup(start) })}
              />
            </li>
          ))}
        </Rows>
      </Block>
      {paid && (
        <Block title="Margin after payments">
          <Rows>
            <li>
              <BudgetRow
                title="Savour Kitchen"
                lead={<DownArrow />}
                lines={[
                  'Took £360 out of the margin: £9,000 against £8,640 planned',
                  'Counted at its quote, £9,000, as only £7,500 is scheduled. If the final figure is lower, revise the quote.',
                ]}
              />
            </li>
            <li>
              <BudgetRow
                title="Bloom & Co"
                lead={<DownArrow />}
                lines={['Took £350 out of the margin: £1,200 against £850 planned']}
              />
            </li>
            <li>
              <BudgetRow
                title="Beat Collective"
                lead={<UpArrow />}
                lines={['Added £100 to the margin: £800 against £900 planned']}
              />
            </li>
            <li>
              <BudgetRow
                title="Harbour Boats"
                lead={<DashedMark />}
                lines={[
                  `${PLAN_WORDS.notKnown} · ${W.notPricedCount(1)} · £1,000 counted against the margin`,
                  'Counted at its quote, £1,000, as only £600 is scheduled. If the final figure is lower, revise the quote.',
                ]}
              />
            </li>
            <li>
              <BudgetRow
                title="Delta Frames"
                lead={<DownArrow />}
                lines={['Took £300 out of the margin: it covers no planned cost']}
              />
            </li>
          </Rows>
        </Block>
      )}
    </>
  );
}

function CeilingBlock({
  ceilings,
  lines,
  heads,
  listed,
  washed = false,
  onChange,
}: {
  ceilings: Partial<Record<CeilingKey, number>>;
  lines: readonly CostLine[];
  heads: Heads;
  listed: boolean;
  washed?: boolean;
  onChange: () => void;
}) {
  const set = CEILING_KEYS.filter((key) => ceilings[key] != null && (listed || key === 'whole'));

  return (
    <Block
      title="Ceiling"
      action={
        <TextAction
          label={set.length === 0 ? 'Set a ceiling' : 'Change the ceiling'}
          onClick={onChange}
        />
      }
    >
      {set.length === 0 ? (
        <p className={washed ? 'desk-line is-washed' : 'desk-line'}>
          No ceiling yet. Set one for the whole event, a category, or both.
        </p>
      ) : (
        <Rows>
          {set.map((key) => {
            const amount = ceilings[key] ?? 0;
            const now = ceilingOf(key, amount, lines, heads);
            const erased = lines.some(
              (one) => one.erased && (key === 'whole' || one.category === key),
            );

            return (
              <li key={key}>
                <BudgetRow
                  title={`${ceilingName(key)} · ${whole(amount)}`}
                  lines={[
                    erased ? STAFF_ERASED.ceiling : ceilingSentence(now.settled, now.ifAll, amount),
                  ]}
                  {...(erased
                    ? {}
                    : {
                        lead: <RingMark state={now.state} />,
                        end: <StateTag state={now.state} />,
                      })}
                  washed={washed}
                />
              </li>
            );
          })}
        </Rows>
      )}
    </Block>
  );
}

const count = (n: number, said: string): string =>
  `${n} ${n === 1 ? 'payment' : 'payments'} ${said}`;

function AgainstPlan({
  lines,
  payments,
}: {
  lines: readonly CostLine[];
  payments: readonly Payment[];
}) {
  const figures = plan(lines, onlyErased(lines) ? [] : QUOTES, payments);
  const notPriced = lines.filter((one) => lineState(one) === 'notPriced').length;
  const planned = onlyErased(lines)
    ? STAFF_ERASED.excludes
    : lines.some((one) => one.erased)
      ? STAFF_ERASED.planned(W.notPricedCount(notPriced))
      : W.notPricedCount(notPriced);
  const rows: readonly [string, string, number][] = [
    ['Planned', planned, figures.planned],
    ['Committed', 'What the vendors quoted', figures.committed],
    ['Paid', count(payments.filter((one) => one.paid != null).length, 'marked paid'), figures.paid],
    ['Still to pay', count(payments.filter(owed).length, 'scheduled'), figures.stillToPay],
  ];

  return (
    <Block title="Against plan">
      <Rows>
        {rows.map(([name, said, amount]) => (
          <li key={name}>
            <BudgetRow
              title={name}
              lines={[said]}
              end={
                <Amount
                  value={
                    name === 'Planned' && onlyErased(lines)
                      ? STAFF_ERASED.notCounted
                      : whole(amount)
                  }
                />
              }
              to={budgetAt(
                onlyErased(lines)
                  ? 'plan_staff_erased_only'
                  : lines.some((one) => one.erased)
                    ? 'plan_staff_erased'
                    : 'plan',
              )}
            />
          </li>
        ))}
      </Rows>
    </Block>
  );
}

function WhoIsPaying({ erased, none }: { erased: boolean; none: boolean }) {
  const read = erased ? served(none ? ERASED_ONLY_BOOK : ERASED_BOOK, [], false) : null;
  const count = read?.payers.length ?? PAYERS.length;
  const without = read == null ? noPayer().amount : toMinor(read.noPayer.confirmed, 'GBP');

  return (
    <Block title="Who is paying">
      <Rows>
        <li>
          <BudgetRow
            title="Who is paying"
            lines={[none ? '1 payer' : `${count} payers · ${money(without)} has no payer yet`]}
            to={budgetAt(
              none ? 'payers_staff_erased_only' : erased ? 'payers_staff_erased' : 'payers',
            )}
          />
        </li>
      </Rows>
    </Block>
  );
}

function FromOtherEvents({ onSave }: { onSave: () => void }) {
  const [params] = useSearchParams();
  const as = params.get('as');

  return (
    <Block title="Other events">
      <Rows>
        <li>
          <BudgetRow
            title="Save as template"
            lines={['This budget’s rates, for the next event like it']}
            onOpen={onSave}
          />
        </li>
        <li>
          <BudgetRow
            title={TLW.title}
            lines={[TLW.caption]}
            to={budgetAt('templates', as == null ? {} : { as })}
          />
        </li>
        <li>
          <BudgetRow
            title="Calibration"
            lines={['What finished events cost']}
            to={budgetAt('calibration')}
          />
        </li>
      </Rows>
    </Block>
  );
}

const BASES: readonly { key: CostLine['basis']; word: string; line: string }[] = [
  {
    key: 'perHead',
    word: 'Per head',
    line: '96 said yes now, up to 133 if all come · from the guest list',
  },
  { key: 'perTable', word: 'Per table', line: 'No seating plan yet, so 0 for now' },
  {
    key: 'perStaffHour',
    word: 'Per staff hour',
    line: 'Its cost comes from Staff rates, so it takes no rate here',
  },
  { key: 'perDay', word: 'Per day', line: '3 days, from the event’s dates' },
  { key: 'fixed', word: 'A fixed amount', line: 'Counted once' },
  { key: 'fromMenu', word: MW.basis, line: '' },
];

const MENU_ADDED = MENU_SAMPLES.average;

const LONG_WHAT =
  'Welcome drinks on the terrace as the guests arrive, with sparkling wine, a fruit punch and alcohol-free cocktails';
const LONG_NOTE =
  'Kofi at Savour Kitchen will confirm the final mix a week before. The sparkling wine is the house cava, two glasses for each guest, served from the terrace bar while the photographs are taken. The fruit punch is made on the day with no added sugar, and the alcohol-free cocktails follow the menu we tasted in October: the ginger and lime one, the hibiscus one and the cucumber one. Glasses, ice and two bar staff are included in the rate. Anything left over goes back to the kitchen, and unopened bottles are not charged.';

function AddCostDialog({
  first,
  lines,
  onDismiss,
  onAdded,
  onSwitch,
}: {
  first: string;
  lines: readonly CostLine[];
  onDismiss: () => void;
  onAdded: (line: CostLine) => void;
  onSwitch: (id: string) => void;
}) {
  const menuStart = first.startsWith('add_cost_menu');
  const menuRefused = first === 'add_cost_menu_refused';
  const menuPicked = first === 'add_cost_menu_picked' || first === 'add_cost_menu_blank';
  const menuOn =
    lines.find((one) => one.basis === 'fromMenu')?.name ?? (menuRefused ? 'Catering' : null);
  const menuFigures = figuresOf(MENU_ADDED);
  const hint = perHeadHint(lines);
  const onlyPerHead = onlyPerHeadCatering(lines);
  const blank = first === 'add_cost_blank';
  const fixedStart = first === 'add_cost_fixed';
  const staff = first === 'add_cost_staff';
  const refused = first === 'add_cost_refused';
  const staffBack = first === 'staff_add_cost' || first === 'staff_add_cost_picked';
  const [what, setWhat] = useState(
    blank || first === 'add_cost_menu_blank'
      ? ''
      : staffBack
        ? 'Staff'
        : menuStart
          ? 'Wedding breakfast'
          : fixedStart
            ? 'Aisle arch'
            : staff || refused
              ? 'Service staff'
              : first === 'add_cost_long_name'
                ? LONG_WHAT
                : 'Welcome drinks',
  );
  const [category, setCategory] = useState<Category | ''>(
    menuStart
      ? menuPicked
        ? 'catering'
        : ''
      : blank
        ? ''
        : fixedStart
          ? 'flowers'
          : staff || refused || staffBack
            ? 'staffing'
            : 'catering',
  );
  const [note, setNote] = useState(first === 'add_cost_long_note' ? LONG_NOTE : '');
  const [basis, setBasis] = useState<CostLine['basis'] | null>(
    first === 'staff_add_cost_picked'
      ? 'perStaffHour'
      : menuPicked
        ? 'fromMenu'
        : blank || refused || menuStart || staffBack
          ? null
          : fixedStart
            ? 'fixed'
            : 'perHead',
  );
  const wrongRate = {
    add_cost_negative: '−12',
    add_cost_nan: 'twelve',
    add_cost_decimals: '12.505',
  }[first as 'add_cost_nan'];
  const [rate, setRate] = useState(
    fixedStart ? '450' : blank || refused || menuStart || staffBack ? '' : (wrongRate ?? '12'),
  );
  const [tried, setTried] = useState(
    blank ||
      first === 'add_cost_menu_blank' ||
      first === 'add_cost_long_name' ||
      first === 'add_cost_long_note' ||
      wrongRate != null,
  );
  const [server, setServer] = useState<string | null>(
    refused ? STAFF_REFUSED : menuRefused ? MW.refused : null,
  );
  const [failed, setFailed] = useState(first === 'add_cost_failed');
  const [busy, setBusy] = useState(first === 'add_cost_adding');
  const whatRef = useRef<HTMLInputElement>(null);
  const categoryRef = useRef<HTMLSelectElement>(null);
  const noteRef = useRef<HTMLInputElement>(null);
  const basisRef = useRef<HTMLInputElement>(null);
  const rateRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const erased = isStaffErased(first);
  const taken = !erased && (staff || refused || lines.some((one) => one.basis === 'perStaffHour'));
  const problems = {
    what: whatProblem(what),
    category: category === '' ? 'Choose a category.' : null,
    note: noteProblem(note),
    basis: basis == null ? 'Choose how it is counted.' : null,
    rate:
      basis == null || basis === 'perStaffHour' || basis === 'fromMenu'
        ? null
        : rateProblem(rate, basis === 'fixed' ? 'amount' : 'rate'),
  };
  const shown = tried
    ? problems
    : { what: null, category: null, note: null, basis: null, rate: null };
  const count = Object.values(shown).filter((one) => one != null).length;
  const basisSaid = shown.basis ?? server;
  const startAt =
    first === 'add_cost_long_name'
      ? whatRef
      : first === 'add_cost_long_note'
        ? noteRef
        : refused || menuRefused
          ? basisRef
          : wrongRate != null
            ? rateRef
            : null;

  function add(): void {
    if (busy) return;
    setTried(true);
    setServer(null);
    if (Object.values(problems).some((one) => one != null)) {
      const order = [
        [problems.what, whatRef],
        [problems.category, categoryRef],
        [problems.note, noteRef],
        [problems.basis, basisRef],
        [problems.rate, rateRef],
      ] as const;
      order.find(([problem]) => problem != null)?.[1].current?.focus();
      return;
    }
    setBusy(true);
    window.setTimeout(() => {
      setBusy(false);
      if (failed) {
        setFailed(false);
        setTried(false);
        return;
      }
      onAdded({
        id: `new-${what.trim().toLowerCase().replace(/\s+/g, '-')}`,
        name: what.trim(),
        category: category as Category,
        basis: basis ?? 'fixed',
        rate: basis === 'perStaffHour' || basis === 'fromMenu' ? 0 : minorOf(rate),
        ...(basis === 'fromMenu' ? { menu: 'average' as const } : {}),
      });
    }, BUSY_MS);
  }

  return (
    <BudgetDialog
      width={762}
      title="Add a cost"
      verb={busy ? 'Adding…' : 'Add'}
      locked={busy}
      {...(startAt == null ? {} : { first: startAt })}
      onDismiss={onDismiss}
      onConfirm={add}
    >
      {count > 0 && (
        <p className="desk-error" role="alert">
          <Glyph name="alert" size={15} weight={2.2} />
          {fieldsWrong(count)}
        </p>
      )}
      {first === 'add_cost_failed' && failed && tried && (
        <AlertInset>
          Not saved. Check your connection and try again. What you typed is still here.
        </AlertInset>
      )}
      <div className="bud-two">
        <div className="bud-two-left">
          <Field
            label="What it is"
            value={what}
            onChange={setWhat}
            error={shown.what}
            inputRef={whatRef}
          />
          <div className="desk-field">
            <label htmlFor={`${id}-cat`} className="desk-label">
              Category
            </label>
            <div className={shown.category == null ? 'desk-box' : 'desk-box is-wrong'}>
              <select
                ref={categoryRef}
                id={`${id}-cat`}
                className="bud-select"
                value={category}
                aria-invalid={shown.category != null}
                aria-describedby={shown.category == null ? undefined : `${id}-cat-error`}
                onChange={(event) => setCategory(event.target.value as Category)}
              >
                <option value="">Choose a category</option>
                {(Object.keys(CATEGORY_WORDS) as Category[]).map((one) => (
                  <option key={one} value={one}>
                    {CATEGORY_WORDS[one]}
                  </option>
                ))}
              </select>
            </div>
            {shown.category != null && (
              <p id={`${id}-cat-error`} className="desk-error">
                <Glyph name="alert" size={15} weight={2.2} />
                {shown.category}
              </p>
            )}
          </div>
          <Field
            label="Note · Optional"
            value={note}
            onChange={setNote}
            error={shown.note}
            inputRef={noteRef}
          />
        </div>
        <fieldset
          className="bud-two-right bud-bases"
          aria-describedby={basisSaid == null ? undefined : `${id}-basis-error`}
        >
          <legend className="desk-label">How it is counted</legend>
          <ul className="desk-rows">
            {BASES.filter((one) => !erased || one.key !== 'perStaffHour').map((one, index) => {
              const menu = one.key === 'fromMenu';
              const off = (taken && one.key === 'perStaffHour') || (menu && menuOn != null);
              const said = menu
                ? off
                  ? MW.taken(menuOn ?? '')
                  : MW.picksIn(menuFigures.picksIn, menuFigures.room)
                : off
                  ? 'The budget already has a staff-time cost.'
                  : one.line;

              return (
                <li key={one.key}>
                  <label
                    className={['desk-row', basis === one.key && 'is-picked', menu && 'mnl-basis']
                      .filter(Boolean)
                      .join(' ')}
                  >
                    <input
                      ref={index === 0 ? basisRef : undefined}
                      type="radio"
                      className="desk-radio"
                      name={`${id}-basis`}
                      checked={basis === one.key}
                      disabled={off}
                      onChange={() => {
                        setBasis(one.key);
                        setServer(null);
                        if (menu && category === '') setCategory('catering');
                      }}
                    />
                    <RowWords
                      title={one.word}
                      tag={
                        menu && off ? (
                          <span className="bud-tag">
                            <Glyph name="tick" size={13} weight={2.6} />
                            {MW.onBudget}
                          </span>
                        ) : undefined
                      }
                      lines={[said]}
                    />
                    {menu && !off && <Amount value={money(menuFigures.confirmed)} />}
                  </label>
                  {menu && !off && hint != null && (
                    <p className="mnl-left-out mnl-hint">
                      <Glyph name="alert" size={16} weight={2.3} />
                      <span>{hint}</span>
                    </p>
                  )}
                  {menu && !off && onlyPerHead != null && (
                    <SwitchFromAdd onSwitch={() => onSwitch(onlyPerHead.id)} />
                  )}
                </li>
              );
            })}
          </ul>
          {basisSaid != null && (
            <p
              id={`${id}-basis-error`}
              className="desk-error"
              {...(server == null ? {} : { role: 'alert' })}
            >
              <Glyph name="alert" size={15} weight={2.2} />
              {basisSaid}
            </p>
          )}
          {(basis === 'perStaffHour' || taken) && (
            <div className="bud-staff-note">
              <p className="desk-note">{SW.staffNote}</p>
              <Link className="desk-text" to={budgetAt('staff_rates')}>
                {SW.openStaffRates}
                <Glyph name="chevron" size={16} weight={2.4} />
              </Link>
            </div>
          )}
          {basis === 'fromMenu' && (
            <div className="bud-staff-note">
              <p className="desk-note">{MW.picked}</p>
              <Link className="desk-text" to={coursesAt('menu')}>
                {MW.openMenu}
                <Glyph name="chevron" size={16} weight={2.4} />
              </Link>
            </div>
          )}
          {basis != null && basis !== 'perStaffHour' && basis !== 'fromMenu' && (
            <MoneyField
              label={basis === 'fixed' ? 'Amount' : 'Rate'}
              value={rate}
              {...(UNIT[basis] == null ? {} : { unit: UNIT[basis] })}
              error={shown.rate}
              inputRef={rateRef}
              onChange={setRate}
            />
          )}
        </fieldset>
      </div>
    </BudgetDialog>
  );
}

function startCeilings(first: string): Record<CeilingKey, string> {
  const values = Object.fromEntries(CEILING_KEYS.map((key) => [key, ''])) as Record<
    CeilingKey,
    string
  >;
  if (first === 'ceiling_set') return values;
  values.whole = '22,000.00';
  values.catering = '13,000.00';
  values.flowers = '1,500.00';
  values.hire = '0.00';
  const bad = {
    ceiling_negative: '−50',
    ceiling_currency: '€640',
    ceiling_nan: 'six hundred',
    ceiling_decimals: '640.505',
  }[first as 'ceiling_nan'];
  if (bad != null) values.transport = bad;
  if (first === 'ceiling_refused') values.catering = '13,000.005';

  return values;
}

function CeilingSheet({
  first,
  currency,
  ceilings,
  onDismiss,
  onSaved,
}: {
  first: string;
  currency: string;
  ceilings: Partial<Record<CeilingKey, number>>;
  onDismiss: () => void;
  onSaved: (next: Partial<Record<CeilingKey, number>>) => void;
}) {
  const [values, setValues] = useState(() => startCeilings(first));
  const refused = [
    'ceiling_negative',
    'ceiling_currency',
    'ceiling_nan',
    'ceiling_decimals',
  ].includes(first);
  const [tried, setTried] = useState(refused);
  const [busy, setBusy] = useState(first === 'ceiling_saving');
  const [server, setServer] = useState<{ key: CeilingKey; words: string } | null>(() =>
    first === 'ceiling_refused'
      ? { key: 'catering', words: ceilingProblem('13,000.005', currency) ?? '' }
      : null,
  );
  const [fields] = useState(() =>
    Object.fromEntries(CEILING_KEYS.map((key) => [key, createRef<HTMLInputElement>()])),
  );
  const symbol = currency === 'JPY' ? '¥' : currency === 'KWD' ? 'KWD' : '£';
  const problems = Object.fromEntries(
    CEILING_KEYS.map((key) => [key, ceilingProblem(values[key], currency)]),
  ) as Record<CeilingKey, string | null>;
  const shown = (key: CeilingKey) =>
    tried ? problems[key] : server?.key === key ? server.words : null;
  const change = (key: CeilingKey, value: string) => {
    setValues((now) => ({ ...now, [key]: value }));
    if (server?.key === key) setServer(null);
  };
  const count = tried ? CEILING_KEYS.filter((key) => problems[key] != null).length : 0;
  const typed = Object.fromEntries(
    CEILING_KEYS.filter((key) => values[key].trim() !== '' && problems[key] == null).map((key) => [
      key,
      minorOf(values[key], currency),
    ]),
  ) as Partial<Record<CeilingKey, number>>;
  const said = categoryCeilingsLine(typed);

  function save(): void {
    if (busy) return;
    setTried(true);
    setServer(null);
    const wrong = CEILING_KEYS.find((key) => problems[key] != null);
    if (wrong != null) {
      fields[wrong]?.current?.focus();
      return;
    }
    setBusy(true);
    window.setTimeout(() => onSaved(typed), BUSY_MS);
  }

  return (
    <BudgetDialog
      width={700}
      title={Object.keys(ceilings).length === 0 ? 'Set a ceiling' : 'Change the ceiling'}
      verb={busy ? W.saving : 'Save the ceiling'}
      locked={busy}
      {...(server == null || fields[server.key] == null ? {} : { first: fields[server.key] })}
      onDismiss={onDismiss}
      onConfirm={save}
    >
      {count > 0 && (
        <p className="desk-error" role="alert">
          <Glyph name="alert" size={15} weight={2.2} />
          {fieldsWrong(count)}
        </p>
      )}
      {server != null && !tried && (
        <p className="desk-error" role="alert">
          <Glyph name="alert" size={15} weight={2.2} />
          One field needs fixing, so nothing was saved.
        </p>
      )}
      <div className="bud-ceiling-whole">
        <MoneyField
          label="Whole event"
          symbol={symbol}
          value={values.whole}
          help="Optional. 0 is allowed."
          error={shown('whole')}
          {...(fields.whole == null ? {} : { inputRef: fields.whole })}
          onChange={(value) => change('whole', value)}
        />
      </div>
      <p className="bud-caps">Each category, optional</p>
      <div className="bud-ceiling-grid">
        {CEILING_KEYS.filter((key) => key !== 'whole').map((key) => (
          <MoneyField
            key={key}
            label={ceilingName(key)}
            symbol={symbol}
            value={values[key]}
            error={shown(key)}
            {...(fields[key] == null ? {} : { inputRef: fields[key] })}
            onChange={(value) => change(key, value)}
          />
        ))}
      </div>
      {said != null && <p className="desk-note">{said}</p>}
    </BudgetDialog>
  );
}

const SCOPES = [
  { key: 'event', word: 'The whole event', line: 'Every cost without its own markup or price' },
  { key: 'category', word: 'A category', line: 'Overrides the event’s' },
  { key: 'cost', word: 'One cost', line: 'Overrides both, or set at cost' },
] as const;

type MarkupScope = 'event' | 'category' | 'cost';

interface MarkupStart {
  scope: MarkupScope;
  key: string;
}

function markupSet(markups: Markups, scope: MarkupScope, key: string): number | null {
  if (scope === 'event') return markups.event;

  return (scope === 'category' ? markups.categories[key as Category] : markups.costs[key]) ?? null;
}

function MarkupDialog({
  first,
  lines,
  markups,
  start,
  onDismiss,
  onSaved,
}: {
  first: string;
  lines: readonly CostLine[];
  markups: Markups;
  start: MarkupStart;
  onDismiss: () => void;
  onSaved: (scope: MarkupScope, key: string, percent: number | null) => void;
}) {
  const [scope, setScope] = useState<MarkupScope>(start.scope);
  const priced = lines.filter((one) => lineState(one) === 'priced');
  const [category, setCategory] = useState<Category>(
    start.scope === 'category' ? (start.key as Category) : 'catering',
  );
  const [cost, setCost] = useState<string>(
    start.scope === 'cost' ? start.key : (priced[0]?.id ?? ''),
  );
  const keyOf = (one: MarkupScope) => (one === 'category' ? category : one === 'cost' ? cost : '');
  const setNow = markupSet(markups, scope, keyOf(scope));
  const typedOf = (percent: number | null) => (percent == null ? '' : String(percent));
  const [typed, setTyped] = useState(
    { markup_negative: '−5', markup_cap: '1200', markup_decimals: '20.25', markup_nan: 'twenty' }[
      first as 'markup_cap'
    ] ?? typedOf(markupSet(markups, start.scope, start.key)),
  );
  const [tried, setTried] = useState(first.startsWith('markup_'));
  const field = useRef<HTMLInputElement>(null);
  const id = useId();
  const removable = setNow != null;
  const problem = tried ? markupProblem(typed, removable) : null;
  const pick = (next: MarkupScope, key: string) => {
    setTyped(typedOf(markupSet(markups, next, key)));
    setTried(false);
  };

  return (
    <BudgetDialog
      title="Markup"
      verb={W.save}
      onDismiss={onDismiss}
      onConfirm={() => {
        setTried(true);
        if (markupProblem(typed, removable) != null) return field.current?.focus();
        onSaved(scope, keyOf(scope), typed.trim() === '' ? null : Number(typed.trim()));
      }}
    >
      <fieldset className="bud-bases">
        <legend className="desk-unseen">Markup for</legend>
        <ul className="desk-rows">
          {SCOPES.map((one) => (
            <li key={one.key}>
              <label className={scope === one.key ? 'desk-row is-picked' : 'desk-row'}>
                <input
                  type="radio"
                  className="desk-radio"
                  name={`${id}-scope`}
                  checked={scope === one.key}
                  onChange={() => {
                    setScope(one.key);
                    pick(one.key, keyOf(one.key));
                  }}
                />
                <RowWords title={one.word} lines={[one.line]} />
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      {scope === 'category' && (
        <div className="desk-field">
          <label htmlFor={`${id}-category`} className="desk-label">
            Category
          </label>
          <div className="desk-box">
            <select
              id={`${id}-category`}
              className="bud-select"
              value={category}
              onChange={(event) => {
                setCategory(event.target.value as Category);
                pick('category', event.target.value);
              }}
            >
              {(Object.keys(CATEGORY_WORDS) as Category[]).map((one) => (
                <option key={one} value={one}>
                  {CATEGORY_WORDS[one]}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
      {scope === 'cost' && (
        <div className="desk-field">
          <label htmlFor={`${id}-cost`} className="desk-label">
            Cost
          </label>
          <div className="desk-box">
            <select
              id={`${id}-cost`}
              className="bud-select"
              value={cost}
              onChange={(event) => {
                setCost(event.target.value);
                pick('cost', event.target.value);
              }}
            >
              {priced.map((one) => (
                <option key={one.id} value={one.id}>
                  {one.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
      <MoneyField
        label="Markup"
        symbol=""
        unit="%"
        value={typed}
        error={problem}
        inputRef={field}
        help={
          removable
            ? 'A share of cost: £1,000 at 25% is charged at £1,250. Leave it empty to remove it.'
            : 'A share of cost: £1,000 at 25% is charged at £1,250.'
        }
        onChange={(value) => {
          setTyped(value);
        }}
      />
      <p className="desk-note">
        Margin is a share of the client price: 20% markup is a 16.7% margin.
      </p>
    </BudgetDialog>
  );
}

type DueNowState = 'owed' | 'marked' | 'paidElsewhere' | 'cancelled' | 'gone';
type DueRefusal = 'paid' | 'cancelled' | 'plan';

interface DueItem {
  id: string;
  vendor: string;
  what: string;
  amount: number;
  dueOn: string;
  event: string;
  currency: string;
}

const GALA = { id: 'evt-gala-4', name: 'Gala Fundación Lucía', currency: 'EUR' } as const;
const REMINDER_SENT = '2026-11-01';
const SETTLED_SEVERAL: readonly string[] = [
  'due_done_several',
  'due_done_long',
  'due_done_one_word',
];
const COLLEAGUE = 'Julien Moreau';

const DUE_REFUSED: Record<DueRefusal, string> = {
  paid: `${COLLEAGUE} has already marked this paid, so nothing has changed.`,
  cancelled: 'This payment has been cancelled, so it cannot be marked paid.',
  plan: 'Payments cannot be marked paid on this organisation’s plan, so nothing has changed.',
};

/** sc-1331's reminders: the wedding's two payments, one since removed, and the gala's in euros. */
function dueItemsOf(first: string, event: SampleEvent): DueItem[] {
  const named =
    first === 'due_done_long'
      ? LONGEST_EVENT_NAME
      : first === 'due_done_one_word'
        ? ONE_WORD_EVENT_NAME
        : event.name;
  const wedding = ['p6', 'p7'].flatMap((id) => {
    const payment = PAYMENTS.find((one) => one.id === id);
    return payment == null
      ? []
      : [
          {
            id,
            vendor: vendorName(payment.vendorId),
            what: payment.what,
            amount: payment.amount,
            dueOn: payment.dueOn,
            event: named,
            currency: CURRENCY,
          },
        ];
  });
  if (first === 'due_changed')
    return [
      ...wedding,
      {
        id: 'p9',
        vendor: vendorName('v6'),
        what: 'Album',
        amount: 35000,
        dueOn: '2026-11-02',
        event: event.name,
        currency: CURRENCY,
      },
    ];
  if (first === 'due_several' || SETTLED_SEVERAL.includes(first))
    return [
      ...wedding,
      {
        id: 'g1',
        vendor: 'Floristería Lirio',
        what: 'Balance',
        amount: 120000,
        dueOn: '2026-11-06',
        event: GALA.name,
        currency: GALA.currency,
      },
    ];

  return wedding;
}

function dueStartOf(first: string, items: readonly DueItem[]): Record<string, DueNowState> {
  const all = (now: DueNowState) => Object.fromEntries(items.map((item) => [item.id, now]));
  if (first === 'due_marked') return { ...all('owed'), p6: 'marked' };
  if (first === 'due_changed') return { p6: 'paidElsewhere', p7: 'cancelled', p9: 'gone' };
  if (first === 'due_refused') return { p6: 'owed', p7: 'cancelled' };
  if (first === 'due_refused_paid') return { p6: 'paidElsewhere', p7: 'owed' };
  if (first === 'due_done' || SETTLED_SEVERAL.includes(first)) return all('paidElsewhere');

  return all('owed');
}

function dueRefusedOf(first: string): Partial<Record<string, DueRefusal>> {
  if (first === 'due_refused') return { p7: 'cancelled' };
  if (first === 'due_refused_paid') return { p6: 'paid' };
  if (first === 'due_refused_plan') return { p7: 'plan' };

  return {};
}

function monthDay(day: string): string {
  return new Intl.DateTimeFormat(LOCALE, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));
}

function dueSubline(count: number, events: number): string {
  const payments = count === 1 ? '1 payment' : `${count} payments`;

  return `From the reminder sent ${monthDay(REMINDER_SENT)} · ${payments}${
    events > 1 ? ` across ${events} events` : ''
  }`;
}

function DueNowDialog({
  event,
  first,
  onClose,
}: {
  event: SampleEvent;
  first: string;
  onClose: () => void;
}) {
  const readOnly = first === 'due_read_only' || first === 'due_refused_plan';
  const [items] = useState(() => dueItemsOf(first, event));
  const [rows, setRows] = useState<Record<string, DueNowState>>(() => dueStartOf(first, items));
  const [refused] = useState(() => dueRefusedOf(first));
  const [load, setLoad] = useState<'loading' | 'failed' | 'loaded'>(() =>
    first === 'due_loading' ? 'loading' : first === 'due_failed' ? 'failed' : 'loaded',
  );
  const events = [...new Set(items.map((item) => item.event))];
  const settled = items.every((item) => rows[item.id] !== 'owed');

  useEffect(() => {
    if (load !== 'loading' || first === 'due_loading') return;
    const timer = window.setTimeout(() => setLoad('loaded'), BUSY_MS);

    return () => window.clearTimeout(timer);
  }, [load, first]);

  if (load !== 'loaded')
    return (
      <BudgetDialog
        title="Due now"
        verb="Close"
        cancel={false}
        onDismiss={onClose}
        onConfirm={onClose}
      >
        {load === 'loading' ? (
          <BudgetLoading words="Loading the payments…" card={false} />
        ) : (
          <>
            <p className="desk-line is-ink" role="alert">
              These payments did not load. Check your connection and try again.
            </p>
            <TextAction label="Try again" onClick={() => setLoad('loading')} />
          </>
        )}
      </BudgetDialog>
    );

  if (first === 'due_not_found')
    return (
      <BudgetDialog
        title="Due now"
        verb="Close"
        cancel={false}
        onDismiss={onClose}
        onConfirm={onClose}
      >
        <p className="bud-due-done">We cannot find these payments.</p>
        <Link className="desk-text" to="/demo/events">
          Go to your events
        </Link>
      </BudgetDialog>
    );

  return (
    <BudgetDialog
      title="Due now"
      verb="Close"
      cancel={false}
      onDismiss={onClose}
      onConfirm={onClose}
    >
      {settled && (
        <p className="bud-due-done" role="status">
          Nothing left to pay from this reminder
        </p>
      )}
      <p className="desk-line">{dueSubline(items.length, events.length)}</p>
      {readOnly && <ReadOnlyLine />}
      <Rows label="Due now">
        {items.map((item) => {
          const now = rows[item.id] ?? 'owed';
          const refusal = refused[item.id];
          const amount = money(item.amount, item.currency);
          const late = now !== 'gone' && item.dueOn < TODAY;
          const where =
            now === 'gone'
              ? `${item.what} · ${item.event}`
              : `${item.what} · ${
                  late ? `Overdue since ${shortDay(item.dueOn)}` : W.due(shortDay(item.dueOn))
                } · ${item.event}`;
          const paidOn = first === 'due_changed' ? '2026-11-02' : TODAY;
          const said =
            now === 'paidElsewhere'
              ? `${where} · Paid by ${COLLEAGUE} on ${monthDay(paidOn)}`
              : now === 'cancelled'
                ? `${where} · Cancelled`
                : now === 'gone'
                  ? `${where} · No longer on the schedule`
                  : where;

          return (
            <li key={item.id}>
              {now === 'marked' ? (
                <div className="desk-row bud-row is-on" role="status">
                  <span className="bud-lead">
                    <Mark kind="yes" />
                  </span>
                  <RowWords title={item.vendor} lines={[`Marked paid · ${amount}`]} />
                  <button
                    type="button"
                    className="desk-text"
                    onClick={() => setRows((was) => ({ ...was, [item.id]: 'owed' }))}
                  >
                    <Glyph name="undo" size={16} weight={2.4} />
                    {W.undo}
                  </button>
                </div>
              ) : (
                <>
                  <BudgetRow title={item.vendor} lines={[said]} end={<Amount value={amount} />} />
                  {refusal != null && <AlertInset>{DUE_REFUSED[refusal]}</AlertInset>}
                  {now === 'owed' && !readOnly && refusal == null && (
                    <div className="bud-row-actions">
                      <TextAction
                        label="Paid"
                        onClick={() => setRows((was) => ({ ...was, [item.id]: 'marked' }))}
                      />
                      <Link
                        className="desk-text"
                        to={
                          item.event === GALA.name
                            ? `/demo/events/${GALA.id}`
                            : budgetAt('paid_more', {
                                vendor: PAYMENTS.find((one) => one.id === item.id)?.vendorId ?? '',
                              })
                        }
                      >
                        Paid a different amount
                      </Link>
                    </div>
                  )}
                </>
              )}
            </li>
          );
        })}
      </Rows>
      {settled &&
        events.map((name) => (
          <Link
            key={name}
            className="desk-text is-wraps"
            to={
              name === GALA.name ? `/demo/events/${GALA.id}` : budgetAt(undefined, { view: 'due' })
            }
          >
            {`Everything due on ${name}`}
          </Link>
        ))}
    </BudgetDialog>
  );
}
