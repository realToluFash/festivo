import { useState } from 'react';

import { markBackTiming } from '../../components/backTiming.ts';
import { enquiryLeaveAsk, type EnquiryLeaveWords } from '../../components/enquiryLeaveAsk.ts';

export function useEnquiryLeave(
  shouldAsk: boolean,
  onClose: () => void,
  words: EnquiryLeaveWords,
  initiallyAsking = false,
) {
  const [leaving, setLeaving] = useState(initiallyAsking);
  const cancel = () => {
    if (shouldAsk) {
      markBackTiming('js_leave_guard');
      setLeaving(true);
    } else {
      onClose();
    }
  };
  const ask = leaving
    ? enquiryLeaveAsk(
        words,
        () => setLeaving(false),
        () => {
          setLeaving(false);
          onClose();
        },
      )
    : null;

  return { cancel, ask };
}
