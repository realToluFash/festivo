import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { CAMERA_TOP, HINT } from '../kit/scanLayout.ts';
import { tokens } from '../theme/tokens.ts';
import { Glass } from './Glass.tsx';
import { Glyph } from './Glyph.tsx';
import { HeardAsOne } from './HeardAsOne.tsx';
import { DoorGlyph } from './ReplyMark.tsx';
import { Text } from './Text.tsx';
import { useScrollsIfTall } from './useScrollsIfTall.ts';

/** ‹ Check-in, the scanner's first Tab stop. */
export const SCAN_BACK = 'scan.back';

interface TopNames {
  title: string;
  back: string;
  onBack: (() => void) | null;
}

export function CountChip({ words, grows = false }: { words: string; grows?: boolean }) {
  return (
    <HeardAsOne said={words} place={grows && styles.fits} testID="scan.count">
      <Glass height={36} grows={grows} style={styles.chip}>
        <DoorGlyph side={16} ink={tokens.colorInkOnDark} />
        <Text size={15} weight="semibold" accessible={false} style={[styles.white, styles.figures]}>
          {words}
        </Text>
      </Glass>
    </HeardAsOne>
  );
}

export function Hint({ words, grows = false }: { words: string; grows?: boolean }) {
  return (
    <Glass height={HINT} grows={grows} style={[styles.hint, grows && styles.fits]}>
      <Text size={15} weight="semibold" accessible={false} style={styles.white}>
        {words}
      </Text>
    </Glass>
  );
}

/** ‹ Check-in on the camera: the house's back, in glass and white. */
function GlassBack({
  label,
  onBack,
  grows = false,
}: {
  label: string;
  onBack: () => void;
  grows?: boolean;
}) {
  const { t } = useTranslation();

  return (
    <Pressable
      onPress={onBack}
      style={({ pressed }) => [styles.glassBack, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={t('frame.backTo', { place: label })}
      nativeID={SCAN_BACK}
      testID="scan.back"
    >
      <Glass height={44} grows={grows} style={styles.backGlass}>
        <Glyph name="back" size={18} ink={tokens.colorInkOnDark} weight={2.4} />
        <Text size={15} weight="semibold" accessible={false} style={styles.white}>
          {label}
        </Text>
      </Glass>
    </Pressable>
  );
}

export function CameraTop({ title, back, onBack, landscape }: TopNames & { landscape: boolean }) {
  return (
    <View style={[styles.top, landscape && styles.topWide]}>
      {onBack != null && <GlassBack label={back} onBack={onBack} />}
      <View style={styles.title} pointerEvents="none">
        <Text size={17} weight="bold" accessibilityRole="header" style={styles.white}>
          {title}
        </Text>
      </View>
    </View>
  );
}

function StackedNames({ title, back, onBack }: TopNames) {
  return (
    <>
      {onBack != null && <GlassBack label={back} onBack={onBack} grows />}
      <Text
        size={17}
        weight="bold"
        accessibilityRole="header"
        style={[styles.white, styles.stackedTitle]}
      >
        {title}
      </Text>
    </>
  );
}

/** An iPad's top at the accessibility text sizes: the back, the title and the count share a line while they fit. */
export function StackedTop({
  count = null,
  strip = null,
  warning = null,
  onBottom,
  ...names
}: TopNames & {
  count?: ReactNode;
  strip?: ReactNode;
  warning?: ReactNode;
  onBottom?: (bottom: number) => void;
}) {
  return (
    <View
      style={styles.stacked}
      onLayout={({ nativeEvent: { layout } }) => onBottom?.(layout.y + layout.height)}
      testID="scan.stackedTop"
    >
      <View style={styles.stackedRow}>
        <StackedNames {...names} />
        {count}
      </View>
      {strip}
      {warning != null && (
        <ScrollView style={styles.stackedWarn} alwaysBounceVertical={false}>
          {warning}
        </ScrollView>
      )}
    </View>
  );
}

/** The stacked top on a phone: the header stays, and all that is under it scrolls in the height the viewfinder leaves. */
export function PhoneStackedTop({
  count,
  strip,
  warning,
  hint,
  onNamesBottom,
  ...names
}: TopNames & {
  count: ReactNode;
  strip: ReactNode;
  warning: ReactNode;
  hint: ReactNode;
  onNamesBottom: (bottom: number) => void;
}) {
  const scrolls = useScrollsIfTall();

  return (
    <>
      <View
        style={[styles.stackedRow, styles.phoneNames]}
        onLayout={({ nativeEvent: { layout } }) => onNamesBottom(layout.y + layout.height)}
        testID="scan.stackedTop"
      >
        <StackedNames {...names} />
      </View>
      {count != null && <View style={styles.phoneCount}>{count}</View>}
      <ScrollView
        {...scrolls}
        style={styles.phoneUnder}
        contentContainerStyle={styles.phoneUnderBody}
        alwaysBounceVertical={false}
        testID="scan.stackedUnder"
      >
        {strip}
        {warning}
        {hint != null && <View style={styles.phoneHint}>{hint}</View>}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  fits: { flexShrink: 1 },
  white: { color: tokens.colorInkOnDark },
  figures: { fontVariant: ['tabular-nums'] },
  pressed: { opacity: tokens.opacityPressed },
  top: {
    height: CAMERA_TOP,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: tokens.spaceLg,
  },
  topWide: { height: 64, paddingHorizontal: tokens.spaceXxl },
  glassBack: { zIndex: 2 },
  backGlass: { gap: tokens.spaceXxs, paddingLeft: tokens.spaceMd, paddingRight: tokens.spaceXl },
  title: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip: { gap: 7, paddingLeft: tokens.spaceMd, paddingRight: 14 },
  hint: { paddingHorizontal: tokens.spaceLg },
  stacked: {
    flexShrink: 1,
    gap: tokens.spaceMd,
    paddingTop: tokens.spaceXs,
    paddingHorizontal: tokens.spaceXxl,
  },
  stackedRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spaceMd,
  },
  stackedTitle: { flexGrow: 1, flexShrink: 0 },
  stackedWarn: { flexGrow: 0, flexShrink: 1 },
  phoneNames: { paddingTop: tokens.spaceXs, paddingHorizontal: tokens.spaceLg },
  phoneCount: {
    flexDirection: 'row',
    paddingTop: tokens.spaceMd,
    paddingHorizontal: tokens.spaceLg,
  },
  phoneUnder: { flexGrow: 0, flexShrink: 1, marginTop: tokens.spaceMd },
  phoneUnderBody: { gap: tokens.spaceMd, paddingHorizontal: tokens.spaceLg },
  phoneHint: { flexDirection: 'row' },
});
