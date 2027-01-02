import { AUTO_KEYS } from './automaticMessages.ts';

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

export function BubbleBones() {
  return (
    <>
      <span className="mg-bone-bubble is-right b1" aria-hidden="true" />
      <span className="mg-bone-bubble b2" aria-hidden="true" />
      <span className="mg-bone-bubble is-right b3" aria-hidden="true" />
      <span className="mg-bone-bubble b4" aria-hidden="true" />
    </>
  );
}

export function AutoRowBones() {
  return (
    <ul className="am-rows" aria-hidden="true">
      {AUTO_KEYS.map((key) => (
        <li key={key} className="am-row am-bones">
          <span className="am-bone am-bone-title" />
          <span className="am-bone am-bone-line" />
          <span className="am-bone am-bone-inset" />
        </li>
      ))}
    </ul>
  );
}
