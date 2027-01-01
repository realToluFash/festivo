import type { RoomPart, SeatingPlan } from '@soirely/api-client';
import {
  type FloorCard,
  CHAIR_RADIUS_CM,
  chairsOf,
  isRoundShape,
  openFloorRows,
  visibleLength,
} from '@soirely/domain';
import { useTranslation } from 'react-i18next';

import { textWidth } from '../../../textWidth.ts';
import { partName } from './floorPlanWords.ts';
import { f, turned } from './seatingDraw.ts';
import { ChairMark } from './SeatingTables.tsx';
import './floorPlan.css';

const TAG_FONT = '600 12px "Instrument Sans", sans-serif';
const TAG_SIDE = 7;
const tagWidth = (words: string) =>
  textWidth(words, TAG_FONT, (shown) => visibleLength(shown) * 6.2) + 2 * TAG_SIDE;

function Tag({ x, y, words }: { x: number; y: number; words: string }) {
  const w = tagWidth(words);

  return (
    <g>
      <rect className="fp-tag" x={f(x - w / 2)} y={f(y - 10)} width={f(w)} height="20" rx="6" />
      <text
        className="st-name is-proposed"
        x={f(x)}
        y={f(y)}
        textAnchor="middle"
        dominantBaseline="central"
      >
        {words}
      </text>
    </g>
  );
}

function Proposed({
  part,
  s,
  ox,
  oy,
  right,
}: {
  part: RoomPart;
  s: number;
  ox: number;
  oy: number;
  /** The room's right wall, which a feature's name stays inside. */
  right: number;
}) {
  const { t } = useTranslation();
  const x = ox + part.xCm * s;
  const y = oy + part.yCm * s;
  const w = part.widthCm * s;
  const l = part.lengthCm * s;
  const words = partName(t, part);
  const oval = part.item === 'table' ? isRoundShape(part.kind) : part.shape === 'oval';
  const a = (part.rotation * Math.PI) / 180;
  const half = (Math.abs(w * Math.sin(a)) + Math.abs(l * Math.cos(a))) / 2;
  const small = part.item === 'feature' && (part.kind === 'exit' || part.kind === 'pillar');
  const wide = tagWidth(words);
  const under = part.item === 'table' ? (wide <= w ? 0 : half + 60 * s + 6) : small ? half + 14 : 0;

  return (
    <g data-proposed={part.key}>
      <g transform={`rotate(${part.rotation} ${f(x)} ${f(y)})`}>
        {oval ? (
          <ellipse className="fp-shape" cx={f(x)} cy={f(y)} rx={f(w / 2)} ry={f(l / 2)} />
        ) : (
          <rect
            className="fp-shape"
            x={f(x - w / 2)}
            y={f(y - l / 2)}
            width={f(w)}
            height={f(l)}
            rx={part.item === 'table' ? 3 : 2}
          />
        )}
      </g>
      {part.item === 'table' &&
        chairsOf({ ...part, shape: part.kind, endSeats: 0 }).map((chair) => {
          const [px, py] = turned([chair.x, chair.y], part.rotation);

          return (
            <ChairMark
              key={chair.seat}
              x={x + px * s}
              y={y + py * s}
              r={CHAIR_RADIUS_CM * s}
              state="empty"
              square={part.kind === 'cocktail'}
              label={undefined}
              proposed
            />
          );
        })}
      <Tag
        x={part.item === 'feature' ? Math.min(x, right - wide / 2) : x}
        y={y + under}
        words={words}
      />
    </g>
  );
}

/** Every item of a floor plan's proposal neither added nor discarded, dashed beside what the room holds; the panel's list says the same in words. */
export function ProposedRoom({
  card,
  plan,
  s,
  ox,
  oy,
}: {
  card: FloorCard | null;
  plan: SeatingPlan;
  s: number;
  ox: number;
  oy: number;
}) {
  const { t } = useTranslation();
  const open = openFloorRows(card);

  if (open.length === 0) return null;
  const right = ox + plan.widthCm * s - 24;
  const legend = t('seatAssist.proposed');

  return (
    <g className="fp-layer" aria-hidden="true">
      <g data-proposed="legend">
        <circle
          className="fp-shape"
          cx={f(right - tagWidth(legend) + 2 * TAG_SIDE - 12)}
          cy={f(oy - 14)}
          r="6"
        />
        <text
          className="fp-legend"
          x={f(right)}
          y={f(oy - 14)}
          textAnchor="end"
          dominantBaseline="central"
        >
          {legend}
        </text>
      </g>
      {open.map(({ part }) => (
        <Proposed key={part.key} part={part} s={s} ox={ox} oy={oy} right={right} />
      ))}
    </g>
  );
}
