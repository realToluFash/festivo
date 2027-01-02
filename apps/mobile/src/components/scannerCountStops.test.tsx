// @vitest-environment jsdom
import { act, type ComponentProps, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GuestsCard } from './GuestsCard.tsx';
import { CountChip, PhoneStackedTop } from './ScannerTop.tsx';

type Props = Record<string, unknown> & { children?: ReactNode };

const native = vi.hoisted(() => ({
  os: 'android',
  reader: false,
  drawn: new Map<unknown, Record<string, unknown>>(),
  labelled: [] as Record<string, unknown>[],
}));

vi.mock('react-native', () => {
  const Box = ({ children, ...props }: Props) => {
    native.drawn.set(props['testID'], props);
    if (props['accessibilityLabel'] != null) native.labelled.push(props);
    return props['importantForAccessibility'] === 'no-hide-descendants' ? (
      <div data-hidden>{children}</div>
    ) : (
      children
    );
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
vi.mock('./EventCard.tsx', () => ({ PhaseShape: () => null }));
vi.mock('./EventMesh.tsx', () => ({}));
vi.mock('./Glass.tsx', () => ({ Glass: ({ children }: Props) => children }));
vi.mock('./Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('./ReplyMark.tsx', () => ({ DoorGlyph: () => null }));
vi.mock('./screenReaderFocus.ts', () => ({ useScreenReaderOn: () => native.reader }));
vi.mock('./Summary.tsx', () => ({
  CardSays: ({ text }: { text: string }) => text,
  GlassTag: ({ word }: { word: string }) => word,
  OnCard: ({ text }: { text: string }) => text,
  StepButton: () => null,
  SummaryCard: ({ children }: Props) => children,
}));
vi.mock('./Text.tsx', () => ({ Text: ({ children }: Props) => children }));

const nothing = () => undefined;
const chip = <CountChip words="0 of 98 arrived" />;
const drawCard = (props: Partial<ComponentProps<typeof GuestsCard>> = {}) => (
  <GuestsCard
    kind="tabletLandscape"
    event={null}
    tags={[{ word: 'Happening now', mark: 'now' }]}
    says="0 of 98 arrived"
    arrived={{ attended: 41, expected: 98 }}
    line="Check-in opened at 18:00."
    step={null}
    {...props}
  />
);
const card = drawCard({ step: { label: 'Scan a code', onPress: nothing } });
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

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
const draw = (drawn: ReactNode) => act(() => root.render(drawn));
const at = (testID: string) => native.drawn.get(testID)!;

/** What a screen reader could still read outside the parts that speak for their lines. */
function unhidden() {
  const left = host.cloneNode(true) as HTMLElement;
  left.querySelectorAll('[data-hidden]').forEach((part) => part.remove());
  return left.textContent;
}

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
  native.labelled = [];
  host = document.createElement('div');
  root = createRoot(host);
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

  it('hides the words drawn in the chip, so they are not read after it', () => {
    draw(chip);

    expect(host.querySelector('[data-hidden]')?.textContent).toBe('0 of 98 arrived');
    expect(unhidden()).toBe('');
  });

  it.each([
    [{ attended: 41, expected: 98 }, 'checkIn.count 41 98'],
    [null, '0 of 98 arrived'],
  ])('reads a card with no step in one stop, the count in it once: %o', (arrived, count) => {
    draw(drawCard({ arrived }));

    expect(native.labelled[0]).toMatchObject({
      screenReaderFocusable: true,
      accessibilityLabel: `Happening now. ${count}. Check-in opened at 18:00.`,
    });
    expect(unhidden()).toBe('');
  });

  it('leaves a card with a step open, so its button is reached', () => {
    draw(card);

    expect(native.labelled.map((view) => view['accessibilityLabel'])).toEqual([
      'checkIn.count 41 98',
    ]);
    expect(unhidden()).toBe('Happening nowCheck-in opened at 18:00.');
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
