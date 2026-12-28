import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Glyph } from '../../../components/Glyph.tsx';
import { useHandOver } from '../../../layers.ts';
import { PanelTop } from './StaffPanelTop.tsx';

export const SAVE_REFUSED = 'save-refused';

/** A save from a page left open across the staffing erasure (sc-210538). It takes the place of the form's fields, so no name or pay stays in it; Hours worked keeps its fields and says so in its own words. */
export function SaveRefused({
  words,
  takesFocus = true,
}: {
  words?: string;
  takesFocus?: boolean;
}) {
  const { t } = useTranslation();
  const line = useRef<HTMLParagraphElement>(null);
  const [focused, setFocused] = useState(false);
  const handOver = useHandOver();
  useLayoutEffect(() => {
    if (takesFocus) handOver(() => line.current, { committed: true });
  }, [handOver, takesFocus]);

  // A screen reader reads an alert that takes focus for the focus and again for the live region; without the role, Orca reads only the first line of a wrapped notice (sc-216905).
  return (
    <p
      ref={line}
      id={SAVE_REFUSED}
      className="mn-failed"
      role="alert"
      aria-live={focused ? 'off' : undefined}
      tabIndex={-1}
      onFocus={() => setFocused(true)}
    >
      <Glyph name="alert" size={17} weight={2.2} />
      {words ?? t('staffErased.notSaved')}
    </p>
  );
}

export function RefusedPanel({
  title,
  className = '',
  takesFocus = true,
  onClose,
}: {
  title: string;
  className?: string;
  /** False when the page that draws it hands the focus over itself. */
  takesFocus?: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();

  return (
    <aside className={`mn-panel ${className}`.trim()} aria-labelledby="sn-panel-title">
      <PanelTop title={title} onClose={onClose} />
      <div className="mn-panel-body">
        <SaveRefused takesFocus={takesFocus} />
      </div>
      <div className="mn-panel-foot">
        <div className="mn-panel-acts">
          <button type="button" className="gs-pill is-primary" onClick={onClose}>
            {t('jobs.close')}
          </button>
        </div>
      </div>
    </aside>
  );
}
