import { initials } from '@soirely/domain';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import {
  type GestureResponderEvent,
  PanResponder,
  type PanResponderGestureState,
  Pressable,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';
import Svg, { Circle, G, Line, Path, Rect } from 'react-native-svg';

import { Text } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import type { Action } from './SeatingActs.ts';
import {
  CHAIR_HIT,
  CHAIR_R,
  HANDLE_DRAWN,
  HANDLE_HIT,
  type Detail,
  type Box,
  type Point,
  type View as Shown,
  bounds,
  chairPoints,
  cardNames,
  ringPlaces,
  ringOut,
  ROOM_RING_STEP,
  stackOn,
  clearStack,
  ringPills,
  stackPlaces,
  detailOf,
  extent,
  filled,
  handlePoints,
  heldInside,
  isCircle,
  itemAt,
  overlapping,
  reachOf,
  snapped,
  sideFrom,
  turn,
  usable,
  wordsAt,
  nameAt,
  zoomAbout,
  wordsBox,
  ringAbout,
  litAbout,
  outWords,
  roomWords,
  platedNames,
  plateLabels,
  tipPlace,
  tipArea,
} from './SeatingGeometry.ts';
import {
  type Choice,
  type Seating,
  accName,
  arrangeable,
  chairWord,
  onChair,
  handlesLive,
  hexOf,
  itemOf,
  length,
  litNow,
  ofWords,
  ringsOf,
  roomLine,
  sectionOf,
} from './SeatingModel.ts';
import { NO_SECTION_EDGE, type Item } from './SeatingSample.ts';
import { EMPTY_EDGE, OFF_EDGE, OFF_FILL, SUNK, TAKEN_FILL } from './SeatingParts.tsx';
import { PROPOSED, VIEWS_HEIGHT } from './SeatingTokens.ts';
import { type CaptionSize, besideLeft, rowPlace } from '../../kit/seatingCaption.ts';
import { SP, isProposed, markedOn, proposedIn } from '../assistant/seatProposal.ts';
import { say } from './SeatingWords.ts';

const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;
const TINT = tokens.colorAccentTint;
const VIOLET = tokens.colorAccent;
const AMBER = tokens.colorAttention;
const VIEWS_BAND = tokens.spaceXl + VIEWS_HEIGHT;
const NAME_LINE = 18;
const NAME_BESIDE_VIEWS = tokens.spaceXl + (VIEWS_HEIGHT - NAME_LINE) / 2 - tokens.spaceXxs;

export interface Look {
  lit?: boolean;
  rings?: readonly Choice[];
  overlap?: boolean;
  faint?: boolean;
  handles?: number;
}

/** The colleagues' initials on one item or chair, a pill for each ring in the order they chose it, placed together once every word in the room is known (sc-31783, sc-140932). */
interface Badge {
  key: string;
  pills: { corners: Point[]; colour: string; words: string }[];
}

const BADGE_W = 30;
const BADGE_H = 22;
const ROOM_STEP = ROOM_RING_STEP;

interface Label {
  key: string;
  x: number;
  y: number;
  words: string;
  size: number;
  bold: boolean;
  ink: string;
  start?: boolean;
  plate?: boolean;
}

function colourOf(m: Seating, it: Item): string {
  const sec = sectionOf(m, it.sec);
  return sec == null ? NO_SECTION_EDGE : hexOf(sec.colour);
}

export function hasHandles(it: Item): boolean {
  return it.kind === 'round' || it.kind === 'cocktail' || it.kind === 'rect' || it.kind === 'head';
}

/** One item at s px a cm (seating-a-spec §2 and §3): its lit Tint, body, chairs in their states, and the marks of a colleague, overlap and handles. A plain call, not a component: it fills `labels` before the overlay reads them. */
function itemShape({
  m,
  it,
  v,
  detail,
  look,
  chosenChair,
  labels,
  badges,
}: {
  m: Seating;
  it: Item;
  v: Shown;
  detail: Detail;
  look: Look;
  chosenChair: number | null;
  labels: Label[];
  badges: Badge[];
}) {
  const s = v.s;
  const cx = v.ox + it.x * s;
  const cy = v.oy + it.y * s;
  const col = colourOf(m, it);
  const e = extent(it);
  const circle = isCircle(it);
  const out: ReactNode[] = [];
  const lit = litAbout(it, s, detail);
  if (look.lit === true)
    out.push(
      circle ? (
        <Circle key="lit" cx={cx} cy={cy} r={lit.x} fill={TINT} />
      ) : (
        <Rect
          key="lit"
          x={-lit.x}
          y={-lit.y}
          width={2 * lit.x}
          height={2 * lit.y}
          rx={12}
          fill={TINT}
          transform={`translate(${cx} ${cy}) rotate(${it.rot})`}
        />
      ),
    );
  const body: ReactNode[] = [];
  if (it.kind === 'round' || it.kind === 'cocktail')
    body.push(
      <Circle
        key="b"
        cx={cx}
        cy={cy}
        r={(it.d / 2) * s}
        fill={tokens.colorCard}
        stroke={col}
        strokeWidth={detail === 'out' ? 2 : 2.2}
      />,
    );
  if (it.kind === 'rect' || it.kind === 'head')
    body.push(
      <Rect
        key="b"
        x={(-it.w / 2) * s}
        y={(-it.l / 2) * s}
        width={it.w * s}
        height={it.l * s}
        rx={Math.min(4, (it.l * s) / 4)}
        fill={tokens.colorCard}
        stroke={col}
        strokeWidth={2.2}
        transform={`translate(${cx} ${cy}) rotate(${it.rot})`}
      />,
    );
  if (it.kind === 'single' && detail === 'out')
    body.push(
      <Circle
        key="b"
        cx={cx}
        cy={cy}
        r={Math.max(5, CHAIR_R * s)}
        fill={tokens.colorCard}
        stroke={col}
        strokeWidth={1.6}
        strokeDasharray="3 2"
      />,
    );
  if (it.kind === 'row') {
    const tab = turn({ x: -((it.chairs.length - 1) / 2) * it.spacing - 52, y: 0 }, it.rot);
    const th = Math.max(20, 2 * CHAIR_R * s);
    body.push(
      <Rect
        key="tab"
        x={cx + tab.x * s - 12}
        y={cy + tab.y * s - th / 2}
        width={24}
        height={th}
        rx={6}
        fill={SUNK}
        stroke={col}
        strokeWidth={1.6}
      />,
    );
    labels.push({
      key: `${it.id}.tab`,
      x: cx + tab.x * s,
      y: cy + tab.y * s,
      words: it.label,
      size: 12,
      bold: true,
      ink: tokens.colorInk,
    });
  }
  if (detail !== 'out') {
    const r = CHAIR_R * s;
    chairPoints(it).forEach((p0, i) => {
      const p = turn(p0, it.rot);
      const x = cx + p.x * s;
      const y = cy + p.y * s;
      const chair = it.chairs[i];
      if (chair == null) return;
      if (chosenChair === i)
        body.unshift(<Circle key={`lit${i}`} cx={x} cy={y} r={Math.max(r + 8, 22)} fill={TINT} />);
      if (it.kind === 'single') {
        body.push(
          <Circle
            key={`c${i}`}
            cx={x}
            cy={y}
            r={r}
            fill={tokens.colorCard}
            stroke={col}
            strokeWidth={1.6}
            strokeDasharray="3 2.5"
          />,
        );
        if (chair.state === 'taken')
          body.push(
            <Circle key={`t${i}`} cx={x} cy={y} r={Math.max(2.5, r - 3)} fill={TAKEN_FILL} />,
          );
        return;
      }
      body.push(
        <ChairShape
          key={`c${i}`}
          x={x}
          y={y}
          r={r}
          state={isProposed(chair) ? 'proposed' : chair.state}
          square={it.kind === 'cocktail'}
          near={detail === 'near'}
        />,
      );
      if (detail === 'near' && chair.state !== 'held' && chair.state !== 'unusable') {
        const taken = chair.state === 'taken' && chair.who != null;
        const proposed = isProposed(chair);
        labels.push({
          key: `${it.id}.${i}`,
          x,
          y,
          words: taken ? initials(chair.who ?? '') : proposed ? '?' : String(i + 1),
          size: 13,
          bold: taken || proposed,
          ink: taken
            ? tokens.colorInkOnDark
            : proposed
              ? tokens.colorAttentionText
              : tokens.colorInkSecondary,
        });
      }
    });
  }
  if (proposedIn(it) > 0 && it.kind !== 'single')
    out.push(
      circle ? (
        <Circle
          key="proposed"
          cx={cx}
          cy={cy}
          r={e.x * s + 4}
          fill="none"
          stroke={AMBER}
          strokeWidth={1.6}
          strokeDasharray="5 4"
        />
      ) : (
        <Rect
          key="proposed"
          x={-e.x * s - 4}
          y={-e.y * s - 4}
          width={2 * e.x * s + 8}
          height={2 * e.y * s + 8}
          rx={8}
          fill="none"
          stroke={AMBER}
          strokeWidth={1.6}
          strokeDasharray="5 4"
          transform={`translate(${cx} ${cy}) rotate(${it.rot})`}
        />
      ),
    );
  out.push(
    <G key="body" opacity={look.faint === true ? 0.45 : 1}>
      {body}
    </G>,
  );
  const stack = stackOn(look.rings ?? [], detail);
  const ring = stack.length === 0 ? null : ringAbout(it, s, detail, look.lit === true);
  if (look.faint !== true)
    addWords(
      it,
      cx,
      cy,
      s,
      v.oy + m.room.l * s,
      detail,
      labels,
      ring == null ? 0 : ringOut(ring, stack.length - 1).hy,
    );
  if (ring != null) {
    const pills = stack.map((one, k) => {
      const size = ringOut(ring, k);
      const c = one.who.colour;
      const pill = {
        corners: ringPills(it, cx, cy, ring, k, BADGE_W, BADGE_H),
        colour: c,
        words: initials(one.who.name),
      };
      if (circle) {
        const rr = size.r;
        out.push(
          <Circle
            key={`gap${k}`}
            cx={cx}
            cy={cy}
            r={rr}
            fill="none"
            stroke={tokens.colorCard}
            strokeWidth={4}
          />,
          <Circle
            key={`ring${k}`}
            cx={cx}
            cy={cy}
            r={rr + 1.5}
            fill="none"
            stroke={c}
            strokeWidth={3}
          />,
        );
        return pill;
      }
      const { gw, gh } = size;
      const at = `translate(${cx} ${cy}) rotate(${it.rot})`;
      if (k > 0)
        out.push(
          <Rect
            key={`gap${k}`}
            x={-gw}
            y={-gh}
            width={2 * gw}
            height={2 * gh}
            rx={9 + ROOM_STEP * k}
            fill="none"
            stroke={tokens.colorCard}
            strokeWidth={4}
            transform={at}
          />,
        );
      out.push(
        <Rect
          key={`ring${k}`}
          x={-gw - 1.5}
          y={-gh - 1.5}
          width={2 * gw + 3}
          height={2 * gh + 3}
          rx={10 + ROOM_STEP * k}
          fill="none"
          stroke={c}
          strokeWidth={3}
          transform={at}
        />,
      );
      return pill;
    });
    badges.push({ key: `${it.id}.ring`, pills });
  }
  if (detail !== 'out' && look.faint !== true) {
    const r0 = CHAIR_R * s + 2 + 3.5;
    chairPoints(it).forEach((p0, i) => {
      const seated = onChair(look.rings ?? [], i);
      if (seated.length === 0) return;
      const p = turn(p0, it.rot);
      const x = cx + p.x * s;
      const y = cy + p.y * s;
      const pills = seated.map((one, k) => {
        const rr = r0 + ROOM_STEP * k;
        out.push(
          <Circle
            key={`gap${i}.${k}`}
            cx={x}
            cy={y}
            r={rr}
            fill="none"
            stroke={tokens.colorCard}
            strokeWidth={4}
          />,
          <Circle
            key={`ring${i}.${k}`}
            cx={x}
            cy={y}
            r={rr + 1.5}
            fill="none"
            stroke={one.who.colour}
            strokeWidth={3}
          />,
        );
        return {
          corners: ringPlaces(x, y, rr + 1.5, BADGE_W, BADGE_H),
          colour: one.who.colour,
          words: initials(one.who.name),
        };
      });
      badges.push({ key: `${it.id}.${i}.ring`, pills });
    });
  }
  if (look.overlap === true)
    out.push(
      circle ? (
        <Circle
          key="over"
          cx={cx}
          cy={cy}
          r={e.x * s + 6}
          fill="none"
          stroke={AMBER}
          strokeWidth={2}
          strokeDasharray="6 4"
        />
      ) : (
        <Rect
          key="over"
          x={-e.x * s - 6}
          y={-e.y * s - 6}
          width={2 * e.x * s + 12}
          height={2 * e.y * s + 12}
          rx={8}
          fill="none"
          stroke={AMBER}
          strokeWidth={2}
          strokeDasharray="6 4"
          transform={`translate(${cx} ${cy}) rotate(${it.rot})`}
        />
      ),
    );
  if (look.handles != null && hasHandles(it)) {
    const size = look.handles;
    const points = handlePoints(it, s, m);
    if (it.kind === 'round' || it.kind === 'cocktail') {
      const xs = points.map((p) => p.x);
      const ys = points.map((p) => p.y);
      out.push(
        <Rect
          key="frame"
          x={cx + Math.min(...xs)}
          y={cy + Math.min(...ys)}
          width={Math.max(...xs) - Math.min(...xs)}
          height={Math.max(...ys) - Math.min(...ys)}
          fill="none"
          stroke={VIOLET}
          strokeWidth={1.5}
        />,
      );
    }
    points.forEach((p, i) =>
      out.push(
        <Rect
          key={`h${i}`}
          x={cx + p.x - size / 2}
          y={cy + p.y - size / 2}
          width={size}
          height={size}
          rx={size / 4.8}
          fill={tokens.colorCard}
          stroke={VIOLET}
          strokeWidth={2.4}
        />,
      ),
    );
  }
  return <>{out}</>;
}

function ChairShape({
  x,
  y,
  r,
  state,
  square,
  near,
}: {
  x: number;
  y: number;
  r: number;
  state: string;
  square: boolean;
  near: boolean;
}) {
  const sw = near ? 2 : 1.4;
  const shape = (fill: string, stroke: string) =>
    square ? (
      <Rect
        x={x - r}
        y={y - r}
        width={2 * r}
        height={2 * r}
        rx={r * 0.35}
        fill={fill}
        stroke={stroke}
        strokeWidth={sw}
      />
    ) : (
      <Circle cx={x} cy={y} r={r} fill={fill} stroke={stroke} strokeWidth={sw} />
    );
  if (state === 'taken') return shape(TAKEN_FILL, TAKEN_FILL);
  if (state === 'proposed')
    return square ? (
      <Rect
        x={x - r}
        y={y - r}
        width={2 * r}
        height={2 * r}
        rx={r * 0.35}
        fill={tokens.colorAttentionWash}
        stroke={AMBER}
        strokeWidth={sw}
        strokeDasharray="3 2"
      />
    ) : (
      <Circle
        cx={x}
        cy={y}
        r={r}
        fill={tokens.colorAttentionWash}
        stroke={AMBER}
        strokeWidth={sw}
        strokeDasharray="3 2"
      />
    );
  if (state === 'held')
    return (
      <>
        {shape(tokens.colorCard, TAKEN_FILL)}
        <Path d={`M${x} ${y - r}A${r} ${r} 0 0 0 ${x} ${y + r}Z`} fill={TAKEN_FILL} />
      </>
    );
  if (state === 'unusable') {
    const k = r * 0.45;
    return (
      <>
        {shape(OFF_FILL, OFF_EDGE)}
        <Path
          d={`M${x - k} ${y - k}L${x + k} ${y + k}M${x + k} ${y - k}L${x - k} ${y + k}`}
          stroke={tokens.colorInkSecondary}
          strokeWidth={near ? 2.4 : 1.4}
          strokeLinecap="round"
        />
      </>
    );
  }
  return shape(tokens.colorCard, EMPTY_EDGE);
}

function addWords(
  it: Item,
  cx: number,
  cy: number,
  s: number,
  floor: number,
  detail: Detail,
  labels: Label[],
  clear: number,
) {
  const name = { key: `${it.id}.name`, size: 12, bold: true, ink: tokens.colorInk, words: it.name };
  if (detail === 'out') {
    const at = outWords(it, cx, cy, s, floor, clear);
    labels.push({ ...name, ...at.name });
    if (at.count != null)
      labels.push({
        key: `${it.id}.of`,
        ...at.count,
        words: ofWords(it),
        size: 12,
        bold: false,
        ink: tokens.colorInkSecondary,
      });
    return;
  }
  if (it.kind === 'single') {
    labels.push({
      ...name,
      x: cx + CHAIR_R * s + 6,
      y: cy,
      ink: tokens.colorInkSecondary,
      start: true,
    });
    return;
  }
  if (it.kind === 'row') return;
  labels.push({ ...name, x: cx, y: nameAt(it, cy, s, floor, clear) });
}

function Bars({
  v,
  floor,
  items,
  looks,
}: {
  v: Shown;
  floor: number;
  items: readonly Item[];
  looks: Record<string, Look>;
}) {
  if (detailOf(v.s) !== 'out') return null;
  const clear = (it: Item) => {
    const look = looks[it.id];
    const deep = stackOn(look?.rings ?? [], 'out').length;
    return deep === 0 ? 0 : ringOut(ringAbout(it, v.s, 'out', look?.lit === true), deep - 1).hy;
  };
  return (
    <>
      {items
        .filter((it) => it.kind !== 'single')
        .map((it) => {
          const cx = v.ox + it.x * v.s;
          const by = wordsAt(it, v.oy + it.y * v.s, v.s, floor, clear(it)) + 10;
          const share = filled(it) / Math.max(1, usable(it));
          return (
            <G key={`bar.${it.id}`}>
              <Rect x={cx - 22} y={by} width={44} height={5} rx={2.5} fill={SUNK} />
              <Rect
                x={cx - 22}
                y={by}
                width={44 * share}
                height={5}
                rx={2.5}
                fill={tokens.colorInkSecondary}
              />
            </G>
          );
        })}
    </>
  );
}

/** The room drawn to scale: a white floor with a 1 m grid (5 m a touch darker), walls 2.5 Ink, then each item, its words laid over it in the app's face. Below 50%, where its words would meet, each item keeps what is clear: its name at its place or the iPhone card's, then its count and bar, a row's tab letter always (sc-31783, sc-5033). */
export function RoomDrawing({
  m,
  v,
  width,
  height,
  items,
  looks,
  grid = true,
  floor = true,
  names,
  keepOut = [],
  children,
}: {
  m: Seating;
  v: Shown;
  width: number;
  height: number;
  items: readonly Item[];
  looks: Record<string, Look>;
  grid?: boolean;
  floor?: boolean;
  names?: readonly { id: string; x: number; y: number }[];
  /** What floats over the canvas, which a stack of pills keeps out from under as it does a word (#144101). */
  keepOut?: readonly Box[];
  children?: ReactNode;
}) {
  const detail = detailOf(v.s);
  const rw = m.room.w * v.s;
  const rl = m.room.l * v.s;
  const lines: ReactNode[] = [];
  if (grid && v.s * 100 >= 6) {
    for (let i = 1; i < m.room.w / 100; i += 1)
      lines.push(
        <Line
          key={`x${i}`}
          x1={v.ox + i * 100 * v.s}
          y1={v.oy}
          x2={v.ox + i * 100 * v.s}
          y2={v.oy + rl}
          stroke={i % 5 === 0 ? PROPOSED.roomGridFive : PROPOSED.roomGrid}
          strokeWidth={1}
        />,
      );
    for (let j = 1; j < m.room.l / 100; j += 1)
      lines.push(
        <Line
          key={`y${j}`}
          x1={v.ox}
          y1={v.oy + j * 100 * v.s}
          x2={v.ox + rw}
          y2={v.oy + j * 100 * v.s}
          stroke={j % 5 === 0 ? PROPOSED.roomGridFive : PROPOSED.roomGrid}
          strokeWidth={1}
        />,
      );
  }
  const words = names == null ? roomWords(items, looks, v, m.room, ofWords) : null;
  const some = words?.says === 'some' ? words.words : null;
  const placed = names ?? some?.map((w) => ({ id: w.id, ...w.name })) ?? null;
  const labels: Label[] = [];
  const drawn: Label[] = [];
  const badges: Badge[] = [];
  const shapes = items.map((it) => (
    <G key={it.id}>
      {itemShape({
        m,
        it,
        v,
        detail,
        look: looks[it.id] ?? {},
        chosenChair: m.chosen === it.id ? m.chair : null,
        labels: drawn,
        badges,
      })}
    </G>
  ));
  labels.push(
    ...(placed == null ? drawn : some == null ? [] : drawn.filter((l) => l.key.endsWith('.tab'))),
  );
  placed?.forEach((n) => {
    const it = items.find((one) => one.id === n.id);
    if (it != null && looks[it.id]?.faint !== true)
      labels.push({
        key: `${it.id}.name`,
        x: n.x,
        y: n.y,
        words: it.name,
        size: 12,
        bold: true,
        ink: tokens.colorInk,
      });
  });
  some?.forEach((w) => {
    const it = items.find((one) => one.id === w.id);
    if (it != null && w.count != null)
      labels.push({
        key: `${it.id}.of`,
        ...w.count,
        words: ofWords(it),
        size: 12,
        bold: false,
        ink: tokens.colorInkSecondary,
      });
  });
  if (placed == null) plateLabels(labels, platedNames(items, looks, v, m.room));
  const taken = [
    ...keepOut,
    ...labels.map((l) => wordsBox(l.x, l.y, l.words, l.size, l.start === true)),
  ];
  const canvas = { x: 0, y: 0, w: width, h: height };
  const pills = badges.flatMap((b) => {
    const corners = b.pills.map((one) => one.corners);
    const placed = stackPlaces(
      corners,
      clearStack(corners, BADGE_W, BADGE_H, taken, canvas),
      BADGE_H,
    );
    return b.pills.flatMap((one, k) => {
      const at = placed[k];
      if (at == null) return [];
      taken.push({ x: at.x, y: at.y, w: BADGE_W, h: BADGE_H });
      labels.push({
        key: `${b.key}${k}`,
        x: at.x + BADGE_W / 2,
        y: at.y + BADGE_H / 2,
        words: one.words,
        size: 12,
        bold: true,
        ink: tokens.colorInkOnDark,
      });
      return [
        <Rect
          key={`${b.key}${k}`}
          x={at.x}
          y={at.y}
          width={BADGE_W}
          height={BADGE_H}
          rx={BADGE_H / 2}
          fill={one.colour}
        />,
      ];
    });
  });
  return (
    <>
      <Svg width={width} height={height} style={StyleSheet.absoluteFill} {...hidden}>
        {floor && <Rect x={v.ox} y={v.oy} width={rw} height={rl} fill={tokens.colorCard} />}
        {lines}
        {shapes}
        {pills}
        {(placed == null || some != null) && (
          <Bars
            v={v}
            floor={v.oy + rl}
            items={items.filter(
              (it) =>
                looks[it.id]?.faint !== true &&
                (some == null || some.some((w) => w.id === it.id && w.count != null)),
            )}
            looks={looks}
          />
        )}
        {m.wallAt != null && (
          <Line
            x1={v.ox + m.wallAt * v.s}
            y1={v.oy}
            x2={v.ox + m.wallAt * v.s}
            y2={v.oy + rl}
            stroke={tokens.colorBroken}
            strokeWidth={2}
            strokeDasharray="6 4"
          />
        )}
        {floor && (
          <Rect
            x={v.ox}
            y={v.oy}
            width={rw}
            height={rl}
            fill="none"
            stroke={tokens.colorInk}
            strokeWidth={2.5}
          />
        )}
      </Svg>
      <View {...hidden} pointerEvents="none" style={StyleSheet.absoluteFill}>
        {labels.map((label) => (
          <View
            key={label.key}
            style={[
              styles.label,
              label.start === true
                ? { left: label.x, top: label.y - 10, alignItems: 'flex-start' }
                : { left: label.x - 80, top: label.y - 10 },
            ]}
          >
            <Text
              size={label.size}
              weight={label.bold ? 'bold' : 'medium'}
              allowFontScaling={false}
              numberOfLines={1}
              accessible={false}
              style={[{ color: label.ink }, styles.figures, label.plate === true && styles.plate]}
            >
              {label.words}
            </Text>
          </View>
        ))}
      </View>
      {children}
    </>
  );
}

export function looksOf(
  m: Seating,
  hover: string | null,
  handles: number | null,
): Record<string, Look> {
  const looks: Record<string, Look> = {};
  const add = (id: string, look: Look) => (looks[id] = { ...looks[id], ...look });
  litNow(m).forEach((id) => add(id, { lit: true }));
  if (hover != null) add(hover, { lit: true });
  if (m.chosen != null)
    add(m.chosen, {
      lit: true,
      ...(handles != null && handlesLive(m) ? { handles } : {}),
    });
  Object.entries(ringsOf(m)).forEach(([id, rings]) => add(id, { rings }));
  m.outside.forEach((id) => add(id, { overlap: true }));
  const chosen = itemOf(m, m.chosen);
  if (chosen != null) {
    const over = overlapping(
      chosen,
      m.items.filter((it) => !it.id.startsWith('ghost-')),
    );
    if (over.length > 0) [chosen, ...over].forEach((it) => add(it.id, { overlap: true }));
  }
  if (m.ghost != null) add(`ghost-${m.ghost.id}`, { faint: true });
  return looks;
}

type Gesture =
  | { kind: 'pan'; view: Shown; start: Point }
  | { kind: 'move'; id: string; from: Point; start: Point }
  | { kind: 'resize'; id: string; handle: number }
  | {
      kind: 'pinch';
      view: Shown;
      d0: number;
      a0: number;
      mid: Point;
      id: string | null;
      rot0: number;
    };

interface Live {
  view?: Shown;
  item?: Item;
  tip?: { words: string; at: Point };
  ghost?: Item;
}

function sizeOf(m: Seating, cm: number): string {
  return m.units === 'us' ? length(m, cm) : `${cm} cm`;
}

/** The finger's part of the room, made once: it reads the latest plan the screen hands it, never during a render. */
function roomGestures(dispatch: (action: Action) => void, show: (live: Live | null) => void) {
  let m: Seating | null = null;
  let origin: Point = { x: 0, y: 0 };
  let gesture: Gesture | null = null;
  let live: Live | null = null;
  const setLive = (next: Live | null) => {
    live = next;
    show(next);
  };
  const local = (e: GestureResponderEvent): Point => ({
    x: e.nativeEvent.pageX - origin.x,
    y: e.nativeEvent.pageY - origin.y,
  });
  const touches = (e: GestureResponderEvent) => e.nativeEvent.touches;
  const twoOf = (e: GestureResponderEvent) => {
    const [a, b] = touches(e);
    if (a == null || b == null) return null;
    return {
      d: Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY),
      a: Math.atan2(b.pageY - a.pageY, b.pageX - a.pageX),
      mid: { x: (a.pageX + b.pageX) / 2 - origin.x, y: (a.pageY + b.pageY) / 2 - origin.y },
    };
  };
  const handleAt = (p: Point): number | null => {
    const it = m == null ? null : itemOf(m, m.chosen);
    const view = m?.shown;
    if (m == null || it == null || view == null || !handlesLive(m)) return null;
    if (!hasHandles(it)) return null;
    const cx = view.ox + it.x * view.s;
    const cy = view.oy + it.y * view.s;
    const i = handlePoints(it, view.s, m).findIndex(
      (h) =>
        Math.abs(cx + h.x - p.x) <= HANDLE_HIT / 2 && Math.abs(cy + h.y - p.y) <= HANDLE_HIT / 2,
    );
    return i < 0 ? null : i;
  };
  const toRoom = (p: Point, view: Shown): Point => ({
    x: (p.x - view.ox) / view.s,
    y: (p.y - view.oy) / view.s,
  });
  const begin = (e: GestureResponderEvent) => {
    const view = live?.view ?? m?.shown;
    if (m == null || view == null) return;
    const two = twoOf(e);
    if (two != null) {
      const chosen = itemOf(m, m.chosen);
      const turns =
        chosen != null && (chosen.kind === 'rect' || chosen.kind === 'head') && arrangeable(m);
      gesture = {
        kind: 'pinch',
        view,
        d0: two.d,
        a0: two.a,
        mid: two.mid,
        id: turns ? chosen.id : null,
        rot0: chosen?.rot ?? 0,
      };
      return;
    }
    const p = local(e);
    const handle = handleAt(p);
    if (handle != null && m.chosen != null) {
      gesture = { kind: 'resize', id: m.chosen, handle };
      return;
    }
    const it = itemAt(m.items, toRoom(p, view), 22 / view.s);
    gesture =
      it != null && arrangeable(m)
        ? { kind: 'move', id: it.id, from: { x: it.x, y: it.y }, start: p }
        : { kind: 'pan', view, start: p };
  };
  const move = (e: GestureResponderEvent, g: PanResponderGestureState) => {
    const two = twoOf(e);
    if (two != null && gesture?.kind !== 'pinch') begin(e);
    const cur = gesture;
    const mm = m;
    if (cur == null || mm?.shown == null) return;
    if (cur.kind === 'pinch') {
      if (two == null) return;
      const turned = ((two.a - cur.a0) * 180) / Math.PI;
      const it = cur.id == null ? null : itemOf(mm, cur.id);
      if (it != null && Math.abs(turned) > 10 && Math.abs(two.d / cur.d0 - 1) < 0.15) {
        setLive({ item: { ...it, rot: Math.round((cur.rot0 + turned) / 15) * 15 } });
        return;
      }
      setLive({ view: zoomAbout(cur.view, two.d / cur.d0, cur.mid.x, cur.mid.y) });
      return;
    }
    if (cur.kind === 'pan') {
      setLive({ view: { ...cur.view, ox: cur.view.ox + g.dx, oy: cur.view.oy + g.dy } });
      return;
    }
    const it = itemOf(mm, cur.id);
    if (it == null) return;
    const s = mm.shown.s;
    if (cur.kind === 'move') {
      const raw = {
        ...it,
        x: snapped(cur.from.x + g.dx / s, mm.snap),
        y: snapped(cur.from.y + g.dy / s, mm.snap),
      };
      const held = { ...raw, ...heldInside(raw, mm.room) };
      setLive({
        item: held,
        ghost: { ...it, id: `ghost-${it.id}` },
        tip: {
          words: say.where(length(mm, held.x), length(mm, held.y)),
          at: { x: held.x, y: held.y },
        },
      });
      return;
    }
    const p = local(e);
    const lp = turn(
      { x: p.x - (mm.shown.ox + it.x * s), y: p.y - (mm.shown.oy + it.y * s) },
      -it.rot,
    );
    const reach = reachOf(it, s, handlePoints(it, s, mm)[cur.handle] ?? { x: 0, y: 0 });
    const round = it.kind === 'round' || it.kind === 'cocktail';
    const next = round
      ? {
          ...it,
          d: sideFrom(Math.max(Math.abs(lp.x), Math.abs(lp.y)), Math.max(reach.x, reach.y), s),
        }
      : {
          ...it,
          w: cur.handle % 4 === 1 ? it.w : sideFrom(lp.x, reach.x, s),
          l: cur.handle % 4 === 3 ? it.l : sideFrom(lp.y, reach.y, s),
        };
    const across = round ? next.d : next.w;
    setLive({
      item: next,
      tip: {
        words: (round ? say.diameterTip : say.widthTip)(sizeOf(mm, across)),
        at: { x: it.x + across / 2, y: it.y },
      },
    });
  };
  const end = (_: GestureResponderEvent, g: PanResponderGestureState) => {
    const cur = gesture;
    const shown = live;
    gesture = null;
    setLive(null);
    if (cur == null) return;
    if (cur.kind === 'pan') {
      if (Math.hypot(g.dx, g.dy) < 8)
        dispatch({ type: 'tapFloor', at: toRoom(cur.start, cur.view) });
      else if (shown?.view != null) dispatch({ type: 'view', view: shown.view });
    } else if (cur.kind === 'pinch') {
      if (shown?.view != null) dispatch({ type: 'view', view: shown.view });
      if (shown?.item != null) dispatch({ type: 'turned', id: shown.item.id, rot: shown.item.rot });
    } else if (shown?.item != null) {
      const it = shown.item;
      if (cur.kind === 'move') dispatch({ type: 'moved', id: it.id, at: { x: it.x, y: it.y } });
      else dispatch({ type: 'resized', id: it.id, d: it.d, w: it.w, l: it.l });
    }
  };
  const { panHandlers } = PanResponder.create({
    onStartShouldSetPanResponderCapture: (e) =>
      touches(e).length >= 2 || handleAt(local(e)) != null,
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponderCapture: (e, g) =>
      touches(e).length >= 2 || Math.hypot(g.dx, g.dy) > 8,
    onMoveShouldSetPanResponder: (_, g) => Math.hypot(g.dx, g.dy) > 8,
    onPanResponderGrant: begin,
    onPanResponderMove: move,
    onPanResponderRelease: end,
    onPanResponderTerminate: end,
    onPanResponderTerminationRequest: () => false,
  });
  return {
    panHandlers,
    sync: (next: Seating) => {
      m = next;
    },
    place: (at: Point) => {
      origin = at;
    },
  };
}

/** Where a message bar over the room ends, so the room's name can stay out from under it. */
export interface BarBox {
  top: number;
  right: number;
  bottom: number;
}

/** The iPad's room by finger (sc-5033): a tap chooses or seats, a drag moves and snaps, a handle resizes, two fingers zoom or turn. */
export function RoomSurface({
  m,
  dispatch,
  width,
  height,
  viewsEnd = 0,
  printStart = 0,
  bar = null,
  foot = null,
  caption: drawCaption = true,
  captionSize = null,
  captionRow = null,
  onHold,
}: {
  m: Seating;
  dispatch: (action: Action) => void;
  width: number;
  height: number;
  viewsEnd?: number;
  printStart?: number;
  bar?: BarBox | null;
  /** The top of the controls at the room's foot, the label's lowest edge (sc-150266). */
  foot?: number | null;
  caption?: boolean;
  captionSize?: CaptionSize | null;
  /** The room's name and dimensions, when they take their own row under the view switch and Print (sc-208108). */
  captionRow?: CaptionSize | null;
  /** Whether a finger is on the plan, so what scrolls around it stays still while the plan moves (sc-204115). */
  onHold?: (held: boolean) => void;
}) {
  const box = useRef<ViewInstance>(null);
  const [live, setLive] = useState<Live | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [gestures] = useState(() => roomGestures(dispatch, setLive));
  useEffect(() => gestures.sync(m), [gestures, m]);
  const measure = () => box.current?.measure((_x, _y, _w, _h, x, y) => gestures.place({ x, y }));
  const [fingers] = useState(() => new Set<number>());
  const lift = (e: GestureResponderEvent) => {
    e.nativeEvent.changedTouches.forEach(({ identifier }) => fingers.delete(identifier));
    onHold?.(fingers.size > 0);
  };
  useEffect(() => () => onHold?.(false), [onHold]);
  const v = live?.view ?? m.shown;

  if (v == null) return <View ref={box} style={styles.fill} onLayout={measure} />;
  const shown = live?.item;
  const ghost = live?.ghost ?? (m.ghost == null ? null : { ...m.ghost, id: `ghost-${m.ghost.id}` });
  const items = [
    ...(ghost == null ? [] : [ghost]),
    ...m.items.map((it) => (shown != null && it.id === shown.id ? shown : it)),
  ];
  const looks = looksOf({ ...m, items }, hover, HANDLE_DRAWN);
  if (ghost != null) looks[ghost.id] = { faint: true };
  const tip = live?.tip ?? m.tip;
  const detail = detailOf(v.s);
  const nameTop = v.oy - 26;
  const beside = viewsEnd > 0 && nameTop < VIEWS_BAND + 4;
  const toolsEnd = printStart > 0 ? printStart : width;
  const under =
    !beside &&
    bar != null &&
    v.ox < bar.right &&
    nameTop + NAME_LINE > bar.top &&
    nameTop < bar.bottom + tokens.spaceXxs;
  const row = captionRow == null ? null : rowPlace(captionRow, v, width, bar);
  const caption = beside
    ? {
        left: besideLeft(captionSize, v.ox, viewsEnd, toolsEnd),
        top: NAME_BESIDE_VIEWS,
        maxWidth: toolsEnd - viewsEnd - 2 * tokens.spaceMd,
      }
    : { left: v.ox, top: under && bar != null ? bar.bottom + tokens.spaceXxs : nameTop };
  return (
    <View
      ref={box}
      style={styles.fill}
      onLayout={measure}
      {...gestures.panHandlers}
      onStartShouldSetResponderCapture={(e) => {
        measure();
        return gestures.panHandlers.onStartShouldSetResponderCapture?.(e) ?? false;
      }}
      onTouchStart={(e) => {
        e.nativeEvent.changedTouches.forEach(({ identifier }) => fingers.add(identifier));
        onHold?.(true);
      }}
      onTouchEnd={lift}
      onTouchCancel={lift}
    >
      <RoomDrawing
        m={m}
        v={v}
        width={width}
        height={height}
        items={items}
        looks={looks}
        keepOut={toolsOver(width, viewsEnd, printStart)}
      >
        {drawCaption && (
          <Text
            size={12.5}
            weight="semibold"
            accessibilityRole="header"
            accessibilityLabel={say.roomLabel(
              m.room.name,
              length(m, m.room.w),
              length(m, m.room.l),
            )}
            numberOfLines={row == null ? 1 : undefined}
            style={[
              styles.roomLine,
              row == null ? caption : { left: row.left, top: row.top, maxWidth: row.maxWidth },
              (row == null ? beside || under : row.over) && styles.roomLineOver,
            ]}
            testID="seating.roomCaption"
          >
            {roomLine(m)}
          </Text>
        )}
        {m.items.map((it) => {
          const b = bounds(it);
          const w = Math.max(48, 2 * b.x * v.s);
          const h = Math.max(48, 2 * b.y * v.s);
          return (
            <Pressable
              key={it.id}
              onPress={() => dispatch({ type: 'tapItem', id: it.id })}
              onPressIn={() => m.picked != null && setHover(it.id)}
              onPressOut={() => setHover(null)}
              style={[
                styles.hit,
                {
                  left: v.ox + it.x * v.s - w / 2,
                  top: v.oy + it.y * v.s - h / 2,
                  width: w,
                  height: h,
                },
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: m.chosen === it.id }}
              accessibilityLabel={
                accName(m, it) +
                (detail === 'near' || proposedIn(it) === 0 ? '' : SP.tableProposed(proposedIn(it)))
              }
              testID={`seating.item.${it.id}`}
            />
          );
        })}
        {detail === 'near' &&
          m.items.flatMap((it) =>
            chairPoints(it).map((p0, i) => {
              const p = turn(p0, it.rot);
              return (
                <Pressable
                  key={`${it.id}.${i}`}
                  onPress={() => dispatch({ type: 'tapChair', id: it.id, chair: i })}
                  style={[
                    styles.hit,
                    styles.chair,
                    {
                      left: v.ox + (it.x + p.x) * v.s - CHAIR_HIT / 2,
                      top: v.oy + (it.y + p.y) * v.s - CHAIR_HIT / 2,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`${it.name}, ${say.chairName(i + 1, chairWord(it, i))}`}
                  testID={`seating.chair.${it.id}.${i}`}
                />
              );
            }),
          )}
        {tip != null && (
          <DragTip
            words={tip.words}
            at={{ x: v.ox + tip.at.x * v.s, y: v.oy + tip.at.y * v.s }}
            area={tipArea(width, height, bar, foot)}
          />
        )}
      </RoomDrawing>
    </View>
  );
}

function DragTip({ words, at, area }: { words: string; at: Point; area: Box }) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const place = tipPlace(at, size?.w ?? 0, size?.h ?? 0, area);
  return (
    <View
      pointerEvents="none"
      {...hidden}
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      style={[
        styles.tip,
        size == null && styles.unmeasured,
        { transform: [{ translateX: place.x }, { translateY: place.y }] },
      ]}
      testID="seating.dragTip"
    >
      <Text size={13} weight="semibold" accessible={false} style={[styles.tipText, styles.figures]}>
        {words}
      </Text>
    </View>
  );
}

/** The view switch at the canvas's top left and Print at its top right, over the room (#144101). */
function toolsOver(width: number, viewsEnd: number, printStart: number): Box[] {
  return [
    ...(viewsEnd > 0 ? [{ x: 0, y: 0, w: viewsEnd + tokens.spaceXs, h: VIEWS_BAND }] : []),
    ...(printStart > 0
      ? [
          {
            x: printStart - tokens.spaceXs,
            y: 0,
            w: width - printStart + tokens.spaceXs,
            h: VIEWS_BAND,
          },
        ]
      : []),
  ];
}

/** The small map at 200% and up: the whole room, the view's rectangle in Violet. */
export function MiniMap({
  m,
  v,
  width,
  height,
}: {
  m: Seating;
  v: Shown;
  width: number;
  height: number;
}) {
  const s = Math.min(160 / m.room.w, 120 / m.room.l);
  const map = { s, ox: 0, oy: 0 };
  return (
    <View {...hidden} style={styles.minimap}>
      <Svg width={m.room.w * s} height={m.room.l * s}>
        <Rect x={0} y={0} width={m.room.w * s} height={m.room.l * s} fill={tokens.colorCard} />
        {m.items.map((it) => (
          <G key={it.id}>
            {itemShape({
              m,
              it,
              v: map,
              detail: 'out',
              look: {},
              chosenChair: null,
              labels: [],
              badges: [],
            })}
          </G>
        ))}
        <Rect
          x={0.75}
          y={0.75}
          width={m.room.w * s - 1.5}
          height={m.room.l * s - 1.5}
          fill="none"
          stroke={tokens.colorInk}
          strokeWidth={1.5}
        />
        <Rect
          x={(-v.ox / v.s) * s}
          y={(-v.oy / v.s) * s}
          width={(width / v.s) * s}
          height={(height / v.s) * s}
          fill={VIOLET}
          fillOpacity={0.12}
          stroke={VIOLET}
          strokeWidth={2}
        />
      </Svg>
    </View>
  );
}

/** The iPhone's room card: the zoomed-out drawing to find a table, its names only and none crossing another (sc-31783), one labelled image to a screen reader (sc-4027). */
export function RoomCard({ m, lit }: { m: Seating; lit: readonly string[] }) {
  const [width, setWidth] = useState(362);
  const inner = width - 16;
  const s = (inner - 12) / m.room.w;
  const height = Math.round(m.room.l * s) + 12;
  const looks: Record<string, Look> = {};
  lit.forEach((id) => (looks[id] = { lit: true }));
  const freeTables = m.items.filter((it) => lit.includes(it.id)).map((it) => it.name);
  const unproposed = useMemo(() => markedOn(m.items, []), [m.items]);
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${say.roomLabel(m.room.name, length(m, m.room.w), length(m, m.room.l))}${freeTables.length > 0 ? `. ${freeTables.join(', ')}` : ''}`}
      style={styles.card}
      onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}
    >
      <View style={{ width: inner, height }}>
        <RoomDrawing
          m={m}
          v={{ s, ox: 6, oy: 6 }}
          width={inner}
          height={height}
          items={unproposed}
          looks={looks}
          grid={false}
          names={cardNames(m.items, { s, ox: 6, oy: 6 }, m.room)}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, overflow: 'hidden' },
  label: {
    position: 'absolute',
    width: 160,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  figures: { fontVariant: ['tabular-nums'] },
  plate: { backgroundColor: tokens.colorCard, paddingHorizontal: 3, borderRadius: 2 },
  roomLine: { position: 'absolute', color: tokens.colorInkSecondary },
  roomLineOver: {
    paddingHorizontal: tokens.spaceSm,
    paddingVertical: tokens.spaceXxs,
    borderRadius: tokens.spaceSm,
    overflow: 'hidden',
    backgroundColor: tokens.colorCard,
  },
  hit: { position: 'absolute' },
  chair: { width: CHAIR_HIT, height: CHAIR_HIT, borderRadius: CHAIR_HIT / 2 },
  tip: {
    position: 'absolute',
    left: 0,
    top: 0,
    paddingHorizontal: tokens.spaceMd,
    paddingVertical: tokens.spaceXs,
    borderRadius: tokens.spaceMd,
    backgroundColor: tokens.colorInk,
  },
  tipText: { color: tokens.colorInkOnDark },
  unmeasured: { opacity: 0 },
  minimap: {
    padding: tokens.spaceXs,
    borderRadius: 14,
    backgroundColor: tokens.colorCard,
    ...tokens.elevationNative.raised.ios,
    elevation: 4,
  },
  card: {
    padding: tokens.spaceSm,
    borderRadius: tokens.spaceXxl,
    backgroundColor: tokens.colorInset,
    overflow: 'hidden',
  },
});
