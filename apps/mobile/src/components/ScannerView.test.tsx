// @vitest-environment jsdom
import { ApiError, type CheckIn } from '@soirely/api-client';
import { act, type ReactNode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { api } from '../api.ts';
import type { LayoutKind } from '../layout/classify.ts';
import { tokens } from '../theme/tokens.ts';
import { ScannerView } from './ScannerView.tsx';

interface Drawn {
  children?: ReactNode;
  testID?: string;
  style?: unknown;
  onPress?: () => void;
  grows?: boolean;
  label?: string;
  words?: string;
  onLayout?: unknown;
  scrollEnabled?: boolean;
  onContentSizeChange?: (width: number, height: number) => void;
}
type Scan = (read: { data: string }) => Promise<void>;

const device = vi.hoisted(() => ({
  os: 'ios',
  reader: false,
  large: true,
  permission: 'granted',
  answer: undefined as string | undefined,
  ask: vi.fn(),
  resume: undefined as ((state: string) => void) | undefined,
  scan: undefined as Scan | undefined,
  refused: 0,
  kept: new Map<string, string>(),
  openSettings: vi.fn(),
  laid: new Map<string, (event: unknown) => void>(),
  sized: new Map<string, (width: number, height: number) => void>(),
  layoutOf: new WeakMap<Element, unknown>(),
  signal: undefined as (() => void) | undefined,
}));
const session = vi.hoisted(() => ({ account: { id: 'ama', name: 'Ama' } }));

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => device.kept.get(key) ?? null,
    setItem: async (key: string, value: string) => void device.kept.set(key, value),
    removeItem: async (key: string) => void device.kept.delete(key),
    multiSet: async (pairs: [string, string][]) =>
      pairs.forEach(([key, value]) => device.kept.set(key, value)),
    multiRemove: async (keys: string[]) => keys.forEach((key) => device.kept.delete(key)),
  },
}));
vi.mock('../api.ts', () => ({
  api: { checkIn: vi.fn(), arrive: vi.fn(), event: vi.fn(), checkInSubscription: vi.fn() },
}));
vi.mock('../followTopic.ts', () => ({
  followReadingAgain: (_topic: string, _subscribe: unknown, read: () => void) => {
    device.signal = read;
    return () => {};
  },
}));
vi.mock('../signedIn.ts', () => ({ useSignedIn: () => session }));
vi.mock('../i18n/index.ts', () => ({ currentLocale: () => 'en' }));
vi.mock('../kit/serverNow.ts', () => ({ useServerNow: () => new Date('2026-12-23T18:00:00Z') }));
vi.mock('../layout/useLayout.ts', () => ({ useAccessibilitySizes: () => device.large }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('react-native', () => {
  const flat = (style: unknown): object =>
    Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : ((style || {}) as object);
  const Box = ({
    children,
    testID,
    style,
    onLayout,
    scrollEnabled,
    onContentSizeChange,
  }: Drawn) => {
    if (testID != null && onContentSizeChange != null)
      device.sized.set(testID, onContentSizeChange);
    if (testID != null && onLayout != null)
      device.laid.set(testID, onLayout as (event: unknown) => void);
    return (
      <div
        ref={(drawn) => {
          if (drawn != null) device.layoutOf.set(drawn, onLayout);
        }}
        data-testid={testID}
        data-scrolls={scrollEnabled}
        data-look={JSON.stringify(flat(style))}
      >
        {children}
      </div>
    );
  };
  return {
    AppState: {
      addEventListener: (_: string, heard: (state: string) => void) => {
        device.resume = heard;
        return { remove: () => undefined };
      },
    },
    Linking: { openSettings: device.openSettings },
    Platform: {
      get OS() {
        return device.os;
      },
    },
    Pressable: ({ children, testID, onPress }: Drawn) => (
      <button data-testid={testID} onClick={onPress}>
        {children}
      </button>
    ),
    ScrollView: Box,
    StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
    View: Box,
    useWindowDimensions: () => ({ width: 402, height: 874, fontScale: device.large ? 3.12 : 1 }),
  };
});
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 62, bottom: 34, left: 0, right: 0 }),
}));
vi.mock('react-native-svg', () => ({ default: () => null, Circle: () => null, Path: () => null }));
vi.mock('expo-router', () => ({ Stack: { Screen: () => null } }));
vi.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digestStringAsync: async (_: string, data: string) => data,
}));
vi.mock('expo-camera', () => ({
  CameraView: ({ onBarcodeScanned }: { onBarcodeScanned?: Scan }) => {
    device.scan = onBarcodeScanned;
    return <div data-testid="camera" />;
  },
  useCameraPermissions: () => {
    const now = () => ({ status: device.permission, granted: device.permission === 'granted' });
    const [permission, setPermission] = useState(now);
    const read = async () => setPermission(now());
    const ask = async () => {
      await device.ask();
      device.permission = device.answer ?? device.permission;
      await read();
    };
    return [permission, ask, read];
  },
}));
vi.mock('./CheckInView.tsx', () => ({
  ArrivedButton: ({ under, onPress }: { under: boolean; onPress: () => void }) => (
    <button data-testid="arrive" data-under={under} onClick={onPress} />
  ),
}));
vi.mock('./DoorUnavailable.tsx', () => ({
  UnsyncedWarning: () => null,
  refusalSaid: () => '',
  useDoorWayOn: () => ({ focused: true, unsynced: 0, label: '', go: () => undefined }),
}));
vi.mock('./RefusedArrivals.tsx', () => ({
  RefusedArrivals: () => <div data-testid="refused" />,
  useRefusedArrivals: () => ({ count: device.refused }),
}));
vi.mock('./Events.tsx', () => ({ usePhaseOf: () => null }));
vi.mock('./Glass.tsx', () => ({
  Glass: ({ children, grows = false }: Drawn) => <div data-grows={grows}>{children}</div>,
}));
vi.mock('./Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('./GuestsCard.tsx', () => ({ GuestsCard: () => <div data-testid="card" /> }));
vi.mock('./ReadOut.tsx', () => ({ useReadOut: vi.fn() }));
vi.mock('./ReplyMark.tsx', () => ({ DoorGlyph: () => null, MarkSlot: () => null }));
vi.mock('./screenReaderFocus.ts', () => ({ useScreenReaderOn: () => device.reader }));
vi.mock('./SettingsParts.tsx', () => ({
  Pill: ({ testID, grows = false, onPress }: Drawn) => (
    <button data-testid={testID} data-grows={grows} onClick={onPress} />
  ),
}));
vi.mock('./Summary.tsx', () => ({
  RowList: ({ items }: { items: { key: string; row: ReactNode }[] }) =>
    items.map(({ key, row }) => <div key={key}>{row}</div>),
  TextAction: ({ testID, onPress }: Drawn) => <button data-testid={testID} onClick={onPress} />,
}));
vi.mock('./Text.tsx', () => ({
  Text: ({ children, testID }: Drawn) => <span data-testid={testID}>{children}</span>,
}));
vi.mock('./Welcome.tsx', () => ({ useCoverStatusBar: vi.fn() }));
vi.mock('./useShownTitle.ts', () => ({ useShownTitle: vi.fn() }));

const CODE = 'q'.repeat(43);
const GUEST = {
  id: 'ines',
  fullName: 'Inês Duarte',
  reply: 'coming' as const,
  repliedAt: null,
  code: CODE,
  walkIn: false,
  arrival: null,
  seat: null,
  companions: [],
};
const LIST: CheckIn = {
  state: 'open',
  opensAt: '2026-12-23T18:00:00+01:00',
  timeZone: 'Africa/Lagos',
  count: { attended: 0, expected: 1 },
  seated: false,
  guests: [GUEST],
};
const ARRIVED: CheckIn = {
  ...LIST,
  count: { attended: 1, expected: 1 },
  guests: [{ ...GUEST, arrival: { at: '2026-12-23T18:31:00+01:00', by: 'Ama' } }],
};

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
const onBack = vi.fn();
const onSearch = vi.fn();

const at = (testID: string) => host.querySelector<HTMLElement>(`[data-testid="${testID}"]`);
const settle = () => act(() => vi.advanceTimersByTimeAsync(50));
const tap = async (testID: string) => {
  await act(async () => at(testID)!.click());
  await settle();
};
const comesBefore = (first: string, then: string) =>
  Boolean(at(first)!.compareDocumentPosition(at(then)!) & Node.DOCUMENT_POSITION_FOLLOWING);

async function open(kind: LayoutKind) {
  act(() =>
    root.render(<ScannerView eventId="party" kind={kind} onBack={onBack} onSearch={onSearch} />),
  );
  await settle();
}

async function scan(data: string) {
  await act(async () => device.scan?.({ data }));
  await settle();
}

const look = (drawn: Element) =>
  JSON.parse((drawn as HTMLElement).dataset.look!) as Record<string, number>;

async function goOffline() {
  vi.mocked(api.checkIn).mockRejectedValue(new TypeError('Network request failed'));
  device.signal?.();
  await settle();
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  vi.resetAllMocks();
  device.os = 'ios';
  device.reader = false;
  device.large = true;
  device.refused = 0;
  device.permission = 'granted';
  device.answer = undefined;
  device.kept.clear();
  device.laid.clear();
  device.sized.clear();
  vi.mocked(api.checkIn).mockResolvedValue(LIST);
  vi.mocked(api.arrive).mockResolvedValue(ARRIVED);
  vi.mocked(api.event).mockRejectedValue(new Error('unused'));
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Scan a code at the accessibility text sizes (sc-213380)', () => {
  it.each(['phone', 'tabletLandscape'] as const)(
    'stacks the header on %s, its back still working',
    async (kind) => {
      await open(kind);
      const top = at('scan.stackedTop')!;

      expect(top.textContent).toContain('checkIn.scan.title');
      expect(at('scan.count')!.querySelector('[data-grows]')!.getAttribute('data-grows')).toBe(
        'true',
      );
      expect(top.querySelector('[data-grows]')!.getAttribute('data-grows')).toBe('true');
      await tap('scan.back');
      expect(onBack).toHaveBeenCalledOnce();
    },
  );

  it('scrolls a phone’s offline strip and hint above the viewfinder', async () => {
    await open('phone');
    await goOffline();
    const under = at('scan.stackedUnder')!;

    expect(under.contains(at('scan.offline'))).toBe(true);
    expect(under.textContent).toContain('checkIn.scan.pointAtCode');
    expect(host.textContent!.split('checkIn.scan.pointAtCode')).toHaveLength(2);
  });

  it('drops a phone’s hint, and moves the refused arrivals warning to the result, on a scan', async () => {
    device.refused = 1;
    await open('phone');
    const warnings = () => host.querySelectorAll('[data-testid="refused"]');
    expect(warnings()).toHaveLength(1);
    expect(at('scan.stackedUnder')!.contains(at('refused'))).toBe(true);
    expect(at('scan.stackedUnder')!.textContent).toContain('checkIn.scan.pointAtCode');

    await scan(CODE);
    expect(warnings()).toHaveLength(1);
    expect(at('scan.panel')!.contains(at('refused'))).toBe(true);
    expect(host.textContent).not.toContain('checkIn.scan.pointAtCode');
  });

  it.each(['phone', 'tabletLandscape'] as const)(
    'takes the back away on %s once access has ended',
    async (kind) => {
      await open(kind);
      expect(at('scan.back')).not.toBeNull();
      vi.mocked(api.checkIn).mockRejectedValue(
        new ApiError({ type: 'about:blank', title: 'Refused', status: 403 }),
      );
      device.signal?.();
      await settle();

      expect(at('scan.accessEnded.back')).not.toBeNull();
      expect(at('scan.stackedTop')).not.toBeNull();
      expect(at('scan.back')).toBeNull();
    },
  );

  it('keeps a phone’s viewfinder whole and above the home indicator', async () => {
    await open('phone');
    const room = at('scan.stackedUnder')!.nextElementSibling!;
    const finder = () => look(room.firstElementChild!);
    const layOut = (height: number) =>
      act(async () =>
        (device.layoutOf.get(room) as (event: unknown) => void)({
          nativeEvent: { layout: { height } },
        }),
      );

    expect(look(room)).toMatchObject({ minHeight: 200 + tokens.spaceMd + 34, paddingBottom: 34 });
    await layOut(221 + tokens.spaceMd + 34);
    expect(finder()).toMatchObject({ width: 221, height: 221 });
    await layOut(0);
    expect(finder()).toMatchObject({ width: 200, height: 200 });
  });

  it('starts a phone’s result under the title', async () => {
    await open('phone');
    await act(async () =>
      device.laid.get('scan.stackedTop')!({ nativeEvent: { layout: { y: 62, height: 130 } } }),
    );
    await scan(CODE);
    const room = at('scan.panel')!.parentElement!.parentElement!;

    expect(look(room).top).toBe(62 + 130 + tokens.spaceMd);
  });

  it('puts the strip and the result before the event’s card on an iPad on its side', async () => {
    await open('tabletLandscape');
    await goOffline();
    await scan(CODE);

    expect(comesBefore('scan.offline', 'scan.result.guest')).toBe(true);
    expect(comesBefore('scan.result.guest', 'card')).toBe(true);
  });

  it.each(['phone', 'tabletPortrait', 'tabletLandscape'] as const)(
    'puts Arrived and Undo arrival under the words on %s',
    async (kind) => {
      await open(kind);
      await scan(CODE);
      expect(at('arrive')!.dataset.under).toBe('true');
      expect(at('arrive')!.parentElement!.textContent).toContain('Inês Duarte');

      await tap('arrive');
      expect(api.arrive).toHaveBeenCalledExactlyOnceWith('party', 'ines');
      expect(at('scan.undo.ines')!.parentElement!.parentElement!.textContent).toContain(
        'Inês Duarte',
      );
    },
  );

  it('grows every action, each still doing its own job', async () => {
    await open('tabletPortrait');
    await scan(CODE);
    expect(at('scan.next')!.dataset.grows).toBe('true');
    await tap('scan.next');
    expect(at('scan.panel')).toBeNull();
    expect(device.scan).toBeDefined();

    await scan('another code');
    expect(at('scan.next')!.dataset.grows).toBe('true');
    expect(at('scan.searchByName')!.dataset.grows).toBe('true');
    await tap('scan.searchByName');
    expect(onSearch).toHaveBeenCalledOnce();

    device.permission = 'denied';
    await act(async () => device.resume!('active'));
    await settle();
    expect(at('scan.searchByName')!.dataset.grows).toBe('true');
    expect(at('scan.openSettings')!.dataset.grows).toBe('true');
    await tap('scan.openSettings');
    expect(device.openSettings).toHaveBeenCalledOnce();
  });
});

describe('Scan a code below them', () => {
  beforeEach(() => {
    device.large = false;
  });

  it.each(['phone', 'tabletPortrait', 'tabletLandscape'] as const)(
    'keeps the one-line header, and Arrived beside the words, on %s',
    async (kind) => {
      await open(kind);
      expect(at('scan.stackedTop')).toBeNull();
      expect(at('scan.back')).not.toBeNull();
      expect(host.querySelector('[data-grows="true"]')).toBeNull();
      await scan(CODE);
      expect(at('arrive')!.dataset.under).toBe('false');
      expect(at('arrive')!.parentElement!.firstElementChild!.contains(at('arrive'))).toBe(false);
      expect(host.querySelector('[data-grows="true"]')).toBeNull();
      if (kind === 'tabletLandscape') expect(comesBefore('card', 'scan.result.guest')).toBe(true);
    },
  );
});

describe('the panel beside the camera on an Android tablet on its side (sc-222529)', () => {
  const measure = (room: number, inside: number) =>
    act(async () => {
      device.laid.get('scan.sidePanel')!({ nativeEvent: { layout: { height: room } } });
      device.sized.get('scan.sidePanel')!(420, inside);
    });
  const scrolls = () => at('scan.sidePanel')!.dataset.scrolls;

  beforeEach(() => {
    device.os = 'android';
    device.large = false;
  });

  it('is no stop for Tab while its contents fit, and scrolls once they do not', async () => {
    await open('tabletLandscape');
    await measure(800, 500);
    expect(scrolls()).toBe('false');

    await measure(800, 1200);
    expect(scrolls()).toBe('true');
  });

  it('scrolls with TalkBack on even while its contents fit, so touch finds the result', async () => {
    device.reader = true;
    await open('tabletLandscape');
    await measure(800, 500);

    expect(scrolls()).toBe('true');
  });
});

describe('camera access that changes (sc-225423)', () => {
  const comeBack = async (permission: string) => {
    device.permission = permission;
    await act(async () => device.resume!('background'));
    await act(async () => device.resume!('active'));
    await settle();
  };

  beforeEach(() => {
    device.os = 'android';
    device.large = false;
  });

  it.each(['phone', 'tabletPortrait', 'tabletLandscape'] as const)(
    'asks once for an expired or a first grant on %s, then opens the camera',
    async (kind) => {
      device.permission = kind === 'phone' ? 'undetermined' : 'denied';
      device.answer = 'granted';
      await open(kind);

      expect(device.ask).toHaveBeenCalledOnce();
      expect(at('camera')).not.toBeNull();
      expect(at('scan.openSettings')).toBeNull();
    },
  );

  it('holds the refusal back while the prompt is open, and never asks again behind it', async () => {
    let refuse = () => {};
    device.ask.mockReturnValue(new Promise<void>((resolve) => (refuse = resolve)));
    device.permission = 'denied';
    await open('phone');
    expect(device.ask).toHaveBeenCalledOnce();
    expect(at('scan.openSettings')).toBeNull();

    await act(async () => refuse());
    await settle();
    expect(at('scan.openSettings')).not.toBeNull();

    await comeBack('denied');
    expect(at('scan.openSettings')).not.toBeNull();
    expect(at('scan.searchByName')).not.toBeNull();
    expect(device.ask).toHaveBeenCalledOnce();
  });

  it('opens the camera on the way back from Settings, and reads a code', async () => {
    device.permission = 'denied';
    await open('phone');
    expect(at('camera')).toBeNull();

    await comeBack('granted');
    expect(at('camera')).not.toBeNull();
    expect(at('scan.openSettings')).toBeNull();
    await scan(CODE);
    expect(at('scan.result.guest')).not.toBeNull();
    expect(api.arrive).not.toHaveBeenCalled();
    expect(device.ask).toHaveBeenCalledOnce();
  });

  it('shows the refusal without asking when access goes during the visit', async () => {
    await open('phone');
    await comeBack('denied');

    expect(at('scan.openSettings')).not.toBeNull();
    expect(device.ask).not.toHaveBeenCalled();
  });

  it('keeps the camera closed to staff who cannot check guests in', async () => {
    vi.mocked(api.checkIn).mockRejectedValue(
      new ApiError({ type: 'about:blank', title: 'Refused', status: 403 }),
    );
    await open('phone');

    expect(at('scan.accessEnded.back')).not.toBeNull();
    expect(at('camera')).toBeNull();
  });
});
