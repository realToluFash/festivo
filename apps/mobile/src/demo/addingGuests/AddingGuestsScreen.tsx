import { Keyboard, StyleSheet, View } from 'react-native';
import { useCallback, useMemo, useState } from 'react';

import { useShell } from '../../components/settingsShell.ts';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { EventsShell } from '../events/Route.tsx';
import { GuestListPage } from '../guestList/GuestListScreen.tsx';
import { type Guest, byName, startOf } from '../guestList/guestListRules.ts';
import { SORTED } from '../guestList/guestListSample.ts';
import { listWords } from '../guestList/guestListWords.ts';
import { VIEWER_LOOKING } from '../overviewStages/overviewStagesSample.ts';
import { hiddenBehind } from '../layerHooks.ts';
import { AddedToast, LeaveAsk } from './AddingGuestsAsk.tsx';
import { AddGuestForm } from './AddingGuestsForm.tsx';
import { ChoosePeople, NumberSheet, PickerStandIn } from './AddingGuestsPicks.tsx';
import { Review } from './AddingGuestsReview.tsx';
import {
  type Batch,
  type From,
  type Ledger,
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
import { STARTS, type StateKey } from './addingGuestsStates.ts';
import type { Language } from './addingGuestsWords.ts';
import { SpeechProvider, useSpeech } from './AddingGuestsSpeech.tsx';
import { useReview } from './useReview.ts';

export function AddingGuestsScreen({ state, language }: { state: StateKey; language: Language }) {
  const page = (
    <SpeechProvider language={language}>
      <Adding state={state} />
    </SpeechProvider>
  );

  return STARTS[state].list === 'view' ? (
    <EventsShell looking={VIEWER_LOOKING}>{page}</EventsShell>
  ) : (
    <EventsShell>{page}</EventsShell>
  );
}

/** The save the link to 22 opens after: the five of the fixed six who are not on the list. */
function savedBefore(added: boolean): Ledger {
  if (!added) return new Map();
  const listed = listedOf(SORTED);

  return received(
    new Map(),
    batchOf(judged(readContacts(SIX_FIXED, listed, PLACES).rows, listed), 'before'),
  );
}

function Adding({ state }: { state: StateKey }) {
  const { layout } = useShell();
  const { language } = useSpeech();
  const { WORDS } = listWords(language);
  const [start] = useState(() => STARTS[state]);
  const [list, setList] = useState(() => ({
    id: 0,
    start: { ...startOf(start.list, layout), ...start.listStart },
  }));
  const [ledger, setLedger] = useState<Ledger>(() => savedBefore(start.added));
  const [at, setAt] = useState(start.at);
  const [writing, setWriting] = useState(start.at === 'form');
  const [from, setFrom] = useState<From>('list');
  const [picking, setPicking] = useState(start.picking || start.review?.over === 'picker');
  const [asking, setAsking] = useState(start.review?.over === 'leave');
  const [added, setAdded] = useState(() => ledger.get('before')?.length ?? null);
  const [moved, setMoved] = useState(false);

  const guests = useMemo<readonly Guest[]>(() => {
    const before = start.list === 'empty' ? [] : start.funmi ? withFunmi() : SORTED;

    return byName([...before, ...[...ledger.values()].flat()]);
  }, [start, ledger]);
  const listed = useMemo(() => listedOf(guests), [guests]);
  const onSaved = useCallback(
    (batch: Batch) => {
      setLedger((was) => received(was, batch));
      setAdded(batch.rows.length);
      setAt('list');
      setList((was) => ({ id: was.id + 1, start: startOf('top', layout) }));
    },
    [layout],
  );
  const reviewing = useReview(start.review, listed, onSaved);
  const { review, saving, all, summary } = reviewing;

  const go = (next: typeof at) => {
    Keyboard.dismiss();
    setAdded(null);
    setMoved(true);
    setAt(next);
  };
  const pick = () => {
    Keyboard.dismiss();
    setAdded(null);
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
    setWriting(true);
    go('form');
  };
  const toList = () => {
    setWriting(false);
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
  useSystemBack(at !== 'list' || picking, back);

  return (
    <View style={styles.fill}>
      <View style={styles.fill} {...hiddenBehind(at !== 'list' || picking)}>
        <GuestListPage
          key={list.id}
          within={{
            start: list.start,
            language,
            guests,
            ways: {
              [WORDS.add]: write,
              [WORDS.fromContacts]: pick,
              [WORDS.paste]: paste,
            },
          }}
        />
      </View>
      {writing && (
        <AddGuestForm
          refused={start.refused}
          covered={covered}
          away={at !== 'form'}
          arrives={moved}
          onCancel={toList}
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
      {added != null && at === 'list' && <AddedToast count={added} onGone={() => setAdded(null)} />}
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
