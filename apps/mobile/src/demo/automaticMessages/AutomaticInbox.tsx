import type { RefCallback } from 'react';
import type { ViewInstance } from 'react-native';

import { invitationReach } from '../writeToGuests/writeRules.ts';
import { MISSED_INVITATION, TITLE } from '../writeToGuests/writeSample.ts';
import { COMING, GOES_AT } from '../writeToGuests/writeStates.ts';
import { rowTo } from '../writeToGuests/writeLines.ts';
import { Listed, Row, Section, useUnbroken } from '../writeToGuests/WriteList.tsx';
import { type Gone, type Inbox, peopleOf } from './automaticInbox.ts';
import { channelsWords, nameOf, reachWords } from './automaticLines.ts';
import type { Receipt } from './automaticReceipt.ts';
import type { Setup } from './automaticRules.ts';
import { useWords } from './AutomaticSpeech.tsx';
import type { Speech } from './automaticWords.ts';

const GUEST_TALK = 'A guest’s conversation';
const ASKED = '2026-10-21';
const INVITED = '2026-10-01';

const short = ({ locale }: Speech, at: string, part: 'day' | 'weekday') =>
  new Intl.DateTimeFormat(locale, {
    ...(part === 'day' ? { day: 'numeric', month: 'short' } : { weekday: 'short' }),
    timeZone: 'UTC',
  }).format(new Date(at));

/** The Messages tab on a later day: what has gone by itself is in Done, a row for each day it went. */
export function LaterInbox({
  setup,
  inbox,
  receipt,
  onReceipt,
  rowRef,
  onElse,
}: {
  setup: Setup;
  inbox: Inbox;
  /** Who it reached is open beside the list for this message. */
  receipt: Receipt | null;
  onReceipt: (receipt: Receipt) => void;
  /** The row a report opens from, for the way back to it. */
  rowRef: (receipt: Receipt) => RefCallback<ViewInstance>;
  onElse: (what: string) => void;
}) {
  const speech = useWords();
  const { t } = speech;
  const unbroken = useUnbroken();
  const { morning, scheduled, done } = inbox;
  const shuttle = {
    disc: 'group' as const,
    title: TITLE,
    when: short(speech, GOES_AT, 'day'),
    testID: 'demo.automatic.inbox.shuttle',
  };
  const coming = rowTo(t, COMING, []).shown;
  const rowOf = (gone: Gone) => {
    if (gone.kind === 'shuttle')
      return (
        <Row
          {...shuttle}
          ref={rowRef('written')}
          chosen={receipt === 'written'}
          onPress={() => onReceipt('written')}
          titleLines={0}
          line={`${coming} · ${unbroken(reachWords(t, gone.reach))}`}
        />
      );
    const { message, reach, by } = gone;
    const title = t('eventMessages.automatic.sentTitle', { name: nameOf(t, message) });
    const opens = message === 'before';

    return (
      <Row
        disc="clock"
        title={title}
        titleLines={0}
        when={short(speech, reach.day, 'weekday')}
        line={`${channelsWords(speech, by)} · ${unbroken(reachWords(t, reach))}`}
        chosen={opens && receipt === 'before'}
        onPress={() => (opens ? onReceipt('before') : onElse(title))}
        {...(opens && { ref: rowRef('before') })}
        testID={`demo.automatic.inbox.${message}.${reach.day}`}
      />
    );
  };
  const invitation = t('eventMessages.invite.title');
  const rows = [
    ...done.map((gone) => ({
      key: gone.kind === 'shuttle' ? 'shuttle' : `${gone.message}.${gone.reach.day}`,
      row: rowOf(gone),
    })),
    {
      key: 'invitation',
      row: (
        <Row
          disc="group"
          title={invitation}
          when={short(speech, INVITED, 'day')}
          line={`${t('eventMessages.toAll')} · ${unbroken(t('eventMessages.reached', invitationReach(peopleOf(setup), MISSED_INVITATION)))}`}
          onPress={() => onElse(invitation)}
          testID="demo.automatic.inbox.invitation"
        />
      ),
    },
  ];

  return (
    <>
      <Section word={t('eventMessages.needsYou')} count={morning ? '1' : '2'}>
        {!morning && (
          <Row
            title="Amara Okafor"
            bold
            when="09:12"
            line={`${t('eventMessages.email')} · Can we bring our daughter? She is four.`}
            onPress={() => onElse(GUEST_TALK)}
            testID="demo.automatic.inbox.amara"
          />
        )}
        <Listed at={morning ? 0 : 1}>
          <Row
            unknown
            title={t('eventMessages.unknownSender')}
            bold
            when={short(speech, ASKED, morning ? 'day' : 'weekday')}
            line={`${t('eventMessages.sms')} · Is there parking at the venue?`}
            pill={t('eventMessages.notMatched')}
            onPress={() => onElse(GUEST_TALK)}
            testID="demo.automatic.inbox.unknown"
          />
        </Listed>
      </Section>
      {scheduled && (
        <Section word={t('eventMessages.scheduled')} count="1">
          <Row
            {...shuttle}
            line={coming}
            pill={t('eventMessages.scheduled')}
            onPress={() => onElse(TITLE)}
          />
        </Section>
      )}
      <Section word={t('eventMessages.doneHeading')}>
        {rows.map(({ key, row }, at) => (
          <Listed key={key} at={at}>
            {row}
          </Listed>
        ))}
      </Section>
    </>
  );
}
