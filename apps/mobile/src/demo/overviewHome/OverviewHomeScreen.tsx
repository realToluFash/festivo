import { type Href, router } from 'expo-router';
import { type ReactNode, type Ref, useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import type { GlyphName } from '../../components/Glyph.tsx';
import { type Anchor, anchorUnder } from '../../components/Summary.tsx';
import { useLayout } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { openOnceSettled } from '../menuSettles.ts';
import {
  ActionsMenu,
  EmptyState,
  KeyFacts,
  LockedRow,
  PageGroup,
  PageHeader,
  Row,
  SectionCard,
  TapRow,
} from '../pagePattern/PagePatternParts.tsx';
import { PatternPage } from '../pagePattern/PagePatternScreen.tsx';
import { SwitchRow } from '../pagePattern/PagePatternSwitch.tsx';
import type { Language } from '../replyBy/replyByWords.ts';
import type { SavedRow } from '../pagePattern/useClearOfToast.ts';
import { andList } from '../whosHere/WhosHereModel.ts';
import { CoverBanner, LinkCard, ManageRow, Prose } from './OverviewHomeParts.tsx';
import {
  type Destination,
  EXISTING_FLOWS,
  MANAGE,
  type OverviewPage,
  type OverviewState,
  PAGES,
  type PageShown,
  destinationHref,
  hrefOf,
  nextBesideLinks,
  pageHref,
  sampleOf,
  whatsNext,
} from './overviewHomeRules.ts';
import { settingsWords } from './settingsWords.ts';

const MENU_AFTER_MS = 600;

function go(href: string): () => void {
  return () => router.push(href as Href);
}

function open(to: Destination): () => void {
  return go(destinationHref(to));
}

const NEXT_GLYPH = {
  venue: 'pin',
  guests: 'users',
  live: 'sparkle',
  night: 'clock',
  station: 'clipboard',
  floor: 'people',
  replyBy: 'mail',
  final: 'clipboard',
  allDates: 'calendar',
} as const;

export function OverviewHomeScreen({ state, menu }: { state: OverviewState; menu: boolean }) {
  const { kind } = useLayout();
  const event = sampleOf(state);
  const actions = useRef<ViewInstance>(null);
  const [menuOpen, setMenuOpen] = useState(menu);
  const [at, setAt] = useState<Anchor | null>(null);
  const [nextEnd, setNextEnd] = useState(0);

  useEffect(() => {
    if (!menuOpen || at != null) return;
    return openOnceSettled((then) => anchorUnder(actions, then), setAt, MENU_AFTER_MS);
  }, [menuOpen, at]);

  const closeMenu = () => {
    setAt(null);
    setMenuOpen(false);
  };

  const facts = [
    {
      glyph: 'calendar' as const,
      label: 'Date',
      value: event.dateShort,
      onPress: go(EXISTING_FLOWS.allDates),
      testID: 'demo.overviewHome.tileDate',
    },
    {
      glyph: 'users' as const,
      label: 'Coming',
      value: event.guests == null ? 'None yet' : String(event.guests.coming),
      onPress: open('tile-guests'),
      testID: 'demo.overviewHome.tileGuests',
    },
    ...(event.venue == null
      ? []
      : [
          {
            glyph: 'pin' as const,
            label: 'Venue',
            value: event.venue,
            onPress: open('tile-venue'),
            testID: 'demo.overviewHome.tileVenue',
          },
        ]),
  ];

  const next = (
    <PageGroup name="What’s next">
      {whatsNext(state).map((card) => (
        <SectionCard key={card.heading} heading={card.heading}>
          {card.rows.map((row) =>
            row.to == null ? (
              <Row key={row.key} label={row.label} value={row.value} />
            ) : (
              <TapRow
                key={row.key}
                glyph={NEXT_GLYPH[row.key as keyof typeof NEXT_GLYPH]}
                label={row.label}
                value={row.value}
                onPress={go(hrefOf(row.to))}
                testID={`demo.overviewHome.next.${row.key}`}
              />
            ),
          )}
        </SectionCard>
      ))}
    </PageGroup>
  );

  const links = (
    <PageGroup name="This event">
      <LinkCard
        links={[
          { glyph: 'people' as const, page: 'people' as const },
          { glyph: 'info' as const, page: 'about' as const },
          { glyph: 'settings' as const, page: 'settings' as const },
        ].map(({ glyph, page }) => ({
          glyph,
          title: PAGES[page].title,
          line: PAGES[page].line,
          onPress: go(pageHref(page, state)),
          testID: `demo.overviewHome.link.${page}`,
        }))}
      />
    </PageGroup>
  );

  return (
    <PatternPage
      back="Events"
      onActions={() => {
        setMenuOpen(true);
        anchorUnder(actions, setAt);
      }}
      actionsOpen={menuOpen}
      actionsRef={actions}
      scrollTo={menu ? nextEnd : undefined}
      menu={
        <ActionsMenu
          at={menuOpen ? at : null}
          opener={actions}
          onClose={closeMenu}
          items={[
            {
              glyph: 'edit',
              label: 'Edit',
              onPress: open('menu-edit'),
              testID: 'demo.overviewHome.edit',
            },
            {
              glyph: 'share',
              label: 'Share',
              onPress: open('menu-share'),
              testID: 'demo.overviewHome.share',
            },
            {
              glyph: 'copy',
              label: 'Duplicate',
              onPress: go(EXISTING_FLOWS.duplicate),
              testID: 'demo.overviewHome.duplicate',
            },
          ]}
        />
      }
    >
      {(_side, tablet) => (
        <View style={styles.stack}>
          <CoverBanner event={event} tablet={tablet} />
          <View
            onLayout={(layout) =>
              setNextEnd(layout.nativeEvent.layout.y + layout.nativeEvent.layout.height)
            }
          >
            <KeyFacts facts={facts} />
          </View>
          {nextBesideLinks(kind) ? (
            <View style={styles.columns}>
              <View style={styles.column}>{next}</View>
              <View style={styles.column}>{links}</View>
            </View>
          ) : (
            <>
              {next}
              {links}
            </>
          )}
        </View>
      )}
    </PatternPage>
  );
}

export interface Switches {
  guestsWrite: boolean;
  muted: boolean;
  onChange?: (key: 'guestsWrite' | 'muted', on: boolean) => void;
}

const AS_SET: Switches = { guestsWrite: true, muted: false };

/** Where a row goes in a demo that has drawn it, in place of the page that explains it. */
export type Ways = Partial<Record<Destination | 'allDates', (from: ViewInstance | null) => void>>;

const NO_WAYS: Ways = {};

/** One of the three pages the home links to, pushed inside the event; Back returns to Overview. */
export function OverviewPageScreen({
  page,
  shown,
  switches = AS_SET,
  ways = NO_WAYS,
  notice = null,
  fromTop = 0,
  savedRow = null,
  datesRef,
  language = 'en',
}: {
  page: OverviewPage;
  shown: PageShown;
  switches?: Switches;
  ways?: Ways;
  /** What was just saved, under the page's name. */
  notice?: ReactNode;
  fromTop?: number;
  savedRow?: SavedRow | null;
  /** The Dates row, once it no longer opens. */
  datesRef?: Ref<ViewInstance>;
  /** Event settings' own. The other two pages are drawn in English. */
  language?: Language;
}) {
  const words = page === 'settings' ? settingsWords(language) : null;
  const { kind } = useLayout();
  const beside = kind !== 'phone';
  const { first, second } =
    page === 'people'
      ? peopleCards(shown, ways)
      : page === 'about'
        ? aboutCards(shown, ways, datesRef)
        : settingsCards(shown, switches, settingsWords(language));

  return (
    <PatternPage
      back={words?.back ?? 'Overview'}
      said={words == null ? undefined : { back: words.backSaid, bell: words.bell }}
      fromTop={fromTop}
      savedRow={savedRow}
    >
      {(_side, tablet) => (
        <View style={styles.stack}>
          <PageHeader title={words?.title ?? PAGES[page].title} tablet={tablet} />
          {notice}
          {beside ? (
            <View style={styles.columns}>
              <View style={[styles.column, styles.stack]}>{first}</View>
              <View style={[styles.column, styles.stack]}>{second}</View>
            </View>
          ) : (
            <>
              {first}
              {second}
            </>
          )}
        </View>
      )}
    </PatternPage>
  );
}

interface Halves {
  first: ReactNode;
  second: ReactNode;
}

/** A detail the reader edits opens its form; anybody else reads it as a plain row. */
function Detail({
  edits,
  glyph,
  label,
  value,
  to,
  ways,
  testID,
}: {
  edits: boolean;
  glyph: GlyphName;
  label: string;
  value: string;
  to: Destination;
  ways: Ways;
  testID: string;
}) {
  return edits ? (
    <TapRow
      glyph={glyph}
      label={label}
      value={value}
      onPress={ways[to] ?? open(to)}
      testID={testID}
    />
  ) : (
    <Row label={label} value={value} />
  );
}

function peopleCards({ event, listed, edits }: PageShown, ways: Ways): Halves {
  const guests =
    event.guests == null && listed != null ? (
      <SectionCard heading="Guests">
        <TapRow
          glyph="users"
          label="On the list"
          value={String(listed)}
          onPress={ways['people-listed'] ?? open('people-listed')}
          testID="demo.overviewHome.people.listed"
        />
      </SectionCard>
    ) : event.guests == null ? (
      <SectionCard heading="Guests">
        <EmptyState
          sentence="Nobody is on the guest list yet."
          action="Add guests"
          onAction={open('people-add-guests')}
        />
      </SectionCard>
    ) : (
      <SectionCard heading="Guests">
        <TapRow
          glyph="tick"
          label="Coming"
          value={String(event.guests.coming)}
          onPress={ways['people-coming'] ?? open('people-coming')}
          testID="demo.overviewHome.people.coming"
        />
        <TapRow
          glyph="hourglass"
          label="Not replied"
          value={String(event.guests.notReplied)}
          onPress={ways['people-not-replied'] ?? open('people-not-replied')}
          testID="demo.overviewHome.people.notReplied"
        />
        <TapRow
          glyph="userX"
          label="Can’t make it"
          value={String(event.guests.cantMake)}
          onPress={ways['people-cant-make'] ?? open('people-cant-make')}
          testID="demo.overviewHome.people.cantMake"
        />
      </SectionCard>
    );

  const hosts =
    event.hosts.length === 0 && edits ? (
      <SectionCard heading="Hosts">
        <EmptyState
          sentence="No hosts are named yet."
          action="Add a host"
          onAction={ways['people-add-host'] ?? open('people-add-host')}
        />
      </SectionCard>
    ) : (
      <SectionCard heading="Hosts">
        <Detail
          edits={edits}
          glyph="user"
          label="Hosts"
          value={event.hosts.length === 0 ? 'No hosts yet' : andList(event.hosts)}
          to="people-hosts"
          ways={ways}
          testID="demo.overviewHome.people.hosts"
        />
      </SectionCard>
    );

  const team = (
    <SectionCard heading="Team">
      {event.team.map((member) => (
        <Row key={member.name} label={member.name} value={member.role} />
      ))}
      <TapRow
        glyph="people"
        label="Everyone on this event"
        value={String(event.team.length)}
        onPress={ways['people-team'] ?? open('people-team')}
        testID="demo.overviewHome.people.team"
      />
    </SectionCard>
  );

  return {
    first: guests,
    second: (
      <>
        {hosts}
        {team}
      </>
    ),
  };
}

function aboutCards(
  { event, edits, flows, locked = null }: PageShown,
  ways: Ways,
  datesRef: Ref<ViewInstance> | undefined,
): Halves {
  const time = event.ends == null ? event.starts : `${event.starts} to ${event.ends}`;
  const dates = event.when ?? `${event.dateShort} · ${time}`;

  return {
    first: (
      <>
        {event.description != null && (
          <SectionCard heading="Description">
            <Prose>{event.description}</Prose>
            {edits && (
              <TapRow
                glyph="edit"
                label="Edit description"
                value=""
                onPress={open('about-description')}
                testID="demo.overviewHome.about.description"
              />
            )}
          </SectionCard>
        )}
        <SectionCard heading="When and where">
          {locked == null ? (
            <TapRow
              glyph="calendar"
              label="Dates"
              value={dates}
              onPress={ways.allDates ?? go(flows.allDates)}
              testID="demo.overviewHome.about.dates"
            />
          ) : (
            <LockedRow
              ref={datesRef}
              label="Dates"
              value={dates}
              why={locked}
              testID="demo.overviewHome.about.datesLocked"
            />
          )}
          {event.replyBy != null && (
            <Detail
              edits={edits && locked == null}
              glyph="mail"
              label="Reply by"
              value={event.replyBy}
              to="about-reply-by"
              ways={ways}
              testID="demo.overviewHome.about.replyBy"
            />
          )}
          {event.venue != null && (
            <Detail
              edits={edits}
              glyph="pin"
              label="Venue"
              value={event.venue}
              to="about-venue"
              ways={ways}
              testID="demo.overviewHome.about.venue"
            />
          )}
          {event.address != null && <Row label="Address" value={event.address} />}
        </SectionCard>
      </>
    ),
    second: (
      <SectionCard heading="The event">
        <Detail
          edits={edits}
          glyph="edit"
          label="Name"
          value={event.name}
          to="about-name"
          ways={ways}
          testID="demo.overviewHome.about.name"
        />
        <Detail
          edits={edits}
          glyph="photo"
          label="Cover"
          value="Default cover"
          to="about-cover"
          ways={ways}
          testID="demo.overviewHome.about.cover"
        />
        <Detail
          edits={edits}
          glyph="flag"
          label="Type"
          value={event.type}
          to="about-type"
          ways={ways}
          testID="demo.overviewHome.about.type"
        />
        {event.currency != null && (
          <Detail
            edits={edits}
            glyph="coin"
            label={event.currencyLabel ?? 'Currency'}
            value={event.currency}
            to="about-currency"
            ways={ways}
            testID="demo.overviewHome.about.currency"
          />
        )}
      </SectionCard>
    ),
  };
}

function settingsCards(
  { edits, manage, flows }: PageShown,
  switches: Switches,
  words: ReturnType<typeof settingsWords>,
): Halves {
  return {
    first: (
      <>
        <SectionCard heading={words.guestsPage}>
          <TapRow
            glyph="eye"
            label={words.preview}
            value=""
            onPress={open('settings-preview')}
            testID="demo.overviewHome.settings.preview"
          />
          {edits && (
            <SwitchRow
              {...words.guestsWrite}
              states={words.states}
              start={switches.guestsWrite}
              onChange={(on) => switches.onChange?.('guestsWrite', on)}
              testID="demo.overviewHome.settings.guestsCanWrite"
            />
          )}
        </SectionCard>
        <SectionCard heading={words.justForYou}>
          <SwitchRow
            {...words.mute}
            states={words.states}
            start={switches.muted}
            onChange={(on) => switches.onChange?.('muted', on)}
            testID="demo.overviewHome.settings.mute"
          />
          <TapRow
            glyph="bell"
            label={words.notifications}
            value=""
            onPress={open('settings-notifications')}
            testID="demo.overviewHome.settings.notifications"
          />
        </SectionCard>
      </>
    ),
    second: manage.length > 0 && (
      <SectionCard heading={words.manage}>
        {manage.map((key) => (
          <ManageRow
            key={key}
            glyph={MANAGE[key].glyph}
            {...words.action(key)}
            onPress={go(key === 'duplicate' ? flows.duplicate : hrefOf(MANAGE[key].to))}
            testID={`demo.overviewHome.settings.${key}`}
          />
        ))}
      </SectionCard>
    ),
  };
}

const styles = StyleSheet.create({
  stack: { gap: tokens.space3xl },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.space3xl },
  column: { flex: 1, minWidth: 0 },
});
