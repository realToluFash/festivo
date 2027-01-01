import { Glyph } from './Glyph.tsx';
import './comparePriceLookup.css';

export function ComparePriceLookup({
  message,
  retry,
}: {
  message: string;
  retry: { label: string; run: () => void } | undefined;
}) {
  if (retry == null) {
    return (
      <p className="cp-lookup" role="status">
        {message}
      </p>
    );
  }

  return (
    <div className="cp-lookup is-failed" role="alert">
      <p className="cp-not-sold">
        <Glyph name="info" size={18} weight={2.2} />
        <span>{message}</span>
      </p>
      <button type="button" className="button cp-retry" onClick={retry.run}>
        {retry.label}
      </button>
    </div>
  );
}
