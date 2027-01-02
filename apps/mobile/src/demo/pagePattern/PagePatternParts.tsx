import {
  Children,
  Fragment,
  type ReactNode,
  isValidElement,
  type Ref,
  type RefObject,
  useRef,
  useState,
} from 'react';
import { Pressable, StyleSheet, Switch, View, type ViewInstance } from 'react-native';

import { PrimaryButton } from '../../components/Buttons.tsx';
import { Field, TextField } from '../../components/Field.tsx';
import { Glyph, type GlyphName } from '../../components/Glyph.tsx';
import { ShapeMark } from '../../components/StatusMark.tsx';
import { type Anchor, AnchoredMenu } from '../../components/Summary.tsx';
import { Text } from '../../components/Text.tsx';
import { BodyTitle, GrownWords } from '../../components/Title.tsx';
import type { ScreenReaderTarget } from '../../components/screenReaderFocus.ts';
import { useWindowDimensions } from '../../layout/useWindowDimensions.ts';
import { tokens } from '../../theme/tokens.ts';
import { useWholeWords, WordProbe } from '../nextTray/WholeWords.tsx';
import { MenuMark, type MenuGlyph } from './MenuMark.tsx';
import { actionsMenuWidth, factsAcross } from './pagePatternFit.ts';
import { PROPOSED } from './pagePatternTokens.ts';
import { settingWord } from './pagePatternRules.ts';

const CONTROL = PROPOSED.typeControl;
const BAR_GROWS_TO = 1.2;
const TILE_EDGES = 2 * (tokens.spaceLg + 1);
const TILE_GAP = tokens.spaceSm;
const LABEL_INSET = tokens.sizeMark + tokens.spaceLg;

export function PageTopBar({
  back,
  onBack,
  onActions,
  actionsOpen = false,
  actionsRef,
  onBell,
  side,
  onHeight,
}: {
  back: string;
  onBack: () => void;
  onActions?: (() => void) | undefined;
  actionsRef?: RefObject<ViewInstance | null> | undefined;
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
      <BackPill
        word={back}
        label={back === 'Back' ? back : `Back to ${back}`}
        onPress={onBack}
        testID="demo.pattern.back"
      />
      <View style={styles.ends}>
        {onActions != null && (
          <BarButton
            glyph="dots"
            label="More actions"
            lit={actionsOpen}
            onPress={onActions}
            ref={actionsRef}
            testID="demo.pattern.actions"
          />
        )}
        <BarButton glyph="bell" label="Notifications" onPress={onBell} testID="demo.pattern.bell" />
      </View>
    </View>
  );
}

export function BackPill({
  word,
  label,
  onPress,
  testID,
}: {
  word: string;
  label: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.back, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
    >
      <Glyph name="back" size={tokens.sizeMark} ink={tokens.colorInk} weight={2.4} />
      <Text
        size={tokens.typeBodyPhone.size}
        weight="semibold"
        numberOfLines={1}
        maxFontSizeMultiplier={BAR_GROWS_TO}
      >
        {word}
      </Text>
    </Pressable>
  );
}

export function BarButton({
  glyph,
  label,
  lit = false,
  onPress,
  ref,
  testID,
}: {
  glyph: GlyphName;
  label: string;
  lit?: boolean;
  onPress: () => void;
  ref?: RefObject<ViewInstance | null> | undefined;
  testID: string;
}) {
  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      hitSlop={tokens.spaceXxs}
      style={({ pressed }) => [styles.round, lit && styles.roundLit, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={glyph === 'dots' ? { expanded: lit } : {}}
      testID={testID}
    >
      <Glyph name={glyph} size={PROPOSED.sizeBarGlyph} ink={tokens.colorInk} />
    </Pressable>
  );
}

export function PageHeader({
  title,
  status,
  keyLine,
  tablet,
  onTitleHeight,
}: {
  title: string;
  status?: string | undefined;
  keyLine?: string | undefined;
  tablet: boolean;
  onTitleHeight?: ((height: number) => void) | undefined;
}) {
  const type = tablet ? tokens.typeTitleFrame : tokens.typeTitlePage;

  return (
    <View style={styles.header}>
      <View
        style={styles.title}
        onLayout={(event) => onTitleHeight?.(event.nativeEvent.layout.height)}
      >
        <BodyTitle size={type.size} line={1.15} accessibilityRole="header">
          {title}
        </BodyTitle>
      </View>
      {status != null && <StatusPill word={status} />}
      {keyLine != null && (
        <Text size={tokens.typeBodyPhone.size} muted wholeLines={1.4}>
          {keyLine}
        </Text>
      )}
    </View>
  );
}

export function StatusPill({ word }: { word: string }) {
  return (
    <View style={styles.status}>
      <ShapeMark kind="notyet" ink={tokens.colorInkSecondary} />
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
  const [room, setRoom] = useState(0);
  const [words, setWords] = useState<Readonly<Record<string, number>>>({});
  const needs = facts.map((fact) => (words[fact.testID] ?? 0) + TILE_EDGES);
  const across = factsAcross(room, needs, TILE_GAP);

  return (
    <View
      style={[styles.facts, !across && styles.factsStacked]}
      onLayout={(event) => setRoom(event.nativeEvent.layout.width)}
    >
      {facts.map((fact) => (
        <WordProbe
          key={`words.${fact.testID}`}
          lines={[
            { words: fact.value, size: PROPOSED.typeTileValue.size },
            { words: fact.label, size: tokens.typeSmall.size },
          ]}
          onLayout={(event) => {
            const widest = Math.ceil(event.nativeEvent.layout.width);
            setWords((now) =>
              now[fact.testID] === widest ? now : { ...now, [fact.testID]: widest },
            );
          }}
        />
      ))}
      {facts.map((fact, index) => (
        <FactTile key={fact.testID} fact={fact} atLeast={across ? needs[index] : undefined} />
      ))}
    </View>
  );
}

/** One of the key facts: across, never narrower than its longest word; stacked, as wide as the page. */
export function FactTile({ fact, atLeast }: { fact: Fact; atLeast?: number | undefined }) {
  return (
    <Pressable
      onPress={fact.onPress}
      style={({ pressed }) => [
        styles.tile,
        atLeast != null && [styles.tileAcross, { minWidth: atLeast }],
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${fact.label}, ${fact.value}`}
      testID={fact.testID}
    >
      <Glyph name={fact.glyph} size={tokens.sizeMark} ink={tokens.colorAccent} />
      <Text size={tokens.typeSmall.size} muted wholeLines={tokens.typeSmall.lineHeight}>
        {fact.label}
      </Text>
      <GrownWords
        // Remounted when the tiles stack: it keeps the narrow room it first wrapped in.
        key={atLeast == null ? 'stacked' : 'across'}
        size={PROPOSED.typeTileValue.size}
        weight={PROPOSED.typeTileValue.weight}
        wholeLines={PROPOSED.typeTileValue.lineHeight}
      >
        {fact.value}
      </GrownWords>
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
      <View style={styles.cards}>{children}</View>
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
          {index > 0 && (
            <View
              style={[
                styles.hairline,
                isTapRow(parts[index - 1]) && isTapRow(part) && styles.hairlineAtLabel,
              ]}
            />
          )}
          {part}
        </Fragment>
      ))}
    </View>
  );
}

function isTapRow(part: ReactNode): boolean {
  return isValidElement(part) && part.type === TapRow;
}

export function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label}, ${value}`}>
      <LabelThenValue label={label} value={value} />
    </View>
  );
}

/** A detail that can no longer be changed, and why. */
export function LockedRow({
  label,
  value,
  why,
  ref,
  testID,
}: {
  label: string;
  value: string;
  why: string;
  ref?: Ref<ViewInstance> | undefined;
  testID: string;
}) {
  return (
    <View
      ref={ref}
      style={styles.locked}
      accessible
      accessibilityLabel={`${label}, ${value}. ${why}`}
      testID={testID}
    >
      <View style={styles.lockedPair}>
        <LabelThenValue label={label} value={value} />
      </View>
      <View style={styles.why}>
        <View style={styles.whyMark}>
          <Glyph name="lock" size={15} ink={tokens.colorInkSecondary} />
        </View>
        <Text size={13} muted wholeLines={1.4} style={styles.whyWords}>
          {why}
        </Text>
      </View>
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
  onPress: (from: ViewInstance | null) => void;
  testID: string;
}) {
  const row = useRef<ViewInstance>(null);

  return (
    <Pressable
      ref={row}
      onPress={() => onPress(row.current)}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value}`}
      testID={testID}
    >
      <Glyph name={glyph} size={tokens.sizeMark} ink={tokens.colorInkSecondary} />
      <LabelThenValue label={label} value={value} />
      <Glyph name="chevron" size={PROPOSED.sizeChevron} ink={tokens.colorInkTertiary} />
    </Pressable>
  );
}

function LabelThenValue({ label, value }: { label: string; value: string }) {
  const [under, setUnder] = useState(false);

  return (
    <View style={styles.pair}>
      <GrownWords size={CONTROL.size} wholeLines={CONTROL.lineHeight} style={styles.label}>
        {label}
      </GrownWords>
      <GrownWords
        size={CONTROL.size}
        muted
        wholeLines={CONTROL.lineHeight}
        style={[styles.value, under && styles.valueUnder]}
        onLayout={({ nativeEvent }) => setUnder(nativeEvent.layout.y > 0)}
      >
        {value}
      </GrownWords>
    </View>
  );
}

/** The board draws this label in tokens.typeRowTitle (15/600), a change proposed to Field's own typeButton (14/600). */
export function PatternField({ label, help }: { label: string; help: string }) {
  return (
    <Field label={label} help={help} helpInHint>
      <TextField
        accessibilityLabel={label}
        accessibilityHint={help}
        style={styles.input}
        testID="demo.pattern.field"
      />
    </Field>
  );
}

/** The word beside the switch keeps its state from being the track's colour alone. */
export function SwitchRow({
  label,
  help,
  start = true,
  onChange,
  testID = 'demo.pattern.switch',
}: {
  label: string;
  help?: string;
  start?: boolean;
  onChange?: (on: boolean) => void;
  testID?: string;
}) {
  const [on, setOn] = useState(start);
  const set = (next: boolean) => {
    setOn(next);
    onChange?.(next);
  };
  const { minWidth, onRow, onWord } = useWholeWords();

  return (
    <View style={[styles.row, styles.switchRow]} onLayout={onRow}>
      <WordProbe
        lines={[
          { words: label, size: CONTROL.size },
          ...(help === undefined ? [] : [{ words: help, size: tokens.typeSmall.size }]),
        ]}
        onLayout={onWord}
      />
      <View style={[styles.labelWithHelp, { minWidth }]}>
        <Text size={CONTROL.size} wholeLines={CONTROL.lineHeight}>
          {label}
        </Text>
        {help !== undefined && (
          <Text size={tokens.typeSmall.size} muted wholeLines={tokens.typeSmall.lineHeight}>
            {help}
          </Text>
        )}
      </View>
      <View style={styles.setting}>
        <Text
          size={CONTROL.size}
          muted
          wholeLines={CONTROL.lineHeight}
          accessible={false}
          style={styles.settingWord}
        >
          {settingWord(on)}
        </Text>
        <Switch
          value={on}
          onValueChange={set}
          trackColor={{ true: tokens.colorAccent, false: tokens.colorTrack }}
          ios_backgroundColor={tokens.colorTrack}
          accessibilityLabel={label}
          accessibilityHint={help}
          testID={testID}
        />
      </View>
    </View>
  );
}

export interface MenuItem {
  glyph: MenuGlyph;
  label: string;
  onPress: () => void;
  testID: string;
}

export function ActionsMenu({
  at,
  opener,
  heading,
  items,
  onClose,
}: {
  at: Anchor | null;
  opener: RefObject<ViewInstance | null>;
  /** The page's own title, given once it has scrolled out of view, so the menu says what it acts on (PP-06). */
  heading?: string | undefined;
  items: readonly MenuItem[];
  onClose: () => void;
}) {
  const first = useRef<ViewInstance>(null);
  const { width, fontScale } = useWindowDimensions();

  return (
    <AnchoredMenu
      at={at}
      opener={opener as RefObject<ScreenReaderTarget | null>}
      first={first as RefObject<ScreenReaderTarget | null>}
      onClose={onClose}
      width={actionsMenuWidth(
        items.map((item) => item.label),
        fontScale,
        width,
        heading,
      )}
      align="end"
      testID="demo.pattern.menu"
    >
      {heading != null && (
        <View
          ref={first}
          style={styles.menuHeading}
          accessible
          accessibilityRole="header"
          accessibilityLabel={heading}
          testID="demo.pattern.menuHeading"
        >
          <GrownWords
            size={tokens.typeRowTitle.size}
            weight="semibold"
            wholeLines={tokens.typeRowTitle.lineHeight}
          >
            {heading}
          </GrownWords>
        </View>
      )}
      {items.map((item, index) => (
        <Fragment key={item.testID}>
          {(index > 0 || heading != null) && <View style={styles.menuHairline} />}
          <Pressable
            ref={index === 0 && heading == null ? first : undefined}
            onPress={() => {
              onClose();
              item.onPress();
            }}
            style={({ pressed }) => [styles.menuItem, pressed && styles.pressed]}
            accessibilityRole="menuitem"
            accessibilityLabel={item.label}
            testID={item.testID}
          >
            <GrownWords
              size={CONTROL.size}
              wholeLines={CONTROL.lineHeight}
              style={styles.menuLabel}
            >
              {item.label}
            </GrownWords>
            <MenuMark name={item.glyph} size={tokens.sizeMark} ink={tokens.colorInkSecondary} />
          </Pressable>
        </Fragment>
      ))}
    </AnchoredMenu>
  );
}

export function EmptyState({
  sentence,
  action,
  onAction,
}: {
  sentence: string;
  action: string;
  onAction: (from: ViewInstance | null) => void;
}) {
  const button = useRef<ViewInstance>(null);

  return (
    <View style={styles.empty}>
      <View style={styles.emptyMark}>
        <Glyph name="inbox" size={PROPOSED.sizeEmptyGlyph} ink={tokens.colorAccent} />
      </View>
      <Text size={CONTROL.size} wholeLines={CONTROL.lineHeight} style={styles.centred}>
        {sentence}
      </Text>
      <PrimaryButton
        ref={button}
        label={action}
        onPress={() => onAction(button.current)}
        testID="demo.pattern.emptyAction"
      />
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
  title: { alignSelf: 'stretch' },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
    minHeight: PROPOSED.sizeStatusPill,
    paddingHorizontal: tokens.spaceMd,
    borderRadius: tokens.radiusPill,
    backgroundColor: tokens.colorNeutralFill,
  },
  facts: { flexDirection: 'row', gap: TILE_GAP },
  factsStacked: { flexDirection: 'column' },
  tileAcross: { flex: 1 },
  tile: {
    minHeight: PROPOSED.sizeFactTile,
    padding: tokens.spaceLg,
    gap: tokens.spaceXxs,
    borderRadius: tokens.radiusInset,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  group: { gap: tokens.spaceSm },
  cards: { gap: tokens.spaceXl },
  groupName: {
    marginLeft: tokens.spaceXxs,
    textTransform: 'uppercase',
    letterSpacing: PROPOSED.trackingGroupName,
  },
  card: {
    padding: tokens.spaceXl,
    gap: tokens.spaceXs,
    borderRadius: tokens.radiusCardPhone,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  hairline: { height: 1, backgroundColor: tokens.colorBorder },
  hairlineAtLabel: { marginLeft: LABEL_INSET },
  row: {
    minHeight: tokens.sizeHitPhonePrimary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingVertical: tokens.spaceXs,
  },
  locked: { gap: tokens.spaceXs, paddingVertical: tokens.spaceMd },
  why: { flexDirection: 'row', gap: tokens.spaceSm },
  whyMark: { paddingTop: 2 },
  lockedPair: { flexDirection: 'row' },
  whyWords: { flex: 1, minWidth: 0 },
  pair: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    columnGap: tokens.spaceLg,
  },
  label: { flexShrink: 1 },
  switchRow: { flexWrap: 'wrap', alignContent: 'center', rowGap: tokens.spaceXs },
  labelWithHelp: { flexGrow: 1, flexShrink: 1, flexBasis: 0 },
  setting: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    marginLeft: 'auto',
  },
  settingWord: { flexShrink: 0 },
  value: { flexShrink: 1, textAlign: 'right' },
  valueUnder: { textAlign: 'left' },
  input: { fontSize: CONTROL.size, minHeight: tokens.sizeHitPhonePrimary },
  menuItem: {
    minHeight: tokens.sizeHitPhonePrimary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingHorizontal: tokens.spaceXl,
  },
  menuLabel: { flex: 1 },
  menuHeading: { paddingHorizontal: tokens.spaceXl, paddingVertical: tokens.spaceLg },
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
