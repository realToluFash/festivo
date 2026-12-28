// @vitest-environment jsdom
import { type ComponentProps, type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CheckSheet } from './WriteCheck.tsx';
import type { LayerBody } from './WriteLayer.tsx';
import { CancelQuestion } from './WriteQuestion.tsx';
import { SpeechProvider } from './WriteSpeech.tsx';
import { WhenSheet } from './WriteWhen.tsx';
import type { Act, Flow } from './writeFlow.ts';
import { GOES_AT, type StateKey, STARTS } from './writeStates.ts';

const device = vi.hoisted(() => ({
  layout: 'phone' as 'phone' | 'landscape' | 'portrait',
  foot: 0,
  sized: (_room: number, _content: number) => {},
}));
const { Drawn, Pressed } = vi.hoisted(() => {
  interface DrawnProps {
    children?: ReactNode;
    testID?: string;
    label?: string;
    onPress?: () => void;
  }

  return {
    Drawn: ({ children, testID }: DrawnProps) => <div data-testid={testID}>{children}</div>,
    Pressed: ({ children, testID, label, onPress }: DrawnProps) => (
      <button data-testid={testID} onClick={onPress}>
        {label ?? children}
      </button>
    ),
  };
});

vi.mock('react-native', () => ({
  Animated: { View: Drawn },
  Pressable: Pressed,
  StyleSheet: { create: (styles: unknown) => styles },
  View: Drawn,
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 34 }),
}));
vi.mock('../../components/MomentPick.tsx', () => ({
  PickerLayer: () => null,
  pick: () => undefined,
  rememberOpener: () => undefined,
}));
vi.mock('../../components/settingsShell.ts', () => ({
  useShell: () => ({ layout: device.layout, tell: () => undefined }),
  useShellLayout: () => device.layout,
}));
vi.mock('../automaticMessages/AutomaticParts.tsx', () => ({ MoreFade: () => null }));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({
  KitMark: () => null,
  LOOK: {},
  Notice: () => null,
}));
vi.mock('../layerHooks.ts', () => ({
  useArrival: () => ({ current: null }),
  useRise: () => 0,
}));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  AtFirstLine: Drawn,
  Hairline: () => null,
  Words: Drawn,
  useMarkSize: (size: number) => size,
  useStacked: () => false,
}));
vi.mock('./WriteLayer.tsx', () => ({
  LayerBody: ({ children, foot, onSized }: ComponentProps<typeof LayerBody>) => {
    Object.assign(device, { foot, sized: onSized });

    return <div>{children}</div>;
  },
  Over: ({ head, children }: { head?: ReactNode; children: ReactNode }) => (
    <>
      {head}
      {children}
    </>
  ),
  useWholeWindow: () => ({ width: 393, height: 852 }),
}));
vi.mock('./WriteParts.tsx', () => ({
  Card: Drawn,
  ErrorLine: () => null,
  HelpLine: () => null,
  LinkButton: Pressed,
  MessageMark: () => null,
  SheetBar: ({ onBack }: { onBack: () => void }) => <button data-testid="back" onClick={onBack} />,
  WideButton: Pressed,
}));

let host: HTMLElement;
let root: Root;
let done: Act[];

const go = (one: Act) => done.push(one);
const LAYERS = {
  check: (flow: Flow) => (
    <CheckSheet flow={flow} act={go} billing covered={false} sentAt={GOES_AT} />
  ),
  when: (flow: Flow) => <WhenSheet flow={flow} act={go} opensAt={GOES_AT} />,
  cancel: ({ messages: [message] }: Flow) =>
    message != null && <CancelQuestion message={message} act={go} />,
};
const draw = (layer: keyof typeof LAYERS, state: StateKey, layout: typeof device.layout) => {
  device.layout = layout;
  act(() =>
    root.render(
      <SpeechProvider language="en">{LAYERS[layer](STARTS[state]().flow)}</SpeechProvider>,
    ),
  );

  return host.textContent.replaceAll('\u00a0', ' ');
};
const press = (testID: string) =>
  act(() => host.querySelector<HTMLElement>(`[data-testid="${testID}"]`)?.click());

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  done = [];
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

const NAMED = 'Adaeze & Tunde’s wedding · Thu 5 Nov';

describe('the event a sheet or a question is about', () => {
  it.each([
    ['check', 'check', 'Shuttle times'],
    ['when', 'later', 'Now'],
    ['check', 'send-now', 'Shuttle times'],
    ['cancel', 'cancel-asked', 'Cancel “Shuttle times”?'],
  ] as const)('is over the %s in %s, and in the menu beside on its side', (layer, state, next) => {
    expect(draw(layer, state, 'phone')).toContain(`${NAMED}${next}`);
    expect(draw(layer, state, 'portrait')).toContain(`${NAMED}${next}`);
    expect(draw(layer, state, 'landscape')).not.toContain(NAMED);
  });
});

it('ends a check that scrolls just clear of the phone’s own foot', () => {
  draw('check', 'check-long-name', 'phone');
  const ends = [device.foot];
  for (const [room, content] of [
    [700, 700],
    [780, 860],
    [780, 843],
    [775, 775],
  ] as const) {
    act(() => device.sized(room, content));
    ends.push(device.foot);
  }

  expect(ends).toEqual([51, 51, 34, 34, 51]);
});

describe('when it goes', () => {
  it('says the whole time on its button but on its side', () => {
    expect(draw('when', 'later', 'phone')).toContain('Schedule for Sat 31 Oct, 10:00');
    expect(draw('when', 'later', 'portrait')).toContain('Schedule for Sat 31 Oct, 10:00');
    expect(draw('when', 'later', 'landscape')).not.toContain('Schedule for');
  });

  it('goes back to the check for a new message, and to the edit for a scheduled one', () => {
    for (const [state, sheet] of [
      ['later', 'check'],
      ['edit', null],
    ] as const) {
      done = [];
      draw('when', state, 'phone');
      press('back');
      press('demo.write.when.now');

      expect(done).toEqual([
        { do: 'sheet', sheet },
        { do: 'sheet', sheet },
      ]);
    }
  });

  it('schedules a new message, and moves one that is scheduled', () => {
    draw('when', 'later', 'phone');
    press('demo.write.when.schedule');
    draw('when', 'edit', 'phone');
    press('demo.write.when.schedule');

    expect(done.map((one) => one.do)).toEqual(['schedule', 'move']);
  });
});
