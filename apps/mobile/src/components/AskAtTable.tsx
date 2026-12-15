import {
  type Freshness,
  type NextAsk,
  type ServiceAskRead,
  type ServiceCourseRead,
  type ServiceGuestRead,
  NEEDS_CONNECTION_KEYS,
  tapNow,
} from '@soirely/domain';
import { randomUUID } from 'expo-crypto';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { api } from '../api.ts';
import { blockName } from '../kit/blockName.ts';
import { answerRefusal, askOptions, askTitle } from '../kit/askWords.ts';
import { flagWords } from '../kit/flagWords.ts';
import { itemName } from '../kit/goingWords.ts';
import { tokens } from '../theme/tokens.ts';
import { Glyph } from './Glyph.tsx';
import { useAnnounce } from './ReadOut.tsx';
import { Text } from './Text.tsx';

export interface AnswerPress {
  courseId: string;
  item: string;
  itemName: string;
  guestId: string;
  who: string;
  with: string | null;
  /** "Now Beef" or "Without Chicken", read out once it is recorded. */
  said: string;
}

/** Records an answer, or a change to one, at once: it needs a connection and nothing is kept to send later (sc-4028). */
export function useAnswer(
  eventId: string,
  freshness: Freshness,
  after: () => void,
): {
  refused: string | null;
  offline: string | null;
  answer: (press: AnswerPress) => void;
  clear: () => void;
} {
  const { t } = useTranslation();
  const [refused, setRefused] = useState<string | null>(null);
  const [offline, setOffline] = useState<string | null>(null);
  const announce = useAnnounce();
  const connected = typeof tapNow('answer', freshness) !== 'object';
  if (connected && offline != null) setOffline(null);
  const answer = (press: AnswerPress) => {
    setRefused(null);
    if (!connected) {
      setOffline(t(NEEDS_CONNECTION_KEYS.answer ?? ''));
      return;
    }
    setOffline(null);
    void api
      .answerRunOut(
        eventId,
        press.courseId,
        { item: press.item, guest: press.guestId, with: press.with },
        randomUUID(),
      )
      .then(() => announce(t('service.ask.said', { name: press.who, choice: press.said })))
      .catch((error: unknown) =>
        setRefused(answerRefusal(t, error, { item: press.itemName, who: press.who })),
      )
      .finally(after);
  };

  return {
    refused,
    offline,
    answer,
    clear: () => {
      setRefused(null);
      setOffline(null);
    },
  };
}

/** An ask on Next (sc-59426): not a request, so no owner line and no age; the whole card opens it, and `children` is the ask opened in place inside it. */
export function AskCard({
  ask,
  side,
  current,
  expanded,
  onOpen,
  children,
}: {
  ask: NextAsk;
  side: number;
  current: boolean;
  expanded: boolean | null;
  onOpen: (ask: NextAsk) => void;
  children?: React.ReactNode;
}) {
  const { t } = useTranslation();
  const title = askTitle(t, ask, blockName(t, ask.table));
  const inPlace = children != null;
  const head = (
    <Pressable
      onPress={() => onOpen(ask)}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={expanded == null ? { selected: current } : { expanded }}
      style={({ pressed }) => [
        inPlace ? styles.headTap : [styles.card, current && styles.current],
        { minHeight: side },
        pressed && styles.pressed,
      ]}
      testID={`next.ask.${ask.courseId}.${ask.table.key}.${ask.item.key}`}
    >
      <View style={styles.inline}>
        <AskKicker />
        {current && !inPlace && <OpenMark />}
      </View>
      <Text size={20} weight="bold">
        {title}
      </Text>
    </Pressable>
  );
  if (!inPlace) return head;

  return (
    <View style={[styles.card, styles.current]}>
      {head}
      <View style={styles.inPlace}>{children}</View>
    </View>
  );
}

function AskKicker() {
  const { t } = useTranslation();

  return (
    <View style={styles.kicker}>
      <Glyph name="request" size={13} ink={tokens.colorAttentionText} />
      <Text size={13} weight="semibold" style={[styles.kickerWord, styles.attention]}>
        {t('service.ask.kicker')}
      </Text>
    </View>
  );
}

function OpenMark() {
  const { t } = useTranslation();

  return (
    <View style={[styles.kicker, styles.openMark]}>
      <Glyph name="arrow" size={13} ink={tokens.colorAccentText} />
      <Text size={13} weight="semibold" style={[styles.kickerWord, styles.accent]}>
        {t('service.ask.open')}
      </Text>
    </View>
  );
}

/** The open ask: the table's asked guests in seat order, each by full name and seat with their flags, and under each what they may have. */
export function AskOpen({
  ask,
  course,
  side,
  two,
  refused,
  onAnswer,
}: {
  ask: NextAsk;
  course: ServiceCourseRead;
  side: number;
  two: boolean;
  refused: string | null;
  onAnswer: (press: AnswerPress) => void;
}) {
  const { t } = useTranslation();
  const item = itemName(t, ask.item.name);

  return (
    <View style={styles.list} testID={`next.askOpen.${ask.table.key}.${ask.item.key}`}>
      <View style={styles.section}>
        <Text size={28} weight="bold" accessibilityRole="header">
          {t('service.ask.openTitle', { table: blockName(t, ask.table) })}
        </Text>
        <Text size={17} weight="semibold">
          {t('service.ask.ranOut', { item })}
        </Text>
        <Text size={15} style={styles.secondary}>
          {t('service.ask.intro')}
        </Text>
      </View>
      <Refused line={refused} />
      <View style={two ? styles.two : styles.list}>
        {ask.guests.map(({ guest, ask: one }) => (
          <View key={guest.id} style={[styles.card, two && styles.half]}>
            <Text size={17} weight="semibold" accessibilityRole="header">
              {guest.name ?? t('service.floor.seat', { seat: guest.seat })}
            </Text>
            <Text size={14} style={styles.secondary}>
              {t('service.next.requestSeat', { table: blockName(t, ask.table), seat: guest.seat })}
            </Text>
            <Flags guest={guest} />
            <AskChoices
              course={course}
              guest={guest}
              item={ask.item.key}
              ask={one}
              side={side}
              onAnswer={onAnswer}
            />
          </View>
        ))}
      </View>
    </View>
  );
}

/** A tap refused for want of a connection, drawn under the connection line as the demo's askOffline. */
export function Offline({ line, testID }: { line: string | null; testID?: string }) {
  if (line == null) return null;

  return (
    <View accessibilityRole="alert" style={styles.offline} testID={testID}>
      <Glyph name="wifiOff" size={18} ink={tokens.colorInk} />
      <Text size={15} weight="semibold" style={styles.grow}>
        {line}
      </Text>
    </View>
  );
}

export function Refused({ line }: { line: string | null }) {
  if (line == null) return null;

  return (
    <View accessibilityRole="alert" style={styles.refused}>
      <Glyph name="slash" size={18} ink={tokens.colorBrokenText} />
      <Text size={15} weight="semibold" style={[styles.grow, styles.broken]}>
        {line}
      </Text>
    </View>
  );
}

function Flags({ guest }: { guest: ServiceGuestRead }) {
  const { t } = useTranslation();

  return (
    <>
      {flagWords(t, guest.flags, 'meal').map((word) => (
        <View key={word} style={styles.inline}>
          <Glyph name="flag" size={14} ink={tokens.colorBrokenText} />
          <Text size={14} weight="semibold" style={styles.broken}>
            {word}
          </Text>
        </View>
      ))}
    </>
  );
}

/** One guest's choices, under the heading that names the guest: one tap records the answer; a conflicting item is a line, not a choice. */
export function AskChoices({
  course,
  guest,
  item,
  ask,
  side,
  onAnswer,
}: {
  course: ServiceCourseRead;
  guest: ServiceGuestRead;
  item: string;
  ask: ServiceAskRead;
  side: number;
  onAnswer: (press: AnswerPress) => void;
}) {
  const { t } = useTranslation();
  const who = guest.name ?? t('service.floor.seat', { seat: guest.seat });
  const name = itemName(t, course.items.find((one) => one.key === item)?.name ?? null);

  return (
    <View accessibilityRole="radiogroup" style={styles.choices}>
      {askOptions(t, course, guest, item, ask, who).map((option) =>
        option.refused != null ? (
          <View
            key={option.with ?? ''}
            style={styles.noLine}
            accessible
            accessibilityLabel={[option.label, option.refused.line, option.refused.note]
              .filter((one) => one !== '')
              .join('. ')}
            accessibilityState={{ disabled: true }}
            testID={`ask.no.${guest.id}.${option.with ?? 'without'}`}
          >
            <Glyph name="slash" size={18} ink={tokens.colorBrokenText} />
            <View style={styles.grow}>
              <Text size={15} weight="semibold" style={styles.secondary}>
                {option.label}
              </Text>
              <Text size={14} weight="bold" style={styles.broken}>
                {option.refused.line}
              </Text>
              {option.refused.note !== '' && (
                <Text size={14} style={styles.secondary}>
                  {option.refused.note}
                </Text>
              )}
            </View>
          </View>
        ) : (
          <Pressable
            key={option.with ?? ''}
            onPress={() =>
              onAnswer({
                courseId: course.course.id,
                item,
                itemName: name,
                guestId: guest.id,
                who,
                with: option.with,
                said:
                  option.with == null
                    ? t('service.runOut.without', { item: name })
                    : t('service.runOut.now', {
                        item: itemName(
                          t,
                          course.items.find((one) => one.key === option.with)?.name ?? null,
                        ),
                      }),
              })
            }
            accessibilityRole="radio"
            accessibilityState={{ checked: option.now }}
            accessibilityLabel={option.said}
            style={({ pressed }) => [
              styles.choice,
              { minHeight: side },
              (option.now || pressed) && styles.choiceOn,
            ]}
            testID={`ask.choose.${guest.id}.${option.with ?? 'without'}`}
          >
            <Text size={16} weight="semibold" style={styles.grow}>
              {option.label}
            </Text>
            {option.now && (
              <View style={styles.inline}>
                <Glyph name="tick" size={16} ink={tokens.colorAccentText} />
                <Text size={14} weight="bold" style={styles.accent}>
                  {t('service.ask.now')}
                </Text>
              </View>
            )}
          </Pressable>
        ),
      )}
    </View>
  );
}

/** "{item} has run out · asking at the table", with the ask's mark, never by colour alone. */
export function AskingLine({ items }: { items: string[] }) {
  const { t } = useTranslation();

  return (
    <View style={styles.inline}>
      <Glyph name="request" size={15} ink={tokens.colorAttentionText} />
      <Text size={14} weight="semibold" style={[styles.grow, styles.attention]}>
        {items.map((item) => t('service.runOut.heldAsking', { item })).join(' · ')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  list: { gap: tokens.spaceLg },
  section: { gap: tokens.spaceSm },
  inline: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spaceXs },
  two: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceLg },
  half: { flexBasis: '45%', flexGrow: 1, minWidth: 0 },
  card: {
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    gap: tokens.spaceSm,
    justifyContent: 'center',
  },
  kicker: {
    alignSelf: 'flex-start',
    minHeight: 26,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: 13,
    backgroundColor: tokens.colorAttentionTint,
  },
  kickerWord: { flexShrink: 1 },
  openMark: { backgroundColor: tokens.colorAccentTint },
  headTap: { gap: tokens.spaceSm, justifyContent: 'center' },
  inPlace: {
    marginTop: tokens.spaceXs,
    paddingTop: tokens.spaceLg,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  current: { borderWidth: 2, borderColor: tokens.colorAccent },
  pressed: { opacity: tokens.opacityPressed },
  secondary: { color: tokens.colorInkSecondary },
  accent: { color: tokens.colorAccentText },
  attention: { color: tokens.colorAttentionText },
  broken: { color: tokens.colorBrokenText },
  offline: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorInset,
  },
  refused: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorBrokenTint,
  },
  choices: { alignSelf: 'stretch', gap: tokens.spaceSm },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingHorizontal: tokens.spaceLg,
    borderRadius: tokens.radiusInset,
    borderWidth: 1,
    borderColor: tokens.colorControlBorder,
    backgroundColor: tokens.colorCard,
  },
  choiceOn: {
    borderWidth: 2,
    borderColor: tokens.colorAccent,
    backgroundColor: tokens.colorAccentTint,
  },
  noLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    padding: tokens.spaceMd,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorBrokenTint,
  },
});
