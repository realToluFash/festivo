import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { PrimaryButton } from './Buttons.tsx';
import { Glyph } from './Glyph.tsx';
import { ShapeMark } from './StatusMark.tsx';
import { Text } from './Text.tsx';
import { tokens } from '../theme/tokens.ts';

export type EnquiryTab = 'open' | 'won' | 'lost';

const TABS: readonly EnquiryTab[] = ['open', 'won', 'lost'];

const SHAPE = 12;

/** Open is a hollow circle, Won a ticked circle, Lost a square struck through, so the status never rests on colour. */
export function StatusShape({
  status,
  ink = tokens.colorInk,
}: {
  status: EnquiryTab;
  ink?: string;
}) {
  if (status === 'won') return <ShapeMark kind="yes" side={SHAPE} ink={ink} />;

  const lost = status === 'lost';

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.shape, { borderColor: ink }, lost ? styles.square : styles.circle]}
    >
      {lost && <View style={[styles.strike, { backgroundColor: ink }]} />}
    </View>
  );
}

export function StatusLine({ status, words }: { status: EnquiryTab; words: string }) {
  return (
    <View style={styles.status} accessible accessibilityLabel={words} testID="enquiry.status">
      <StatusShape status={status} />
      <Text size={16} weight="semibold" accessible={false}>
        {words}
      </Text>
    </View>
  );
}

/** One of a few, the lit one ticked; tapping it again clears the choice. */
export function Chips<Key extends string>({
  items,
  on,
  onPick,
  off = false,
  testID,
}: {
  items: readonly { key: Key; title: string }[];
  on: Key | null;
  onPick: (key: Key | null) => void;
  off?: boolean;
  testID: string;
}) {
  return (
    <View style={styles.chips} accessibilityRole="radiogroup">
      {items.map((item) => {
        const lit = item.key === on;

        return (
          <Pressable
            key={item.key}
            onPress={() => !off && onPick(lit ? null : item.key)}
            style={({ pressed }) => [styles.chip, lit && styles.chipOn, pressed && styles.pressed]}
            accessibilityRole="radio"
            accessibilityState={{ checked: lit, disabled: off }}
            accessibilityLabel={item.title}
            testID={`${testID}.${item.key}`}
          >
            {lit && <Glyph name="tick" size={14} ink={tokens.colorAccentText} weight={2.6} />}
            <Text
              size={15}
              weight={lit ? 'semibold' : 'medium'}
              accessible={false}
              style={lit ? styles.accent : undefined}
            >
              {item.title}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A section: a card on the wide layouts, flat on white on the phone. */
export function PagePart({
  wide,
  title,
  right,
  children,
  testID,
}: {
  wide: boolean;
  title: string;
  right?: ReactNode;
  children: ReactNode;
  testID: string;
}) {
  return (
    <View style={[styles.part, wide && styles.card]} testID={testID}>
      <View style={styles.partHead}>
        <Text size={18} weight="bold" accessibilityRole="header" style={styles.grow}>
          {title}
        </Text>
        {right}
      </View>
      {children}
    </View>
  );
}

export function Fact({ label, value, given }: { label: string; value: string; given: boolean }) {
  return (
    <View style={styles.fact} accessible accessibilityLabel={`${label}, ${value}`}>
      <Text size={14} weight="semibold" style={styles.secondary} accessible={false}>
        {label}
      </Text>
      <Text
        size={16}
        weight="medium"
        style={[styles.figures, !given && styles.secondary]}
        accessible={false}
      >
        {value}
      </Text>
    </View>
  );
}

/** Owners and Admins only: a check, as a choice in Events' Filter menu is drawn. */
export function AssignedToMe({
  on,
  off,
  onPress,
}: {
  on: boolean;
  off: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const words = t('enquiries.assignedToMe');

  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [styles.mine, pressed && styles.pressed]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on, disabled: off }}
      accessibilityLabel={words}
      testID="enquiries.mine"
    >
      <View style={[styles.box, on ? styles.boxOn : styles.boxOff, off && styles.boxDisabled]}>
        {on && <Glyph name="tick" size={14} ink={tokens.colorInkOnDark} weight={3} />}
      </View>
      <Text size={15} weight="semibold" style={off ? styles.disabled : undefined}>
        {words}
      </Text>
    </Pressable>
  );
}

/** Open, Won and Lost as one segment, the lit tab a raised card in accent ink, each with its count; a cell takes its content's width. */
export function EnquiryTabs({
  tab,
  counts,
  onTab,
}: {
  tab: EnquiryTab;
  counts: Record<EnquiryTab, number>;
  onTab: (tab: EnquiryTab) => void;
}) {
  const { t } = useTranslation();

  return (
    <View style={styles.segment} accessibilityRole="tablist">
      {TABS.map((each) => {
        const on = each === tab;
        const ink = on ? tokens.colorAccentText : tokens.colorInkSecondary;
        const name = t(`enquiries.tabs.${each}`);

        return (
          <Pressable
            key={each}
            onPress={() => onTab(each)}
            style={[styles.cell, on && styles.cellOn]}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={t('enquiries.tabRead', { tab: name, count: counts[each] })}
            testID={`enquiries.tab.${each}`}
          >
            <Text
              size={14.5}
              weight={on ? 'semibold' : 'medium'}
              numberOfLines={1}
              accessible={false}
              style={[{ color: ink }, styles.shrink]}
            >
              {name}
            </Text>
            <Text
              size={14.5}
              weight={on ? 'semibold' : 'medium'}
              numberOfLines={1}
              accessible={false}
              style={[{ color: ink }, styles.count]}
            >
              {String(counts[each])}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** An empty tab says so in a line of its own; Open's goes with New enquiry. */
export function EmptyTab({ tab, onNew }: { tab: EnquiryTab; onNew: (() => void) | null }) {
  const { t } = useTranslation();

  return (
    <View style={styles.empty} testID={`enquiries.empty.${tab}`}>
      <Text size={18} weight="bold" accessibilityRole="header" style={styles.emptyTitle}>
        {t(`enquiries.empty.${tab}.title`)}
      </Text>
      <Text size={15} weight="medium" style={[styles.secondary, styles.emptyLine]}>
        {t(`enquiries.empty.${tab}.line`)}
      </Text>
      {tab === 'open' && onNew != null && (
        <View style={styles.emptyAction}>
          <PrimaryButton
            label={t('enquiries.newEnquiry')}
            onPress={onNew}
            testID="enquiries.empty.new"
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  accent: { color: tokens.colorAccentText },
  figures: { fontVariant: ['tabular-nums'] },
  pressed: { opacity: tokens.opacityPressed },
  shape: { width: SHAPE, height: SHAPE, borderWidth: 2, overflow: 'hidden' },
  circle: { borderRadius: SHAPE / 2 },
  square: { borderRadius: 2, alignItems: 'center', justifyContent: 'center' },
  strike: { width: SHAPE * 1.5, height: 2, transform: [{ rotate: '-45deg' }] },
  status: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm },
  chip: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
    paddingHorizontal: tokens.spaceLg,
    borderRadius: tokens.sizeHit / 2,
    borderWidth: 1.5,
    borderColor: tokens.colorFieldBorder,
    backgroundColor: tokens.colorCard,
  },
  chipOn: { borderColor: tokens.colorAccent, backgroundColor: tokens.colorAccentTint },
  part: { gap: tokens.spaceMd },
  card: {
    padding: tokens.spaceXl,
    borderRadius: tokens.radiusInset,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  partHead: { minHeight: tokens.sizeHit, flexDirection: 'row', alignItems: 'center' },
  fact: { gap: 2 },
  shrink: { flexShrink: 1 },
  disabled: { color: tokens.colorInkTertiary },
  mine: {
    minHeight: tokens.sizeHitPhonePrimary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingHorizontal: tokens.spaceXs,
  },
  box: { width: 22, height: 22, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: tokens.colorAccent },
  boxOff: { borderWidth: 2, borderColor: tokens.colorFieldBorder },
  boxDisabled: { borderColor: tokens.colorBorder },
  segment: {
    height: tokens.sizeHit,
    flexDirection: 'row',
    gap: 2,
    padding: 3,
    borderRadius: 22,
    backgroundColor: tokens.colorInsetBorder,
  },
  cell: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'auto',
    minWidth: 0,
    height: 38,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderRadius: 19,
  },
  cellOn: {
    backgroundColor: tokens.colorCard,
    shadowColor: tokens.colorInk,
    shadowOpacity: 0.12,
    shadowRadius: 1.5,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  count: { flexShrink: 0, opacity: 0.8, fontVariant: ['tabular-nums'] },
  empty: { gap: tokens.spaceXs, paddingTop: tokens.spaceXxs },
  emptyTitle: { letterSpacing: -0.18, lineHeight: 18 * 1.25 },
  emptyLine: { lineHeight: 15 * 1.45 },
  emptyAction: { marginTop: tokens.spaceMd, alignItems: 'flex-start' },
});
