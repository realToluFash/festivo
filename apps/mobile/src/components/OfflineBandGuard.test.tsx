// @vitest-environment jsdom
import { act, type ReactNode, type Ref, useImperativeHandle } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { OfflineBandBounds, useOfflineBandGuard } from './OfflineBandGuard.tsx';

type Measure = (callback: (x: number, y: number, width: number, height: number) => void) => void;

interface NativeView {
  ref?: Ref<{ measureInWindow: Measure }>;
  children?: ReactNode;
  onLayout?: () => void;
  pointerEvents?: string;
  testID?: string;
  style?: { width?: number } | { left: number; top: number; width: number; height: number }[];
  onResponderGrant?: () => void;
  onResponderRelease?: () => void;
}

const native = vi.hoisted(() => ({
  bandHeight: 57,
  hasGuard: false,
  onLayout: undefined as NativeView['onLayout'],
  guard: undefined as NativeView | undefined,
  nativeGuard: undefined as
    { durationMillis: number; countTaps: boolean; onTouchHeld?: () => void } | undefined,
}));

vi.mock('../../modules/offline-band-guard/index.ts', () => ({
  get OfflineBandGuardView() {
    return native.hasGuard
      ? function NativeGuard(props: NonNullable<typeof native.nativeGuard>) {
          native.nativeGuard = props;
          return <div data-testid="offline.guard" />;
        }
      : null;
  },
}));

vi.mock('react-native', () => ({
  useWindowDimensions: () => ({ width: 402, height: 800 }),
  StyleSheet: { create: (styles: unknown) => styles },
  View: function View(props: NativeView) {
    useImperativeHandle(props.ref, () => ({
      measureInWindow(callback) {
        if (!Array.isArray(props.style) && props.style?.width === 0) callback(16, 24, 0, 0);
        else callback(16, 83, 402, native.bandHeight);
      },
    }));
    if (props.onLayout != null) native.onLayout = props.onLayout;
    if (props.testID === 'offline.guard') native.guard = props;
    return <div data-testid={props.testID}>{props.children}</div>;
  },
}));

function Frame({ showing, enabled }: { showing: boolean; enabled: boolean }) {
  const guard = useOfflineBandGuard(showing, { enabled });
  return (
    <>
      {showing && (
        <OfflineBandBounds onBounds={guard.onBounds}>
          <button>Try again</button>
        </OfflineBandBounds>
      )}
      <button>Notifications</button>
      {guard.layer}
    </>
  );
}

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  native.bandHeight = 57;
  native.hasGuard = false;
  native.onLayout = undefined;
  native.guard = undefined;
  native.nativeGuard = undefined;
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function render(showing: boolean, enabled = true) {
  act(() => root.render(<Frame showing={showing} enabled={enabled} />));
  if (showing && enabled) act(() => native.onLayout?.());
}

const guard = () => host.querySelector('[data-testid="offline.guard"]');

it('guards the latest wrapped bounds on the first clear commit and stops taking touches at 500 ms', () => {
  render(true);
  expect(guard()).toBeNull();

  native.bandHeight = 191;
  act(() => native.onLayout?.());

  render(false);
  expect(host.textContent).toBe('Notifications');
  expect(guard()).not.toBeNull();
  expect(native.guard?.style).toContainEqual({ left: 0, top: 59, width: 402, height: 191 });

  act(() => vi.advanceTimersByTime(499));
  expect(native.guard?.pointerEvents).toBe('auto');
  act(() => native.guard?.onResponderGrant?.());

  act(() => vi.advanceTimersByTime(1));
  expect(guard()).not.toBeNull();
  expect(native.guard?.pointerEvents).toBe('none');
  act(() => native.guard?.onResponderRelease?.());
  expect(guard()).toBeNull();
});

it('takes the guard down for a new band or on leaving the page', () => {
  render(true);
  render(false);
  expect(guard()).not.toBeNull();

  render(true);
  expect(guard()).toBeNull();
  act(() => vi.advanceTimersByTime(250));
  render(false);
  act(() => vi.advanceTimersByTime(250));
  expect(guard()).not.toBeNull();

  render(false, false);
  expect(guard()).toBeNull();
  render(false);
  expect(guard()).toBeNull();
});

it('leaves the page tappable if no band was drawn', () => {
  native.bandHeight = 0;
  render(true);
  render(false);
  expect(guard()).toBeNull();
});

it('hands the 500 ms window to native hit testing on the clear commit without a JS timer', () => {
  native.hasGuard = true;
  render(true);
  expect(guard()).toBeNull();

  render(false);
  expect(guard()).not.toBeNull();
  expect(native.nativeGuard?.durationMillis).toBe(500);
  expect(native.nativeGuard?.countTaps).toBe(false);
  expect(native.guard).toBeUndefined();
  expect(vi.getTimerCount()).toBe(0);

  render(true);
  expect(guard()).toBeNull();
});
