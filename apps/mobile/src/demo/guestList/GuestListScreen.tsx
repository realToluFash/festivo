import { type RefObject, useCallback, useMemo, useRef, useState } from 'react';
import { Keyboard, StyleSheet, View, type ViewInstance, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { ScreenReaderTarget } from '../../components/screenReaderFocus.ts';
import { useShell } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import type { Reach } from '../events/MakeLive.ts';
import { MakeLiveAsk, useMakeLive } from '../events/MakeLiveAsk.tsx';
import { EventsShell } from '../events/Route.tsx';
import { Grown } from '../overviewStages/StageMarks.tsx';
import { largerTextGrowth } from '../overviewStages/overviewStagesRules.ts';
import { TOLD, VIEWER_LOOKING, shownSample } from '../overviewStages/overviewStagesSample.ts';
import { GuestListFrame, phoneFoot } from './GuestListFrame.tsx';
import { GuestStandIn, MessageStandIn } from './GuestListGuest.tsx';
import { type InHand, type ListProps, PhoneList } from './GuestListPhone.tsx';
import { GuestTable } from './GuestListTable.tsx';
import {
  type Choice,
  type Companion,
  type Found,
  type Guest,
  type Stage,
  type StateKey,
  capabilitiesOf,
  countsOf,
  menuLines,
  pressedAfterNarrowing,
  reminderCount,
  rowAt,
  sectionsOf,
  startOf,
  totalsOf,
  viewOf,
} from './guestListRules.ts';
import { SORTED, SORTED_DRAFT, named } from './guestListSample.ts';
import { WORDS } from './guestListWords.ts';

const NOBODY: readonly Guest[] = [];
const ROWS_ABOVE = 3;

/** Making live sends nothing here: the offer to send invitations is Make live's own, and not this list's. */
const SENDS_NOTHING: Reach = {
  guests: 0,
  unreachable: 0,
  texts: [],
  balance: 0,
  maySend: false,
  whatsApp: [],
};

const TOLD_AT: Record<Stage, keyof typeof TOLD> = {
  planning: 'planning',
  draft: 'setup',
  day: 'day',
};

export function GuestListScreen({ state }: { state: StateKey }) {
  const page = <Page state={state} />;

  return state === 'view' ? (
    <EventsShell looking={VIEWER_LOOKING}>{page}</EventsShell>
  ) : (
    <EventsShell>{page}</EventsShell>
  );
}

function Page({ state }: { state: StateKey }) {
  const { layout, tell } = useShell();
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const [start] = useState(() => startOf(state, layout));
  const guests = start.empty ? NOBODY : start.stage === 'draft' ? SORTED_DRAFT : SORTED;
  const [stage, setStage] = useState(start.stage);
  const [choice, setChoice] = useState(start.choice);
  const [typed, setTyped] = useState(start.typed);
  const [offlineAsOf, setOfflineAsOf] = useState(start.offlineAsOf);
  const [resets, setResets] = useState(0);
  const [pressed, setPressed] = useState<ReadonlyMap<string, boolean>>(
    () => new Map(start.opened.map((name) => [named(name, guests)?.id ?? '', true])),
  );
  const [inHand, setInHand] = useState<InHand | null>(() => {
    const guest = start.guest == null ? null : named(start.guest, guests);
    if (guest == null) return null;
    const companion = guest.companions.find((one) => one.name === start.companion);

    return { guest: guest.id, companion: companion?.id ?? null };
  });
  const [message, setMessage] = useState(false);
  const messageOpener = useRef<ViewInstance | null>(null);
  const askOpener = useRef<ViewInstance | null>(null);

  const caps = useMemo(() => capabilitiesOf(start.member, stage), [start.member, stage]);
  const totals = useMemo(() => totalsOf(guests), [guests]);
  const counts = useMemo(() => countsOf(guests), [guests]);
  const lines = useMemo(() => menuLines(counts), [counts]);
  const view = useMemo(() => viewOf(guests, choice, typed), [guests, choice, typed]);
  const sections = useMemo(() => sectionsOf(view), [view]);
  const reminder = reminderCount(view, counts, caps.sending);
  const [startView] = useState(view);
  const startAt = rowAt(startView, start.at);
  const [besideStart, setBesideStart] = useState(startAt);
  const shown = useMemo(() => shownSample(TOLD[TOLD_AT[stage]]), [stage]);
  const now = useMemo(() => new Date(TOLD[TOLD_AT[stage]].now), [stage]);
  const live = useMakeLive(null, SENDS_NOTHING, () => {
    setStage('planning');
    tell(WORDS.madeLive);
  });

  const onElse = useCallback((what: string) => tell(`${what} is not part of this demo.`), [tell]);
  const narrow = () => {
    setPressed(pressedAfterNarrowing);
    setResets((times) => times + 1);
  };
  const open = guests.find((guest) => guest.id === inHand?.guest) ?? null;
  const close = () => setInHand(null);

  const props: ListProps = {
    view,
    sections,
    totals,
    counts,
    lines,
    caps,
    stage,
    empty: start.empty,
    pressed,
    inHand,
    reminder,
    resets,
    menuStartsOpen: start.menuOpen,
    startAt,
    startAtEnd: start.atEnd,
    onTyped: (next: string) => {
      setTyped(next);
      narrow();
    },
    onChoice: (next: Choice) => {
      setChoice(next);
      narrow();
    },
    onClear: () => {
      setTyped('');
      setChoice('all');
      narrow();
    },
    onFold: (row: Found, opened: boolean) =>
      setPressed((was) => new Map(was).set(row.guest.id, opened)),
    onOpen: (guest: Guest, companion: Companion | null) => {
      Keyboard.dismiss();
      if (inHand == null) setBesideStart(null);
      setInHand({ guest: guest.id, companion: companion?.id ?? null });
    },
    onReminder: (opener: RefObject<ViewInstance | null>) => {
      messageOpener.current = opener.current;
      setMessage(true);
    },
    onMakeLive: (opener: RefObject<ViewInstance | null>) => {
      askOpener.current = opener.current;
      live.open(false);
    },
    onElse,
  };

  const phone = layout === 'phone';
  const beside = layout === 'landscape' && open != null;
  const foot = phone ? phoneFoot(insets.bottom) : tokens.space6xl;
  const besideAt =
    open == null
      ? null
      : Math.max(0, view.rows.findIndex((row) => row.guest === open) - ROWS_ABOVE);

  return (
    <Grown.Provider value={start.largerText ? largerTextGrowth(fontScale) : 1}>
      <GuestListFrame
        layout={layout}
        shown={shown}
        now={now}
        offlineAsOf={offlineAsOf}
        backToList={open != null && layout !== 'landscape' ? close : null}
        onAdd={
          caps.adds && !(open != null && layout === 'portrait') ? () => onElse(WORDS.add) : null
        }
        onRetry={() => setOfflineAsOf(null)}
        onElse={onElse}
      >
        <View
          style={open == null ? styles.grow : styles.behind}
          pointerEvents={open == null ? 'auto' : 'none'}
          accessibilityElementsHidden={open != null}
          importantForAccessibility={open == null ? 'auto' : 'no-hide-descendants'}
        >
          {phone ? (
            <PhoneList props={props} beside={false} foot={foot} />
          ) : (
            <GuestTable props={props} upright={layout === 'portrait'} />
          )}
        </View>
        {open != null && (
          <View style={styles.row} testID="demo.guestList.open">
            {beside && (
              <View style={styles.beside}>
                <PhoneList
                  props={{
                    ...props,
                    sections: null,
                    menuStartsOpen: false,
                    startAt: besideStart ?? besideAt,
                    startAtEnd: false,
                    reminder: null,
                  }}
                  beside
                  foot={foot}
                />
              </View>
            )}
            <GuestStandIn
              key={open.id}
              guest={open}
              marked={inHand?.companion ?? null}
              caps={caps}
              pane={beside}
              foot={foot}
              onClose={close}
              onElse={onElse}
            />
          </View>
        )}
      </GuestListFrame>
      <MessageStandIn
        open={message}
        count={reminder ?? counts.noReply}
        opener={messageOpener}
        onClose={() => setMessage(false)}
      />
      <MakeLiveAsk
        live={live.s}
        reach={SENDS_NOTHING}
        reminders={0}
        missed={0}
        whatsApp={{ reminders: 0, missed: 0 }}
        name={shown.name}
        hosts={shown.hosts}
        opener={askOpener as RefObject<ScreenReaderTarget | null>}
        onKeep={live.keep}
        onConfirm={live.confirm}
        onTyped={live.typed}
        onSend={live.send}
        onChangeDates={live.keep}
      />
    </Grown.Provider>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  behind: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, opacity: 0 },
  row: { flex: 1, minWidth: 0, flexDirection: 'row' },
  beside: {
    width: 400,
    borderRightWidth: 1,
    borderRightColor: tokens.colorBorder,
  },
});
