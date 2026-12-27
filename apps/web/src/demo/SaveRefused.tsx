import { useEffect, useRef } from 'react';

import { Glyph } from '../components/Glyph.tsx';
import { Pill } from './GuestsParts.tsx';
import { JW } from './shifts.ts';
import { PanelTop } from './Stations.tsx';
import { STAFF_ERASED } from './staffingErased.ts';
import './menu.css';

/** sc-210538: a save from a page left open across the staffing erasure. It takes the place of the form's fields, so no name or pay stays in it; Hours worked keeps its fields and says so in its own words. */
export function SaveRefused({ words = STAFF_ERASED.notSaved }: { words?: string }) {
  const line = useRef<HTMLParagraphElement>(null);
  useEffect(() => line.current?.focus(), []);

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
  onClose,
}: {
  title: string;
  className?: string;
  onClose: () => void;
}) {
  return (
    <aside className={`mn-panel ${className}`.trim()} aria-labelledby="sn-panel-title">
      <PanelTop title={title} onClose={onClose} />
      <div className="mn-panel-body">
        <SaveRefused />
      </div>
      <div className="mn-panel-foot">
        <div className="mn-panel-acts">
          <Pill label={JW.close} primary onClick={onClose} />
        </div>
      </div>
    </aside>
  );
}
