import { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard } from 'react-native';

import {
  type FormField,
  type GuestDraft,
  errorsOf,
  nameListed,
} from '../addGuest/guestFormRules.ts';
import { groupsOf } from '../addGuest/guestGroups.ts';
import { useCompanionEdit } from '../addGuest/useCompanionEdit.ts';
import type { FormOver } from '../addGuest/useGuestForm.ts';
import { useShownErrors } from '../addGuest/useShownErrors.ts';
import { useSpeech } from '../addingGuests/AddingGuestsSpeech.tsx';
import type { Guest } from '../guestList/guestListRules.ts';
import {
  type Compared,
  type Editing,
  type Side,
  askedAgain,
  chose,
  choseRest,
  opened,
  reconciled,
  sameGuest,
  unchosen,
} from './editGuestRules.ts';
import type { EditStart } from './editGuestStates.ts';

/** Long enough here for a wait to be seen. */
const ANSWERS_MS = 900;

/** What a save comes back with. Somebody else’s change comes with the guest as it stands now. */
export type Answer = 'saved' | 'offline' | 'notSaved' | { theirs: GuestDraft };
export type Outcome = 'offline' | 'notSaved' | 'changed' | null;

function startsAs({ before, mine, chosen }: EditStart, saved: GuestDraft): Editing {
  const read = before?.(saved) ?? saved;
  const typed = { ...opened(read), draft: mine(read) };
  if (before == null) return typed;

  return Object.entries(chosen).reduce(
    (next, [field, side]) => chose(next, field as Compared, side),
    reconciled(typed, saved),
  );
}

/** Edit while it is open. Each save goes with the guest as last read, so one that finds them changed writes nothing and asks only about what both changed. */
export function useEditGuest({
  start,
  saved,
  guests,
  onSave,
  onClose,
}: {
  start: EditStart;
  /** The guest as the event has them now. */
  saved: GuestDraft;
  /** Everybody else on the list. */
  guests: readonly Guest[];
  onSave: (draft: GuestDraft, base: GuestDraft) => Answer;
  onClose: () => void;
}) {
  const { t, countryName } = useSpeech();
  const [editing, setEditing] = useState(() => startsAs(start, saved));
  const [firstName] = useState(saved.fullName);
  const { draft, base, conflicts } = editing;
  const marked = useShownErrors({});
  const [outcome, setOutcome] = useState<{ was: Outcome; asked: boolean }>(() => ({
    was: start.trouble ?? (start.before == null ? null : 'changed'),
    asked: false,
  }));
  const [changed, setChanged] = useState(start.before != null);
  const [sending, setSending] = useState(false);
  const [over, setOver] = useState<FormOver>(start.discards ? 'discard' : null);
  const groups = useMemo(() => groupsOf(guests), [guests]);
  const waiting = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(editing);
  const save = useRef(onSave);
  useEffect(() => {
    save.current = onSave;
  }, [onSave]);
  useEffect(() => () => clearTimeout(waiting.current), []);

  const wrong = (now: GuestDraft) => errorsOf(t, countryName, now);
  const become = (next: Editing): GuestDraft => {
    latest.current = next;
    setEditing(next);

    return next.draft;
  };
  const put = (next: Partial<GuestDraft>): GuestDraft =>
    become({ ...latest.current, draft: { ...latest.current.draft, ...next } });
  const openOver = (next: FormOver) => {
    Keyboard.dismiss();
    setOver(next);
  };
  const send = () => {
    setOver(null);
    setOutcome({ was: null, asked: true });
    setSending(true);
    waiting.current = setTimeout(() => {
      const answer = save.current(latest.current.draft, latest.current.base);
      setSending(false);
      if (answer === 'saved') return;
      if (typeof answer === 'object') {
        become(reconciled(latest.current, answer.theirs));
        setChanged(true);
      }
      setOutcome({ was: typeof answer === 'object' ? 'changed' : answer, asked: true });
    }, ANSWERS_MS);
  };
  const { closeCompanion, ...people } = useCompanionEdit({
    starts: null,
    companions: draft.companions,
    put,
    onAsk: () => openOver('companionDiscard'),
  });
  const left = unchosen(editing);
  const cancel = () => {
    if (sending) return;
    if (sameGuest(draft, base) && left.length === 0) onClose();
    else openOver('discard');
  };

  return {
    start,
    draft,
    marked,
    groups,
    conflicts,
    /** How many fields are still to be chosen. */
    left: left.length,
    /** Somebody else’s change has been found since Edit opened. */
    changed,
    outcome: outcome.was,
    /** The press the notice at the top answers; nothing where the link opened on it. */
    answer: outcome.asked ? outcome : undefined,
    sending,
    over,
    firstName,
    ...people,
    typed: (next: Partial<GuestDraft>) => marked.typed(wrong(put(next))),
    pressed: (next: Partial<GuestDraft>) => marked.pressed(wrong(put(next))),
    leftField: (field: FormField) => marked.left(field, wrong(draft)),
    choose: (field: Compared, side: Side) =>
      marked.pressed(wrong(become(chose(latest.current, field, side)))),
    chooseRest: (side: Side) => marked.pressed(wrong(become(choseRest(latest.current, side)))),
    askAgain: (field: Compared) => marked.pressed(wrong(become(askedAgain(latest.current, field)))),
    save: () => {
      if (sending || left.length > 0) return;
      if (marked.refuse(wrong(draft))) return;
      Keyboard.dismiss();
      if (draft.fullName.trim() !== base.fullName && nameListed(guests, draft.fullName))
        setOver('duplicate');
      else send();
    },
    saveAnyway: send,
    open: openOver,
    close: () => setOver(null),
    dropCompanion: () => {
      setOver(null);
      closeCompanion();
    },
    cancel,
    leave: onClose,
    back: () => {
      if (over != null) setOver(null);
      else if (people.companion != null) people.cancelCompanion();
      else cancel();
    },
  };
}

export type EditForm = ReturnType<typeof useEditGuest>;
