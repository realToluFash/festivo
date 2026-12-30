import { useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';

/** The widths things were laid out at, by name, so what stands beside what follows from the words and the window. */
export function useWidths() {
  const [widths, setWidths] = useState<Readonly<Record<string, number>>>({});

  return {
    widths,
    onWidth:
      (of: string) =>
      ({ nativeEvent }: LayoutChangeEvent) => {
        const { width } = nativeEvent.layout;
        setWidths((last) => (last[of] === width ? last : { ...last, [of]: width }));
      },
  };
}
