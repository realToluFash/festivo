// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { SteadyWords } from './SteadyWords.tsx';

type Laid = (event: { nativeEvent: { layout: { height: number } } }) => void;
interface Box {
  children?: ReactNode;
  onLayout?: Laid;
  style?: { minHeight?: number; width?: number };
}

const device = vi.hoisted(() => ({ laid: [] as Laid[], fontScale: 3.571 }));

vi.mock('react-native', () => ({
  View: ({ children, onLayout, style }: Box) => {
    if (onLayout != null) device.laid.push(onLayout);

    return (
      <div data-least={style?.minHeight} data-wide={style?.width}>
        {children}
      </div>
    );
  },
  useWindowDimensions: () => ({ fontScale: device.fontScale }),
}));
vi.mock('../components/Measured.tsx', () => ({
  Measured: ({ children }: { children: ReactNode }) => <aside>{children}</aside>,
}));
vi.mock('./WholeLine.tsx', () => ({
  WholeLine: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));

const SAVE = ['Enregistrer', 'Enregistrement…'];
let host: HTMLElement;
let root: Root;

const draw = (words: string) => {
  device.laid = [];
  act(() =>
    root.render(
      <SteadyWords all={SAVE} room={279} size={16} line={1.25} weight="semibold" ink="white">
        {words}
      </SteadyWords>,
    ),
  );
};
const lay = (...heights: number[]) =>
  act(() =>
    heights.forEach((height, at) => device.laid[at]?.({ nativeEvent: { layout: { height } } })),
  );
const least = () => host.querySelector<HTMLElement>('[data-least]')?.dataset.least;
const shown = () =>
  [...host.querySelectorAll('span')].filter((one) => one.closest('aside') == null);

beforeEach(() => {
  device.fontScale = 3.571;
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

it('stands in the height of its tallest words, whichever it shows', () => {
  draw('Enregistrer');
  lay(72, 60);
  expect(least()).toBe('72');
  draw('Enregistrement…');

  expect(least()).toBe('72');
  expect(shown().map((one) => one.textContent)).toEqual(['Enregistrement…']);
});

it('measures each in the width the button has', () => {
  draw('Enregistrer');

  expect(
    [...host.querySelectorAll<HTMLElement>('aside [data-wide]')].map((one) => one.dataset.wide),
  ).toEqual(['279', '279']);
});

it('forgets what it measured at another text size', () => {
  draw('Enregistrer');
  lay(72, 60);
  device.fontScale = 2;
  draw('Enregistrer');

  expect(least()).toBe('0');
});
