import {
  type MoveChange,
  type MovePlace,
  type MoveStep,
  collisionWords,
  formatWallClock,
} from '@soirely/domain';
import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';
import { useTranslation } from 'react-i18next';

import { changeSaid, nightMoveShown, placeKey, placeWords } from '../kit/nightMove.ts';
import { tokens } from '../theme/tokens.ts';
import { PrimaryButton, SecondaryButton } from './Buttons.tsx';
import { SETTLED_MS } from './Screen.tsx';
import { moveScreenReaderFocus } from './screenReaderFocus.ts';
import { Text } from './Text.tsx';

export interface NightChosenMove {
  places: readonly MovePlace[];
  step: MoveStep | null;
  busy: boolean;
  onOpen: () => void;
  onPlace: (place: MovePlace) => void;
  onMove: () => void;
  onLeave: () => void;
}

export function NightMoveSheet({
  title,
  step,
  locale,
  move,
}: {
  title: string;
  step: MoveStep;
  locale: string;
  move: NightChosenMove;
}) {
  const { t } = useTranslation();
  const top = useRef<ViewInstance>(null);
  const shown = nightMoveShown(step);

  useEffect(() => {
    const later = setTimeout(() => moveScreenReaderFocus(top.current), SETTLED_MS);
    return () => clearTimeout(later);
  }, [shown]);

  if (step.kind === 'places')
    return (
      <View style={styles.steps}>
        {step.changed ? (
          <View
            ref={top}
            accessible
            accessibilityRole="alert"
            style={styles.flag}
            testID="night.move.changed"
          >
            <Text size={14} style={styles.attention}>
              {t('night.movePlacesChanged')}
            </Text>
          </View>
        ) : (
          <View ref={top} accessible>
            <Text size={15} style={styles.secondary}>
              {t('night.moveLead', { title })}
            </Text>
          </View>
        )}
        <Text size={13} weight="semibold" style={styles.secondary} accessibilityRole="header">
          {t('night.movePlaces')}
        </Text>
        {step.places.length === 0 && (
          <Text size={15} style={styles.secondary} testID="night.move.noPlace">
            {t('night.moveNoPlaceLeft')}
          </Text>
        )}
        <View>
          {step.places.map((place) => (
            <Pressable
              key={placeKey(place)}
              onPress={() => move.onPlace(place)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.place, pressed && styles.pressed]}
              testID={`night.move.place.${placeKey(place)}`}
            >
              <Text size={17} weight="semibold" style={styles.accent}>
                {placeWords(place, t)}
              </Text>
            </Pressable>
          ))}
        </View>
        <SecondaryButton
          label={t('night.leaveIt')}
          onPress={move.onLeave}
          testID="night.leaveIt"
          stacked
        />
      </View>
    );

  if (step.kind === 'deleted')
    return (
      <View style={styles.steps}>
        <View
          ref={top}
          accessible
          accessibilityRole="alert"
          style={styles.flag}
          testID="night.move.deleted"
        >
          <Text size={14} style={styles.attention}>
            {t('night.moveDeleted', { title: step.title })}
          </Text>
        </View>
        <SecondaryButton
          label={t('night.leaveIt')}
          onPress={move.onLeave}
          testID="night.leaveIt"
          stacked
        />
      </View>
    );

  if (step.kind === 'outside')
    return (
      <View style={styles.steps}>
        <Text size={15} weight="semibold" style={styles.accent}>
          {placeWords(step.place, t)}
        </Text>
        <View
          ref={top}
          accessible
          accessibilityRole="alert"
          style={styles.refused}
          testID="night.move.outside"
        >
          <Text size={15} weight="semibold" style={styles.broken}>
            {t('night.moveOutside', { count: step.outside.length })}
          </Text>
          <Changes changes={step.outside} locale={locale} />
          <Text size={14} style={styles.secondary}>
            {t('night.moveOutsideWhy')}
          </Text>
        </View>
        <SecondaryButton
          label={t('night.moveCancel')}
          onPress={move.onLeave}
          testID="night.move.cancel"
          stacked
        />
      </View>
    );

  return (
    <View style={styles.steps}>
      <Text size={15} weight="semibold" style={styles.accent}>
        {placeWords(step.place, t)}
      </Text>
      {step.stale && (
        <View accessible accessibilityRole="alert" style={styles.flag} testID="night.move.stale">
          <Text size={14} style={styles.attention}>
            {t('night.moveStale')}
          </Text>
        </View>
      )}
      {step.offline && (
        <View
          accessible
          accessibilityRole="alert"
          style={styles.failed}
          testID="night.move.offline"
        >
          <Text size={14} weight="semibold" style={styles.broken}>
            {t('night.moveOffline')}
          </Text>
        </View>
      )}
      <View ref={top} accessible>
        <Text size={17} weight="semibold">
          {step.changes.length === 0
            ? t('night.moveNoTimes')
            : t('night.moves', { count: step.changes.length })}
        </Text>
      </View>
      {step.changes.length > 0 && <Changes changes={step.changes} locale={locale} />}
      {step.collisions.map(({ before, fixed }) => {
        const [key, values] = collisionWords(before, fixed, locale);

        return (
          <View
            key={`${before.id}|${fixed.id}`}
            style={styles.flag}
            testID={`night.move.collision.${fixed.id}`}
          >
            <Text size={14} style={styles.attention}>
              {values == null ? t(key) : t(key, values)}
            </Text>
          </View>
        );
      })}
      <View style={styles.actions}>
        <PrimaryButton
          label={t('night.move')}
          onPress={move.onMove}
          busy={move.busy}
          testID="night.move.confirm"
        />
        <SecondaryButton
          label={t('night.moveCancel')}
          onPress={move.onLeave}
          testID="night.move.cancel"
          stacked
        />
      </View>
    </View>
  );
}

function Changes({ changes, locale }: { changes: readonly MoveChange[]; locale: string }) {
  const { t } = useTranslation();

  return (
    <View>
      {changes.map((change) => (
        <View
          key={change.id}
          accessible
          accessibilityLabel={changeSaid(change, locale, t)}
          style={styles.change}
          testID={`night.move.change.${change.id}`}
        >
          <Text size={15} style={styles.grow}>
            {change.title}
          </Text>
          <Text size={15} style={[styles.secondary, styles.num, styles.struck]}>
            {formatWallClock(change.from, locale)}
          </Text>
          <Text size={15} style={styles.secondary}>
            {'→'}
          </Text>
          <Text size={15} weight="bold" style={styles.num}>
            {formatWallClock(change.to, locale)}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  steps: { gap: tokens.spaceMd },
  secondary: { color: tokens.colorInkSecondary },
  accent: { color: tokens.colorAccentText },
  attention: { color: tokens.colorAttentionText },
  broken: { color: tokens.colorBrokenText },
  num: { fontVariant: ['tabular-nums'] },
  struck: { textDecorationLine: 'line-through' },
  grow: { flex: 1, minWidth: 0 },
  place: {
    justifyContent: 'center',
    minHeight: tokens.sizeHit,
    paddingVertical: tokens.spaceXs,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  pressed: { backgroundColor: tokens.colorRowHover },
  change: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    gap: tokens.spaceSm,
    paddingVertical: tokens.spaceXs,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  flag: {
    padding: tokens.spaceSm,
    borderWidth: 1,
    borderColor: tokens.colorAttentionBorder,
    borderRadius: tokens.radiusSmall,
    backgroundColor: tokens.colorAttentionTint,
  },
  refused: {
    gap: tokens.spaceXs,
    padding: tokens.spaceMd,
    borderWidth: 1,
    borderColor: tokens.colorBroken,
    borderRadius: tokens.radiusSmall,
    backgroundColor: tokens.colorBrokenTint,
  },
  failed: {
    padding: tokens.spaceSm,
    borderWidth: 1,
    borderColor: tokens.colorBroken,
    borderRadius: tokens.radiusSmall,
    backgroundColor: tokens.colorBrokenTint,
  },
  actions: { gap: tokens.spaceSm },
});
