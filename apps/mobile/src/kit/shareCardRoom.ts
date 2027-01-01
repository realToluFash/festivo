import { tokens } from '../theme/tokens.ts';

/** Whether the unconfirmed card's title keeps one line beside its two actions, Check status at the width it holds in both states. Null until every width is measured (sc-213753). */
export function unsureBeside({
  room,
  title,
  act,
  check,
}: {
  /** The card's width inside its padding and edge. */
  room: number;
  title: number;
  act: number;
  check: number;
}): boolean | null {
  if (room === 0 || title === 0 || act === 0 || check === 0) return null;

  return Math.ceil(title) + 1 + tokens.spaceLg + act + tokens.spaceSm + check <= room;
}
