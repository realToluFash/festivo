import {
  formattingLocale,
  type OrganisationDetails,
  organisationChanges,
  withCurrent,
} from '@soirely/domain';
import { getLocales } from 'expo-localization';
import { router, useLocalSearchParams } from 'expo-router';
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type ScrollViewInstance, StyleSheet, View, type ViewInstance } from 'react-native';

import { SeenBy } from './Frame.tsx';
import { LEAVER, offeredFor, SAMPLE_LEADS, samplePeople } from './MembersSample.ts';
import {
  DetailRows,
  type DetailsOpening,
  DetailsScreen,
  FRESH_DETAILS,
  OrganisationCard,
} from '../../components/OrganisationDetails.tsx';
import { DomainsSection, RequestsSection } from '../../components/OrganisationJoining.tsx';
import { OwnershipSection } from '../../components/OrganisationOwnership.tsx';
import { useOrganisationChoices } from '../../components/OrganisationPicker.tsx';
import { type CardSaid } from '../../kit/organisationSave.ts';
import { sampleCalls } from './OrganisationCalls.ts';
import {
  CANDIDATES,
  LEAVE_STATES,
  MALFORMED_CONTACT,
  type OrganisationStart,
  organisationStart,
  organisationStateOf,
  SAMPLE_DETAILS,
  SEND_MS,
} from './OrganisationModel.ts';
import { DETAILS_WORDS, OWNERSHIP_WORDS } from './OrganisationWords.ts';
import { managesOrganisation, memberLooking, VIEWER_ORGANISATION } from './sample.ts';
import { useShell } from '../../components/settingsShell.ts';
import { SummaryPage } from './SummaryPage.tsx';
import { SAMPLE } from '../samples.ts';
import { ledEvents } from './MembersHandover.ts';
import { HandoverAsk } from './MembersHandover.tsx';
import { HANDOVER_WORDS } from './MembersHandoverWords.ts';
import { CheckingAction, NotLoadedAsk, useLeadsCheck } from './LeadsChecking.tsx';
import type { LeadsCheck } from './leadsCheck.ts';
import { Ask, FocusedScreen, RowList, SectionHead } from '../../components/Summary.tsx';
import { tokens } from '../../theme/tokens.ts';
import { ProviderTransferScreen } from './ProviderTransfer.tsx';
import { ZoneSearchList } from '../zoneRow/ZoneLists.tsx';
import { heldZoneName, ZONE_LISTS } from '../zoneRow/zoneRows.ts';

/** The board's mismatch: Delete pressed with a lowercase e. */
const MISTYPED = 'Ire events';

/** Settings › Organisation in B, summary first, on sample data. A member reads the details and may only leave; Leave's states are Ana Souza's. */
export function OrganisationSection() {
  const { state } = useLocalSearchParams<{ state?: string }>();
  const { viewer } = useShell();
  const name = organisationStateOf(state);
  const role = VIEWER_ORGANISATION[viewer]?.role ?? 'Member';
  const page = (
    <OrganisationPage
      key={`${viewer}:${name ?? 'atRest'}`}
      start={organisationStart(name, role)}
      manages={managesOrganisation(viewer)}
    />
  );

  return name != null && LEAVE_STATES.includes(name) && role !== 'Owner' ? (
    <SeenBy looking={memberLooking(LEAVER)}>{page}</SeenBy>
  ) : (
    page
  );
}

const ORGANISATION = { id: 'org_ire', name: SAMPLE.organisation };

function OrganisationPage({ start, manages }: { start: OrganisationStart; manages: boolean }) {
  const { t } = useTranslation();
  const shell = useShell();
  const { looking } = shell;
  const pane = shell.layout === 'landscape';
  const locale = formattingLocale('en', getLocales()[0]?.languageTag);
  const calls = useMemo(() => sampleCalls(start, locale), [start, locale]);
  const [details, setDetails] = useState<OrganisationDetails>({
    ...SAMPLE_DETAILS,
    ...(start.currencyBlank && { currency: '' }),
    ...(start.timezone != null && { timezone: start.timezone }),
  });
  const offered = useOrganisationChoices(SAMPLE_DETAILS);
  const [zoneList, setZoneList] = useState(start.zone);
  const [zoneChosen, setZoneChosen] = useState(details.timezone);
  const choices = useMemo(
    () => ({
      ...offered,
      timezone: withCurrent(
        ZONE_LISTS.en.map((zone) => zone.id),
        details.timezone,
      ).map((code) => ({ code, name: heldZoneName(code, ZONE_LISTS.en) })),
    }),
    [offered, details.timezone],
  );
  const [said, setSaid] = useState<CardSaid | null>(start.said);
  const [role, setRole] = useState(start.role);
  const [editing, setEditing] = useState(start.screen === 'details');
  const [editVisit, setEditVisit] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const cardStep = useRef<ViewInstance>(null);
  const transferOpener = useRef<ViewInstance>(null);
  const [providerTransfer, setProviderTransfer] = useState(start.transferVia != null);
  const opening: DetailsOpening =
    editVisit === 0
      ? {
          picking: start.picking,
          contactWrong: start.contactWrong ? MALFORMED_CONTACT : null,
          currencyBlank: start.currencyBlank,
        }
      : FRESH_DETAILS;
  // Whoever is looking leaves: Ana in Leave's states, Priya on a member's page at rest (sc-614).
  const led = ledEvents(SAMPLE_LEADS[looking.email] ?? []);
  const events = start.leadsAny ? (start.leadsOne ? led.slice(0, 1) : led) : [];
  const owner = role === 'Owner';
  const handsOver = !owner && events.length > 0;
  const [leaveVisit, setLeaveVisit] = useState(0);
  const [leaveOpen, setLeaveOpen] = useState(!owner && start.ask === 'leave');
  const [leavingNow, setLeavingNow] = useState(false);
  const leaveRef = useRef<ViewInstance>(null);
  const leaveCheck = useLeadsCheck(start.leaveCheck, () => {
    setLeaveVisit((count) => count + 1);
    setLeaveOpen(true);
  });
  const closeLeave = () => {
    setLeaveVisit((count) => count + 1);
    setLeaveOpen(false);
  };

  useEffect(() => {
    if (said != null) scroll.current?.scrollTo({ y: 0, animated: true });
  }, [said]);

  return (
    <>
      <SummaryPage
        title={DETAILS_WORDS.title}
        scrollRef={scroll}
        toast={toast == null ? null : { words: toast, onClose: () => setToast(null) }}
      >
        <OrganisationCard
          details={details}
          said={said}
          held={manages ? null : { by: 'role', role }}
          pane={pane}
          stepRef={cardStep}
          onEdit={() => {
            setEditVisit((count) => count + 1);
            setEditing(true);
          }}
          onSecurity={() => {}}
        />
        <DetailRows details={details} choices={choices} />
        {manages && (
          <DomainsSection
            organisation={ORGANISATION}
            calls={calls}
            opening={
              start.screen === 'addDomain'
                ? 'addDomain'
                : start.ask === 'removeDomain'
                  ? 'removeDomain'
                  : null
            }
            onToast={setToast}
          />
        )}
        {manages && (
          <RequestsSection
            organisation={ORGANISATION}
            calls={calls}
            phone={shell.layout === 'phone'}
            opening={
              start.ask === 'replaceLink'
                ? 'replaceLink'
                : start.link === 'turnedOff'
                  ? 'linkOff'
                  : null
            }
            onToast={setToast}
          />
        )}
        <View ref={transferOpener} collapsable={false}>
          {owner ? (
            <OwnershipSection
              organisation={ORGANISATION}
              calls={calls}
              owner
              onlyOwner
              candidates={CANDIDATES.map((member) => ({
                id: member.initials,
                name: member.name,
                role: member.role,
              }))}
              via={start.transferVia ?? 'password'}
              opening={{
                screen:
                  start.screen === 'transfer' || start.screen === 'delete' ? start.screen : null,
                ask: start.ask === 'onlyOwner' ? start.ask : null,
                transfer: start.transferPicked ? { password: SAMPLE.password } : null,
                mistyped: start.deleteMistyped ? MISTYPED : null,
              }}
              leaveRef={leaveRef}
              onTransferred={(to) => {
                setRole('Admin');
                setSaid({ kind: 'transferred', to });
              }}
              onGone={() => router.replace('/demo/today')}
            />
          ) : (
            <LeaveSection check={leaveCheck.check} leaveRef={leaveRef} onLeave={leaveCheck.tap} />
          )}
        </View>
      </SummaryPage>
      {start.transferVia != null && (
        <ProviderTransferScreen
          open={providerTransfer}
          provider={start.transferVia}
          twoFactor={start.transferTwoFactor}
          startPicked={start.transferCodeStep ? (CANDIDATES[0]?.initials ?? null) : null}
          organisation={ORGANISATION.name}
          candidates={CANDIDATES.map((member) => ({
            id: member.initials,
            name: member.name,
            role: member.role,
          }))}
          opener={transferOpener}
          onClose={() => setProviderTransfer(false)}
          onDone={(to) => {
            setProviderTransfer(false);
            setRole('Admin');
            setSaid({ kind: 'transferred', to });
          }}
        />
      )}
      {!owner && (
        <NotLoadedAsk
          open={leaveCheck.check === 'notLoaded'}
          opener={leaveRef}
          title={OWNERSHIP_WORDS.leaveTitle}
          line={OWNERSHIP_WORDS.leaveBody}
          failed={HANDOVER_WORDS.notLoaded(null)}
          keep={{ label: OWNERSHIP_WORDS.stay, testID: 'organisation.leave.stay' }}
          onKeep={leaveCheck.close}
          onTryAgain={leaveCheck.tryAgain}
          testID="organisation.leave"
        />
      )}
      {!owner && !handsOver && (
        <Ask
          open={leaveOpen}
          opener={leaveRef}
          title={OWNERSHIP_WORDS.leaveTitle}
          line={OWNERSHIP_WORDS.leaveBody}
          keep={{ label: OWNERSHIP_WORDS.stay, testID: 'organisation.leave.stay', off: leavingNow }}
          confirm={{
            label: OWNERSHIP_WORDS.leave,
            testID: 'organisation.leave.confirm',
            removes: true,
            busy: leavingNow ? HANDOVER_WORDS.busy.leave : undefined,
            busyWords: HANDOVER_WORDS.busy.leave,
          }}
          onKeep={() => {
            if (!leavingNow) closeLeave();
          }}
          onConfirm={() => {
            if (leavingNow) return;
            setLeavingNow(true);
            setTimeout(() => router.replace('/demo/today'), SEND_MS);
          }}
        />
      )}
      {handsOver && (
        <HandoverAsk
          key={`leave.${leaveVisit}`}
          open={leaveOpen}
          opener={leaveRef}
          kind="leave"
          departing={null}
          events={events}
          offered={offeredFor(samplePeople(), looking.email)}
          you={looking.email}
          words={{
            title: OWNERSHIP_WORDS.leaveTitle,
            tail: OWNERSHIP_WORDS.leaveBody,
            keep: { label: OWNERSHIP_WORDS.stay, testID: 'organisation.leave.stay' },
            verb: {
              label: OWNERSHIP_WORDS.leave,
              testID: 'organisation.leave.confirm',
              removes: true,
            },
          }}
          start={leaveVisit === 0 ? start.leaving : null}
          onKeep={closeLeave}
          onDone={() => router.replace('/demo/today')}
          testID="organisation.leave"
        />
      )}
      {manages && zoneList != null && (
        <FocusedScreen
          open={editing}
          title={t('orgGeneral.timezone')}
          back={t('orgGeneral.editTitle')}
          verb={null}
          onCancel={() => setZoneList(null)}
          cancelTestID="organisation.zone.back"
          opener={cardStep}
          fills
        >
          <ZoneSearchList
            value={zoneChosen}
            search={t('orgGeneral.searchTimezone')}
            language={zoneList.language}
            startTyped={zoneList.typed}
            testID="organisation.zone"
            onChoose={(zone) => {
              setZoneChosen(zone);
              setZoneList(null);
            }}
          />
        </FocusedScreen>
      )}
      {manages && zoneList == null && (
        <DetailsScreen
          key={`${editVisit}:${zoneChosen}`}
          saved={{ ...details, timezone: zoneChosen }}
          choices={choices}
          open={editing}
          opening={opening}
          opener={cardStep}
          onSave={(values) =>
            new Promise((resolve) => {
              setTimeout(
                () =>
                  resolve({
                    kind: 'saved',
                    details: { ...details, ...organisationChanges(details, values) },
                  }),
                SEND_MS,
              );
            })
          }
          onClose={() => setEditing(false)}
          onSaved={(next, words) => {
            setEditing(false);
            setDetails(next);
            setSaid({ kind: 'saved', words });
          }}
        />
      )}
    </>
  );
}

/** A member's one step under Ownership and leaving, as the section draws it, with Leave checking on its own row. */
function LeaveSection({
  check,
  leaveRef,
  onLeave,
}: {
  check: LeadsCheck;
  leaveRef: RefObject<ViewInstance | null>;
  onLeave: () => void;
}) {
  const { t } = useTranslation();
  const organisation = ORGANISATION.name;

  return (
    <View>
      <SectionHead title={t('ownership.title')} />
      <RowList
        items={[
          {
            key: 'leave',
            row: (
              <View style={styles.step}>
                <CheckingAction
                  ref={leaveRef}
                  label={t('ownership.leaveOpener', { organisation })}
                  consequence={t('ownership.leaveNote', { organisation })}
                  checking={check === 'checking' ? HANDOVER_WORDS.checking(null) : null}
                  onPress={onLeave}
                  testID="organisation.ownership.leave"
                />
              </View>
            ),
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  step: { paddingVertical: tokens.spaceXs },
});
