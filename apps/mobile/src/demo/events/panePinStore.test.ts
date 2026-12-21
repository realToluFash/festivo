import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { pinStore } from './panePinStore.ts';

const demo = join(import.meta.dirname, '..');
const read = (path: string) => readFileSync(join(demo, path), 'utf8');

describe('the row a landscape pane holds above its scroll (sc-199193)', () => {
  it('holds the row its last owner gave it and tells the host', () => {
    const store = pinStore();
    const told = vi.fn();
    store.subscribe(told);
    const owner = {};
    store.set(owner, 'Staff');

    expect(store.get()).toBe('Staff');
    expect(told).toHaveBeenCalledTimes(1);
  });

  it('lets go only of its own owner’s row, so an area leaving does not clear the next', () => {
    const store = pinStore();
    const leaving = {};
    const coming = {};
    store.set(leaving, 'Guests');
    store.set(coming, 'Menu');
    store.clear(leaving);

    expect(store.get()).toBe('Menu');
    store.clear(coming);
    expect(store.get()).toBeNull();
  });

  it('gives the host its owner’s own spacing, and drops it with the row', () => {
    const store = pinStore();
    const owner = {};
    const own = { paddingBottom: 0 };
    store.set(owner, 'People', own);

    expect(store.host()).toBe(own);
    store.set({}, 'Budget');
    expect(store.host()).toBeNull();
    store.clear(owner);
    store.set(owner, 'People', own);
    store.clear(owner);
    expect(store.host()).toBeNull();
  });

  it('stops telling a host that has gone', () => {
    const store = pinStore();
    const told = vi.fn();
    store.subscribe(told)();
    store.set({}, 'Budget');

    expect(told).not.toHaveBeenCalled();
  });

  it('is above the scroll in the landscape event pane, and in Guests’ and Messages’ list columns', () => {
    expect(read('events/EventFrame.tsx')).toMatch(
      /<PinHost store=\{pin\} style=\{styles\.paneTop\} \/>\s*<ScrollView/u,
    );
    expect(read('guests/GuestsScreen.tsx')).toMatch(
      /<PinHost store=\{listTop\} style=\{styles\.listTop\} \/>\s*<ScrollView/u,
    );
    expect(read('messages/MessagesScreen.tsx')).toMatch(
      /<PinHost store=\{listTop\} style=\{styles\.listTop\} \/>\s*<ScrollView/u,
    );
  });

  it.each([
    ['every area title', 'events/EventFrame.tsx', /<Pinned>\s*<BellRow>/u],
    ['Guests', 'guests/GuestsParts.tsx', /<Pinned>\s*<View\s+style=\{under \|\| line/u],
    ['Messages', 'messages/MessagesList.tsx', /const title = \(\s*<Pinned>/u],
    ['Budget', 'budget/BudgetParts.tsx', /<Pinned>\s*<View style=\{styles\.title\}>/u],
    ['People', 'people/PeopleFrame.tsx', /const head = \(\s*<Pinned host=\{styles\.heldOwnGap\}>/u],
  ])('holds %s’s row', (_, path, row) => {
    expect(read(path)).toMatch(row);
  });

  it('keeps People’s 16 pt gap under its event line when held, so its blocks start where they did', () => {
    const people = read('people/PeopleFrame.tsx');
    expect(people).toMatch(/titleInEvent: \{[^}]*paddingBottom: tokens\.spaceXl/u);
    expect(people).toMatch(/heldOwnGap: \{ paddingBottom: 0 \}/u);
  });

  it('leaves Overview’s event card, Assistant and bell in the scroll, as the app does', () => {
    expect(read('events/EventPage.tsx')).not.toMatch(/<Pinned>/u);
  });
});
