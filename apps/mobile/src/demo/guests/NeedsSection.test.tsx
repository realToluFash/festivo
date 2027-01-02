// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { focusedField } from '../../components/focusedField.ts';
import { ScreenScroll, type ScreenScrollView } from '../../components/Screen.tsx';
import { NO_NEEDS, NW } from './GuestNeeds.ts';
import { NeedsSection } from './GuestNeedsParts.tsx';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));
const device = vi.hoisted(() => ({ kind: 'phone' }));
const keys = vi.hoisted(() => ({ top: null as number | null }));

vi.mock('react-native', async () => (await drawn()).REACT_NATIVE);
vi.mock('../../layout/useLayout.ts', () => ({ useLayout: () => device }));
vi.mock('../../components/AccountCard.tsx', () => ({ LineIcon: () => null }));
vi.mock('../../components/Field.tsx', async () => ({
  ...(await drawn()).FIELD,
  Field: ({
    label,
    pill,
    error,
    children,
  }: {
    label: string;
    pill?: string;
    error?: string | null;
    children: ReactNode;
  }) => (
    <div>
      {label}
      {pill}
      {children}
      {error}
    </div>
  ),
  FieldError: () => null,
  FocusEdge: () => null,
}));
vi.mock('../../components/Screen.tsx', async () => ({
  ...(await drawn()).SCREEN,
  bothRefs: (held: { current: unknown }, ref?: (view: unknown) => void) => (view: unknown) => {
    held.current = view;
    ref?.(view);
  },
}));
vi.mock('../../components/keyboardWatch.ts', () => ({
  keyboardTopNow: () => keys.top,
  useOnScreenKeysUp: () => false,
}));
vi.mock('../../components/EventEdits.tsx', () => ({ SelectBox: () => null }));
vi.mock('../../components/EventNotice.tsx', () => ({ EventNotice: () => null }));
vi.mock('../../components/EventField.tsx', () => ({ EventField: () => null }));
vi.mock('../../components/FormLayers.tsx', () => ({
  Legend: () => null,
  SheetBody: () => null,
  SheetLayer: () => null,
}));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/Summary.tsx', () => ({ Row: () => null }));
vi.mock('../../components/Text.tsx', async () => ({ Text: (await drawn()).Drawn }));
vi.mock('../../components/screenReaderFocus.ts', () => ({ moveScreenReaderFocus: vi.fn() }));

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

describe('Needs on a page outside Settings', () => {
  it.each(['phone', 'tabletPortrait', 'tabletLandscape'])('opens on a %s', (kind) => {
    device.kind = kind;
    act(() =>
      root.render(
        <NeedsSection
          title="Needs"
          needs={NO_NEEDS}
          onChange={() => undefined}
          open
          onToggle={() => undefined}
          lines={{}}
          testID="needs"
        />,
      ),
    );

    expect(host.textContent).toContain(NW.allergies);
  });

  it('marks a ticked Other and hands over its whole field, label and box', () => {
    const views = new Map<string, unknown>();
    act(() =>
      root.render(
        <NeedsSection
          title="Needs"
          needs={{ ...NO_NEEDS, allergies: ['other'] }}
          onChange={() => undefined}
          open
          onToggle={() => undefined}
          lines={{ otherAllergy: NW.sayWhich }}
          marks={{ other: 'Required' }}
          shown={(field) => (view) => void views.set(field, view)}
          testID="needs"
        />,
      ),
    );

    const whole = views.get('otherAllergy') as HTMLElement;
    expect(whole.querySelector('[data-testid="needs.allergies.other"]')).not.toBeNull();
    expect(whole.textContent).toBe(`${NW.whichAllergy}Required${NW.sayWhich}`);
    expect(views.has('otherDiet')).toBe(false);
  });

  it.each([
    ['note', 'needs.note'],
    ['otherAllergy', 'needs.allergies.other'],
    ['otherDiet', 'needs.diet.other'],
    ['otherAccess', 'needs.access.other'],
  ])('keeps %s whole above the keys where it fits, else its box', (name, testID) => {
    const views = new Map<string, unknown>();
    const scroll = {
      ref: {
        current: {
          getInnerViewRef: () => ({}),
          getNativeScrollRef: () => ({
            measureInWindow: (then: (x: number, y: number, w: number, h: number) => void) =>
              then(0, 0, 320, 500),
          }),
        },
      },
      origin: { current: 0 },
      resized: new Set<() => void>(),
      focusedGroup: new Set<(height: number) => void>(),
    };
    document.body.append(host);
    act(() =>
      root.render(
        <ScreenScroll.Provider value={scroll as unknown as ScreenScrollView}>
          <NeedsSection
            title="Needs"
            needs={{ ...NO_NEEDS, allergies: ['other'], diet: ['other'], access: ['other'] }}
            onChange={() => undefined}
            open
            onToggle={() => undefined}
            lines={{}}
            shown={(field) => (view) => void views.set(field, view)}
            testID="needs"
          />
        </ScreenScroll.Provider>,
      ),
    );
    const whole = views.get(name) as HTMLElement;
    views.forEach((view) =>
      Object.assign(view as object, {
        measureLayout: (_in: unknown, then: (x: number, y: number, w: number, h: number) => void) =>
          then(0, 0, 320, 300),
      }),
    );
    const typed = whole.querySelector(`[data-testid="${testID}"]`) as HTMLElement;

    keys.top = 300;
    act(() => typed.focus());
    expect(focusedField()).toBe(whole);

    keys.top = 299;
    scroll.resized.forEach((again) => again());
    expect(focusedField()).not.toBe(whole);
    expect((focusedField() as unknown as HTMLElement).contains(typed)).toBe(true);
    expect((focusedField() as unknown as HTMLElement).textContent).toBe('');
    host.remove();
  });
});
