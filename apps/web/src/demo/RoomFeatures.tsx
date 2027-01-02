import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';

import {
  SCREEN_CHIP_EDGE,
  SCREEN_CHIP_LINE,
  type Walls,
  chipLayout,
  exitChip,
} from './featureChip.ts';
import { Icon } from './SeatingGlyph.tsx';
import {
  FEATURE_KINDS,
  FW,
  KIND_WORDS,
  NAME_MOST,
  NO_ROOM_UI,
  ROTATIONS,
  START_SIZE,
  type Feature,
  type FeatureKind,
  type Shape,
  areaNameError,
  checked,
  chosenOf,
  corners,
  draftOf,
  fsay,
  letters,
  moved,
  nameOf,
  newFeature,
  resized,
  theOf,
  turned,
} from './roomFeatures.ts';
import { type Point, lengthOf } from './seating.ts';
import { useSeating } from './seatingContext.ts';
import { focusRoomAdd } from './seatingFocus.ts';
import { useFontsArrived } from './seatingText.ts';
import type { Ui } from './seatingSeed.ts';
import { Mark } from '../components/SettingsParts.tsx';
import './roomFeatures.css';

const HANDLE = 24;

function f(value: number): number {
  return Math.round(value * 10) / 10;
}

function sizeLine(kind: FeatureKind): string {
  const { w, l, shape } = START_SIZE[kind];
  const m = (cm: number) => String(cm / 100);

  return shape === 'oval' && w === l ? `${m(w)} m` : `${m(w)} m × ${m(l)} m`;
}

/** Choosing a table, a chair or a panel lets go of the chosen feature; a change that was about the feature keeps it. */
export function leftFeature(now: Ui, next: Ui): Ui {
  if (next.rf.chosen == null || next.rf.chosen !== now.rf.chosen) return next;
  const away =
    (next.chosen !== now.chosen && next.chosen.length > 0) ||
    (next.chair != null && next.chair !== now.chair) ||
    (next.panel != null && next.panel !== now.panel) ||
    next.view !== now.view;

  return away ? { ...next, rf: NO_ROOM_UI } : next;
}

export function chooseFeature(now: Ui, id: string): Ui {
  const feature = (now.plan.features ?? []).find((one) => one.id === id);

  if (feature == null) return now;
  if (now.picked != null)
    return { ...now, bar: { kind: 'amber', words: fsay(FW.notASeat, { name: nameOf(feature) }) } };
  return {
    ...now,
    chosen: [],
    chair: null,
    panel: null,
    tab: 'arrange',
    menu: false,
    rf: { ...NO_ROOM_UI, chosen: id, draft: draftOf(feature) },
  };
}

function withFeature(now: Ui, next: Feature): Ui {
  return {
    ...now,
    save: 'saving',
    plan: {
      ...now.plan,
      features: (now.plan.features ?? []).map((one) => (one.id === next.id ? next : one)),
    },
    rf: now.rf.chosen === next.id ? { ...now.rf, draft: draftOf(next), errors: {} } : now.rf,
  };
}

export function addFeature(now: Ui, kind: FeatureKind, name = ''): Ui {
  const { feature, centre } = newFeature(kind, name, now.plan);

  return {
    ...now,
    save: 'saving',
    chosen: [],
    chair: null,
    panel: null,
    tab: 'arrange',
    undo: { plan: now.plan, tray: now.tray },
    plan: { ...now.plan, features: [...(now.plan.features ?? []), feature] },
    bar: {
      kind: 'undo',
      words: fsay(centre ? FW.addedCentre : FW.addedNearest, { name: nameOf(feature) }),
      does: 'undo',
    },
    rf: { ...NO_ROOM_UI, chosen: feature.id, draft: draftOf(feature) },
  };
}

function turnedFeature(now: Ui, id: string, back: boolean): Ui {
  const feature = (now.plan.features ?? []).find((one) => one.id === id);
  const room = now.plan.room;

  if (feature == null || room == null) return now;
  const next = turned(feature, room, back);

  if (next == null)
    return {
      ...now,
      bar: { kind: 'amber', words: fsay(FW.outside, { the: theOf(feature, true) }) },
    };
  return { ...withFeature(now, next), bar: null };
}

function movedFeature(now: Ui, id: string, at: Point): Ui {
  const feature = (now.plan.features ?? []).find((one) => one.id === id);
  const room = now.plan.room;

  return feature == null || room == null ? now : withFeature(now, moved(feature, room, at));
}

function resizedFeature(now: Ui, id: string, to: Point): Ui {
  const feature = (now.plan.features ?? []).find((one) => one.id === id);
  const room = now.plan.room;

  return feature == null || room == null ? now : withFeature(now, resized(feature, room, to));
}

function ExitGlyph({ x, y, size }: { x: number; y: number; size: number }) {
  const k = size / 16;

  return (
    <g className="rf-glyph" transform={`translate(${f(x)} ${f(y)}) scale(${f(k)})`}>
      <rect x="0.5" y="0.5" width="15" height="15" rx="2" />
      <path d="M11 3.5v9h3" />
      <circle cx="6.5" cy="3.6" r="1.4" />
      <path d="M6 5.6 4.6 9l2.4 1.4-.8 3.2M6 5.6l2.6 1.8 1.6-.6M4.6 9 2.4 9.6" />
    </g>
  );
}

export function WheelchairGlyph({ x, y, size }: { x: number; y: number; size: number }) {
  const k = size / 16;

  return (
    <g className="rf-glyph" transform={`translate(${f(x)} ${f(y)}) scale(${f(k)})`}>
      <circle cx="7" cy="2.4" r="1.5" />
      <path d="M7 4.6v5h4.4l1.6 4M7 7h3.6" />
      <path d="M5 7.6a4 4 0 1 0 5.6 4.6" />
    </g>
  );
}

function ExitChip({ x, y, room }: { x: number; y: number; room: Walls }) {
  const { cx, cy, w, h } = exitChip(x, y, room);

  return (
    <g className="rf-chip" aria-hidden="true">
      <rect x={f(cx - w / 2)} y={f(cy - h / 2)} width={f(w)} height={h} rx="6" />
      <ExitGlyph x={cx - w / 2 + 5} y={cy - 8} size={16} />
      <text x={f(cx + 12)} y={f(cy)} textAnchor="middle" dominantBaseline="central">
        {FW.exit}
      </text>
    </g>
  );
}

function Chip({ feature, x, y, room }: { feature: Feature; x: number; y: number; room: Walls }) {
  if (feature.kind === 'exit') return <ExitChip x={x} y={y} room={room} />;
  const { lines, cx, cy, w, h } = chipLayout(nameOf(feature), x, y, room);
  const top = cy - h / 2 + SCREEN_CHIP_EDGE;

  return (
    <g className="rf-chip" aria-hidden="true" data-lines={lines.length}>
      <rect x={f(cx - w / 2)} y={f(cy - h / 2)} width={f(w)} height={f(h)} rx="6" />
      {lines.map((line, i) => (
        <text
          key={i}
          x={f(cx)}
          y={f(top + SCREEN_CHIP_LINE * (i + 0.5))}
          textAnchor="middle"
          dominantBaseline="central"
        >
          {line}
        </text>
      ))}
    </g>
  );
}

type Drag = { id: string; mode: 'move' | 'size'; from: Point; start: Point; moved: boolean };

/** The room's features, drawn under the furniture (AC): each a named button, chosen like a table, moved by pointer or arrow keys, turned with R. */
export function FeatureLayer({
  s,
  ox,
  oy,
  toCm,
  names,
}: {
  s: number;
  ox: number;
  oy: number;
  toCm: (clientX: number, clientY: number) => Point;
  names: ReadonlyMap<string, Point>;
}) {
  const { ui, set } = useSeating();
  const drag = useRef<Drag | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  useFontsArrived();
  const room = ui.plan.room;
  const features = ui.plan.features ?? [];

  if (room == null || features.length === 0) return null;
  const walls = { x0: ox, y0: oy, x1: ox + room.w * s, y1: oy + room.l * s };
  const units = ui.units;

  function down(event: ReactPointerEvent<SVGElement>, feature: Feature, mode: Drag['mode']): void {
    if (ui.placing != null) return;
    event.stopPropagation();
    if (event.button !== 0) return;
    set((now) => (now.rf.chosen === feature.id ? now : chooseFeature(now, feature.id)));
    if (ui.readOnly || ui.picked != null) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      id: feature.id,
      mode,
      from: toCm(event.clientX, event.clientY),
      start: [feature.x, feature.y],
      moved: false,
    };
  }

  function move(event: ReactPointerEvent<SVGElement>): void {
    const now = drag.current;

    if (now == null) return;
    const at = toCm(event.clientX, event.clientY);

    now.moved = true;
    if (now.mode === 'size') set((ui) => resizedFeature(ui, now.id, at));
    else
      set((ui) =>
        movedFeature(ui, now.id, [
          now.start[0] + at[0] - now.from[0],
          now.start[1] + at[1] - now.from[1],
        ]),
      );
  }

  function up(): void {
    drag.current = null;
  }

  function keys(event: ReactKeyboardEvent<SVGElement>, feature: Feature): void {
    const step = units === 'us' ? (event.shiftKey ? 30.48 : 7.62) : event.shiftKey ? 100 : 10;
    const arrows: Readonly<Record<string, Point>> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const by = arrows[event.key];

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      set((now) => (now.rf.chosen === feature.id ? now : chooseFeature(now, feature.id)));
      return;
    }
    if (event.key === 'Escape' && ui.rf.chosen === feature.id) {
      event.stopPropagation();
      set((now) => ({ ...now, rf: NO_ROOM_UI }));
      return;
    }
    if (ui.readOnly || ui.rf.chosen !== feature.id) return;
    if (by != null) {
      event.preventDefault();
      event.stopPropagation();
      set((now) => movedFeature(now, feature.id, [feature.x + by[0], feature.y + by[1]]));
    } else if (event.key === 'r' || event.key === 'R') {
      event.preventDefault();
      event.stopPropagation();
      set((now) => turnedFeature(now, feature.id, event.shiftKey));
    }
  }

  return (
    <g className="rf-layer" role="group" aria-label={FW.featureGroup}>
      <defs>
        <pattern
          id="rf-hatch"
          width="8"
          height="8"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <rect className="rf-hatch-ground" width="8" height="8" />
          <line className="rf-hatch-line" x1="0" y1="0" x2="0" y2="8" />
        </pattern>
      </defs>
      {features.map((feature) => {
        const cx = ox + feature.x * s;
        const cy = oy + feature.y * s;
        const [nx, ny] = names.get(feature.id) ?? [feature.x, feature.y];
        const w = feature.w * s;
        const l = feature.l * s;
        const chosen = ui.rf.chosen === feature.id;
        const lit = chosen || focused === feature.id;
        const rot = `rotate(${feature.rot} ${f(cx)} ${f(cy)})`;
        const className = `rf-shape is-${feature.kind}`;
        const [hx, hy] = corners(feature)[2] ?? [feature.x, feature.y];

        return (
          <g key={feature.id}>
            <g
              className={chosen ? 'rf-feature is-chosen' : 'rf-feature'}
              role="button"
              tabIndex={0}
              data-feature={feature.id}
              aria-pressed={chosen}
              aria-label={fsay(FW.featureLabel, {
                name: nameOf(feature),
                kind: KIND_WORDS[feature.kind],
                width: lengthOf(feature.w, units),
                length: lengthOf(feature.l, units),
              })}
              onPointerDown={(event) => down(event, feature, 'move')}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={up}
              onKeyDown={(event) => keys(event, feature)}
              onFocus={() => setFocused(feature.id)}
              onBlur={() => setFocused(null)}
            >
              <g transform={rot}>
                {feature.shape === 'oval' ? (
                  <ellipse
                    className={className}
                    cx={f(cx)}
                    cy={f(cy)}
                    rx={f(w / 2)}
                    ry={f(l / 2)}
                  />
                ) : (
                  <rect
                    className={className}
                    x={f(cx - w / 2)}
                    y={f(cy - l / 2)}
                    width={f(w)}
                    height={f(l)}
                    rx={feature.kind === 'area' ? 4 : 2}
                  />
                )}
                {lit && (
                  <rect
                    className="rf-lit"
                    x={f(cx - w / 2 - 4)}
                    y={f(cy - l / 2 - 4)}
                    width={f(w + 8)}
                    height={f(l + 8)}
                    rx="6"
                  />
                )}
              </g>
              <Chip feature={feature} x={ox + nx * s} y={oy + ny * s} room={walls} />
            </g>
            {chosen && !ui.readOnly && (
              <rect
                className="rf-handle"
                x={f(ox + hx * s - HANDLE / 2)}
                y={f(oy + hy * s - HANDLE / 2)}
                width={HANDLE}
                height={HANDLE}
                rx="5"
                aria-hidden="true"
                onPointerDown={(event) => down(event, feature, 'size')}
                onPointerMove={move}
                onPointerUp={up}
                onPointerCancel={up}
              />
            )}
          </g>
        );
      })}
    </g>
  );
}

function KindTile({ kind }: { kind: FeatureKind }) {
  return (
    <span className="st-shape-tile is-36" aria-hidden="true">
      <svg width="22" height="22" viewBox="0 0 22 22" focusable="false">
        {kind === 'pillar' ? (
          <circle className="rf-shape is-pillar" cx="11" cy="11" r="6" />
        ) : kind === 'exit' ? (
          <ExitGlyph x={3} y={3} size={16} />
        ) : (
          <rect
            className={`rf-shape is-${kind}`}
            x="2"
            y={kind === 'bar' ? 8 : 4}
            width="18"
            height={kind === 'bar' ? 6 : 14}
            rx="2"
          />
        )}
      </svg>
    </span>
  );
}

/** Add to the room (AC): one pill in the plan's toolbar; the six kinds by name, each with its starting size, and Area asks for its name first. */
export function AddToRoomButton() {
  const { ui, set } = useSeating();

  return (
    <button
      type="button"
      className={ui.rf.menu || ui.rf.naming != null ? 'rf-add-pill is-on' : 'rf-add-pill'}
      aria-haspopup="menu"
      aria-expanded={ui.rf.menu}
      onClick={() =>
        set((now) => ({
          ...now,
          menu: false,
          rf: { ...now.rf, menu: !now.rf.menu, naming: null },
        }))
      }
    >
      <Icon name="plus" size={18} weight={2.2} />
      {FW.addToRoom}
      <Icon name="chevdown" size={15} weight={2.4} />
    </button>
  );
}

export function AddToRoomFloats() {
  const { ui, set } = useSeating();
  const first = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (ui.rf.menu) first.current?.focus();
  }, [ui.rf.menu]);

  return (
    <>
      {ui.rf.menu && (
        <div className="st-float st-menu rf-menu" role="menu" aria-label={FW.addToRoom}>
          {FEATURE_KINDS.map((kind, index) => (
            <button
              key={kind}
              ref={index === 0 ? first : undefined}
              type="button"
              role="menuitem"
              className="st-menu-row"
              onClick={() =>
                set((now) =>
                  kind === 'area'
                    ? { ...now, rf: { ...NO_ROOM_UI, naming: { name: '' } } }
                    : addFeature(now, kind),
                )
              }
            >
              <KindTile kind={kind} />
              <span className="rf-menu-words">
                {KIND_WORDS[kind]}
                <span className="st-row-line">{sizeLine(kind)}</span>
              </span>
            </button>
          ))}
        </div>
      )}
      {ui.rf.naming != null && <NameArea />}
    </>
  );
}

function NameArea() {
  const { ui, set } = useSeating();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const naming = ui.rf.naming ?? { name: '' };
  const count = letters(naming.name);

  useEffect(() => input.current?.focus(), []);

  function add(): void {
    set((now) => {
      const name = now.rf.naming?.name ?? '';
      const error = areaNameError(name);

      return error == null
        ? addFeature(now, 'area', name)
        : { ...now, rf: { ...now.rf, naming: { name, error } } };
    });
  }

  function cancel(): void {
    focusRoomAdd();
    set((now) => ({ ...now, rf: NO_ROOM_UI }));
  }

  return (
    <div className="st-float rf-name" role="dialog" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="rf-name-title">
        {FW.nameArea}
      </h2>
      <p className="st-line">{FW.nameAreaLine}</p>
      <div className="st-field">
        <label htmlFor={id} className="st-label">
          {FW.areaName}
        </label>
        <div className={naming.error == null ? 'st-box' : 'st-box is-wrong'}>
          <input
            ref={input}
            id={id}
            type="text"
            value={naming.name}
            autoComplete="off"
            aria-invalid={naming.error != null}
            aria-describedby={`${id}-count${naming.error == null ? '' : ` ${id}-error`}`}
            onChange={(event) =>
              set((now) => ({
                ...now,
                rf: { ...now.rf, naming: { name: event.target.value } },
              }))
            }
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              add();
            }}
          />
        </div>
        <p id={`${id}-count`} className={count > NAME_MOST ? 'rf-count is-over' : 'rf-count'}>
          {fsay(FW.counted, { n: count })}
        </p>
        {naming.error != null && (
          <p id={`${id}-error`} className="st-field-error">
            <Icon name="alert" size={15} weight={2.2} />
            <span>{naming.error}</span>
          </p>
        )}
      </div>
      <div className="st-pair">
        <button type="button" className="button" onClick={cancel}>
          {FW.cancel}
        </button>
        <button type="button" className="button button-primary" onClick={add}>
          {FW.addArea}
        </button>
      </div>
    </div>
  );
}

function FieldError({ id, words }: { id: string; words: string | undefined }) {
  if (words == null) return null;
  return (
    <p id={id} className="st-field-error">
      <Icon name="alert" size={15} weight={2.2} />
      <span>{words}</span>
    </p>
  );
}

function DraftField({
  label,
  value,
  error,
  optional = false,
  unit,
  onChange,
  onEnter,
}: {
  label: string;
  value: string;
  error: string | undefined;
  optional?: boolean;
  unit?: string;
  onChange: (value: string) => void;
  onEnter: () => void;
}) {
  const id = useId();

  return (
    <div className="st-field">
      <label htmlFor={id} className="st-label">
        {label}
        {optional && <span className="st-optional">{FW.optional}</span>}
      </label>
      <div className={error == null ? 'st-box' : 'st-box is-wrong'}>
        <input
          id={id}
          type="text"
          value={value}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={error != null}
          aria-describedby={error == null ? undefined : `${id}-error`}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            onEnter();
          }}
        />
        {unit != null && (
          <span className="st-unit" aria-hidden="true">
            {unit}
          </span>
        )}
      </div>
      <FieldError id={`${id}-error`} words={error} />
    </div>
  );
}

function DeleteAsk({ feature }: { feature: Feature }) {
  const { set } = useSeating();
  const id = useId();
  const keep = useRef<HTMLButtonElement>(null);
  const exit = feature.kind === 'exit';

  useEffect(() => keep.current?.focus(), []);

  function cancel(): void {
    set((now) => ({ ...now, rf: { ...now.rf, deleting: false } }));
  }

  return (
    <div
      className="rf-ask"
      role="alertdialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-line`}
    >
      <h3 id={`${id}-title`} className="st-strong">
        {fsay(FW.deleteAsk, { the: theOf(feature) })}
      </h3>
      <p id={`${id}-line`} className="st-line">
        {exit ? FW.deleteExitLine : FW.deleteLine}
      </p>
      <div className="st-pair">
        <button ref={keep} type="button" className="button" onClick={cancel}>
          {FW.cancel}
        </button>
        <button
          type="button"
          className="button rf-ink"
          onClick={() =>
            set((now) => ({
              ...now,
              save: 'saving',
              plan: {
                ...now.plan,
                features: (now.plan.features ?? []).filter((one) => one.id !== feature.id),
              },
              undo: null,
              bar: {
                kind: 'undo',
                words: exit ? FW.exitDeleted : fsay(FW.deleted, { name: nameOf(feature) }),
              },
              rf: NO_ROOM_UI,
            }))
          }
        >
          {fsay(FW.deleteConfirm, { the: theOf(feature) })}
        </button>
      </div>
    </div>
  );
}

function ReadFeature({ feature }: { feature: Feature }) {
  const facts: [string, string][] = [
    [FW.shape, feature.shape === 'oval' ? FW.oval : FW.rectangle],
    [FW.width, String(feature.w)],
    [FW.length, String(feature.l)],
    [FW.rotation, `${feature.rot}°`],
  ];

  return (
    <>
      <dl className="st-facts">
        {facts.map(([term, value]) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {feature.kind === 'exit' && <p className="st-line">{FW.exitNear}</p>}
      <p className="st-line">{FW.readOnly}</p>
    </>
  );
}

/** A feature's panel (AC, sc-4000's shape): Name, Shape, Width, Length and Rotation, every field checked on Save changes, Delete asking first in the panel. */
export function FeaturePanel() {
  const { ui, set } = useSeating();
  const feature = chosenOf(ui.plan, ui.rf);
  const id = useId();

  if (feature == null) return null;
  const draft = ui.rf.draft ?? draftOf(feature);
  const errors = ui.rf.errors;
  const edit = (change: Partial<typeof draft>) =>
    set((now) => ({ ...now, rf: { ...now.rf, draft: { ...draft, ...change }, said: null } }));

  function save(): void {
    set((now) => {
      const one = chosenOf(now.plan, now.rf);

      if (one == null || now.plan.room == null || now.rf.draft == null) return now;
      const { errors, next } = checked(one, now.rf.draft, now.plan.room);

      if (next == null) return { ...now, rf: { ...now.rf, errors, said: null } };
      const saved = withFeature(now, next);

      return { ...saved, rf: { ...saved.rf, said: FW.saved } };
    });
  }

  return (
    <div className="st-stack">
      <div className="st-title">
        <h2 data-focus="title" tabIndex={-1}>
          {nameOf(feature)}
        </h2>
        <p>{`${KIND_WORDS[feature.kind]} · ${lengthOf(feature.w, ui.units)} × ${lengthOf(feature.l, ui.units)}`}</p>
      </div>
      <p className="st-line">{FW.holdsNobody}</p>
      {ui.readOnly ? (
        <ReadFeature feature={feature} />
      ) : (
        <>
          {ui.rf.said != null && (
            <p className="st-added" role="status">
              <Mark kind="yes" />
              {ui.rf.said}
            </p>
          )}
          <DraftField
            label={FW.name}
            value={draft.name}
            optional={feature.kind !== 'area'}
            error={errors.name}
            onChange={(name) => edit({ name })}
            onEnter={save}
          />
          <fieldset className="st-field rf-shapes">
            <legend className="st-label">{FW.shape}</legend>
            <div className="st-seg">
              {(['rect', 'oval'] as const satisfies readonly Shape[]).map((shape) => (
                <label
                  key={shape}
                  className={draft.shape === shape ? 'st-seg-one is-on' : 'st-seg-one'}
                >
                  <input
                    type="radio"
                    name={`${id}-shape`}
                    className="rf-radio"
                    checked={draft.shape === shape}
                    onChange={() => edit({ shape })}
                  />
                  {shape === 'rect' ? FW.rectangle : FW.oval}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="st-two">
            <DraftField
              label={FW.width}
              value={draft.w}
              error={errors.w}
              unit="cm"
              onChange={(w) => edit({ w })}
              onEnter={save}
            />
            <DraftField
              label={FW.length}
              value={draft.l}
              error={errors.l}
              unit="cm"
              onChange={(l) => edit({ l })}
              onEnter={save}
            />
          </div>
          <div className="st-field">
            <label htmlFor={`${id}-rot`} className="st-label">
              {FW.rotation}
            </label>
            <div className={errors.rot == null ? 'st-box is-select' : 'st-box is-select is-wrong'}>
              <select
                id={`${id}-rot`}
                value={String(draft.rot)}
                aria-invalid={errors.rot != null}
                aria-describedby={`${id}-rot-hint${errors.rot == null ? '' : ` ${id}-rot-error`}`}
                onChange={(event) => edit({ rot: Number(event.target.value) })}
              >
                {ROTATIONS.map((deg) => (
                  <option key={deg} value={deg}>
                    {`${deg}°`}
                  </option>
                ))}
              </select>
              <Icon name="chevdown" size={16} weight={2.3} />
            </div>
            <FieldError id={`${id}-rot-error`} words={errors.rot} />
            <p id={`${id}-rot-hint`} className="st-field-hint">
              {FW.rotationHint}
            </p>
          </div>
          {feature.kind === 'exit' && <p className="st-line">{FW.exitNear}</p>}
          {ui.rf.deleting ? (
            <DeleteAsk feature={feature} />
          ) : (
            <div className="st-pair">
              <button
                type="button"
                className="button rf-ink"
                onClick={() => set((now) => ({ ...now, rf: { ...now.rf, deleting: true } }))}
              >
                {FW.delete}
              </button>
              <button type="button" className="button button-primary" onClick={save}>
                {FW.saveChanges}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
