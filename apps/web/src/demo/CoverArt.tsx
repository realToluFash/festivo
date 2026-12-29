import type { CoverPhoto } from './guestCover.ts';
import './guestCover.css';

type Drawn = Exclude<CoverPhoto, 'failed'>;

/** Sample photos, drawn. `xMidYMin` is the cover's `position: 0`, `xMidYMid` its 50. */
export function CoverArt({ photo }: { photo: Drawn }) {
  if (photo === 'light')
    return (
      <svg
        className="gc-art"
        viewBox="0 0 640 480"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <rect className="gc-white" width="640" height="480" />
        <path className="gc-linen" d="M0 300c160-40 480-40 640 0v180H0Z" />
        <path className="gc-arch" d="M210 400V210a110 110 0 0 1 220 0v190" />
        {[150, 215, 320, 425, 490].map((x, at) => (
          <circle key={x} className="gc-bloom" cx={x} cy={at % 2 === 0 ? 150 : 95} r="26" />
        ))}
      </svg>
    );

  if (photo === 'dark')
    return (
      <svg
        className="gc-art"
        viewBox="0 0 640 480"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <rect className="gc-night" width="640" height="480" />
        <path className="gc-hill" d="M0 330c140-70 260-20 360-50s200-40 280 10v190H0Z" />
        {[40, 130, 220, 310, 400, 490, 580].map((x, at) => (
          <circle key={x} className="gc-lamp" cx={x} cy={at % 2 === 0 ? 120 : 300} r="13" />
        ))}
      </svg>
    );

  return (
    <svg
      className="gc-art"
      viewBox="0 0 500 700"
      preserveAspectRatio={photo === 'cardMoved' ? 'xMidYMin slice' : 'xMidYMid slice'}
      aria-hidden="true"
    >
      <rect className="gc-paper" width="500" height="700" />
      <rect className="gc-rule" x="18" y="18" width="464" height="664" rx="8" />
      <text className="gc-small" x="250" y="66">
        TOGETHER WITH THEIR FAMILIES
      </text>
      <text className="gc-names" x="250" y="140">
        Adaeze
      </text>
      <text className="gc-names" x="250" y="212">
        &amp; Tunde
      </text>
      <text className="gc-line" x="250" y="256">
        request the pleasure of your company
      </text>
      <text className="gc-line" x="250" y="290">
        at the celebration of their marriage
      </text>
      <text className="gc-names" x="250" y="366">
        5.11.2026
      </text>
      <text className="gc-line" x="250" y="410">
        at six o’clock in the evening
      </text>
      <text className="gc-line" x="250" y="444">
        The Landmark, 222 Marylebone Road
      </text>
      <text className="gc-small" x="250" y="484">
        DINNER AND DANCING TO FOLLOW
      </text>
      <text className="gc-line" x="250" y="560">
        Replies to Folake by October 30
      </text>
    </svg>
  );
}
