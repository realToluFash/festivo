import { useLocalSearchParams } from 'expo-router';

import { DeleteEnd } from '../../components/DeleteEnd.tsx';
import { drawnOf } from './DeleteFlow.tsx';
import { deleteStateOf, flowOf, viewOf } from './deleteAccountModel.ts';

/** Signed out by now, so no app around it: the receipt, or what signing in again says until the account is gone (sc-206806). */
export function DeleteDoneRoute() {
  const { state } = useLocalSearchParams<{ state?: string }>();
  const flow = flowOf(deleteStateOf(state) ?? 'receipt');

  return <DeleteEnd step={drawnOf(flow, viewOf(flow), () => undefined)} to="/demo/welcome" />;
}
