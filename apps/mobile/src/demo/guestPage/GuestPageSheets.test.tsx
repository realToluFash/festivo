// @vitest-environment jsdom
import { type ComponentProps, type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LANGUAGES, type Language } from '../addingGuests/addingGuestsWords.ts';
import { type Drawn, shell } from '../addingGuests/drawnForTests.tsx';
import type { Layout } from '../guestList/guestListRules.ts';
import { eventNamed } from '../overviewStages/eventNamed.ts';
import { TOLD } from '../overviewStages/overviewStagesSample.ts';
import { INES } from './guestPageSample.ts';
import { ReplaceAsk, TellSheet } from './GuestPageSheets.tsx';
import { SpeechProvider } from './GuestPageSpeech.tsx';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));
const keys = vi.hoisted(() => ({ up: false }));

vi.mock('react-native', async () => {
  const { REACT_NATIVE, Drawn: Plain } = await drawn();
  const across = (style: unknown): string | undefined =>
    Array.isArray(style)
      ? style.map(across).findLast((one) => one != null)
      : (style as { flexDirection?: string } | undefined)?.flexDirection;

  return {
    ...REACT_NATIVE,
    View: (props: ComponentProps<typeof Drawn>) => (
      <div data-across={across(props.style)}>
        <Plain {...props} />
      </div>
    ),
  };
});
vi.mock('react-native-safe-area-context', async () => (await drawn()).SAFE_AREA);
vi.mock('../../components/Field.tsx', async () => (await drawn()).FIELD);
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/keyboardWatch.ts', () => ({ useKeysUp: () => keys.up }));
vi.mock('../../components/settingsShell.ts', async () => (await drawn()).SHELL);
vi.mock('../../components/Sheet.tsx', () => ({
  Sheet: ({ open, children }: { open: boolean; children: ReactNode }) => open && children,
}));
vi.mock('../addingGuests/AddingGuestsParts.tsx', () => ({
  WideButton: ({
    label,
    onPress,
    testID,
  }: {
    label: string;
    onPress: () => void;
    testID: string;
  }) => (
    <button data-testid={testID} onClick={onPress}>
      {label}
    </button>
  ),
}));
vi.mock('../coverEditor/CoverEditorKit.tsx', async () => {
  const { Drawn: FieldBox, KIT } = await drawn();

  return { ...KIT, FieldBox };
});
vi.mock('../layerHooks.ts', () => ({ useArrival: () => ({ current: null }) }));
vi.mock('../overviewStages/StageMarks.tsx', async () => (await drawn()).MARKS);
vi.mock('../writeToGuests/WriteLayer.tsx', () => ({
  LayerBody: ({ children }: { children: ReactNode }) => <main>{children}</main>,
  useKeysAtFoot: () => 0,
  useWholeWindow: () => ({ width: 375, height: 812 }),
}));
vi.mock('./GuestPageParts.tsx', () => ({ WhatsAppMark: () => null }));

const WEDDING = TOLD.planning.event;
let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  keys.up = false;
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  Object.assign(shell, { layout: 'phone', stacked: false });
  vi.unstubAllGlobals();
});

const draw = (language: Language, sheet: ReactNode) =>
  act(() => root.render(<SpeechProvider language={language}>{sheet}</SpeechProvider>));
const onSend = vi.fn();
const onClose = vi.fn();
const tell = (layout: Layout = 'phone', language: Language = 'en') => {
  shell.layout = layout;
  draw(
    language,
    <TellSheet
      open
      name={INES}
      event={WEDDING}
      email
      whatsApp
      sending={false}
      opener={{ current: null }}
      onSend={onSend}
      onClose={onClose}
    />,
  );
};
const ask = (layout: Layout) => {
  shell.layout = layout;
  draw(
    'en',
    <ReplaceAsk
      name={INES}
      event={WEDDING}
      sending={false}
      onKeep={() => undefined}
      onReplace={() => undefined}
    />,
  );
};
const at = (testID: string) => host.querySelector<HTMLElement>(`[data-testid="${testID}"]`);
const inOrder = (...words: string[]) => {
  const found = words.map((one) => host.textContent?.indexOf(one) ?? -1);

  return (
    !found.includes(-1) && found.every((one, index) => index === 0 || one > (found[index - 1] ?? 0))
  );
};
/** How the two buttons at Tell's foot stand to each other. */
const between = (layout: Layout) => {
  tell(layout);

  return at('demo.guestPage.tell.send')?.closest<HTMLElement>('[data-across]')?.dataset.across;
};

describe('the event over Replace link and Tell (sc-190519)', () => {
  const NAMED = eventNamed(WEDDING, 'en');

  it.each(['phone', 'portrait'] as const)(
    'stands over each title, and is read after it, %s',
    (layout) => {
      ask(layout);
      expect(inOrder(NAMED, `Replace ${INES}’s link?`)).toBe(true);
      expect(host.querySelector('[data-order]')?.getAttribute('data-order')).toBe(
        'demo.guestPage.replace.titled demo.guestPage.replace.named',
      );
      tell(layout);
      expect(inOrder(NAMED, `Tell ${INES}?`)).toBe(true);
    },
  );

  it('is left to the sidebar on an iPad on its side', () => {
    ask('landscape');
    expect(host.textContent).not.toContain(NAMED);
    tell('landscape');
    expect(host.textContent).not.toContain(NAMED);
  });
});

describe('the note in Tell (sc-190519)', () => {
  it.each(LANGUAGES)('is for one guest by name, its help over the box, %s', (language) => {
    tell('phone', language);
    const box = at('demo.guestPage.tell.note');
    const label = { en: 'Note for', es: 'Nota para', fr: 'Mot pour', pt: 'Nota para' }[language];
    const words = host.textContent?.slice(host.textContent.indexOf(`${label} ${INES}`)) ?? '';

    expect(words.startsWith(`${label} ${INES}`)).toBe(true);
    expect(words).toContain('WhatsApp.');
    const above = [...host.querySelectorAll('*')].filter(
      (one) => one.childElementCount === 0 && one.textContent?.endsWith('WhatsApp.'),
    );
    expect(above).toHaveLength(1);
    expect(
      (above[0]?.compareDocumentPosition(box as Node) ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('says the message goes in their own language, as for one person', () => {
    tell();

    expect(host.textContent).toContain('The guest receives this message in their own language.');
  });
});

describe('Not now and Send in Tell (sc-190519)', () => {
  it('stand one over the other on a phone until the keys come up', () => {
    expect(between('phone')).toBe('column-reverse');
    keys.up = true;
    expect(between('phone')).toBe('row');
  });

  it.each(['portrait', 'landscape'] as const)('share a row on an iPad, %s', (layout) => {
    expect(between(layout)).toBe('row');
  });

  it('stand one over the other at the accessibility sizes, the keys up or not', () => {
    shell.stacked = true;
    keys.up = true;

    expect(between('phone')).toBe('column-reverse');
    expect(between('portrait')).toBe('column-reverse');
  });

  it('each do what they say', () => {
    tell();
    act(() => at('demo.guestPage.tell.notNow')?.click());
    act(() => at('demo.guestPage.tell.send')?.click());

    expect([onClose.mock.calls.length, onSend.mock.calls.length]).toEqual([1, 1]);
  });
});
