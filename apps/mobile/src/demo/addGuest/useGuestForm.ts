import { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard } from 'react-native';

import type { Reply } from '../addingGuests/addingGuestsRules.ts';
import { useSpeech } from '../addingGuests/AddingGuestsSpeech.tsx';
import type { Guest } from '../guestList/guestListRules.ts';
import {
  FILLING,
  type FormField,
  type GuestDraft,
  type Save,
  type Sent,
  addPressed,
  checkedAgain,
  errorsOf,
  heard,
  held,
  leaving,
  nameListed,
  newSubmission,
  retried,
  waits,
} from './guestFormRules.ts';
import { groupsOf } from './guestGroups.ts';
import { type FormStart, companionAt, saveOf } from './guestFormStates.ts';
import { useCompanionEdit } from './useCompanionEdit.ts';
import { useShownErrors } from './useShownErrors.ts';

/** Long enough here for a wait to be seen, and longer where the link opens on it. */
const ANSWERS_MS = 1600;
const WAIT_SHOWS_MS = 12000;

export type FormOver =
  'group' | 'language' | 'duplicate' | 'discard' | 'leaving' | 'companionDiscard' | null;

function overOf({ open }: FormStart): FormOver {
  return open === 'duplicate' || open === 'discard' || open === 'leaving' ? open : null;
}

/** Add guest while it is open: what is typed, what is marked, what is over it, and where its one save stands. */
export function useGuestForm({
  start,
  event,
  guests,
  unasked,
  onAdded,
  onLeft,
}: {
  start: FormStart;
  event: string;
  guests: readonly Guest[];
  unasked: () => Reply;
  onAdded: (sent: Sent) => void;
  /** Left, with the save nobody confirmed where there is one. */
  onLeft: (unconfirmed: Sent | null) => void;
}) {
  const { t, countryName } = useSpeech();
  const [draft, setDraft] = useState(start.draft);
  const marked = useShownErrors(start.refused ? errorsOf(t, countryName, start.draft) : {});
  const [opensOn] = useState<Save>(() => saveOf(start, newSubmission(event, start.draft)));
  const [save, setSave] = useState(opensOn);
  const [over, setOver] = useState<FormOver>(() => overOf(start));
  const groups = useMemo(() => groupsOf(guests), [guests]);
  const replies = useRef<Reply[]>([...start.replies]);
  const added = useRef(onAdded);

  useEffect(() => {
    added.current = onAdded;
  }, [onAdded]);
  useEffect(() => {
    if (save.at === 'form' || !waits(save)) return undefined;
    const { sent } = save;
    const answer = setTimeout(
      () => {
        const next = heard(save, sent.key, replies.current.shift() ?? unasked());
        setSave(next);
        if (next.at === 'saved') added.current(sent);
      },
      save === opensOn ? WAIT_SHOWS_MS : ANSWERS_MS,
    );

    return () => clearTimeout(answer);
  }, [save, opensOn, unasked]);

  const wrong = (now: GuestDraft) => errorsOf(t, countryName, now);
  const latest = useRef(draft);
  const put = (next: Partial<GuestDraft>): GuestDraft => {
    latest.current = { ...latest.current, ...next };
    setDraft(latest.current);

    return latest.current;
  };
  const send = () => {
    const sent = newSubmission(event, draft);
    setOver(null);
    setSave((was) => addPressed(was, () => sent));
  };
  const openOver = (next: FormOver) => {
    Keyboard.dismiss();
    setOver(next);
  };
  const { closeCompanion, ...people } = useCompanionEdit({
    starts: companionAt(start),
    companions: draft.companions,
    put,
    onAsk: () => openOver('companionDiscard'),
  });
  const cancel = () => {
    const how = leaving(save, draft);
    if (how === 'close') onLeft(null);
    else if (how !== 'wait') openOver(how === 'discard' ? 'discard' : 'leaving');
  };

  return {
    start,
    draft,
    marked,
    groups,
    save,
    /** What the notice at the top answers; nothing where the link opened on it. */
    answer: save === opensOn ? undefined : save,
    held: held(save),
    over,
    ...people,
    typed: (next: Partial<GuestDraft>) => marked.typed(wrong(put(next))),
    pressed: (next: Partial<GuestDraft>) => marked.pressed(wrong(put(next))),
    left: (field: FormField) => marked.left(field, wrong(draft)),
    add: () => {
      if (held(save)) return;
      setSave(FILLING);
      if (marked.refuse(wrong(draft))) return;
      Keyboard.dismiss();
      if (nameListed(guests, draft.fullName)) setOver('duplicate');
      else send();
    },
    addAnyway: send,
    checkAgain: () => setSave(checkedAgain),
    retry: () => setSave(retried),
    open: openOver,
    close: () => setOver(null),
    dropCompanion: () => {
      setOver(null);
      closeCompanion();
    },
    cancel,
    leave: () => onLeft(save.at === 'unknown' ? save.sent : null),
    back: () => {
      if (over != null) setOver(null);
      else if (people.companion != null) people.cancelCompanion();
      else cancel();
    },
  };
}

export type GuestForm = ReturnType<typeof useGuestForm>;

/** What the cards and the sheets of a guest's form ask of it, whether it adds the guest or edits one. */
export type FormFields = Pick<
  GuestForm,
  | 'draft'
  | 'marked'
  | 'groups'
  | 'typed'
  | 'pressed'
  | 'left'
  | 'open'
  | 'close'
  | 'openCompanion'
  | 'onCompanion'
  | 'keepCompanion'
  | 'cancelCompanion'
  | 'removeCompanion'
  | 'undo'
>;
