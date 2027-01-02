import { type RefObject, useMemo, useState } from 'react';
import type { ViewInstance } from 'react-native';

import type { TextHandle } from '../../components/Text.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import type { SampleEvent } from '../events/EventsSample.ts';
import { type ListProps, PhoneList } from '../guestList/GuestListPhone.tsx';
import { ListSpeech } from '../guestList/GuestListSpeech.tsx';
import { GuestTable } from '../guestList/GuestListTable.tsx';
import {
  type Choice,
  type Found,
  type Guest,
  type Stage,
  byName,
  capabilitiesOf,
  countsOf,
  menuLines,
  notRepliedOf,
  pressedAfterNarrowing,
  reminderCount,
  sectionsOf,
  totalsOf,
  viewOf,
} from '../guestList/guestListRules.ts';
import { useFoot } from './WriteFrame.tsx';
import { useSpeech } from './WriteSpeech.tsx';
import type { Person } from './writeRules.ts';
import { GROUPS } from './writeSample.ts';

const STILL = { refreshing: false, onRefresh: () => undefined };

/** The event's own guests as the guest list's demo holds them, so both areas count the same people. */
function asGuest(person: Person): Guest {
  const { id, name, standing, group, companions } = person;

  return {
    id,
    name,
    reply: standing === 'notYetInvited' ? 'noReply' : standing,
    invited: standing !== 'notYetInvited',
    group: group == null ? null : GROUPS[group as keyof typeof GROUPS],
    allergies: [],
    needs: [],
    companions: Array.from({ length: companions }, (_, at) => ({
      id: `${id}.${at}`,
      name: null,
      allergies: [],
    })),
    changed: false,
  };
}

/** Guests beside Messages, in the guest list's own rows; its guests and its reminder are that demo's. */
export function GuestsTab({
  event,
  people,
  stage,
  titleRef,
  onElse,
}: {
  event: SampleEvent;
  people: readonly Person[];
  stage: Stage;
  titleRef: RefObject<TextHandle | null>;
  onElse: (what: string) => void;
}) {
  const layout = useShellLayout();
  const foot = useFoot();
  const { language } = useSpeech();
  const guests = useMemo(() => byName(people.map(asGuest)), [people]);
  const [choice, setChoice] = useState<Choice>('all');
  const [typed, setTyped] = useState('');
  const [resets, setResets] = useState(0);
  const [pressed, setPressed] = useState<ReadonlyMap<string, boolean>>(() => new Map());
  const caps = capabilitiesOf('manager', stage);
  const counts = useMemo(() => countsOf(guests), [guests]);
  const view = useMemo(() => viewOf(guests, choice, typed), [guests, choice, typed]);
  const narrow = () => {
    setPressed(pressedAfterNarrowing);
    setResets((times) => times + 1);
  };
  const props: ListProps = {
    event: layout === 'landscape' ? null : event,
    view,
    sections: sectionsOf(view),
    totals: totalsOf(guests),
    counts,
    lines: menuLines(counts),
    caps,
    stage,
    empty: false,
    contactsNote: undefined,
    pressed,
    inHand: null,
    reminder: reminderCount(view, counts, caps.sending),
    notReplied: notRepliedOf(view, guests),
    resets,
    menuStartsOpen: false,
    startAt: null,
    startAtEnd: false,
    onPlace: () => undefined,
    refreshing: false,
    pull: STILL,
    titleRef,
    returned: null,
    onChangedAgain: null,
    tapGoesOn: () => false,
    onTyped: (next) => {
      setTyped(next);
      narrow();
    },
    onChoice: (next) => {
      setChoice(next);
      narrow();
    },
    onFold: (row: Found, open: boolean) =>
      setPressed((was) => new Map(was).set(row.guest.id, open)),
    onOpen: (guest: Guest) => onElse(guest.name),
    onReminder: (_: RefObject<ViewInstance | null>) => onElse('A reminder'),
    onMakeLive: (_: RefObject<ViewInstance | null>) => onElse('Make live'),
    onElse,
  };

  return (
    <ListSpeech language={language}>
      {layout === 'phone' ? (
        <PhoneList props={props} beside={false} foot={foot} />
      ) : (
        <GuestTable props={props} upright={layout === 'portrait'} />
      )}
    </ListSpeech>
  );
}
