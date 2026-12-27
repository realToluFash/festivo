import type { Conversation, GuestDetails as Details } from '@soirely/api-client';
import {
  REPLY_KEY,
  companionShown,
  formatPhone,
  invitationLine,
  optOutLines,
  ownLanguageName,
  replyDate,
  repliedKey,
  shownReply,
  answeredAsHousehold,
  householdCount,
  householdRows,
  guestConversationSummary,
} from '@soirely/domain';
import { type ReactNode, type Ref, useContext, useEffect, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';
import { useTranslation } from 'react-i18next';

import { api } from '../api.ts';
import { currentLocale, dateLocale } from '../i18n/index.ts';
import { type GuestReplies, guestRepliedLine, guestReplyBy } from '../kit/replyBy.ts';
import type { Shown } from '../kit/eventsList.ts';
import { markOf } from '../kit/guestRows.ts';
import { receiptLinesOf } from '../kit/receiptLines.ts';
import {
  type WhatsAppRowWords,
  whatsAppReadingOf,
  whatsAppRowWords,
} from '../kit/whatsAppConsent.ts';
import type { LayoutKind } from '../layout/useLayout.ts';
import { tokens } from '../theme/tokens.ts';
import { LineIcon } from './AccountCard.tsx';
import { Glyph } from './Glyph.tsx';
import { ChoseNote } from './GuestLanguage.tsx';
import { GuestCover } from './GuestsCard.tsx';
import { NeedsRows } from './GuestNeeds.tsx';
import { receiptItems } from './GuestReceipts.tsx';
import {
  type InvitationOffer,
  InvitationBlock,
  type LinkRows,
  NotReplaced,
} from './GuestInvitation.tsx';
import { AlertLine } from './AlertLine.tsx';
import { MarkSlot } from './ReplyMark.tsx';
import { Row, RowList, TextAction } from './SummaryRows.tsx';
import { FailedBlock } from './Summary.tsx';
import { useReadOut } from './ReadOut.tsx';
import { ScreenScroll } from './Screen.tsx';
import { Text, type TextHandle } from './Text.tsx';

/** sc-55558: the wrong-person notice, the replace that failed, and the guest's own link rows. */
export interface GuestLink {
  /** Someone who opened this guest's link pressed Tell them (GET …/guests/flagged). */
  flagged: boolean;
  /** A replace started from the notice's Replace link… failed. */
  notReplaced: boolean;
  onReplaceFromNotice: () => void;
  rows: LinkRows;
}

export type GuestPane =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'notFound' }
  | { kind: 'guest'; guest: Details };

/** What the last Mark as not invited left above the guest (sc-46879). */
export type GuestNotice =
  | { kind: 'unmarked' }
  | { kind: 'recorded' }
  | { kind: 'refused'; line: string }
  | { kind: 'offline' }
  | { kind: 'failed' }
  | null;

/** A guest's details (sc-3773's content and order): their reply card with their name, Reply, Details with Edit, then Invitation; the group for every reader, and contact, Language and Needs only for those who can edit guests (sc-5519). */
export function GuestDetails({
  kind,
  event,
  pane,
  manages,
  timeZone,
  replies,
  reopen,
  saved,
  notice,
  invitation,
  link,
  noticeRef,
  copyRef,
  replaceRef,
  nameRef,
  editRef,
  markRef,
  coverMarkRef,
  unmarkRef,
  recordRef,
  recordNotYetRef,
  whatsAppRowRef,
  agreeRef,
  onEdit,
  onMark,
  onCoverMark,
  onUnmark,
  onRecord,
  onRemind,
  conversation,
  onAgree,
  onBack,
  backWord,
  onRetry,
  seat,
}: {
  kind: LayoutKind;
  /** The event's colours under the card, once its phase is read. */
  event: Shown | null;
  pane: GuestPane;
  manages: boolean;
  timeZone: string;
  /** The event's Reply by, and the day replies closed once they have (sc-3780). */
  replies: GuestReplies;
  /** Let them change their reply: under way, or not saved. */
  reopen: { busy: boolean; failed: boolean; ref: Ref<ViewInstance>; onPress: () => void };
  saved: boolean;
  notice: GuestNotice;
  /** Null on a Draft for those who can't manage guests, where nobody can be invited yet. */
  invitation: InvitationOffer | null;
  link: GuestLink;
  noticeRef: Ref<ViewInstance>;
  copyRef: Ref<ViewInstance>;
  replaceRef: Ref<ViewInstance>;
  nameRef: Ref<TextHandle>;
  editRef: Ref<ViewInstance>;
  markRef: Ref<ViewInstance>;
  coverMarkRef: Ref<ViewInstance>;
  unmarkRef: Ref<ViewInstance>;
  recordRef: Ref<ViewInstance>;
  recordNotYetRef: Ref<ViewInstance>;
  whatsAppRowRef: Ref<ViewInstance>;
  agreeRef: Ref<ViewInstance>;
  onEdit: () => void;
  onMark: () => void;
  onCoverMark: () => void;
  onUnmark: () => void;
  onRecord: () => void;
  /** Send reminder: New message with this guest alone chosen; null where it isn't offered (sc-155983). */
  onRemind: (() => void) | null;
  conversation: { eventId: string; guestId: string; onOpen: () => void } | null;
  onAgree: () => void;
  onBack: () => void;
  /** What the way back from a guest no longer there says, when it is not to Guests. */
  backWord?: string | undefined;
  onRetry: () => void;
  /** The Seat card, over Details; null where Seating isn't offered. */
  seat?: ReactNode;
}) {
  const { t } = useTranslation();
  const scroll = useContext(ScreenScroll);

  // Mark as not invited sits at the page's foot and its outcome under the cover, so the page goes up to show it (sc-46879).
  useEffect(() => {
    if (notice != null) scroll?.ref.current?.scrollTo({ y: 0, animated: true });
  }, [notice, scroll]);

  if (pane.kind === 'loading') return <GuestLoading />;
  if (pane.kind === 'failed')
    return (
      <View accessibilityRole="alert">
        <FailedBlock
          title={t('guestList.loadFailed')}
          line={t('guestList.loadFailedLine')}
          onRetry={onRetry}
          testID="guest.failed.retry"
        />
      </View>
    );
  if (pane.kind === 'notFound') return <NotFound onBack={onBack} word={backWord} />;

  const { guest } = pane;
  const locale = dateLocale();
  const shown = shownReply(guest);
  const word = t(REPLY_KEY[shown]);
  const names = guest.companions.map((one) => one.fullName);
  const household = answeredAsHousehold(guest);
  const language = ownLanguageName(guest.language);
  const organisationLanguage = guest.organisationLanguage ?? 'en';
  const fallback = t(`languageNamesInSentence.${organisationLanguage}`, {
    defaultValue: organisationLanguage,
  });
  const added = replyDate(guest.added.at, timeZone, locale);
  const optOuts = optOutLines(guest);
  const dayOf = (at: string) => replyDate(at, timeZone, locale);
  const whatsAppReading = whatsAppReadingOf(guest);
  const whatsApp = whatsAppReading == null ? null : whatsAppRowWords(whatsAppReading, t, dayOf);
  const group = guest.group?.name ?? null;
  const groupWords = group ?? t('guestGroups.noGroup');
  const offered = invitation?.records === true;
  const after = guestReplyBy(guest, shown, replies, manages, offered, timeZone, locale, t);
  const { records } = after;
  const recordedBy = guest.replyRecorded ?? null;
  const greets =
    guest.greetAs == null
      ? t('guestList.greetsByFullName')
      : t('guestList.greetsThemAs', { greetAs: guest.greetAs });
  const rows: { key: string; inset: number; row: ReactNode }[] = [
    {
      key: 'greetAs',
      inset: 40,
      row: (
        <Row
          title={greets}
          line={t('guestList.greetAs')}
          lead={<LineIcon name="chat" />}
          weight={guest.greetAs == null ? 'medium' : 'semibold'}
          off={guest.greetAs == null}
          accessibilityLabel={`${t('guestList.greetAs')}, ${greets}`}
          testID="guest.greetAs"
        />
      ),
    },
    {
      key: 'group',
      inset: 40,
      row: (
        <Row
          title={groupWords}
          line={t('guestGroups.group')}
          lead={<LineIcon name="users" />}
          weight={group == null ? 'medium' : 'semibold'}
          off={group == null}
          accessibilityLabel={`${t('guestGroups.group')}, ${groupWords}`}
          testID="guest.group"
        />
      ),
    },
    ...(manages
      ? [
          {
            key: 'email',
            inset: 40,
            row: <ValueRow value={guest.email} label={t('guestList.emailAddress')} icon="mail" />,
          },
          ...(optOuts.email == null
            ? []
            : [
                {
                  key: 'optOutEmail',
                  inset: 40,
                  row: (
                    <OptOutRow
                      title={t('guestList.optedOutEmail', { date: dayOf(optOuts.email.at) })}
                      closes={optOuts.email.closes}
                      testID="guest.optOut.email"
                    />
                  ),
                },
              ]),
          {
            key: 'mobile',
            inset: 40,
            row: (
              <ValueRow
                value={guest.mobile == null ? null : formatPhone(guest.mobile)}
                label={t('guestList.mobileNumber')}
                icon="phone"
              />
            ),
          },
          ...(optOuts.texts == null
            ? []
            : [
                {
                  key: 'optOutTexts',
                  inset: 40,
                  row: (
                    <OptOutRow
                      title={t('guestList.optedOutTexts', { date: dayOf(optOuts.texts.at) })}
                      closes={optOuts.texts.closes}
                      testID="guest.optOut.texts"
                    />
                  ),
                },
              ]),
          ...(whatsApp == null
            ? []
            : [
                {
                  key: 'whatsApp',
                  inset: 40,
                  row: (
                    <WhatsAppRow
                      words={whatsApp}
                      rowRef={whatsAppRowRef}
                      agreeRef={agreeRef}
                      onAgree={onAgree}
                    />
                  ),
                },
              ]),
          {
            key: 'language',
            inset: 40,
            row: (
              <View>
                <Row
                  title={language ?? t('guestList.languageNotSetLine', { language: fallback })}
                  line={t('language.label')}
                  lead={<LineIcon name="globe" />}
                  weight={language == null ? 'medium' : 'semibold'}
                  off={language == null}
                  accessibilityLabel={`${t('language.label')}, ${
                    language ?? t('guestList.languageNotSetLine', { language: fallback })
                  }`}
                  testID="guest.language"
                />
                {guest.chosenLanguage != null && (
                  <View style={styles.chose}>
                    <ChoseNote chose={guest.chosenLanguage} />
                  </View>
                )}
              </View>
            ),
          },
        ]
      : []),
    ...(household ? [] : guest.companions).map((one, at) => ({
      key: one.id,
      inset: 40,
      row: (
        <Row
          title={companionShown(t, guest.fullName, names, at)}
          line={
            one.state === 'held'
              ? t('guestList.heldCompanion')
              : t('guestList.companionLine', { reply: t(REPLY_KEY[one.state]) })
          }
          lead={<MarkSlot kind={markOf(one.state)} />}
          testID={`guest.companion.${at}`}
        />
      ),
    })),
    ...(manages
      ? [
          {
            key: 'added',
            inset: 40,
            row: (
              <Row
                title={
                  guest.added.by == null
                    ? added
                    : t('guestList.addedBy', { date: added, name: guest.added.by })
                }
                line={t('guestList.added')}
                lead={<LineIcon name="user" />}
              />
            ),
          },
        ]
      : []),
  ];

  return (
    <View style={styles.blocks} testID={`guest.${guest.id}`}>
      {saved && <SavedLine />}
      {notice?.kind === 'unmarked' && <SavedLine words={t('guestList.unmarked')} />}
      {notice?.kind === 'recorded' && <SavedLine words={t('guestList.replyRecorded')} />}
      <GuestCover
        kind={kind}
        event={event}
        mark={markOf(shown)}
        word={word}
        name={guest.fullName}
        line={
          after.card ??
          guestRepliedLine(guest, word, after.reply, timeZone, locale, t) ??
          (shown === 'notYetInvited'
            ? invitation?.invites
              ? t('guestList.copyFirst')
              : null
            : invitationLine(t, guest, timeZone, locale))
        }
        step={
          after.reopens
            ? {
                label: t('guestList.letThemChange'),
                onPress: reopen.onPress,
                busy: reopen.busy,
                ref: reopen.ref,
                testID: 'guest.card.step',
              }
            : shown === 'notYetInvited' && invitation?.invites
              ? {
                  label: t('guestList.markAsInvited'),
                  ref: coverMarkRef,
                  onPress: onCoverMark,
                  testID: 'guest.card.step',
                }
              : records && (shown === 'noReply' || guest.repliesReopened != null)
                ? {
                    label: t('guestList.recordReply'),
                    ref: recordRef,
                    onPress: onRecord,
                    testID: 'guest.card.step',
                  }
                : null
        }
        also={
          onRemind == null
            ? null
            : {
                label: t('guestList.sendReminder'),
                onPress: onRemind,
                testID: 'guest.card.remind',
              }
        }
        nameRef={nameRef}
      />
      {manages && link.flagged && (
        <WrongPerson
          name={guest.fullName}
          replaceRef={noticeRef}
          onReplace={link.onReplaceFromNotice}
        />
      )}
      {manages && link.flagged && link.notReplaced && (
        <NotReplaced testID="guest.flagged.notReplaced" />
      )}
      {reopen.failed && <AlertLine text={t('guestList.reopenNotSaved')} />}
      {notice?.kind === 'refused' && <AlertLine text={notice.line} />}
      {notice?.kind === 'offline' && <AlertLine text={t('guestList.offlineRefused')} />}
      {notice?.kind === 'failed' && <AlertLine text={t('guestList.unmarkNotSaved')} />}
      {seat}
      {guest.repliedAt != null && (
        <View>
          <BlockHead title={t('guestList.replyHeading')} />
          <RowList
            items={[
              {
                key: 'reply',
                inset: 40,
                row: (
                  <Row
                    title={word}
                    line={
                      recordedBy != null
                        ? t('guestList.recordedOn', {
                            name: recordedBy.by,
                            how: t(`guestList.toldInLine.${recordedBy.how}`),
                            date: replyDate(guest.repliedAt, timeZone, locale),
                          })
                        : ((guest.whatsAppReplySource == null ? after.asked : null) ??
                          t(repliedKey(guest, true), {
                            date: replyDate(guest.repliedAt, timeZone, locale),
                          }))
                    }
                    lead={<MarkSlot kind={markOf(shown)} />}
                    testID="guest.reply"
                  />
                ),
              },
              ...(household
                ? [
                    {
                      key: 'household',
                      inset: 40,
                      row: (
                        <Row
                          title={t('guestList.answeredAsHousehold')}
                          lead={<LineIcon name="house" />}
                          testID="guest.answeredAsHousehold"
                        />
                      ),
                    },
                  ]
                : []),
              ...receiptItems(receiptLinesOf(guest.replyReceipts, manages, timeZone, locale, t), t),
            ]}
          />
          {records && (
            <TextAction
              ref={recordRef}
              label={t('guestList.recordReply')}
              onPress={onRecord}
              testID="guest.record"
            />
          )}
        </View>
      )}
      {household && <HouseholdBlock guest={guest} />}
      <View>
        <BlockHead
          title={t('guestList.details')}
          right={
            manages ? (
              <TextAction
                ref={editRef}
                label={t('guestList.edit')}
                onPress={onEdit}
                testID="guest.edit"
              />
            ) : null
          }
        />
        <RowList items={rows} />
      </View>
      {manages && (
        <View testID="guest.needs">
          <BlockHead title={t('guestNeeds.needs')} />
          <NeedsRows
            people={[
              { name: guest.fullName, needs: guest.needs, guest: true },
              ...guest.companions.map((one, at) => ({
                name: companionShown(t, guest.fullName, names, at),
                needs: one.needs,
                guest: false,
              })),
            ]}
          />
        </View>
      )}
      {invitation != null ? (
        <InvitationBlock
          guest={guest}
          timeZone={timeZone}
          offer={invitation}
          markRef={markRef}
          unmarkRef={unmarkRef}
          onMark={onMark}
          onUnmark={onUnmark}
          recordRef={recordNotYetRef}
          onRecord={onRecord}
          link={link.rows}
          copyRef={copyRef}
          replaceRef={replaceRef}
        />
      ) : (
        !manages && (
          <Text size={15} weight="medium" style={styles.secondary} testID="guest.readOnly">
            {t('guestList.readOnlyInvited')}
          </Text>
        )
      )}
      {manages && conversation != null && (
        <TheirConversation key={conversation.guestId} {...conversation} />
      )}
    </View>
  );
}

/** sc-55558: Tell them was pressed on the guest's own page. Already there when the details open, so not read out; the triangle and the words mark it, not the amber alone. */
function TheirConversation({
  eventId,
  guestId,
  onOpen,
}: {
  eventId: string;
  guestId: string;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const [conversation, setConversation] = useState<Conversation | null>(null);
  useEffect(() => {
    const request = new AbortController();
    api.conversation(eventId, `guest:${guestId}`, { signal: request.signal }).then(
      (found) => {
        if (!request.signal.aborted) setConversation(found);
      },
      () => undefined,
    );
    return () => request.abort();
  }, [eventId, guestId]);
  const summary =
    conversation == null ? null : guestConversationSummary(conversation, currentLocale(), t);
  if (summary == null) return null;
  return (
    <View>
      <BlockHead title={t('guestList.theirConversation')} />
      <Row
        title={t('guestList.conversationMessages', { count: summary.count })}
        line={summary.line}
        lead={<LineIcon name="chat" />}
        opens
        onPress={onOpen}
        testID="guest.conversation"
      />
    </View>
  );
}

function WrongPerson({
  name,
  replaceRef,
  onReplace,
}: {
  name: string;
  replaceRef: Ref<ViewInstance>;
  onReplace: () => void;
}) {
  const { t } = useTranslation();

  return (
    <View style={styles.wrongPerson} testID="guest.flagged">
      <View style={styles.flagHead}>
        <View style={styles.flagMark}>
          <Glyph name="warn" ink={tokens.colorAttentionText} weight={2.2} />
        </View>
        <Text size={16} weight="bold" accessibilityRole="header" style={styles.flagTitle}>
          {t('guestList.flaggedTitle')}
        </Text>
      </View>
      <Text size={15} weight="medium" style={[styles.secondary, styles.lines]}>
        {t('guestList.flaggedLine', { name })}
      </Text>
      <View style={styles.flagAction}>
        <TextAction
          ref={replaceRef}
          label={t('guestList.replaceLink')}
          onPress={onReplace}
          testID="guest.flagged.replace"
        />
      </View>
    </View>
  );
}

function SavedLine({ words }: { words?: string }) {
  const { t } = useTranslation();
  const said = words ?? t('guestList.saved');
  useReadOut(said);

  return (
    <View style={styles.saved} testID="guest.saved">
      <View style={styles.savedMark}>
        <Glyph name="tick" size={17} ink={tokens.marks.done.fill} weight={2.6} />
      </View>
      <Text size={15} weight="semibold" style={styles.savedWords}>
        {said}
      </Text>
    </View>
  );
}

/** Companions as Household (sc-164526): the named guest first, each person's state as its mark and word. */
function HouseholdBlock({ guest }: { guest: Details }) {
  const { t } = useTranslation();
  const { coming, people } = householdCount(guest);
  const names = guest.companions.map((one) => one.fullName);

  return (
    <View testID="guest.household">
      <BlockHead
        title={t('guestList.householdTitle')}
        right={
          <Text size={15} weight="semibold" style={[styles.secondary, styles.figures]}>
            {t('guestList.householdComing', { count: coming, people })}
          </Text>
        }
      />
      <RowList
        items={householdRows(guest).map((person, at) => ({
          key: `h${at}`,
          inset: 40,
          row: (
            <Row
              title={
                person.holder ? guest.fullName : companionShown(t, guest.fullName, names, at - 1)
              }
              line={
                person.holder
                  ? t('guestList.invitationHolderLine', { reply: t(REPLY_KEY[person.state]) })
                  : person.state === 'held'
                    ? t('guestList.heldCompanion')
                    : t('guestList.companionLine', { reply: t(REPLY_KEY[person.state]) })
              }
              lead={<MarkSlot kind={markOf(person.state)} />}
              testID={`guest.household.${at}`}
            />
          ),
        }))}
      />
    </View>
  );
}

function BlockHead({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <View style={styles.head}>
      <Text
        size={18}
        weight="bold"
        accessibilityRole="header"
        style={[styles.grow, styles.headTitle]}
      >
        {title}
      </Text>
      {right}
    </View>
  );
}

/** sc-3969: a channel the guest stopped, under the row it concerns; a record, not a control. */
function OptOutRow({ title, closes, testID }: { title: string; closes: boolean; testID: string }) {
  const { t } = useTranslation();
  const line = closes ? t('guestList.onlyTheGuest') : undefined;

  return (
    <Row
      title={title}
      line={line}
      lead={<LineIcon name="slash" />}
      accessibilityLabel={[title, line].filter(Boolean).join(', ')}
      testID={testID}
    />
  );
}

/** sc-3950: the agreement as the value, WhatsApp as the label; while none is in force, the host's way to record one under it. */
function WhatsAppRow({
  words,
  rowRef,
  agreeRef,
  onAgree,
}: {
  words: WhatsAppRowWords;
  rowRef: Ref<ViewInstance>;
  agreeRef: Ref<ViewInstance>;
  onAgree: () => void;
}) {
  const { t } = useTranslation();
  const label = t('guestList.whatsApp');

  return (
    <View>
      <Row
        ref={rowRef}
        title={words.title}
        line={words.line}
        lead={<LineIcon name="chat" />}
        accessibilityLabel={[label, words.title, words.line === label ? null : words.line]
          .filter(Boolean)
          .join(', ')}
        testID="guest.whatsApp.row"
      />
      {words.agree && (
        <View style={styles.agree}>
          <TextAction
            ref={agreeRef}
            label={t('guestList.whatsAppGuestAgreed')}
            onPress={onAgree}
            testID="guest.whatsApp.agree"
          />
        </View>
      )}
    </View>
  );
}

function ValueRow({
  value,
  label,
  icon,
}: {
  value: string | null;
  label: string;
  icon: 'mail' | 'phone';
}) {
  const { t } = useTranslation();
  const shown = value ?? t('guestList.none');

  return (
    <Row
      title={shown}
      line={label}
      lead={<LineIcon name={icon} />}
      weight={value == null ? 'medium' : 'semibold'}
      off={value == null}
      accessibilityLabel={`${label}, ${shown}`}
    />
  );
}

function NotFound({ onBack, word }: { onBack: () => void; word: string | undefined }) {
  const { t } = useTranslation();
  useReadOut(t('guestList.notFound'));

  return (
    <View style={styles.notFound} testID="guest.notFound">
      <Text size={18} weight="bold" accessibilityRole="header">
        {t('guestList.notFound')}
      </Text>
      <Text size={15} weight="medium" style={styles.secondary}>
        {t('guestList.notFoundLine')}
      </Text>
      <TextAction
        label={word ?? t('guestList.backToGuests')}
        onPress={onBack}
        testID="guest.notFound.back"
      />
    </View>
  );
}

function GuestLoading() {
  const { t } = useTranslation();
  useReadOut(t('pending.loading'));

  return (
    <View
      style={styles.blocks}
      accessible
      accessibilityLabel={t('pending.loading')}
      testID="guest.loading"
    >
      <View style={styles.sunkHead} />
      {[0, 1, 2].map((index) => (
        <View key={index} style={styles.sunkRow} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  figures: { fontVariant: ['tabular-nums'] },
  lines: { lineHeight: 15 * 1.45 },
  wrongPerson: {
    gap: tokens.spaceSm,
    paddingTop: 14,
    paddingHorizontal: tokens.spaceXl,
    paddingBottom: tokens.spaceXs,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: tokens.colorAttentionBorder,
    backgroundColor: tokens.colorAttentionTint,
  },
  flagHead: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  flagMark: { paddingTop: 2 },
  flagTitle: { flex: 1, minWidth: 0, lineHeight: 16 * 1.35 },
  flagAction: { alignItems: 'flex-start' },
  blocks: { gap: 18 },
  head: { minHeight: tokens.sizeHit, flexDirection: 'row', alignItems: 'center', gap: 10 },
  headTitle: { letterSpacing: -0.18, lineHeight: 18 * 1.25 },
  chose: { paddingLeft: 40, paddingBottom: tokens.spaceSm },
  agree: { paddingLeft: 40, paddingBottom: tokens.spaceXs, alignItems: 'flex-start' },
  saved: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  savedMark: { paddingTop: 1 },
  savedWords: { flex: 1, minWidth: 0, lineHeight: 21 },
  notFound: { gap: 6, paddingTop: tokens.spaceXs },
  sunkHead: { height: 28, width: '60%', borderRadius: 8, backgroundColor: tokens.colorNeutralFill },
  sunkRow: { height: 56, borderRadius: 12, backgroundColor: tokens.colorNeutralFill },
});
