// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GuestsCard } from './GuestsCard.tsx';
import { CountChip, PhoneStackedTop } from './ScannerTop.tsx';

type Props = Record<string, unknown> & { children?: ReactNode };

const native = vi.hoisted(() => ({
  os: 'android',
  reader: false,
  drawn: new Map<unknown, Record<string, unknown>>(),
}));

vi.mock('react-native', () => {
  const Box = ({ children, ...props }: Props) => {
    native.drawn.set(props['testID'], props);
    return children;
  };
  return {
    Platform: {
      get OS() {
        return native.os;
      },
    },
    Pressable: () => null,
    ScrollView: Box,
    StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
    View: Box,
  };
});
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, said: { count?: number; expected?: number } = {}) =>
      `${key} ${said.count} ${said.expected}`,
  }),
}));
vi.mock('./EventCard.tsx', () => ({}));
vi.mock('./EventMesh.tsx', () => ({}));
vi.mock('./Glass.tsx', () => ({ Glass: ({ children }: Props) => children }));
vi.mock('./Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('./ReplyMark.tsx', () => ({ DoorGlyph: () => null }));
vi.mock('./screenReaderFocus.ts', () => ({ useScreenReaderOn: () => native.reader }));
vi.mock('./Summary.tsx', () => ({ SummaryCard: ({ children }: Props) => children }));
vi.mock('./Text.tsx', () => ({ Text: () => null }));

const nothing = () => undefined;
const chip = <CountChip words="0 of 98 arrived" />;
const card = (
  <GuestsCard
    kind="tabletLandscape"
    event={null}
    says=""
    arrived={{ attended: 41, expected: 98 }}
    line={null}
    step={null}
  />
);
const top = (
  <PhoneStackedTop
    title="Scan a code"
    back="Check-in"
    onBack={nothing}
    count={null}
    strip={null}
    warning={null}
    hint={null}
    onNamesBottom={nothing}
  />
);

let root: ReturnType<typeof createRoot>;
const draw = (drawn: ReactNode) => act(() => root.render(drawn));
const at = (testID: string) => native.drawn.get(testID)!;

function measure(room: number, inside: number) {
  const under = at('scan.stackedUnder') as unknown as {
    onLayout: (event: unknown) => void;
    onContentSizeChange: (width: number, height: number) => void;
  };
  act(() => {
    under.onLayout({ nativeEvent: { layout: { height: room } } });
    under.onContentSizeChange(400, inside);
  });
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  native.os = 'android';
  native.reader = false;
  native.drawn.clear();
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

describe("the scanner's arrived count is TalkBack's alone on Android (sc-222529)", () => {
  it.each([
    ['chip', chip, 'scan.count', '0 of 98 arrived'],
    ['card', card, 'guests.card.arrived', 'checkIn.count 41 98'],
  ])('leaves the %s out of Tab, still one phrase', (_, drawn, testID, phrase) => {
    draw(drawn);

    expect(at(testID)).toMatchObject({ screenReaderFocusable: true, accessibilityLabel: phrase });
    expect(at(testID)).not.toHaveProperty('accessible');
  });

  it.each([
    ['chip', chip, 'scan.count'],
    ['card', card, 'guests.card.arrived'],
  ])('keeps the %s for VoiceOver', (_, drawn, testID) => {
    native.os = 'ios';
    draw(drawn);

    expect(at(testID)).toMatchObject({ accessible: true });
  });
});

describe('the words under a phone’s enlarged header (sc-222529)', () => {
  it('are no stop for Tab while they fit, and scroll once they do not', () => {
    draw(top);
    expect(at('scan.stackedUnder')).toMatchObject({ scrollEnabled: false });

    measure(100, 100.4);
    expect(at('scan.stackedUnder')).toMatchObject({ scrollEnabled: false });

    measure(100, 180);
    expect(at('scan.stackedUnder')).toMatchObject({ scrollEnabled: true });
  });

  it('scroll with TalkBack on even while they fit, so touch finds them', () => {
    native.reader = true;
    draw(top);
    measure(100, 80);

    expect(at('scan.stackedUnder')).toMatchObject({ scrollEnabled: true });
  });

  it('always scroll on iOS', () => {
    native.os = 'ios';
    draw(top);

    expect(at('scan.stackedUnder')).toMatchObject({ scrollEnabled: true });
  });
});
