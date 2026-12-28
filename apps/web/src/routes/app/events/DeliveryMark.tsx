import { Glyph } from '../../../components/Glyph.tsx';
import './deliveryMark.css';

export type Mark =
  | 'delivered'
  | 'sent'
  | 'bounced'
  | 'notsent'
  | 'unconfirmed'
  | 'optout'
  | 'none'
  | 'sending'
  | 'held';

/** A delivery's shape, always beside its word: never colour alone (sc-3942). */
export function DeliveryMark({ kind }: { kind: Mark }) {
  if (kind === 'delivered' || kind === 'sent')
    return (
      <span className={`mg-mark is-${kind}`} aria-hidden="true">
        <Glyph name="tick" size={8} weight={3.6} />
      </span>
    );
  if (kind === 'bounced')
    return (
      <span className="mg-mark is-bounced" aria-hidden="true">
        <Glyph name="clear" size={8} weight={3.4} />
      </span>
    );
  if (kind === 'unconfirmed')
    return (
      <span className="mg-mark is-unconfirmed" aria-hidden="true">
        <Glyph name="question" size={12} weight={2.6} />
      </span>
    );
  if (kind === 'optout')
    return (
      <span className="mg-mark is-optout" aria-hidden="true">
        <Glyph name="slash" size={14} weight={2.2} />
      </span>
    );
  if (kind === 'held')
    return (
      <span className="mg-mark is-held" aria-hidden="true">
        <Glyph name="clock" size={14} weight={2.4} />
      </span>
    );

  return <span className={`mg-mark is-${kind}`} aria-hidden="true" />;
}
