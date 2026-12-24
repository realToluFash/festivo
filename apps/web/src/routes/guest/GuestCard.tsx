import type { GuestPageCard } from '@soirely/api-client';
import { numberFormat } from '@soirely/domain';
import { useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { CardViewer } from '../../components/CardViewer.tsx';
import { currentLocale } from '../../i18n/index.ts';
import { Notice } from './GuestParts.tsx';

/** A card of the commonest shape, until the picture has loaded or when its size is not known. */
const USUAL_RATIO = 5 / 7;

/** The hosts' card whole, over the guest's page (sc-203585): asked for only once it is opened. */
export function GuestCardViewer({ card, onClose }: { card: GuestPageCard; onClose: () => void }) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [ratio, setRatio] = useState(
    card.width == null || card.height == null ? USUAL_RATIO : card.width / card.height,
  );

  useLayoutEffect(() => {
    const page = document.querySelector('.guest-page:not(.ic-viewer)');
    page?.setAttribute('inert', '');

    return () => page?.removeAttribute('inert');
  }, []);

  return createPortal(
    <CardViewer
      page="guest-page"
      words={{
        title: t('guest.cardTitle'),
        close: t('guest.cardClose'),
        loading: t('guest.cardLoading'),
        retry: t('guest.cardRetry'),
        zoomIn: t('guest.cardZoomIn'),
        zoomOut: t('guest.cardZoomOut'),
        zoomed: (zoom) =>
          t('guest.cardZoomed', {
            percent: numberFormat(currentLocale(), {
              style: 'percent',
              maximumFractionDigits: 0,
            }).format(zoom),
          }),
      }}
      status={status}
      ratio={ratio}
      stale={
        card.outOfDate && (
          <Notice kind="attention" className="ic-stale">
            {t('guest.cardStale')}
          </Notice>
        )
      }
      failed={<Notice kind="broken">{t('guest.cardFailed')}</Notice>}
      onRetry={() => {
        setStatus('loading');
        setAttempt((times) => times + 1);
      }}
      onClose={onClose}
    >
      <img
        key={attempt}
        className="ic-card"
        src={card.url}
        alt={card.description ?? t('guest.cardBlank')}
        draggable={false}
        onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => {
          if (naturalWidth > 0 && naturalHeight > 0) setRatio(naturalWidth / naturalHeight);
          setStatus('ready');
        }}
        onError={() => setStatus('failed')}
      />
    </CardViewer>,
    document.body,
  );
}
