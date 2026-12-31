import { type ReactNode, useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { ART_COLOURS, LOOK } from './guestAppLook.ts';
import type { EventId } from './guestAppModel.ts';

const PINK = '#D96C8A';
const GOLD = '#E3A72F';
const CORAL = '#F36454';
const SAND = '#E9C9A0';
const WINE = '#7A2A49';
const WHITE = '#FFFFFF';

const SHAPES: Readonly<Record<EventId, ReactNode>> = {
  wedding: (
    <G>
      <Circle cx={262} cy={52} r={62} fill={PINK} opacity={0.8} />
      <Path d="M150 250a92 92 0 0 1 184 0z" fill={GOLD} />
      <Path d="M40 118a40 40 0 0 1 80 0z" fill={WHITE} opacity={0.9} />
      <Rect x={26} y={126} width={108} height={15} rx={7.5} fill={CORAL} />
      <Rect x={176} y={262} width={150} height={17} rx={8.5} fill={WHITE} opacity={0.85} />
      <Circle cx={176} cy={120} r={9} fill={GOLD} />
      <G rotation={28} origin="210, 160">
        <Rect x={196} y={156} width={34} height={9} rx={4.5} fill={WHITE} />
      </G>
    </G>
  ),
  ireti: (
    <G>
      <Circle cx={244} cy={76} r={88} fill="none" stroke={GOLD} strokeWidth={12} />
      <Circle cx={244} cy={76} r={61} fill="none" stroke={WHITE} strokeWidth={10} opacity={0.88} />
      <Circle cx={244} cy={76} r={34} fill={PINK} />
      <G rotation={-24} origin="45, 42">
        <Rect x={20} y={36} width={46} height={11} rx={5.5} fill={GOLD} />
      </G>
      <G rotation={38} origin="108, 35">
        <Rect x={92} y={30} width={32} height={10} rx={5} fill={WHITE} />
      </G>
      <Path d="M52 78a19 19 0 0 1 38 0z" fill={CORAL} />
    </G>
  ),
  dinner: (
    <G>
      <Path d="M150 240V120a60 60 0 0 1 120 0v120z" fill={SAND} />
      <Path d="M174 240V126a36 36 0 0 1 72 0v114z" fill={WINE} />
      <Path d="M30 240V150a48 48 0 0 1 96 0v90z" fill={PINK} opacity={0.85} />
      <Path d="M52 240v-84a26 26 0 0 1 52 0v84z" fill={WINE} />
      <Rect x={14} y={240} width={290} height={12} rx={6} fill={SAND} />
      <Circle cx={210} cy={30} r={13} fill={GOLD} />
    </G>
  ),
  kemi: (
    <G>
      <Circle cx={196} cy={66} r={46} fill="none" stroke={WHITE} strokeWidth={11} />
      <Circle cx={250} cy={66} r={46} fill="none" stroke={GOLD} strokeWidth={11} />
      <Path d="M26 74a30 30 0 0 1 60 0z" fill="#F7B9C8" />
      <Rect x={26} y={82} width={74} height={11} rx={5.5} fill={WHITE} opacity={0.85} />
      <G rotation={-30} origin="115, 30">
        <Rect x={100} y={26} width={30} height={9} rx={4.5} fill={GOLD} />
      </G>
    </G>
  ),
  lunch: (
    <G>
      <Circle cx={236} cy={66} r={50} fill="#8F929B" />
      <Path d="M26 96a50 50 0 0 1 100 0z" fill="#83868F" />
      <Rect x={26} y={104} width={120} height={11} rx={5.5} fill="#A7AAB2" />
    </G>
  ),
};

export function Artwork({ event }: { event: EventId }) {
  const id = `art${useId().replaceAll(/\W/gu, '')}`;
  const [from, to] = ART_COLOURS[event];

  return (
    <View
      style={StyleSheet.absoluteFill}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width="100%" height="100%" viewBox="0 0 300 420" preserveAspectRatio="xMidYMin slice">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0.5" y2="1">
            <Stop offset="0" stopColor={from} />
            <Stop offset="1" stopColor={to} />
          </LinearGradient>
        </Defs>
        <Rect width={300} height={420} fill={`url(#${id})`} />
        {SHAPES[event]}
      </Svg>
    </View>
  );
}

/** The dark end of the art, faded in behind words; its first stop is the art itself. */
export function Fade({
  colour,
  across = false,
  stops,
}: {
  colour: string;
  across?: boolean;
  stops: readonly (readonly [at: number, opacity: number])[];
}) {
  const id = `fade${useId().replaceAll(/\W/gu, '')}`;

  return (
    <View style={[StyleSheet.absoluteFill, styles.still]}>
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2={across ? '1' : '0'} y2={across ? '0' : '1'}>
            {stops.map(([at, opacity]) => (
              <Stop key={at} offset={at} stopColor={colour} stopOpacity={opacity} />
            ))}
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

export function Violet() {
  return (
    <View style={[StyleSheet.absoluteFill, styles.still]}>
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="guestViolet" x1="0" y1="0" x2="0.6" y2="1">
            <Stop offset="0" stopColor="#6B4FF5" />
            <Stop offset="1" stopColor="#3A22A8" />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#guestViolet)" />
      </Svg>
    </View>
  );
}

export function Dusk() {
  return (
    <View style={[StyleSheet.absoluteFill, styles.still]}>
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="guestDusk" x1="0" y1="0" x2="0.15" y2="1">
            <Stop offset="0" stopColor="#23315E" />
            <Stop offset="0.55" stopColor="#6A4C86" />
            <Stop offset="1" stopColor="#D98A78" />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#guestDusk)" />
      </Svg>
    </View>
  );
}

export function Thumb({
  event,
  width = 60,
  height = 84,
}: {
  event: EventId;
  width?: number;
  height?: number;
}) {
  return (
    <View style={[styles.thumb, { width, height, borderRadius: width / 5 }]}>
      <Artwork event={event} />
    </View>
  );
}

const STACKED = [
  ['dinner', 6, 30, '-13deg'],
  ['ireti', 104, 30, '12deg'],
  ['wedding', 55, 16, '-1deg'],
] as const;

export function CardStack() {
  return (
    <View style={styles.stack}>
      {STACKED.map(([event, left, top, rotate]) => (
        <View key={event} style={[styles.stacked, { left, top, transform: [{ rotate }] }]}>
          <Artwork event={event} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  still: { pointerEvents: 'none' },
  thumb: { flexShrink: 0, overflow: 'hidden', backgroundColor: LOOK.line },
  stack: { width: 230, height: 216, alignSelf: 'center' },
  stacked: {
    position: 'absolute',
    width: 120,
    height: 168,
    borderRadius: 18,
    overflow: 'hidden',
    boxShadow: '0 10px 28px rgba(20,22,28,0.22)',
  },
});
