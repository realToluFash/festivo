import { demoWords } from './demoWords.ts';
import type { Skip } from './floorHistory.ts';

/** sc-5029's states of the web demo's Seating, each its own `?state=`. */
export const UNDO_KEYS = [
  'undoBoth',
  'undoNone',
  'roomUndone',
  'roomRedone',
  'undoneAdd',
  'skipOne',
  'skipNameless',
  'skipDeleted',
  'skipMany',
  'skipAll',
  'undo412',
  'undoSeating',
  'undoSeatingDone',
  'undoDeleteRefused',
  'keptAsk',
  'keptRestored',
  'keptDropped',
  'undoViewOnly',
  'skipOneFr',
  'skipOnePt',
  'keptDroppedFr',
  'keptDroppedPt',
] as const;

export type UndoState = (typeof UNDO_KEYS)[number];

export function isUndoState(value: string | null): value is UndoState {
  return UNDO_KEYS.some((key) => key === value);
}

export const UNDO_GROUP = 'Undo and Redo (sc-5029)';

export const UNDO_STATES: Readonly<Record<UndoState, string>> = {
  undoBoth: 'Undo and Redo both enabled',
  undoNone: 'Nothing to step to: both disabled, the keys do nothing',
  roomUndone: 'Undone: the three tables chosen, panned into view',
  roomRedone: 'Redone',
  undoneAdd: 'Undone after an add: nothing chosen, focus on the status line',
  skipOne: 'Undo skipped one item a colleague changed',
  skipNameless: 'Undo skipped one item, no name to give (pm #163968)',
  skipDeleted: 'Undo skipped one item a colleague deleted (pm #163968)',
  skipMany: 'Undo skipped two items',
  skipAll: 'Every item skipped: nothing changes, the step leaves',
  undo412: 'A colleague’s save lands during the Undo (412)',
  undoSeating: 'A seating’s Undo on the status line, pressed by ⌘ Z',
  undoSeatingDone: 'The seating undone by ⌘ Z; the next press steps back the room',
  undoDeleteRefused: 'Undo of a deletion refused: seats changed since',
  keptAsk: 'Changes not saved: Restore or Discard, the plan held',
  keptRestored: 'Restored, all saved',
  keptDropped: 'Restored, some not saved',
  undoViewOnly: 'Without seating.manage: no Undo, Redo or Restore',
  skipOneFr: 'Undo skipped one item, in French',
  skipOnePt: 'Undo skipped one item, in Portuguese',
  keptDroppedFr: 'Restored, some not saved, in French',
  keptDroppedPt: 'Restored, some not saved, in Portuguese',
};

const EN = {
  history: 'Undo and Redo',
  undo: 'Undo',
  redo: 'Redo',
  nothingUndo: 'Nothing to undo',
  nothingRedo: 'Nothing to redo',
  undone: 'Undone. Everything is back as it was.',
  redone: 'Redone.',
  undoSkippedBy: '{{name}} has changed {{table}} since. Undo skipped it.',
  undoSkipped: '{{table}} has changed since. Undo skipped it.',
  undoSkippedGone: '{{table}} was deleted since. Undo skipped it.',
  undoSkippedMany_one: '{{count}} item has changed since. Undo skipped it.',
  undoSkippedMany_other: '{{count}} items have changed since. Undo skipped them.',
  redoSkippedBy: '{{name}} has changed {{table}} since. Redo skipped it.',
  redoSkipped: '{{table}} has changed since. Redo skipped it.',
  redoSkippedGone: '{{table}} was deleted since. Redo skipped it.',
  redoSkippedMany_one: '{{count}} item has changed since. Redo skipped it.',
  redoSkippedMany_other: '{{count}} items have changed since. Redo skipped them.',
  kept_one: '{{count}} change was not saved.',
  kept_other: '{{count}} changes were not saved.',
  restore: 'Restore',
  discard: 'Discard',
  restored_one: '{{count}} change restored.',
  restored_other: '{{count}} changes restored.',
  dropped_one: '{{count}} was not saved: that item changed since.',
  dropped_other: '{{count}} were not saved: those items changed since.',
  keyUndo: 'undoes',
} as const;

type Words = Readonly<Record<keyof typeof EN, string>>;

/** French and Portuguese for the longest lines, proposals for [l10n]: the product's fr.json and pt.json already say Annuler and Anular. */
const FR: Words = {
  history: 'Annuler et Rétablir',
  undo: 'Annuler',
  redo: 'Rétablir',
  nothingUndo: 'Rien à annuler',
  nothingRedo: 'Rien à rétablir',
  undone: 'Annulé. Tout est revenu comme avant.',
  redone: 'Rétabli.',
  undoSkippedBy: '{{name}} a modifié {{table}} entre-temps. Annuler n’y a pas touché.',
  undoSkipped: '{{table}} a changé entre-temps. Annuler n’y a pas touché.',
  undoSkippedGone: 'On a supprimé {{table}} entre-temps. Annuler n’y a pas touché.',
  undoSkippedMany_one: '{{count}} élément a changé entre-temps. Annuler n’y a pas touché.',
  undoSkippedMany_other: '{{count}} éléments ont changé entre-temps. Annuler n’y a pas touché.',
  redoSkippedBy: '{{name}} a modifié {{table}} entre-temps. Rétablir n’y a pas touché.',
  redoSkipped: '{{table}} a changé entre-temps. Rétablir n’y a pas touché.',
  redoSkippedGone: 'On a supprimé {{table}} entre-temps. Rétablir n’y a pas touché.',
  redoSkippedMany_one: '{{count}} élément a changé entre-temps. Rétablir n’y a pas touché.',
  redoSkippedMany_other: '{{count}} éléments ont changé entre-temps. Rétablir n’y a pas touché.',
  kept_one: '{{count}} modification n’a pas été enregistrée.',
  kept_other: '{{count}} modifications n’ont pas été enregistrées.',
  restore: 'Restaurer',
  discard: 'Abandonner',
  restored_one: '{{count}} modification restaurée.',
  restored_other: '{{count}} modifications restaurées.',
  dropped_one: '{{count}} n’a pas été enregistrée : cet élément a changé entre-temps.',
  dropped_other: '{{count}} n’ont pas été enregistrées : ces éléments ont changé entre-temps.',
  keyUndo: 'annule',
};

const PT: Words = {
  history: 'Anular e Refazer',
  undo: 'Anular',
  redo: 'Refazer',
  nothingUndo: 'Nada para anular',
  nothingRedo: 'Nada para refazer',
  undone: 'Anulado. Está tudo como antes.',
  redone: 'Refeito.',
  undoSkippedBy: '{{name}} alterou {{table}} entretanto. Anular não lhe mexeu.',
  undoSkipped: '{{table}} mudou entretanto. Anular não lhe mexeu.',
  undoSkippedGone: 'Alguém eliminou {{table}} entretanto. Anular não lhe mexeu.',
  undoSkippedMany_one: '{{count}} item mudou entretanto. Anular não lhe mexeu.',
  undoSkippedMany_other: '{{count}} itens mudaram entretanto. Anular não lhes mexeu.',
  redoSkippedBy: '{{name}} alterou {{table}} entretanto. Refazer não lhe mexeu.',
  redoSkipped: '{{table}} mudou entretanto. Refazer não lhe mexeu.',
  redoSkippedGone: 'Alguém eliminou {{table}} entretanto. Refazer não lhe mexeu.',
  redoSkippedMany_one: '{{count}} item mudou entretanto. Refazer não lhe mexeu.',
  redoSkippedMany_other: '{{count}} itens mudaram entretanto. Refazer não lhes mexeu.',
  kept_one: '{{count}} alteração não foi guardada.',
  kept_other: '{{count}} alterações não foram guardadas.',
  restore: 'Restaurar',
  discard: 'Descartar',
  restored_one: '{{count}} alteração restaurada.',
  restored_other: '{{count}} alterações restauradas.',
  dropped_one: '{{count}} não foi guardada: esse item mudou entretanto.',
  dropped_other: '{{count}} não foram guardadas: esses itens mudaram entretanto.',
  keyUndo: 'anula',
};

export type UndoLang = 'en' | 'fr' | 'pt';

const ALL = { en: EN as Words, fr: FR, pt: PT };

export function undoWords(lang: UndoLang = 'en') {
  const words = ALL[lang];
  const { filled, many } = demoWords(words as typeof EN, { locale: lang });

  return {
    ...words,
    /** The skip line: one item by name, or with none to give (pm #163870, open), or a count. */
    skipped(verb: 'undo' | 'redo', skipped: readonly Skip[]): string {
      const one = skipped[0];

      if (skipped.length === 1 && one != null)
        return filled(
          one.gone
            ? words[`${verb}SkippedGone`]
            : one.by == null
              ? words[`${verb}Skipped`]
              : words[`${verb}SkippedBy`],
          {
            name: one.by ?? '',
            table: one.name,
          },
        );
      return many(`${verb}SkippedMany`, skipped.length);
    },
    kept(n: number): string {
      return many('kept', n);
    },
    restored(saved: number, dropped: number): string {
      const first = many('restored', saved);

      return dropped === 0 ? first : `${first} ${many('dropped', dropped)}`;
    },
  };
}
