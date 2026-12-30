import { type LayoutKind, type WindowSize, classifyLayout } from '../../layout/classify.ts';

import type { View as RoomView } from './ServiceRoomModel.ts';

export type Block =
  | 'header'
  | 'strip'
  | 'line'
  | 'views'
  | 'course'
  | 'sections'
  | 'kitchen'
  | 'alerts'
  | 'earlier'
  | 'plan'
  | 'noPlan'
  | 'list';

/** The views Service offers: How it's going is service.manage's alone (sc-4026's AC). */
export function viewsFor(manage: boolean): readonly RoomView[] {
  return manage ? ['going', 'plan', 'list'] : ['plan', 'list'];
}

/** The view kept once service.manage is gone: off How it's going, onto Plan, or List with no floor plan. */
export function viewWithout(view: RoomView, hasPlan: boolean): RoomView {
  if (view !== 'going') return view;
  return hasPlan ? 'plan' : 'list';
}

export interface FireParts {
  label: string;
  buttons: boolean;
  offline: boolean;
}

/** The service line under the title once started: everyone reading Service gets it, Fire and Next course and the offline line are service.manage's; the course is lowercased in the button, as the product's word() does. */
export function fireParts(course: string, manage: boolean, online: boolean): FireParts {
  return { label: `Fire ${course.toLowerCase()}`, buttons: manage, offline: manage && !online };
}

export const GOING_ORDER = ['course', 'sections', 'kitchen', 'alerts', 'earlier'] as const;

export interface RoomShape {
  line: boolean;
  started: boolean;
  hasPlan: boolean;
  manage: boolean;
  open: boolean;
}

/** Service in one column, top to bottom, as a phone and a tablet upright show it (sc-114849). */
export function uprightOrder(view: RoomView, room: RoomShape): readonly Block[] {
  const top: Block[] = ['header', 'strip', ...(room.line ? (['line'] as const) : []), 'views'];
  if (view === 'going') return room.started ? [...top, ...GOING_ORDER] : top;

  const middle: Block = view === 'list' ? 'list' : room.hasPlan ? 'plan' : 'noPlan';
  return [...top, 'sections', middle, ...(room.manage ? (['alerts'] as const) : [])];
}

/** The phone's Service as main has it: the strip in the header, the line under the views, Alerts hidden while the sheet is open. */
export function phoneOrder(view: RoomView, room: RoomShape): readonly Block[] {
  if (view === 'going') return ['header', 'views', 'course'];
  const middle: Block = view === 'list' ? 'list' : room.hasPlan ? 'plan' : 'noPlan';
  return [
    'header',
    'views',
    ...(room.line ? (['line'] as const) : []),
    'sections',
    middle,
    ...(room.manage && !room.open ? (['alerts'] as const) : []),
  ];
}

export function columnOrder(kind: LayoutKind, view: RoomView, room: RoomShape): readonly Block[] {
  return kind === 'tabletPortrait' ? uprightOrder(view, room) : phoneOrder(view, room);
}

export type PanelPlace = 'bottomSheet' | 'card' | 'docked';

/** Where a table's panel opens: the app's Sheet as a bottom sheet or a centred card, or docked at the right on its side. */
export function panelPlace(kind: LayoutKind): PanelPlace {
  if (kind === 'tabletLandscape') return 'docked';
  return kind === 'tabletPortrait' ? 'card' : 'bottomSheet';
}

/** A refused request's line shows in the open card too, under its head in the part that stays put; the copy under the header then stays quiet, so it is said once. */
export function lineInCard(place: PanelPlace, open: boolean): boolean {
  return place === 'card' && open;
}

/** The views as pressed buttons and the section cards two to a row: a tablet upright only. */
export function uprightOf(size: WindowSize): boolean {
  return classifyLayout(size) === 'tabletPortrait';
}

export interface ViewsA11y {
  row: 'tablist' | undefined;
  role: 'tab' | 'togglebutton';
  state: { selected: boolean } | { checked: boolean };
}

/** Main's tab row on the phone and on its side; pressed buttons on a tablet upright only. */
export function viewsA11y(upright: boolean, on: boolean): ViewsA11y {
  return upright
    ? { row: undefined, role: 'togglebutton', state: { checked: on } }
    : { row: 'tablist', role: 'tab', state: { selected: on } };
}
