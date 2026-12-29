// @vitest-environment jsdom
import { type ReactNode, act, useEffect } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { UnderBand, useBandFitted, useBandPlace } from './BandPlace.tsx';

interface Laid {
  onLayout?: (event: { nativeEvent: { layout: { height: number } } }) => void;
  children?: ReactNode;
}

const PAGE = 583;
const BAND = 290;

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ onLayout, children }: Laid) => {
    useEffect(() => onLayout?.({ nativeEvent: { layout: { height: PAGE } } }), [onLayout]);

    return <div>{children}</div>;
  },
}));

let host: HTMLDivElement;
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

let drawnAnew = 0;

function Band() {
  const onFitted = useBandFitted();
  useEffect(() => {
    drawnAnew += 1;
    onFitted(BAND);
  }, [onFitted]);

  return <b>Offline</b>;
}

function Page({ needs }: { needs: number | null }) {
  const { moving, tall } = useBandPlace(needs);

  return (
    <main data-tall={tall}>
      {moving}
      <h1>Guests</h1>
    </main>
  );
}

const draw = (needs: number | null, { offline = true, covered = false } = {}) =>
  act(() =>
    root.render(
      <UnderBand band={offline ? <Band /> : null} covered={covered}>
        <Page needs={needs} />
      </UnderBand>,
    ),
  );
const inPage = () => host.querySelector('main b') != null;
const drawn = () => host.querySelectorAll('b').length;

it('keeps the band over the page while a whole row fits under it, and no longer', () => {
  draw(PAGE - BAND);
  expect([drawn(), inPage()]).toEqual([1, false]);

  draw(PAGE - BAND + 1);
  expect([drawn(), inPage()]).toEqual([1, true]);
  expect(host.querySelector('main')?.dataset.tall).toBe(String(BAND));

  draw(PAGE - BAND);
  expect([drawn(), inPage()]).toEqual([1, false]);
  expect(host.querySelector('main')?.dataset.tall).toBe('0');
});

it('keeps it over a page that covers the one it would move with', () => {
  draw(PAGE);
  expect(inPage()).toBe(true);

  draw(PAGE, { covered: true });
  expect([drawn(), inPage()]).toEqual([1, false]);
});

it('moves the band once, though it is drawn anew where it goes', () => {
  drawnAnew = 0;
  draw(PAGE - BAND + 1);
  expect(drawnAnew).toBe(2);
});

it('keeps it there for a page that asks for nothing, and draws none once online', () => {
  draw(null);
  expect([drawn(), inPage()]).toEqual([1, false]);

  draw(PAGE);
  draw(PAGE, { offline: false });
  expect(drawn()).toBe(0);
  expect(host.querySelector('main')?.dataset.tall).toBe('0');
});
