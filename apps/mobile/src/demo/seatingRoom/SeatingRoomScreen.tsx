import { useCallback, useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View, type ViewInstance, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SETTLED_MS } from '../../components/Screen.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { useShell } from '../../components/settingsShell.ts';
import { type TextHandle, TitleCap } from '../../components/Text.tsx';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { listRows } from '../../kit/seatingList.ts';
import { titleSize } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import { EventsShell } from '../events/Route.tsx';
import { hiddenBehind } from '../layerHooks.ts';
import { VIEWER_LOOKING } from '../overviewStages/overviewStagesSample.ts';
import { Words } from '../overviewStages/StageMarks.tsx';
import { AddSheet } from './SeatingRoomAdd.tsx';
import { type BarPress, barOf } from './seatingRoomBar.ts';
import { PassingBar, StayingBar } from './SeatingRoomBar.tsx';
import { SeatingRoomFrame, useOverTabs } from './SeatingRoomFrame.tsx';
import { heldChairs } from './seatingRoomItems.ts';
import { SeatingRoomPhone } from './SeatingRoomPhone.tsx';
import { SeatsSheet } from './SeatingRoomSeats.tsx';
import { SpeechProvider, useSpeech } from './SeatingRoomSpeech.tsx';
import { StartSheet } from './SeatingRoomStart.tsx';
import { type StateKey, looksOnly } from './seatingRoomStates.ts';
import { SwapAsk } from './SeatingRoomSwap.tsx';
import { type Language, sizesIn } from './seatingRoomWords.ts';
import { useSeatingDesk } from './useSeatingDesk.ts';

const TITLE = 28;
const NOT_BUILT = 'The iPad is not part of this demo yet. Open it on a phone.';

export function SeatingRoomScreen({ state, language }: { state: StateKey; language: Language }) {
  const { fontScale } = useWindowDimensions();
  const page = (
    <TitleCap.Provider value={titleSize(TITLE, fontScale)}>
      <Page state={state} />
    </TitleCap.Provider>
  );

  return (
    <SpeechProvider language={language}>
      {looksOnly(state) ? (
        <EventsShell looking={VIEWER_LOOKING}>{page}</EventsShell>
      ) : (
        <EventsShell>{page}</EventsShell>
      )}
    </SpeechProvider>
  );
}

function Page({ state }: { state: StateKey }) {
  if (useShell().layout === 'phone') return <PhonePage state={state} />;

  return (
    <View style={styles.notBuilt}>
      <Words size={17} accessible testID="demo.seatingRoom.notBuilt">
        {NOT_BUILT}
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
  const { plan, sheet, swap, said, failed, picked, chair, asked } = floor;
  const sizes = useMemo(() => sizesIn(speech, floor.system), [speech, floor.system]);
  const bar = useMemo(() => barOf(speech, floor), [speech, floor]);
  const titleRef = useRef<TextHandle>(null);
  const openedBy = useRef<ViewInstance>(null);
  const onElse = useCallback((what: string) => tell(`${what} is not part of this demo.`), [tell]);
  const onOpened = useCallback((by: ViewInstance | null) => {
    openedBy.current = by;
  }, []);
  const covered = sheet != null;
  const busy = floor.sending != null || !floor.online;
  const overSheet = covered && (said != null || failed != null);
  const stays = bar?.stays === true && !overSheet;
  const onBar = (press: BarPress) => act({ act: press });
  const row =
    plan == null || sheet?.kind !== 'seats'
      ? null
      : (listRows(plan).find(({ id }) => id === sheet.placeId) ?? null);

  useReturn(covered, openedBy, titleRef);
  useSystemBack(covered || picked != null || chair != null, () =>
    act({ act: swap != null ? 'keep' : covered ? 'close' : 'cancel' }),
  );

  return (
    <View style={styles.fill}>
      <View style={styles.fill} {...hiddenBehind(covered)}>
        <SeatingRoomFrame offline={!floor.online && floor.reading === 'ready'} onElse={onElse}>
          <SeatingRoomPhone
            start={start}
            floor={floor}
            act={act}
            sizes={sizes}
            stays={stays}
            passes={bar != null && !stays && !covered}
            titleRef={titleRef}
            onOpened={onOpened}
            onElse={onElse}
          />
          {bar != null && stays && <StayingBar bar={bar} busy={busy} onPress={onBar} />}
        </SeatingRoomFrame>
      </View>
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
          covered={swap != null}
          overBar={overSheet}
          act={act}
        />
      )}
      {bar != null && !stays && (overSheet || !covered) && (
        <PassingBar
          key={`${asked}.${bar.words}`}
          bar={bar}
          busy={busy}
          bottom={covered ? Math.max(insets.bottom, tokens.spaceXl) : overTabs}
          onPress={onBar}
          onGone={bar.stays ? null : () => act({ act: 'heard' })}
        />
      )}
      {swap != null && plan != null && (
        <SwapAsk
          plan={plan}
          {...swap}
          busy={busy}
          onSwap={() => act({ act: 'swap' })}
          onKeep={() => act({ act: 'keep' })}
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
  notBuilt: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: tokens.space5xl,
  },
});
