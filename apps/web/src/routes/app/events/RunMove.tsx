import {
  type MoveChange,
  type MovePlace,
  type MoveStep,
  collisionWords,
  formatWallClock,
} from '@soirely/domain';
import { type ReactNode, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { ActionPair } from '../../../components/ActionPair.tsx';
import { Glyph } from '../../../components/Glyph.tsx';
import { useDialogKeys } from '../../../dialogFocus.ts';
import { dateLocale } from '../../../i18n/index.ts';
import { said } from './runArea.ts';
import { placeWords } from './runMove.ts';
import './runMove.css';

const NEXT_MORNING = '2000-01-01T05:00';

/** The places, then the changed times with Move and Cancel · Esc, or the refusal with Cancel · Esc only: the Schedule holds it in a dialog, the night in its panel. */
export function MoveSteps({
  title,
  lead,
  step,
  busy,
  times,
  leave,
  onPlace,
  onMove,
  onCancel,
}: {
  title: string;
  lead: boolean;
  step: MoveStep;
  busy: boolean;
  /** The event's times, where the refusal names them; the night names only 05:00. */
  times: { earliest: string; end: string } | null;
  leave: string;
  onPlace: (place: MovePlace) => void;
  onMove: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const time = (wall: string) => formatWallClock(wall, locale);
  const top = useRef<HTMLElement | null>(null);
  const shown =
    step.kind === 'changes'
      ? `${step.kind}${String(step.stale)}${String(step.offline)}`
      : step.kind === 'places'
        ? `${step.kind}${String(step.changed)}`
        : step.kind;

  useEffect(() => {
    top.current?.focus();
  }, [shown]);

  const cancel = (
    <button type="button" className="mv-quiet" onClick={onCancel}>
      {t('runMove.cancel')}
    </button>
  );

  if (step.kind === 'places')
    return (
      <div className="mv">
        {step.changed && (
          <p
            className="mv-stale"
            role="alert"
            tabIndex={-1}
            ref={step.places.length === 0 ? (node) => void (top.current = node) : undefined}
          >
            <Glyph name="refresh" size={17} weight={2.4} />
            {t('runMove.placesChanged')}
          </p>
        )}
        {lead && <p className="mv-lead">{t('runMove.lead', { title })}</p>}
        <h3 className="mv-label" id="mv-places">
          {t('runMove.places')}
        </h3>
        {step.places.length === 0 && <p className="mv-none">{t('runMove.noPlaceLeft')}</p>}
        <ul className="mv-places" aria-labelledby="mv-places">
          {step.places.map((place, at) => (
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
                <span>{placeWords(t, place)}</span>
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
          {t('runMove.deleted', { title: step.title })}
        </p>
        <div className="mv-actions">
          <button type="button" className="mv-quiet" onClick={onCancel}>
            {leave}
          </button>
        </div>
      </div>
    );

  if (step.kind === 'outside') {
    const limit = time(NEXT_MORNING);

    return (
      <div className="mv">
        <p className="mv-place-chosen">{placeWords(t, step.place)}</p>
        <div
          className="mv-refused"
          role="alert"
          tabIndex={-1}
          ref={(node) => void (top.current = node)}
        >
          <p className="mv-refused-head">
            <Glyph name="alert" size={17} weight={2.4} />
            {t('runMove.outside', { count: step.outside.length })}
          </p>
          <ChangeList changes={step.outside} time={time} />
          <p className="mv-why">
            {times == null
              ? t('runMove.outsideNight', { time: limit })
              : t('runMove.outsideWhy', { ...times, time: limit })}
          </p>
        </div>
        <div className="mv-actions">{cancel}</div>
      </div>
    );
  }

  return (
    <div className="mv">
      <p className="mv-place-chosen">{placeWords(t, step.place)}</p>
      {step.stale && (
        <p className="mv-stale" role="alert">
          <Glyph name="refresh" size={17} weight={2.4} />
          {t('runMove.stale')}
        </p>
      )}
      {step.offline && (
        <p className="mv-failed" role="alert">
          <Glyph name="alert" size={17} weight={2.4} />
          {t('runMove.notMovedOffline')}
        </p>
      )}
      <p className="mv-count" tabIndex={-1} ref={(node) => void (top.current = node)}>
        {step.changes.length === 0
          ? t('runMove.noTimes')
          : t('runMove.moves', { count: step.changes.length })}
      </p>
      {step.changes.length > 0 && <ChangeList changes={step.changes} time={time} />}
      {step.collisions.map(({ before, fixed }) => (
        <p key={`${before.id}|${fixed.id}`} className="mv-collision">
          <Glyph name="lock" size={15} weight={2.4} />
          {said(t, collisionWords(before, fixed, locale))}
        </p>
      ))}
      <ActionPair
        className="mv-actions"
        stacks={false}
        dismiss={cancel}
        confirm={
          <button
            type="button"
            className="gs-pill is-primary"
            aria-disabled={busy || undefined}
            onClick={onMove}
          >
            {t('runMove.confirm')}
          </button>
        }
      />
    </div>
  );
}

function ChangeList({
  changes,
  time,
}: {
  changes: readonly MoveChange[];
  time: (wall: string) => string;
}) {
  const { t } = useTranslation();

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
            {t('runMove.changeSaid', {
              title: change.title,
              from: time(change.from),
              to: time(change.to),
            })}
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
  const { t } = useTranslation();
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
          <h2 id="mv-title">{t('runMove.moveOf', { title })}</h2>
        </div>
        {children}
      </div>
    </>
  );
}
