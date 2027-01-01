import { Glyph } from '../../../components/Glyph.tsx';
import './failedMessageLine.css';

export function FailedMessageLine({
  text,
  label,
  waiting,
  onRetry,
}: {
  text: string;
  label: string;
  waiting: boolean;
  onRetry: () => void;
}) {
  return (
    <div className="mg-failed" role="alert">
      {!waiting && (
        <p>
          <Glyph name="alert" size={15} weight={2.2} />
          {text}
        </p>
      )}
      <button
        type="button"
        className="desk-text"
        data-focus="try"
        aria-disabled={waiting || undefined}
        data-off={waiting || undefined}
        onClick={() => {
          if (!waiting) onRetry();
        }}
      >
        <Glyph name="refresh" size={17} weight={2.2} />
        {label}
      </button>
    </div>
  );
}
