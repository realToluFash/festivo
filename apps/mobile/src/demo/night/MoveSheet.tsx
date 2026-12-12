import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { PrimaryButton, SecondaryButton } from '../../components/Buttons.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { type Change, type MoveStep, type Place, MW, placeWords } from './runMove.ts';

/** sc-3894's Move in the night's sheet, dialog or docked panel: the lead line and the places with Leave it (under the amber line once a change took the chosen place away), then the changed times, or No times change., with Move and Cancel · Esc, or the refusal with Cancel · Esc only. */
export function MoveSheet({
  title,
  places,
  step,
  time,
  onPlace,
  onMove,
  onLeave,
}: {
  title: string;
  places: readonly Place[];
  step: MoveStep;
  time: (minutes: number) => string;
  onPlace: (place: Place) => void;
  onMove: () => void;
  onLeave: () => void;
}) {
  const top = useRef<ViewInstance>(null);

  useEffect(() => {
    const later = setTimeout(() => moveScreenReaderFocus(top.current), SETTLED_MS);
    return () => clearTimeout(later);
  }, [step]);

  if (step.kind === 'places')
    return (
      <View style={styles.steps}>
        {step.changed === true ? (
          <View ref={top} accessible accessibilityRole="alert" style={styles.flag}>
            <Text size={14} style={styles.attention}>
              {MW.placesChanged}
            </Text>
          </View>
        ) : (
          <View ref={top} accessible>
            <Text size={15} style={styles.secondary}>
              {MW.lead(title)}
            </Text>
          </View>
        )}
        <Text size={13} weight="semibold" style={styles.secondary} accessibilityRole="header">
          {MW.places}
        </Text>
        {places.length === 0 && (
          <Text size={15} style={styles.secondary} testID="night.move.noPlace">
            {MW.noPlaceLeft}
          </Text>
        )}
        <View>
          {places.map((place) => (
            <Pressable
              key={place.kind === 'after' ? place.id : place.kind}
              onPress={() => onPlace(place)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.place, pressed && styles.pressed]}
              testID={`night.move.place.${place.kind === 'after' ? place.id : place.kind}`}
            >
              <Text size={17} weight="semibold" style={styles.accent}>
                {placeWords(place)}
              </Text>
            </Pressable>
          ))}
        </View>
        <SecondaryButton label={MW.leaveIt} onPress={onLeave} testID="night.leaveIt" stacked />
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
            {MW.deleted(step.title)}
          </Text>
        </View>
        <SecondaryButton label={MW.leaveIt} onPress={onLeave} testID="night.leaveIt" stacked />
      </View>
    );

  if (step.kind === 'outside')
    return (
      <View style={styles.steps}>
        <Text size={15} weight="semibold" style={styles.accent}>
          {placeWords(step.place)}
        </Text>
        <View ref={top} accessible accessibilityRole="alert" style={styles.refused}>
          <Text size={15} weight="semibold" style={styles.broken}>
            {MW.outside(step.outside.length)}
          </Text>
          <Changes changes={step.outside} time={time} />
          <Text size={14} style={styles.secondary}>
            {MW.outsideWhy(null)}
          </Text>
        </View>
        <SecondaryButton label={MW.cancel} onPress={onLeave} testID="night.move.cancel" stacked />
      </View>
    );

  return (
    <View style={styles.steps}>
      <Text size={15} weight="semibold" style={styles.accent}>
        {placeWords(step.place)}
      </Text>
      {step.stale && (
        <View accessible accessibilityRole="alert" style={styles.flag}>
          <Text size={14} style={styles.attention}>
            {MW.stale}
          </Text>
        </View>
      )}
      {step.offline === true && (
        <View accessible accessibilityRole="alert" style={styles.failed}>
          <Text size={14} weight="semibold" style={styles.broken}>
            {MW.offline}
          </Text>
        </View>
      )}
      <View ref={top} accessible>
        <Text size={17} weight="semibold">
          {step.changes.length === 0 ? MW.noTimes : MW.moves(step.changes.length)}
        </Text>
      </View>
      {step.changes.length > 0 && <Changes changes={step.changes} time={time} />}
      {step.collisions.map((one) => (
        <View key={`${one.before}-${one.fixed}`} style={styles.flag}>
          <Text size={14} style={styles.attention}>
            {MW.collision(one.before, one.fixed, time(one.at))}
          </Text>
        </View>
      ))}
      <View style={styles.actions}>
        <PrimaryButton label={MW.confirm} onPress={onMove} testID="night.move.confirm" />
        <SecondaryButton label={MW.cancel} onPress={onLeave} testID="night.move.cancel" stacked />
      </View>
    </View>
  );
}

function Changes({
  changes,
  time,
}: {
  changes: readonly Change[];
  time: (minutes: number) => string;
}) {
  return (
    <View>
      {changes.map((change) => (
        <View
          key={change.id}
          accessible
          accessibilityLabel={MW.changeSaid(change.title, time(change.from), time(change.to))}
          style={styles.change}
          testID={`night.move.change.${change.id}`}
        >
          <Text size={15} style={styles.grow}>
            {change.title}
          </Text>
          <Text size={15} style={[styles.secondary, styles.num, styles.struck]}>
            {time(change.from)}
          </Text>
          <Text size={15} style={styles.secondary}>
            {'→'}
          </Text>
          <Text size={15} weight="bold" style={styles.num}>
            {time(change.to)}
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
