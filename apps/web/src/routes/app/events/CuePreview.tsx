import { type CuePage } from '@soirely/api-client';
import { useEffect, useLayoutEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';

import { followSavedLanguage } from '../../../accountLanguage.ts';
import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { TextAction } from '../../../components/SettingsParts.tsx';
import { CueView } from '../../cue/CuePage.tsx';
import '../../../components/SettingsParts.css';
import '../../cue/cuePage.css';

type Load = { kind: 'loading' } | { kind: 'failed' } | { kind: 'shown'; page: CuePage };

/** /app/events/:eventId/schedule/cues/:owner (sc-3896): Preview as {owner}, exactly what their link shows, in the member's language, full width outside the shell. */
export function CuePreview() {
  const { t } = useTranslation();
  const { eventId = '', owner = '' } = useParams();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [round, setRound] = useState(0);

  // Outside the shell, so opened directly it follows the account's language itself.
  useLayoutEffect(() => {
    void followSavedLanguage();
  }, []);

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
      <section className="cue-preview-frame" aria-label={t('cueLinks.previewBadge')}>
        {load.kind === 'shown' ? (
          <CueView page={load.page} asOf={null} wake="held" />
        ) : (
          <div className="desk-failed cue-preview-failed">
            <p className="desk-line" role="status">
              {load.kind === 'loading' ? t('cueLinks.previewLoading') : t('cueLinks.previewFailed')}
            </p>
            {load.kind === 'failed' && (
              <TextAction
                label={t('cueLinks.tryAgain')}
                onClick={() => {
                  setLoad({ kind: 'loading' });
                  setRound((was) => was + 1);
                }}
              />
            )}
          </div>
        )}
      </section>
    </div>
  );
}
