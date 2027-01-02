// @vitest-environment jsdom
import { type ComponentProps, type ReactNode, type Ref, act, useEffect, useRef } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AutomaticSummary } from '../automaticMessages/AutomaticSummary.tsx';
import type { Composer } from './WriteComposer.tsx';
import type { WriteFrame } from './WriteFrame.tsx';
import type { GuestsTab } from './WriteGuestsTab.tsx';
import type { MessagePage } from './WriteMessage.tsx';
import { WriteScreen } from './WriteScreen.tsx';
import { BALANCE } from './writeSample.ts';
import type { StateKey } from './writeStates.ts';
import type { Language } from './writeWords.ts';
import { useFrameBack } from './backForTests.ts';

const device = vi.hoisted(() => ({
  layout: 'phone' as 'phone' | 'landscape' | 'portrait',
  backs: [] as (() => void)[],
  credits: 0,
  focus: [] as string[],
}));
const { Drawn, Pressed } = vi.hoisted(() => {
  interface DrawnProps {
    children?: ReactNode;
    ref?: Ref<HTMLElement>;
    testID?: string;
    onPress?: () => void;
    label?: string;
    accessibilityLabel?: string;
    accessibilityState?: { checked?: boolean; selected?: boolean };
  }
  const labelled = ({ accessibilityLabel, accessibilityState: state }: DrawnProps) => ({
    'aria-label': accessibilityLabel,
    'aria-checked': state?.checked,
    'aria-selected': state?.selected,
  });
  const Drawn = ({ children, ref, testID, ...rest }: DrawnProps) => (
    <div ref={ref as Ref<HTMLDivElement>} data-testid={testID} {...labelled(rest)}>
      {children}
    </div>
  );
  const Pressed = ({ children, ref, testID, onPress, label, ...rest }: DrawnProps) => (
    <button
      ref={(view) => {
        if (view != null)
          Object.assign(view, {
            measureInWindow: (at: (x: number, y: number) => void) => at(0, 0),
          });
        if (typeof ref === 'function') ref(view);
        else if (ref != null) ref.current = view;
      }}
      data-testid={testID}
      onClick={onPress}
      {...labelled(rest)}
    >
      {label ?? children}
    </button>
  );

  return { Drawn, Pressed };
});

vi.mock('../Behind.tsx', () => import('../behindForTests.tsx'));
vi.mock('react-native', () => ({
  Animated: { View: Drawn },
  Platform: { OS: 'ios' },
  Pressable: Pressed,
  ScrollView: ({
    keyboardShouldPersistTaps,
    ...rest
  }: ComponentProps<typeof Drawn> & { keyboardShouldPersistTaps?: string }) => (
    <div data-taps={keyboardShouldPersistTaps}>
      <Drawn {...rest} />
    </div>
  ),
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
  Switch: () => null,
  TextInput: { State: { currentlyFocusedInput: () => null } },
  View: Drawn,
  useWindowDimensions: () => ({ width: 393, height: 852, fontScale: 1 }),
}));
vi.mock('react-native-svg', () => ({ default: () => null, Circle: () => null }));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
}));
vi.mock('../../components/Screen.tsx', async () => ({
  SETTLED_MS: 0,
  ScreenScroll: (await import('react')).createContext(null),
  useWindowOrigin: () => 0,
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: (view: HTMLElement | null) =>
    device.focus.push(view?.dataset.testid ?? view?.textContent ?? 'nothing'),
  moveTabletKeys: () => undefined,
  useScreenReaderOn: () => false,
}));
vi.mock('../../components/ReadOut.tsx', () => ({ readOut: () => undefined }));
vi.mock('../../components/keyboardWatch.ts', () => ({ putKeysAway: () => undefined }));
vi.mock('../../components/MessageMarks.tsx', () => ({ MessageGlyph: () => null }));
vi.mock('../../components/Summary.tsx', () => ({ TurningMark: () => null }));
vi.mock('../../components/settingsShell.ts', () => ({
  useShell: () => ({ layout: device.layout, tell: () => undefined }),
  useShellLayout: () => device.layout,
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
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({
  KitMark: () => null,
  LOOK: {},
  Notice: Drawn,
  jewelled: () => ({}),
}));
vi.mock('../events/Route.tsx', () => ({ EventsShell: Drawn }));
vi.mock('../guestList/GuestListParts.tsx', () => ({ Avatar: () => null }));
vi.mock('../layerHooks.ts', () => ({
  hiddenBehind: () => ({}),
  useArrival: () => ({ current: null }),
  useLayerScroll: () => ({ offset: { current: 0 }, handlers: {}, screenScroll: null }),
  useRise: () => 0,
}));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  AtFirstLine: Drawn,
  BarWords: Drawn,
  Chevron: () => null,
  Hairline: () => null,
  JewelDisc: () => null,
  PillWords: Drawn,
  Words: Drawn,
  useMarkSize: (size: number) => size,
  useStacked: () => false,
  useTextScale: () => 1,
}));
vi.mock('../automaticMessages/AutomaticPreview.tsx', () => ({
  PreviewSheet: () => <div data-testid="preview" />,
}));
vi.mock('../automaticMessages/AutomaticReplyBy.tsx', () => ({
  ReplyBySaved: () => null,
  SetReplyBy: () => null,
}));
vi.mock('../automaticMessages/AutomaticRules.tsx', () => ({
  DeliveryRules: () => <div data-testid="rules" />,
}));
vi.mock('../automaticMessages/AutomaticSheet.tsx', () => ({ AutomaticSheet: Drawn }));
vi.mock('../automaticMessages/AutomaticWho.tsx', () => ({ WhoReached: () => null }));
vi.mock('../automaticMessages/AutomaticWhoFoot.tsx', () => ({
  useWhoFoot: () => ({ room: 0, foot: null }),
}));
vi.mock('../automaticMessages/AutomaticSummary.tsx', async (whole) => {
  const real = await whole<{ AutomaticSummary: typeof AutomaticSummary }>();

  return {
    AutomaticSummary: (props: ComponentProps<typeof AutomaticSummary>) => {
      device.credits = props.setup.credits;

      return <real.AutomaticSummary {...props} />;
    },
  };
});
vi.mock('./WriteCheck.tsx', () => ({ CheckSheet: () => null }));
vi.mock('./WriteComposer.tsx', () => ({
  Composer: ({ flow, act: go }: ComponentProps<typeof Composer>) => (
    <div data-testid="composer">
      {flow.written.title}
      <button
        data-testid="type"
        onClick={() => go({ do: 'write', part: { title: 'Parking', wire: 'By the gate.' } })}
      />
      <button data-testid="text" onClick={() => go({ do: 'write', part: { channels: ['sms'] } })} />
      <button
        data-testid="send"
        onClick={() => go({ do: 'confirm', at: '2026-10-24T08:41:00Z', without: null })}
      />
      <button data-testid="shut" onClick={() => go({ do: 'close' })} />
    </div>
  ),
}));
vi.mock('./WriteField.tsx', () => ({ tokenNames: () => ({}) }));
vi.mock('./WriteFrame.tsx', () => ({
  useFrameBar: () => null,
  useFoot: () => 0,
  useGutter: () => 0,
  WriteFrame: ({ children, onArea, ...ways }: ComponentProps<typeof WriteFrame>) => {
    const { backToList } = ways;
    useFrameBack(ways);

    return (
      <>
        {backToList != null && <button data-testid="back" onClick={backToList} />}
        <button data-testid="messages" onClick={() => onArea('messages')} />
        <button data-testid="guests" onClick={() => onArea('guests')} />
        {children}
      </>
    );
  },
}));
vi.mock('./WriteGuestsTab.tsx', () => ({
  GuestsTab: ({ event }: ComponentProps<typeof GuestsTab>) => (
    <div data-testid="guestsTab">{event.name}</div>
  ),
}));
vi.mock('./WriteInsert.tsx', () => ({ InsertMenu: () => null }));
vi.mock('./WriteLayer.tsx', () => ({
  LayerBody: Drawn,
  Over: Drawn,
  useSpot: () => null,
  useWholeWindow: () => ({ width: 393, height: 852 }),
}));
vi.mock('./WriteMessage.tsx', () => ({
  MessagePage: ({ message }: ComponentProps<typeof MessagePage>) => (
    <div data-testid="message">{`${message.state} ${message.left}`}</div>
  ),
}));
vi.mock('./WriteParts.tsx', () => ({
  Card: Drawn,
  HelpLine: ({ words }: { words: string }) => words,
  SectionWord: Drawn,
  WideButton: Pressed,
}));
vi.mock('./WritePicture.tsx', () => ({ BubblesPicture: () => null }));
vi.mock('./WritePreview.tsx', () => ({ PreviewAs: () => null }));
vi.mock('./WriteTalk.tsx', () => ({ TalkPage: () => null, talkName: () => '' }));
vi.mock('./WriteFollowUp.tsx', () => ({ FollowPreview: () => null }));
vi.mock('./WriteQueue.tsx', () => ({ WaitingPage: () => null }));
vi.mock('./WriteToast.tsx', () => ({ BackInTheBox: () => null }));
vi.mock('./WriteTo.tsx', () => ({ ToPicker: () => null }));
vi.mock('./WriteWhen.tsx', () => ({ WhenSheet: () => null }));

const CARD = 'demo.automatic.summary';
const TIMELINE = 'demo.automatic.timeline';
const REMINDERS = 'demo.automatic.reminders.switch';
const QUESTION = 'demo.automatic.off';
const CHANNELS = 'demo.automatic.channels';
const DRAFT = 'demo.write.draft-1';
const SHUTTLES = 'demo.write.message.shuttles';
const TITLE = 'Automatic messages';
const BOTH_ON =
  'Automatic messages. Reminders to answer, On. Next on Wed 28 Oct. Before you come, On. Next on Wed 4 Nov';
const ONE_OFF =
  'Automatic messages. Reminders to answer, Off. Before you come, On. Next on Wed 4 Nov';
const SAVED_MS = 900;
const PADS = ['landscape', 'portrait'] as const;

let host: HTMLElement;
let root: Root;

const find = (testID: string) => host.querySelector<HTMLElement>(`[data-testid="${testID}"]`);
const press = (...testIDs: string[]) =>
  testIDs.forEach((testID) => {
    const view = find(testID);
    if (view == null) throw new Error(`${testID} is not on the page`);
    act(() => view.click());
  });
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const goBack = () => act(() => device.backs.at(-1)?.());
const card = () => find(CARD)?.getAttribute('aria-label');
const words = (testID: string) => find(testID)?.textContent;
const onTop = () =>
  [QUESTION, CHANNELS, 'preview', 'rules', TIMELINE].filter((testID) => find(testID) != null);
const open = (
  state: StateKey,
  {
    layout = 'phone',
    language = 'en',
  }: { layout?: typeof device.layout; language?: Language } = {},
) => {
  device.layout = layout;
  act(() => root.render(<WriteScreen key={state} state={state} language={language} />));
};
const turnOffReminders = () => {
  press(REMINDERS, 'demo.automatic.off.confirm');
  wait(SAVED_MS);
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  Object.assign(device, { backs: [], credits: 0, focus: [] });
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the card is Automatic messages’ own (sc-190522)', () => {
  it.each([
    ['en', BOTH_ON],
    [
      'es',
      'Mensajes automáticos. Recordatorios de respuesta, Activado. Próximo envío: mié, 28 oct. Antes de ir, Activado. Próximo envío: mié, 4 nov',
    ],
    [
      'fr',
      'Messages automatiques. Rappels de réponse, Activé. Prochain envoi le mer. 28 oct. Avant de venir, Activé. Prochain envoi le mer. 4 nov',
    ],
    [
      'pt',
      'Mensagens automáticas. Lembretes de resposta, Ativado. Próximo envio: quarta, 28/10. Antes de ir, Ativado. Próximo envio: quarta, 4/11',
    ],
  ] as const)('says its dates in the page’s language: %s', (language, said) => {
    open('messages', { language });

    expect(card()).toBe(said);
  });

  it('is as the event and the member have it', () => {
    open('draft-event');
    expect(card()).toBe(
      'Automatic messages. Reminders to answer, Off. Before you come, Off. On when the event goes live',
    );
    open('cannot-send');
    expect(card()).toBe(BOTH_ON);
    press(CARD);
    expect([find('demo.automatic.reminders') != null, find(REMINDERS)]).toEqual([true, null]);
  });
});

describe('the timeline opens from the card, and what is changed in it shows there', () => {
  it('takes the page on a phone, with the way back to Messages', () => {
    open('messages');
    expect([onTop(), find('back')]).toEqual([[], null]);
    press(CARD);
    expect(onTop()).toEqual([TIMELINE]);
    turnOffReminders();
    press('back');

    expect([onTop(), card()]).toEqual([[], ONE_OFF]);
  });

  it.each(PADS)('stands beside the list on an iPad, %s', (layout) => {
    open('scheduled', { layout });
    expect([onTop(), find(CARD)?.ariaSelected]).toEqual([[], 'false']);
    press(CARD);
    expect([onTop(), find(CARD)?.ariaSelected]).toEqual([[TIMELINE], 'true']);
    turnOffReminders();

    expect([find('back'), card()]).toEqual([null, ONE_OFF]);
  });

  it.each(['no-conversations', 'draft-event'] as const)(
    'takes the place of the first message on an iPad in %s, and gives it back',
    (state) => {
      open(state, { layout: 'landscape' });
      const start = 'demo.write.start';
      expect([onTop(), find(start) != null]).toEqual([[], true]);
      press(CARD);
      expect([onTop(), find(start)]).toEqual([[TIMELINE], null]);
      press('messages');

      expect([onTop(), find(start) != null]).toEqual([[], true]);
    },
  );
});

describe('nothing written is lost on the way there and back', () => {
  it('keeps a draft and the list it is in on a phone', () => {
    open('messages');
    press('demo.write.new', 'type', 'shut');
    const list = find('demo.write.list');
    press(CARD);
    turnOffReminders();
    press('back');

    expect(find('demo.write.list')).toBe(list);
    press(DRAFT);
    expect(words('composer')).toBe('Parking');
  });

  it.each(PADS)('keeps a message still open as the card is pressed on an iPad, %s', (layout) => {
    open('messages', { layout });
    press('demo.write.new', 'type', CARD);
    expect([find('composer'), onTop()]).toEqual([null, [TIMELINE]]);
    turnOffReminders();
    press(DRAFT);

    expect([words('composer'), onTop(), card()]).toEqual(['Parking', [], ONE_OFF]);
  });

  it('keeps a scheduled message, and a switch as it was turned', () => {
    open('scheduled', { layout: 'landscape' });
    press(CARD);
    turnOffReminders();
    press(SHUTTLES);
    expect(words('message')).toBe('scheduled 0');
    press(CARD);

    expect(find(REMINDERS)?.ariaChecked).toBe('false');
  });

  it('counts a message down under the timeline, and sends it', () => {
    open('counting');
    press('back', CARD);
    wait(3000);
    press('back', SHUTTLES);
    expect(words('message')).toBe('counting 7');
    press('back', CARD);
    wait(7000);
    press('back', SHUTTLES);

    expect(words('message')).toBe('sent 0');
  });

  it('saves a switch after its page is left, and asks nothing over what was opened since', () => {
    open('scheduled', { layout: 'landscape' });
    press(CARD, REMINDERS, 'demo.automatic.off.confirm', 'demo.automatic.before.switch', SHUTTLES);
    wait(SAVED_MS);

    expect([onTop(), card()]).toEqual([[], ONE_OFF]);
  });
});

it.each([
  ['en', 'Something to tell your guests?'],
  ['es', '¿Algo que contar a sus invitados?'],
  ['fr', 'Un message pour vos invités\u00a0?'],
  ['pt', 'Algo a partilhar com os convidados?'],
] as const)('asks for the first message in the page’s language: %s', (language, said) => {
  open('no-conversations', { language });

  expect(words('demo.write.start')).toContain(said);
});

it('takes a press on the list while the keyboard is up', () => {
  open('edit', { layout: 'portrait' });

  expect(find('demo.write.list')?.parentElement?.dataset.taps).toBe('handled');
});

it('has one balance: what a message uses is gone from Automatic messages too', () => {
  open('waiting-in-list');
  expect(device.credits).toBe(0);
  open('messages');
  expect(device.credits).toBe(BALANCE);
  press('demo.write.new', 'type', 'text', 'send');
  wait(9000);
  expect(device.credits).toBe(BALANCE);
  wait(1000);

  expect(device.credits).toBe(0);
});

describe('the device’s Back', () => {
  it.each([
    ['demo.automatic.reminders.channels', CHANNELS],
    ['demo.automatic.reminders.preview', 'preview'],
    ['demo.automatic.rules', 'rules'],
    [REMINDERS, QUESTION],
  ])('closes what %s opened, then the timeline, then leaves', (way, layer) => {
    open('messages');
    press(CARD, way);
    expect(onTop()).toEqual([layer, TIMELINE]);
    goBack();
    expect(onTop()).toEqual([TIMELINE]);
    goBack();

    expect([onTop(), device.backs]).toEqual([[], []]);
  });

  it('leaves an iPad’s timeline where it always stands, and closes one over the first message', () => {
    open('messages', { layout: 'landscape' });
    press('demo.automatic.rules');
    goBack();
    expect([onTop(), device.backs]).toEqual([[TIMELINE], []]);
    open('no-conversations', { layout: 'landscape' });
    press(CARD);
    goBack();

    expect([onTop(), device.backs]).toEqual([[], []]);
  });
});

describe('the screen reader', () => {
  const heard = () => {
    wait(1);

    return device.focus.splice(0);
  };

  it('goes to the timeline’s title as it opens, and back to the card as it closes', () => {
    open('messages');
    press(CARD);
    expect(heard()).toEqual([TITLE]);
    press('back');

    expect(heard()).toEqual([CARD]);
  });

  it('goes to the title from a message beside the list, and is left to what a row opens', () => {
    open('scheduled', { layout: 'landscape' });
    press(CARD);
    expect(heard()).toEqual([TITLE]);
    press(SHUTTLES);

    expect(heard()).toEqual([]);
  });

  it.each([
    'demo.automatic.rules',
    'demo.automatic.reminders.preview',
    'demo.automatic.reminders.channels',
    REMINDERS,
  ])('goes back to %s on an iPad whose card was never pressed', (way) => {
    open('messages', { layout: 'landscape' });
    press(way);
    expect(heard()).toEqual([]);
    goBack();

    expect(heard()).toEqual([way]);
  });
});

it.each([
  ['same-guests', 'Adaeze & Tunde’s wedding'],
  ['later-long-name', 'Adaeze & Tunde’s traditional wedding and thanksgiving'],
] as const)('Guests is about the event the messages are about, %s (sc-190518)', (state, name) => {
  open(state);
  press('guests');

  expect(words('guestsTab')).toBe(name);
});
