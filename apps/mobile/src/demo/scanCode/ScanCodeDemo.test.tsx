// @vitest-environment jsdom
import { type ComponentProps, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type Drawn as Part, shell } from '../addingGuests/drawnForTests.tsx';
import type { Layout } from '../guestList/guestListRules.ts';
import { ScanCodeDemo } from './ScanCodeDemo.tsx';
import { idOf } from './scanCodeSample.ts';
import type { StateKey } from './scanCodeStates.ts';

const heard = vi.hoisted(() => [] as (string | null)[]);
const router = vi.hoisted(() => ({ replace: vi.fn() }));
const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));

vi.mock('react-native', async () => {
  const { Drawn, REACT_NATIVE } = await drawn();
  const flat = (style: unknown): Record<string, unknown> =>
    Array.isArray(style)
      ? Object.assign({}, ...style.map(flat))
      : ((style || {}) as Record<string, unknown>);

  return {
    ...REACT_NATIVE,
    View: (props: ComponentProps<typeof Part>) => (
      <div
        data-top={flat(props.style).top}
        data-side={flat(props.style).height}
        data-under={flat(props.style).marginBottom}
      >
        <Drawn {...props} />
      </div>
    ),
  };
});
vi.mock('react-native-safe-area-context', async () => (await drawn()).SAFE_AREA);
vi.mock('react-native-svg', () => ({ default: () => null, Path: () => null, Rect: () => null }));
vi.mock('expo-router', () => ({ router }));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/Field.tsx', async () => (await drawn()).FIELD);
vi.mock('../../components/ListPicker.tsx', () => ({ ListPicker: () => null }));
vi.mock('../../components/ReadOut.tsx', async () => {
  const { useEffect } = await import('react');

  return {
    useReadOut: (words: string | null, { answer }: { answer?: unknown } = {}) =>
      useEffect(() => void heard.push(words), [words, answer]),
  };
});
vi.mock('../../components/ReplyMark.tsx', async () => ({
  DoorGlyph: () => null,
  MarkSlot: ({ kind }: { kind: string }) => <i data-mark={kind} />,
}));
vi.mock('../../components/Text.tsx', async () => {
  const { createContext } = await import('react');

  return { Text: (await drawn()).Drawn, TitleCap: createContext(null) };
});
vi.mock('../../components/Title.tsx', async () => (await drawn()).TITLE);
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: () => undefined,
  useScreenReaderOn: () => false,
}));
vi.mock('../../components/settingsShell.ts', async () => (await drawn()).SHELL);
vi.mock('../DemoScreen.tsx', () => ({ goBack: () => undefined }));
vi.mock('../Welcome.tsx', () => ({ useCoverStatusBar: () => undefined }));
vi.mock('../WholeLine.tsx', async () => (await drawn()).WHOLE_LINE);
vi.mock('../addingGuests/AddingGuestsSent.tsx', () => ({ Turning: () => null }));
vi.mock('../automaticMessages/AutomaticParts.tsx', async () => (await drawn()).AUTOMATIC);
vi.mock('../coverEditor/CoverEditorKit.tsx', async () => (await drawn()).KIT);
vi.mock('../doorCode/DoorQr.tsx', () => ({
  DoorQr: ({ code }: { code: string }) => <i data-code={code} />,
}));
vi.mock('../overviewStages/EventNamed.tsx', () => ({ EventNamed: () => null }));
vi.mock('../overviewStages/StageMarks.tsx', async () => ({
  ...(await drawn()).MARKS,
  JewelDisc: () => null,
}));
vi.mock('../overviewStages/StageToast.tsx', () => ({
  StageToast: ({ words }: { words: string }) => <p data-testid="toast">{words}</p>,
}));
vi.mock('../writeToGuests/WriteLayer.tsx', () => ({ useWholeWindow: () => shell.window }));

const CLEAR = 16;
const LAYOUTS = ['phone', 'portrait', 'landscape'] as const satisfies readonly Layout[];
const WINDOW: Record<Layout, { width: number; height: number }> = {
  phone: { width: 375, height: 667 },
  portrait: { width: 834, height: 1194 },
  landscape: { width: 1194, height: 834 },
};
/** Down the head on a phone, at the overlay's own top on an upright iPad, down the column beside the camera. */
const DOWN: Record<Layout, number> = { phone: 74, portrait: 0, landscape: 176 };
const HEAD: Record<Layout, number> = { phone: 58, portrait: 92, landscape: 0 };

let host: HTMLElement;
let root: Root;

const find = (id: string) => host.querySelector(`[data-testid="${id}"]`);
const seen = (id: string) => {
  const part = find(id);

  return part != null && part.closest('[data-unseen="true"]') == null;
};
const press = (part: Element | string | null) =>
  act(() => {
    const at = typeof part === 'string' ? find(part) : part;
    if (at == null) throw new Error(`Nothing to press: ${String(part)}`);
    at.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
const settle = () => vi.setSystemTime(Date.now() + 2000);
const nextCode = () => press('scan.demo.next');
const topOf = (id: string) => Number(find(id)?.parentElement?.dataset['top']);
const placeEnd = (tall: number) => HEAD[shell.layout] + DOWN[shell.layout] + tall;
const count = () => find('scan.count')?.getAttribute('aria-label');
const arrivedOn = () => [...host.querySelectorAll('[data-testid^="scan.arrived."]')].length;

function standsAs(layout: Layout) {
  shell.layout = layout;
  shell.window = WINDOW[layout];
  shell.down = { 'scan.place': DOWN[layout] };
}

function noticeIs(tall: number) {
  shell.tall = { 'scan.place': 0, 'scan.notice': tall, 'scan.reserve': tall };
}

const draw = (state: StateKey, language: 'en' | 'es' | 'fr' | 'pt' = 'en') =>
  act(() => root.render(<ScanCodeDemo key={state} state={state} language={language} />));

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  heard.length = 0;
  router.replace.mockClear();
  standsAs('phone');
  noticeIs(190);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  shell.tall = {};
  shell.room = 0;
  shell.down = {};
  shell.stacked = false;
  vi.useRealTimers();
});

describe.each(LAYOUTS)('the erased-guest notice keeps one place, %s', (layout) => {
  beforeEach(() => standsAs(layout));

  it.each(['offline-ready', 'offline-party', 'erased', 'erased-party', 'got-it', 'party'] as const)(
    'no result stands in it: %s',
    (state) => {
      draw(state);
      const most = Number(find('scan.result')?.getAttribute('data-most') ?? 0);

      expect(WINDOW[layout].height - most).toBeGreaterThanOrEqual(placeEnd(190) + CLEAR);
      expect(find('scan.result')?.querySelector('[data-testid="scan.erased"]') ?? null).toBeNull();
    },
  );

  it('and nothing takes it after Got it, with a result open or without', () => {
    for (const state of ['erased', 'erased-party'] as const) {
      draw(state);
      const before = find('scan.result')?.getAttribute('data-most');
      expect(seen('scan.erased')).toBe(true);
      press('scan.erased.gotIt');
      expect(seen('scan.erased')).toBe(false);
      expect(seen('scan.erased.gotIt')).toBe(false);
      expect(find('scan.reserve')?.getAttribute('data-pointers')).toBe('none');
      expect(find('scan.place')?.textContent).toBe(find('scan.reserve')?.textContent);
      expect(find('scan.result')?.getAttribute('data-most')).toBe(before);
      act(() => root.render(null));
    }
  });
});

it('beside the camera the tallest result ends at the column’s foot, with the notice up and after', () => {
  standsAs('landscape');
  noticeIs(260);
  draw('erased-party');
  const { paddingBottom, gap } = { paddingBottom: 20, gap: 12 };
  const under = () => Number(find('scan.place')?.parentElement?.dataset['under'] ?? 0);
  const starts = (tall: number) => DOWN.landscape + tall + under() + gap;
  const ends = (tall: number) =>
    starts(tall) + Number(find('scan.result')?.getAttribute('data-most')) + paddingBottom;

  expect(ends(260)).toBeLessThanOrEqual(WINDOW.landscape.height);
  press('scan.erased.gotIt');
  expect(ends(0)).toBeLessThanOrEqual(WINDOW.landscape.height);
});

it('no open result grows into it at the accessibility text sizes either', () => {
  shell.stacked = true;
  shell.tall = { 'scan.region': 340, 'scan.notice': 240 };
  draw('erased-party');
  const clear = () => WINDOW.phone.height - Number(find('scan.result')?.getAttribute('data-most'));
  expect(clear()).toBe(340 + CLEAR);
  settle();
  shell.tall = { 'scan.region': 100 };
  press('scan.erased.gotIt');

  expect(seen('scan.erased')).toBe(false);
  expect(clear()).toBe(340 + CLEAR);
});

describe('the brackets start 16 points under the notice’s end', () => {
  it.each([190, 251, 300])('on a phone, however tall it is: %i', (tall) => {
    noticeIs(tall);
    draw('erased');

    expect(topOf('scan.finder')).toBe(placeEnd(tall) + CLEAR);
  });

  it('and the phone it reads moves with them', () => {
    draw('erased');
    const held = find('scan.camera')?.querySelector('[data-code]')?.closest('[data-top]');

    expect(Number((held as HTMLElement | null)?.dataset['top'])).toBe(topOf('scan.finder'));
  });

  it('they go back once it is gone', () => {
    draw('erased');
    press('scan.erased.gotIt');

    expect(topOf('scan.finder')).toBeLessThan(placeEnd(190));
  });

  it('at the accessibility text sizes too, where the head ends with the notice', () => {
    shell.stacked = true;
    shell.tall = { 'scan.region': 340, 'scan.notice': 240 };
    draw('erased');

    expect(topOf('scan.finder')).toBe(340 + CLEAR);
    expect(find('scan.result')).toBeNull();
  });

  it('on an upright iPad a tall one sends them down, and a short one leaves them', () => {
    standsAs('portrait');
    draw('erased');
    const rest = topOf('scan.finder');
    act(() => root.render(null));
    noticeIs(420);
    draw('erased');

    expect(rest).toBeGreaterThan(placeEnd(190) + CLEAR);
    expect(topOf('scan.finder')).toBe(placeEnd(420) + CLEAR);
  });
});

describe.each(LAYOUTS)('a press stays where it began, %s', (layout) => {
  beforeEach(() => standsAs(layout));

  const CODES = [
    ['a guest', 0, 'musa'],
    ['a longer party', 1, 'adebayo'],
    ['an unknown code', 2, null],
  ] as const;

  it.each(CODES)('a tap landing just after a code is read does nothing: %s', (_, codes, who) => {
    draw('ready');
    for (let read = 0; read < codes; read += 1) {
      nextCode();
      settle();
      press('scan.next');
      settle();
    }
    const before = count();
    nextCode();
    press('scan.next');
    host.querySelectorAll('[data-testid^="scan.checkIn."]').forEach(press);
    if (who == null) press('scan.search');

    expect(find('scan.result')).not.toBeNull();
    expect(find('toast')).toBeNull();
    expect(count()).toBe(before);
    expect(arrivedOn()).toBe(0);

    settle();
    if (who === 'musa') press(`scan.checkIn.${idOf(who)}`);
    expect(arrivedOn()).toBe(who === 'musa' ? 1 : 0);
    settle();
    press('scan.next');
    expect(find('scan.result')).toBeNull();
  });

  it('a tap on Got it held as a code is read leaves the party alone', () => {
    draw('erased');
    settle();
    const held = find('scan.erased.gotIt');
    nextCode();
    press(held);
    host.querySelectorAll('[data-testid^="scan.checkIn."]').forEach(press);
    press('scan.next');

    expect(seen('scan.erased')).toBe(false);
    expect(find('scan.result')).not.toBeNull();
    expect(arrivedOn()).toBe(0);
  });

  it('a second tap on Got it does not check in whoever moved up under it', () => {
    draw('erased-party');
    settle();
    const before = count();
    press('scan.erased.gotIt');
    const under = [...host.querySelectorAll('[data-testid^="scan.checkIn."]')];
    under.forEach(press);

    expect(under).not.toHaveLength(0);
    expect(seen('scan.erased')).toBe(false);
    expect(count()).toBe(before);

    settle();
    press(under[0] ?? null);
    expect(count()).not.toBe(before);
  });

  it('a press held on Undo is dropped once another device has recorded them', () => {
    draw('offline-first');
    settle();
    const held = find(`scan.undo.${idOf('anjali')}`);
    nextCode();
    settle();
    press(held);

    expect(find(`scan.undo.${idOf('anjali')}`)).toBeNull();
    expect(find(`scan.checkIn.${idOf('anjali')}`)).toBeNull();
    expect(count()).toContain('262');
  });

  it('a double tap on Check in counts one arrival, and Undo is not under it', () => {
    draw('guest');
    settle();
    const checkIn = find(`scan.checkIn.${idOf('musa')}`);
    expect(find(`scan.undo.${idOf('musa')}`)).toBeNull();
    press(checkIn);
    press(checkIn);

    expect(count()).toContain('249');
    expect(
      find(`scan.act.${idOf('musa')}`)?.querySelector('[data-testid^="scan.undo."]'),
    ).toBeNull();
    expect(seen(`scan.checkIn.${idOf('musa')}`)).toBe(false);
  });
});

it('keeps the result, the arrival and its Undo through every turn and a lost connection', () => {
  draw('guest');
  settle();
  press(`scan.checkIn.${idOf('musa')}`);
  for (const layout of [...LAYOUTS, 'phone'] as const) {
    standsAs(layout);
    draw('guest');
    expect(find('scan.result')?.textContent).toContain('Alhaji Musa Bello');
    expect(find(`scan.arrived.${idOf('musa')}`)).not.toBeNull();
    expect(find(`scan.undo.${idOf('musa')}`)).not.toBeNull();
    expect(count()).toContain('249');
  }
});

it('keeps an open result as the connection goes and comes back', () => {
  draw('ready');
  for (const _ of [1, 2, 3]) {
    nextCode();
    settle();
    if (_ < 3) press('scan.next');
    settle();
  }
  const words = find('scan.result')?.textContent;
  nextCode();

  expect(seen('scan.offline')).toBe(true);
  expect(find('scan.result')?.textContent).toBe(words);
});

describe.each(LAYOUTS)('offline and back, %s', (layout) => {
  beforeEach(() => standsAs(layout));

  it('corrects the count, and says why an arrival was refused', () => {
    draw('offline-closed');
    expect(count()).toContain('262');
    expect(find('scan.offline')?.textContent).toContain('3 arrivals waiting to sync');
    settle();
    nextCode();

    expect(count()).toContain('261');
    expect(find('scan.offline')).toBeNull();
    expect(find('scan.refused')?.textContent).toContain('Check-in was closed when you marked');
    expect(heard.at(-1)).toContain('Arrival not recorded');
  });

  it('stays offline once the result a refusal belongs to is closed', () => {
    draw('offline-closed');
    settle();
    press('scan.next');
    settle();
    nextCode();

    expect(seen('scan.offline')).toBe(true);
    expect(count()).toContain('262');
    expect(find('scan.result')?.textContent).toContain('Alhaji Musa Bello');
  });

  it('names nobody for an erased guest, and counts a second refusal in the same notice', () => {
    draw('offline-party');
    settle();
    nextCode();
    expect(count()).toContain('261');
    expect(find('scan.erased')?.textContent).toContain('1 offline arrival was not recorded');
    expect(heard.at(-1)).not.toContain('Anjali');
    settle();
    nextCode();

    expect(count()).toContain('260');
    expect(host.querySelectorAll('[data-testid="scan.erased"]')).toHaveLength(1);
    expect(find('scan.erased')?.textContent).toContain('2 offline arrivals were not recorded');
    expect(find('scan.result')?.textContent).toContain('Jamal Idris');
  });

  it('has one way out once access ended, with what was never confirmed', () => {
    draw('ended');

    expect(find('scan.unsynced')?.textContent).toContain('3 offline arrivals');
    expect(find('scan.back')).toBeNull();
    expect(find('scan.demo.next')).toBeNull();
    press('scan.leave');
    expect(router.replace).toHaveBeenCalledExactlyOnceWith('/demo/events');
  });
});

it.each(['en', 'es', 'fr', 'pt'] as const)(
  'leaves no word without its translation: %s',
  (language) => {
    draw('offline-closed', language);
    nextCode();

    expect(host.textContent).not.toMatch(/checkIn\.|eventsScreen\.|todayScreen\./);
  },
);

it('marks an arrival with a green door of its own, and nobody before it', () => {
  draw('guest');
  expect(find('scan.mark.arrived')).toBeNull();
  draw('arrived');
  expect(find('scan.mark.arrived')).not.toBeNull();
});

it('gives what stands in for the scanner the notice’s place while no notice is up', () => {
  draw('camera-refused');
  const alone = Number((find('scan.result') as HTMLElement).dataset['most']);
  draw('guest');
  const opened = Number((find('scan.result') as HTMLElement).dataset['most']);

  expect(alone - opened).toBe(190);
});

it.each(['guest', 'camera-refused'] as const)(
  'keeps a result in sight on a phone on its side, and as tall as it was once back: %s',
  (state) => {
    const most = () => Number((find('scan.result') as HTMLElement).dataset['most']);
    draw(state);
    const upright = most();
    shell.window = { width: 667, height: 375 };
    shell.tall = { ...shell.tall, 'scan.region': 138 };
    draw(state);
    const turned = most();
    standsAs('phone');
    draw(state);

    expect(turned).toBe(221);
    expect(most()).toBe(upright);
  },
);

it('gives the count’s room to the notice on a phone on its side, and scrolls the count after it', () => {
  const under = () => find('scan.stackedUnder');
  for (const state of ['erased', 'erased-party'] as const) {
    shell.window = { width: 667, height: 375 };
    shell.down = { 'scan.stackedTop': 0 };
    shell.tall = { 'scan.stackedTop': 50, 'scan.notice': 72, 'scan.region': 132 };
    draw(state);
    const [notice, counted] = [find('scan.erased.gotIt'), find('scan.count')];

    expect(under()?.contains(notice)).toBe(true);
    expect(under()?.contains(counted)).toBe(true);
    expect(notice?.compareDocumentPosition(counted as Element)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(Number(find('scan.region')?.getAttribute('data-most'))).toBe(50 + 10 + 72);
    act(() => root.render(null));
  }
});

it('stands a scanned result as tall as its link does, once the hint has left the region', () => {
  const most = () => Number(find('scan.result')?.getAttribute('data-most'));
  shell.window = { width: 852, height: 393 };
  shell.tall = { 'scan.region': 156 };
  draw('ready');
  shell.tall = { 'scan.region': 125 };
  nextCode();
  const scanned = most();
  act(() => root.render(null));
  draw('guest');

  expect(scanned).toBe(252);
  expect(most()).toBe(scanned);
});

it('scrolls its buttons with what they are about on a phone on its side, however tall it is', () => {
  const inBody = () => find('scan.result.body')?.contains(find('scan.next'));
  draw('unknown');
  expect(inBody()).toBe(false);
  shell.window = { width: 852, height: 393 };
  shell.tall = { ...shell.tall, 'scan.region': 125 };
  draw('unknown');

  expect(inBody()).toBe(true);
});

it('gives an arrival its own height, so larger text never cuts its time', () => {
  draw('arrived');
  const [arrived] = host.querySelectorAll<HTMLElement>('[data-testid^="scan.arrived."]');
  const under = arrived
    ?.closest('[data-testid^="scan.act."]')
    ?.querySelector<HTMLElement>('[data-unseen="true"]');

  expect(arrived?.dataset['position']).toBeUndefined();
  expect(under?.dataset['position']).toBe('absolute');
});

it('measures the button behind an arrival in the row’s own room, not in the arrival’s', () => {
  shell.room = 300;
  draw('arrived');
  const button = find(`scan.checkIn.${idOf('musa')}`);

  expect(button?.closest<HTMLElement>('[data-unseen="true"]')?.dataset['wide']).toBe('260');
});

it('gives the end of access the whole column beside the camera at the largest text', () => {
  standsAs('landscape');
  shell.stacked = true;
  const most = (state: StateKey) => {
    draw(state);

    return Number((find('scan.result') as HTMLElement).dataset['most']);
  };

  expect(most('guest')).toBeLessThan(WINDOW.landscape.height * 0.6);
  expect(most('ended')).toBeGreaterThan(WINDOW.landscape.height * 0.9);
});
