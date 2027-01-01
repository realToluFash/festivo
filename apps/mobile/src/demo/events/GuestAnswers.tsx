import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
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
import { EventNotice } from '../../components/EventNotice.tsx';
import { FocusNav, type FocusVerb } from '../../components/FocusNav.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { useKeysUp } from '../../components/keyboardWatch.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import { TextAction } from '../../components/Summary.tsx';
import { Text, type TextHandle } from '../../components/Text.tsx';
import { DOCKED_SHEET_WIDTH } from '../../kit/sheet.ts';
import { tokens } from '../../theme/tokens.ts';
import { TapRow } from '../pagePattern/PagePatternParts.tsx';
import { GuestAnswersContext, useGuestAnswers } from './GuestAnswersContext.ts';
import { AnswerWords, EventLine, NARROW, RemoveAsk } from './GuestAnswersParts.tsx';
import {
  type Answers,
  type Draft,
  MOST_ANSWER,
  MOST_PAIRS,
  MOST_QUESTION,
  type Pair,
  answersStart,
  backToDraft,
  chooseOne,
  draftClosed,
  draftOf,
  isAnswerState,
  isFull,
  listClosed,
  mayAdd,
  removed,
  roleLost,
  saved,
  shownToAll,
  wrongOf,
} from './GuestAnswersModel.ts';
import { wordsIn } from './GuestAnswersWords.ts';
import type { SampleEvent } from './EventsSample.ts';

const ANSWER_MS = 700;
const SHEET_GAP = 8;

const useWords = () => wordsIn(useTranslation().i18n.language);

type SetNow = (next: (now: Answers) => Answers) => void;

interface Hands {
  now: Answers;
  setNow: SetNow;
  onSave: () => void;
  onRemove: () => void;
  event: SampleEvent | null;
}

/** sc-224230: what every guest reads, kept above Overview and Messages, and the sheet that changes it. */
export function GuestAnswersProvider({
  start,
  event,
  kept,
  canChange = true,
  onPairs,
  onRoleLost,
  children,
}: {
  start: string | undefined;
  event: SampleEvent | null;
  /** The pairs as they were left, for a page that comes and goes over the same event. */
  kept?: readonly Pair[] | undefined;
  canChange?: boolean;
  onPairs?: (pairs: readonly Pair[]) => void;
  onRoleLost?: () => void;
  children: ReactNode;
}) {
  const GA = useWords();
  const [now, setNow] = useState(() => {
    const begun = answersStart(start);

    return {
      ...begun,
      pairs: kept ?? begun.pairs,
      canChange: begun.canChange && canChange,
    };
  });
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
      // The fifth place may have gone: then the sheet says so, and nothing was saved.
      if (draft.from === 'reply' && !(draft.id == null && isFull(now))) told.current?.(GA.saved);
    }, ANSWER_MS);
  };
  const onRemove = () => {
    setNow((was) =>
      was.removal == null ? was : { ...was, removal: { ...was.removal, busy: true, failed: null } },
    );
    timer.current = setTimeout(() => setNow(removed), ANSWER_MS);
  };
  const { pairs, load } = now;
  useEffect(() => {
    if (load === 'ready') onPairs?.(pairs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pairs, load]);
  const lost = roleLost(now);
  useEffect(() => {
    if (lost) onRoleLost?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lost]);
  const use = useMemo(
    () => ({
      now,
      ada: isAnswerState(start),
      open: () => setNow((was) => ({ ...was, open: true })),
      showToAll: (answer: string, say: (words: string) => void) => {
        told.current = say;
        setNow((was) => shownToAll(was, answer));
      },
    }),
    [now, start],
  );

  return (
    <GuestAnswersContext.Provider value={use}>
      <View style={styles.fill}>
        {children}
        {(now.open || now.draft != null) && (
          <AnswersSheet
            now={now}
            setNow={setNow}
            onSave={onSave}
            onRemove={onRemove}
            event={event}
          />
        )}
      </View>
    </GuestAnswersContext.Provider>
  );
}

/** A sheet on a phone, a card in the middle of an upright iPad, a panel at the right edge of one on its side. */
function AnswersSheet(hands: Hands) {
  const { now, setNow, onSave, event } = hands;
  const GA = useWords();
  const { removal } = now;
  const overDraft = now.waiting?.kind === 'draft';
  const draft = now.waiting == null ? now.draft : null;
  const ended = draft?.failed === 'role';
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
  const narrow = width < NARROW;
  const closeDraft = () => setNow(draftClosed);
  const closeList = () => setNow(overDraft ? backToDraft : listClosed);
  const onCancel = draft == null ? closeList : draft.busy ? () => {} : closeDraft;
  const verb: FocusVerb | null =
    draft == null
      ? {
          label: overDraft ? GA.backToDraft : GA.done,
          on: true,
          onPress: closeList,
          testID: 'answers.done',
        }
      : ended
        ? null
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
            <EventLine event={event}>
              <FocusNav
                key={`${title}:${String(ended)}`}
                title={title}
                titleRef={heading}
                verb={verb}
                back={undefined}
                cancels={draft != null}
                cancelLabel={ended ? GA.close : GA.cancel}
                waits={draft?.busy === true}
                onCancel={onCancel}
                cancelTestID="answers.cancel"
              />
            </EventLine>
            <ScrollView
              ref={scroll}
              style={phone || docks ? styles.fill : styles.hugs}
              contentContainerStyle={[
                styles.body,
                narrow && styles.narrow,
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
      {removal != null && <Removing {...hands} />}
    </View>
  );
}

function Editor({ draft, setNow, onSave }: Hands & { draft: Draft }) {
  const GA = useWords();
  const { failed } = draft;
  const ended = failed === 'role';
  const change = (over: Partial<Draft>) =>
    setNow((was) => (was.draft == null ? was : { ...was, draft: { ...was.draft, ...over } }));
  const question = draft.tried ? wrongOf(draft.question, MOST_QUESTION) : null;
  const answer = draft.tried ? wrongOf(draft.answer, MOST_ANSWER) : null;

  return (
    <>
      {failed != null && (
        <EventNotice
          tone={failed === 'lost' ? 'attention' : 'broken'}
          words={
            { refused: GA.refused, lost: GA.lost, full: GA.full(MOST_PAIRS), role: GA.role }[failed]
          }
          interrupts
          actions={
            failed === 'full' ? (
              <TextAction
                label={GA.chooseOne}
                wraps
                onPress={() => setNow(chooseOne)}
                testID="answers.choose"
              />
            ) : failed === 'role' ? undefined : (
              <TextAction label={GA.tryAgain} onPress={onSave} testID="answers.again" />
            )
          }
        />
      )}
      <Text size={15} weight="medium" style={styles.audience} testID="answers.audience">
        {GA.notice}
      </Text>
      <AnswerWords
        label={GA.question}
        value={draft.question}
        oneLine
        reads={ended}
        autoFocus={draft.question === ''}
        error={
          question == null
            ? null
            : question === 'blank'
              ? GA.blankQuestion
              : GA.longQuestion(MOST_QUESTION)
        }
        onChange={(words) => change({ question: words })}
        testID="answers.question"
      />
      <AnswerWords
        label={GA.answer}
        value={draft.answer}
        reads={ended}
        error={
          answer == null ? null : answer === 'blank' ? GA.blankAnswer : GA.longAnswer(MOST_ANSWER)
        }
        onChange={(words) => change({ answer: words })}
        testID="answers.answer"
      />
    </>
  );
}

function List({ now, setNow }: Hands) {
  const GA = useWords();
  const { waiting } = now;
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
      {waiting?.kind === 'reply' && !isFull(now) && (
        <TextAction
          label={GA.show}
          wraps
          onPress={() => setNow((was) => shownToAll(was, waiting.answer))}
          testID="answers.showNow"
        />
      )}
      {now.canChange && isFull(now) && (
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
            <OnePair
              key={pair.id}
              pair={pair}
              canChange={now.canChange}
              edits={waiting == null}
              setNow={setNow}
            />
          ))}
        </View>
      )}
      {waiting == null && mayAdd(now) && (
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

function OnePair({
  pair,
  canChange,
  edits,
  setNow,
}: {
  pair: Pair;
  canChange: boolean;
  /** Not while something waits for a place: an edit would take its form. */
  edits: boolean;
  setNow: SetNow;
}) {
  const GA = useWords();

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
          {edits && (
            <TextAction
              label={GA.edit}
              accessibilityLabel={GA.editOne(pair.question)}
              onPress={() => setNow((was) => ({ ...was, said: null, draft: draftOf(pair) }))}
            />
          )}
          <TextAction
            label={GA.removeAsks}
            accessibilityLabel={GA.removeOne(pair.question)}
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

function Removing({ now, setNow, onRemove, event }: Hands) {
  const GA = useWords();
  const { pairs, removal } = now;
  const pair = pairs.find((one) => one.id === removal?.id);
  if (removal == null || pair == null) return null;
  const { failed } = removal;
  const ended = failed === 'role';

  return (
    <RemoveAsk
      title={GA.removeTitle}
      event={event}
      question={pair.question}
      line={GA.removeLine}
      failed={
        failed == null
          ? null
          : { refused: GA.removeRefused, lost: GA.removeLost, role: GA.removeRole }[failed]
      }
      keep={ended ? GA.close : GA.cancel}
      go={ended ? null : failed === 'lost' ? GA.tryAgain : GA.remove}
      busy={removal.busy ? GA.removing : undefined}
      onKeep={() => setNow((was) => ({ ...was, removal: null }))}
      onGo={onRemove}
    />
  );
}

/** Event settings' row under Guests can write, in the Guests' page card. */
export function GuestAnswersRow() {
  const GA = useWords();
  const use = useGuestAnswers();
  if (use == null) return null;
  const { now, open } = use;
  const value =
    now.load === 'loading'
      ? GA.loading
      : now.load === 'failed'
        ? ''
        : now.pairs.length === 0
          ? GA.empty
          : GA.count(now.pairs.length, MOST_PAIRS);

  return (
    <View>
      <TapRow glyph="info" label={GA.title} value={value} onPress={open} testID="answers.row" />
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
  const GA = useWords();
  const use = useGuestAnswers();
  if (use == null || (!use.now.canChange && use.now.draft == null)) return null;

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
  narrow: { paddingTop: tokens.spaceXs, paddingHorizontal: tokens.spaceMd },
  audience: { color: tokens.colorInkSecondary, lineHeight: 21 },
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
