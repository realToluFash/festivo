import { useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { Glyph } from '../../../components/Glyph.tsx';
import { useHandOver } from '../../../layers.ts';
import { PanelTop } from './StaffPanelTop.tsx';

/** A save from a page left open across the staffing erasure (sc-210538). It takes the place of the form's fields, so no name or pay stays in it; Hours worked keeps its fields and says so in its own words. */
export function SaveRefused({ words }: { words?: string }) {
  const { t } = useTranslation();
  const line = useRef<HTMLParagraphElement>(null);
  const handOver = useHandOver();
  useLayoutEffect(() => handOver(() => line.current, { committed: true }), [handOver]);

  return (
    <p ref={line} className="mn-failed" role="alert" tabIndex={-1}>
      <Glyph name="alert" size={17} weight={2.2} />
      {words ?? t('staffErased.notSaved')}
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
  const { t } = useTranslation();

  return (
    <aside className={`mn-panel ${className}`.trim()} aria-labelledby="sn-panel-title">
      <PanelTop title={title} onClose={onClose} />
      <div className="mn-panel-body">
        <SaveRefused />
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
