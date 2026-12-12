import { type ReactNode, useMemo } from 'react';

import { type Item, type Plan, EVENT_NAME, SW, say } from './seating.ts';
import { type Chip, grown, scaleBar } from './printFeatures.ts';
import {
  type Overview,
  type PartPage,
  type Parts,
  MATCH_PT,
  PART_NAME_PAD,
  PART_NAME_PT,
  cellsOf,
  partName,
  partsLayout,
  pixelsOf,
  pngNames,
  PNG_DPI,
  A4,
  LETTER,
  turned,
} from './printParts.ts';
import {
  ChipMarks,
  FeatureMarks,
  KeyTable,
  PaperFoot,
  PaperHead,
  RefMarks,
  Sheet,
  SheetLegend,
  ItemShapes,
} from './SeatingPrint.tsx';

/** sc-5032's legend says "Wheelchair space" only on a page that draws one. */
function spaced(items: readonly Item[]): boolean {
  return items.some((item) => item.chairs.some((chair) => chair.space === true));
}

function Foot({ file, page }: { file: string | null; page: string }) {
  return file == null ? (
    <PaperFoot doc={SW.floorPlan} page={page} />
  ) : (
    <footer className="sp-foot">
      <span className="sp-file">{file}</span>
      <span>{page}</span>
    </footer>
  );
}

function ScaleMark({ fit, walls }: { fit: PartPage['fit']; walls: PartPage['frame'] }) {
  const bar = scaleBar(fit, walls);

  return (
    <>
      <rect className="sp-ink" x={bar.bar.x} y={bar.bar.y} width={bar.bar.w} height={bar.bar.h} />
      <text className="sp-label" x={bar.label.x} y={bar.label.y} dominantBaseline="central">
        {bar.label.text}
      </text>
    </>
  );
}

/** sc-124567: page 1, the whole room at the unkeyed sheet's scale with its features' names and each part outlined and named; no item's name, count or reference. */
function OverviewSheet({
  plan,
  overview,
  parts,
  file,
  page,
}: {
  plan: Plan;
  overview: Overview;
  parts: Extract<Parts, { refused: false }>;
  file: string | null;
  page: string;
}) {
  const { size, fit, chips, names } = overview;
  const [w, h] = size;
  const room = plan.room!;
  const walls = {
    x0: fit.ox,
    y0: fit.oy,
    x1: fit.ox + room.w * fit.s,
    y1: fit.oy + room.l * fit.s,
  };
  const [cols, rows] = parts.grid;
  const head = say(SW.overviewHead, { document: SW.floorPlan });

  return (
    <Sheet size={size} label={`${SW.floorPlan}, ${head}`}>
      <PaperHead doc={head} />
      <svg
        className="sp-art"
        width={w}
        height={h - 60}
        viewBox={`0 0 ${w} ${h - 60}`}
        role="img"
        aria-label={`${SW.floorPlan}, ${room.name}`}
        data-overview={`${cols}x${rows}`}
      >
        {(plan.features ?? []).length > 0 && <FeatureMarks plan={plan} fit={fit} />}
        <rect
          className="sp-walls"
          x={walls.x0}
          y={walls.y0}
          width={walls.x1 - walls.x0}
          height={walls.y1 - walls.y0}
        />
        {plan.items.map((item) => (
          <ItemShapes key={item.id} item={item} fit={fit} />
        ))}
        <g aria-hidden="true">
          {Array.from({ length: cols - 1 }, (_, at) => {
            const x = walls.x0 + ((at + 1) * (walls.x1 - walls.x0)) / cols;

            return (
              <line
                key={`c${at}`}
                className="sp-part-edge"
                x1={x}
                x2={x}
                y1={walls.y0}
                y2={walls.y1}
              />
            );
          })}
          {Array.from({ length: rows - 1 }, (_, at) => {
            const y = walls.y0 + ((at + 1) * (walls.y1 - walls.y0)) / rows;

            return (
              <line
                key={`r${at}`}
                className="sp-part-edge"
                x1={walls.x0}
                x2={walls.x1}
                y1={y}
                y2={y}
              />
            );
          })}
        </g>
        {(plan.features ?? []).length > 0 && <ChipMarks chips={chips as Chip[]} />}
        {names.map((name) => (
          <g key={name.letter} className="sp-part-name" data-part={name.letter}>
            <rect
              x={name.box.x0}
              y={name.box.y0}
              width={name.box.x1 - name.box.x0}
              height={name.box.y1 - name.box.y0}
              rx="2"
            />
            <text
              x={name.box.x0 + PART_NAME_PAD}
              y={(name.box.y0 + name.box.y1) / 2}
              fontSize={PART_NAME_PT}
              dominantBaseline="central"
            >
              {name.text}
            </text>
          </g>
        ))}
        <ScaleMark fit={fit} walls={walls} />
      </svg>
      <SheetLegend plan={plan} keyed={null} spaced={spaced(plan.items)} />
      <Foot file={file} page={page} />
    </Sheet>
  );
}

/** sc-124567: the key plan, the whole room's outline with each part's letter and this part filled; an artifact in the PDF. */
function KeyPlan({
  plan,
  page,
  grid,
}: {
  plan: Plan;
  page: PartPage;
  grid: readonly [number, number];
}) {
  const { keyPlan } = page;
  const room = plan.room!;
  const k = (keyPlan.x1 - keyPlan.x0) / room.w;

  return (
    <g aria-hidden="true" className="sp-key-plan" data-key-plan={page.cell.letter}>
      {cellsOf(plan, grid[0], grid[1]).map((cell) => {
        const mine = cell.letter === page.cell.letter;
        const x = keyPlan.x0 + cell.box.x0 * k;
        const y = keyPlan.y0 + cell.box.y0 * k;
        const cw = (cell.box.x1 - cell.box.x0) * k;
        const cl = (cell.box.y1 - cell.box.y0) * k;

        return (
          <g key={cell.letter} className={mine ? 'is-this' : undefined}>
            <rect className="sp-key-plan-cell" x={x} y={y} width={cw} height={cl} />
            <text
              className="sp-key-plan-letter"
              x={x + cw / 2}
              y={y + cl / 2}
              fontSize={MATCH_PT}
              textAnchor="middle"
              dominantBaseline="central"
            >
              {cell.letter}
            </text>
          </g>
        );
      })}
      <rect
        className="sp-key-plan-walls"
        x={keyPlan.x0}
        y={keyPlan.y0}
        width={keyPlan.x1 - keyPlan.x0}
        height={keyPlan.y1 - keyPlan.y0}
      />
    </g>
  );
}

/** sc-124567: a part's page, at the one scale every part page shares: its own items with their references and key, its neighbours' items in grey past each named match line, and the key plan. */
function PartSheet({
  plan,
  page,
  grid,
  file,
  number,
}: {
  plan: Plan;
  page: PartPage;
  grid: readonly [number, number];
  file: string | null;
  number: string;
}) {
  const {
    size,
    fit,
    frame,
    part,
    own,
    grey,
    refs,
    key,
    matches,
    cell,
    chips,
    greyFeatures,
    reach,
  } = page;
  const greyIds = new Set(greyFeatures.map((one) => one.id));
  const drawn = (plan.features ?? []).filter((one) => !greyIds.has(one.id));
  const [w, h] = size;
  const room = plan.room!;
  const name = partName(cell.letter);
  const head = say(SW.partHead, { document: SW.floorPlan, part: name });
  const clip = `sp-frame-${cell.letter}`;
  const ownClip = `sp-own-${cell.letter}`;
  const edge = grown(frame, 2);

  return (
    <Sheet size={size} label={`${SW.floorPlan}, ${name}`}>
      <PaperHead doc={head} />
      <svg
        className="sp-art is-keyed"
        width={w}
        height={h - 60}
        viewBox={`0 0 ${w} ${h - 60}`}
        role="img"
        aria-label={`${SW.floorPlan}, ${room.name}, ${name}`}
        data-part-page={cell.letter}
        data-scale={fit.s.toFixed(5)}
      >
        <defs>
          <clipPath id={clip}>
            <rect x={edge.x0} y={edge.y0} width={edge.x1 - edge.x0} height={edge.y1 - edge.y0} />
          </clipPath>
          <clipPath id={ownClip}>
            <rect
              x={reach.x0}
              y={reach.y0}
              width={reach.x1 - reach.x0}
              height={reach.y1 - reach.y0}
            />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clip})`}>
          {drawn.length > 0 && <FeatureMarks plan={{ ...plan, features: drawn }} fit={fit} />}
          <rect
            className="sp-walls"
            x={fit.ox}
            y={fit.oy}
            width={room.w * fit.s}
            height={room.l * fit.s}
          />
          <g className="sp-grey" aria-hidden="true">
            {greyFeatures.length > 0 && (
              <FeatureMarks plan={{ ...plan, features: greyFeatures }} fit={fit} />
            )}
            {grey.map((item) => (
              <ItemShapes key={item.id} item={item} fit={fit} />
            ))}
          </g>
        </g>
        <g clipPath={`url(#${ownClip})`} data-own-clip={cell.letter}>
          {own.map((item) => (
            <ItemShapes key={item.id} item={item} fit={fit} />
          ))}
        </g>
        <g aria-hidden="true">
          {matches.map((match) => (
            <g key={match.side} className="sp-match" data-match={match.letter}>
              <line x1={match.from[0]} y1={match.from[1]} x2={match.to[0]} y2={match.to[1]} />
              <text
                x={match.label.x}
                y={match.label.y}
                fontSize={MATCH_PT}
                textAnchor="middle"
                dominantBaseline="central"
                transform={
                  match.label.turn === 0
                    ? undefined
                    : `rotate(${match.label.turn} ${match.label.x} ${match.label.y})`
                }
              >
                {partName(match.letter)}
              </text>
            </g>
          ))}
        </g>
        <RefMarks refs={refs} />
        {chips.length > 0 && (
          <g aria-hidden="true" data-part-names={cell.letter}>
            <ChipMarks chips={chips} />
          </g>
        )}
        <KeyPlan plan={plan} page={page} grid={grid} />
        <ScaleMark fit={{ ...fit, ox: frame.x0 }} walls={{ ...part, y1: frame.y1 }} />
      </svg>
      <KeyTable keyed={key} w={w} h={h} />
      <SheetLegend plan={plan} keyed={key} spaced={spaced([...own, ...grey])} />
      <Foot file={file} page={number} />
    </Sheet>
  );
}

/** sc-124567: "{event} – Floor plan.zip", what the Image (PNG) gives for a plan on several pages: one PNG per page at 300 dpi, named by what it shows. */
function ZipListing({
  names,
  sizes,
}: {
  names: readonly string[];
  sizes: readonly (readonly [number, number])[];
}) {
  return (
    <section className="sp-zip" aria-labelledby="sp-zip-name">
      <h2 id="sp-zip-name">{say(SW.zipFile, { event: EVENT_NAME, document: SW.floorPlan })}</h2>
      <p>{SW.zipHeading}</p>
      <ul>
        {names.map((name, at) => {
          const [pw, ph] = pixelsOf(sizes[at]!);

          return (
            <li key={name}>
              <span className="sp-zip-file">{name}</span>
              <span className="sp-zip-size">
                {say(SW.zipPixels, { w: pw, h: ph, dpi: PNG_DPI })}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** sc-124567: a Floor plan too dense for one page, as the PDF (or each PNG in the .zip): the overview, then a page per part. */
export function PartsDocument({
  plan,
  paper,
  ext,
}: {
  plan: Plan;
  paper: 'A4' | 'Letter';
  ext: 'pdf' | 'png';
}) {
  const size = paper === 'A4' ? A4 : LETTER;
  const parts = useMemo(() => partsLayout(plan, size), [plan, size]);
  let out: ReactNode = null;

  if (!parts.refused) {
    const m = parts.pages.length + 1;
    const files = ext === 'png' ? pngNames(EVENT_NAME, parts) : null;
    const room = plan.room!;
    const sizes = [turned(size, room.w, room.l), ...parts.pages.map((page) => page.size)];

    out = (
      <>
        {files != null && <ZipListing names={files} sizes={sizes} />}
        <OverviewSheet
          plan={plan}
          overview={parts.overview}
          parts={parts}
          file={files?.[0] ?? null}
          page={say(SW.page, { n: 1, m })}
        />
        {parts.pages.map((page, at) => (
          <PartSheet
            key={page.cell.letter}
            plan={plan}
            page={page}
            grid={parts.grid}
            file={files?.[at + 1] ?? null}
            number={say(SW.page, { n: at + 2, m })}
          />
        ))}
      </>
    );
  }
  return out;
}
