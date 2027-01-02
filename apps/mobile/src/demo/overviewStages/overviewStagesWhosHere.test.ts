import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { W } from '../whosHere/WhosHereModel.ts';
import { OVERVIEW_STAGES_BOARDS } from './OverviewStagesBoards.ts';
import { countsStack, stationFit } from './overviewStagesFit.ts';
import { coverPanelOf } from './overviewStagesPanel.ts';
import {
  DESTINATIONS,
  STAGE_STATES,
  type StageState,
  cover,
  staffFacts,
  staffHere,
  undoCover,
  vacancies,
} from './overviewStagesRules.ts';
import { TOLD } from './overviewStagesSample.ts';
import {
  GROUP_JEWEL,
  ONE_PANE_STATES,
  STANDINGS,
  WHOS_STATES,
  holdsRoster,
  padGroups,
  peopleOf,
  standingCounts,
  stationRows,
  switchHeard,
  whosAtOf,
  whosHereHref,
  whosHereStateHref,
  whosHereView,
  whosViewOf,
} from './overviewStagesWhosHere.ts';

const { now: NOW, event } = TOLD.day;
const ZONE = event.timeZone;
const source = (name: string) => readFileSync(join(import.meta.dirname, name), 'utf8');
const rows = (state: keyof typeof TOLD, covers = true) =>
  stationRows(TOLD[state].staff, NOW, ZONE, covers);
const row = (state: keyof typeof TOLD, station: string) =>
  rows(state).find((one) => one.station === station);

describe('Who’s here for the wedding, as boards 101 to 103 draw it', () => {
  it('lists the stations after the move by how they stand, the emptied one counting its open place', () => {
    const after = rows('dayVacated');

    expect(after.map((one) => [one.station, one.standing, one.count])).toEqual([
      ['Hot kitchen', 'unstaffed', '0 of 1 here'],
      ['Bar', 'full', '1 of 1 here'],
      ['Garden room', 'full', '1 of 1 here'],
      ['Main hall', 'full', '2 of 2 here'],
      ['Pass', 'none', null],
      ['Pastry', 'none', null],
    ]);
    expect(standingCounts(after)).toEqual({ unstaffed: 1, part: 0, full: 3, none: 2 });
    expect(row('dayVacated', 'Hot kitchen')).toMatchObject({
      line: 'Bisi Okon was moved to Bar at 18:12',
      warn: 'No lead',
      cover: true,
    });
    expect(row('dayVacated', 'Bar')).toMatchObject({
      line: 'Ngozi Eze · covered by Bisi',
      warn: null,
      cover: false,
      here: ['Bisi Okon'],
      absent: ['Ngozi Eze'],
      covering: 'Covering for Ngozi Eze',
    });
    expect(row('dayVacated', 'Main hall')?.here).toEqual(['Sade Bankole', 'Wale Akande']);
  });

  it('reads a station aloud: its name, its count where it shows one, the move, and that it has no lead', () => {
    expect(row('dayVacated', 'Hot kitchen')?.heard).toBe(
      'Hot kitchen. 0 of 1 here. Bisi Okon was moved to Bar at 18:12. This station has no lead.',
    );
    expect(row('dayVacated', 'Bar')?.heard).toBe('Bar. 1 of 1 here. Ngozi Eze is not here yet.');
    expect(row('dayVacated', 'Pass')?.heard).toBe('Pass. Nobody due now.');
    expect(row('day', 'Bar')?.heard).toBe('Bar. 0 of 1 here. Ngozi Eze is not here yet.');
    expect(source('StageWhosHere.tsx').match(/accessibilityLabel=\{row\.heard\}/g)).toHaveLength(2);
  });

  it('takes which stations have nobody from the Overview’s own rule, in every state with the roster', () => {
    const held = STAGE_STATES.filter((state) => holdsRoster(TOLD[state]));

    expect(held).toContain('dayVacated');
    expect(held).not.toContain('dayLarge');
    expect(held).not.toContain('planning');
    for (const state of held) {
      const { staff, now } = TOLD[state];
      const listed = stationRows(staff, now, ZONE, true);
      const nobody = listed.filter((one) => one.standing === 'unstaffed').map((one) => one.station);

      expect(nobody).toEqual(vacancies(staff, now).map((one) => one.station));
      expect(standingCounts(listed).unstaffed).toBe(staffFacts(staff, now).nobodyOn.length);
      expect(
        padGroups(listed)
          .find((group) => group.key === 'nobody')
          ?.rows.map((one) => one.station) ?? [],
      ).toEqual(nobody);
    }
  });

  it('leaves Staff here and Not here yet as they were when a move empties a station', () => {
    const before = TOLD.dayCoverLead.staff;
    const after = TOLD.dayVacated.staff;
    const ids = (staff: typeof before) =>
      peopleOf(staff, NOW, ZONE, true).notHere.map((one) => one.id);

    expect(staffHere(after)).toBe(staffHere(before));
    expect(ids(after)).toEqual(ids(before));
    expect(ids(after)).toEqual(['tariq', 'ngozi']);
    expect(peopleOf(after, NOW, ZONE, true).here).toHaveLength(5);
  });

  it('keeps the iPad’s Nobody here to the vacancies, and the stations nobody is due on in a list of their own', () => {
    const groups = padGroups(rows('dayVacated'));

    expect(groups.map((group) => [group.title, group.rows.map((one) => one.station)])).toEqual([
      ['Nobody here', ['Hot kitchen']],
      ['Staffed', ['Bar', 'Garden room', 'Main hall']],
      ['Nobody due now', ['Pass', 'Pastry']],
    ]);
    expect(padGroups(rows('daySameName')).map((group) => group.title)).toEqual([
      'Nobody here',
      'Somebody missing',
      'Staffed',
      'Nobody due now',
    ]);
    expect(GROUP_JEWEL).toEqual({ nobody: 'ruby', missing: 'topaz', staffed: null, none: null });
  });

  it('clears every vacancy count once Hot kitchen is filled and no other station is emptied', () => {
    const filled = cover(TOLD.dayVacated.staff, 'ifeoma', 'Hot kitchen', NOW);
    const listed = stationRows(filled?.staff ?? [], NOW, ZONE, true);

    expect(padGroups(listed).map((group) => [group.key, group.rows.length])).toEqual([
      ['staffed', 4],
      ['none', 2],
    ]);
    expect(standingCounts(listed).unstaffed).toBe(0);
    expect(switchHeard('stations', standingCounts(listed).unstaffed)).toBe('Stations');
  });

  it('says what the upright switch counts', () => {
    expect(switchHeard('stations', 1)).toBe('Stations · 1 with nobody here');
    expect(switchHeard('people', 2)).toBe('People · 2 not here yet');
    expect(switchHeard('people', 0)).toBe('People');
    expect(source('StageWhosHere.tsx')).toContain('accessibilityLabel={heard}');
  });

  it('turns every Cover off while offline, with the reason under it, and says the roster is not live with no Try again', () => {
    const page = source('StageWhosHere.tsx');

    expect(TOLD.dayOffline.offlineAsOf).toBe('18:07');
    expect(page.match(/<CoverPill/g)).toHaveLength(3);
    expect(page.match(/offline && <NeedsConnection/g)).toHaveLength(3);
    expect(page.match(/words="Cover"/g)).toHaveLength(1);
    expect(page).toContain('off={offline}');
    expect(page).toContain('disabled={off}');
    expect(page).toContain("glyph={offline ? 'wifiOff' : 'arrow'}");
    expect(page).toContain('const live = offline ? null : W.live(timeWords(told.now, zone));');
    expect(W.stale('18:07')).toBe('Not live · last updated 18:07. Reconnecting.');
    expect(page).toContain('<NotLive words={W.stale(told.offlineAsOf)}');
    expect(page.match(/\{notice\}/g)).toHaveLength(5);
    expect(page).toMatch(
      /<View style=\{styles\.main\}>\{head\}<\/View>[\s\S]*\{WHOS_WORDS\.stations\}[\s\S]*\{notice\}\s*<View style=\{styles\.columns\}>\s*<View style=\{styles\.main\}>\{peopleCards\}<\/View>\s*<View style=\{styles\.aside\}>\{stationCards\}<\/View>/,
    );
    expect(page).toMatch(/\{head\}\s*\{notice\}\s*<View style=\{styles\.switch\}/);
    expect(page).not.toMatch(/OfflineBand|onRetry|Try again"/);
  });

  it('offers Cover only where its panel opens', () => {
    const short = cover(TOLD.day.staff, 'sade', 'Bar', NOW);
    const hall = stationRows(short?.staff ?? [], NOW, ZONE, true).find(
      (one) => one.station === 'Main hall',
    );

    expect(hall).toMatchObject({ standing: 'part', count: '1 of 2 here', cover: false });
    for (const state of WHOS_STATES)
      for (const one of rows(state).filter((listed) => listed.cover))
        expect(coverPanelOf(TOLD[state].staff, one.station, NOW, ZONE)).not.toBeNull();
  });

  it('lists the people as board 102 has them, the longest late first and the latest in first', () => {
    const people = peopleOf(TOLD.dayVacated.staff, NOW, ZONE, true);

    expect(people.notHere).toMatchObject([
      {
        name: 'Tariq Hassan',
        initials: 'TH',
        facts: 'Kitchen porter · 16:00 to 21:00',
        pills: [{ tone: 'topaz', words: '2 h 12 min late' }],
        addMobile: true,
        call: false,
        cover: null,
      },
      {
        name: 'Ngozi Eze',
        facts: 'Bartender · Bar · 17:00 to 23:30',
        pills: [
          { tone: 'topaz', words: '1 h 12 min late' },
          { tone: 'emerald', words: 'Covered by Bisi Okon' },
        ],
        addMobile: false,
        call: true,
        cover: 'Bar',
      },
    ]);
    expect(people.missed.map((one) => [one.name, one.facts])).toEqual([
      ['Kunle Ajayi', 'Kitchen porter · 10:00 to 14:00'],
    ]);
    expect(people.here.map((one) => [one.name, one.facts, one.clockedIn])).toEqual([
      ['Chidi Okeke', 'Waiter · Garden room · 18:00 to 23:00', 'Clocked in at 17:58'],
      ['Wale Akande', 'Waiter · Main hall · 18:00 to 23:00', 'Clocked in at 17:54'],
      ['Sade Bankole', 'Waiter · Main hall · 18:00 to 23:00', 'Clocked in at 17:49'],
      ['Ifeoma Nduka', 'Floor lead · 16:00 to 01:00', 'Clocked in at 15:52'],
      ['Bisi Okon', 'Cook · Bar · 15:00 to 23:00', 'Clocked in at 14:51'],
    ]);
  });

  it('offers Cover to nobody who cannot move staff', () => {
    const people = peopleOf(TOLD.dayVacated.staff, NOW, ZONE, false);

    expect(rows('dayVacated', false).filter((one) => one.cover)).toEqual([]);
    expect(people.notHere.map((one) => [one.cover, one.addMobile, one.call])).toEqual([
      [null, false, false],
      [null, false, true],
    ]);
  });

  it('tells people of one name apart with the label the Overview gives them', () => {
    expect(row('daySameName', 'Bar')?.line).toBe('Ngozi Eze (Bartender) · 1 h 12 min late');
    expect(row('daySameName', 'Main hall')).toMatchObject({
      standing: 'part',
      count: '2 of 3 here',
      line: 'Ngozi Eze (Waiter) · 12 min late',
      cover: true,
    });
    expect(row('daySameAll', 'Main hall')?.here).toEqual([
      'Sade Bankole',
      'Wale Akande (Waiter, person 1 of 2)',
      'Wale Akande (Waiter, person 2 of 2)',
    ]);
    expect(row('dayCoverNames', 'Garden room')?.here).toEqual([
      'Chidi Okeke',
      'Wale Akande (Waiter, Garden room)',
    ]);
    const moved = cover(TOLD.daySameAll.staff, 'wale-hall', 'Bar', NOW);

    expect(stationRows(moved?.staff ?? [], NOW, ZONE, true)[0]).toMatchObject({
      station: 'Bar',
      standing: 'full',
      line: 'Ngozi Eze · covered by Wale Akande (Waiter, Bar)',
    });
  });

  it('covers from Who’s here with the Overview’s panel, a person’s row standing for their station', () => {
    const { staff } = TOLD.dayVacated;
    const page = source('StageWhosHere.tsx');
    const hot = cover(staff, 'ifeoma', 'Hot kitchen', NOW);

    expect(coverPanelOf(staff, 'Hot kitchen', NOW, ZONE)?.line).toBe(
      'Bisi Okon was moved to Bar at 18:12',
    );
    expect(coverPanelOf(staff, 'Bar', NOW, ZONE)?.line).toBe(
      'Ngozi Eze · Bartender · 17:00 to 23:30',
    );
    expect(coverPanelOf(staff, 'Pass', NOW, ZONE)).toBeNull();
    expect(standingCounts(stationRows(hot?.staff ?? [], NOW, ZONE, true))).toEqual({
      unstaffed: 0,
      part: 0,
      full: 4,
      none: 2,
    });
    expect(
      hot == null ? null : stationRows(undoCover(hot.staff, hot.move).staff, NOW, ZONE, true),
    ).toEqual(rows('dayVacated'));
    expect(page).toContain('const { told, setTold, bar, setBar } = useVisitEvent(seen);');
    expect(page).toContain('onPress={() => onCover(station)}');
    expect(page).toContain('station={cover}');
    expect(page).toContain('{covering.panel}');
  });

  it('keeps one roster for the two pages: the one in front writes, the one behind takes it on its return', () => {
    const shared = source('StageCovering.tsx');

    expect(shared).toContain(
      'if (inFront.current) keepVisit(kept(visitNow(), id, { told, bar }));',
    );
    expect(shared).toMatch(/return \(\) => \{\s+inFront\.current = false;/);
    expect(source('StageScreen.tsx')).toContain(
      'const { told, setTold, bar, setBar } = useVisitEvent(seen);',
    );
  });

  it('opens from the Overview on Stations or People, and only for the wedding on its day', () => {
    expect(whosHereView('station', true, TOLD.dayVacated)).toBe('stations');
    expect(whosHereView('stations', true, TOLD.dayVacatedStale)).toBe('stations');
    expect(whosHereView('whosHere', false, TOLD.day)).toBe('people');
    expect(whosHereView('whosHere', true, TOLD.day)).toBeNull();
    expect(whosHereView('hours', false, TOLD.day)).toBeNull();
    expect(whosHereView('station', false, TOLD.dayLarge)).toBeNull();
    expect(whosHereView('whosHere', false, TOLD.planning)).toBeNull();
    expect(whosHereHref('evt-wed-4', 'people')).toBe(
      '/demo/overview-stages-whos-here?event=evt-wed-4&view=people',
    );
    expect(whosViewOf('people')).toBe('people');
    expect(whosViewOf(undefined)).toBe('stations');
    expect(whosViewOf('hours')).toBe('stations');
    expect(source('StageScreen.tsx')).toContain('const view = whosHereView(to, phone, told);');
    expect(source('StageWhosHere.tsx')).toContain(
      '<StageDestination to="whosHere" event={seen.told.event.id} />',
    );
  });

  it('links each state it draws once, as a fresh start with no message', () => {
    const hrefs = OVERVIEW_STAGES_BOARDS.map((board) => board.href);

    expect(whosHereStateHref('dayVacated')).toBe(
      '/demo/overview-stages-whos-here?state=dayVacated',
    );
    const onePane: readonly StageState[] = ONE_PANE_STATES;
    for (const state of WHOS_STATES) expect(holdsRoster(TOLD[state])).toBe(true);
    for (const state of WHOS_STATES.filter((one) => !onePane.includes(one)))
      expect(hrefs.filter((href) => href === whosHereStateHref(state))).toHaveLength(1);
    expect(
      hrefs.filter((href) =>
        onePane.some((state) => href.startsWith(`${whosHereStateHref(state)}&`)),
      ),
    ).toEqual([
      whosHereStateHref('dayLongLate', { view: 'people' }),
      whosHereStateHref('dayNarrow', { view: 'people' }),
      whosHereStateHref('dayNarrow', { view: 'people', at: 'cover' }),
      whosHereStateHref('dayCoverOpen', { view: 'people' }),
      whosHereStateHref('dayCoverLong', { view: 'people', at: 'end' }),
      whosHereStateHref('dayNarrowCoverOffline', { view: 'people', at: 'end' }),
    ]);
    expect(whosHereStateHref('day', { view: 'people', at: 'cover' })).toBe(
      '/demo/overview-stages-whos-here?state=day&view=people&at=cover',
    );
    expect(['cover', 'end', 'top', undefined].map(whosAtOf)).toEqual(['cover', 'end', null, null]);
    expect(source('StageWhosHere.tsx')).toContain('seen={fresh ? { ...seen, bar: null } : seen}');
  });

  it('keeps every word whole at the accessibility sizes: the app’s title and its cap, a name over its count', () => {
    const page = source('StageWhosHere.tsx');

    expect(page).toContain('const title = useTitleCap(`overviewStages.whosHere|${kind}`, TITLE);');
    expect(page).toContain('<TitleCap.Provider value={capUnderName(fontScale, title.cap)}>');
    expect(page.match(/onDrawn=\{onTitle\}/g)).toHaveLength(2);
    expect(page).toContain('const countUnder = stacked || fit.countUnder;');
    expect(page).toContain("<DottedParts parts={row.line.split(' · ')} size={15}");
    expect(page).toContain("<DottedParts key={line} parts={line.split(' · ')} size={15}");
    expect(page).toContain("<DottedParts parts={person.facts.split(' · ')} size={15}");
    expect(page).not.toContain('unitsKept');
    expect(page).toContain('const coverUnder = stacked || fit.coverUnder;');
    expect(page).toContain('backgroundImage: BOARD.footFade,');
    expect(page.match(/<BarWords/g)).toHaveLength(2);
  });

  it('keeps a station’s longest word whole beside its count and Cover, or puts the count under the name', () => {
    const PAGE_AND_CARD = 68;
    const AT = {
      1: { kitchen: 60.7, bar: 27.1, count: 69, cover: 89.6 },
      1.3: { kitchen: 78.9, bar: 35.2, count: 89.3, cover: 102.4 },
      1.353: { kitchen: 82.1, bar: 36.6, count: 93, cover: 104.7 },
    } as const;
    const SCALES = [1, 1.3, 1.353] as const;
    const under = (screen: number, name: 'kitchen' | 'bar') =>
      SCALES.map((scale) => {
        const { count, cover, [name]: word } = AT[scale];
        const fit = stationFit({ row: screen - PAGE_AND_CARD, word, opens: true, count, cover });

        expect(fit.coverUnder).toBe(false);

        return fit.countUnder;
      });

    expect(under(360, 'kitchen')).toEqual([false, true, true]);
    expect(under(375, 'kitchen')).toEqual([false, true, true]);
    expect(under(393, 'kitchen')).toEqual([false, false, false]);
    for (const screen of [360, 375, 393])
      expect(under(screen, 'bar')).toEqual([false, false, false]);
  });

  it('puts Cover under the name too once a word needs the room beside it, and asks nothing of a row with neither', () => {
    const row = 292;
    const parts = { row, opens: true, count: 93, cover: 105 };

    expect(stationFit({ ...parts, word: 157 })).toEqual({ countUnder: true, coverUnder: false });
    expect(stationFit({ ...parts, word: 158 })).toEqual({ countUnder: true, coverUnder: true });
    expect(stationFit({ row, word: 292, opens: false, count: 0, cover: 0 })).toEqual({
      countUnder: false,
      coverUnder: false,
    });
  });

  it('puts the four counts one under another once their longest word is wider than its quarter', () => {
    const PAGE = 40;
    const UNSTAFFED = { 1: 60, 1.118: 67, 1.235: 74, 1.353: 81.5 } as const;
    const under = (screen: number) =>
      ([1, 1.118, 1.235, 1.353] as const).map((scale) =>
        countsStack({ card: screen - PAGE, word: UNSTAFFED[scale], counts: STANDINGS.length }),
      );

    expect(under(360)).toEqual([false, true, true, true]);
    expect(under(375)).toEqual([false, false, true, true]);
    expect(under(393)).toEqual([false, false, true, true]);
    expect(countsStack({ card: 0, word: 60, counts: STANDINGS.length })).toBe(false);

    const page = source('StageWhosHere.tsx');

    expect(page).toContain('const countsUnder = stacked || fit.under;');
    expect(page).toContain(
      '<MeasuredWords words={fit.words} size={13} weight="medium" onWidth={fit.onWidth} />',
    );
    expect(page).toContain('style={[styles.counts, countsUnder && styles.countsStacked]}');
    expect(page).toContain('onLayout={fit.onCard}');
  });

  it('hands over what no board draws to the page that says what the product opens', () => {
    const page = source('StageWhosHere.tsx');
    const handed = [
      'addStaff',
      'whosPeople',
      'whosHours',
      'staffSearch',
      'hours',
      'door',
      'addMobile',
      'call',
    ] as const;

    for (const to of handed) {
      expect(page).toContain(`go('${to}')`);
      expect(DESTINATIONS[to].opens).not.toBe('');
    }
    expect(page).toContain(
      'const go: Go = (to) => router.push(hrefOf(to, null, told.event.id) as Href);',
    );
  });
});
