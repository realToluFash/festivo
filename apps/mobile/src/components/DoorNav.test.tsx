// @vitest-environment jsdom
import { act, createRef, type ReactNode, type Ref, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TextHandle } from './Text.tsx';
import { DoorNav } from './DoorNav.tsx';

const LETTER = 0.55;
const phone = vi.hoisted(() => ({ fontScale: 1, width: 402, label: 'Convidados' }));

interface BoxStyle {
  borderBottomWidth?: number;
  flexShrink?: number;
  left?: number;
  right?: number;
  minHeight?: number;
  height?: number;
}
interface BoxProps {
  children?: ReactNode;
  style?: unknown;
  testID?: string;
  onLayout?: (event: unknown) => void;
}

const textWidth = (words: string, size: number) => words.length * size * phone.fontScale * LETTER;

vi.mock('react-native', () => {
  const flat = (style: unknown): BoxStyle =>
    Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : ((style || {}) as BoxStyle);

  function View({ children, style, testID, onLayout }: BoxProps) {
    const look = flat(style);
    const pill = 12 + 18 * phone.fontScale + 4 + textWidth(phone.label, 15) + 16;
    const laid =
      look.borderBottomWidth != null
        ? phone.width
        : look.flexShrink === 1
          ? Math.min(pill, phone.width - 16)
          : pill;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as native, only a new width reports
    useEffect(() => onLayout?.({ nativeEvent: { layout: { width: laid } } }), [laid]);

    return (
      <div data-testid={testID} data-look={JSON.stringify(look)} data-laid={laid}>
        {children}
      </div>
    );
  }

  return { StyleSheet: { create: (styles: unknown) => styles }, View };
});
vi.mock('./SettingsParts.tsx', () => ({
  Back: ({ label, onPress, testID }: { label: string; onPress: () => void; testID?: string }) => (
    <button data-testid={testID} onClick={onPress}>
      {label}
    </button>
  ),
}));
vi.mock('./Text.tsx', () => ({
  Text: ({
    children,
    ref,
    numberOfLines,
  }: {
    children: string;
    ref?: Ref<HTMLHeadingElement>;
    numberOfLines?: number;
  }) => (
    <h1 ref={ref} data-lines={numberOfLines}>
      {children}
    </h1>
  ),
}));
vi.mock('./Title.tsx', () => ({
  MeasuredWords: ({
    words,
    size,
    onWidth,
  }: {
    words: string[];
    size: number;
    onWidth: (word: string, width: number) => void;
  }) => {
    const [word = ''] = words;
    const width = textWidth(word, size);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as native, only a new width reports
    useEffect(() => onWidth(word, width), [width]);
    return null;
  },
}));

async function shown() {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  const root = createRoot(host);
  const title = createRef<TextHandle>();
  const onBack = vi.fn();
  const draw = () =>
    act(async () =>
      root.render(
        <DoorNav
          title="Entradas"
          titleRef={title}
          label={phone.label}
          onBack={onBack}
          backTestID="checkIn.back"
          testID="checkIn.nav"
        />,
      ),
    );
  await draw();
  const at = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);

  return { at, draw, heading: () => host.querySelector('h1')!, onBack, title };
}

beforeEach(() => {
  phone.fontScale = 1;
  phone.width = 402;
  phone.label = 'Convidados';
});

describe('the phone Check-in header (sc-213511)', () => {
  it('centres the title on the pill’s row at the default text size, with the same room each side', async () => {
    const { at } = await shown();
    const { left, right } = JSON.parse(at('checkIn.nav.beside')!.dataset.look!) as BoxStyle;

    expect(left).toBeGreaterThan(0);
    expect(left).toBe(right);
    expect(at('checkIn.nav.under')).toBeNull();
  });

  it('stands 52 points tall at the default text size, its border included', async () => {
    const { at } = await shown();
    const row = at('checkIn.back')!.parentElement!.parentElement!;
    const { minHeight } = JSON.parse(row.dataset.look!) as BoxStyle;
    const { borderBottomWidth } = JSON.parse(row.parentElement!.dataset.look!) as BoxStyle;

    expect(minHeight! + borderBottomWidth!).toBe(52);
  });

  it('keeps a pill wider than the bar inside it', async () => {
    phone.fontScale = 3.12;
    phone.label = 'Convidados e acompanhantes';
    const { at } = await shown();
    const pill = at('checkIn.back')!.parentElement!;

    expect(Number(pill.dataset.laid)).toBe(phone.width - 16);
    expect(at('checkIn.nav.under')?.textContent).toBe('Entradas');
  });

  it('puts the whole title under the pill once the larger text leaves it no room, and back again', async () => {
    const { at, draw, heading, title } = await shown();
    const first = heading();

    phone.fontScale = 3.12;
    await draw();
    expect(at('checkIn.nav.under')?.textContent).toBe('Entradas');
    expect(at('checkIn.nav.beside')).toBeNull();
    expect(heading().dataset.lines).toBeUndefined();
    expect(heading()).toBe(first);
    expect(title.current).toBe(first);

    phone.fontScale = 1;
    await draw();
    expect(at('checkIn.nav.beside')).not.toBeNull();
    expect(heading()).toBe(first);
  });

  it('goes by the room, so one text size shares the row on a wide phone and not on a narrow one', async () => {
    expect((await shown()).at('checkIn.nav.beside')).not.toBeNull();

    phone.width = 340;
    expect((await shown()).at('checkIn.nav.under')).not.toBeNull();
  });

  it('goes back once from either place', async () => {
    for (const scale of [1, 3.12]) {
      phone.fontScale = scale;
      const { at, onBack } = await shown();
      at('checkIn.back')!.click();
      expect(onBack).toHaveBeenCalledOnce();
    }
  });
});
