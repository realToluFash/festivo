import { type ReactNode, memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { Text } from '../../components/Text.tsx';
import { swatchOf } from '../coverChoice/coverChoiceRules.ts';
import {
  type Cover,
  FRAME_RATIO,
  PHOTOS,
  type PhotoCover,
  type PhotoKey,
  drawn,
  framingOf,
  isPhoto,
} from './coverEditorRules.ts';

const BLOOMS = ['#F3A7B8', '#FFFFFF', '#FBD38D', '#E8798F'] as const;
const LEAF = '#4E8F6B';
const LEAF_LIGHT = '#5C9A76';
const LEAF_DARK = '#3F7A5B';

function bloom(index: number): string {
  return BLOOMS[index % 4] ?? BLOOMS[0];
}

function oval(cx: number, cy: number, rx: number, ry: number): string {
  return `M${cx - rx} ${cy} A${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A${rx} ${ry} 0 1 0 ${cx - rx} ${cy} Z`;
}

function onCurve(
  from: readonly [number, number],
  pull: readonly [number, number],
  to: readonly [number, number],
  t: number,
): [number, number] {
  const at = (axis: 0 | 1) =>
    (1 - t) ** 2 * from[axis] + 2 * (1 - t) * t * pull[axis] + t * t * to[axis];

  return [at(0), at(1)];
}

const SWAGS = [
  [
    [-10, 84],
    [95, 150],
    [200, 96],
  ],
  [
    [200, 96],
    [305, 150],
    [410, 84],
  ],
] as const;
const ALONG = [0.1, 0.22, 0.34, 0.46, 0.58, 0.7, 0.82, 0.94] as const;
const STAND_BLOOMS = [
  [-14, -12],
  [4, -18],
  [17, -4],
  [-4, 3],
  [10, 14],
  [-17, 9],
] as const;
const NECKLACE = [
  [170, 294],
  [174, 297],
  [178, 298],
  [182, 297],
  [186, 294],
] as const;

function archPoints(): [number, number][] {
  const round: [number, number][] = [];
  for (let angle = 180; angle <= 360; angle += 15) {
    const turn = (angle * Math.PI) / 180;
    round.push([200 + 100 * Math.cos(turn), 272 + 100 * Math.sin(turn)]);
  }

  return [
    [100, 388],
    [100, 358],
    [100, 328],
    [100, 298],
    ...round,
    [300, 298],
    [300, 328],
    [300, 358],
    [300, 388],
  ];
}

/** The couple indoors before the wedding, 400 across and 540 down: a drawing standing in for a photo. */
function scene(): ReactNode[] {
  const out: ReactNode[] = [];
  const add = (shape: ReactNode) => out.push(shape);

  for (let fold = 0; fold < 16; fold += 1) {
    add(
      <Rect
        key={`drape${fold}`}
        x={fold * 25}
        y={0}
        width={25.5}
        height={404}
        fill={fold % 2 === 0 ? '#F5EFE4' : '#EFE7DA'}
      />,
    );
    add(
      <Rect
        key={`fold${fold}`}
        x={fold * 25 + 23.5}
        y={0}
        width={1.5}
        height={404}
        fill="#E3D9C9"
      />,
    );
  }
  add(<Rect key="floor" x={0} y={400} width={400} height={140} fill="#C99B6B" />);
  add(<Rect key="skirting" x={0} y={400} width={400} height={4} fill="#B08255" />);
  for (const y of [430, 466, 508])
    add(<Rect key={`board${y}`} x={0} y={y} width={400} height={1.5} fill="#B98A5C" />);
  add(
    <Path
      key="garland"
      d="M-10 84 Q95 150 200 96 Q305 150 410 84"
      fill="none"
      stroke={LEAF_LIGHT}
      strokeWidth={4}
      strokeLinecap="round"
    />,
  );
  let count = 0;
  for (const [from, pull, to] of SWAGS) {
    for (const t of ALONG) {
      const [x, y] = onCurve(from, pull, to, t);
      add(<Circle key={`swagLeaf${count}`} cx={x - 5} cy={y + 3} r={4.6} fill={LEAF} />);
      add(
        <Circle
          key={`swag${count}`}
          cx={x}
          cy={y}
          r={count % 2 === 1 ? 5.4 : 4.4}
          fill={bloom(count)}
        />,
      );
      count += 1;
    }
  }
  for (const x of [46, 354]) {
    add(<Rect key={`stem${x}`} x={x - 3} y={300} width={6} height={100} fill="#A8875A" />);
    add(<Rect key={`foot${x}`} x={x - 14} y={395} width={28} height={6} rx={2} fill="#8F7148" />);
    add(<Circle key={`bush${x}`} cx={x} cy={284} r={27} fill={LEAF} />);
    add(<Circle key={`bushA${x}`} cx={x - 16} cy={296} r={15} fill={LEAF_LIGHT} />);
    add(<Circle key={`bushB${x}`} cx={x + 16} cy={294} r={14} fill={LEAF_DARK} />);
    STAND_BLOOMS.forEach(([dx, dy], index) =>
      add(
        <Circle
          key={`stand${x}-${index}`}
          cx={x + dx}
          cy={284 + dy}
          r={index % 2 === 1 ? 6.4 : 5.4}
          fill={bloom(index)}
        />,
      ),
    );
  }
  add(<Path key="alcove" d="M104 404 V272 A96 96 0 0 1 296 272 V404 Z" fill="#DCE6D5" />);
  add(
    <Path
      key="arch"
      d="M100 400 V272 A100 100 0 0 1 300 272 V400"
      fill="none"
      stroke={LEAF}
      strokeWidth={12}
      strokeLinecap="round"
    />,
  );
  archPoints().forEach(([x, y], index) => {
    add(
      <Circle
        key={`archLeaf${index}`}
        cx={x + (index % 2 === 1 ? 5 : -5)}
        cy={y + 4}
        r={6}
        fill={LEAF_DARK}
      />,
    );
    add(
      <Circle
        key={`archBloom${index}`}
        cx={x}
        cy={y}
        r={index % 2 === 1 ? 9 : 7.6}
        fill={bloom(index)}
      />,
    );
  });
  add(<Path key="shade" d={oval(201, 421, 60, 7)} fill="#B48657" />);
  add(
    <Path
      key="suit"
      d="M202 298 Q224 284 246 298 L256 392 L244 392 L242 420 L206 420 L204 392 L196 392 Z"
      fill="#27458F"
    />,
  );
  add(<Rect key="sleeve" x={243} y={300} width={10} height={62} rx={5} fill="#213B7C" />);
  add(<Circle key="hand" cx={248} cy={366} r={4.8} fill="#6B3F26" />);
  add(<Path key="collar" d={oval(224, 300, 9, 5)} fill="#9DB7F2" />);
  add(<Rect key="tie" x={221.5} y={302} width={5} height={46} rx={2.5} fill="#9DB7F2" />);
  add(<Rect key="shoeA" x={209} y={417} width={13} height={5} rx={2.5} fill="#1C1915" />);
  add(<Rect key="shoeB" x={227} y={417} width={13} height={5} rx={2.5} fill="#1C1915" />);
  add(<Rect key="neck" x={220} y={272} width={8} height={14} fill="#6B3F26" />);
  add(<Circle key="head" cx={224} cy={262} r={14.5} fill="#6B3F26" />);
  add(
    <Path
      key="cap"
      d="M209.6 259 Q210 241 225 240 Q239 241 238.6 258 Q224 250 209.6 259 Z"
      fill="#1B3270"
    />,
  );
  add(<Path key="dress" d="M162 302 Q178 290 194 302 L206 420 L150 420 Z" fill="#E4604E" />);
  add(<Rect key="arm" x={155} y={303} width={9} height={58} rx={4.5} fill="#D25140" />);
  add(<Circle key="handB" cx={159.5} cy={365} r={4.6} fill="#7A4A2E" />);
  add(<Rect key="neckB" x={174} y={278} width={8} height={14} fill="#7A4A2E" />);
  add(<Circle key="headB" cx={178} cy={268} r={14} fill="#7A4A2E" />);
  add(<Path key="gele" d={oval(178, 253, 24, 12)} fill="#E3A72F" />);
  add(<Path key="geleTop" d={oval(187, 246, 15, 9)} fill="#F1C355" />);
  NECKLACE.forEach(([x, y], index) =>
    add(<Circle key={`bead${index}`} cx={x} cy={y} r={2} fill="#F6D58A" />),
  );

  return out;
}

const SCENE = scene();

/** The part of the drawing each sample photo shows, in the same shape as its pixels. */
const WINDOW: Record<Exclude<PhotoKey, 'card'>, string> = {
  wide: '0 150 400 300',
  tall: '35 60 330 440',
  square: '10 120 380 380',
  tiny: '100 190 200 200',
};

const CARD = { across: 300, down: 420 };
const GOLD = '#B8914A';
const CARD_INK = '#2B2B33';
const CARD_SOFT = '#6B6257';
const SPRIG = [
  [-34, 4, 6, LEAF_LIGHT],
  [-22, -3, 7.5, '#F3A7B8'],
  [-8, 3, 6, LEAF],
  [4, -4, 8.5, '#E8798F'],
  [18, 3, 6, LEAF_LIGHT],
  [30, -2, 7, '#FBD38D'],
] as const;

function Sprig({ y }: { y: number }) {
  return (
    <>
      {SPRIG.map(([dx, dy, r, colour], index) => (
        <View
          key={index}
          style={{
            position: 'absolute',
            left: 150 + dx - r,
            top: y + dy - r,
            width: 2 * r,
            height: 2 * r,
            borderRadius: r,
            backgroundColor: colour,
          }}
        />
      ))}
    </>
  );
}

function CardLine({
  children,
  size,
  weight,
  ink,
  y,
  tracking = 0,
}: {
  children: string;
  size: number;
  weight: 'regular' | 'medium' | 'semibold' | 'bold';
  ink: string;
  y: number;
  tracking?: number;
}) {
  return (
    <Text
      size={size}
      weight={weight}
      allowFontScaling={false}
      numberOfLines={1}
      style={[
        styles.cardLine,
        { top: y, color: ink, lineHeight: size * 1.2, letterSpacing: size * tracking },
      ]}
    >
      {children}
    </Text>
  );
}

/** The couple's invitation card, set in type: 300 by 420 in its own units, scaled to the width asked for. */
function CardArt({ across }: { across: number }) {
  return (
    <View
      style={[styles.card, { transform: [{ scale: across / CARD.across }] }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={styles.cardEdge} />
      <Sprig y={54} />
      <CardLine size={12} weight="semibold" ink={CARD_SOFT} y={92} tracking={0.12}>
        TOGETHER WITH THEIR FAMILIES
      </CardLine>
      <CardLine size={34} weight="bold" ink={CARD_INK} y={130}>
        Adaeze
      </CardLine>
      <CardLine size={20} weight="medium" ink={GOLD} y={176}>
        &
      </CardLine>
      <CardLine size={34} weight="bold" ink={CARD_INK} y={204}>
        Tunde
      </CardLine>
      <CardLine size={14} weight="regular" ink={CARD_SOFT} y={258}>
        invite you to their wedding
      </CardLine>
      <View style={styles.cardRule} />
      <CardLine size={13} weight="semibold" ink={CARD_INK} y={318}>
        Thursday 5 to Saturday 7 November 2026
      </CardLine>
      <CardLine size={13} weight="semibold" ink={CARD_INK} y={342}>
        The Ashcombe Rooms
      </CardLine>
      <CardLine size={12} weight="regular" ink={CARD_SOFT} y={362}>
        14 Wrenfield Square, London W1
      </CardLine>
      <Sprig y={392} />
    </View>
  );
}

/** A sample picture drawn at a size: the scene through its window, or the card. */
export const PhotoArt = memo(function PhotoArt({
  photo,
  across,
  down,
}: {
  photo: PhotoKey;
  across: number;
  down: number;
}) {
  if (photo === 'card') return <CardArt across={across} />;

  return (
    <Svg
      width={across}
      height={down}
      viewBox={WINDOW[photo]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {SCENE}
    </Svg>
  );
});

const MESH = 'linear-gradient(135deg, #5A3DF0 0%, #6A3FE0 55%, #8A42C8 100%)';
const SUN = '#F5B83D';
const ROSE = '#F08FA8';

/** Soirely's own cover, as the overview draws it, without the shade a title sits on. */
function DefaultCover() {
  return (
    <View style={[StyleSheet.absoluteFill, styles.mesh]}>
      <View style={[styles.shape, styles.sun]} />
      <View style={[styles.shape, styles.halfRose]} />
      <View style={[styles.shape, styles.barLow]} />
      <View style={[styles.shape, styles.barHigh]} />
      <View style={[styles.shape, styles.rose]} />
    </View>
  );
}

/** Where a picture sits in a frame of that width: its drawn size and its corner against the frame's. */
export function placed(cover: PhotoCover, frame: number) {
  const framing = framingOf(cover);
  const size = drawn(PHOTOS[cover.photo], framing.zoom);

  return {
    across: size.across * frame,
    down: size.down * frame,
    left: (-(size.across - 1) / 2 + framing.x) * frame,
    top: (-(size.down - FRAME_RATIO) / 2 + framing.y) * frame,
  };
}

function PhotoPlaced({ cover, across }: { cover: PhotoCover; across: number }) {
  const at = placed(cover, across);

  return (
    <View style={{ position: 'absolute', left: at.left, top: at.top }}>
      <PhotoArt photo={cover.photo} across={at.across} down={at.down} />
    </View>
  );
}

/** What a cover's 16:9 frame shows. */
export function CoverFrame({
  cover,
  across,
  radius = 18,
  label,
  testID,
}: {
  cover: Cover;
  across: number;
  radius?: number;
  label?: string;
  testID?: string;
}) {
  return (
    <View
      style={[styles.frame, { width: across, height: across * FRAME_RATIO, borderRadius: radius }]}
      accessible={label != null}
      accessibilityRole="image"
      accessibilityLabel={label}
      accessibilityElementsHidden={label == null}
      importantForAccessibility={label == null ? 'no-hide-descendants' : 'yes'}
      testID={testID}
    >
      {cover.kind === 'default' && <DefaultCover />}
      {cover.kind === 'colour' && (
        <View
          style={[StyleSheet.absoluteFill, { backgroundColor: swatchOf(cover.swatch).hex }]}
          testID={`demo.cover.swatch.${cover.swatch}`}
        />
      )}
      {isPhoto(cover) && <PhotoPlaced cover={cover} across={across} />}
    </View>
  );
}

const THUMB = 28;

/** The Cover row's square on the event's page: the middle of the cover's frame. */
export function CoverThumb({ cover }: { cover: Cover }) {
  const across = (THUMB * 16) / 9;

  if (cover.kind === 'default') return <View style={[styles.thumb, styles.thumbMesh]} />;

  return (
    <View style={styles.thumb}>
      <View style={{ position: 'absolute', left: -(across - THUMB) / 2, top: 0 }}>
        <CoverFrame cover={cover} across={across} radius={0} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { flexShrink: 0, overflow: 'hidden', backgroundColor: '#0D0D12' },
  mesh: { backgroundImage: MESH, backgroundColor: '#5A3DF0', overflow: 'hidden' },
  shape: { position: 'absolute' },
  sun: {
    right: -26,
    top: -30,
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: SUN,
    opacity: 0.9,
  },
  halfRose: {
    right: 66,
    top: 56,
    width: 64,
    height: 32,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    backgroundColor: ROSE,
    opacity: 0.95,
  },
  barLow: {
    right: 26,
    top: 132,
    width: 12,
    height: 54,
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
    opacity: 0.85,
    transform: [{ rotate: '24deg' }],
  },
  barHigh: {
    right: 120,
    top: 20,
    width: 10,
    height: 38,
    borderRadius: 5,
    backgroundColor: '#FFFFFF',
    opacity: 0.7,
    transform: [{ rotate: '-32deg' }],
  },
  rose: {
    right: -18,
    bottom: -22,
    width: 92,
    height: 92,
    borderRadius: 46,
    backgroundColor: ROSE,
    opacity: 0.75,
  },
  thumb: {
    width: THUMB,
    height: THUMB,
    flexShrink: 0,
    borderRadius: 8,
    overflow: 'hidden',
  },
  thumbMesh: { backgroundImage: 'linear-gradient(135deg, #5A3DF0 0%, #8A42C8 100%)' },
  card: {
    width: CARD.across,
    height: CARD.down,
    transformOrigin: 'top left',
    backgroundColor: '#FBF7EF',
    overflow: 'hidden',
  },
  cardEdge: {
    position: 'absolute',
    left: 12,
    top: 12,
    right: 12,
    bottom: 12,
    borderWidth: 1,
    borderColor: GOLD,
  },
  cardRule: {
    position: 'absolute',
    left: 130,
    top: 302,
    width: 40,
    height: 1,
    backgroundColor: GOLD,
  },
  cardLine: { position: 'absolute', left: 0, right: 0, textAlign: 'center' },
});
