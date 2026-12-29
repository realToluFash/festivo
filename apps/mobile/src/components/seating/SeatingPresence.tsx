import type { Colleague, ColleagueRing } from '@soirely/api-client';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { Glyph } from '../Glyph.tsx';
import { Initials } from '../Initials.tsx';
import { ReadOut } from '../ReadOut.tsx';
import { Pill } from '../SettingsParts.tsx';
import { Text } from '../Text.tsx';
import { presenceInk } from './SeatingMarks.tsx';
import { useStopsTouch } from './stopsTouch.ts';

const SHOWN_UP_TO = 5;
const SHOWN_PAST = 4;

export function Face({ person, side = 32 }: { person: Colleague; side?: number }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.face,
        {
          width: side,
          height: side,
          borderRadius: side / 2,
          backgroundColor: presenceInk(person.tone),
        },
      ]}
    >
      <Initials name={person.name} size={12} weight="bold" style={styles.onDark} />
    </View>
  );
}

/** Who else is on the plan, by the title (sc-4719, sc-60716): a 44 button per person in the order they arrived, then the line; four and +n from six. Nothing alone, and the reconnecting line once a connection has failed. */
export function SeatingPresence({
  people,
  lost,
  onMore,
}: {
  people: readonly Colleague[];
  lost: boolean;
  onMore: () => void;
}) {
  const { t } = useTranslation();

  if (lost)
    return (
      <View style={styles.presence} testID="seating.reconnecting">
        <Glyph name="refresh" size={15} ink={tokens.colorInkSecondary} weight={2.2} />
        <Text size={13.5} weight="medium" style={styles.secondary}>
          {t('seating.reconnecting')}
        </Text>
      </View>
    );
  const first = people[0];
  if (first == null) return null;
  const shown = people.length > SHOWN_UP_TO ? people.slice(0, SHOWN_PAST) : people;

  return (
    <View style={styles.presence} testID="seating.people">
      <View style={styles.faces}>
        {shown.map((person) => (
          <Pressable
            key={person.userId}
            onPress={onMore}
            style={styles.chip}
            accessibilityRole="button"
            accessibilityLabel={
              person.editor ? person.name : t('seating.personCanView', { name: person.name })
            }
            testID={`seating.person.${person.userId}`}
          >
            <Face person={person} />
          </Pressable>
        ))}
        {people.length > SHOWN_UP_TO && (
          <Pressable
            onPress={onMore}
            style={styles.moreChip}
            accessibilityRole="button"
            accessibilityLabel={t('seating.moreOnPlan', { count: people.length - SHOWN_PAST })}
            testID="seating.people.more"
          >
            <Text size={13} weight="bold" accessible={false}>
              {`+${people.length - SHOWN_PAST}`}
            </Text>
          </Pressable>
        )}
      </View>
      <Text size={13.5} weight="medium" numberOfLines={1} style={styles.secondary}>
        {people.length === 1
          ? t('seating.onPlan', { name: first.name })
          : t('seating.andOthers', { name: first.name, count: people.length - 1 })}
      </Text>
    </View>
  );
}

/** Everyone on the plan by name, opened from a chip or +n. */
export function SeatingPeopleList({
  people,
  onClose,
}: {
  people: readonly Colleague[];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const stopsTouch = useStopsTouch();

  return (
    <View
      style={styles.list}
      focusable={stopsTouch}
      importantForAccessibility="no"
      testID="seating.peopleList"
    >
      <Text size={16} weight="bold" accessible accessibilityRole="header">
        {t('seating.onThisPlan')}
      </Text>
      {people.map((person) => (
        <View key={person.userId} style={styles.personRow}>
          <Face person={person} side={28} />
          <Text size={15} weight="semibold" accessible style={styles.grow}>
            {person.name}
          </Text>
          {!person.editor && (
            <Text size={13} weight="medium" accessible style={styles.secondary}>
              {t('seating.canView')}
            </Text>
          )}
        </View>
      ))}
      <Pill
        label={t('seating.close')}
        kind="secondary"
        full={false}
        height={tokens.sizeHit}
        onPress={onClose}
        testID="seating.people.close"
      />
    </View>
  );
}

/** In the panel, when you have chosen what a colleague has: never a lock, only a note (sc-4719). */
export function ColleagueNote({ ring }: { ring: ColleagueRing }) {
  const { t } = useTranslation();
  const words = t('seating.choseToo', { name: ring.name });

  return (
    <ReadOut words={words} style={styles.note}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.noteMark}
      >
        <Glyph name="info" size={15} ink={tokens.colorInkSecondary} weight={2.2} />
      </View>
      <Text size={13.5} weight="medium" style={[styles.grow, styles.noteText]}>
        {words}
      </Text>
    </ReadOut>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  onDark: { color: tokens.colorInkOnDark },
  face: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: tokens.colorCard,
  },
  presence: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm, flexShrink: 1 },
  faces: { flexDirection: 'row' },
  chip: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreChip: {
    minWidth: tokens.sizeHit,
    minHeight: tokens.sizeHit,
    paddingHorizontal: tokens.spaceMd,
    borderRadius: 22,
    backgroundColor: tokens.colorInset,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: {
    position: 'absolute',
    left: tokens.spaceXl,
    top: 76,
    width: 280,
    padding: tokens.spaceXl,
    gap: tokens.spaceXs,
    borderRadius: 18,
    backgroundColor: tokens.colorCard,
    ...tokens.elevationNative.raised.ios,
    elevation: 8,
  },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  noteMark: { paddingTop: 2 },
  noteText: { lineHeight: 13.5 * 1.4, color: tokens.colorInk },
  personRow: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
  },
});
