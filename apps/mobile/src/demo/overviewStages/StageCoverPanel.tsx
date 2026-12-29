import { type RefObject, useState } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Glyph } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { Sheet, SheetScrollView } from '../../components/Sheet.tsx';
import { useLayout } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { W } from '../whosHere/WhosHereModel.ts';
import { DottedParts, Hairline, Mark, Words, useStacked } from './StageMarks.tsx';
import {
  type Candidate,
  type Change,
  type CoverPanel,
  PANEL_WORDS,
  type Standing,
} from './overviewStagesPanel.ts';
import { WORDS } from './overviewStagesRules.ts';
import { BOARD, JEWELS, jewelFill } from './overviewStagesTokens.ts';

const SECONDARY = tokens.colorInkSecondary;
const WARNING = BOARD.colorReplyMaybeInk;
const STANDING_INK: Record<Standing, string> = {
  full: JEWELS.emerald[0],
  part: WARNING,
  need: JEWELS.ruby[0],
};

export interface CoverProps {
  open: boolean;
  panel: CoverPanel;
  chosen: string | null;
  changes: readonly Change[];
  move: string;
  connected: boolean;
  opener: RefObject<ViewInstance | null>;
  onChoose: (id: string) => void;
  onMove: () => void;
  onClose: () => void;
}

/** Cover's panel as boards 81 to 83 draw it, in the app's sheet frame: from the foot on a phone, docked at the right on an iPad on its side, a card on an iPad upright. */
export function StageCoverPanel({
  open,
  panel,
  chosen,
  changes,
  move,
  connected,
  opener,
  onChoose,
  onMove,
  onClose,
}: CoverProps) {
  const { kind, height } = useLayout();
  const insets = useSafeAreaInsets();
  const [tried, setTried] = useState(false);
  const phone = kind === 'phone';
  const docks = kind === 'tabletLandscape';
  const unchosen = tried && chosen == null;
  const stacked = useStacked();
  const preview = changes.length > 0 && (
    <View style={stacked ? styles.previewInPage : styles.preview}>
      <Words size={13} weight="semibold" ink={SECONDARY} accessible style={styles.inset}>
        {PANEL_WORDS.whatItDoes}
      </Words>
      <View style={styles.changes}>
        {changes.map((one, index) => (
          <View key={one.station}>
            {index > 0 && <Hairline inset={0} />}
            <ChangeRow change={one} stacked={stacked} />
          </View>
        ))}
      </View>
    </View>
  );

  useReadOut(open && !connected ? WORDS.needsConnection : null);
  useReadOut(open && unchosen ? W.choose(panel.station) : null);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      scrimLabel="Close"
      opener={opener}
      docked
      testID="demo.overviewStages.cover.panel"
    >
      <View
        style={[
          styles.panel,
          phone
            ? [
                styles.phone,
                { marginBottom: -insets.bottom, maxHeight: height - insets.top - PHONE_TOP },
              ]
            : docks
              ? [
                  styles.docked,
                  {
                    marginTop: -insets.top,
                    marginBottom: -insets.bottom,
                    marginRight: -insets.right,
                    paddingTop: insets.top,
                    paddingRight: insets.right,
                  },
                ]
              : styles.card,
        ]}
      >
        {phone && <View style={styles.grab} />}
        <View style={[styles.bar, docks && styles.barDocked]}>
          <Pressable
            onPress={onClose}
            style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={PANEL_WORDS.cancel}
            testID="demo.overviewStages.cover.cancel"
          >
            <Words size={17} line={1.3} ink={tokens.colorAccent}>
              {PANEL_WORDS.cancel}
            </Words>
          </Pressable>
        </View>
        <SheetScrollView
          style={styles.scroll}
          contentContainerStyle={phone ? styles.bodyPhone : docks ? styles.bodyDocked : styles.body}
        >
          <View style={styles.title}>
            <Words
              size={22}
              line={1.2}
              weight="bold"
              tracking={-0.015}
              accessible
              accessibilityRole="header"
            >
              {panel.title}
            </Words>
            <View style={styles.under} accessible accessibilityLabel={panel.line}>
              <DottedParts parts={panel.line.split(' · ')} size={15} line={1.4} />
            </View>
          </View>
          <View style={styles.group}>
            <View style={styles.groupWord}>
              <Words size={14} weight="bold" ink={SECONDARY} accessible accessibilityRole="header">
                {PANEL_WORDS.everyoneElse}
              </Words>
            </View>
            <View style={styles.rows} accessibilityRole="radiogroup">
              {panel.candidates.map((one, index) => (
                <View key={one.id}>
                  {index > 0 && <Hairline inset={0} />}
                  <Row row={one} on={one.id === chosen} onPress={() => onChoose(one.id)} />
                </View>
              ))}
            </View>
          </View>
          {stacked && preview}
        </SheetScrollView>
        <View
          style={[
            styles.foot,
            phone
              ? { paddingBottom: Math.max(insets.bottom - 4, 16) }
              : docks
                ? styles.footDocked
                : styles.footCard,
          ]}
        >
          {!stacked && preview}
          {!connected && (
            <View
              style={[styles.notice, jewelFill('topaz')]}
              accessible
              accessibilityRole="alert"
              testID="demo.overviewStages.cover.needsConnection"
            >
              <Glyph name="wifiOff" size={16} ink={tokens.colorCard} weight={2.6} />
              <Words
                size={13}
                line={1.35}
                weight="semibold"
                ink={tokens.colorCard}
                style={styles.grow}
              >
                {WORDS.needsConnection}
              </Words>
            </View>
          )}
          {connected && unchosen && (
            <View style={styles.wrong} accessible accessibilityRole="alert">
              <Mark name="failed" size={13} ink={JEWELS.ruby[0]} weight={2.4} />
              <Words
                size={13}
                line={1.4}
                weight="semibold"
                ink={JEWELS.ruby[0]}
                style={styles.grow}
              >
                {W.choose(panel.station)}
              </Words>
            </View>
          )}
          <Pressable
            onPress={() => {
              if (chosen == null) setTried(true);
              else onMove();
            }}
            disabled={!connected}
            style={({ pressed }) => [
              styles.button,
              connected ? jewelFill('violet') : styles.buttonOff,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={move}
            accessibilityState={{ disabled: !connected }}
            testID="demo.overviewStages.cover.move"
          >
            <Words
              size={16}
              line={1.25}
              weight="semibold"
              ink={connected ? tokens.colorCard : SECONDARY}
              style={styles.centre}
            >
              {move}
            </Words>
          </Pressable>
        </View>
      </View>
    </Sheet>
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
      <View style={styles.radioTop}>
        <View style={[styles.radio, on && styles.radioOn]}>
          {on && <View style={styles.dot} />}
        </View>
      </View>
      <View style={styles.rowWords}>
        <Words size={17} weight={on ? 'semibold' : 'regular'}>
          {row.name}
        </Words>
        <DottedParts parts={row.line.split(' · ')} size={13} line={1.4} />
        {row.warnings.map((words) => (
          <View key={words} style={styles.warning}>
            <View style={styles.warningMark}>
              <Mark name="failed" size={13} ink={WARNING} weight={2.4} />
            </View>
            <Words size={13} line={1.4} weight="semibold" ink={WARNING} style={styles.grow}>
              {words}
            </Words>
          </View>
        ))}
      </View>
    </Pressable>
  );
}

function ChangeRow({ change, stacked }: { change: Change; stacked: boolean }) {
  return (
    <View style={styles.change} accessible accessibilityLabel={change.heard}>
      <View style={stacked ? null : styles.changeTop}>
        <Words size={15} weight="semibold" style={stacked ? null : styles.grow}>
          {change.station}
        </Words>
        <View style={[styles.figures, stacked && styles.wraps]}>
          <Words size={15} weight="medium" ink={SECONDARY} figures>
            {change.before}
          </Words>
          <Glyph name="arrow" size={14} ink={SECONDARY} weight={2.4} />
          <Words size={15} weight="bold" figures>
            {change.after}
          </Words>
        </View>
      </View>
      <View style={[styles.standing, stacked && styles.wraps]}>
        <Words size={13} weight="medium" ink={SECONDARY}>
          {change.was}
        </Words>
        <Glyph name="arrow" size={12} ink={SECONDARY} weight={2.4} />
        <Words size={13} weight="semibold" ink={STANDING_INK[change.standing]}>
          {change.becomes}
        </Words>
      </View>
    </View>
  );
}

const PHONE_TOP = 13;
const FRAME_RADIUS = tokens.radiusSheet - 1;
const CARD_RADIUS = tokens.radiusCardPhone - 1;

const styles = StyleSheet.create({
  panel: { flexShrink: 1, backgroundColor: BOARD.colorPage, overflow: 'hidden' },
  phone: { borderTopLeftRadius: FRAME_RADIUS, borderTopRightRadius: FRAME_RADIUS },
  docked: { flexGrow: 1 },
  card: { borderRadius: CARD_RADIUS },
  grab: { height: 14 },
  bar: {
    minHeight: 56,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
  },
  barDocked: { borderBottomWidth: 1, borderBottomColor: BOARD.colorHairline },
  cancel: { minWidth: 44, minHeight: 44, justifyContent: 'center' },
  pressed: { opacity: 0.7 },
  scroll: { flexShrink: 1 },
  bodyPhone: { paddingTop: 4, paddingHorizontal: 20, paddingBottom: 16 },
  bodyDocked: { padding: 16, paddingHorizontal: 20 },
  body: { paddingTop: 8, paddingHorizontal: 20, paddingBottom: 16 },
  title: { paddingHorizontal: 4, paddingBottom: 4 },
  under: { marginTop: 4 },
  group: { marginTop: 12 },
  groupWord: { minHeight: 22, paddingHorizontal: 4, justifyContent: 'center' },
  rows: {
    marginTop: 6,
    paddingVertical: 2,
    paddingHorizontal: 16,
    borderRadius: 16,
    backgroundColor: tokens.colorCard,
    boxShadow: BOARD.shadowCard,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    minHeight: 52,
    paddingVertical: 10,
  },
  radioTop: { paddingTop: 1 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: tokens.colorFieldBorder,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorCard,
  },
  radioOn: { borderColor: tokens.colorAccent },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: tokens.colorAccent },
  rowWords: { flex: 1, minWidth: 0, gap: 2 },
  warning: { flexDirection: 'row', alignItems: 'flex-start', gap: 5 },
  warningMark: { marginTop: 3 },
  grow: { flex: 1, minWidth: 0 },
  foot: {
    paddingTop: 10,
    paddingHorizontal: 20,
    borderTopWidth: 1,
    borderTopColor: BOARD.colorHairline,
    backgroundColor: BOARD.colorPage,
  },
  footDocked: { paddingBottom: 16 },
  footCard: { paddingBottom: 10 },
  preview: { marginBottom: 10 },
  previewInPage: { marginTop: 16 },
  wraps: { flexWrap: 'wrap' },
  inset: { paddingHorizontal: 4 },
  changes: {
    marginTop: 6,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: tokens.colorCard,
    boxShadow: BOARD.shadowCard,
  },
  change: { paddingVertical: 9 },
  changeTop: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  figures: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  standing: { marginTop: 1, flexDirection: 'row', alignItems: 'center', gap: 5 },
  notice: {
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 14,
  },
  wrong: {
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 5,
    paddingHorizontal: 4,
  },
  button: {
    minHeight: 48,
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 24,
    justifyContent: 'center',
  },
  buttonOff: { backgroundColor: BOARD.colorHairline },
  centre: { textAlign: 'center' },
});
