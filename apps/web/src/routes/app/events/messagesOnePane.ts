import { ONE_PANE, useMatches } from '../../../phoneWidth.ts';
import { useAssistantOpen } from './AssistantPanel.tsx';

/** Messages shows one pane from 641 to 1023 px, and at any width while the assistant's panel is open beside it (sc-3994). */
export function useOnePane(): boolean {
  const beside = useAssistantOpen();

  return useMatches(ONE_PANE) || beside;
}
