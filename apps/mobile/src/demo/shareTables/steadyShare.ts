import { tokens } from '../../theme/tokens.ts';

/** Each part of the unconfirmed card on one line, undefined until measured. */
export interface ShareWidths {
  title: number | undefined;
  check: number | undefined;
  checking: number | undefined;
  act: number | undefined;
}

/** Check status takes the wider of its two labels, never more than the row. */
export function checkWidth({ check, checking }: ShareWidths, room: number): number | null {
  if (check == null || checking == null) return null;
  const width = Math.ceil(Math.max(check, checking));

  return room > 0 ? Math.min(width, room) : width;
}

/** The two actions sit beside the words only where the title keeps to one line there (sc-213753). */
export function unsureBeside(widths: ShareWidths, room: number): boolean {
  const { title, check, checking, act } = widths;
  if (title == null || check == null || checking == null || act == null) return false;
  const actions = Math.ceil(Math.max(check, checking)) + tokens.spaceSm + Math.ceil(act);

  return Math.ceil(title) + tokens.spaceLg + actions <= room;
}
