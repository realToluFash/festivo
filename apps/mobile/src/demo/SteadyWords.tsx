import { useState } from 'react';
import { View, useWindowDimensions } from 'react-native';

import type { WeightName } from '../theme/fonts.ts';
import { Measured } from '../components/Measured.tsx';
import { WholeLine } from './WholeLine.tsx';

export interface Turns {
  all: readonly string[];
  wide: number;
}

/** A button's words at the accessibility sizes, each word whole. They stand in the height of the tallest of `all`, which take turns, so nothing under them moves. */
export function SteadyWords({
  all,
  room,
  children,
  ...look
}: {
  all: readonly string[];
  room: number;
  size: number;
  line: number;
  weight: WeightName;
  ink: string;
  centred?: boolean;
  children: string;
}) {
  const { fontScale } = useWindowDimensions();
  const [highs, setHighs] = useState<Readonly<Record<string, number>>>({});
  const at = (words: string) => `${fontScale}|${room}|${words}`;

  return (
    <View
      style={{
        justifyContent: 'center',
        minHeight: Math.max(...all.map((words) => highs[at(words)] ?? 0)),
      }}
    >
      <Measured>
        {all.map((words) => (
          <View
            key={at(words)}
            style={{ width: room }}
            onLayout={({ nativeEvent }) =>
              setHighs((was) => ({ ...was, [at(words)]: nativeEvent.layout.height }))
            }
          >
            <WholeLine {...look} room={room} accessible={false}>
              {words}
            </WholeLine>
          </View>
        ))}
      </Measured>
      <WholeLine {...look} room={room} accessible={false}>
        {children}
      </WholeLine>
    </View>
  );
}
