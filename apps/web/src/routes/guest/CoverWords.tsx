import type { ReactNode } from 'react';

import './coverWords.css';

export function CoverWords({ children }: { children: ReactNode }) {
  return <div className="gc-words">{children}</div>;
}
