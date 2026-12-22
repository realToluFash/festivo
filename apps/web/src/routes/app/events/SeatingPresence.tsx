import { type Colleague, type ColleagueRing } from '@soirely/api-client';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Glyph } from '../../../components/Glyph.tsx';
import { f } from './seatingDraw.ts';
import {
  type Anchor,
  PILL_STEP,
  roundPlaces,
  roundRingRadius,
  squarePlaces,
  squareRingHalves,
} from './seatingPills.ts';
import { useRings } from './seatingRings.ts';

/** Who else is on the plan, by the page title, and the one read-out of their comings and goings, which stays in place whatever is shown so it is never announced again on arriving (sc-164116). */
export function Presence({
  people,
  lost,
  spoken,
}: {
  people: Colleague[];
  lost: boolean;
  spoken: string;
}) {
  return (
    <>
      <Shown people={people} lost={lost} />
      <p className="desk-unseen" role="status" aria-live="polite">
        {spoken}
      </p>
    </>
  );
}

/** Their chips and a line saying so, or that we cannot tell. */
function Shown({ people, lost }: { people: Colleague[]; lost: boolean }) {
  const { t } = useTranslation();
  const [listOpen, setListOpen] = useState(false);

  if (lost)
    return (
      <div className="st-presence">
        <p className="st-presence-line" role="status">
          <Glyph name="refresh" size={15} weight={2.2} />
          {t('seating.reconnecting')}
        </p>
      </div>
    );
  if (people.length === 0) return null;

  const first = people[0]!;
  const words =
    people.length === 1
      ? t('seating.onPlan', { name: first.name })
      : t('seating.andOthers', { name: first.name, count: people.length - 1 });
  const shown = people.length >= 6 ? people.slice(0, 4) : people;
  const toggle = () => setListOpen((was) => !was);

  return (
    <div className="st-presence">
      <ul className="st-faces" aria-label={words}>
        {shown.map((person) => (
          <li key={person.userId}>
            <button
              type="button"
              className="st-face-button"
              title={person.name}
              aria-label={
                person.editor ? person.name : t('seating.personCanView', { name: person.name })
              }
              onClick={toggle}
            >
              <Face person={person} />
            </button>
          </li>
        ))}
        {shown.length < people.length && (
          <li>
            <button
              type="button"
              className="st-more"
              aria-haspopup="dialog"
              aria-expanded={listOpen}
              aria-label={t('seating.moreOnPlan', { count: people.length - 4 })}
              onClick={toggle}
            >
              +{people.length - 4}
            </button>
          </li>
        )}
      </ul>
      <span className="st-presence-line" aria-hidden="true">
        {words}
      </span>
      {listOpen && (
        <div className="st-on-plan" role="dialog" aria-labelledby="st-on-plan">
          <h2 id="st-on-plan">{t('seating.onThisPlan')}</h2>
          <ul>
            {people.map((person) => (
              <li key={person.userId}>
                <Face person={person} size={28} />
                <span className="st-row-name">{person.name}</span>
                {!person.editor && <span className="st-row-line">{t('seating.canView')}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function Face({ person, size = 32 }: { person: Colleague; size?: 24 | 28 | 32 }) {
  return (
    <span className={`st-face p${person.tone} is-${size}`} aria-hidden="true">
      {person.initials}
    </span>
  );
}

/** A colleague's ring outside a white gap, fixed screen px at every zoom, with their initials at its top left unless `pill` is false, when the Floor plan places them with the rest of the stack (sc-146691). The `step`th colleague on an item rings outside the ones before. */
export function ColleagueOutline({
  ring,
  step,
  round,
  cx,
  cy,
  ex,
  ey,
  rotation,
  pad: inner,
  pill = true,
}: {
  ring: ColleagueRing;
  step: number;
  round: boolean;
  cx: number;
  cy: number;
  ex: number;
  ey: number;
  rotation: number;
  pad: number;
  pill?: boolean;
}) {
  if (round) {
    const { rr, x, y } = roundPillAt({ cx, cy, r: ex, pad: inner, step });

    return (
      <g className={`st-ring p${ring.tone}`} aria-hidden="true">
        <circle className="st-ring-gap" cx={f(cx)} cy={f(cy)} r={f(rr)} />
        <circle className="st-ring-line" cx={f(cx)} cy={f(cy)} r={f(rr + 1.5)} />
        {pill && <InitialsPill x={x} y={y} words={ring.initials} />}
      </g>
    );
  }

  const [gw, gh] = squareRingHalves(ex, ey, inner, step);
  const corner = squarePlaces(cx, cy, gw, gh, rotation)[0]!;

  return (
    <g className={`st-ring p${ring.tone}`} aria-hidden="true">
      <g transform={`translate(${f(cx)} ${f(cy)}) rotate(${rotation})`}>
        <rect
          className="st-ring-gap"
          x={f(-gw)}
          y={f(-gh)}
          width={f(2 * gw)}
          height={f(2 * gh)}
          rx="9"
        />
        <rect
          className="st-ring-line"
          x={f(-gw - 1.5)}
          y={f(-gh - 1.5)}
          width={f(2 * gw + 3)}
          height={f(2 * gh + 3)}
          rx="10"
        />
      </g>
      {pill && <InitialsPill x={corner.x} y={corner.y - PILL_STEP * step} words={ring.initials} />}
    </g>
  );
}

/** One stack's pills where the Floor plan placed them, drawn after every ring on the item so no ring further out crosses a pill (sc-146691). */
export function StackPills({
  rings,
  at,
}: {
  rings: readonly ColleagueRing[];
  at: readonly Anchor[] | undefined;
}) {
  return rings.map((ring, step) => {
    const place = at?.[step];

    return place == null ? null : (
      <g key={ring.userId} className={`st-pill p${ring.tone}`} aria-hidden="true">
        <InitialsPill x={place.x} y={place.y} words={ring.initials} />
      </g>
    );
  });
}

/** The `step`th colleague's ring about a round chair, and where its pill sits at the ring's top left, each later pill a step higher. */
function roundPillAt({
  cx,
  cy,
  r,
  pad,
  step,
}: {
  cx: number;
  cy: number;
  r: number;
  pad: number;
  step: number;
}): { rr: number; x: number; y: number } {
  const rr = roundRingRadius(r, pad, step);
  const [corner] = roundPlaces(cx, cy, rr);

  return { rr, x: corner!.x, y: corner!.y - PILL_STEP * step };
}

/** How many more colleagues chose a chair than it rings, in the pill the next of them would have had, with no ring of its own (sc-139836). */
export function ChairMore({
  more,
  step,
  cx,
  cy,
  r,
  pad,
}: {
  more: number;
  step: number;
  cx: number;
  cy: number;
  r: number;
  pad: number;
}) {
  const { x, y } = roundPillAt({ cx, cy, r, pad, step });

  return (
    <g aria-hidden="true">
      <InitialsPill x={x} y={y} words={`+${more}`} more />
    </g>
  );
}

function InitialsPill({
  x,
  y,
  words,
  more = false,
}: {
  x: number;
  y: number;
  words: string;
  more?: boolean;
}) {
  return (
    <g className={more ? 'st-initials is-more' : 'st-initials'}>
      <rect x={f(x - 4)} y={f(y - 11)} width="30" height="22" rx="11" />
      <text x={f(x + 11)} y={f(y)} textAnchor="middle" dominantBaseline="central">
        {words}
      </text>
    </g>
  );
}

/** In the side panel, when you have chosen what colleagues have: never a lock, only a warning, one for each of them. */
export function ColleagueNote({ id }: { id: string }) {
  const { t } = useTranslation();
  const whole = useRings(id).filter((ring) => ring.chair == null);

  return whole.map((ring) => (
    <div key={ring.userId} className="st-colleague">
      <Face person={ring} size={24} />
      <p>{t('seating.choseToo', { name: ring.name })}</p>
    </div>
  ));
}
