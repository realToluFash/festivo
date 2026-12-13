import { type ReactNode, useLayoutEffect, useRef } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DIALOG_WIDTH, LAYER_WIDTH, layerSheetFoot, SHEET_FOOT } from '../kit/sheet.ts';
import { tokens } from '../theme/tokens.ts';
import { useFocusedFieldInSight } from './focusedFieldInSight.ts';
import { Glyph } from './Glyph.tsx';
import { useKeysCover } from './keyboardWatch.ts';
import { useReadOut } from './ReadOut.tsx';
import { useWindowOrigin } from './Screen.tsx';
import { useShellLayout } from './settingsShell.ts';
import { useSystemBack } from './useSystemBack.ts';
import { TextAction } from './Summary.tsx';
import { Text } from './Text.tsx';

/** A form's section heading, with the line that counts or explains it. */
export function Legend({ text, line }: { text: string; line?: string | null }) {
  return (
    <View style={styles.legend}>
      <Text size={15} weight="bold" accessibilityRole="header">
        {text}
      </Text>
      {line != null && (
        <Text size={14.5} weight="medium" style={[styles.secondary, styles.figures]}>
          {line}
        </Text>
      )}
    </View>
  );
}

/** A sheet over a focused screen, in that screen's window, since iOS shows one window at a time. Android's Back closes it as `onClose` does, before the screen hears it (sc-151339). With `scrolls` false the child gets the bounded box and scrolls its own lines, so a heading and a way back stay put. */
export function SheetLayer({
  onClose,
  label,
  alert = false,
  scrolls = true,
  dialog = false,
  onDrawn,
  children,
}: {
  onClose: () => void;
  label: string;
  alert?: boolean;
  scrolls?: boolean;
  /** On a tablet, the app's dialog card over the dimmed screen, as Sheet draws it, rather than a layer as wide as the screen's own. */
  dialog?: boolean;
  onDrawn?: () => void;
  children: ReactNode;
}) {
  const phone = useShellLayout() === 'phone';
  const insets = useSafeAreaInsets();
  const origin = useWindowOrigin();
  const originNow = useRef(origin);
  const layer = useRef<ViewInstance>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const { cover, measure } = useKeysCover(layer, origin);
  const { resized } = useFocusedFieldInSight(scroll, offset, originNow);
  useSystemBack(true, onClose);

  useLayoutEffect(() => {
    originNow.current = origin;
  }, [origin]);

  return (
    <View
      ref={layer}
      onLayout={measure}
      style={[StyleSheet.absoluteFill, !phone && [styles.centred, { paddingBottom: cover }]]}
    >
      <Pressable
        style={[StyleSheet.absoluteFill, !phone && dialog ? styles.scrimDialog : styles.scrim]}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={label}
      />
      <View
        style={
          phone
            ? [styles.layerPhone, { left: insets.left, right: insets.right, paddingBottom: cover }]
            : dialog
              ? styles.layerDialog
              : styles.layerWide
        }
        onLayout={onDrawn}
        accessibilityViewIsModal
        onAccessibilityEscape={onClose}
        accessibilityRole={alert ? 'alert' : undefined}
      >
        {scrolls ? (
          <ScrollView
            ref={scroll}
            bounces={false}
            keyboardShouldPersistTaps="handled"
            scrollEventThrottle={16}
            onLayout={resized}
            onScroll={(event) => {
              offset.current = event.nativeEvent.contentOffset.y;
            }}
          >
            {children}
          </ScrollView>
        ) : (
          children
        )}
      </View>
    </View>
  );
}

export function SheetBody({
  title,
  close,
  onClose,
  closeTestID = 'guests.sheet.close',
  children,
}: {
  title: string;
  close: string;
  onClose: () => void;
  closeTestID?: string;
  children: ReactNode;
}) {
  const phone = useShellLayout() === 'phone';
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.sheet,
        { paddingBottom: layerSheetFoot({ os: Platform.OS, phone, bottomInset: insets.bottom }) },
      ]}
    >
      <View style={styles.sheetHead}>
        <Text size={20} weight="bold" accessibilityRole="header" style={styles.grow}>
          {title}
        </Text>
        <TextAction label={close} onPress={onClose} testID={closeTestID} />
      </View>
      {children}
    </View>
  );
}

/** Done, said as it shows: the tick and its words. */
export function DoneLine({
  text,
  size = 15,
  reads = true,
}: {
  text: string;
  size?: number;
  /** False where the line's words are said by whatever comes next. */
  reads?: boolean;
}) {
  useReadOut(reads ? text : null);

  return (
    <View style={styles.done}>
      <View style={styles.doneMark}>
        <Glyph name="tick" size={17} ink={tokens.marks.done.fill} weight={2.6} />
      </View>
      <Text size={size} weight="semibold" style={[styles.grow, { lineHeight: size * 1.4 }]}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  figures: { fontVariant: ['tabular-nums'] },
  legend: { gap: 4 },
  sheet: { gap: 14, paddingHorizontal: tokens.spaceXxl, paddingTop: 20, paddingBottom: SHEET_FOOT },
  centred: { alignItems: 'center', justifyContent: 'center' },
  scrim: { backgroundColor: tokens.scrimSheet },
  layerPhone: {
    position: 'absolute',
    bottom: 0,
    maxHeight: '88%',
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    backgroundColor: tokens.colorCard,
  },
  layerWide: {
    width: LAYER_WIDTH,
    maxWidth: '92%',
    maxHeight: '88%',
    borderRadius: tokens.space3xl,
    backgroundColor: tokens.colorCard,
    overflow: 'hidden',
  },
  scrimDialog: { backgroundColor: tokens.scrimDialog },
  layerDialog: {
    width: DIALOG_WIDTH,
    maxWidth: '92%',
    maxHeight: '88%',
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorCard,
    overflow: 'hidden',
  },
  sheetHead: { minHeight: tokens.sizeHit, flexDirection: 'row', alignItems: 'center' },
  done: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  doneMark: { paddingTop: 1 },
});
