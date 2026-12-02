import { type CuePage } from '@soirely/api-client';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { CueView } from '../../cue/CuePage.tsx';
import '../../cue/cuePage.css';

type Load = { kind: 'loading' } | { kind: 'failed' } | { kind: 'shown'; page: CuePage };

/** /app/events/:eventId/schedule/cues/:owner (sc-3896): Preview as {owner}, exactly what their link shows, in the member's language. */
export function CuePreview() {
  const { t } = useTranslation();
  const { eventId = '', owner = '' } = useParams();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [round, setRound] = useState(0);

  useEffect(() => {
    let current = true;

    api.previewCueLink(eventId, owner).then(
      (page) => {
        if (current) setLoad({ kind: 'shown', page });
      },
      () => {
        if (current) setLoad({ kind: 'failed' });
      },
    );

    return () => {
      current = false;
    };
  }, [eventId, owner, round]);

  const name = load.kind === 'shown' && 'name' in load.page ? load.page.name : owner;

  return (
    <div className="cue-preview">
      <header className="cue-preview-bar">
        <Link
          className="gs-pill is-secondary cue-back"
          to={`/app/events/${encodeURIComponent(eventId)}/schedule`}
        >
          <Glyph name="back" size={16} weight={2.2} />
          {t('cueLinks.previewBack')}
        </Link>
        <p className="cue-preview-badge">
          <Glyph name="eye" size={16} weight={2.2} />
          {t('cueLinks.previewBadge')}
        </p>
        <p className="cue-preview-line">{t('cueLinks.previewLine', { name })}</p>
      </header>
      {load.kind === 'failed' && (
        <p className="ss-said is-ink" role="status">
          {t('cueLinks.previewFailed')}{' '}
          <button
            type="button"
            className="link-button"
            onClick={() => {
              setLoad({ kind: 'loading' });
              setRound((was) => was + 1);
            }}
          >
            {t('cueLinks.tryAgain')}
          </button>
        </p>
      )}
      {load.kind === 'shown' && (
        <section className="cue-preview-frame" aria-label={t('cueLinks.previewBadge')}>
          <CueView page={load.page} asOf={null} wake="held" />
        </section>
      )}
    </div>
  );
}
