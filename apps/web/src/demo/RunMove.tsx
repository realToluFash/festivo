import { type ReactNode, useEffect, useRef } from 'react';

import { Glyph } from '../components/Glyph.tsx';
import { useDialogKeys } from '../dialogFocus.ts';
import { type MoveStep, type Place, MW, placeWords } from './runMove.ts';
import '../routes/app/events/runMove.css';

/** sc-3894's Move, one step at a time: the places, then the changed times with Move and Cancel · Esc, or the refusal with Cancel · Esc only. The Schedule holds it in a dialog, the night in its panel. */
export function MoveSteps({
  title,
  lead,
  places,
  step,
  time,
  window,
  leave,
  onPlace,
  onMove,
  onCancel,
}: {
  title: string;
  /** The night's line above the places (sc-3894's AC). */
  lead: boolean;
  places: readonly Place[];
  step: MoveStep;
  time: (minutes: number) => string;
  /** "{earliest} and {end}", where the event's times are known. */
  window: string | null;
  /** The places step's way out: Leave it on the night, Cancel · Esc on the Schedule. */
  leave: string;
  onPlace: (place: Place) => void;
  onMove: () => void;
  onCancel: () => void;
}) {
  const top = useRef<HTMLElement>(null);

  useEffect(() => {
    top.current?.focus();
  }, [step]);

  if (step.kind === 'places')
    return (
      <div className="mv">
        {step.changed === true && (
          <p
            className="mv-stale"
            role="alert"
            tabIndex={-1}
            ref={places.length === 0 ? (node) => void (top.current = node) : undefined}
          >
            <Glyph name="refresh" size={17} weight={2.4} />
            {MW.placesChanged}
          </p>
        )}
        {lead && <p className="mv-lead">{MW.lead(title)}</p>}
        <h3 className="mv-label" id="mv-places">
          {MW.places}
        </h3>
        {places.length === 0 && <p className="mv-none">{MW.noPlaceLeft}</p>}
        <ul className="mv-places" aria-labelledby="mv-places">
          {places.map((place, at) => (
            <li key={place.kind === 'after' ? place.id : place.kind}>
              <button
                ref={at === 0 ? (node) => void (top.current = node) : undefined}
                type="button"
                className="mv-place"
                onClick={() => onPlace(place)}
              >
                <Glyph
                  name={
                    place.kind === 'start'
                      ? 'arrowUp'
                      : place.kind === 'end'
                        ? 'arrowDown'
                        : 'arrow'
                  }
                  size={16}
                  weight={2.4}
                />
                <span>{placeWords(place)}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="mv-actions">
          <button type="button" className="mv-quiet" onClick={onCancel}>
            {leave}
          </button>
        </div>
      </div>
    );

  if (step.kind === 'deleted')
    return (
      <div className="mv">
        <p
          className="mv-stale"
          role="alert"
          tabIndex={-1}
          ref={(node) => void (top.current = node)}
        >
          <Glyph name="refresh" size={17} weight={2.4} />
          {MW.deleted(step.title)}
        </p>
        <div className="mv-actions">
          <button type="button" className="mv-quiet" onClick={onCancel}>
            {leave}
          </button>
        </div>
      </div>
    );

  if (step.kind === 'outside')
    return (
      <div className="mv">
        <p className="mv-place-chosen">{placeWords(step.place)}</p>
        <div
          className="mv-refused"
          role="alert"
          tabIndex={-1}
          ref={(node) => void (top.current = node)}
        >
          <p className="mv-refused-head">
            <Glyph name="alert" size={17} weight={2.4} />
            {MW.outside(step.outside.length)}
          </p>
          <ChangeList changes={step.outside} time={time} />
          <p className="mv-why">{MW.outsideWhy(window)}</p>
        </div>
        <div className="mv-actions">
          <button type="button" className="mv-quiet" onClick={onCancel}>
            {MW.cancel}
          </button>
        </div>
      </div>
    );

  return (
    <div className="mv">
      <p className="mv-place-chosen">{placeWords(step.place)}</p>
      {step.stale && (
        <p className="mv-stale" role="alert">
          <Glyph name="refresh" size={17} weight={2.4} />
          {MW.stale}
        </p>
      )}
      {step.offline === true && (
        <p className="mv-failed" role="alert">
          <Glyph name="alert" size={17} weight={2.4} />
          {MW.offline}
        </p>
      )}
      <p className="mv-count" tabIndex={-1} ref={(node) => void (top.current = node)}>
        {step.changes.length === 0 ? MW.noTimes : MW.moves(step.changes.length)}
      </p>
      {step.changes.length > 0 && <ChangeList changes={step.changes} time={time} />}
      {step.collisions.map((one) => (
        <p key={`${one.before}-${one.fixed}`} className="mv-collision">
          <Glyph name="lock" size={15} weight={2.4} />
          {MW.collision(one.before, one.fixed, time(one.at))}
        </p>
      ))}
      <div className="mv-actions">
        <button type="button" className="mv-quiet" onClick={onCancel}>
          {MW.cancel}
        </button>
        <button type="button" className="gs-pill is-primary" onClick={onMove}>
          {MW.confirm}
        </button>
      </div>
    </div>
  );
}

function ChangeList({
  changes,
  time,
}: {
  changes: readonly { id: string; title: string; from: number; to: number }[];
  time: (minutes: number) => string;
}) {
  return (
    <ul className="mv-changes">
      {changes.map((change) => (
        <li key={change.id} className="mv-change">
          <span className="mv-change-title" aria-hidden="true">
            {change.title}
          </span>
          <span className="mv-change-times num" aria-hidden="true">
            <span className="mv-from">{time(change.from)}</span>
            <Glyph name="arrow" size={14} weight={2.4} />
            <span className="mv-to">{time(change.to)}</span>
          </span>
          <span className="visually-hidden">
            {MW.changeSaid(change.title, time(change.from), time(change.to))}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The Schedule's Move as a dialog, Esc closing it as Cancel does. */
export function MoveDialog({
  title,
  children,
  onCancel,
}: {
  title: string;
  children: ReactNode;
  onCancel: () => void;
}) {
  const dialog = useRef<HTMLDivElement>(null);
  useDialogKeys(dialog, onCancel, false);

  return (
    <>
      <div className="dialog-scrim" aria-hidden="true" onClick={onCancel} />
      <div
        ref={dialog}
        className="dialog mv-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mv-title"
      >
        <div className="dialog-heading">
          <h2 id="mv-title">{MW.head(title)}</h2>
        </div>
        {children}
      </div>
    </>
  );
}
