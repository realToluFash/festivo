// @vitest-environment jsdom
import { type ReactNode, act, useContext, useEffect } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TitleCap } from '../components/Text.tsx';
import {
  BandFirst,
  BandOver,
  UnderBand,
  useBandFitted,
  useBandOver,
  useBandPlace,
  useKeptAsBandGoes,
} from './BandPlace.tsx';

interface Laid {
  onLayout?: (event: { nativeEvent: { layout: { width: number; height: number } } }) => void;
  children?: ReactNode;
}

const PAGE = 583;
const BAND = 290;
const laid = vi.hoisted(() => ({
  os: 'ios',
  keys: false,
  field: null as object | null,
  lay: (_height: number, _width?: number) => undefined as void,
}));

vi.mock('react-native', () => ({
  Keyboard: { isVisible: () => laid.keys },
  Platform: {
    get OS() {
      return laid.os;
    },
  },
  StyleSheet: { create: (styles: unknown) => styles },
  TextInput: { State: { currentlyFocusedInput: () => laid.field } },
  View: ({ onLayout, children }: Laid) => {
    useEffect(() => {
      if (onLayout == null) return;
      laid.lay = (height, width = 375) => onLayout({ nativeEvent: { layout: { width, height } } });
      laid.lay(PAGE);
    }, [onLayout]);

    return <div>{children}</div>;
  },
}));
vi.mock('../components/Text.tsx', async () => ({
  TitleCap: (await import('react')).createContext<number | null>(null),
}));

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(laid, { os: 'ios', keys: false, field: null });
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
  const cap = useContext(TitleCap);
  useEffect(() => {
    drawnAnew += 1;
    onFitted(BAND);
  }, [onFitted]);

  return <b data-cap={cap}>Offline</b>;
}

const page = { offset: { current: 0 }, wentTo: [] as number[] };

function Page({ needs, over = false }: { needs: number | null; over?: boolean }) {
  const band = useBandPlace(needs, over ? 'over' : 'under');
  useKeptAsBandGoes(band, page.offset, (y) => page.wentTo.push(y));

  return (
    <main data-tall={band.tall}>
      <TitleCap.Provider value={43}>
        <BandFirst band={band} above={0} side={0} />
      </TitleCap.Provider>
      <h1>Guests</h1>
    </main>
  );
}

const draw = (
  needs: number | null,
  {
    offline = true,
    covered = false,
    over,
  }: { offline?: boolean; covered?: boolean; over?: number | null } = {},
) =>
  act(() =>
    root.render(
      <UnderBand band={offline ? <Band /> : null} covered={covered}>
        <Page needs={needs} />
        {over !== undefined && <Page needs={over} over />}
      </UnderBand>,
    ),
  );
const pages = () => [...host.querySelectorAll('main')];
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

it('keeps it where what is needed fits exactly, though its parts add up to a hair more', () => {
  draw(PAGE - BAND + 0.001);
  expect(inPage()).toBe(false);
});

it('leaves a page’s own fade out of what is seen', () => {
  function Faded() {
    return (
      <BandOver over={useBandOver(<Band />, { foot: 112 })}>
        <Page needs={PAGE - BAND - 111} />
      </BandOver>
    );
  }
  act(() => root.render(<Faded />));

  expect(inPage()).toBe(true);
});

it('keeps it over a page that covers the one it would move with', () => {
  draw(PAGE);
  expect(inPage()).toBe(true);

  draw(PAGE, { covered: true });
  expect([drawn(), inPage()]).toEqual([1, false]);
});

it('moves it with the page in front alone, and back with the one behind once that has gone', () => {
  const movesWith = () => pages().map((one) => one.querySelector('b') != null);

  draw(PAGE, { covered: true, over: PAGE });
  expect(movesWith()).toEqual([false, true]);
  expect(pages().map((one) => one.dataset.tall)).toEqual(['0', String(BAND)]);

  draw(PAGE, { covered: true, over: 1 });
  expect([drawn(), inPage()]).toEqual([1, false]);

  draw(PAGE);
  expect(movesWith()).toEqual([true]);
});

it('moves the band once, though it is drawn anew where it goes', () => {
  drawnAnew = 0;
  draw(PAGE - BAND + 1);
  expect(drawnAnew).toBe(2);
});

it('draws its words under the same cap where it moves, or another size would move it back', () => {
  draw(PAGE);

  expect(host.querySelector('b')?.dataset.cap).toBeUndefined();
});

it('keeps it there for a page that asks for nothing, and draws none once online', () => {
  draw(null);
  expect([drawn(), inPage()]).toEqual([1, false]);

  draw(PAGE);
  draw(PAGE, { offline: false });
  expect(drawn()).toBe(0);
  expect(host.querySelector('main')?.dataset.tall).toBe('0');
});

describe('the keyboard on Android, which takes its room from the window in Expo Go', () => {
  const KEYS = 300;

  it.each([
    ['is up', { keys: true }],
    ['is on its way for a field', { field: {} }],
  ])('moves no band while it %s', (_, up) => {
    Object.assign(laid, { os: 'android', ...up });
    draw(PAGE - BAND);
    act(() => laid.lay(PAGE - KEYS));
    expect(inPage()).toBe(false);

    act(() => laid.lay(PAGE));
    Object.assign(laid, { keys: false, field: null });
    act(() => laid.lay(PAGE - 1));
    expect(inPage()).toBe(true);
  });

  it('leaves another width to be measured, as after a turn', () => {
    Object.assign(laid, { os: 'android', keys: true });
    draw(PAGE - BAND);
    act(() => laid.lay(PAGE - 1, 667));

    expect(inPage()).toBe(true);
  });
});

describe('what was read once the band has gone, from the page’s scroll or from over it', () => {
  const after = (offset: number, then: () => void, needs = PAGE) => {
    page.wentTo = [];
    page.offset.current = 0;
    draw(needs);
    page.offset.current = offset;
    then();

    return page.wentTo;
  };
  const online = () => draw(PAGE, { offline: false });

  it.each([
    ['stays where it was', BAND + 40, [40]],
    ['is the page’s top where the band was still in sight', BAND - 40, [0]],
    ['needs no move at the top', 0, []],
  ])('%s', (_, offset, wentTo) => {
    expect(after(offset, online)).toEqual(wentTo);
    expect(after(offset, online, PAGE - BAND)).toEqual(wentTo);
  });

  it.each([
    ['both of two pages side by side under it', null, [40, 40]],
    ['the page in front alone where the band moves with it', PAGE, [40]],
  ])('moves %s', (_, over, wentTo) => {
    page.wentTo = [];
    page.offset.current = 0;
    draw(null, { over });
    page.offset.current = BAND + 40;
    draw(null, { over, offline: false });

    expect(page.wentTo).toEqual(wentTo);
  });

  it('needs no move where the band goes back over the page', () => {
    expect(after(BAND + 40, () => draw(PAGE - BAND))).toEqual([]);
  });
});

describe('a band whose words may step down over a page that is typed in (WG-13)', () => {
  const TITLE = 65;
  const steps = { full: 166, small: 101, smaller: <b>Offline, smaller</b> };
  function Typed({ needs, offline = true }: { needs: number | null; offline?: boolean }) {
    const over = useBandOver(offline ? <b>Offline</b> : null, { steps });

    return (
      <BandOver over={over}>
        <Kept needs={needs} />
      </BandOver>
    );
  }
  function Kept({ needs }: { needs: number | null }) {
    const { moving, over, spared } = useBandPlace(needs, 'under', TITLE);

    return (
      <main data-spared={spared} data-over={over}>
        {moving}
      </main>
    );
  }
  const stands = (left: number | null, offline = true) => {
    act(() => root.render(<Typed needs={left == null ? null : PAGE - left} offline={offline} />));
    const main = host.querySelector('main');

    return [
      host.querySelector('b')?.textContent ?? null,
      inPage(),
      main?.dataset.spared,
      Number(main?.dataset.over),
    ];
  };

  it('gives back the height it is drawn at, not the longer words its steps leave room for', () => {
    const Shorter = () => (
      <BandOver over={useBandOver(<Band />, { steps: { ...steps, full: BAND + 36 } })}>
        <Kept needs={null} />
      </BandOver>
    );
    act(() => root.render(<Shorter />));

    expect(Number(host.querySelector('main')?.dataset.over)).toBe(BAND);
  });

  it('is whole while the title has its room too, then steps down, then takes the title’s, then goes', () => {
    expect(stands(166 + TITLE)).toEqual(['Offline', false, 'true', 166]);
    expect(stands(166 + TITLE - 1)).toEqual(['Offline, smaller', false, 'true', 101]);
    expect(stands(101 + TITLE)).toEqual(['Offline, smaller', false, 'true', 101]);
    expect(stands(101 + TITLE - 1)).toEqual(['Offline, smaller', false, 'false', 101]);
    expect(stands(101)).toEqual(['Offline, smaller', false, 'false', 101]);
    expect(stands(100)).toEqual(['Offline, smaller', true, 'false', 0]);
    expect(stands(null)).toEqual(['Offline', false, 'true', 166]);
  });

  it('has the title back once it is online, if there is room for that alone', () => {
    expect(stands(TITLE, false)).toEqual([null, false, 'true', 0]);
    expect(stands(TITLE - 1, false)).toEqual([null, false, 'false', 0]);
  });
});
