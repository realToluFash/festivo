import { type RefObject, useEffect, useRef } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';
import Svg, { Circle, G, Rect } from 'react-native-svg';

import { RadioMark } from '../../components/RadioMark.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { Pill } from '../../components/SettingsParts.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import type { Action } from './SeatingActs.ts';
import { CHAIR_R, chairPoints, turn } from './SeatingGeometry.ts';
import { LW, type SavedLayout, byName, countsOf, labelOf, sizeOf } from './SeatingLayouts.ts';
import { type Seating, hexOf } from './SeatingModel.ts';
import { BackHead } from './SeatingPanel.tsx';
import { Notice } from './SeatingParts.tsx';
import { NO_SECTION_EDGE } from './SeatingSample.ts';
import { W } from './SeatingWords.ts';

type Go = (action: Action) => void;

const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

const THUMB_W = 96;
const THUMB_H = 72;

/** A layout's room to scale: its tables, rows and single seats, each table edged in its section's colour. */
export function LayoutPicture({
  layout,
  width,
  height,
}: {
  layout: SavedLayout;
  width: number;
  height: number;
}) {
  const { w, l } = layout.room;
  const line = Math.max(w, l) / 160;
  const edge = (sec: string | null) => {
    const section = layout.sections.find((s) => s.key === sec);
    return section == null ? NO_SECTION_EDGE : hexOf(section.colour);
  };
  return (
    <Svg width={width} height={height} viewBox={`0 0 ${w} ${l}`} {...hidden}>
      <Rect
        x={line / 2}
        y={line / 2}
        width={w - line}
        height={l - line}
        fill={tokens.colorCard}
        stroke={tokens.colorInkTertiary}
        strokeWidth={line}
      />
      {layout.items.map((it) => (
        <G key={it.id} transform={`translate(${it.x} ${it.y})`}>
          {chairPoints(it).map((p, i) => {
            const at = turn(p, it.rot);
            return (
              <Circle
                key={i}
                cx={at.x}
                cy={at.y}
                r={Math.max(CHAIR_R, line)}
                fill={tokens.colorInkTertiary}
              />
            );
          })}
          {(it.kind === 'round' || it.kind === 'cocktail') && (
            <Circle
              r={it.d / 2}
              fill={tokens.colorInset}
              stroke={edge(it.sec)}
              strokeWidth={line}
            />
          )}
          {(it.kind === 'rect' || it.kind === 'head') && (
            <Rect
              x={-it.w / 2}
              y={-it.l / 2}
              width={it.w}
              height={it.l}
              transform={`rotate(${it.rot})`}
              fill={tokens.colorInset}
              stroke={edge(it.sec)}
              strokeWidth={line}
            />
          )}
        </G>
      ))}
    </Svg>
  );
}

/** The room area while the list is open: the chosen layout's room, or what choosing one shows. */
export function LayoutPreview({ m, width, height }: { m: Seating; width: number; height: number }) {
  const chosen = m.layouts.saved.find((l) => l.id === m.layouts.chosen);
  if (chosen == null)
    return (
      <Text size={15} weight="medium" style={[styles.secondary, styles.hint]}>
        {LW.chooseToSee}
      </Text>
    );
  const s = Math.min(width / chosen.room.w, height / chosen.room.l);
  return (
    <View style={styles.preview}>
      <LayoutPicture layout={chosen} width={chosen.room.w * s} height={chosen.room.l * s} />
      <Text
        size={13}
        weight="semibold"
        style={styles.secondary}
        testID="seating.layouts.preview.name"
      >
        {chosen.name}
      </Text>
      <Text size={13} weight="medium" style={styles.secondary}>
        {sizeOf(m, chosen)}
      </Text>
      <Text
        size={13}
        weight="medium"
        style={styles.secondary}
        testID="seating.layouts.preview.counts"
      >
        {countsOf(chosen)}
      </Text>
    </View>
  );
}

function LayoutCard({
  m,
  go,
  layout,
  red,
  focus,
}: {
  m: Seating;
  go: Go;
  layout: SavedLayout;
  red: boolean;
  focus?: RefObject<ViewInstance | null> | undefined;
}) {
  const on = m.layouts.chosen === layout.id;
  return (
    <Pressable
      ref={focus}
      onPress={() => go({ type: 'chooseLayout', id: layout.id })}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      accessibilityLabel={labelOf(m, layout)}
      style={({ pressed }) => [
        styles.card,
        on && styles.cardOn,
        red && styles.cardRed,
        pressed && styles.pressed,
      ]}
      testID={`seating.layout.${layout.id}`}
    >
      <View {...hidden}>
        <RadioMark on={on} />
      </View>
      <View style={styles.thumb}>
        <LayoutPicture layout={layout} width={THUMB_W} height={THUMB_H} />
      </View>
      <View style={styles.words}>
        <Text size={15} weight="semibold" accessible={false}>
          {layout.name}
        </Text>
        <Text size={13} weight="medium" accessible={false} style={styles.secondary}>
          {sizeOf(m, layout)}
        </Text>
        <Text size={13} weight="medium" accessible={false} style={styles.secondary}>
          {countsOf(layout)}
        </Text>
      </View>
    </Pressable>
  );
}

function Head() {
  return (
    <View style={styles.titleBlock}>
      <Text size={20} weight="bold" accessibilityRole="header" style={styles.title}>
        {LW.startFrom}
      </Text>
      <Text size={14} weight="medium" style={[styles.secondary, styles.line]}>
        {LW.line}
      </Text>
    </View>
  );
}

const close = (go: Go) => () => go({ type: 'closeLayouts' });

/** Two to a row, the last alone on the left when the count is odd. */
function pairs<T>(all: T[]): [T, T | null][] {
  return all.flatMap((a, i): [T, T | null][] => (i % 2 === 0 ? [[a, all[i + 1] ?? null]] : []));
}

/** Start from a layout, in the panel beside the room on its side and under it upright (sc-158852). */
export function LayoutsPanel({ m, go, upright }: { m: Seating; go: Go; upright: boolean }) {
  const p = m.layouts;
  const red = p.error === 'choose';
  const first = useRef<ViewInstance>(null);
  useEffect(() => {
    if (red) moveScreenReaderFocus(first.current);
  }, [red]);
  if (p.listed === 'failed')
    return (
      <>
        <BackHead title={LW.startFrom} line={LW.line} onClose={close(go)} />
        <Notice words={LW.failed} tone="red" />
        <Pill
          label={W.tryAgain}
          kind={m.offline ? 'off' : 'primary'}
          height={tokens.sizeHit}
          onPress={() => go({ type: 'layoutsRetry' })}
          testID="seating.layouts.retry"
        />
      </>
    );
  if (p.saved.length === 0)
    return (
      <>
        <Head />
        <View style={styles.none}>
          <Text size={16} weight="semibold">
            {LW.none}
          </Text>
          <Text size={14} weight="medium" style={[styles.secondary, styles.line]}>
            {LW.noneLine}
          </Text>
        </View>
        <Pill
          label={W.close}
          kind="secondary"
          height={tokens.sizeHit}
          onPress={close(go)}
          testID="seating.layouts.close"
        />
      </>
    );
  const sorted = byName(p.saved);
  const card = (layout: SavedLayout) => (
    <LayoutCard
      key={layout.id}
      m={m}
      go={go}
      layout={layout}
      red={red}
      focus={layout === sorted[0] ? first : undefined}
    />
  );
  const use = (
    <Pill
      label={LW.use}
      kind={m.offline ? 'off' : 'primary'}
      height={tokens.sizeHit}
      onPress={() => go({ type: 'useLayout' })}
      testID="seating.layouts.use"
    />
  );
  const cancel = (
    <Pill
      label={W.cancel}
      kind="secondary"
      height={tokens.sizeHit}
      onPress={close(go)}
      testID="seating.layouts.cancel"
    />
  );
  return (
    <>
      <Head />
      {p.error === 'deleted' && <Notice words={LW.deleted} tone="amber" />}
      <Text size={14} weight="semibold" style={styles.secondary}>
        {LW.legend}
      </Text>
      <View accessibilityRole="radiogroup" style={styles.cards} testID="seating.layouts.cards">
        {upright
          ? pairs(sorted).map(([a, b]) => (
              <View key={a.id} style={styles.pair}>
                <View style={styles.half}>{card(a)}</View>
                <View style={styles.half}>{b != null && card(b)}</View>
              </View>
            ))
          : sorted.map(card)}
      </View>
      {red && <Notice words={LW.choose} tone="red" />}
      {p.error === 'notStarted' && <Notice words={LW.notStarted} tone="red" />}
      {upright ? (
        <View style={styles.pair} testID="seating.layouts.buttons">
          <View style={styles.half}>{cancel}</View>
          <View style={styles.half}>{use}</View>
        </View>
      ) : (
        <>
          {use}
          {cancel}
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  secondary: { color: tokens.colorInkSecondary },
  hint: { textAlign: 'center', maxWidth: 320 },
  line: { lineHeight: 14 * 1.4 },
  titleBlock: { gap: 2 },
  title: { letterSpacing: 20 * -0.015, lineHeight: 24 },
  preview: { alignItems: 'center', gap: tokens.spaceSm },
  cards: { gap: tokens.spaceSm },
  pair: { flexDirection: 'row', gap: tokens.spaceSm },
  half: { flex: 1, minWidth: 0 },
  card: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    padding: tokens.spaceMd,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorCard,
  },
  cardOn: { borderColor: tokens.colorAccent, backgroundColor: tokens.colorAccentTint },
  cardRed: { borderColor: tokens.colorBroken, borderWidth: 2 },
  thumb: {
    width: THUMB_W,
    height: THUMB_H,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorInset,
    borderRadius: tokens.radiusSmall,
    overflow: 'hidden',
  },
  words: { flex: 1, minWidth: 0, gap: 2 },
  none: { gap: tokens.spaceXs },
  pressed: { opacity: tokens.opacityPressed },
});
