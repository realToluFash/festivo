import { type ReactNode, type Ref, createContext, useContext } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { useUnread } from '../notificationsUnread.ts';
import { AssistantButton } from './assistant/AssistantParts.tsx';
import { useEventAssistant } from './assistant/EventAssistant.tsx';
import { useBellOpens } from './BellOpens.tsx';
import { RoundButton } from './SettingsParts.tsx';
import { tokens } from '../theme/tokens.ts';
import { useWayBackToNone } from './wayBackToNone.ts';

/** The bell as the demos draw it: round and grey, a dot while anything is unread, and the exact count in its name. */
export function Bell({
  unread,
  onPress,
  testID,
  ref,
}: {
  unread: number;
  onPress: () => void;
  testID?: string | undefined;
  ref?: Ref<ViewInstance> | undefined;
}) {
  const { t } = useTranslation();

  return (
    <RoundButton
      ref={ref}
      glyph="bell"
      label={
        unread > 0 ? t('notifications.bellUnread', { count: unread }) : t('notifications.bell')
      }
      dot={unread > 0}
      onPress={onPress}
      testID={testID}
    />
  );
}

/** The bell in the frame (sc-3980), opening Notifications on a phone and its popover on a tablet (sc-83081). */
export function BellButton({ withAssistant = true }: { withAssistant?: boolean } = {}) {
  const fromNone = useWayBackToNone();

  if (fromNone != null) return null;
  if (!withAssistant) return <OpensBell />;

  return (
    <AssistantBeforeBell>
      <OpensBell />
    </AssistantBeforeBell>
  );
}

/** In an event's area, the header's Assistant comes before the bell (sc-3983). */
function AssistantBeforeBell({ children }: { children: ReactNode }) {
  const assistant = useEventAssistant();
  if (assistant == null || assistant.off) return children;

  return (
    <View style={styles.ends}>
      <AssistantButton />
      {children}
    </View>
  );
}

function OpensBell() {
  const unread = useUnread();
  const { ref, open, popover } = useBellOpens();

  return (
    <>
      <Bell ref={ref} unread={unread} onPress={open} testID="frame.bell" />
      {popover}
    </>
  );
}

/** On an iPad on its side, where the frame draws no title and so no bell, the pane's own title row ends with the bell (sc-68052). */
export const BellInPane = createContext(false);

/** On an iPad on its side with the assistant on, the pane's Assistant and its bell apart, for a title row that counts Assistant in its fit and may send it under the title (sc-3983, Decided 13 Dec); null elsewhere, where PaneBell is all the row ends with. */
export function usePaneAssistant(): { assistant: ReactNode; bell: ReactNode } | null {
  const inPane = useContext(BellInPane);
  const assistant = useEventAssistant();
  const fromNone = useWayBackToNone();
  if (!inPane || fromNone != null || assistant == null || assistant.off) return null;

  return { assistant: <AssistantButton />, bell: <OpensBell /> };
}

/** The bell that ends an area's own title row in the pane, on an iPad on its side; elsewhere the frame's top has it. */
export function PaneBell() {
  return useContext(BellInPane) ? <BellButton /> : null;
}

/** Names the bell's end of its row, which an Android keyboard's Tab reaches before the page beside it (sc-217675). */
export const BELL_ROW_END = 'pane.bellEnd';

/** What heads the pane, ended by its bell at the top right: it wraps to the bell's left at the largest sizes, in a row as tall as the bell's target. */
export function BellRow({ children = null }: { children?: ReactNode }) {
  if (!useContext(BellInPane)) return children;

  return (
    <View style={styles.row}>
      <View style={styles.beside}>{children}</View>
      <View nativeID={BELL_ROW_END}>
        <BellButton />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceLg },
  ends: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  beside: { flex: 1, minWidth: 0, minHeight: tokens.sizeHit, justifyContent: 'center' },
});
