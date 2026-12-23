import { type RefObject, useEffect, useEffectEvent, useRef } from 'react';
import type { ViewInstance } from 'react-native';

import { readOut, sayThenMove } from '../../components/ReadOut.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import type { TextHandle } from '../../components/Text.tsx';
import type { Draft, Open } from './MessagesModel.ts';
import { W } from './MessagesWords.ts';
import { UNSURE_SEND_WORDS, type UnsureSend, unsureLine } from './UnsureSend.ts';
import { foundSaid } from './UnsureSendSaid.ts';

const MOVE_MS = 350;

/** sc-203546: what a screen reader hears, and where it lands, as an unconfirmed send appears, is checked and settles. */
export function useUnsureSend({
  draft,
  open,
  forbidden,
  refs,
  headRef,
}: {
  draft: Draft | null;
  open: Open;
  forbidden: boolean;
  refs: RefObject<Partial<Record<string, ViewInstance | null>>>;
  headRef: RefObject<TextHandle | null>;
}): void {
  const unsure = draft?.step === 'check' ? draft.unsure : undefined;
  const was = useRef<UnsureSend | undefined>(undefined);

  const onChange = useEffectEvent((before: UnsureSend | undefined) => {
    const shown = open?.kind === 'draft';
    if (unsure != null) {
      if (!shown) return undefined;
      const words = `${unsureLine(unsure)} ${UNSURE_SEND_WORDS.before}`;
      if (before == null)
        return sayThenMove(words, () => moveScreenReaderFocus(refs.current.status ?? null));

      return readOut(unsure.lookIn == null ? words : unsureLine(unsure));
    }
    if (before == null) return undefined;
    if (forbidden) return readOut(`${W.forbiddenTitle}. ${W.forbiddenBody}`, { interrupts: true });
    if (draft == null || !shown) return undefined;
    // The check's own line says a refusal, and the step's change moves to Cancel on a countdown.
    if (draft.going === 'refused') {
      const timer = setTimeout(() => moveScreenReaderFocus(refs.current.go ?? null), MOVE_MS);

      return () => clearTimeout(timer);
    }
    const said = foundSaid(draft);
    if (said == null) return undefined;
    if (draft.step === 'countdown') return readOut(said);

    return sayThenMove(said, () => moveScreenReaderFocus(headRef.current));
  });

  const looking = unsure?.lookIn != null;
  const tries = unsure?.tries;
  useEffect(() => {
    const before = was.current;
    was.current = unsure;

    return onChange(before);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unsure != null, looking, tries]);
}
