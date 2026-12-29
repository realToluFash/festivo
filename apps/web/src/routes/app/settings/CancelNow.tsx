import type { ImmediateCancellation } from '@soirely/api-client';
import { cityWords, formatLongDate } from '@soirely/domain';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { Glyph } from '../../../components/Glyph.tsx';
import { useZoneCity } from '../../../zoneCities.ts';
import './cancelNow.css';

export function CancellationNotice({
  to,
  wordsId,
  language,
  deadline,
}: {
  to: string;
  wordsId?: string | undefined;
  language?: string | undefined;
  deadline?: { date: string; zone: string } | undefined;
}) {
  const { t } = useTranslation(undefined, language === undefined ? undefined : { lng: language });

  return (
    <div className="cn" lang={language}>
      <Glyph name="undo" size={18} weight={2.2} />
      <div className="cn-body">
        <div id={wordsId} className="cn-words">
          <p className="cn-heading">{t('planAndBilling.compare.cancelNow.heading')}</p>
          <p>
            {deadline
              ? t('planAndBilling.compare.cancelNow.dated', deadline)
              : t('planAndBilling.compare.cancelNow.undated')}
          </p>
        </div>
        <Link className="link-button cn-link" to={to}>
          {deadline
            ? t('planAndBilling.compare.cancelNow.datedLink')
            : t('planAndBilling.compare.cancelNow.undatedLink')}
        </Link>
      </div>
    </div>
  );
}

export function CancelNow({
  route,
  wordsId,
}: {
  route: ImmediateCancellation;
  wordsId?: string | undefined;
}) {
  if (route.kind === 'undated') {
    return <CancellationNotice to="/refund-policy" wordsId={wordsId} />;
  }

  return <DatedCancellationNotice route={route} wordsId={wordsId} />;
}

function DatedCancellationNotice({
  route,
  wordsId,
}: {
  route: Extract<ImmediateCancellation, { kind: 'dated' }>;
  wordsId: string | undefined;
}) {
  const { city, language, t, dateLocale } = useZoneCity(route.zone);
  const zone = t('eventMessages.cityTime', cityWords(city, language, route.zone));
  const date = formatLongDate(`${route.day}T00:00:00Z`, dateLocale, 'UTC');

  return (
    <CancellationNotice
      to="/refund-policy"
      wordsId={wordsId}
      language={language}
      deadline={{ date, zone }}
    />
  );
}
