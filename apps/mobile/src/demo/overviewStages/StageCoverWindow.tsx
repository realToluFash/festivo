import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EscapeAsBack } from '../../components/EscapeAsBack.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import {
  SilentWindowName,
  WINDOW_ARRIVES_MS,
  useFocusBack,
  useWindowTurn,
} from '../../components/Sheet.tsx';
import { type TextHandle, TitleCap } from '../../components/Text.tsx';
import { TURNS_WITH_THE_APP } from '../../layout/orientations.ts';
import { useOpenSheet } from '../../openSheets.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import { useModalOpen } from '../../updateRequired.ts';
import { W } from '../whosHere/WhosHereModel.ts';
import { useTitleTakesFocus } from '../windowOfItsOwn.ts';
import { AtFirstLine, DottedParts, Hairline, Mark, Words } from './StageMarks.tsx';
import { StageNotLive } from './StageNotLive.tsx';
import type { CoverProps } from './StageCoverPanel.tsx';
import { capUnderName } from './overviewStagesFit.ts';
import { type Candidate, type Change, PANEL_WORDS, type Standing } from './overviewStagesPanel.ts';
import { WORDS } from './overviewStagesRules.ts';
import { BOARD, JEWELS, jewelFill } from './overviewStagesTokens.ts';
import { useBeside } from './useBeside.ts';
import { UnderFade, useFadedWindow, usePressClear } from './usePressClear.ts';
import { useWhosWindow } from './useWhosWindow.ts';

const SECONDARY = tokens.colorInkSecondary;
const WARNING = BOARD.colorReplyMaybeInk;
const STANDING_INK: Record<Standing, string> = {
  full: JEWELS.emerald[0],
  part: WARNING,
  need: JEWELS.ruby[0],
};
const RADIO = 22;
const RADIO_GAP = 16;
const SETTLES_MS = 700;
const FADE = 28;

/** Cover from Who's here on an iPad at the accessibility sizes: the whole window, whichever way up, with Cancel where the page's bar stood and everything else, the move last, in one scroll. */
export function StageCoverWindow({
  open,
  panel,
  chosen,
  changes,
  move,
  connected,
  stale,
  opener,
  atEnd,
  onChoose,
  onMove,
  onClose,
}: CoverProps & { stale: string | null; atEnd: boolean }) {
  const { across, edge } = useWhosWindow();
  const { fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const fade = FADE + Math.max(insets.bottom, 20);
  const foot = useFadedWindow(fade);
  const reduced = useReducedMotion();
  const heading = useRef<TextHandle | null>(null);
  const page = useRef<ScrollViewInstance | null>(null);
  const [onScreen, setOnScreen] = useState(false);
  const [tried, setTried] = useState(false);
  const [does, setDoes] = useState(changes);
  const { shown, gone } = useWindowTurn(useModalOpen(open));
  const { read, hidden } = useTitleTakesFocus({
    title: panel.title,
    heading,
    onScreen,
    covered: false,
    arriving: reduced ? 0 : WINDOW_ARRIVES_MS,
  });
  const unchosen = tried && chosen == null;
  const sides = { paddingHorizontal: edge };
  if (open && does !== changes) setDoes(changes);
  if (!open && onScreen) setOnScreen(false);

  useOpenSheet(open, onClose);
  useFocusBack(open, opener);
  useReadOut(open && unchosen ? W.choose(panel.station) : null);
  useEffect(() => {
    if (!atEnd) return undefined;
    const later = setTimeout(() => page.current?.scrollToEnd({ animated: false }), SETTLES_MS);

    return () => clearTimeout(later);
  }, [atEnd]);

  return (
    <Modal
      visible={shown}
      transparent
      animationType={reduced ? 'none' : 'slide'}
      supportedOrientations={TURNS_WITH_THE_APP}
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
      onShow={() => setOnScreen(true)}
      onDismiss={gone}
    >
      {Platform.OS === 'android' && <SilentWindowName />}
      <TitleCap.Provider value={capUnderName(fontScale)}>
        <View
          ref={read}
          onLayout={foot.onLaid}
          style={[
            styles.window,
            { paddingTop: insets.top },
            across != null && [styles.narrowed, { width: across }],
          ]}
          accessibilityViewIsModal
          onAccessibilityEscape={onClose}
          importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
          testID="demo.overviewStages.cover.window"
        >
          <View style={[styles.bar, sides]}>
            <Pressable
              onPress={onClose}
              style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={PANEL_WORDS.cancel}
              testID="demo.overviewStages.cover.cancel"
            >
              <Words size={17} ink={tokens.colorAccent}>
                {PANEL_WORDS.cancel}
              </Words>
            </Pressable>
          </View>
          <View style={styles.fill}>
            <ScrollView
              ref={page}
              style={styles.fill}
              contentContainerStyle={[styles.page, sides]}
              testID="demo.overviewStages.cover.page"
            >
              <Words
                ref={heading}
                size={22}
                weight="bold"
                tracking={-0.015}
                accessible
                accessibilityRole="header"
              >
                {panel.title}
              </Words>
              <View accessible accessibilityLabel={panel.line}>
                <DottedParts parts={panel.line.split(' · ')} size={15} line={1.3} />
              </View>
              {stale != null && (
                <StageNotLive
                  words={stale}
                  style={styles.stale}
                  testID="demo.overviewStages.cover.notLive"
                />
              )}
              <Group words={PANEL_WORDS.everyoneElse}>
                <View accessibilityRole="radiogroup">
                  {panel.candidates.map((one, index) => (
                    <View key={one.id}>
                      {index > 0 && <Hairline inset={RADIO + RADIO_GAP} />}
                      <Row row={one} on={one.id === chosen} onPress={() => onChoose(one.id)} />
                    </View>
                  ))}
                </View>
              </Group>
              {does.length > 0 && (
                <Group words={PANEL_WORDS.whatItDoes}>
                  {does.map((one, index) => (
                    <View key={one.station}>
                      {index > 0 && <Hairline />}
                      <ChangeRow change={one} />
                    </View>
                  ))}
                </Group>
              )}
              {connected && unchosen && (
                <View style={styles.wrong} accessible accessibilityRole="alert">
                  <Warned words={W.choose(panel.station)} ink={JEWELS.ruby[0]} />
                </View>
              )}
              <UnderFade.Provider value={foot.covered}>
                <MoveButton
                  words={move}
                  connected={connected}
                  onPress={() => {
                    if (chosen == null) setTried(true);
                    else onMove();
                  }}
                />
              </UnderFade.Provider>
            </ScrollView>
            <View style={[styles.fade, { height: fade }]} pointerEvents="none" />
          </View>
        </View>
      </TitleCap.Provider>
      <EscapeAsBack />
    </Modal>
  );
}

/** The move, off while there is no connection with the reason under it, said with it. */
function MoveButton({
  words,
  connected,
  onPress,
}: {
  words: string;
  connected: boolean;
  onPress: () => void;
}) {
  const mark = useBeside(16)();
  const clear = usePressClear();

  return (
    <>
      <View collapsable={false} style={styles.move} {...clear}>
        <Pressable
          onPress={onPress}
          disabled={!connected}
          style={({ pressed }) => [
            styles.button,
            connected ? jewelFill('violet') : styles.buttonOff,
            pressed && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel={connected ? words : `${words}. ${WORDS.needsConnection}`}
          accessibilityState={{ disabled: !connected }}
          testID="demo.overviewStages.cover.move"
        >
          <View style={styles.moveWords} pointerEvents="none">
            {!connected && <Glyph name="wifiOff" size={mark} ink={SECONDARY} weight={2.4} />}
            <Words
              size={16}
              line={1.25}
              weight="semibold"
              ink={connected ? tokens.colorCard : SECONDARY}
              style={[styles.fill, styles.centred]}
            >
              {words}
            </Words>
          </View>
        </Pressable>
      </View>
      {!connected && (
        <Words
          size={15}
          ink={SECONDARY}
          accessibilityElementsHidden
          importantForAccessibility="no"
          style={[styles.reason, styles.centred]}
          testID="demo.overviewStages.cover.needsConnection"
        >
          {WORDS.needsConnection}
        </Words>
      )}
    </>
  );
}

function Group({ words, children }: { words: string; children: ReactNode }) {
  return (
    <>
      <Words
        size={14}
        weight="bold"
        ink={SECONDARY}
        accessible
        accessibilityRole="header"
        style={styles.groupWord}
      >
        {words}
      </Words>
      <View style={styles.card}>{children}</View>
    </>
  );
}

function Warned({ words, ink }: { words: string; ink: string }) {
  const mark = useBeside(13)();

  return (
    <View style={styles.warned}>
      <AtFirstLine on words={13} mark={mark}>
        <Mark name="failed" size={mark} ink={ink} weight={2.4} />
      </AtFirstLine>
      <Words size={13} weight="semibold" ink={ink} style={styles.fill}>
        {words}
      </Words>
    </View>
  );
}

function Row({ row, on, onPress }: { row: Candidate; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      accessibilityRole="radio"
      accessibilityLabel={row.heard}
      accessibilityState={{ checked: on }}
      testID={`demo.overviewStages.cover.who.${row.id}`}
    >
      <AtFirstLine on words={17} mark={RADIO}>
        <View style={[styles.radio, on && styles.radioOn]}>
          {on && <View style={styles.dot} />}
        </View>
      </AtFirstLine>
      <View style={styles.rowWords}>
        <Words size={17} weight={on ? 'semibold' : 'regular'}>
          {row.name}
        </Words>
        <DottedParts parts={row.line.split(' · ')} size={13} line={1.3} />
        {row.warnings.map((words) => (
          <Warned key={words} words={words} ink={WARNING} />
        ))}
      </View>
    </Pressable>
  );
}

function Becomes({
  size,
  from,
  to,
  weight,
  ink = tokens.colorInk,
}: {
  size: number;
  from: string;
  to: string;
  weight: 'semibold' | 'bold';
  ink?: string;
}) {
  const mark = useBeside(size)(0.8);

  return (
    <View style={styles.becomes}>
      <Words size={size} weight="medium" ink={SECONDARY} figures style={styles.whole}>
        {from}
      </Words>
      <View style={styles.after}>
        <AtFirstLine on words={size} mark={mark}>
          <Glyph name="arrow" size={mark} ink={SECONDARY} weight={2.4} />
        </AtFirstLine>
        <Words size={size} weight={weight} ink={ink} figures style={styles.shrinks}>
          {to}
        </Words>
      </View>
    </View>
  );
}

function ChangeRow({ change }: { change: Change }) {
  return (
    <View style={styles.change} accessible accessibilityLabel={change.heard}>
      <Words size={15} weight="semibold">
        {change.station}
      </Words>
      <Becomes size={15} from={change.before} to={change.after} weight="bold" />
      <Becomes
        size={13}
        from={change.was}
        to={change.becomes}
        weight="semibold"
        ink={STANDING_INK[change.standing]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  window: { flex: 1, backgroundColor: BOARD.colorPage },
  narrowed: { alignSelf: 'center' },
  fill: { flex: 1, minWidth: 0 },
  shrinks: { flexShrink: 1, minWidth: 0 },
  whole: { maxWidth: '100%' },
  pressed: { opacity: 0.7 },
  bar: { minHeight: 56, flexDirection: 'row', alignItems: 'center' },
  cancel: { minWidth: 44, minHeight: 44, paddingVertical: 10, justifyContent: 'center' },
  page: { paddingBottom: 96 },
  stale: { marginTop: 12 },
  groupWord: { marginTop: 12, paddingHorizontal: 4 },
  card: {
    marginTop: 6,
    paddingVertical: 2,
    paddingHorizontal: 18,
    borderRadius: 20,
    backgroundColor: tokens.colorCard,
    boxShadow: BOARD.shadowCard,
  },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: RADIO_GAP, paddingVertical: 11 },
  rowWords: { flex: 1, minWidth: 0, gap: 2 },
  radio: {
    width: RADIO,
    height: RADIO,
    borderRadius: RADIO / 2,
    borderWidth: 2,
    borderColor: tokens.colorFieldBorder,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorCard,
  },
  radioOn: { borderColor: tokens.colorAccent },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: tokens.colorAccent },
  warned: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  wrong: { marginTop: 16, paddingHorizontal: 4 },
  change: { paddingVertical: 11, gap: 2 },
  becomes: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12 },
  after: { maxWidth: '100%', flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  move: { marginTop: 16 },
  moveWords: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  button: {
    minHeight: 48,
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 20,
    borderRadius: 28,
  },
  buttonOff: { backgroundColor: BOARD.colorHairline },
  centred: { textAlign: 'center' },
  reason: { marginTop: 8 },
  fade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundImage: BOARD.footFade,
  },
});
