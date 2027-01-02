import { useEffect, useEffectEvent, useRef, useState } from 'react';

import {
  FIRST_READ_MS,
  type PublishedPair,
  opensPicker,
  pickerReadMs,
  readPublished,
  replyFits,
  withAnswer,
} from './messagesUseAnswer.ts';
import { useAnswerWords } from './messagesUseAnswerWords.ts';

type Picker =
  { kind: 'loading' } | { kind: 'failed' } | { kind: 'list'; pairs: readonly PublishedPair[] };

/** The reply's side of Use an answer: what is known of the event's list, the picker, and the line above the box. */
export function useAnswerPicker({
  state,
  starts,
  text,
  onText,
  onBox,
  say,
}: {
  state: string | null;
  /** The conversation `?state=` draws: only it opens with the picker or the limit's line up. */
  starts: boolean;
  text: string;
  onText: (text: string) => void;
  /** Focus to the reply box: at the draft's end after a pick, else where the caret was. */
  onBox: (toEnd: boolean) => void;
  say: (words: string, lang: string) => void;
}) {
  const words = useAnswerWords();
  const [offered, setOffered] = useState(false);
  const [picker, setPicker] = useState<Picker | null>(null);
  const [note, setNote] = useState<'over' | 'tooLong' | 'gone' | null>(
    starts && state === 'useAnswerOver' ? 'over' : null,
  );
  const opening = useRef(0);
  const attempt = useRef(0);
  const timer = useRef<number | undefined>(undefined);

  function load(): void {
    window.clearTimeout(timer.current);
    setPicker({ kind: 'loading' });
    const read = readPublished(state, opening.current, attempt.current);

    if (read === 'never') return;
    timer.current = window.setTimeout(() => {
      if (read === 'failed') {
        setPicker({ kind: 'failed' });
        return;
      }
      if (read.length > 0) {
        setPicker({ kind: 'list', pairs: read });
        return;
      }
      setPicker(null);
      setOffered(false);
      setNote('gone');
      onBox(false);
    }, pickerReadMs(state));
  }

  function open(): void {
    opening.current += 1;
    attempt.current = 0;
    load();
  }

  const firstRead = useEffectEvent(() => {
    const read = readPublished(state, 0, 0);

    if (read === 'never') return;
    timer.current = window.setTimeout(() => {
      setOffered(read === 'failed' || read.length > 0);
      if (starts && opensPicker(state)) open();
    }, FIRST_READ_MS);
  });

  useEffect(() => {
    firstRead();

    return () => window.clearTimeout(timer.current);
  }, []);

  return {
    words,
    offered,
    picker,
    note,
    open,
    close(toBox: boolean): void {
      window.clearTimeout(timer.current);
      setPicker(null);
      if (toBox) onBox(false);
    },
    again(): void {
      attempt.current += 1;
      load();
    },
    pick(pair: PublishedPair): void {
      const next = withAnswer(text, pair.answer);

      setPicker(null);
      if (!replyFits(next)) {
        setNote('over');
        onBox(true);
        return;
      }
      setNote(null);
      onText(next);
      say(words.added, words.lang);
      onBox(true);
    },
    /** Whether the draft is past what Send takes: said above the box, and nothing goes. */
    stopsSend(): boolean {
      if (replyFits(text)) return false;
      setNote('tooLong');
      onBox(true);
      return true;
    },
    typed: () => setNote(null),
  };
}

export type AnswerPicker = ReturnType<typeof useAnswerPicker>;
