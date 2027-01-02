import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SETTLED_MS } from '../../components/Screen.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { useShell } from '../../components/settingsShell.ts';
import { type TextHandle, TitleCap } from '../../components/Text.tsx';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { titleSize } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import { Behind } from '../Behind.tsx';
import { EventsShell } from '../events/Route.tsx';
import { VIEWER_LOOKING } from '../overviewStages/overviewStagesSample.ts';
import { Words } from '../overviewStages/StageMarks.tsx';
import { SeatingPadPage } from './SeatingPadPage.tsx';
import { padKeyOf, padLooksOnly } from './seatingPadStates.ts';
import { AddSheet } from './SeatingRoomAdd.tsx';
import { ShortAsk, SwapAsk } from './SeatingRoomAsk.tsx';
import { type BarPress, barOf } from './seatingRoomBar.ts';
import { PassingBar, StayingBar } from './SeatingRoomBar.tsx';
import { SeatingRoomFrame, useOverTabs } from './SeatingRoomFrame.tsx';
import { CurrentSeats } from './SeatingRoomCurrent.tsx';
import { heldChairs } from './seatingRoomItems.ts';
import { PickedNeeds } from './SeatingRoomNeeds.tsx';
import { pickedNeeds } from './seatingRoomFlow.ts';
import { SeatingRoomPhone } from './SeatingRoomPhone.tsx';
import { rowOf } from './seatingRoomRows.ts';
import { SeatsSheet } from './SeatingRoomSeats.tsx';
import { SpeechProvider, useSpeech } from './SeatingRoomSpeech.tsx';
import { StartSheet } from './SeatingRoomStart.tsx';
import { SeatingOfEvent } from './SeatingOfEvent.tsx';
import { type StateKey, looksOnly, phoneHas, stateKeyOf } from './seatingRoomStates.ts';
import { type Language, sizesIn } from './seatingRoomWords.ts';
import { useEventHeld } from './useEventHeld.ts';
import { useSeatingDesk } from './useSeatingDesk.ts';

const TITLE = 28;
const ONE_LINE = 48;
const ONLY_IPAD = 'Only an iPad has this one. Open it there.';

export function SeatingRoomScreen({
  state,
  event = null,
  language,
}: {
  state: string | undefined;
  event?: string | null;
  language: Language;
}) {
  const { fontScale } = useWindowDimensions();
  const page = (
    <TitleCap.Provider value={titleSize(TITLE, fontScale)}>
      <Page state={event == null ? state : undefined} />
    </TitleCap.Provider>
  );

  return (
    <SpeechProvider language={language}>
      {event != null ? (
        <SeatingOfEvent id={event}>{page}</SeatingOfEvent>
      ) : looksOnly(stateKeyOf(state)) || padLooksOnly(state) ? (
        <EventsShell looking={VIEWER_LOOKING}>{page}</EventsShell>
      ) : (
        <EventsShell>{page}</EventsShell>
      )}
    </SpeechProvider>
  );
}

function Page({ state }: { state: string | undefined }) {
  if (useShell().layout !== 'phone') return <SeatingPadPage state={state} />;
  if (padKeyOf(state) == null || phoneHas(state)) return <PhonePage state={stateKeyOf(state)} />;

  return (
    <View style={styles.onlyIPad}>
      <Words size={17} accessible testID="demo.seatingRoom.onlyIPad">
        {ONLY_IPAD}
      </Words>
    </View>
  );
}

function PhonePage({ state }: { state: StateKey }) {
  const speech = useSpeech();
  const { tell } = useShell();
  const insets = useSafeAreaInsets();
  const overTabs = useOverTabs();
  const { start, floor, act } = useSeatingDesk(state, speech.language);
  const { plan, sheet, swap, short, said, failed, picked, chair, asked } = floor;
  const sizes = useMemo(() => sizesIn(speech, floor.system), [speech, floor.system]);
  const [needsAway, setNeedsAway] = useState(false);
  const bar = useMemo(() => barOf(speech, floor, needsAway), [speech, floor, needsAway]);
  const [barTall, setBarTall] = useState(ONE_LINE);
  const titleRef = useRef<TextHandle>(null);
  const openedBy = useRef<ViewInstance>(null);
  const onElse = useCallback((what: string) => tell(`${what} is not part of this demo.`), [tell]);
  const onOpened = useCallback((by: ViewInstance | null) => {
    openedBy.current = by;
  }, []);
  const covered = sheet != null;
  const saving = floor.sending != null;
  const busy = saving || !floor.online;
  const overSheet = covered && (said != null || failed != null);
  const stays = bar?.stays === true;
  const overPage = !overSheet && (stays || !covered);
  const { held, onRoom, onTall } = useEventHeld(overPage && stays);
  const footed = Math.max(insets.bottom, tokens.spaceXl);
  const barAt = (bottom: number) => {
    if (bar == null) return null;
    const shown = {
      bar,
      busy,
      saving,
      bottom,
      onPress: (press: BarPress, by: ViewInstance | null) => {
        if ((press === 'review' && !covered) || press === 'needs') onOpened(by);
        act({ act: press });
      },
      onTall: setBarTall,
    };

    return bar.stays ? (
      <StayingBar {...shown} />
    ) : (
      <PassingBar key={`${asked}.${bar.words}`} {...shown} onGone={() => act({ act: 'heard' })} />
    );
  };
  const row = plan == null || sheet?.kind !== 'seats' ? null : rowOf(plan, sheet.placeId);

  useReturn(covered || short != null, openedBy, titleRef);
  const closing = covered || short != null || picked != null || chair != null;
  const back = () =>
    act({
      act: swap != null ? 'keep' : short != null ? 'notJust' : covered ? 'close' : 'cancel',
    });
  useSystemBack(closing, back);

  return (
    <View style={styles.fill}>
      <Behind covered={covered || short != null} style={styles.fill}>
        <SeatingRoomFrame
          offline={!floor.online && floor.reading === 'ready'}
          named={held}
          onNamed={onTall}
          stays={overPage && stays}
          closes={closing ? back : null}
          onElse={onElse}
        >
          <SeatingRoomPhone
            start={start}
            floor={floor}
            act={act}
            sizes={sizes}
            stays={overPage && stays}
            passes={overPage && bar != null && !stays ? barTall : null}
            named={held}
            onNamed={onTall}
            onRoom={onRoom}
            titleRef={titleRef}
            onOpened={onOpened}
            onNeedsAway={setNeedsAway}
          />
          {overPage && stays && barAt(overTabs)}
        </SeatingRoomFrame>
      </Behind>
      {sheet?.kind === 'start' && (
        <StartSheet start={start} floor={floor} sheet={sheet} sizes={sizes} act={act} />
      )}
      {sheet?.kind === 'add' && <AddSheet floor={floor} sheet={sheet} act={act} />}
      {sheet?.kind === 'seats' && plan != null && row != null && (
        <SeatsSheet
          key={row.id}
          floor={floor}
          plan={plan}
          row={row}
          held={heldChairs(plan).get(row.id) ?? 0}
          sheet={sheet}
          covered={swap != null || short != null}
          bar={overSheet ? { shows: barAt(footed), floats: !stays, tall: barTall } : null}
          act={act}
        />
      )}
      {sheet?.kind === 'current' && plan != null && (
        <CurrentSeats plan={plan} people={sheet.people} act={act} />
      )}
      {sheet?.kind === 'needs' && <PickedNeeds cues={pickedNeeds(floor)} act={act} />}
      {overPage && !stays && barAt(overTabs)}
      {swap != null && plan != null && (
        <SwapAsk
          plan={plan}
          {...swap}
          busy={busy}
          saving={saving}
          onSwap={() => act({ act: 'swap' })}
          onKeep={() => act({ act: 'keep' })}
        />
      )}
      {short != null && plan != null && (
        <ShortAsk
          plan={plan}
          short={short}
          busy={busy}
          saving={saving}
          onJust={() => act({ act: 'seatJust', placeId: null })}
          onKeep={() => act({ act: 'notJust' })}
        />
      )}
    </View>
  );
}

/** Focus goes back to what opened a sheet, or to the title once that has gone from the list. */
function useReturn(
  covered: boolean,
  openedBy: { current: ViewInstance | null },
  title: { current: TextHandle | null },
): void {
  const was = useRef(covered);

  useEffect(() => {
    if (was.current === covered) return undefined;
    was.current = covered;
    if (covered) return undefined;
    const back = setTimeout(() => {
      const opener = openedBy.current;
      moveScreenReaderFocus(opener?.isConnected === true ? opener : title.current);
    }, SETTLED_MS);

    return () => clearTimeout(back);
  }, [covered, openedBy, title]);
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  onlyIPad: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: tokens.space5xl,
  },
});
