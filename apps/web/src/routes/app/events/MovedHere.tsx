import { createContext, type ReactNode, use } from 'react';

/** Now working in ‹name›. when a link from another organisation moved the account into this event's area (sc-133431). */
export const MovedNotice = createContext<ReactNode>(null);

/** Under an area's crumb, as Overview has it. */
export function MovedHere() {
  const moved = use(MovedNotice);

  return moved == null ? null : <div className="ev-moved">{moved}</div>;
}
