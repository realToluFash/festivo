import { BellRow } from './MessagesBellRow.tsx';

export function Bones({ bubbles = 2 }: { bubbles?: 2 | 4 }) {
  return (
    <div className="mg-pane is-loading">
      <BellRow />
      {Array.from({ length: bubbles }, (_, at) => (
        <span
          key={at}
          className={`mg-bone-bubble b${at + 1}${at % 2 === 0 ? ' is-right' : ''}`}
          aria-hidden="true"
        />
      ))}
    </div>
  );
}

export function ListBones({ words }: { words: string }) {
  return (
    <div className="mg-loading" role="status">
      <p>{words}</p>
      <ul aria-hidden="true">
        {[1, 2, 3, 4, 5, 6].map((one) => (
          <li key={one} className={`mg-bones b${one}`}>
            <span className="mg-bone-face" />
            <span className="mg-bone-words">
              <span className="mg-bone-title" />
              <span className="mg-bone-line" />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
