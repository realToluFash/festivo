import type { ReactNode } from 'react';

import {
  StoppedNotice as ProductNotice,
  StoppedRefusal as ProductRefusal,
  StoppedSlot as ProductSlot,
} from '../components/MessagesStopped.tsx';
import { DeliveryMark } from './MessagesParts.tsx';
import type { SendingStopped } from './useSendingStopped.ts';

export const StoppedNotice = ProductNotice;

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
  return <ProductRefusal id={id} words={words} mark={mark} focusKey={focusKey} />;
}

/** The composer's not-sent slot: where the sent message would have appeared, end-aligned. */
export function StoppedSlot({ stop }: { stop: SendingStopped }) {
  return (
    <ProductSlot
      refusals={stop.refusals}
      words={stop.words}
      mark={<DeliveryMark kind="notsent" />}
    />
  );
}

/** The notice over the composer while the organisation's messages are stopped. */
export function StoppedAbove({ stop }: { stop: SendingStopped }) {
  return stop.notice == null ? null : <ProductNotice {...stop.notice} />;
}
