import { useState } from 'react';

import { CoverArt } from './CoverArt.tsx';
import type { CoverPhoto } from './guestCover.ts';

/** An address that is no picture, so the browser reports the failure a blocked request does. */
const BROKEN = 'data:image/jpeg,';

export function useCoverPhoto(photo: CoverPhoto | null) {
  const [failed, setFailed] = useState(false);

  if (photo == null) return { shown: false, art: null };
  if (photo !== 'failed') return { shown: true, art: <CoverArt photo={photo} /> };
  if (failed) return { shown: false, art: null };

  return {
    shown: true,
    art: <img className="ev-photo" src={BROKEN} alt="" onError={() => setFailed(true)} />,
  };
}
