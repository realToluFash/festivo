import {
  Fragment,
  type ReactNode,
  type Ref as ElementRef,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Link } from 'react-router';

import { Icon } from './SeatingGlyph.tsx';
import {
  type Item,
  type Party,
  type Plan,
  CHAIR_R,
  MADE_AT,
  asOf,
  paperDates,
  readerLocale,
  countryName,
  usualPaper,
  ORGANISATION,
  SEATING_AT,
  SW,
  chairsOf,
  filled,
  isTable,
  say,
  sectionName,
  turn,
  usable,
} from './seating.ts';
import {
  type Chip,
  type Fit,
  CHIP_LINE,
  CHIP_PAD,
  EXIT_MARK,
  hasMarks,
  labelsOf,
  scaleBar,
  PLAN_FOOT,
  TOP,
  spacesOf,
  wallsOf,
} from './printFeatures.ts';
import {
  type Key,
  type Ref,
  KEY_GAP,
  KEY_HEAD_PT,
  KEY_LEGEND_RIGHT,
  KEY_RIGHT,
  LEAST_PT,
  sheetLayout,
} from './printKey.ts';
import { DOT_R } from './printLines.ts';
import { cardNamePt } from './cardName.ts';
import { A4, LETTER } from './printParts.ts';
import { PartsDocument } from './SeatingPrintParts.tsx';
import { WhoDocument } from './SeatingWho.tsx';
import {
  CARD_CJK_NAME,
  CARD_HANGUL_NAME,
  CARD_WORDS_NAME,
  LONG_TABLE_NAME,
  LONG_WORD_EVENT,
  LONG_WORD_MADE_LINES,
  PaperEventContext,
  SAMPLE_PAPER_EVENT,
  footLineOf,
  headLineOf,
  usePaperEvent,
} from './paperEvent.ts';
import { FW } from './roomFeatures.ts';
import { useSeating } from './seatingContext.ts';
import type { Doc, Paper } from './seatingSeed.ts';
import { TextAction } from '../components/SettingsParts.tsx';

const DOCS: readonly {
  doc: Doc;
  name: string;
  line: string;
  files: readonly { key: Doc; word: string; ext: string }[];
}[] = [
  {
    doc: 'lists',
    name: SW.tableLists,
    line: SW.tableListsLine,
    files: [{ key: 'lists', word: SW.pdf, ext: 'pdf' }],
  },
  {
    doc: 'cards',
    name: SW.tableCards,
    line: SW.tableCardsLine,
    files: [{ key: 'cards', word: SW.pdf, ext: 'pdf' }],
  },
  {
    doc: 'floor',
    name: SW.floorPlan,
    line: SW.floorPlanLine,
    files: [
      { key: 'floor', word: SW.pdf, ext: 'pdf' },
      { key: 'floorPng', word: SW.png, ext: 'png' },
    ],
  },
  {
    doc: 'who',
    name: SW.whoSitsWhere,
    line: SW.whoSitsWhereLine,
    files: [{ key: 'who', word: SW.pdf, ext: 'pdf' }],
  },
];

/** Print at a desk (sc-4024, sc-5032, sc-5031): a 400 panel under its button, Paper size, then each document with its own buttons. */
export function PrintPanel({ onClose }: { onClose: () => void }) {
  const { ui, set } = useSeating();
  const box = useRef<HTMLDivElement>(null);
  const { docs, paper, country } = ui.print;
  const usual = usualPaper(country);

  useEffect(() => {
    box.current?.querySelector<HTMLElement>('h2')?.focus();
    const keys = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !box.current?.contains(document.activeElement)) return;
      event.stopPropagation();
      onClose();
    };

    document.addEventListener('keydown', keys);
    return () => document.removeEventListener('keydown', keys);
  }, [onClose]);

  function make(key: Doc): void {
    set((now) => ({
      ...now,
      print: { ...now.print, docs: { ...now.print.docs, [key]: 'preparing' } },
    }));
  }

  return (
    <div ref={box} className="st-float st-print" role="dialog" aria-labelledby="st-print-title">
      <div className="st-print-head">
        <h2 id="st-print-title" tabIndex={-1}>
          {SW.print}
        </h2>
        <button
          type="button"
          className="st-icon-button"
          aria-label={SW.closePrint}
          onClick={onClose}
        >
          <Icon name="clear" size={19} weight={2.2} />
        </button>
      </div>
      {ui.readOnly && <p className="st-line">{SW.readOnly}</p>}
      <fieldset className="st-paper-size">
        <legend className="st-label">{SW.paperSize}</legend>
        {(['A4', 'Letter'] as const).map((size) => (
          <label key={size} className="st-radio">
            <input
              type="radio"
              name="st-paper"
              checked={paper === size}
              onChange={() => set((now) => ({ ...now, print: { ...now.print, paper: size } }))}
            />
            {size === 'A4' ? SW.a4 : SW.letter}
          </label>
        ))}
        <p className="st-line st-paper-usual">
          {say(SW.usualPaper, {
            size: usual === 'A4' ? SW.a4 : SW.letter,
            organisation: ORGANISATION,
            country: countryName(country, readerLocale()),
          })}
        </p>
      </fieldset>
      <ul className="st-docs">
        {DOCS.map((one) => {
          const preparing = one.files.find((file) => docs[file.key] === 'preparing');
          const done = one.files.find((file) => docs[file.key] === 'done');
          const failed = one.files.find((file) => docs[file.key] === 'failed');
          const refused = one.files.some((file) => docs[file.key] === 'refused');
          const ext = done?.key === 'floorPng' && ui.print.parts ? 'zip' : (done?.ext ?? 'pdf');
          const name = footLineOf(SAMPLE_PAPER_EVENT, one.name, ext);

          return (
            <li key={one.doc} className="st-doc">
              <div className="st-doc-row">
                <span className="st-row-words">
                  <span className="st-row-name">{one.name}</span>
                  <span className="st-row-line">{one.line}</span>
                </span>
                {preparing != null ? (
                  <span className="st-preparing" role="status">
                    <span className="st-turning" aria-hidden="true" />
                    {say(SW.preparing, { document: one.name })}
                  </span>
                ) : (
                  <span className="st-doc-files">
                    {one.files.map((file) => (
                      <button
                        key={file.key}
                        type="button"
                        className="st-pill"
                        aria-label={`${one.name}, ${file.word}`}
                        onClick={() => make(file.key)}
                      >
                        <Icon name="download" size={16} weight={2.2} />
                        {file.word}
                      </button>
                    ))}
                  </span>
                )}
              </div>
              {done != null && (
                <p className="st-downloaded" role="status">
                  {say(SW.downloaded, { file: name })}
                </p>
              )}
              {refused && preparing == null && (
                <div className="st-doc-failed">
                  <p className="st-alert is-red" role="alert">
                    <Icon name="alert" size={15} weight={2.2} />
                    <span>
                      {say(ui.print.parts ? SW.printTooDenseParts : SW.printTooDense, {
                        document: one.name,
                      })}
                    </span>
                  </p>
                </div>
              )}
              {failed != null && !refused && (
                <div className="st-doc-failed">
                  <p className="st-alert is-red" role="alert">
                    <Icon name="alert" size={15} weight={2.2} />
                    <span>{say(SW.printFailed, { document: one.name })}</span>
                  </p>
                  <TextAction label={SW.tryAgain} onClick={() => make(failed.key)} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function PaperHead({
  doc,
  count,
  at,
}: {
  doc: string;
  count?: string;
  at?: ElementRef<HTMLElement>;
}) {
  const event = usePaperEvent();

  return (
    <header ref={at} className="sp-head">
      <div>
        <h1>{doc}</h1>
        <p>{headLineOf(event)}</p>
      </div>
      <p className="sp-as-of">
        {say(SW.asOf, { when: asOf(MADE_AT, paperDates(readerLocale())) })}
        {count != null && (
          <>
            <br />
            <span className="sp-count">{count}</span>
          </>
        )}
      </p>
    </header>
  );
}

export function PaperFoot({ doc, page, ext = 'pdf' }: { doc: string; page: string; ext?: string }) {
  const event = usePaperEvent();

  return (
    <footer className="sp-foot">
      <span className="sp-file">{footLineOf(event, doc, ext)}</span>
      <span>{page}</span>
    </footer>
  );
}

export function Sheet({
  size,
  children,
  label,
}: {
  size: readonly [number, number];
  children: ReactNode;
  label: string;
}) {
  return (
    <article className={`sp-sheet is-${size[0]}x${size[1]}`} aria-label={label}>
      {children}
    </article>
  );
}

function dash(item: Item): string | undefined {
  if (item.sec === 'garden') return '5 3';
  return item.sec === 'bar' ? '1.5 2.5' : undefined;
}

function ExitMark({ x, y, size }: { x: number; y: number; size: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size / 16})`}>
      <rect className="sp-ink" width="16" height="16" rx="2" />
      <g className="sp-knock">
        <path d="M11 3.5v9h3" />
        <circle cx="6.5" cy="3.6" r="1.4" />
        <path d="M6 5.6 4.6 9l2.4 1.4-.8 3.2M6 5.6l2.6 1.8 1.6-.6M4.6 9 2.4 9.6" />
      </g>
    </g>
  );
}

function WheelchairMark({
  x,
  y,
  size,
  knocked,
}: {
  x: number;
  y: number;
  size: number;
  knocked: boolean;
}) {
  return (
    <g
      className={knocked ? 'sp-knock' : 'sp-glyph'}
      transform={`translate(${x} ${y}) scale(${size / 16})`}
    >
      <circle cx="7" cy="2.4" r="1.5" />
      <path d="M7 4.6v5h4.4l1.6 4M7 7h3.6" />
      <path d="M5 7.6a4 4 0 1 0 5.6 4.6" />
    </g>
  );
}

/** The build's legend key, 3.2 mm square. */
const KEY_PT = (3.2 / 25.4) * 72;

/** sc-110753: a wheelchair space is sc-4010's rounded square with the symbol, dashed when empty and ink with the symbol knocked out when taken. */
function SpaceMark({ x, y, r, taken }: { x: number; y: number; r: number; taken: boolean }) {
  const k = r * 1.5;
  const inset = taken ? 0 : 0.5;
  const side = 2 * (r - inset);
  const corner = Math.max(0, r * 0.35 - inset);
  // The empty edge's 1 pt line sits inside the square, as taken's ink does (sc-131914), its 2 on 1.5 dashes stretched to a whole number round it, so no corner prints a stub.
  const dashes = Math.max(4, Math.round((4 * (side - 2 * corner) + 2 * Math.PI * corner) / 3.5));

  return (
    <g>
      <rect
        className={taken ? 'sp-ink' : 'sp-space'}
        x={x - r + inset}
        y={y - r + inset}
        width={side}
        height={side}
        rx={corner}
        pathLength={dashes * 3.5}
      />
      <WheelchairMark x={x - k / 2} y={y - k / 2} size={k} knocked={taken} />
    </g>
  );
}

/** sc-110753: each feature under the furniture, hatched in ink with a solid edge (an Area's dashed, an Exit's solid ink). */
export function FeatureMarks({ plan, fit }: { plan: Plan; fit: Fit }) {
  return (
    <g>
      <defs>
        <pattern
          id="sp-hatch"
          width="4"
          height="4"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <line className="sp-hatch-line" x1="0" y1="0" x2="0" y2="4" />
        </pattern>
      </defs>
      {(plan.features ?? []).map((feature) => {
        const cx = fit.ox + feature.x * fit.s;
        const cy = fit.oy + feature.y * fit.s;
        const w = feature.w * fit.s;
        const l = feature.l * fit.s;
        const className = `sp-feature is-${feature.kind}`;

        return (
          <g key={feature.id} transform={`rotate(${feature.rot} ${cx} ${cy})`}>
            {feature.shape === 'oval' ? (
              <ellipse className={className} cx={cx} cy={cy} rx={w / 2} ry={l / 2} />
            ) : (
              <rect className={className} x={cx - w / 2} y={cy - l / 2} width={w} height={l} />
            )}
          </g>
        );
      })}
    </g>
  );
}

/** sc-110753: each name upright on a white chip, never over a table's name or count; an Exit's chip carries the exit sign. */
export function ChipMarks({ chips }: { chips: readonly Chip[] }) {
  return (
    <g>
      {chips.map((chip) => {
        const exit = chip.kind === 'exit';
        const x0 = chip.x - chip.w / 2;
        const y0 = chip.y - chip.h / 2;
        const tx = exit ? x0 + CHIP_PAD + EXIT_MARK + 4 : chip.x;

        return (
          <g key={chip.id} className="sp-chip" data-chip={chip.where}>
            {chip.leader != null && (
              <>
                <polyline className="sp-leader" points={chip.leader.join(' ')} />
                <circle
                  className="sp-ink"
                  cx={chip.leader.at(-1)![0]}
                  cy={chip.leader.at(-1)![1]}
                  r="1.6"
                />
              </>
            )}
            <rect x={x0} y={y0} width={chip.w} height={chip.h} rx="3" />
            {exit && <ExitMark x={x0 + CHIP_PAD} y={chip.y - EXIT_MARK / 2} size={EXIT_MARK} />}
            {chip.lines.map((line, index) => (
              <text
                key={index}
                className="sp-label"
                x={tx}
                y={y0 + 1.5 + CHIP_LINE * (index + 0.5)}
                textAnchor={exit ? 'start' : 'middle'}
                dominantBaseline="central"
              >
                {line}
              </text>
            ))}
          </g>
        );
      })}
    </g>
  );
}

/** sc-111738: a table's reference on its own top where the top holds it; every other off its item, on a 0.75 pt line ending in a dot on it (ISO 6433, ISO 128-22), upright, at one size of at least 7 pt. */
export function RefMarks({ refs }: { refs: readonly Ref[] }) {
  return (
    <g>
      <g aria-hidden="true">
        {refs.map(
          (ref) =>
            ref.leader != null && (
              <g key={ref.id} data-ref-line={ref.id}>
                <polyline className="sp-leader" points={ref.leader.join(' ')} />
                <circle
                  className="sp-ref-dot"
                  cx={ref.leader.at(-1)![0]}
                  cy={ref.leader.at(-1)![1]}
                  r={DOT_R}
                />
              </g>
            ),
        )}
      </g>
      {refs.map((ref) => (
        <text
          key={ref.id}
          className={ref.inside ? 'sp-ref' : 'sp-ref is-off'}
          x={ref.x}
          y={ref.y}
          fontSize={ref.px}
          textAnchor="middle"
          dominantBaseline="central"
          data-ref={ref.id}
        >
          {ref.text}
        </text>
      ))}
    </g>
  );
}

/** sc-111738: the key on the same sheet (ISO 6433), in columns right of the plan: the reference, the name as typed and wrapping whole, taken of seats; grouped by section. */
export function KeyTable({
  keyed,
  w,
  h,
  shift = 0,
}: {
  keyed: Key;
  w: number;
  h: number;
  shift?: number;
}) {
  const { px, lead, refW, colW } = keyed;
  const nameX = refW + 3;

  return (
    <svg
      className="sp-art"
      width={w}
      height={h - 60}
      viewBox={`0 ${-shift} ${w} ${h - 60}`}
      role="table"
      aria-label={keyed.heading.text}
    >
      <text
        className="sp-key-heading"
        x={keyed.heading.x}
        y={keyed.heading.y}
        fontSize={KEY_HEAD_PT}
        dominantBaseline="central"
      >
        {keyed.heading.text}
      </text>
      <g role="row">
        <text
          role="presentation"
          className="sp-key-columns"
          x={keyed.columns.x}
          y={keyed.columns.y}
          fontSize={LEAST_PT}
          dominantBaseline="central"
        >
          {keyed.columns.text.map((column, index) => (
            <Fragment key={column}>
              {index > 0 && <tspan aria-hidden="true"> · </tspan>}
              <tspan role="columnheader">{column}</tspan>
            </Fragment>
          ))}
        </text>
      </g>
      <line
        className="sp-key-rule"
        x1={keyed.x0}
        x2={w - KEY_RIGHT}
        y1={keyed.columns.y + LEAST_PT * 0.8}
        y2={keyed.columns.y + LEAST_PT * 0.8}
      />
      {keyed.groups.map((group) => (
        <g key={`${group.text}${group.x}`} role="row">
          <text
            role="rowheader"
            aria-colspan={3}
            className="sp-key-group"
            x={group.x}
            y={group.y}
            fontSize={px}
            dominantBaseline="central"
          >
            {group.text}
          </text>
        </g>
      ))}
      {keyed.rows.map((row) => (
        <g key={row.id} role="row" data-key={row.id}>
          <text
            role="cell"
            className="sp-key-ref"
            x={row.x + refW}
            y={row.y}
            fontSize={px}
            textAnchor="end"
            dominantBaseline="central"
          >
            {row.ref}
          </text>
          {row.lines.length > 0 && (
            <text role="cell" className="sp-key-name" fontSize={px} dominantBaseline="central">
              {row.lines.map((line, index) => (
                <tspan key={index} x={row.x + nameX} y={row.y + index * lead}>
                  {line}
                </tspan>
              ))}
            </text>
          )}
          <text
            role="cell"
            className="sp-key-count"
            x={row.x + colW}
            y={row.y}
            fontSize={px}
            textAnchor="end"
            dominantBaseline="central"
          >
            {row.count}
          </text>
        </g>
      ))}
    </svg>
  );
}

/** A table, row or seat as the sheet draws it: its outline and each chair in its state. */
export function ItemShapes({ item, fit }: { item: Item; fit: Fit }) {
  return <>{shapesOf(item, fit)}</>;
}

function shapesOf(item: Item, fit: Fit): ReactNode[] {
  const { s, ox, oy } = fit;
  const cx = ox + item.x * s;
  const cy = oy + item.y * s;
  const marks: ReactNode[] = [];

  if (item.kind === 'round' || item.kind === 'cocktail')
    marks.push(
      <circle
        key={`${item.id}b`}
        className="sp-line"
        cx={cx}
        cy={cy}
        r={((item.d ?? 180) / 2) * s}
        strokeDasharray={dash(item)}
      />,
    );
  else if (item.kind === 'rect' || item.kind === 'head')
    marks.push(
      <g key={`${item.id}b`} transform={`translate(${cx} ${cy}) rotate(${item.rot})`}>
        <rect
          className="sp-line"
          x={(-(item.w ?? 180) / 2) * s}
          y={(-(item.l ?? 76) / 2) * s}
          width={(item.w ?? 180) * s}
          height={(item.l ?? 76) * s}
          strokeDasharray={dash(item)}
        />
      </g>,
    );
  chairsOf(item).forEach((point, index) => {
    const chair = item.chairs[index];
    const [px, py] = turn(point, item.rot);
    const x = cx + px * s;
    const y = cy + py * s;
    const r = CHAIR_R * s;

    if (chair?.space === true) {
      marks.push(
        <SpaceMark key={`${item.id}c${index}`} x={x} y={y} r={r} taken={chair.state === 'taken'} />,
      );
      return;
    }
    marks.push(
      <g key={`${item.id}c${index}`}>
        <circle className={chair?.state === 'taken' ? 'sp-ink' : 'sp-seat'} cx={x} cy={y} r={r} />
        {chair?.state === 'held' && (
          <path className="sp-ink" d={`M${x} ${y - r}A${r} ${r} 0 0 0 ${x} ${y + r}Z`} />
        )}
        {chair?.state === 'unusable' && (
          <path
            className="sp-cross"
            d={`M${x - r * 0.6} ${y - r * 0.6}L${x + r * 0.6} ${y + r * 0.6}M${x + r * 0.6} ${y - r * 0.6}L${x - r * 0.6} ${y + r * 0.6}`}
          />
        )}
      </g>,
    );
  });
  return marks;
}

/** The plan's top sits this far under the head's rule, and its foot this far over the legend's top, as on the sample's sheet. */
const PLAN_UNDER_HEAD = 9;
const PLAN_OVER_LEGEND = 28;

/** sc-137985: how far a head taller than the sample's pushes the plan down, and how far a legend that wraps taller beside the key lifts its foot, measured from the drawn sheet. */
function useSheetRoom(
  head: { current: HTMLElement | null },
  legend: { current: HTMLElement | null },
  h: number,
): { shift: number; cut: number } {
  const [room, setRoom] = useState({ shift: 0, cut: 0 });

  useLayoutEffect(() => {
    const drawnHead = head.current;
    const drawnLegend = legend.current;

    if (drawnHead == null || drawnLegend == null || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const sheet = drawnLegend.closest('.sp-sheet')!.getBoundingClientRect().top;
      const over = drawnLegend.getBoundingClientRect().top - sheet - (h - PLAN_FOOT);
      const shift = Math.max(
        0,
        Math.round(drawnHead.offsetTop + drawnHead.offsetHeight + PLAN_UNDER_HEAD - TOP),
      );

      setRoom((now) => {
        const cut = Math.max(now.cut, Math.round(PLAN_OVER_LEGEND - over));

        return now.shift === shift && now.cut === cut ? now : { shift, cut };
      });
    };
    const watch = new ResizeObserver(measure);

    watch.observe(drawnHead);
    watch.observe(drawnLegend);
    return () => watch.disconnect();
  }, [head, legend, h]);
  return room;
}

/** sc-5032's floor plan on one page on its side: names with taken of seats, each item's section named under it, the seats' states in words, a 5 m bar; with sc-110753's features and wheelchair spaces when the room has any; and sc-111738's references and key when the names can't all sit clear. */
export function FloorSheet({
  plan,
  size,
  ext,
}: {
  plan: Plan;
  size: readonly [number, number];
  ext: string;
}) {
  const [w, h] = size;
  const room = plan.room!;
  const head = useRef<HTMLElement>(null);
  const legend = useRef<HTMLDivElement>(null);
  const { shift, cut } = useSheetRoom(head, legend, h);
  const { fit, chips, refs, key } = useMemo(
    () => sheetLayout(plan, [w, h - shift - cut]),
    [plan, w, h, shift, cut],
  );

  const { s, ox, oy } = fit;
  const bar = scaleBar(fit, wallsOf(room, fit));
  const marked = hasMarks(plan);
  const labels = labelsOf(plan, fit);
  const spaces = marked ? spacesOf(plan, fit, CHAIR_R) : [];
  const marks: ReactNode[] = [];
  const named: ReactNode[] = [];

  for (const [at, item] of plan.items.entries()) {
    marks.push(<ItemShapes key={`shapes-${item.id}`} item={item} fit={fit} />);
    const label = labels[at]!;

    if (refs != null) continue;
    const text = (
      <text
        key={`${item.id}t`}
        className={marked ? 'sp-label is-haloed' : 'sp-label'}
        x={label.x}
        y={label.y}
        textAnchor={label.anchor}
        dominantBaseline="central"
      >
        {label.text}
      </text>
    );

    if (marked) named.push(text);
    else marks.push(text);
    if (label.section)
      (marked ? named : marks).push(
        <text
          key={`${item.id}s`}
          className={marked ? 'sp-label is-section is-haloed' : 'sp-label is-section'}
          x={label.x}
          y={label.section.y}
          textAnchor={label.anchor}
          dominantBaseline="central"
        >
          {label.section.text}
        </text>,
      );
  }

  return (
    <Sheet size={size} label={`${SW.floorPlan}, ${size[0] === 842 ? SW.a4 : SW.letter}`}>
      <PaperHead doc={SW.floorPlan} at={head} />
      <svg
        className={key == null ? 'sp-art' : 'sp-art is-keyed'}
        width={w}
        height={h - 60}
        viewBox={`0 ${-shift} ${w} ${h - 60}`}
        role="img"
        aria-label={`${SW.floorPlan}, ${room.name}`}
      >
        {(plan.features ?? []).length > 0 && <FeatureMarks plan={plan} fit={fit} />}
        <rect className="sp-walls" x={ox} y={oy} width={room.w * s} height={room.l * s} />
        {marks}
        {refs != null && <RefMarks refs={refs} />}
        {marked && <ChipMarks chips={chips} />}
        {named}
        <rect className="sp-ink" x={bar.bar.x} y={bar.bar.y} width={bar.bar.w} height={bar.bar.h} />
        <text className="sp-label" x={bar.label.x} y={bar.label.y} dominantBaseline="central">
          {bar.label.text}
        </text>
      </svg>
      {key != null && <KeyTable keyed={key} w={w} h={h} shift={shift} />}
      <div className="sp-base">
        <SheetLegend plan={plan} keyed={key} spaced={spaces.length > 0} at={legend} />
        <PaperFoot doc={SW.floorPlan} page={say(SW.page, { n: 1, m: 1 })} ext={ext} />
      </div>
    </Sheet>
  );
}

/** The sheet's legend: the seats' states in shape and word, the sections by line, beside the plan when a key takes the right. */
export function SheetLegend({
  plan,
  keyed,
  spaced,
  at,
}: {
  plan: Plan;
  keyed: Key | null;
  spaced: boolean;
  at?: ElementRef<HTMLDivElement>;
}) {
  return (
    <div
      ref={at}
      className={
        keyed == null
          ? 'sp-legend'
          : keyed.w + KEY_RIGHT + KEY_GAP <= KEY_LEGEND_RIGHT
            ? 'sp-legend is-keyed'
            : 'sp-legend is-keyed is-wide'
      }
    >
      <span>
        <PaperMark kind="taken" />
        {SW.taken}
      </span>
      <span>
        <PaperMark kind="held" />
        {SW.held}
      </span>
      <span>
        <PaperMark kind="empty" />
        {SW.empty}
      </span>
      <span>
        <PaperMark kind="unusable" />
        {SW.unusable}
      </span>
      {spaced && (
        <span>
          <svg width="12" height="12" aria-hidden="true">
            <SpaceMark x={6} y={6} r={KEY_PT / 2} taken={false} />
          </svg>
          {FW.wheelchairSpace}
        </span>
      )}
      <span className="sp-legend-line">
        {plan.sections.map((section) => (
          <span key={section.id}>
            <svg width="22" height="8" aria-hidden="true">
              <line
                className="sp-line"
                x1="0"
                y1="4"
                x2="22"
                y2="4"
                strokeDasharray={dash({ sec: section.id } as Item)}
              />
            </svg>
            {section.name}
          </span>
        ))}
        <span>{SW.proposedPrint}</span>
      </span>
    </div>
  );
}

export function PaperMark({ kind }: { kind: 'taken' | 'held' | 'empty' | 'unusable' }) {
  return (
    <svg width="12" height="12" aria-hidden="true">
      <circle className={kind === 'taken' ? 'sp-ink' : 'sp-seat'} cx="6" cy="6" r="5" />
      {kind === 'held' && <path className="sp-ink" d="M6 1A5 5 0 0 0 6 11Z" />}
      {kind === 'unusable' && <path className="sp-cross" d="M3 3l6 6M9 3l-6 6" />}
    </svg>
  );
}

function ListBlock({ plan, item }: { plan: Plan; item: Item }) {
  return (
    <section className="sp-block">
      <h2>
        <span className="sp-block-name">{item.name}</span>
        <span className="sp-meta">
          {item.sec ? `${sectionName(plan, item)} · ` : ''}
          {filled(item)}/{usable(item)}
        </span>
      </h2>
      <ol>
        {item.chairs.map((chair, index) => (
          <li key={index}>
            <span className="sp-number">{index + 1}</span>
            {chair.state === 'taken' ? (
              <span>{chair.who}</span>
            ) : (
              <i>
                {chair.state === 'held'
                  ? SW.held
                  : chair.state === 'unusable'
                    ? SW.unusable
                    : SW.empty}
              </i>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** sc-4024's table lists: a block per table and row in name order, every chair by number; single seats as one block. */
function ListsSheet({
  plan,
  keys,
  page,
  nobody = false,
}: {
  plan: Plan;
  keys: readonly string[];
  page: string;
  nobody?: boolean;
}) {
  const singles = plan.items.filter((item) => item.kind === 'single');

  return (
    <Sheet size={A4} label={`${SW.tableLists}, ${page}`}>
      <div className="sp-flow">
        <PaperHead doc={SW.tableLists} />
        <div className="sp-columns">
          {nobody ? (
            <p className="sp-nobody">{SW.nobodySeated}</p>
          ) : (
            keys.map((key) => {
              const item = plan.items.find((one) => one.id === key);

              if (item == null) return null;
              if (item.kind !== 'single') return <ListBlock key={key} plan={plan} item={item} />;
              return (
                <section key={key} className="sp-block">
                  <h2>
                    <span className="sp-block-name">{SW.singleSeats}</span>
                    <span className="sp-meta">
                      {singles.reduce((sum, one) => sum + filled(one), 0)}/
                      {singles.reduce((sum, one) => sum + usable(one), 0)}
                    </span>
                  </h2>
                  <ol>
                    {singles.map((one) => (
                      <li key={one.id}>
                        <span className="sp-seat-name">{one.name}</span>
                        {one.chairs[0]?.state === 'taken' ? (
                          <span>{one.chairs[0].who}</span>
                        ) : (
                          <i>{SW.empty}</i>
                        )}
                      </li>
                    ))}
                  </ol>
                </section>
              );
            })
          )}
        </div>
      </div>
      <div className="sp-base">
        <p className="sp-note">{SW.numbering}</p>
        <PaperFoot doc={SW.tableLists} page={page} />
      </div>
    </Sheet>
  );
}

/** sc-4024's table card: one sheet folded once, the name on both halves, the top one upside down; a name over 14 characters at 72 pt (sc-138040), and one that cannot print whole at its size at 64, 56 or 48 pt (sc-134110). */
function CardSheet({
  name,
  page,
  size = A4,
}: {
  name: string;
  page: string;
  size?: readonly [number, number];
}) {
  const event = usePaperEvent();
  const pt = cardNamePt(
    name,
    size === A4 ? 'A4' : 'Letter',
    event === LONG_WORD_EVENT ? LONG_WORD_MADE_LINES : 1,
  );
  const nameClass = `sp-card-name${pt === 99 ? '' : pt === 72 ? ' is-long' : ` is-${pt}`}`;

  return (
    <Sheet size={size} label={`${SW.tableCards}, ${name}, ${size === A4 ? 'A4' : 'US Letter'}`}>
      <h1 className="sp-unseen">{SW.tableCards}</h1>
      <div className="sp-half is-top">
        <p className={nameClass}>{name}</p>
      </div>
      <div className="sp-half">
        <p className={nameClass}>{name}</p>
      </div>
      <div className="sp-fold" aria-hidden="true">
        <span className="sp-fold-word">{SW.fold}</span>
      </div>
      <footer className="sp-foot is-card">
        <span className="sp-file">
          {footLineOf(event, SW.tableCards)} ·{' '}
          {say(SW.asOf, { when: asOf(MADE_AT, paperDates(readerLocale())) })}
        </span>
        <span className="sp-card-page">{page}</span>
      </footer>
    </Sheet>
  );
}

const CARD_NAMES = {
  cardWords: CARD_WORDS_NAME,
  cardWordsLetter: CARD_WORDS_NAME,
  cardCjk: CARD_CJK_NAME,
  cardCjkLetter: CARD_CJK_NAME,
  cardHangul: CARD_HANGUL_NAME,
  cardHangulLetter: CARD_HANGUL_NAME,
} as const;

/** A document as it comes off the printer, opened from the demo's home or from Print's file name. */
export function PaperPage({
  paper,
  plan,
  tray,
}: {
  paper: Paper;
  plan: Plan;
  tray: readonly Party[];
}) {
  const tables = plan.items.filter(isTable).length;
  let sheet: ReactNode;

  switch (paper) {
    case 'floor':
    case 'floorLongWord':
      sheet = <FloorSheet plan={plan} size={[A4[1], A4[0]]} ext="pdf" />;
      break;
    case 'floorLetter':
    case 'floorLongWordLetter':
      sheet = <FloorSheet plan={plan} size={[LETTER[1], LETTER[0]]} ext="pdf" />;
      break;
    case 'floorImage':
      sheet = <FloorSheet plan={plan} size={[A4[1], A4[0]]} ext="png" />;
      break;
    case 'parts':
      sheet = <PartsDocument plan={plan} paper="A4" ext="pdf" />;
      break;
    case 'partsLetter':
      sheet = <PartsDocument plan={plan} paper="Letter" ext="pdf" />;
      break;
    case 'partsImage':
      sheet = <PartsDocument plan={plan} paper="A4" ext="png" />;
      break;
    case 'lists':
    case 'listsLongWord':
      sheet = (
        <ListsSheet
          plan={plan}
          keys={['bar1', 'bar2', 'rowA', 't1', 't2']}
          page={say(SW.page, { n: 1, m: 3 })}
        />
      );
      break;
    case 'listsEnd':
      sheet = (
        <ListsSheet
          plan={plan}
          keys={['t9', 't10', 'top', 'door']}
          page={say(SW.page, { n: 3, m: 3 })}
        />
      );
      break;
    case 'nobody':
      sheet = <ListsSheet plan={plan} keys={[]} page={say(SW.page, { n: 1, m: 1 })} nobody />;
      break;
    case 'card':
      sheet = <CardSheet name="Table 2" page={say(SW.page, { n: 3, m: tables })} />;
      break;
    case 'cardTop':
    case 'cardTopLetter':
      sheet = (
        <CardSheet
          name="Top table"
          page={say(SW.page, { n: tables, m: tables })}
          size={paper === 'cardTop' ? A4 : LETTER}
        />
      );
      break;
    case 'cardWords':
    case 'cardWordsLetter':
    case 'cardCjk':
    case 'cardCjkLetter':
    case 'cardHangul':
    case 'cardHangulLetter':
      sheet = (
        <CardSheet
          name={CARD_NAMES[paper]}
          page={say(SW.page, { n: 7, m: tables })}
          size={paper.endsWith('Letter') ? LETTER : A4}
        />
      );
      break;
    case 'cardLongWord':
    case 'cardLongWordLetter':
      sheet = (
        <CardSheet
          name="Table 12"
          page={say(SW.page, { n: 12, m: tables })}
          size={paper === 'cardLongWord' ? A4 : LETTER}
        />
      );
      break;
    case 'cardLongWordName':
    case 'cardLongWordNameLetter':
      sheet = (
        <CardSheet
          name={LONG_TABLE_NAME}
          page={say(SW.page, { n: tables, m: tables })}
          size={paper === 'cardLongWordName' ? A4 : LETTER}
        />
      );
      break;
    case 'who':
    case 'whoLetter':
    case 'whoEnd':
    case 'whoEndLetter':
    case 'whoNobody':
    case 'whoNobodyLetter':
    case 'whoGuests':
    case 'whoGuestsLetter':
    case 'whoLongWord':
    case 'whoLongWordLetter':
    case 'whoLongWordEnd':
    case 'whoLongWordEndLetter':
      sheet = <WhoDocument plan={plan} tray={tray} paper={paper} />;
      break;
  }

  return (
    <PaperEventContext value={paper.includes('LongWord') ? LONG_WORD_EVENT : SAMPLE_PAPER_EVENT}>
      <main id="content" className="sp-page">
        <Link className="sp-back" to={SEATING_AT}>
          <Icon name="back" size={17} weight={2.4} />
          {SW.area}
        </Link>
        {sheet}
      </main>
    </PaperEventContext>
  );
}
