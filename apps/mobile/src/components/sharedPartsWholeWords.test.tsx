// @vitest-environment jsdom
import { act, type ReactNode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, expect, it, vi } from 'vitest';

import { PrimaryButton } from './Buttons.tsx';
import { Notice } from './Notice.tsx';
import { TitleCap } from './Text.tsx';

const LARGEST = 3.571;
const LETTER = 0.55;
const phone = vi.hoisted(() => ({ fontScale: 1, room: 300 }));

interface TextStyle {
  fontSize?: number;
  lineHeight?: number;
  opacity?: number;
  width?: string;
}
interface FakeTextProps {
  children: string;
  style: unknown;
  maxFontSizeMultiplier?: number;
  onLayout?: (event: unknown) => void;
}

function flat(style: unknown): TextStyle {
  return Array.isArray(style)
    ? Object.assign({}, ...style.map(flat))
    : ((style || {}) as TextStyle);
}

function FakeText({ children, style, maxFontSizeMultiplier = Infinity, onLayout }: FakeTextProps) {
  const { fontSize = 0, lineHeight, opacity, width } = flat(style);
  const scale = Math.min(phone.fontScale, maxFontSizeMultiplier);
  const size = fontSize * scale;
  const natural = children.length * size * LETTER;
  const measuring = width === 'auto';
  const laidOut = measuring ? natural : Math.min(natural, phone.room);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- as native, only a new width reports
  useEffect(() => onLayout?.({ nativeEvent: { layout: { width: laidOut } } }), [laidOut]);

  return measuring ? null : (
    <span data-size={size} data-line={(lineHeight ?? 0) * scale} data-hidden={opacity === 0}>
      {children}
    </span>
  );
}

vi.mock('react-native', () => {
  const Box = ({ children, onPress, testID }: Record<string, unknown>) => (
    <div data-testid={testID as string} onClick={onPress as () => void}>
      {children as ReactNode}
    </div>
  );

  return {
    Animated: {
      Value: class {},
      createAnimatedComponent: (component: unknown) => component,
      timing: () => ({ start: () => undefined }),
    },
    PixelRatio: { get: () => 2 },
    Platform: { OS: 'ios', select: (of: { ios?: unknown }) => of.ios },
    Pressable: Box,
    StyleSheet: { create: (styles: unknown) => styles, flatten: flat },
    Text: FakeText,
    View: Box,
    useWindowDimensions: () => ({ width: 375, height: 667, fontScale: phone.fontScale }),
  };
});
vi.mock('react-i18next', () => ({ useTranslation: () => ({ i18n: { language: 'fr' } }) }));
vi.mock('../layout/useLayout.ts', () => ({
  useAccessibilitySizes: () => phone.fontScale > 1.5,
  useWindowFrame: () => ({ width: 375, height: 667, fontScale: phone.fontScale }),
}));
vi.mock('../theme/boldText.ts', () => ({ useBoldText: () => false }));
vi.mock('./Field.tsx', () => ({ CONTROL_TEXT_SIZE: 16 }));
vi.mock('./ReadOut.tsx', () => ({ useReadOut: () => undefined }));
vi.mock('./Screen.tsx', () => ({ useFocusOnAnswer: () => ({}) }));
vi.mock('./focusedField.ts', () => ({ controlTaken: vi.fn(), controlTakenThen: () => vi.fn() }));
vi.mock('./markSide.ts', () => ({ useMarkSide: () => ({}) }));
vi.mock('./textLaidOut.ts', () => ({
  subscribeTextLaidOut: () => () => undefined,
  textLayoutsAtNewScale: () => 0,
}));

async function drawn(part: ReactNode) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  await act(async () => createRoot(host).render(part));

  return {
    host,
    text: (words: string) => {
      const span = Array.from(host.querySelectorAll('span')).find(
        (each) => each.textContent === words,
      )!;
      return {
        size: Number(span.dataset.size),
        line: Number(span.dataset.line),
        hidden: span.dataset.hidden === 'true',
      };
    },
  };
}

function expectWholeLines({ size, line }: { size: number; line: number }) {
  expect(line).toBeGreaterThan(size);
  expect(line).toBeCloseTo(Math.round(line), 5);
}

const LONG = 'Confirmer l’enregistrement';
const SHORT = 'Tout est là.';
const wordWidth = (word: string, size: number) => word.length * size * LETTER;

beforeEach(() => {
  phone.fontScale = LARGEST;
  phone.room = 300;
});

it('steps down only the notice message whose widest word is too wide, to the largest size it fits at', async () => {
  const { text } = await drawn(<Notice tone="done" mark="✓" body={LONG} detail={SHORT} />);
  const { size, hidden } = text(LONG);

  expect(size).toBeLessThan(15 * LARGEST);
  expect(wordWidth('l’enregistrement', size)).toBeLessThanOrEqual(phone.room);
  expect(wordWidth('l’enregistrement', size + 1)).toBeGreaterThan(phone.room);
  expect(hidden).toBe(false);
  expect(text(SHORT).size).toBeCloseTo(13 * LARGEST);
});

it('keeps a primary button’s label at the selected size while its words fit, on lines of whole points', async () => {
  const { text } = await drawn(<PrimaryButton label={SHORT} onPress={vi.fn()} testID="go" />);

  expect(text(SHORT).size).toBeCloseTo(16 * LARGEST);
  expectWholeLines(text(SHORT));
});

it('steps a primary button’s label down to its widest word, which still presses once', async () => {
  const press = vi.fn();
  const { host, text } = await drawn(<PrimaryButton label={LONG} onPress={press} testID="go" />);
  const { size } = text(LONG);

  expect(wordWidth('l’enregistrement', size)).toBeLessThanOrEqual(phone.room);
  expect(wordWidth('l’enregistrement', size + 1)).toBeGreaterThan(phone.room);
  host.querySelector<HTMLElement>('[data-testid="go"]')!.click();
  expect(press).toHaveBeenCalledOnce();
});

it('never draws under the default size', async () => {
  phone.room = 20;
  const { text } = await drawn(<PrimaryButton label={LONG} onPress={vi.fn()} testID="go" />);

  expect(text(LONG).size).toBeCloseTo(16);
});

it('keeps a notice’s lines whole points where a page title caps its size', async () => {
  phone.room = 1000;
  const { text } = await drawn(
    <TitleCap.Provider value={30}>
      <Notice tone="done" mark="✓" body={SHORT} />
    </TitleCap.Provider>,
  );

  expect(text(SHORT).size).toBeCloseTo(30);
  expectWholeLines(text(SHORT));
});

it('changes nothing at the default text size', async () => {
  phone.fontScale = 1;
  phone.room = 20;
  const { text } = await drawn(<PrimaryButton label={LONG} onPress={vi.fn()} testID="go" />);

  expect(text(LONG).size).toBe(16);
});
