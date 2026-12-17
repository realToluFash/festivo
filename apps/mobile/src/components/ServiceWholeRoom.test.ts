// @vitest-environment jsdom
import type { FloorRead } from '@soirely/domain';
import {
  act,
  createElement,
  useEffect,
  useId,
  useImperativeHandle,
  type ReactNode,
  type Ref,
} from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({
  claimDockedPanelFocus: vi.fn(async () => true),
  finishDockedPanelFocus: vi.fn(async () => false),
  cancelDockedPanelFocus: vi.fn(async () => undefined),
}));

interface NativeView {
  tag: number;
  isConnected: boolean;
  setNativeProps: () => void;
  focus: () => void;
}

let nextTag = 0;

function Host({
  children,
  onPress,
  ref,
  testID,
}: {
  children?: ReactNode;
  onPress?: () => void;
  ref?: Ref<NativeView>;
  testID?: string;
}) {
  const id = useId();
  useImperativeHandle(
    ref,
    () => ({
      tag: ++nextTag,
      get isConnected() {
        return document.getElementById(id) != null;
      },
      setNativeProps: () => undefined,
      focus: () => document.getElementById(id)?.focus(),
    }),
    [id],
  );

  return createElement(
    onPress == null ? 'div' : 'button',
    {
      id,
      'data-testid': testID,
      onClick: onPress,
    },
    children,
  );
}

vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
  Pressable: Host,
  ScrollView: Host,
  View: Host,
  StyleSheet: { create: (styles: unknown) => styles },
  findNodeHandle: (view: NativeView) => view.tag,
}));
vi.mock('react-native-svg', () => ({ default: Host, Circle: Host, Defs: Host, Text: Host }));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: async () => 'list' },
}));
vi.mock('../../modules/keyboard-focus/index.ts', () => ({ keyOrderModule: null }));
vi.mock('../../modules/screen-reader-focus/index.ts', () => ({
  screenReaderFocusModule: native,
  TabCycleView: Host,
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../i18n/index.ts', () => ({ dateLocale: () => 'en' }));
vi.mock('../kit/useFloor.ts', () => ({
  useFloor: () => ({ seen: { kind: 'shown', floor: read }, freshness: { state: 'connected' } }),
}));
vi.mock('./Buttons.tsx', () => ({ PrimaryButton: Host, SecondaryButton: Host }));
vi.mock('./FloorRequests.tsx', () => ({
  ClosedRequests: () => null,
  RequestsPart: ({ stops }: { stops: { onRun: (run: readonly string[]) => void } }) => {
    const { onRun } = stops;
    useEffect(() => onRun([]), [onRun]);
    return null;
  },
}));
vi.mock('./FloorScreen.tsx', () => ({
  HatchPattern: () => null,
  Part: Host,
  SHAPE_OF_WORD: {},
  WordLine: Host,
  wordSaid: () => '',
}));
vi.mock('./Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('./ReadOut.tsx', () => ({ useReadOut: () => undefined }));
vi.mock('./Sheet.tsx', () => ({}));
vi.mock('./StatusChip.tsx', () => ({ StatusChip: Host }));
vi.mock('./screenReaderFocus.ts', () => ({ moveKeys: (view: NativeView | null) => view?.focus() }));
vi.mock('./screenReaderNow.ts', () => ({ screenReaderNow: () => false }));
vi.mock('./Text.tsx', () => ({ Text: Host }));
vi.mock('./Title.tsx', () => ({ MeasuredWords: Host }));
vi.mock('./RunOutPanel.tsx', () => ({
  Refusal: () => null,
  RunOutPanel: () => null,
  useRunOutChoice: () => ({ panel: {} }),
}));
vi.mock('./ServiceGoing.tsx', () => ({ ServiceGoing: () => null }));
vi.mock('./ServiceQueue.tsx', () => ({ ServiceQueue: () => null }));

const { ServiceWholeRoom } = await import('./ServiceWholeRoom.tsx');

const read: FloorRead = {
  event: 'Wedding',
  courses: [],
  tables: [
    {
      key: 'table',
      kind: 'table',
      name: 'Table 4',
      seats: [],
      section: null,
      people: [],
      firedAt: null,
      guests: [],
    },
  ],
  yours: [],
  floorLead: null,
  manage: true,
  room: {
    tables: [],
    sections: [],
    behindAfter: 10,
    alerts: [
      {
        kind: 'request',
        id: 'alert',
        table: 'table',
        request: 'request',
        words: 'Water',
        since: '2026-12-16T12:00:00Z',
      },
    ],
  },
};

it('focuses Close when Android cannot finish the handoff from Go to table in List', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        createElement(ServiceWholeRoom, {
          eventId: 'event',
          phase: 'on',
          shape: 'side',
          top: null,
          contentStyle: undefined,
        }),
      ),
    );
    expect(container.querySelector('[data-testid="room.list"]')).not.toBeNull();
    const opener = container.querySelector<HTMLButtonElement>('[data-testid="room.go.alert"]');
    if (opener == null) throw new Error('Go to table is missing');
    opener.focus();

    await act(async () => opener.click());

    expect(native.finishDockedPanelFocus).toHaveBeenCalledOnce();
    expect(document.activeElement?.getAttribute('data-testid')).toBe('room.close');
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
