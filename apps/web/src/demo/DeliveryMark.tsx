import { Glyph } from '../components/Glyph.tsx';
import type { Delivery } from './messages.ts';
import './deliveryMark.css';

/** A delivery's shape, always beside its word: never colour alone. */
export function DeliveryMark({ kind }: { kind: Delivery }) {
  switch (kind) {
    case 'delivered':
    case 'sent':
      return (
        <span className={`mg-mark is-${kind}`} aria-hidden="true">
          <Glyph name="tick" size={8} weight={3.6} />
        </span>
      );
    case 'bounced':
      return (
        <span className="mg-mark is-bounced" aria-hidden="true">
          <Glyph name="clear" size={8} weight={3.4} />
        </span>
      );
    case 'unconfirmed':
      return (
        <span className="mg-mark is-unconfirmed" aria-hidden="true">
          <Glyph name="question" size={12} weight={2.6} />
        </span>
      );
    case 'held':
      return (
        <span className="mg-mark is-held" aria-hidden="true">
          <Glyph name="clock" size={14} weight={2.4} />
        </span>
      );
    case 'optout':
      return (
        <span className="mg-mark is-optout" aria-hidden="true">
          <Glyph name="slash" size={14} weight={2.2} />
        </span>
      );
    default:
      return <span className={`mg-mark is-${kind}`} aria-hidden="true" />;
  }
}
