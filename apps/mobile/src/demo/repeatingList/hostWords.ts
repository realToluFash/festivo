import type { Language } from '../writeToGuests/writeWords.ts';

export type HostKey =
  'label' | 'field' | 'reorder' | 'hint' | 'up' | 'down' | 'undo' | 'undoBelow' | 'back' | 'keep';

/** sc-190504's words for Hosted by, 30 Dec. What a removal says is in `hostRemovedLine`. */
export const HOST_WORDS: Readonly<Record<Language, Readonly<Record<HostKey, string>>>> = {
  en: {
    label: 'Host’s name',
    field: 'Host’s name, {{position}} of {{count}}',
    reorder: 'Reorder {{name}}, {{position}} of {{count}}',
    hint: 'Drag to move, or double tap for Move up and Move down.',
    up: 'Move up',
    down: 'Move down',
    undo: 'Undo removing {{name}}',
    undoBelow: 'Undo is under the list.',
    back: '{{name}} is back',
    keep: 'Keep {{name}}',
  },
  es: {
    label: 'Nombre del anfitrión',
    field: 'Nombre del anfitrión, posición {{position}} de {{count}}',
    reorder: 'Mover a {{name}}, posición {{position}} de {{count}}',
    hint: 'Arrastre para mover el nombre o toque dos veces para ver «Subir» y «Bajar».',
    up: 'Subir',
    down: 'Bajar',
    undo: 'Deshacer la retirada de {{name}}',
    undoBelow: 'La opción Deshacer está debajo de la lista.',
    back: '{{name}} vuelve a estar en la lista',
    keep: 'Conservar a {{name}}',
  },
  fr: {
    label: 'Nom de l’hôte',
    field: 'Nom de l’hôte, position {{position}} sur {{count}}',
    reorder: 'Déplacer {{name}}, position {{position}} sur {{count}}',
    hint: 'Faites glisser pour déplacer le nom ou touchez deux fois pour afficher «\u00a0Monter\u00a0» et «\u00a0Descendre\u00a0».',
    up: 'Monter',
    down: 'Descendre',
    undo: 'Annuler le retrait de la liste pour {{name}}',
    undoBelow: 'L’action Annuler se trouve sous la liste.',
    back: '{{name}} figure de nouveau dans la liste',
    keep: 'Conserver {{name}}',
  },
  pt: {
    label: 'Nome do anfitrião',
    field: 'Nome do anfitrião, posição {{position}} de {{count}}',
    reorder: 'Mover {{name}}, posição {{position}} de {{count}}',
    hint: 'Arraste para mover o nome ou toque duas vezes para ver «Mover para cima» e «Mover para baixo».',
    up: 'Mover para cima',
    down: 'Mover para baixo',
    undo: 'Anular a remoção de {{name}}',
    undoBelow: 'A opção Anular está por baixo da lista.',
    back: '{{name}} voltou à lista',
    keep: 'Manter {{name}}',
  },
};

export function hostSaid(
  language: Language,
  key: HostKey,
  values: Readonly<Record<string, string | number>> = {},
): string {
  return HOST_WORDS[language][key].replace(/\{\{(\w+)\}\}/gu, (_all, gap: string) =>
    String(values[gap] ?? ''),
  );
}
