import { type RefObject, useEffect, useEffectEvent, useRef } from 'react';
import type { ViewInstance } from 'react-native';

import { moveThenSay, readOut, sayThenMove } from '../../components/ReadOut.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { type UnsureSeen, unsureMoment } from '../../kit/unconfirmedSend.ts';
import { type Draft, type Open, sendWaits } from './MessagesModel.ts';
import { W } from './MessagesWords.ts';
import { unsureLine } from './UnsureSend.ts';
import { foundSaid } from './UnsureSendSaid.ts';

const MOVE_MS = 350;

/** sc-203546: what a screen reader hears, and where it lands, as an unconfirmed send appears, is checked and settles. */
export function useUnsureSend({
  draft,
  locale,
  message,
  open,
  forbidden,
  refs,
  headRef,
}: {
  draft: Draft | null;
  locale: string;
  message: string | null;
  open: Open;
  forbidden: boolean;
  refs: RefObject<Partial<Record<string, ViewInstance | null>>>;
  headRef: RefObject<TextHandle | null>;
}): void {
  const unsure = draft?.step === 'check' ? draft.unsure : undefined;
  const shown = open?.kind === 'draft';
  const was = useRef<UnsureSeen | undefined>(undefined);

  const onChange = useEffectEvent((before: UnsureSeen | undefined, now: UnsureSeen) => {
    if (forbidden)
      return before?.unsure == null
        ? undefined
        : readOut(`${W.forbiddenTitle}. ${W.forbiddenBody}`, { interrupts: true });
    const moment = unsureMoment(before, now);
    if (moment == null || draft == null) return undefined;
    if (unsure != null) {
      const words = unsureLine(unsure);

      return moment === 'appeared'
        ? moveThenSay(words, () => moveScreenReaderFocus(refs.current.status ?? null))
        : readOut(words);
    }
    // The check's own line says a refusal, and the step's change moves to Cancel on a countdown.
    if (draft.going === 'refused') {
      const to = draft.chosen == null ? 'go' : 'later';
      const timer = setTimeout(() => moveScreenReaderFocus(refs.current[to] ?? null), MOVE_MS);

      return () => clearTimeout(timer);
    }
    const said = foundSaid(draft, locale);
    if (said == null) return undefined;
    if (draft.step === 'countdown') return readOut(said);

    return sayThenMove(said, () => moveScreenReaderFocus(headRef.current));
  });

  const looking = unsure?.lookIn != null;
  const tries = unsure?.tries;
  useEffect(() => {
    const before = was.current;
    const now = { message, shown, unsure };
    was.current = now;

    return onChange(before, now);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unsure != null, looking, tries, message, shown]);

  // sc-224837: a Send says once that it waits. One answered too late to cancel opens on its way or sent, with no countdown to have said so.
  const waited = draft != null && sendWaits(draft) ? message : null;
  const waitedFor = useRef(waited);
  const onAnswered = useEffectEvent((before: string | null) => {
    if (!shown || draft == null) return undefined;
    if (waited != null) return before === waited ? undefined : readOut(W.sendWaiting);
    if (before == null || before !== message) return undefined;
    if (draft.step !== 'sending' && draft.step !== 'sent') return undefined;
    const said = foundSaid(draft, locale);

    return said == null
      ? undefined
      : sayThenMove(said, () => moveScreenReaderFocus(headRef.current));
  });
  useEffect(() => {
    const before = waitedFor.current;
    waitedFor.current = waited;

    return onAnswered(before);
  }, [waited]);
}
