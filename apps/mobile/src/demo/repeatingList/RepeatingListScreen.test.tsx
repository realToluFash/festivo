// @vitest-environment jsdom
import { GUEST_NAME_MAXIMUM } from '@soirely/domain';
import { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { Platform } from 'react-native';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { fieldName, refusedName } from '../../kit/fields.ts';
import { shell } from '../addingGuests/drawnForTests.tsx';
import type { Language } from '../replyBy/replyByWords.ts';
import { RepeatingListScreen } from './RepeatingListScreen.tsx';
import type { ListKind, ListState } from './repeatingListRules.ts';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));
const heard = vi.hoisted(() => [] as string[]);
const readerAt = vi.hoisted(() => [] as (HTMLElement | null)[]);
const nothing = vi.hoisted(() => () => null);
const Named = vi.hoisted(
  () =>
    function Named({
      accessibilityLabel,
      testID,
    }: {
      accessibilityLabel: string;
      testID?: string;
    }) {
      return <input aria-label={accessibilityLabel} data-testid={testID} />;
    },
);

vi.mock('react-native', async () => (await drawn()).REACT_NATIVE);
vi.mock('expo-router', async () => ({ ...(await drawn()).ROUTER, router: {} }));
vi.mock('../Behind.tsx', () => import('../behindForTests.tsx'));
vi.mock('../automaticMessages/AutomaticParts.tsx', async () => (await drawn()).AUTOMATIC);
vi.mock('../guestList/GuestListParts.tsx', async () => (await drawn()).LIST_PARTS);
vi.mock('react-native-safe-area-context', async () => (await drawn()).SAFE_AREA);
vi.mock('react-native-svg', () => ({ default: nothing, Circle: nothing, Path: nothing }));
vi.mock('../../components/AlertLine.tsx', () => ({
  AlertLine: ({ text }: { text: string }) => <p>{text}</p>,
}));
vi.mock('../../components/Field.tsx', async () => (await drawn()).FIELD);
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: nothing }));
vi.mock('../../components/MomentPick.tsx', () => ({ BoxField: Named }));
vi.mock('../../components/ListPicker.tsx', () => ({ ListPicker: () => null }));
vi.mock('../../components/ReadOut.tsx', async () => ({
  ...(await drawn()).READ_OUT,
  readOut: (words: string) => heard.push(words),
}));
vi.mock('../../components/Screen.tsx', async () => (await drawn()).SCREEN);
vi.mock('../../components/Title.tsx', async () => (await drawn()).TITLE);
vi.mock('../../components/TodayCover.tsx', () => ({ PHONE_TAB_BAR: 0, tabBarFoot: () => 0 }));
vi.mock('../../components/backToField.ts', () => ({ backToField: () => undefined }));
vi.mock('../../components/focusedFieldInSight.ts', async () => (await drawn()).IN_SIGHT);
vi.mock('../../components/keyboardWatch.ts', () => ({
  useKeysUp: () => false,
  useOnScreenKeysUp: () => false,
  keyboardTopNow: () => null,
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: (view: HTMLElement | null) => readerAt.push(view),
}));
vi.mock('../../components/settingsShell.ts', async () => (await drawn()).SHELL);
vi.mock('../../components/SummaryRows.tsx', async () => {
  const { Pressable } = (await drawn()).REACT_NATIVE;

  return {
    TextAction: ({ label, off: _off, glyph: _glyph, ...rest }: Record<string, unknown>) => (
      <Pressable {...rest}>{String(label)}</Pressable>
    ),
  };
});
vi.mock('../../components/Text.tsx', async () => {
  const { createContext } = await import('react');

  return { Text: (await drawn()).REACT_NATIVE.View, TitleCap: createContext(1) };
});
vi.mock('../../motion.ts', () => ({
  glide: () => ({ start: () => undefined, stop: () => undefined }),
}));
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => true }));
vi.mock('../../steps/Lines.tsx', async () => ({ DemoOnly: (await drawn()).REACT_NATIVE.View }));
vi.mock('../coverEditor/CoverEditorKit.tsx', async () => (await drawn()).KIT);
vi.mock('../DemoScreen.tsx', () => ({ NavBar: nothing }));
vi.mock('../overviewStages/StageMarks.tsx', async () => (await drawn()).MARKS);
vi.mock('../WholeLine.tsx', async () => (await drawn()).WHOLE_LINE);
vi.mock('../writeToGuests/WriteParts.tsx', async () => {
  const { Pressable, View } = (await drawn()).REACT_NATIVE;

  return {
    Card: View,
    LinkButton: ({ label, spoken, off: _off, ...rest }: Record<string, unknown>) => (
      <Pressable {...rest} accessibilityLabel={String(spoken)}>
        {String(label)}
      </Pressable>
    ),
  };
});

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  heard.length = 0;
  readerAt.length = 0;
});
afterEach(() => {
  shell.stacked = false;
  act(() => root.unmount());
  host.remove();
});

const draw = (kind: ListKind, state: ListState, language: Language) =>
  act(() => root.render(<RepeatingListScreen kind={kind} state={state} language={language} />));
const at = (id: string) =>
  host.querySelector<HTMLElement>(`[data-testid="demo.repeatingList.${id}"]`);
const spoken = (id: string) => at(id)?.getAttribute('aria-label');
const press = (id: string) => act(() => at(id)?.click());

it.each([
  [
    'en',
    'Host’s name, 3 of 3',
    'Reorder Chief Emeka Okafor, 3 of 3',
    'Chief Emeka Okafor removed. Undo is under the list.',
    'Chief Emeka Okafor is back',
    'Remove Host 1',
    'Host removed.',
    'Enter a name or remove this host.',
  ],
  [
    'es',
    'Nombre del anfitrión, posición 3 de 3',
    'Mover a Chief Emeka Okafor, posición 3 de 3',
    'Se ha quitado a Chief Emeka Okafor. La opción Deshacer está debajo de la lista.',
    'Chief Emeka Okafor vuelve a estar en la lista',
    'Quitar a Anfitrión 1',
    'Se ha quitado un anfitrión.',
    'Escriba un nombre o quite este anfitrión.',
  ],
  [
    'fr',
    'Nom de l’hôte, position 3 sur 3',
    'Déplacer Chief Emeka Okafor, position 3 sur 3',
    'Vous avez retiré Chief Emeka Okafor. L’action Annuler se trouve sous la liste.',
    'Chief Emeka Okafor figure de nouveau dans la liste',
    'Retirer Hôte 1',
    'Vous avez retiré un hôte.',
    'Saisissez un nom ou retirez cet hôte.',
  ],
  [
    'pt',
    'Nome do anfitrião, posição 3 de 3',
    'Mover Chief Emeka Okafor, posição 3 de 3',
    'Removeu Chief Emeka Okafor. A opção Anular está por baixo da lista.',
    'Chief Emeka Okafor voltou à lista',
    'Remover Anfitrião 1',
    'Removeu um anfitrião.',
    'Escreva um nome ou remova este anfitrião.',
  ],
] as const)(
  'says Hosted by whole in %s',
  (language, field, handle, removal, back, removeBlank, blankRemoved, blank) => {
    draw('hosts', 'many', language);
    expect(spoken('host.2')).toBe(field);
    expect(spoken('hosts.row.2.handle')).toBe(handle);
    press('hosts.row.2.remove');
    expect(heard.at(-1)).toBe(removal);
    press('hosts.undo.action');
    expect(heard.at(-1)).toBe(back);

    act(() => root.unmount());
    root = createRoot(host);
    draw('hosts', 'empty', language);
    press('hosts.add');
    expect(spoken('hosts.row.0.remove')).toBe(removeBlank);
    press('save');
    expect(host.textContent).toContain(blank);
    press('hosts.row.0.remove');
    expect(at('hosts.undo')?.textContent).toContain(blankRemoved);
  },
);

const sheet = (id: string) =>
  host.querySelector<HTMLElement>(`[data-testid="demo.addingGuests.${id}"]`);
const tap = (view: HTMLElement | null) => act(() => view?.click());
const typeName = (name: string) =>
  act(() => {
    const input = sheet('companion.name') as HTMLInputElement;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, name);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
const onAndroid = (check: () => void) => {
  const was = Platform.OS;
  Object.assign(Platform, { OS: 'android' });
  try {
    check();
  } finally {
    Object.assign(Platform, { OS: was });
  }
};
const inDraft = () => at('draft')?.textContent ?? '';

it.each([
  ['en', 'Companions', 'Kunle Bello removed.', 'Companion removed.', 'Undo'],
  [
    'es',
    'Acompañantes',
    'Se ha quitado a Kunle Bello.',
    'Se ha quitado un acompañante.',
    'Deshacer',
  ],
  [
    'fr',
    'Accompagnants',
    'Vous avez retiré Kunle Bello.',
    'Vous avez retiré un accompagnant.',
    'Annuler',
  ],
  ['pt', 'Acompanhantes', 'Removeu Kunle Bello.', 'Removeu um acompanhante.', 'Anular'],
] as const)(
  'says Companions whole in %s, with no handle',
  (language, heading, named, blank, undo) => {
    draw('companions', 'many', language);
    const list = at('companions')?.textContent;
    expect(list).toContain(heading);
    expect(at('companions.row.0.handle')).toBeNull();
    press('companions.row.2.remove');
    expect(at('companions.undo')?.textContent).toBe(`${blank}${undo}`);
    press('companions.row.0.remove');
    expect(at('companions.undo')?.textContent).toBe(`${named}${undo}`);
  },
);

it.each([
  ['en', 'Companion’s full name', 'of'],
  ['es', 'Nombre completo del acompañante', 'de'],
  ['fr', 'Nom complet de l’accompagnant', 'sur'],
  ['pt', 'Nome completo do acompanhante', 'de'],
] as const)('says a companion’s place in their sheet in %s', (language, label, of) => {
  const field = () => sheet('companion.name')?.getAttribute('aria-label');
  draw('companions', 'many', language);
  press('companion.1');
  expect(field()).toBe(`${label}, 2 ${of} 3`);
  tap(sheet('companion.cancel'));

  press('companions.row.0.remove');
  press('companion.0');
  expect(field()).toBe(`${label}, 1 ${of} 2`);
  tap(sheet('companion.cancel'));

  press('companions.add');
  expect(field()).toBe(`${label}, 3 ${of} 3`);
});

it('names a companion’s field by an unseen label with their place on Android', () => {
  onAndroid(() => {
    draw('companions', 'many', 'en');
    press('companion.1');
    const named = sheet('companion.name')?.getAttribute('aria-labelledby') ?? '';
    expect(document.getElementById(named)?.textContent).toBe('Companion’s full name, 2 of 3');
  });
});

it('keeps a companion’s place in the name of a refused field on Android', () => {
  draw('companions', 'many', 'en');
  press('companion.1');
  typeName('Z'.repeat(GUEST_NAME_MAXIMUM + 1));
  act(() => {
    sheet('companion.name')?.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  });
  const field = sheet('companion.name');
  expect(field?.dataset.wrong).toBe('true');
  const named = fieldName('android', field?.getAttribute('aria-label') ?? undefined, {
    placeholder: field?.getAttribute('placeholder') ?? undefined,
  });
  expect(refusedName('android', named, { word: 'Invalid', line: null })).toEqual({
    accessibilityLabel: 'Companion’s full name, 2 of 3, Invalid',
    accessibilityLabelledBy: undefined,
  });
});

it('keeps Undo at nine through a cancelled sheet, and gives back the name, needs and place', () => {
  draw('companions', 'full', 'en');
  const before = inDraft();
  press('companions.row.0.remove');
  press('companions.add');
  expect(sheet('companion.name')).not.toBeNull();
  expect(at('companions.row.9')).toBeNull();
  tap(sheet('companion.cancel'));
  expect(sheet('companion.name')).toBeNull();
  expect(at('companions.row.9')).toBeNull();
  press('companions.undo.action');
  expect(inDraft()).toBe(before);
  expect(before).toContain('Kunle Bello (Vegetarian)');
});

it('asks before it loses a name typed in the sheet, and keeps Undo either way', () => {
  draw('companions', 'full', 'en');
  press('companions.row.0.remove');
  press('companions.add');
  typeName('Tomi Dada');
  tap(sheet('companion.cancel'));
  tap(sheet('form.ask.keep'));
  expect((sheet('companion.name') as HTMLInputElement).value).toBe('Tomi Dada');
  tap(sheet('companion.cancel'));
  tap(sheet('form.ask.discard'));
  expect(sheet('companion.name')).toBeNull();
  expect(inDraft()).not.toContain('Tomi Dada');
  expect(at('companions.undo')).not.toBeNull();
});

it('ends Undo only when Done takes the tenth place', () => {
  draw('companions', 'full', 'en');
  press('companions.row.0.remove');
  press('companions.add');
  typeName('Tomi Dada');
  expect(at('companions.undo')).not.toBeNull();
  tap(sheet('companion.done'));
  expect(at('companions.undo')).toBeNull();
  expect(at('companions.row.9')?.textContent).toContain('Tomi Dada');
  expect(at('companions.most')).not.toBeNull();
});

it.each([
  ['the add row', 'companions.add'],
  ['a companion’s row', 'companion.0'],
])('gives a screen reader back to %s when its sheet is cancelled', async (_, opener) => {
  draw('companions', 'many', 'en');
  press(opener);
  readerAt.length = 0;
  tap(sheet('companion.cancel'));
  await act(() => new Promise((settled) => setTimeout(settled, 5)));
  expect(at(opener)).not.toBeNull();
  expect(readerAt).toEqual([at(opener)]);
});

it('puts a companion’s needs under the whole row at the largest text, still opening the sheet', () => {
  draw('companions', 'many', 'en');
  expect(at('companion.0')?.textContent).toContain('Vegetarian');
  expect(at('companion.0.chipsUnder')).toBeNull();

  shell.stacked = true;
  draw('companions', 'many', 'en');
  expect(at('companion.0')?.textContent).not.toContain('Vegetarian');
  expect(spoken('companion.0')).toContain('Vegetarian');
  expect(at('companion.0.chipsUnder')?.textContent).toContain('Vegetarian');
  press('companion.0.chipsUnder');
  expect(sheet('companion.name')).not.toBeNull();
});
