import type { GestureResponderEvent, LayoutChangeEvent } from 'react-native';

const at = (event: GestureResponderEvent) =>
  `${Math.round(event.nativeEvent.pageX)},${Math.round(event.nativeEvent.pageY)}`;

/** Diagnosis only (sc-200977), never merged: says how each touch on a button ended. */
export function pressTrace(name: string) {
  const say = (what: string) => console.log(`PRESSTRACE ${Date.now()} ${name} ${what}`);

  return {
    onTouchStart: (event: GestureResponderEvent) => say(`start ${at(event)}`),
    onTouchMove: (event: GestureResponderEvent) => say(`move ${at(event)}`),
    onTouchEnd: (event: GestureResponderEvent) => say(`end ${at(event)}`),
    onTouchCancel: (event: GestureResponderEvent) => say(`cancel ${at(event)}`),
    onPressIn: () => say('pressIn'),
    onPressOut: () => say('pressOut'),
    layout: ({ nativeEvent: { layout } }: LayoutChangeEvent) =>
      say(`layout ${Math.round(layout.width)}x${Math.round(layout.height)}`),
    press: (go: (() => void) | undefined) => () => {
      say('PRESS');
      go?.();
    },
  };
}
