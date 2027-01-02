import { type Ref, type RefObject, useEffect, useRef } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { AlertLine } from '../AlertLine.tsx';
import { Glyph } from '../Glyph.tsx';
import { useReadOut } from '../ReadOut.tsx';
import { type ScreenReaderTarget, moveScreenReaderFocus } from '../screenReaderFocus.ts';
import { Pair, Pill } from '../SettingsParts.tsx';
import { Sheet } from '../Sheet.tsx';
import { type Anchor, AnchoredMenu, Row, TextAction, TurningMark } from '../Summary.tsx';
import { Text, type TextHandle } from '../Text.tsx';
import type { CoverLayout } from '../TodayCover.tsx';
import { tokens } from '../../theme/tokens.ts';
export interface StopWritingWords {
  moreActions: string;
  letThemWriteAgain: string;
  line: string;
  stop: string;
  notSaved: string;
  cancel: string;
}

type Opener = RefObject<ScreenReaderTarget | null>;

export function MoreActions({
  open,
  onPress,
  buttonRef,
  label,
}: {
  open: boolean;
  onPress: () => void;
  buttonRef: Ref<ViewInstance>;
  label: string;
}) {
  return (
    <Pressable
      ref={buttonRef}
      onPress={onPress}
      style={({ pressed }) => [styles.more, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded: open }}
      testID="messages.moreActions"
    >
      <Glyph name="dots" size={20} ink={tokens.colorInk} weight={2.4} />
    </Pressable>
  );
}

function NoEntry() {
  return (
    <View
      style={styles.markTop}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={18} height={18} viewBox="0 0 24 24">
        <Circle
          cx={12}
          cy={12}
          r={9}
          fill="none"
          stroke={tokens.colorInkSecondary}
          strokeWidth={2.2}
        />
        <Path
          d="M7.5 12h9"
          stroke={tokens.colorInkSecondary}
          strokeWidth={2.4}
          strokeLinecap="round"
        />
      </Svg>
    </View>
  );
}

function BusyAction({ label, testID }: { label: string; testID: string }) {
  return (
    <Pressable
      disabled
      style={styles.busyAction}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: true, busy: true }}
      testID={testID}
    >
      <TurningMark side={14} />
      <Text size={15} weight="semibold" accessible={false} style={styles.secondary}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Under the conversation's head for as long as the guest is stopped; the words carry it, never colour alone. */
export function StoppedInset({
  line,
  manage,
  saving,
  failed,
  lineRef,
  onLetAgain,
  words,
}: {
  line: string;
  manage: boolean;
  saving: boolean;
  failed: boolean;
  lineRef: Ref<TextHandle>;
  onLetAgain: () => void;
  words: Pick<StopWritingWords, 'letThemWriteAgain' | 'notSaved'>;
}) {
  useReadOut(failed ? words.notSaved : null, { quietAtMount: true });

  return (
    <View style={styles.inset} testID="messages.stopped">
      <View style={styles.insetLine}>
        <NoEntry />
        <Text ref={lineRef} size={14} weight="medium" style={[styles.grow, styles.insetWords]}>
          {line}
        </Text>
      </View>
      {manage && (
        <View style={styles.insetActions}>
          {saving ? (
            <BusyAction label={words.letThemWriteAgain} testID="messages.letAgain" />
          ) : (
            <TextAction
              label={words.letThemWriteAgain}
              onPress={onLetAgain}
              testID="messages.letAgain"
            />
          )}
          {failed && <AlertLine text={words.notSaved} />}
        </View>
      )}
    </View>
  );
}

/** The conversation's actions: an action sheet on the phone, a menu under More actions on the iPad. */
export function StopActions({
  open,
  phone,
  at,
  item,
  opener,
  onChoose,
  onClose,
  cancel,
}: {
  open: boolean;
  phone: boolean;
  at: Anchor | null;
  item: string;
  opener: Opener;
  onChoose: () => void;
  onClose: () => void;
  cancel: string;
}) {
  const itemRef = useRef<ViewInstance>(null);

  useEffect(() => {
    if (!open) return undefined;
    const later = setTimeout(() => moveScreenReaderFocus(itemRef.current), 600);

    return () => clearTimeout(later);
  }, [open]);

  const row = (
    <Row
      ref={itemRef}
      title={item}
      pad={tokens.spaceMd}
      onPress={onChoose}
      accessibilityRole="menuitem"
      testID="messages.stopItem"
    />
  );

  if (phone)
    return (
      <Sheet
        open={open}
        onClose={onClose}
        scrimLabel={cancel}
        opener={opener}
        testID="messages.actionsSheet"
      >
        <View style={styles.sheetBody} accessibilityRole="menu">
          {row}
          <View style={styles.rule} />
          <TextAction label={cancel} onPress={onClose} testID="messages.actions.cancel" />
        </View>
      </Sheet>
    );

  return (
    <AnchoredMenu
      at={open ? at : null}
      onClose={onClose}
      opener={opener}
      width={300}
      align="end"
      testID="messages.actionsMenu"
    >
      <View style={styles.menuBody} accessibilityRole="menu">
        {row}
      </View>
    </AnchoredMenu>
  );
}

/** Asked once: a bottom sheet on the phone, a centred card on the iPad; Escape, the scrim and Back keep them writing. */
export function StopAsk({
  open,
  title,
  layout,
  words,
  saving,
  failed,
  opener,
  onConfirm,
  onKeep,
}: {
  open: boolean;
  title: string;
  words: Pick<StopWritingWords, 'line' | 'stop' | 'cancel' | 'notSaved'>;
  layout: CoverLayout;
  saving: boolean;
  failed: boolean;
  opener: Opener;
  onConfirm: () => void;
  onKeep: () => void;
}) {
  const titleRef = useRef<TextHandle>(null);
  const phone = layout === 'phone';
  useReadOut(open && failed ? words.notSaved : null, { quietAtMount: true });

  useEffect(() => {
    if (!open) return undefined;
    const later = setTimeout(() => moveScreenReaderFocus(titleRef.current), 600);

    return () => clearTimeout(later);
  }, [open]);

  return (
    <Sheet
      open={open}
      onClose={onKeep}
      scrimLabel={words.cancel}
      held={saving}
      opener={opener}
      headingTakesFocus
      testID="messages.stopAsk"
    >
      <View style={phone ? styles.sheetBody : styles.askCard}>
        <Text
          ref={titleRef}
          size={20}
          weight="bold"
          accessibilityRole="header"
          style={styles.askTitle}
        >
          {title}
        </Text>
        <Text size={15} weight="medium" style={[styles.secondary, styles.askLine]}>
          {words.line}
        </Text>
        {failed && <AlertLine text={words.notSaved} />}
        <View style={styles.askActions}>
          <Pair
            layout={layout}
            dismiss={
              <View style={phone ? styles.dismissPhone : undefined}>
                <TextAction
                  label={words.cancel}
                  onPress={onKeep}
                  off={saving}
                  testID="messages.stopAsk.keep"
                />
              </View>
            }
            confirm={
              <Pill
                label={words.stop}
                busy={saving}
                full={phone}
                height={phone ? tokens.sizeHitPhoneHero : tokens.sizeHit}
                onPress={onConfirm}
                testID="messages.stopAsk.confirm"
              />
            }
          />
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  pressed: { opacity: tokens.opacityPressed },
  more: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    borderRadius: tokens.sizeHit / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markTop: { paddingTop: 1 },
  inset: {
    gap: tokens.spaceXs,
    paddingTop: tokens.spaceMd,
    paddingHorizontal: tokens.spaceLg,
    paddingBottom: tokens.spaceXxs,
    borderRadius: 14,
    backgroundColor: tokens.colorInset,
  },
  insetLine: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  insetWords: { color: tokens.colorInkSecondary, lineHeight: 14 * 1.45 },
  insetActions: { paddingLeft: 26, paddingBottom: tokens.spaceXs, gap: tokens.spaceXxs },
  busyAction: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: tokens.spaceXs,
  },
  sheetBody: {
    gap: tokens.spaceMd,
    paddingTop: tokens.spaceXl,
    paddingHorizontal: tokens.spaceXxl,
    paddingBottom: tokens.spaceXl,
  },
  menuBody: { paddingVertical: tokens.spaceXs, paddingHorizontal: tokens.spaceLg },
  rule: { height: 1, backgroundColor: tokens.colorBorder },
  askCard: { gap: tokens.spaceMd, padding: tokens.space3xl, paddingBottom: tokens.spaceXl },
  askTitle: { letterSpacing: 20 * -0.01, lineHeight: 20 * 1.25 },
  askLine: { lineHeight: 15 * 1.45 },
  askActions: { paddingTop: tokens.spaceXs },
  dismissPhone: { alignItems: 'center' },
});
