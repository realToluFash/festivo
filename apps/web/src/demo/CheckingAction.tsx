import { offButton } from '../offButton.ts';
import { tiedEnd } from '../components/SettingsParts.tsx';

/** Leave's and Remove's red row: while it checks, its label stays put with the turning mark after it, and its line says what it is checking. */
export function CheckingAction({
  label,
  line,
  checkingWords,
  checking,
  wraps = false,
  onClick,
}: {
  label: string;
  line: string;
  checkingWords: string;
  checking: boolean;
  wraps?: boolean;
  onClick: () => void;
}) {
  const [head, tail] = wraps ? tiedEnd(label) : [label, ''];
  const turning = checking && <span className="pending-spinner desk-turning" aria-hidden="true" />;

  return (
    <>
      <button
        type="button"
        className={`desk-text is-red${wraps ? ' is-wraps' : ''}${checking ? ' demo-checking' : ''}`}
        aria-label={wraps ? label : undefined}
        aria-busy={checking || undefined}
        {...offButton(checking, { dim: false })}
        onClick={onClick}
      >
        {head}
        {wraps ? (
          <span className="desk-tied">
            {tail}
            {turning}
          </span>
        ) : (
          turning
        )}
      </button>
      {checking ? (
        <p className="desk-note" role="status">
          {checkingWords}
        </p>
      ) : (
        <p className="desk-note">{line}</p>
      )}
    </>
  );
}
