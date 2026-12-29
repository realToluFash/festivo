import type { PickedPerson } from '@soirely/domain';
import { useFocusEffect } from 'expo-router';
import { Keyboard, StyleSheet, View } from 'react-native';
import { useCallback, useMemo, useRef, useState } from 'react';

import { useShell } from '../../components/settingsShell.ts';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { EventsShell } from '../events/Route.tsx';
import { type GuestDraft, type Sent, joined, newSubmission } from '../addGuest/guestFormRules.ts';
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
import type { Lands } from '../guestList/useLanding.ts';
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
  relisted,
  startVisit,
  useVisit,
  visitNow,
} from '../overviewStages/overviewStagesVisit.ts';
import { hiddenBehind } from '../layerHooks.ts';
import { AddedToast, LeaveAsk } from './AddingGuestsAsk.tsx';
import { AddGuestForm } from './AddingGuestsForm.tsx';
import { restIn, unsureIn, withRest, withUnsure } from './addingGuestsKept.ts';
import { fullAt, fullGuests, roomOf } from './addingGuestsNaming.ts';
import { OnList } from './AddingGuestsOnList.tsx';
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
import { type AddingStart, STARTS, type StateKey, type UnsureStart } from './addingGuestsStates.ts';
import type { Language, Say } from './addingGuestsWords.ts';
import { SpeechProvider, useSpeech } from './AddingGuestsSpeech.tsx';
import { type Answer, type Unsure, answeredAs, asked, without } from './addingGuestsUnsure.ts';
import { draftOf, useReview } from './useReview.ts';

const NOBODY: readonly Guest[] = [];
const FROM_THE_TOP: ListPlace = { choice: 'all', typed: '', pressed: new Map(), at: null };

export function AddingGuestsScreen({ state, language }: { state: StateKey; language: Language }) {
  const start = STARTS[state];
  const wedding = start.funmi ? withFunmi() : SORTED;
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
    <EventsShell looking={VIEWER_LOOKING}>{page}</EventsShell>
  ) : (
    <EventsShell>{page}</EventsShell>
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
        opens={() => ({ ...list, toast: null })}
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
  { text, held, ...start }: UnsureStart,
  at: number,
  guests: readonly Guest[],
): Unsure {
  const listed = listedOf(guests);
  const draft = draftOf(start.source, text, listed);
  const batch = batchOf(judged(draft.reading.rows, listed), `unsure.${at}`);

  return { ...start, batch, draft: held ? draft : null };
}

/** The list opens as it is, and any toast with it. */
function openedAt(
  t: Say,
  start: AddingStart,
  { draft, added }: FormStart,
  before: readonly Guest[],
): { seen: Seen; toast: string | null } {
  const { stage, member } = startOf(start.list, 'phone');
  const at = start.event === 'wedding' ? longListAt(stage, member) : fullAt(start.event);
  const { id } = at.told.event;
  const picked = start.picked ?? start.review;
  if (picked != null && picked.from > 0) {
    const { guests, rest, added: count } = savedBefore(before, picked);

    return {
      seen: startVisit(at, guests, (visit) => withRest(visit, id, rest)),
      toast: rest == null ? t('fromContacts.added', { count }) : null,
    };
  }
  if (start.unsure.length > 0) {
    const unsure = start.unsure.map((one, nth) => unsureOf(one, nth, before));

    return {
      seen: startVisit(at, before, (visit) => withUnsure(visit, id, unsure)),
      toast: null,
    };
  }
  if (added == null) return { seen: startVisit(at, before), toast: null };
  const sent = newSubmission(id, draft);

  return {
    seen: startVisit(at, before, (visit) => joined(t, visit, sent)),
    toast: added === 'told' ? toldOf(t, draft) : null,
  };
}

function toldOf(t: Say, { fullName, companions }: GuestDraft): string {
  return addedLine(t, fullName.trim(), companions.items.length);
}

function AddingPage({
  start: startsAs,
  form,
  opens,
}: Omit<AddingProps, 'language' | 'before'> & {
  opens: (t: Say, layout: Layout) => ListOpened & { toast: string | null };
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
  const [toast, setToast] = useState(first.toast);
  const [moved, setMoved] = useState(false);
  const [replacing, setReplacing] = useState<readonly PickedPerson[] | null>(null);
  const rest = restIn(visit, id);
  const unsure = unsureIn(visit, id);
  const [toLand, setToLand] = useState(rest != null && start.at === 'list');
  const [left, setLeft] = useState<string | null>(null);
  const listed = useMemo(() => listedOf(guests), [guests]);

  /** Added to: the list opens again from its top, on everybody, or on what is still to review. */
  const onAdded = useCallback(
    (next: Visit, words: string | null) => {
      keepVisit(next);
      keepPlace(id, FROM_THE_TOP);
      setToast(words);
      setAt('list');
      setList((was) => ({ id: was.id + 1, start: first.again(layout), filter: null }));
    },
    [id, first, layout],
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
  const onBatch = useCallback(
    (batch: Batch, part: Part | null) => {
      const count = batch.rows.length;
      const now = visitNow();
      const next = relisted(now, id, received(guestsIn(now, id) ?? NOBODY, batch));
      const more = part == null ? null : restAfter(part, count);
      setToLand(more != null);
      onAdded(
        part == null ? next : withRest(next, id, more),
        more == null ? t('fromContacts.added', { count }) : null,
      );
    },
    [id, onAdded, setToLand, t],
  );
  const onAnswer = useCallback(
    ({ batch, answers }: Unsure) => {
      const now = visitNow();
      const was = unsureIn(now, id);
      const answer = answers[0] ?? 'saved';
      const next = answeredAs(was, batch.key, answer, now.now ?? '');
      if (next === was) return;
      const told = withUnsure(now, id, next);
      if (answer !== 'saved') {
        keepVisit(told);

        return;
      }
      keepVisit(relisted(told, id, received(guestsIn(now, id) ?? NOBODY, batch)));
      setToast(t('fromContacts.added', { count: batch.rows.length }));
    },
    [id, t],
  );
  const onGuest = useCallback(
    (sent: Sent) => {
      onAdded(joined(t, visitNow(), sent), toldOf(t, sent.draft));
      setWriting(null);
    },
    [onAdded, t],
  );
  const unasked = useCallback(
    (): 'saved' | 'unsent' =>
      visitNow().events[id]?.told.offlineAsOf == null ? 'saved' : 'unsent',
    [id],
  );
  const { event } = (visit.events[id] ?? first.seen).told;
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

  const go = (next: typeof at) => {
    Keyboard.dismiss();
    setToast(null);
    setToLand(false);
    setMoved(true);
    setAt(next);
  };
  const pick = () => {
    Keyboard.dismiss();
    setToast(null);
    setToLand(false);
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
  const reviewAgain = ({ batch, draft }: Unsure) => {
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
  const leaveUnsure = () => {
    if (saving.at !== 'unconfirmed' || review == null) return;
    const { batch } = saving;
    const now = visitNow();
    const one: Unsure = {
      batch,
      source: review.source,
      sentAt: now.now ?? '',
      checkedAt: null,
      stands: 'unsure',
      draft: review,
      answers: ANSWERS,
    };
    setLeft(batch.key);
    keepVisit(withUnsure(now, id, [one, ...unsureIn(now, id)]));
  };
  const leave = () => {
    setAsking(false);
    leaveUnsure();
    if (part != null) letRestGo();
    reviewing.close();
    go(leftFor(how, from));
  };
  const askToLeave = () => {
    if (how === 'wait') return;
    Keyboard.dismiss();
    if (how === 'close') leave();
    else setAsking(true);
  };
  const numbers = all.find((one) => one.row.key === review?.numbersOf)?.row ?? null;
  const noRoom = saving.at === 'review' && saving.trouble === 'noRoom';
  const covered = picking || asking || replacing != null || numbers != null;
  const back = () => {
    if (picking) setPicking(false);
    else if (replacing != null) setReplacing(null);
    else if (asking) setAsking(false);
    else if (numbers != null) reviewing.onNumbers(null);
    else if (at === 'review' && noRoom) reviewing.onBack();
    else if (at === 'review') askToLeave();
    else toList();
  };
  useSystemBack(picking || replacing != null || (at !== 'list' && at !== 'form'), back);
  const onList = (lands: Lands) => (
    <OnList
      rest={rest}
      lands={toLand ? lands : null}
      unsure={unsure}
      left={left}
      onLeftRead={() => setLeft(null)}
      onLanded={() => setToLand(false)}
      onNext={reviewNext}
      onCheck={({ batch }) =>
        keepVisit(withUnsure(visitNow(), id, asked(unsureIn(visitNow(), id), batch.key)))
      }
      onAnswer={onAnswer}
      onAgain={reviewAgain}
      onAdd={({ batch }) => {
        keepVisit(withUnsure(visitNow(), id, without(unsure, batch.key)));
        write();
      }}
    />
  );

  return (
    <View style={styles.fill}>
      <View style={styles.fill} {...hiddenBehind(at !== 'list' || picking || replacing != null)}>
        <GuestSpeech language={language}>
          <Guests
            key={list.id}
            seen={first.seen}
            list={list.start}
            filter={list.filter}
            ways={{
              [WORDS.add]: write,
              [WORDS.fromContacts]: pick,
              [WORDS.paste]: paste,
            }}
            notices={rest == null && unsure.length === 0 ? null : onList}
          />
        </GuestSpeech>
      </View>
      {writing != null && (
        <AddGuestForm
          start={writing}
          event={id}
          named={event}
          guests={guests}
          unasked={unasked}
          refused={start.refused}
          covered={covered}
          away={at !== 'form'}
          arrives={moved}
          onAdded={onGuest}
          onLeft={toList}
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
          saved={part != null && part.from > 0}
          onKeep={() => setAsking(false)}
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
      {picking && (
        <PickerStandIn
          onCancel={() => setPicking(false)}
          onDone={() => onPicked(start.refused ? ONE_AT_A_TIME : SIX)}
        />
      )}
      {toast != null && at === 'list' && <AddedToast words={toast} onGone={() => setToast(null)} />}
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
