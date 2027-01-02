// @vitest-environment jsdom
import type { FloorRead, FloorTable, Freshness, GuestRequestRead } from '@soirely/domain';
import { type ReactNode, act, createElement, useImperativeHandle } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Props = Record<string, unknown> & { children?: ReactNode; ref?: unknown };

const pressable = new Map<string, Props>();
let focused: string | null = null;
const seen = vi.hoisted(() => ({
  moveTabletKeys: vi.fn(),
  moveScreenReaderFocus: vi.fn(),
  focusKeysDown: vi.fn(),
}));

/** A view or button that hands its ref `{ id: testID }` and keeps its props, so a test can press it and read where focus went. */
function Host({ ref, children, ...props }: Props) {
  const id = props.testID as string | undefined;
  if (id != null) pressable.set(id, props);
  useImperativeHandle(
    ref as never,
    () => ({ id, isConnected: true, isFocused: () => focused === id }),
    [id],
  );

  return createElement('div', { 'data-testid': id }, children);
}
const Children = (props: Props) => createElement('div', null, props.children);

vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
  Pressable: Host,
  View: Host,
  StyleSheet: { create: (styles: unknown) => styles },
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../i18n/index.ts', () => ({ dateLocale: () => 'en' }));
vi.mock('./Buttons.tsx', () => ({ PrimaryButton: Host, SecondaryButton: Host, QuietButton: Host }));
vi.mock('./Field.tsx', () => ({ Field: Children, TextField: Host, focusRefused: () => undefined }));
vi.mock('./Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('./ReadOut.tsx', () => ({ readOut: () => undefined }));
vi.mock('./Screen.tsx', () => ({ AboveKeyboardView: Children }));
vi.mock('./Text.tsx', () => ({ Text: Children }));
vi.mock('./Title.tsx', () => ({ GrownWords: Children }));
vi.mock('./screenReaderFocus.ts', () => seen);
vi.mock('./keyboardWatch.ts', () => ({ focusKeysDown: seen.focusKeysDown }));
vi.mock('../kit/floorRequestWords.ts', async (original) => ({
  ...(await original<typeof import('../kit/floorRequestWords.ts')>()),
  ownerWords: () => '',
  refusalWords: () => null,
}));

const { RequestsPart } = await import('./FloorRequests.tsx');

function request(id: string, table = 'T4', more: Partial<GuestRequestRead> = {}): GuestRequestRead {
  return {
    id,
    table,
    kind: 'table',
    seat: null,
    words: id,
    plate: null,
    closed: null,
    takenBy: null,
    canTake: true,
    canDone: true,
    canDecline: true,
    ...more,
  } as unknown as GuestRequestRead;
}

/** An answer the test gives when it chooses, as the API's does after a wait. */
function later<T>() {
  let give: (said: T) => void = () => undefined;
  const promise = new Promise<T>((resolve) => {
    give = resolve;
  });

  return { promise, give: (said: T) => act(async () => give(said)) };
}

let root: Root;
let shown: { requests: GuestRequestRead[]; table: string };
const onTake = vi.fn();
const onDone = vi.fn();
const onDecline = vi.fn();
const keysToClose = vi.fn();

function draw(requests: GuestRequestRead[], table = 'T4', inRoom = true) {
  shown = { requests, table };
  act(() =>
    root.render(
      createElement(RequestsPart, {
        read: { requests, manage: true } as unknown as FloorRead,
        table: { key: table } as unknown as FloorTable,
        freshness: { state: 'live' } as unknown as Freshness,
        phone: false,
        lines: {},
        ...(inRoom ? { room: { top: null, manage: true, keysToClose } } : {}),
        onTake,
        onDone,
        onDecline,
        onRefused: () => undefined,
      }),
    ),
  );
}

function press(id: string) {
  act(() => (pressable.get(id)?.onPress as () => void)());
}

/** Draws the panel again with `id` closed, as the read after a Done or Decline has it. */
function closes(id: string) {
  draw(
    shown.requests.map((one) =>
      one.id === id ? ({ ...one, closed: { outcome: 'done' } } as GuestRequestRead) : one,
    ),
    shown.table,
  );
}

const keysOn = () => seen.moveTabletKeys.mock.lastCall?.[0]?.id as string | undefined;

describe('where the keys go after a press in a table’s panel (sc-169348)', () => {
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    root = createRoot(document.createElement('div'));
  });

  afterEach(() => {
    act(() => root.unmount());
    pressable.clear();
    focused = null;
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it('outside the tablet’s room, moves them nowhere, so a phone with a keyboard keeps the platform’s focus (sc-164484)', async () => {
    const answer = later<string>();
    onTake.mockReturnValue(answer.promise);
    draw([request('r1'), request('r2')], 'T4', false);

    press('floor.request.take.r1');
    await answer.give('taken');
    draw([request('r1', 'T4', { canTake: false }), request('r2')], 'T4', false);

    expect(seen.moveTabletKeys).not.toHaveBeenCalled();
  });

  it('puts them on Done of the same request once I’ll do it is taken', async () => {
    const answer = later<string>();
    onTake.mockReturnValue(answer.promise);
    draw([request('r1'), request('r2')]);

    press('floor.request.take.r1');
    await answer.give('taken');
    draw([request('r1', 'T4', { canTake: false }), request('r2')]);

    expect(keysOn()).toBe('floor.request.done.r1');
  });

  it('puts them on the request below a Done, above the last one, and on Close after the only one', async () => {
    draw([request('r1'), request('r2'), request('r3')]);
    for (const [pressed, to] of [
      ['r2', 'floor.request.take.r3'],
      ['r3', 'floor.request.take.r1'],
    ] as const) {
      const answer = later<string>();
      onDone.mockReturnValue(answer.promise);
      press(`floor.request.done.${pressed}`);
      await answer.give('closed');
      closes(pressed);
      expect(keysOn()).toBe(to);
    }

    const answer = later<string>();
    onDone.mockReturnValue(answer.promise);
    press('floor.request.done.r1');
    await answer.give('closed');
    closes('r1');
    expect(keysToClose).toHaveBeenCalledOnce();
  });

  it('keeps them on a request somebody else took, and moves them on from one somebody else closed', async () => {
    const take = later<string>();
    onTake.mockReturnValue(take.promise);
    draw([request('r1'), request('r2')]);
    press('floor.request.take.r1');
    await take.give('notTaken');
    draw([request('r1', 'T4', { canTake: false }), request('r2')]);
    expect(keysOn()).toBe('floor.request.done.r1');

    const close = later<string>();
    onDone.mockReturnValue(close.promise);
    press('floor.request.done.r1');
    await close.give('notClosed');
    closes('r1');
    expect(keysOn()).toBe('floor.request.take.r2');
  });

  it('leaves them on the pressed button when offline', async () => {
    const answer = later<string>();
    onDone.mockReturnValue(answer.promise);
    draw([request('r1'), request('r2')]);
    press('floor.request.done.r1');
    await answer.give('offline');
    draw([request('r1'), request('r2')]);

    expect(seen.moveTabletKeys).not.toHaveBeenCalled();
  });

  it('waits on a Done that ran out of wait, and moves them once the read shows it closed', async () => {
    const answer = later<string>();
    onDone.mockReturnValue(answer.promise);
    draw([request('r1'), request('r2')]);
    press('floor.request.done.r1');
    await answer.give('failed');
    draw([request('r1'), request('r2')]);
    expect(seen.moveTabletKeys).not.toHaveBeenCalled();

    closes('r1');
    expect(keysOn()).toBe('floor.request.take.r2');
  });

  it('puts them in Why it can’t be done under keys left down, and back on Decline after Keep it', () => {
    draw([request('r1'), request('r2')]);
    press('floor.request.decline.r1');
    expect(seen.focusKeysDown).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'floor.request.reason.r1' }),
    );
    expect(seen.moveTabletKeys).not.toHaveBeenCalled();

    press('floor.request.keep.r1');
    expect(keysOn()).toBe('floor.request.decline.r1');
    expect(seen.moveScreenReaderFocus.mock.lastCall?.[0]?.id).toBe('floor.request.decline.r1');
  });

  it('puts them on the request below once Decline request closes it', async () => {
    const answer = later<string>();
    onDecline.mockReturnValue(answer.promise);
    draw([request('r1'), request('r2'), request('r3')]);
    press('floor.request.decline.r2');
    act(() =>
      (pressable.get('floor.request.reason.r2')?.onChangeText as (s: string) => void)('No'),
    );
    press('floor.request.declineSend.r2');
    await answer.give('closed');
    closes('r2');

    expect(keysOn()).toBe('floor.request.take.r3');
  });

  it('drops a waiting Done once Decline opens on another request', async () => {
    const answer = later<string>();
    onDone.mockReturnValue(answer.promise);
    draw([request('r1'), request('r2'), request('r3')]);
    press('floor.request.done.r1');
    press('floor.request.decline.r2');
    await answer.give('closed');
    closes('r1');

    expect(seen.moveTabletKeys).not.toHaveBeenCalled();
  });

  it('drops a waiting Done once the panel shows another table', async () => {
    const answer = later<string>();
    onDone.mockReturnValue(answer.promise);
    draw([request('r1'), request('r2'), request('r7', 'T7')]);
    press('floor.request.done.r1');
    draw(shown.requests, 'T7');
    await answer.give('closed');
    closes('r1');

    expect(seen.moveTabletKeys).not.toHaveBeenCalled();
    expect(keysToClose).not.toHaveBeenCalled();
  });

  it('drops a Done that ran out of wait once the keys leave it, but not when its button goes', async () => {
    const failed = later<string>();
    onDone.mockReturnValue(failed.promise);
    draw([request('r1'), request('r2'), request('r3')]);
    press('floor.request.done.r1');
    await failed.give('failed');
    act(() => (pressable.get('floor.request.done.r1')?.onBlur as () => void)());
    closes('r1');
    expect(seen.moveTabletKeys).not.toHaveBeenCalled();

    const pending = later<string>();
    onDone.mockReturnValue(pending.promise);
    press('floor.request.done.r2');
    const blur = pressable.get('floor.request.done.r2')?.onBlur as () => void;
    closes('r2');
    act(() => blur());
    await pending.give('closed');
    draw(shown.requests);
    expect(keysOn()).toBe('floor.request.take.r3');
  });

  it('moves them on from a Done whose keys went to its own card’s Decline', async () => {
    const answer = later<string>();
    onDone.mockReturnValue(answer.promise);
    draw([request('r1'), request('r2')]);
    press('floor.request.done.r1');
    act(() => (pressable.get('floor.request.done.r1')?.onBlur as () => void)());
    act(() => (pressable.get('floor.request.decline.r1')?.onFocus as () => void)());
    await answer.give('closed');
    closes('r1');

    expect(keysOn()).toBe('floor.request.take.r2');
  });

  it('drops a Decline request that ran out of wait once the keys leave its card', async () => {
    const answer = later<string>();
    onDecline.mockReturnValue(answer.promise);
    draw([request('r1'), request('r2')]);
    press('floor.request.decline.r1');
    act(() =>
      (pressable.get('floor.request.reason.r1')?.onChangeText as (s: string) => void)('No'),
    );
    press('floor.request.declineSend.r1');
    await answer.give('failed');
    act(() => (pressable.get('floor.request.declineSend.r1')?.onBlur as () => void)());
    seen.moveTabletKeys.mockClear();
    closes('r1');

    expect(seen.moveTabletKeys).not.toHaveBeenCalled();
  });

  it('puts them in Why it can’t be done once the only other open request closes', async () => {
    const answer = later<string>();
    onDone.mockReturnValue(answer.promise);
    draw([request('r1'), request('r2')]);
    press('floor.request.decline.r2');
    seen.focusKeysDown.mockClear();
    press('floor.request.done.r1');
    await answer.give('closed');
    closes('r1');

    expect(keysToClose).not.toHaveBeenCalled();
    expect(seen.focusKeysDown).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'floor.request.reason.r2' }),
    );
  });

  it.each([
    ['leaves them in Why it can’t be done while it is still being typed in', true, undefined],
    [
      'moves them on from a Done pressed by key while Decline is open',
      false,
      'floor.request.take.r3',
    ],
  ])('%s', async (_, typing, to) => {
    const answer = later<string>();
    onDone.mockReturnValue(answer.promise);
    draw([request('r1'), request('r2'), request('r3')]);
    press('floor.request.decline.r2');
    focused = typing ? 'floor.request.reason.r2' : null;
    press('floor.request.done.r1');
    await answer.give('closed');
    closes('r1');

    expect(keysOn()).toBe(to);
  });
});
