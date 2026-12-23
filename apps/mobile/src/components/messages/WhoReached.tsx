import {
  type AddressFix,
  type Show,
  type WhoGroup,
  formatEventClock,
  numberFormat,
} from '@soirely/domain';
import { type ReactNode, type Ref, type RefObject, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';

import { currentLocale } from '../../i18n/index.ts';
import {
  ACTION_WORD,
  EMPTY_SHOW,
  type RowAction,
  type TrySmsWords,
  UPDATE_WORD,
  type WhoPart,
  type WhoPerson,
  type WhoReachLine,
  type WhoView,
  showHead,
  showWord,
  sumLine,
} from '../../kit/whoReached.ts';
import { tokens } from '../../theme/tokens.ts';
import { ReadOutAlertLine } from '../AlertLine.tsx';
import { EventField } from '../EventField.tsx';
import { TextField, focusChecked } from '../Field.tsx';
import { Glyph } from '../Glyph.tsx';
import { DeliveryMark, type MarkKey, MessageGlyph } from '../MessageMarks.tsx';
import { RadioMark } from '../RadioMark.tsx';
import { ReadOut } from '../ReadOut.tsx';
import { type ScreenReaderTarget, moveScreenReaderFocus } from '../screenReaderFocus.ts';
import { Avatar } from '../SettingsParts.tsx';
import { Sheet } from '../Sheet.tsx';
import { ShapeMark } from '../StatusMark.tsx';
import { type Anchor, AnchoredMenu, FocusedScreen, Row, TextAction } from '../Summary.tsx';
import { Text, type TextHandle } from '../Text.tsx';
import { WhyNot } from './Composer.tsx';
import { ReachBar } from './Thread.tsx';
import { AskOwner } from './WaysPast.tsx';

type RefFor = (key: string) => (node: ScreenReaderTarget | null) => void;

export function ReachMark({ mark, held, side }: { mark: MarkKey; held: boolean; side: number }) {
  if (held) return <ShapeMark kind="paused" side={side} ink={tokens.colorAttention} />;

  return <DeliveryMark mark={mark} side={side} />;
}

export function ReachLineRow({ line }: { line: Omit<WhoReachLine, 'channel'> }) {
  const reason = line.details.length > 0 ? line.details.join(' · ') : null;

  return (
    <View
      style={styles.line}
      accessible
      accessibilityLabel={[line.word, ...line.details, line.under].filter(Boolean).join(', ')}
    >
      <View style={styles.markAt}>
        <ReachMark mark={line.mark} held={line.held} side={15} />
      </View>
      <View style={styles.words}>
        <Text
          size={14}
          weight="semibold"
          accessible={false}
          wholeLines={1.4}
          style={reason == null && styles.roomy}
        >
          {line.word}
        </Text>
        {reason != null && (
          <Text
            size={14}
            weight="medium"
            accessible={false}
            wholeLines={1.4}
            style={[styles.secondary, styles.roomy]}
          >
            {`· ${reason}`}
          </Text>
        )}
        {line.under != null && (
          <Text
            size={14}
            weight="medium"
            accessible={false}
            wholeLines={1.4}
            style={[styles.secondary, styles.under]}
          >
            {line.under}
          </Text>
        )}
      </View>
    </View>
  );
}

export function Legend({ parts }: { parts: readonly (WhoPart & { word: string })[] }) {
  const figure = numberFormat(currentLocale());

  return (
    <View style={styles.legend}>
      {parts.map((part) => (
        <View
          key={part.key}
          style={styles.legendItem}
          accessible
          accessibilityLabel={`${figure.format(part.count)} ${part.word}`}
        >
          <ReachMark mark={part.mark} held={part.held} side={14} />
          <Text size={13.5} weight="semibold" accessible={false} style={styles.figures}>
            {figure.format(part.count)}
          </Text>
          <Text size={13.5} weight="medium" accessible={false} style={styles.secondary}>
            {part.word}
          </Text>
        </View>
      ))}
    </View>
  );
}

function SendPill({
  label,
  why,
  busy,
  onPress,
  ref,
  testID,
}: {
  label: string;
  why: string | null;
  busy: boolean;
  onPress: () => void;
  ref: (node: ScreenReaderTarget | null) => void;
  testID: string;
}) {
  const off = why != null || busy;

  return (
    <Pressable
      ref={ref}
      onPress={off ? undefined : onPress}
      disabled={off}
      style={({ pressed }) => [styles.againPill, off && styles.againOff, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={why != null ? `${label}, ${why}` : label}
      accessibilityState={{ disabled: off, busy }}
      testID={testID}
    >
      <MessageGlyph
        name="send"
        size={17}
        ink={off ? tokens.colorInkSecondary : tokens.colorInkOnDark}
        weight={2.4}
      />
      <Text
        size={15}
        weight="semibold"
        accessible={false}
        style={off ? styles.secondary : styles.onAccent}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function BigButton({
  label,
  onPress,
  why = null,
  ref,
  testID,
}: {
  label: string;
  onPress: () => void;
  why?: string | null | undefined;
  ref?: Ref<ViewInstance> | undefined;
  testID: string;
}) {
  const off = why != null;

  return (
    <Pressable
      ref={ref}
      onPress={off ? undefined : onPress}
      disabled={off}
      style={({ pressed }) => [styles.big, off && styles.bigOff, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={why != null ? `${label}, ${why}` : label}
      accessibilityState={{ disabled: off }}
      testID={testID}
    >
      <Text
        size={16}
        weight="semibold"
        accessible={false}
        style={off ? styles.secondary : styles.onAccent}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** What a row is doing besides reading: offered Send to {name} again after a fix, Try SMS instead open or checking, a press out, and why the last one failed. */
export interface RowState {
  offered: boolean;
  checking: boolean;
  trying: TrySmsWords | null;
  busy: boolean;
  alert: string | null;
}

export const IDLE_ROW: RowState = {
  offered: false,
  checking: false,
  trying: null,
  busy: false,
  alert: null,
};

export interface RowActions {
  onAction: (person: WhoPerson, action: RowAction) => void;
  onSendAgain: (person: WhoPerson) => void;
  onNotNow: (person: WhoPerson) => void;
  onSendBySms: (person: WhoPerson) => void;
  onCancelSms: (person: WhoPerson) => void;
}

/** Who may add credits: billing.manage reads that the app adds none, anyone else gets Ask an owner (sc-3966, Decided 13 Nov). */
export interface Credits {
  event: { id: string; organisationId: string };
  billing: boolean;
}

/** Try SMS instead, pressed: the text's count and credits, either wait, then Send by SMS or Cancel; nothing is sent yet. */
function TrySmsOpen({
  person,
  trying,
  closed,
  busy,
  credits,
  refFor,
  actions,
}: {
  person: WhoPerson;
  trying: TrySmsWords;
  closed: string | null;
  busy: boolean;
  credits: Credits;
  refFor: RefFor;
  actions: RowActions;
}) {
  const { t } = useTranslation();
  const said = [
    trying.count,
    trying.uses,
    trying.quiet,
    trying.waits,
    trying.waits && credits.billing && t('eventMessages.creditsNotInApp'),
  ];

  return (
    <View style={styles.trying} testID={`messages.trySms.open.${person.guestId}`}>
      <View
        ref={refFor(`${person.guestId}.trySmsOpen`)}
        style={styles.tryingWords}
        accessible
        accessibilityLabel={said.filter(Boolean).join(' ')}
      >
        {trying.count != null && (
          <Text
            size={14}
            weight="semibold"
            accessible={false}
            wholeLines={1.4}
            style={styles.figures}
          >
            {trying.count}
          </Text>
        )}
        <Text
          size={14}
          weight="medium"
          accessible={false}
          wholeLines={1.4}
          style={[styles.secondary, styles.figures]}
        >
          {trying.uses}
        </Text>
        {trying.quiet != null && (
          <View style={styles.reachLine} testID={`messages.trySms.quiet.${person.guestId}`}>
            <View style={styles.markAt}>
              <DeliveryMark mark="sending" side={15} />
            </View>
            <Text
              size={14}
              weight="semibold"
              accessible={false}
              wholeLines={1.4}
              style={styles.grow}
            >
              {trying.quiet}
            </Text>
          </View>
        )}
        {trying.waits != null && (
          <View style={styles.reachLine} testID={`messages.trySms.waits.${person.guestId}`}>
            <View style={styles.markAt}>
              <DeliveryMark mark="sending" side={15} />
            </View>
            <View style={styles.grow}>
              <Text size={14} weight="semibold" accessible={false} wholeLines={1.4}>
                {trying.waits}
              </Text>
              {credits.billing && (
                <Text
                  size={14}
                  weight="medium"
                  accessible={false}
                  wholeLines={1.4}
                  style={styles.secondary}
                  testID={`messages.trySms.notInApp.${person.guestId}`}
                >
                  {t('eventMessages.creditsNotInApp')}
                </Text>
              )}
            </View>
          </View>
        )}
      </View>
      {trying.waits != null && !credits.billing && (
        <AskOwner event={credits.event} testID={`messages.trySms.${person.guestId}`} />
      )}
      <View style={styles.again}>
        <SendPill
          ref={refFor(`${person.guestId}.sendBySms`)}
          label={t('eventMessages.who.sendBySms')}
          why={closed}
          busy={busy}
          onPress={() => actions.onSendBySms(person)}
          testID={`messages.sendBySms.${person.guestId}`}
        />
        <TextAction
          ref={refFor(`${person.guestId}.cancelSms`)}
          label={t('eventMessages.cancel')}
          accessibilityLabel={`${t('eventMessages.cancel')}, ${t('eventMessages.who.trySms')}, ${person.name}`}
          off={busy}
          onPress={() => actions.onCancelSms(person)}
          testID={`messages.cancelSms.${person.guestId}`}
        />
      </View>
    </View>
  );
}

function UpdatedLine({ person }: { person: WhoPerson }) {
  const { t } = useTranslation();
  const since = person.updated.map((one) => t(UPDATE_WORD[one]));

  return (
    <View
      style={[styles.reachLine, styles.updated]}
      accessible
      accessibilityLabel={[t('eventMessages.who.updatedNotSent'), ...since].join(', ')}
      testID={`messages.updated.${person.guestId}`}
    >
      <View style={styles.markAt}>
        <DeliveryMark mark="notsent" side={15} />
      </View>
      <View style={styles.grow}>
        <Text size={14} weight="semibold" accessible={false} wholeLines={1.4}>
          {t('eventMessages.who.updatedNotSent')}
        </Text>
        {since.map((words) => (
          <Text
            key={words}
            size={14}
            weight="medium"
            accessible={false}
            wholeLines={1.4}
            style={styles.secondary}
          >
            {words}
          </Text>
        ))}
      </View>
    </View>
  );
}

function Person({
  person,
  state,
  closed,
  credits,
  timeOf,
  timeZone,
  refFor,
  actions,
}: {
  person: WhoPerson;
  state: RowState;
  closed: string | null;
  credits: Credits;
  timeOf: (at: string) => string;
  timeZone: string;
  refFor: RefFor;
  actions: RowActions;
}) {
  const { t } = useTranslation();
  const label = (action: RowAction) => t(ACTION_WORD[action]);
  const sends = (action: RowAction) => action === 'trySms';

  return (
    <View style={styles.person}>
      <Avatar name={person.name} side={40} tone={4} />
      <View style={styles.grow}>
        <Text
          ref={refFor(`person.${person.guestId}`)}
          size={16}
          weight="semibold"
          accessibilityRole="header"
          wholeLines={1.3}
        >
          {person.name}
        </Text>
        <View style={styles.lines}>
          {person.lines.map((line) => (
            <ReachLineRow key={line.channel} line={line} />
          ))}
          {person.told != null && (
            <ReachLineRow
              line={{
                mark: 'delivered',
                held: false,
                word: t('eventMessages.who.markedToldLine', {
                  who: person.told.by,
                  when: timeOf(person.told.at),
                }),
                details: [],
              }}
            />
          )}
          {person.pageSeenAt !== undefined && (
            <ReachLineRow
              line={{
                mark: person.pageSeenAt === null ? 'none' : 'delivered',
                held: false,
                word: t('guestList.conversationTheirPage'),
                details: [
                  person.pageSeenAt === null
                    ? t('eventMessages.pageNotSeen')
                    : t('eventMessages.pageSeenAt', {
                        time: formatEventClock(person.pageSeenAt, timeZone, currentLocale()),
                      }),
                ],
              }}
            />
          )}
        </View>
        {person.updated.length > 0 && <UpdatedLine person={person} />}
        {state.offered && (
          <View style={styles.again}>
            <SendPill
              ref={refFor(`${person.guestId}.again`)}
              label={t('eventMessages.who.sendAgain', { name: person.name })}
              why={closed}
              busy={state.busy}
              onPress={() => actions.onSendAgain(person)}
              testID={`messages.again.${person.guestId}`}
            />
            <TextAction
              ref={refFor(`${person.guestId}.notNow`)}
              label={t('eventMessages.who.notNow')}
              accessibilityLabel={`${t('eventMessages.who.notNow')}, ${person.name}`}
              off={state.busy}
              onPress={() => actions.onNotNow(person)}
              testID={`messages.notNow.${person.guestId}`}
            />
          </View>
        )}
        {state.trying != null ? (
          <TrySmsOpen
            person={person}
            trying={state.trying}
            closed={closed}
            busy={state.busy}
            credits={credits}
            refFor={refFor}
            actions={actions}
          />
        ) : (
          !state.offered &&
          person.actions.length > 0 && (
            <View style={styles.fixes}>
              {person.actions.map((action) => (
                <TextAction
                  key={action}
                  ref={refFor(`${person.guestId}.${action}`)}
                  label={label(action)}
                  off={state.busy || state.checking || (sends(action) && closed != null)}
                  accessibilityLabel={[label(action), person.name, sends(action) ? closed : null]
                    .filter(Boolean)
                    .join(', ')}
                  onPress={() => actions.onAction(person, action)}
                  testID={`messages.action.${person.guestId}.${action}`}
                />
              ))}
            </View>
          )
        )}
        {state.alert != null && (
          <View
            ref={refFor(`sms-destination.${person.guestId}`)}
            accessible
            accessibilityLabel={state.alert}
          >
            <ReadOutAlertLine
              key={state.alert}
              text={state.alert}
              testID={`messages.rowAlert.${person.guestId}`}
            />
          </View>
        )}
      </View>
    </View>
  );
}

function GroupHead({ word, count }: { word: string; count: number }) {
  const said = `${word} · ${numberFormat(currentLocale()).format(count)}`;

  return (
    <View style={styles.groupHead} accessible accessibilityRole="header" accessibilityLabel={said}>
      <Text size={15} weight="bold" accessible={false}>
        {word}
      </Text>
      <Text
        size={15}
        weight="semibold"
        accessible={false}
        style={[styles.secondary, styles.figures]}
      >
        {` · ${numberFormat(currentLocale()).format(count)}`}
      </Text>
    </View>
  );
}

export function WhoReached({
  view,
  noRecipientsLeft,
  sending = false,
  head,
  headRef,
  filterRef,
  status,
  rows,
  timeOf,
  timeZone,
  refFor,
  actions,
  onFilter,
  onShowNotReached,
  onResend,
  closed,
  credits,
  foot,
  bottom,
  gutter,
}: {
  view: WhoView;
  noRecipientsLeft: boolean;
  /** While the message reads as Sending…, the heading says so far. */
  sending?: boolean;
  head: ReactNode;
  headRef: Ref<TextHandle>;
  filterRef: Ref<ViewInstance>;
  status: string | null;
  rows: (guestId: string, group: WhoGroup) => RowState;
  timeOf: (at: string) => string;
  timeZone: string;
  refFor: RefFor;
  actions: RowActions;
  onFilter: () => void;
  onShowNotReached: () => void;
  onResend: () => void;
  closed: string | null;
  credits: Credits;
  /** Above the resend: Soirely's stop and its refusal. */
  foot: ReactNode;
  bottom: number;
  gutter: number;
}) {
  const { t } = useTranslation();
  const title = noRecipientsLeft
    ? t('eventMessages.noRecipientsLeft')
    : t(sending ? 'eventMessages.reachedSoFar' : 'eventMessages.reached', {
        count: view.reached,
        total: view.of,
      });
  const line = sumLine(t, view, currentLocale());
  const listHead = showHead(t, view, currentLocale());
  const empty = view.sections.length === 0 ? EMPTY_SHOW[view.show] : undefined;
  const legend = [
    {
      key: 'reached' as const,
      mark: 'delivered' as const,
      held: false,
      count: view.reached,
    },
    ...view.parts,
  ].map((part) => ({ ...part, word: showWord(t, part.key) }));

  return (
    <View style={styles.fill} testID="messages.reached">
      <ScrollView
        style={styles.fill}
        contentContainerStyle={[styles.scroll, { paddingHorizontal: gutter }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {head}
        {!noRecipientsLeft && status != null && (
          <ReadOut words={status} style={styles.status} testID="messages.reached.status">
            <Glyph name="info" size={15} ink={tokens.colorInkSecondary} weight={2.2} />
            <Text size={14} weight="medium" wholeLines={1.4} style={styles.grow}>
              {status}
            </Text>
          </ReadOut>
        )}
        <View style={styles.sum}>
          <Text
            ref={noRecipientsLeft ? headRef : undefined}
            size={22}
            weight="bold"
            accessibilityRole="header"
            wholeLines={1.2}
            style={styles.figures}
          >
            {title}
          </Text>
          {!noRecipientsLeft && (
            <>
              {line !== '' && (
                <Text
                  size={14}
                  weight="medium"
                  wholeLines={1.4}
                  style={[styles.secondary, styles.figures]}
                >
                  {line}
                </Text>
              )}
              <ReachBar
                parts={legend.filter((part) => part.count > 0)}
                of={view.of}
                height={10}
                label={title}
              />
              <Legend parts={legend.filter((part) => part.count > 0)} />
            </>
          )}
        </View>
        {!noRecipientsLeft && (
          <View>
            <View style={styles.headRow}>
              <Text
                ref={headRef}
                size={18}
                weight="bold"
                accessibilityRole="header"
                style={[styles.grow, styles.figures]}
              >
                {listHead}
              </Text>
              <TextAction
                ref={filterRef}
                label={t('eventMessages.who.filter')}
                accessibilityLabel={`${t('eventMessages.who.filter')}, ${listHead}`}
                after="down"
                onPress={onFilter}
                testID="messages.reached.filter"
              />
            </View>
            {empty != null && (
              <View style={styles.empty}>
                <Text size={15} weight="medium" wholeLines={1.4} style={styles.secondary}>
                  {t(empty)}
                </Text>
                {view.show !== 'notReached' && (
                  <TextAction
                    label={t('eventMessages.who.showNotReached')}
                    onPress={onShowNotReached}
                    testID="messages.reached.showNotReached"
                  />
                )}
              </View>
            )}
            {view.sections.map((section) => (
              <View key={section.group} style={styles.group}>
                <GroupHead word={showWord(t, section.group)} count={section.people.length} />
                {section.people.map((person, index) => (
                  <View key={person.guestId}>
                    {index > 0 && <View style={styles.hairline} />}
                    <Person
                      person={person}
                      state={rows(person.guestId, section.group)}
                      closed={closed}
                      credits={credits}
                      timeOf={timeOf}
                      timeZone={timeZone}
                      refFor={refFor}
                      actions={actions}
                    />
                  </View>
                ))}
              </View>
            ))}
          </View>
        )}
      </ScrollView>
      {!noRecipientsLeft && view.resend > 0 && (
        <View style={[styles.foot, { paddingBottom: bottom, paddingHorizontal: gutter }]}>
          {closed != null && <WhyNot words={closed} />}
          {foot}
          <BigButton
            ref={refFor('resend')}
            label={t('eventMessages.who.resend', { count: view.resend })}
            onPress={onResend}
            why={closed}
            testID="messages.resend"
          />
        </View>
      )}
    </View>
  );
}

function SheetHead({
  title,
  close,
  onClose,
}: {
  title: string;
  close: string;
  onClose: () => void;
}) {
  return (
    <View style={styles.sheetHead}>
      <Text
        size={22}
        weight="bold"
        accessibilityRole="header"
        style={[styles.grow, styles.sheetTitle]}
      >
        {title}
      </Text>
      <Pressable
        onPress={onClose}
        style={({ pressed }) => [styles.close, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={close}
        testID="messages.filter.close"
      >
        <Glyph name="x" size={18} ink={tokens.colorInk} weight={2.4} />
      </Pressable>
    </View>
  );
}

/** Filter on Who it reached, as a radio group with each count: a sheet on the phone, a 360 popover under Filter on the iPad. */
export function FilterPicker({
  open,
  items,
  on,
  phone,
  at,
  opener,
  onChoose,
  onClose,
}: {
  open: boolean;
  items: readonly { key: Show; count: number }[];
  on: Show;
  phone: boolean;
  at: Anchor | null;
  opener: RefObject<ScreenReaderTarget | null>;
  onChoose: (show: Show) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const picked = useRef<ViewInstance>(null);
  const figure = numberFormat(currentLocale());
  const close = t('eventMessages.who.closeFilter');

  useEffect(() => {
    if (!open) return undefined;
    const later = setTimeout(() => moveScreenReaderFocus(picked.current), 600);

    return () => clearTimeout(later);
  }, [open]);

  const body = (
    <View style={phone ? styles.sheetBody : styles.menuBody}>
      <SheetHead title={t('eventMessages.who.filter')} close={close} onClose={onClose} />
      <View accessibilityRole="radiogroup">
        {items.map((item) => {
          const word = showWord(t, item.key);

          return (
            <Row
              key={item.key}
              ref={item.key === on ? picked : undefined}
              title={word}
              lead={<RadioMark on={item.key === on} />}
              value={figure.format(item.count)}
              accent={item.key === on}
              pad={tokens.spaceSm}
              onPress={() => onChoose(item.key)}
              accessibilityRole="radio"
              accessibilityState={{ checked: item.key === on }}
              accessibilityLabel={`${word}, ${figure.format(item.count)}`}
              testID={`messages.filter.${item.key}`}
            />
          );
        })}
      </View>
    </View>
  );

  if (phone)
    return (
      <Sheet
        open={open}
        onClose={onClose}
        scrimLabel={close}
        opener={opener}
        testID="messages.filterSheet"
      >
        {body}
      </Sheet>
    );

  return (
    <AnchoredMenu
      at={open ? at : null}
      onClose={onClose}
      opener={opener}
      width={360}
      align="end"
      testID="messages.filterPopover"
    >
      {body}
    </AnchoredMenu>
  );
}

/** Fix email address, Add an email address and Add a phone number: a focused Cancel and Save screen; Save waits for an address, and nothing is sent. */
export function ContactEdit({
  open,
  fix,
  name,
  was,
  saving,
  wrong,
  errorAttempt,
  failed,
  opener,
  onCancel,
  onSave,
}: {
  open: boolean;
  fix: AddressFix;
  name: string;
  was: { address: string; bounced: boolean } | null;
  saving: boolean;
  wrong: boolean;
  errorAttempt?: unknown;
  failed: boolean;
  opener: RefObject<ScreenReaderTarget | null>;
  onCancel: () => void;
  onSave: (typed: string) => void;
}) {
  const { t } = useTranslation();
  const start = fix === 'fixEmail' ? (was?.address ?? '') : '';
  const typed = useRef(start);
  const [any, setAny] = useState(start.trim() !== '');
  const field = useRef<TextInputInstance>(null);
  const phone = fix === 'addPhone';
  const label = t(phone ? 'eventMessages.mobileNumber' : 'eventMessages.emailAddress');
  const save = () => onSave(typed.current);

  useEffect(() => {
    if (wrong) focusChecked(field);
  }, [wrong]);

  return (
    <FocusedScreen
      open={open}
      title={label}
      verb={{
        label: t('eventMessages.save'),
        on: any && !saving,
        onPress: save,
        testID: 'messages.fix.save',
      }}
      waits={saving}
      onCancel={onCancel}
      cancelTestID="messages.fix.cancel"
      opener={opener}
      testID="messages.fix"
    >
      <Text size={17} weight="bold" wholeLines={1.3}>
        {name}
      </Text>
      {failed && (
        <ReadOutAlertLine
          text={t('eventMessages.who.fixNotSaved', { name })}
          testID="messages.fix.failed"
        />
      )}
      <EventField
        label={label}
        errorAttempt={errorAttempt}
        error={
          wrong ? t(phone ? 'eventMessages.who.phoneShape' : 'eventMessages.who.emailShape') : null
        }
        help={
          fix === 'fixEmail' && was != null
            ? t(was.bounced ? 'eventMessages.who.wasBounced' : 'eventMessages.who.wasAddress', {
                address: was.address,
              })
            : undefined
        }
      >
        <TextField
          ref={field}
          defaultValue={start}
          onChangeText={(text) => {
            typed.current = text;
            setAny(text.trim() !== '');
          }}
          wrong={wrong}
          autoFocus
          keyboardType={phone ? 'phone-pad' : 'email-address'}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          autoComplete={phone ? 'tel' : 'email'}
          textContentType={phone ? 'telephoneNumber' : 'emailAddress'}
          returnKeyType="done"
          onSubmitEditing={save}
          submitBehavior="submit"
          cursorColor={tokens.colorInk}
          selectionColor={tokens.colorInk}
          accessibilityLabel={label}
          testID="messages.fix.field"
        />
      </EventField>
    </FocusedScreen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  figures: { fontVariant: ['tabular-nums'] },
  scroll: { gap: tokens.spaceXl, paddingBottom: tokens.space3xl },
  sum: { gap: tokens.spaceSm },
  headRow: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
  },
  person: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceLg,
    paddingVertical: tokens.spaceLg,
  },
  lines: { gap: tokens.spaceXs, marginTop: tokens.spaceXs },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  words: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', columnGap: tokens.spaceXxs },
  roomy: { flexGrow: 1 },
  under: { width: '100%' },
  reachLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  markAt: { paddingTop: tokens.spaceHair },
  updated: { marginTop: tokens.spaceSm },
  fixes: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: tokens.spaceXxl,
    marginTop: tokens.spaceHair,
  },
  hairline: { height: 1, marginLeft: 52, backgroundColor: tokens.colorBorder },
  foot: { paddingTop: tokens.spaceLg, gap: tokens.spaceSm, backgroundColor: tokens.colorCard },
  onAccent: { color: tokens.colorInkOnDark },
  pressed: { opacity: tokens.opacityPressed },
  again: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: tokens.spaceXl,
    marginTop: tokens.spaceSm,
  },
  empty: { alignItems: 'flex-start', gap: tokens.spaceXs, paddingVertical: tokens.spaceLg },
  trying: { gap: tokens.spaceXs, marginTop: tokens.spaceSm },
  tryingWords: { gap: tokens.spaceXxs },
  againOff: { backgroundColor: tokens.colorInsetBorder },
  againPill: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingHorizontal: tokens.spaceXl,
    borderRadius: 22,
    backgroundColor: tokens.colorAccent,
  },
  big: {
    minHeight: tokens.sizeHitPhonePrimary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 22,
    paddingVertical: tokens.spaceXs,
    borderRadius: tokens.space3xl,
    backgroundColor: tokens.colorAccent,
  },
  bigOff: { backgroundColor: tokens.colorInsetBorder },
  group: { paddingBottom: tokens.spaceLg },
  groupHead: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingBottom: tokens.spaceXxs,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorBorder,
  },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: tokens.spaceXs },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs },
  status: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceSm,
    paddingVertical: tokens.spaceMd,
    paddingHorizontal: tokens.spaceLg,
    borderRadius: 14,
    backgroundColor: tokens.colorInset,
  },
  sheetHead: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
  },
  sheetTitle: { letterSpacing: 22 * -0.015 },
  close: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    borderRadius: tokens.sizeHit / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorInset,
  },
  sheetBody: {
    gap: tokens.spaceLg,
    paddingTop: tokens.spaceXl,
    paddingHorizontal: tokens.spaceXxl,
    paddingBottom: tokens.spaceXl,
  },
  menuBody: {
    gap: tokens.spaceMd,
    paddingTop: tokens.spaceMd,
    paddingHorizontal: tokens.spaceXl,
    paddingBottom: tokens.spaceSm,
  },
});
