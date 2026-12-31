import type { RefObject } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { useShellLayout } from '../../components/settingsShell.ts';
import { FOOT_FADE } from '../guestList/footFade.ts';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { useFoot, useGutter } from '../writeToGuests/WriteFrame.tsx';
import { ChannelsSheet } from './AutomaticChannels.tsx';
import { AutomaticNotice } from './AutomaticNotice.tsx';
import { OffDialog } from './AutomaticOff.tsx';
import { PreviewSheet } from './AutomaticPreview.tsx';
import { SetReplyBy } from './AutomaticReplyBy.tsx';
import { DeliveryRules } from './AutomaticRules.tsx';
import { Timeline } from './AutomaticTimeline.tsx';
import { WhoFilter } from './AutomaticWhoFilter.tsx';
import { GuestLists } from './AutomaticWhoLists.tsx';
import type { AutomaticPage } from './useAutomaticPage.ts';

const TITLE = { phone: 28, beside: 26 };
/** Where the timeline stands beside the list, each way up. */
const PANE = {
  landscape: { top: 10, side: 38, clear: 28 },
  portrait: { top: 20, side: 24, clear: 28 },
};

/** The timeline where it stands: over the list on a phone, beside it on an iPad. */
export function AutomaticPane({
  automatic,
  onElse,
}: {
  automatic: AutomaticPage;
  onElse: (what: string) => void;
}) {
  const { flow, act, hold, title, scroller, covered, onLaidOut } = automatic;
  const layout = useShellLayout();
  const phone = layout === 'phone';
  const foot = useFoot();
  const gutter = useGutter();

  return (
    <>
      <Timeline
        flow={flow}
        act={act}
        hold={hold}
        onElse={onElse}
        titleRef={title}
        scroller={scroller}
        covered={covered}
        onLaidOut={onLaidOut}
        size={phone ? TITLE.phone : TITLE.beside}
        inset={{
          foot,
          fade: phone ? FOOT_FADE : foot,
          ...(layout === 'phone' ? { top: 4, side: gutter, clear: 8 } : PANE[layout]),
        }}
      />
      {!phone && <FootFade height={foot} />}
    </>
  );
}

/** What opens over the whole page from the timeline. */
export function AutomaticLayers({
  automatic,
  root,
}: {
  automatic: AutomaticPage;
  root: RefObject<ViewInstance | null>;
}) {
  const { flow, act, question, rulesLink, notice } = automatic;
  const { layer } = flow;

  return (
    <>
      {layer?.kind === 'replyBy' && <SetReplyBy layer={layer} setup={flow.live.setup} act={act} />}
      {layer?.kind === 'rules' && <DeliveryRules root={root} by={rulesLink} act={act} />}
      {layer?.kind === 'preview' && <PreviewSheet layer={layer} flow={flow} act={act} />}
      {layer?.kind === 'filter' && <WhoFilter flow={flow} act={act} />}
      {layer?.kind === 'lists' && <GuestLists flow={flow} act={act} />}
      {layer?.kind === 'channels' && <ChannelsSheet layer={layer} flow={flow} act={act} />}
      {question != null && <OffDialog question={question} act={act} />}
      {notice != null && (
        <AutomaticNotice
          key={notice.paid}
          words={notice.words}
          onClose={() => act({ do: 'told' })}
        />
      )}
    </>
  );
}

/** Over the room a column keeps under its last row, so it covers nothing once that row is in sight. */
export function FootFade({ height, image = BOARD.footFade }: { height: number; image?: string }) {
  return <View style={[styles.fade, { height, backgroundImage: image }]} pointerEvents="none" />;
}

const styles = StyleSheet.create({
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0 },
});
