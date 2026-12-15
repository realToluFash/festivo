import {
  ApiError,
  type MeasurementSystem,
  type OrganisationEvent,
  type Seating,
  type SeatingLayout,
} from '@soirely/api-client';
import { CHAIR_RADIUS_CM, isRoundShape, rowExtent } from '@soirely/domain';
import type { TFunction } from 'i18next';
import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';
import Svg, { Circle, Ellipse, Rect } from 'react-native-svg';

import { api } from '../../api.ts';
import { dateLocale } from '../../i18n/index.ts';
import { sideWords } from '../../kit/seatingWords.ts';
import { tokens } from '../../theme/tokens.ts';
import { Glyph } from '../Glyph.tsx';
import { RadioMark } from '../RadioMark.tsx';
import { ReadOut } from '../ReadOut.tsx';
import { moveScreenReaderFocus } from '../screenReaderFocus.ts';
import { Pill } from '../SettingsParts.tsx';
import { Text } from '../Text.tsx';
import { SECTION_INK } from './SeatingMarks.tsx';

const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

const THUMB_W = 96;
const THUMB_H = 72;
const BUTTON = 48;
const MARGIN_CM = 60;

type Listed =
  { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; layouts: readonly SeatingLayout[] };

type Refusal = 'choose' | 'deleted' | 'notStarted';

export interface LayoutsPick {
  listed: Listed;
  chosen: SeatingLayout | null;
  refusal: Refusal | null;
  busy: boolean;
  /** Opens the list afresh: read again, nothing chosen. */
  begin: () => void;
  choose: (id: string) => void;
  retry: () => void;
  use: () => void;
}

/** Start from a layout on a tablet (sc-158852): the organisation's layouts through sc-4718's endpoints, and what each refusal leaves. */
export function useLayoutsPick({
  event,
  offline,
  onStarted,
  onConflict,
}: {
  event: OrganisationEvent;
  offline: boolean;
  onStarted: (seating: Seating, name: string) => void;
  onConflict: () => void;
}): LayoutsPick {
  const [listed, setListed] = useState<Listed>({ kind: 'loading' });
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  const organisationId = event.organisationId;

  const read = useCallback(
    ({ keepOnFailure = false }: { keepOnFailure?: boolean } = {}) => {
      api.seatingLayouts(organisationId).then(
        ({ layouts }) => alive.current && setListed({ kind: 'ready', layouts }),
        () => alive.current && !keepOnFailure && setListed({ kind: 'failed' }),
      );
    },
    [organisationId],
  );

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const layouts = listed.kind === 'ready' ? listed.layouts : [];
  const chosen = layouts.find((one) => one.id === chosenId) ?? null;

  return {
    listed,
    chosen,
    refusal,
    busy,
    begin: () => {
      setListed({ kind: 'loading' });
      setChosenId(null);
      setRefusal(null);
      read();
    },
    choose: (id) => {
      setChosenId(id);
      setRefusal(null);
    },
    retry: () => {
      setListed({ kind: 'loading' });
      read();
    },
    use: () => {
      if (offline || busy) return;
      if (chosen == null) {
        setRefusal('choose');
        return;
      }
      setBusy(true);
      setRefusal(null);
      api
        .startSeatingPlanFromLayout(event.id, chosen.id)
        .then(
          (seating) => onStarted(seating, chosen.name),
          (error: unknown) => {
            if (!alive.current) return;
            if (error instanceof ApiError && error.is('seating_plan_exists')) {
              onConflict();
              return;
            }
            if (error instanceof ApiError && error.status === 404) {
              setListed({ kind: 'ready', layouts: layouts.filter((one) => one !== chosen) });
              setChosenId(null);
              setRefusal('deleted');
              read({ keepOnFailure: true });
              return;
            }
            setRefusal('notStarted');
          },
        )
        .finally(() => alive.current && setBusy(false));
    },
  };
}

function sizeOf(t: TFunction, layout: SeatingLayout, system: MeasurementSystem) {
  const locale = dateLocale();

  return {
    width: sideWords(t, locale, layout.room.widthCm, system),
    roomLength: sideWords(t, locale, layout.room.lengthCm, system),
  };
}

function countsOf(t: TFunction, layout: SeatingLayout) {
  return {
    tables: t('seating.layouts.tables', { count: layout.tables }),
    seats: t('seating.layouts.seats', { count: layout.seats }),
  };
}

export function byName(layouts: readonly SeatingLayout[], locale: string): SeatingLayout[] {
  const collator = new Intl.Collator(locale, { sensitivity: 'base', numeric: true });

  return [...layouts].sort((a, b) => collator.compare(a.name, b.name));
}

/** Two to a row, the last alone on the left when the count is odd. */
function pairs<T>(all: readonly T[]): [T, T | null][] {
  return all.flatMap((a, i): [T, T | null][] => (i % 2 === 0 ? [[a, all[i + 1] ?? null]] : []));
}

/** A layout's room to scale: its features, tables, rows and single seats, each table edged in its section's colour. */
export function LayoutPicture({
  layout,
  width,
  height,
}: {
  layout: SeatingLayout;
  width: number;
  height: number;
}) {
  const { room } = layout;
  const line = Math.max(room.widthCm, room.lengthCm) / 160;
  const edge = (section: number | null) => {
    const colour = section == null ? null : room.sections[section]?.colour;
    return colour == null ? tokens.seatEdge : SECTION_INK[colour];
  };
  const turn = (x: number, y: number, rotation: number) => `rotate(${rotation} ${x} ${y})`;

  return (
    <Svg
      width={width}
      height={height}
      viewBox={`${-MARGIN_CM} ${-MARGIN_CM} ${room.widthCm + 2 * MARGIN_CM} ${room.lengthCm + 2 * MARGIN_CM}`}
      {...hidden}
    >
      <Rect
        x={0}
        y={0}
        width={room.widthCm}
        height={room.lengthCm}
        fill={tokens.colorCard}
        stroke={tokens.colorInkTertiary}
        strokeWidth={line}
      />
      {room.features.map((one, i) =>
        one.shape === 'oval' ? (
          <Ellipse
            key={`f${i}`}
            cx={one.xCm}
            cy={one.yCm}
            rx={one.widthCm / 2}
            ry={one.lengthCm / 2}
            transform={turn(one.xCm, one.yCm, one.rotation)}
            fill={tokens.colorInset}
            stroke={tokens.colorInkTertiary}
            strokeWidth={line}
          />
        ) : (
          <Rect
            key={`f${i}`}
            x={one.xCm - one.widthCm / 2}
            y={one.yCm - one.lengthCm / 2}
            width={one.widthCm}
            height={one.lengthCm}
            transform={turn(one.xCm, one.yCm, one.rotation)}
            fill={tokens.colorInset}
            stroke={tokens.colorInkTertiary}
            strokeWidth={line}
          />
        ),
      )}
      {room.tables.map((one, i) =>
        isRoundShape(one.shape) ? (
          <Circle
            key={`t${i}`}
            cx={one.xCm}
            cy={one.yCm}
            r={one.widthCm / 2}
            fill={tokens.colorInset}
            stroke={edge(one.section)}
            strokeWidth={line * 2}
          />
        ) : (
          <Rect
            key={`t${i}`}
            x={one.xCm - one.widthCm / 2}
            y={one.yCm - one.lengthCm / 2}
            width={one.widthCm}
            height={one.lengthCm}
            transform={turn(one.xCm, one.yCm, one.rotation)}
            fill={tokens.colorInset}
            stroke={edge(one.section)}
            strokeWidth={line * 2}
          />
        ),
      )}
      {room.rows.map((one, i) => {
        const [ex, ey] = rowExtent(one);

        return (
          <Rect
            key={`r${i}`}
            x={one.xCm - ex}
            y={one.yCm - ey}
            width={ex * 2}
            height={ey * 2}
            transform={turn(one.xCm, one.yCm, one.rotation)}
            fill={tokens.colorInkTertiary}
          />
        );
      })}
      {room.singleSeats.map((one, i) => (
        <Circle
          key={`s${i}`}
          cx={one.xCm}
          cy={one.yCm}
          r={CHAIR_RADIUS_CM}
          fill={tokens.colorInkTertiary}
        />
      ))}
    </Svg>
  );
}

/** The room area while the list is open: the chosen layout's room to scale, or what choosing one shows. */
export function LayoutPreview({
  pick,
  system,
  width,
  height,
}: {
  pick: LayoutsPick;
  system: MeasurementSystem;
  width: number;
  height: number;
}) {
  const { t } = useTranslation();
  const chosen = pick.chosen;

  if (chosen == null)
    return (
      <Text size={15} weight="medium" style={[styles.secondary, styles.hint]}>
        {t('seating.layouts.chooseToSee')}
      </Text>
    );
  const scale = Math.min(width / chosen.room.widthCm, height / chosen.room.lengthCm);
  const size = sizeOf(t, chosen, system);

  return (
    <View style={styles.preview} testID="seating.layouts.preview">
      <LayoutPicture
        layout={chosen}
        width={Math.max(0, chosen.room.widthCm * scale)}
        height={Math.max(0, chosen.room.lengthCm * scale)}
      />
      <Text
        size={13}
        weight="semibold"
        style={styles.secondary}
        testID="seating.layouts.preview.name"
      >
        {chosen.name}
      </Text>
      <Text size={13} weight="medium" style={styles.secondary}>
        {t('seating.layouts.size', size)}
      </Text>
      <Text size={13} weight="medium" style={styles.secondary}>
        {t('seating.layouts.counts', countsOf(t, chosen))}
      </Text>
    </View>
  );
}

function LayoutCard({
  layout,
  system,
  on,
  red,
  onPress,
  focus,
}: {
  layout: SeatingLayout;
  system: MeasurementSystem;
  on: boolean;
  red: boolean;
  onPress: () => void;
  focus?: RefObject<ViewInstance | null> | undefined;
}) {
  const { t } = useTranslation();
  const size = sizeOf(t, layout, system);
  const counts = countsOf(t, layout);

  return (
    <Pressable
      ref={focus}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      accessibilityLabel={t('seating.layouts.label', { name: layout.name, ...size, ...counts })}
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
          {t('seating.layouts.size', size)}
        </Text>
        <Text size={13} weight="medium" accessible={false} style={styles.secondary}>
          {t('seating.layouts.counts', counts)}
        </Text>
      </View>
    </Pressable>
  );
}

function Said({ words, tone }: { words: string; tone: 'amber' | 'red' }) {
  const ink = tone === 'amber' ? tokens.colorAttention : tokens.colorBroken;

  return (
    <ReadOut words={words} style={styles.said}>
      <View {...hidden} style={styles.saidMark}>
        <Glyph name="alert" size={15} ink={ink} weight={2.2} />
      </View>
      <Text
        size={13.5}
        weight="medium"
        style={[styles.grow, styles.saidText, tone === 'red' && { color: ink }]}
      >
        {words}
      </Text>
    </ReadOut>
  );
}

function Head({ onClose }: { onClose?: () => void }) {
  const { t } = useTranslation();

  return (
    <View style={styles.titleBlock}>
      <View style={styles.head}>
        <Text
          size={20}
          weight="bold"
          accessibilityRole="header"
          style={[styles.grow, styles.title]}
        >
          {t('seating.layouts.startFrom')}
        </Text>
        {onClose != null && (
          <Pressable
            onPress={onClose}
            style={({ pressed }) => [styles.close, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={t('seating.close')}
            testID="seating.layouts.x"
          >
            <Glyph name="x" size={18} ink={tokens.colorInk} weight={2.4} />
          </Pressable>
        )}
      </View>
      <Text size={14} weight="medium" style={[styles.secondary, styles.line]}>
        {t('seating.layouts.line')}
      </Text>
    </View>
  );
}

/** Start from a layout, in the panel beside the room on its side and under it upright (sc-158852). */
export function LayoutsPanel({
  pick,
  system,
  upright,
  offline,
  onClose,
}: {
  pick: LayoutsPick;
  system: MeasurementSystem;
  upright: boolean;
  offline: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const red = pick.refusal === 'choose';
  const first = useRef<ViewInstance>(null);
  useEffect(() => {
    if (red) moveScreenReaderFocus(first.current);
  }, [red]);
  const { listed } = pick;

  if (listed.kind === 'loading') return <Head onClose={onClose} />;
  if (listed.kind === 'failed')
    return (
      <View style={styles.gap} testID="seating.layouts">
        <Head onClose={onClose} />
        <Said words={t('seating.layouts.failed')} tone="red" />
        <Pill
          label={t('seating.tryAgain')}
          full={false}
          kind={offline ? 'off' : 'primary'}
          height={BUTTON}
          onPress={pick.retry}
          testID="seating.layouts.retry"
        />
      </View>
    );
  if (listed.layouts.length === 0)
    return (
      <View style={styles.gap} testID="seating.layouts">
        <Head />
        <View style={styles.none}>
          <Text size={16} weight="semibold">
            {t('seating.layouts.none')}
          </Text>
          <Text size={14} weight="medium" style={[styles.secondary, styles.line]}>
            {t('seating.layouts.noneLine')}
          </Text>
        </View>
        <Pill
          label={t('seating.close')}
          kind="secondary"
          height={BUTTON}
          onPress={onClose}
          testID="seating.layouts.close"
        />
      </View>
    );
  const sorted = byName(listed.layouts, dateLocale());
  const card = (layout: SeatingLayout) => (
    <LayoutCard
      key={layout.id}
      layout={layout}
      system={system}
      on={pick.chosen?.id === layout.id}
      red={red}
      onPress={() => pick.choose(layout.id)}
      focus={layout === sorted[0] ? first : undefined}
    />
  );
  const use = (
    <Pill
      label={t('seating.layouts.use')}
      kind={offline ? 'off' : 'primary'}
      busy={pick.busy}
      height={BUTTON}
      onPress={pick.use}
      testID="seating.layouts.use"
    />
  );
  const cancel = (
    <Pill
      label={t('seating.cancel')}
      kind="secondary"
      height={BUTTON}
      onPress={onClose}
      testID="seating.layouts.cancel"
    />
  );

  return (
    <View style={styles.gap} testID="seating.layouts">
      <Head />
      {pick.refusal === 'deleted' && <Said words={t('seating.layouts.deleted')} tone="amber" />}
      <Text size={14} weight="semibold" style={styles.secondary}>
        {t('seating.layouts.legend')}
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
      {red && <Said words={t('seating.layouts.choose')} tone="red" />}
      {pick.refusal === 'notStarted' && <Said words={t('seating.layouts.notStarted')} tone="red" />}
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
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  gap: { gap: tokens.spaceMd },
  secondary: { color: tokens.colorInkSecondary },
  hint: { textAlign: 'center', maxWidth: 320 },
  line: { lineHeight: 14 * 1.4 },
  titleBlock: { gap: 2 },
  title: { letterSpacing: 20 * -0.015, lineHeight: 24 },
  head: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
  },
  close: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    borderRadius: tokens.sizeHit / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorInset,
  },
  preview: { alignItems: 'center', gap: tokens.spaceSm },
  cards: { gap: tokens.spaceSm },
  pair: { flexDirection: 'row', gap: tokens.spaceSm },
  half: { flex: 1, minWidth: 0 },
  card: {
    minHeight: BUTTON,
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
  said: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  saidMark: { paddingTop: 2 },
  saidText: { lineHeight: 13.5 * 1.4, color: tokens.colorInk },
  pressed: { opacity: tokens.opacityPressed },
});
