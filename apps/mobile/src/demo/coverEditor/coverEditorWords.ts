import type { BlurLine, EditorLine, PartLine, PhotoAction } from './coverEditorRules.ts';

export const W = {
  title: 'Cover photo',
  editor: 'Crop photo',
  cancel: 'Cancel',
  done: 'Done',
  save: 'Save',
  saving: 'Saving…',
  use: 'Use this photo',
  upload: 'Upload a photo',
  change: 'Change photo',
  adjust: 'Adjust crop',
  remove: 'Remove photo',
  removeLine: 'The default cover comes back.',
  hint: 'Large landscape photos work best.',
  help: 'Pinch or use the zoom controls. Drag or use the arrows to frame the photo.',
  opening: 'Opening the photo…',
  uploading: 'Uploading…',
  meshLine: 'Soirely’s cover, in this event’s own colours. Add your own photo if you like.',
  describe: 'Describe the image',
  describeHelp:
    'What a screen reader says for the photo. Leave it blank if the photo is only decoration.',
  cardHelp:
    'A screen reader reads this description aloud. Leave it blank and guests hear that it is your invitation card and that the event details are on their invitation page.',
  whole: 'Guests can open the whole picture',
  wholeLine:
    'Anyone with the image link can see and share the whole image, including any phone numbers on it.',
  staleTitle: 'This card may show old details',
  stale:
    'The start, end or venue has changed since you added this card. Guests who open it will see a notice directing them to the page for the latest details.',
  replace: 'Replace',
  stopShowing: 'Stop showing it',
  noViewer: 'Once you save, guests can no longer open the whole picture from their invitation.',
  onWeb: 'To keep sharing the whole card, replace it in Cover on the Soirely website.',
  preview: 'Preview',
  unsaved: 'Not saved yet',
  reset: 'Reset',
  photo: 'Photo',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  discardTitle: 'Discard your change?',
  discardLine: 'What you changed here is not saved.',
  keepEditing: 'Keep editing',
  discard: 'Discard',
  saved: 'Saved',
  defaultCover: 'Default cover',
  yourPhoto: 'Your photo',
  theCover: 'The cover',
  theCrop: 'The cover: the photo as it was cropped',
  theCard: 'The cover: the invitation card',
  theNewCard: 'The cover: the new card as it was cropped',
} as const;

export const BLUR_LINE: Record<BlurLine, string> = {
  small: 'This photo is small, so it may look blurry.',
  zoom: 'The photo may look blurry at this zoom.',
};

export const EDITOR_LINE: Record<EditorLine, string> = {
  notPrepared: 'The photo could not be prepared. Try again.',
  notUploaded: 'The photo did not upload. Try again.',
};

export const PART_LINE: Record<PartLine, string> = {
  notOpened: 'That photo could not be opened. Choose another.',
  notSavedFirst: 'The cover photo could not be saved. Try again.',
  notSaved: 'Not saved. Guests still see the cover you saved last. Try again.',
};

export const ACTION_LABEL: Record<PhotoAction, string> = {
  zoomIn: W.zoomIn,
  zoomOut: W.zoomOut,
  moveLeft: 'Move left',
  moveUp: 'Move up',
  moveDown: 'Move down',
  moveRight: 'Move right',
  reset: W.reset,
};

export function describeCount(count: number, most: number): string {
  return `${count} of ${most} characters`;
}
