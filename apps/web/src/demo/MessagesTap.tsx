import { Fragment } from 'react';

import { HOST_NAMES } from './messages.ts';
import {
  type TapCase,
  INVITED_ON,
  notSentBit,
  receiptBit,
  tapLine,
  tapMessage,
} from './messagesTap.ts';
import { MW } from './messagesWords.ts';
import { WhatsAppTapLine, WhatsAppTapMessage } from '../routes/app/events/WhatsAppTap.tsx';
import { DayRule, Stub } from './MessagesParts.tsx';

/** A tap's line, then Soirely's one message, or why it did not go; a further repeat has neither. A first conversation opens with the invitation Soirely sent. */
export function TapLines({ kase, name, ruled }: { kase: TapCase; name: string; ruled: boolean }) {
  return (
    <>
      {kase.first === true && (
        <>
          <DayRule>{INVITED_ON}</DayRule>
          <Stub title={MW.invitation} glyph="whatsApp" bits={[receiptBit('read')]} />
        </>
      )}
      {(ruled || kase.first === true) && <DayRule>Today</DayRule>}
      {kase.taps.map((tap) => {
        const bit =
          tap.notSent != null
            ? notSentBit(tap.notSent)
            : tap.receipt != null
              ? receiptBit(tap.receipt)
              : null;

        return (
          <Fragment key={tap.at}>
            <WhatsAppTapLine line={`${tapLine(tap, name)} · ${tap.at}`} />
            <WhatsAppTapMessage
              lines={tap.notSent == null ? tapMessage(tap, kase.language, HOST_NAMES) : []}
              language={kase.language}
              receipt={bit?.mark == null ? undefined : { mark: bit.mark, word: bit.words }}
            />
          </Fragment>
        );
      })}
    </>
  );
}
