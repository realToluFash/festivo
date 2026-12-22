import { formattingLocale } from '@soirely/domain';
import { Link } from 'react-router';

import { Glyph } from '../components/Glyph.tsx';
import { NOW_WORDS, type NowRoute, lastDayText, zoneText } from './cancelNow.ts';
import { type LegalLang, legalPath } from './legal.ts';
import './cancelNow.css';

/** The way to cancel now, in both confirmations and where Your plan has no Cancel plan… (sc-201662): it ends nothing itself. */
export function CancelNow({
  route,
  copy,
  wordsId,
}: {
  route: NowRoute;
  copy: LegalLang;
  /** Names the words for a dialog to be described by. */
  wordsId?: string;
}) {
  const w = NOW_WORDS[copy];
  const locale = formattingLocale(copy, navigator.language);
  const dated = route.kind === 'dated';

  return (
    <div className="bl-inset cn" lang={copy}>
      <Glyph name="undo" size={18} weight={2.2} />
      <div className="cn-body">
        <div id={wordsId} className="cn-words">
          <p className="cn-heading">{w.heading}</p>
          <p>
            {dated ? w.dated(lastDayText(route, locale), zoneText(route.zone, copy)) : w.undated}
          </p>
        </div>
        <Link className="link-button cn-link" to={legalPath('refund-policy', copy)}>
          {dated ? w.datedLink : w.undatedLink}
        </Link>
      </div>
    </div>
  );
}
