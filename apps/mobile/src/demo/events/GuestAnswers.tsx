import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AlertLine } from '../../components/AlertLine.tsx';
import { LineIcon } from '../../components/AccountCard.tsx';
import { AskLayer } from '../../components/AskLayer.tsx';
import { EventField, NoteBox } from '../../components/EventEdits.tsx';
import { TextField } from '../../components/Field.tsx';
import { EventNotice } from '../../components/EventNotice.tsx';
import { FocusNav, type FocusVerb } from '../../components/FocusNav.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { useKeysUp } from '../../components/keyboardWatch.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import { Row, TextAction } from '../../components/Summary.tsx';
import { Text, type TextHandle } from '../../components/Text.tsx';
import { DOCKED_SHEET_WIDTH } from '../../kit/sheet.ts';
import { tokens } from '../../theme/tokens.ts';
import { GuestAnswersContext, useGuestAnswers } from './GuestAnswersContext.ts';
import {
  type Answers,
  type Draft,
  MOST_ANSWER,
  MOST_PAIRS,
  MOST_QUESTION,
  type Pair,
  answersStart,
  draftOf,
  isAnswerState,
  mayAdd,
  removed,
  saved,
  wrongOf,
} from './GuestAnswersModel.ts';
import { GA } from './GuestAnswersWords.ts';

const ANSWER_MS = 700;
const SHEET_GAP = 8;
/** Under it the sides give way, so a notice and its Try again stay whole above the keys. */
const NARROW = 360;
const QUESTION_LINES = 4;
/** The sheet scrolls, not the field, so a long reply is there in full. */
const WHOLE = 4000;

type SetNow = (next: (now: Answers) => Answers) => void;

interface Hands {
  now: Answers;
  setNow: SetNow;
  onSave: () => void;
  onRemove: () => void;
}

/** sc-224230: what every guest reads, kept above Overview and Messages, and the sheet that changes it. */
export function GuestAnswersProvider({
  start,
  children,
}: {
  start: string | undefined;
  children: ReactNode;
}) {
  const [now, setNow] = useState(() => answersStart(start));
  const told = useRef<((words: string) => void) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current != null) clearTimeout(timer.current);
    },
    [],
  );
  const onSave = () => {
    const { draft } = now;
    if (draft == null || draft.busy) return;
    const wrong =
      wrongOf(draft.question, MOST_QUESTION) != null || wrongOf(draft.answer, MOST_ANSWER) != null;
    setNow({ ...now, draft: { ...draft, tried: true, failed: null, busy: !wrong } });
    if (wrong) return;
    timer.current = setTimeout(() => {
      setNow(saved);
      if (draft.from === 'reply') told.current?.(GA.saved);
    }, ANSWER_MS);
  };
  const onRemove = () => {
    setNow((was) =>
      was.removal == null ? was : { ...was, removal: { ...was.removal, busy: true, failed: null } },
    );
    timer.current = setTimeout(() => setNow(removed), ANSWER_MS);
  };
  const use = useMemo(
    () => ({
      now,
      ada: isAnswerState(start),
      open: () => setNow((was) => ({ ...was, open: true })),
      showToAll: (answer: string, say: (words: string) => void) => {
        told.current = say;
        setNow((was) => ({ ...was, draft: draftOf({ from: 'reply', answer }) }));
      },
    }),
    [now, start],
  );

  return (
    <GuestAnswersContext.Provider value={use}>
      <View style={styles.fill}>
        {children}
        {(now.open || now.draft != null) && (
          <AnswersSheet now={now} setNow={setNow} onSave={onSave} onRemove={onRemove} />
        )}
      </View>
    </GuestAnswersContext.Provider>
  );
}

/** A sheet on a phone, a card in the middle of an upright iPad, a panel at the right edge of one on its side. */
function AnswersSheet(hands: Hands) {
  const { now, setNow, onSave } = hands;
  const { draft, removal } = now;
  const layout = useShellLayout();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const keysUp = useKeysUp();
  const heading = useRef<TextHandle>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const failed = draft?.failed ?? null;
  const asking = removal != null;
  const phone = layout === 'phone';
  const docks = layout === 'landscape';
  const closeDraft = () => setNow((was) => ({ ...was, draft: null }));
  const closeList = () => setNow((was) => ({ ...was, open: false, said: null }));
  const onCancel = draft == null ? closeList : draft.busy ? () => {} : closeDraft;
  const verb: FocusVerb =
    draft == null
      ? { label: GA.done, on: true, onPress: closeList, testID: 'answers.done' }
      : {
          label: GA.save,
          on: true,
          busy: draft.busy,
          busyLabel: GA.saving,
          onPress: onSave,
          testID: 'answers.save',
        };
  const title =
    draft == null
      ? GA.title
      : draft.from === 'reply'
        ? GA.showTitle
        : draft.id == null
          ? GA.add
          : GA.editTitle;

  // The notice answers the verb, so it is read from its first line.
  useEffect(() => {
    if (failed != null) scroll.current?.scrollTo({ y: 0, animated: false });
  }, [failed]);

  return (
    <View style={[StyleSheet.absoluteFill, styles.scrim]} testID="answers.sheet">
      <KeyboardAvoidingView style={styles.fill} behavior="padding" testID="answers.keys">
        <View
          style={[
            styles.fill,
            phone && { paddingTop: insets.top + SHEET_GAP },
            docks && styles.atSide,
            !phone &&
              !docks && [
                styles.centred,
                {
                  paddingTop: insets.top + tokens.spaceXl,
                  paddingBottom: keysUp ? tokens.spaceXl : insets.bottom + tokens.spaceXl,
                },
              ],
          ]}
        >
          <View
            style={[
              styles.sheet,
              phone && [styles.fill, styles.onPhone],
              docks && [styles.docked, { paddingTop: insets.top }],
              !phone && !docks && styles.card,
            ]}
            accessibilityViewIsModal
            onAccessibilityEscape={onCancel}
            accessibilityElementsHidden={asking}
            importantForAccessibility={asking ? 'no-hide-descendants' : 'auto'}
          >
            <FocusNav
              key={title}
              title={title}
              titleRef={heading}
              verb={verb}
              back={undefined}
              cancels={draft != null}
              waits={draft?.busy === true}
              onCancel={onCancel}
              cancelTestID="answers.cancel"
            />
            <ScrollView
              ref={scroll}
              style={phone || docks ? styles.fill : styles.hugs}
              contentContainerStyle={[
                styles.body,
                width < NARROW && styles.narrow,
                {
                  paddingBottom:
                    tokens.space3xl + (keysUp || (!phone && !docks) ? 0 : insets.bottom),
                },
              ]}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {draft == null ? <List {...hands} /> : <Editor draft={draft} {...hands} />}
            </ScrollView>
          </View>
        </View>
      </KeyboardAvoidingView>
      {removal != null && <RemoveAsk {...hands} />}
    </View>
  );
}

const FAILED = { refused: GA.refused, lost: GA.lost, full: GA.full(MOST_PAIRS), role: GA.role };

function Editor({ draft, setNow, onSave }: Hands & { draft: Draft }) {
  const { failed } = draft;
  const change = (over: Partial<Draft>) =>
    setNow((was) => (was.draft == null ? was : { ...was, draft: { ...was.draft, ...over } }));
  const question = draft.tried ? wrongOf(draft.question, MOST_QUESTION) : null;
  const answer = draft.tried ? wrongOf(draft.answer, MOST_ANSWER) : null;

  return (
    <>
      {failed != null && (
        <EventNotice
          tone={failed === 'lost' ? 'attention' : 'broken'}
          words={FAILED[failed]}
          interrupts
          actions={
            failed === 'refused' || failed === 'lost' ? (
              <TextAction label={GA.tryAgain} onPress={onSave} testID="answers.again" />
            ) : undefined
          }
        />
      )}
      <Text size={15} weight="medium" style={styles.audience} testID="answers.audience">
        {GA.notice}
      </Text>
      <EventField
        label={GA.question}
        error={
          question == null
            ? null
            : question === 'blank'
              ? GA.blankQuestion
              : GA.longQuestion(MOST_QUESTION)
        }
      >
        <TextField
          accessibilityLabel={GA.question}
          value={draft.question}
          onChangeText={(words) => change({ question: words.replace(/\n+/gu, ' ') })}
          wrong={question != null}
          grows={QUESTION_LINES}
          autoFocus={draft.question === ''}
          testID="answers.question"
        />
      </EventField>
      <View style={styles.labelled}>
        <Text size={14} weight="semibold">
          {GA.answer}
        </Text>
        <NoteBox
          accessibilityLabel={GA.answer}
          value={draft.answer}
          onChangeText={(words) => change({ answer: words })}
          wrong={answer != null}
          tallest={WHOLE}
          testID="answers.answer"
        />
        {answer != null && (
          <AlertLine text={answer === 'blank' ? GA.blankAnswer : GA.longAnswer(MOST_ANSWER)} />
        )}
      </View>
    </>
  );
}

function List({ now, setNow }: Hands) {
  if (now.load === 'loading')
    return (
      <Text size={15} weight="medium" style={styles.secondary}>
        {GA.loading}
      </Text>
    );
  if (now.load === 'failed')
    return (
      <EventNotice
        tone="broken"
        words={GA.failed}
        actions={
          <TextAction
            label={GA.tryAgain}
            onPress={() =>
              setNow((was) => ({ ...was, load: 'ready', pairs: answersStart('two').pairs }))
            }
          />
        }
      />
    );

  return (
    <>
      {now.said != null && (
        <View style={styles.said} accessibilityLiveRegion="polite">
          <View style={styles.saidMark}>
            <Glyph name="tick" size={17} ink={tokens.colorAccent} weight={2.4} />
          </View>
          <Text size={15} weight="semibold" style={styles.grow}>
            {GA[now.said]}
          </Text>
        </View>
      )}
      {now.canChange && !mayAdd(now) && (
        <Text size={15} weight="medium" style={styles.audience}>
          {GA.full(MOST_PAIRS)}
        </Text>
      )}
      {now.pairs.length === 0 ? (
        <Text size={15} weight="medium" style={styles.audience}>
          {GA.empty}
        </Text>
      ) : (
        <View style={styles.pairs}>
          {now.pairs.map((pair) => (
            <OnePair key={pair.id} pair={pair} canChange={now.canChange} setNow={setNow} />
          ))}
        </View>
      )}
      {mayAdd(now) && (
        <TextAction
          label={GA.add}
          glyph="plus"
          onPress={() => setNow((was) => ({ ...was, said: null, draft: draftOf() }))}
          testID="answers.add"
        />
      )}
    </>
  );
}

function OnePair({ pair, canChange, setNow }: { pair: Pair; canChange: boolean; setNow: SetNow }) {
  return (
    <View style={styles.pair}>
      <Text size={15.5} weight="bold" style={styles.lines}>
        {pair.question}
      </Text>
      <Text size={15.5} style={styles.lines}>
        {pair.answer}
      </Text>
      {canChange && (
        <View style={styles.acts}>
          <TextAction
            label={GA.edit}
            accessibilityLabel={GA.editOne(pair.question)}
            onPress={() => setNow((was) => ({ ...was, said: null, draft: draftOf(pair) }))}
          />
          <TextAction
            label={GA.remove}
            accessibilityLabel={GA.removeOne(pair.question)}
            removes
            onPress={() =>
              setNow((was) => ({
                ...was,
                said: null,
                removal: { id: pair.id, busy: false, failed: null },
              }))
            }
          />
        </View>
      )}
    </View>
  );
}

const NOT_REMOVED = { refused: GA.removeRefused, lost: GA.removeLost, role: GA.removeRole };

function RemoveAsk({ now, setNow, onRemove }: Hands) {
  const failed = now.removal?.failed ?? null;
  const busy = now.removal?.busy === true;

  return (
    <AskLayer
      title={GA.removeTitle}
      line={failed == null ? GA.removeLine : NOT_REMOVED[failed]}
      alert={failed != null}
      keep={{ label: GA.cancel, off: busy, testID: 'answers.keep' }}
      confirm={{
        label: failed === 'lost' ? GA.tryAgain : GA.remove,
        removes: failed !== 'lost',
        busy: busy ? GA.removing : undefined,
        busyWords: GA.removing,
        testID: 'answers.remove',
      }}
      onKeep={() => setNow((was) => ({ ...was, removal: null }))}
      onConfirm={onRemove}
      testID="answers.ask"
    />
  );
}

/** Overview's row under Guests can write. */
export function GuestAnswersRow() {
  const use = useGuestAnswers();
  if (use == null) return null;
  const { now, open } = use;
  const line =
    now.load === 'loading'
      ? GA.loading
      : now.load === 'failed'
        ? undefined
        : now.pairs.length === 0
          ? GA.empty
          : GA.count(now.pairs.length, MOST_PAIRS);

  return (
    <View>
      <Row
        title={GA.title}
        line={line}
        lead={<LineIcon name="info" />}
        opens
        onPress={open}
        testID="answers.row"
      />
      {now.load === 'failed' && <AlertLine text={GA.failed} />}
    </View>
  );
}

/** Under a host's sent reply to a matched guest, for a member with events.manage. */
export function ShowToEveryGuest({
  reply,
  onTold,
}: {
  reply: string;
  onTold: (words: string) => void;
}) {
  const use = useGuestAnswers();
  if (use == null || !use.now.canChange) return null;

  return (
    <View style={styles.show}>
      <TextAction
        ends
        label={GA.show}
        onPress={() => use.showToAll(reply, onTold)}
        testID="answers.show"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  scrim: { backgroundColor: tokens.scrimDialog, zIndex: 20 },
  atSide: { alignItems: 'flex-end' },
  centred: { alignItems: 'center', justifyContent: 'center' },
  sheet: { backgroundColor: tokens.colorCard, overflow: 'hidden' },
  onPhone: { borderTopLeftRadius: tokens.space3xl, borderTopRightRadius: tokens.space3xl },
  docked: {
    flex: 1,
    width: DOCKED_SHEET_WIDTH,
    borderLeftWidth: 1,
    borderColor: tokens.colorBorder,
  },
  card: {
    width: '100%',
    maxWidth: 540,
    maxHeight: '100%',
    borderRadius: tokens.space3xl,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  hugs: { flexGrow: 0 },
  body: {
    gap: tokens.spaceLg,
    paddingTop: tokens.spaceLg,
    paddingHorizontal: tokens.spaceXxl,
  },
  narrow: { paddingHorizontal: tokens.spaceMd },
  audience: { color: tokens.colorInkSecondary, lineHeight: 21 },
  labelled: { gap: 7 },
  said: { flexDirection: 'row', gap: tokens.spaceSm },
  saidMark: { paddingTop: 2 },
  pairs: { gap: 10 },
  pair: {
    paddingTop: tokens.spaceMd,
    paddingHorizontal: 14,
    paddingBottom: tokens.spaceMd,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    borderRadius: 14,
    backgroundColor: tokens.colorInset,
  },
  lines: { lineHeight: 23 },
  acts: { flexDirection: 'row', gap: tokens.spaceXl, marginBottom: -tokens.spaceSm },
  show: { alignSelf: 'flex-end' },
});
