// @vitest-environment jsdom
import { type ReactNode, type Ref, act, useImperativeHandle, useRef } from 'react';
import type { TextInputInstance } from 'react-native';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Composer } from './WriteComposer.tsx';
import { SpeechProvider } from './WriteSpeech.tsx';
import { type Act, type Flow, writtenTo } from './writeFlow.ts';
import { CHOSEN } from './writeSample.ts';
import { COMING, type StateKey, STARTS } from './writeStates.ts';
import type { Rests } from './useRest.ts';
import { type Language, STORY_WORDS } from './writeWords.ts';

const device = vi.hoisted(() => ({
  layout: 'phone' as 'phone' | 'landscape' | 'portrait',
  stacked: false,
  keysUp: false,
  reader: false,
  keys: 0,
  foot: 0,
  scroll: (_y: number) => undefined as void,
  sized: (_room: number) => undefined as void,
  shown: 0,
  glided: [] as number[],
  rests: undefined as Rests | undefined,
  heard: [] as string[],
  caret: (_at: number) => undefined as void,
}));
const { Drawn, Pressed } = vi.hoisted(() => {
  interface DrawnProps {
    children?: ReactNode;
    testID?: string;
    label?: string;
    spoken?: string;
    pointerEvents?: string;
    accessibilityLabel?: string;
    accessibilityElementsHidden?: boolean;
    onPress?: () => void;
    style?: unknown;
  }
  const flat = (style: unknown): Record<string, number> =>
    Object.assign(
      {},
      ...[typeof style === 'function' ? style({ pressed: false }) : style]
        .flat(Infinity)
        .filter(Boolean),
    );

  return {
    Drawn: ({ children, testID, ...rest }: DrawnProps) => (
      <div
        data-testid={testID}
        aria-label={rest.accessibilityLabel}
        aria-hidden={rest.accessibilityElementsHidden}
        data-foot={flat(rest.style)['paddingBottom']}
        data-tall={flat(rest.style)['minHeight']}
        data-basis={flat(rest.style)['flexBasis']}
        data-wraps={flat(rest.style)['flexWrap']}
        data-touch={rest.pointerEvents}
      >
        {children}
      </div>
    ),
    Pressed: ({ children, testID, label, onPress, style, ...rest }: DrawnProps) => (
      <button
        data-testid={testID}
        aria-label={rest.spoken ?? rest.accessibilityLabel}
        data-room={`${flat(style)['paddingVertical']} ${flat(style)['marginVertical']}`}
        onClick={onPress}
      >
        {label ?? children}
      </button>
    ),
  };
});

vi.mock('react-native', async () => {
  const { useLayoutEffect } = await import('react');
  type Told = (event: { nativeEvent: { layout: { y: number; height: number } } }) => void;

  return {
    Platform: { OS: 'ios' },
    Pressable: Pressed,
    StyleSheet: { create: (styles: unknown) => styles },
    View: ({ onLayout, ...rest }: { onLayout?: Told; testID?: string }) => {
      useLayoutEffect(() => {
        if (rest.testID !== 'demo.write.composer')
          onLayout?.({ nativeEvent: { layout: { y: 10, height: 40 } } });
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);

      return <Drawn {...rest} />;
    },
  };
});
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: device.foot }),
}));
vi.mock('../../components/Field.tsx', () => ({ TextField: () => null }));
vi.mock('../../components/MessageMarks.tsx', () => ({ MessageGlyph: () => null }));
vi.mock('../../components/ReadOut.tsx', () => ({
  readOut: (words: string) => device.heard.push(words),
}));
vi.mock('../../components/Text.tsx', () => ({ Text: Drawn }));
vi.mock('../../components/Screen.tsx', () => ({ SETTLED_MS: 0, useWindowOrigin: () => 0 }));
vi.mock('../../components/keyboardWatch.ts', () => ({
  putKeysAway: () => undefined,
  useKeysUp: () => device.keysUp,
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: () => undefined,
  useScreenReaderOn: () => device.reader,
  screenReaderHolds: () => Promise.resolve(false),
}));
vi.mock('../../components/settingsShell.ts', () => ({ useShellLayout: () => device.layout }));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({
  FieldBox: Drawn,
  KitMark: () => null,
  Notice: ({ words, testID }: { words: string; testID: string }) => (
    <p data-testid={testID}>{words}</p>
  ),
}));
vi.mock('../BandPlace.tsx', () => ({ useBandPlace: () => ({ moving: null, spared: true }) }));
vi.mock('../../components/Measured.tsx', () => ({ Measured: () => null }));
vi.mock('../WholeLine.tsx', () => ({ Wording: Drawn }));
vi.mock('../FieldHint.tsx', () => ({ FieldHint: () => null }));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  AtFirstLine: Drawn,
  PillWords: Drawn,
  Words: Drawn,
  useMarkSize: (size: number) => size,
  useStacked: () => device.stacked,
  useTextScale: () => 1,
}));
vi.mock('../layerHooks.ts', () => ({ hiddenBehind: () => ({}) }));
vi.mock('./WriteField.tsx', () => ({
  MessageField: ({ onCaret }: { onCaret: (at: number) => void }) => {
    device.caret = onCaret;

    return null;
  },
  FIELD_BLANK: 4,
  lineOf: (size: number) => size * 1.5,
  tokenNames: () => ({}),
  tokenRuns: (text: string) => text,
}));
vi.mock('./WriteLayer.tsx', () => ({
  LayerBody: ({
    children,
    handle,
    onScrolled,
    onSized,
    rests,
  }: {
    children: ReactNode;
    handle: Ref<unknown>;
    onScrolled: (y: number) => void;
    onSized: (room: number) => void;
    rests: Rests | undefined;
  }) => {
    Object.assign(device, { scroll: onScrolled, sized: onSized, rests });
    useImperativeHandle(handle, () => ({
      glideTo: (y: number) => device.glided.push(y),
      show: () => {
        device.shown += 1;
      },
    }));

    return children;
  },
  useKeysAtFoot: () => device.keys,
  useWholeWindow: () => ({ width: 375, height: 667 }),
}));
vi.mock('./WriteToBand.tsx', () => ({ BandRow: () => null, ToBand: () => null }));
vi.mock('./WriteParts.tsx', () => ({
  BarPill: Pressed,
  BarTitle: () => null,
  ErrorLine: ({ words, testID }: { words: string; testID?: string }) => (
    <p data-testid={testID}>{words}</p>
  ),
  HelpLine: ({ words }: { words: string }) => <p data-testid="editing">{words}</p>,
  LinkButton: Pressed,
  PRESS_ROUND: { paddingVertical: 4, marginVertical: -4 },
  RULE: '',
  SheetBar: ({
    title,
    event,
    under,
    end,
  }: Record<'event' | 'under' | 'end', ReactNode> & { title: string }) => (
    <div>
      {event && <div data-testid="event">{event}</div>}
      <p data-testid="title">{title}</p>
      {under}
      {end}
    </div>
  ),
  TickBox: () => null,
}));
vi.mock('./WritePreview.tsx', () => ({ MessagePreview: () => null }));

let host: HTMLElement;
let root: Root;
let done: Act[];

function Box({ flow, asOf }: { flow: Flow; asOf: string | null }) {
  const none = useRef(null);
  const body = useRef({ isFocused: () => true } as unknown as TextInputInstance);
  const caret = useRef({ at: 0, next: null });

  return (
    <Composer
      flow={flow}
      act={(one) => done.push(one)}
      asOf={asOf}
      retry={{
        again: () => undefined,
        busy: false,
        still: false,
        held: { keys: false, reader: false },
      }}
      typing={false}
      most={null}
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
  );
}

const find = (testID: string) => host.querySelector<HTMLElement>(`[data-testid="${testID}"]`);
const said = (testID: string) => find(testID)?.getAttribute('aria-label');
const draw = (flow: Flow, language: Language = 'en', asOf: string | null = null) =>
  act(() =>
    root.render(
      <SpeechProvider language={language}>
        <Box flow={flow} asOf={asOf} />
      </SpeechProvider>,
    ),
  );
const flowOf = (state: StateKey, part: Partial<Flow['written']> = {}): Flow => {
  const { flow } = STARTS[state]();

  return { ...flow, written: { ...flow.written, ...part } };
};
const scrollTo = (y: number) => act(() => device.scroll(y));
const WHO = 'demo.write.bar.who';
const EARLIER = '2026-10-23T23:58';

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(device, {
    layout: 'phone',
    keysUp: false,
    reader: false,
    keys: 0,
    foot: 0,
    shown: 0,
    stacked: false,
    glided: [],
    rests: undefined,
    heard: [],
  });
  done = [];
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

describe('the box of a scheduled message', () => {
  it('says who and how as words, with nothing to press', () => {
    draw(flowOf('edit'));
    expect(['demo.write.to', 'demo.write.by.email'].map(find)).toEqual([null, null]);
    expect([said('demo.write.to.saved'), said('demo.write.by.saved')]).toEqual([
      'To: Coming, 64 guests',
      'By: Email',
    ]);
    draw(flowOf('edit', { channels: ['sms', 'email'] }), 'es');

    expect([said('demo.write.to.saved'), said('demo.write.by.saved')]).toEqual([
      'Para: Viene, 64 invitados',
      'Por: Correo electrónico y SMS',
    ]);
  });

  it('says chosen guests by the phrase that has their number, and a filter’s conditions with its count', () => {
    draw(flowOf('edit', { to: { kind: 'chosen', ids: CHOSEN } }));
    expect(find('demo.write.to.saved')?.textContent).toBe('To 3 selected guests');
    expect(said('demo.write.to.saved')).toBe('To 3 selected guests');
    const filtered = flowOf('edit', {
      to: {
        kind: 'filter',
        conditions: [{ type: 'inGroup', groupId: 'bride' }, { type: 'hasMobile' }],
      },
    });
    const count = writtenTo(filtered).length;
    draw(filtered);

    expect(count).toBeGreaterThan(1);
    expect(find('demo.write.to.saved')?.textContent).toBe(
      `To guests matching Is in group: Bride’s side · Has a mobile number·${count} guests`,
    );
    expect(said('demo.write.to.saved')).toBe(
      `To guests matching Is in group: Bride’s side. Has a mobile number. ${count} guests`,
    );
  });

  it('has Change when beside Insert and Preview, which a new message has not', () => {
    const tools = () =>
      [...host.querySelectorAll<HTMLElement>('button[aria-label]')].map(
        (one) => one.dataset.testid,
      );
    draw(flowOf('edit'));
    expect(tools()).toEqual(['demo.write.insert', 'demo.write.preview', 'demo.write.changeWhen']);
    act(() => find('demo.write.changeWhen')?.click());
    expect(done).toEqual([{ do: 'sheet', sheet: 'when' }]);
    draw(flowOf('written'));

    expect(find('demo.write.changeWhen')).toBeNull();
  });

  it('says when it goes by the time that is saved', () => {
    draw(flowOf('edit-moved'));

    expect(find('editing')?.textContent).toContain('Sat 31 Oct at 11:00');
  });

  it('says that a Save was refused, brings it into sight, and not over another sheet', () => {
    const NOTICE = 'demo.write.edit.refused';
    draw(flowOf('edit-not-saved'));
    expect([find(NOTICE)?.textContent, device.shown]).toEqual([
      'Not saved. Check your connection and try again.',
      1,
    ]);
    draw({ ...flowOf('edit-not-saved'), sheet: 'when' });
    expect(find(NOTICE)).toBeNull();
    draw({ ...flowOf('written'), refused: true });

    expect(find(NOTICE)).toBeNull();
  });
});

describe('To, for a message prepared offline (sc-190518, GL-05)', () => {
  const COUNT = 'demo.write.count';
  const HELP = 'demo.write.recounts';
  const NOT_COMING = { kind: 'preset', preset: 'notComing' } as const;

  it.each([
    [
      'en',
      '64 guests·as of 09:36',
      'To: Coming, 64 guests. Count as of 09:36.',
      'The count updates when you reconnect.',
    ],
    [
      'es',
      '64 invitados·actualizado: 09:36',
      'Para: Viene, 64 invitados. Recuento actualizado a las 09:36.',
      'El recuento se actualiza al recuperar la conexión.',
    ],
    [
      'fr',
      '64 invités·mis à jour à 09:36',
      'À: Vient, 64 invités. Décompte mis à jour à 09:36.',
      'Le décompte s’actualise au retour de la connexion.',
    ],
    [
      'pt',
      '64 convidados·atualizado: 09:36',
      'Para: Vem, 64 convidados. Contagem atualizada às 09:36.',
      'A contagem é atualizada quando a ligação é restabelecida.',
    ],
  ] as const)(
    'has the time of its count and says it will change, %s',
    (language, count, to, help) => {
      draw(flowOf('written'), language, '09:36');

      expect(find(COUNT)?.textContent).toBe(count);
      expect(said('demo.write.to')).toBe(to);
      expect(find(HELP)?.textContent).toBe(help);
    },
  );

  it.each([
    ['offline', '09:36', 'Count as of 09:36'],
    ['on a connection', null, '64 guests'],
  ] as const)('is read out once, by the button, %s', (_when, asOf, words) => {
    draw(flowOf('written'), 'en', asOf);
    const speakers = [...host.querySelectorAll<HTMLElement>('[aria-label]')].filter((one) =>
      one.getAttribute('aria-label')?.includes(words),
    );

    expect(speakers.map((one) => one.dataset.testid)).toEqual(['demo.write.to']);
  });

  it.each([
    [
      'en',
      '64 guests · as of Friday 23 Oct at 23:58',
      'To: Coming, 64 guests. Count as of Friday 23 October at 23:58.',
    ],
    [
      'es',
      '64 invitados · actualizado: viernes, 23 oct, 23:58',
      'Para: Viene, 64 invitados. Recuento actualizado: viernes, 23 de octubre, 23:58.',
    ],
    [
      'fr',
      '64 invités · mis à jour le vendredi 23 oct. à 23:58',
      'À: Vient, 64 invités. Décompte mis à jour le vendredi 23 octobre à 23:58.',
    ],
    [
      'pt',
      '64 convidados · atualizado: sexta-feira, 23/10, 23:58',
      'Para: Vem, 64 convidados. Contagem atualizada: sexta-feira, 23 de outubro, 23:58.',
    ],
  ] as const)('has the day of a count made on an earlier one, %s', (language, count, to) => {
    draw(flowOf('written'), language, EARLIER);

    expect(find(COUNT)?.textContent.replaceAll('\u00a0', ' ')).toBe(count);
    expect(said('demo.write.to')).toBe(to);
  });

  it('leaves To its line once it has a day to say, on a line of its own where it must', () => {
    const laid = (asOf: string | null) => {
      draw(flowOf('written'), 'en', asOf);

      const beside = find(COUNT)?.parentElement;

      return [beside?.dataset['basis'], beside?.parentElement?.dataset['wraps']];
    };

    expect(laid(EARLIER)).toEqual(['44%', 'wrap']);
    expect(['09:36', null].map(laid)).toEqual([
      [undefined, undefined],
      [undefined, undefined],
    ]);
    device.stacked = true;
    expect(laid(EARLIER)).toEqual([undefined, undefined]);
  });

  it.each(['09:36', EARLIER])('is drawn for the eye alone, its words in To’s name, %s', (asOf) => {
    device.keysUp = true;
    draw(flowOf('typing'), 'en', asOf);
    scrollTo(200);

    expect([COUNT, WHO].map((one) => find(one)?.getAttribute('aria-hidden'))).toEqual([
      'true',
      'true',
    ]);
  });

  describe('once the guests are counted again', () => {
    const settle = () => act(() => vi.runAllTimers());

    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('is said once, as it comes to stand, and not again for the keyboard or another audience', () => {
      draw(flowOf('written'), 'en', EARLIER);
      settle();
      expect(device.heard).toEqual([]);
      draw(flowOf('written'));
      draw(flowOf('written', { to: NOT_COMING }));
      settle();
      expect(device.heard).toEqual([said('demo.write.to')]);
      device.keysUp = true;
      draw(flowOf('written', { to: NOT_COMING }));
      device.keysUp = false;
      draw(flowOf('written', { to: COMING }));
      settle();

      expect(device.heard).toHaveLength(1);
    });

    it.each([
      ['guests chosen by name', { kind: 'chosen', ids: CHOSEN }],
      ['a filter not begun', { kind: 'filter', conditions: [] }],
    ] as const)('is not said for %s, offline or once back', (_, to) => {
      draw(flowOf('written'), 'en', EARLIER);
      draw(flowOf('written', { to }), 'en', EARLIER);
      settle();
      expect(device.heard).toEqual([]);
      draw(flowOf('written', { to }));
      settle();

      expect(device.heard).toEqual([]);
    });

    it('is said for an audience gone back to while still offline', () => {
      draw(flowOf('written'), 'en', EARLIER);
      draw(flowOf('written', { to: { kind: 'chosen', ids: CHOSEN } }), 'en', EARLIER);
      draw(flowOf('written'), 'en', EARLIER);
      draw(flowOf('written'));
      settle();

      expect(device.heard).toEqual([said('demo.write.to')]);
    });

    it('is said for a scheduled message being changed, unless its guests were ticked', () => {
      draw(flowOf('edit'), 'en', EARLIER);
      settle();
      expect(device.heard).toEqual([]);
      draw(flowOf('edit'));
      settle();
      expect(device.heard).toEqual([said('demo.write.to.saved')]);
      const ticked = flowOf('edit', { to: { kind: 'chosen', ids: CHOSEN } });
      draw(ticked, 'en', EARLIER);
      draw(ticked);
      settle();

      expect(device.heard).toHaveLength(1);
    });

    it('is not said after a read that failed, nor on a connection that never went', () => {
      draw(flowOf('written'), 'en', EARLIER);
      draw(flowOf('written'), 'en', EARLIER);
      settle();
      act(() => root.unmount());
      root = createRoot(host);
      draw(flowOf('written'));
      settle();

      expect(device.heard).toEqual([]);
    });
  });

  it('is the count alone on a connection, and for guests chosen one by one', () => {
    draw(flowOf('written'));
    expect([find(COUNT)?.textContent, find(HELP)]).toEqual(['64 guests', null]);
    draw(flowOf('written', { to: { kind: 'chosen', ids: CHOSEN } }), 'en', '09:36');

    expect([find(COUNT)?.textContent, find(HELP)]).toEqual(['3 guests', null]);
  });
});

describe('who it goes to, under the title', () => {
  it('shows while the keys are up and any of To’s words are cut, and no longer', () => {
    device.keysUp = true;
    draw(flowOf('typing'));
    expect(find(WHO)).toBeNull();
    scrollTo(30);
    expect(find(WHO)).toBeNull();
    scrollTo(31);
    expect(find(WHO)?.textContent).toContain('105 guests');
    scrollTo(20);
    expect(find(WHO)).toBeNull();
    scrollTo(200);
    expect(find(WHO)).not.toBeNull();
    device.keysUp = false;
    draw(flowOf('typing'));

    expect(find(WHO)).toBeNull();
  });

  it('stands from the first while a screen reader is on, for the page never to move under it', () => {
    device.reader = true;
    draw(flowOf('typing'));
    expect(find(WHO)).toBeNull();

    device.keysUp = true;
    draw(flowOf('typing'));
    expect(find(WHO)?.textContent).toContain('105 guests');
    scrollTo(200);
    scrollTo(0);

    expect(find(WHO)).not.toBeNull();
  });

  it('stands aside where it would leave less than two lines of the message in sight', () => {
    device.keysUp = true;
    draw(flowOf('typing'));
    scrollTo(200);
    act(() => device.sized(51));
    expect(find(WHO)).not.toBeNull();
    act(() => device.sized(50));
    expect(find(WHO)).toBeNull();
    act(() => device.sized(90));
    expect(find(WHO)).toBeNull();
    draw(flowOf('typing', { to: COMING }));

    expect(find(WHO)).not.toBeNull();
  });

  it('shows for words the foot cuts, and goes by the room there is without it', () => {
    device.keysUp = true;
    draw(flowOf('typing'));
    act(() => device.sized(70));
    expect(find(WHO)).not.toBeNull();
    act(() => device.sized(120));
    expect(find(WHO)).toBeNull();
    scrollTo(200);
    act(() => device.sized(70));
    expect(find(WHO)).not.toBeNull();
    scrollTo(0);

    expect(find(WHO)).toBeNull();
  });

  it('has the time of the count until the guests are counted again', () => {
    device.keysUp = true;
    draw(flowOf('typing'), 'en', '09:36');
    scrollTo(200);
    expect(find(WHO)?.textContent).toContain('as of 09:36');
    expect(find(WHO)?.closest('[aria-hidden="true"]')).not.toBeNull();
    draw(flowOf('typing'));

    expect(find(WHO)?.textContent).toContain('105 guests');
    expect(find(WHO)?.textContent).not.toContain('as of');
  });

  it.each([
    ['en', 'To Coming · 64 guests · as of 09:36', 'To: Coming, 64 guests. Count as of 09:36.'],
    [
      'es',
      'Para: Viene · 64 invitados · actualizado: 09:36',
      'Para: Viene, 64 invitados. Recuento actualizado a las 09:36.',
    ],
    [
      'fr',
      'À\u00a0: Vient · 64 invités · mis à jour à 09:36',
      'À: Vient, 64 invités. Décompte mis à jour à 09:36.',
    ],
    [
      'pt',
      'Para: Vem · 64 convidados · atualizado: 09:36',
      'Para: Vem, 64 convidados. Contagem atualizada às 09:36.',
    ],
  ] as const)(
    'has the same time in an edit as To, which says it aloud, %s',
    (language, bar, to) => {
      device.keysUp = true;
      draw(flowOf('edit'), language, '09:36');
      scrollTo(200);

      expect(find(WHO)?.textContent).toBe(bar.replaceAll(' · ', '·'));
      expect(said('demo.write.to.saved')).toBe(to);
    },
  );

  it('has the time in an edit to a filter’s guests, and none for guests who were ticked', () => {
    const filter = { kind: 'filter', conditions: [{ type: 'hasMobile' }] } as const;
    draw(flowOf('edit', { to: filter }), 'en', '09:36');
    expect(said('demo.write.to.saved')).toMatch(/ guests\. Count as of 09:36\.$/);
    draw(flowOf('edit', { to: { kind: 'chosen', ids: CHOSEN } }), 'en', '09:36');

    expect(said('demo.write.to.saved')).toBe('To 3 selected guests');
  });

  it('is there in an edit too', () => {
    device.keysUp = true;
    draw(flowOf('edit'));
    scrollTo(200);

    expect(find(WHO)?.textContent).toContain('64 guests');
  });

  describe.each(['portrait', 'landscape'] as const)('on an iPad, %s', (layout) => {
    beforeEach(() => {
      Object.assign(device, { layout, keysUp: true });
    });

    it.each([
      ['typing-one', 'To Abimbola Lawal'],
      ['typing-one-long-name', 'To Chief Mrs Folasade Okonkwo-Williams'],
      ['typing-chosen', 'To 3 selected guests'],
      ['typing-matching', 'To 31 matching guests'],
    ] as const)('has a line of its own, for the eye alone: %s', (state, words) => {
      draw(flowOf(state));
      expect(find(WHO)).toBeNull();
      scrollTo(100);
      expect(find(WHO)?.textContent).toBe(words);
      expect(find('title')?.nextElementSibling?.contains(find(WHO) ?? null)).not.toBe(true);
      expect(find(WHO)?.closest('[aria-hidden="true"]')).not.toBeNull();
      scrollTo(0);

      expect(find(WHO)).toBeNull();
    });

    it('has the day of a count that is an earlier one’s, and says nothing as it moves', () => {
      draw(flowOf('typing-offline'), 'en', EARLIER);
      for (const y of [100, 0, 100]) scrollTo(y);
      device.layout = layout === 'portrait' ? 'landscape' : 'portrait';
      draw(flowOf('typing-offline'), 'en', EARLIER);

      expect(find(WHO)?.textContent.replaceAll('\u00a0', ' ')).toMatch(
        /^To Hasn’t replied · \d+ guests · as of Friday 23 Oct at 23:58$/u,
      );
      expect(device.heard).toEqual([]);
    });

    it('is judged afresh once the keys or the iPad have moved', () => {
      device.keys = 400;
      draw(flowOf('typing-one'));
      scrollTo(100);
      act(() => device.sized(50));
      expect(find(WHO)).toBeNull();
      device.keys = 340;
      draw(flowOf('typing-one'));

      expect(find(WHO)).not.toBeNull();
    });

    it('takes no press on a row the head cuts, and the page has rows to rest at', () => {
      const touched = () => find('demo.write.by.email')?.closest('[data-touch="none"]') != null;
      draw(flowOf('typing-one'));
      act(() => device.sized(200));
      expect(touched()).toBe(false);
      scrollTo(30);
      expect(touched()).toBe(true);
      scrollTo(10);

      expect(touched()).toBe(false);
      expect(device.rests?.at(30, null)).toBe(10);
    });

    it('goes on to the next row for the line the caret is on, wherever that is in the message', () => {
      draw(flowOf('typing-one-long-message'));
      act(() => device.sized(40));
      expect(find('demo.write.body.sight')?.textContent).toBe('');
      act(() => device.caret(9));

      expect(find('demo.write.body.sight')?.textContent).not.toBe('');
      expect(device.rests?.at(30, 'typing')).toBe(50);
    });
  });

  it('lets a phone’s page rest anywhere, with every row to press', () => {
    device.keysUp = true;
    draw(flowOf('typing-one'));
    act(() => device.sized(200));
    scrollTo(30);

    expect([device.rests, host.querySelector('[data-touch="none"] button')]).toEqual([
      undefined,
      null,
    ]);
  });
});

describe('to one guest who was ticked (GP-03)', () => {
  const ABIMBOLA = 'abimbola-lawal';
  const ONE = 'demo.write.to.one';
  const CHANGE = 'demo.write.to.change';
  const chosen = (...ids: readonly string[]): Partial<Flow['written']> => ({
    to: { kind: 'chosen', ids },
  });
  const words = () => [
    said(CHANGE) ?? null,
    said('demo.write.to') ?? null,
    find(WHO)?.textContent ?? null,
    find('demo.write.delivery')?.textContent,
  ];
  const typing = () => {
    device.keysUp = true;
    act(() => device.scroll(200));
  };

  it('names them in To and in the bar, with Change, and speaks of their page', () => {
    draw(flowOf('one-guest'));
    typing();

    expect(words()).toEqual([
      'To Abimbola Lawal, change recipient',
      null,
      'To Abimbola Lawal',
      'The message appears on their page, with a notice by email.',
    ]);
    expect(find(ONE)?.textContent).toBe('ToAbimbola Lawal');
    expect(find('demo.write.count')).toBeNull();
    act(() => find(CHANGE)?.click());
    expect(done).toEqual([{ do: 'sheet', sheet: 'to' }]);
  });

  it.each([
    ['es', 'Para', 'Para Abimbola Lawal, cambiar de destinatario', 'Cambiar'],
    ['fr', 'À', 'À Abimbola Lawal, modifier le destinataire', 'Modifier'],
    ['pt', 'Para', 'Para Abimbola Lawal, alterar o destinatário', 'Alterar'],
  ] as const)('shows Change and says what it changes, %s', (language, label, spoken, change) => {
    draw(flowOf('one-guest'), language);

    expect([find(ONE)?.textContent, said(CHANGE), find(CHANGE)?.textContent]).toEqual([
      `${label}Abimbola Lawal`,
      spoken,
      change,
    ]);
  });

  it('says a long name whole, with its titles', () => {
    draw(flowOf('typing-one-long-name'));

    expect(said(CHANGE)).toBe('To Chief Mrs Folasade Okonkwo-Williams, change recipient');
  });

  it('is one control for a screen reader, which has the name nowhere else', () => {
    draw(flowOf('one-guest'));
    typing();
    const named = [...host.querySelectorAll<HTMLElement>('[aria-label*="Abimbola Lawal"]')];

    expect(named).toEqual([find(CHANGE)]);
    expect([ONE, WHO].map((one) => find(one)?.closest('[aria-hidden="true"]') != null)).toEqual([
      true,
      true,
    ]);
    expect(find(CHANGE)?.closest('[aria-hidden="true"]')).toBeNull();
  });

  it('takes the new name, or the count, as the choice changes, and keeps no old name', () => {
    draw(flowOf('one-guest'));
    typing();
    draw(flowOf('one-guest', chosen('abena-owusu')));
    expect(words().slice(0, 3)).toEqual([
      'To Abena Owusu, change recipient',
      null,
      'To Abena Owusu',
    ]);
    draw(flowOf('one-guest', chosen('abena-owusu', ABIMBOLA)));

    expect(words()).toEqual([
      null,
      'To: Choose guests, 2 guests',
      'To 2 selected guests',
      'The message appears on each guest’s page, with a notice by email.',
    ]);
    expect(find(CHANGE)).toBeNull();
  });

  it('goes by who was ticked, not by a name two guests share', () => {
    const { flow } = STARTS['one-guest']();
    const [first, ...rest] = flow.people;
    const twins = [{ ...first!, name: 'Abimbola Lawal', companions: 4 }, ...rest];
    draw({ ...flow, people: twins });
    expect(said(CHANGE)).toBe('To Abimbola Lawal, change recipient');
    const renamed = twins.map((one) => (one.id === ABIMBOLA ? { ...one, name: 'Bim Lawal' } : one));
    draw({ ...flow, people: renamed });
    expect(said(CHANGE)).toBe('To Bim Lawal, change recipient');
    draw({ ...flow, people: twins.filter((one) => one.id !== ABIMBOLA) });

    expect(find(ONE)).toBeNull();
  });

  it('leaves a filter or a group that matches one guest in its own words', () => {
    const { flow } = STARTS['one-guest']();
    const people = flow.people.filter((one) => one.id === ABIMBOLA);
    for (const to of [
      { kind: 'preset', preset: 'noReply' },
      { kind: 'filter', conditions: [{ type: 'notReplied' }] },
    ] as const) {
      draw({ ...flow, people, written: { ...flow.written, to } });

      expect(find('demo.write.count')?.textContent).toBe('1 guest');
      expect([find(ONE), find(CHANGE)]).toEqual([null, null]);
      expect(find('demo.write.delivery')?.textContent).toContain('each guest’s page');
    }
  });
});

it('never breaks e-mail at its hyphen where it says how guests are told', () => {
  draw(STARTS['one-guest']().flow, 'fr');
  const line = find('demo.write.delivery');

  expect(line?.textContent).toContain('par e-\u2060mail');
  expect(line?.getAttribute('aria-label')).toContain('par e-mail');
});

describe('the head and the foot of the box', () => {
  const NAMED = 'Adaeze & Tunde’s wedding\u00a0· Thu\u00a05\u00a0Nov';

  it('names the event over the title on a phone and an upright iPad, not on its side', () => {
    const named = (layout: typeof device.layout) => {
      device.layout = layout;
      draw(flowOf('one-guest'));

      return find('event')?.textContent;
    };

    expect((['phone', 'portrait', 'landscape'] as const).map(named)).toEqual([
      NAMED,
      NAMED,
      undefined,
    ]);
  });

  it('puts the event with what scrolls at larger text, where the bar has no room for it', () => {
    device.stacked = true;
    draw(flowOf('one-guest'));

    expect(find('event')).toBeNull();
    expect(host.textContent.split(NAMED)).toHaveLength(2);
    device.layout = 'landscape';
    draw(flowOf('one-guest'));
    expect(host.textContent).not.toContain(NAMED);
  });

  it('keeps an iPad’s own room under Insert and Preview, and gives it up only to the keys', () => {
    const under = (layout: typeof device.layout, foot: number, keys: number) => {
      Object.assign(device, { layout, foot, keys });
      draw(flowOf('one-guest'));

      return find('demo.write.tools')?.dataset['foot'];
    };
    for (const layout of ['portrait', 'landscape'] as const)
      expect([0, 12, 400].map((keys) => under(layout, 20, keys))).toEqual(['20', '8', '0']);

    expect([under('portrait', 0, 0), under('phone', 34, 0), under('phone', 34, 300)]).toEqual([
      '4',
      '20',
      '0',
    ]);
  });

  it('gives the 36 high pill of To four more to press over and under it, in the same row', () => {
    draw(flowOf('two-guests'));
    const pill = find('demo.write.to');

    expect(pill?.dataset['room']).toBe('4 -4');
    expect(pill?.querySelector<HTMLElement>('[data-tall]')?.dataset['tall']).toBe('36');
  });
});

describe('to guests whose party still owes a meal choice (sc-216614)', () => {
  const REFUSED = 'demo.write.to.meals';
  const disabled = (testID: string) => find(testID)?.getAttribute('data-disabled');

  it('has no number, no reach and the refusal under To once access is lost', () => {
    const start = flowOf('meal-lost-send', { channels: ['email', 'sms'] });
    draw({ ...start, problem: null });

    expect(find(REFUSED)?.textContent).toBe(STORY_WORDS.en.mealRefused);
    expect(find('demo.write.count')).toBeNull();
    expect(said('demo.write.to')).not.toMatch(/\d/u);
    expect(host.textContent).not.toContain('planned by SMS');
    expect(device.heard).toEqual([]);

    draw(start);
    expect(device.heard).toEqual([STORY_WORDS.en.mealRefused]);
  });

  it('counts them while the host may read their choices', () => {
    draw(flowOf('meal-see-who'));

    expect(find(REFUSED)).toBeNull();
    expect(said('demo.write.to')).toContain('7 guests');
  });
});
