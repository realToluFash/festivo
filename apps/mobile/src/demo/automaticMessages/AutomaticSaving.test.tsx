// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { SavingLine } from './AutomaticSaving.tsx';

type Laid = (event: { nativeEvent: { layout: { width: number } } }) => void;

const device = vi.hoisted(() => ({ laid: [] as Laid[], fontScale: 1 }));

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({
    children,
    testID,
    onLayout,
    style,
  }: {
    children?: ReactNode;
    testID?: string;
    onLayout?: Laid;
    style?: unknown;
  }) => {
    if (onLayout != null) device.laid.push(onLayout);

    const least = [style]
      .flat(3)
      .map((part) => (part as { minHeight?: number } | undefined)?.minHeight)
      .find((height) => height != null);

    return (
      <div data-testid={testID} data-least={least}>
        {children}
      </div>
    );
  },
  useWindowDimensions: () => ({ fontScale: device.fontScale }),
}));
vi.mock('../../components/Summary.tsx', () => ({ TurningMark: () => <hr /> }));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  Words: ({ children }: { children: ReactNode }) => <span>{children}</span>,
  useMarkSize: (size: number) => size,
  useTextScale: () => device.fontScale,
}));
vi.mock('./AutomaticParts.tsx', () => ({ INK2: 'grey' }));
vi.mock('./AutomaticSpeech.tsx', () => ({ useWords: () => ({ t: () => 'Saving…' }) }));

let host: HTMLElement;
let root: Root;

const draw = (saving: boolean, follows = false) => {
  device.laid = [];
  act(() =>
    root.render(
      <SavingLine saving={saving} follows={follows} testID="saving">
        About 21 credits
      </SavingLine>,
    ),
  );
};
const sized = (...widths: readonly number[]) => {
  const laid = device.laid.slice(0, 3);
  act(() => widths.forEach((width, at) => laid[at]?.({ nativeEvent: { layout: { width } } })));
};
const shown = () => {
  const saving = host.querySelector('[data-testid="saving"]');

  return saving == null ? null : [saving.querySelector('hr') != null, saving.textContent];
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  device.fontScale = 1;
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

it('says Saving… with its turning mark where the line has room for both', () => {
  draw(true);
  expect(shown()).toBeNull();
  sized(250, 140, 98);
  expect(shown()).toEqual([true, 'Saving…']);

  draw(false);
  expect(shown()).toBeNull();
});

it('keeps the turning mark alone where the word would run into the line', () => {
  draw(true);
  sized(250, 140, 99);
  expect(shown()).toEqual([true, '']);
});

it('measures again once the text size changes', () => {
  draw(true);
  sized(250, 100, 90);
  device.fontScale = 1.4;
  draw(true);
  expect(shown()).toBeNull();
  sized(250, 140, 126);
  expect(shown()).toEqual([true, '']);
});

it('keeps room for its tall word beside a switch, whether it says it or not', () => {
  const least = () => host.querySelector('[data-least]')?.getAttribute('data-least');
  device.fontScale = 4;
  draw(false);
  expect(least()).toBeUndefined();
  draw(false, true);
  expect(Number(least())).toBeCloseTo(70.2);
  draw(true, true);
  expect(Number(least())).toBeCloseTo(70.2);
});
