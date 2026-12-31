import { useState, useSyncExternalStore } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

import { type Span } from '../writeToGuests/wholeRows.ts';
import { StayingBar } from '../writeToGuests/WriteLayer.tsx';
import { answering, fadesOver } from './datePickerRules.ts';

interface Scrolled {
  hear: (told: () => void) => () => void;
  at: () => number;
  moveTo: (y: number) => void;
  bar: Animated.Value;
}

function scrolledFrom0(): Scrolled {
  const heard = new Set<() => void>();
  const bar = new Animated.Value(0);
  let at = 0;

  return {
    hear: (told) => {
      heard.add(told);

      return () => heard.delete(told);
    },
    at: () => at,
    moveTo: (y) => {
      at = y;
      bar.setValue(y);
      heard.forEach((told) => told());
    },
    bar,
  };
}

/** How far down the card’s body is, for what follows it without the calendar being drawn again. */
export function useScrolled(): Scrolled {
  return useState(scrolledFrom0)[0];
}

interface Bands {
  bands: readonly Span[];
  room: number;
  scrolled: Scrolled;
  testID: string;
}

/** Over each part that is not whole, so that a tap on it reaches no day. A drag from it still scrolls. */
export function Covers({ bands, room, scrolled, testID }: Bands) {
  const whole = useSyncExternalStore(scrolled.hear, () => answering(bands, scrolled.at(), room));

  return bands.map(({ y, high }, at) => (
    <View
      key={at}
      style={[styles.cover, { top: y, height: high }]}
      pointerEvents={whole[at] === '1' ? 'none' : 'auto'}
      collapsable={false}
      testID={`${testID}.${at}`}
    />
  ));
}

/** The fades and the bar. The fades are always there: iOS leaves a gradient made during a turn blank. */
export function Edges({
  bands,
  room,
  scrolled,
  on,
  content,
  testID,
}: Bands & { on: boolean; content: number }) {
  const at = useSyncExternalStore(scrolled.hear, scrolled.at);
  const { above, below } = fadesOver(bands, at, room);
  const shown = (high: number) => ({ height: on ? high : 0, opacity: on && high > 0 ? 1 : 0 });

  return (
    <>
      <View
        style={[styles.fade, styles.above, shown(above)]}
        pointerEvents="none"
        testID={`${testID}.above`}
      />
      <View
        style={[styles.fade, styles.below, shown(below)]}
        pointerEvents="none"
        testID={`${testID}.below`}
      />
      {on && <StayingBar at={{ top: 0, room, content }} blank={1} down={scrolled.bar} />}
    </>
  );
}

const styles = StyleSheet.create({
  cover: { position: 'absolute', left: 0, right: 0 },
  fade: { position: 'absolute', left: 0, right: 0 },
  above: { top: 0, backgroundImage: 'linear-gradient(#FFFFFF, rgba(255,255,255,0.45))' },
  below: { bottom: 0, backgroundImage: 'linear-gradient(rgba(255,255,255,0.45), #FFFFFF)' },
});
