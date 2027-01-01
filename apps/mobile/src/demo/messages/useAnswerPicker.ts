import { type RefObject, useEffect, useEffectEvent, useRef, useState } from 'react';
import { Keyboard, type TextInputInstance, type ViewInstance } from 'react-native';

import { focusChecked } from '../../components/Field.tsx';
import { readOut } from '../../components/ReadOut.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import { type Anchor, useAnchorFollowsTurn } from '../../components/Summary.tsx';
import { measuredUnder } from '../measuredUnder.ts';
import { openOnceSettled, useSheetSettles } from '../menuSettles.ts';
import {
  FIRST_READ_MS,
  type PublishedPair,
  opensPicker,
  pickerReadMs,
  readPublished,
  replyFits,
  withAnswer,
} from './UseAnswer.ts';
import type { AnswerWords } from './UseAnswerWords.ts';

export type Picker =
  { kind: 'loading' } | { kind: 'failed' } | { kind: 'list'; pairs: readonly PublishedPair[] };

const MENU_AFTER_MS = 300;

/** The reply's side of Use an answer (sc-224271): what is known of the event's list, the picker, and the line above the box. */
export function useAnswerPicker({
  state,
  starts,
  phone,
  words,
  text,
  field,
  button,
  onText,
}: {
  state: string | null;
  /** The conversation the state draws: only it opens with the picker or the limit's line up. */
  starts: boolean;
  phone: boolean;
  words: AnswerWords;
  text: string;
  field: RefObject<TextInputInstance | null>;
  button: RefObject<ViewInstance | null>;
  onText: (text: string) => void;
}) {
  const [offered, setOffered] = useState(false);
  const [picker, setPicker] = useState<Picker | null>(null);
  const [note, setNote] = useState<'over' | 'gone' | null>(
    starts && state === 'useAnswerOver' ? 'over' : null,
  );
  const [at, setAt] = useState<Anchor | null>(null);
  const settled = useSheetSettles(phone);
  const opening = useRef(0);
  const attempt = useRef(0);
  const reading = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const landing = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const open = picker != null;

  const shut = () => {
    clearTimeout(reading.current);
    setPicker(null);
    setAt(null);
  };
  // The field takes focus once the picker's window has gone, and with it the phone's keys.
  const toField = (end: number | null, said?: string) => {
    clearTimeout(landing.current);
    landing.current = setTimeout(() => {
      focusChecked(field);
      if (end != null) field.current?.setSelection(end, end);
      if (said != null) readOut(said);
    }, SETTLED_MS);
  };
  const load = () => {
    clearTimeout(reading.current);
    setPicker({ kind: 'loading' });
    const read = readPublished(state, opening.current, attempt.current);

    if (read === 'never') return;
    reading.current = setTimeout(() => {
      if (read === 'failed') setPicker({ kind: 'failed' });
      else if (read.length > 0) setPicker({ kind: 'list', pairs: read });
      else {
        shut();
        setOffered(false);
        setNote('gone');
        toField(null);
      }
    }, pickerReadMs(state));
  };
  const openPicker = () => {
    opening.current += 1;
    attempt.current = 0;
    clearTimeout(landing.current);
    if (phone) Keyboard.dismiss();
    load();
  };

  const firstRead = useEffectEvent(() => {
    const read = readPublished(state, 0, 0);

    if (read === 'never') return;
    reading.current = setTimeout(() => {
      setOffered(read === 'failed' || read.length > 0);
      if (starts && opensPicker(state)) openPicker();
    }, FIRST_READ_MS);
  });
  useEffect(() => {
    firstRead();

    return () => {
      clearTimeout(reading.current);
      clearTimeout(landing.current);
    };
  }, []);

  useEffect(() => {
    if (!open || phone) return undefined;

    return openOnceSettled(measuredUnder(button), setAt, MENU_AFTER_MS);
  }, [open, phone, button]);
  useAnchorFollowsTurn(button, at != null, setAt);

  return {
    words,
    offered,
    picker,
    note,
    phone,
    at: open ? at : null,
    shown: open && (phone ? settled : at != null),
    open: openPicker,
    close: () => {
      shut();
      toField(null);
    },
    again: () => {
      attempt.current += 1;
      load();
    },
    pick: (pair: PublishedPair) => {
      const next = withAnswer(text, pair.answer);

      shut();
      if (!replyFits(next)) {
        setNote('over');
        toField(text.length);
        return;
      }
      setNote(null);
      onText(next);
      toField(next.length, words.added);
    },
    typed: () => setNote(null),
  };
}

export type AnswerPicker = ReturnType<typeof useAnswerPicker>;
