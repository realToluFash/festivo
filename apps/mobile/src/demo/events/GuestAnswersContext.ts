import { createContext, useContext } from 'react';

import type { Answers } from './GuestAnswersModel.ts';

export interface AnswersUse {
  now: Answers;
  /** sc-224230's sample guest stands in for the conversation's own while its states are open. */
  ada: boolean;
  open: () => void;
  /** `told` says it is saved where the conversation says things. */
  showToAll: (reply: string, told: (words: string) => void) => void;
}

export const GuestAnswersContext = createContext<AnswersUse | null>(null);

export const useGuestAnswers = () => useContext(GuestAnswersContext);
