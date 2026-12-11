import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { GOOGLE_MAPS_LOGO_HEIGHT, GOOGLE_MAPS_NAME, logoWidth } from './googleMapsCredit.ts';
import logoUrl from './googleMapsLogo.svg';

/** sc-141232: Google's logo at the foot of the suggestions, neither a link nor an option; a press keeps Address focused, so it opens nothing and picks nothing. */
export function GoogleMapsCredit() {
  return (
    <div className="demo-gm-credit" onPointerDown={(pointer) => pointer.preventDefault()}>
      <img
        className="demo-gm-logo"
        src={logoUrl}
        alt={GOOGLE_MAPS_NAME}
        translate="no"
        width={logoWidth(GOOGLE_MAPS_LOGO_HEIGHT)}
        height={GOOGLE_MAPS_LOGO_HEIGHT}
      />
    </div>
  );
}

/** The product's list still draws sc-80918's two links; the demo hides them and puts Google's logo in their place. */
export function WithGoogleCredit({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [foot, setFoot] = useState<HTMLElement | null>(null);

  useLayoutEffect(() => {
    setFoot(box.current?.querySelector<HTMLElement>('.ev-suggest') ?? null);
  }, [children]);

  return (
    <div ref={box} className="demo-gm">
      {children}
      {foot != null && createPortal(<GoogleMapsCredit />, foot)}
    </div>
  );
}
