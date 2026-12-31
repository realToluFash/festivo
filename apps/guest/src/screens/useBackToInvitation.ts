import { useNavigation } from 'expo-router';

import { useLayout } from '../kit/layout.ts';
import type { InvitationId } from '../state/model.ts';
import { backToInvitation, type GuestParams, type InvitationTab } from '../state/nav.ts';

export function useBackToInvitation(of: InvitationId): (tab?: InvitationTab) => void {
  const navigation = useNavigation();
  const beside = useLayout().kind === 'tabletLandscape';

  return (tab) => {
    const open = (navigation.getState()?.routes ?? []).some(({ params }) => {
      const shown = params as (GuestParams & { screen?: string }) | undefined;

      return shown?.screen === 'invitation' && shown.of === of;
    });
    backToInvitation(of, { beside, open, tab });
  };
}
