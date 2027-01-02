import { createContext } from 'react';

import type { FrameIn } from '../assistant/assistantModel.ts';

/** The language of an event's frame on a page with no Assistant of its own to say it (sc-190507). */
export const FrameLanguage = createContext<FrameIn>('en');
