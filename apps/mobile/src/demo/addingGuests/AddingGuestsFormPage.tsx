import { type ReactNode, type RefObject, useEffect, useRef } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { useSendingWords } from '../../components/ReadOut.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { cardOf } from '../addGuest/guestFormRules.ts';
import type { Marked } from '../addGuest/useShownErrors.ts';
import type { SampleEvent } from '../events/EventsSample.ts';
import { useStacked } from '../overviewStages/StageMarks.tsx';
import { Wording } from '../WholeLine.tsx';
import { useFormColumn } from './AddingGuestsColumn.tsx';
import { BarVerb } from './AddingGuestsFormParts.tsx';
import { Bar, type BodyHandle, LayerBody, PageTitle } from './AddingGuestsLayer.tsx';
import { RefusedNotice } from './AddingGuestsNotices.tsx';
import { WideButton } from './AddingGuestsParts.tsx';

interface Verb {
  label: string;
  /** While its save is on its way. */
  busyLabel?: string | undefined;
  /** Nothing to press until the save that is out has its answer. */
  off?: boolean;
  /** Where the form is still up to be finished, its end keeps the verb in sight while it is off. */
  staysWhenOff?: boolean;
  onPress: () => void;
  testID: string;
}

const UNSEEN = 'demo.addingGuests.measured';

/** A form under its bar. Where the bar would leave it too little room over the keys it is one column, as the review is: only Cancel stays in place, the title leads the page and the verb ends it. */
export function FormPage({
  title,
  titleRef,
  headRef,
  event,
  onCancel,
  waits = false,
  verb,
  marked,
  handle,
  foot,
  docked = false,
  band,
  children,
  testID,
}: {
  title: string;
  titleRef: RefObject<TextHandle | null>;
  /** Where the title is in the page, once it goes with it. */
  headRef?: RefObject<ViewInstance | null>;
  event?: SampleEvent;
  onCancel: () => void;
  waits?: boolean;
  /** None where a press in the page is what closes it. */
  verb?: Verb;
  marked?: Marked;
  handle?: RefObject<BodyHandle | null>;
  foot: number;
  /** In a sheet that stands lower than the form it covers. */
  docked?: boolean;
  /** Under the bar, over all that scrolls. */
  band?: ReactNode;
  children: ReactNode;
  testID: string;
}) {
  const own = useRef<BodyHandle>(null);
  const body = handle ?? own;
  const unseen = useRef<TextHandle>(null);
  const tablet = useShellLayout() !== 'phone';
  const { column, measure } = useFormColumn(
    <Bar
      title={title}
      titleRef={unseen}
      event={event}
      onCancel={() => {}}
      end={verb && <BarVerb label={verb.label} onPress={() => {}} testID={UNSEEN} />}
      testID={UNSEEN}
    />,
    docked,
  );
  useLanding(marked, body);
  const saving = column && verb?.busyLabel != null;
  useEffect(() => {
    // The busy words can take a line more than the label they stand for, at the page's very end.
    if (saving) body.current?.toEnd();
  }, [saving, body]);

  return (
    <>
      {measure}
      <Bar
        title={column ? null : title}
        titleRef={titleRef}
        event={event}
        onCancel={onCancel}
        ruled={tablet || column}
        waits={waits}
        end={!column && verb && <BarVerb {...verb} />}
        testID={testID}
      />
      {band}
      {marked && <RefusedNotice marked={marked} pinned testID={testID} />}
      <LayerBody handle={body} foot={foot} fades={column && !docked} testID={`${testID}.body`}>
        <View style={styles.cards}>
          {column && (
            <PageTitle event={event} ref={headRef ?? null} testID={testID}>
              <Wording ref={titleRef} size={17} line={1.35} weight="bold" accessible heading>
                {title}
              </Wording>
            </PageTitle>
          )}
          {marked && <RefusedNotice marked={marked} testID={testID} />}
          {children}
          {column && verb && (!verb.off || verb.staysWhenOff) && <EndVerb {...verb} />}
        </View>
      </LayerBody>
    </>
  );
}

function EndVerb({ label, busyLabel, off = false, onPress, testID }: Verb) {
  useSendingWords(busyLabel);

  return (
    <WideButton
      label={busyLabel ?? label}
      kind={off ? 'off' : 'main'}
      sending={busyLabel != null}
      onPress={onPress}
      testID={testID}
    />
  );
}

/** A refused press shows the card of the first field it marks from its top, where the field and its reason still fit over the keys. An iPad on its side has two columns to move, so the field alone comes into view there. */
function useLanding(marked: Marked | undefined, body: RefObject<BodyHandle | null>) {
  const stacked = useStacked();
  const oneColumn = useShellLayout() !== 'landscape';
  const { refusedAt, refs, blocks, cards } = marked ?? {};

  useEffect(() => {
    if (refusedAt == null || (!oneColumn && !stacked)) return;
    const { first } = refusedAt;
    const block = blocks?.[first].current ?? null;
    const card = cards?.[cardOf(first)].current ?? null;
    if (stacked) body.current?.land([card, block, refs?.[first].current ?? null], block);
    else body.current?.land([card], block, true);
  }, [stacked, oneColumn, refusedAt, refs, blocks, cards, body]);
}

const styles = StyleSheet.create({
  cards: { gap: 16 },
});
