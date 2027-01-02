import { type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

import { ZOOM_MOST, pinched, zoomedIn, zoomedOut } from '../cardZoom.ts';
import { useDeskDialog } from '../layers.ts';
import { offButton } from '../offButton.ts';
import { Glyph } from './Glyph.tsx';
import './invitationCard.css';

export interface CardViewerWords {
  title: string;
  close: string;
  loading: string;
  zoomIn: string;
  zoomOut: string;
  zoomed: (zoom: number) => string;
  retry: string;
}

export function SeeCardButton({ label, onOpen }: { label: string; onOpen: () => void }) {
  return (
    <button className="gp-outlined ic-see" type="button" data-focus="card" onClick={onOpen}>
      <Glyph name="photo" size={20} weight={2} />
      {label}
    </button>
  );
}

function spread(touches: TouchList): number {
  const [one, two] = [touches[0], touches[1]];

  return one == null || two == null
    ? 0
    : Math.hypot(one.clientX - two.clientX, one.clientY - two.clientY);
}

/** The point of the card under the middle of the stage, as shares of the card's own width and height. */
function middleOf(stage: Element, card: Element): { x: number; y: number } {
  const around = stage.getBoundingClientRect();
  const { left, top, width, height } = card.getBoundingClientRect();

  return {
    x: width === 0 ? 0.5 : (around.left + stage.clientWidth / 2 - left) / width,
    y: height === 0 ? 0.5 : (around.top + stage.clientHeight / 2 - top) / height,
  };
}

/** The whole card at the size that fits, on its own ground; zoomed, it scrolls by touch, wheel and arrow keys. */
function Stage({
  zoom,
  ratio,
  hidden,
  label,
  onZoom,
  children,
}: {
  zoom: number;
  ratio: number;
  hidden: boolean;
  label: string;
  onZoom: (next: (was: number) => number) => void;
  children: ReactNode;
}) {
  const stage = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const box = stage.current;
    const card = box?.firstElementChild;
    if (box == null || card == null) return;
    const before = middleOf(box, card);

    box.style.setProperty('--icZoom', String(zoom));
    const now = card.getBoundingClientRect();
    const after = middleOf(box, card);
    box.scrollLeft += (before.x - after.x) * now.width;
    box.scrollTop += (before.y - after.y) * now.height;
  }, [zoom]);

  useLayoutEffect(() => {
    stage.current?.style.setProperty('--icRatio', String(ratio));
  }, [ratio]);

  // Listened to directly: React's own touch and wheel listeners are passive, so they cannot keep the browser from zooming the page.
  useEffect(() => {
    const box = stage.current;
    if (box == null) return;
    let apart = 0;
    const start = (event: TouchEvent) => {
      apart = spread(event.touches);
    };
    const move = (event: TouchEvent) => {
      const now = spread(event.touches);
      if (now === 0 || apart === 0) return;
      event.preventDefault();
      const by = now / apart;
      apart = now;
      onZoom((from) => pinched(from, by));
    };
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      onZoom((from) => pinched(from, Math.exp(-event.deltaY / 100)));
    };

    box.addEventListener('touchstart', start, { passive: true });
    box.addEventListener('touchmove', move, { passive: false });
    box.addEventListener('wheel', wheel, { passive: false });

    return () => {
      box.removeEventListener('touchstart', start);
      box.removeEventListener('touchmove', move);
      box.removeEventListener('wheel', wheel);
    };
  }, [onZoom]);

  return (
    <div
      ref={stage}
      className="ic-stage"
      hidden={hidden}
      role="region"
      aria-label={label}
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a zoomed card scrolls, and the keyboard must reach it.
      tabIndex={0}
    >
      {children}
    </div>
  );
}

/** sc-203585: the card opened whole over the guest's page, which its caller makes inert. `children` is the picture, held in the page while it loads. */
export function CardViewer({
  page,
  lang,
  words,
  status,
  ratio,
  zoomAt = 1,
  stale,
  failed,
  onRetry,
  onClose,
  children,
}: {
  /** The class of the page it covers, whose tokens and parts it draws with. */
  page: 'gp' | 'guest-page';
  lang?: string;
  words: CardViewerWords;
  status: 'loading' | 'ready' | 'failed';
  /** Its width over its height. */
  ratio: number;
  zoomAt?: number;
  stale: ReactNode;
  failed: ReactNode;
  onRetry: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const id = useId();
  const [zoom, setZoom] = useState(zoomAt);
  const dialog = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);

  useDeskDialog(dialog, close, onClose);

  return (
    <div
      ref={dialog}
      className={`${page} desk ic-viewer`}
      lang={lang}
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${id}-title`}
    >
      <div className="ic-bar">
        <h2 id={`${id}-title`} className="gp-h2 is-19">
          {words.title}
        </h2>
        <button ref={close} type="button" className="ic-close" onClick={onClose}>
          <Glyph name="clear" size={18} weight={2.4} />
          {words.close}
        </button>
      </div>
      {status !== 'failed' && stale}
      {status === 'loading' && (
        <div className="ic-wait" role="status">
          <span className="ic-wait-card" aria-hidden="true" />
          <p>{words.loading}</p>
        </div>
      )}
      {status === 'failed' && (
        <div className="ic-wait">
          {failed}
          <button
            type="button"
            className="gp-filled is-narrow"
            onClick={() => {
              close.current?.focus();
              onRetry();
            }}
          >
            {words.retry}
          </button>
        </div>
      )}
      <Stage
        zoom={zoom}
        ratio={ratio}
        hidden={status !== 'ready'}
        label={words.title}
        onZoom={setZoom}
      >
        {children}
      </Stage>
      {status === 'ready' && (
        <div className="ic-zoom">
          <button
            type="button"
            className="ic-round"
            aria-label={words.zoomOut}
            {...offButton(zoom <= 1)}
            onClick={() => setZoom(zoomedOut)}
          >
            <Glyph name="minus" size={20} weight={2.4} />
          </button>
          <p className="ic-zoomed" role="status">
            {words.zoomed(zoom)}
          </p>
          <button
            type="button"
            className="ic-round"
            aria-label={words.zoomIn}
            {...offButton(zoom >= ZOOM_MOST)}
            onClick={() => setZoom(zoomedIn)}
          >
            <Glyph name="plus" size={20} weight={2.4} />
          </button>
        </div>
      )}
    </div>
  );
}
