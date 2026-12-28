import { MOST_PICKED } from '@soirely/domain';
import {
  Fragment,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Keyboard,
  Pressable,
  type StyleProp,
  StyleSheet,
  View,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';

import { focusChecked } from '../../components/Field.tsx';
import { ReadOut, moveThenSay } from '../../components/ReadOut.tsx';
import { moveFocusBack, moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import { Helper, KitMark, Notice, jewelled } from '../coverEditor/CoverEditorKit.tsx';
import { WholeLine } from '../WholeLine.tsx';
import { Chevron, Mark, Words, useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import { useArrival } from '../layerHooks.ts';
import { NextButton, useReviewColumn } from './AddingGuestsColumn.tsx';
import { Bar, type BodyHandle, Foot, Layer, LayerBody } from './AddingGuestsLayer.tsx';
import { Card, WideButton } from './AddingGuestsParts.tsx';
import { RemovedStrip } from './AddingGuestsRemoved.tsx';
import { ReviewRow, type RowActions, type RowHandle } from './AddingGuestsRow.tsx';
import {
  type Gone,
  type Judged,
  type Row,
  type Saving,
  type Summary,
  type Visited,
  nextToFix,
  removeSaid,
  rowEnd,
  sharedNames,
  stillToPick,
  visit,
} from './addingGuestsRules.ts';
import type { Source } from './addingGuestsStates.ts';
import {
  addLabel,
  introOf,
  nobodyLeft,
  peopleLine,
  removedWords,
  story,
  summaryLine,
  titleOf,
} from './addingGuestsWords.ts';
import { useSpeech } from './AddingGuestsSpeech.tsx';

const FOOT_CLEAR = 36;

export interface ReviewProps {
  source: Source;
  all: readonly Judged[];
  summary: Summary;
  picked: number;
  lastKept: string | null;
  saving: Saving;
  /** Add was pressed with rows to fix: the count stays in the foot until none are left. */
  tried: boolean;
  gone: Gone | null;
  startAt: number | null;
  covered: boolean;
  arrives: boolean;
  onRow: RowActions['onRow'];
  onRemove: (key: string) => void;
  onUndo: () => void;
  onNumbers: (key: string) => void;
  onTried: () => void;
  onAdd: () => void;
  onCancel: () => void;
  onLeave: () => void;
  onPickAgain: () => void;
}

export function Review(props: ReviewProps) {
  const { t } = useSpeech();
  const { source, all, summary, saving, gone, covered, startAt } = props;
  const title = useArrival(covered);
  const body = useRef<BodyHandle>(null);
  const reduced = useReducedMotion();
  const handles = useRef(new Map<string, RowHandle>());
  const tops = useRef(new Map<string, number>());
  const rowsTop = useRef(0);
  const visited = useRef<Visited | null>(null);
  const [opensAt] = useState(() => (startAt == null ? null : (all[startAt - 1]?.row.key ?? null)));
  const settling = useRef(opensAt != null);
  const latest = useRef(props);
  const stacked = useStacked();
  const [opened] = useState(() => Math.max(1, all.length));
  const { column, measure } = useReviewColumn(
    <Bar title={titleOf(t, source)} titleRef={useRef(null)} onCancel={() => {}} testID={UNSEEN} />,
    <Foot measured>
      <FixBar fix={opened} quiet onNext={() => {}} testID={UNSEEN} />
      <WideButton
        label={addLabel(t, opened)}
        kind="main"
        onPress={() => {}}
        testID={`${UNSEEN}.add`}
      />
    </Foot>,
  );
  const undo = useRef<ViewInstance>(null);
  const hush = useRef(() => {});
  useEffect(() => () => hush.current(), []);
  const count = useRef<TextHandle>(null);
  const button = useRef<ViewInstance>(null);
  const left = all.filter((one) => one.fix).map((one) => one.row.key);
  const [lastLeft, setLastLeft] = useState<string | null>(null);
  if (left.length === 1 && left[0] !== lastLeft) setLastLeft(left[0] ?? null);
  const [needed, setNeeded] = useState<ReadonlySet<string>>(() => new Set(left));
  if (left.some((key) => !needed.has(key))) setNeeded(new Set([...needed, ...left]));
  const answered =
    saving.at === 'unconfirmed' || (saving.at === 'review' && saving.trouble != null);
  const [told, setTold] = useState({ answered, times: 0 });
  if (told.answered !== answered)
    setTold({ answered, times: answered ? told.times + 1 : told.times });
  useEffect(() => {
    if (told.times > 0) body.current?.toStart();
  }, [told.times]);

  useEffect(() => {
    latest.current = props;
  });
  useEffect(() => {
    if (opensAt == null) return undefined;
    if (latest.current.tried) visited.current = visit(latest.current.all, opensAt);
    const settled = setTimeout(() => {
      settling.current = false;
    }, OPENS_WITHIN_MS);

    return () => clearTimeout(settled);
  }, [opensAt]);

  const settle = useCallback(() => {
    const top = opensAt == null ? undefined : tops.current.get(opensAt);
    if (settling.current && top != null) body.current?.toRow(rowsTop.current + top, false);
  }, [opensAt]);

  const letGo = () => {
    settling.current = false;
  };

  const goTo = useCallback(
    (key: string | null, toField = Keyboard.isVisible()) => {
      settling.current = false;
      if (key == null) return;
      visited.current = visit(latest.current.all, key);
      const handle = handles.current.get(key);
      const field = toField ? handle?.field() : null;
      const top = tops.current.get(key);
      if (top != null) body.current?.toRow(rowsTop.current + top, !reduced && field == null);
      if (field == null) {
        moveScreenReaderFocus(handle?.heading.current ?? null);
        return;
      }
      focusChecked(field.input);
      if (stacked)
        body.current?.land(
          [handle?.card, field.block, field.row, field.input].map((view) => view?.current ?? null),
          field.block.current,
        );
    },
    [reduced, stacked],
  );
  const next = () => goTo(nextToFix(all, visited.current));
  const skip = useCallback(() => {
    settling.current = false;
    Keyboard.dismiss();
    body.current?.toEnd();
    requestAnimationFrame(() => moveScreenReaderFocus(count.current ?? button.current));
  }, []);
  const toFirst = () =>
    goTo(nextToFix(all, null) ?? all.find((one) => one.match != null)?.row.key ?? null);
  const add = () => {
    if (saving.at === 'review' && summary.fix > 0) {
      props.onTried();
      goTo(nextToFix(all, null), true);
      return;
    }
    Keyboard.dismiss();
    props.onAdd();
  };

  const actions = useMemo<RowActions>(
    () => ({
      onRow: (key: string, change: Partial<Omit<Row, 'key'>>) => {
        settling.current = false;
        latest.current.onRow(key, change);
      },
      onNumbers: (key) => {
        Keyboard.dismiss();
        latest.current.onNumbers(key);
      },
      onNext: (key) => {
        const rows = latest.current.all;
        goTo(nextToFix(rows, visit(rows, key)));
      },
      onSkip: skip,
      onRemove: (key) => {
        settling.current = false;
        const rows = latest.current.all.map((one) => one.row);
        const { line } = removedWords(
          t,
          removeSaid(
            rows,
            rows.findIndex((row) => row.key === key),
          ),
        );
        latest.current.onRemove(key);
        hush.current();
        hush.current = moveThenSay(
          rows.length > 1 ? line : `${line} ${nobodyLeft(t, latest.current.source)}`,
          () => moveFocusBack(undo.current),
        );
      },
      register: (key, handle) => {
        if (handle == null) handles.current.delete(key);
        else handles.current.set(key, handle);
      },
      onAt: (key, y) => {
        tops.current.set(key, y);
        if (key === opensAt) settle();
      },
    }),
    [opensAt, settle, goTo, skip, t],
  );
  const putBack = (key: string) => {
    settling.current = false;
    hush.current();
    props.onUndo();
    requestAnimationFrame(() =>
      moveFocusBack(handles.current.get(key)?.heading.current ?? title.current),
    );
  };

  const shared = useMemo(() => sharedNames(all.map((one) => one.row)), [all]);
  const rows = useMemo(() => all.map((one) => one.row), [all]);
  const frozen = saving.at === 'unconfirmed' || (saving.at === 'adding' && saving.again);
  const sending = saving.at === 'adding';
  const empty = all.length === 0;
  const editable = !frozen && !empty;
  const foot = !empty && (
    <ReviewFoot
      summary={summary}
      saving={saving}
      tried={props.tried}
      column={column === true}
      countRef={count}
      buttonRef={button}
      onNext={next}
      onAdd={add}
      onLeave={props.onLeave}
    />
  );

  const strip = gone != null && (
    <RemovedStrip
      words={removedWords(t, gone.said).line}
      undoSaid={removedWords(t, gone.said).undo}
      undoRef={undo}
      onUndo={() => putBack(gone.row.key)}
      inRows
      testID="demo.addingGuests.review"
    />
  );

  return (
    <Layer
      size="review"
      covered={covered}
      arrives={props.arrives}
      onEscape={props.onCancel}
      testID="demo.addingGuests.review"
    >
      {measure}
      <Bar
        title={column ? null : titleOf(t, source)}
        titleRef={title}
        onCancel={props.onCancel}
        ruled={column === true}
        testID="demo.addingGuests.review"
      />
      <LayerBody
        handle={body}
        foot={column ? COLUMN_CLEAR : FOOT_CLEAR}
        fades={column === true}
        onTouched={letGo}
        testID="demo.addingGuests.review.body"
      >
        {column && (
          <Words
            ref={title}
            size={17}
            line={1.35}
            weight="bold"
            accessible
            accessibilityRole="header"
            style={styles.columnTitle}
          >
            {titleOf(t, source)}
          </Words>
        )}
        {empty ? (
          <>
            {strip}
            <NobodyLeft source={source} under={gone != null} onPickAgain={props.onPickAgain} />
          </>
        ) : (
          <>
            <Opening
              {...props}
              frozen={frozen}
              dimmed={sending && !frozen}
              answer={told.times === 0 ? undefined : told.times}
              underNotice={column && frozen && foot}
              onSummary={toFirst}
            />
            {column && editable && (
              <View style={sending && styles.dimmed} pointerEvents={sending ? 'none' : 'auto'}>
                <WideButton
                  label={story(t, 'skip')}
                  kind="tint"
                  style={styles.jump}
                  onPress={skip}
                  testID="demo.addingGuests.review.skip"
                />
              </View>
            )}
            <View
              style={[styles.rows, sending && !frozen && styles.dimmed]}
              pointerEvents={sending ? 'none' : 'auto'}
              onLayout={(event) => {
                rowsTop.current = event.nativeEvent.layout.y;
                settle();
              }}
            >
              {all.map((one, at) => (
                <Fragment key={one.row.key}>
                  {at === gone?.at && strip}
                  <ReviewRow
                    one={one}
                    count={all.length}
                    source={source}
                    removal={removeSaid(rows, at, shared)}
                    frozen={frozen}
                    column={column === true}
                    end={column ? rowEnd(one, { left: left.length, needed, last: lastLeft }) : null}
                    actions={actions}
                  />
                </Fragment>
              ))}
              {gone != null && gone.at >= all.length && strip}
            </View>
            {column && !frozen && <View style={styles.columnEnd}>{foot}</View>}
          </>
        )}
      </LayerBody>
      {!column && foot && <Foot>{foot}</Foot>}
    </Layer>
  );
}

const OPENS_WITHIN_MS = 1500;
const COLUMN_CLEAR = 24;
const UNSEEN = 'demo.addingGuests.measured';

function Opening({
  source,
  all,
  summary,
  picked,
  lastKept,
  saving,
  frozen,
  dimmed,
  answer,
  underNotice,
  onSummary,
}: ReviewProps & {
  frozen: boolean;
  dimmed: boolean;
  /** Changes with each answer a save gets, whose notice then takes focus. */
  answer: number | undefined;
  underNotice: ReactNode;
  onSummary: () => void;
}) {
  const { t } = useSpeech();
  const looks = summaryLine(t, summary);
  const trouble = saving.at === 'review' ? saving.trouble : null;
  const over = stillToPick(picked);
  const retries = saving.at !== 'unconfirmed' || saving.replay;

  const noticed = trouble != null || over > 0 || lastKept != null || frozen;

  return (
    <View style={styles.opening}>
      {!frozen && (
        <Words
          size={15}
          line={1.45}
          ink={tokens.colorInkSecondary}
          accessible
          style={[styles.intro, dimmed && styles.dimmed]}
          testID="demo.addingGuests.review.intro"
        >
          {introOf(t, source, all.length, summary.guests)}
        </Words>
      )}
      {trouble != null && (
        <View style={styles.afterIntro}>
          <Notice
            kind="fail"
            words={t(trouble === 'offline' ? 'guestList.offlineRefused' : 'guestList.notAdded')}
            answer={answer}
            whole
            testID="demo.addingGuests.review.trouble"
          />
          <View style={styles.kept}>
            <Helper>
              {t(trouble === 'offline' ? 'fromContacts.offlineKept' : 'fromContacts.everyoneKept')}
            </Helper>
          </View>
        </View>
      )}
      {frozen && (
        <Notice
          kind="heed"
          title={story(t, 'unconfirmed')}
          words={
            retries
              ? story(t, 'retry', { addLabel: addLabel(t, summary.guests) })
              : story(t, 'noRetry')
          }
          answer={answer}
          whole
          testID="demo.addingGuests.review.unconfirmed"
        />
      )}
      {underNotice}
      {over > 0 && !frozen && (
        <View style={styles.afterIntro}>
          <Notice
            kind="heed"
            title={story(t, 'atATime', { limit: MOST_PICKED })}
            words={`${story(t, 'showing', { shown: MOST_PICKED, picked, count: over })} ${story(t, 'whileOpen')}`}
            testID="demo.addingGuests.review.over"
          />
        </View>
      )}
      {lastKept != null && !frozen && (
        <View style={styles.afterIntro}>
          <Notice
            kind="heed"
            words={t('pastedGuests.only250', { name: lastKept })}
            testID="demo.addingGuests.review.over"
          />
        </View>
      )}
      {looks != null && (
        <View
          style={[noticed ? styles.afterNotice : styles.afterIntro, dimmed && styles.dimmed]}
          pointerEvents={dimmed ? 'none' : 'auto'}
        >
          <SummaryCard words={looks} onPress={onSummary} />
        </View>
      )}
    </View>
  );
}

function SummaryCard({ words, onPress }: { words: string; onPress: () => void }) {
  const mark = useMarkSize(17);

  return (
    <Card>
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [styles.summary, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={words}
        testID="demo.addingGuests.review.summary"
      >
        <Mark name="warn" size={mark} ink={tokens.colorBrokenText} weight={2.2} />
        <Words size={15} weight="semibold" figures style={styles.grow}>
          {words}
        </Words>
        <Chevron />
      </Pressable>
    </Card>
  );
}

function NobodyLeft({
  source,
  under,
  onPickAgain,
}: {
  source: Source;
  /** Under the line on the last row removed, which is read out with these words. */
  under: boolean;
  onPickAgain: () => void;
}) {
  const { t } = useSpeech();
  const words = nobodyLeft(t, source);
  const line = (
    <Words size={17} weight="semibold" accessible testID="demo.addingGuests.review.nobodyLeft">
      {words}
    </Words>
  );

  return (
    <View style={[styles.nobody, under && styles.nobodyUnder]}>
      {under ? line : <ReadOut words={words}>{line}</ReadOut>}
      {source === 'contacts' && (
        <WideButton
          label={t('fromContacts.pickAgain')}
          kind="tint"
          glyph="users"
          hugs
          onPress={onPickAgain}
          testID="demo.addingGuests.review.pickAgain"
        />
      )}
    </View>
  );
}

function ReviewFoot({
  summary,
  saving,
  tried,
  column,
  countRef,
  buttonRef,
  onNext,
  onAdd,
  onLeave,
}: Pick<ReviewProps, 'summary' | 'saving' | 'tried' | 'onAdd' | 'onLeave'> & {
  /** In one column it goes with the page: the count stays with the line on what to fix, and Next is in the rows. */
  column: boolean;
  countRef: RefObject<TextHandle | null>;
  buttonRef: RefObject<ViewInstance | null>;
  onNext: () => void;
}) {
  const { t } = useSpeech();
  const people = peopleLine(t, summary);
  const holding = tried && summary.fix > 0 && saving.at === 'review';
  const sending = saving.at === 'adding';

  const under = saving.at === 'unconfirmed' || (saving.at === 'adding' && saving.again);

  if (saving.at === 'unconfirmed' && !saving.replay)
    return (
      <WideButton
        label={story(t, 'returnToGuests')}
        kind="tint"
        style={column && styles.underNotice}
        onPress={onLeave}
        testID="demo.addingGuests.review.return"
      />
    );

  const counted = people != null && (column || !holding) && (
    <WholeLine
      ref={countRef}
      size={13}
      least={2 * 13}
      ink={tokens.colorInkSecondary}
      figures
      style={column ? under && styles.countUnder : styles.people}
    >
      {people}
    </WholeLine>
  );
  const button = (
    <WideButton
      ref={buttonRef}
      label={
        sending ? t('fromContacts.adding', { count: summary.guests }) : addLabel(t, summary.guests)
      }
      kind={summary.guests === 0 ? 'off' : 'main'}
      sending={sending}
      style={column && (under ? styles.underNotice : styles.columnButton)}
      onPress={onAdd}
      testID="demo.addingGuests.review.add"
    />
  );

  return (
    <>
      {holding &&
        (column ? (
          <FixLine words={t('fromContacts.fixRows', { count: summary.fix })} />
        ) : (
          <FixBar fix={summary.fix} onNext={onNext} testID="demo.addingGuests.review" />
        ))}
      {column && under ? (
        <>
          {button}
          {counted}
        </>
      ) : (
        <>
          {counted}
          {button}
        </>
      )}
    </>
  );
}

function FixBar({
  fix,
  quiet = false,
  onNext,
  testID,
}: {
  fix: number;
  quiet?: boolean;
  onNext: () => void;
  testID: string;
}) {
  const { t } = useSpeech();
  const stacked = useStacked();

  return (
    <View style={[styles.fixRow, stacked && styles.fixStacked]}>
      <FixLine
        words={t('fromContacts.fixRows', { count: fix })}
        quiet={quiet}
        style={!stacked && styles.fixBeside}
      />
      <NextButton onPress={onNext} testID={`${testID}.next`} />
    </View>
  );
}

function FixLine({
  words,
  quiet = false,
  style,
}: {
  words: string;
  /** Laid out only to be measured. */
  quiet?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const mark = useMarkSize(16);
  const drawn = [styles.fix, style, jewelled('ruby', 18, 0.22)];
  const inside = (
    <View style={styles.fixInside}>
      <View style={styles.fixMark}>
        <KitMark name="x" size={mark} ink={tokens.colorInkOnDark} weight={2.6} />
      </View>
      <Words
        size={13}
        line={1.35}
        weight="semibold"
        ink={tokens.colorInkOnDark}
        accessible
        style={styles.grow}
      >
        {words}
      </Words>
    </View>
  );

  return quiet ? (
    <View style={drawn}>{inside}</View>
  ) : (
    <ReadOut words={words} interrupts style={drawn} testID="demo.addingGuests.review.fix">
      {inside}
    </ReadOut>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: tokens.opacityPressed },
  grow: { flex: 1, minWidth: 0 },
  dimmed: { opacity: 0.6 },
  opening: { paddingBottom: 8 },
  intro: { paddingHorizontal: 4 },
  afterIntro: { marginTop: 11 },
  afterNotice: { marginTop: 8 },
  kept: { paddingTop: 6, paddingHorizontal: 4 },
  summary: {
    minHeight: 45,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingLeft: 14,
    paddingRight: 13,
  },
  rows: { gap: 8.5 },
  columnTitle: { paddingTop: 4, paddingBottom: 6 },
  columnEnd: { gap: 10, paddingTop: 14 },
  columnButton: { paddingHorizontal: 12 },
  underNotice: { marginTop: 8, paddingHorizontal: 12 },
  countUnder: { paddingTop: 10, paddingBottom: 4 },
  jump: { marginBottom: 8, paddingHorizontal: 12 },
  nobody: { gap: 10, paddingTop: 8, paddingHorizontal: 4 },
  nobodyUnder: { gap: 12, paddingTop: 16 },
  people: { paddingHorizontal: 4, paddingBottom: 10 },
  fixRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  fixStacked: { flexDirection: 'column', alignItems: 'stretch' },
  fixBeside: { flex: 1, minWidth: 0 },
  fix: {
    paddingVertical: 9,
    paddingLeft: 12,
    paddingRight: 14,
    borderRadius: 14,
  },
  fixInside: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  fixMark: { paddingTop: 1 },
});
