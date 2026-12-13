import type { ChairState } from '@soirely/domain';
import { createContext, useContext } from 'react';
import { useTranslation } from 'react-i18next';

import { NO_PROPOSED, type ProposedSeats, proposedAt } from '../../kit/seatingProposed.ts';
import type { ChairLook } from './SeatingMarks.tsx';

/** Seating's views read the assistant's proposed chairs from here, set once by EventSeating (sc-147449). */
export const ProposedSeatsContext = createContext<ProposedSeats>(NO_PROPOSED);

export function useProposedSeats(): ProposedSeats {
  return useContext(ProposedSeatsContext);
}

/** A chair's mark and word in a list of chairs: a proposed one is free, drawn dashed, and reads "Proposed: {first name}". */
export function useChairWord() {
  const { t } = useTranslation();
  const seats = useProposedSeats();

  return (
    placeId: string,
    chair: { seat: number; state: ChairState; guest?: { fullName: string | null } | null },
  ): { look: ChairLook; word: string } => {
    const proposal = chair.state === 'empty' ? proposedAt(seats, placeId, chair.seat) : null;
    if (proposal != null)
      return { look: 'proposed', word: t('seatAssist.proposedChair', { name: proposal }) };

    return {
      look: chair.state,
      word:
        chair.state === 'taken'
          ? (chair.guest?.fullName ?? t('seating.taken'))
          : t(`seating.${chair.state}` as const),
    };
  };
}
