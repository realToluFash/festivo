// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ComingUp, type TimelineRead } from './Timeline.tsx';

vi.mock('react-native', () => ({
  Animated: {
    Value: class {},
    createAnimatedComponent: () => () => null,
  },
  PixelRatio: { get: () => 1 },
  Platform: { OS: 'android' },
  Pressable: ({
    children,
    testID,
    onFocus,
    onBlur,
  }: {
    children?: ReactNode;
    testID?: string;
    onFocus?: () => void;
    onBlur?: () => void;
  }) => (
    <button data-testid={testID} onFocus={onFocus} onBlur={onBlur}>
      {children}
    </button>
  ),
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../layout/useWindowDimensions.ts', () => ({
  useWindowDimensions: () => ({ fontScale: 1 }),
}));
vi.mock('../api.ts', () => ({ api: {} }));
vi.mock('../i18n/index.ts', () => ({ dateLocale: () => 'en' }));
vi.mock('../offline.ts', () => ({ useHandOffline: () => undefined, useOffline: () => undefined }));
vi.mock('../offlineLoad.ts', () => ({ afterFailedLoad: () => undefined }));
vi.mock('../signedIn.ts', () => ({ rereadOrganisations: () => undefined }));
vi.mock('./cardFrame.ts', () => ({ cardFrame: () => ({}) }));
vi.mock('./Notice.tsx', () => ({ Notice: () => null }));
vi.mock('./screenReaderFocus.ts', () => ({ moveScreenReaderFocus: () => undefined }));
vi.mock('./Skeleton.tsx', () => ({
  Arrived: ({ children }: { children?: ReactNode }) => children,
  Skeleton: () => null,
}));
vi.mock('./Text.tsx', () => ({
  Text: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
}));
vi.mock('./Field.tsx', () => ({ CONTROL_TEXT_SIZE: 16 }));
vi.mock('./Title.tsx', () => ({ GrownWords: () => null }));

const holder = document.createElement('div');
let root: ReturnType<typeof createRoot>;

const link = () => holder.querySelector<HTMLElement>('[data-testid="timeline.allDates"]');
const draw = (kind: 'loading' | 'failed') => {
  const timeline: TimelineRead = {
    load: { kind },
    now: new Date('2027-01-01T12:00:00Z'),
    ended: false,
    retried: true,
    retry: () => undefined,
  };
  act(() =>
    root.render(<ComingUp kind="phone" timeline={timeline} onAllDates={() => undefined} />),
  );
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  document.body.append(holder);
  root = createRoot(holder);
});
afterEach(() => {
  act(() => root.unmount());
  holder.remove();
  vi.unstubAllGlobals();
});

describe('All dates in Coming up when the dates fail again (sc-225158)', () => {
  it('keeps the keyboard’s focus, and goes once the focus moves on', () => {
    draw('loading');
    const focused = link();
    act(() => focused?.focus());

    draw('failed');
    expect(link()).toBe(focused);
    expect(document.activeElement).toBe(focused);

    act(() => focused?.blur());
    expect(link()).toBeNull();
  });

  it('is away without the focus, as before', () => {
    draw('loading');
    draw('failed');

    expect(link()).toBeNull();
  });
});
