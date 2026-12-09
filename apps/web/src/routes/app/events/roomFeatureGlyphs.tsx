import { f } from './seatingDraw.ts';

/** ISO 7010 E001's running figure and door, in ink rather than green, so the plan prints in black and white (Design, 29 Nov). */
export function ExitGlyph({ x, y, size }: { x: number; y: number; size: number }) {
  return (
    <g className="rf-glyph" transform={`translate(${f(x)} ${f(y)}) scale(${f(size / 16)})`}>
      <rect x="0.5" y="0.5" width="15" height="15" rx="2" />
      <path d="M11 3.5v9h3" />
      <circle cx="6.5" cy="3.6" r="1.4" />
      <path d="M6 5.6 4.6 9l2.4 1.4-.8 3.2M6 5.6l2.6 1.8 1.6-.6M4.6 9 2.4 9.6" />
    </g>
  );
}

/** ISO 7001 PI PF 006, the wheelchair symbol. */
export function WheelchairGlyph({
  x,
  y,
  size,
  onDark = false,
}: {
  x: number;
  y: number;
  size: number;
  onDark?: boolean;
}) {
  return (
    <g
      className={onDark ? 'rf-glyph is-on-dark' : 'rf-glyph'}
      transform={`translate(${f(x)} ${f(y)}) scale(${f(size / 16)})`}
    >
      <circle cx="7" cy="2.4" r="1.5" />
      <path d="M7 4.6v5h4.4l1.6 4M7 7h3.6" />
      <path d="M5 7.6a4 4 0 1 0 5.6 4.6" />
    </g>
  );
}
