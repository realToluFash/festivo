import { useLayoutEffect, useRef, useState } from 'react';

import { Glyph } from '../components/Glyph.tsx';
import { useHandOver } from '../layers.ts';
import { Pill } from './GuestsParts.tsx';
import { JW } from './shifts.ts';
import { PanelTop } from './Stations.tsx';
import { STAFF_ERASED } from './staffingErased.ts';
import './menu.css';

export const SAVE_REFUSED = 'save-refused';

/** sc-210538: a save from a page left open across the staffing erasure. It takes the place of the form's fields, so no name or pay stays in it; Hours worked keeps its fields and says so in its own words. */
export function SaveRefused({
  words = STAFF_ERASED.notSaved,
  takesFocus = true,
}: {
  words?: string;
  takesFocus?: boolean;
}) {
  const line = useRef<HTMLParagraphElement>(null);
  const [focused, setFocused] = useState(false);
  const handOver = useHandOver();
  useLayoutEffect(() => {
    if (takesFocus) handOver(() => line.current, { committed: true });
  }, [handOver, takesFocus]);

  // A screen reader reads an alert that takes focus for the focus and again for the live region (sc-216905).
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
      {words}
    </p>
  );
}

export function RefusedPanel({
  title,
  className = '',
  words = STAFF_ERASED.notSaved,
  close = JW.close,
  takesFocus = true,
  onClose,
}: {
  title: string;
  className?: string;
  words?: string;
  close?: string;
  /** False when the page that draws it hands the focus over itself. */
  takesFocus?: boolean;
  onClose: () => void;
}) {
  return (
    <aside className={`mn-panel ${className}`.trim()} aria-labelledby="sn-panel-title">
      <PanelTop title={title} close={close} onClose={onClose} />
      <div className="mn-panel-body">
        <SaveRefused words={words} takesFocus={takesFocus} />
      </div>
      <div className="mn-panel-foot">
        <div className="mn-panel-acts">
          <Pill label={close} primary onClick={onClose} />
        </div>
      </div>
    </aside>
  );
}
