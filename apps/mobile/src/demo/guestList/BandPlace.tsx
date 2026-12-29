import { type ReactNode, createContext, useCallback, useContext, useEffect, useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';

interface BandPlace {
  /** The band, while it moves with the page, for the page to draw first. */
  moving: ReactNode;
  tall: number;
  onFitted: (tall: number) => void;
  onNeeds: (needs: number | null) => void;
}

const Place = createContext<BandPlace>({
  moving: null,
  tall: 0,
  onFitted: () => undefined,
  onNeeds: () => undefined,
});

/** A page with its band over it, which stays there only while what the page needs under it is left (sc-190518, #218617). */
export function UnderBand({
  band,
  covered,
  children,
}: {
  band: ReactNode;
  /** Whether the page that says what it needs is behind another, which has the band over it. */
  covered: boolean;
  children: ReactNode;
}) {
  const [whole, setWhole] = useState<number | null>(null);
  const [tall, setTall] = useState(0);
  const [needs, onNeeds] = useState<number | null>(null);
  const stays = band == null || covered || needs == null || whole == null || whole - tall >= needs;
  const onWhole = useCallback(
    ({ nativeEvent }: LayoutChangeEvent) => setWhole(nativeEvent.layout.height),
    [],
  );

  return (
    <Place.Provider
      value={{ moving: stays ? null : band, tall: stays ? 0 : tall, onFitted: setTall, onNeeds }}
    >
      <View style={styles.grow} onLayout={onWhole}>
        {stays && band}
        {children}
      </View>
    </Place.Provider>
  );
}

/** Where the band says how tall it is once its words are fitted: it is drawn anew each time it moves, and its height until then would move it back. */
export function useBandFitted(): (tall: number) => void {
  return useContext(Place).onFitted;
}

/** Says what must be left under the band, or null where the page has nothing to say, and gives the band where the page draws it. */
export function useBandPlace(needs: number | null): Pick<BandPlace, 'moving' | 'tall'> {
  const { moving, tall, onNeeds } = useContext(Place);
  useEffect(() => onNeeds(needs), [needs, onNeeds]);
  useEffect(() => () => onNeeds(null), [onNeeds]);

  return { moving, tall };
}

const styles = StyleSheet.create({ grow: { flex: 1, minWidth: 0 } });
