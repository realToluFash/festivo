// @vitest-environment jsdom
import { ApiError, type CheckIn } from '@soirely/api-client';
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { api } from '../api.ts';
import { keepWaiting, keptWaiting } from '../kit/doorStore.ts';
import { showUnsynced } from '../kit/doorUnsynced.ts';
import { CheckInView } from './CheckInView.tsx';
import { CheckInUnavailable, useDoorWayOn } from './DoorUnavailable.tsx';
import { ScannerView } from './ScannerView.tsx';

type Scan = (read: { data: string }) => Promise<void>;
interface Drawn {
  children?: ReactNode;
  testID?: string;
  label?: string;
  onPress?: () => void;
}

const device = vi.hoisted(() => ({
  kept: new Map<string, string>(),
  scan: undefined as Scan | undefined,
  signal: undefined as (() => void) | undefined,
}));
const session = vi.hoisted(() => ({
  account: { id: 'ama', name: 'Ama' },
  organisation: null,
  outsideEvents: [],
}));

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
vi.mock('../signedIn.ts', () => ({
  useSignedIn: () => session,
  rereadAccount: async () => undefined,
}));
vi.mock('../i18n/index.ts', () => ({ currentLocale: () => 'en' }));
vi.mock('../kit/serverNow.ts', () => ({ useServerNow: () => new Date('2026-12-23T18:00:00Z') }));
vi.mock('../layout/textSize.ts', () => ({ wordsIn: () => [] }));
vi.mock('react-i18next', () => {
  const t = (key: string, values?: { count?: number }) =>
    values?.count == null ? key : `${key} ${values.count}`;
  return { useTranslation: () => ({ t }) };
});
vi.mock('react-native', () => ({
  Linking: {},
  Pressable: ({ testID, onPress }: Drawn) => <button data-testid={testID} onClick={onPress} />,
  ScrollView: ({ children }: Drawn) => children,
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children }: Drawn) => children,
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock('react-native-svg', () => ({ default: () => null, Circle: () => null, Path: () => null }));
vi.mock('expo-router', () => ({
  router: { dismissTo: vi.fn() },
  Stack: { Screen: () => null },
  useIsFocused: () => true,
}));
vi.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digestStringAsync: async () => 'digest',
}));
vi.mock('expo-camera', () => ({
  CameraView: ({ onBarcodeScanned }: { onBarcodeScanned?: Scan }) => {
    device.scan = onBarcodeScanned;
    return null;
  },
  useCameraPermissions: () => [{ status: 'granted', granted: true }, vi.fn()],
}));
vi.mock('../steps/StepScreen.tsx', () => ({ StepScreen: ({ children }: Drawn) => children }));
vi.mock('./Events.tsx', () => ({
  EventNotFound: ({ warning }: { warning: ReactNode }) => warning,
  OutsideNotFound: ({ warning }: { warning: ReactNode }) => warning,
  usePhaseOf: () => null,
}));
vi.mock('./Notice.tsx', () => ({ Notice: ({ title }: { title: string }) => title }));
vi.mock('./Text.tsx', () => ({ Text: ({ children }: Drawn) => <span>{children}</span> }));
vi.mock('./Summary.tsx', () => ({
  PageToast: () => null,
  Row: () => null,
  RowList: ({ items }: { items: { key: string; row: ReactNode }[] }) =>
    items.map(({ key, row }) => <div key={key}>{row}</div>),
  TextAction: () => null,
}));
vi.mock('./SettingsParts.tsx', () => ({
  Pill: ({ testID, label, onPress }: Drawn) => (
    <button data-testid={testID} onClick={onPress}>
      {label}
    </button>
  ),
}));
vi.mock('./AlertLine.tsx', () => ({ AlertLine: () => null }));
vi.mock('./Amber.tsx', () => ({ Amber: () => null, AmberChoices: () => null }));
vi.mock('./EventsSearch.tsx', () => ({ SearchField: () => null }));
vi.mock('./Field.tsx', () => ({ Field: () => null, TextField: () => null, focusChecked: vi.fn() }));
vi.mock('./FormLayers.tsx', () => ({ SheetBody: () => null, SheetLayer: () => null }));
vi.mock('./Glass.tsx', () => ({ Glass: () => null }));
vi.mock('./Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('./GuestsCard.tsx', () => ({ GuestsCard: () => null }));
vi.mock('./ReadOut.tsx', () => ({ useReadOut: vi.fn() }));
vi.mock('./ReplyMark.tsx', () => ({ DoorGlyph: () => null, MarkSlot: () => null }));
vi.mock('./Sheet.tsx', () => ({ Sheet: () => null }));
vi.mock('./Title.tsx', () => ({ MeasuredWords: () => null }));
vi.mock('./Welcome.tsx', () => ({ useCoverStatusBar: vi.fn() }));
vi.mock('./useShownTitle.ts', () => ({ useShownTitle: vi.fn() }));
vi.mock('./useSystemBack.ts', () => ({ useSystemBack: vi.fn() }));

const INES = { guestId: 'ines', at: '2026-12-23T18:31:00+01:00', by: 'Ama' };
const RUI = { ...INES, guestId: 'rui' };
const GUEST = {
  id: 'ines',
  fullName: 'Inês Duarte',
  reply: 'coming' as const,
  repliedAt: null,
  code: 'digest',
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
  guests: [{ ...GUEST, arrival: { at: INES.at, by: 'Ama' } }],
};

function refusal(status: number, code = 'refused'): ApiError {
  const problem = { type: `https://soirely.com/errors/${code}`, title: 'No.', status };

  return new ApiError(problem, new Response(null, { status }));
}

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;

const settle = () => act(() => vi.advanceTimersByTimeAsync(50));
const onScreen = (testID: string) =>
  host.querySelector<HTMLButtonElement>(`[data-testid="${testID}"]`);

function CheckInScreen({ unavailable, refused }: { unavailable: boolean; refused: () => void }) {
  const way = useDoorWayOn('party', unavailable);
  if (unavailable)
    return (
      <CheckInUnavailable
        member={way.member}
        back={way.back}
        unsynced={way.unsynced}
        onBack={way.go}
      />
    );
  return (
    <CheckInView
      eventId="party"
      kind="phone"
      nav={null}
      top={null}
      onEvent={vi.fn()}
      onUnavailable={refused}
      onScan={vi.fn()}
    />
  );
}

async function openCheckIn() {
  const refused = vi.fn(() => draw(true));
  const draw = (unavailable: boolean) =>
    root.render(<CheckInScreen unavailable={unavailable} refused={refused} />);
  act(() => draw(false));
  await settle();
  return refused;
}

async function openScanner() {
  act(() =>
    root.render(<ScannerView eventId="party" kind="phone" onBack={vi.fn()} onSearch={vi.fn()} />),
  );
  await settle();
}

async function scanAndTapArrived() {
  await act(async () => device.scan?.({ data: 'q'.repeat(43) }));
  await settle();
  await act(async () => tapArrived());
  await settle();
}

function tapArrived() {
  onScreen('checkIn.arrive.ines')!.click();
}

async function doorAnswers(answer: CheckIn | Error) {
  if (answer instanceof Error) vi.mocked(api.checkIn).mockRejectedValue(answer);
  else vi.mocked(api.checkIn).mockResolvedValue(answer);
  device.signal?.();
  await settle();
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  vi.resetAllMocks();
  device.kept.clear();
  showUnsynced('ama', 'party', 0);
  vi.mocked(api.checkIn).mockResolvedValue(LIST);
  vi.mocked(api.event).mockRejectedValue(new Error('unused'));
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe.each([403, 404])('a door refused with %i (sc-203584)', (status) => {
  beforeEach(async () => {
    await keepWaiting('ama', 'party', [INES, RUI]);
    vi.mocked(api.arrive).mockRejectedValue(new TypeError('Network request failed'));
  });

  it('retires the door from Check-in, then warns', async () => {
    const refused = await openCheckIn();
    expect(refused).not.toHaveBeenCalled();
    await doorAnswers(refusal(status));

    expect(refused).toHaveBeenCalledOnce();
    expect(host.textContent).toContain('checkIn.unsynced 2');
    expect(await keptWaiting('ama', 'party')).toEqual([]);
  });

  it('retires the door from Scan a code, then warns', async () => {
    await openScanner();
    expect(onScreen('scan.accessEnded.back')).toBeNull();
    await doorAnswers(refusal(status));

    expect(onScreen('scan.accessEnded.back')).not.toBeNull();
    expect(host.textContent).toContain('checkIn.unsynced 2');
    expect(await keptWaiting('ama', 'party')).toEqual([]);
  });
});

describe.each([
  { screen: 'Check-in', open: openCheckIn },
  { screen: 'Scan a code', open: openScanner },
])('$screen asked to sign in again', ({ open }) => {
  it('keeps the waiting arrivals and warns of nothing', async () => {
    await keepWaiting('ama', 'party', [INES, RUI]);
    vi.mocked(api.arrive).mockRejectedValue(new TypeError('Network request failed'));
    await open();
    await doorAnswers(refusal(401));

    expect(await keptWaiting('ama', 'party')).toEqual([INES, RUI]);
    expect(host.textContent).not.toContain('checkIn.unsynced');
  });
});

describe('an Arrived tap on Scan a code while the phone still thinks it is online', () => {
  it('is counted when the refusal lands before its answer', async () => {
    const sent = Promise.withResolvers<CheckIn>();
    vi.mocked(api.arrive).mockReturnValue(sent.promise);
    await openScanner();
    await scanAndTapArrived();
    expect(api.arrive).toHaveBeenCalledExactlyOnceWith('party', 'ines');

    await doorAnswers(refusal(404));
    await act(async () => sent.reject(new TypeError('Network request failed')));
    await settle();

    expect(host.textContent).toContain('checkIn.unsynced 1');
    expect(await keptWaiting('ama', 'party')).toEqual([]);
  });

  it('is on the device before it is sent, so a force close still has it', async () => {
    let keptAtSend: string | undefined;
    vi.mocked(api.arrive).mockImplementation(() => {
      keptAtSend = device.kept.get('door.waiting.ama.party');
      return new Promise(() => {});
    });
    await openScanner();
    await scanAndTapArrived();

    expect(JSON.parse(keptAtSend ?? '[]')).toEqual([expect.objectContaining({ guestId: 'ines' })]);
  });

  it('counts once when tapped again with the first still out', async () => {
    vi.mocked(api.arrive).mockReturnValue(new Promise(() => {}));
    await openScanner();
    await scanAndTapArrived();
    await act(async () => tapArrived());
    await settle();
    await doorAnswers(refusal(404));

    expect(host.textContent).toContain('checkIn.unsynced 1');
  });

  it.each([403, 404])('is counted when its own %i is the first refusal', async (status) => {
    const sent = Promise.withResolvers<CheckIn>();
    vi.mocked(api.arrive).mockReturnValue(sent.promise);
    await openScanner();
    await scanAndTapArrived();
    vi.mocked(api.checkIn).mockRejectedValue(refusal(status));
    await act(async () => sent.reject(refusal(status)));
    await settle();

    expect(onScreen('scan.accessEnded.back')).not.toBeNull();
    expect(host.textContent).toContain('checkIn.unsynced 1');
    expect(await keptWaiting('ama', 'party')).toEqual([]);
  });

  it('is counted when the list could not be read between its own 404 and the refusal', async () => {
    const sent = Promise.withResolvers<CheckIn>();
    vi.mocked(api.arrive).mockReturnValue(sent.promise);
    await openScanner();
    await scanAndTapArrived();
    vi.mocked(api.checkIn).mockRejectedValue(new TypeError('Network request failed'));
    await act(async () => sent.reject(refusal(404)));
    await settle();
    await doorAnswers(refusal(404));
    await act(() => vi.advanceTimersByTimeAsync(5_000));

    expect(host.textContent).toContain('checkIn.unsynced 1');
  });

  it.each([
    { answer: 'saved', reply: () => Promise.resolve(ARRIVED) },
    { answer: 'turned away', reply: () => Promise.reject(refusal(409, 'check_in_closed')) },
    { answer: 'found no guest for', reply: () => Promise.reject(refusal(404, 'not_found')) },
  ])('is not counted once the API has $answer it', async ({ reply }) => {
    vi.mocked(api.arrive).mockImplementation(reply);
    await openScanner();
    await scanAndTapArrived();
    expect(await keptWaiting('ama', 'party')).toEqual([]);
    await doorAnswers(refusal(404));

    expect(onScreen('scan.accessEnded.back')).not.toBeNull();
    expect(host.textContent).not.toContain('checkIn.unsynced');
  });
});

it('counts only the arrival still out when the refusal lands part way through the queue', async () => {
  await keepWaiting('ama', 'party', [INES, RUI]);
  vi.mocked(api.arrive)
    .mockResolvedValueOnce(ARRIVED)
    .mockReturnValue(new Promise(() => {}));
  await openScanner();
  await doorAnswers(refusal(404));

  expect(host.textContent).toContain('checkIn.unsynced 1');
});
