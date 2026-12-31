import { createContext, useContext } from 'react';
import { Link } from 'react-router';

import './seePicks.css';

import type { Lang } from './menuLibrary.ts';
import type { EvCourse } from './menuCourses.ts';
import { type Close, PCW, lineClose } from './picksClose.ts';
import {
  type PicksStateName,
  type PicksWorld,
  SW,
  header,
  menuFigures,
  needsHost,
  numberIn,
  picksAt,
  whoHasnt,
} from './seePicks.ts';

/** sc-3909 on the event's Menu: the picks on each dish row and variant inset, See picks on each course, and the summary beside the menu, all from See picks' figures. */
const Picked = createContext<PicksWorld | null>(null);

export const MenuPicksProvider = Picked.Provider;

/** The See picks sample the Menu's links open. */
const PickedFrom = createContext<PicksStateName>('picks');

export const MenuPicksFrom = PickedFrom.Provider;

function useFigure(id: string): { count: number; share: number } | null {
  const world = useContext(Picked);
  if (world == null) return null;

  return menuFigures(world).get(id) ?? { count: 0, share: 0 };
}

export function useHasPicks(): boolean {
  return useContext(Picked) != null;
}

export function DishPicks({ id }: { id: string }) {
  const figure = useFigure(id);
  if (figure == null) return null;

  return (
    <p className="pk-row-picks">
      {SW.menuPicks(figure.count, numberIn(figure.count), numberIn(figure.share))}
    </p>
  );
}

/** A variant's picks from See picks' figures, or null off the picks states, where sc-3903's sample count stands. */
export function useVariantPicks(id: string): { count: string; share: string } | null {
  const figure = useFigure(id);

  return figure == null
    ? null
    : { count: numberIn(figure.count), share: `${numberIn(figure.share)}%` };
}

export function SeePicksLink({ course }: { course: EvCourse }) {
  const from = useContext(PickedFrom);
  if (!useHasPicks() || course.dishes.length === 0) return null;

  return (
    <Link
      className="gs-pill is-secondary pk-see"
      to={`${picksAt(from)}#pk-${course.id}`}
      aria-label={`${SW.title} · ${course.name}`}
    >
      {SW.title}
    </Link>
  );
}

/** sc-216604: on an open course guests choose, beside See picks: the same words and list as a closed course's, for whoever can see the picks. */
export function WhoHasntLink({ course, close }: { course: EvCourse; close: Close | null }) {
  const from = useContext(PickedFrom);
  if (!useHasPicks() || close == null || close.closed) return null;

  return (
    <Link
      className="gs-pill is-secondary pk-see"
      to={picksAt(from, course.id)}
      aria-label={PCW.whoHasntAria(course.name)}
    >
      {PCW.whoHasnt}
    </Link>
  );
}

/** `closes` are the Menu header's, so the card and the header show one close. */
export function PicksSummary({ closes, lang }: { closes: readonly Close[]; lang: Lang }) {
  const world = useContext(Picked);
  const from = useContext(PickedFrom);
  if (world == null) return null;
  const line = lineClose(closes, lang);
  const all = header(world);
  const host = needsHost(world).length;
  const waiting = whoHasnt(world).reduce((sum, one) => sum + one.people.length, 0);

  return (
    <aside className="desk-card pk-summary" aria-labelledby="pk-summary-title">
      <h2 id="pk-summary-title" className="pk-card-title">
        {SW.summaryTitle}
      </h2>
      <p className="pk-header">
        {SW.header(numberIn(all.answered), numberIn(all.room), numberIn(all.percent))}
      </p>
      <ul className="pk-lines">
        <li>{`${SW.needsHost} · ${numberIn(host)}`}</li>
        <li>{`${SW.whoHasnt} · ${numberIn(waiting)}`}</li>
      </ul>
      {line != null && <p className="mn-quiet">{line}</p>}
      <Link className="gs-pill is-primary pk-go" to={picksAt(from)}>
        {SW.title}
      </Link>
    </aside>
  );
}
