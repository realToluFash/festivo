import {
  type HeaderForm,
  buttonWidth,
  fitsOneRow,
  headerForm,
} from '../../layout/focusedHeader.ts';
import type { SwatchName } from '../coverChoice/coverChoiceRules.ts';

export const FRAME_RATIO = 9 / 16;
export const ZOOM_MOST = 4;
export const SHARP_ACROSS = 1200;
export const ARROW_STEP = 0.05;
export const ZOOM_STEP = 0.2;
export const DESCRIBE_MOST = 250;

const CLOSE = 1e-6;

export type PhotoKey = 'wide' | 'tall' | 'square' | 'tiny' | 'card';

export interface Photo {
  across: number;
  down: number;
}

export const PHOTOS: Record<PhotoKey, Photo> = {
  wide: { across: 4032, down: 3024 },
  tall: { across: 3024, down: 4032 },
  square: { across: 1080, down: 1080 },
  tiny: { across: 200, down: 200 },
  card: { across: 1500, down: 2100 },
};

/** Zoom over initial fill, and where the photo's middle sits from the frame's, in frame widths. */
export interface Framing {
  zoom: number;
  x: number;
  y: number;
}

export const FILLED: Framing = { zoom: 1, x: 0, y: 0 };

function between(least: number, value: number, most: number): number {
  return Math.min(most, Math.max(least, value));
}

export function fillScale(photo: Photo): number {
  return Math.max(1 / photo.across, FRAME_RATIO / photo.down);
}

export function drawn(photo: Photo, zoom: number): { across: number; down: number } {
  const scale = fillScale(photo) * zoom;

  return { across: photo.across * scale, down: photo.down * scale };
}

export function reach(photo: Photo, zoom: number): { x: number; y: number } {
  const size = drawn(photo, zoom);

  return {
    x: Math.max(0, (size.across - 1) / 2),
    y: Math.max(0, (size.down - FRAME_RATIO) / 2),
  };
}

export function held(photo: Photo, framing: Framing): Framing {
  const zoom = between(1, framing.zoom, ZOOM_MOST);
  const most = reach(photo, zoom);

  return {
    zoom,
    x: between(-most.x, framing.x, most.x),
    y: between(-most.y, framing.y, most.y),
  };
}

export type Way = 'left' | 'up' | 'down' | 'right';

export const WAYS: readonly Way[] = ['left', 'up', 'down', 'right'];

const STEP: Record<Way, { x: number; y: number }> = {
  left: { x: -ARROW_STEP, y: 0 },
  right: { x: ARROW_STEP, y: 0 },
  up: { x: 0, y: -ARROW_STEP },
  down: { x: 0, y: ARROW_STEP },
};

export function moved(photo: Photo, framing: Framing, way: Way): Framing {
  return shifted(photo, framing, STEP[way].x, STEP[way].y);
}

export function shifted(photo: Photo, framing: Framing, x: number, y: number): Framing {
  return held(photo, { zoom: framing.zoom, x: framing.x + x, y: framing.y + y });
}

export function zoomed(photo: Photo, framing: Framing, zoom: number): Framing {
  const next = between(1, zoom, ZOOM_MOST);
  const grown = next / framing.zoom;

  return held(photo, { zoom: next, x: framing.x * grown, y: framing.y * grown });
}

export function stepped(photo: Photo, framing: Framing, by: 1 | -1): Framing {
  const steps = Math.round((framing.zoom - 1) / ZOOM_STEP + by);

  return zoomed(photo, framing, 1 + steps * ZOOM_STEP);
}

/** Zooms about `middle`, the fingers' middle from the frame's as the pinch began, so the photo stays under them; `by` is how far they have moved since. All in frame widths. */
export function pinched(
  photo: Photo,
  start: Framing,
  spread: number,
  middle: { x: number; y: number },
  by: { x: number; y: number },
): Framing {
  const zoom = between(1, start.zoom * spread, ZOOM_MOST);
  const grown = zoom / start.zoom;

  return held(photo, {
    zoom,
    x: middle.x + (start.x - middle.x) * grown + by.x,
    y: middle.y + (start.y - middle.y) * grown + by.y,
  });
}

export function room(photo: Photo, framing: Framing): Record<Way, boolean> {
  const most = reach(photo, framing.zoom);

  return {
    left: framing.x > -most.x + CLOSE,
    right: framing.x < most.x - CLOSE,
    up: framing.y > -most.y + CLOSE,
    down: framing.y < most.y - CLOSE,
  };
}

export function zoomsIn(framing: Framing): boolean {
  return framing.zoom < ZOOM_MOST - CLOSE;
}

export function zoomsOut(framing: Framing): boolean {
  return framing.zoom > 1 + CLOSE;
}

export function sameFraming(one: Framing, other: Framing): boolean {
  return (
    Math.abs(one.zoom - other.zoom) < CLOSE &&
    Math.abs(one.x - other.x) < CLOSE &&
    Math.abs(one.y - other.y) < CLOSE
  );
}

export function hasMoved(framing: Framing): boolean {
  return !sameFraming(framing, FILLED);
}

export function cropAcross(photo: Photo, zoom: number): number {
  return 1 / (fillScale(photo) * zoom);
}

/** The part of the photo the frame shows, in the photo's own pixels: what the 1200 by 675 file is made from. */
export function cropWindow(
  photo: Photo,
  framing: Framing,
): { left: number; top: number; across: number; down: number } {
  const scale = fillScale(photo) * framing.zoom;
  const across = 1 / scale;
  const down = FRAME_RATIO / scale;

  return {
    left: (photo.across - across) / 2 - framing.x / scale,
    top: (photo.down - down) / 2 - framing.y / scale,
    across,
    down,
  };
}

export type BlurLine = 'small' | 'zoom';

export function blurLine(photo: Photo, zoom: number): BlurLine | null {
  if (cropAcross(photo, 1) < SHARP_ACROSS - CLOSE) return 'small';
  if (cropAcross(photo, zoom) < SHARP_ACROSS - CLOSE) return 'zoom';

  return null;
}

export function railShare(zoom: number): number {
  return (between(1, zoom, ZOOM_MOST) - 1) / (ZOOM_MOST - 1);
}

export function zoomAtShare(share: number): number {
  return 1 + between(0, share, 1) * (ZOOM_MOST - 1);
}

export type PhotoAction =
  'zoomIn' | 'zoomOut' | 'moveLeft' | 'moveUp' | 'moveDown' | 'moveRight' | 'reset';

const MOVE_ACTION: Record<Way, PhotoAction> = {
  left: 'moveLeft',
  up: 'moveUp',
  down: 'moveDown',
  right: 'moveRight',
};

export function photoActions(photo: Photo, framing: Framing, resting: boolean): PhotoAction[] {
  if (resting) return [];
  const can = room(photo, framing);

  return [
    ...(zoomsIn(framing) ? (['zoomIn'] as const) : []),
    ...(zoomsOut(framing) ? (['zoomOut'] as const) : []),
    ...WAYS.filter((way) => can[way]).map((way) => MOVE_ACTION[way]),
    ...(hasMoved(framing) ? (['reset'] as const) : []),
  ];
}

export function acted(photo: Photo, framing: Framing, action: PhotoAction): Framing {
  switch (action) {
    case 'zoomIn':
      return stepped(photo, framing, 1);
    case 'zoomOut':
      return stepped(photo, framing, -1);
    case 'moveLeft':
      return moved(photo, framing, 'left');
    case 'moveUp':
      return moved(photo, framing, 'up');
    case 'moveDown':
      return moved(photo, framing, 'down');
    case 'moveRight':
      return moved(photo, framing, 'right');
    case 'reset':
      return FILLED;
  }
}

const KEY_ACTION: Record<string, PhotoAction> = {
  ArrowLeft: 'moveLeft',
  ArrowUp: 'moveUp',
  ArrowDown: 'moveDown',
  ArrowRight: 'moveRight',
  '+': 'zoomIn',
  '=': 'zoomIn',
  '-': 'zoomOut',
  _: 'zoomOut',
};

export function keyed(photo: Photo, framing: Framing, key: string): Framing | null {
  const action = KEY_ACTION[key];
  if (action == null || !photoActions(photo, framing, false).includes(action)) return null;

  return acted(photo, framing, action);
}

/** A cover saved with a position, 0 its top and 100 its foot, as the framing that shows it. */
export function atPosition(photo: Photo, position: number): Framing {
  return held(photo, { zoom: 1, x: 0, y: (0.5 - position / 100) * reach(photo, 1).y * 2 });
}

/** The zoom the blurry line speaks of. In the column the line takes room from the photo and pushes the slider down, so it waits there until every finger has lifted. */
export function zoomSpokenOf(
  zoom: number,
  { heldFrom, inColumn }: { heldFrom: number | null; inColumn: boolean },
): number {
  return inColumn && heldFrom != null ? heldFrom : zoom;
}

export type Device = 'phone' | 'side' | 'upright';

export const LAYER_ACROSS = 720;
export const LAYER_BAR = 56;
export const PART_BAR = 55;
export const DONE_LEAST = 72;
export const PILL_SIDE = 16;

export function pillAcross(word: number, least = 0): number {
  return Math.max(least, word + 2 * PILL_SIDE);
}

/** The app's focused header with a pill for its verb. `even` keeps the title at the bar's own middle, while it fits there on one line. */
export function editorBar({
  width,
  cancel,
  pill,
  words,
  space,
}: {
  width: number;
  cancel: number;
  pill: number;
  words: readonly number[];
  space: number;
}): { form: HeaderForm; even: boolean } {
  const left = buttonWidth(cancel);
  const verb = buttonWidth(pill);
  const wider = Math.max(left, verb);
  const { form } = headerForm({ width, lefts: [left], verb, words, space });

  return { form, even: fitsOneRow({ width, left: wider, verb: wider, words, space }, 1) };
}

export const LAYER_CONTROLS = 104;
export const LAYER_TALLEST: Record<Exclude<Device, 'phone'>, number> = { side: 730, upright: 910 };
const FRAME_MOST = 640;
const FRAME_LEAST = 400;
const FRAME_CLEAR = 24;

export function frameAcross(photo: Photo, surface: number): number {
  const tall = Math.max(FRAME_RATIO, photo.down / photo.across);
  const fits = between(FRAME_LEAST, (surface - FRAME_CLEAR) / tall, FRAME_MOST);

  return Math.floor(fits / 8) * 8;
}

/** Between the parts of the column under the photo. */
export const COLUMN_GAP = 8;

/** Whether the first line of the words from `top` to `foot` is out of view, or under the fade, with their column at its top. */
export function startsOut(
  { top, foot, first }: { top: number; foot: number; first: number },
  { room, fade }: { room: number; fade: number },
): boolean {
  return room > 0 && foot > room && top + first > room - fade;
}

const STAGE_CLEAR = 16;

/** The least the dark surface is: the whole frame, and a strip of the photo above and under it. */
export function stageLeast(across: number): number {
  return Math.ceil(across * FRAME_RATIO) + 2 * STAGE_CLEAR;
}

export type Cover =
  | { kind: 'default' }
  | { kind: 'colour'; swatch: SwatchName }
  | { kind: 'crop'; photo: PhotoKey; framing: Framing }
  | { kind: 'whole'; photo: PhotoKey; position: number };

export type PhotoCover = Extract<Cover, { photo: PhotoKey }>;

export function isPhoto(cover: Cover): cover is PhotoCover {
  return cover.kind === 'crop' || cover.kind === 'whole';
}

/** sc-190511: what the host uses as the cover. */
export type Choice = 'default' | 'photo' | 'colour';

export const CHOICES: readonly Choice[] = ['default', 'photo', 'colour'];

export function choiceOf(cover: Cover): Choice {
  return isPhoto(cover) ? 'photo' : cover.kind;
}

export function framingOf(cover: PhotoCover): Framing {
  return cover.kind === 'crop'
    ? held(PHOTOS[cover.photo], cover.framing)
    : atPosition(PHOTOS[cover.photo], cover.position);
}

/** sc-203585: the switch is offered only where the saved picture is not 16:9. */
export function opensWhole(cover: Cover): boolean {
  return cover.kind === 'whole';
}

export interface SavedCover {
  cover: Cover;
  described: string;
  guestsCanOpen: boolean;
  outOfDate: boolean;
}

export const NO_COVER: SavedCover = {
  cover: { kind: 'default' },
  described: '',
  guestsCanOpen: false,
  outOfDate: false,
};

export type Step = 'open' | 'prepare' | 'upload' | 'save';

export type EditorLine = 'notPrepared' | 'notUploaded';
export type PartLine = 'notOpened' | 'notSavedFirst' | 'notSaved';

export interface Pending {
  photo: PhotoKey;
  framing: Framing;
  upload: number;
}

export interface Editor {
  photo: PhotoKey;
  framing: Framing;
  start: Framing;
  from: 'pick' | 'adjust';
  opening: boolean;
  sending: number | null;
  line: EditorLine | null;
  asking: boolean;
}

export interface Flow {
  saved: SavedCover;
  choice: Choice;
  /** Kept while another choice is looked at. */
  swatch: SwatchName | null;
  shown: 'saved' | 'pending' | 'removed';
  pending: Pending | null;
  described: string;
  guestsCanOpen: boolean;
  editor: Editor | null;
  line: PartLine | null;
  saving: number | null;
  noticed: number;
  /** The failed save last answered before Crop photo opened. */
  heard: number;
  attempts: number;
  uploads: number;
  saves: number;
  fails: Record<Step, number>;
  closed: 'saved' | 'cancelled' | null;
}

export const NEVER_FAILS: Record<Step, number> = { open: 0, prepare: 0, upload: 0, save: 0 };

export function flowOf(saved: SavedCover, fails: Partial<Record<Step, number>> = {}): Flow {
  return {
    saved,
    choice: choiceOf(saved.cover),
    swatch: saved.cover.kind === 'colour' ? saved.cover.swatch : null,
    shown: 'saved',
    pending: null,
    described: saved.described,
    guestsCanOpen: saved.guestsCanOpen,
    editor: null,
    line: null,
    saving: null,
    noticed: 0,
    heard: 0,
    attempts: 0,
    uploads: 0,
    saves: 0,
    fails: { ...NEVER_FAILS, ...fails },
    closed: null,
  };
}

function failing(flow: Flow, step: Step): { fails: boolean; flow: Flow } {
  if (flow.fails[step] <= 0) return { fails: false, flow };

  return {
    fails: true,
    flow: { ...flow, fails: { ...flow.fails, [step]: flow.fails[step] - 1 } },
  };
}

export function picked(flow: Flow, photo: PhotoKey, opening = false): Flow {
  if (flow.saving != null || flow.editor != null) return flow;
  const open = failing(flow, 'open');
  if (open.fails) return { ...open.flow, choice: 'photo', line: 'notOpened' };

  return {
    ...flow,
    choice: 'photo',
    line: flow.line === 'notOpened' ? null : flow.line,
    heard: flow.noticed,
    editor: {
      photo,
      framing: FILLED,
      start: FILLED,
      from: 'pick',
      opening,
      sending: null,
      line: null,
      asking: false,
    },
  };
}

export function opened(flow: Flow): Flow {
  return flow.editor == null ? flow : { ...flow, editor: { ...flow.editor, opening: false } };
}

export function adjusting(flow: Flow): Flow {
  if (flow.pending == null || flow.saving != null || flow.editor != null) return flow;
  const framing = held(PHOTOS[flow.pending.photo], flow.pending.framing);

  return {
    ...flow,
    heard: flow.noticed,
    editor: {
      photo: flow.pending.photo,
      framing,
      start: framing,
      from: 'adjust',
      opening: false,
      sending: null,
      line: null,
      asking: false,
    },
  };
}

export function editorRests(editor: Editor): boolean {
  return editor.opening || editor.sending != null;
}

export function framed(flow: Flow, framing: Framing): Flow {
  const { editor } = flow;
  if (editor == null || editorRests(editor)) return flow;

  return { ...flow, editor: { ...editor, framing: held(PHOTOS[editor.photo], framing) } };
}

export function editorChanged(editor: Editor): boolean {
  return !sameFraming(editor.framing, editor.start);
}

export function done(flow: Flow): Flow {
  const { editor } = flow;
  if (editor == null || editorRests(editor)) return flow;
  if (editor.from === 'adjust' && !editorChanged(editor)) return { ...flow, editor: null };
  const attempts = flow.attempts + 1;

  return { ...flow, attempts, editor: { ...editor, sending: attempts, line: null } };
}

export type UploadAnswer = 'uploaded' | EditorLine;

export function uploadAnswer(flow: Flow): { answer: UploadAnswer; flow: Flow } {
  const prepare = failing(flow, 'prepare');
  if (prepare.fails) return { answer: 'notPrepared', flow: prepare.flow };
  const upload = failing(flow, 'upload');
  if (upload.fails) return { answer: 'notUploaded', flow: upload.flow };

  return { answer: 'uploaded', flow };
}

/** An attempt's answer: one from an attempt that was abandoned changes nothing. */
export function uploadAnswered(flow: Flow, attempt: number, answer: UploadAnswer): Flow {
  const { editor } = flow;
  if (editor == null || editor.sending !== attempt) return flow;
  if (answer !== 'uploaded') return { ...flow, editor: { ...editor, sending: null, line: answer } };

  return {
    ...flow,
    uploads: flow.uploads + 1,
    pending: { photo: editor.photo, framing: editor.framing, upload: attempt },
    choice: 'photo',
    shown: 'pending',
    described: editor.from === 'adjust' ? flow.described : '',
    guestsCanOpen: false,
    line: flow.line === 'notOpened' ? null : flow.line,
    editor: null,
  };
}

export function editorCancelled(flow: Flow): Flow {
  const { editor } = flow;
  if (editor == null) return flow;
  if (editor.sending != null) return { ...flow, editor: { ...editor, sending: null } };
  if (editorChanged(editor) && !editor.opening)
    return { ...flow, editor: { ...editor, asking: true } };

  return { ...flow, editor: null };
}

export function editorKept(flow: Flow): Flow {
  return flow.editor == null ? flow : { ...flow, editor: { ...flow.editor, asking: false } };
}

export function editorDiscarded(flow: Flow): Flow {
  return { ...flow, editor: null };
}

export function describedAs(flow: Flow, typed: string): Flow {
  return { ...flow, described: [...typed].slice(0, DESCRIBE_MOST).join('') };
}

export function guestsMayOpen(flow: Flow, on: boolean): Flow {
  return { ...flow, guestsCanOpen: on };
}

export function removed(flow: Flow): Flow {
  if (flow.saving != null) return flow;

  return {
    ...flow,
    choice: 'default',
    shown: 'removed',
    pending: null,
    described: '',
    guestsCanOpen: false,
    line: null,
  };
}

export function chose(flow: Flow, choice: Choice): Flow {
  if (flow.saving != null || flow.editor != null || flow.choice === choice) return flow;

  return { ...flow, choice, line: null };
}

export function coloured(flow: Flow, swatch: SwatchName): Flow {
  if (flow.saving != null) return flow;

  return { ...flow, choice: 'colour', swatch, line: null };
}

/** What the frame shows. Photo with none picked yet leaves a saved colour standing. */
export function shownCover(flow: Flow): Cover {
  const { choice, swatch, shown, pending, saved } = flow;
  if (choice === 'colour') return swatch == null ? { kind: 'default' } : { kind: 'colour', swatch };
  if (choice === 'default') return { kind: 'default' };
  if (shown === 'pending' && pending != null)
    return { kind: 'crop', photo: pending.photo, framing: pending.framing };

  return shown === 'saved' ? saved.cover : { kind: 'default' };
}

export function hasPhoto(flow: Flow): boolean {
  return isPhoto(shownCover(flow));
}

/** What the choice still needs before it can be saved. */
export function missing(flow: Flow): 'swatch' | 'photo' | null {
  if (flow.choice === 'colour' && flow.swatch == null) return 'swatch';

  return flow.choice === 'photo' && !hasPhoto(flow) ? 'photo' : null;
}

/** What saving this choice takes from a cover that holds a photo. */
export function takesPhoto(flow: Flow): 'default' | 'colour' | null {
  return isPhoto(flow.saved.cover) && flow.choice !== 'photo' ? flow.choice : null;
}

export function isDraft(flow: Flow): boolean {
  const { cover } = flow.saved;
  if (missing(flow) != null) return false;
  switch (flow.choice) {
    case 'photo':
      return flow.shown === 'pending';
    case 'default':
      return cover.kind !== 'default';
    case 'colour':
      return cover.kind !== 'colour' || cover.swatch !== flow.swatch;
  }
}

export function showsSwitch(flow: Flow): boolean {
  return flow.choice === 'photo' && flow.shown === 'saved' && opensWhole(flow.saved.cover);
}

export function showsStale(flow: Flow): boolean {
  return showsSwitch(flow) && flow.guestsCanOpen && flow.saved.outOfDate;
}

export function sharedWhole(flow: Flow): boolean {
  return opensWhole(flow.saved.cover) && flow.saved.guestsCanOpen;
}

export function saysWebsiteUnderChange(flow: Flow): boolean {
  return flow.shown === 'saved' && sharedWhole(flow) && !showsStale(flow);
}

export function saysWhatGuestsLose(flow: Flow): boolean {
  return isDraft(flow) && sharedWhole(flow);
}

/** Names one arrival of the sentence, so the page is brought to it once for each: a removal, or a new crop. */
export function guestWarning(flow: Flow): string | null {
  if (!saysWhatGuestsLose(flow)) return null;

  if (flow.choice === 'photo') return `pending ${flow.pending?.upload ?? 0}`;

  return flow.choice === 'default' ? 'removed' : 'colour';
}

/** The page is rebuilt when Crop photo closes on a tablet: there a warning already brought into sight stays out of the way of the red line, and any other comes back into sight. */
export function bringsWarning(
  warning: string | null,
  { brought, opens, failed }: { brought: string | null; opens: boolean; failed: boolean },
): boolean {
  return warning != null && (warning !== brought || (opens && !failed));
}

export function notSaved(flow: Flow): boolean {
  return flow.line === 'notSaved' || flow.line === 'notSavedFirst';
}

/** The red line answers its save once: a tablet draws it again as Crop photo closes, and there it leaves the page and a screen reader's focus alone. */
export function lineHeard(flow: Flow): boolean {
  return notSaved(flow) && flow.heard === flow.noticed;
}

export interface Span {
  top: number;
  foot: number;
}

export interface WarningAt {
  /** The word Preview, then Not saved yet: on one row, or the mark on the row below. */
  preview: Span;
  mark: Span;
  /** The sentence's first two lines, or the whole notice at the accessibility sizes. */
  lines: Span;
  /** Where the words a host must read end, once they are laid out. */
  needsTo?: number | undefined;
}

/** Where the line that ends `words` ends, or null while the lines do not hold them all. */
export function footOfWords(
  lines: readonly { text: string; y: number; height: number }[],
  words: string,
): number | null {
  const letters = (text: string) => text.replace(/\s/gu, '');
  const sought = letters(words);
  const from = lines
    .map((line) => letters(line.text))
    .join('')
    .indexOf(sought);
  if (from < 0) return null;
  let left = from + sought.length;
  const last = lines.find((line) => (left -= letters(line.text).length) <= 0);

  return last == null ? null : last.y + last.height;
}

export const WARNING_GAP = 12;
/** Under the bar at the accessibility sizes, where a warning taller than its room shows all it can. */
const LEAD_GAP = 3;

/** Where the page has to go for Not saved yet and the sentence's first two lines to be in sight, from above or below; null when they are. `room` ends where the lower edge starts to fade. */
export function warningRest(
  at: WarningAt,
  {
    offset,
    room,
    most,
    leads = false,
  }: {
    offset: number;
    room: number;
    most: number;
    /** `lines` is the whole notice: where the mark cannot stand with it, the page rests past the mark. */
    leads?: boolean;
  },
): number | null {
  const highest = at.mark.top - (leads ? LEAD_GAP : WARNING_GAP);
  const least = at.lines.foot - room;
  const held = (to: number) => {
    const rest = Math.round(Math.min(Math.max(to, 0), Math.max(most, 0)));

    return Math.abs(rest - offset) < 1 ? null : rest;
  };
  if (leads && offset <= at.lines.top && offset + room >= (at.needsTo ?? at.lines.foot))
    return null;
  if (least > highest && leads)
    return held(Math.min(Math.max(least, at.mark.foot + LEAD_GAP), at.lines.top - LEAD_GAP));
  if (least > highest) return held(Math.min(least, at.lines.top - WARNING_GAP));
  if (offset > highest) return held(highest);
  if (offset >= least) return null;

  return held(least > at.preview.top - WARNING_GAP ? highest : least);
}

/** After the page has turned, the least it has to move for a warning that was in view to be read again; null while it still can be, or once the page shows all of it there is room for. */
export function warningKept(
  { lines, needsTo = lines.foot }: Pick<WarningAt, 'lines' | 'needsTo'>,
  { offset, room }: { offset: number; room: number },
): number | null {
  // `warningRest` leaves the page up to a rounded LEAD_GAP above words there is no room for.
  const atLead = offset > lines.top - LEAD_GAP - 1;
  if (offset <= lines.top && (atLead || offset + room >= needsTo)) return null;
  const rest = offset > lines.top ? lines.top : Math.min(Math.ceil(needsTo - room), lines.top);

  return Math.abs(rest - offset) < 1 ? null : rest;
}

export function partChanged(flow: Flow): boolean {
  return (
    isDraft(flow) ||
    (flow.choice === 'photo' &&
      flow.shown === 'saved' &&
      hasPhoto(flow) &&
      (flow.described !== flow.saved.described || flow.guestsCanOpen !== flow.saved.guestsCanOpen))
  );
}

export function partVerb(flow: Flow): 'use' | 'save' {
  return hasPhoto(flow) && flow.saved.cover.kind === 'default' ? 'use' : 'save';
}

export function save(flow: Flow): Flow {
  if (flow.saving != null || flow.editor != null || !partChanged(flow)) return flow;
  const saves = flow.saves + 1;

  return { ...flow, saves, saving: saves };
}

export function saveFails(flow: Flow): { fails: boolean; flow: Flow } {
  return failing(flow, 'save');
}

/** What the event has once this part is saved: an older cover keeps its position when only its words change. */
export function coverToSave(flow: Flow): SavedCover {
  const cover = shownCover(flow);
  const described = flow.described.trim();
  if (!isPhoto(cover)) return { ...NO_COVER, cover };

  return {
    cover,
    described,
    guestsCanOpen: flow.guestsCanOpen && opensWhole(cover),
    outOfDate: flow.shown === 'saved' ? flow.saved.outOfDate : false,
  };
}

export function saveAnswered(flow: Flow, attempt: number, went: boolean): Flow {
  if (flow.saving !== attempt) return flow;
  if (!went)
    return {
      ...flow,
      saving: null,
      line:
        flow.saved.cover.kind === 'default' && flow.choice === 'photo'
          ? 'notSavedFirst'
          : 'notSaved',
      noticed: flow.noticed + 1,
    };
  const saved = coverToSave(flow);

  return {
    ...flowOf(saved, flow.fails),
    noticed: flow.noticed,
    heard: flow.heard,
    attempts: flow.attempts,
    uploads: flow.uploads,
    saves: flow.saves,
    closed: 'saved',
  };
}

/** The next visit to the part. Its attempts are numbered on from this one's, so an answer still on its way matches none of them. */
function nextVisit({ saved, fails, attempts, saves }: Flow): Flow {
  return { ...flowOf(saved, fails), attempts, saves };
}

export function partCancelled(flow: Flow): Flow {
  return { ...nextVisit(flow), closed: 'cancelled' };
}

export function reopened(flow: Flow): Flow {
  return nextVisit(flow);
}

/** Which of the cover's words the row on About this event says under its value. */
export function coverRowLine(
  saved: SavedCover,
): 'whole' | 'showingTop' | 'showingMiddle' | 'showingBottom' | null {
  if (saved.cover.kind !== 'whole') return null;
  if (saved.guestsCanOpen) return 'whole';
  const { position } = saved.cover;

  return position < 34 ? 'showingTop' : position > 66 ? 'showingBottom' : 'showingMiddle';
}

export const MOVED: Framing = { zoom: 1.6, x: 0, y: 0.05 };
export const DESCRIBED = 'Adaeze and Tunde in front of a flower arch';
export const CARD_DESCRIBED = 'Adaeze and Tunde’s names on a cream card';

const CROP: SavedCover = {
  cover: { kind: 'crop', photo: 'wide', framing: MOVED },
  described: DESCRIBED,
  guestsCanOpen: false,
  outOfDate: false,
};
const OLDER: SavedCover = {
  cover: { kind: 'whole', photo: 'tall', position: 30 },
  described: DESCRIBED,
  guestsCanOpen: false,
  outOfDate: false,
};
const CARD: SavedCover = {
  cover: { kind: 'whole', photo: 'card', position: 50 },
  described: '',
  guestsCanOpen: true,
  outOfDate: false,
};
const STALE_CARD: SavedCover = { ...CARD, outOfDate: true };
const FACES: Framing = { zoom: 1.45, x: 0, y: 0.04 };
const NEW_CARD: Framing = { zoom: 1.25, x: 0, y: 0.096 };
const FAR: Framing = { zoom: 3.6, x: 0, y: 0.12 };

export type CoverState =
  | 'default'
  | 'none'
  | 'opening'
  | 'open'
  | 'moved'
  | 'sending'
  | 'back'
  | 'saved'
  | 'reopened'
  | 'portrait'
  | 'small'
  | 'far'
  | 'leaving'
  | 'older'
  | 'removed'
  | 'newNone'
  | 'newDone'
  | 'unopened'
  | 'unopenedNone'
  | 'unprepared'
  | 'unsent'
  | 'notSaved'
  | 'card'
  | 'stale'
  | 'replaced'
  | 'firstNotSaved'
  | 'cardNotSaved'
  | 'cardRemoved'
  | 'cardRemovedNotSaved'
  | 'colourOpen'
  | 'colourPicked'
  | 'colourSaved'
  | 'photoFromColour'
  | 'colourLeaving'
  | 'colourNotSaved'
  | 'cardToColour'
  | 'viewOnly';

export interface StateStart {
  board: string;
  title: string;
  what: string;
  group: 'path' | 'more' | 'fails' | 'card' | 'colour';
  host: 'event' | 'form';
  flow: Flow;
  hands: PhotoKey;
  closed?: boolean;
  thirds?: boolean;
  slow?: boolean;
  /** Opens with Discard your change? up. */
  leaves?: boolean;
  /** Without events.manage. */
  reads?: boolean;
}

const BERRY: SavedCover = { ...NO_COVER, cover: { kind: 'colour', swatch: 'berry' } };

function inEditor(flow: Flow, photo: PhotoKey, framing: Framing, more: Partial<Editor> = {}): Flow {
  const start = picked(flow, photo);
  if (start.editor == null) return start;

  return { ...start, editor: { ...start.editor, framing, ...more } };
}

function withPending(
  flow: Flow,
  photo: PhotoKey,
  framing: Framing,
  described: string,
  more: Partial<Flow> = {},
): Flow {
  const sent = done(inEditor(flow, photo, framing));
  const back = uploadAnswered(sent, sent.attempts, 'uploaded');

  return { ...back, described, ...more };
}

export const STATES: Record<CoverState, StateStart> = {
  default: {
    board: 'CoverChoice, default',
    title: 'Cover, as it opens with no photo or colour',
    what: 'Default is selected and Save rests; Photo and Colour each open their own controls',
    group: 'path',
    host: 'event',
    flow: flowOf(NO_COVER),
    hands: 'wide',
  },
  none: {
    board: '01',
    title: 'Photo chosen, none uploaded yet',
    what: 'The default cover stays in the frame, over Upload a photo; Save rests and the line says why',
    group: 'path',
    host: 'event',
    flow: chose(flowOf(NO_COVER), 'photo'),
    hands: 'wide',
  },
  opening: {
    board: '02',
    title: 'The editor, opening a photo',
    what: 'A large photo takes a moment; here it takes six seconds, then opens as board 03',
    group: 'path',
    host: 'event',
    flow: picked(flowOf(NO_COVER), 'wide', true),
    hands: 'wide',
  },
  open: {
    board: '03',
    title: 'The editor, as it opens',
    what: 'A photo 4032 by 3024, centred and filling the frame; drag, pinch, the rail and the arrows. At the accessibility sizes on a phone the event’s line is the last thing under the photo (screens 20, 22 and 23), and a button beside Cancel leads to it and back (231 to 233)',
    group: 'path',
    host: 'event',
    flow: inEditor(flowOf(NO_COVER), 'wide', FILLED),
    hands: 'wide',
  },
  moved: {
    board: '04',
    title: 'The editor, moved and zoomed',
    what: 'Zoom 160%, a step down; thirds show while a finger is down; Reset is awake',
    group: 'path',
    host: 'event',
    flow: inEditor(flowOf(NO_COVER), 'wide', MOVED),
    hands: 'wide',
    thirds: true,
  },
  sending: {
    board: '05',
    title: 'The editor, Done sending',
    what: 'Done turns in its place for twenty seconds; Cancel stops the upload and stays here',
    group: 'path',
    host: 'event',
    flow: done(inEditor(flowOf(NO_COVER), 'wide', MOVED)),
    hands: 'wide',
    slow: true,
  },
  back: {
    board: '06',
    title: 'Cover photo, the crop not yet saved',
    what: 'Preview and Not saved yet; Adjust crop; Use this photo keeps it',
    group: 'path',
    host: 'event',
    flow: withPending(flowOf(NO_COVER), 'wide', MOVED, DESCRIBED),
    hands: 'tall',
  },
  saved: {
    board: '07',
    title: 'Saved, the event’s page',
    what: 'The app’s Saved; the Cover row reads Your photo and opens the part again',
    group: 'path',
    host: 'event',
    flow: flowOf(CROP),
    hands: 'tall',
    closed: true,
  },
  reopened: {
    board: '08',
    title: 'Cover photo, reopened',
    what: 'The saved crop: no draft labels, no Adjust crop and no switch',
    group: 'path',
    host: 'event',
    flow: flowOf(CROP),
    hands: 'tall',
  },
  portrait: {
    board: '09',
    title: 'The editor, a portrait photo',
    what: '3024 by 4032: left and right rest, up and down choose the band',
    group: 'more',
    host: 'event',
    flow: inEditor(flowOf(NO_COVER), 'tall', FILLED),
    hands: 'tall',
  },
  small: {
    board: '10',
    title: 'The editor, a small photo',
    what: 'A 1080 square: the blurry line shows as it opens and Done stays live',
    group: 'more',
    host: 'event',
    flow: inEditor(flowOf(NO_COVER), 'square', FILLED),
    hands: 'square',
  },
  far: {
    board: '11',
    title: 'The editor, zoomed in too far',
    what: 'Zoom 360% on a photo 4032 across: the line shows past 336% and clears back at it, first under the photo on a phone at the accessibility sizes (screen 24)',
    group: 'more',
    host: 'event',
    flow: inEditor(flowOf(NO_COVER), 'wide', FAR),
    hands: 'wide',
  },
  leaving: {
    board: '12',
    title: 'The editor, leaving after a change',
    what: 'Cancel after a move or a zoom asks Discard your change?',
    group: 'more',
    host: 'event',
    flow: editorCancelled(inEditor(flowOf(NO_COVER), 'wide', MOVED)),
    hands: 'wide',
  },
  older: {
    board: '13',
    title: 'Cover photo, a cover saved earlier',
    what: 'Saved with a position: it keeps it when only its description changes',
    group: 'more',
    host: 'event',
    flow: flowOf(OLDER),
    hands: 'wide',
  },
  removed: {
    board: '14',
    title: 'Cover photo, the photo removed',
    what: 'The default cover as a preview; Save removes the photo, Cancel keeps it',
    group: 'more',
    host: 'event',
    flow: removed(flowOf(CROP)),
    hands: 'wide',
  },
  newNone: {
    board: '15',
    title: 'New event, the cover as it starts',
    what: 'The form’s Cover card starts on Default; Photo opens the same editor, and Colour the same swatches',
    group: 'more',
    host: 'form',
    flow: flowOf(NO_COVER),
    hands: 'wide',
  },
  newDone: {
    board: '16',
    title: 'New event, after Done',
    what: 'The crop in the card with the same buttons; the form keeps what was typed',
    group: 'more',
    host: 'form',
    flow: withPending(flowOf(NO_COVER), 'wide', MOVED, ''),
    hands: 'tall',
  },
  unopened: {
    board: '17',
    title: 'The photo could not be opened',
    what: 'The line sits between the frame and the controls; the saved cover stays',
    group: 'fails',
    host: 'event',
    flow: picked(flowOf(CROP, { open: 1 }), 'wide'),
    hands: 'tall',
  },
  unopenedNone: {
    board: '18',
    title: 'Could not be opened, no photo yet',
    what: 'The line takes the sentence’s place; the default cover stays',
    group: 'fails',
    host: 'event',
    flow: picked(flowOf(NO_COVER, { open: 1 }), 'wide'),
    hands: 'wide',
  },
  unprepared: {
    board: '19',
    title: 'The editor, not prepared',
    what: 'The line under the bar, the framing kept; Done tries again',
    group: 'fails',
    host: 'event',
    flow: inEditor(flowOf(NO_COVER), 'wide', MOVED, { line: 'notPrepared' }),
    hands: 'wide',
  },
  unsent: {
    board: '20',
    title: 'The editor, not uploaded',
    what: 'The app’s line under the bar, the framing kept; Done sends it again',
    group: 'fails',
    host: 'event',
    flow: inEditor(flowOf(NO_COVER), 'wide', MOVED, { line: 'notUploaded' }),
    hands: 'wide',
  },
  notSaved: {
    board: '21',
    title: 'Cover photo, not saved',
    what: 'A replacement whose save failed: the crop stays and Save tries again with the same upload',
    group: 'fails',
    host: 'event',
    flow: withPending(flowOf(CROP), 'tall', FACES, '', { line: 'notSaved', saves: 1, noticed: 1 }),
    hands: 'wide',
  },
  card: {
    board: '22',
    title: 'A picture guests can open',
    what: 'A card saved whole with its switch; the website’s sentence under Change photo',
    group: 'card',
    host: 'event',
    flow: flowOf(CARD),
    hands: 'card',
  },
  stale: {
    board: '23',
    title: 'Its card may show old details',
    what: 'The notice with the website’s sentence; Replace hands over a photo, Stop showing it turns the switch off',
    group: 'card',
    host: 'event',
    flow: flowOf(STALE_CARD),
    hands: 'card',
  },
  replaced: {
    board: '24',
    title: 'Replaced in the app',
    what: 'Before Save: what guests lose, and where to keep the card whole',
    group: 'card',
    host: 'event',
    flow: withPending(flowOf(STALE_CARD), 'card', NEW_CARD, ''),
    hands: 'card',
  },
  firstNotSaved: {
    board: '25',
    title: 'Cover photo, a first cover not saved',
    what: 'The upload worked and the save did not; Use this photo tries again with the same upload',
    group: 'fails',
    host: 'event',
    flow: withPending(flowOf(NO_COVER), 'wide', MOVED, DESCRIBED, {
      line: 'notSavedFirst',
      saves: 1,
      noticed: 1,
    }),
    hands: 'tall',
  },
  cardNotSaved: {
    board: '26 and 27',
    title: 'A shared card, not saved',
    what: 'The app’s line, the consequence and the pending crop; with at=end, its end',
    group: 'card',
    host: 'event',
    flow: withPending(flowOf(STALE_CARD), 'card', NEW_CARD, CARD_DESCRIBED, {
      line: 'notSaved',
      saves: 1,
      noticed: 1,
    }),
    hands: 'card',
  },
  cardRemoved: {
    board: '14, a shared card',
    title: 'A card guests can open, removed',
    what: 'The default cover as a preview, and what guests lose once it is saved',
    group: 'card',
    host: 'event',
    flow: removed(flowOf(CARD)),
    hands: 'card',
  },
  cardRemovedNotSaved: {
    board: '14, a shared card not saved',
    title: 'A card guests can open, removed and not saved',
    what: 'The app’s line first; what guests lose stays under the preview',
    group: 'card',
    host: 'event',
    flow: { ...removed(flowOf(CARD)), line: 'notSaved', saves: 1, noticed: 1 },
    hands: 'card',
  },
  colourOpen: {
    board: 'CoverChoice, colourOpen',
    title: 'Colour, none chosen',
    what: 'Six named swatches, none selected; Save rests and the line says why',
    group: 'colour',
    host: 'event',
    flow: chose(flowOf(NO_COVER), 'colour'),
    hands: 'wide',
  },
  colourPicked: {
    board: 'CoverChoice, colourPicked',
    title: 'Colour, Forest chosen',
    what: 'The swatch in the cover’s frame, not saved yet; Save keeps it and the row reads Colour · Forest',
    group: 'colour',
    host: 'event',
    flow: coloured(flowOf(NO_COVER), 'forest'),
    hands: 'wide',
  },
  colourSaved: {
    board: 'CoverChoice, colourSaved',
    title: 'A saved colour, reopened',
    what: 'Berry is selected and Save rests until something changes; Default brings the event’s own cover back',
    group: 'colour',
    host: 'event',
    flow: flowOf(BERRY),
    hands: 'wide',
  },
  photoFromColour: {
    board: 'CoverChoice, photoFromColour',
    title: 'Photo, from a saved colour',
    what: 'Berry stays in the frame and Save rests until a photo is uploaded and cropped',
    group: 'colour',
    host: 'event',
    flow: chose(flowOf(BERRY), 'photo'),
    hands: 'wide',
  },
  colourLeaving: {
    board: 'CoverChoice, leave',
    title: 'Leaving with a colour not saved',
    what: 'Discard closes the edit and the photo stays; Keep editing goes back to Cobalt',
    group: 'colour',
    host: 'event',
    flow: coloured(flowOf(CROP), 'cobalt'),
    hands: 'tall',
    leaves: true,
  },
  colourNotSaved: {
    board: 'CoverChoice, refused',
    title: 'A colour whose save is refused once',
    what: 'Press Save: the line comes into sight, Terracotta stays chosen, and Save tries again',
    group: 'colour',
    host: 'event',
    flow: coloured(flowOf(CROP, { save: 1 }), 'terracotta'),
    hands: 'tall',
  },
  cardToColour: {
    board: 'CoverChoice, a shared card',
    title: 'A colour over a card guests can open',
    what: 'Before Save: the photo and its description go, and guests can’t open the picture any more',
    group: 'colour',
    host: 'event',
    flow: coloured(flowOf(CARD), 'violet'),
    hands: 'card',
  },
  viewOnly: {
    board: 'CoverChoice, viewOnly',
    title: 'Without events.manage',
    what: 'The Cover row reads Colour · Berry and opens nothing; no editing controls',
    group: 'colour',
    host: 'event',
    flow: flowOf(BERRY),
    hands: 'wide',
    closed: true,
    reads: true,
  },
};

export const STATE_ORDER = Object.keys(STATES) as CoverState[];

export function coverStateOf(name: string | undefined): CoverState {
  return STATE_ORDER.find((state) => state === name) ?? 'default';
}

export function opensAtEnd(at: string | undefined): boolean {
  return at === 'end';
}

const HANDS: readonly PhotoKey[] = ['wide', 'tall', 'square', 'tiny', 'card'];

export function handsOf(name: string | undefined, state: CoverState): PhotoKey {
  return HANDS.find((photo) => photo === name) ?? STATES[state].hands;
}

const STEPS: readonly Step[] = ['open', 'prepare', 'upload', 'save'];

/** `fails=upload` makes that step fail once from this state; several are joined with a comma. */
export function failsOf(names: string | undefined): Partial<Record<Step, number>> {
  const asked = (names ?? '').split(',');
  const fails: Partial<Record<Step, number>> = {};
  for (const step of STEPS) if (asked.includes(step)) fails[step] = 1;

  return fails;
}

export function startOf(state: CoverState, fails: Partial<Record<Step, number>>): Flow {
  const { flow } = STATES[state];

  return {
    ...flow,
    fails: {
      open: flow.fails.open + (fails.open ?? 0),
      prepare: flow.fails.prepare + (fails.prepare ?? 0),
      upload: flow.fails.upload + (fails.upload ?? 0),
      save: flow.fails.save + (fails.save ?? 0),
    },
  };
}

export function coverHref(
  state: CoverState,
  more: { atEnd?: boolean; hands?: PhotoKey; fails?: readonly Step[] } = {},
): string {
  const end = more.atEnd === true ? '&at=end' : '';
  const hands = more.hands == null ? '' : `&photo=${more.hands}`;
  const fails = more.fails == null || more.fails.length === 0 ? '' : `&fails=${more.fails.join()}`;

  return `/demo/cover-editor?state=${state}${end}${hands}${fails}`;
}

export const UPLOAD_MS = 3000;
export const SLOW_UPLOAD_MS = 20000;
export const SAVE_MS = 900;
export const OPENS_MS = 350;
export const SLOW_OPENS_MS = 6000;
export const OPENING_SAID_MS = 1000;
