import { StyleSheet, View } from 'react-native';

import { Glass } from '../../components/Glass.tsx';
import { Hint } from '../../components/ScannerTop.tsx';
import { Text } from '../../components/Text.tsx';
import { FINDER_GAP, HINT } from '../../kit/scanLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { Turning } from '../addingGuests/AddingGuestsSent.tsx';
import { DoorQr } from '../doorCode/DoorQr.tsx';
import type { Finder } from './scanCodeRoom.ts';

const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
  pointerEvents: 'none',
} as const;

const CORNERS = [
  { left: 0, top: 0, rotate: '0deg' },
  { right: 0, top: 0, rotate: '90deg' },
  { right: 0, bottom: 0, rotate: '180deg' },
  { left: 0, bottom: 0, rotate: '270deg' },
] as const;

/** The held phone's measures, as shares of the brackets' side. */
const HELD = { width: 0.677, height: 0.952, radius: 0.105, face: 0.565, faceRadius: 0.056 };
const TURNING = 36;

/** What the camera sees: a still room, and in the brackets the phone whose code is read there. */
export function Camera({
  finder,
  code,
  dimmed,
}: {
  finder: Finder;
  code: string;
  dimmed: boolean;
}) {
  const { side } = finder;
  const place = { left: finder.left, top: finder.top, width: side, height: side };

  return (
    <View style={[StyleSheet.absoluteFill, styles.room]} testID="scan.camera" {...hidden}>
      <View style={[styles.area, place]}>
        <View
          style={[
            styles.held,
            {
              width: side * HELD.width,
              height: side * HELD.height,
              borderRadius: side * HELD.radius,
            },
          ]}
        >
          <View style={[styles.face, { borderRadius: side * HELD.faceRadius }]}>
            <DoorQr code={code} side={Math.round(side * HELD.face)} said={false} />
          </View>
        </View>
      </View>
      {dimmed && <View style={[StyleSheet.absoluteFill, styles.dim]} />}
      <View style={[styles.area, place]} testID="scan.finder">
        {CORNERS.map(({ rotate, ...at }) => (
          <View key={rotate} style={[styles.corner, at, { transform: [{ rotate }] }]} />
        ))}
      </View>
    </View>
  );
}

/** The camera on its way: a turning mark in the middle of where the brackets will be. */
export function Opening({
  finder,
  words,
  grows,
}: {
  finder: Finder;
  words: string;
  grows: boolean;
}) {
  return (
    <View
      style={[
        styles.opening,
        // Larger words stand in the middle of all the room under the head, or their last line runs off the window.
        grows
          ? [styles.openingGrown, { top: finder.top }]
          : { top: finder.top + (finder.side - TURNING) / 2 },
      ]}
      testID="scan.opening"
    >
      <Turning size={TURNING} style={styles.turning} />
      {grows ? (
        <Glass height={HINT} grows style={styles.said}>
          <Text size={15} weight="semibold" accessible={false} style={styles.saidWords}>
            {words}
          </Text>
        </Glass>
      ) : (
        <Hint words={words} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  room: {
    backgroundColor: tokens.colorDarkInset,
    backgroundImage:
      'radial-gradient(ellipse 120% 80% at 50% 40%, #4A4D57 0%, #2A2C33 48%, #121318 100%)',
  },
  area: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  held: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1A1C21',
    boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
    transform: [{ rotate: '-5deg' }],
  },
  face: { overflow: 'hidden' },
  dim: { backgroundColor: 'rgba(13,13,18,0.38)' },
  corner: {
    position: 'absolute',
    width: 42,
    height: 42,
    borderLeftWidth: 4,
    borderTopWidth: 4,
    borderTopLeftRadius: 18,
    borderColor: tokens.colorInkOnDark,
  },
  opening: { position: 'absolute', left: 0, right: 0, alignItems: 'center', gap: FINDER_GAP },
  openingGrown: { left: 20, right: 20, bottom: 16, justifyContent: 'center' },
  said: { paddingHorizontal: tokens.spaceLg },
  saidWords: { flexShrink: 1, textAlign: 'center', color: tokens.colorInkOnDark },
  turning: {
    marginTop: 0,
    borderWidth: 3.5,
    borderColor: 'rgba(255,255,255,0.28)',
    borderTopColor: tokens.colorInkOnDark,
  },
});
