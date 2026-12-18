import { Children, Fragment, type ReactNode, useId, useState } from 'react';
import { Modal, Pressable, StyleSheet, Switch, View } from 'react-native';

import { PrimaryButton } from '../../components/Buttons.tsx';
import { EscapeAsBack } from '../../components/EscapeAsBack.tsx';
import { TextField } from '../../components/Field.tsx';
import { Glyph, type GlyphName } from '../../components/Glyph.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { useModalOpen } from '../../updateRequired.ts';
import { PROPOSED } from './pagePatternTokens.ts';
import { settingWord } from './pagePatternRules.ts';

const CONTROL = PROPOSED.typeControl;

export function PageTopBar({
  back,
  onBack,
  onActions,
  actionsOpen = false,
  onBell,
  side,
  onHeight,
}: {
  back: string;
  onBack: () => void;
  onActions?: (() => void) | undefined;
  actionsOpen?: boolean;
  onBell: () => void;
  side: number;
  onHeight?: ((height: number) => void) | undefined;
}) {
  return (
    <View
      style={[styles.bar, { paddingHorizontal: side }]}
      onLayout={(event) => onHeight?.(event.nativeEvent.layout.height)}
    >
      <Pressable
        onPress={onBack}
        style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`Back to ${back}`}
        testID="demo.pattern.back"
      >
        <Glyph name="back" size={tokens.sizeMark} ink={tokens.colorInk} weight={2.4} />
        <Text size={tokens.typeBodyPhone.size} weight="semibold" numberOfLines={1}>
          {back}
        </Text>
      </Pressable>
      <View style={styles.ends}>
        {onActions != null && (
          <BarButton
            glyph="dots"
            label="Page actions"
            lit={actionsOpen}
            onPress={onActions}
            testID="demo.pattern.actions"
          />
        )}
        <BarButton glyph="bell" label="Notifications" onPress={onBell} testID="demo.pattern.bell" />
      </View>
    </View>
  );
}

function BarButton({
  glyph,
  label,
  lit = false,
  onPress,
  testID,
}: {
  glyph: GlyphName;
  label: string;
  lit?: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={tokens.spaceXxs}
      style={({ pressed }) => [styles.round, lit && styles.roundLit, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={glyph === 'dots' ? { expanded: lit } : {}}
      testID={testID}
    >
      <Glyph name={glyph} size={19} ink={tokens.colorInk} />
    </Pressable>
  );
}

export function PageHeader({
  title,
  status,
  keyLine,
  tablet,
}: {
  title: string;
  status?: string | undefined;
  keyLine?: string | undefined;
  tablet: boolean;
}) {
  const type = tablet ? tokens.typeTitleFrame : tokens.typeTitlePage;

  return (
    <View style={styles.header}>
      <Text size={type.size} weight="bold" wholeLines={1.15} accessibilityRole="header">
        {title}
      </Text>
      {status != null && <StatusMark word={status} />}
      {keyLine != null && (
        <Text size={tokens.typeBodyPhone.size} muted wholeLines={1.4}>
          {keyLine}
        </Text>
      )}
    </View>
  );
}

export function StatusMark({ word }: { word: string }) {
  return (
    <View style={styles.status}>
      <View style={styles.ring} />
      <Text
        size={PROPOSED.typeStatus.size}
        weight={PROPOSED.typeStatus.weight}
        wholeLines={PROPOSED.typeStatus.lineHeight}
      >
        {word}
      </Text>
    </View>
  );
}

export interface Fact {
  glyph: GlyphName;
  label: string;
  value: string;
  onPress: () => void;
  testID: string;
}

export function KeyFacts({ facts }: { facts: readonly Fact[] }) {
  return (
    <View style={styles.facts}>
      {facts.map((fact) => (
        <FactTile key={fact.testID} fact={fact} />
      ))}
    </View>
  );
}

export function FactTile({ fact }: { fact: Fact }) {
  return (
    <Pressable
      onPress={fact.onPress}
      style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${fact.label}, ${fact.value}`}
      testID={fact.testID}
    >
      <Glyph name={fact.glyph} size={tokens.sizeMark} ink={tokens.colorAccent} />
      <Text
        size={PROPOSED.typeTileValue.size}
        weight={PROPOSED.typeTileValue.weight}
        wholeLines={PROPOSED.typeTileValue.lineHeight}
      >
        {fact.value}
      </Text>
      <Text size={tokens.typeSmall.size} muted wholeLines={tokens.typeSmall.lineHeight}>
        {fact.label}
      </Text>
    </Pressable>
  );
}

export function PageGroup({ name, children }: { name: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <Text
        size={tokens.typeLabel.size}
        weight="semibold"
        muted
        accessibilityRole="header"
        style={styles.groupName}
      >
        {name}
      </Text>
      {children}
    </View>
  );
}

export function SectionCard({ heading, children }: { heading: string; children: ReactNode }) {
  const parts = Children.toArray(children);

  return (
    <View style={styles.card}>
      <Text
        size={PROPOSED.typeCardHeading.size}
        weight={PROPOSED.typeCardHeading.weight}
        wholeLines={PROPOSED.typeCardHeading.lineHeight}
        accessibilityRole="header"
      >
        {heading}
      </Text>
      {parts.map((part, index) => (
        <Fragment key={index}>
          {index > 0 && <View style={styles.hairline} />}
          {part}
        </Fragment>
      ))}
    </View>
  );
}

export function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label}, ${value}`}>
      <LabelThenValue label={label} value={value} />
    </View>
  );
}

export function TapRow({
  glyph,
  label,
  value,
  onPress,
  testID,
}: {
  glyph: GlyphName;
  label: string;
  value: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value}`}
      testID={testID}
    >
      <Glyph name={glyph} size={tokens.sizeMark} ink={tokens.colorAccent} />
      <LabelThenValue label={label} value={value} />
      <Glyph name="chevron" size={18} ink={tokens.colorInkSecondary} />
    </Pressable>
  );
}

function LabelThenValue({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.pair}>
      <Text size={CONTROL.size} wholeLines={CONTROL.lineHeight} style={styles.label}>
        {label}
      </Text>
      <Text size={CONTROL.size} muted wholeLines={CONTROL.lineHeight} style={styles.value}>
        {value}
      </Text>
    </View>
  );
}

export function PatternField({ label, help }: { label: string; help: string }) {
  const labelID = useId();

  return (
    <View style={styles.field}>
      <Text
        nativeID={labelID}
        size={tokens.typeRowTitle.size}
        weight="semibold"
        wholeLines={tokens.typeRowTitle.lineHeight}
      >
        {label}
      </Text>
      <TextField
        accessibilityLabel={label}
        accessibilityHint={help}
        accessibilityLabelledBy={labelID}
        style={styles.input}
        testID="demo.pattern.field"
      />
      <Text size={tokens.typeSmall.size} muted wholeLines={tokens.typeSmall.lineHeight}>
        {help}
      </Text>
    </View>
  );
}

export function SwitchRow({ label, start = true }: { label: string; start?: boolean }) {
  const [on, setOn] = useState(start);

  return (
    <View style={styles.row}>
      <Text size={CONTROL.size} wholeLines={CONTROL.lineHeight} style={styles.label}>
        {label}
      </Text>
      <Text size={CONTROL.size} muted wholeLines={CONTROL.lineHeight} accessible={false}>
        {settingWord(on)}
      </Text>
      <Switch
        value={on}
        onValueChange={setOn}
        trackColor={{ true: tokens.colorAccent, false: tokens.colorTrack }}
        ios_backgroundColor={tokens.colorTrack}
        accessibilityLabel={label}
        testID="demo.pattern.switch"
      />
    </View>
  );
}

export interface MenuItem {
  glyph: GlyphName;
  label: string;
  onPress: () => void;
  testID: string;
}

export function ActionsMenu({
  open,
  top,
  right,
  items,
  onClose,
}: {
  open: boolean;
  top: number;
  right: number;
  items: readonly MenuItem[];
  onClose: () => void;
}) {
  const visible = useModalOpen(open);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <EscapeAsBack />
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Close the page actions"
        testID="demo.pattern.menuClose"
      />
      <View
        style={[styles.menu, { top, right }]}
        accessibilityViewIsModal
        onAccessibilityEscape={onClose}
      >
        {items.map((item, index) => (
          <Fragment key={item.testID}>
            {index > 0 && <View style={styles.menuHairline} />}
            <Pressable
              onPress={() => {
                onClose();
                item.onPress();
              }}
              style={({ pressed }) => [styles.menuItem, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              testID={item.testID}
            >
              <Glyph name={item.glyph} size={tokens.sizeMark} ink={tokens.colorInk} />
              <Text size={CONTROL.size} wholeLines={CONTROL.lineHeight} style={styles.label}>
                {item.label}
              </Text>
            </Pressable>
          </Fragment>
        ))}
      </View>
    </Modal>
  );
}

export function EmptyState({
  sentence,
  action,
  onAction,
}: {
  sentence: string;
  action: string;
  onAction: () => void;
}) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyMark}>
        <Glyph name="inbox" size={28} ink={tokens.colorAccent} />
      </View>
      <Text size={CONTROL.size} wholeLines={CONTROL.lineHeight} style={styles.centred}>
        {sentence}
      </Text>
      <PrimaryButton label={action} onPress={onAction} testID="demo.pattern.emptyAction" />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    minHeight: tokens.sizeTopBar,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spaceLg,
  },
  back: {
    flexShrink: 1,
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXxs,
    paddingLeft: tokens.spaceMd,
    paddingRight: tokens.spaceXl,
    borderRadius: tokens.radiusPill,
    backgroundColor: tokens.colorCard,
  },
  round: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    borderRadius: tokens.sizeHit / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorCard,
  },
  roundLit: { backgroundColor: tokens.colorAccentTint },
  ends: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  pressed: { opacity: tokens.opacityPressed },
  header: { gap: tokens.spaceSm, alignItems: 'flex-start' },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
    minHeight: 28,
    paddingHorizontal: tokens.spaceMd,
    borderRadius: tokens.radiusPill,
    backgroundColor: tokens.colorNeutralFill,
  },
  ring: {
    width: tokens.spaceMd,
    height: tokens.spaceMd,
    borderRadius: tokens.spaceMd / 2,
    borderWidth: 1.5,
    borderColor: tokens.colorInkSecondary,
  },
  facts: { flexDirection: 'row', gap: tokens.spaceLg },
  tile: {
    flex: 1,
    minHeight: PROPOSED.sizeFactTile,
    padding: tokens.spaceLg,
    gap: tokens.spaceXxs,
    borderRadius: tokens.radiusInset,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  group: { gap: tokens.spaceLg },
  groupName: { textTransform: 'uppercase', letterSpacing: 1.2 },
  card: {
    padding: tokens.spaceXl,
    gap: tokens.spaceXs,
    borderRadius: tokens.radiusCardPhone,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  hairline: { height: 1, backgroundColor: tokens.colorBorder },
  row: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingVertical: tokens.spaceXs,
  },
  pair: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    columnGap: tokens.spaceLg,
  },
  label: { flexShrink: 1 },
  value: { flexShrink: 1, textAlign: 'right' },
  field: { gap: tokens.spaceXs, paddingVertical: tokens.spaceXs },
  input: { fontSize: CONTROL.size, minHeight: tokens.sizeHitPhonePrimary },
  menu: {
    position: 'absolute',
    width: PROPOSED.sizeMenu,
    borderRadius: tokens.radiusInset,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
    shadowColor: tokens.colorInk,
    shadowOpacity: 0.16,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
    overflow: 'hidden',
  },
  menuItem: {
    minHeight: tokens.sizeHitPhonePrimary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingHorizontal: tokens.spaceXl,
  },
  menuHairline: { height: 1, backgroundColor: tokens.colorBorder },
  empty: {
    alignItems: 'center',
    gap: tokens.spaceXl,
    paddingVertical: tokens.space6xl,
    paddingHorizontal: tokens.spaceXl,
  },
  emptyMark: {
    width: PROPOSED.sizeEmptyMark,
    height: PROPOSED.sizeEmptyMark,
    borderRadius: PROPOSED.sizeEmptyMark / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorAccentTint,
  },
  centred: { textAlign: 'center' },
});
