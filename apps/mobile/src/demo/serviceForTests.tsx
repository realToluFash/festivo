import {
  type Ref,
  type ReactElement,
  type ReactNode,
  act,
  useEffect,
  useImperativeHandle,
} from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { vi } from 'vitest';

import { Pressable, Text, View, device, settle } from './laidOutForTests.tsx';

const SCREENS = {
  phone: { width: 393, height: 852 },
  landscape: { width: 1194, height: 834 },
  portrait: { width: 834, height: 1194 },
} as const;
export type Layout = keyof typeof SCREENS;
export const LAYOUTS = Object.keys(SCREENS) as Layout[];

/** What a page drew on, said, and moved a screen reader's focus and a sheet's scroll to. */
export const on = {
  layout: 'phone' as Layout,
  larger: false,
  reader: false,
  said: [] as string[],
  focus: [] as string[],
  shown: [] as string[],
};

const none = () => null;
const nothing = () => undefined;
const idOf = (node: HTMLElement | null) => node?.dataset.testid ?? '';

export const svg = { default: none, Circle: none, G: none, Path: none, Rect: none };
export const safeArea = { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) };
export const settingsShell = { useShellLayout: () => on.layout };
export const initials = { Initials: none };
export const todayCover = { PHONE_TAB_BAR: 72, tabBarFoot: () => 16 };
export const undoBand = { TAB_GAP: 12, useTabLabels: () => true };
export const intoView = { bringIntoView: nothing };
export const screen = { useWindowOrigin: () => 0 };
export const screenReaderFocus = {
  useScreenReaderOn: () => on.reader,
  screenReaderHolds: () => Promise.resolve(false),
  moveFocusBack: (node: HTMLElement) =>
    on.focus.push(node.getAttribute('aria-label') ?? node.textContent ?? ''),
};
export const readOuts = {
  readOut: (words: string) => {
    on.said.push(words);

    return nothing;
  },
  moveThenSay: (words: string, move: () => void) => {
    on.said.push(words);
    move();
  },
  useReadOut: (words: string | null) =>
    useEffect(() => {
      if (words != null) on.said.push(words);
    }, [words]),
};
export const layerHooks = {
  hiddenBehind: (covered: boolean) => ({ accessibilityElementsHidden: covered }),
  useArrival: none,
  useRise: () => 0,
};
export const router = {
  useFocusEffect: (run: () => undefined | (() => void)) => useEffect(run, [run]),
};
export const demoScreen = { goBack: nothing };
export const welcome = { useCoverStatusBar: nothing };
export const pressedRow = { Pressable };
export const wholeLine = { Wording: Text };
export const stageMarks = {
  AtFirstLine: View,
  Chevron: none,
  Mark: none,
  PillWords: Text,
  Words: Text,
  useMarkSize: (size: number) => size,
  useStacked: () => on.larger,
  useTextScale: () => 1,
};
export const stageToast = {
  StageToast: ({ words }: { words: string }) => <Text testID="toast">{words}</Text>,
};
export const coverEditorKit = {
  KitMark: none,
  LOOK: {},
  PillButton: Pressable,
  jewelled: () => ({}),
};
export const guestListParts = {
  AllergyChip: ({ word }: { word: string }) => <Text style={{ lineHeight: 24 }}>{word}</Text>,
};

interface Notice {
  title: string;
  aloud?: string;
  place?: Ref<unknown>;
  line?: string;
  fix?: { label: string; onPress: () => void; off?: boolean; testID: string };
  testID: string;
}
export const guestPageParts = {
  NoticeCard: ({ title, aloud = title, line, fix, place, testID }: Notice) => (
    <View testID={testID}>
      <View ref={place} accessible accessibilityLabel={line == null ? aloud : `${aloud}. ${line}`}>
        <Text>{title}</Text>
        {line != null && <Text>{line}</Text>}
      </View>
      {fix != null && (
        <Pressable
          style={{ height: 40 }}
          onPress={fix.onPress}
          disabled={fix.off === true}
          testID={fix.testID}
        >
          {fix.label}
        </Pressable>
      )}
    </View>
  ),
};

interface LayerProps {
  head?: ReactNode;
  children: ReactNode;
  handle?: React.Ref<{ show: (node: HTMLElement | null) => void }>;
  testID: string;
}
function Layer({ head, children, handle, testID }: LayerProps) {
  useImperativeHandle(handle, () => ({ show: (node) => void on.shown.push(idOf(node)) }));

  return (
    <View testID={testID} style={{ position: 'absolute' }}>
      {head}
      {children}
    </View>
  );
}
export const writeLayer = { LayerBody: Layer, Over: Layer, useWholeWindow: () => device };
export const writeParts = { BarPill: Pressable, LinkButton: Pressable };
export const automaticParts = { MoreFade: none };

/** A page on a device of its own, pressed and waited on as a person does. */
export function pageForTests() {
  let host: HTMLElement;
  let root: Root;
  const rest = () => settle((told) => act(told));
  const find = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const there = (id: string) => {
    const node = find(id);
    if (node == null) throw new Error(`${id} is not there`);

    return node;
  };
  const point = (node: HTMLElement, kind: 'pointerdown' | 'pointerup') =>
    node.dispatchEvent(new MouseEvent(kind, { bubbles: true }));

  return {
    begin: () => {
      Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2027-01-01T20:00:00Z'));
      Object.assign(on, { larger: false, said: [], focus: [], shown: [] });
      host = document.createElement('div');
      root = createRoot(host);
    },
    draw: (page: ReactElement, layout: Layout) => {
      on.layout = layout;
      Object.assign(device, SCREENS[layout]);
      act(() => root.render(page));
      rest();
    },
    end: () => {
      act(() => root.unmount());
      vi.useRealTimers();
    },
    /** What is there to be read, without what is hidden from a screen reader. */
    wordsOf: (id: string) => {
      const copy = there(id).cloneNode(true) as HTMLElement;
      copy.querySelectorAll('[aria-hidden="true"]').forEach((node) => node.remove());

      const lines = copy.tagName === 'SPAN' ? [copy] : [...copy.querySelectorAll('span')];

      return lines.map((node) => node.textContent).join('\n');
    },
    markup: () => host.innerHTML,
    /** Every testID drawn, in the order of the page. */
    drawn: () => [...host.querySelectorAll<HTMLElement>('[data-testid]')].map(idOf),
    find,
    there,
    point,
    rest,
    topOf: (id: string) => there(id).getBoundingClientRect().top,
    wait: (ms: number) => {
      act(() => vi.advanceTimersByTime(ms));
      rest();
    },
    press: (id: string) => {
      const node = there(id);
      act(() => {
        point(node, 'pointerdown');
        point(node, 'pointerup');
        node.click();
      });
      rest();
    },
  };
}
