import { type StaffEntry, type StaffReminder, realtimeTopic } from '@soirely/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { type NoticeMark, reminderLines } from '@soirely/domain';

import { api } from '../../api.ts';
import { followReadingAgain } from '../../followTopic.ts';
import { dateLocale } from '../../i18n/index.ts';
import { flipReminder, shortfallWay } from '../../kit/staffNotices.ts';
import { tokens } from '../../theme/tokens.ts';
import { useLayout } from '../../layout/useLayout.ts';
import { Glyph } from '../Glyph.tsx';
import { MessageGlyph } from '../MessageMarks.tsx';
import { AskOwner } from '../messages/WaysPast.tsx';
import { Notice } from '../Notice.tsx';
import { OnOffSwitch } from '../OnOffSwitch.tsx';
import { ReadOut, readOut } from '../ReadOut.tsx';
import { ShapeMark } from '../StatusMark.tsx';
import { Text } from '../Text.tsx';

const READ_AGAIN_MS = 5_000;

const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

export function useStaffReminder(eventId: string, roster: StaffEntry[] | null) {
  const [card, setCard] = useState<StaffReminder | null>(null);
  const ticket = useRef(0);
  const shown = roster != null;

  const read = useCallback(() => {
    const mine = ++ticket.current;
    api
      .staffReminder(eventId)
      .then((answer) => {
        if (mine === ticket.current) setCard(answer);
      })
      .catch(() => undefined);
  }, [eventId]);

  useEffect(() => {
    if (roster != null) read();
  }, [read, roster]);

  useEffect(() => {
    if (!shown) return;
    const stop = followReadingAgain(
      realtimeTopic('EventStaff', eventId),
      () => api.staffSubscription(eventId),
      read,
      READ_AGAIN_MS,
    );
    return () => {
      stop();
      ticket.current += 1;
    };
  }, [eventId, read, shown]);

  async function save(before: StaffReminder, on: boolean) {
    const result = await flipReminder(before, on, (next) => api.setStaffReminder(eventId, next));
    if (result.kind === 'saved') {
      ticket.current += 1;
      setCard((latest) => (latest?.concluded != null ? latest : result.card));
      read();
    }
    return result;
  }

  return { card, read, save };
}

export function ReminderCard({
  eventId,
  reminder,
  finished,
  manages,
  billing,
  organisationId,
  over,
  onRefused,
}: {
  eventId: string;
  reminder: ReturnType<typeof useStaffReminder>;
  finished: boolean;
  manages: boolean;
  billing: boolean;
  organisationId: string | null;
  over: boolean;
  onRefused: () => void;
}) {
  const { t } = useTranslation();
  const phone = useLayout().kind === 'phone';
  const [busy, setBusy] = useState(false);
  const [notSaved, setNotSaved] = useState(false);
  const { card, save } = reminder;
  const way = shortfallWay(billing, organisationId);

  async function flip(next: boolean) {
    if (card == null || finished || busy) return;
    setBusy(true);
    setNotSaved(false);
    const result = await save(card, next);
    if (result.kind === 'over') onRefused();
    else if (result.kind === 'failed') {
      setNotSaved(true);
      readOut(card.on ? t('notices.notSavedOn') : t('notices.notSavedOff'));
    }
    setBusy(false);
  }

  const overNotice = over && (
    <View testID="reminder.over">
      <Notice
        tone="quiet"
        mark={tokens.marks.info.glyph}
        body={t('notices.alreadyOver')}
        announce
      />
    </View>
  );
  if (card == null) return overNotice ? <View style={styles.stack}>{overNotice}</View> : null;
  const lines = reminderLines(card, dateLocale(), t);

  return (
    <View style={styles.stack}>
      {overNotice}
      <View style={styles.card} testID="reminder.card">
        <View style={styles.head}>
          <Text
            size={tokens.typeTitleSection.size}
            weight="bold"
            accessibilityRole="header"
            style={styles.grow}
          >
            {t('notices.card')}
          </Text>
          {!finished &&
            lines.kind === 'open' &&
            (manages ? (
              <OnOffSwitch
                on={card.on}
                words={{ on: t('notices.on'), off: t('notices.off') }}
                label={t('notices.switchLabel')}
                busy={busy}
                onChange={(next) => void flip(next)}
                testID="reminder.switch"
              />
            ) : (
              <Text
                size={15}
                weight="semibold"
                style={card.on ? styles.accent : styles.secondary}
                testID="reminder.word"
              >
                {card.on ? t('notices.on') : t('notices.off')}
              </Text>
            ))}
        </View>
        {lines.kind === 'finished' ? (
          <View style={styles.box}>
            <Text size={15} weight="semibold" testID="reminder.finished">
              {lines.line}
            </Text>
          </View>
        ) : (
          <>
            {notSaved && (
              <ReadOut
                words={card.on ? t('notices.notSavedOn') : t('notices.notSavedOff')}
                interrupts
                accessibilityRole="alert"
                style={styles.inline}
                testID="reminder.failed"
              >
                <Glyph name="alert" size={16} ink={tokens.colorBrokenText} />
                <Text size={14} weight="semibold" style={[styles.broken, styles.shrink]}>
                  {card.on ? t('notices.notSavedOn') : t('notices.notSavedOff')}
                </Text>
              </ReadOut>
            )}
            <Text size={15} style={styles.secondary} testID="reminder.does">
              {t('notices.does', { time: card.time })} {t('notices.doesAtEnd')}
            </Text>
            {(lines.top != null ||
              lines.short > 0 ||
              lines.ceiling != null ||
              lines.left.length > 0) && (
              <View style={styles.box} testID="reminder.lines">
                {lines.top != null && (
                  <Text size={15} weight="semibold" testID="reminder.next">
                    {lines.top}
                  </Text>
                )}
                {lines.cost != null && (
                  <Text size={13} style={styles.secondary} testID="reminder.cost">
                    {lines.cost}
                  </Text>
                )}
                {lines.short > 0 && (
                  <View
                    style={phone ? styles.warnStacked : styles.warnBeside}
                    testID="reminder.shortfall"
                  >
                    <View style={[styles.inline, styles.warnWords]}>
                      <Glyph name="warn" size={18} ink={tokens.colorAttention} />
                      <Text size={14} weight="semibold" style={[styles.attention, styles.shrink]}>
                        {t('notices.short', { count: lines.short })}
                      </Text>
                    </View>
                    {way === 'notInApp' && (
                      <Text
                        size={14}
                        weight="medium"
                        style={styles.secondary}
                        testID="reminder.notInApp"
                      >
                        {t('eventMessages.creditsNotInApp')}
                      </Text>
                    )}
                    {way === 'askOwner' && organisationId != null && (
                      <View style={styles.ask}>
                        <AskOwner event={{ id: eventId, organisationId }} pill testID="reminder" />
                      </View>
                    )}
                  </View>
                )}
                {lines.ceiling != null && (
                  <Text size={13} style={styles.secondary} testID="reminder.ceiling">
                    {lines.ceiling}
                  </Text>
                )}
                {lines.left.map((line) => (
                  <Text key={line} size={13} style={styles.secondary}>
                    {line}
                  </Text>
                ))}
              </View>
            )}
          </>
        )}
      </View>
    </View>
  );
}

/** The lines under a person's Briefing word, each with its own shape beside its words. */
/** A roster line's mark: a notice's, or the slash of a shift the person can't make (sc-112423). */
export type LineMark = NoticeMark | 'cant';

export function NoticeLines({
  lines,
  person,
}: {
  lines: { mark: LineMark | null; words: string }[];
  person: StaffEntry['id'];
}) {
  if (lines.length === 0) return null;

  return (
    <View style={styles.lines} testID={`staff.notice.${person}`}>
      {lines.map((line, index) => (
        <View key={`${index}:${line.words}`} style={styles.line}>
          {line.mark == null ? <View style={styles.markSpace} /> : <LineShape mark={line.mark} />}
          <Text
            size={13}
            weight={line.mark == null ? 'regular' : 'semibold'}
            accessible={false}
            style={[
              styles.shrink,
              line.mark == null && styles.secondary,
              line.mark === 'failed' && styles.broken,
              (line.mark === 'unreachable' || line.mark === 'cant') && styles.attention,
            ]}
          >
            {line.words}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Can't be reached's "!", in place of the briefing word's mark (sc-96965). */
export function UnreachableMark({ side = 16 }: { side?: number }) {
  return (
    <View {...hidden} style={[styles.bang, { width: side, height: side, borderRadius: side / 2 }]}>
      <Text size={Math.round(side * 0.7)} weight="bold" accessible={false} style={styles.onDark}>
        !
      </Text>
    </View>
  );
}

const SIDE = 14;

function LineShape({ mark }: { mark: LineMark }) {
  switch (mark) {
    case 'cant':
      return <Glyph name="slash" size={SIDE} ink={tokens.colorAttentionText} weight={2.4} />;
    case 'waiting':
      return <Glyph name="clock" size={SIDE} ink={tokens.colorInkSecondary} />;
    case 'quiet':
      return <ShapeMark kind="paused" side={SIDE} ink={tokens.colorAttention} />;
    case 'told':
      return <Glyph name="bell" size={SIDE} ink={tokens.colorAccentText} />;
    case 'toldByText':
      return <MessageGlyph name="sms" size={SIDE} ink={tokens.colorAccentText} />;
    case 'failed':
      return <MessageGlyph name="cross" size={SIDE} ink={tokens.colorBroken} weight={2.4} />;
    case 'unreachable':
      return <UnreachableMark side={SIDE} />;
    case 'called_off':
      return (
        <View {...hidden} style={styles.square}>
          <View style={styles.strike} />
        </View>
      );
    case 'ended':
      return (
        <View {...hidden} style={styles.square}>
          <View style={styles.stop} />
        </View>
      );
  }
}

const styles = StyleSheet.create({
  stack: { gap: tokens.spaceMd },
  card: {
    gap: tokens.spaceMd,
    padding: tokens.spaceXl,
    borderRadius: tokens.radiusCardLarge,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
  grow: { flex: 1, minWidth: 0 },
  box: {
    gap: tokens.spaceXs,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorInset,
  },
  inline: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  warnStacked: { gap: tokens.spaceMd, paddingVertical: tokens.spaceXs },
  warnBeside: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spaceMd,
    paddingVertical: tokens.spaceXs,
  },
  warnWords: { flexGrow: 1, flexShrink: 1, flexBasis: 320 },
  ask: { gap: tokens.spaceSm },
  bang: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorAttention,
  },
  onDark: { color: tokens.colorInkOnDark },
  lines: { gap: tokens.spaceXxs, paddingTop: tokens.spaceXs },
  line: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  markSpace: { width: SIDE },
  square: {
    width: SIDE,
    height: SIDE,
    borderRadius: 3,
    borderWidth: 1.5,
    borderColor: tokens.colorInkSecondary,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  strike: {
    width: SIDE * 1.3,
    height: 1.5,
    backgroundColor: tokens.colorInkSecondary,
    transform: [{ rotate: '-45deg' }],
  },
  stop: { width: 6, height: 6, borderRadius: 1, backgroundColor: tokens.colorInkSecondary },
  secondary: { color: tokens.colorInkSecondary },
  broken: { color: tokens.colorBrokenText },
  attention: { color: tokens.colorAttentionText },
  accent: { color: tokens.colorAccentText },
  shrink: { flexShrink: 1 },
});
