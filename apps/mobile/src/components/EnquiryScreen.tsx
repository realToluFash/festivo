import {
  ApiError,
  ENQUIRY_LOST_REASONS,
  type Enquiry,
  type EnquiryLostReason,
  type EnquiryNote,
  type Consultation,
  type ConsultationTold,
  type EnquiryPerson,
  type Membership,
} from '@soirely/api-client';
import {
  ENQUIRY_LOST_LINE_MOST,
  ENQUIRY_NOTE_MOST,
  cancelledByLost,
  enquiryLength,
  enquiryLostLine,
  enquiryLostLineTooLong,
  enquiryNoteProblem,
  formatPhone,
  isEventType,
  readerZoneOf,
} from '@soirely/domain';
import { type Href, Redirect, router } from 'expo-router';
import {
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, ScrollView, StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api } from '../api.ts';
import { dateLocale } from '../i18n/index.ts';
import { fieldRefusal, type FieldRefusal, useFieldRefusal } from '../kit/fieldRefusal.ts';
import { DESTINATION_HREF } from '../kit/appNav.ts';
import {
  BEST_WAY_KEYS,
  type DeleteAsking,
  ENQUIRIES_HREF,
  REASON_KEYS,
  SOURCE_KEYS,
  dayWords,
  deleteRefusal,
  enquiriesUnlocked,
  enquiryHref,
  markEnquiryDeleted,
  moneyWords,
  monthWords,
  noteWhen,
  personWords,
  shortDay,
  whatsAppUrl,
} from '../kit/enquiries.ts';
import {
  type FilledFromEnquiry,
  enquiryEventParts,
  filledFromEnquiry,
  staleChangeKey,
} from '../kit/enquiryEvent.ts';
import { eventHref } from '../kit/eventNav.ts';
import { useServerNow } from '../kit/serverNow.ts';
import { useAccessibilitySizes, useLayout } from '../layout/useLayout.ts';
import { useOffline } from '../offline.ts';
import { afterFailedLoad } from '../offlineLoad.ts';
import { useSignedIn } from '../signedIn.ts';
import { tokens } from '../theme/tokens.ts';
import { AppFrame } from './AppFrame.tsx';
import { SecondaryButton } from './Buttons.tsx';
import {
  CancelConsultationAsk,
  ConsultationForm,
  ConsultationsPart,
  ErasedConsultations,
  LeaderReadsNotice,
} from './EnquiryConsultations.tsx';
import { TellOffer, TellPanel } from './TellClient.tsx';
import { DeleteFoot, DeleteSheet, ErasedStatus, WarningNote, WonNote } from './EnquiryErased.tsx';
import { Fact, PagePart, StatusLine, StatusShape } from './EnquiryParts.tsx';
import { EnquiryFormScreen } from './EnquiryFormScreen.tsx';
import { EventsFailed } from './Events.tsx';
import { Choices, NoteBox, SelectBox } from './EventEdits.tsx';
import { EventNotice } from './EventNotice.tsx';
import { Field, FieldError, TextField } from './Field.tsx';
import { OverFrame } from './FrameOverlay.tsx';
import { type Picking, PickerLayer } from './MomentPick.tsx';
import { SheetBody, SheetLayer } from './FormLayers.tsx';
import { Glyph } from './Glyph.tsx';
import { type ListAndPageSpacing, ListAndPage, useListAndPageLayout } from './ListAndPage.tsx';
import { LIST_EDGES, LIST_GAP } from './listFrame.ts';
import { NewEventScreen } from './NewEvent.tsx';
import { Notice } from './Notice.tsx';
import { SETTLED_MS, ScreenScroll } from './Screen.tsx';
import { moveScreenReaderFocus } from './screenReaderFocus.ts';
import { Pair, Pill } from './SettingsParts.tsx';
import { LoadingBlock, PageToast, TextAction } from './Summary.tsx';
import { Text, type TextHandle } from './Text.tsx';
import { phoneTabBarClearance } from './TodayCover.tsx';
import { useSystemBack } from './useSystemBack.ts';

type Telling =
  { kind: 'tell'; id: string } | { kind: 'offer'; id: string; saved: ConsultationTold };

type Load =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'notFound' }
  | { kind: 'locked' }
  | { kind: 'loaded'; enquiry: Enquiry };

/** The counter shows once a note nears its limit. */
const NOTE_COUNTER_FROM = 4500;

/** An enquiry's page (sc-31226): how to reach them, the event, who has it, the notes, and Close as lost or Reopen. */
export function EnquiryScreen({
  id,
  saved,
  arrived,
}: {
  id: string;
  saved: boolean;
  arrived: { id: string; notice: string | null } | null;
}) {
  const { t } = useTranslation();
  const { kind } = useListAndPageLayout(SPACING, 'nothing');
  const insets = useSafeAreaInsets();
  const { organisation } = useSignedIn();
  const organisationId = organisation?.id;
  const unlocked = enquiriesUnlocked(organisation);
  const title = useRef<TextHandle>(null);
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [toast, setToast] = useState<string | null>(saved ? t('enquiries.saved') : null);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const { watch, stale } = useOffline({
    loaded: load.kind === 'loaded',
    reload,
    focusTitle: () => moveScreenReaderFocus(title.current),
  });

  useEffect(() => {
    if (organisationId == null || !unlocked) return;
    let live = true;

    watch(api.enquiry(organisationId, id)).then(
      (enquiry) => live && setLoad({ kind: 'loaded', enquiry }),
      (error: unknown) => {
        if (!live) return;
        if (error instanceof ApiError && error.is('plan_required')) setLoad({ kind: 'locked' });
        else if (error instanceof ApiError && error.status === 404) setLoad({ kind: 'notFound' });
        else setLoad((before) => afterFailedLoad(before, error, { kind: 'failed' }));
      },
    );

    return () => {
      live = false;
    };
  }, [organisationId, unlocked, id, attempt, watch]);

  if (organisation != null && (!unlocked || load.kind === 'locked'))
    return <Redirect href={DESTINATION_HREF.events} />;

  const toList = () =>
    router.canGoBack() ? router.back() : router.replace(ENQUIRIES_HREF as Href);
  const back = { label: t('enquiries.title'), onPress: toList, systemBack: true };
  const toastBottom =
    kind === 'phone'
      ? phoneTabBarClearance(insets.bottom) + tokens.spaceMd
      : Math.max(insets.bottom, tokens.spaceLg);
  const toastShown = toast != null && (
    <PageToast words={toast} onClose={() => setToast(null)} bottom={toastBottom} />
  );

  if (organisation == null || load.kind !== 'loaded') {
    const body =
      load.kind === 'failed' ? (
        <EventsFailed
          words={t('enquiries.page.failed')}
          onRetry={() => {
            setLoad({ kind: 'loading' });
            reload();
          }}
          testID="enquiry.failed"
        />
      ) : load.kind === 'notFound' ? (
        <View style={styles.stack} testID="enquiry.notFound">
          <Notice
            tone="quiet"
            mark={tokens.marks.info.glyph}
            title={t('enquiries.page.notFound')}
            body={t('enquiries.page.notFoundLine')}
            heading
          />
          <View style={styles.start}>
            <SecondaryButton
              label={t('enquiries.page.backToEnquiries')}
              onPress={() => router.replace(ENQUIRIES_HREF as Href)}
              testID="enquiry.backToEnquiries"
            />
          </View>
        </View>
      ) : (
        <LoadingBlock words={t('pending.loading')} />
      );

    const alone = load.kind === 'failed' || load.kind === 'notFound';

    return (
      <AppFrame
        current="events"
        top="scrolls"
        title={t('enquiries.title')}
        titleRef={title}
        offline={stale}
        back={alone ? { ...back, overTop: true, alone: true } : back}
        untitled={alone}
        listUnderTabs
      >
        <ListAndPage
          kind={kind}
          list={body}
          page={null}
          pageInFront={false}
          pageless
          pageKey=""
          back={{ label: t('enquiries.title'), onPress: toList, testID: 'enquiry.back' }}
          spacing={SPACING}
        />
      </AppFrame>
    );
  }

  return (
    <EnquiryLoaded
      organisation={organisation}
      enquiry={load.enquiry}
      arrived={
        arrived != null &&
        load.enquiry.consultations.some((one) => one.id === arrived.id && one.told != null)
          ? arrived
          : null
      }
      onEnquiry={(enquiry) => setLoad({ kind: 'loaded', enquiry })}
      onGone={() => setLoad({ kind: 'notFound' })}
      reload={reload}
      tell={setToast}
      toast={toastShown}
      stale={stale}
      titleRef={title}
      back={back}
      kind={kind}
    />
  );
}

function NotOpenNotice({
  words,
  titleRef,
}: {
  words: string;
  titleRef: RefObject<TextHandle | null>;
}) {
  const scroll = useContext(ScreenScroll);

  useEffect(() => {
    scroll?.ref.current?.scrollTo({ y: 0, animated: true });
    const focus = setTimeout(() => moveScreenReaderFocus(titleRef.current), SETTLED_MS);

    return () => clearTimeout(focus);
  }, [scroll, titleRef]);

  return <EventNotice tone="broken" words={words} />;
}

function EnquiryLoaded({
  organisation,
  enquiry,
  arrived,
  onEnquiry,
  onGone,
  reload,
  tell,
  toast,
  stale,
  titleRef,
  back,
  kind,
}: {
  organisation: Membership;
  enquiry: Enquiry;
  arrived: { id: string; notice: string | null } | null;
  onEnquiry: (enquiry: Enquiry) => void;
  onGone: () => void;
  reload: () => void;
  tell: (words: string) => void;
  toast: ReactNode;
  stale: ReturnType<typeof useOffline>['stale'];
  titleRef: RefObject<TextHandle | null>;
  back: { label: string; onPress: () => void; systemBack: boolean };
  kind: ReturnType<typeof useListAndPageLayout>['kind'];
}) {
  const { t } = useTranslation();
  const { kind: layout } = useLayout();
  const now = useServerNow();
  const locale = dateLocale();
  const [closing, setClosing] = useState(false);
  const [booking, setBooking] = useState<{ change: Consultation | null } | null>(null);
  const [picking, setPicking] = useState<Picking | null>(null);
  const [cancelling, setCancelling] = useState<Consultation | null>(null);
  const [telling, setTelling] = useState<Telling | null>(null);
  const zone = readerZoneOf(useSignedIn().account?.timezone);
  const [assigning, setAssigning] = useState(false);
  const [assignees, setAssignees] = useState<readonly EnquiryPerson[]>([]);
  const [editOpen, setEditOpen] = useState(false);
  const [edits, setEdits] = useState(0);
  const [refused, setRefused] = useState<string | null>(null);
  const [asking, setAsking] = useState<DeleteAsking | null>(null);
  const [raceEvent, setRaceEvent] = useState<Enquiry['event']>(null);
  const [making, setMaking] = useState<{ n: number; filled: FilledFromEnquiry } | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const editOpener = useRef<ViewInstance>(null);
  const createOpener = useRef<ViewInstance>(null);
  const parts = enquiryEventParts(enquiry);
  const wide = layout !== 'phone';
  const docked = layout === 'tabletLandscape';
  const inHead = !useAccessibilitySizes() && docked;
  const lost = enquiry.lost;
  const won = enquiry.status === 'won';
  const erased = enquiry.erasedAt != null;
  const status =
    lost != null
      ? t('enquiries.lostWithReason', { reason: t(REASON_KEYS[lost.reason]) })
      : enquiry.status === 'lost'
        ? t('enquiries.tabs.lost')
        : t(won ? 'enquiries.tabs.won' : 'enquiries.open');
  const mayEdit = enquiry.may.edit;

  const remove = (sendingSaid: () => Promise<void>) => {
    if (asking === 'deleting') return;
    if (stale != null) {
      setAsking('offline');
      return;
    }
    setAsking('deleting');
    api.deleteEnquiry(organisation.id, enquiry.id).then(
      async () => {
        await sendingSaid();
        markEnquiryDeleted();
        router.dismissTo(ENQUIRIES_HREF as Href);
      },
      async (error: unknown) => {
        const refusal = deleteRefusal(error);
        if (refusal === 'race') await sendingSaid();
        setAsking(refusal);
        if (refusal === 'race')
          api.enquiry(organisation.id, enquiry.id).then(
            (next) => setRaceEvent(next.event),
            () => undefined,
          );
      },
    );
  };
  const eventLink = (event: Enquiry['event'], testID: string) =>
    event != null && (
      <View style={styles.start}>
        <TextAction
          label={event.name}
          after="chevron"
          wraps
          onPress={() => {
            setAsking(null);
            router.push(eventHref(event.id));
          }}
          testID={testID}
        />
      </View>
    );
  const deleteSheet = asking != null && (
    <DeleteSheet
      asking={asking}
      body={
        erased
          ? t('enquiries.delete.bodyErased')
          : t('enquiries.delete.body', { client: enquiry.clientName ?? '' })
      }
      won={<WonNote after={eventLink(raceEvent, 'enquiry.delete.event')} />}
      onKeep={() => setAsking(null)}
      onDelete={remove}
      onCloseRace={() => {
        setAsking(null);
        setRaceEvent(null);
        reload();
      }}
    />
  );
  const deleteFoot = enquiry.may.delete && (
    <DeleteFoot erased={erased} onPress={() => setAsking('confirm')} />
  );

  const told =
    telling == null ? null : (enquiry.consultations.find((one) => one.id === telling.id) ?? null);
  const closePanel =
    booking != null
      ? () => setBooking(null)
      : telling != null && told != null
        ? () => setTelling(null)
        : closing
          ? () => setClosing(false)
          : null;
  useSystemBack(docked && !erased && closePanel != null, () => closePanel?.());

  if (erased)
    return (
      <ErasedEnquiry
        enquiry={enquiry}
        status={status}
        wide={wide}
        locale={locale}
        foot={deleteFoot}
        overlay={deleteSheet}
        toast={toast}
        stale={stale}
        titleRef={titleRef}
        back={back}
        kind={kind}
      />
    );

  /** What the API answers to a change: the enquiry as it now is; one gone from this viewer is not here. */
  const changed = async (change: Promise<Enquiry>, said?: string): Promise<boolean> => {
    try {
      onEnquiry(await change);
      if (said != null) tell(said);

      return true;
    } catch (error) {
      const answered =
        error instanceof ApiError && (error.status === 422 || error.is('enquiry_has_event'));
      if (error instanceof ApiError && error.status === 404) onGone();
      else if (!answered) tell(t('enquiries.page.notChanged'));
      throw error;
    }
  };
  const reloadSaying = (words: string) => {
    changed(api.enquiry(organisation.id, enquiry.id)).then(
      () => setRefused(words),
      () => undefined,
    );
  };
  const stayedWon = (error: unknown, change: 'reopen' | 'close'): boolean => {
    const key = staleChangeKey(error, change);
    if (key != null) reloadSaying(t(key));

    return key != null;
  };
  const createEvent = () => {
    setRefused(null);
    setMaking((was) => ({
      n: (was?.n ?? 0) + 1,
      filled: filledFromEnquiry(organisation, enquiry, (type) => t(`eventTypes.${type}`)),
    }));
    setNewOpen(true);
  };

  const openAssign = () => {
    setAssigning(true);
    api.enquiryAssignees(organisation.id).then(setAssignees, () => undefined);
  };

  const open = (url: string) => {
    Linking.openURL(url).catch(() => undefined);
  };
  const notGiven = (value: string | null) => ({
    value: value ?? t('enquiries.page.notGiven'),
    given: value != null,
  });
  const facts: [string, { value: string; given: boolean }][] = [
    [
      t('enquiries.form.eventType'),
      notGiven(
        enquiry.eventType != null && isEventType(enquiry.eventType)
          ? t(`eventTypes.${enquiry.eventType}`)
          : null,
      ),
    ],
    [
      t('enquiries.form.date'),
      {
        value: enquiry.date == null ? t('enquiries.noDate') : dayWords(enquiry.date, now, locale),
        given: enquiry.date != null,
      },
    ],
    [
      t('enquiries.form.guests'),
      notGiven(enquiry.guests == null ? null : enquiry.guests.toLocaleString(locale)),
    ],
    [t('enquiries.form.where'), notGiven(enquiry.where)],
    [
      t('enquiries.form.budget'),
      notGiven(enquiry.budget == null ? null : moneyWords(enquiry.budget, locale)),
    ],
    [
      t('enquiries.form.foundVia'),
      notGiven(enquiry.foundVia == null ? null : t(SOURCE_KEYS[enquiry.foundVia])),
    ],
  ];

  /** After a save, the offer to tell the client in place of the toast, while there is something to tell. */
  const offer = (next: Enquiry, id: string | undefined, saved: ConsultationTold, said: string) => {
    onEnquiry(next);
    if (next.consultations.some((one) => one.id === id && one.told != null) && id != null)
      setTelling({ kind: 'offer', id, saved });
    else tell(said);
  };

  const panel =
    booking != null ? (
      <ConsultationForm
        key={booking.change?.id ?? 'new'}
        organisationId={organisation.id}
        enquiry={enquiry}
        change={booking.change}
        onClose={() => setBooking(null)}
        onDone={(next) => {
          offer(
            next,
            booking.change?.id ??
              next.consultations.find(
                (one) => !enquiry.consultations.some((was) => was.id === one.id),
              )?.id,
            booking.change == null ? 'booked' : 'changed',
            booking.change == null
              ? t('enquiries.consultations.booked')
              : t('enquiries.consultations.changed'),
          );
          setBooking(null);
        }}
        onNotOpen={() => {
          setBooking(null);
          reloadSaying(t('enquiries.consultations.notOpen'));
        }}
        onPicking={setPicking}
      />
    ) : telling != null && told != null ? (
      telling.kind === 'tell' ? (
        <TellPanel
          key={told.id}
          organisationId={organisation.id}
          enquiry={enquiry}
          consultation={told}
          organisationName={organisation.name}
          phone={layout === 'phone'}
          onClose={() => setTelling(null)}
        />
      ) : (
        <TellOffer
          consultation={told}
          saved={telling.saved}
          client={enquiry.clientName ?? ''}
          zone={zone}
          onTell={() => setTelling({ kind: 'tell', id: told.id })}
          onDone={() => setTelling(null)}
        />
      )
    ) : (
      closing && (
        <CloseAsLost
          phone={layout === 'phone'}
          cancels={cancelledByLost(enquiry.consultations)}
          onKeep={() => setClosing(false)}
          onConfirm={async (reason, line) => {
            try {
              await changed(
                api.closeEnquiryAsLost(organisation.id, enquiry.id, reason, line),
                t('enquiries.closed'),
              );
            } catch (error) {
              if (!stayedWon(error, 'close')) throw error;
            }
            setClosing(false);
          }}
        />
      )
    );

  const picker = booking != null && picking != null && (
    <PickerLayer picking={picking} locale={dateLocale()} onClose={() => setPicking(null)} />
  );

  const createButton = (
    <Pill
      ref={createOpener}
      label={t('enquiries.event.create')}
      onPress={createEvent}
      height={inHead ? tokens.sizeHit : tokens.sizeHitPhonePrimary}
      full={!inHead}
      testID="enquiry.createEvent"
    />
  );

  const page = (
    <>
      {arrived?.notice != null && (
        <View style={styles.arrived}>
          <Glyph name="bell" size={18} ink={tokens.colorInk} weight={2.2} />
          <Text size={15} weight="medium" style={styles.grow}>
            {t('enquiries.tell.fromNotification', { words: arrived.notice })}
          </Text>
        </View>
      )}
      {refused != null && <NotOpenNotice words={refused} titleRef={titleRef} />}
      {parts.creates && !inHead && createButton}
      {parts.memberLine && (
        <View style={styles.memberLine} testID="enquiry.event.memberLine">
          <Glyph name="info" size={18} ink={tokens.colorInkSecondary} />
          <Text size={15} weight="medium" style={[styles.secondary, styles.grow]}>
            {t('enquiries.event.memberLine')}
          </Text>
        </View>
      )}
      {parts.eventDeleted && <EventNotice tone="quiet" words={t('enquiries.event.eventDeleted')} />}
      {parts.became != null && (
        <View style={styles.banner} testID="enquiry.won">
          <Text size={17} weight="bold" accessibilityRole="header">
            {t('enquiries.tabs.won')}
          </Text>
          <View style={styles.start}>
            <TextAction
              label={t('enquiries.event.became', { event: parts.became.name })}
              after="chevron"
              wraps
              onPress={() => router.push(eventHref(parts.became?.id ?? ''))}
              testID="enquiry.won.event"
            />
          </View>
        </View>
      )}
      {enquiry.readsAsLeader && <LeaderReadsNotice enquiry={enquiry} />}
      {enquiry.erasesOn != null && (
        <WarningNote
          words={t('enquiries.erased.warning', { date: shortDay(enquiry.erasesOn, locale) })}
        />
      )}
      {lost != null && (
        <View style={styles.banner} testID="enquiry.lost">
          <View style={styles.bannerHead}>
            <StatusShape status="lost" />
            <Text size={17} weight="bold" accessibilityRole="header" style={styles.grow}>
              {status}
            </Text>
          </View>
          {lost.line != null && (
            <Text size={15} weight="medium" style={styles.lines}>
              {lost.line}
            </Text>
          )}
          {mayEdit && (
            <View style={styles.start}>
              <SecondaryButton
                label={t('enquiries.page.reopen')}
                onPress={() =>
                  void changed(
                    api.reopenEnquiry(organisation.id, enquiry.id),
                    t('enquiries.reopened'),
                  ).catch((error: unknown) => stayedWon(error, 'reopen'))
                }
                testID="enquiry.reopen"
              />
            </View>
          )}
        </View>
      )}

      <PagePart wide={wide} title={t('enquiries.page.reachThem')} testID="enquiry.reach">
        {enquiry.phone != null && (
          <View style={styles.start}>
            <TextAction
              label={t('enquiries.page.call', { phone: formatPhone(enquiry.phone.number) })}
              glyph="phone"
              figures
              onPress={() => open(`tel:${enquiry.phone?.number ?? ''}`)}
              testID="enquiry.call"
            />
          </View>
        )}
        {enquiry.email != null && (
          <View style={styles.start}>
            <TextAction
              label={t('enquiries.page.write', { email: enquiry.email })}
              glyph="mail"
              onPress={() => open(`mailto:${enquiry.email ?? ''}`)}
              testID="enquiry.email"
            />
          </View>
        )}
        {enquiry.bestWay === 'whatsapp' && enquiry.phone != null && (
          <View style={styles.start}>
            <SecondaryButton
              label={t('enquiries.page.whatsapp')}
              onPress={() => open(whatsAppUrl(enquiry.phone?.number ?? ''))}
              testID="enquiry.whatsapp"
            />
          </View>
        )}
        {enquiry.bestWay != null && (
          <Text size={15} weight="medium" style={styles.secondary}>
            {t('enquiries.page.bestWayLine', { way: t(BEST_WAY_KEYS[enquiry.bestWay]) })}
          </Text>
        )}
      </PagePart>

      <PagePart wide={wide} title={t('enquiries.form.aboutEvent')} testID="enquiry.about">
        <View style={[styles.facts, wide && styles.factsWide]}>
          {facts.map(([label, fact]) => (
            <View key={label} style={wide ? styles.factWide : undefined}>
              <Fact label={label} value={fact.value} given={fact.given} />
            </View>
          ))}
        </View>
        {mayEdit && (
          <View style={styles.start}>
            <SecondaryButton
              ref={editOpener}
              label={t('enquiries.page.edit')}
              onPress={() => {
                setEdits((times) => times + 1);
                setEditOpen(true);
              }}
              testID="enquiry.edit"
            />
          </View>
        )}
      </PagePart>

      <PagePart wide={wide} title={t('enquiries.form.assignedTo')} testID="enquiry.assignedTo">
        {enquiry.may.assign ? (
          <SelectBox
            label={t('enquiries.form.assignedTo')}
            value={personWords(enquiry.assignedTo, t, true)}
            onPress={openAssign}
            testID="enquiry.assignedTo.select"
          />
        ) : (
          <Text size={16} weight="medium">
            {enquiry.assignedTo?.you === true
              ? t('enquiries.page.assignedToYou')
              : personWords(enquiry.assignedTo, t, false)}
          </Text>
        )}
      </PagePart>

      <ConsultationsPart
        wide={wide}
        enquiry={enquiry}
        arrived={arrived?.id ?? null}
        onBook={() => {
          setClosing(false);
          setRefused(null);
          setTelling(null);
          setPicking(null);
          setBooking({ change: null });
        }}
        onChange={(change) => {
          setClosing(false);
          setRefused(null);
          setTelling(null);
          setPicking(null);
          setBooking({ change });
        }}
        onCancel={setCancelling}
        onTell={(consultation) => {
          setClosing(false);
          setBooking(null);
          setTelling({ kind: 'tell', id: consultation.id });
        }}
      />

      {!enquiry.readsAsLeader && (
        <Notes
          wide={wide}
          notes={enquiry.notes}
          mayAdd={mayEdit}
          now={now}
          locale={locale}
          onAdd={(text) => changed(api.addEnquiryNote(organisation.id, enquiry.id, text))}
          onEdit={(noteId, text) =>
            changed(api.editEnquiryNote(organisation.id, enquiry.id, noteId, text))
          }
        />
      )}

      {lost == null && !won && mayEdit && (
        <View style={styles.start}>
          <Pill
            label={t('enquiries.page.closeAsLostOpens')}
            kind="dangerQuiet"
            full={false}
            height={tokens.sizeHitPhonePrimary}
            onPress={() => {
              setBooking(null);
              setTelling(null);
              setClosing(true);
            }}
            testID="enquiry.closeAsLost"
          />
        </View>
      )}
      {won && enquiry.may.assign && (
        <WonNote after={eventLink(enquiry.event, 'enquiry.won.deleteEvent')} />
      )}
      {deleteFoot}
    </>
  );

  const body = (
    <ListAndPage
      kind={kind}
      list={page}
      page={null}
      pageInFront={false}
      pageless
      pageKey=""
      back={{ label: back.label, onPress: back.onPress, testID: 'enquiry.back' }}
      spacing={SPACING}
    />
  );

  return (
    <AppFrame
      current="events"
      top="scrolls"
      title={enquiry.clientName ?? ''}
      titleRef={titleRef}
      offline={stale}
      back={{ ...back, overTop: true }}
      underTitle={<StatusLine status={enquiry.status} words={status} />}
      besideTitle={parts.creates && inHead ? createButton : undefined}
      listUnderTabs
    >
      {docked && panel !== false ? (
        <View style={styles.docked}>
          <View style={styles.grow}>{body}</View>
          <View style={styles.dock}>
            <ScrollView keyboardShouldPersistTaps="handled">{panel}</ScrollView>
          </View>
        </View>
      ) : (
        body
      )}
      <OverPhoneFrame phone={layout === 'phone'}>
        {telling != null && told != null && booking == null && !docked && (
          <SheetLayer onClose={() => setTelling(null)} label={t('enquiries.tell.close')}>
            {panel}
          </SheetLayer>
        )}
        {closing && booking == null && telling == null && !docked && (
          <SheetLayer onClose={() => setClosing(false)} label={t('enquiries.page.keepOpen')}>
            {panel}
          </SheetLayer>
        )}
        {booking != null && !docked && (
          <SheetLayer onClose={() => setBooking(null)} label={t('enquiries.consultations.cancel')}>
            {panel}
          </SheetLayer>
        )}
        {cancelling != null && (
          <CancelConsultationAsk
            organisationId={organisation.id}
            enquiry={enquiry}
            consultation={cancelling}
            onKeep={() => setCancelling(null)}
            onDone={(next) => {
              setCancelling(null);
              offer(next, cancelling.id, 'cancelled', t('enquiries.consultations.cancelledSaid'));
            }}
          />
        )}
        {assigning && (
          <SheetLayer onClose={() => setAssigning(false)} label={t('enquiries.form.cancel')}>
            <SheetBody
              title={t('enquiries.form.assignedTo')}
              close={t('enquiries.form.cancel')}
              onClose={() => setAssigning(false)}
              closeTestID="enquiry.assigned.close"
            >
              <Choices
                items={assignees.map((person) => ({
                  key: person.membershipId,
                  title: personWords(person, t, true),
                }))}
                on={enquiry.assignedTo?.membershipId ?? null}
                onPick={(assignedTo) => {
                  setAssigning(false);
                  void changed(api.editEnquiry(organisation.id, enquiry.id, { assignedTo })).catch(
                    () => undefined,
                  );
                }}
                testID="enquiry.assigned"
              />
            </SheetBody>
          </SheetLayer>
        )}
        {deleteSheet}
        {layout === 'phone' && picker}
      </OverPhoneFrame>
      {layout !== 'phone' && picker !== false && <OverFrame>{picker}</OverFrame>}
      {edits > 0 && (
        <EnquiryFormScreen
          key={edits}
          open={editOpen}
          organisation={organisation}
          assigns={enquiry.may.assign}
          editing={enquiry}
          opener={editOpener}
          onClose={() => setEditOpen(false)}
          onSaved={(next) => {
            onEnquiry(next);
            setEditOpen(false);
            tell(t('enquiries.saved'));
          }}
          onOpenSame={(other) => {
            setEditOpen(false);
            router.push(enquiryHref(other) as Href);
          }}
        />
      )}
      {making != null && (
        <NewEventScreen
          key={making.n}
          open={newOpen}
          organisation={organisation}
          opener={createOpener}
          filled={making.filled}
          onClose={() => setNewOpen(false)}
          onCreated={(eventId) => {
            setNewOpen(false);
            reload();
            router.push(eventHref(eventId));
          }}
          onNotOpen={() => {
            setNewOpen(false);
            reloadSaying(t('enquiries.event.notOpen'));
          }}
        />
      )}
      {toast}
    </AppFrame>
  );
}

/** On a phone a sheet lies over the whole frame, tab bar included, as the demo's frame overlay has it. */
function OverPhoneFrame({ phone, children }: { phone: boolean; children: ReactNode }) {
  return phone ? <OverFrame>{children}</OverFrame> : <>{children}</>;
}

/** What the clock kept, read only: no way to reach them, no notes, no Edit, no Where, no Reopen. */
function ErasedEnquiry({
  enquiry,
  status,
  wide,
  locale,
  foot,
  overlay,
  toast,
  stale,
  titleRef,
  back,
  kind,
}: {
  enquiry: Enquiry;
  status: string;
  wide: boolean;
  locale: string;
  foot: ReactNode;
  overlay: ReactNode;
  toast: ReactNode;
  stale: ReturnType<typeof useOffline>['stale'];
  titleRef: RefObject<TextHandle | null>;
  back: { label: string; onPress: () => void; systemBack: boolean };
  kind: ReturnType<typeof useListAndPageLayout>['kind'];
}) {
  const { t } = useTranslation();
  const facts: [string, string | null][] = [
    [
      t('enquiries.form.eventType'),
      enquiry.eventType != null && isEventType(enquiry.eventType)
        ? t(`eventTypes.${enquiry.eventType}`)
        : null,
    ],
    [t('enquiries.form.date'), enquiry.month == null ? null : monthWords(enquiry.month, locale)],
    [
      t('enquiries.form.guests'),
      enquiry.guests == null ? null : enquiry.guests.toLocaleString(locale),
    ],
    [
      t('enquiries.form.budget'),
      enquiry.budget == null ? null : moneyWords(enquiry.budget, locale),
    ],
    [
      t('enquiries.form.foundVia'),
      enquiry.foundVia == null ? null : t(SOURCE_KEYS[enquiry.foundVia]),
    ],
  ];
  const dates: [string, string | null][] = [
    [t('enquiries.erased.created'), shortDay(enquiry.createdAt, locale)],
    [
      t('enquiries.erased.closedAsLost'),
      enquiry.closedAt == null ? null : shortDay(enquiry.closedAt, locale),
    ],
  ];

  const page = (
    <>
      <ErasedStatus date={shortDay(enquiry.erasedAt ?? '', locale)} />
      <PagePart wide={wide} title={t('enquiries.form.aboutEvent')} testID="enquiry.about">
        <View style={[styles.facts, wide && styles.factsWide]}>
          {facts.map(([label, value]) => (
            <View key={label} style={wide ? styles.factWide : undefined}>
              <Fact
                label={label}
                value={value ?? t('enquiries.page.notGiven')}
                given={value != null}
              />
            </View>
          ))}
        </View>
      </PagePart>
      <PagePart wide={wide} title={t('enquiries.form.assignedTo')} testID="enquiry.assignedTo">
        <Text size={16} weight="medium">
          {personWords(enquiry.assignedTo, t, true)}
        </Text>
      </PagePart>
      <PagePart wide={wide} title={t('enquiries.erased.dates')} testID="enquiry.dates">
        <View style={[styles.facts, wide && styles.factsWide]}>
          {dates.map(([label, value]) =>
            value == null ? null : (
              <View key={label} style={wide ? styles.factWide : undefined}>
                <Fact label={label} value={value} given />
              </View>
            ),
          )}
        </View>
      </PagePart>
      <ErasedConsultations wide={wide} enquiry={enquiry} />
      {foot}
    </>
  );

  return (
    <AppFrame
      current="events"
      top="scrolls"
      title={t('enquiries.erased.title')}
      titleRef={titleRef}
      offline={stale}
      back={{ ...back, overTop: true }}
      underTitle={<StatusLine status="lost" words={status} />}
      listUnderTabs
    >
      <ListAndPage
        kind={kind}
        list={page}
        page={null}
        pageInFront={false}
        pageless
        pageKey=""
        back={{ label: back.label, onPress: back.onPress, testID: 'enquiry.back' }}
        spacing={SPACING}
      />
      <OverPhoneFrame phone={kind === 'phone'}>{overlay}</OverPhoneFrame>
      {toast}
    </AppFrame>
  );
}

function Notes({
  wide,
  notes,
  mayAdd,
  now,
  locale,
  onAdd,
  onEdit,
}: {
  wide: boolean;
  notes: readonly EnquiryNote[];
  mayAdd: boolean;
  now: Date;
  locale: string;
  onAdd: (text: string) => Promise<boolean>;
  onEdit: (noteId: string, text: string) => Promise<boolean>;
}) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState('');
  const [tried, setTried] = useState(false);
  const [, reportRefusal, errorAttempt] = useFieldRefusal<void>(undefined);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [editing, setEditing] = useState<{
    id: string;
    text: string;
    tried: boolean;
    refused: string | null;
    attempt?: FieldRefusal<undefined>;
  } | null>(null);
  const words = (problem: 'blank' | 'long' | null) =>
    problem == null
      ? null
      : problem === 'blank'
        ? t('enquiries.refusal.noteBlank')
        : t('enquiries.refusal.noteLong', { most: ENQUIRY_NOTE_MOST });
  const addProblem = refused ?? (tried ? words(enquiryNoteProblem(typed)) : null);
  const editProblem =
    editing == null
      ? null
      : (editing.refused ?? (editing.tried ? words(enquiryNoteProblem(editing.text)) : null));
  const length = enquiryLength(typed);
  const serverSaid = (error: unknown): string | null =>
    error instanceof ApiError && error.status === 422
      ? (Object.values(error.fieldErrors())[0] ?? null)
      : null;

  const add = () => {
    setTried(true);
    if (busy) return;
    if (enquiryNoteProblem(typed) != null) {
      reportRefusal();
      return;
    }
    setBusy(true);
    onAdd(typed.trim()).then(
      () => {
        setTyped('');
        setTried(false);
        setRefused(null);
        setBusy(false);
      },
      (error: unknown) => {
        setRefused(serverSaid(error));
        reportRefusal();
        setBusy(false);
      },
    );
  };
  const saveEdit = () => {
    if (editing == null || busy) return;
    if (enquiryNoteProblem(editing.text) != null) {
      setEditing({ ...editing, tried: true, attempt: fieldRefusal(undefined) });
      return;
    }
    setBusy(true);
    onEdit(editing.id, editing.text.trim()).then(
      () => {
        setEditing(null);
        setBusy(false);
      },
      (error: unknown) => {
        setEditing((before) =>
          before == null
            ? null
            : { ...before, refused: serverSaid(error), attempt: fieldRefusal(undefined) },
        );
        setBusy(false);
      },
    );
  };

  return (
    <PagePart
      wide={wide}
      title={t('enquiries.page.notes', { count: notes.length })}
      testID="enquiry.notes"
    >
      {mayAdd && (
        <>
          <Field
            label={t('enquiries.page.addNote')}
            error={addProblem}
            errorAttempt={errorAttempt}
            {...(length >= NOTE_COUNTER_FROM
              ? {
                  help: t('enquiries.form.counter', {
                    count: length,
                    most: ENQUIRY_NOTE_MOST,
                  }),
                }
              : {})}
          >
            <NoteBox
              accessibilityLabel={t('enquiries.page.addNote')}
              value={typed}
              onChangeText={(text) => {
                setTyped(text);
                setRefused(null);
              }}
              wrong={addProblem != null}
              submitting={busy}
              testID="enquiry.notes.add"
            />
          </Field>
          <View style={styles.start}>
            <SecondaryButton
              label={t('enquiries.page.addNoteButton')}
              onPress={add}
              testID="enquiry.notes.addNote"
            />
          </View>
        </>
      )}
      {notes.length === 0 && (
        <Text size={15} weight="medium" style={styles.secondary}>
          {t('enquiries.page.noNotes')}
        </Text>
      )}
      {notes.map((note) =>
        editing?.id === note.id ? (
          <View key={note.id} style={styles.note} testID={`enquiry.note.${note.id}.editing`}>
            <Field
              label={t('enquiries.page.notes', { count: notes.length })}
              error={editProblem}
              errorAttempt={editing.attempt}
            >
              <NoteBox
                accessibilityLabel={t('enquiries.page.notes', { count: notes.length })}
                value={editing.text}
                onChangeText={(text) => setEditing({ ...editing, text, refused: null })}
                wrong={editProblem != null}
                submitting={busy}
                testID={`enquiry.note.${note.id}.field`}
              />
            </Field>
            <View style={styles.row}>
              <SecondaryButton
                label={t('enquiries.page.saveNote')}
                onPress={saveEdit}
                testID={`enquiry.note.${note.id}.save`}
              />
              <TextAction
                label={t('enquiries.form.cancel')}
                onPress={() => setEditing(null)}
                testID={`enquiry.note.${note.id}.cancel`}
              />
            </View>
          </View>
        ) : (
          <View key={note.id} style={styles.note} testID={`enquiry.note.${note.id}`}>
            <Text size={16} weight="medium" style={styles.lines}>
              {note.text}
            </Text>
            <View style={styles.meta}>
              <Text size={14} weight="medium" style={styles.secondary}>
                {`${note.author?.name ?? ''} · ${noteWhen(note.writtenAt, now, locale)}`}
              </Text>
              {note.editedAt != null && (
                <View style={styles.edited}>
                  <Text size={14} weight="medium" style={styles.secondary}>
                    ·
                  </Text>
                  <Glyph name="edit" size={13} ink={tokens.colorInkSecondary} weight={2.2} />
                  <Text size={14} weight="medium" style={styles.secondary}>
                    {t('enquiries.page.edited')}
                  </Text>
                </View>
              )}
            </View>
            {note.author?.you === true && mayAdd && (
              <View style={styles.start}>
                <TextAction
                  label={t('enquiries.page.edit')}
                  onPress={() =>
                    setEditing({ id: note.id, text: note.text, tried: false, refused: null })
                  }
                  testID={`enquiry.note.${note.id}.edit`}
                />
              </View>
            )}
          </View>
        ),
      )}
    </PagePart>
  );
}

/** Close as lost: a reason, an optional line, then Keep it open or Close as lost; nothing closes until both check. */
function CloseAsLost({
  phone,
  cancels,
  onKeep,
  onConfirm,
}: {
  phone: boolean;
  cancels: number;
  onKeep: () => void;
  onConfirm: (reason: EnquiryLostReason, line: string | null) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [reason, setReason] = useState<EnquiryLostReason | null>(null);
  const [line, setLine] = useState('');
  const [tried, setTried] = useState(false);
  const [, reportRefusal, errorAttempt] = useFieldRefusal<void>(undefined);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const reasonProblem = tried && reason == null ? t('enquiries.refusal.reason') : null;
  const lineProblem =
    refused ??
    (tried && enquiryLostLineTooLong(line)
      ? t('enquiries.refusal.lineLong', { most: ENQUIRY_LOST_LINE_MOST })
      : null);
  const confirm = () => {
    setTried(true);
    if (busy) return;
    if (reason == null || enquiryLostLineTooLong(line)) {
      reportRefusal();
      return;
    }
    setBusy(true);
    onConfirm(reason, enquiryLostLine(line)).then(
      () => setBusy(false),
      (error: unknown) => {
        setBusy(false);
        if (error instanceof ApiError && error.status === 422) {
          setRefused(error.fieldErrors().line ?? null);
          reportRefusal();
        }
      },
    );
  };

  return (
    <View style={styles.panel} testID="enquiry.close">
      <View style={styles.panelHead}>
        <Text size={20} weight="bold" accessibilityRole="header">
          {t('enquiries.page.closeAsLost')}
        </Text>
        <Text size={15} weight="medium" style={styles.secondary}>
          {t('enquiries.page.closeLine')}
        </Text>
        {cancels > 0 && (
          <Text size={15} weight="medium" style={styles.secondary} testID="enquiry.close.cancels">
            {t('enquiries.consultations.closeLostCancels', { count: cancels })}
          </Text>
        )}
      </View>
      <View style={styles.reasons}>
        <Text size={15} weight="bold" accessibilityRole="header">
          {t('enquiries.page.why')}
        </Text>
        <Choices
          items={ENQUIRY_LOST_REASONS.map((key) => ({ key, title: t(REASON_KEYS[key]) }))}
          on={reason}
          onPick={setReason}
          testID="enquiry.close.reason"
        />
        {reasonProblem != null && <FieldError message={reasonProblem} attempt={errorAttempt} />}
      </View>
      <Field
        label={t('enquiries.page.anythingToAdd')}
        pill={t('enquiries.form.optional')}
        error={lineProblem}
        errorAttempt={errorAttempt}
      >
        <TextField
          accessibilityLabel={t('enquiries.page.anythingToAdd')}
          value={line}
          onChangeText={(text) => {
            setLine(text);
            setRefused(null);
          }}
          wrong={lineProblem != null}
          submitting={busy}
          returnKeyType="done"
          onSubmitEditing={confirm}
          testID="enquiry.close.line"
        />
      </Field>
      <Pair
        layout={phone ? 'phone' : 'portrait'}
        dismiss={
          <Pill
            label={t('enquiries.page.keepOpen')}
            kind="quiet"
            full={phone}
            height={tokens.sizeHitPhonePrimary}
            onPress={onKeep}
            testID="enquiry.close.keep"
          />
        }
        confirm={
          <Pill
            label={t('enquiries.page.closeAsLost')}
            kind="dangerQuiet"
            full={phone}
            height={tokens.sizeHitPhonePrimary}
            busy={busy}
            onPress={confirm}
            testID="enquiry.close.confirm"
          />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  lines: { lineHeight: 16 * 1.45 },
  stack: { gap: tokens.spaceMd },
  start: { flexDirection: 'row', alignItems: 'flex-start' },
  arrived: {
    flexDirection: 'row',
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorAccentTint,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceLg },
  banner: {
    gap: tokens.spaceSm,
    padding: tokens.spaceLg,
    borderRadius: tokens.radiusInset,
    borderWidth: 1,
    borderColor: tokens.colorInsetBorder,
    backgroundColor: tokens.colorInset,
  },
  bannerHead: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  memberLine: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceSm },
  facts: { gap: tokens.spaceMd },
  factsWide: { flexDirection: 'row', flexWrap: 'wrap', rowGap: tokens.spaceMd },
  factWide: { width: '50%', paddingRight: tokens.spaceLg },
  note: {
    gap: tokens.spaceXs,
    paddingTop: tokens.spaceMd,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: tokens.spaceXs },
  edited: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs },
  panel: {
    gap: tokens.spaceLg,
    paddingHorizontal: tokens.spaceXxl,
    paddingTop: tokens.spaceXl,
    paddingBottom: tokens.space4xl,
  },
  panelHead: { gap: tokens.spaceXs },
  reasons: { gap: tokens.spaceSm },
  docked: { flex: 1, flexDirection: 'row' },
  dock: {
    width: 380,
    borderLeftWidth: 1,
    borderLeftColor: tokens.colorBorder,
    backgroundColor: tokens.colorCard,
  },
  phone: { ...LIST_EDGES.phone, gap: LIST_GAP, paddingBottom: tokens.space6xl * 2 },
  portrait: { ...LIST_EDGES.tabletPortrait, gap: LIST_GAP, paddingBottom: tokens.space6xl * 2 },
  landscape: { ...LIST_EDGES.tabletLandscape, gap: LIST_GAP },
  column: { gap: LIST_GAP, paddingBottom: tokens.space6xl * 2 },
});

const SPACING: ListAndPageSpacing = {
  phone: styles.phone,
  tabletPortrait: styles.portrait,
  landscape: styles.landscape,
  column: styles.column,
  listWidth: 360,
  between: tokens.spaceXxl,
};
