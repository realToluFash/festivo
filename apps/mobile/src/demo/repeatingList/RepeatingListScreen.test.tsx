// @vitest-environment jsdom
import { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { Language } from '../replyBy/replyByWords.ts';
import { RepeatingListScreen } from './RepeatingListScreen.tsx';
import type { ListKind, ListState } from './repeatingListRules.ts';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));
const heard = vi.hoisted(() => [] as string[]);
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
vi.mock('react-native-safe-area-context', async () => (await drawn()).SAFE_AREA);
vi.mock('react-native-svg', () => ({ default: nothing, Circle: nothing, Path: nothing }));
vi.mock('../../components/AlertLine.tsx', () => ({
  AlertLine: ({ text }: { text: string }) => <p>{text}</p>,
}));
vi.mock('../../components/Field.tsx', () => ({
  TextField: Named,
  focusNewField: () => () => undefined,
}));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: nothing }));
vi.mock('../../components/MomentPick.tsx', () => ({ BoxField: Named }));
vi.mock('../../components/ReadOut.tsx', () => ({
  readOut: (words: string) => heard.push(words),
}));
vi.mock('../../components/SummaryRows.tsx', async () => {
  const { Pressable } = (await drawn()).REACT_NATIVE;

  return {
    TextAction: ({ label, off: _off, glyph: _glyph, ...rest }: Record<string, unknown>) => (
      <Pressable {...rest}>{String(label)}</Pressable>
    ),
  };
});
vi.mock('../../components/Text.tsx', async () => ({ Text: (await drawn()).REACT_NATIVE.View }));
vi.mock('../../motion.ts', () => ({ glide: () => ({ start: () => undefined }) }));
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => true }));
vi.mock('../../steps/Lines.tsx', async () => ({ DemoOnly: (await drawn()).REACT_NATIVE.View }));
vi.mock('../coverEditor/CoverEditorKit.tsx', async () => (await drawn()).KIT);
vi.mock('../DemoScreen.tsx', () => ({ NavBar: nothing }));
vi.mock('../overviewStages/StageMarks.tsx', async () => (await drawn()).MARKS);
vi.mock('../WholeLine.tsx', async () => (await drawn()).WHOLE_LINE);
vi.mock('../writeToGuests/WriteParts.tsx', () => ({ Card: nothing, LinkButton: nothing }));

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  heard.length = 0;
});
afterEach(() => {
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

it('keeps Companions in English, with no handle, whatever the language', () => {
  draw('companions', 'many', 'fr');
  expect(spoken('companion.0')).toBe('Companion’s full name, 1 of 3');
  expect(at('companions.row.0.handle')).toBeNull();
});
