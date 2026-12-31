// @vitest-environment jsdom
import { type ComponentProps, type ReactNode, act, useRef } from 'react';
import { Platform, type TextInputInstance } from 'react-native';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { moveScreenReaderFocus, moveTabletKeys } from '../../components/screenReaderFocus.ts';
import { shell } from '../addingGuests/drawnForTests.tsx';
import { BandOver, useBandOver } from '../BandPlace.tsx';
import type { Band } from '../guestList/GuestListFrame.tsx';
import { ListSpeech } from '../guestList/GuestListSpeech.tsx';
import { Composer } from './WriteComposer.tsx';
import type { SheetBar } from './WriteParts.tsx';
import { SpeechProvider } from './WriteSpeech.tsx';
import type { Held } from './useTriesAgain.ts';
import { STARTS } from './writeStates.ts';
import type { Language } from './writeWords.ts';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));
const keys = vi.hoisted(() => ({ cover: 0 }));
const typing = vi.hoisted(() => ({ field: null as object | null }));

vi.mock('react-native', async () => ({
  ...(await drawn()).REACT_NATIVE,
  TextInput: { State: { currentlyFocusedInput: () => typing.field } },
}));
vi.mock('react-native-safe-area-context', async () => (await drawn()).SAFE_AREA);
vi.mock('../../components/Field.tsx', async () => (await drawn()).FIELD);
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/MessageMarks.tsx', () => ({ MessageGlyph: () => null }));
vi.mock('../../components/ReadOut.tsx', () => ({ readOut: vi.fn(), useReadOut: () => undefined }));
vi.mock('../../components/Screen.tsx', async () => (await drawn()).SCREEN);
vi.mock('../../components/Text.tsx', async () => ({
  TitleCap: (await import('react')).createContext(null),
}));
vi.mock('../../components/focusedFieldInSight.ts', () => ({
  useFocusedFieldInSight: () => ({
    hold: () => undefined,
    resized: () => undefined,
    scrolled: () => undefined,
    touched: () => undefined,
    dragged: () => undefined,
    glided: () => undefined,
  }),
}));
vi.mock('../../components/keyboardWatch.ts', () => ({
  putKeysAway: () => undefined,
  useKeysUp: () => keys.cover > 0,
  useWindowKeysCover: () => keys.cover,
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: vi.fn(),
  moveTabletKeys: vi.fn(),
  screenReaderHolds: () => Promise.resolve(false),
  useScreenReaderOn: () => shell.reader,
}));
vi.mock('../../components/settingsShell.ts', async () => (await drawn()).SHELL);
vi.mock('../coverEditor/CoverEditorKit.tsx', async () => ({
  ...(await drawn()).KIT,
  FieldBox: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../../motion.ts', () => ({ glide: () => undefined }));
vi.mock('../FieldHint.tsx', () => ({ FieldHint: () => null }));
vi.mock('../Behind.tsx', () => import('../behindForTests.tsx'));
vi.mock('../SteadyWords.tsx', () => ({ SteadyWords: () => null }));
vi.mock('../WholeLine.tsx', async () => (await drawn()).WHOLE_LINE);
vi.mock('../overviewStages/StageMarks.tsx', async () => (await drawn()).MARKS);
vi.mock('../guestList/GuestListFrame.tsx', async () => {
  const { useEffect } = await import('react');

  return {
    Band: ({
      asOf,
      status,
      laterStatus,
      statusRef,
      retryRef,
      held,
      busy = false,
      onRetry,
    }: ComponentProps<typeof Band>) => {
      const laid = held?.onLayout as ((event: object) => void) | undefined;
      useEffect(() => {
        laid?.({ nativeEvent: { layout: { y: 98, height: 51 } } });
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);

      return (
        <>
          <p ref={statusRef as ComponentProps<'p'>['ref']}>{asOf}</p>
          <em data-testid="status" data-later={laterStatus}>
            {status}
          </em>
          <button
            ref={retryRef as ComponentProps<'button'>['ref']}
            data-testid="again"
            data-busy={busy}
            data-touch={held?.pointerEvents}
            onClick={onRetry}
          />
        </>
      );
    },
  };
});
vi.mock('./WriteEvent.tsx', () => ({ EventLine: () => null }));
vi.mock('./WriteField.tsx', () => ({
  MessageField: () => null,
  FIELD_BLANK: 4,
  lineOf: (size: number) => size * 1.5,
  tokenNames: () => ({}),
  tokenRuns: (text: string) => text,
}));
vi.mock('./WritePreview.tsx', () => ({ MessagePreview: () => null }));
vi.mock('./WriteParts.tsx', async (actual) => ({
  ...((await actual()) as object),
  SheetBar: ({ title, titled = true, middle, end }: ComponentProps<typeof SheetBar>) => (
    <div>
      {titled && <h2 data-testid="in bar">{title}</h2>}
      {middle}
      {end}
    </div>
  ),
}));

const EARLIER = '2026-10-23T23:58';
const LARGEST = 3.118;
/** What the box keeps over the keyboard at the largest text: its bar, two lines, its tools and two rules. */
const KEPT = 67 + 102 + 56 + 2;
const TITLE = 65;
const FULL = 166;
const SMALL = 101;
const NOBODY: Held = { keys: false, reader: false };
const again = vi.fn();
/** How far over the window's foot the box ends. */
const under = { box: 0 };

let host: HTMLElement;
let root: Root;

interface Drawing {
  asOf?: string | null;
  busy?: boolean;
  still?: boolean;
  language?: Language;
  held?: Held;
  /** How tall the band is over the page at its smaller size. */
  small?: number;
  /** What is in the message, where it is not what it began with. */
  wire?: string;
  most?: number | null;
}

function Page({
  asOf = EARLIER,
  busy = false,
  still = false,
  language = 'en',
  held = NOBODY,
  small = SMALL,
  wire,
  most = null,
}: Drawing) {
  const { flow } = STARTS['typing-offline']();
  const none = useRef(null);
  const body = useRef({ isFocused: () => true } as unknown as TextInputInstance);
  const caret = useRef({ at: 0, next: null });
  const over = useBandOver(asOf == null ? null : <i data-testid="band">whole</i>, {
    steps: { full: FULL, small, smaller: <i data-testid="band">smaller</i> },
  });

  return (
    <SpeechProvider language={language}>
      <ListSpeech language={language}>
        <BandOver over={over}>
          <Composer
            flow={wire == null ? flow : { ...flow, written: { ...flow.written, wire } }}
            act={() => undefined}
            asOf={asOf}
            retry={{ again, busy, still, held }}
            typing={false}
            most={most}
            chipRef={none}
            toRef={none}
            insertRef={none}
            whenRef={none}
            sendRef={none}
            asRef={none}
            bodyRef={body}
            caretRef={caret}
            titleRef={none}
            onClose={() => undefined}
          />
        </BandOver>
      </ListSpeech>
    </SpeechProvider>
  );
}

const draw = (page: Drawing = {}) => act(() => root.render(<Page {...page} />));
/** The pane with `left` more than the box keeps, and what stands in it. */
const typed = (left: number, page: Drawing = {}) => {
  shell.tall['demo.bandRoom'] = KEPT + keys.cover + left;
  draw(page);

  return stands();
};
const find = (testID: string) => host.querySelector<HTMLElement>(`[data-testid="${testID}"]`);
const titleStands = (row: HTMLElement | null) =>
  row == null ? 'in the bar' : row.dataset.wide == null ? 'shown' : 'heard';
const stands = () => ({
  over: find('band')?.textContent ?? null,
  inPage: find('demo.write.band') != null,
  title: titleStands(find('demo.write.titled')),
});
const body = () => {
  const view = find('demo.write.composer.body');
  if (view == null) throw new Error('the box is not drawn');

  return view;
};
const scrollTo = (y: number) =>
  act(() => {
    body().scrollTop = y;
    body().dispatchEvent(new Event('scroll'));
  });

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.mocked(moveScreenReaderFocus).mockClear();
  vi.mocked(moveTabletKeys).mockClear();
  again.mockClear();
  Object.assign(HTMLElement.prototype, {
    measureInWindow(this: HTMLElement, tell: (...box: number[]) => void) {
      tell(0, 0, 630, shell.window.height - under.box);
    },
  });
  Object.assign(shell, {
    layout: 'landscape',
    window: { width: 1210, height: 834 },
    textScale: LARGEST,
    body: { room: 186, content: 1200 },
    wentTo: [],
    tall: {
      'demo.write.bar': 67,
      'demo.write.tools': 0,
      'demo.write.preview': 56,
      'demo.write.titled.laid': TITLE,
      'demo.write.band': 158,
    },
    down: { 'demo.write.band': 0, 'demo.write.preview': 0 },
  });
  under.box = 0;
  typing.field = null;
  keys.cover = 427;
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  Object.assign(shell, {
    reader: false,
    bottom: 0,
    layout: 'phone',
    window: { width: 375, height: 812 },
    textScale: 1,
    body: { room: 0, content: 0 },
    tall: {},
    down: {},
  });
  Object.assign(Platform, { OS: 'ios' });
  Reflect.deleteProperty(HTMLElement.prototype, 'measureInWindow');
  vi.unstubAllGlobals();
});

describe('what a new message keeps over the keyboard, offline at the largest text (WG-13)', () => {
  it('gives up the title first and then the band, by what fits and by no text size', () => {
    expect(typed(FULL + TITLE)).toEqual({ over: 'whole', inPage: false, title: 'shown' });
    expect(typed(SMALL + TITLE)).toEqual({ over: 'smaller', inPage: false, title: 'shown' });
    expect(typed(SMALL + TITLE - 1)).toEqual({ over: 'smaller', inPage: false, title: 'heard' });
    expect(typed(SMALL)).toEqual({ over: 'smaller', inPage: false, title: 'heard' });
    expect(typed(SMALL - 1)).toEqual({ over: null, inPage: true, title: 'heard' });
  });

  it('has the heading for a screen reader whether it is shown or not', () => {
    for (const left of [FULL + TITLE, 0]) {
      typed(left);

      expect(find('demo.write.titled')?.textContent).toBe('New message');
    }
  });

  it('is measured again with another keyboard, and as the keyboard goes', () => {
    typed(SMALL - 1);
    keys.cover -= 1;
    draw();
    expect(stands().inPage).toBe(false);
    keys.cover += 1;
    draw();
    expect(stands().inPage).toBe(true);
    keys.cover = 0;
    draw();

    expect(stands()).toEqual({ over: 'whole', inPage: false, title: 'shown' });
  });

  it('is measured again after a turn', () => {
    typed(SMALL - 1);
    shell.layout = 'portrait';

    expect(typed(FULL + TITLE)).toEqual({ over: 'whole', inPage: false, title: 'shown' });
  });

  it('counts what is under the box in the window it is in, though the keyboard was up before', () => {
    under.box = 21;
    shell.tall['demo.write.composer'] = 716;
    expect(typed(SMALL - 21).inPage).toBe(false);
    expect(typed(SMALL - 22).inPage).toBe(true);
    under.box = 0;
    shell.tall['demo.write.composer'] = 1024;
    shell.window = { width: 834, height: 1194 };
    shell.layout = 'portrait';

    expect(typed(SMALL - 1).inPage).toBe(true);
    expect(typed(SMALL).inPage).toBe(false);
  });

  it('leaves the keyboard’s room once, where the window ends at its top and it counts as the foot too', () => {
    const lifts = () =>
      ['composer', 'tools'].map((part) => find(`demo.write.${part}`)?.dataset['lift']);
    under.box = 33;
    shell.tall['demo.write.composer'] = 678;
    shell.bottom = 32;
    keys.cover = 0;
    draw();
    expect(lifts()).toEqual(['0', '32']);
    keys.cover = 328;
    shell.bottom = 328;
    under.box = 329;
    shell.tall['demo.write.composer'] = 382;
    draw();
    expect(lifts()).toEqual(['0', '0']);
    under.box = 320;
    shell.tall['demo.write.composer'] = 391;
    draw();

    expect(lifts()).toEqual(['8', '0']);
  });

  it.each([
    ['the keys are said to be up first', [427, 427]],
    ['its shorter window is laid first', [0, 427]],
  ])('counts the keys that shorten Android’s window, when %s', (_, [atLayout = 0, after = 0]) => {
    typing.field = {};
    Object.assign(Platform, { OS: 'android' });
    // The stand-in's screen is this tall, and Android's window is counted from it.
    shell.window = { width: 1210, height: 812 };
    const room = KEPT + 427 + SMALL;
    keys.cover = 0;
    Object.assign(shell.tall, { 'demo.bandRoom': room - 1, 'demo.write.composer': 812 });
    draw();
    keys.cover = atLayout;
    under.box = 427;
    shell.tall['demo.write.composer'] = 385;
    draw();
    keys.cover = after;
    draw();
    expect(stands().inPage).toBe(true);
    shell.tall['demo.bandRoom'] = room;
    draw();

    expect(stands().inPage).toBe(false);
  });

  it('keeps the band in the page as the keys are said to be up, where it left before they were', () => {
    typing.field = {};
    Object.assign(Platform, { OS: 'android' });
    shell.window = { width: 1210, height: 812 };
    keys.cover = 0;
    Object.assign(shell.tall, {
      'demo.bandRoom': KEPT + 427 + SMALL - 1,
      'demo.write.composer': 812,
    });
    draw();
    expect(stands().inPage).toBe(false);
    under.box = 427;
    shell.bottom = 427;
    shell.tall['demo.write.composer'] = 385;
    draw();
    expect(stands().inPage).toBe(true);
    shell.tall['demo.write.composer'] = 385 + SMALL;
    draw();
    keys.cover = 427;
    draw();

    expect(stands().inPage).toBe(true);
  });

  it('says who it goes to over the message only where the title has its room too', () => {
    shell.reader = true;
    typed(SMALL + TITLE);
    expect(find('demo.write.bar.who')).not.toBeNull();
    typed(SMALL + TITLE - 1);

    expect(find('demo.write.bar.who')).toBeNull();
  });

  it('gives the title the row the band leaves as Try again works, so that Send stays', () => {
    typed(TITLE);
    expect(stands().title).toBe('heard');
    draw({ asOf: null });

    expect(stands()).toEqual({ over: null, inPage: false, title: 'shown' });
  });

  it.each([
    ['at the usual text size', {}, { textScale: 1 }],
    ['on a phone', {}, { layout: 'phone' }],
    ['with the connection there all along', { asOf: null }, {}],
  ])('leaves the title in the bar and the page to its rows %s', (_, page, now) => {
    Object.assign(shell, now);
    typed(FULL + TITLE, page);

    expect([find('in bar')?.textContent, find('demo.write.titled')]).toEqual(['New message', null]);
  });
});

describe('the way back to a band that is out of view (WG-13)', () => {
  const way = () => find('demo.write.toBand');

  it('stands only once none of the band is in sight, and goes as it comes back', () => {
    typed(0);
    expect(way()).toBeNull();
    scrollTo(150);
    expect(way()).toBeNull();
    scrollTo(158);
    expect(way()?.textContent).toBe('Offline');
    scrollTo(0);

    expect(way()).toBeNull();
  });

  it('is not there for a band over the page', () => {
    typed(SMALL);
    scrollTo(400);

    expect(way()).toBeNull();
  });

  it('takes the page to its top and a screen reader to what the band says', () => {
    vi.useFakeTimers();
    typed(0);
    scrollTo(400);
    shell.wentTo = [];
    act(() => way()?.click());
    act(() => vi.advanceTimersByTime(10));
    vi.useRealTimers();

    expect(shell.wentTo).toEqual([0]);
    const [[status] = []] = vi.mocked(moveScreenReaderFocus).mock.calls;
    expect((status as unknown as HTMLElement).textContent).toBe(EARLIER);
    expect(moveTabletKeys).not.toHaveBeenCalled();
  });

  it.each([
    ['ios', () => find('again')],
    ['android', () => find('status')?.previousElementSibling],
  ] as const)('takes a keyboard that pressed it to the band as well, %s', (os, to) => {
    vi.useFakeTimers();
    const was = Platform.OS;
    Object.assign(Platform, { OS: os });
    typed(0);
    scrollTo(400);
    act(() => way()?.dispatchEvent(new FocusEvent('focusin', { bubbles: true })));
    act(() => way()?.click());
    act(() => vi.advanceTimersByTime(10));
    vi.useRealTimers();
    Object.assign(Platform, { OS: was });

    expect(vi.mocked(moveTabletKeys).mock.calls).toEqual([[to()]]);
    expect(to()).toBeTruthy();
  });

  it.each([
    ['en', 'Offline', 'Offline, as of Friday 23 Oct at 23:58', 'Goes to the offline banner.'],
    [
      'es',
      'Sin conexión',
      'Sin conexión. Actualizado: viernes, 23 oct, 23:58',
      'Va al aviso de falta de conexión.',
    ],
    [
      'fr',
      'Hors ligne',
      'Hors ligne, mis à jour le vendredi 23 oct. à 23:58',
      'Accède au bandeau hors ligne.',
    ],
    [
      'pt',
      'Sem ligação',
      'Sem ligação. Atualizado: sexta-feira, 23/10, 23:58',
      'Vai para o aviso de falta de ligação.',
    ],
  ] as const)('is the band’s first words, heard with its time and where it goes, %s', (...said) => {
    const [language, shown, name, hint] = said;
    typed(0, { language });
    scrollTo(400);

    expect(way()?.textContent).toBe(shown);
    expect(way()?.getAttribute('aria-label')).toBe(name);
    expect(way()?.getAttribute('aria-description')).toBe(hint);
  });
});

describe('Try again of a band that is in the page (WG-13)', () => {
  const retry = () => find('again');

  it('takes no press while the page’s edge cuts it, and is busy while a try is out', () => {
    typed(0);
    expect(retry()?.dataset.touch).toBe('auto');
    act(() => retry()?.click());
    expect(again).toHaveBeenCalledTimes(1);
    scrollTo(40);
    expect(retry()?.dataset.touch).toBe('none');
    act(() => retry()?.click());
    expect(again).toHaveBeenCalledTimes(1);
    expect(shell.wentTo.at(-1)).toBe(0);
    draw({ busy: true });

    expect(retry()?.dataset.busy).toBe('true');
  });

  it.each([
    ['en', 'Still offline'],
    ['es', 'Sigue sin conexión'],
    ['fr', 'Toujours hors ligne'],
    ['pt', 'Continua sem ligação'],
  ] as const)('leaves its outcome in the band until the next try, %s', (language, words) => {
    typed(0, { language });
    expect(find('status')?.textContent).toBe('');
    expect(find('status')?.dataset.later).toBe(words);
    draw({ language, still: true });
    expect(find('status')?.textContent).toBe(words);
    draw({ language, busy: true });

    expect(find('status')?.textContent).toBe('');
  });

  it('stays in sight as a failed try makes it taller, with focus on the same Try again', () => {
    typed(0);
    scrollTo(4);
    const pressed = retry();
    act(() => pressed?.focus());
    shell.wentTo = [];
    draw({ busy: true });
    shell.tall['demo.write.band'] = 194;
    draw({ still: true });

    expect(find('status')?.textContent).toBe('Still offline');
    expect(shell.wentTo).toEqual([]);
    expect(document.activeElement).toBe(pressed);
  });

  it('leaves what is read where it is as a failed try makes the band over it taller', () => {
    typed(0);
    scrollTo(400);
    shell.wentTo = [];
    shell.tall['demo.write.band'] = 194;
    draw({ still: true });

    expect(shell.wentTo).toEqual([436]);
  });

  it('is no taller than the pane a taller band leaves it, where it is told how tall that is', () => {
    typed(0);
    expect(find('demo.write.composer')?.dataset.most).toBeUndefined();
    draw({ still: true, most: 286 });

    expect(find('demo.write.composer')?.dataset.most).toBe('286');
  });

  it('takes no press while the foot cuts it either, and none of it is seen there', () => {
    shell.down['demo.write.band'] = 100;
    typed(0);
    expect(retry()?.dataset.touch).toBe('none');
    expect(find('demo.write.cover')).not.toBeNull();
    shell.body.room = 300;
    draw({ busy: true });

    expect(find('demo.write.cover')).toBeNull();
  });

  it('leaves what is read where it is as the band comes and goes over it', () => {
    typed(SMALL);
    scrollTo(300);
    shell.wentTo = [];
    typed(0);
    expect(shell.wentTo).toEqual([458]);
    scrollTo(458);
    shell.wentTo = [];
    draw({ asOf: null });

    expect(shell.wentTo).toEqual([300]);
  });
});

describe('a failed try whose words no longer fit over the page (WG-13)', () => {
  const longer = { still: true, small: SMALL + 18 };
  const fails = (
    failed: Drawing = {},
    { pressed = true, wire }: { pressed?: boolean; wire?: string } = {},
  ) => {
    vi.useFakeTimers();
    typed(SMALL);
    scrollTo(300);
    shell.wentTo = [];
    if (pressed) draw({ busy: true });
    if (wire != null) draw({ busy: pressed, wire });
    draw({ ...longer, ...failed, ...(wire != null && { wire }) });
    act(() => vi.advanceTimersByTime(10));
    vi.useRealTimers();

    return { inPage: stands().inPage, top: shell.wentTo.at(-1) === 0 };
  };
  const moved = () => [
    vi.mocked(moveTabletKeys).mock.calls,
    vi.mocked(moveScreenReaderFocus).mock.calls,
  ];

  it('takes the page to the band, and leaves the caret and the keys in the message', () => {
    expect(fails()).toEqual({ inPage: true, top: true });
    expect(moved()).toEqual([[], []]);
  });

  it.each([
    ['a keyboard’s', { keys: true, reader: false }],
    ['a screen reader’s', { keys: false, reader: true }],
  ])('puts %s focus back on Try again where it was there', (_, held) => {
    expect(fails({ held })).toEqual({ inPage: true, top: true });
    const back = [[find('again')]];

    expect(find('again')).not.toBeNull();
    expect(moved()).toEqual([held.keys ? back : [], held.reader ? back : []]);
  });

  it.each([
    ['a try that nobody pressed', { pressed: false }],
    ['a press that more was typed after', { wire: 'And one more line' }],
  ])('leaves the page where it is after %s', (_, how) => {
    expect(fails({}, how)).toEqual({ inPage: true, top: false });
    expect(shell.wentTo).toEqual([458]);
    expect(moved()).toEqual([[], []]);
  });

  it('stays where it is once it is in the page, as the next try fails', () => {
    fails();
    scrollTo(400);
    shell.wentTo = [];
    vi.mocked(moveTabletKeys).mockClear();
    draw({ ...longer, still: false, busy: true });
    draw({ ...longer, held: { keys: true, reader: true } });

    expect(stands().inPage).toBe(true);
    expect(shell.wentTo).toEqual([]);
    expect(moved()).toEqual([[], []]);
  });
});
