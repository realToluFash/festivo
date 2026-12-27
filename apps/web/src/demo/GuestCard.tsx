import {
  CardViewer as Viewer,
  type CardViewerWords,
  SeeCardButton,
} from '../components/CardViewer.tsx';
import { CardArt } from './CardArt.tsx';
import { Notice } from './GuestParts.tsx';
import type { Visit } from './guest.ts';
import { cardWords } from './guestCard.ts';
import './invitationCard.css';

/** The sample card is 5 × 7. */
const RATIO = 5 / 7;

export function SeeCard({ visit, onOpen }: { visit: Visit; onOpen: () => void }) {
  return <SeeCardButton label={cardWords(visit.lang).see} onOpen={onOpen} />;
}

/** The product's viewer on the sample card, with a load that never leaves the page. */
export function CardViewer({
  visit,
  zoomAt,
  onClose,
  onRetry,
}: {
  visit: Visit;
  zoomAt: number;
  onClose: () => void;
  onRetry: () => void;
}) {
  const words = cardWords(visit.lang);
  const shown: CardViewerWords = {
    ...words,
    zoomed: (zoom) => words.zoomed(`${Math.round(zoom * 100)}%`),
  };
  const { card, viewer } = visit;

  return (
    <Viewer
      page="gp"
      lang={visit.lang}
      words={shown}
      status={viewer === 'closed' ? 'ready' : viewer}
      ratio={RATIO}
      zoomAt={zoomAt}
      stale={
        card?.stale === true && (
          <Notice kind="attention" className="ic-stale">
            {words.stale}
          </Notice>
        )
      }
      failed={<Notice kind="broken">{words.failed}</Notice>}
      onRetry={onRetry}
      onClose={onClose}
    >
      {viewer === 'ready' && (
        <div className="ic-card" role="img" aria-label={card?.described ?? words.blank}>
          <CardArt earlier={card?.stale === true} />
        </div>
      )}
    </Viewer>
  );
}
