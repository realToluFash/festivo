import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { LOOK } from './look.ts';

const MODULES = 29;
const QUIET = 3;

/** Drawn to look like a door code; it holds nothing and scans as nothing. */
function qrPath(seed: number): string {
  let state = seed;
  const next = () => {
    state = (state * 1103515245 + 12345) % 2147483648;

    return state / 2147483648;
  };
  const far = MODULES - 9;
  const finder = (x: number, y: number) =>
    (x < 8 && y < 8) || (x > far && y < 8) || (x < 8 && y > far);
  let path = '';

  for (let y = 0; y < MODULES; y += 1)
    for (let x = 0; x < MODULES; x += 1)
      if (!finder(x, y) && next() < 0.48) path += `M${x} ${y}h1v1h-1z`;

  for (const [x, y] of [
    [0, 0],
    [MODULES - 7, 0],
    [0, MODULES - 7],
  ] as const)
    path += `M${x} ${y}h7v7h-7zM${x + 1} ${y + 1}v5h5v-5zM${x + 2} ${y + 2}h3v3h-3z`;

  return path;
}

const seedOf = (code: string) =>
  [...code].reduce((total, char) => (total * 31 + char.charCodeAt(0)) % 2147483647, 7);

export function DoorQr({ code, side }: { code: string; side: number }) {
  const path = useMemo(() => qrPath(seedOf(code)), [code]);
  const box = MODULES + QUIET * 2;

  return (
    <View
      style={[styles.qr, { width: side, height: side }]}
      accessible
      accessibilityRole="image"
      accessibilityLabel="Your QR code for the door"
    >
      <Svg width={side} height={side} viewBox={`${-QUIET} ${-QUIET} ${box} ${box}`}>
        <Rect x={-QUIET} y={-QUIET} width={box} height={box} fill={LOOK.white} />
        <Path d={path} fill="#000000" fillRule="evenodd" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({ qr: { backgroundColor: LOOK.white } });
