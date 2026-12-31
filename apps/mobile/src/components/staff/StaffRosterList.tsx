import {
  ApiError,
  type BriefingTextScope,
  type StaffEntry,
  type StaffShift,
  type StaffTextCheck as TextCheck,
  type StaffTextResult,
  realtimeTopic,
} from '@soirely/api-client';
import type { TFunction } from 'i18next';
import { router, useFocusEffect } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { api } from '../../api.ts';
import { followReadingAgain } from '../../followTopic.ts';
import { dateLocale } from '../../i18n/index.ts';
import { rosterLines } from '../../kit/cantMakeIt.ts';
import { BRIEFING_WORDS, noteOf } from '../../kit/staffBriefing.ts';
import { staffSendState } from '../../kit/staffNotices.ts';
import {
  briefingDue,
  endsSentence,
  staffLinkTextSummary,
  cannotBeReached,
  noticeClock,
  noticeLines,
  roleHolds,
  sendsAgain,
  staffTimes,
} from '@soirely/domain';
import { linkWord, rowLine } from '../../kit/staffRoster.ts';
import { owedCount, resultLines, rowLinkWord } from '../../kit/staffText.ts';
import { briefingDock } from '../../layout/briefingDock.ts';
import { useLayout } from '../../layout/useLayout.ts';
import { useSignedIn } from '../../signedIn.ts';
import { tokens } from '../../theme/tokens.ts';
import { SecondaryButton } from '../Buttons.tsx';
import { Spinner } from '../CalendarControls.tsx';
import { Glyph } from '../Glyph.tsx';
import { Notice } from '../Notice.tsx';
import { readOut } from '../ReadOut.tsx';
import { Sheet } from '../Sheet.tsx';
import { Skeleton } from '../Skeleton.tsx';
import { HeadCount, Row, RowList, SectionHead } from '../SummaryRows.tsx';
import { Text } from '../Text.tsx';
import { moveScreenReaderFocus } from '../screenReaderFocus.ts';
import {
  StopRefusalLine,
  refusedByStop,
  useMessagesStop,
  useStopRefusal,
} from '../MessagesStop.tsx';
import { BriefWord, BriefingCard } from './BriefingCard.tsx';
import {
  CopiedTrail,
  CopyActs,
  CopyOutcomeLines,
  copyTrail,
  offersCopy,
  useBriefingCopy,
} from './BriefingCopy.tsx';
import { BriefingPanel, type BriefingSide } from './BriefingPanel.tsx';
import { NoticeLines, ReminderCard, UnreachableMark, useStaffReminder } from './StaffNotices.tsx';
import { LinkMark } from './StaffParts.tsx';
import { StaffTextCheck } from './StaffTextCheck.tsx';
import { StaffingErased } from './StaffingErased.tsx';
import { openedFrom } from './openedEntry.ts';

/** Under the AC's ten seconds from a change on the web, while no line to the hub is open. */
const READ_AGAIN_MS = 5_000;
const BACK_FOCUS_MS = 350;

type Seen =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | {
      kind: 'shown';
      staff: StaffEntry[];
      shifts: StaffShift[];
      rules: string | null;
      erased: boolean;
    };

type EventHours = { startsAt: string; endsAt: string; timeZone: string };

/** The roster, with the house rules the briefing shows. */
async function readRoster(eventId: string) {
  const { staff, shifts, rules, erased = false } = await api.staffPlan(eventId);
  return { staff, shifts, rules, erased };
}

/** The event's Staff in the app (sc-77903, sc-77904), as /demo/events/evt-wed-4?area=staff draws it: the briefing and the reminder above the roster on every layout (sc-138190), the roster to read, in the API's roster order, each person opening their own link, and Text links to {n} at its head. */
export function StaffRosterList({
  eventId,
  when,
  manages,
  eventFinished,
  reloadEvent,
  entries,
  tell,
}: {
  eventId: string;
  /** The event's own days and zone, which every time on a notice line is read in. */
  when: EventHours;
  manages: boolean;
  eventFinished: boolean;
  reloadEvent: () => void;
  /** Hours and Who's here: after the briefing card where it shows, and above the Roster heading in every state. */
  entries: ReactNode;
  tell: (words: string | null) => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  const { kind, height } = useLayout();
  const phone = kind === 'phone';
  const dock = briefingDock(kind, height);
  const clock = noticeClock(when, locale);
  const [side, setSide] = useState<BriefingSide | null>(null);
  const copyOpener = useRef<ViewInstance | null>(null);
  const rulesOpener = useRef<ViewInstance | null>(null);
  const previewOpener = useRef<ViewInstance | null>(null);
  const [seen, setSeen] = useState<Seen>({ kind: 'loading' });
  const staff = seen.kind === 'shown' ? seen.staff : null;
  const reminder = useStaffReminder(eventId, staff);
  const [openedFinished] = useState(eventFinished);
  const [refusedAsFinished, setRefusedAsFinished] = useState(false);
  const { finished, acts, over } = staffSendState({
    manages,
    eventFinished,
    concluded: reminder.card?.concluded,
    refused: refusedAsFinished,
    openedFinished,
  });
  const [answer, setAnswer] = useState(0);
  const [round, setRound] = useState(0);
  const ticket = useRef(0);
  const held = useRef<StaffEntry[] | null>(null);
  const rows = useRef(new Map<string, ViewInstance>());
  const head = useRef<ViewInstance | null>(null);
  const opened = useRef<string | null>(null);
  const copying = useBriefingCopy(eventId, took);
  const { organisation } = useSignedIn();
  const bulkOpener = useRef<ViewInstance | null>(null);
  const [bulkCheck, setBulkCheck] = useState<TextCheck | null>(null);
  const [bulkBusy, setBulkBusy] = useState<'check' | 'text' | null>(null);
  const [bulkFailed, setBulkFailed] = useState(false);
  const sendOpener = useRef<ViewInstance | null>(null);
  const changedOpener = useRef<ViewInstance | null>(null);
  const againOpener = useRef<ViewInstance | null>(null);
  const againButtons = useRef(new Map<string, ViewInstance>());
  const [brief, setBrief] = useState<{
    scope: BriefingTextScope | StaffEntry;
    check: TextCheck | null;
  } | null>(null);
  const [briefBusy, setBriefBusy] = useState<'check' | 'text' | null>(null);
  const [briefFailed, setBriefFailed] = useState(false);
  const [costFailed, setCostFailed] = useState(false);
  const [briefResult, setBriefResult] = useState<{ lines: string[]; held: string[] } | null>(null);
  const stop = useMessagesStop();
  const stopRefusal = useStopRefusal('copyWorks');
  const [stopped, setStopped] = useState<{ at: string; press: number } | null>(null);

  const read = useCallback(() => {
    const mine = ++ticket.current;
    readRoster(eventId).then(
      ({ staff, shifts, rules, erased }) => {
        if (mine !== ticket.current) return;
        held.current = staff;
        setSeen({ kind: 'shown', staff, shifts, rules, erased });
      },
      () => {
        if (mine !== ticket.current || held.current != null) return;
        setSeen({ kind: 'failed' });
      },
    );
  }, [eventId, setSeen]);

  useEffect(() => {
    if (finished && !openedFinished) read();
  }, [finished, openedFinished, read]);

  useEffect(() => {
    if (finished && !eventFinished) reloadEvent();
  }, [finished, eventFinished, reloadEvent]);

  useEffect(() => {
    read();

    return followReadingAgain(
      realtimeTopic('EventStaff', eventId),
      () => api.staffSubscription(eventId),
      read,
      READ_AGAIN_MS,
    );
  }, [eventId, read, round]);

  useFocusEffect(
    useCallback(() => {
      const id = opened.current;
      if (id == null) return undefined;
      opened.current = null;
      read();
      const timer = setTimeout(
        () => moveScreenReaderFocus(rows.current.get(id) ?? head.current),
        BACK_FOCUS_MS,
      );

      return () => clearTimeout(timer);
    }, [read]),
  );

  function open(entry: StaffEntry): void {
    opened.current = entry.id;
    openedFrom(eventId, entry);
    router.push({ pathname: '/events/[id]/staff-link', params: { id: eventId, person: entry.id } });
  }

  function took(entry: StaffEntry): void {
    setSeen((was) =>
      was.kind !== 'shown'
        ? was
        : { ...was, staff: was.staff.map((one) => (one.id === entry.id ? entry : one)) },
    );
    if (held.current != null)
      held.current = held.current.map((one) => (one.id === entry.id ? entry : one));
  }

  function tookAll(staff: StaffEntry[]): void {
    ++ticket.current;
    held.current = staff;
    setSeen((was) => (was.kind === 'shown' ? { ...was, staff } : was));
  }

  function said(words: string): void {
    tell(words);
    readOut(words);
  }

  function finishAfterRefusal(): void {
    setBrief(null);
    setBulkCheck(null);
    setRefusedAsFinished(true);
    reminder.read();
  }

  /** The staffing was erased while this was open: any check closes and the roster reads again. */
  function erasedMeanwhile(error: unknown): boolean {
    if (!(error instanceof ApiError && error.is('staffing_erased'))) return false;
    setBrief(null);
    setBulkCheck(null);
    read();

    return true;
  }

  /** Where the stop refused a send: `bulk`, a briefing scope, or `row.{id}` for one person's Send again. */
  function refuse(at: string): void {
    setStopped((was) => ({ at, press: (was?.press ?? 0) + 1 }));
  }

  const stopAt = (scope: BriefingTextScope | StaffEntry) =>
    typeof scope === 'string' ? scope : `row.${scope.id}`;

  const refusedAt = (at: string, testID: string) =>
    stopped?.at === at ? (
      <StopRefusalLine refusal={stopRefusal} press={stopped.press} testID={testID} />
    ) : null;

  async function askBulk(): Promise<void> {
    if (!acts || bulkBusy != null) return;
    if (stop != null) {
      refuse('bulk');
      return;
    }
    setBulkBusy('check');
    try {
      const check = await api.checkStaffLinkTexts(eventId);
      setBulkFailed(false);
      if (check.people > 0) setBulkCheck(check);
      else if (check.unpriced > 0) tookAll((await api.textStaffLinks(eventId, null, true)).staff);
      else read();
    } catch (error) {
      if (erasedMeanwhile(error)) return;
      if (concluded(error)) {
        finishAfterRefusal();
        return;
      }
      if (refusedByStop(error)) refuse('bulk');
      else said(t('staffLink.notIssued'));
      read();
    } finally {
      setBulkBusy(null);
    }
  }

  async function textAll(): Promise<void> {
    if (!acts || bulkBusy != null) return;
    setBulkBusy('text');
    setBulkFailed(false);
    try {
      const answer = await api.textStaffLinks(eventId, bulkCheck?.rates);
      tookAll(answer.staff);
      setBulkCheck(null);
      const lines = resultLines(t, answer.result);
      if (lines.length > 0) said(lines.join(' '));
    } catch (error) {
      if (erasedMeanwhile(error)) return;
      if (concluded(error)) {
        finishAfterRefusal();
        return;
      }
      if (refusedByStop(error)) {
        setBulkCheck(null);
        refuse('bulk');
        return;
      }
      setBulkFailed(true);
      readOut(t('staffLink.notIssued'));
    } finally {
      setBulkBusy(null);
    }
  }

  /** Only people no text can be priced for are left: nothing goes, and their rows come back saying why. */
  async function recordUnpriced(scope: BriefingTextScope | StaffEntry): Promise<void> {
    if (typeof scope === 'string')
      tookAll((await api.sendBriefingTexts(eventId, scope, null, true)).staff);
    else took((await api.sendBriefingTextAgain(eventId, scope.id, null, true)).staff);
  }

  async function askBrief(scope: BriefingTextScope | StaffEntry): Promise<void> {
    if (!acts || briefBusy != null) return;
    if (stop != null) {
      refuse(stopAt(scope));
      return;
    }
    setBriefResult(null);
    if (typeof scope !== 'string') againOpener.current = againButtons.current.get(scope.id) ?? null;
    setBriefBusy('check');
    setCostFailed(false);
    setBrief({ scope, check: null });
    try {
      const check =
        typeof scope === 'string'
          ? await api.checkBriefingTexts(eventId, scope)
          : await api.checkBriefingTextAgain(eventId, scope.id);
      setBriefFailed(false);
      if (check.people > 0) setBrief({ scope, check });
      else {
        if (check.unpriced > 0) await recordUnpriced(scope);
        else read();
        setBrief(null);
      }
    } catch (error) {
      if (erasedMeanwhile(error)) return;
      if (refusedByStop(error)) {
        setBrief(null);
        refuse(stopAt(scope));
        return;
      }
      if (concluded(error)) {
        finishAfterRefusal();
        return;
      }
      setCostFailed(true);
    } finally {
      setBriefBusy(null);
    }
  }

  async function sendBrief(): Promise<void> {
    if (!acts || brief == null || briefBusy != null) return;
    setBriefBusy('text');
    setBriefFailed(false);
    try {
      const { scope } = brief;
      let result: StaffTextResult;
      let heldIds: string[];
      if (typeof scope === 'string') {
        const answer = await api.sendBriefingTexts(eventId, scope, brief.check?.rates);
        tookAll(answer.staff);
        result = answer.result;
        heldIds = answer.heldPeople.map(({ id }) => id);
      } else {
        const answer = await api.sendBriefingTextAgain(eventId, scope.id, brief.check?.rates);
        took(answer.staff);
        result = answer.result;
        heldIds = answer.heldPeople.map(({ id }) => id);
      }
      setBrief(null);
      const lines = briefLines(t, result);
      setBriefResult({ lines, held: heldIds });
      if (lines.length > 0) readOut(lines.join(' '));
    } catch (error) {
      if (erasedMeanwhile(error)) return;
      if (refusedByStop(error)) {
        setBrief(null);
        refuse(stopAt(brief.scope));
        return;
      }
      if (concluded(error)) {
        finishAfterRefusal();
        return;
      }
      setBriefFailed(true);
      readOut(t('briefing.sendFailed'));
    } finally {
      setBriefBusy(null);
    }
  }

  function closeSide(): void {
    const was = side?.kind;
    setSide(null);
    const back = was === 'copy' ? copyOpener : was === 'preview' ? previewOpener : rulesOpener;
    setTimeout(() => moveScreenReaderFocus(back.current ?? head.current), BACK_FOCUS_MS);
  }

  const counted = staff != null && staff.length > 0;
  const people = counted ? t('staffRoster.people', { count: staff.length }) : null;
  const owed = staff == null ? 0 : owedCount(staff);
  const summary = acts && staff != null && owed === 0 ? staffLinkTextSummary(staff) : null;

  let body;
  if (seen.kind === 'loading')
    body = <Skeleton shape="rows" rowHeight={64} rows={6} words={t('staffRoster.loading')} />;
  else if (seen.kind === 'failed')
    body = (
      <View style={styles.failed} testID="staff.failed">
        <Notice
          tone="broken"
          mark={tokens.marks.broken.glyph}
          body={t('staffRoster.failed')}
          answer={answer}
        />
        <SecondaryButton
          label={t('staffRoster.tryAgain')}
          onPress={() => {
            setAnswer((n) => n + 1);
            setSeen({ kind: 'loading' });
            setRound((n) => n + 1);
          }}
          testID="staff.retry"
        />
      </View>
    );
  else if (seen.erased) body = <StaffingErased hoursOf={eventId} testID="staff.staffingErased" />;
  else if (seen.staff.length === 0)
    body = (
      <View style={styles.empty} testID="staff.empty">
        <Text size={17} weight="semibold" accessibilityRole="header">
          {t('staffRoster.empty')}
        </Text>
        <Text size={15} weight="medium" style={styles.secondary}>
          {t('staffRoster.emptyLine')}
        </Text>
      </View>
    );
  else {
    const rosterClock = staffTimes(when, seen.shifts, locale);
    body = (
      <>
        {!manages && (
          <View style={styles.lock} testID="staff.readOnly">
            <Glyph name="lock" size={16} ink={tokens.colorInkSecondary} />
            <Text size={15} weight="medium" style={[styles.secondary, styles.shrink]}>
              {t('staffRoster.lock')}
            </Text>
          </View>
        )}
        <RowList
          items={seen.staff.map((entry) => {
            const note = noteOf(entry, t, finished);
            const word = rowLinkWord(
              t,
              linkWord(t, entry.link),
              entry,
              locale,
              phone ? note?.kind : undefined,
            );
            const line = rowLine(t, entry, rosterClock);
            const changed = entry.briefing === 'changed';
            const trail = changed ? copyTrail(t, entry.briefingCopy, locale) : null;
            const unreachable = cannotBeReached(entry);
            const briefingWord = unreachable
              ? t('notices.unreachable')
              : t(BRIEFING_WORDS[entry.briefing]);
            const statuses = phone
              ? t('staffRoster.rowBriefingStatuses', { link: word, briefing: briefingWord })
              : [word, briefingWord].join('. ');
            const cants = rosterLines(t, entry.job?.name ?? null, entry.shifts, locale);
            const lines = [
              ...cants.map((words) => ({ mark: 'cant' as const, words })),
              ...noticeLines(entry, finished, clock, t),
            ];
            const status = [
              statuses,
              ...(note == null ? [] : [note.line]),
              ...lines.map((one) => one.words),
            ].join('. ');
            const notice = status.trimEnd();

            return {
              key: entry.id,
              row: (
                <View>
                  <Row
                    ref={(view: ViewInstance | null) => {
                      if (view == null) rows.current.delete(entry.id);
                      else rows.current.set(entry.id, view);
                    }}
                    title={entry.fullName}
                    line={line}
                    below={
                      <>
                        {cants.length > 0 && <CantChip />}
                        <View style={styles.status}>
                          <LinkMark link={entry.link} side={14} />
                          <Text
                            size={14}
                            weight="semibold"
                            accessible={false}
                            style={[styles.shrink, entry.link === 'no_mobile' && styles.attention]}
                          >
                            {word}
                          </Text>
                        </View>
                        <View style={styles.status} testID={`staff.briefing.${entry.id}`}>
                          {unreachable ? (
                            <>
                              <UnreachableMark side={14} />
                              <Text
                                size={14}
                                weight="semibold"
                                accessible={false}
                                style={[styles.shrink, styles.attention]}
                              >
                                {t('notices.unreachable')}
                              </Text>
                            </>
                          ) : (
                            <BriefWord briefing={entry.briefing} />
                          )}
                        </View>
                        {note != null && (
                          <Text
                            size={14}
                            weight="medium"
                            accessible={false}
                            style={styles.secondary}
                            testID={`staff.briefing.${entry.id}.note`}
                          >
                            {note.line}
                          </Text>
                        )}
                        <NoticeLines person={entry.id} lines={lines} />
                        {trail != null && <CopiedTrail trail={trail} accessible={false} />}
                      </>
                    }
                    opens
                    onPress={() => open(entry)}
                    accessibilityLabel={t('staffRoster.rowLabel', {
                      name:
                        cants.length > 0
                          ? t('staffRoster.cantMakeItName', { name: entry.fullName })
                          : entry.fullName,
                      line,
                      status:
                        trail == null
                          ? status
                          : `${notice}${endsSentence(notice) ? ' ' : '. '}${trail.words}`,
                    })}
                    testID={`staff.row.${entry.id}`}
                  />
                  {changed && offersCopy(entry, acts, copying) && (
                    <View style={styles.rowButtons}>
                      {sendsAgain(entry) && (
                        <SecondaryButton
                          ref={(view: ViewInstance | null) => {
                            if (view == null) againButtons.current.delete(entry.id);
                            else againButtons.current.set(entry.id, view);
                          }}
                          label={t('briefing.sendAgain')}
                          accessibilityLabel={t('briefing.sendAgainFor', { name: entry.fullName })}
                          onPress={() => void askBrief(entry)}
                          off={briefBusy != null}
                          paired
                          testID={`staff.briefing.${entry.id}.again`}
                        />
                      )}
                      <CopyActs
                        one={entry}
                        state={copying}
                        copyTestID={`staff.briefing.${entry.id}.copy`}
                        markTestID={`staff.briefing.${entry.id}.mark`}
                      />
                    </View>
                  )}
                  {refusedAt(`row.${entry.id}`, `staff.briefing.${entry.id}.stop.refused`)}
                  {side?.kind !== 'copy' &&
                    (copying.held?.id === entry.id || (changed && copying.missed === entry.id)) && (
                      <View style={styles.rowActs}>
                        <CopyOutcomeLines one={entry} state={copying} />
                      </View>
                    )}
                </View>
              ),
            };
          })}
        />
        {!finished && (
          <Text size={14} style={styles.secondary} testID="staff.footnote">
            {t('notices.footnote')}
          </Text>
        )}
      </>
    );
  }

  const roster = (
    <View style={styles.head} testID="staff.roster">
      <View
        ref={head}
        accessible
        accessibilityRole="header"
        accessibilityLabel={
          people == null ? t('staffRoster.roster') : t('staffRoster.heading', { people })
        }
        testID="staff.heading"
      >
        <SectionHead
          title={t('staffRoster.roster')}
          right={people == null ? undefined : <HeadCount text={people} />}
        />
      </View>
      {acts && owed > 0 && (
        <View style={phone ? undefined : styles.bulkBeside} testID="staff.bulkHead">
          <SecondaryButton
            ref={bulkOpener}
            label={t('staffText.bulk', { count: owed })}
            off={bulkBusy === 'check'}
            onPress={() => void askBulk()}
            testID="staff.bulk"
          />
          {bulkBusy === 'check' && (
            <View style={styles.issuing} pointerEvents="none" testID="staff.bulk.spinner">
              <Spinner />
            </View>
          )}
        </View>
      )}
      {acts && owed > 0 && refusedAt('bulk', 'staff.stop.refused')}
      {summary != null && (
        <Text size={15} weight="medium" style={styles.secondary} testID={`staff.${summary}`}>
          {summary === 'pending' ? t('staffText.pending') : t('staffText.allSent')}
        </Text>
      )}
      {copying.over && side?.kind !== 'copy' && (
        <Text size={15} weight="semibold" style={styles.attention} testID="staff.briefing.over">
          {t('eventEnd.alreadyOver')}
        </Text>
      )}
      {body}
    </View>
  );

  const textCheck = (
    <StaffTextCheck
      check={bulkCheck}
      one={false}
      title={t('staffText.checkMany', { count: bulkCheck?.people ?? 0 })}
      goLabel={t('staffText.bulk', { count: bulkCheck?.people ?? 0 })}
      open={acts && bulkCheck != null}
      opener={bulkOpener}
      phone={phone}
      sending={bulkBusy === 'text'}
      failed={bulkFailed}
      billing={organisation != null && roleHolds(organisation, 'billing.manage')}
      event={organisation == null ? null : { id: eventId, organisationId: organisation.id }}
      onGo={() => void textAll()}
      onCancel={() => {
        setBulkCheck(null);
        setBulkFailed(false);
      }}
      testID="staff.check"
    />
  );

  if (seen.kind !== 'shown')
    return (
      <View style={styles.page}>
        {entries}
        {roster}
        {textCheck}
      </View>
    );

  if (seen.erased) return <View style={styles.page}>{roster}</View>;

  const reminderCard = (
    <ReminderCard
      eventId={eventId}
      reminder={reminder}
      finished={finished}
      manages={manages}
      billing={organisation != null && roleHolds(organisation, 'billing.manage')}
      organisationId={organisation?.id ?? null}
      over={over}
      onRefused={finishAfterRefusal}
    />
  );
  const card = (
    <BriefingCard
      people={seen.staff}
      acts={acts}
      manages={manages}
      timeZone={when.timeZone}
      openCopy={() => setSide({ kind: 'copy' })}
      openSend={(scope) => void askBrief(scope)}
      stopRefused={
        refusedAt('unsent', 'briefing.stop.refused') ??
        refusedAt('changed', 'briefing.stop.refused')
      }
      sending={briefBusy === 'check' && typeof brief?.scope === 'string' ? brief.scope : null}
      openSendRef={sendOpener}
      openChangedRef={changedOpener}
      result={
        finished || briefResult == null
          ? null
          : {
              lines: briefResult.lines,
              held: seen.staff
                .filter((one) => briefResult.held.includes(one.id))
                .map((one) => (
                  <View key={one.id} style={styles.heldRow} testID={`briefing.result.${one.id}`}>
                    <Text size={15} weight="semibold">
                      {one.fullName}
                    </Text>
                    {offersCopy(one, acts, copying) && (
                      <CopyActs
                        one={one}
                        state={copying}
                        copyTestID={`briefing.result.${one.id}.copy`}
                        markTestID={`briefing.result.${one.id}.mark`}
                      />
                    )}
                  </View>
                )),
            }
      }
      onDismiss={() => setBriefResult(null)}
      openRules={() => setSide({ kind: 'rules', editing: false })}
      openPreview={
        seen.staff.length === 0
          ? null
          : () =>
              setSide({
                kind: 'preview',
                id: (seen.staff.find((one) => one.shifts.length > 0) ?? seen.staff[0])!.id,
              })
      }
      openCopyRef={copyOpener}
      openRulesRef={rulesOpener}
      openPreviewRef={previewOpener}
    />
  );
  const panel =
    side == null ? null : (
      <BriefingPanel
        eventId={eventId}
        side={side}
        people={seen.staff}
        rules={seen.rules}
        acts={acts}
        onSide={setSide}
        copying={copying}
        onRules={(rules) => setSeen((was) => (was.kind === 'shown' ? { ...was, rules } : was))}
        onClose={closeSide}
        docked={dock.fills}
        phone={phone}
      />
    );

  const briefCheck = (
    <StaffTextCheck
      check={brief?.check ?? null}
      one={false}
      title={t('briefing.checkTitle')}
      goLabel={
        brief != null && typeof brief.scope !== 'string'
          ? t('briefing.sendAgain')
          : t(brief?.scope === 'changed' ? 'briefing.sendChanged' : 'briefing.sendAll', {
              count:
                brief?.check?.people ??
                briefingDue(seen.staff, brief?.scope === 'changed' ? 'changed' : 'unsent').length,
            })
      }
      open={acts && brief != null}
      countsStopped={false}
      perChannel
      cost={{
        failed: costFailed,
        working: t('briefing.working'),
        failedLine: t('briefing.costFailed'),
        onRetry: () => {
          if (brief != null) void askBrief(brief.scope);
        },
      }}
      opener={
        brief != null && typeof brief.scope !== 'string'
          ? againOpener
          : brief?.scope === 'changed'
            ? changedOpener
            : sendOpener
      }
      phone={phone}
      sending={briefBusy === 'text'}
      failed={briefFailed}
      failedLine={t('briefing.sendFailed')}
      checkLine={t('briefing.people', { count: brief?.check?.people ?? 0 })}
      billing={organisation != null && roleHolds(organisation, 'billing.manage')}
      event={organisation == null ? null : { id: eventId, organisationId: organisation.id }}
      onGo={() => void sendBrief()}
      onCopy={() => {
        setBrief(null);
        setBriefFailed(false);
        setCostFailed(false);
        setSide({ kind: 'copy' });
      }}
      onCancel={() => {
        setBrief(null);
        setBriefFailed(false);
        setCostFailed(false);
      }}
      testID="briefing.check"
    />
  );

  return (
    <View style={styles.page}>
      {card}
      {reminderCard}
      {entries}
      {roster}
      {textCheck}
      {briefCheck}
      <Sheet
        open={side != null}
        onClose={closeSide}
        scrimLabel={t('briefing.close')}
        opener={
          side?.kind === 'copy'
            ? copyOpener
            : side?.kind === 'preview'
              ? previewOpener
              : rulesOpener
        }
        docked={dock.docked}
        testID="briefing.dialog"
      >
        {phone ? (
          panel
        ) : (
          <View
            style={[
              styles.dialog,
              dock.fills ? styles.dialogDocked : { maxHeight: dock.maxHeight ?? undefined },
            ]}
          >
            {panel}
          </View>
        )}
      </Sheet>
    </View>
  );
}

function concluded(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'event_concluded';
}

/** The briefing send's result read out: who it went to, then each who was passed by, held or waits (sc-95657). */
function briefLines(t: TFunction, result: StaffTextResult): string[] {
  return [
    ...(result.sending > 0 ? [t('briefing.sentTo', { count: result.sending })] : []),
    ...resultLines(t, { ...result, sending: 0 }),
  ];
}

/** A person who marked a shift Can't make it (sc-112423): under the name, its slash and the word in the attention tint; a screen reader hears it beside the name. */
function CantChip() {
  const { t } = useTranslation();

  return (
    <View
      style={styles.cant}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="staff.row.cant"
    >
      <Glyph name="slash" size={14} ink={tokens.colorAttentionText} weight={2.4} />
      <Text size={13} weight="semibold" accessible={false} style={styles.attention}>
        {t('staffRoster.cantMakeIt')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  cant: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: tokens.spaceXs,
    minHeight: 24,
    paddingHorizontal: tokens.spaceSm,
    borderRadius: tokens.radiusPill,
    borderWidth: 1,
    borderColor: tokens.colorAttentionText,
    backgroundColor: tokens.colorAttentionTint,
  },
  page: { gap: tokens.spaceXl },
  dialog: { padding: tokens.space3xl, flexShrink: 1 },
  dialogDocked: { flex: 1 },
  head: { gap: tokens.spaceMd },
  bulkBeside: { alignSelf: 'flex-start' },
  issuing: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: tokens.spaceLg,
    justifyContent: 'center',
  },
  secondary: { color: tokens.colorInkSecondary },
  attention: { color: tokens.colorAttentionText },
  shrink: { flexShrink: 1 },
  heldRow: {
    gap: tokens.spaceXs,
    paddingTop: tokens.spaceMd,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  rowActs: {
    paddingHorizontal: tokens.spaceLg,
    paddingBottom: tokens.spaceMd,
  },
  rowButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spaceMd,
    paddingHorizontal: tokens.spaceLg,
    paddingBottom: tokens.spaceMd,
  },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingTop: tokens.spaceXs,
  },
  lock: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceSm,
    paddingBottom: tokens.spaceSm,
  },
  failed: { gap: tokens.spaceMd, alignItems: 'flex-start' },
  empty: {
    gap: tokens.spaceXxs,
    paddingVertical: 18,
    paddingHorizontal: tokens.spaceXxl,
    borderRadius: tokens.radiusCardLarge,
    backgroundColor: tokens.colorInset,
  },
});
