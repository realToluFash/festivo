// @vitest-environment jsdom
import { type ReactNode, type Ref, act, useImperativeHandle, useRef } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Composer } from './WriteComposer.tsx';
import { SpeechProvider } from './WriteSpeech.tsx';
import { type Act, type Flow, writtenTo } from './writeFlow.ts';
import { CHOSEN } from './writeSample.ts';
import { COMING, type StateKey, STARTS } from './writeStates.ts';
import type { Language } from './writeWords.ts';

const device = vi.hoisted(() => ({
  layout: 'phone' as 'phone' | 'landscape' | 'portrait',
  keysUp: false,
  scroll: (_y: number) => undefined as void,
  sized: (_room: number) => undefined as void,
  shown: 0,
}));
const { Drawn, Pressed } = vi.hoisted(() => {
  interface DrawnProps {
    children?: ReactNode;
    testID?: string;
    label?: string;
    accessibilityLabel?: string;
    accessibilityElementsHidden?: boolean;
    onPress?: () => void;
  }

  return {
    Drawn: ({ children, testID, ...rest }: DrawnProps) => (
      <div
        data-testid={testID}
        aria-label={rest.accessibilityLabel}
        aria-hidden={rest.accessibilityElementsHidden}
      >
        {children}
      </div>
    ),
    Pressed: ({ children, testID, label, accessibilityLabel, onPress }: DrawnProps) => (
      <button data-testid={testID} aria-label={accessibilityLabel} onClick={onPress}>
        {label ?? children}
      </button>
    ),
  };
});

vi.mock('react-native', async () => {
  const { useLayoutEffect } = await import('react');
  type Told = (event: { nativeEvent: { layout: { y: number; height: number } } }) => void;

  return {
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
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
}));
vi.mock('../../components/Field.tsx', () => ({ TextField: () => null }));
vi.mock('../../components/MessageMarks.tsx', () => ({ MessageGlyph: () => null }));
vi.mock('../../components/Screen.tsx', () => ({ useWindowOrigin: () => 0 }));
vi.mock('../../components/keyboardWatch.ts', () => ({
  putKeysAway: () => undefined,
  useKeysUp: () => device.keysUp,
}));
vi.mock('../../components/settingsShell.ts', () => ({ useShellLayout: () => device.layout }));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({
  FieldBox: Drawn,
  KitMark: () => null,
  Notice: ({ words, testID }: { words: string; testID: string }) => (
    <p data-testid={testID}>{words}</p>
  ),
}));
vi.mock('../FieldHint.tsx', () => ({ FieldHint: () => null }));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  AtFirstLine: Drawn,
  PillWords: Drawn,
  Words: Drawn,
  useMarkSize: (size: number) => size,
  useStacked: () => false,
  useTextScale: () => 1,
}));
vi.mock('./WriteField.tsx', () => ({
  MessageField: () => null,
  lineOf: (size: number) => size * 1.5,
}));
vi.mock('./WriteLayer.tsx', () => ({
  LayerBody: ({
    children,
    handle,
    onScrolled,
    onSized,
  }: {
    children: ReactNode;
    handle: Ref<unknown>;
    onScrolled: (y: number) => void;
    onSized: (room: number) => void;
  }) => {
    Object.assign(device, { scroll: onScrolled, sized: onSized });
    useImperativeHandle(handle, () => ({
      show: () => {
        device.shown += 1;
      },
    }));

    return children;
  },
  useKeysAtFoot: () => 0,
  useWholeWindow: () => ({ width: 375, height: 667 }),
}));
vi.mock('./WriteParts.tsx', () => ({
  BarPill: Pressed,
  ErrorLine: () => null,
  HelpLine: ({ words }: { words: string }) => <p data-testid="editing">{words}</p>,
  RULE: '',
  SheetBar: ({ title, under, end }: { title: string; under: ReactNode; end: ReactNode }) => (
    <div>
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
  const caret = useRef({ at: 0, next: null });

  return (
    <Composer
      flow={flow}
      act={(one) => done.push(one)}
      asOf={asOf}
      typing={false}
      chipRef={none}
      toRef={none}
      insertRef={none}
      whenRef={none}
      sendRef={none}
      asRef={none}
      bodyRef={none}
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

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(device, { layout: 'phone', keysUp: false, shown: 0 });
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

  it('is the count alone on a connection, and for guests chosen one by one', () => {
    draw(flowOf('written'));
    expect([find(COUNT)?.textContent, find(HELP)]).toEqual(['64 guests', null]);
    draw(flowOf('written', { to: { kind: 'chosen', ids: CHOSEN } }), 'en', '09:36');

    expect([find(COUNT)?.textContent, find(HELP)]).toEqual(['3 guests', null]);
  });
});

describe('who it goes to, under the title', () => {
  it('shows while the keys are up and To’s line is out of sight, and no longer', () => {
    device.keysUp = true;
    draw(flowOf('typing'));
    expect(find(WHO)).toBeNull();
    scrollTo(48);
    expect(find(WHO)).toBeNull();
    scrollTo(49);
    expect(find(WHO)?.textContent).toContain('105 guests');
    scrollTo(20);
    expect(find(WHO)).toBeNull();
    scrollTo(200);
    expect(find(WHO)).not.toBeNull();
    device.keysUp = false;
    draw(flowOf('typing'));

    expect(find(WHO)).toBeNull();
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

  it('is there in an edit too, and never on an iPad', () => {
    device.keysUp = true;
    draw(flowOf('edit'));
    scrollTo(200);
    expect(find(WHO)?.textContent).toContain('64 guests');
    device.layout = 'portrait';
    draw(flowOf('edit'));

    expect(find(WHO)).toBeNull();
  });
});
