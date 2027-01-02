import { type Ref, useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance, useWindowDimensions } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import { atAccessibilitySizes } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import type { Language } from '../addingGuests/addingGuestsWords.ts';
import type { SampleEvent } from '../events/EventsSample.ts';
import { Avatar, OVER_PRESS, ReplyMark, RowPress } from '../guestList/GuestListParts.tsx';
import type { Guest, StartDates } from '../guestList/guestListRules.ts';
import { peopleOf } from '../guestList/eventGuests.ts';
import { NameWords } from '../guestList/WholeNames.tsx';
import { Chevron, Hairline, Words, useMarkSize } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { keepVisit, relisted, visitNow } from '../overviewStages/overviewStagesVisit.ts';
import { Pressable } from '../pressedRow.tsx';
import { ANSWER_ARRIVES_MS, FIRST_SHOWN, datesTally, withAnswer } from './newDatesRules.ts';
import { newDatesWords } from './newDatesWords.ts';

const SECONDARY = tokens.colorInkSecondary;
/** Long enough for the page under a guest to be back in reach of the focus. */
const BACK_MS = 120;

export interface NewDates {
  dates: StartDates;
  event: SampleEvent;
  guests: readonly Guest[];
  language: Language;
  all: boolean;
  onAll: () => void;
  onOpen: (guest: Guest) => void;
  /** The guest whose page was opened from here and has closed, new each time. */
  returned: { guest: string } | null;
  /** The guest whose page stands beside the list. */
  lit: string | null;
}

/** Whose yes reaches the open list a moment later, in the one state that shows it. */
export function useAnswerArrives(dates: StartDates | undefined, id: string, read: boolean) {
  useEffect(() => {
    if (dates !== 'answer' || !read) return undefined;
    const wait = setTimeout(() => {
      const guests = visitNow().lists[id];
      if (guests != null) keepVisit(relisted(visitNow(), id, withAnswer(guests)));
    }, ANSWER_ARRIVES_MS);

    return () => clearTimeout(wait);
  }, [dates, id, read]);
}

/** Who is coming, in people, and how many guest parties have said yes to the new dates: under the reply bar (sc-219127, D4). */
export function DatesFigures({
  dates,
  event,
  guests,
  language,
  spoken,
}: Pick<NewDates, 'dates' | 'event' | 'guests' | 'language'> & { spoken: boolean }) {
  const words = newDatesWords(language);
  const size = useShellLayout() === 'phone' ? 15 : 17;
  const { coming, invited } = peopleOf(guests);
  const asked = dates !== 'notAsked';
  const confirmed = asked ? words.confirmed(datesTally(guests).agreed, event) : null;
  useReadOut(spoken ? confirmed : null, { quietAtMount: true });

  return (
    <View style={styles.figures} testID="demo.newDates.figures">
      <Words size={size} weight="bold" figures accessible testID="demo.newDates.coming">
        {words.headcount(coming, invited, asked)}
      </Words>
      {confirmed != null && (
        <Words size={size} weight="semibold" figures accessible testID="demo.newDates.confirmed">
          {confirmed}
        </Words>
      )}
    </View>
  );
}

/** Every Coming guest whose yes is not for the event's dates as they are now (D5). Not drawn until the question has gone. */
export function YetToConfirm({
  dates,
  event,
  guests,
  language,
  all,
  onAll,
  onOpen,
  returned,
  lit,
}: NewDates) {
  const words = newDatesWords(language);
  const phone = useShellLayout() === 'phone';
  const large = atAccessibilitySizes(useWindowDimensions().fontScale);
  const mark = useMarkSize(16);
  const heading = useRef<ViewInstance>(null);
  const rows = useRef(new Map<string, ViewInstance>());
  const [goesTo, setGoesTo] = useState<string | null>(null);
  const { waiting } = datesTally(guests);
  const side = phone ? tokens.spaceXl : 20;

  useEffect(() => {
    if (goesTo != null) moveScreenReaderFocus(rows.current.get(goesTo) ?? null);
  }, [goesTo]);
  useEffect(() => {
    if (returned == null) return undefined;
    const wait = setTimeout(
      () => moveScreenReaderFocus(rows.current.get(returned.guest) ?? heading.current),
      BACK_MS,
    );

    return () => clearTimeout(wait);
  }, [returned]);

  if (dates === 'notAsked') return null;

  const title = words.title(event);
  const count = words.parties(waiting.length);
  const days = words.days(event);
  const shown = all ? waiting : waiting.slice(0, FIRST_SHOWN);
  const showAll = () => {
    onAll();
    setGoesTo(waiting[FIRST_SHOWN]?.id ?? null);
  };
  const rowRef =
    (id: string): Ref<ViewInstance> =>
    (node) => {
      if (node == null) rows.current.delete(id);
      else rows.current.set(id, node);
    };

  return (
    <View style={styles.card} testID="demo.newDates.card">
      <View
        ref={heading}
        style={[styles.head, { paddingHorizontal: side }]}
        accessible
        accessibilityRole="header"
        accessibilityLabel={`${event.name}. ${title}, ${count}. ${days}`}
        testID="demo.newDates.heading"
      >
        <Words size={13} weight="semibold" ink={SECONDARY}>
          {event.name}
        </Words>
        <Words size={18} line={1.25} weight="bold" tracking={-0.01}>
          {title}
          <Words size={16} line={1.25} ink={SECONDARY} figures>
            {large ? `\u00a0· ${count}` : ` · ${count}`.replaceAll(' ', '\u00a0')}
          </Words>
        </Words>
        <Words size={15} ink={SECONDARY} figures>
          {days}
        </Words>
      </View>
      {waiting.length === 0 && (
        <>
          <Hairline />
          <View style={[styles.nobody, { paddingHorizontal: side }]}>
            <Words size={15} weight="semibold" accessible testID="demo.newDates.nobody">
              {words.own('nobody')}
            </Words>
          </View>
        </>
      )}
      {shown.map((guest, at) => {
        const asked = guest.dates === 'asked';
        const status = words.own(asked ? 'asked' : 'notAsked');

        return (
          <View key={guest.id}>
            <Hairline inset={at === 0 ? 0 : side + 48} />
            <RowPress
              opener={rowRef(guest.id)}
              said={`${guest.name}. ${status}`}
              {...(lit != null && { selected: lit === guest.id })}
              onPress={() => onOpen(guest)}
              style={[styles.row, { paddingHorizontal: side }, lit === guest.id && styles.lit]}
              testID={`demo.newDates.guest.${guest.id}`}
            >
              <View {...OVER_PRESS}>
                <Avatar name={guest.name} />
              </View>
              <View {...OVER_PRESS} style={styles.words}>
                <NameWords size={17}>{guest.name}</NameWords>
                <View style={styles.status}>
                  {asked ? (
                    <Glyph name="clock" size={mark} ink={BOARD.colorReplyMaybeInk} weight={2.4} />
                  ) : (
                    <ReplyMark standing="notYetInvited" />
                  )}
                  <Words size={13} line={1.25} weight="semibold" style={styles.shrink}>
                    {status}
                  </Words>
                </View>
              </View>
              <View {...OVER_PRESS}>
                <Chevron />
              </View>
            </RowPress>
          </View>
        );
      })}
      {!all && waiting.length > FIRST_SHOWN && (
        <>
          <Hairline />
          <Pressable
            onPress={showAll}
            style={({ pressed }) => [
              styles.all,
              { paddingHorizontal: side },
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            testID="demo.newDates.showAll"
          >
            <Words size={15} weight="semibold" ink={tokens.colorAccent} figures>
              {words.t('guestList.showAll', { count: waiting.length })}
            </Words>
          </Pressable>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  figures: { gap: 2, marginTop: 10 },
  card: {
    marginTop: tokens.spaceXl,
    borderWidth: 1,
    borderColor: BOARD.colorHairline,
    borderRadius: BOARD.radiusCard,
    backgroundColor: tokens.colorCard,
    boxShadow: BOARD.shadowCard,
    overflow: 'hidden',
  },
  head: { gap: 2, paddingTop: 14, paddingBottom: tokens.spaceLg },
  nobody: { paddingVertical: tokens.spaceXl },
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingVertical: tokens.spaceSm,
  },
  lit: {
    backgroundColor: tokens.colorRowSelected,
    boxShadow: `inset 3px 0 0 ${tokens.colorAccent}`,
  },
  words: { flex: 1, minWidth: 0, gap: 3 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  shrink: { flexShrink: 1, minWidth: 0 },
  all: { minHeight: 48, justifyContent: 'center', paddingVertical: tokens.spaceSm },
  pressed: { opacity: tokens.opacityPressed },
});
