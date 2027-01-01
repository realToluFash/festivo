import { useState } from 'react';

import type { CodeSource } from '../codeCheck.ts';

export type Loaded = 'pending' | 'ready' | 'failed';

/** The source, and where its first answer stands; a later check of the channel changes neither. */
export function useOpeningStatus(given: CodeSource): { source: CodeSource; loaded: Loaded } {
  const [loaded, setLoaded] = useState<Loaded>('pending');
  const [source] = useState<CodeSource>(() => {
    const settle = (next: Loaded) => setLoaded((now) => (now === 'pending' ? next : now));

    return {
      ...given,
      opening: async () => {
        try {
          const answer = await given.opening();
          settle('ready');

          return answer;
        } catch (error) {
          settle('failed');
          throw error;
        }
      },
    };
  });

  return { source, loaded };
}
