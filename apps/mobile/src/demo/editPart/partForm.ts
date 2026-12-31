import type { ViewInstance } from 'react-native';

import type { SampleEvent } from '../events/EventsSample.ts';
import type { Speech } from '../replyBy/replyByWords.ts';
import type { Draft, Field } from './partRules.ts';

/** `held` while something is on its way: what has the cursor keeps it and takes nothing. `locked` reads and opens nothing. */
export type Hold = 'none' | 'held' | 'locked';

/** Where the reader is taken: to the first field a save was refused for, with what is wrong with it, or to the top of a version just loaded. A new one each time. */
export type Sent = { field: Field; words: string } | { field: 'first'; words: null };

export interface FormProps {
  /** As it is saved. */
  event: SampleEvent;
  draft: Draft;
  onDraft: (change: Partial<Draft>) => void;
  /** What is wrong with a field, once it is to be said. */
  errorAt: (field: Field) => string | null;
  hold: Hold;
  sent: Sent | null;
  show: (view: ViewInstance | null) => void;
  speech: Speech;
}
