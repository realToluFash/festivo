import { useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, DeviceEventEmitter } from 'react-native';

let shutPicker: ((at: number, source: string) => boolean) | null = null;

let holds = 0;

DeviceEventEmitter.addListener('hardwareBackPress', (event?: { timeStamp?: number }) =>
  traceBack('rn-hardwareBackPress', { at: event?.timeStamp }),
);
AppState.addEventListener('change', (state) => traceBack('app-state', { state }));

/** Debug trace for sc-104924's early Back; read with `adb logcat -s ReactNativeJS`. Not for main. */
export function traceBack(what: string, fields: Record<string, unknown> = {}): void {
  const parts = Object.entries(fields).map(([key, value]) => `${key}=${String(value)}`);
  console.log(`[sc104924] ${what} now=${performance.now().toFixed(1)} ${parts.join(' ')}`);
}

/** For a window under a picker: true when an open picker took this Back as its own. */
export function pickerTookBack(at: number, source = 'modal'): boolean {
  if (!shutPicker) traceBack('no-hold', { source, at });
  return shutPicker?.(at, source) ?? false;
}

/** A Back given to a picker's window after its picker has closed, while the window slides away, goes on to what one Back on the screen beneath does (sc-104924). */
export function backBeneath(at: number): void {
  DeviceEventEmitter.emit('hardwareBackPress', { timeStamp: at });
}

// Android can deliver one early Back twice, the second copy to the window beneath, seen 0.3 s after the first had shut the picker. Measured between Android's own stamps: a busy JS thread is handed a Back late (sc-44486).
export const NEXT_BACK_MS = 500;

/** `close` answers Back, on the screen beneath and in a window under it. If a Back was pressed before `opened`, a Back pressed `NEXT_BACK_MS` or more after the first such one ends the hold and passes, released or not, and the released hold still takes and drops each sooner one; any other release ends the hold at once. A Back pressed `NEXT_BACK_MS` or more after the one that closed the opened picker passes too, though the release has not come yet: a busy JS thread can hand it over first (qa2 #126354). */
export function holdBack(close: () => void): { opened: () => void; release: () => void } {
  let released = false;
  let openedAt: number | null = null;
  let earlyAt: number | null = null;
  let closedAt: number | null = null;
  const hold = ++holds;
  traceBack('hold-start', { hold });
  const take = (at: number, source: string) => {
    const passes =
      earlyAt == null
        ? released || (closedAt != null && at - closedAt >= NEXT_BACK_MS)
        : at - earlyAt >= NEXT_BACK_MS;
    traceBack('take', {
      hold,
      source,
      at,
      newest: shutPicker === take,
      passes,
      released,
      openedAt,
      earlyAt,
      closedAt,
    });
    if (passes) {
      end();
      return false;
    }
    if (!released) {
      // Judged by when it was pressed: a busy JS thread can hear of the opening before a Back pressed ahead of it.
      if (openedAt == null || at < openedAt) earlyAt ??= at;
      else closedAt ??= at;
      close();
    }
    return true;
  };
  shutPicker = take;
  const listener = BackHandler.addEventListener('hardwareBackPress', ({ timeStamp }) =>
    take(timeStamp, 'hardwareBackPress'),
  );

  const end = () => {
    traceBack('hold-end', { hold, newest: shutPicker === take });
    listener.remove();
    if (shutPicker === take) shutPicker = null;
  };

  return {
    opened: () => {
      // The clock Android stamps a Back with.
      openedAt = performance.now();
      traceBack('hold-opened', { hold, openedAt });
    },
    release: () => {
      traceBack('hold-release', { hold, already: released, earlyAt });
      if (released) return;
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
