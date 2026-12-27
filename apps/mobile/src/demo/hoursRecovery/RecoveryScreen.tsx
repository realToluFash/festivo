import { getFixedT } from 'i18next';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { QuietButton, SecondaryButton } from '../../components/Buttons.tsx';
import { PickerLayer, type Picking, pick } from '../../components/MomentPick.tsx';
import { readOut } from '../../components/ReadOut.tsx';
import { PageToast } from '../../components/Summary.tsx';
import { Text } from '../../components/Text.tsx';
import { Title } from '../../components/Title.tsx';
import {
  moveScreenReaderFocus,
  screenReaderHolds,
  useScreenReaderOn,
} from '../../components/screenReaderFocus.ts';
import { useLayout } from '../../layout/useLayout.ts';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import { goBack } from '../DemoScreen.tsx';
import { type TimesDraft, draftOf, timesProblem } from '../shiftClock/clock.ts';
import { HoursRowView, SummaryCard } from '../shiftClock/StaffHoursScreen.tsx';
import {
  CORRECTED_AT,
  EVENT,
  HW,
  type HoursRow,
  LIVE_NOW,
  YOU,
  corrected,
  stillOnOf,
} from '../shiftClock/staffHoursModel.ts';
import type { RecoveryAskProps } from './RecoveryAsk.tsx';
import { RecoverySheet } from './RecoverySheet.tsx';
import {
  RecoveryStatus,
  type Said,
  TimesCard,
  TimesFields,
  hintsOf,
  shiftWords,
} from './RecoveryParts.tsx';
import {
  type CheckAnswer,
  type CloseAsk,
  type Recovery,
  type RecoveryState,
  actionsOf,
  afterCheck,
  askOvertaken,
  closeAsk,
  fieldsOf,
  focusGoes,
  lost,
  recordedFrom,
  recoveryStart,
  saveOn,
  shiftAfter,
} from './recoveryRules.ts';
import { LOCALE, type Language, RECOVERY_WORDS } from './recoveryWords.ts';

const ANSWERS: readonly [CheckAnswer, string][] = [
  ['saved', 'It saved'],
  ['refused', 'It was refused'],
  ['savedChanged', 'It saved, then the shift changed'],
  ['refusedChanged', 'It was refused, and the shift changed'],
  ['unknown', 'Still running, or no result'],
  ['unknownChanged', 'No result, and the shift changed'],
  ['failed', 'The check fails'],
  ['staffLost', 'No longer manages staff'],
  ['eventLost', 'No longer on the event'],
  ['otherManager', 'Sent by another manager'],
];

/** With a screen reader on, a chosen answer waits this long, time to stay on the action or move off it before the answer comes. */
const READER_WAIT_MS = 8000;

type Answer = { check: CheckAnswer } | { loads: boolean };

interface Sheet {
  id: string;
  first: TimesDraft;
  draft: TimesDraft;
  recovery: Recovery | null;
  question: CloseAsk;
}

/** Staff, Hours, Correct times (sc-203599): a save whose reply was lost, checked without sending the correction again. */
export function RecoveryScreen({ state, language }: { state: RecoveryState; language: Language }) {
  const [start] = useState(() => recoveryStart(state));
  const [rows, setRows] = useState(start.rows);
  const [sheet, setSheet] = useState<Sheet | null>(
    start.open == null
      ? null
      : { ...start.open, draft: openingDraft(start.rows, start.open, start.live) },
  );
  const [openings, setOpenings] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const opener = useRef<ViewInstance | null>(null);
  const insets = useSafeAreaInsets();
  const phone = useLayout().kind === 'phone';
  const said: Said = {
    t: getFixedT(language),
    locale: LOCALE[language],
    words: RECOVERY_WORDS[language],
  };

  return (
    <View style={styles.page}>
      <ScrollView
        contentContainerStyle={[
          phone ? styles.bodyPhone : styles.bodyTablet,
          {
            paddingTop: insets.top + tokens.spaceSm,
            paddingBottom: insets.bottom + tokens.space3xl,
          },
        ]}
        testID={`recovery.${state}`}
      >
        <View style={styles.column}>
          <View style={styles.back}>
            <QuietButton label="Back" onPress={goBack} testID="recovery.back" />
          </View>
          <Title size={tokens.typeTitlePhone.size} accessibilityRole="header">
            {HW.heading(EVENT)}
          </Title>
          <SummaryCard rows={rows} live={start.live} />
          <View style={styles.list} accessibilityRole="list">
            {rows.map((one) => (
              <HoursRowView
                key={one.id}
                one={one}
                live={start.live}
                phone={phone}
                manage
                onCorrect={(ref) => {
                  opener.current = ref;
                  const first = draftOf(one, one, stillOnOf(one, start.live));
                  setSheet({ id: one.id, first, draft: first, recovery: null, question: null });
                  setOpenings((n) => n + 1);
                }}
              />
            ))}
          </View>
        </View>
      </ScrollView>
      <CorrectSheet
        key={openings}
        sheet={sheet}
        rows={rows}
        live={start.live}
        said={said}
        opener={opener}
        onSheet={setSheet}
        onRow={(next) => setRows(rows.map((one) => (one.id === next.id ? next : one)))}
        onSaved={(name) => {
          const words = said.t('staffHours.saved', { name });
          setSheet(null);
          setToast(words);
          readOut(words);
        }}
      />
      {toast != null && (
        <PageToast
          words={toast}
          onClose={() => setToast(null)}
          bottom={insets.bottom + tokens.spaceXl}
        />
      )}
    </View>
  );
}

function openingDraft(
  rows: readonly HoursRow[],
  open: { id: string; recovery: Recovery },
  live: boolean,
): TimesDraft {
  const row = rows.find((one) => one.id === open.id);

  return open.recovery.latest === 'shown' && row != null
    ? draftOf(row, row, stillOnOf(row, live))
    : open.recovery.submitted;
}

function CorrectSheet({
  sheet,
  rows,
  live,
  said,
  opener,
  onSheet,
  onRow,
  onSaved,
}: {
  sheet: Sheet | null;
  rows: readonly HoursRow[];
  live: boolean;
  said: Said;
  opener: React.RefObject<ViewInstance | null>;
  onSheet: (sheet: Sheet | null) => void;
  onRow: (row: HoursRow) => void;
  onSaved: (name: string) => void;
}) {
  const { t, words } = said;
  const [drawn, setDrawn] = useState(sheet);
  if (sheet != null && sheet !== drawn) setDrawn(sheet);
  const row = rows.find((one) => one.id === drawn?.id);
  const [saving, setSaving] = useState(false);
  const [pressed, setPressed] = useState(0);
  const [answered, setAnswered] = useState(0);
  const [loads, setLoads] = useState(0);
  const [focusedAnswer, setFocusedAnswer] = useState<number | null>(null);
  const [focusedLoad, setFocusedLoad] = useState<number | null>(null);
  const [coming, setComing] = useState<{ answer: Answer; afterMs: number } | null>(null);
  const firstAction = useRef<ViewInstance | null>(null);
  const secondAction = useRef<ViewInstance | null>(null);
  const readerOn = useScreenReaderOn();
  const [toTop, setToTop] = useState(0);
  const [picking, setPicking] = useState<Picking | null>(null);
  const recovery = drawn?.recovery ?? null;
  const question = sheet?.question ?? null;
  const settled = recovery?.original === 'saved' && !recovery.shiftChanged;

  function change(next: Partial<Sheet>): void {
    if (sheet != null) onSheet({ ...sheet, ...next });
  }

  function save(): void {
    if (sheet == null || row == null) return;
    setPressed((n) => n + 1);
    if (timesProblem(sheet.draft, stillOnOf(row, live)) != null) return;
    setSaving(true);
  }

  function replyLost(): void {
    if (sheet == null) return;
    setSaving(false);
    setPressed(0);
    setAnswered(0);
    setLoads(0);
    setFocusedAnswer(null);
    setFocusedLoad(null);
    setToTop((n) => n + 1);
    change({ recovery: lost(sheet.draft) });
  }

  function replied(): void {
    if (sheet == null || row == null) return;
    onRow(corrected(row, sheet.draft, YOU, live ? LIVE_NOW : CORRECTED_AT));
    onSaved(row.name);
  }

  function choose(answer: Answer): void {
    if (recovery == null) return;
    setComing({ answer, afterMs: readerOn ? READER_WAIT_MS : 0 });
    if (!readerOn) return;
    const place = actionsOf(recovery).indexOf('check' in answer ? 'check' : 'latest');
    moveScreenReaderFocus((place === 0 ? firstAction : secondAction).current);
  }

  function hear(answer: CheckAnswer, held: number | null): void {
    if (sheet == null || row == null || recovery == null) return;
    const already = recovery.shiftChanged;
    const next = afterCheck(recovery, answer);
    const now = already ? row : shiftAfter(row, recovery.submitted, answer, live);
    onRow(now);
    const count = answer === 'failed' ? answered : answered + 1;
    setAnswered(count);
    const overtaken = askOvertaken(question, closeAsk(next, sheet.draft, sheet.first, now));
    if (overtaken || focusGoes(next, held)) setFocusedAnswer(count);
    setFocusedLoad(null);
    change({ recovery: next, question: overtaken ? null : question });
  }

  function loaded(works: boolean, held: number | null): void {
    if (sheet == null || row == null || recovery == null) return;
    const next: Recovery = { ...recovery, latest: works ? 'shown' : 'failed' };
    const draft = works ? draftOf(row, row, stillOnOf(row, live)) : sheet.draft;
    const overtaken = askOvertaken(question, closeAsk(next, draft, sheet.first, row));
    if (works) {
      setLoads(loads + 1);
      if (overtaken || focusGoes(next, held)) setFocusedLoad(loads + 1);
      else readOut(words.latest);
    }
    change({ draft, recovery: next, question: overtaken ? null : question });
  }

  const arrive = useEffectEvent((answer: Answer, held: number | null) => {
    setComing(null);
    if ('check' in answer) hear(answer.check, held);
    else loaded(answer.loads, held);
  });

  useEffect(() => {
    if (coming == null) return;
    let gone = false;
    const timer = setTimeout(() => {
      void Promise.all(
        [firstAction, secondAction].map((action) => screenReaderHolds(action.current)),
      ).then((holds) => {
        const place = holds.indexOf(true);
        if (!gone) arrive(coming.answer, place === -1 ? null : place);
      });
    }, coming.afterMs);

    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [coming]);

  function cancel(): void {
    if (sheet == null || row == null) return;
    const ask = closeAsk(recovery, sheet.draft, sheet.first, row);
    if (ask == null) onSheet(null);
    else change({ question: ask });
  }

  const leaving = {
    onKeep: () => change({ question: null }),
    onConfirm: () => onSheet(null),
  };
  const ask: RecoveryAskProps | null =
    question === 'leave'
      ? {
          title: words.leaveTitle,
          line: words.leaveLine,
          keep: { label: words.stay, testID: 'recovery.stay' },
          confirm: { label: words.leave, testID: 'recovery.leave' },
          ...leaving,
        }
      : question === 'discard'
        ? {
            title: t('eventEdit.discardTitle'),
            line: t('eventEdit.discardLine'),
            keep: { label: t('eventEdit.keepEditing'), testID: 'recovery.keep' },
            confirm: { label: t('eventEdit.discard'), testID: 'recovery.discard' },
            ...leaving,
          }
        : null;

  function pickDate(side: 'in' | 'out'): void {
    if (sheet == null) return;
    const { draft } = sheet;
    pick(
      {
        title: t('staffHours.date'),
        mode: 'date',
        field:
          side === 'in'
            ? { date: draft.inDate, time: draft.inTime }
            : { date: draft.outDate, time: draft.outTime },
        take: ({ date }) =>
          change({ draft: { ...draft, [side === 'in' ? 'inDate' : 'outDate']: date } }),
      },
      setPicking,
    );
  }

  return (
    <RecoverySheet
      open={sheet != null}
      title={t('staffHours.correct')}
      cancel={settled ? null : { label: t('staffHours.cancel'), testID: 'recovery.cancel' }}
      waits={saving}
      onCancel={cancel}
      verb={
        settled
          ? {
              label: t('eventForm.pickerDone'),
              on: true,
              onPress: () => onSheet(null),
              testID: 'recovery.done',
            }
          : {
              label: t('eventEdit.savePart'),
              busyLabel: t('staffHours.saving'),
              busy: saving,
              on: !saving && drawn != null && row != null && saveOn(recovery, drawn.draft, row),
              onPress: save,
              testID: 'recovery.save',
            }
      }
      opener={opener}
      ask={ask}
      over={
        picking == null
          ? null
          : {
              layer: (
                <PickerLayer
                  picking={picking}
                  locale={said.locale}
                  onClose={() => setPicking(null)}
                />
              ),
              onClose: () => setPicking(null),
            }
      }
      toTop={toTop}
    >
      {drawn != null && row != null && (
        <>
          {recovery != null && (
            <RecoveryStatus
              recovery={recovery}
              answered={answered}
              takesFocus={focusedAnswer === answered}
              firstRef={firstAction}
              secondRef={secondAction}
              said={said}
              onCheck={() => change({ recovery: { ...recovery, check: 'checking' } })}
              onLatest={() => change({ recovery: { ...recovery, latest: 'loading' } })}
            />
          )}
          <View style={styles.who}>
            <Text size={17} weight="semibold" wholeLines={1.3} accessibilityRole="header">
              {row.name}
            </Text>
            <Text size={tokens.typeBodyPhone.size} muted wholeLines={1.35} style={styles.figures}>
              {shiftWords(row, said)}
            </Text>
          </View>
          <Times
            sheet={drawn}
            row={row}
            stillOn={stillOnOf(row, live)}
            pressed={pressed}
            submitting={saving}
            shownBy={focusedLoad === loads ? loads : undefined}
            said={said}
            onDraft={(draft) => change({ draft })}
            onPickDate={pickDate}
          />
          {saving && (
            <DemoOnly title="Demo only: how Soirely answers Save">
              <SecondaryButton label="Saved" onPress={replied} testID="recovery.demo.saved" />
              <SecondaryButton
                label="The reply is lost"
                onPress={replyLost}
                testID="recovery.demo.lost"
              />
            </DemoOnly>
          )}
          {coming == null && recovery?.check === 'checking' && (
            <DemoOnly title="Demo only: what the check finds">
              {ANSWERS.map(([answer, label]) => (
                <SecondaryButton
                  key={answer}
                  label={label}
                  onPress={() => choose({ check: answer })}
                  testID={`recovery.demo.${answer}`}
                />
              ))}
            </DemoOnly>
          )}
          {coming == null && recovery?.latest === 'loading' && (
            <DemoOnly title="Demo only: how the latest times load">
              <SecondaryButton
                label="They load"
                onPress={() => choose({ loads: true })}
                testID="recovery.demo.loads"
              />
              <SecondaryButton
                label="The load fails"
                onPress={() => choose({ loads: false })}
                testID="recovery.demo.loadFails"
              />
            </DemoOnly>
          )}
        </>
      )}
    </RecoverySheet>
  );
}

function Times({
  sheet,
  row,
  stillOn,
  pressed,
  submitting,
  shownBy,
  said,
  onDraft,
  onPickDate,
}: {
  sheet: Sheet;
  row: HoursRow;
  stillOn: boolean;
  pressed: number;
  submitting: boolean;
  /** The load that took Show the latest away from under screen reader focus. */
  shownBy: number | undefined;
  said: Said;
  onDraft: (draft: TimesDraft) => void;
  onPickDate: (side: 'in' | 'out') => void;
}) {
  const { recovery, draft } = sheet;
  const { words } = said;
  const hints = hintsOf(row, stillOn, said);
  const fields = recovery == null ? 'editSubmitted' : fieldsOf(recovery);
  const both = fields === 'readLatest' || fields === 'editLatest';
  const edits = {
    draft,
    hints,
    problem: pressed > 0 ? timesProblem(draft, stillOn) : null,
    attempt: pressed,
    submitting,
    said,
    onDraft,
    onPickDate,
  };

  return (
    <>
      {recovery != null && (fields === 'submitted' || both) && (
        <TimesCard
          heading={both ? words.submitted : undefined}
          times={recordedFrom(recovery.submitted)}
          hints={both || recovery.shiftChanged || recovery.access !== 'allowed' ? undefined : hints}
          said={said}
          testID="recovery.submitted"
        />
      )}
      {fields === 'confirmed' && (
        <TimesCard times={row} hints={hints} said={said} testID="recovery.confirmed" />
      )}
      {fields === 'readLatest' && (
        <TimesCard
          heading={words.latest}
          times={row}
          hints={hints}
          shownBy={shownBy}
          said={said}
          testID="recovery.latest"
        />
      )}
      {fields === 'editSubmitted' && <TimesFields {...edits} />}
      {fields === 'editLatest' && (
        <TimesFields {...edits} heading={words.latest} shownBy={shownBy} />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tokens.colorPage },
  bodyPhone: { paddingHorizontal: tokens.spaceLg },
  bodyTablet: { paddingHorizontal: tokens.spaceXl, alignItems: 'center' },
  column: { width: '100%', maxWidth: 1040, gap: tokens.spaceLg },
  back: { alignItems: 'flex-start' },
  list: { gap: tokens.spaceSm },
  who: { gap: tokens.spaceHair, paddingHorizontal: tokens.spaceXxs },
  figures: { fontVariant: ['tabular-nums'] },
});
