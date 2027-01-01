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
import { type StyleProp, StyleSheet, View, type ViewInstance, type ViewStyle } from 'react-native';

import { hiddenBehind } from '../layerHooks.ts';

const CLEAR_MS = 700;

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Spot {
  hold: () => void;
  /** The button has gone, and what was below it may have moved up. */
  giveWay: () => void;
  drop: () => void;
}

/** A page whose button goes once it is answered. Where that button was, and nowhere else, a press reaches nothing until the place has been clear of touch for 700 ms: what moves up there would take one meant for the button. */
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

  return (
    <View
      ref={page}
      collapsable={false}
      style={style}
      onLayout={() => {
        if (box != null) hold();
      }}
    >
      {children}
      {box != null && (
        <View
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
