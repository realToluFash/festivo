import {
  type ReactNode,
  type RefObject,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  Keyboard,
  type LayoutChangeEvent,
  Platform,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { TitleCap } from '../components/Text.tsx';

type Page = 'under' | 'over';

interface Band {
  moving: ReactNode;
  tall: number;
  /** What it takes over the page's scroll while it stays there. */
  over: number;
  offline: boolean;
}

interface Place extends Band {
  at: Page;
  onFitted: (tall: number) => void;
  onNeeds: (page: Page, needs: number | null | undefined) => void;
  /** How large the band's words may be where it stays, and so where it moves: another size there would move it back. */
  cap: number | null;
}

const NONE: Band = { moving: null, tall: 0, over: 0, offline: false };
const PlaceKept = createContext<Place>({
  ...NONE,
  at: 'under',
  onFitted: () => undefined,
  onNeeds: () => undefined,
  cap: null,
});

/** Layouts add up to a hair more or less than they are. */
const HAIR = 0.01;

interface Room {
  width: number;
  height: number;
}

/** In Expo Go on Android the window ends at the keys' top. The field has the focus before the keys are said to be up. */
function takenByKeys(was: Room, now: Room): boolean {
  return (
    now.width === was.width &&
    now.height < was.height &&
    Platform.OS === 'android' &&
    (Keyboard.isVisible() || TextInput.State.currentlyFocusedInput() != null)
  );
}

/** Where a page's band stands: over the page while what the page needs under it is left there, or first in the page's scroll (sc-218616). */
export function useBandOver(
  band: ReactNode,
  {
    covered = false,
    foot = 0,
  }: {
    covered?: boolean;
    foot?: number;
  } = {},
) {
  const cap = useContext(TitleCap);
  const [room, setRoom] = useState<Room | null>(null);
  const [tall, setTall] = useState(0);
  const [needs, setNeeds] = useState<Record<Page, number | null | undefined>>({
    under: undefined,
    over: undefined,
  });
  const at: Page = needs.over === undefined ? 'under' : 'over';
  const wanted = at === 'under' && covered ? null : needs[at];
  const stays =
    band == null || wanted == null || room == null || room.height - tall - foot >= wanted - HAIR;
  const onRoom = useCallback(
    ({ nativeEvent: { layout } }: LayoutChangeEvent) =>
      setRoom((was) => (was != null && takenByKeys(was, layout) ? was : layout)),
    [],
  );
  const onNeeds = useCallback(
    (page: Page, wants: number | null | undefined) =>
      setNeeds((was) => (was[page] === wants ? was : { ...was, [page]: wants })),
    [],
  );
  const now: Band = {
    moving: stays ? null : band,
    tall: stays ? 0 : tall,
    over: stays && band != null ? tall : 0,
    offline: band != null,
  };

  return {
    ...now,
    staying: stays ? band : null,
    onRoom,
    place: { ...now, at, onFitted: setTall, onNeeds, cap } satisfies Place,
  };
}

export function BandOver({
  over: { place, staying, onRoom },
  children,
}: {
  over: ReturnType<typeof useBandOver>;
  children: ReactNode;
}) {
  return (
    <PlaceKept.Provider value={place}>
      <View style={styles.grow} onLayout={onRoom} testID="demo.bandRoom">
        {staying}
        {children}
      </View>
    </PlaceKept.Provider>
  );
}

export function UnderBand({
  band,
  covered,
  children,
}: {
  band: ReactNode;
  covered: boolean;
  children: ReactNode;
}) {
  return <BandOver over={useBandOver(band, { covered })}>{children}</BandOver>;
}

/** Where the band says how tall it is once its words are fitted: it is drawn anew each time it moves, and its height until then would move it back. */
export function useBandFitted(): (tall: number) => void {
  return useContext(PlaceKept).onFitted;
}

export function useBandNeeds(needs: number | null, page: Page = 'under'): void {
  const { onNeeds } = useContext(PlaceKept);
  useEffect(() => onNeeds(page, needs), [page, needs, onNeeds]);
  useEffect(() => () => onNeeds(page, undefined), [page, onNeeds]);
}

export function useBandPlace(needs: number | null, page: Page = 'under'): Band {
  const { moving, tall, over, offline, at } = useContext(PlaceKept);
  useBandNeeds(needs, page);

  return at === page ? { moving, tall, over, offline } : { ...NONE, over, offline };
}

/** Once online, the band goes, from the page's scroll or from over it, and all under it comes up by its height: what was read stays where it was, or the page is at its top. */
export function useKeptAsBandGoes(
  { moving, tall, over, offline }: Band,
  offset: RefObject<number>,
  scrollTo: (y: number) => void,
): void {
  const was = useRef(0);
  const goes = useRef(scrollTo);
  const moves = moving != null;

  useLayoutEffect(() => {
    goes.current = scrollTo;
  });
  useLayoutEffect(() => {
    const gone = was.current;
    was.current = moves ? tall : over;
    if (!offline && gone > 0 && offset.current > 0)
      goes.current(Math.max(0, offset.current - gone));
  }, [moves, tall, over, offline, offset]);
}

export function BandFirst({
  band: { moving },
  above,
  side,
  gap = 0,
}: {
  band: Band;
  above: number;
  side: number;
  gap?: number;
}) {
  const { cap } = useContext(PlaceKept);
  if (moving == null) return null;

  return (
    <TitleCap.Provider value={cap}>
      <View style={{ marginTop: -above, marginHorizontal: -side, marginBottom: above - gap }}>
        {moving}
      </View>
    </TitleCap.Provider>
  );
}

const styles = StyleSheet.create({ grow: { flex: 1, minWidth: 0 } });
