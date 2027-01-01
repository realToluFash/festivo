import {
  type PropsWithChildren,
  type Ref,
  type RefObject,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  type GestureResponderEvent,
  type StyleProp,
  StyleSheet,
  View,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';

import { outFrom } from '../../components/viewsOut.ts';
import { hiddenBehind } from '../layerHooks.ts';
import { isPressedRow } from '../pressedRow.tsx';

const CLEAR_MS = 700;

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

function inWindow(view: ViewInstance | null | undefined): Box | null {
  let box: Box | null = null;
  view?.measureInWindow((left, top, width, height) => {
    box = { left, top, width, height };
  });

  return box;
}

function meet(one: Box | null, other: Box | null): boolean {
  return (
    one != null &&
    other != null &&
    one.left < other.left + other.width &&
    other.left < one.left + one.width &&
    one.top < other.top + other.height &&
    other.top < one.top + one.height
  );
}

export interface Spot {
  hold: () => void;
  /** The button has gone, and what was below it may have moved up. */
  giveWay: () => void;
  drop: () => void;
}

/** A page whose button goes once it is answered. A press meant for that button never reaches what takes its place, which answers a new press once nothing has touched it, or where the button was, for 700 ms. The rest of the page answers as ever, and so does a screen reader's press. */
export function HeldSpot({
  ref,
  buttonRef,
  style,
  children,
}: PropsWithChildren<{
  ref: Ref<Spot>;
  buttonRef: RefObject<ViewInstance | null>;
  style?: StyleProp<ViewStyle>;
}>) {
  const page = useRef<ViewInstance>(null);
  const cover = useRef<ViewInstance>(null);
  const [box, setBox] = useState<Box | null>(null);
  const replaced = useRef(false);
  const down = useRef(0);
  const clear = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(clear.current), []);

  const drop = useCallback(() => {
    clearTimeout(clear.current);
    replaced.current = false;
    down.current = 0;
    setBox(null);
  }, []);
  const wait = useCallback(() => {
    clearTimeout(clear.current);
    if (replaced.current && down.current === 0) clear.current = setTimeout(drop, CLEAR_MS);
  }, [drop]);
  const touched = (fingers: number) => {
    clearTimeout(clear.current);
    down.current += fingers;
  };
  const lifted = (fingers: number) => {
    down.current = Math.max(0, down.current - fingers);
    wait();
  };
  const hold = useCallback(() => {
    if (page.current == null) return;
    buttonRef.current?.measureLayout(page.current, (left, top, width, height) =>
      setBox({ left, top, width, height }),
    );
  }, [buttonRef]);
  const giveWay = useCallback(() => {
    replaced.current = true;
    wait();
  }, [wait]);

  useImperativeHandle(ref, () => ({ hold, giveWay, drop }), [hold, giveWay, drop]);

  const takesPress = ({ target, currentTarget }: GestureResponderEvent) => {
    if (!replaced.current) return false;
    const row = [...outFrom(target, currentTarget)].find((view) => isPressedRow(view));

    return meet(inWindow(row), inWindow(cover.current));
  };

  return (
    <View
      ref={page}
      collapsable={false}
      style={style}
      onLayout={() => {
        if (box != null) hold();
      }}
      onStartShouldSetResponderCapture={takesPress}
      onResponderGrant={() => touched(1)}
      onResponderRelease={() => lifted(1)}
      onResponderTerminate={() => lifted(1)}
    >
      {children}
      {box != null && (
        <View
          ref={cover}
          collapsable={false}
          style={[styles.held, box]}
          onTouchStart={({ nativeEvent }) => touched(nativeEvent.changedTouches.length)}
          onTouchEnd={({ nativeEvent }) => lifted(nativeEvent.changedTouches.length)}
          onTouchCancel={({ nativeEvent }) => lifted(nativeEvent.changedTouches.length)}
          {...hiddenBehind(true)}
          testID="demo.overviewStages.heldSpot"
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({ held: { position: 'absolute' } });
