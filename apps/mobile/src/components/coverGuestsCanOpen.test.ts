import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (name: string) => readFileSync(join('src', 'components', name), 'utf8');
const parts = read('EventPartEdits.tsx');
const cover = parts.slice(parts.indexOf('function CoverEdit('), parts.indexOf('const styles ='));
const choose = cover.slice(
  cover.indexOf('async function choose('),
  cover.indexOf('async function use('),
);
const failed = choose.slice(choose.indexOf('} catch'));
const newEvent = read('NewEvent.tsx');

describe('Guests can open the whole picture, in the app (sc-203585)', () => {
  it('turns off for every new photo, and is sent only for a picture with more to open', () => {
    expect(choose).toContain('setGuestsCanOpen(false);');
    expect(cover).toContain('guestsCanOpen: guestsCanOpen && whole,');
    expect(newEvent).toContain('guestsCanOpen: guestsCanOpen && whole,');
    expect(newEvent.slice(newEvent.indexOf('async function choosePhoto('))).toContain(
      'setGuestsCanOpen(false);',
    );
  });

  it('gives back the photo, position, description and switch when a new photo fails', () => {
    for (const kept of ['Photo(', 'Position(', 'Described(', 'GuestsCanOpen('])
      expect(failed).toContain(`set${kept}settled.current.`);
  });

  it('keeps for a failed pick what the screen held once the picker closed, not when it opened', () => {
    const kept = 'settled.current = latest.current;';
    const picks = [choose, newEvent.slice(newEvent.indexOf('async function choosePhoto('))];

    expect(choose).toContain(`if (latest.current.photo.kind !== 'uploading') ${kept}`);
    expect(picks[1]).toContain(`if (!uploading.current) ${kept}`);
    for (const pick of picks)
      expect(pick.indexOf(kept)).toBeGreaterThan(pick.indexOf('await launchImageLibraryAsync('));
    for (const screen of [cover, newEvent])
      expect(screen).toContain('latest.current = { photo, position, described, guestsCanOpen };');
  });

  it('warns only about the saved card, while guests can open it', () => {
    expect(cover).toContain(
      "const stale = photo.kind === 'saved' && guestsCanOpen && photo.cover.outOfDate === true;",
    );
  });

  it('puts focus on the switch after Stop showing it, and on Change photo after Replace', () => {
    expect(cover).toMatch(/setGuestsCanOpen\(false\);\s+takeFocus\(switchRef\.current\);/u);
    expect(choose).toContain('if (fromStale) takeFocus(changeRef.current);');
  });
});
