import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Notice } from './Notice.tsx';
import './messagesStopped.css';

export const STOPPED_FOCUS = 'stopped';

/** The standing notice over a Send while Soirely has stopped the organisation's messages (sc-156159). Send stays lit. */
export function StoppedNotice({ organisation, when }: { organisation: string; when: string }) {
  const { t } = useTranslation();

  return (
    <div className="hs-notice" data-stopped-notice="">
      <Notice kind="attention" standing>
        <span className="hs-notice-title">{t('messagesStopped.title')}</span>
        <span className="hs-notice-body">{t('messagesStopped.body', { organisation, when })}</span>
      </Notice>
    </div>
  );
}

/** Where a Send that did not go says so: read as it lands, and given focus. Keyed by the press, so a second press reads it again. */
export function StoppedRefusal({
  id,
  words,
  mark = <span className="mg-mark is-notsent" aria-hidden="true" />,
  focusKey = STOPPED_FOCUS,
}: {
  id?: string | undefined;
  words: string;
  mark?: ReactNode;
  focusKey?: string;
}) {
  return (
    <p id={id} className="hs-refusal" role="alert" tabIndex={-1} data-focus={focusKey}>
      {mark}
      <span>{words}</span>
    </p>
  );
}

/** The not-sent slot: where the sent message would have appeared, end-aligned. */
export function StoppedSlot({
  refusals,
  words,
  mark,
}: {
  refusals: number;
  words: string;
  mark?: ReactNode;
}) {
  if (refusals === 0) return null;

  return (
    <div className="hs-slot">
      <StoppedRefusal key={refusals} words={words} {...(mark == null ? {} : { mark })} />
    </div>
  );
}
