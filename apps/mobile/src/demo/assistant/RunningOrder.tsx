import {
  type ReactNode,
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from 'react';
import { StyleSheet, View, type ViewInstance, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Glyph } from '../../components/Glyph.tsx';
import { readOut } from '../../components/ReadOut.tsx';
import { Pill } from '../../components/SettingsParts.tsx';
import { TextAction } from '../../components/SummaryRows.tsx';
import { Text } from '../../components/Text.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import { costLine } from '../enquiries/AssistantDraftModel.ts';
import { ActionToast } from '../events/ActionToast.tsx';
import { AA, workingLine } from './assistantModel.ts';
import {
  CHIP_WORDS,
  type Chip,
  type Item,
  LEFT_FR,
  LEFT_REASON,
  type Line,
  type Proposal,
  RO,
  type RunStart,
  type Toast,
  acceptAll,
  acceptName,
  acceptOne,
  afterDraft,
  cardDay,
  chipAsked,
  dayName,
  discardName,
  discardRest,
  discardedWords,
  filledTo200,
  inTimeOrder,
  isOpen,
  isRefused,
  leftShown,
  lengthOf,
  lookedAtRun,
  openCount,
  photosMoved,
  proposalFor,
  refusedWords,
  speechesMoved,
  timeOf,
  undoLines,
  whenOf,
  whoOf,
} from './runningOrder.ts';

const LOCALE = 'en-GB';
const ANSWER_AFTER_S = 4;
const FOCUS_AFTER_MS = 250;
const SMALL = 14.5;
const SMALL_LINE = Math.ceil(SMALL * 1.4);

export interface Run {
  start: RunStart;
  items: readonly Item[];
  asked: Chip | null;
  working: string | null;
  proposal: Proposal | null;
  looked: number;
  toast: Toast | null;
  drafting: boolean;
  chipsShown: boolean;
  cost: string | null;
  ask: (chip: Chip) => void;
  typedAsk: (words: string) => boolean;
  accept: (line: Line) => void;
  acceptEvery: () => void;
  discard: (line: Line) => void;
  discardEvery: () => void;
  undo: () => void;
  closeToast: () => void;
  restart: () => void;
  someoneElse: (change: (items: Item[]) => Item[]) => void;
  acceptRef: (key: string) => (view: ViewInstance | null) => void;
  setInputFocus: (focus: () => void) => void;
}

const RunAt = createContext<Run | null>(null);

export function useRun(): Run | null {
  return useContext(RunAt);
}

/** Held above the event's areas with the conversation, so closing the sheet and turning the tablet keep the card. */
export function RunProvider({ start, children }: { start: RunStart; children: ReactNode }) {
  const [items, setItems] = useState<Item[]>(start.items);
  const [asked, setAsked] = useState<Chip | null>(start.asked);
  const [answering, setAnswering] = useState<Chip | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [proposal, setProposal] = useState<Proposal | null>(start.proposal);
  const [allowance, setAllowance] = useState(start.allowance);
  const [toast, setToast] = useState<Toast | null>(start.toast);
  const [looked, setLooked] = useState(start.proposal?.looked ?? start.items.length);
  const accepts = useRef(new Map<string, ViewInstance>());
  const focusInput = useRef<() => void>(() => undefined);
  const made = useRef(0);

  const deliver = useEffectEvent((chip: Chip) => {
    setAnswering(null);
    setElapsed(0);
    const next = proposalFor(chip, items);
    setProposal(next);
    setLooked(items.length);
    setAllowance((now) => afterDraft(now, next));
    readOut(
      next == null
        ? RO.nothing
        : next.lines.length === 0
          ? RO.nothingToAccept
          : RO.changes(next.lines.length),
    );
  });

  useEffect(() => {
    if (answering == null) return undefined;
    const tick = setInterval(() => setElapsed((now) => now + 1), 1000);
    const done = setTimeout(() => deliver(answering), ANSWER_AFTER_S * 1000);

    return () => {
      clearInterval(tick);
      clearTimeout(done);
    };
  }, [answering]);

  const value = useMemo<Run>(() => {
    const drafting = start.manage && start.draftingOn;
    const chipsShown = drafting && asked == null;
    const later = (then: () => void) => setTimeout(then, FOCUS_AFTER_MS);
    const focusAccept = (key: string | undefined) =>
      later(() => {
        const there = key == null ? undefined : accepts.current.get(key);
        if (there == null) focusInput.current();
        else moveScreenReaderFocus(there);
      });
    const nextOpen = (key: string, lines: readonly Line[]) => {
      const order = inTimeOrder(lines);
      const at = order.findIndex((one) => one.key === key);
      return [...order.slice(at + 1), ...order.slice(0, Math.max(at, 0))].find(isOpen)?.key;
    };
    const newId = () => {
      made.current += 1;
      return `assistant-${made.current}`;
    };
    const ask = (chip: Chip) => {
      setAsked(chip);
      setAnswering(chip);
      setElapsed(0);
      setProposal(null);
      setToast(null);
    };

    return {
      start,
      items,
      asked,
      working: answering == null ? null : (workingLine(elapsed, LOCALE) ?? ''),
      proposal: answering == null ? proposal : null,
      looked,
      toast,
      drafting,
      chipsShown,
      cost: chipsShown ? costLine(allowance, LOCALE) : null,
      ask,
      typedAsk: (words) => {
        const chip = chipsShown ? chipAsked(words) : null;
        if (chip == null) return false;
        ask(chip);
        return true;
      },
      accept: (line) => {
        if (proposal == null) return;
        const done = acceptOne(items, line, newId());
        const lines = proposal.lines.map((one) => (one.key === line.key ? done.line : one));
        setItems(done.items);
        setProposal({ ...proposal, lines });
        if (done.line.saved == null) readOut(`${line.title}: ${refusedWords(done.line) ?? ''}`);
        else
          setToast({
            words: line.kind === 'new' ? RO.addedOne(line.title) : RO.savedOne(line.title),
            keys: [line.key],
          });
        focusAccept(nextOpen(line.key, lines));
      },
      acceptEvery: () => {
        if (proposal == null) return;
        const done = acceptAll(items, proposal.lines.filter(isOpen), newId);
        const lines = proposal.lines.map((one) => done.lines.find((d) => d.key === one.key) ?? one);
        const saved = done.lines.filter((one) => one.saved != null);
        const refused = done.lines.filter((one) => one.saved == null);
        setItems(done.items);
        setProposal({ ...proposal, lines });
        if (saved.length > 0)
          setToast({ words: RO.savedAll(saved.length), keys: saved.map((one) => one.key) });
        if (refused.length > 0)
          readOut(refused.map((one) => `${one.title}: ${refusedWords(one) ?? ''}`).join(' '));
        later(() => focusInput.current());
      },
      discard: (line) => {
        if (proposal == null) return;
        setProposal({ ...proposal, lines: proposal.lines.filter((one) => one.key !== line.key) });
        readOut(RO.discarded(line.title));
        focusAccept(nextOpen(line.key, proposal.lines));
      },
      discardEvery: () => {
        if (proposal == null) return;
        const next = discardRest(proposal);
        setProposal(next);
        readOut(discardedWords(next) ?? '');
        later(() => focusInput.current());
      },
      undo: () => {
        if (proposal == null || toast == null) return;
        const back = undoLines(items, proposal.lines, toast.keys);
        setItems(back.items);
        setProposal({
          ...proposal,
          lines: back.lines,
          discarded: back.lines.some((one) => one.saved != null) ? proposal.discarded : null,
        });
        setToast(null);
        readOut(
          [
            back.opened.length > 0 ? RO.undoneAll(back.opened.length) : null,
            ...back.notBack.map(RO.notBack),
          ]
            .filter((one) => one != null)
            .join(' '),
        );
        focusAccept(inTimeOrder(back.lines).find((one) => back.opened.includes(one.key))?.key);
      },
      closeToast: () => setToast(null),
      restart: () => {
        setAsked(null);
        setAnswering(null);
        setProposal(null);
        setToast(null);
      },
      someoneElse: (change) => setItems((now) => change(now)),
      acceptRef: (key) => (view) => {
        if (view == null) accepts.current.delete(key);
        else accepts.current.set(key, view);
      },
      setInputFocus: (focus) => {
        focusInput.current = focus;
      },
    };
  }, [start, items, asked, answering, elapsed, proposal, looked, toast, allowance]);

  return <RunAt.Provider value={value}>{children}</RunAt.Provider>;
}

function Small({
  children,
  strong = false,
  muted = false,
}: {
  children: ReactNode;
  strong?: boolean;
  muted?: boolean;
}) {
  return (
    <Text
      size={SMALL}
      weight={strong ? 'semibold' : 'medium'}
      style={[styles.small, muted ? styles.secondary : styles.ink]}
    >
      {children}
    </Text>
  );
}

function Move({ label, from, to }: { label: string; from: string; to: string }) {
  return (
    <View style={styles.move} accessible accessibilityLabel={`${label}: ${from} ${RO.to} ${to}`}>
      <Text
        size={SMALL}
        weight="semibold"
        style={[styles.small, styles.secondary, styles.moveLabel]}
      >
        {label}
      </Text>
      <Text size={SMALL} weight="medium" style={[styles.small, styles.ink]}>
        {`${from} →`}
      </Text>
      <Text size={SMALL} weight="bold" style={[styles.small, styles.ink]}>
        {to}
      </Text>
    </View>
  );
}

function Status({ line }: { line: Line }) {
  const refused = refusedWords(line);
  if (line.at === 'added' || line.at === 'saved')
    return (
      <>
        <View style={[styles.status, styles.done]}>
          <Glyph name="tick" size={16} ink={tokens.colorInk} weight={2.4} />
          <Small strong>{line.at === 'added' ? RO.added : RO.saved}</Small>
        </View>
        {line.notBack && (
          <View style={[styles.status, styles.refused]}>
            <Glyph name="alert" size={16} ink={tokens.colorBroken} weight={2.2} />
            <View style={styles.grow}>
              <Small strong>{RO.notBack(line.title)}</Small>
            </View>
          </View>
        )}
      </>
    );
  if (refused == null) return null;

  return (
    <View style={[styles.status, styles.refused]}>
      <Glyph name="alert" size={16} ink={tokens.colorBroken} weight={2.2} />
      <View style={styles.grow}>
        <Small strong>{refused}</Small>
      </View>
    </View>
  );
}

function LineView({ line, day, run }: { line: Line; day: string; run: Run }) {
  const from = line.from;
  const open = isOpen(line);

  return (
    <View
      style={[styles.line, open ? styles.lineOpen : styles.lineSettled]}
      testID={`run.line.${line.key}`}
    >
      <View style={[styles.tag, line.kind === 'new' ? styles.tagNew : styles.tagChange]}>
        <Text size={12.5} weight="bold" style={[styles.tagText, styles.ink]}>
          {line.kind === 'new' ? RO.newItem : RO.change}
        </Text>
      </View>
      <Text size={16} weight="bold" style={[styles.title, styles.ink]}>
        {line.title}
      </Text>
      {line.kind === 'new' || from == null ? (
        <Small>{`${whenOf(line, day, LOCALE)} · ${lengthOf(line.lasts)}`}</Small>
      ) : (
        <View style={styles.moves}>
          {from.starts !== line.starts && (
            <Move
              label={RO.starts}
              from={whenOf(from, day, LOCALE)}
              to={whenOf(line, day, LOCALE)}
            />
          )}
          {from.lasts !== line.lasts && (
            <Move label={RO.lasts} from={lengthOf(from.lasts)} to={lengthOf(line.lasts)} />
          )}
        </View>
      )}
      <Small muted>{whoOf(line)}</Small>
      <Status line={line} />
      {(open || isRefused(line)) && (
        <View style={styles.acts}>
          {open && (
            <TextAction
              ref={run.acceptRef(line.key)}
              label={RO.accept}
              accessibilityLabel={acceptName(line, day, LOCALE)}
              onPress={() => run.accept(line)}
              testID={`run.accept.${line.key}`}
            />
          )}
          <TextAction
            label={RO.discard}
            plain
            accessibilityLabel={discardName(line, day, LOCALE)}
            onPress={() => run.discard(line)}
            testID={`run.discard.${line.key}`}
          />
        </View>
      )}
    </View>
  );
}

function LeftOut({ proposal, fr }: { proposal: Proposal; fr: boolean }) {
  return (
    <View style={styles.leftOut} testID="run.leftOut">
      {!fr && (
        <Text
          size={SMALL}
          weight="bold"
          accessibilityRole="header"
          style={[styles.small, styles.secondary]}
        >
          {RO.leftOut}
        </Text>
      )}
      {proposal.leftOut.map((one) => {
        const shown = leftShown(one, LOCALE);
        const reason =
          fr && one.reason === 'outOfReach' ? LEFT_FR.outOfReach : LEFT_REASON[one.reason];

        return (
          <View key={one.key} style={styles.leftLine}>
            {shown != null && <Small strong>{shown}</Small>}
            <View style={styles.status}>
              <Glyph name="alert" size={16} ink={tokens.colorBroken} weight={2.2} />
              <View style={styles.reason}>
                <Text size={SMALL} weight="bold" style={[styles.small, styles.ink]}>
                  {fr ? LEFT_FR.label : RO.leftOutLine}
                </Text>
                <Text size={SMALL} weight="medium" style={[styles.small, styles.ink, styles.grow]}>
                  {reason}
                </Text>
              </View>
            </View>
          </View>
        );
      })}
    </View>
  );
}

function Card({ proposal, run, wide }: { proposal: Proposal; run: Run; wide: boolean }) {
  const day = cardDay(proposal);
  const lines = inTimeOrder(proposal.lines);
  const cleared = discardedWords(proposal);
  const none = cleared == null && proposal.lines.length === 0 && proposal.leftOut.length > 0;

  return (
    <View style={styles.card} testID="run.card">
      <View style={styles.cardTop}>
        <Text size={17} weight="bold" accessibilityRole="header" style={[styles.title, styles.ink]}>
          {none ? RO.nothingToAccept : RO.changes(proposal.lines.length)}
        </Text>
        <Small muted>{none ? RO.notCharged : dayName(day, LOCALE)}</Small>
      </View>
      {lines.map((line) => (
        <LineView key={line.key} line={line} day={day} run={run} />
      ))}
      {cleared == null && proposal.lines.length === 0 && proposal.leftOut.length === 0 && (
        <Small muted>{RO.allDiscarded}</Small>
      )}
      {cleared != null && <Small muted>{cleared}</Small>}
      {proposal.leftOut.length > 0 && <LeftOut proposal={proposal} fr={run.start.fr} />}
      {lines.some(isOpen) && (
        <View style={[styles.cardActs, wide ? styles.cardActsRow : styles.cardActsStack]}>
          <Pill
            label={RO.acceptAll}
            kind="primary"
            full={!wide}
            height={wide ? tokens.sizeHit : 48}
            onPress={run.acceptEvery}
            testID="run.acceptAll"
          />
          <Pill
            label={RO.discard}
            kind="secondary"
            full={!wide}
            height={wide ? tokens.sizeHit : 48}
            onPress={run.discardEvery}
            testID="run.discardAll"
          />
        </View>
      )}
    </View>
  );
}

/** The chip's question and its answer, after the panel's AI line; a typed question answers as sc-3983's do. */
export function RunTalk({ run }: { run: Run }) {
  const { width } = useWindowDimensions();
  if (run.asked == null) return null;

  return (
    <View style={styles.turn} testID="run.turn">
      <View
        style={styles.question}
        accessible
        accessibilityLabel={`${AA.you}: ${CHIP_WORDS[run.asked]}`}
      >
        <Text size={16} weight="medium" style={styles.ink}>
          {CHIP_WORDS[run.asked]}
        </Text>
      </View>
      {run.working != null ? (
        run.working !== '' && <Small muted>{run.working}</Small>
      ) : (
        <View style={styles.answer}>
          {run.proposal == null ? (
            <Text size={16} style={styles.ink} testID="run.nothing">
              {RO.nothing}
            </Text>
          ) : (
            <Card proposal={run.proposal} run={run} wide={width >= 600} />
          )}
          <Text
            size={14}
            weight="semibold"
            style={[styles.small, styles.secondary]}
            testID="run.lookedAt"
          >
            {`${AA.lookedAt} ${lookedAtRun(run.looked, LOCALE).join(' · ')}`}
          </Text>
        </View>
      )}
    </View>
  );
}

/** Above the input while the conversation is empty, each chip described by the cost line. */
export function RunChips({ run }: { run: Run }) {
  if (!run.chipsShown) return null;
  const hint = run.cost ?? undefined;

  return (
    <View style={styles.chips} testID="run.chips">
      {(['draft', 'speech'] as const).map((chip) => (
        <TextAction
          key={chip}
          label={CHIP_WORDS[chip]}
          glyph="sparkle"
          wraps
          accessibilityLabel={hint == null ? CHIP_WORDS[chip] : `${CHIP_WORDS[chip]}. ${hint}`}
          onPress={() => run.ask(chip)}
          testID={`run.chip.${chip}`}
        />
      ))}
      {run.cost != null && <Small muted>{run.cost}</Small>}
    </View>
  );
}

export function RunDemo({ run }: { run: Run }) {
  if (run.proposal == null || run.proposal.lines.length === 0) return null;

  return (
    <DemoOnly title={RO.demoTitle}>
      <TextAction
        label={RO.demoPhotos}
        onPress={() => run.someoneElse(photosMoved)}
        testID="run.demo.photos"
      />
      <TextAction
        label={RO.demoSpeeches}
        onPress={() => run.someoneElse(speechesMoved)}
        testID="run.demo.speeches"
      />
      <TextAction
        label={RO.demoDelete}
        onPress={() => run.someoneElse((now) => now.filter((one) => one.id !== 'speeches'))}
        testID="run.demo.delete"
      />
      <TextAction
        label={RO.demoFill}
        onPress={() => run.someoneElse(filledTo200)}
        testID="run.demo.fill"
      />
    </DemoOnly>
  );
}

export function RunToast({ run, bottom }: { run: Run; bottom: number }) {
  if (run.toast == null) return null;

  return (
    <ActionToast
      key={run.toast.words + run.toast.keys.join()}
      words={run.toast.words}
      action={{ label: RO.undo, onPress: run.undo, testID: 'run.undo' }}
      onClose={run.closeToast}
      bottom={bottom}
    />
  );
}

/** Read-only: the Schedule area while a running order is being drafted, so a save, an undo and a refusal show beside the panel. */
export function RunSchedule({ run }: { run: Run }) {
  const days = new Map<string, Item[]>();
  for (const one of [...run.items].sort((a, b) => a.starts.localeCompare(b.starts))) {
    const day = one.starts.slice(0, 10);
    days.set(day, [...(days.get(day) ?? []), one]);
  }

  return (
    <View style={styles.schedule} testID="run.schedule">
      <Text size={15} weight="medium" style={styles.secondary} testID="run.schedule.count">
        {RO.items(run.items.length, LOCALE)}
      </Text>
      {[...days].map(([day, items]) => (
        <View key={day} style={styles.scheduleDay}>
          <Text size={15} weight="semibold" accessibilityRole="header" style={styles.ink}>
            {dayName(day, LOCALE)}
          </Text>
          <View style={styles.scheduleCard}>
            {items.map((one, at) => (
              <View
                key={one.id}
                accessible
                style={[styles.scheduleRow, at > 0 && styles.scheduleRule]}
                testID={`run.schedule.${one.id}`}
              >
                <Text size={15} weight="semibold" style={[styles.ink, styles.scheduleTime]}>
                  {timeOf(one.starts, LOCALE)}
                </Text>
                <Text size={15} weight="medium" style={[styles.ink, styles.grow]}>
                  {one.title}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

/** Tablet portrait with the sheet closed and lines still open: one line, and Review opens the sheet on the card. */
export function RunBar({ open, onReview }: { open: boolean; onReview: () => void }) {
  const run = useRun();
  const insets = useSafeAreaInsets();
  const count = openCount(run?.proposal ?? null);
  if (open || count === 0) return null;

  return (
    <View
      style={[styles.bar, { bottom: Math.max(insets.bottom, tokens.spaceLg) }]}
      testID="run.bar"
    >
      <Glyph name="sparkle" size={18} ink={tokens.colorAccentText} weight={2} />
      <Text size={15} weight="semibold" numberOfLines={1} style={[styles.ink, styles.grow]}>
        {RO.bar(count)}
      </Text>
      <Pill
        label={RO.review}
        kind="secondary"
        full={false}
        height={tokens.sizeHit}
        onPress={onReview}
        testID="run.review"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  ink: { color: tokens.colorInk },
  secondary: { color: tokens.colorInkSecondary },
  small: { lineHeight: SMALL_LINE },
  title: { lineHeight: 17 * 1.3 },
  turn: { gap: tokens.spaceMd },
  question: {
    alignSelf: 'flex-end',
    maxWidth: '86%',
    paddingHorizontal: tokens.spaceLg,
    paddingVertical: tokens.spaceSm,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorAccentTint,
  },
  answer: { gap: tokens.spaceMd },
  card: {
    gap: tokens.spaceMd,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusRow,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  cardTop: { gap: tokens.spaceHair },
  line: {
    gap: tokens.spaceXxs,
    padding: tokens.spaceMd,
    borderRadius: tokens.radiusRow,
    borderWidth: 1.5,
  },
  lineOpen: {
    borderStyle: 'dashed',
    borderColor: tokens.colorAttentionBorder,
    backgroundColor: tokens.colorCard,
  },
  lineSettled: { borderColor: tokens.colorBorder, backgroundColor: tokens.colorCard },
  tag: {
    alignSelf: 'flex-start',
    paddingHorizontal: tokens.spaceSm,
    paddingVertical: tokens.spaceHair,
    borderRadius: tokens.radiusPill,
    borderWidth: 1,
  },
  tagNew: { borderStyle: 'dashed', borderColor: tokens.colorAttentionBorder },
  tagChange: { borderColor: tokens.colorControlBorder, backgroundColor: tokens.colorInset },
  tagText: { lineHeight: 12.5 * 1.35 },
  moves: { gap: tokens.spaceHair },
  move: { flexDirection: 'row', flexWrap: 'wrap', columnGap: tokens.spaceXs },
  reason: { flex: 1, minWidth: 0, flexDirection: 'row', columnGap: tokens.spaceXs },
  moveLabel: { minWidth: 52 },
  status: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceXs,
    paddingHorizontal: tokens.spaceSm,
    paddingVertical: tokens.spaceXs,
    borderRadius: tokens.radiusInset,
  },
  done: { alignSelf: 'flex-start', backgroundColor: tokens.colorInset },
  refused: {
    borderWidth: 1,
    borderColor: tokens.colorAttentionBorder,
    backgroundColor: tokens.colorAttentionWash,
  },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceLg },
  leftOut: {
    gap: tokens.spaceSm,
    paddingTop: tokens.spaceSm,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  leftLine: { gap: tokens.spaceHair },
  cardActs: { gap: tokens.spaceSm },
  cardActsRow: { flexDirection: 'row', flexWrap: 'wrap' },
  cardActsStack: { flexDirection: 'column' },
  chips: { gap: tokens.spaceXxs, alignItems: 'flex-start' },
  schedule: { gap: tokens.spaceLg },
  scheduleDay: { gap: tokens.spaceSm },
  scheduleCard: {
    borderRadius: tokens.radiusRow,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  scheduleRow: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    paddingHorizontal: tokens.spaceLg,
    paddingVertical: tokens.spaceSm,
  },
  scheduleRule: { borderTopWidth: 1, borderTopColor: tokens.colorBorder },
  scheduleTime: { minWidth: 48, fontVariant: ['tabular-nums'] },
  bar: {
    position: 'absolute',
    left: tokens.space5xl,
    right: tokens.space5xl,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    paddingVertical: tokens.spaceSm,
    paddingLeft: tokens.spaceXl,
    paddingRight: tokens.spaceSm,
    borderRadius: tokens.radiusRow,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
    ...tokens.elevationNative.raised.ios,
    elevation: tokens.elevationNative.raised.android.elevation,
  },
});
