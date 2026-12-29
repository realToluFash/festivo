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
import { Guests } from '../guestPage/GuestPageScreen.tsx';
import { SpeechProvider as GuestSpeech } from '../guestPage/GuestPageSpeech.tsx';
import { VIEWER_LOOKING } from '../overviewStages/overviewStagesSample.ts';
import {
  type Seen,
  type Visit,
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
import { ChoosePeople, NumberSheet, PickerStandIn } from './AddingGuestsPicks.tsx';
import { Review } from './AddingGuestsReview.tsx';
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
  SIX_FIXED,
  withFunmi,
} from './addingGuestsSample.ts';
import { type AddingStart, STARTS, type StateKey } from './addingGuestsStates.ts';
import type { Language, Say } from './addingGuestsWords.ts';
import { SpeechProvider, useSpeech } from './AddingGuestsSpeech.tsx';
import { useReview } from './useReview.ts';

const NOBODY: readonly Guest[] = [];
const FROM_THE_TOP: ListPlace = { choice: 'all', typed: '', pressed: new Map(), at: null };

export function AddingGuestsScreen({ state, language }: { state: StateKey; language: Language }) {
  const start = STARTS[state];
  const before = start.list === 'empty' ? NOBODY : start.funmi ? withFunmi() : SORTED;

  return <Adding start={start} form={blank('blank')} before={before} language={language} />;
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

/** The save the link to 22 opens after: the five of the fixed six who are not on the list. */
function savedBefore(): Batch {
  const listed = listedOf(SORTED);

  return batchOf(judged(readContacts(SIX_FIXED, listed, PLACES).rows, listed), 'before');
}

/** The list opens as it is, and any toast with it. */
function openedAt(
  t: Say,
  start: AddingStart,
  { draft, added }: FormStart,
  before: readonly Guest[],
): { seen: Seen; toast: string | null } {
  const { stage, member } = startOf(start.list, 'phone');
  const at = longListAt(stage, member);
  if (start.added) {
    const batch = savedBefore();

    return {
      seen: startVisit(at, received(before, batch)),
      toast: t('fromContacts.added', { count: batch.rows.length }),
    };
  }
  if (added == null) return { seen: startVisit(at, before), toast: null };
  const sent = newSubmission(at.told.event.id, draft);

  return {
    seen: startVisit(at, before, (visit) => joined(t, visit, sent)),
    toast: added === 'told' ? toldOf(t, draft) : null,
  };
}

function toldOf(t: Say, { fullName, companions }: GuestDraft): string {
  return addedLine(t, fullName.trim(), companions.items.length);
}

/** What an event is begun as, and nothing done on it changes: another answer is another visit to it. */
function begunAs({ state, told }: Seen): string {
  return `${state} ${startFor(told).member}`;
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
  const listed = useMemo(() => listedOf(guests), [guests]);

  /** Added to: the list opens again from its top, on everybody. */
  const onAdded = useCallback(
    (next: Visit, words: string) => {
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
    (batch: Batch) => {
      const now = visitNow();
      const next = received(guestsIn(now, id) ?? NOBODY, batch);
      onAdded(relisted(now, id, next), t('fromContacts.added', { count: batch.rows.length }));
    },
    [id, onAdded, t],
  );
  const onGuest = useCallback(
    (sent: Sent) => {
      onAdded(joined(t, visitNow(), sent), toldOf(t, sent.draft));
      setWriting(null);
    },
    [onAdded, t],
  );
  const unasked = useCallback(
    (): Reply => (visitNow().events[id]?.told.offlineAsOf == null ? 'saved' : 'unsent'),
    [id],
  );
  const reviewing = useReview(start.review, listed, unasked, onBatch);
  const { review, saving, all, summary } = reviewing;

  const go = (next: typeof at) => {
    Keyboard.dismiss();
    setToast(null);
    setMoved(true);
    setAt(next);
  };
  const pick = () => {
    Keyboard.dismiss();
    setToast(null);
    setPicking(true);
  };
  const toReview = () => {
    if (at !== 'review') setFrom(at === 'form' ? 'form' : 'list');
    go('review');
  };
  const picked = () => {
    setPicking(false);
    reviewing.openPicked(start.refused ? ONE_AT_A_TIME : SIX);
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
  const how = leaving(saving, all.length);
  const leave = () => {
    setAsking(false);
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
  const covered = picking || asking || numbers != null;
  const back = () => {
    if (picking) setPicking(false);
    else if (asking) setAsking(false);
    else if (numbers != null) reviewing.onNumbers(null);
    else if (at === 'review') askToLeave();
    else toList();
  };
  useSystemBack(picking || (at !== 'list' && at !== 'form'), back);

  return (
    <View style={styles.fill}>
      <View style={styles.fill} {...hiddenBehind(at !== 'list' || picking)}>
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
          />
        </GuestSpeech>
      </View>
      {writing != null && (
        <AddGuestForm
          start={writing}
          event={id}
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
        <ChoosePeople
          covered={covered}
          arrives={moved}
          onCancel={toList}
          onReview={(people) => {
            reviewing.openPicked(people);
            toReview();
          }}
        />
      )}
      {at === 'review' && review != null && (
        <Review
          key={review.id}
          source={review.source}
          all={all}
          summary={summary}
          picked={review.reading.picked}
          lastKept={review.reading.lastKept}
          saving={saving}
          tried={review.tried}
          startAt={review.startAt}
          covered={covered}
          arrives={moved}
          onRow={reviewing.onRow}
          onRemove={reviewing.onRemove}
          onNumbers={reviewing.onNumbers}
          onTried={reviewing.onTried}
          onAdd={reviewing.onAdd}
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
          count={all.length}
          onKeep={() => setAsking(false)}
          onLeave={leave}
        />
      )}
      {picking && <PickerStandIn onCancel={() => setPicking(false)} onDone={picked} />}
      {toast != null && at === 'list' && <AddedToast words={toast} onGone={() => setToast(null)} />}
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
