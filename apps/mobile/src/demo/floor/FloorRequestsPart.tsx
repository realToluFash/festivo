import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { PrimaryButton, SecondaryButton } from '../../components/Buttons.tsx';
import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { Glyph } from '../queue/QueueParts.tsx';
import { PATHS } from '../service/HowItsGoingParts.tsx';
import { WholeText } from '../undoDock/UndoDock.tsx';
import type { TabLanguage } from '../undoDock/undoDockRules.ts';
import {
  REQUESTS_ADD_SIZE,
  REQUESTS_COUNT_SIZE,
  REQUESTS_TITLE_SIZE,
  TABLE_2_REQUESTS,
  addRequestIn,
  noneOpenIn,
  nobodyOnItIn,
  openWordsIn,
  requestButtonsIn,
  requestKindIn,
  requestsTitleIn,
} from './floorRequests.ts';

const CHIP_PAD = 10;
const CHIP_GLYPH = 13;
const CHIP_GAP = 5;
const ADD_PAD = tokens.spaceXl;

/** A table's Requests: the heading, its count and Add request share a line while all three fit, and take lines of their own, the heading first, once they do not; no word breaks (sc-137720). */
export function FloorRequestsPart({
  count,
  scale,
  language,
  phone,
}: {
  count: number;
  scale: number;
  language: TabLanguage;
  phone: boolean;
}) {
  const [room, setRoom] = useState(0);
  const open = TABLE_2_REQUESTS.slice(0, count);
  const ink = count > 0 ? tokens.colorAttentionText : tokens.colorAccentText;

  return (
    <View style={styles.part} testID="floor.requests">
      <View style={styles.head} onLayout={(e) => setRoom(e.nativeEvent.layout.width)}>
        <View
          style={styles.shrink}
          accessible
          accessibilityRole="header"
          testID="floor.requests.title"
        >
          <WholeText
            words={requestsTitleIn(language)}
            size={REQUESTS_TITLE_SIZE}
            scale={scale}
            room={room}
            weight="bold"
          />
        </View>
        <View
          style={[
            styles.chip,
            { backgroundColor: count > 0 ? tokens.colorAttentionTint : tokens.colorAccentTint },
          ]}
          testID="floor.requests.count"
        >
          <Glyph paths={count > 0 ? PATHS.request : PATHS.check} ink={ink} side={CHIP_GLYPH} />
          <View style={styles.shrink}>
            <WholeText
              words={openWordsIn(count, language)}
              size={REQUESTS_COUNT_SIZE}
              scale={scale}
              room={Math.max(0, room - 2 * CHIP_PAD - CHIP_GLYPH - CHIP_GAP)}
              weight="semibold"
              style={{ color: ink }}
            />
          </View>
        </View>
        <View style={styles.grow} />
        <Pressable
          onPress={() => router.push('/demo/requests?state=add' as Href)}
          accessibilityRole="button"
          style={({ pressed }) => [styles.add, phone && styles.addTall, pressed && styles.pressed]}
          testID="floor.requests.add"
        >
          <WholeText
            words={addRequestIn(language)}
            size={REQUESTS_ADD_SIZE}
            scale={scale}
            room={Math.max(0, room - 2 * ADD_PAD - 2)}
            weight="semibold"
          />
        </Pressable>
      </View>
      {open.length === 0 && (
        <Text size={15} style={styles.secondary} testID="floor.requests.none">
          {noneOpenIn(language)}
        </Text>
      )}
      {open.map((r) => (
        <View key={r.id} style={styles.card} testID={`floor.request.${r.id}`}>
          <Text size={13} weight="semibold" style={styles.kicker}>
            {requestKindIn(r, language)}
          </Text>
          <Text size={18} weight="bold">
            {r.words[language]}
          </Text>
          <Text size={14} weight="medium" style={styles.secondary}>
            {nobodyOnItIn(r, language)}
          </Text>
          <View style={styles.buttons}>
            {requestButtonsIn(language).map((b, i) =>
              i === 0 ? (
                <PrimaryButton
                  key={b.key}
                  label={b.word}
                  onPress={() => undefined}
                  testID={`floor.request.${b.key}.${r.id}`}
                />
              ) : (
                <SecondaryButton
                  key={b.key}
                  label={b.word}
                  tall={phone}
                  onPress={() => undefined}
                  testID={`floor.request.${b.key}.${r.id}`}
                />
              ),
            )}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  part: {
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spaceSm },
  chip: {
    minHeight: 26,
    paddingHorizontal: CHIP_PAD,
    paddingVertical: 2,
    borderRadius: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: CHIP_GAP,
    flexShrink: 1,
  },
  shrink: { flexShrink: 1 },
  grow: { flexGrow: 1 },
  add: {
    flexShrink: 1,
    minHeight: tokens.sizeHit,
    justifyContent: 'center',
    paddingHorizontal: ADD_PAD,
    paddingVertical: tokens.spaceXs,
    borderRadius: tokens.sizeHit / 2,
    borderWidth: 1,
    borderColor: tokens.colorControlBorder,
    backgroundColor: tokens.colorCard,
  },
  addTall: { minHeight: tokens.sizeHitPhonePrimary, borderRadius: tokens.sizeHitPhonePrimary / 2 },
  pressed: { opacity: tokens.opacityPressed },
  secondary: { color: tokens.colorInkSecondary },
  kicker: { color: tokens.colorInkSecondary, letterSpacing: 0.4 },
  card: {
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorInset,
  },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceSm, alignItems: 'center' },
});
