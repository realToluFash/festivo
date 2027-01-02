import { type TeamHere, type TeamPlace, type TeamRead, refusalSaid } from '@soirely/api-client';
import {
  type TeamMode,
  firstName,
  listFormat,
  teamCandidates,
  teamEmptied,
  teamLeft,
  teamModeOf,
  teamModes,
  teamMoveOf,
  teamPeopleCount,
} from '@soirely/domain';
import type { TFunction } from 'i18next';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api } from '../api.ts';
import { dateLocale } from '../i18n/index.ts';
import { useServiceRoom } from '../kit/useServiceRoom.ts';
import { useTeam } from '../kit/useTeam.ts';
import { useLayout } from '../layout/useLayout.ts';
import { useReducedMotion } from '../reducedMotion.ts';
import { tokens } from '../theme/tokens.ts';
import { PrimaryButton, QuietButton, SecondaryButton } from './Buttons.tsx';
import { Strip } from './FloorScreen.tsx';
import { Glyph } from './Glyph.tsx';
import { Initials } from './Initials.tsx';
import { readOut } from './ReadOut.tsx';
import { SETTLED_MS } from './Screen.tsx';
import { type BackTo, BackLink } from './ServiceTab.tsx';
import { SHEET_GRABBER_STRIP, Sheet, SheetScrollView } from './Sheet.tsx';
import { PageToast } from './Summary.tsx';
import { Text } from './Text.tsx';
import { BodyTitle } from './Title.tsx';
import { moveScreenReaderFocus } from './screenReaderFocus.ts';

interface Moving {
  place: string;
  who: string | null;
  mode: TeamMode;
  refused: boolean;
}

interface Beaten {
  name: string;
  by: string;
  stations: string;
  place: string;
}

const KINDS = ['section', 'kitchen'] as const;
const LIT_BAR = 3;

function andList(names: readonly string[]): string {
  return listFormat(dateLocale(), { type: 'conjunction' }).format(names);
}

function stationsText(person: { stations: { name: string }[] }): string {
  return andList(person.stations.map((one) => one.name));
}

/** Team (sc-36034): service.manage's fourth tab, moving someone in Here onto a section or a kitchen station, As well or Instead, as /demo/team has it. */
export function TeamTab({
  eventId,
  back,
  opens,
  cyclePageId,
}: {
  eventId: string;
  back: BackTo;
  /** A place an alert opened Team on, highlighted with focus on its Move control. */
  opens: { place: string; at: number } | null;
  cyclePageId?: string | undefined;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { kind } = useLayout();
  const phone = kind === 'phone';
  const docked = kind === 'tabletLandscape';
  const side = phone ? tokens.sizeHitPhonePrimary : tokens.sizeHit;
  const { seen, readAgain, keep } = useTeam(eventId, true);
  const { freshness } = useServiceRoom(eventId);
  const online = freshness.state !== 'noConnection';
  const [moving, setMoving] = useState<Moving | null>(null);
  const [needs, setNeeds] = useState<string | null>(null);
  const [beaten, setBeaten] = useState<Beaten | null>(null);
  const [toast, setToast] = useState('');
  const [failed, setFailed] = useState('');
  const [busy, setBusy] = useState(false);
  const [lit, setLit] = useState<string | null>(null);
  const movers = useRef(new Map<string, ViewInstance>());
  const opener = useRef<ViewInstance | null>(null);
  const page = useRef<ScrollViewInstance | null>(null);
  const listTop = useRef(0);
  const still = useReducedMotion();

  const focusOn = (place: string) =>
    setTimeout(() => moveScreenReaderFocus(movers.current.get(place) ?? null), SETTLED_MS);

  const shown = seen.kind === 'shown' ? seen.team : null;
  const opensOn =
    opens == null || shown == null
      ? null
      : (shown.places.find((one) => one.id === opens.place) ??
        (opens.place === '' ? shown.places.find((one) => one.kind === 'kitchen') : null) ??
        null);

  const [litFrom, setLitFrom] = useState<number | null>(null);
  if (opens != null && opensOn != null && litFrom !== opens.at) {
    setLitFrom(opens.at);
    setLit(opensOn.id);
  }

  useEffect(() => {
    if (opens == null || opensOn == null) return;
    const later = focusOn(opensOn.id);

    return () => clearTimeout(later);
    // Only a new press of an alert's Team moves focus, not each read of Team after it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opens, opensOn?.id]);

  useEffect(() => {
    if (beaten == null) return;
    page.current?.scrollTo({ y: Math.max(0, listTop.current - tokens.spaceLg), animated: !still });
  }, [beaten, still]);

  if (online && needs != null) setNeeds(null);
  if (!online && moving != null) setMoving(null);

  const team = seen.kind === 'shown' ? seen.team : null;

  if (seen.kind === 'loading' || seen.kind === 'failed' || team == null) {
    return (
      <ScrollView
        nativeID={cyclePageId}
        contentContainerStyle={[
          styles.body,
          phone && styles.bodyPhone,
          { paddingBottom: insets.bottom + 120 },
        ]}
      >
        <BackLink back={back} />
        <BodyTitle size={30} accessibilityRole="header">
          {t('service.team.title')}
        </BodyTitle>
        {seen.kind === 'failed' || seen.kind === 'refused' ? (
          <View style={styles.list}>
            <Text size={16} weight="semibold" accessibilityRole="alert">
              {t('service.team.failed')}
            </Text>
            <SecondaryButton
              label={t('service.run.tryAgain')}
              onPress={() => void readAgain()}
              testID="team.retry"
            />
          </View>
        ) : (
          <Text size={15} style={styles.secondary}>
            {t('service.team.loading')}
          </Text>
        )}
      </ScrollView>
    );
  }

  const open = (place: string) => {
    if (!online) {
      setNeeds(place);
      readOut(t('service.team.needsConnection'));
      return;
    }
    opener.current = movers.current.get(place) ?? null;
    setBeaten(null);
    setFailed('');
    setLit(null);
    setMoving({ place, who: null, mode: 'asWell', refused: false });
  };

  const close = () => {
    const place = moving?.place;
    setMoving(null);
    if (place != null) focusOn(place);
  };

  const put = async () => {
    if (moving == null || busy) return;
    const person = team.here.find((one) => one.id === moving.who);
    const place = team.places.find((one) => one.id === moving.place);
    if (person == null || place == null) {
      setMoving({ ...moving, refused: true });
      readOut(t('service.team.chooseWho'));
      return;
    }
    if (!online) {
      setNeeds(place.id);
      setMoving(null);
      return;
    }
    const mode = teamModeOf(person, moving.mode);
    const emptied = teamEmptied(team, person, place.id, mode);
    setBusy(true);
    try {
      const result = await api.moveOnTeam(eventId, teamMoveOf(person, place.id, moving.mode));
      setMoving(null);
      if (result.kind === 'beaten') {
        setBeaten({
          name: person.name,
          by: result.by ?? '',
          stations: andList(result.stations.map((one) => one.name)),
          place: place.id,
        });
        readOut(
          t('service.team.beatenSaid', {
            name: person.name,
            lead: result.by ?? '',
            station: andList(result.stations.map((one) => one.name)),
          }),
        );
        void readAgain();
      } else {
        keep(result.team);
        const said = [
          t('service.team.said', { name: person.name, station: place.name }),
          ...emptied.map((one) => t('service.team.saidNobody', { station: one.name })),
        ].join(' ');
        setToast(said);
        readOut(said);
      }
      focusOn(place.id);
    } catch (error) {
      setFailed(refusalSaid(error, t('service.team.moveFailed')));
    } finally {
      setBusy(false);
    }
  };

  const panel =
    moving == null ? null : (
      <MovePanel
        team={team}
        moving={moving}
        phone={phone}
        card={docked}
        side={side}
        busy={busy}
        failed={failed}
        onChoose={(who) => setMoving({ ...moving, who, mode: 'asWell', refused: false })}
        onMode={(mode) => setMoving({ ...moving, mode })}
        onPut={() => void put()}
        onCancel={close}
      />
    );

  const places = team.places;

  return (
    <View style={styles.page} nativeID={moving == null ? cyclePageId : undefined}>
      <ScrollView
        ref={page}
        contentContainerStyle={[
          styles.body,
          phone && styles.bodyPhone,
          { paddingBottom: insets.bottom + 120 },
        ]}
      >
        <BackLink back={back} />
        <View style={styles.header}>
          <BodyTitle size={30} accessibilityRole="header">
            {t('service.team.title')}
          </BodyTitle>
          {places.length > 0 && (
            <Text size={15} weight="medium" style={styles.secondary}>
              {t('service.team.meta', {
                places: t('service.team.places', { count: places.length }),
                people: t('service.team.people', { count: teamPeopleCount(team) }),
              })}
            </Text>
          )}
          <Strip freshness={freshness} />
        </View>
        {places.length === 0 ? (
          <Text size={16} weight="medium" testID="team.empty">
            {t('service.team.empty')}
          </Text>
        ) : (
          <View
            style={docked ? styles.side : undefined}
            onLayout={(e) => {
              listTop.current = e.nativeEvent.layout.y;
            }}
          >
            <View style={docked ? styles.sideList : styles.list}>
              {beaten != null && (
                <View accessibilityRole="alert" style={styles.alert} testID="team.conflict">
                  <Text size={16} weight="bold">
                    {t('service.team.beatenTitle', { name: beaten.name })}
                  </Text>
                  <Text size={15}>
                    {t('service.team.beatenLine', {
                      lead: beaten.by,
                      name: beaten.name,
                      station: beaten.stations,
                    })}
                  </Text>
                  <QuietButton
                    label={t('service.team.gotIt')}
                    onPress={() => {
                      setBeaten(null);
                      focusOn(beaten.place);
                    }}
                    testID="team.gotIt"
                  />
                </View>
              )}
              {KINDS.map((kind) => {
                const group = places.filter((one) => one.kind === kind);
                if (group.length === 0) return null;

                return (
                  <View key={kind} style={styles.group}>
                    <Text
                      size={13}
                      weight="semibold"
                      style={styles.kicker}
                      accessibilityRole="header"
                    >
                      {t(`service.team.${kind}`).toLocaleUpperCase(dateLocale())}
                    </Text>
                    <View style={styles.card}>
                      {group.map((place, at) => (
                        <PlaceRow
                          key={place.id}
                          place={place}
                          first={at === 0}
                          phone={phone}
                          side={side}
                          online={online}
                          needs={needs === place.id}
                          lit={lit === place.id || moving?.place === place.id}
                          moverRef={(view) => {
                            if (view == null) movers.current.delete(place.id);
                            else movers.current.set(place.id, view);
                          }}
                          onMove={() => open(place.id)}
                        />
                      ))}
                    </View>
                  </View>
                );
              })}
            </View>
            {docked && <View style={styles.sidePanel}>{panel}</View>}
          </View>
        )}
      </ScrollView>
      {!docked && (
        <Sheet
          open={moving != null}
          onClose={close}
          scrimLabel={t('service.team.closeSheet')}
          opener={opener}
          testID="team.sheet"
        >
          <SheetScrollView
            holdsHeading
            style={styles.sheetScroll}
            contentContainerStyle={[styles.sheet, phone && styles.sheetUnderGrabber]}
          >
            {panel}
          </SheetScrollView>
        </Sheet>
      )}
      {toast !== '' && (
        <PageToast words={toast} onClose={() => setToast('')} bottom={insets.bottom + 96} />
      )}
    </View>
  );
}

function Disc({ name, you }: { name: string; you: boolean }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.disc, you && styles.discYou]}
    >
      <Initials name={name} size={13} weight="bold" style={you ? styles.onDark : styles.ink} />
    </View>
  );
}

function PlaceRow({
  place,
  first,
  phone,
  side,
  online,
  needs,
  lit,
  moverRef,
  onMove,
}: {
  place: TeamPlace;
  first: boolean;
  phone: boolean;
  side: number;
  online: boolean;
  needs: boolean;
  lit: boolean;
  moverRef: (view: ViewInstance | null) => void;
  onMove: () => void;
}) {
  const { t } = useTranslation();
  const names = place.people.map((one) => one.name);

  return (
    <View
      style={[styles.row, !first && styles.rowSep, phone && styles.rowPhone, lit && styles.rowLit]}
      testID={`team.place.${place.id}`}
    >
      {lit && <View style={styles.litBar} />}
      <View
        style={styles.grow}
        accessible
        accessibilityLabel={`${place.name}, ${
          names.length > 0 ? andList(names) : t('service.team.nobodyOn', { station: place.name })
        }`}
      >
        <Text size={17} weight="bold">
          {place.name}
        </Text>
        {place.people.length === 0 ? (
          <Text size={15} style={styles.secondary}>
            {t('service.team.nobodyOn', { station: place.name })}
          </Text>
        ) : (
          place.people.map((one) => {
            const also = one.stations.filter((station) => station.id !== place.id);

            return (
              <View key={one.id} style={styles.person}>
                <Disc name={one.name} you={one.you} />
                <View style={styles.grow}>
                  <Text size={15} weight="semibold">
                    {one.you ? t('service.team.you', { name: one.name }) : one.name}
                  </Text>
                  {also.length > 0 && (
                    <Text size={14} style={styles.secondary}>
                      {t('service.team.alsoOn', { stations: andList(also.map((s) => s.name)) })}
                    </Text>
                  )}
                </View>
              </View>
            );
          })
        )}
      </View>
      <View style={[styles.moveCell, phone && styles.moveCellPhone]}>
        <Pressable
          ref={moverRef}
          onPress={onMove}
          accessibilityRole="button"
          accessibilityLabel={t('service.team.moveTo', { station: place.name })}
          accessibilityHint={online ? undefined : t('service.team.needsConnection')}
          style={({ pressed }) => [
            styles.move,
            { minHeight: side },
            !online && styles.moveOff,
            pressed && online && styles.pressed,
          ]}
          testID={`team.move.${place.id}`}
        >
          <Glyph
            name="arrow"
            size={16}
            ink={online ? tokens.colorAccentText : tokens.colorInkSecondary}
          />
          <Text
            size={15}
            weight="semibold"
            style={online ? styles.accent : styles.secondary}
            numberOfLines={2}
          >
            {t('service.team.move')}
          </Text>
        </Pressable>
        {needs && (
          <View style={styles.need} testID={`team.need.${place.id}`}>
            <Glyph name="wifiOff" size={14} ink={tokens.colorInkSecondary} />
            <Text size={14} weight="semibold" style={styles.secondary}>
              {t('service.team.needsConnection')}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}

function candidateLine(t: TFunction, person: TeamHere): string {
  if (person.stations.length === 0)
    return person.you ? t('service.team.onNoStationYou') : t('service.team.onNoStation');
  const stations = stationsText(person);
  if (person.stations.length >= 2) return t('service.team.onTwo', { stations });

  return person.you
    ? t('service.team.stationsNowYou', { stations })
    : t('service.team.stationsNow', { stations });
}

function MovePanel({
  team,
  moving,
  phone,
  card,
  side,
  busy,
  failed,
  onChoose,
  onMode,
  onPut,
  onCancel,
}: {
  team: TeamRead;
  moving: Moving;
  phone: boolean;
  card: boolean;
  side: number;
  busy: boolean;
  failed: string;
  onChoose: (who: string) => void;
  onMode: (mode: TeamMode) => void;
  onPut: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const place = team.places.find((one) => one.id === moving.place);
  if (place == null) return null;
  const people = teamCandidates(team, place.id);
  const chosen = people.find((one) => one.id === moving.who) ?? null;
  const mode = chosen == null ? null : teamModeOf(chosen, moving.mode);
  const leaves = (person: TeamHere, how: TeamMode | null) =>
    teamEmptied(team, person, place.id, how)
      .map((one) => t('service.team.leaves', { station: one.name }))
      .join(' ');
  const onIt = place.people.map((one) => one.name);
  const put = (
    <PrimaryButton
      label={
        chosen == null
          ? t('service.team.putSomeone', { station: place.name })
          : t('service.team.put', { name: chosen.name, station: place.name })
      }
      onPress={onPut}
      busy={busy}
      testID="team.put"
    />
  );
  const cancel = (
    <QuietButton label={t('service.team.cancel')} onPress={onCancel} testID="team.cancel" />
  );

  return (
    <View style={[styles.panel, card && styles.panelCard]} testID="team.panel">
      <Text size={22} weight="bold" accessibilityRole="header">
        {t('service.team.panelTitle', { station: place.name })}
      </Text>
      <Text size={15} style={styles.secondary}>
        {onIt.length > 0
          ? t('service.team.onItNow', { count: onIt.length, people: andList(onIt) })
          : t('service.team.nobodyNow', { station: place.name })}
      </Text>
      {people.length === 0 ? (
        <Text size={15}>{t('service.team.noneCan', { station: place.name })}</Text>
      ) : (
        <View style={styles.choices}>
          <Text size={14} weight="semibold" style={styles.secondary}>
            {t('service.team.offered')}
          </Text>
          <View accessibilityRole="radiogroup" style={styles.choices}>
            {people.map((person) => {
              const on = person.id === moving.who;
              const line = candidateLine(t, person);
              const gone = person.stations.length >= 2 ? leaves(person, 'instead') : '';

              return (
                <Pressable
                  key={person.id}
                  onPress={() => onChoose(person.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={`${person.name}, ${line}${gone === '' ? '' : `. ${gone}`}`}
                  style={[styles.choice, { minHeight: side + 8 }, on && styles.choiceOn]}
                  testID={`team.who.${person.id}`}
                >
                  <Disc name={person.name} you={person.you} />
                  <View style={styles.grow}>
                    <Text size={16} weight="semibold">
                      {person.name}
                    </Text>
                    <Text size={14} style={styles.secondary}>
                      {line}
                    </Text>
                    {gone !== '' && <WarnLine words={gone} />}
                  </View>
                  <View style={[styles.radio, on && styles.radioOn]} />
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
      {moving.refused && chosen == null && (
        <View accessibilityRole="alert" style={styles.need}>
          <Text size={14} weight="semibold" style={styles.broken}>
            {t('service.team.chooseWho')}
          </Text>
        </View>
      )}
      {chosen != null && mode != null && (
        <View style={styles.choiceBlock}>
          <Text size={15} weight="semibold">
            {chosen.stations.length >= 2
              ? t('service.team.isOnTwo', {
                  first: firstName(chosen.name),
                  stations: stationsText(chosen),
                })
              : t('service.team.isOnNow', {
                  first: firstName(chosen.name),
                  stations: stationsText(chosen),
                })}
          </Text>
          <View style={styles.track} accessibilityRole="radiogroup">
            {teamModes(chosen).map((one) => (
              <Pressable
                key={one}
                onPress={() => onMode(one)}
                accessibilityRole="radio"
                accessibilityState={{ checked: one === mode }}
                style={[styles.segment, { minHeight: side }, one === mode && styles.segmentOn]}
                testID={`team.mode.${one}`}
              >
                <Text
                  size={15}
                  weight={one === mode ? 'semibold' : 'medium'}
                  style={one === mode ? styles.accent : styles.secondary}
                >
                  {t(`service.team.${one}`)}
                </Text>
              </Pressable>
            ))}
          </View>
          <Text size={14} style={styles.secondary}>
            {mode === 'asWell'
              ? t('service.team.helperAsWell', {
                  first: firstName(chosen.name),
                  stations: stationsText(chosen),
                  station: place.name,
                })
              : t('service.team.helperInstead', {
                  first: firstName(chosen.name),
                  stations: andList(teamLeft(chosen, place.id).map((one) => one.name)),
                  station: place.name,
                })}
          </Text>
          {leaves(chosen, mode) !== '' && <WarnLine words={leaves(chosen, mode)} />}
          {mode === 'instead' && chosen.tray != null && place.kind === 'section' && (
            <Text size={14} style={styles.secondary}>
              {t('service.team.tray', {
                first: firstName(chosen.name),
                table: chosen.tray.table,
                station: place.name,
              })}
            </Text>
          )}
        </View>
      )}
      {failed !== '' && (
        <Text size={14} weight="semibold" style={styles.broken} accessibilityRole="alert">
          {failed}
        </Text>
      )}
      {phone ? (
        <View style={styles.stack}>
          {put}
          {cancel}
        </View>
      ) : (
        <View style={styles.pair}>
          {cancel}
          {put}
        </View>
      )}
    </View>
  );
}

function WarnLine({ words }: { words: string }) {
  return (
    <View style={styles.need}>
      <Glyph name="warn" size={14} ink={tokens.colorAttentionText} />
      <Text size={14} weight="semibold" style={styles.warnText}>
        {words}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tokens.colorPage },
  body: { padding: tokens.spaceXl, gap: tokens.spaceLg },
  bodyPhone: { paddingTop: tokens.spaceSm },
  accent: { color: tokens.colorAccentText },
  secondary: { color: tokens.colorInkSecondary },
  broken: { color: tokens.colorBrokenText },
  kicker: { color: tokens.colorInkSecondary, letterSpacing: 0.6 },
  header: { gap: tokens.spaceXs },
  side: { flexDirection: 'row', gap: tokens.spaceLg, alignItems: 'flex-start' },
  sideList: { flex: 1, minWidth: 0, gap: tokens.spaceLg },
  sidePanel: { width: 420 },
  list: { gap: tokens.spaceLg },
  group: { gap: tokens.spaceSm },
  card: {
    paddingHorizontal: tokens.spaceLg,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  row: {
    flexDirection: 'row',
    gap: tokens.spaceMd,
    paddingVertical: tokens.spaceLg,
    alignItems: 'flex-start',
  },
  rowPhone: { flexDirection: 'column', alignItems: 'stretch' },
  rowSep: { borderTopWidth: 1, borderTopColor: tokens.colorBorder },
  rowLit: {
    backgroundColor: tokens.colorAccentTint,
    paddingLeft: LIT_BAR + tokens.spaceMd,
    paddingRight: tokens.spaceMd,
  },
  // A view of its own: Android draws a left border added to a row that already has a top one hollow.
  litBar: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: LIT_BAR,
    backgroundColor: tokens.colorAccent,
  },
  grow: { flex: 1, minWidth: 0, gap: 4 },
  person: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm, minHeight: 40 },
  disc: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: tokens.colorAccentTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  discYou: { backgroundColor: tokens.colorInk },
  onDark: { color: tokens.colorInkOnDark },
  ink: { color: tokens.colorAccentText },
  moveCell: { alignItems: 'flex-end', gap: tokens.spaceXs, maxWidth: 260 },
  moveCellPhone: { alignItems: 'stretch', maxWidth: undefined },
  move: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
    paddingHorizontal: tokens.spaceLg,
    borderRadius: tokens.radiusPill,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: tokens.colorControlBorder,
    backgroundColor: tokens.colorCard,
  },
  moveOff: {
    borderStyle: 'dashed',
    borderColor: tokens.colorInkTertiary,
    backgroundColor: tokens.colorInset,
  },
  pressed: { opacity: tokens.opacityPressed },
  need: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs },
  warnText: { color: tokens.colorAttentionText, flexShrink: 1 },
  alert: {
    padding: tokens.spaceLg,
    gap: tokens.spaceXs,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorAttentionTint,
    borderWidth: 1,
    borderColor: tokens.colorAttentionBorder,
  },
  sheetScroll: { flexShrink: 1 },
  sheet: { padding: tokens.spaceXl },
  sheetUnderGrabber: { paddingTop: 27 - SHEET_GRABBER_STRIP },
  panel: { gap: tokens.spaceMd, paddingBottom: tokens.spaceLg },
  panelCard: {
    padding: tokens.spaceXl,
    borderRadius: tokens.radiusCardPhone,
    backgroundColor: tokens.colorCard,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  choices: { gap: tokens.spaceXs },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    padding: tokens.spaceMd,
    borderRadius: tokens.radiusRow,
    borderWidth: 1,
    borderColor: tokens.colorBorder,
  },
  choiceOn: {
    borderWidth: 2,
    borderColor: tokens.colorAccent,
    backgroundColor: tokens.colorAccentTint,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: tokens.colorControlBorder,
  },
  radioOn: { borderWidth: 7, borderColor: tokens.colorAccent },
  choiceBlock: { gap: tokens.spaceSm },
  track: {
    flexDirection: 'row',
    padding: 2,
    gap: 2,
    borderRadius: tokens.radiusPill,
    backgroundColor: tokens.colorInset,
  },
  segment: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: tokens.radiusPill,
  },
  segmentOn: { backgroundColor: tokens.colorCard },
  stack: { gap: tokens.spaceXs, marginTop: tokens.spaceSm },
  pair: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: tokens.spaceMd,
    marginTop: tokens.spaceSm,
  },
});
