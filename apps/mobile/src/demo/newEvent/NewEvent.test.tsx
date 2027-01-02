// @vitest-environment jsdom
import {
  type ComponentProps,
  type ReactNode,
  type Ref,
  act,
  createContext,
  useContext,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ScreenScrollView } from '../../components/Screen.tsx';
import type { Shell } from '../../components/settingsShell.ts';
import { shell } from '../addingGuests/drawnForTests.tsx';
import type { PartActions } from '../coverEditor/CoverPart.tsx';
import { LinkOpens, linkOpening } from '../datePicker/linkOpens.ts';
import { openedFrom } from '../openedFrom.ts';
import { startVisit, visitNow } from '../overviewStages/overviewStagesVisit.ts';
import { TOLD } from '../overviewStages/overviewStagesSample.ts';
import type { Language } from '../replyBy/replyByWords.ts';
import type { Refusal } from '../requiredFields/wholeField.tsx';
import { NewEvent } from './NewEvent.tsx';
import { NEW_ID } from './newEventSample.ts';
import { type Opener, type StateKey, startOf } from './newEventStates.ts';
import { CREATING_MS, LINGERS_MS, OPENING_MS } from './useNewEvent.ts';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));
const seen = vi.hoisted(() => ({
  choose: (_: Date) => undefined as void,
  opensOn: [] as string[],
  said: [] as (string | null)[],
  focus: [] as string[],
  keys: [] as string[],
  keysDown: 0,
  /** How much of the page the keys cover. */
  keysHigh: 0,
  typedHigh: new Set<(high: number) => void>(),
  /** Each field a refusal brought into sight, and the summary with it. */
  brought: [] as string[],
  prevents: false,
  page: { getParent: () => undefined, setOptions: () => undefined },
  onPrevented: (_: { repeat: () => void }) => undefined as void,
}));
const router = vi.hoisted(() => ({ replace: vi.fn(), dismissTo: vi.fn(), push: vi.fn() }));

vi.mock('react-native', async () => (await drawn()).REACT_NATIVE);
vi.mock('react-native-safe-area-context', async () => (await drawn()).SAFE_AREA);
vi.mock('react-native-svg', () => ({
  default: () => null,
  Circle: () => null,
  Path: () => null,
  SvgXml: () => null,
}));
vi.mock('expo-router', async () => ({
  useNavigation: () => seen.page,
  ...(await drawn()).ROUTER,
  router,
  usePreventRemove: (holds: boolean, heard: typeof seen.onPrevented) => {
    seen.prevents = holds;
    seen.onPrevented = heard;
  },
}));
vi.mock('../../components/Field.tsx', async () => {
  const { FIELD } = await drawn();

  return {
    ...FIELD,
    TextField: (props: ComponentProps<typeof FIELD.TextField>) => {
      const field = useRef<HTMLInputElement>(null);
      useImperativeHandle(props.ref, () => {
        const box = field.current as HTMLInputElement;

        return Object.assign(box, { isFocused: () => document.activeElement === box });
      });

      return <FIELD.TextField {...props} ref={field} />;
    },
  };
});
vi.mock('../../components/ListPicker.tsx', () => ({ ListPicker: () => null }));
vi.mock('../../components/MessageMarks.tsx', () => ({ MessageGlyph: () => null }));
vi.mock('@react-native-community/datetimepicker', () => ({
  default: function Calendar({
    value,
    mode,
    onChange,
  }: {
    value: Date;
    mode: string;
    onChange: (event: unknown, picked: Date) => void;
  }) {
    useState(() => seen.opensOn.push(`${mode} ${value.toISOString().slice(0, 16)}`));
    seen.choose = (picked) => onChange({}, picked);

    return null;
  },
  DateTimePickerAndroid: {},
}));
vi.mock('../../../modules/day-choice/index.ts', () => ({ DayChoiceView: null }));
vi.mock('react-i18next', async (original) => {
  const words = { t: (key: string) => key };

  return { ...(await original<object>()), useTranslation: () => words };
});
vi.mock('../../components/SettingsParts.tsx', async () => {
  const { Pressable } = (await drawn()).REACT_NATIVE;

  return {
    Pill: ({ label, ...pill }: { label: string; onPress: () => void; testID: string }) => (
      <Pressable {...pill} accessibilityLabel={label} />
    ),
  };
});
vi.mock('../../components/Title.tsx', () => ({ CappedWholeWords: () => null }));
vi.mock('../../components/ReadOut.tsx', async () => {
  const { useEffect } = await import('react');
  const say = (words: string | null | undefined) => {
    if (words != null) seen.said.push(words);
  };

  return {
    ...(await drawn()).READ_OUT,
    readOut: (words: string) => {
      say(words);

      return () => undefined;
    },
    sayThenMove: (words: string, move: () => void) => {
      say(words);
      move();

      return () => undefined;
    },
    useReadOut: (words: string | null) => useEffect(() => say(words), [words]),
    useSendingWords: (words?: string) => useEffect(() => say(words), [words]),
  };
});
vi.mock('../../components/Screen.tsx', async () => (await drawn()).SCREEN);
vi.mock('../../components/Sheet.tsx', () => ({ useFocusBack: () => undefined }));
vi.mock('../../components/focusedField.ts', () => ({
  fieldListed: () => undefined,
  fieldUnlisted: () => undefined,
  holdPicks: () => undefined,
  picksHeld: () => false,
}));
vi.mock('../../components/keyboardWatch.ts', () => ({
  putKeysAway: () => (seen.keysDown += 1),
  putKeysDownThen: (then: () => void) => {
    seen.keysDown += 1;
    then();

    return () => undefined;
  },
}));
vi.mock('../../components/screenReaderFocus.ts', () => {
  const at = (view: HTMLElement | null) => view?.dataset.testid ?? '';

  return {
    moveScreenReaderFocus: (view: HTMLElement | null) => seen.focus.push(at(view)),
    moveTabletKeys: (view: HTMLElement | null) => seen.keys.push(at(view)),
    useScreenReaderOn: () => false,
  };
});
vi.mock('../../components/settingsShell.ts', () => {
  const ShellContext = createContext<Partial<Shell>>({});

  return {
    ShellContext,
    useShell: () => useContext(ShellContext),
    useShellLayout: () => shell.layout,
  };
});
vi.mock('../../components/SummaryRows.tsx', async () => ({
  TextAction: (await drawn()).REACT_NATIVE.View,
}));
vi.mock('../../components/Text.tsx', async () => ({
  Text: (await drawn()).REACT_NATIVE.View,
  TitleCap: (await import('react')).createContext<number | null>(null),
}));
vi.mock('../../motion.ts', () => ({ glide: () => ({ start: () => undefined }) }));
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => true }));
vi.mock('../addingGuests/AddingGuestsColumn.tsx', () => ({
  useFormColumn: () => ({ column: shell.stacked, measure: null }),
}));
vi.mock('../automaticMessages/AutomaticParts.tsx', async () => (await drawn()).AUTOMATIC);
vi.mock('../Behind.tsx', async () => await import('../behindForTests.tsx'));
vi.mock('../coverEditor/CoverBehind.tsx', () => ({
  Heading: ({ title, aside }: { title: string; aside?: string }) => (
    <h2>{[title, aside].join(' ')}</h2>
  ),
}));
vi.mock('../coverEditor/CoverEditorKit.tsx', async () => ({
  ...(await drawn()).KIT,
  FieldBox: (await drawn()).REACT_NATIVE.View,
  StageLine: ({ kind, words, testID }: { kind: string; words: string; testID: string }) => (
    <p data-testid={testID} data-kind={kind}>
      {words}
    </p>
  ),
}));
vi.mock('../coverEditor/CoverPart.tsx', () => ({
  NewEventCover: ({
    flow,
    actions,
  }: {
    flow: { pending: unknown; saving: number | null };
    actions: PartActions;
  }) => (
    <button
      data-testid="cover"
      data-photo={flow.pending != null}
      disabled={flow.saving != null}
      onClick={flow.pending == null ? actions.onUpload : actions.onRemove}
    />
  ),
}));
vi.mock('../coverEditor/CropEditor.tsx', () => ({
  CropEditor: ({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) => (
    <div data-testid="crop">
      <button data-testid="crop.done" onClick={onDone} />
      <button data-testid="crop.cancel" onClick={onCancel} />
    </div>
  ),
}));
vi.mock('../requiredFields/wholeField.tsx', async () => {
  const { useEffect } = await import('react');
  const { View } = (await drawn()).REACT_NATIVE;
  const wordsIn = (view: { current: unknown }) =>
    (view.current as HTMLElement | null)?.textContent ?? '';

  return {
    Shown: ({ shown, ...rest }: { shown?: Ref<HTMLDivElement>; children: ReactNode }) => (
      <View {...rest} {...(shown != null && { ref: shown })} />
    ),
    TypedBox: View,
    BringRefused: ({ refusal }: { refusal: Refusal | null }) => {
      useEffect(() => {
        if (refusal != null)
          seen.brought.push(`${wordsIn(refusal.summary)} | ${wordsIn(refusal.shown)}`);
      }, [refusal]);

      return null;
    },
  };
});
vi.mock('../FieldHint.tsx', () => ({ FieldHint: () => null }));
vi.mock('../layerHooks.ts', () => ({
  hiddenBehind: (covered: boolean) => ({ accessibilityElementsHidden: covered }),
  useArrival: () => ({ current: null }),
  useRise: () => 0,
}));
vi.mock('../overviewStages/StageMarks.tsx', async () => (await drawn()).MARKS);
vi.mock('../settings/Frame.tsx', async () => {
  const { ShellContext } = await import('../../components/settingsShell.ts');

  return {
    Landscape: ({ at, children }: { at: string; children: ReactNode }) => {
      const { onTab } = useContext(ShellContext) as Shell;

      return (
        <div>
          <button data-testid="tab.Events" data-at={at} onClick={() => onTab('Events')} />
          <button data-testid="tab.Settings" onClick={() => onTab('Settings')} />
          {children}
        </div>
      );
    },
  };
});
vi.mock('../settings/Route.tsx', () => ({
  settingsHref: (_viewer: string, section: string | null) => `settings ${section ?? ''}`.trim(),
}));
vi.mock('../WholeLine.tsx', async () => (await drawn()).WHOLE_LINE);
vi.mock('../writeToGuests/WriteLayer.tsx', async () => {
  const { ScreenScroll } = await import('../../components/Screen.tsx');

  return {
    LayerBody: ({ handle, children }: { handle?: Ref<unknown>; children: ReactNode }) => {
      useImperativeHandle(handle, () => ({ show: () => undefined }));

      return (
        <ScreenScroll.Provider
          value={{ focusedGroup: seen.typedHigh } as unknown as ScreenScrollView}
        >
          <main>{children}</main>
        </ScreenScroll.Provider>
      );
    },
    Over: ({
      head,
      children,
      testID,
    }: {
      head: ReactNode;
      children: ReactNode;
      testID: string;
    }) => (
      <section data-testid={testID}>
        {head}
        {children}
      </section>
    ),
    useKeysAtFoot: () => seen.keysHigh,
    useWholeWindow: () => ({ width: 393, height: 852 }),
  };
});

const NAME = 'Adaeze & Tunde’s wedding';
const LEFT_BY = 'demo.newEvent.leaving';
const HINT = 'Type at least 3 characters to see suggestions.';

let host: HTMLElement;
let root: Root;

const draw = (state: StateKey, { language = 'en', opener = 'today' }: Drawing = {}) =>
  act(() =>
    root.render(
      <ShellOf>
        <NewEvent start={startOf(state)} language={language} opener={opener} />
      </ShellOf>,
    ),
  );
interface Drawing {
  language?: Language;
  opener?: Opener;
}

const { ShellContext } = await import('../../components/settingsShell.ts');
const HELD = { onTab: vi.fn(), toSettings: vi.fn(), openSection: vi.fn() } as unknown as Shell;
const ShellOf = ({ children }: { children: ReactNode }) => (
  <ShellContext.Provider value={HELD}>{children}</ShellContext.Provider>
);

const at = (id: string) =>
  host.querySelector<HTMLInputElement>(
    `[data-testid="${id.includes('demo') ? id : `demo.newEvent.${id}`}"]`,
  );
const part = (id: string) => at(`demo.editPart.${id}`);
const click = (view: HTMLElement | null) => {
  if (view == null) throw new Error('It is not on the page.');
  act(() => view.click());
};
const press = (id: string) => click(at(id));
const loose = (id: string) => click(host.querySelector<HTMLElement>(`[data-testid="${id}"]`));
const type = (id: string, words: string) =>
  act(() => {
    const field = part(id);
    if (field == null) throw new Error(`${id} is not on the page.`);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, words);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
const openPicker = (id: string) => click(part(`dates.${id}`));
const pick = (id: string, { date = '2026-01-01', time = '12:00' }) => {
  openPicker(id);
  act(() => seen.choose(new Date(`${date}T${time}:00Z`)));
  loose('events.pick.done');
};
const scrim = () => host.querySelector<HTMLElement>('[data-modal="true"] > [aria-label]');
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const create = () => press('create');
const goesThrough = () => {
  wait(CREATING_MS);
  wait(OPENING_MS);
};
const says = () => host.textContent ?? '';
const made = () => visitNow().events[NEW_ID]?.told;
const chosen = (id: string) => part(id)?.getAttribute('aria-label');

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(seen, {
    opensOn: [],
    said: [],
    focus: [],
    keys: [],
    keysDown: 0,
    keysHigh: 0,
    brought: [],
  });
  Object.assign(shell, { layout: 'phone', textScale: 1, stacked: false, tall: {} });
  vi.clearAllMocks();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  startVisit({ state: 'setup', told: TOLD.setup, bar: null, allOpen: false }, []);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('from an empty form to the event', () => {
  it('is filled in, created, and its Overview opens by itself', () => {
    draw('empty');
    expect(made()).toBeUndefined();
    type('name.field', NAME);
    press('type');
    press('types.of.wedding');
    pick('starts.date', { date: '2026-11-05' });
    pick('starts.time', { time: '18:00' });
    pick('ends.time', { time: '23:30' });
    expect(seen.opensOn).toEqual([
      'date 2026-10-24T12:00',
      'time 2026-11-05T12:00',
      'time 2026-11-05T12:00',
    ]);
    create();
    expect(at('create')?.textContent).toBe('Creating…');
    expect(seen.said).toContain('Creating…');
    wait(CREATING_MS);
    expect(at('line')?.textContent).toBe('Created. Opening the event.');
    expect(router.replace).not.toHaveBeenCalled();
    wait(OPENING_MS);

    expect(router.replace).toHaveBeenCalledExactlyOnceWith('/demo/overview-stages?event=evt-new');
    expect(made()?.event).toMatchObject({
      name: NAME,
      type: 'wedding',
      status: 'draft',
      startsAt: '2026-11-05T18:00:00.000Z',
      endsAt: '2026-11-05T23:30:00.000Z',
      hosts: [],
    });
    expect(made()?.guests.list).toBe(0);
  });

  it('sends one request for any number of presses, and nothing else answers meanwhile', () => {
    draw('next-not-created');
    act(() => {
      at('create')?.click();
      at('create')?.click();
    });
    create();
    press('back');
    act(() => void shell.systemBack.at(-1)?.());
    act(() => seen.onPrevented({ repeat: () => undefined }));
    click(part('dates.starts.date'));
    loose('cover');
    expect([at(LEFT_BY), seen.opensOn]).toEqual([null, []]);
    expect(at('create')?.dataset.disabled).toBe('true');
    wait(CREATING_MS);

    expect(at('line')?.textContent).toBe('Not created. Nothing was saved. Try again.');
    wait(10 * CREATING_MS);
    expect(at('line')?.dataset.kind).toBe('fail');
  });

  it('keeps what was typed after a failure, and the next press creates it', () => {
    draw('next-not-created');
    create();
    wait(CREATING_MS);
    expect(part('name.field')?.value).toBe(NAME);
    type('name.field', `${NAME}!`);
    expect(at('line')).toBeNull();
    create();
    goesThrough();

    expect(made()?.event.name).toBe(`${NAME}!`);
    expect(router.replace).toHaveBeenCalledTimes(1);
  });

  it('is refused by an organisation that is read-only, and keeps the form', () => {
    draw('next-read-only');
    create();
    wait(CREATING_MS);
    expect(says()).toContain('Ire Events is read-only until the payment is made.');
    expect(at('under')?.dataset.unheard).toBe('true');
    press('readOnly.back');
    expect(at('readOnly')).toBeNull();
    wait(1);
    expect(seen.focus.at(-1)).toBe('demo.newEvent.create');
    create();
    goesThrough();

    expect(router.replace).toHaveBeenCalledTimes(1);
  });

  it('holds a passing state long enough to be looked at, from its own link alone', () => {
    draw('creating');
    wait(LINGERS_MS - 1);
    expect(at('create')?.textContent).toBe('Creating…');
    wait(1);
    wait(OPENING_MS);
    expect(router.replace).toHaveBeenCalledTimes(1);
  });
});

describe('a refused press', () => {
  it('names what is missing, goes to the first of them and takes each out as it is filled in', () => {
    draw('empty');
    expect(at('summary')).toBeNull();
    create();
    expect(at('summary')?.textContent).toBe(
      '4 required fields are missingEvent name, Type, Starts, Ends.',
    );
    expect(document.activeElement).toBe(part('name.field'));
    expect(seen.said).toContain(
      '4 required fields are missing Event name, Type, Starts, Ends. Give the event a name.',
    );
    type('name.field', NAME);
    expect(at('summary')?.textContent).toContain('3 required fields are missing');
    create();
    expect(seen.focus.at(-1)).toBe('demo.newEvent.type');
    goesThrough();

    expect(router.replace).not.toHaveBeenCalled();
  });

  it.each([
    ['phone', []],
    ['landscape', ['demo.newEvent.type']],
  ] as const)('puts the keyboard away for a box, and not for a field, on a %s', (layout, keys) => {
    shell.layout = layout;
    draw('empty');
    create();
    expect([seen.keysDown, seen.keys]).toEqual([0, []]);
    type('name.field', NAME);
    create();

    expect([seen.keysDown, seen.keys]).toEqual([1, keys]);
  });

  it('brings all of the first refused field into sight, and the summary with it', () => {
    draw('ends-missing');
    create();
    type('name.field', `${NAME}!`);

    expect(seen.brought).toHaveLength(1);
    expect(seen.brought[0]).toMatch(
      /^1 required field is missingEnds\. \| EndsRequired.*Date.*Time/,
    );
  });

  it.each([
    ['refused-four', 'Event name'],
    ['zone-none', 'Starts'],
  ] as const)('brings the field itself, label first: %s', (state, label) => {
    draw(state);
    create();

    expect(seen.brought.at(-1)).toContain(` | ${label}`);
  });

  it('is put right, and then the event is created', () => {
    draw('refused-end-host');
    expect(at('summary')?.textContent).toContain('Ends, Host 2.');
    pick('ends.date', { date: '2026-11-07' });
    expect(chosen('dates.ends.date')).toContain('2026');
    expect(chosen('dates.ends.time')).toBe('Ends, Time, Not chosen');
    expect(at('summary')?.textContent).toBe('2 required fields are missingEnds, Host 2.');
    pick('ends.time', { time: '15:00' });
    expect(at('summary')?.textContent).toBe('1 required field is missingHost 2.');
    type('hosts.name.2', 'Tunde Bakare');
    expect(at('summary')).toBeNull();
    create();
    goesThrough();

    expect(made()?.event).toMatchObject({
      hosts: ['Adaeze Obi', 'Tunde Bakare'],
      endsAt: '2026-11-07T15:00:00.000Z',
    });
  });

  it('says so over the button where nothing is missing, and the reader hears it once', () => {
    draw('filled');
    pick('ends.date', { date: '2026-11-04' });
    expect(part('dates.ends.error')).toBeNull();
    create();

    expect([at('summary'), at('line')?.textContent]).toEqual([
      null,
      '1 field needs fixing, so nothing was sent.',
    ]);
    expect(seen.said).toContain(
      '1 field needs fixing, so nothing was sent. The end is before the start. Choose a later end.',
    );
    expect(seen.said).not.toContain('1 field needs fixing, so nothing was sent.');
    expect(seen.focus.at(-1)).toBe('demo.editPart.dates.ends.date');
  });

  it('refuses a name said twice at the second, only once it is pressed', () => {
    draw('filled');
    type('hosts.name.2', 'Adaeze Obi');
    expect(part('hosts.name.2.error')).toBeNull();
    create();
    expect(part('hosts.name.2.error')?.textContent).toBe('Adaeze Obi is already a host.');
  });

  it.each<[Language, string]>([
    ['es', 'Faltan 2 campos obligatorios'],
    ['fr', 'Il manque 2 champs obligatoires'],
    ['pt', 'Falta preencher 2 campos obrigatórios'],
  ])('is told in %s', (language, title) => {
    draw('refused', { language });
    expect(at('summary')?.textContent).toContain(title);
  });
});

describe('a calendar closed with no day chosen', () => {
  const dates = () =>
    ['starts.date', 'starts.time', 'ends.date', 'ends.time'].map((id) => chosen(`dates.${id}`));

  it.each<[string, StateKey, string]>([
    ['starts.date', 'empty', 'date 2026-10-24T12:00'],
    ['ends.date', 'empty', 'date 2026-10-24T12:00'],
    ['ends.date', 'refused-end-host', 'date 2026-11-05T12:00'],
  ])('leaves %s as it was, from %s', (id, state, opensOn) => {
    draw(state);
    const was = [dates(), at('summary')?.textContent, seen.prevents];
    expect(chosen(`dates.${id}`)).toContain('Not chosen');
    openPicker(id);
    expect(seen.opensOn).toEqual([opensOn]);
    expect(scrim()?.getAttribute('aria-label')).toBe('toast.close');
    click(scrim());

    expect(scrim()).toBeNull();
    expect([dates(), at('summary')?.textContent, seen.prevents]).toEqual(was);
  });

  it('keeps a day that was chosen', () => {
    draw('empty');
    openPicker('starts.date');
    act(() => seen.choose(new Date('2026-11-05T12:00:00Z')));
    click(scrim());

    expect(chosen('dates.starts.date')).toContain('2026');
    expect(chosen('dates.starts.time')).toBe('Starts, Time, Not chosen');
  });
});

describe('the title over a calendar and over a clock', () => {
  it.each<[Language, string, string]>([
    ['en', 'London time', 'Times in London'],
    ['fr', 'Heure de Londres', 'Heures dans le fuseau Londres'],
  ])('is short over the date, and as it was over the time: %s', (language, date, time) => {
    draw('filled', { language });
    openPicker('starts.date');
    expect(host.querySelector('[data-testid="datePicker.title"]')?.textContent).toBe(date);
    click(scrim());
    openPicker('ends.time');
    expect(host.querySelector('[data-modal="true"]')?.textContent).toContain(time);
  });

  it('is there at once from a link that opens on the start’s calendar', () => {
    const link = linkOpening({ day: '2026-11-15' });
    act(() =>
      root.render(
        <LinkOpens.Provider value={link}>
          <ShellOf>
            <NewEvent start={startOf('filled')} language="en" opener="today" />
          </ShellOf>
        </LinkOpens.Provider>,
      ),
    );
    expect(seen.opensOn).toEqual(['date 2026-11-15T18:00']);
    loose('events.pick.done');
    expect(chosen('dates.starts.date')).toContain('15 Nov 2026');
  });
});

describe('ways off the page', () => {
  it.each<[Opener, string]>([
    ['today', '/demo/today'],
    ['events', '/demo/events'],
    ['calendar', '/demo/calendar'],
    ['enquiry', '/demo/enquiries/enq-ifeoma-event?state=open-admin'],
  ])('goes back to %s at once with nothing typed', (opener, href) => {
    draw('empty', { opener });
    expect(seen.prevents).toBe(false);
    press('back');

    expect(at(LEFT_BY)).toBeNull();
    expect(router.dismissTo).toHaveBeenCalledExactlyOnceWith(href);
  });

  it('goes back to the very page it was opened from, where that is still under it', () => {
    const back = vi.fn();
    const lets = openedFrom.keep({ under: () => ({ screen: 'today', pages: 1 }), back });
    draw('empty', { opener: 'today' });
    press('back');
    lets();

    expect(back).toHaveBeenCalledExactlyOnceWith(1);
    expect(router.dismissTo).not.toHaveBeenCalled();
  });

  const ways: [string, () => void, () => unknown][] = [
    ['Cancel', () => press('back'), () => router.dismissTo.mock.lastCall?.[0]],
    [
      'Back and Escape',
      () => act(() => void shell.systemBack.at(-1)?.()),
      () => router.dismissTo.mock.lastCall?.[0],
    ],
    [
      'another place in the sidebar',
      () => loose('tab.Events'),
      () => router.dismissTo.mock.lastCall?.[0],
    ],
    ['Settings', () => loose('tab.Settings'), () => router.replace.mock.lastCall?.[0]],
    [
      'a swipe back',
      () => act(() => seen.onPrevented({ repeat: () => router.push('repeated') })),
      () => router.push.mock.lastCall?.[0],
    ],
  ];
  it.each(ways)('asks before %s, and does as it was asked once it is answered', (_, go, went) => {
    shell.layout = 'landscape';
    draw('empty');
    type('name.field', NAME);
    expect(seen.prevents).toBe(true);
    go();
    expect(says()).toContain('Leave without saving?');
    press('leaving.keep');
    expect([at(LEFT_BY), part('name.field')?.value, went()]).toEqual([null, NAME, undefined]);
    go();
    press('leaving.confirm');

    expect(went()).toBeTruthy();
    expect(seen.prevents).toBe(false);
  });

  it('gives the reader and an iPad’s keyboard back to Cancel once it is kept', () => {
    shell.layout = 'landscape';
    draw('filled');
    press('back');
    press('leaving.keep');
    wait(1);

    expect(seen.focus.at(-1)).toBe('demo.newEvent.back');
    expect(seen.keys.at(-1)).toBe('demo.newEvent.back');
  });

  it('counts a photo, a lead and nothing else that is only opened', () => {
    draw('enquiry', { opener: 'enquiry' });
    press('lead.change');
    act(() => void shell.systemBack.at(-1)?.());
    expect(seen.prevents).toBe(false);
    press('lead.remove');
    expect(seen.prevents).toBe(true);
    press('lead.chooseLead');
    click(host.querySelector<HTMLElement>('[data-testid="demo.newEvent.leads.of.Bisi Adewale"]'));
    expect(seen.prevents).toBe(false);
    loose('cover');
    wait(400);
    loose('crop.done');
    wait(3000);
    expect(host.querySelector<HTMLElement>('[data-testid="cover"]')?.dataset.photo).toBe('true');
    expect(seen.prevents).toBe(true);
  });
});

describe('a venue in another time zone', () => {
  const choose = () => {
    draw('filled');
    type('venue.address', 'Admiralty');
    click(part('venue.suggestion.0'));
  };

  it('is used, and the dates and times stay as they were typed', () => {
    choose();
    expect(part('venue.address')?.value).toBe('18 Admiralty Way, Lekki, Lagos');
    expect(part('venue.name')?.value).toBe('The Ashcombe Rooms');
    click(part('venue.zone.use'));

    expect(says()).toContain('When Times in Lagos');
    expect(chosen('dates.starts.time')).toBe('Starts, Time, 18:00');
    expect(at('zone.zone')?.getAttribute('aria-label')).toContain('Lagos');
  });

  it('is kept as it is, with the event in its own', () => {
    choose();
    click(part('venue.zone.keep'));
    expect(part('venue.zone')).toBeNull();
    expect(says()).toContain('When Times in London');
    create();
    goesThrough();
    expect(made()?.event).toMatchObject({
      timeZone: 'Europe/London',
      venue: { address: '18 Admiralty Way, Lekki, Lagos' },
    });
  });

  it('is no longer asked about once the Time zone card has it', () => {
    choose();
    expect(part('venue.zone')).not.toBeNull();
    expect(says()).not.toContain(HINT);
    press('zone.zone');
    click(at('demo.editPart.zone.of.Africa/Lagos'));

    expect(says()).toContain('When Times in Lagos');
    expect(part('venue.zone')).toBeNull();
    expect(says()).toContain(HINT);
  });

  it('moves a time its clocks skip, whichever way the zone is chosen', () => {
    draw('filled');
    pick('starts.date', { date: '2027-03-28' });
    pick('starts.time', { time: '01:30' });
    expect(chosen('dates.starts.time')).toBe('Starts, Time, 02:30');
    expect(part('dates.starts.changed')?.textContent).toBe('Changed to 02:30.');
    pick('starts.time', { time: '02:30' });
    press('zone.zone');
    click(at('demo.editPart.zone.of.Europe/Paris'));

    expect(chosen('dates.starts.time')).toBe('Starts, Time, 03:30');
  });
});

describe('the time zone and currency it names (sc-190508)', () => {
  const box = (id: string) => at(`zone.${id}`)?.getAttribute('aria-label');

  it('opens the zones on the whole list, with nothing to search it by (DR-190508-02)', () => {
    draw('new-york-zone');

    expect(at('demo.editPart.zone.search')).toBeNull();
    expect(at('demo.editPart.zone.of.America/New_York')?.textContent).toContain(
      'New York (UTC-04:00)',
    );
    expect(at('demo.editPart.zone.of.Africa/Lagos')?.textContent).toContain('Lagos (UTC+01:00)');
  });

  it('follows the start as it changes, before anything is saved', () => {
    draw('new-york');
    expect(box('zone')).toBe('Time zone, Required, New York (UTC-04:00)');
    pick('starts.date', { date: '2027-01-20' });

    expect(box('zone')).toBe('Time zone, Required, New York (UTC-05:00)');
  });

  it('asks for each where there is none, and names no city', () => {
    draw('zone-none');

    expect(box('zone')).toBe('Time zone, Required, Not chosen');
    expect(box('currency')).toBe('Currency, Required, Not chosen');
    expect(says()).toContain('Choose a currency');
    expect(says()).not.toContain('Times in');
  });

  it('counts a blank time zone alone, and keeps its mark once one is chosen (sc-190500)', () => {
    draw('zone-missing');
    create();

    expect(at('summary')?.textContent).toBe('1 required field is missingTime zone.');
    expect(at('zone.zone.error')?.textContent).toBe('Choose a time zone from the list.');

    press('zone.zone');
    click(at('demo.editPart.zone.of.Africa/Lagos'));

    expect(at('summary')).toBeNull();
    expect(at('zone.zone.error')).toBeNull();
    expect(box('zone')).toMatch(/^Time zone, Required, Lagos/);
  });

  it('is not created with no time zone, all else filled in, until one is chosen', () => {
    draw('zone-none');
    pick('starts.date', { date: '2026-11-05' });
    pick('starts.time', { time: '18:00' });
    pick('ends.date', { date: '2026-11-05' });
    pick('ends.time', { time: '23:00' });
    press('zone.currency');
    press('currencies.of.EUR');
    create();
    goesThrough();

    expect(made()).toBeUndefined();
    expect(at('summary')?.textContent).toContain('Time zone.');
    expect(at('zone.zone.error')?.textContent).toBe('Choose a time zone from the list.');

    press('zone.zone');
    click(host.querySelector<HTMLElement>('[data-testid="demo.editPart.zone.of.Africa/Lagos"]'));
    expect(at('zone.zone.error')).toBeNull();
    create();
    goesThrough();

    expect(made()?.event).toMatchObject({
      timeZone: 'Africa/Lagos',
      currency: 'EUR',
      startsAt: '2026-11-05T17:00:00.000Z',
    });
  });

  it.each<[Language, string]>([
    ['en', 'Times in Aden'],
    ['es', 'Horas en Adén'],
    ['fr', 'Heures dans le fuseau Aden'],
    ['pt', 'Horas no fuso horário Adem'],
  ])('opens the start’s clock from its link, titled by the city: %s', (language, title) => {
    draw('aden-start', { language });

    expect(seen.opensOn).toEqual(['time 2026-11-05T18:00']);
    expect(host.querySelector('[data-modal="true"]')?.textContent).toContain(title);
  });

  it('shows a zone and a code with no name once each', () => {
    draw('zone-unlisted');

    expect(box('zone')).toBe('Time zone, Required, Rio Gallegos');
    expect(box('currency')).toBe('Currency, Required, ZWL (no longer in use)');
    expect(says()).toContain('When Times in Rio Gallegos');
  });

  it('goes with the event it creates (DR-190508-04)', () => {
    draw('lagos');
    create();
    goesThrough();

    expect(made()?.event).toMatchObject({
      name: 'Adaeze & Tunde’s wedding',
      timeZone: 'Africa/Lagos',
      currency: 'NGN',
      startsAt: '2026-11-05T17:00:00.000Z',
    });
    expect(visitNow().justMade).toBe(true);
  });
});

describe('from an enquiry', () => {
  it('says whose, and has a lead to change or do without', () => {
    draw('enquiry', { opener: 'enquiry' });
    expect(at('filled')?.textContent).toBe(
      'Filled in from Ifeoma Chukwu’s enquiry. Check each field before you create the event.',
    );
    expect(part('name.field')?.value).toBe('Ifeoma Chukwu · Birthday');
    expect(says()).toContain('From the budget in the enquiry.');
    press('lead.remove');
    expect(says()).toContain('Bisi Adewale won’t be given a role on this event.');
    press('lead.chooseLead');
    click(host.querySelector<HTMLElement>('[data-testid="demo.newEvent.leads.of.Amaka Obi"]'));

    expect(says()).toContain('Amaka Obi');
    expect(says()).toContain('They get the event role Lead when you create the event.');
  });

  it('is named in the reader’s language', () => {
    draw('enquiry', { language: 'es' });
    expect(part('name.field')?.value).toBe('Ifeoma Chukwu · Cumpleaños');
  });

  it('stops saying where the currency is from once it is another', () => {
    draw('enquiry');
    press('zone.currency');
    press('currencies.of.EUR');
    expect(says()).not.toContain('From the budget in the enquiry.');
    expect(at('zone.currency')?.getAttribute('aria-label')).toBe('Currency, Required, Euro (EUR)');
  });
});

describe('hosts', () => {
  it('open at a link with the moves of the one it names', () => {
    draw('hosts');
    expect([part('hosts.row.0.moves'), part('hosts.row.1.moves')?.childElementCount]).toEqual([
      null,
      2,
    ]);
  });

  it('are asked for in the reader’s language, and one alone needs no name', () => {
    draw('empty', { language: 'fr' });
    expect(part('hosts.name.1')?.placeholder).toBe('Nom de l’hôte');
    create();
    expect(part('hosts.name.1.error')).toBeNull();
  });
});

describe('in every layout', () => {
  it.each(['phone', 'landscape', 'portrait'] as const)(
    'has its cards in one order, %s',
    (layout) => {
      shell.layout = layout;
      draw('enquiry');

      expect([...host.querySelectorAll('h2')].map((one) => one.textContent?.trim())).toEqual([
        'About the event',
        'When Times in London',
        'Venue',
        'Hosted by',
        'Lead',
        'Cover photo',
        'Time zone and currency',
      ]);
    },
  );

  /** An iPhone SE with its keys up, and the largest text. */
  const typingIn = (high: number) => {
    Object.assign(shell, {
      stacked: true,
      tall: { 'demo.newEvent': 647, 'demo.newEvent.top': 70, 'demo.newEvent.ends': 81 },
    });
    seen.keysHigh = 260;
    draw('filled');
    act(() => seen.typedHigh.forEach((tell) => tell(high)));
  };
  beforeEach(() => {
    Object.assign(HTMLElement.prototype, { measureInWindow: () => undefined });
  });
  const inForm = (id: string) => {
    const views = host.querySelectorAll(`[data-testid="demo.newEvent.${id}"]`);
    expect(views).toHaveLength(1);

    return views[0]?.closest('main') != null;
  };

  it.each([
    [207, { create: false, back: false }],
    [208, { create: true, back: false }],
    [318, { create: true, back: true }],
  ])('keeps out of the way of a field %i tall, with the keys up', (high, into) => {
    typingIn(high);

    expect({ create: inForm('create'), back: inForm('back') }).toEqual(into);
  });

  it('has Create event at the foot again once the keys go, and the reader on it if it was pressed', () => {
    typingIn(318);
    create();
    expect(seen.focus).toEqual([]);
    seen.keysHigh = 0;
    draw('filled');

    expect([inForm('create'), inForm('back')]).toEqual([false, false]);
    expect(seen.focus).toEqual(['demo.newEvent.create']);
  });
});
