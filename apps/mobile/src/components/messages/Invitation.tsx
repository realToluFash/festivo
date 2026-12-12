import type { GuestMessageDetails } from '@soirely/api-client';
import { hostsLine, invitationGuest } from '@soirely/domain';
import { type ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { api } from '../../api.ts';
import { currentLocale } from '../../i18n/index.ts';
import {
  type InvitationWords,
  invitationAround,
  invitationCardOf,
} from '../../kit/invitationCard.ts';
import { tokens } from '../../theme/tokens.ts';
import { Glyph, type GlyphName } from '../Glyph.tsx';
import { Text } from '../Text.tsx';
import { HostMessage } from './Thread.tsx';

const INK2 = tokens.colorInkSecondary;

/** The invitation's email as Soirely writes it for one guest, in their language; fetched each time the conversation opens. */
export function useInvitationWords(eventId: string, guestId: string | null): InvitationWords {
  const [got, setGot] = useState<{ id: string; words: InvitationWords } | null>(null);

  useEffect(() => {
    if (guestId == null) return undefined;
    let current = true;

    api.guestMessagePreview(eventId, guestId, 'invitation').then(
      (preview) => current && setGot({ id: guestId, words: invitationCardOf(preview) }),
      () => current && setGot({ id: guestId, words: { kind: 'plain' } }),
    );

    return () => {
      current = false;
    };
  }, [eventId, guestId]);

  if (guestId == null) return { kind: 'plain' };

  return got?.id === guestId ? got.words : { kind: 'loading' };
}

/** Soirely's invitation, outlined and never Violet, so it never reads as the hosts' words (Messaging, `invited`, `invitedPlain`, `invitedLoading`). */
export function InvitationCard({ words }: { words: InvitationWords }) {
  const { t } = useTranslation();
  const loading = words.kind === 'loading';

  return (
    <View style={styles.right} testID="messages.invitation">
      <View
        style={[styles.at, styles.card, loading && styles.cardLoading]}
        accessibilityState={loading ? { busy: true } : undefined}
        testID={loading ? 'messages.invitation.loading' : 'messages.invitation.card'}
      >
        <View style={styles.markTop}>
          <Glyph name="mail" size={16} ink={INK2} />
        </View>
        {loading ? (
          <View
            style={[styles.grow, styles.words]}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <View style={[styles.bone, styles.boneTitle]} />
            <View style={[styles.bone, styles.boneLong]} />
            <View style={[styles.bone, styles.boneShort]} />
          </View>
        ) : words.kind === 'plain' ? (
          <View style={[styles.grow, styles.words]}>
            <Text size={15} weight="semibold" style={styles.title}>
              {t('eventMessages.invite.title')}
            </Text>
          </View>
        ) : (
          <View style={[styles.grow, styles.words]}>
            <Text
              size={15}
              weight="semibold"
              style={styles.title}
              accessibilityLanguage={words.language}
            >
              {words.title}
            </Text>
            {words.lines.map((line, at) => (
              <Text
                key={at}
                size={14}
                weight="medium"
                style={[styles.secondary, styles.body]}
                accessibilityLanguage={words.language}
              >
                {line}
              </Text>
            ))}
          </View>
        )}
      </View>
      <Text size={13} weight="medium" style={[styles.secondary, styles.endText]}>
        {t('eventMessages.invite.soirelysOwn')}
      </Text>
    </View>
  );
}

/** A line of the conversation's own, not anybody's words: the mark, then what happened. */
function SystemLine({ glyph, words, testID }: { glyph: GlyphName; words: string; testID: string }) {
  return (
    <View style={styles.system} testID={testID}>
      <View style={styles.markTop}>
        <Glyph name={glyph} size={15} ink={INK2} weight={2.1} />
      </View>
      <Text size={13.5} weight="medium" style={[styles.grow, styles.secondary, styles.small]}>
        {words}
      </Text>
    </View>
  );
}

/** Soirely's invitation in its conversation: Make live's send under the line saying so, the card, the hosts' note as their own bubble when there is one, how far it has got (`children`), then who is now Invited. */
export function InvitationSaid({
  message,
  eventId,
  hosts,
  line,
  children,
}: {
  message: GuestMessageDetails;
  eventId: string;
  hosts: readonly string[];
  line: { line?: string; onPage?: boolean };
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const words = useInvitationWords(eventId, invitationGuest(message));
  const around = invitationAround(message);

  return (
    <>
      {around.live && (
        <SystemLine
          glyph="events"
          words={t('eventMessages.invite.sentWhenLive', { name: message.sentBy })}
          testID="messages.invitation.live"
        />
      )}
      <InvitationCard words={words} />
      {around.note == null ? (
        <View style={styles.stream}>{children}</View>
      ) : (
        <HostMessage
          id={message.id}
          subject={t('eventMessages.invite.noteFrom', { hosts: hostsLine(hosts, currentLocale()) })}
          message={around.note}
          {...line}
        >
          {children}
        </HostMessage>
      )}
      {around.nowInvited && (
        <SystemLine
          glyph="tick"
          words={t('eventMessages.invite.nowInvited', { count: message.reached })}
          testID="messages.invitation.nowInvited"
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: INK2 },
  right: { alignItems: 'flex-end', gap: 5 },
  endText: { textAlign: 'right' },
  stream: { gap: 14 },
  at: { maxWidth: '86%' },
  card: {
    flexDirection: 'row',
    gap: tokens.spaceMd,
    paddingVertical: tokens.spaceLg,
    paddingHorizontal: tokens.spaceXl,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  cardLoading: { width: '86%' },
  words: { gap: 3 },
  title: { lineHeight: 15 * 1.35 },
  body: { lineHeight: 14 * 1.45 },
  bone: { height: 14, borderRadius: 7, backgroundColor: tokens.colorInset },
  boneTitle: { width: '70%', marginBottom: tokens.spaceXs },
  boneLong: { width: '86%' },
  boneShort: { width: '45%' },
  markTop: { paddingTop: tokens.spaceHair },
  small: { lineHeight: 13.5 * 1.45 },
  system: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceSm,
    paddingVertical: tokens.spaceHair,
  },
});
