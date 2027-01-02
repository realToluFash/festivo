// @vitest-environment jsdom
import { type ComponentProps, type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Picking } from '../datePicker/MomentPick.tsx';
import { heardInOrder, shell, touchIsKept } from '../addingGuests/drawnForTests.tsx';
import type { Layout } from '../guestList/guestListRules.ts';
import { PhoneFoot, TabFade } from '../phoneFoot.tsx';
import type { WriteFrame } from '../writeToGuests/WriteFrame.tsx';
import type { MessagesList } from '../writeToGuests/WriteList.tsx';
import type { Language } from '../writeToGuests/writeWords.ts';
import { AutomaticScreen } from './AutomaticScreen.tsx';
import type { StateKey } from './automaticStates.ts';
import { useFrameBack } from '../writeToGuests/backForTests.ts';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));
const seen = vi.hoisted(() => ({
  picks: '',
  /** What is said and where focus goes, in order. */
  heard: [] as string[],
  focus: [] as string[],
  keys: [] as string[],
  told: [] as string[],
}));

vi.mock('react-native', async () => ({
  ...(await drawn()).REACT_NATIVE,
  AccessibilityInfo: { isReduceMotionEnabled: () => Promise.resolve(false) },
  Switch: ({ testID }: { testID: string }) => <i data-testid={testID} />,
}));
vi.mock('react-native-svg', () => ({ default: () => null, Circle: () => null }));
vi.mock('react-native-safe-area-context', async () => (await drawn()).SAFE_AREA);
vi.mock('expo-router', async () => (await drawn()).ROUTER);
vi.mock('../../components/Field.tsx', async () => (await drawn()).FIELD);
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/ListPicker.tsx', () => ({ ListPicker: () => null }));
vi.mock('../../components/MessageMarks.tsx', () => ({ MessageGlyph: () => null }));
vi.mock('../datePicker/MomentPick.tsx', () => ({
  pick: (picking: Picking) => picking.take({ ...picking.field, date: seen.picks }),
  PickerLayer: () => null,
  rememberOpener: () => undefined,
}));
vi.mock('../../components/ReadOut.tsx', async () => ({
  ...(await drawn()).READ_OUT,
  moveThenSay: (words: string, move: () => void) => {
    seen.heard.push(words);
    setTimeout(move);

    return () => undefined;
  },
  readOut: () => undefined,
}));
vi.mock('../../components/Screen.tsx', async () => (await drawn()).SCREEN);
vi.mock('../../components/Summary.tsx', () => ({ TurningMark: () => null }));
vi.mock('../../components/Text.tsx', async () => ({
  TitleCap: (await import('react')).createContext(1),
}));
vi.mock('../../components/TodayCover.tsx', () => ({ PHONE_TAB_BAR: 0, tabBarFoot: () => 0 }));
vi.mock('../../components/keyboardWatch.ts', () => ({}));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: (view: HTMLElement | null) =>
    seen.focus.push(view?.dataset.testid ?? view?.textContent ?? 'nothing'),
  moveTabletKeys: (view: HTMLElement | null) => seen.keys.push(view?.dataset.testid ?? ''),
  useScreenReaderOn: () => shell.reader,
}));
vi.mock('../../components/settingsShell.ts', () => ({
  useShell: () => ({ layout: shell.layout, tell: (words: string) => seen.told.push(words) }),
  useShellLayout: () => shell.layout,
}));
vi.mock('../../layout/useLayout.ts', () => ({ useSideListWidth: () => 330 }));
vi.mock('../../motion.ts', () => ({ glide: () => ({ start: () => {}, stop: () => {} }) }));
vi.mock('../addingGuests/AddingGuestsColumn.tsx', () => ({
  useFormColumn: () => ({ column: false, measure: null }),
}));
vi.mock('../Behind.tsx', () => import('../behindForTests.tsx'));
vi.mock('../coverEditor/CoverEditorKit.tsx', async () => (await drawn()).KIT);
vi.mock('../events/Route.tsx', async () => (await drawn()).EVENTS_SHELL);
vi.mock('../layerHooks.ts', () => ({
  hiddenBehind: () => ({}),
  useArrival: () => ({ current: null }),
  useLayerScroll: () => ({ offset: { current: 0 }, handlers: {}, laidOut: () => undefined }),
  useRise: () => 0,
}));
vi.mock('../overviewStages/StageMarks.tsx', async () => (await drawn()).MARKS);
vi.mock('../WholeLine.tsx', async () => (await drawn()).WHOLE_LINE);
vi.mock('../writeToGuests/WriteFrame.tsx', () => ({
  useFoot: () => 110,
  useGutter: () => 0,
  WriteFrame: ({ children, ...ways }: ComponentProps<typeof WriteFrame>) => {
    useFrameBack(ways);

    return (
      <PhoneFoot tall={shell.layout === 'phone' ? 112 : null}>
        {children}
        <TabFade testID="fade" />
      </PhoneFoot>
    );
  },
}));
vi.mock('../writeToGuests/WriteLayer.tsx', () => ({
  LayerBody: ({ children }: { children: ReactNode }) => children,
  useKeysAtFoot: () => 0,
  useWholeWindow: () => ({ width: 393, height: 852 }),
}));
vi.mock('../writeToGuests/WriteList.tsx', () => ({
  MessagesList: ({ named, automatic }: ComponentProps<typeof MessagesList>) => (
    <>
      <aside>{named}</aside>
      {automatic}
    </>
  ),
  OnMark: ({ word }: { word: string }) => word,
  useUnbroken: () => (words: string) => words,
}));
vi.mock('./AutomaticInbox.tsx', () => ({ LaterInbox: () => null }));
vi.mock('./AutomaticWho.tsx', () => ({ WhoReached: () => null }));
vi.mock('./AutomaticWhoFoot.tsx', () => ({ useWhoFoot: () => ({ foot: null }) }));
vi.mock('./AutomaticPreview.tsx', () => ({ PreviewSheet: () => null }));
vi.mock('./AutomaticRules.tsx', () => ({ DeliveryRules: () => null }));

const SET = 'demo.automatic.reminders.setDate';
const SHEET = 'demo.replyBy';
const SAVE_MS = 900;

let host: HTMLElement;
let root: Root;

const find = (testID: string) => host.querySelector<HTMLElement>(`[data-testid="${testID}"]`);
const press = (...testIDs: string[]) =>
  testIDs.forEach((testID) => {
    const view = find(testID);
    if (view == null) throw new Error(`${testID} is not on the page`);
    act(() => view.click());
  });
const wait = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));
const open = (state: StateKey, layout: Layout = 'phone', language: Language = 'en') => {
  shell.layout = layout;
  act(() => root.render(<AutomaticScreen key={state} state={state} language={language} />));
};
const rail = () => find('demo.automatic.rail')?.textContent;
const SAVED = 'demo.automatic.dated';
/** The notice's title and what is under it. */
const saved = () => {
  const title = find(`${SAVED}.title`)?.textContent ?? '';

  return [title, find(SAVED)?.textContent?.slice(title.length)];
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  Object.assign(seen, { picks: '2026-11-04', heard: [], focus: [], keys: [], told: [] });
  // Where the notice is on the page is measured in AutomaticNotSaved.test.tsx.
  Object.assign(HTMLElement.prototype, { measureInWindow: () => undefined });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  Object.assign(shell, { layout: 'phone', systemBack: [], reader: false });
  Reflect.deleteProperty(HTMLElement.prototype, 'measureInWindow');
  vi.unstubAllGlobals();
});

describe.each(['phone', 'landscape', 'portrait'] as const)(
  'Set a reply-by date on the timeline, %s (AM-03)',
  (layout) => {
    it('gives the reminders back, says so, and goes to the heading of Reminders to answer', async () => {
      open('timeline', layout);
      const dated = rail();
      open('needs-a-date', layout);
      expect(rail()).toMatch(/^No reply-by date/u);
      press(SET, `${SHEET}.date`, `${SHEET}.save`);
      expect([find(SHEET) != null, rail()?.startsWith('No reply-by date')]).toEqual([true, true]);
      await wait(SAVE_MS);

      expect([find(SHEET), find(SET), rail()]).toEqual([null, null, dated]);
      expect(saved()).toEqual([
        'Saved',
        'Replies close on Wednesday 4 November at 23:59, London time.',
      ]);
      await wait(0);
      expect(seen.focus.at(-1)).toBe('Reminders to answer');
      expect(seen.heard).toEqual([
        'Saved. Replies close on Wednesday 4 November at 23:59, London time.',
      ]);
      expect(seen.told).toEqual([]);
    });

    it('leaves the timeline as it was after a cancel, and goes back to its button', async () => {
      open('needs-a-date', layout);
      const before = rail();
      press(SET, `${SHEET}.date`, `${SHEET}.back`, `${SHEET}.discard.confirm`);
      await wait(0);

      expect([find(SHEET), rail(), find(SAVED)]).toEqual([null, before, null]);
      expect([seen.focus.at(-1), seen.heard]).toEqual([SET, []]);
      expect(seen.keys.at(-1)).toBe(layout === 'phone' ? undefined : SET);
    });

    it('answers Back with the sheet’s own question, and only then leaves the sheet', async () => {
      open('reply-by-chosen', layout);
      const systemBack = () => act(() => void shell.systemBack.at(-1)?.());
      systemBack();
      expect(find(`${SHEET}.discard`)).not.toBeNull();
      systemBack();
      expect([find(`${SHEET}.discard`), find(SHEET) != null]).toEqual([null, true]);
      press(`${SHEET}.back`, `${SHEET}.discard.confirm`);
      await wait(0);

      expect([find(SHEET), find(SET) != null]).toEqual([null, true]);
    });
  },
);

describe('a save of the date that fails', () => {
  it('leaves the timeline alone and keeps the day in the sheet', async () => {
    open('reply-by-saves-slowly');
    const before = rail();
    press(`${SHEET}.save`);
    await wait(4000);

    expect(find(`${SHEET}.failed`)?.textContent).toBe(
      'Not saved. Your changes are still here. Try again.',
    );
    expect([find(`${SHEET}.date`)?.textContent, rail()]).toEqual(['Wed, 4 Nov 2026', before]);
    press(`${SHEET}.save`);
    await wait(4000);
    expect([find(SHEET), find(SAVED) != null]).toEqual([null, true]);
  });
});

describe('the event over the page (screens 194 to 197)', () => {
  const NAMED = /^Adaeze & Tunde’s wedding\u00a0· Thu.5.Nov$/u;
  const inList = () => host.querySelector('aside')?.textContent ?? '';

  it('stands over the timeline and the list on a phone, and is read after its title', () => {
    open('reply-by-saved');

    expect(find('demo.automatic.timeline')?.textContent).toMatch(/^Adaeze.*Nov.*Saved/u);
    const [title, event] = heardInOrder(host);
    expect(title).toBe('Automatic messages');
    expect(event).toMatch(NAMED);
    expect(inList()).toMatch(NAMED);
  });

  it('stands over the list on an upright iPad, and in the menu alone on its side', () => {
    open('reply-by-saved', 'portrait');
    expect(inList()).toMatch(NAMED);
    expect(find('demo.automatic.timeline')?.textContent).not.toContain('Adaeze');

    open('reply-by-saved', 'landscape');
    expect(host.textContent).not.toContain('Adaeze');
  });

  it('is the long name wherever the event is named', () => {
    open('reply-by-long-name');
    const long = 'Adaeze & Tunde’s traditional wedding and thanksgiving\u00a0· Thu';

    expect(find(SHEET)?.textContent).toContain(long);
    expect(find('demo.automatic.timeline')?.textContent).toContain(long);
  });
});

it('leaves the notice in the page until the page is left', async () => {
  open('reply-by-chosen');
  press(`${SHEET}.save`);
  await wait(SAVE_MS);
  await wait(60_000);
  expect(find(SAVED)).not.toBeNull();

  act(() => void shell.systemBack.at(-1)?.());
  press('demo.automatic.summary');
  expect([rail() != null, find(SAVED)]).toEqual([true, null]);
});

it('counts who has not replied from this event’s own guests, with whoever they bring', () => {
  open('reply-by-now');

  expect(find(`${SHEET}.close`)?.textContent).toContain(
    '26 haven’t replied (21 guests and 5 companions).',
  );
});

it('gives somebody who may not edit Reply by the sentence and no way in (board 24)', () => {
  open('needs-a-date-text');

  expect(rail()).toContain('A reply-by date is needed to turn on reminders.');
  expect(find(SET)).toBeNull();
});

it('names the saved day in the language of the page', () => {
  open('reply-by-saved', 'phone', 'fr');

  expect(saved()).toEqual([
    'Enregistré',
    'Les réponses seront closes le mercredi 4 novembre à 23:59, heure de Londres.',
  ]);
});

describe('the foot of the timeline (sc-190505)', () => {
  const FADE_AT = 700;
  const kept = (pageY: number) =>
    touchIsKept(find('demo.automatic.before.switch') ?? document.body, pageY);

  beforeEach(() => {
    Object.assign(HTMLElement.prototype, {
      measureInWindow(this: HTMLElement, tell: (...box: number[]) => void) {
        tell(0, this.dataset.testid === 'fade' ? FADE_AT : 0, 375, 112);
      },
    });
  });

  it('keeps a touch from the switch under it, on a phone alone (screen 197)', () => {
    open('reply-by-saved');
    expect([kept(FADE_AT - 1), kept(FADE_AT)]).toEqual([false, true]);
    open('reply-by-saved', 'portrait');

    expect(kept(FADE_AT)).toBe(false);
  });

  it('ends over it for a screen reader', () => {
    shell.reader = true;
    open('reply-by-saved');

    expect(find('demo.automatic.timeline')?.dataset.under).toBe('112');
  });
});
