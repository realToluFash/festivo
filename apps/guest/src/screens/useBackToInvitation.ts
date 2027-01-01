import { useNavigation } from 'expo-router';

import { useLayout } from '../kit/layout.ts';
import type { InvitationId } from '../state/model.ts';
import {
  backToInvitation,
  openFromList,
  openSent,
  type GuestParams,
  type InvitationTab,
} from '../state/nav.ts';

function useWhere(of: InvitationId): () => { beside: boolean; open: boolean } {
  const navigation = useNavigation();
  const beside = useLayout().kind === 'tabletLandscape';

  return () => ({
    beside,
    open: (navigation.getState()?.routes ?? []).some(({ params }) => {
      const shown = params as (GuestParams & { screen?: string }) | undefined;

      return shown?.screen === 'invitation' && shown.of === of;
    }),
  });
}

export function useBackToInvitation(of: InvitationId): (tab?: InvitationTab) => void {
  const where = useWhere(of);

  return (tab) => backToInvitation(of, { ...where(), tab });
}

export function useOpenSent(of: InvitationId): () => void {
  const where = useWhere(of);

  return () => openSent(of, where());
}

export function useOpenSaved(of: InvitationId): () => void {
  const beside = useLayout().kind === 'tabletLandscape';

  return () => openFromList(of, { beside });
}
