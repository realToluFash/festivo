import { createContext, useContext } from 'react';

import { NO_PROPOSED, type ProposedSeats } from '../../kit/seatingProposed.ts';

/** Seating's views read the assistant's proposed chairs from here, set once by EventSeating (sc-147449). */
export const ProposedSeatsContext = createContext<ProposedSeats>(NO_PROPOSED);

export function useProposedSeats(): ProposedSeats {
  return useContext(ProposedSeatsContext);
}
