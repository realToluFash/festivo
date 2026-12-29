// @vitest-environment jsdom
import { act, type ReactNode, type Ref, useImperativeHandle } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Behind } from './Behind.tsx';

interface DrawnProps {
  children?: ReactNode;
  ref?: Ref<unknown>;
  screenId?: string;
  onFocus?: (event: { target: unknown }) => void;
  accessibilityElementsHidden?: boolean;
}

const device = vi.hoisted(() => ({
  OS: 'android',
  field: null as unknown,
  heard: null as ((event: { target: unknown }) => void) | null,
}));

const { Drawn } = vi.hoisted(() => ({
  Drawn({ children, screenId, onFocus, accessibilityElementsHidden }: DrawnProps) {
    if (onFocus != null) device.heard = onFocus;

    return (
      <div data-screen={screenId} data-hidden={accessibilityElementsHidden}>
        {children}
      </div>
    );
  },
}));

vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return device.OS;
    },
  },
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
  TextInput: { State: { currentlyFocusedInput: () => device.field } },
  View: Drawn,
}));
vi.mock('react-native-screens', () => ({ ScreenStack: Drawn, ScreenStackItem: Drawn }));
vi.mock('./layerHooks.ts', () => ({
  hiddenBehind: (covered: boolean) => ({ accessibilityElementsHidden: covered }),
}));
vi.mock('../components/intoView.ts', () => ({ SETTLED_MS: 300 }));

let root: Root;
let host: HTMLElement;
let mounts = 0;

function Page({ ref }: { ref?: Ref<unknown> }) {
  useImperativeHandle(ref, () => null);

  return <p ref={() => void (mounts += 1)}>The list</p>;
}

const draw = (covered: boolean) =>
  act(() =>
    root.render(
      <Behind covered={covered}>
        <Page />
      </Behind>,
    ),
  );
const screens = () =>
  [...host.querySelectorAll('[data-screen]')].map((one) => one.getAttribute('data-screen'));
const control = () => ({ isConnected: true, setNativeProps: vi.fn() });

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(device, { OS: 'android', field: null, heard: null });
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

describe('what a layer stands over (sc-190522, WG-11)', () => {
  it('gives up Android’s keyboard focus while it is covered, and keeps what it holds', () => {
    draw(false);
    const page = host.querySelector('p');
    expect(screens()).toEqual(['behind']);

    draw(true);
    expect(screens()).toEqual(['behind', 'over']);
    expect(host.querySelector('[data-hidden="true"]')).not.toBeNull();

    draw(false);
    expect(screens()).toEqual(['behind']);
    expect(host.querySelector('p')).toBe(page);
  });

  it('puts the focus back on the control that opened the layer, once it is gone', () => {
    const opener = control();
    draw(false);
    device.heard?.({ target: opener });
    draw(true);
    vi.advanceTimersByTime(1000);
    expect(opener.setNativeProps).not.toHaveBeenCalled();

    draw(false);
    vi.advanceTimersByTime(299);
    expect(opener.setNativeProps).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);

    expect(opener.setNativeProps.mock.calls).toEqual([
      [{ hasTVPreferredFocus: true }],
      [{ hasTVPreferredFocus: false }],
    ]);
  });

  it.each([
    ['a field, which would bring up the keys', (one: unknown) => (device.field = one)],
    ['a control that has gone', (one: ReturnType<typeof control>) => (one.isConnected = false)],
  ] as const)('leaves %s', (_, made) => {
    const from = control();
    draw(false);
    made(from);
    device.heard?.({ target: from });
    draw(true);
    draw(false);
    vi.advanceTimersByTime(1000);

    expect(from.setNativeProps).not.toHaveBeenCalled();
  });

  it('takes no notice of a focus that moves as the layer opens', () => {
    const [opener, other] = [control(), control()];
    draw(false);
    device.heard?.({ target: opener });
    draw(true);
    device.heard?.({ target: other });
    draw(false);
    vi.advanceTimersByTime(1000);

    expect(other.setNativeProps).not.toHaveBeenCalled();
    expect(opener.setNativeProps).toHaveBeenCalled();
  });

  it('is a plain view on iOS', () => {
    device.OS = 'ios';
    draw(true);

    expect(screens()).toEqual([]);
    expect(host.querySelector('[data-hidden="true"]')?.textContent).toBe('The list');
  });
});
