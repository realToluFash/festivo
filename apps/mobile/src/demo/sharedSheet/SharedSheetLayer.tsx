import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  type LayoutChangeEvent,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useKeysCover } from '../../components/keyboardWatch.ts';
import { useWindowOrigin } from '../../components/Screen.tsx';
import { RadioMark } from '../../components/RadioMark.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import { TextAction } from '../../components/Summary.tsx';
import { Row } from '../../components/SummaryRows.tsx';
import { Text } from '../../components/Text.tsx';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { Glyph } from '../../components/Glyph.tsx';
import { LAYER_WIDTH, layerSheetFoot } from '../../kit/sheet.ts';
import { tokens } from '../../theme/tokens.ts';
import { scrollToChosen } from './sharedSheetRules.ts';

/** The rows' first line sits this far under the pinned head, clear of the phone's 30 pt corners. */
export const ROWS_TOP = tokens.spaceSm;

export interface SheetRow {
  key: string;
  title: string;
  line?: string;
  count?: string;
  on: boolean;
  /** Group's own mark, a tick, and its Create row; the other pickers are radio groups. */
  mark: 'radio' | 'tick' | 'create';
  onPress: () => void;
  testID: string;
}

/** The docked panel's width, GroupLayer's in GuestGroup.tsx (sc-3785). */
const PANEL_WIDTH = 420;

/** sc-190499's shared sheet: the head (title, Cancel, and the picker's text box) pinned outside the scroll, the rows opening at the current choice, the layer clipping its own corners. `dock` keeps a picker that docks today (Group) in its full-height panel on the right in iPad landscape, under the same rules. A demo copy of SheetLayer, SheetBody and GroupLayer; the fix lands in src/components. */
export function SharedSheet({
  title,
  cancel,
  onClose,
  lead,
  rows,
  chosen,
  toEnd = false,
  empty = null,
  dock = false,
  testID,
}: {
  title: string;
  cancel: string;
  onClose: () => void;
  /** Pinned under the title: a picker's line and its text box. */
  lead?: ReactNode;
  rows: readonly SheetRow[];
  chosen: number | null;
  toEnd?: boolean;
  /** The picker's own empty state, shown when it has no rows. */
  empty?: ReactNode;
  dock?: boolean;
  testID: string;
}) {
  const layout = useShellLayout();
  const phone = layout === 'phone';
  const docked = dock && layout === 'landscape';
  const insets = useSafeAreaInsets();
  const layer = useRef<ViewInstance>(null);
  const head = useRef<ViewInstance>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const tops = useRef<Record<number, { top: number; height: number }>>({});
  const viewport = useRef(0);
  const content = useRef(0);
  const [placed, setPlaced] = useState(chosen == null && !toEnd);
  const [under, setUnder] = useState(false);
  const { cover, measure } = useKeysCover(layer, useWindowOrigin());
  useSystemBack(true, onClose);

  useEffect(() => {
    const later = setTimeout(() => moveScreenReaderFocus(head.current), 120);
    return () => clearTimeout(later);
  }, []);

  const place = () => {
    if (placed || viewport.current === 0 || content.current === 0) return;
    if (toEnd) {
      scroll.current?.scrollToEnd({ animated: false });
      setPlaced(true);
      return;
    }
    if (chosen == null) return;
    const row = tops.current[chosen];
    if (row == null) return;
    const y = scrollToChosen({
      rowTop: row.top,
      rowHeight: row.height,
      viewport: viewport.current,
      content: content.current,
      gap: ROWS_TOP,
    });
    scroll.current?.scrollTo({ y, animated: false });
    setUnder(y > 0);
    setPlaced(true);
  };
  const rowLaid = (at: number) => (event: LayoutChangeEvent) => {
    const { y, height } = event.nativeEvent.layout;
    tops.current[at] = { top: y, height };
    if (at === chosen) place();
  };
  const foot = layerSheetFoot({ os: Platform.OS, phone, bottomInset: insets.bottom });

  return (
    <View
      ref={layer}
      onLayout={measure}
      style={[
        StyleSheet.absoluteFill,
        docked ? styles.docked : !phone && [styles.centred, { paddingBottom: cover }],
      ]}
    >
      <Pressable
        style={[StyleSheet.absoluteFill, styles.scrim]}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={cancel}
      />
      <View
        style={
          docked
            ? [
                styles.layerPanel,
                {
                  paddingTop: insets.top,
                  paddingRight: insets.right,
                  paddingBottom: Math.max(cover, insets.bottom),
                },
              ]
            : phone
              ? [
                  styles.layerPhone,
                  { left: insets.left, right: insets.right, paddingBottom: cover },
                ]
              : styles.layerWide
        }
        accessibilityViewIsModal
        onAccessibilityEscape={onClose}
        testID={`${testID}.${docked ? 'panel' : 'sheet'}`}
      >
        <View style={[styles.head, under && styles.headOver]} testID={`${testID}.head`}>
          <View style={styles.headRow}>
            <View
              ref={head}
              style={styles.grow}
              accessible
              accessibilityRole="header"
              accessibilityLabel={title}
            >
              <Text size={20} weight="bold" accessible={false}>
                {title}
              </Text>
            </View>
            <TextAction label={cancel} onPress={onClose} testID={`${testID}.cancel`} />
          </View>
          {lead}
        </View>
        <ScrollView
          ref={scroll}
          style={[styles.rows, !placed && styles.placing]}
          contentContainerStyle={[styles.rowsIn, { paddingBottom: foot }]}
          bounces={false}
          keyboardShouldPersistTaps="handled"
          scrollEventThrottle={16}
          onLayout={(event) => {
            viewport.current = event.nativeEvent.layout.height;
            place();
          }}
          onContentSizeChange={(_width, height) => {
            content.current = height;
            place();
          }}
          onScroll={(event) => setUnder(event.nativeEvent.contentOffset.y > 0)}
          testID={`${testID}.rows`}
        >
          {rows.length === 0 ? (
            empty
          ) : (
            <View accessibilityRole={rows[0]?.mark === 'radio' ? 'radiogroup' : undefined}>
              {rows.map((row, at) => (
                <View key={row.key} onLayout={rowLaid(at)}>
                  {at > 0 && !row.on && rows[at - 1]?.on !== true && <View style={styles.rule} />}
                  <ChoiceRow row={row} />
                </View>
              ))}
            </View>
          )}
        </ScrollView>
      </View>
    </View>
  );
}

function ChoiceRow({ row }: { row: SheetRow }) {
  if (row.mark === 'radio') {
    return (
      <Row
        title={row.title}
        line={row.line}
        trail={<RadioMark on={row.on} />}
        accent={row.on}
        onPress={row.onPress}
        accessibilityRole="radio"
        accessibilityState={{ checked: row.on }}
        testID={row.testID}
      />
    );
  }

  return (
    <Row
      title={row.title}
      lead={
        row.mark === 'create' ? (
          <Glyph name="plus" size={17} ink={tokens.colorAccentText} weight={2.4} />
        ) : undefined
      }
      value={row.count}
      trail={
        row.on ? <Glyph name="tick" size={18} ink={tokens.colorAccentText} weight={2.6} /> : null
      }
      accent={row.on || row.mark === 'create'}
      onPress={row.onPress}
      accessibilityLabel={row.count == null ? row.title : `${row.title}, ${row.count}`}
      accessibilityState={{ selected: row.on }}
      testID={row.testID}
    />
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  centred: { alignItems: 'center', justifyContent: 'center' },
  docked: { alignItems: 'flex-end' },
  scrim: { backgroundColor: tokens.scrimSheet },
  layerPhone: {
    position: 'absolute',
    bottom: 0,
    maxHeight: '88%',
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    backgroundColor: tokens.colorCard,
    overflow: 'hidden',
  },
  layerWide: {
    width: LAYER_WIDTH,
    maxWidth: '92%',
    maxHeight: '88%',
    borderRadius: tokens.space3xl,
    backgroundColor: tokens.colorCard,
    overflow: 'hidden',
  },
  layerPanel: { width: PANEL_WIDTH, height: '100%', backgroundColor: tokens.colorCard },
  head: {
    gap: tokens.spaceLg,
    paddingTop: tokens.spaceXxl,
    paddingBottom: tokens.spaceLg,
    paddingHorizontal: tokens.spaceXxl,
    borderBottomWidth: 1,
    borderBottomColor: 'transparent',
    backgroundColor: tokens.colorCard,
  },
  headOver: { borderBottomColor: tokens.colorBorder },
  headRow: { minHeight: tokens.sizeHit, flexDirection: 'row', alignItems: 'center' },
  rows: { flexGrow: 0, flexShrink: 1 },
  rowsIn: { paddingTop: ROWS_TOP, paddingHorizontal: tokens.spaceXxl },
  placing: { opacity: 0 },
  rule: { height: 1, backgroundColor: tokens.colorBorder },
});
