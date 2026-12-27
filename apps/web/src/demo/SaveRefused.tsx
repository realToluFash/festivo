import { useEffect, useRef } from 'react';

import { Glyph } from '../components/Glyph.tsx';
import { Pill } from './GuestsParts.tsx';
import { JW } from './shifts.ts';
import { PanelTop } from './Stations.tsx';
import { STAFF_ERASED } from './staffingErased.ts';
import './menu.css';

/** sc-210538: a save from a page left open across the staffing erasure. It takes the place of the form's fields, so no name or pay stays in it; Hours worked keeps its fields and says so in its own words. */
export function SaveRefused({
  words = STAFF_ERASED.notSaved,
  focused = true,
}: {
  words?: string;
  focused?: boolean;
}) {
  const line = useRef<HTMLParagraphElement>(null);
  const first = useRef(focused);
  useEffect(() => {
    if (first.current) line.current?.focus();
  }, []);

  return (
    <p ref={line} className="mn-failed" role="alert" tabIndex={-1}>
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
  focused = true,
  onClose,
}: {
  title: string;
  className?: string;
  words?: string;
  close?: string;
  /** False when the focus was somewhere the refusal does not replace: the alert is still read out. */
  focused?: boolean;
  onClose: () => void;
}) {
  return (
    <aside className={`mn-panel ${className}`.trim()} aria-labelledby="sn-panel-title">
      <PanelTop title={title} close={close} onClose={onClose} />
      <div className="mn-panel-body">
        <SaveRefused words={words} focused={focused} />
      </div>
      <div className="mn-panel-foot">
        <div className="mn-panel-acts">
          <Pill label={close} primary onClick={onClose} />
        </div>
      </div>
    </aside>
  );
}
