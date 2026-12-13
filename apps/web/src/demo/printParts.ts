import {
  type Box,
  type Chip,
  type Fit,
  type Solid,
  PLAN_FOOT,
  PRINTABLE,
  TOP,
  chipBox,
  crosses,
  cuts,
  furnitureOf,
  grown,
  hits,
  printLayout,
  scaleBar,
  segmentsOf,
  textWidth,
} from './printFeatures.ts';
import {
  type Key,
  type Ref,
  KEY_GAP,
  KEY_SIZES,
  PLAN_LEFT,
  keyOf,
  placeRefs,
  referencesOf,
} from './printKey.ts';
import { partChips, stripFeatures } from './printPartNames.ts';
import type { Feature } from './roomFeatures.ts';
import { type Item, type Plan, type Point, SW, bounds, say } from './seating.ts';

/** sc-124567: 2, else 4, else 6, else 9 equal parts, as [along the room's longer side, along its shorter]. */
export const GRIDS = [
  [2, 1],
  [2, 2],
  [3, 2],
  [3, 3],
] as const;
export const A4: readonly [number, number] = [595, 842];
export const LETTER: readonly [number, number] = [612, 792];
/** On a portrait page the head's event line runs to two lines, so the plan and the key start lower. */
export const TOP_TALL = 108;
export const KEY_PLAN = 44;
const KEY_PLAN_GAP = 10;
/** The strip of a neighbouring part a page shows past each match line, which holds the line's name. */
export const BLEED = 16;
export const MATCH_PT = 8;
/** sc-155551: a reference ends this far inside its part on a match-line edge, the gap it keeps from another reference. */
const MATCH_CLEAR = 1;
export const PART_NAME_PT = 12;
export const PART_NAME_PAD = 5;

export type Side = 'top' | 'right' | 'bottom' | 'left';

export interface Cell {
  letter: string;
  col: number;
  row: number;
  /** In the room, in cm. */
  box: Box;
}

export interface Match {
  side: Side;
  letter: string;
  from: Point;
  to: Point;
  label: { x: number; y: number; turn: number };
}

export interface PartPage {
  cell: Cell;
  size: readonly [number, number];
  fit: Fit;
  part: Box;
  frame: Box;
  /** sc-149337: where the part's own items are cut off: the strip's outer edge past a match line, the page at an outer wall. */
  reach: Box;
  own: Item[];
  grey: Item[];
  refs: Ref[];
  key: Key;
  keyPlan: Box;
  matches: Match[];
  /** sc-145401: the names of the features inside the part, and the features seen only past a match line, grey. */
  chips: Chip[];
  greyFeatures: Feature[];
}

export interface PartName {
  letter: string;
  text: string;
  box: Box;
}

export interface Overview {
  size: readonly [number, number];
  fit: Fit;
  chips: Chip[];
  names: PartName[];
}

export type Parts =
  | {
      refused: false;
      grid: readonly [cols: number, rows: number];
      cells: Cell[];
      overview: Overview;
      pages: PartPage[];
      px: number;
    }
  | { refused: true };

export function partName(letter: string): string {
  return say(SW.partName, { letter });
}

export function turned(paper: readonly [number, number], w: number, l: number): [number, number] {
  const long = Math.max(...paper);
  const short = Math.min(...paper);

  return w >= l ? [long, short] : [short, long];
}

export function cellsOf(plan: Plan, cols: number, rows: number): Cell[] {
  const room = plan.room!;
  const cw = room.w / cols;
  const cl = room.l / rows;

  return Array.from({ length: cols * rows }, (_, at) => {
    const col = at % cols;
    const row = Math.floor(at / cols);

    return {
      letter: String.fromCharCode(65 + at),
      col,
      row,
      box: { x0: col * cw, y0: row * cl, x1: (col + 1) * cw, y1: (row + 1) * cl },
    };
  });
}

/** The part holding the item's centre; on an edge between parts, the earlier letter. */
export function ownerOf(item: Item, plan: Plan, cols: number, rows: number): number {
  const room = plan.room!;
  const at = (v: number, length: number, count: number) =>
    Math.min(count - 1, Math.max(0, Math.ceil((v / length) * count - 1e-9) - 1));

  return at(item.y, room.l, rows) * cols + at(item.x, room.w, cols);
}

export function scaledBox(box: Box, fit: Fit): Box {
  return {
    x0: fit.ox + box.x0 * fit.s,
    y0: fit.oy + box.y0 * fit.s,
    x1: fit.ox + box.x1 * fit.s,
    y1: fit.oy + box.y1 * fit.s,
  };
}

function namesOf(plan: Plan, fit: Fit, cells: readonly Cell[], chips: readonly Chip[]): PartName[] {
  const solids = furnitureOf(plan, fit);
  const named = chips.map((chip) => grown(chipBox(chip.x, chip.y, chip.w, chip.h), 1));

  return cells.map((cell) => {
    const text = partName(cell.letter);
    const w = textWidth(text, PART_NAME_PT) * 1.04 + PART_NAME_PAD * 2;
    const h = PART_NAME_PT + PART_NAME_PAD;
    const part = scaledBox(cell.box, fit);
    const inset = 4;
    const spots: Point[] = [
      [part.x0 + inset, part.y0 + inset],
      [part.x1 - inset - w, part.y0 + inset],
      [part.x0 + inset, part.y1 - inset - h],
      [part.x1 - inset - w, part.y1 - inset - h],
    ];
    const boxes = spots.map(([x, y]) => ({ x0: x, y0: y, x1: x + w, y1: y + h }));
    const clear = boxes.find(
      (box) =>
        solids.every((solid) => !hits(box, solid)) && named.every((one) => !crosses(box, one)),
    );

    return { letter: cell.letter, text, box: clear ?? boxes[0]! };
  });
}

/** A match line's name as drawn, upright or turned. */
export function matchBox({ letter, label }: Match): Box {
  const half = (textWidth(partName(letter), MATCH_PT) * 1.04) / 2 + 2;

  return label.turn === 0
    ? {
        x0: label.x - half,
        y0: label.y - MATCH_PT / 2,
        x1: label.x + half,
        y1: label.y + MATCH_PT / 2,
      }
    : {
        x0: label.x - MATCH_PT / 2,
        y0: label.y - half,
        x1: label.x + MATCH_PT / 2,
        y1: label.y + half,
      };
}

export const ALONG = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9] as const;

/** sc-149337: a match line's name never covers a reference or a reference's line, and takes the first such spot along its edge clear of the part's own seats too; null when an edge has no spot clear of the references. */
export function matchesOf(
  cell: Cell,
  cols: number,
  rows: number,
  part: Box,
  solids: readonly Solid[],
  refs: readonly Ref[],
  named: (letter: string) => string = partName,
): Match[] | null {
  const letter = (col: number, row: number) => String.fromCharCode(65 + row * cols + col);
  const off = BLEED / 2;
  const sides: { side: Side; col: number; row: number; from: Point; to: Point; turn: number }[] = [
    {
      side: 'top',
      col: cell.col,
      row: cell.row - 1,
      from: [part.x0, part.y0],
      to: [part.x1, part.y0],
      turn: 0,
    },
    {
      side: 'right',
      col: cell.col + 1,
      row: cell.row,
      from: [part.x1, part.y0],
      to: [part.x1, part.y1],
      turn: -90,
    },
    {
      side: 'bottom',
      col: cell.col,
      row: cell.row + 1,
      from: [part.x0, part.y1],
      to: [part.x1, part.y1],
      turn: 0,
    },
    {
      side: 'left',
      col: cell.col - 1,
      row: cell.row,
      from: [part.x0, part.y0],
      to: [part.x0, part.y1],
      turn: -90,
    },
  ];

  const lines = refs.flatMap((ref) => segmentsOf(ref.leader));
  const matches = sides
    .filter((one) => one.col >= 0 && one.col < cols && one.row >= 0 && one.row < rows)
    .map(({ side, col, row, from, to, turn }): Match | null => {
      const name = letter(col, row);
      const half = (textWidth(named(name), MATCH_PT) * 1.04) / 2 + 2;
      const level = side === 'top' ? -off : side === 'bottom' ? off : 0;
      const across = side === 'left' ? -off : side === 'right' ? off : 0;
      const spots = ALONG.map((t): Point => [
        from[0] + (to[0] - from[0]) * t + across,
        from[1] + (to[1] - from[1]) * t + level,
      ]);
      const boxOf = ([x, y]: Point): Box =>
        turn === 0
          ? { x0: x - half, y0: y - MATCH_PT / 2, x1: x + half, y1: y + MATCH_PT / 2 }
          : { x0: x - MATCH_PT / 2, y0: y - half, x1: x + MATCH_PT / 2, y1: y + half };
      const unlabelled = spots.filter((one) => {
        const wide = grown(boxOf(one), 1);

        return (
          refs.every((ref) => !crosses(wide, ref.box)) &&
          lines.every((segment) => !cuts(segment, wide))
        );
      });
      const spot =
        unlabelled.find((one) => solids.every((solid) => !hits(boxOf(one), solid))) ??
        unlabelled[0];

      return spot == null
        ? null
        : { side, letter: name, from, to, label: { x: spot[0], y: spot[1], turn } };
    });

  return matches.every((one) => one != null) ? matches : null;
}

interface Draft {
  cell: Cell;
  own: Item[];
  key: Key;
  area: Box;
  bleed: Record<Side, number>;
}

/** One grid at one key size: every part page at the one scale the tightest page allows, each reference placed by sc-111738's rules inside its own part; null when a key runs off its page or a reference finds no place. */
function tryGrid(
  plan: Plan,
  paper: readonly [number, number],
  [cols, rows]: readonly [number, number],
  px: number,
  marks: ReadonlyMap<string, string>,
): PartPage[] | null {
  const room = plan.room!;
  const cw = room.w / cols;
  const cl = room.l / rows;
  const size = turned(paper, cw, cl);
  const top = size[0] < size[1] ? TOP_TALL : TOP;
  const drafts: Draft[] = cellsOf(plan, cols, rows).map((cell, at) => {
    const own = plan.items.filter((item) => ownerOf(item, plan, cols, rows) === at);
    const key = keyOf({ ...plan, items: own }, marks, px, size, top + KEY_PLAN + KEY_PLAN_GAP);

    return {
      cell,
      own,
      key,
      area: { x0: PLAN_LEFT, y0: top, x1: key.x0 - KEY_GAP, y1: size[1] - PLAN_FOOT },
      bleed: {
        top: cell.row > 0 ? BLEED : 0,
        right: cell.col < cols - 1 ? BLEED : 0,
        bottom: cell.row < rows - 1 ? BLEED : 0,
        left: cell.col > 0 ? BLEED : 0,
      },
    };
  });

  if (drafts.some((draft) => draft.own.length > 0 && !draft.key.fits)) return null;
  const s = Math.min(
    ...drafts.map(({ area, bleed }) =>
      Math.min(
        (area.x1 - area.x0 - bleed.left - bleed.right) / cw,
        (area.y1 - area.y0 - bleed.top - bleed.bottom) / cl,
      ),
    ),
  );
  const pages: PartPage[] = [];

  for (const { cell, own, key, area, bleed } of drafts) {
    const mid = (area.x0 + area.x1) / 2;
    const x0 = mid - (cw * s + bleed.left + bleed.right) / 2 + bleed.left;
    const y0 = area.y0 + bleed.top;
    const fit: Fit = {
      s,
      ox: x0 - cell.box.x0 * s,
      oy: y0 - cell.box.y0 * s,
      w: size[0],
      h: size[1],
      mid,
      right: key.x0 - KEY_GAP / 2,
    };
    const part = scaledBox(cell.box, fit);
    const frame = {
      x0: part.x0 - bleed.left,
      y0: part.y0 - bleed.top,
      x1: part.x1 + bleed.right,
      y1: part.y1 + bleed.bottom,
    };
    const edge = grown(frame, 2);
    const reach = {
      x0: bleed.left > 0 ? edge.x0 : 0,
      y0: bleed.top > 0 ? edge.y0 : 0,
      x1: bleed.right > 0 ? edge.x1 : size[0],
      y1: bleed.bottom > 0 ? edge.y1 : size[1],
    };
    const mine = new Set(own.map((item) => item.id));
    const grey = plan.items.filter(
      (item) => !mine.has(item.id) && crosses(scaledBox(bounds(item), fit), frame),
    );
    const within = {
      x0: bleed.left > 0 ? part.x0 + MATCH_CLEAR : PRINTABLE,
      y0: bleed.top > 0 ? part.y0 + MATCH_CLEAR : top,
      x1: bleed.right > 0 ? part.x1 - MATCH_CLEAR : (fit.right ?? size[0]),
      y1: bleed.bottom > 0 ? part.y1 - MATCH_CLEAR : part.y1 + 12,
    };
    const refs = placeRefs({ ...plan, items: [...own, ...grey] }, fit, marks, [], true, {
      own: mine,
      within,
    });

    if (refs.some((ref) => !ref.fits)) return null;
    const ratio = room.w / room.l;
    const keyPlan = {
      x0: key.x0,
      y0: top,
      x1: key.x0 + Math.min(key.w, KEY_PLAN * ratio),
      y1: top + Math.min(KEY_PLAN, key.w / ratio),
    };
    const matches = matchesOf(
      cell,
      cols,
      rows,
      part,
      furnitureOf({ ...plan, items: own }, fit),
      refs,
    );

    if (matches == null) return null;
    const chips = partChips({
      plan,
      fit,
      cell: cell.box,
      part,
      frame,
      own,
      grey,
      refs,
      keyPlan,
      matchNames: matches.map(matchBox),
      scale: scaleBar({ ...fit, ox: frame.x0 }, { ...part, y1: frame.y1 }).box,
      top,
      size,
    });

    if (chips.some((chip) => !chip.fits)) return null;

    pages.push({
      cell,
      size,
      fit,
      part,
      frame,
      reach,
      own,
      grey,
      refs,
      key,
      keyPlan,
      matches,
      chips,
      greyFeatures: stripFeatures(plan, cell.box, frame, fit),
    });
  }
  return pages;
}

const PARTS = new WeakMap<Plan, Map<string, Parts>>();

/** sc-124567: a plan sc-111738's keyed sheet cannot label on one page prints as an overview and then a page per part, on the first grid of 2, 4, 6 and 9 on which every reference finds its place at the largest of the key's 8, 7.5 and 7 pt that allows it; past 9 it is refused. */
export function partsLayout(plan: Plan, paper: readonly [number, number]): Parts {
  const known = PARTS.get(plan)?.get(paper.join('x'));

  if (known != null) return known;
  const room = plan.room!;
  const wide = room.w >= room.l;
  const marks = referencesOf(plan);
  let found: Parts = { refused: true };

  search: for (const [along, across] of GRIDS) {
    const grid = wide ? ([along, across] as const) : ([across, along] as const);

    for (const px of KEY_SIZES) {
      const pages = tryGrid(plan, paper, grid, px, marks);

      if (pages == null) continue;
      const size = turned(paper, room.w, room.l);
      const { fit, chips } = printLayout(plan, size);
      const cells = pages.map((page) => page.cell);

      found = {
        refused: false,
        grid,
        cells,
        overview: { size, fit, chips, names: namesOf(plan, fit, cells, chips) },
        pages,
        px,
      };
      break search;
    }
  }
  const byPaper = PARTS.get(plan) ?? new Map<string, Parts>();

  byPaper.set(paper.join('x'), found);
  PARTS.set(plan, byPaper);
  return found;
}

export function pngNames(event: string, parts: Parts): string[] {
  if (parts.refused) return [];
  return [
    say(SW.pngOverview, { event, document: SW.floorPlan }),
    ...parts.pages.map((page) =>
      say(SW.pngPart, { event, document: SW.floorPlan, part: partName(page.cell.letter) }),
    ),
  ];
}

export const PNG_DPI = 300;

/** A4 is 210 × 297 mm, which the sheet rounds to 595 × 842 pt; the PNG takes the paper's own size, 2480 × 3508 px at 300 dpi. */
const EXACT_PT: Readonly<Record<number, number>> = { 595: 595.28, 842: 841.89 };

export function pixelsOf(size: readonly [number, number]): [number, number] {
  const px = (pt: number) => Math.round(((EXACT_PT[pt] ?? pt) / 72) * PNG_DPI);

  return [px(size[0]), px(size[1])];
}
