import {
  ApiError,
  type FeatureShape,
  type MeasurementSystem,
  ROOM_FEATURE_KINDS,
  type RoomFeature,
  type RoomFeatureKind,
  type SeatingPlan,
  SEATING_LIMITS,
} from '@soirely/api-client';
import {
  FEATURE_MINIMUM_CM,
  type FloorBox,
  keyStep,
  readFeatureSide,
  visibleLength,
} from '@soirely/domain';
import { type TFunction } from 'i18next';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../api.ts';
import { Glyph } from '../../../components/Glyph.tsx';
import { currentLocale } from '../../../i18n/index.ts';
import { CHIP_EDGE, CHIP_LINE, type Walls, chipLayout, exitChip } from './featureChip.ts';
import { ExitGlyph } from './roomFeatureGlyphs.tsx';
import {
  FEATURE_KIND_WORDS,
  FEATURE_START,
  NEAR_EXIT_CM,
  aboutIt,
  exitLimitWords,
  featureInside,
  featureMovedTo,
  featureName,
  featureNameError,
  featureOutsideWords,
  featureResized,
  featureTurned,
  outlineOf,
} from './roomFeatures.ts';
import { f, rotations } from './seatingDraw.ts';
import { type Placement } from './seatingItems.ts';
import { featureNamesAt } from './seatingPlacing.ts';
import { Added, Line, type PlanApi } from './SeatingParts.tsx';
import { centimetreUnit, lengthWords, tableSizeField, tableSideWords } from './seatingUnits.ts';
import './roomFeatures.css';

const HANDLE = 24;

type Point = [number, number];

/** Esc closes the question or the dialog alone, before the plan's own Esc lets go of the feature. */
function useEscape(onEscape: () => void) {
  const latest = useEffectEvent(onEscape);

  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      latest();
    };

    document.addEventListener('keydown', keys, true);
    return () => document.removeEventListener('keydown', keys, true);
  }, []);
}

function sizeWords(
  t: TFunction,
  locale: string,
  size: { shape: FeatureShape; widthCm: number; lengthCm: number },
  system: MeasurementSystem,
) {
  const side = (cm: number) => lengthWords(t, locale, cm, system);

  return size.shape === 'oval' && size.widthCm === size.lengthCm
    ? side(size.widthCm)
    : t('seating.featureSize', { width: side(size.widthCm), featureLength: side(size.lengthCm) });
}

function ExitChip({ t, x, y, walls }: { t: TFunction; x: number; y: number; walls: Walls }) {
  const words = t('seating.featureExit');
  const { cx, cy, w, h } = exitChip(words, x, y, walls);

  return (
    <g className="rf-chip" aria-hidden="true">
      <rect x={f(cx - w / 2)} y={f(cy - h / 2)} width={f(w)} height={h} rx="6" />
      <ExitGlyph x={cx - w / 2 + 5} y={cy - 8} size={16} />
      <text x={f(cx + 12)} y={f(cy)} textAnchor="middle" dominantBaseline="central">
        {words}
      </text>
    </g>
  );
}

function Chip({
  t,
  feature,
  x,
  y,
  walls,
}: {
  t: TFunction;
  feature: RoomFeature;
  x: number;
  y: number;
  walls: Walls;
}) {
  if (feature.kind === 'exit') return <ExitChip t={t} x={x} y={y} walls={walls} />;
  const { lines, cx, cy, w, h } = chipLayout(featureName(t, feature), x, y, walls);
  const top = cy - h / 2 + CHIP_EDGE;

  return (
    <g className="rf-chip" aria-hidden="true">
      <rect x={f(cx - w / 2)} y={f(cy - h / 2)} width={f(w)} height={f(h)} rx="6" />
      {lines.map((line, i) => (
        <text
          key={i}
          x={f(cx)}
          y={f(top + CHIP_LINE * (i + 0.5))}
          textAnchor="middle"
          dominantBaseline="central"
        >
          {line}
        </text>
      ))}
    </g>
  );
}

type Drag = {
  id: string;
  mode: 'move' | 'size';
  from: Point;
  start: Point;
  moved: boolean;
  pointer: number;
};

type Shown = Pick<RoomFeature, 'xCm' | 'yCm' | 'widthCm' | 'lengthCm'>;

/** The room's features under the furniture (AC): each a named button, chosen like a table, moved by pointer or the arrow keys, turned with R, resized by its corner. */
export function FeatureLayer({
  plan,
  system,
  s,
  ox,
  oy,
  chosen,
  readOnly,
  picking,
  placing,
  over,
  toCm,
  onChoose,
  onArrange,
  onRefused,
}: {
  plan: SeatingPlan;
  system: MeasurementSystem;
  s: number;
  ox: number;
  oy: number;
  chosen: string | null;
  readOnly: boolean;
  /** A guest is being seated: choosing a feature only says it is not a seat. */
  picking: boolean;
  /** A new item is being placed: a press here places it, as on the floor. */
  placing: boolean;
  /** What stands over the features, in cm: a name it covers moves to a clear spot. */
  over: readonly FloorBox[];
  toCm: (clientX: number, clientY: number) => Point | null;
  onChoose: (feature: RoomFeature) => void;
  onArrange: (placement: Placement) => void;
  onRefused: (words: string) => void;
}) {
  const { t } = useTranslation();
  const locale = currentLocale();
  const drag = useRef<Drag | null>(null);
  const dragged = useRef(false);
  const [shown, setShown] = useState<{ id: string; at: Shown } | null>(null);
  const [focused, setFocused] = useState<string | null>(null);

  if (plan.features.length === 0) return null;
  const room = { widthCm: plan.widthCm, lengthCm: plan.lengthCm };
  const walls = { x0: ox, y0: oy, x1: ox + plan.widthCm * s, y1: oy + plan.lengthCm * s };
  const movable = !readOnly && !picking && !placing;
  const features = plan.features.map((saved) =>
    shown?.id === saved.id ? { ...saved, ...shown.at } : saved,
  );
  const names = featureNamesAt(t, features, over, s, room);

  function down(event: ReactPointerEvent<SVGElement>, feature: RoomFeature, mode: Drag['mode']) {
    if (placing || event.button !== 0) return;
    event.stopPropagation();
    dragged.current = false;
    const at = toCm(event.clientX, event.clientY);

    if (!movable || at == null) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      id: feature.id,
      mode,
      from: at,
      start: [feature.xCm, feature.yCm],
      moved: false,
      pointer: event.pointerId,
    };
  }

  function move(event: ReactPointerEvent<SVGElement>, feature: RoomFeature) {
    const now = drag.current;
    const at = toCm(event.clientX, event.clientY);

    if (now?.id !== feature.id || now.pointer !== event.pointerId || at == null) return;
    now.moved = true;
    if (now.mode === 'size') {
      const size = featureResized(feature, room, at);

      setShown({ id: feature.id, at: { xCm: feature.xCm, yCm: feature.yCm, ...size } });
      return;
    }
    const [xCm, yCm] = featureMovedTo(feature, room, [
      now.start[0] + at[0] - now.from[0],
      now.start[1] + at[1] - now.from[1],
    ]);

    setShown({
      id: feature.id,
      at: { xCm, yCm, widthCm: feature.widthCm, lengthCm: feature.lengthCm },
    });
  }

  function up(feature: RoomFeature) {
    const now = drag.current;

    drag.current = null;
    dragged.current = now?.moved === true;
    if (now?.moved !== true || shown?.id !== feature.id) {
      setShown(null);
      return;
    }
    onArrange({
      kind: 'feature',
      id: feature.id,
      version: feature.version,
      ...shown.at,
      rotation: feature.rotation,
    });
    setShown(null);
  }

  function keys(event: ReactKeyboardEvent<SVGElement>, feature: RoomFeature) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      onChoose(feature);
      return;
    }
    if (!movable || chosen !== feature.id) return;
    const step = keyStep(system, event.shiftKey);
    const by: Readonly<Record<string, Point>> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const arrow = by[event.key];

    if (arrow != null) {
      event.preventDefault();
      event.stopPropagation();
      const [xCm, yCm] = featureMovedTo(feature, room, [
        feature.xCm + arrow[0],
        feature.yCm + arrow[1],
      ]);

      if (xCm !== feature.xCm || yCm !== feature.yCm)
        onArrange({
          kind: 'feature',
          id: feature.id,
          version: feature.version,
          xCm,
          yCm,
        });
    } else if ((event.key === 'r' || event.key === 'R') && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      event.stopPropagation();
      const rotation = featureTurned(feature, room, event.shiftKey);

      if (rotation == null) onRefused(featureOutsideWords(t, feature));
      else
        onArrange({
          kind: 'feature',
          id: feature.id,
          version: feature.version,
          xCm: feature.xCm,
          yCm: feature.yCm,
          rotation,
        });
    }
  }

  return (
    <g className="rf-layer" role="group" aria-label={t('seating.featureGroup')}>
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
      {plan.features.map((saved, index) => {
        const feature = features[index] ?? saved;
        const [nameX, nameY] = names.get(saved.id) ?? [feature.xCm, feature.yCm];
        const cx = ox + feature.xCm * s;
        const cy = oy + feature.yCm * s;
        const w = feature.widthCm * s;
        const l = feature.lengthCm * s;
        const isChosen = chosen === feature.id;
        const lit = isChosen || focused === feature.id;
        const className = `rf-shape is-${feature.kind}`;
        const [hx, hy] = outlineOf({ ...feature, shape: 'rectangle' })[2] ?? [
          feature.xCm,
          feature.yCm,
        ];

        return (
          <g key={feature.id}>
            <g
              className={isChosen ? 'rf-feature is-chosen' : 'rf-feature'}
              role="button"
              tabIndex={0}
              data-feature={feature.id}
              aria-pressed={isChosen}
              aria-label={t('seating.featureLabel', {
                name: featureName(t, feature),
                kind: t(FEATURE_KIND_WORDS[feature.kind]),
                width: lengthWords(t, locale, feature.widthCm, system, { display: 'long' }),
                featureLength: lengthWords(t, locale, feature.lengthCm, system, {
                  display: 'long',
                }),
              })}
              onPointerDown={(event) => down(event, saved, 'move')}
              onPointerMove={(event) => move(event, saved)}
              onPointerUp={() => up(saved)}
              onPointerCancel={() => up(saved)}
              onClick={(event) => {
                event.stopPropagation();
                if (dragged.current) dragged.current = false;
                else if (chosen !== saved.id || picking) onChoose(saved);
              }}
              onKeyDown={(event) => keys(event, saved)}
              onFocus={() => setFocused(feature.id)}
              onBlur={() => setFocused(null)}
            >
              <g transform={`rotate(${feature.rotation} ${f(cx)} ${f(cy)})`}>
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
              <Chip t={t} feature={feature} x={ox + nameX * s} y={oy + nameY * s} walls={walls} />
            </g>
            {isChosen && movable && (
              <rect
                className="rf-handle"
                data-handle="size"
                x={f(ox + hx * s - HANDLE / 2)}
                y={f(oy + hy * s - HANDLE / 2)}
                width={HANDLE}
                height={HANDLE}
                rx="5"
                aria-hidden="true"
                onPointerDown={(event) => down(event, saved, 'size')}
                onPointerMove={(event) => move(event, saved)}
                onPointerUp={() => up(saved)}
                onPointerCancel={() => up(saved)}
              />
            )}
          </g>
        );
      })}
    </g>
  );
}

function KindTile({ kind }: { kind: RoomFeatureKind }) {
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

/** Add to the room (AC; Decided, 29 Nov): its own pill above the Add bar, the six kinds by name with their starting sizes; Area asks for its name first. */
export function AddToRoom({
  ctx,
  onAdded,
}: {
  ctx: PlanApi;
  onAdded: (feature: RoomFeature, atCentre: boolean) => void;
}) {
  const { t } = useTranslation();
  const locale = currentLocale();
  const [menu, setMenu] = useState(false);
  const [naming, setNaming] = useState(false);
  const first = useRef<HTMLButtonElement>(null);
  const pill = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (menu) first.current?.focus();
  }, [menu]);

  async function add(kind: RoomFeatureKind, name?: string): Promise<string | null> {
    const added: { feature?: RoomFeature; atCentre: boolean }[] = [];
    const refused = await ctx.send(
      async () => {
        const answer = await api.addRoomFeature(ctx.event.id, kind, name);
        const feature = answer.seating.plan?.features.find((one) => one.id === answer.featureId);

        added.push({ ...(feature == null ? {} : { feature }), atCentre: answer.atCentre });
        return answer.seating;
      },
      'name',
      (error) => (error.status === 422 ? (Object.values(error.fieldErrors())[0] ?? null) : null),
    );
    const [done] = added;

    if (done == null) return refused;
    setMenu(false);
    setNaming(false);
    if (done.feature != null) onAdded(done.feature, done.atCentre);
    return null;
  }

  function close() {
    setMenu(false);
    setNaming(false);
    pill.current?.focus();
  }

  return (
    <>
      {menu && (
        <div
          className="st-float st-menu rf-menu"
          role="menu"
          tabIndex={-1}
          aria-label={t('seating.addToRoom')}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            event.stopPropagation();
            close();
          }}
        >
          {ROOM_FEATURE_KINDS.map((kind, index) => (
            <button
              key={kind}
              ref={index === 0 ? first : undefined}
              type="button"
              role="menuitem"
              className="st-menu-row"
              onClick={() => {
                if (kind === 'area') {
                  setMenu(false);
                  setNaming(true);
                } else void add(kind);
              }}
            >
              <KindTile kind={kind} />
              <span className="rf-menu-words">
                {t(FEATURE_KIND_WORDS[kind])}
                <span className="st-row-line">
                  {sizeWords(t, locale, FEATURE_START[kind], ctx.system)}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
      {naming && <NameArea onAdd={(name) => add('area', name)} onCancel={close} />}
      <div className="st-float rf-add">
        <button
          ref={pill}
          type="button"
          className={menu || naming ? 'rf-add-pill is-on' : 'rf-add-pill'}
          aria-haspopup="menu"
          aria-expanded={menu}
          onClick={() => {
            setNaming(false);
            setMenu((open) => !open);
          }}
        >
          <Glyph name="plus" size={18} weight={2.2} />
          {t('seating.addToRoom')}
          <Glyph name="chevdown" size={15} weight={2.4} />
        </button>
      </div>
    </>
  );
}

function NameArea({
  onAdd,
  onCancel,
}: {
  onAdd: (name: string) => Promise<string | null>;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const count = visibleLength(name.trim());

  useEffect(() => input.current?.focus(), []);
  useEscape(onCancel);

  async function add() {
    const refused = featureNameError(t, 'area', name) ?? (await onAdd(name.trim()));

    setError(refused);
    if (refused != null) input.current?.focus();
  }

  return (
    <div className="st-float rf-name" role="dialog" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="rf-name-title">
        {t('seating.featureNameArea')}
      </h2>
      <p className="st-line">{t('seating.featureNameAreaLine')}</p>
      <div className="st-field">
        <label htmlFor={id} className="st-label">
          {t('seating.featureName')}
        </label>
        <div className={error == null ? 'st-box' : 'st-box is-wrong'}>
          <input
            ref={input}
            id={id}
            type="text"
            value={name}
            autoComplete="off"
            aria-invalid={error != null}
            aria-describedby={`${id}-count${error == null ? '' : ` ${id}-error`}`}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              void add();
            }}
          />
        </div>
        <p
          id={`${id}-count`}
          className={count > SEATING_LIMITS.featureNameMaximum ? 'rf-count is-over' : 'rf-count'}
        >
          {t('seating.featureNameCount', { count, most: SEATING_LIMITS.featureNameMaximum })}
        </p>
        {error != null && (
          <p id={`${id}-error`} className="st-field-error">
            <Glyph name="alert" size={15} weight={2.2} />
            <span>{error}</span>
          </p>
        )}
      </div>
      <div className="st-pair">
        <button type="button" className="button" onClick={onCancel}>
          {t('seating.cancel')}
        </button>
        <button type="button" className="button button-primary" onClick={() => void add()}>
          {t('seating.featureAddArea')}
        </button>
      </div>
    </div>
  );
}

function FieldError({ id, words }: { id: string; words: string | undefined }) {
  if (words == null) return null;
  return (
    <p id={id} className="st-field-error">
      <Glyph name="alert" size={15} weight={2.2} />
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
  fieldKey,
  onChange,
  onEnter,
}: {
  label: string;
  value: string;
  error: string | undefined;
  optional?: boolean;
  unit?: string | undefined;
  fieldKey: string;
  onChange: (value: string) => void;
  onEnter: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();

  return (
    <div className="st-field">
      <label htmlFor={id} className="st-label">
        {label}
        {optional && <span className="st-optional">{t('seating.optional')}</span>}
      </label>
      <div className={error == null ? 'st-box' : 'st-box is-wrong'}>
        <input
          id={id}
          data-focus={fieldKey}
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

interface Draft {
  name: string;
  shape: FeatureShape;
  width: string;
  length: string;
  rotation: number;
}

type DraftErrors = Partial<Record<'name' | 'widthCm' | 'lengthCm' | 'rotation', string>>;

function DeleteAsk({
  ctx,
  feature,
  onCancel,
  onDeleted,
}: {
  ctx: PlanApi;
  feature: RoomFeature;
  onCancel: () => void;
  onDeleted: (words: string) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const keep = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const exit = feature.kind === 'exit';

  useEffect(() => {
    box.current?.scrollIntoView?.({ block: 'nearest' });
    keep.current?.focus();
  }, []);
  useEscape(onCancel);

  async function go() {
    const done = await ctx.remove(() => {
      const now = ctx.newest(feature);

      return api.deleteRoomFeature(ctx.event.id, now.id, now.version);
    });

    if (done)
      onDeleted(
        exit
          ? t('seating.featureExitDeleted')
          : t('seating.featureDeleted', { name: featureName(t, feature), context: feature.kind }),
      );
  }

  return (
    <div
      ref={box}
      className="rf-ask"
      role="alertdialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-line`}
    >
      <h3 id={`${id}-title`} className="st-strong">
        {aboutIt(t, feature, 'Ask')}
      </h3>
      <p id={`${id}-line`} className="st-line">
        {t(exit ? 'seating.featureDeleteExitLine' : 'seating.featureDeleteLine')}
      </p>
      <div className="st-pair">
        <button ref={keep} type="button" className="button" onClick={onCancel}>
          {t('seating.cancel')}
        </button>
        <button type="button" className="button rf-ink" onClick={() => void go()}>
          {aboutIt(t, feature, 'Go')}
        </button>
      </div>
    </div>
  );
}

function sideFacts(
  t: TFunction,
  locale: string,
  feature: RoomFeature,
  system: MeasurementSystem,
): [string, string][] {
  if (system === 'us')
    return [
      [t('seating.width'), tableSideWords(t, locale, feature.widthCm, system)],
      [t('seating.length'), tableSideWords(t, locale, feature.lengthCm, system)],
    ];
  const unit = centimetreUnit(locale);

  return [
    [t('seating.featureWidthIn', { unit }), tableSizeField(t, locale, feature.widthCm, system)],
    [t('seating.featureLengthIn', { unit }), tableSizeField(t, locale, feature.lengthCm, system)],
  ];
}

function ReadFeature({
  feature,
  system,
  locale,
}: {
  feature: RoomFeature;
  system: MeasurementSystem;
  locale: string;
}) {
  const { t } = useTranslation();
  const facts: [string, string][] = [
    [
      t('seating.featureShape'),
      t(feature.shape === 'oval' ? 'seating.featureOval' : 'seating.featureRectangle'),
    ],
    ...sideFacts(t, locale, feature, system),
    [t('seating.rotation'), `${feature.rotation}°`],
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
      {feature.kind === 'exit' && (
        <Line>
          {t('seating.featureExitNear', {
            distance: exitLimitWords(NEAR_EXIT_CM, system, locale),
          })}
        </Line>
      )}
      <Line>{t('seating.featureReadOnly')}</Line>
    </>
  );
}

/** A feature's panel (AC; sc-4000's shape): Name, Shape, Width, Length and Rotation, every field checked on Save changes, and Delete asking first in the panel. */
export function FeaturePanel({
  ctx,
  plan,
  feature,
  onDeleted,
}: {
  ctx: PlanApi;
  plan: SeatingPlan;
  feature: RoomFeature;
  onDeleted: (words: string) => void;
}) {
  const { t } = useTranslation();
  const locale = currentLocale();
  const id = useId();
  const field = (cm: number) => tableSizeField(t, locale, cm, ctx.system);
  const fresh = (): Draft => ({
    name: feature.name ?? '',
    shape: feature.shape,
    width: field(feature.widthCm),
    length: field(feature.lengthCm),
    rotation: feature.rotation,
  });
  const [draft, setDraft] = useState<Draft>(fresh);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [said, setSaid] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [seen, setSeen] = useState(feature.version);
  const unit = ctx.system === 'us' ? undefined : centimetreUnit(locale);

  if (seen !== feature.version) {
    setSeen(feature.version);
    setDraft(fresh());
  }

  const edit = (change: Partial<Draft>) => {
    setDraft((was) => ({ ...was, ...change }));
    setSaid(null);
  };

  function side(text: string, roomCm: number, key: 'Width' | 'Length'): number | string {
    const read = readFeatureSide(text, ctx.system, locale, roomCm);

    if (read.kind === 'cm') return Math.round(read.cm);
    if (read.kind === 'unreadable' && ctx.system === 'us') return t('seating.usHint');
    return t(key === 'Width' ? 'seating.featureWidthRange' : 'seating.featureLengthRange', {
      min: tableSideWords(t, locale, FEATURE_MINIMUM_CM, ctx.system),
      max: tableSideWords(t, locale, roomCm, ctx.system),
    });
  }

  async function save() {
    const name = featureNameError(t, feature.kind, draft.name);
    const widthCm = side(draft.width, plan.widthCm, 'Width');
    const lengthCm = side(draft.length, plan.lengthCm, 'Length');
    const found: DraftErrors = {
      ...(name == null ? {} : { name }),
      ...(typeof widthCm === 'string' ? { widthCm } : {}),
      ...(typeof lengthCm === 'string' ? { lengthCm } : {}),
    };

    if (typeof widthCm === 'string' || typeof lengthCm === 'string' || name != null) {
      setErrors(found);
      return;
    }
    const next = {
      ...feature,
      shape: draft.shape,
      widthCm,
      lengthCm,
      rotation: draft.rotation,
    };

    if (!featureInside(next, plan)) {
      setErrors({ rotation: featureOutsideWords(t, feature) });
      return;
    }
    setErrors({});
    const named = draft.name.trim() === '' ? null : draft.name.trim();
    let refusedFields: DraftErrors = {};

    if (named !== feature.name || draft.shape !== feature.shape) {
      const refused = await ctx.send(
        () =>
          api.changeRoomFeature(
            ctx.event.id,
            feature.id,
            { name: named, shape: draft.shape },
            ctx.newest(feature).version,
          ),
        'name',
        (error: ApiError) => {
          if (error.status !== 422) return null;
          refusedFields = error.fieldErrors() as DraftErrors;
          return '';
        },
      );

      if (refused != null) {
        setErrors(refusedFields);
        return;
      }
    }
    if (
      widthCm === feature.widthCm &&
      lengthCm === feature.lengthCm &&
      draft.rotation === feature.rotation
    ) {
      setSaid(t('seating.featureSaved'));
      return;
    }
    /** The size and turn are a step, saved and kept on this device as a drag is (sc-5029). */
    void ctx.arrange(
      [
        {
          kind: 'feature',
          id: feature.id,
          version: feature.version,
          xCm: feature.xCm,
          yCm: feature.yCm,
          widthCm,
          lengthCm,
          rotation: draft.rotation,
        },
      ],
      false,
      () => setSaid(t('seating.featureSaved')),
    );
  }

  return (
    <div className="st-stack">
      <div className="st-title">
        <h2 data-focus="title" tabIndex={-1}>
          {featureName(t, feature)}
        </h2>
        <p>
          {t('seating.featureKindSize', {
            kind: t(FEATURE_KIND_WORDS[feature.kind]),
            width: lengthWords(t, locale, feature.widthCm, ctx.system, { hundredths: true }),
            featureLength: lengthWords(t, locale, feature.lengthCm, ctx.system, {
              hundredths: true,
            }),
          })}
        </p>
      </div>
      <Line>{t('seating.featureHoldsNobody')}</Line>
      {ctx.readOnly ? (
        <ReadFeature feature={feature} system={ctx.system} locale={locale} />
      ) : (
        <>
          {said != null && <Added>{said}</Added>}
          <DraftField
            fieldKey="name"
            label={t('seating.featureName')}
            value={draft.name}
            optional={feature.kind !== 'area'}
            error={errors.name}
            onChange={(name) => edit({ name })}
            onEnter={() => void save()}
          />
          <fieldset className="st-field rf-shapes">
            <legend className="st-label">{t('seating.featureShape')}</legend>
            <div className="st-seg">
              {(['rectangle', 'oval'] as const).map((shape) => (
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
                  {t(shape === 'oval' ? 'seating.featureOval' : 'seating.featureRectangle')}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="st-two">
            <DraftField
              fieldKey="width"
              label={unit == null ? t('seating.width') : t('seating.featureWidthIn', { unit })}
              value={draft.width}
              error={errors.widthCm}
              unit={unit}
              onChange={(width) => edit({ width })}
              onEnter={() => void save()}
            />
            <DraftField
              fieldKey="length"
              label={unit == null ? t('seating.length') : t('seating.featureLengthIn', { unit })}
              value={draft.length}
              error={errors.lengthCm}
              unit={unit}
              onChange={(length) => edit({ length })}
              onEnter={() => void save()}
            />
          </div>
          <div className="st-field">
            <label htmlFor={`${id}-rot`} className="st-label">
              {t('seating.rotation')}
            </label>
            <div
              className={errors.rotation == null ? 'st-box is-select' : 'st-box is-select is-wrong'}
            >
              <select
                id={`${id}-rot`}
                data-focus="rotation"
                value={String(draft.rotation)}
                aria-invalid={errors.rotation != null}
                aria-describedby={`${id}-rot-hint${errors.rotation == null ? '' : ` ${id}-rot-error`}`}
                onChange={(event) => edit({ rotation: Number(event.target.value) })}
              >
                {rotations().map((one) => (
                  <option key={one.value} value={one.value}>
                    {one.word}
                  </option>
                ))}
              </select>
              <Glyph name="chevdown" size={16} weight={2.3} />
            </div>
            <FieldError id={`${id}-rot-error`} words={errors.rotation} />
            <p id={`${id}-rot-hint`} className="st-field-hint">
              {t('seating.featureRotationHint')}
            </p>
          </div>
          {feature.kind === 'exit' && (
            <Line>
              {t('seating.featureExitNear', {
                distance: exitLimitWords(NEAR_EXIT_CM, ctx.system, locale),
              })}
            </Line>
          )}
          {ctx.notice != null && <Line>{ctx.notice}</Line>}
          {deleting ? (
            <DeleteAsk
              ctx={ctx}
              feature={feature}
              onCancel={() => setDeleting(false)}
              onDeleted={onDeleted}
            />
          ) : (
            <div className="st-pair">
              <button type="button" className="button rf-ink" onClick={() => setDeleting(true)}>
                {t('seating.featureDelete')}
              </button>
              <button type="button" className="button button-primary" onClick={() => void save()}>
                {t('seating.featureSave')}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
