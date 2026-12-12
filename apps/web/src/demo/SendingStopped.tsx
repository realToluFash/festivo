import type { ReactNode } from 'react';

import { Notice } from '../components/Notice.tsx';
import { DeliveryMark } from './MessagesParts.tsx';
import { noticeWords } from './sendingStopped.ts';
import { STOPPED_FOCUS, type SendingStopped } from './useSendingStopped.ts';
import './sendingStopped.css';

export function StoppedNotice({ organisation, when }: { organisation: string; when: string }) {
  const words = noticeWords(organisation, when);

  return (
    <div className="hs-notice" data-stopped-notice="">
      <Notice kind="attention" standing>
        <span className="hs-notice-title">{words.title}</span>
        <span className="hs-notice-body">{words.body}</span>
      </Notice>
    </div>
  );
}

/** Where a send that did not go is said: read as it lands, and focus is sent to it. */
export function StoppedRefusal({
  id,
  words,
  mark = <DeliveryMark kind="notsent" />,
  focusKey = 'refused',
}: {
  id?: string;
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

/** The composer's not-sent slot: where the sent message would have appeared, end-aligned. */
export function StoppedSlot({ stop }: { stop: SendingStopped }) {
  if (stop.refusals === 0) return null;

  return (
    <div className="hs-slot">
      <StoppedRefusal key={stop.refusals} words={stop.words} focusKey={STOPPED_FOCUS} />
    </div>
  );
}

/** The notice over the composer while the organisation's messages are stopped. */
export function StoppedAbove({ stop }: { stop: SendingStopped }) {
  return stop.notice == null ? null : <StoppedNotice {...stop.notice} />;
}
