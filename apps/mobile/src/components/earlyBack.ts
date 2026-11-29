import { useEffect, useRef, useState } from 'react';
import { BackHandler, DeviceEventEmitter } from 'react-native';

export function logBack(what: string, values: Record<string, unknown> = {}): void {
  console.log(`SC44486 ${what} ${JSON.stringify({ now: performance.now(), ...values })}`);
}

// Every Back React Native hands JS from the screen's path, whether or not a hold is listening.
DeviceEventEmitter.addListener('hardwareBackPress', (event?: { timeStamp: number }) =>
  logBack('screen-back', { at: event?.timeStamp }),
);

let shutPicker: ((at: number) => boolean) | null = null;

/** For a window under a picker: true when an open picker took this Back as its own. */
export function pickerTookBack(at: number): boolean {
  logBack('window-back', { at, held: shutPicker != null });
  return shutPicker?.(at) ?? false;
}

// Android can deliver one early Back twice, the second copy to the window beneath, seen 0.3 s after the first had shut the picker. Measured between Android's own stamps: a busy JS thread is handed a Back late (sc-44486).
export const NEXT_BACK_MS = 500;

/** `close` answers Back, on the screen beneath and in a window under it. If a Back came before `opened`, a Back pressed `NEXT_BACK_MS` or more after the first such one ends the hold and passes, released or not, and the released hold still takes and drops each sooner one; any other release ends the hold at once. */
export function holdBack(close: () => void): { opened: () => void; release: () => void } {
  let released = false;
  let open = false;
  let earlyAt: number | null = null;
  logBack('hold-start');
  const take = (at: number) => {
    const seen = { at, earlyAt, open, released };
    if (earlyAt == null ? released : at - earlyAt >= NEXT_BACK_MS) {
      logBack('hold-answer', { ...seen, took: false });
      end();
      return false;
    }
    if (!released) {
      if (!open) earlyAt ??= at;
      close();
    }
    logBack('hold-answer', { ...seen, took: true });
    return true;
  };
  shutPicker = take;
  const listener = BackHandler.addEventListener('hardwareBackPress', ({ timeStamp }) =>
    take(timeStamp),
  );

  const end = () => {
    logBack('hold-end');
    listener.remove();
    if (shutPicker === take) shutPicker = null;
  };

  return {
    opened: () => {
      logBack('hold-opened');
      open = true;
    },
    release: () => {
      if (released) return;
      logBack('hold-release', { earlyAt });
      released = true;
      if (earlyAt == null) end();
      else setTimeout(end, NEXT_BACK_MS);
    },
  };
}

/**
 * `opened` turns true once the picker has finished opening. Call what this returns in the tap that opens a picker. Until the picker's window or sheet is drawn, Android gives Back to what is beneath, which asked to leave (sc-44486), so the hold starts at the tap, not at a render or an effect.
 */
export function useEarlyBack(open: boolean, opened: boolean, close: () => void): () => void {
  const latest = useRef(close);
  const hold = useRef<ReturnType<typeof holdBack> | null>(null);
  // A Back can shut the picker before its opening renders, leaving `open` unchanged, so each tap is counted too.
  const [taps, setTaps] = useState(0);

  useEffect(() => {
    latest.current = close;
  });

  useEffect(() => {
    if (opened) hold.current?.opened();
  }, [opened]);

  useEffect(() => {
    if (open) return;
    hold.current?.release();
    hold.current = null;
  }, [open, taps]);

  useEffect(() => () => hold.current?.release(), []);

  return () => {
    hold.current?.release();
    hold.current = holdBack(() => latest.current());
    setTaps((was) => was + 1);
  };
}
