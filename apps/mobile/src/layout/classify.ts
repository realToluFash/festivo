import { classifyLayout, type LayoutKind, type WindowSize } from '@soirely/domain';

import { SIDEBAR_WIDTH, sideListWidth } from './textSize.ts';

export {
  classifyLayout,
  type LayoutKind,
  SIDE_MIN_WIDTH,
  TABLET_MIN_DIMENSION,
  UPRIGHT_MIN_WIDTH,
  type WindowSize,
} from '@soirely/domain';

export function isTablet(kind: LayoutKind): boolean {
  return kind !== 'phone';
}

/** Only on its side does a tablet keep the Settings list beside the open section; upright, as on a phone, the list is its own screen (epic 22091, Decided 30 Oct). */
export function settingsListBeside(kind: LayoutKind): boolean {
  return kind === 'tabletLandscape';
}

/** The room a page keeps beside its list: about what the phone frame gives one. */
export const PAGE_BESIDE_MIN_WIDTH = 360;

export const SETTINGS_LIST_WIDTH = 360;

export interface ScreenWindow extends WindowSize {
  fontScale: number;
}

/** What sits beside a section on a tablet, after the sidebar. */
export type SectionBeside = 'nothing' | 'settingsList';

export function sectionWidth(window: ScreenWindow, beside: SectionBeside): number {
  const kind = classifyLayout(window);
  const content = window.width - (kind === 'tabletLandscape' ? SIDEBAR_WIDTH : 0);
  const columns =
    beside === 'settingsList' && settingsListBeside(kind)
      ? sideListWidth(SETTINGS_LIST_WIDTH, content, window.fontScale)
      : 0;

  return content - columns;
}

export interface ListBeside {
  margins: number;
  list: number;
  between: number;
}

export function listFitsBeside(section: number, { margins, list, between }: ListBeside): boolean {
  return section - margins - list - between >= PAGE_BESIDE_MIN_WIDTH;
}

function fitsBeside(window: ScreenWindow, beside: SectionBeside, list: ListBeside): boolean {
  const content = window.width - SIDEBAR_WIDTH;

  return listFitsBeside(sectionWidth(window, beside), {
    ...list,
    list: sideListWidth(list.list, content, window.fontScale),
  });
}

/** On its side, a section's own list takes the Settings list's column wherever its page keeps its room beside it, as Members' demo draws it (sc-39471), rather than a third column. */
export function settingsListGivesWay(
  window: ScreenWindow,
  beside: SectionBeside,
  list: ListBeside,
): boolean {
  return (
    beside === 'settingsList' &&
    classifyLayout(window) === 'tabletLandscape' &&
    fitsBeside(window, 'nothing', list)
  );
}

/** On its side, a list sits beside its page only where the page keeps its room; elsewhere, one at a time. */
export function listAndPageKind(
  window: ScreenWindow,
  beside: SectionBeside,
  list: ListBeside,
): LayoutKind {
  const kind = classifyLayout(window);
  if (kind !== 'tabletLandscape') return kind;

  return fitsBeside(window, beside, list) || settingsListGivesWay(window, beside, list)
    ? 'tabletLandscape'
    : 'tabletPortrait';
}
