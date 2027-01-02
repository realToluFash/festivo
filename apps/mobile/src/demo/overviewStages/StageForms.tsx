import { type Href, router, useFocusEffect } from 'expo-router';
import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ViewInstance } from 'react-native';

import { putKeysAway } from '../../components/keyboardWatch.ts';
import { sayThenMove } from '../../components/ReadOut.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import { moveKeysBack } from '../../components/screenReaderFocus.ts';
import { useShell } from '../../components/settingsShell.ts';
import { FilledNotice } from '../addingGuests/AddingGuestsFilled.tsx';
import { type Change, EditPart, type PartProps } from '../editPart/EditPart.tsx';
import { EditReplyBy } from '../editPart/EditReplyBy.tsx';
import { type Server, serverOf } from '../editPart/partFlow.ts';
import type { Part } from '../editPart/partRules.ts';
import type { Opens } from '../editPart/partStates.ts';
import type { SavedRow } from '../pagePattern/useClearOfToast.ts';
import { savedLine, savedNotice } from '../replyBy/replyByLines.ts';
import { type Language, speechIn } from '../replyBy/replyByWords.ts';
import { EVENTS_HREF } from './overviewStagesRules.ts';
import type { Told } from './overviewStagesSample.ts';

export type FormPart = Part | 'replyBy';
export type OpenForm = (part: FormPart, from: ViewInstance | null) => void;

/** How a link of the forms' own opens them. Without one every save is taken. */
export interface FormsStart {
  language: Language;
  server: Server;
  part: FormPart | null;
  opens?: Opens | undefined;
  dated: boolean;
}

export interface EventForms {
  openForm: OpenForm;
  forms: ReactNode;
  covered: boolean;
  /** Reply by, just saved. The page says it until it is left or another form opens. */
  dated: ReactNode;
  fromTop: number;
  /** The row that opened the form just saved, where a toast says so. */
  savedRow: SavedRow | null;
  /** The Dates row, where it has locked behind its own form. */
  datesRef: RefObject<ViewInstance | null>;
}

const datedWords = (told: Told, language: Language): string =>
  savedLine(speechIn(language), told.replyBy, { zone: told.event.timeZone, now: told.now });

/** An event's forms, over whichever of its pages opened them. */
export function useEventForms(
  told: Told,
  setTold: (change: Change) => void,
  start?: FormsStart,
): EventForms {
  const { tell } = useShell();
  const language = start?.language ?? 'en';
  const server = useMemo(() => start?.server ?? serverOf(), [start?.server]);
  const [form, setForm] = useState<{ part: FormPart; opens?: Opens | undefined } | null>(
    start?.part == null ? null : { part: start.part, opens: start.opens },
  );
  const [dated, setDated] = useState(() =>
    start?.dated === true ? datedWords(told, language) : null,
  );
  const [fromTop, setFromTop] = useState(0);
  const [savedRow, setSavedRow] = useState<SavedRow | null>(null);
  const opener = useRef<ViewInstance | null>(null);
  const datesRef = useRef<ViewInstance>(null);
  const settling = useRef(() => {});
  useEffect(() => () => settling.current(), []);
  useFocusEffect(useCallback(() => () => setDated(null), []));

  const openedFrom = () =>
    opener.current?.isConnected === true ? opener.current : datesRef.current;
  const openForm: OpenForm = (part, from) => {
    settling.current();
    setDated(null);
    setSavedRow(null);
    tell('');
    opener.current = from;
    setForm({ part });
  };
  const close = (words: string | null = null) => {
    putKeysAway();
    setForm(null);
    settling.current();
    const back = () => moveKeysBack(openedFrom());
    let unsaid = () => {};
    const settled = setTimeout(() => {
      if (words == null) back();
      else unsaid = sayThenMove(words, back);
    }, SETTLED_MS);
    settling.current = () => {
      clearTimeout(settled);
      unsaid();
    };
  };
  const onSaved = (change: Change) => {
    const next = change(told);
    setTold(change);
    if (form?.part !== 'replyBy' && next.replyBy === told.replyBy) {
      close();
      setSavedRow({ row: openedFrom });
      tell(speechIn(language).t('eventEdit.saved'));
      return;
    }
    const words = datedWords(next, language);
    setDated(words);
    setFromTop((times) => times + 1);
    close(words);
  };
  const shared: PartProps = {
    told,
    language,
    server,
    opens: form?.opens,
    onTold: setTold,
    onSaved,
    onClose: () => close(),
    onEvents: () => router.dismissTo(EVENTS_HREF as Href),
  };

  return {
    openForm,
    forms:
      form == null ? null : form.part === 'replyBy' ? (
        <EditReplyBy {...shared} />
      ) : (
        <EditPart part={form.part} {...shared} />
      ),
    covered: form != null,
    dated: dated != null && <Dated words={dated} />,
    fromTop,
    savedRow,
    datesRef,
  };
}

function Dated({ words }: { words: string }) {
  const { title, line } = savedNotice(words);

  return (
    <FilledNotice
      kind="done"
      title={title}
      lines={[{ words: line }]}
      place="ends"
      testID="demo.editPart.dated"
    />
  );
}
