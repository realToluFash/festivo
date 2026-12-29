import './invitationCard.css';

const WIDTH = 500;
const HEIGHT = 700;
const FRAME = (WIDTH * 9) / 16;

/** A host's sample card, 5 × 7, drawn rather than photographed; `crop` shows only the 16:9 cover frame at that position. */
export function CardArt({ crop, earlier = false }: { crop?: number; earlier?: boolean }) {
  const box =
    crop == null
      ? `0 0 ${WIDTH} ${HEIGHT}`
      : `0 ${((HEIGHT - FRAME) * crop) / 100} ${WIDTH} ${FRAME}`;

  return (
    <svg
      className={crop == null ? 'ic-art' : 'ic-art is-crop'}
      viewBox={box}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <rect className="ic-paper" width={WIDTH} height={HEIGHT} />
      <rect className="ic-rule" x="22" y="22" width="456" height="656" rx="10" />
      <rect className="ic-rule is-fine" x="32" y="32" width="436" height="636" rx="6" />
      <path className="ic-leaf" d="M60 118c44-6 74-30 88-66 4 40-28 82-88 66Z" />
      <path className="ic-leaf" d="M440 118c-44-6-74-30-88-66-4 40 28 82 88 66Z" />
      <path className="ic-leaf" d="M60 582c44 6 74 30 88 66 4-40-28-82-88-66Z" />
      <path className="ic-leaf" d="M440 582c-44 6-74 30-88 66-4-40 28-82 88-66Z" />
      <text className="ic-small" x="250" y="176">
        TOGETHER WITH THEIR FAMILIES
      </text>
      <text className="ic-names" x="250" y="258">
        Adaeze
      </text>
      <text className="ic-and" x="250" y="304">
        and
      </text>
      <text className="ic-names" x="250" y="366">
        Tunde
      </text>
      <text className="ic-small" x="250" y="416">
        INVITE YOU TO THEIR WEDDING
      </text>
      <text className="ic-line" x="250" y="470">
        Thursday, November 5, 2026
      </text>
      <text className="ic-line" x="250" y="502">
        {earlier ? '16:00' : '18:00'} · The Landmark, London
      </text>
      <text className="ic-small" x="250" y="562">
        REPLIES TO FOLAKE
      </text>
      <text className="ic-line" x="250" y="592">
        020 7946 0123
      </text>
    </svg>
  );
}
