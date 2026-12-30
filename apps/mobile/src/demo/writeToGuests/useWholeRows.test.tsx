// @vitest-environment jsdom
import { act, useCallback, useLayoutEffect, useRef } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { BodyHandle } from './WriteLayer.tsx';
import { Rows, useBring, useParts, useWhole, useWholeRows } from './useWholeRows.ts';

const focus = vi.hoisted(() => ({ on: null as string | null }));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  screenReaderHolds: (view: { at: string }) => Promise.resolve(view.at === focus.on),
}));

type Laid = ReturnType<typeof useWhole>['onLayout'];
const at = (y: number, height: number, view?: string) =>
  ({
    currentTarget: view == null ? undefined : { at: view },
    nativeEvent: { layout: { x: 0, y, width: 600, height } },
  }) as unknown as Parameters<Laid>[0];

const glided = vi.fn<(y: number) => void>();
const pressed = vi.fn<(control: string) => void>();
let rows: ReturnType<typeof useWholeRows>;
let to: Pick<ReturnType<typeof useWhole>, 'pointerEvents'>;
let email: ReturnType<ReturnType<typeof useParts>['control']>;
let title: Pick<ReturnType<typeof useWhole>, 'pointerEvents'>;
let titleFocused: () => void;

/** To and its name, By with Email, Message title and the message, as screen 170 measures them. */
function To({ chip }: { chip: boolean }) {
  const whole = useWhole('to');
  const { onLayout } = whole;
  useLayoutEffect(() => {
    to = whole;
  });
  useLayoutEffect(() => {
    onLayout(at(0, 57));
  }, [onLayout]);

  return chip ? <Chip /> : <Name />;
}

function Name() {
  const { part } = useParts('to');
  useLayoutEffect(() => {
    part('line').onLayout(at(10, 36));
    part('line/one').onLayout(at(6.5, 23));
    part('line/one/who').onLayout(at(0.5, 22));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}

function Chip() {
  const { part, control } = useParts('to');
  useLayoutEffect(() => {
    part('line').onLayout(at(10, 36));
    control('line/chip', () => undefined).onLayout(at(0, 8));
    part('line/who').onLayout(at(9, 18));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}

function By() {
  const { onLayout } = useWhole('by');
  const { part, control } = useParts('by');
  const one = control('line/email', () => pressed('email'));
  useLayoutEffect(() => {
    email = one;
  });
  useLayoutEffect(() => {
    onLayout(at(57, 93, 'by'));
    part('line').onLayout(at(10, 43));
    one.onLayout(at(0, 43, 'email'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}

function Title() {
  const whole = useWhole('title');
  const bring = useBring('title');
  useLayoutEffect(() => {
    title = whole;
    titleFocused = bring;
  });
  useLayoutEffect(() => {
    whole.onLayout(at(150, 52, 'title'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}

function Message({ high }: { high: number }) {
  const { onLayout } = useWhole('message');
  useLayoutEffect(() => onLayout(at(202, high)), [onLayout, high]);

  return null;
}

function Page({
  on = true,
  chip = false,
  high = 111,
  reader = false,
  fit = 'one',
  footCuts = false,
}) {
  const page = useRef<BodyHandle>({ glideTo: glided } as unknown as BodyHandle);
  const now = useWholeRows({
    on,
    footCuts,
    foot: 12,
    page,
    typedIn: useCallback(() => 'message', []),
    reader,
    fit,
  });
  useLayoutEffect(() => {
    rows = now;
  });

  return (
    <Rows.Provider value={now.standing}>
      <To chip={chip} />
      <By />
      <Title />
      <Message high={high} />
    </Rows.Provider>
  );
}

let root: Root;
const draw = (page: Parameters<typeof Page>[0] = {}) => act(() => root.render(<Page {...page} />));
const saw = (part: { y?: number; room?: number }) => act(() => rows.saw(part));

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  glided.mockClear();
  pressed.mockClear();
  root = createRoot(document.createElement('div'));
  draw();
  saw({ y: 0, room: 203 });
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

describe('who a message goes to', () => {
  it('is clipped from the first of its words to go, not as the row’s edge does', () => {
    const clipped = (y: number) => {
      saw({ y });

      return rows.clipped;
    };

    expect([0, 10, 17, 17.5, 200, 17, 0].map(clipped)).toEqual([
      false,
      false,
      false,
      true,
      true,
      false,
      false,
    ]);
  });

  it.each([true, false])('goes by the words that are there now, an iPad or not (%s)', (on) => {
    draw({ on });
    draw({ on, chip: true });
    saw({ y: 18 });
    expect(rows.clipped).toBe(false);
    saw({ y: 19.5 });

    expect(rows.clipped).toBe(true);
  });
});

describe('who a message goes to, past the foot', () => {
  const sized = (room: number, named: boolean) => {
    act(() => rows.sized(room, named));

    return rows.clipped;
  };

  it('is cut as its last words go under the tools', () => {
    expect([sized(38, false), sized(37, false)]).toEqual([false, true]);
  });

  it('is judged by the room without its line, which neither brings it nor keeps it', () => {
    expect([sized(60, false), sized(30, true)]).toEqual([false, false]);
    saw({ y: 30 });
    expect(rows.clipped).toBe(true);
    saw({ y: 0 });
    expect(rows.clipped).toBe(false);
    draw({ fit: 'two' });

    expect(sized(30, true)).toBe(true);
  });
});

describe('with a screen reader', () => {
  const looks = () => act(() => vi.advanceTimersByTimeAsync(250));
  const reach = async (view: string | null) => {
    focus.on = view;
    await looks();
  };

  beforeEach(() => {
    vi.useFakeTimers();
    focus.on = null;
    draw({ reader: true });
    saw({ room: 167 });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('brings a row the foot cuts as focus comes to it, once', async () => {
    await reach('title');
    await looks();
    expect(glided.mock.calls).toEqual([[57]]);
    await reach(null);
    await reach('title');

    expect(glided.mock.calls).toEqual([[57], [57]]);
  });

  it('brings one the head cuts, and leaves one that is whole', async () => {
    saw({ y: 80 });
    await reach('email');
    expect(glided.mock.calls).toEqual([[57]]);
    saw({ y: 57 });
    await reach('title');

    expect(glided.mock.calls).toEqual([[57]]);
  });

  it('leaves the page on words it has no measure of in a row taller than the room', async () => {
    saw({ y: 80, room: 80 });
    await reach('by');
    expect(glided).not.toHaveBeenCalled();
    saw({ room: 100 });
    await reach(null);
    await reach('by');

    expect(glided.mock.calls).toEqual([[57]]);
  });

  it('stops looking once it is off, and on a phone', async () => {
    draw({ reader: false });
    await reach('title');
    draw({ reader: true, on: false });
    await looks();

    expect(glided).not.toHaveBeenCalled();
  });

  it('stays with the row it scrolled to, and goes back to the one it is on', async () => {
    expect(rows.rests?.at(35, null)).toBe(57);
    await reach('title');
    expect(rows.rests?.at(35, null)).toBe(57);
    await reach('email');

    expect(rows.rests?.at(70, null)).toBe(57);
  });

  it('has a press on a row the foot cuts bring it first', () => {
    saw({ room: 120 });
    act(() => email.onPress());
    expect([pressed.mock.calls, glided.mock.calls]).toEqual([[], [[57]]]);
    saw({ y: 57 });
    act(() => email.onPress());

    expect(pressed.mock.calls).toEqual([['email']]);
  });
});

describe('a row the foot cuts, with no screen reader', () => {
  beforeEach(() => saw({ room: 120 }));

  it('is pressed by a finger as it is', () => {
    act(() => email.onPress());

    expect([pressed.mock.calls, glided.mock.calls]).toEqual([[['email']], []]);
  });

  it('has a key’s press wait for the focus that brings it', () => {
    act(() => email.onFocus());
    act(() => email.onPress());
    expect(pressed).not.toHaveBeenCalled();
    saw({ y: 57 });
    act(() => email.onPress());

    expect(pressed.mock.calls).toEqual([['email']]);
  });

  it('is brought by focus in Message title too', () => {
    saw({ room: 167 });
    act(() => titleFocused());

    expect(glided.mock.calls).toEqual([[57]]);
  });
});

describe('a control the head cuts', () => {
  it('takes no press, by a finger or without one, until its row is all in sight', () => {
    saw({ y: 80 });
    expect([to.pointerEvents, email.pointerEvents, title.pointerEvents]).toEqual([
      'auto',
      'none',
      'auto',
    ]);
    act(() => email.onPress());
    expect([pressed.mock.calls, glided.mock.calls]).toEqual([[], [[57]]]);
    saw({ y: 57 });
    expect(email.pointerEvents).toBe('auto');
    act(() => email.onPress());

    expect(pressed.mock.calls).toEqual([['email']]);
  });

  it('is pressed as ever where only the blank over it has gone', () => {
    const presses = (y: number) => {
      saw({ y });

      return email.pointerEvents;
    };

    expect([61, 62].map(presses)).toEqual(['auto', 'none']);
  });

  it('is brought whole into sight by the keyboard’s focus, and left where it is', () => {
    for (const y of [202, 57, 0]) {
      saw({ y });
      act(() => email.onFocus());
    }

    expect(glided.mock.calls).toEqual([[57]]);
  });

  it('is nothing on a phone, where the page may stop anywhere', () => {
    draw({ on: false });
    saw({ y: 80 });
    act(() => email.onPress());

    expect([email.pointerEvents, rows.rests, pressed.mock.calls]).toEqual([
      'auto',
      undefined,
      [['email']],
    ]);
  });

  it('is one again as a window is widened back from a phone’s', () => {
    draw({ on: false });
    draw({ on: true });
    saw({ y: 80 });

    expect(email.pointerEvents).toBe('none');
  });
});

describe('where the page may rest', () => {
  it('is at Message title when the last line typed just fits under it, as screen 170 has it', () => {
    draw({ high: 115 });
    saw({ room: 167 });

    expect(rows.rests?.at(170, 'typing')).toBe(150);
    saw({ room: 165 });
    expect(rows.rests?.at(170, 'typing')).toBe(202);
  });

  it('is at each row and at the message, for a drag to be let go to', () => {
    expect(rows.rests?.stops).toEqual([0, 57, 150, 202]);
    saw({ room: 60 });
    expect(rows.rests?.stops).toEqual([]);
  });

  it('has the blank for its end to be one of them, as the message grows and the room with it', () => {
    expect([rows.foot, 202 + 111 + rows.foot - 203]).toEqual([40, 150]);
    draw({ high: 60 });
    expect(202 + 60 + rows.foot - 203).toBe(150);
    saw({ room: 700 });
    expect(rows.foot).toBe(12);
  });

  it('keeps the end of what is typed over the keys, and goes back for anything else', () => {
    expect([rows.rests?.at(120, 'typing'), rows.rests?.at(120, null)]).toEqual([150, 57]);
    expect([rows.rests?.at(90, 'hand'), rows.rests?.at(120, 'hand')]).toEqual([57, 150]);
  });
});

describe('a page whose foot cuts as its head does (WG-13)', () => {
  beforeEach(() => {
    draw({ footCuts: true });
    saw({ room: 120 });
  });

  it('takes no press on the row it cuts, and focus brings all of it first', () => {
    expect([to.pointerEvents, email.pointerEvents]).toEqual(['auto', 'none']);
    act(() => email.onPress());
    expect([pressed.mock.calls, glided.mock.calls]).toEqual([[], [[57]]]);
    saw({ y: 57 });
    act(() => email.onPress());

    expect(pressed.mock.calls).toEqual([['email']]);
  });

  it('shows nothing of that row at rest, and all there is of it while the page moves', () => {
    expect(rows.cover).toBe(120 - 57);
    saw({ y: 10 });
    expect(rows.cover).toBe(0);
    act(() => void rows.rests?.at(10, 'hand'));
    expect(rows.cover).toBe(0);
    saw({ y: 0 });
    act(() => void rows.rests?.at(0, 'hand'));

    expect(rows.cover).toBe(120 - 57);
  });

  it('is left at the words of a row that is taller than it, and shows none that it cuts', () => {
    draw({ footCuts: true, chip: true });
    saw({ room: 30 });
    expect([rows.cover, rows.rests?.at(15, 'hand')]).toEqual([30 - 19, 19]);
    draw({ chip: true });

    expect([rows.cover, rows.rests?.at(15, 'hand')]).toEqual([0, 15]);
  });

  it('takes no press on a control it cuts in a row that is taller than it, and rests where it is whole', () => {
    saw({ room: 50, y: 57 });
    expect([email.pointerEvents, rows.rests?.at(57, 'hand')]).toEqual(['none', 60]);
    expect(rows.rests?.at(57, 'typing')).toBe(57);
    saw({ y: 60 });
    expect(email.pointerEvents).toBe('auto');
    draw();
    saw({ y: 57 });

    expect([email.pointerEvents, rows.rests?.at(57, 'hand')]).toEqual(['auto', 57]);
  });

  it('covers nothing where the last row in sight is whole, or with that not asked', () => {
    saw({ room: 150 });
    expect(rows.cover).toBe(0);
    saw({ room: 120 });
    draw();

    expect([rows.cover, email.pointerEvents]).toEqual([0, 'auto']);
  });
});
