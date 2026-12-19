import { type Href, router } from 'expo-router';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { type Anchor, anchorUnder } from '../../components/Summary.tsx';
import { useLayout } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { openOnceSettled } from '../menuSettles.ts';
import {
  ActionsMenu,
  EmptyState,
  KeyFacts,
  PageGroup,
  PageHeader,
  Row,
  SectionCard,
  TapRow,
} from '../pagePattern/PagePatternParts.tsx';
import { PatternPage } from '../pagePattern/PagePatternScreen.tsx';
import { CoverBanner, LinkCard, ManageRow, Prose, SettingSwitch } from './OverviewHomeParts.tsx';
import {
  type Destination,
  EXISTING_FLOWS,
  MANAGE,
  type OverviewPage,
  type OverviewState,
  PAGES,
  destinationHref,
  manageFor,
  nextBesideLinks,
  pageHref,
  sampleOf,
  whatsNext,
} from './overviewHomeRules.ts';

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
                onPress={row.to === 'allDates' ? go(EXISTING_FLOWS.allDates) : open(row.to)}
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
              glyph: 'link',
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

/** One of the three pages the home links to, pushed inside the event; Back returns to Overview. */
export function OverviewPageScreen({ page, state }: { page: OverviewPage; state: OverviewState }) {
  const { kind } = useLayout();
  const beside = kind !== 'phone';
  const { first, second } =
    page === 'people'
      ? peopleCards(state)
      : page === 'about'
        ? aboutCards(state)
        : settingsCards(state);

  return (
    <PatternPage back="Overview">
      {(_side, tablet) => (
        <View style={styles.stack}>
          <PageHeader title={PAGES[page].title} tablet={tablet} />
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

function peopleCards(state: OverviewState): Halves {
  const event = sampleOf(state);

  const guests =
    event.guests == null ? (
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
          onPress={open('people-coming')}
          testID="demo.overviewHome.people.coming"
        />
        <TapRow
          glyph="hourglass"
          label="Not replied"
          value={String(event.guests.notReplied)}
          onPress={open('people-not-replied')}
          testID="demo.overviewHome.people.notReplied"
        />
        <TapRow
          glyph="userX"
          label="Can’t make it"
          value={String(event.guests.cantMake)}
          onPress={open('people-cant-make')}
          testID="demo.overviewHome.people.cantMake"
        />
      </SectionCard>
    );

  const hosts =
    event.hosts.length === 0 ? (
      <SectionCard heading="Hosts">
        <EmptyState
          sentence="No hosts are named yet."
          action="Add a host"
          onAction={open('people-add-host')}
        />
      </SectionCard>
    ) : (
      <SectionCard heading="Hosts">
        <TapRow
          glyph="user"
          label="Hosts"
          value={event.hosts.join(' and ')}
          onPress={open('people-hosts')}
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
        onPress={open('people-team')}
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

function aboutCards(state: OverviewState): Halves {
  const event = sampleOf(state);
  const time = event.ends == null ? event.starts : `${event.starts} to ${event.ends}`;

  return {
    first: (
      <>
        {event.description != null && (
          <SectionCard heading="Description">
            <Prose>{event.description}</Prose>
            <TapRow
              glyph="edit"
              label="Edit description"
              value=""
              onPress={open('about-description')}
              testID="demo.overviewHome.about.description"
            />
          </SectionCard>
        )}
        <SectionCard heading="When and where">
          <TapRow
            glyph="calendar"
            label="Dates"
            value={`${event.dateShort} · ${time}`}
            onPress={go(EXISTING_FLOWS.allDates)}
            testID="demo.overviewHome.about.dates"
          />
          {event.replyBy != null && (
            <TapRow
              glyph="mail"
              label="Reply by"
              value={event.replyBy}
              onPress={open('about-reply-by')}
              testID="demo.overviewHome.about.replyBy"
            />
          )}
          {event.venue != null && (
            <TapRow
              glyph="pin"
              label="Venue"
              value={event.venue}
              onPress={open('about-venue')}
              testID="demo.overviewHome.about.venue"
            />
          )}
          {event.address != null && <Row label="Address" value={event.address} />}
        </SectionCard>
      </>
    ),
    second: (
      <SectionCard heading="The event">
        <TapRow
          glyph="edit"
          label="Name"
          value={event.name}
          onPress={open('about-name')}
          testID="demo.overviewHome.about.name"
        />
        <TapRow
          glyph="photo"
          label="Cover"
          value="Default cover"
          onPress={open('about-cover')}
          testID="demo.overviewHome.about.cover"
        />
        <TapRow
          glyph="flag"
          label="Type"
          value={event.type}
          onPress={open('about-type')}
          testID="demo.overviewHome.about.type"
        />
        {event.currency != null && (
          <TapRow
            glyph="coin"
            label="Currency"
            value={event.currency}
            onPress={open('about-currency')}
            testID="demo.overviewHome.about.currency"
          />
        )}
      </SectionCard>
    ),
  };
}

function settingsCards(state: OverviewState): Halves {
  return {
    first: (
      <>
        <SectionCard heading="Guests’ page">
          <TapRow
            glyph="eye"
            label="Preview guests’ page"
            value=""
            onPress={open('settings-preview')}
            testID="demo.overviewHome.settings.preview"
          />
          <SettingSwitch
            label="Guests can write"
            help="Changes it for everyone on this event."
            start
            testID="demo.overviewHome.settings.guestsCanWrite"
          />
        </SectionCard>
        <SectionCard heading="Just for you">
          <SettingSwitch
            label="Mute this event"
            help="Nobody else on this event is affected."
            start={false}
            testID="demo.overviewHome.settings.mute"
          />
          <TapRow
            glyph="bell"
            label="Notification settings"
            value=""
            onPress={open('settings-notifications')}
            testID="demo.overviewHome.settings.notifications"
          />
        </SectionCard>
      </>
    ),
    second: (
      <SectionCard heading="Manage">
        {manageFor(state).map((key) => (
          <ManageRow
            key={key}
            glyph={MANAGE[key].glyph}
            label={MANAGE[key].label}
            line={MANAGE[key].line}
            removes={MANAGE[key].removes}
            onPress={key === 'duplicate' ? go(EXISTING_FLOWS.duplicate) : open(MANAGE[key].to)}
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
