import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { summaryOf } from '../addGuest/guestFormRules.ts';
import { formSays } from '../addGuest/guestFormWords.ts';
import type { Marked } from '../addGuest/useShownErrors.ts';
import { Helper, LOOK, Notice } from '../coverEditor/CoverEditorKit.tsx';
import { useStacked } from '../overviewStages/StageMarks.tsx';
import { useGutter } from './AddingGuestsLayer.tsx';
import { useSpeech } from './AddingGuestsSpeech.tsx';

export function Cards({ children }: { children: ReactNode }) {
  return <View style={styles.cards}>{children}</View>;
}

/** What Add or Done found wrong. Pinned, it stays over the field it names; at the largest text the fields need that room, and it scrolls with them. */
export function RefusedNotice({
  marked,
  pinned = false,
  testID,
}: {
  marked: Marked;
  pinned?: boolean;
  testID: string;
}) {
  const { t } = useSpeech();
  const stacked = useStacked();
  const gutter = useGutter();
  const summary = summaryOf(t, marked.errors);
  if (summary == null || pinned === stacked) return null;

  return (
    <View style={pinned && [styles.pinned, gutter]}>
      <Notice
        kind="fail"
        title={summary.title}
        words={summary.body}
        quiet={!marked.refused}
        testID={`${testID}.wrong`}
      />
    </View>
  );
}

/** Nothing was saved, and the form is as it was sent. */
export function NotSaved({
  trouble,
  answer,
}: {
  trouble: 'offline' | 'refused';
  /** The answer it stands for: the screen reader goes to it, except where the link opened on it. */
  answer: unknown;
}) {
  const { t } = useSpeech();
  const offline = trouble === 'offline';

  return (
    <View style={styles.notSaved}>
      <Notice
        kind="fail"
        words={t(offline ? 'guestList.offlineRefused' : 'guestList.notAdded')}
        {...(answer === undefined ? {} : { answer })}
        testID="demo.addingGuests.form.notSaved"
      />
      {offline && (
        <View style={styles.detail}>
          <Helper>{formSays(t, 'offlineDetail')}</Helper>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  cards: { gap: 16 },
  pinned: { zIndex: 1, paddingTop: 8, paddingBottom: 8, backgroundColor: LOOK.page },
  notSaved: { gap: 6 },
  detail: { paddingHorizontal: 4 },
});
