import { useState } from 'react';
import { Keyboard } from 'react-native';

import { undone } from '../repeatingList/repeatingListRules.ts';
import {
  type CompanionEdit,
  type GuestDraft,
  NEW_COMPANION,
  companionKept,
  companionRemoved,
} from './guestFormRules.ts';

interface CompanionOpen {
  first: CompanionEdit;
  edit: CompanionEdit;
}

const same = (one: CompanionEdit, other: CompanionEdit) =>
  JSON.stringify(one) === JSON.stringify(other);

/** The companions of a form, and the sheet of the one that is open. */
export function useCompanionEdit({
  starts,
  companions,
  put,
  onAsk,
}: {
  starts: CompanionEdit | null;
  companions: GuestDraft['companions'];
  put: (next: Pick<GuestDraft, 'companions'>) => void;
  /** Cancel would lose what the sheet holds. */
  onAsk: () => void;
}) {
  const [companion, setCompanion] = useState<CompanionOpen | null>(() =>
    starts == null ? null : { first: starts, edit: starts },
  );

  return {
    companion,
    openCompanion: (at: number | null) => {
      Keyboard.dismiss();
      const edit = at == null ? NEW_COMPANION : (companions.items[at] ?? NEW_COMPANION);
      setCompanion({ first: edit, edit });
    },
    onCompanion: (next: Partial<CompanionEdit>) =>
      setCompanion((was) => (was == null ? was : { ...was, edit: { ...was.edit, ...next } })),
    keepCompanion: () => {
      if (companion != null) put({ companions: companionKept(companions, companion.edit) });
      setCompanion(null);
    },
    cancelCompanion: () => {
      if (companion == null || same(companion.first, companion.edit)) setCompanion(null);
      else onAsk();
    },
    closeCompanion: () => setCompanion(null),
    removeCompanion: (at: number) => put({ companions: companionRemoved(companions, at) }),
    undo: () => put({ companions: undone(companions) }),
  };
}
