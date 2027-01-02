// @vitest-environment jsdom
import type { FloorRead, FloorTable, Freshness, GuestRequestRead } from '@soirely/domain';
import { type ReactNode, act, createElement, useImperativeHandle } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SETTLED_MS } from '../kit/keyboard.ts';
import type { RequestLine } from '../kit/floorRequestWords.ts';

type Props = Record<string, unknown> & { children?: ReactNode; ref?: unknown };

const landed = vi.hoisted(() => [] as string[]);

function Host({ ref, children, testID }: Props) {
  useImperativeHandle(ref as never, () => ({ id: testID }), [testID]);

  return createElement('div', null, children);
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
vi.mock('./ReadOut.tsx', () => ({
  readOut: () => undefined,
  moveOnto: (words: string, move: () => void) => {
    landed.push(`reads ${words}`);
    move();
  },
}));
vi.mock('./Screen.tsx', () => ({ AboveKeyboardView: Children }));
vi.mock('./Text.tsx', () => ({ Text: Children }));
vi.mock('./Title.tsx', () => ({ GrownWords: Children }));
vi.mock('./keyboardWatch.ts', () => ({ focusKeysDown: () => undefined }));
vi.mock('./screenReaderFocus.ts', () => ({
  moveTabletKeys: () => undefined,
  moveScreenReaderFocus: () => landed.push('focus elsewhere'),
  focusScreenReaderWithFallback: async (view: { id: string } | null) => {
    landed.push(`focus on ${view?.id}`);
  },
}));
vi.mock('../kit/floorRequestWords.ts', async (original) => ({
  ...(await original<typeof import('../kit/floorRequestWords.ts')>()),
  ownerWords: () => '',
  refusalWords: (_: unknown, one: GuestRequestRead, line: RequestLine | undefined) =>
    line == null ? null : `${line} ${one.closed?.by?.name} ${one.closed?.at}.`,
}));

const { ClosedRequests, RequestsPart } = await import('./FloorRequests.tsx');

const open = (id: string, table = 'T4') =>
  ({ id, table, kind: 'table', words: id, closed: null }) as unknown as GuestRequestRead;
const closed = (id: string, name: string, at: string, table = 'T4') =>
  ({
    ...open(id, table),
    closed: { outcome: 'done', by: { name, you: false }, at, reason: null },
  }) as unknown as GuestRequestRead;
const OLD = closed('old', 'Ada', '2026-12-30T20:21:00');
const NEW = closed('new', 'Grace', '2026-12-30T20:23:00');

let root: Root;
let surface: 'floor' | 'service';

function draw(requests: GuestRequestRead[], lines: Record<string, RequestLine>, table = 'T4') {
  const read = { requests, manage: true } as unknown as FloorRead;
  const at = { key: table } as unknown as FloorTable;
  act(() =>
    root.render(
      surface === 'service'
        ? createElement(ClosedRequests, { read, table: at, lines })
        : createElement(RequestsPart, {
            read,
            table: at,
            freshness: { state: 'live' } as unknown as Freshness,
            phone: true,
            lines,
            onTake: () => undefined,
            onDone: () => undefined,
            onDecline: async () => 'closed' as const,
            onRefused: () => undefined,
          }),
    ),
  );
}
const settle = () => act(() => vi.advanceTimersByTime(SETTLED_MS));

describe.each([
  ['floor', 'floor.request.first', ' new'],
  ['service', 'floor.request.notClosed', ''],
] as const)('a refusal notice on %s (sc-219938)', (where, testID, second) => {
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.useFakeTimers();
    surface = where;
    landed.length = 0;
    root = createRoot(document.createElement('div'));
  });
  afterEach(() => {
    act(() => root.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each(['takeClosed', 'notClosed'] as const)(
    'is landed on once the card has settled, past an older one, and not again on a refresh (%s)',
    (line) => {
      draw([OLD, open('new'), open('other')], { old: 'notClosed' });
      settle();
      expect(landed).toEqual([]);

      const lines = { old: 'notClosed', new: line } as const;
      draw([OLD, NEW, open('other')], lines);
      act(() => vi.advanceTimersByTime(SETTLED_MS - 1));
      expect(landed).toEqual([]);
      draw([OLD, NEW], lines);
      settle();
      const once = [`reads ${line} Grace ${NEW.closed?.at}.${second}`, `focus on ${testID}.new`];
      expect(landed).toEqual(once);

      draw([OLD, { ...NEW }, open('other')], lines);
      settle();
      expect(landed).toEqual(once);
    },
  );

  it('is landed on again when the same request is closed at another time', () => {
    draw([OLD], { old: 'notClosed' });
    draw([closed('old', 'Grace', '2026-12-30T20:30:00')], { old: 'takeClosed' });
    settle();
    expect(landed.at(-1)).toBe(`focus on ${testID}.old`);
    expect(landed).toHaveLength(2);
  });

  it('is left alone when the table it is at opens, or closes before the focus lands', () => {
    const elsewhere = open('elsewhere', 'T7');
    draw([elsewhere, NEW], { new: 'notClosed' }, 'T7');
    draw([elsewhere, NEW], { new: 'notClosed' });
    settle();
    draw([elsewhere, OLD, NEW], { old: 'notClosed', new: 'notClosed' });
    draw([elsewhere, OLD, NEW], { old: 'notClosed', new: 'notClosed' }, 'T7');
    settle();
    expect(landed).toEqual([]);
  });
});
