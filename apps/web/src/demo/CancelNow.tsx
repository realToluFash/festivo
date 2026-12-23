import { formattingLocale } from '@soirely/domain';

import { CancellationNotice } from '../routes/app/settings/CancelNow.tsx';
import { type NowRoute, lastDayText, zoneText } from './cancelNow.ts';
import { type LegalLang, legalPath } from './legal.ts';

export function CancelNow({
  route,
  copy,
  wordsId,
}: {
  route: NowRoute;
  copy: LegalLang;
  wordsId?: string;
}) {
  const locale = formattingLocale(copy, navigator.language);

  return (
    <CancellationNotice
      to={legalPath('refund-policy', copy)}
      language={copy}
      wordsId={wordsId}
      deadline={
        route.kind === 'dated'
          ? { date: lastDayText(route, locale), zone: zoneText(route.zone, copy) }
          : undefined
      }
    />
  );
}
