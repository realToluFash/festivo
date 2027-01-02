// @vitest-environment jsdom
import { type ComponentProps, type ReactNode, act, useEffect, useRef } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Composer } from './WriteComposer.tsx';
import type { WriteFrame } from './WriteFrame.tsx';
import type { Over } from './WriteLayer.tsx';
import type { MessagesList } from './WriteList.tsx';
import type { MessagePage } from './WriteMessage.tsx';
import { WriteScreen } from './WriteScreen.tsx';
import type { WhenSheet } from './WriteWhen.tsx';
import type { Act } from './writeFlow.ts';
import { titleOr } from './writeLines.ts';
import type { StateKey } from './writeStates.ts';
import { speechIn } from './writeWords.ts';
import { useFrameBack } from './backForTests.ts';

const device = vi.hoisted(() => ({
  layout: 'phone' as 'phone' | 'landscape' | 'portrait',
  backs: [] as (() => void)[],
  heard: [] as string[],
  gone: [] as string[],
}));
const { Drawn, Pressed } = vi.hoisted(() => {
  interface DrawnProps {
    children?: ReactNode;
    testID?: string;
    label?: string;
    kind?: string;
    onPress?: () => void;
  }
  const Drawn = ({ children, testID }: DrawnProps) => <div data-testid={testID}>{children}</div>;
  const Pressed = ({ children, testID, label, kind, onPress }: DrawnProps) => (
    <button data-testid={testID} data-kind={kind} onClick={onPress}>
      {label ?? children}
    </button>
  );

  return { Drawn, Pressed };
});

vi.mock('../Behind.tsx', () => import('../behindForTests.tsx'));
vi.mock('react-native', () => ({
  Animated: { View: Drawn },
  Platform: { OS: 'ios' },
  ScrollView: Drawn,
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
  TextInput: { State: { currentlyFocusedInput: () => null } },
  View: Drawn,
  useWindowDimensions: () => ({ width: 393, height: 852, fontScale: 1 }),
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
}));
vi.mock('../../components/ReadOut.tsx', () => ({
  readOut: (words: string) => device.heard.push(words),
}));
vi.mock('../../components/Screen.tsx', () => ({ SETTLED_MS: 0 }));
vi.mock('../../components/keyboardWatch.ts', () => ({ putKeysAway: () => undefined }));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: vi.fn(),
  useScreenReaderOn: () => false,
}));
vi.mock('../../components/settingsShell.ts', () => ({
  useShell: () => ({ layout: device.layout, tell: (words: string) => device.gone.push(words) }),
}));
vi.mock('../../components/Text.tsx', async () => ({
  TitleCap: (await import('react')).createContext(1),
}));
vi.mock('../../components/useSystemBack.ts', () => ({
  useSystemBack: (active: boolean, onBack: () => void) => {
    const latest = useRef(onBack);
    useEffect(() => {
      latest.current = onBack;
    });
    useEffect(() => {
      if (!active) return undefined;
      const back = () => latest.current();
      device.backs.push(back);

      return () => void device.backs.splice(device.backs.indexOf(back), 1);
    }, [active]);
  },
}));
vi.mock('../../layout/useLayout.ts', () => ({ useSideListWidth: () => 330 }));
vi.mock('../automaticMessages/AutomaticPane.tsx', () => ({
  AutomaticLayers: () => null,
  AutomaticPane: () => <div data-testid="timeline" />,
}));
vi.mock('../automaticMessages/AutomaticParts.tsx', () => ({ MoreFade: () => null }));
vi.mock('../automaticMessages/AutomaticWho.tsx', () => ({ WhoReached: () => null }));
vi.mock('../automaticMessages/AutomaticWhoFoot.tsx', () => ({
  useWhoFoot: () => ({ room: 0, foot: null }),
}));
vi.mock('../automaticMessages/AutomaticSummary.tsx', () => ({
  AutomaticSummary: ({ onPress }: { onPress: () => void }) => (
    <button data-testid="card" onClick={onPress} />
  ),
}));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({ LOOK: {} }));
vi.mock('../events/Route.tsx', () => ({ EventsShell: Drawn }));
vi.mock('../layerHooks.ts', () => ({
  hiddenBehind: () => ({}),
  useArrival: () => ({ current: null }),
  useRise: () => 0,
}));
vi.mock('../overviewStages/StageMarks.tsx', () => ({ Words: Drawn, useStacked: () => false }));
vi.mock('./WriteCheck.tsx', () => ({ CheckSheet: () => <div data-testid="check" /> }));
vi.mock('./WriteComposer.tsx', () => ({
  Composer: ({ flow, act: go, onClose }: ComponentProps<typeof Composer>) => (
    <div data-testid="box">
      {`${titleOr(speechIn('en').t, flow.written.title)} ${flow.refused ? 'refused' : ''}`.trim()}
      <button data-testid="close" onClick={onClose} />
      <button data-testid="save" onClick={() => go({ do: 'keep' })} />
      <button data-testid="type" onClick={() => go(typed('Buses'))} />
      <button data-testid="untype" onClick={() => go(typed('Shuttle times'))} />
      <button data-testid="clear" onClick={() => go({ do: 'write', part: { wire: ' ' } })} />
      <button data-testid="when" onClick={() => go({ do: 'sheet', sheet: 'when' })} />
    </div>
  ),
}));
vi.mock('./WriteEvent.tsx', () => ({ EventLine: () => null }));
vi.mock('./WriteField.tsx', () => ({ tokenNames: () => ({}) }));
vi.mock('./WriteFrame.tsx', () => ({
  useFrameBar: () => null,
  useFoot: () => 0,
  useGutter: () => 0,
  WriteFrame: ({ children, holds, ask, onArea, ...ways }: ComponentProps<typeof WriteFrame>) => {
    useFrameBack(ways);

    return (
      <div data-testid="frame" data-holds={String(holds)}>
        <button data-testid="tab" onClick={() => ask?.(() => device.gone.push('Today'))} />
        <button data-testid="guests" onClick={() => ask?.(() => onArea('guests'))} />
        {children}
      </div>
    );
  },
}));
vi.mock('./WriteGuestsTab.tsx', () => ({ GuestsTab: () => <div data-testid="guestsTab" /> }));
vi.mock('./WriteInsert.tsx', () => ({ InsertMenu: () => null }));
vi.mock('./WriteLayer.tsx', () => ({
  LayerBody: Drawn,
  Over: ({ children, onClose }: ComponentProps<typeof Over>) => (
    <>
      <button data-testid="pull" onClick={onClose} />
      {children}
    </>
  ),
  useSpot: () => null,
  useWholeWindow: () => ({ width: 393, height: 852 }),
}));
vi.mock('./WriteList.tsx', () => ({
  StartCard: () => null,
  MessagesList: ({ flow, acts, automatic, selected }: ComponentProps<typeof MessagesList>) => (
    <div data-testid="list" data-selected={selected}>
      {flow.drafts.length}
      <button data-testid="new" onClick={acts.onNew} />
      <button data-testid="waiting" onClick={acts.onWaiting} />
      <button data-testid="row" onClick={() => acts.onMessage('shuttles')} />
      <button data-testid="other" onClick={() => acts.onElse('Invitation')} />
      {automatic}
    </div>
  ),
}));
vi.mock('./WriteMessage.tsx', () => ({
  MessagePage: ({ message, act: go }: ComponentProps<typeof MessagePage>) => (
    <div data-testid="message">
      {`${message.written.title} ${message.goesAt?.slice(11, 16)}`}
      <button data-testid="edit" onClick={() => go({ do: 'change', id: message.id })} />
    </div>
  ),
}));
vi.mock('./WriteParts.tsx', () => ({ LinkButton: Pressed, WideButton: Pressed }));
vi.mock('./WritePreview.tsx', () => ({ PreviewAs: () => null }));
vi.mock('./WriteNoAccess.tsx', () => ({ NoAccess: () => null }));
vi.mock('./WriteTalk.tsx', () => ({ TalkPage: () => null, talkName: () => '' }));
vi.mock('./WriteFollowUp.tsx', () => ({ FollowPreview: () => null }));
vi.mock('./WriteQueue.tsx', () => ({ WaitingPage: () => <div data-testid="queue" /> }));
vi.mock('./WriteToast.tsx', () => ({ BackInTheBox: () => null }));
vi.mock('./WriteTo.tsx', () => ({ ToPicker: () => null }));
vi.mock('./WriteWhen.tsx', () => ({
  WhenSheet: ({ act: go, opensAt }: ComponentProps<typeof WhenSheet>) => (
    <button
      data-testid="move"
      data-at={opensAt}
      onClick={() => go({ do: 'move', goesAt: '2026-10-31T11:00:00Z' })}
    />
  ),
}));

const typed = (title: string): Act => ({ do: 'write', part: { title } });
const QUESTION = 'demo.write.leaving';
const SAVE = `${QUESTION}.save`;
const DISCARD = `${QUESTION}.discard`;
const KEEP = `${QUESTION}.keep`;
const ON_IPAD = ['new', 'waiting', 'row', 'other', 'card', 'guests', 'tab'] as const;
const ELSEWHERE: Record<string, string[]> = {
  other: ['Invitation is not part of this demo.'],
  tab: ['Today'],
};

let host: HTMLElement;
let root: Root;

const find = (testID: string) => host.querySelector<HTMLElement>(`[data-testid="${testID}"]`);
const press = (...testIDs: string[]) =>
  testIDs.forEach((testID) => {
    const view = find(testID);
    if (view == null) throw new Error(`${testID} is not on the page`);
    act(() => view.click());
  });
const goBack = () => act(() => device.backs.at(-1)?.());
const words = (testID: string) => find(testID)?.textContent;
const asked = () => find(QUESTION) != null;
const open = (state: StateKey, layout: typeof device.layout = 'phone') => {
  device.layout = layout;
  act(() => root.render(<WriteScreen state={state} language="en" />));
};
/** Where the page is, by what is drawn. */
const page = () =>
  ['box', 'message', 'queue', 'timeline', 'guestsTab'].find((testID) => find(testID) != null);

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(device, { backs: [], heard: [], gone: [] });
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

describe('leaving an edit of a scheduled message', () => {
  it.each(['close', 'pull'])('asks nothing while nothing differs, from %s', (way) => {
    open('edit');
    press('type', 'untype', way);

    expect([asked(), page()]).toEqual([false, 'message']);
  });

  it('asks on Close, on a pull down and on the device’s Back', () => {
    for (const way of [() => press('close'), () => press('pull'), goBack]) {
      open('edit');
      press('type');
      way();
      expect([asked(), page()]).toEqual([true, 'box']);
      press(KEEP);
      expect([asked(), words('box')]).toEqual([false, 'Buses']);
      act(() => root.render(null));
    }
  });

  it('takes the device’s Back over the question as Keep editing', () => {
    open('edit');
    press('type', 'close');
    goBack();

    expect([asked(), words('box')]).toEqual([false, 'Buses']);
  });

  it.each(ON_IPAD)('asks on an iPad before %s, and stays until it is answered', (way) => {
    open('edit', 'landscape');
    press('type', way);

    expect([asked(), page(), device.gone]).toEqual([true, 'box', []]);
  });

  const landed = {
    new: ['box', 'New message'],
    waiting: ['queue', ''],
    row: ['message', null],
    other: ['message', null],
    card: ['timeline', ''],
    guests: ['guestsTab', ''],
    tab: ['message', null],
  } as const;

  it.each(ON_IPAD)('saves once, then goes on to %s', (way) => {
    open('edit', 'landscape');
    press('type', way, SAVE);
    const [at, says] = landed[way];

    expect([asked(), page(), words(at)]).toEqual([false, at, says ?? 'Buses 10:00']);
    expect(device.heard).toEqual(['Saved.']);
    expect(device.gone).toEqual(ELSEWHERE[way] ?? []);
  });

  it.each(ON_IPAD)('discards the change, then goes on to %s', (way) => {
    open('edit', 'landscape');
    press('type', way, DISCARD);
    const [at, says] = landed[way];

    expect([asked(), page(), words(at)]).toEqual([false, at, says ?? 'Shuttle times 10:00']);
    expect([device.heard, device.gone]).toEqual([[], ELSEWHERE[way] ?? []]);
  });

  it('goes to the message from Close, with what was answered', () => {
    open('edit');
    press('type', 'close', SAVE);
    expect(words('message')).toBe('Buses 10:00');
    press('edit', 'type', 'close');
    expect(asked()).toBe(false);
    press('edit', 'untype', 'close', DISCARD);

    expect(words('message')).toBe('Buses 10:00');
  });

  it('goes nowhere where Save is refused, and forgets the way it was asked for', () => {
    open('edit-offline', 'landscape');
    press('new', SAVE);
    expect([asked(), words('box')]).toEqual([false, 'Shuttle times refused']);
    press('save');

    expect([page(), device.heard]).toEqual(['message', ['Saved.']]);
  });

  it('has no Save where the words are gone, as the bar has none', () => {
    open('edit');
    press('clear', 'close');

    expect(find(SAVE)?.dataset.kind).toBe('off');
  });

  it('lets the frame hold its own ways out only while a change would be lost', () => {
    open('edit', 'landscape');
    const holds = () => find('frame')?.dataset.holds;
    const before = holds();
    press('type');

    expect([before, holds()]).toEqual(['false', 'true']);
  });

  it('marks the message’s row in the list as it is edited', () => {
    open('edit', 'landscape');

    expect(find('list')?.dataset.selected).toBe('shuttles');
  });
});

it('leaves a new message as it did: a draft is kept and nothing is asked', () => {
  open('written', 'landscape');
  press('type', 'guests');

  expect([asked(), page()]).toEqual([false, 'guestsTab']);
  open('written');
  act(() => root.render(null));
  open('written');
  press('type', 'close');
  expect([asked(), words('list')]).toEqual([false, '1']);
});

describe('Change when, from an edit', () => {
  it('opens at the time that is saved, and Back goes to the edit', () => {
    open('edit-moved');
    press('when');
    expect(find('move')?.dataset.at).toBe('2026-10-31T11:00:00Z');
    goBack();

    expect([find('move'), find('check'), page()]).toEqual([null, null, 'box']);
  });

  it('moves the send and says so, with the words typed still to be answered for', () => {
    open('edit');
    press('type', 'when', 'move');
    expect([words('box'), device.heard]).toEqual(['Buses', ['Scheduled for Sat 31 Oct at 11:00.']]);
    press('close');
    expect(find(QUESTION)?.textContent).toContain('It goes Sat 31 Oct at 11:00 either way.');
    press(DISCARD);

    expect(words('message')).toBe('Shuttle times 11:00');
  });
});

describe('Cancel, on a scheduled message', () => {
  it('asks over the page, and keeps it or takes it away', () => {
    open('cancel-asked');
    expect(words('demo.write.cancelling.body')).toContain('Cancel “Shuttle times”?');
    press('demo.write.scheduled.keep');
    expect([find('demo.write.cancelling'), page()]).toEqual([null, 'message']);
    act(() => root.render(null));
    open('cancel-asked');
    goBack();
    expect([find('demo.write.cancelling'), page()]).toEqual([null, 'message']);
    act(() => root.render(null));
    open('cancel-asked');
    press('demo.write.scheduled.drop');

    expect([find('demo.write.cancelling'), page()]).toEqual([null, undefined]);
  });
});
