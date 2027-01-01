import { numberFormat } from '@soirely/domain';

import { COLOUR_WORDS, type ColourWords } from '../coverChoice/coverChoiceWords.ts';
import { LOCALE } from '../overviewStages/eventNamed.ts';
import { type Language, speechIn } from '../writeToGuests/writeWords.ts';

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
  moveUp: 'Move up',
  moveDown: 'Move down',
  moveLeft: 'Move left',
  moveRight: 'Move right',
  small: 'This photo is small, so it may look blurry.',
  zoom: 'May look blurry at this zoom.',
  theCover: 'The cover',
  theCrop: 'The cover: the photo as it was cropped',
  theCard: 'The cover: the invitation card',
  theNewCard: 'The cover: the new card as it was cropped',
  notOpened: 'That photo could not be opened. Choose another.',
  notPrepared: 'The photo could not be prepared. Try again.',
  notSavedFirst: 'The cover photo could not be saved. Try again.',
  toEvent: 'Go to the event name and date',
  toCrop: 'Back to crop controls',
} as const;

/** The words the app already has, by their key in its catalogue. */
const APP = {
  title: 'eventCover.heading',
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
  showingTop: 'eventCover.showing_top',
  showingMiddle: 'eventCover.showing_middle',
  showingBottom: 'eventCover.showing_bottom',
  notSaved: 'eventCover.notSaved',
  notUploaded: 'eventCover.uploadFailed',
} as const;

export type CoverWords = Readonly<Record<keyof typeof APP | keyof typeof NEW, string>> &
  ColourWords;

/** sc-206890, and the linguist's words for the rest of the edit (#218629). */
const STORY: Record<Exclude<Language, 'en'>, Record<keyof typeof NEW, string>> = {
  es: {
    editor: 'Recortar',
    adjust: 'Ajustar el recorte',
    hint: 'Las fotos grandes en horizontal dan mejor resultado.',
    help: 'Pellizque la foto o use los controles de zoom. Arrástrela o use las flechas para encuadrarla.',
    opening: 'Abriendo la foto…',
    noViewer: 'Si guarda, los invitados no podrán abrir la foto entera desde su invitación.',
    loses: 'Si guarda, los invitados no podrán abrir la foto entera',
    onWeb:
      'Para seguir compartiendo la tarjeta entera, sustitúyala en la sección «Portada» de la web de Soirely.',
    preview: 'Vista previa',
    unsaved: 'Sin guardar',
    reset: 'Restablecer',
    photo: 'Foto',
    zoomIn: 'Acercar',
    zoomOut: 'Alejar',
    moveUp: 'Mover hacia arriba',
    moveDown: 'Mover hacia abajo',
    moveLeft: 'Mover a la izquierda',
    moveRight: 'Mover a la derecha',
    small: 'La foto es pequeña y podría verse borrosa.',
    zoom: 'Puede verse borrosa con este zoom.',
    theCover: 'Portada',
    theCrop: 'Portada, foto recortada',
    theCard: 'Portada, tarjeta de invitación',
    theNewCard: 'Portada, nueva tarjeta recortada',
    notOpened: 'No se ha podido abrir esta foto. Elija otra.',
    notPrepared: 'No se ha podido preparar la foto. Vuelva a intentarlo.',
    notSavedFirst: 'No se ha podido guardar la foto de portada. Vuelva a intentarlo.',
    toEvent: 'Ir al nombre y la fecha del evento',
    toCrop: 'Volver a los controles de recorte',
  },
  fr: {
    editor: 'Recadrer',
    adjust: 'Ajuster le cadrage',
    hint: 'Les grandes photos horizontales donnent les meilleurs résultats.',
    help: 'Pincez la photo ou utilisez les commandes de zoom. Faites-la glisser ou utilisez les flèches pour la cadrer.',
    opening: 'Ouverture de la photo…',
    noViewer: 'Si vous enregistrez, la photo entière ne s’ouvre plus depuis l’invitation.',
    loses: 'Si vous enregistrez, la photo entière ne s’ouvre plus',
    onWeb:
      'Pour continuer à partager la carte entière, remplacez-la dans la rubrique «\u00a0Image de couverture\u00a0» du site Soirely.',
    preview: 'Aperçu',
    unsaved: 'Non enregistrée',
    reset: 'Réinitialiser',
    photo: 'Photo',
    zoomIn: 'Zoom avant',
    zoomOut: 'Zoom arrière',
    moveUp: 'Déplacer vers le haut',
    moveDown: 'Déplacer vers le bas',
    moveLeft: 'Déplacer vers la gauche',
    moveRight: 'Déplacer vers la droite',
    small: 'Cette photo est petite et risque de paraître floue.',
    zoom: 'Risque de flou à ce niveau de zoom.',
    theCover: 'Image de couverture',
    theCrop: 'Image de couverture, photo recadrée',
    theCard: 'Image de couverture, carte d’invitation',
    theNewCard: 'Image de couverture, nouvelle carte recadrée',
    notOpened: 'La photo n’a pas pu être ouverte. Choisissez-en une autre.',
    notPrepared: 'La photo n’a pas pu être préparée. Réessayez.',
    notSavedFirst: 'La photo de couverture n’a pas pu être enregistrée. Réessayez.',
    toEvent: 'Aller au nom et à la date de l’événement',
    toCrop: 'Revenir aux commandes de recadrage',
  },
  pt: {
    editor: 'Recortar',
    adjust: 'Ajustar enquadramento',
    hint: 'As fotografias grandes na horizontal dão melhores resultados.',
    help: 'Junte ou afaste dois dedos, ou use os controlos de zoom. Para enquadrar a fotografia, arraste-a ou use as setas.',
    opening: 'A abrir a fotografia…',
    noViewer: 'Ao guardar, o convite já não abre a fotografia inteira.',
    loses: 'Ao guardar, o convite já não abre a fotografia inteira',
    onWeb:
      'Para continuar a partilhar o cartão inteiro, substitua-o na secção «Capa» do site da Soirely.',
    preview: 'Pré-visualização',
    unsaved: 'Por guardar',
    reset: 'Repor',
    photo: 'Fotografia',
    zoomIn: 'Aumentar o zoom',
    zoomOut: 'Diminuir o zoom',
    moveUp: 'Mover para cima',
    moveDown: 'Mover para baixo',
    moveLeft: 'Mover para a esquerda',
    moveRight: 'Mover para a direita',
    small: 'A fotografia é pequena e pode parecer desfocada.',
    zoom: 'Risco de desfocagem com este zoom.',
    theCover: 'Capa',
    theCrop: 'Capa, fotografia recortada',
    theCard: 'Capa, cartão de convite',
    theNewCard: 'Capa, novo cartão recortado',
    notOpened: 'Não foi possível abrir esta fotografia. Escolha outra.',
    notPrepared: 'Não foi possível preparar a fotografia. Tente novamente.',
    notSavedFirst: 'Não foi possível guardar a fotografia de capa. Tente novamente.',
    toEvent: 'Ir para o nome e a data do evento',
    toCrop: 'Voltar aos controlos de recorte',
  },
};

export function coverWordsIn(language: Language): CoverWords {
  const { t } = speechIn(language);
  const app = Object.fromEntries(
    Object.entries(APP).map(([word, key]) => [word, t(key)]),
  ) as Record<keyof typeof APP, string>;

  return {
    ...NEW,
    ...app,
    ...(language === 'en' ? {} : STORY[language]),
    ...COLOUR_WORDS[language],
  };
}

const ZOOMED: Record<Language, (share: string) => string> = {
  en: (share) => `Zoom ${share}`,
  es: (share) => `Zoom al ${share}`,
  fr: (share) => `Zoom à ${share}`,
  pt: (share) => `Zoom a ${share}`,
};

/** The zoom as a screen reader hears it, where 100% is the photo just filling the frame. */
export function zoomValue(language: Language, zoom: number): string {
  const share = numberFormat(LOCALE[language], { style: 'percent', maximumFractionDigits: 0 });

  return ZOOMED[language](share.format(zoom));
}

export function describeCount(language: Language, count: number, most: number): string {
  return speechIn(language).t('eventCover.describeCount', { count, most });
}
