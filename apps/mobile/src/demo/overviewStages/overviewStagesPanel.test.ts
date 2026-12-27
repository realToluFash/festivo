import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import en from '../../i18n/locales/en.json';
import { W } from '../whosHere/WhosHereModel.ts';
import {
  PANEL_WORDS,
  coverChanges,
  coverPanelOf,
  moveWords,
  stationCount,
} from './overviewStagesPanel.ts';
import { type Staffer, WORDS, cover, undoCover } from './overviewStagesRules.ts';
import { COVERING, TOLD, retried } from './overviewStagesSample.ts';

const { staff, now, event } = TOLD.day;
const ZONE = event.timeZone;
const AT = now;
const HOT = 'Hot kitchen';
const GARDEN = 'Garden room';

function rows(roster: readonly Staffer[]) {
  return coverPanelOf(roster, 'Bar', now, ZONE)?.candidates.map((one) => [
    one.name,
    one.line,
    one.warnings,
  ]);
}

function changes(id: string | null) {
  return coverChanges(staff, 'Bar', id, now).map((one) => [
    one.station,
    one.before,
    one.after,
    one.was,
    one.becomes,
    one.standing,
  ]);
}

function source(file: string): string {
  return readFileSync(join(import.meta.dirname, file), 'utf8');
}

describe('Cover’s panel, as boards 81 to 83 draw it', () => {
  it('names the station and whoever it waits on, then everyone else here in the boards’ order', () => {
    const panel = coverPanelOf(staff, 'Bar', now, ZONE);

    expect([panel?.title, panel?.line]).toEqual([
      'Cover Bar',
      'Ngozi Eze · Bartender · 17:00 to 23:30',
    ]);
    expect(rows(staff)).toEqual([
      ['Ifeoma Nduka', 'No station', []],
      ['Sade Bankole', 'Main hall · 2 of 2 here', []],
      ['Wale Akande', 'Main hall · 2 of 2 here', []],
      [
        'Bisi Okon',
        'Hot kitchen · 1 of 1 here',
        ['Leads Hot kitchen. If they move, it has no lead.', 'Leaves Hot kitchen with nobody here'],
      ],
      ['Chidi Okeke', 'Garden room · 1 of 1 here', ['Leaves Garden room with nobody here']],
    ]);
    expect(panel?.candidates[3]?.heard).toBe(
      'Bisi Okon, Hot kitchen · 1 of 1 here. Leads Hot kitchen. If they move, it has no lead. Leaves Hot kitchen with nobody here.',
    );
    expect(coverPanelOf(staff, GARDEN, now, ZONE)).toBeNull();
    expect([PANEL_WORDS.everyoneElse, PANEL_WORDS.whatItDoes, PANEL_WORDS.noStation]).toEqual([
      'Everyone else here',
      'What this move does',
      'No station',
    ]);
  });

  it('puts a move that leaves a station without its lead last, though the station stays staffed', () => {
    const led = staff.map((one) => (one.id === 'sade' ? { ...one, leads: 'Main hall' } : one));
    const short = staff.map((one) => (one.id === 'tariq' ? { ...one, station: 'Main hall' } : one));

    expect(rows(led)?.map(([name]) => name)).toEqual([
      'Ifeoma Nduka',
      'Wale Akande',
      'Sade Bankole',
      'Bisi Okon',
      'Chidi Okeke',
    ]);
    expect(rows(led)?.[2]).toEqual([
      'Sade Bankole',
      'Main hall · 2 of 2 here',
      ['Leads Main hall. If they move, it has no lead.'],
    ]);
    expect(stationCount(short, 'Main hall', now)).toEqual({ here: 2, due: 3 });
    expect(rows(short)?.slice(1, 3)).toEqual([
      ['Sade Bankole', 'Main hall · 2 of 3 here', []],
      ['Wale Akande', 'Main hall · 2 of 3 here', []],
    ]);
  });

  it('says what the move does to the station covered and to the one left, for whoever is chosen', () => {
    expect(changes('ifeoma')).toEqual([
      ['Bar', '0 of 1', '1 of 1 here', 'Unstaffed', 'Fully staffed', 'full'],
    ]);
    expect(changes('sade')).toEqual([
      ['Bar', '0 of 1', '1 of 1 here', 'Unstaffed', 'Fully staffed', 'full'],
      ['Main hall', '2 of 2', '1 of 2 here', 'Fully staffed', 'Partially staffed', 'part'],
    ]);
    expect(changes('bisi')).toEqual([
      ['Bar', '0 of 1', '1 of 1 here', 'Unstaffed', 'Fully staffed', 'full'],
      [HOT, '1 of 1', '0 of 1 here', 'Fully staffed', 'Unstaffed, no lead', 'need'],
    ]);
    expect(changes('chidi')[1]).toEqual([
      GARDEN,
      '1 of 1',
      '0 of 1 here',
      'Fully staffed',
      'Unstaffed',
      'need',
    ]);
    expect(coverChanges(staff, 'Bar', 'ifeoma', now)[0]?.heard).toBe(
      'Bar: 0 of 1, then 1 of 1 here. Unstaffed, then Fully staffed.',
    );
  });

  it('shows nothing under What this move does with nobody chosen, and names the button for the station alone', () => {
    expect([changes(null), changes('ngozi'), changes('nobody')]).toEqual([[], [], []]);
    expect([moveWords(staff, 'Bar', null), moveWords(staff, 'Bar', 'ifeoma')]).toEqual([
      'Move to Bar',
      'Move Ifeoma Nduka to Bar',
    ]);
    expect(source('StageCoverPanel.tsx')).toContain('const preview = changes.length > 0 && (');
  });

  it('counts somebody covering once with the person they stand in for', () => {
    const moved = cover(staff, 'ifeoma', 'Bar', AT);
    if (moved == null) throw new Error('Nobody was moved.');

    expect(stationCount(staff, 'Bar', now)).toEqual({ here: 0, due: 1 });
    expect(stationCount(moved.staff, 'Bar', now)).toEqual({ here: 1, due: 1 });
    expect(coverPanelOf(moved.staff, 'Bar', now, ZONE)?.line).toBe(
      'Ngozi Eze · Bartender · 17:00 to 23:30',
    );
    expect(stationCount(undoCover(moved.staff, moved.move).staff, 'Bar', now)).toEqual({
      here: 0,
      due: 1,
    });
  });

  it('holds the move off with no connection: the notice over a button that is off, nothing sent or kept', () => {
    const panel = source('StageCoverPanel.tsx');
    const screen = source('StageScreen.tsx');

    expect(TOLD.dayCoverOffline).toEqual({ ...TOLD.day, offlineAsOf: '18:12' });
    expect(COVERING.dayCoverOffline).toEqual({ station: 'Bar', chosen: 'ifeoma' });
    expect(retried(TOLD.dayCoverOffline)).toEqual(TOLD.day);
    expect(WORDS.needsConnection).toBe(W.needsConnection);
    expect(WORDS.needsConnection).toBe(en.service.team.needsConnection);
    expect(source('overviewStagesRules.ts')).not.toContain('Needs a connection');
    expect(panel).toContain('disabled={!connected}');
    expect(panel).toContain('{!connected && (');
    expect(source('StageCovering.tsx')).toContain(
      'if (covering?.chosen == null || !connected) return;',
    );
    expect(screen).not.toContain('WhosHereScreen');
  });

  it('tells two people of one name apart by their station, and moves and puts back only the one chosen', () => {
    const roster = TOLD.dayCoverNames.staff;
    const wales = coverPanelOf(roster, 'Bar', now, ZONE)?.candidates.filter((one) =>
      one.id.startsWith('wale'),
    );
    const moved = cover(roster, 'wale-garden', 'Bar', AT);
    if (moved == null) throw new Error('Nobody was moved.');

    expect(wales?.map((one) => [one.id, one.name, one.line])).toEqual([
      ['wale-garden', 'Wale Akande (Waiter, Garden room)', 'Garden room · 2 of 2 here'],
      ['wale', 'Wale Akande (Waiter, Main hall)', 'Main hall · 2 of 2 here'],
    ]);
    expect(wales?.[0]?.heard).toBe('Wale Akande, Waiter, Garden room, Garden room · 2 of 2 here.');
    expect(moveWords(roster, 'Bar', 'wale-garden')).toBe(
      'Move Wale Akande (Waiter, Garden room) to Bar',
    );
    expect(
      moved.staff.filter((one) => one.name === 'Wale Akande').map((one) => one.station),
    ).toEqual(['Main hall', 'Bar']);
    expect(undoCover(moved.staff, moved.move).staff.map((one) => one.station)).toEqual(
      roster.map((one) => one.station),
    );

    const other = cover(moved.staff, 'wale', GARDEN, AT);
    const chosen = cover(moved.staff, 'wale-garden', 'Main hall', AT);
    if (other == null || chosen == null) throw new Error('Neither Wale Akande could be moved.');

    expect(undoCover(other.staff, moved.move).refused).toBeNull();
    expect([undoCover(chosen.staff, moved.move).refused, chosen.move.number]).toEqual([
      'movedAgain',
      2,
    ]);
  });
});
