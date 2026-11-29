import { tokens } from '../theme/tokens.ts';

/** The tablet toolbar's one row: the month group, a spacer that grows, then Month / Agenda and Show, with the row's gap either side of the spacer. */
export const TOOLBAR_BESIDE = tokens.spaceMd * 2;

/** Widths measured on the tablet toolbar; zero until measured. The month group is the heading with its stepper, the view group Month / Agenda with Show. */
export interface CalendarToolbar {
  room: number;
  month: number;
  view: number;
}

/** Month / Agenda and Show take the row under the month wherever the month group, its heading whole on one line, and the view group cannot share the row; nothing is cut to make room (sc-108434). */
export function toolbarWraps({ room, month, view }: CalendarToolbar): boolean {
  if (room <= 0 || month <= 0 || view <= 0) return false;

  return month + TOOLBAR_BESIDE + view > room;
}
