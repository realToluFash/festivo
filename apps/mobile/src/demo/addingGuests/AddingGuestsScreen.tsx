import type { PickedPerson } from '@soirely/domain';
import { useFocusEffect } from 'expo-router';
import { Keyboard, StyleSheet, View } from 'react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useReadOut } from '../../components/ReadOut.tsx';
import { useShell } from '../../components/settingsShell.ts';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { Behind } from '../Behind.tsx';
import { EventsShell } from '../events/Route.tsx';
import { type Sent, joined, newSubmission } from '../addGuest/guestFormRules.ts';
import { BEFORE } from '../addGuest/guestFormSample.ts';
import { type FormStart, startOf as blank } from '../addGuest/guestFormStates.ts';
import { addedLine } from '../addGuest/guestFormWords.ts';
import {
  type Choice,
  type Guest,
  type Layout,
  type ListPlace,
  type Start,
  startFor,
  startOf,
} from '../guestList/guestListRules.ts';
import { SORTED } from '../guestList/guestListSample.ts';
import { listWords } from '../guestList/guestListWords.ts';
import { longListAt } from '../guestList/longList.ts';
import { repeatedTap } from '../guestList/repeatedTap.ts';
import type { Lands } from '../guestList/useLanding.ts';
import type { Dismissing, Shows } from '../guestList/GuestListScreen.tsx';
import { Guests } from '../guestPage/GuestPageScreen.tsx';
import { SpeechProvider as GuestSpeech } from '../guestPage/GuestPageSpeech.tsx';
import { VIEWER_LOOKING } from '../overviewStages/overviewStagesSample.ts';
import {
  type Seen,
  type Visit,
  begunAs,
  guestsIn,
  keepPlace,
  keepVisit,
  placeIn,
  relisted,
  startVisit,
  useVisit,
  visitNow,
} from '../overviewStages/overviewStagesVisit.ts';
import { AddedToast, LeaveAsk } from './AddingGuestsAsk.tsx';
import { AddGuestForm } from './AddingGuestsForm.tsx';
import {
  laterOn,
  restIn,
  unreadIn,
  unsureIn,
  withRest,
  withUnread,
  withUnsure,
} from './addingGuestsKept.ts';
import { fullAt, fullGuests, roomOf } from './addingGuestsNaming.ts';
import { type Added, OnList, type OpensOn } from './AddingGuestsOnList.tsx';
import { ChoosePeople, NumberSheet, PickerStandIn } from './AddingGuestsPicks.tsx';
import {
  type Part,
  type Rest,
  peopleOf,
  restAfter,
  spanOf,
  waitingIn,
} from './addingGuestsRest.ts';
import { Review } from './AddingGuestsReview.tsx';
import { roomAfter } from './addingGuestsRoom.ts';
import {
  type Batch,
  type From,
  type Reply,
  batchOf,
  judged,
  leaving,
  leftFor,
  listedOf,
  readContacts,
  received,
} from './addingGuestsRules.ts';
import {
  ONE_AT_A_TIME,
  PASTED_SIX,
  PLACES,
  SIX,
  withAnother,
  withFunmi,
} from './addingGuestsSample.ts';
import {
  type AddingStart,
  STARTS,
  type StateKey,
  type UnsureGuestStart,
  type UnsureStart,
} from './addingGuestsStates.ts';
import { type Language, type Say, story } from './addingGuestsWords.ts';
import { SpeechProvider, useSpeech } from './AddingGuestsSpeech.tsx';
import {
  type Answer,
  type Asked,
  type Unsure,
  type UnsureBatch,
  afterLeaving,
  answeredAs,
  asked,
  keyOf,
  leftAt,
  turnedBy,
  without,
} from './addingGuestsUnsure.ts';
import { useCheckAnswers } from './useCheckAnswers.ts';
import { useLateAnswer } from './useLateAnswer.ts';
import { draftOf, useReview } from './useReview.ts';

const NOBODY: readonly Guest[] = [];
const FROM_THE_TOP: ListPlace = { choice: 'all', typed: '', pressed: new Map(), at: null };

export function AddingGuestsScreen({ state, language }: { state: StateKey; language: Language }) {
  const start = STARTS[state];
  const one = start.unsure.some((save) => 'draft' in save);
  const wedding = start.funmi ? withFunmi() : one ? BEFORE : SORTED;
  const before = start.event === 'wedding' ? wedding : fullGuests(start.event);

  return (
    <Adding
      start={start}
      form={blank('blank')}
      before={start.list === 'empty' ? NOBODY : before}
      language={language}
    />
  );
}

interface AddingProps {
  start: AddingStart;
  /** What Add guest opens on, where the link opens on it. */
  form: FormStart;
  before: readonly Guest[];
  language: Language;
}

/** The guest list with every way to add to it, whichever of them a link opens on. */
export function Adding({ start, form, before, language }: AddingProps) {
  const page = (
    <SpeechProvider language={language}>
      <AddingPage
        start={start}
        form={form}
        opens={(t, layout) => {
          const list = { ...startOf(start.list, layout), ...start.listStart };

          return {
            ...openedAt(t, start, form, before),
            list,
            filter: null,
            again: (now) => startOf('top', now),
            afresh: () => {
              openedAt(t, start, form, before);

              return list;
            },
          };
        }}
      />
    </SpeechProvider>
  );

  return start.list === 'view' ? (
    <EventsShell uplifted looking={VIEWER_LOOKING}>
      {page}
    </EventsShell>
  ) : (
    <EventsShell uplifted>{page}</EventsShell>
  );
}

export interface ListOpened {
  seen: Seen;
  list: Start;
  filter: Choice | null;
  /** How the list opens once somebody is added, the way the device is then held. */
  again: (layout: Layout) => Start;
  /** Begins the visit again at this event, where another demo's has taken its place, and says how the list then opens. */
  afresh: () => Start;
}

/** Any other demo's list, with the same ways to add to it. */
export function AddingTo({ language, ...list }: ListOpened & { language: Language }) {
  return (
    <SpeechProvider language={language}>
      <AddingPage
        start={STARTS.top}
        form={blank('blank')}
        opens={() => ({ ...list, toast: null, added: null })}
      />
    </SpeechProvider>
  );
}

/** What asking about a save comes back with here: nothing the first time, then that it was made. */
const ANSWERS: readonly Answer[] = ['unknown', 'saved'];

/** Everybody a link's own pick has added before it opens, a review at a time, and what is left of the pick. */
function savedBefore(before: readonly Guest[], { people, from }: Part) {
  let guests = before;
  let last: { added: number; rest: Rest | null } = { added: 0, rest: null };
  for (let at = 0; at < from; at = spanOf({ people, from: at }).end) {
    const part = { people, from: at };
    const listed = listedOf(guests);
    const { rows } = readContacts(peopleOf(part), listed, PLACES);
    const batch = batchOf(judged(rows, listed), `before.${at}`);
    guests = received(guests, batch);
    last = { added: batch.rows.length, rest: restAfter(part, batch.rows.length) };
  }

  return { guests, ...last };
}

function unsureOf(
  save: UnsureStart | UnsureGuestStart,
  at: number,
  id: string,
  guests: readonly Guest[],
): Unsure {
  if ('draft' in save) {
    const { draft, reopened, ...asked } = save;

    return { ...asked, sent: newSubmission(id, draft), named: reopened !== true };
  }
  const { text, people, held, ...start } = save;
  const listed = listedOf(guests);
  const draft = draftOf(start.source, text, listed, people);
  const batch = batchOf(judged(draft.reading.rows, listed), `unsure.${at}`);

  return { ...start, batch, draft: held ? draft : null };
}

function addedOf({ key, draft: { fullName, companions } }: Sent): Added {
  return { guest: key, name: fullName.trim(), companions: companions.items.length };
}

/** A page over Guests leaves it as another tab does: what had only to be dismissed is gone on the way back. */
function withoutPast(visit: Visit, event: string): Visit {
  return withUnsure(visit, event, afterLeaving(unsureIn(visit, event)));
}

interface Opened {
  seen: Seen;
  toast: string | null;
  added: Added | null;
}

function openedAt(
  t: Say,
  start: AddingStart,
  { draft, added, left, reopened }: FormStart,
  before: readonly Guest[],
): Opened {
  const { stage, member, offlineAsOf } = startOf(start.list, 'phone');
  const own =
    start.event === 'wedding' ? longListAt(stage, member, offlineAsOf) : fullAt(start.event);
  const { id } = own.told.event;
  const now = start.now ?? own.told.now;
  const event = { ...own.told.event, ...(start.timeZone && { timeZone: start.timeZone }) };
  const at = { ...own, told: { ...own.told, now, event } };
  const picked = start.picked ?? start.review;
  if (picked != null && picked.from > 0) {
    const { guests, rest, added: count } = savedBefore(before, picked);

    return {
      seen: startVisit(at, guests, (visit) => withRest(visit, id, rest)),
      toast: rest == null ? t('fromContacts.added', { count }) : null,
      added: null,
    };
  }
  if (start.unsure.length > 0) {
    const sent = start.unsure.map((one, nth) => unsureOf(one, nth, id, before));
    const unsure = turnedBy(sent, now);

    return {
      seen: startVisit(at, before, (visit) => withUnsure(visit, id, unsure)),
      toast: null,
      added: null,
    };
  }
  const sent = newSubmission(id, draft);
  const after = (visit: Visit) => {
    if (left != null)
      return withUnsure(visit, id, turnedBy([{ ...left, sent, named: !reopened }], now));

    return added == null ? visit : joined(t, visit, sent);
  };

  return {
    seen: startVisit(at, before, after),
    toast: null,
    added: added === 'told' ? addedOf(sent) : null,
  };
}

function AddingPage({
  start: startsAs,
  form,
  opens,
}: Omit<AddingProps, 'language' | 'before'> & {
  opens: (t: Say, layout: Layout) => ListOpened & Opened;
}) {
  const { layout } = useShell();
  const { language, t } = useSpeech();
  const { WORDS } = listWords(language);
  const [start] = useState(startsAs);
  const [first] = useState(() => opens(t, layout));
  const { id } = first.seen.told.event;
  const visit = useVisit();
  const guests = guestsIn(visit, id) ?? NOBODY;
  const [list, setList] = useState({ id: 0, start: first.list, filter: first.filter });
  const [at, setAt] = useState(start.at);
  const [writing, setWriting] = useState(start.at === 'form' ? form : null);
  const [from, setFrom] = useState<From>('list');
  const [picking, setPicking] = useState(start.picking || start.review?.over === 'picker');
  const [asking, setAsking] = useState(start.review?.over === 'leave');
  const [tap] = useState(repeatedTap);
  const answeredWhileAsked = useRef(false);
  const [toast, setToast] = useState(first.toast);
  const [added, setAdded] = useState(first.added);
  const [moved, setMoved] = useState(false);
  const [replacing, setReplacing] = useState<readonly PickedPerson[] | null>(null);
  const rest = restIn(visit, id);
  const [pageOver, setPageOver] = useState(false);
  const kept = unsureIn(visit, id);
  const unsure = pageOver ? afterLeaving(kept) : kept;
  const [opensOn, setOpensOn] = useState<OpensOn | null>(
    rest != null && start.at === 'list' ? 'rest' : null,
  );
  const [left, setLeft] = useState<string | null>(null);
  const [next, setNext] = useState<{ save: string } | null>(null);
  const listed = useMemo(() => listedOf(guests), [guests]);

  useReadOut(added == null ? null : addedLine(t, added.name, added.companions), { answer: added });

  const reopen = useCallback(
    (next: Visit, place: Partial<ListPlace>, on: OpensOn | null) => {
      keepVisit(withoutPast(next, id));
      keepPlace(id, { ...(placeIn(next, id) ?? FROM_THE_TOP), ...place, at: null });
      setOpensOn(on);
      setAt('list');
      setList((was) => ({ id: was.id + 1, start: first.again(layout), filter: null }));
    },
    [id, first, layout, setOpensOn],
  );
  const drawnAs = useRef(begunAs(first.seen));
  useFocusEffect(
    useCallback(() => {
      const left = visitNow().events[id];
      if (left == null || begunAs(left) !== drawnAs.current) {
        const { largerText } = first.list;
        const opensOn = left == null ? first.afresh() : { ...startFor(left.told), largerText };
        drawnAs.current = begunAs(left ?? first.seen);
        setList((was) => ({ id: was.id + 1, start: opensOn, filter: first.filter }));
      }
      // A link begins a visit as it is drawn and tells nobody, so the pages are told here.
      keepVisit({ ...visitNow() });
    }, [id, first]),
  );
  useFocusEffect(useCallback(() => () => setAdded(null), []));
  const drawnUnsure = useRef(kept);
  useEffect(() => {
    drawnUnsure.current = kept;
  });
  useEffect(() => {
    if (pageOver) keepVisit(withUnsure(visitNow(), id, afterLeaving(kept)));
  }, [id, kept, pageOver]);
  useFocusEffect(
    useCallback(
      () => () => {
        const now = visitNow();
        // Another link may have begun its own visit already, with saves this list never had.
        if (unsureIn(now, id) !== drawnUnsure.current) return;
        keepVisit(withoutPast(now, id));
      },
      [id],
    ),
  );
  useFocusEffect(
    useCallback(() => {
      const from = visitNow().now ?? '';
      const waits = start.passes
        .filter(({ now }) => now > from)
        .map(({ after, now }) => setTimeout(() => keepVisit(laterOn(visitNow(), id, now)), after));

      return () => {
        for (const wait of waits) clearTimeout(wait);
      };
    }, [id, start]),
  );
  const onBatch = useCallback(
    (batch: Batch, part: Part | null) => {
      const count = batch.rows.length;
      const now = visitNow();
      const next = relisted(now, id, received(guestsIn(now, id) ?? NOBODY, batch));
      const more = part == null ? null : restAfter(part, count);
      reopen(
        part == null ? next : withRest(next, id, more),
        FROM_THE_TOP,
        more == null ? null : 'rest',
      );
      setLeft(null);
      setToast(more == null ? t('fromContacts.added', { count }) : null);
    },
    [id, reopen, setLeft, t],
  );
  const onRead = useCallback(() => {
    const found = unreadIn(visitNow(), id);
    if (found.length === 0) return;
    keepVisit(withUnread(visitNow(), id, []));
    for (const one of found) {
      const now = visitNow();
      keepVisit(
        'sent' in one
          ? joined(t, now, one.sent)
          : relisted(now, id, received(guestsIn(now, id) ?? NOBODY, one.batch)),
      );
    }
  }, [id, t]);
  const onAnswer = useCallback(
    (one: Unsure, answer: Answer) => {
      const now = visitNow();
      const was = unsureIn(now, id);
      const next = answeredAs(was, keyOf(one), answer, now.now ?? '');
      if (next === was) {
        if (answer === 'saved') keepVisit(withUnread(now, id, [...unreadIn(now, id), one]));

        return;
      }
      const told = withUnsure(now, id, next);
      if (answer !== 'saved') {
        keepVisit(told);

        return;
      }
      if ('sent' in one) {
        keepVisit(joined(t, told, one.sent));
        setAdded(addedOf(one.sent));

        return;
      }
      keepVisit(relisted(told, id, received(guestsIn(now, id) ?? NOBODY, one.batch)));
      setToast(t('fromContacts.added', { count: one.batch.rows.length }));
    },
    [id, t],
  );
  /** The search and the filter stay as they were: the notice's own action knows how to reach the row. */
  const onGuest = useCallback(
    (sent: Sent) => {
      reopen(joined(t, visitNow(), sent), {}, 'added');
      setLeft(null);
      setToast(null);
      setAdded(addedOf(sent));
      setWriting(null);
    },
    [reopen, setLeft, t],
  );
  const unasked = useCallback(
    (): 'saved' | 'unsent' =>
      visitNow().events[id]?.told.offlineAsOf == null ? 'saved' : 'unsent',
    [id],
  );
  const { event, now } = (visit.events[id] ?? first.seen).told;
  const room = useMemo(() => roomOf(event, guests), [event, guests]);
  const toTake = useRef(start.taken);
  const replyTo = useCallback(
    ({ rows }: Batch): Reply => {
      const reply = unasked();
      if (toTake.current) {
        toTake.current = false;
        const now = visitNow();
        keepVisit(relisted(now, id, withAnother(guestsIn(now, id) ?? NOBODY)));
      }
      const room = roomOf(event, guestsIn(visitNow(), id) ?? NOBODY);
      const people = rows.reduce((sum, row) => sum + 1 + row.places, 0);

      return reply === 'saved' && roomAfter(room, people)?.over === true ? 'noRoom' : reply;
    },
    [event, id, unasked],
  );
  const reviewing = useReview(start.review, listed, replyTo, onBatch);
  const { review, saving, all, summary } = reviewing;
  const onLeftConfirmed = (batch: Batch) => {
    const now = visitNow();
    const all = unsureIn(now, id);
    const one = all.find((save) => 'batch' in save && save.batch === batch);
    if (one == null) return;
    keepVisit(withUnsure(now, id, asked(all, batch.key)));
    onAnswer(one, 'saved');
  };
  useCheckAnswers(id, onAnswer);
  useLateAnswer(
    start.review?.late ?? null,
    saving.at === 'unconfirmed' ? saving.batch : null,
    (batch) => {
      if (saving.at === 'review' || saving.batch !== batch) onLeftConfirmed(batch);
      else if (asking) answeredWhileAsked.current = true;
      else reviewing.onConfirmed();
    },
  );

  /** What a save came to is said on the list, so away from it the words wait. */
  const clearToast = () => {
    if (at === 'list') setToast(null);
  };
  const go = (next: typeof at) => {
    Keyboard.dismiss();
    keepVisit(withoutPast(visitNow(), id));
    clearToast();
    setOpensOn(null);
    setMoved(true);
    setAt(next);
  };
  const pick = () => {
    Keyboard.dismiss();
    clearToast();
    setOpensOn(null);
    setPicking(true);
  };
  const toReview = () => {
    if (at !== 'review') setFrom(at === 'form' ? 'form' : 'list');
    go('review');
  };
  const part = at === 'review' ? (review?.part ?? null) : null;
  const waiting = at === 'review' ? (part == null ? 0 : spanOf(part).after) : waitingIn(rest);
  const letRestGo = () => keepVisit(withRest(visitNow(), id, null));
  const openPicked = (people: readonly PickedPerson[]) => {
    letRestGo();
    reviewing.openPicked(people);
    toReview();
  };
  /** A new pick takes the place of one still waiting for its review, which is asked about first. */
  const onPicked = (people: readonly PickedPerson[]) => {
    setPicking(false);
    if (waiting > 0) setReplacing(people);
    else openPicked(people);
  };
  const reviewNext = () => {
    if (rest == null) return;
    reviewing.openPicked(rest.people, rest.from);
    toReview();
  };
  const reviewAgain = ({ batch, draft }: UnsureBatch) => {
    if (draft == null) return;
    keepVisit(withUnsure(visitNow(), id, without(unsure, batch.key)));
    reviewing.openAgain(draft);
    toReview();
  };
  const paste = () => {
    reviewing.openPasted(PASTED_SIX);
    toReview();
  };
  const write = () => {
    setWriting((was) => was ?? blank('blank'));
    go('form');
  };
  const toList = () => {
    setWriting(null);
    go('list');
  };
  const how = leaving(saving, all.length + waiting);
  /** The save goes with the list from here: whoever left it can still ask what came of it. */
  const leaveUnsure = (of: (now: Asked) => Unsure) => {
    const now = visitNow();
    const one = of({
      sentAt: now.now ?? '',
      checkedAt: null,
      stands: 'unsure',
      answers: ANSWERS,
    });
    setLeft(keyOf(one));
    reopen(withUnsure(now, id, [one, ...unsureIn(now, id)]), {}, 'left');
  };
  const leaveForm = (sent: Sent | null) => {
    toList();
    if (sent != null) leaveUnsure((now) => ({ ...now, sent, named: true }));
  };
  /** A choice about a save nobody confirmed is made once: the rest of a repeated tap reaches nothing in the question as it opens, nor behind it as it goes. */
  const chosen = () => {
    if (tap.goesOn()) return null;
    if (how === 'unconfirmed') tap.began();
    const saved = answeredWhileAsked.current;
    answeredWhileAsked.current = false;
    setAsking(false);

    return { saved };
  };
  const keepReviewing = () => {
    if (chosen()?.saved === true) reviewing.onConfirmed();
  };
  const leave = () => {
    const choice = chosen();
    if (choice == null) return;
    if (part != null) letRestGo();
    reviewing.close();
    go(leftFor(how, from));
    if (saving.at !== 'unconfirmed' || review == null) return;
    const { batch } = saving;
    if (choice.saved) onBatch(batch, null);
    else leaveUnsure((now) => ({ ...now, batch, source: review.source, draft: review }));
  };
  const askToLeave = () => {
    if (how === 'wait' || tap.goesOn()) return;
    Keyboard.dismiss();
    if (how === 'unconfirmed') tap.began();
    if (how === 'close') leave();
    else setAsking(true);
  };
  const numbers = all.find((one) => one.row.key === review?.numbersOf)?.row ?? null;
  const noRoom = saving.at === 'review' && saving.trouble === 'noRoom';
  const listCovered = at !== 'list' || picking || replacing != null;
  const covered = picking || asking || replacing != null || numbers != null;
  const choosesHere = start.readsContacts && !start.refused;
  const back = () => {
    if (picking) setPicking(false);
    else if (replacing != null) setReplacing(null);
    else if (asking) keepReviewing();
    else if (numbers != null) reviewing.onNumbers(null);
    else if (at === 'review' && noRoom) reviewing.onBack();
    else if (at === 'review') askToLeave();
    else toList();
  };
  useSystemBack(picking || replacing != null || (at !== 'list' && at !== 'form'), back);
  const onDismiss = (one: Unsure, { onMoved, toHeading }: Dismissing) => {
    const now = visitNow();
    const was = unsureIn(now, id);
    const save = leftAt(was, keyOf(one));
    onMoved();
    keepVisit(withUnsure(now, id, without(was, keyOf(one))));
    setNext(save == null ? null : { save });
    if (save == null) toHeading();
  };
  const onList = (lands: Lands, shows: Shows, dismissing: Dismissing) => (
    <OnList
      added={added}
      rest={rest}
      lands={lands}
      opensOn={opensOn}
      unsure={unsure}
      readAt={{ now, timeZone: event.timeZone }}
      empty={guests.length === 0}
      left={left}
      onLeftRead={() => setLeft(null)}
      dismissing={dismissing}
      next={next}
      onDismiss={(one) => onDismiss(one, dismissing)}
      onLanded={() => setOpensOn(null)}
      onShow={({ guest }) => {
        setAdded(null);
        shows(guest);
      }}
      onNext={reviewNext}
      onCheck={(one) =>
        keepVisit(withUnsure(visitNow(), id, asked(unsureIn(visitNow(), id), keyOf(one))))
      }
      onAgain={reviewAgain}
      onAdd={(one) => {
        keepVisit(withUnsure(visitNow(), id, without(unsure, keyOf(one))));
        write();
      }}
    />
  );

  return (
    <View style={styles.fill} onStartShouldSetResponderCapture={tap.goesOn}>
      <Behind covered={listCovered} style={styles.fill}>
        <GuestSpeech language={language}>
          <Guests
            key={list.id}
            seen={first.seen}
            list={list.start}
            filter={list.filter}
            covered={listCovered}
            onPageOver={setPageOver}
            onRead={onRead}
            ways={{
              [WORDS.add]: write,
              [WORDS.fromContacts]: pick,
              [WORDS.paste]: paste,
            }}
            contactsNote={start.readsContacts ? story(t, 'readsContacts') : undefined}
            notices={added == null && rest == null && unsure.length === 0 ? null : onList}
          />
        </GuestSpeech>
      </Behind>
      {writing != null && (
        <AddGuestForm
          start={writing}
          event={id}
          named={event}
          guests={guests}
          unasked={unasked}
          readsContacts={start.readsContacts}
          refused={start.refused}
          covered={covered}
          away={at !== 'form'}
          arrives={moved}
          onAdded={onGuest}
          onLeft={leaveForm}
          onContacts={pick}
          onPaste={paste}
        />
      )}
      {at === 'choose' && (
        <ChoosePeople covered={covered} arrives={moved} onCancel={toList} onReview={onPicked} />
      )}
      {at === 'review' && review != null && (
        <Review
          key={review.id}
          source={review.source}
          event={layout === 'landscape' ? undefined : event}
          all={all}
          summary={summary}
          part={review.part}
          lastKept={review.reading.lastKept}
          room={room}
          saving={saving}
          tried={review.tried}
          gone={review.gone}
          startAt={review.startAt}
          covered={covered}
          arrives={moved}
          onRow={reviewing.onRow}
          onRemove={reviewing.onRemove}
          onUndo={reviewing.onUndo}
          onNumbers={reviewing.onNumbers}
          onTried={reviewing.onTried}
          onAdd={reviewing.onAdd}
          onBack={reviewing.onBack}
          onCancel={askToLeave}
          onLeave={askToLeave}
          onPickAgain={pick}
        />
      )}
      {numbers != null && review != null && (
        <NumberSheet
          row={numbers}
          source={review.source}
          startsAt={review.ticked}
          onUse={(chosen) => reviewing.onUse(numbers, chosen)}
          onClose={() => reviewing.onNumbers(null)}
        />
      )}
      {asking && review != null && (how === 'discard' || how === 'unconfirmed') && (
        <LeaveAsk
          leaving={how}
          source={review.source}
          count={all.length + waiting}
          waiting={waiting}
          saved={part != null && part.from > 0}
          onKeep={keepReviewing}
          onLeave={leave}
        />
      )}
      {replacing != null && (
        <LeaveAsk
          leaving="discard"
          source="contacts"
          count={waiting}
          saved={rest != null}
          onKeep={() => setReplacing(null)}
          onLeave={() => {
            setReplacing(null);
            openPicked(replacing);
          }}
        />
      )}
      {picking && choosesHere && (
        <ChoosePeople
          covered={false}
          arrives
          onCancel={() => setPicking(false)}
          onReview={onPicked}
        />
      )}
      {picking && !choosesHere && (
        <PickerStandIn
          gives={start.refused ? 'one' : 'many'}
          onCancel={() => setPicking(false)}
          onDone={() => onPicked(start.refused ? ONE_AT_A_TIME : SIX)}
        />
      )}
      {toast != null && at === 'list' && <AddedToast words={toast} onGone={() => setToast(null)} />}
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
