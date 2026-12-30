import {
  type ComponentProps,
  type ReactNode,
  type RefObject,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  AppState,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
  type ViewInstance,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EscapeAsBackView } from '../../../modules/escape-as-back/index.ts';
import { EscapeAsBack } from '../../components/EscapeAsBack.tsx';
import { useReadOut, useSendingWords } from '../../components/ReadOut.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import {
  type ScreenReaderTarget,
  moveKeys,
  moveKeysBack,
  moveScreenReaderFocus,
} from '../../components/screenReaderFocus.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import { SilentWindowName, useFocusBack, useWindowTurn } from '../../components/Sheet.tsx';
import { TurningMark } from '../../components/Summary.tsx';
import { Text } from '../../components/Text.tsx';
import { useDrawnWidths, useMeasuredAt } from '../../components/Title.tsx';
import { sendingName } from '../../kit/readOut.ts';
import { TURNS_WITH_THE_APP } from '../../layout/orientations.ts';
import { androidDp, cutRoom, wordsIn } from '../../layout/textSize.ts';
import { useOpenSheet } from '../../openSheets.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import { useModalOpen } from '../../updateRequired.ts';
import type { Language } from '../addingGuests/addingGuestsWords.ts';
import { MoreFade } from '../automaticMessages/AutomaticParts.tsx';
import { KitMark, LOOK, jewelled } from '../coverEditor/CoverEditorKit.tsx';
import { speechIn } from '../guestPage/guestPageWords.ts';
import {
  AtFirstLine,
  Grown,
  Words,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { WholeLine } from '../WholeLine.tsx';
import { StayingBar, useWholeWindow } from '../writeToGuests/WriteLayer.tsx';
import {
  type Ask,
  type AskOpen,
  ENDS,
  PAD,
  SIDE,
  brokenWhereNeeded,
} from './makeLiveQuestionRules.ts';
import { BREAKS, CONFIRM_LINE } from './makeLiveQuestionWords.ts';
import { useQuestionScroll } from './useQuestionScroll.ts';
import { useQuestionSize } from './useQuestionSize.ts';

const UNDER_STATUS = 12;
const TITLE = 20;
const LINE = 15;
const ANSWER = 16;
const NBSP = '\u00a0';

/** A window of a set size with words at a set size, for a phone to draw as it stands `y` down the screen. */
export interface QuestionWindow {
  width: number;
  height: number;
  top: number;
  textScale: number;
  y: number;
}

/** Expo Go has no EscapeAsBack: there Android takes the window down on Escape and says nothing, and the page under it has the focus again. */
function useClosedUnheard(shown: boolean, onClosed: () => void) {
  useEffect(() => {
    if (!shown || Platform.OS !== 'android' || EscapeAsBackView != null) return undefined;
    const back = AppState.addEventListener('focus', onClosed);

    return () => back.remove();
  }, [shown, onClosed]);
}

/** Make live's question, over everything and in a window of its own. */
export function MakeLiveQuestion({
  ask,
  name,
  language = 'en',
  opener,
  atEnd = false,
  drawnIn = null,
  onKeep,
  onConfirm,
}: {
  ask: Ask;
  name: string;
  language?: Language;
  opener: RefObject<ScreenReaderTarget | null>;
  atEnd?: boolean;
  drawnIn?: QuestionWindow | null;
  onKeep: () => void;
  onConfirm: () => void;
}) {
  const reduced = useReducedMotion();
  const open = ask.at !== 'closed';
  const { shown, gone } = useWindowTurn(useModalOpen(open));
  const { fontScale } = useWindowDimensions();
  const grown = useContext(Grown);

  useFocusBack(open, opener);
  useOpenSheet(open, onKeep, ask.at === 'making');
  useClosedUnheard(shown, onKeep);

  return (
    <Modal
      visible={shown}
      transparent
      animationType={reduced ? 'none' : 'fade'}
      supportedOrientations={TURNS_WITH_THE_APP}
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onKeep}
      onDismiss={gone}
    >
      {Platform.OS === 'android' && <SilentWindowName />}
      <EscapeAsBack />
      {open && (
        <Grown.Provider value={drawnIn == null ? grown : drawnIn.textScale / fontScale}>
          <InWindow drawnIn={drawnIn}>
            <Question
              ask={ask}
              name={name}
              language={language}
              atEnd={atEnd}
              drawnIn={drawnIn}
              onKeep={onKeep}
              onConfirm={onConfirm}
            />
          </InWindow>
        </Grown.Provider>
      )}
    </Modal>
  );
}

function InWindow({ drawnIn, children }: { drawnIn: QuestionWindow | null; children: ReactNode }) {
  if (drawnIn == null) return children;
  const { width, height, y } = drawnIn;

  return (
    <View style={[styles.outside, { paddingTop: y }]}>
      <View style={[styles.window, { width, height }]}>{children}</View>
    </View>
  );
}

function Question({
  ask,
  name,
  language,
  atEnd,
  drawnIn,
  onKeep,
  onConfirm,
}: {
  ask: AskOpen;
  name: string;
  language: Language;
  atEnd: boolean;
  drawnIn: QuestionWindow | null;
  onKeep: () => void;
  onConfirm: () => void;
}) {
  const { t } = speechIn(language);
  const { at, turn } = ask;
  const changed = at === 'changed';
  const making = at === 'making';
  const failed = at === 'failed' ? t('eventLive.failed') : null;
  const title = changed ? t('eventLive.changedElsewhere') : t('eventLive.confirmTitle', { name });
  const line = changed ? t('eventLive.nowState_live') : CONFIRM_LINE[language];
  const labels = changed
    ? [t('eventLive.close')]
    : [t('eventLive.makeLive'), t('eventLive.notYet')];

  const phone = useShellLayout() === 'phone';
  const stacked = useStacked();
  const insets = useSafeAreaInsets();
  const whole = useWholeWindow();
  const space = {
    across: drawnIn?.width ?? whole.width,
    down: drawnIn?.height ?? whole.height,
    top: (drawnIn?.top ?? insets.top) + UNDER_STATUS,
    foot: SIDE,
  };
  const { word, measure } = useWidestWord(title, line, labels);
  const size = useQuestionSize({
    space,
    phone,
    larger: stacked,
    word,
    says: [title, line, ...labels].join('\n'),
    still: making || at === 'failed',
  });
  const scroll = useRef<ScrollViewInstance>(null);
  const confirm = useRef<ViewInstance>(null);
  const keep = useRef<ViewInstance>(null);
  const body = useQuestionScroll(ask, atEnd || making || failed != null, {
    scroll,
    confirm,
    keep,
  });
  const heading = useRef<ViewInstance>(null);
  const armed = useArmed({ ready: size.shown && !making, turn, heading, stays: failed != null });

  useReadOut(failed, { interrupts: true });

  return (
    <View style={[styles.scrim, { paddingTop: space.top, paddingBottom: size.foot }]}>
      {measure}
      <View
        style={[styles.box, { width: size.width }, !size.shown && styles.unseen]}
        accessibilityViewIsModal
        onAccessibilityEscape={onKeep}
        role="alertdialog"
        testID="demo.makeLive.question"
      >
        <ScrollView
          ref={scroll}
          style={styles.shrink}
          contentContainerStyle={styles.inside}
          bounces={false}
          showsVerticalScrollIndicator={Platform.OS === 'android'}
          persistentScrollbar
          {...body.handlers}
          onContentSizeChange={(across, high) => {
            size.onSized(across, high);
            body.handlers.onContentSizeChange(across, high);
          }}
          testID="demo.makeLive.body"
        >
          <View
            ref={heading}
            accessible
            accessibilityRole="header"
            accessibilityLabel={title}
            testID="demo.makeLive.title"
          >
            <WholeWording size={TITLE} line={1.25} weight="bold" tracking={-0.01}>
              {title}
            </WholeWording>
          </View>
          <Sentence breaks={changed ? [] : BREAKS[language]}>{line}</Sentence>
          {failed != null && <NotMade>{failed}</NotMade>}
          <View style={styles.answers} onLayout={body.answersAt} testID="demo.makeLive.answers">
            {changed ? (
              <AnswerButton
                key="close"
                ref={keep}
                label={t('eventLive.close')}
                look="main"
                armed={armed}
                {...body.answer('keep', onKeep)}
                testID="demo.makeLive.close"
              />
            ) : (
              <>
                <AnswerButton
                  ref={confirm}
                  label={t('eventLive.makeLive')}
                  busy={making ? t('eventLive.making') : undefined}
                  look="main"
                  armed={armed}
                  {...body.answer('confirm', onConfirm)}
                  testID="demo.makeLive.confirm"
                />
                <AnswerButton
                  ref={keep}
                  label={t('eventLive.notYet')}
                  look={making ? 'off' : 'tint'}
                  armed={armed}
                  {...body.answer('keep', onKeep)}
                  testID="demo.makeLive.keep"
                />
              </>
            )}
          </View>
        </ScrollView>
        {Platform.OS !== 'android' && (
          <StayingBar at={{ top: 0, ...body.bar }} blank={1} down={body.down} />
        )}
        <View
          style={[StyleSheet.absoluteFill, !body.under && styles.unseen]}
          pointerEvents="none"
          testID="demo.makeLive.under"
        >
          <MoreFade on="card" shown />
          <View style={styles.shade} />
        </View>
      </View>
    </View>
  );
}

/** Whether a press may begin: once the question has settled, with focus on its title, and again each time its buttons become available. After a failed try focus stays where it is. */
function useArmed({
  ready,
  turn,
  heading,
  stays,
}: {
  ready: boolean;
  turn: number;
  heading: RefObject<ViewInstance | null>;
  stays: boolean;
}): boolean {
  const phone = useShellLayout() === 'phone';
  const [armed, setArmed] = useState(0);

  useEffect(() => {
    if (!ready || armed === turn) return undefined;
    const settled = setTimeout(() => {
      if (!stays) {
        if (turn === 1 || phone) moveScreenReaderFocus(heading.current);
        else moveKeysBack(heading.current);
        if (turn > 1 && phone) moveKeys(heading.current);
      }
      setArmed(turn);
    }, SETTLED_MS);

    return () => clearTimeout(settled);
  }, [ready, armed, turn, heading, stays, phone]);

  return ready && armed === turn;
}

function useWidestWord(title: string, line: string, labels: readonly string[]) {
  const grown = useContext(Grown);
  const { fontScale } = useWindowDimensions();
  const at = (size: number) => [size * grown, size * grown * fontScale] as const;
  const titles = useDrawnWidths([title], ...at(TITLE), { weight: 'bold' });
  const lines = useDrawnWidths([line], ...at(LINE), {});
  const answers = useDrawnWidths(labels, ...at(ANSWER), { weight: 'semibold' });
  const ready = titles.ready && lines.ready && answers.ready;

  return {
    word: ready
      ? Math.max(
          titles.widest(title),
          lines.widest(line),
          ...labels.map((label) => answers.widest(label) + 2 * PAD),
        )
      : null,
    measure: (
      <>
        {titles.measure}
        {lines.measure}
        {answers.measure}
      </>
    ),
  };
}

/** What Make live does, at the size asked for: a word wider than the line breaks where its language breaks it, and is read out whole. */
function Sentence({ breaks, children }: { breaks: readonly string[]; children: string }) {
  const grown = useContext(Grown);
  const { fontScale } = useWindowDimensions();
  const start = LINE * grown * fontScale;
  const { widest, measure } = useDrawnWidths(wordsIn([children]), LINE * grown, start, {});
  const [room, setRoom] = useState(0);
  const key = `${start}|${room}|${children}`;
  const [cut, setCut] = useState<{ key: string; width: number } | null>(null);
  const line = cut?.key === key ? Math.min(room, cut.width) : room;

  return (
    <View
      onLayout={(event) => setRoom(event.nativeEvent.layout.width)}
      testID="demo.makeLive.sentence"
    >
      {measure}
      <Words
        size={LINE}
        line={1.45}
        ink={tokens.colorInkSecondary}
        accessible
        accessibilityLabel={children}
        onTextLayout={({ nativeEvent }) => {
          const width = cutRoom(nativeEvent.lines);
          if (width != null && cut?.key !== key) setCut({ key, width });
        }}
        testID="demo.makeLive.line"
      >
        {room === 0 ? children : brokenWhereNeeded(children, breaks, (word) => widest(word) > line)}
      </Words>
    </View>
  );
}

/** Words that step down rather than break inside one, from the first accessibility size of the device itself. */
function WholeWording({
  size,
  tracking = 0,
  centred = false,
  accessible = false,
  style,
  children,
  ...look
}: Omit<ComponentProps<typeof WholeLine>, 'least' | 'ref' | 'room' | 'heading'> & {
  tracking?: number;
}) {
  const grown = useContext(Grown);
  const stacked = useStacked();
  const spoken = { ...look, accessible, style };

  return stacked && grown <= 1 ? (
    <WholeLine {...spoken} size={size * grown} centred={centred}>
      {children}
    </WholeLine>
  ) : (
    <Words {...spoken} size={size} tracking={tracking} style={[style, centred && styles.centred]}>
      {children}
    </Words>
  );
}

function NotMade({ children }: { children: string }) {
  const mark = useMarkSize(16);

  return (
    <View
      style={[styles.notMade, jewelled('ruby', 18, 0.22)]}
      accessibilityRole="alert"
      testID="demo.makeLive.failed"
    >
      <AtFirstLine on words={LINE} line={1.27} mark={mark}>
        <KitMark name="x" size={mark} ink={tokens.colorInkOnDark} weight={2.4} />
      </AtFirstLine>
      <WholeWording
        size={LINE}
        line={1.27}
        weight="bold"
        ink={tokens.colorInkOnDark}
        accessible
        style={styles.grow}
      >
        {children}
      </WholeWording>
    </View>
  );
}

const INK = {
  main: tokens.colorInkOnDark,
  tint: tokens.colorAccent,
  off: tokens.colorInkTertiary,
} as const;

function AnswerButton({
  ref,
  label,
  busy,
  look,
  armed,
  testID,
  ...presses
}: {
  ref: RefObject<ViewInstance | null>;
  label: string;
  busy?: string | undefined;
  look: keyof typeof INK;
  armed: boolean;
  testID: string;
} & ReturnType<ReturnType<typeof useQuestionScroll>['answer']>) {
  useSendingWords(busy);

  return (
    <Pressable
      ref={ref}
      disabled={!armed}
      {...presses}
      style={({ pressed }) => [
        styles.answer,
        busy == null && look === 'main' && jewelled('violet', 18),
        look === 'tint' && styles.tint,
        (busy != null || look === 'off') && styles.off,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={sendingName(Platform.OS, label, busy)}
      accessibilityState={{ disabled: !armed, busy: busy != null }}
      testID={testID}
    >
      <View style={[styles.label, busy != null && styles.unseen]}>
        <WholeWording size={ANSWER} line={1.25} weight="semibold" ink={INK[look]} centred>
          {label}
        </WholeWording>
      </View>
      {busy != null && <Busy>{busy}</Busy>}
    </Pressable>
  );
}

const BUSY_SIDE = 12;
const BUSY_GAP = 8;

/** In the room Make live's own words had, so nothing moves: on one line, smaller only where that is too short. */
function Busy({ children }: { children: string }) {
  const grown = useContext(Grown);
  const { fontScale } = useWindowDimensions();
  const mark = useMarkSize(12);
  const words = children.replaceAll(' ', NBSP);
  const asked = ANSWER * grown;
  const start = Platform.OS === 'android' ? androidDp(asked, fontScale) : asked * fontScale;
  const { widths, measure } = useMeasuredAt(start, [words]);
  const [room, setRoom] = useState(0);
  const [width] = widths;
  const inside = room - 2 * BUSY_SIDE - mark - BUSY_GAP;
  const size = width == null || width <= inside ? start : (start * inside) / width;

  return (
    <View
      style={[StyleSheet.absoluteFill, styles.busy]}
      onLayout={(event) => setRoom(event.nativeEvent.layout.width)}
    >
      {measure}
      <TurningMark side={mark} />
      <Text
        size={size}
        weight="semibold"
        wholeLines={1.25}
        allowFontScaling={false}
        numberOfLines={1}
        accessible={false}
        style={[styles.busyWords, (width == null || room === 0) && styles.unseen]}
      >
        {words}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  outside: { flex: 1, alignItems: 'center', backgroundColor: tokens.colorBorder },
  window: { overflow: 'hidden' },
  scrim: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    backgroundColor: tokens.scrimDialog,
  },
  box: {
    maxHeight: '100%',
    overflow: 'hidden',
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.layer,
  },
  unseen: { opacity: 0 },
  shrink: { flexGrow: 0, flexShrink: 1 },
  grow: { flex: 1, minWidth: 0 },
  inside: { gap: 8, padding: PAD, paddingBottom: ENDS },
  answers: { gap: 8, paddingTop: 8 },
  answer: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: PAD,
    borderRadius: 26,
  },
  tint: { backgroundColor: tokens.colorAccentTint },
  off: { backgroundColor: '#EDEDF2' },
  pressed: { opacity: tokens.opacityPressed },
  label: { alignSelf: 'stretch' },
  centred: { textAlign: 'center' },
  busy: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: BUSY_GAP,
    paddingHorizontal: BUSY_SIDE,
  },
  busyWords: { color: tokens.colorInkSecondary },
  notMade: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 14,
  },
  shade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 16,
    backgroundImage: 'linear-gradient(180deg, rgba(13,13,18,0) 0%, rgba(13,13,18,0.18) 100%)',
  },
});
