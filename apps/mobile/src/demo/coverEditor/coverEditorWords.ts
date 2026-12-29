import { type Language, speechIn } from '../writeToGuests/writeWords.ts';
import type { BlurLine, EditorLine, PhotoAction } from './coverEditorRules.ts';

/** The words the app does not have yet, in English. */
const NEW = {
  editor: 'Crop photo',
  adjust: 'Adjust crop',
  hint: 'Large landscape photos work best.',
  help: 'Pinch or use the zoom controls. Drag or use the arrows to frame the photo.',
  opening: 'Opening the photo…',
  noViewer: 'After you save, guests can’t open the whole picture from their invitation.',
  loses: 'After you save, guests can’t open the whole picture',
  onWeb: 'To keep sharing the whole card, replace it in Cover on the Soirely website.',
  preview: 'Preview',
  unsaved: 'Not saved yet',
  reset: 'Reset',
  photo: 'Photo',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  theCover: 'The cover',
  theCrop: 'The cover: the photo as it was cropped',
  theCard: 'The cover: the invitation card',
  theNewCard: 'The cover: the new card as it was cropped',
  notOpened: 'That photo could not be opened. Choose another.',
  notSavedFirst: 'The cover photo could not be saved. Try again.',
} as const;

/** The words the app already has, by their key in its catalogue. */
const APP = {
  title: 'eventCover.dialogTitle',
  cancel: 'eventCover.cancel',
  done: 'eventPeople.done',
  save: 'eventEdit.savePart',
  saving: 'eventCover.saving',
  use: 'eventCover.use',
  upload: 'eventCover.upload',
  change: 'eventCover.change',
  remove: 'eventCover.remove',
  removeLine: 'eventCover.removeLine',
  uploading: 'eventCover.uploading',
  meshLine: 'eventCover.meshLine',
  describe: 'eventCover.describe',
  describeHelp: 'eventCover.describeHint',
  cardHelp: 'eventCover.describeCardHint',
  whole: 'eventCover.guestsCanOpen',
  wholeLine: 'eventCover.guestsCanOpenLine',
  staleTitle: 'eventCover.staleTitle',
  stale: 'eventCover.stale',
  replace: 'eventCover.replace',
  stopShowing: 'eventCover.stopShowing',
  discardTitle: 'eventEdit.discardTitle',
  discardLine: 'eventEdit.discardLine',
  keepEditing: 'eventEdit.keepEditing',
  discard: 'eventEdit.discard',
  saved: 'eventEdit.saved',
  defaultCover: 'eventPage.defaultCover',
  yourPhoto: 'eventPage.yourPhoto',
  notSaved: 'eventCover.notSaved',
} as const;

export type CoverWords = Readonly<Record<keyof typeof APP | keyof typeof NEW, string>>;

/** sc-206890. The other new words are still English in these languages. */
const STORY: Record<
  Exclude<Language, 'en'>,
  Pick<CoverWords, 'preview' | 'unsaved' | 'noViewer' | 'loses' | 'onWeb'>
> = {
  es: {
    preview: 'Vista previa',
    unsaved: 'Sin guardar',
    noViewer: 'Si guarda, los invitados no podrán abrir la foto entera desde su invitación.',
    loses: 'Si guarda, los invitados no podrán abrir la foto entera',
    onWeb:
      'Para seguir compartiendo la tarjeta entera, sustitúyala en la sección «Portada» de la web de Soirely.',
  },
  fr: {
    preview: 'Aperçu',
    unsaved: 'Non enregistrée',
    noViewer: 'Si vous enregistrez, la photo entière ne s’ouvre plus depuis l’invitation.',
    loses: 'Si vous enregistrez, la photo entière ne s’ouvre plus',
    onWeb:
      'Pour continuer à partager la carte entière, remplacez-la dans la rubrique «\u00a0Image de couverture\u00a0» du site Soirely.',
  },
  pt: {
    preview: 'Pré-visualização',
    unsaved: 'Por guardar',
    noViewer: 'Ao guardar, o convite já não abre a fotografia inteira.',
    loses: 'Ao guardar, o convite já não abre a fotografia inteira',
    onWeb:
      'Para continuar a partilhar o cartão inteiro, substitua-o na secção «Capa» do site da Soirely.',
  },
};

export function coverWordsIn(language: Language): CoverWords {
  const { t } = speechIn(language);
  const app = Object.fromEntries(
    Object.entries(APP).map(([word, key]) => [word, t(key)]),
  ) as Record<keyof typeof APP, string>;

  return { ...NEW, ...app, ...(language === 'en' ? {} : STORY[language]) };
}

export const BLUR_LINE: Record<BlurLine, string> = {
  small: 'This photo is small, so it may look blurry.',
  zoom: 'The photo may look blurry at this zoom.',
};

export const EDITOR_LINE: Record<EditorLine, string> = {
  notPrepared: 'The photo could not be prepared. Try again.',
  notUploaded: 'The photo did not upload. Try again.',
};

export const ACTION_LABEL: Record<PhotoAction, string> = {
  zoomIn: NEW.zoomIn,
  zoomOut: NEW.zoomOut,
  moveLeft: 'Move left',
  moveUp: 'Move up',
  moveDown: 'Move down',
  moveRight: 'Move right',
  reset: NEW.reset,
};

export function describeCount(language: Language, count: number, most: number): string {
  return speechIn(language).t('eventCover.describeCount', { count, most });
}
