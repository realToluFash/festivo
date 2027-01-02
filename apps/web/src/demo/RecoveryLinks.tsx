import { type MouseEvent, useId } from 'react';
import { Link } from 'react-router';

import type { LegalLang } from './legal.ts';
import { recoveryPaths, recoveryWords } from './readOnlyRecovery.ts';

/** sc-222725: the ways to restore access, in the banner and in the refusal. Where plans are not sold, the invoice's alone. */
export function RecoveryLinks({
  look,
  sold,
  lang,
  stays,
  onFollow,
}: {
  look: 'banner' | 'refusal';
  sold: boolean;
  lang: LegalLang;
  /** The query of a page that keeps its own state under its banner (sc-223490). */
  stays?: string | undefined;
  /** Keeps New event's values before the page goes; a link opened in another tab leaves this one as it is. */
  onFollow?: (() => void) | undefined;
}) {
  const w = recoveryWords(lang);
  const paths = recoveryPaths(sold, lang, stays);
  const id = useId();
  const follow = (click: MouseEvent) => {
    if (click.metaKey || click.ctrlKey || click.shiftKey || click.altKey) return;
    onFollow?.();
  };
  const primary = look === 'banner' ? 'desk-step' : 'button button-primary';
  const secondary = look === 'banner' ? 'desk-step' : 'button';

  return (
    <div className={`ro-recover is-${look}`} lang={lang}>
      <Link className={primary} to={paths.invoices} onClick={follow}>
        {w.invoices}
      </Link>
      {paths.compare != null && (
        <div className="ro-recover-plan">
          <Link
            className={secondary}
            to={paths.compare}
            aria-describedby={`${id}-guidance`}
            onClick={follow}
          >
            {w.compare}
          </Link>
          <p id={`${id}-guidance`} className="desk-line is-ink">
            {w.guidance}
          </p>
        </div>
      )}
    </div>
  );
}
