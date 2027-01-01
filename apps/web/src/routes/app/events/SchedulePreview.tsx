import { type ReactNode, useEffect, useLayoutEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { followSavedLanguage } from '../../../accountLanguage.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { TextAction } from '../../../components/SettingsParts.tsx';
import '../../../components/SettingsParts.css';
import '../../cue/cuePage.css';

type Load<T> = { kind: 'loading' } | { kind: 'failed' } | { kind: 'shown'; page: T };

/** A Schedule link as its reader sees it, in the member's language, full width outside the shell: an owner's cues (sc-3896) or the crew's order (sc-212706). */
export function SchedulePreview<T>({
  eventId,
  read,
  line,
  children,
}: {
  eventId: string;
  /** Read again whenever it changes, so it is kept with useCallback. */
  read: () => Promise<T>;
  line: (page: T | null) => string;
  children: (page: T) => ReactNode;
}) {
  const { t } = useTranslation();
  const [load, setLoad] = useState<Load<T>>({ kind: 'loading' });
  const [round, setRound] = useState(0);

  // Outside the shell, so opened directly it follows the account's language itself.
  useLayoutEffect(() => {
    void followSavedLanguage();
  }, []);

  useEffect(() => {
    let current = true;

    read().then(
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
  }, [read, round]);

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
        <p className="cue-preview-line">{line(load.kind === 'shown' ? load.page : null)}</p>
      </header>
      <section className="cue-preview-frame" aria-label={t('cueLinks.previewBadge')}>
        {load.kind === 'shown' ? (
          children(load.page)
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
