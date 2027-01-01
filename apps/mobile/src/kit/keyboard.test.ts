import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  ANDROID_RAISE_LOOK_MS,
  ANDROID_RAISE_LOOKS,
  SETTLED_MS,
  barOver,
  bottomOverKeys,
  endRaiseWatch,
  holdKeysForAsk,
  focusWaitsForArrival,
  hiddenAtFoot,
  keysOnScreen,
  keysOrBarTop,
  keysReach,
  sheetPinnedBelowTop,
  stepAvoidsKeys,
  stepFoot,
  offsetShowingFoot,
  offsetShowingList,
} from './keyboard.ts';

describe('bottomOverKeys', () => {
  it('rests where it was asked to while the keys are down', () => {
    expect(bottomOverKeys(120, 800, null, 16)).toBe(120);
  });

  it('rides the gap above keys that rise past its rest', () => {
    expect(bottomOverKeys(120, 800, 500, 16)).toBe(316);
  });

  it('stays at its rest over keys too low to reach it', () => {
    expect(bottomOverKeys(120, 800, 760, 16)).toBe(120);
  });
});

describe('focusWaitsForArrival', () => {
  it('holds the opening field until the screen has slid in on Android', () => {
    expect(focusWaitsForArrival('android')).toBe(true);
  });

  it('leaves autoFocus to raise the keys with the slide on iOS', () => {
    expect(focusWaitsForArrival('ios')).toBe(false);
  });
});

describe('offsetShowingFoot', () => {
  const sight = { offset: 0, shown: 300, margin: 16 };

  it('brings a field that fits wholly into sight, as offsetIntoView', () => {
    expect(offsetShowingFoot({ ...sight, contentY: 400, height: 120 })).toBe(236);
    expect(offsetShowingFoot({ ...sight, contentY: 100, height: 120 })).toBeNull();
  });

  it('scrolls back up to a field above the sight, or cut by its top edge (sc-214522)', () => {
    expect(offsetShowingFoot({ ...sight, offset: 500, contentY: 100, height: 120 })).toBe(84);
    expect(offsetShowingFoot({ ...sight, offset: 500, contentY: 490, height: 120 })).toBe(474);
    expect(offsetShowingFoot({ ...sight, offset: 500, contentY: 490, height: 290 })).toBe(485);
  });

  it('keeps the top of a field that fits only without its margins in sight, sc-111447', () => {
    expect(offsetShowingFoot({ ...sight, contentY: 400, height: 290 })).toBe(395);
    expect(offsetShowingFoot({ ...sight, contentY: 400, height: 300 })).toBe(400);
  });

  it('shows the foot of a field taller than the sight, where its error comes', () => {
    expect(offsetShowingFoot({ ...sight, contentY: 400, height: 340 })).toBe(456);
  });

  it('leaves a tall field whose foot is already in sight where it is', () => {
    expect(offsetShowingFoot({ ...sight, offset: 300, contentY: 200, height: 340 })).toBeNull();
  });
});

describe('holdKeysForAsk', () => {
  const keys = (up: boolean, focused: string | null) => ({
    focused: () => focused,
    up: () => up,
    putDown: vi.fn(),
    raise: vi.fn(),
  });

  it('puts the keys down over a focused field and gives them back to it on Keep editing', () => {
    const env = keys(true, 'name');
    const back = holdKeysForAsk(env);
    expect(env.putDown).toHaveBeenCalledOnce();
    expect(back(true)).toBe('name');
    expect(env.raise).toHaveBeenCalledWith('name');
  });

  it('leaves keys that were already down down', () => {
    const env = keys(false, 'name');
    const back = holdKeysForAsk(env);
    expect(back(true)).toBeNull();
    expect(env.putDown).not.toHaveBeenCalled();
    expect(env.raise).not.toHaveBeenCalled();
  });

  it('does nothing with no field focused', () => {
    const env = keys(true, null);
    expect(holdKeysForAsk(env)(true)).toBeNull();
    expect(env.putDown).not.toHaveBeenCalled();
  });

  it('raises nothing when the ask closes without being kept', () => {
    const env = keys(true, 'name');
    expect(holdKeysForAsk(env)(false)).toBeNull();
    expect(env.raise).not.toHaveBeenCalled();
  });

  describe('the field under the ask on Android (sc-117893)', () => {
    const inertKeys = (up: boolean) => {
      const steps: string[] = [];
      const env = {
        ...keys(up, 'name'),
        putDown: vi.fn(() => steps.push('down')),
        raise: vi.fn(() => steps.push('raise')),
        inert: vi.fn((field: string) => {
          steps.push(`inert ${field}`);

          return () => steps.push(`back ${field}`);
        }),
      };

      return { env, steps };
    };

    it('gives up input focus before the keys go down, so it is not handed straight back', () => {
      const { env, steps } = inertKeys(true);
      holdKeysForAsk(env);
      expect(steps).toEqual(['inert name', 'down']);
    });

    it('takes focus again before Keep editing raises the keys on it', () => {
      const { env, steps } = inertKeys(true);
      holdKeysForAsk(env)(true);
      expect(steps).toEqual(['inert name', 'down', 'back name', 'raise']);
    });

    it('takes focus again with the keys left down when the ask closes another way', () => {
      const { env, steps } = inertKeys(true);
      holdKeysForAsk(env)(false);
      expect(steps).toEqual(['inert name', 'down', 'back name']);
    });

    it('gives up input focus with the keys already down, and takes it again with them left down', () => {
      const { env, steps } = inertKeys(false);
      const back = holdKeysForAsk(env);
      expect(steps).toEqual(['inert name']);
      expect(back(true)).toBeNull();
      expect(steps).toEqual(['inert name', 'back name']);
    });

    const keysDown = (focused: string | null) => {
      const steps: string[] = [];
      const env = {
        ...keys(false, focused),
        putDown: vi.fn(() => steps.push('down')),
        raise: vi.fn(() => steps.push('raise')),
        inert: vi.fn((field: string) => {
          steps.push(`inert ${field}`);

          return () => steps.push(`back ${field}`);
        }),
        focusKeysDown: vi.fn((field: string) => steps.push(`focus ${field}`)),
      };

      return { env, steps };
    };

    it('hands Keep editing’s focus back to the field with the keys left down (sc-123319)', () => {
      const { env, steps } = keysDown('name');
      const back = holdKeysForAsk(env);
      expect(steps).toEqual(['inert name']);
      expect(back(true)).toBe('name');
      expect(steps).toEqual(['inert name', 'back name', 'focus name']);
    });

    it('leaves the field unfocused with the keys down when the ask closes another way (sc-123319)', () => {
      const { env, steps } = keysDown('name');
      expect(holdKeysForAsk(env)(false)).toBeNull();
      expect(steps).toEqual(['inert name', 'back name']);
    });

    it('focuses no field on Keep editing when none was focused as the ask opened (sc-123319)', () => {
      const { env, steps } = keysDown(null);
      expect(holdKeysForAsk(env)(true)).toBeNull();
      expect(steps).toEqual([]);
    });
  });

  describe('the looks after a raise on Android', () => {
    const watched = () => {
      const now = { up: true, focused: 'name' as string | null, mounted: true };
      const waiting = new Set<() => void>();
      const shownListeners = new Set<() => void>();
      const env = {
        focused: () => now.focused,
        up: () => now.up,
        putDown: vi.fn(),
        raise: vi.fn(),
        retry: {
          everyMs: 350,
          times: 3,
          later: (run: () => void) => {
            waiting.add(run);

            return () => waiting.delete(run);
          },
          onShown: (shown: () => void) => {
            shownListeners.add(shown);

            return () => shownListeners.delete(shown);
          },
          mounted: () => now.mounted,
        },
      };
      const keepEditing = () => {
        const back = holdKeysForAsk(env);
        now.up = false;
        now.focused = null;
        back(true);
      };
      const keysCome = () => {
        now.focused = 'name';
        now.up = true;
        shownListeners.forEach((shown) => shown());
      };
      const look = () => {
        const [run] = waiting;
        if (run == null) return;
        waiting.delete(run);
        run();
      };

      return { env, now, waiting, shownListeners, keepEditing, keysCome, look };
    };

    afterEach(endRaiseWatch);

    it('raises again while the field has focus and its keys are still down', () => {
      const { env, now, keepEditing, look } = watched();
      keepEditing();
      now.focused = 'name';
      look();
      expect(env.raise).toHaveBeenCalledTimes(2);
    });

    it('raises again when the field loses focus after a look that found it held', () => {
      const { env, now, keepEditing, keysCome, look } = watched();
      keepEditing();
      keysCome();
      look();
      expect(env.raise).toHaveBeenCalledTimes(1);
      now.focused = null;
      now.up = false;
      look();
      expect(env.raise).toHaveBeenCalledTimes(2);
      expect(env.raise).toHaveBeenLastCalledWith('name');
    });

    it('raises again when the keys of a second raise never come', () => {
      const { env, now, keepEditing, keysCome, look } = watched();
      keepEditing();
      keysCome();
      now.focused = null;
      now.up = false;
      look();
      now.focused = 'name';
      look();
      expect(env.raise).toHaveBeenCalledTimes(3);
    });

    it('leaves keys the person put away under the field down', () => {
      const { env, now, waiting, keepEditing, keysCome, look } = watched();
      keepEditing();
      keysCome();
      look();
      now.up = false;
      look();
      expect(env.raise).toHaveBeenCalledTimes(1);
      expect(waiting.size).toBe(0);
    });

    it('leaves keys the person put away before the first look down', () => {
      const { env, now, waiting, keepEditing, keysCome, look } = watched();
      keepEditing();
      keysCome();
      now.up = false;
      look();
      expect(env.raise).toHaveBeenCalledTimes(1);
      expect(waiting.size).toBe(0);
    });

    it('raises no more once the form gives focus up on purpose', () => {
      const { env, now, waiting, shownListeners, keepEditing, keysCome, look } = watched();
      keepEditing();
      keysCome();
      endRaiseWatch();
      now.focused = null;
      now.up = false;
      look();
      expect(env.raise).toHaveBeenCalledTimes(1);
      expect(waiting.size).toBe(0);
      expect(shownListeners.size).toBe(0);
    });

    it('raises no more once the field has left the screen', () => {
      const { env, now, waiting, shownListeners, keepEditing, look } = watched();
      keepEditing();
      now.mounted = false;
      look();
      expect(env.raise).toHaveBeenCalledTimes(1);
      expect(waiting.size).toBe(0);
      expect(shownListeners.size).toBe(0);
    });

    it('ends once another field has focus', () => {
      const { env, now, waiting, keepEditing, look } = watched();
      keepEditing();
      now.focused = 'search';
      look();
      expect(env.raise).toHaveBeenCalledTimes(1);
      expect(waiting.size).toBe(0);
    });

    it('stops after its last look and listens no more', () => {
      const { env, waiting, shownListeners, keepEditing, look } = watched();
      keepEditing();
      look();
      look();
      look();
      expect(env.raise).toHaveBeenCalledTimes(4);
      expect(waiting.size).toBe(0);
      expect(shownListeners.size).toBe(0);
    });

    it('is dropped as the next ask opens, so it cannot raise the keys over it', () => {
      const { waiting, shownListeners, keepEditing } = watched();
      keepEditing();
      holdKeysForAsk(watched().env);
      expect(waiting.size).toBe(0);
      expect(shownListeners.size).toBe(0);
    });

    it('goes on looking past the screen reader’s move to the field', () => {
      expect(ANDROID_RAISE_LOOKS * ANDROID_RAISE_LOOK_MS).toBeGreaterThan(SETTLED_MS);
    });
  });
});

describe('keysOnScreen (sc-121298)', () => {
  it('counts the keys of an iPhone SE, upright and on its side', () => {
    expect(keysOnScreen({ screenY: 667 - 260, height: 260 }, 667)).toBe(true);
    expect(keysOnScreen({ screenY: 375 - 162, height: 162 }, 375)).toBe(true);
  });

  it('does not count the bar over a hardware keyboard', () => {
    expect(keysOnScreen({ screenY: 667 - 55, height: 55 }, 667)).toBe(false);
  });

  it('does not count keys sliding off the screen', () => {
    expect(keysOnScreen({ screenY: 667, height: 260 }, 667)).toBe(false);
  });
});

describe('barOver (sc-121298)', () => {
  it('reads the bar iOS floats with Go over a hardware keyboard, on the hide that brings it', () => {
    expect(barOver({ screenY: 619, height: 48 }, 667)).toBe(48);
  });

  it('reads no bar under on-screen keys, or with nothing on screen', () => {
    expect(barOver({ screenY: 667 - 260, height: 260 }, 667)).toBe(0);
    expect(barOver({ screenY: 667, height: 48 }, 667)).toBe(0);
  });
});

describe('keysReach (sc-121298)', () => {
  it('reads how far up from the foot the keys reach, and 0 with them off the screen', () => {
    expect(keysReach({ screenY: 619, height: 48 }, 667)).toBe(48);
    expect(keysReach({ screenY: 667 - 260, height: 260 }, 667)).toBe(260);
    expect(keysReach({ screenY: 700, height: 48 }, 667)).toBe(0);
  });
});

describe('stepFoot (sc-121298)', () => {
  const keys = {
    measured: false,
    keysOnScreen: false,
    barOver: 0,
    keysUp: false,
    inSheet: false,
    safeBottom: 34,
    gap: 16,
    edge: 12,
  };

  it('rests the foot on the bar and turns the avoiding view off on an iPhone', () => {
    expect(stepFoot({ ...keys, barOver: 48 })).toEqual({ bottom: 64, avoids: false });
  });

  it('lets the avoiding view lift the foot over on-screen keys', () => {
    expect(stepFoot({ ...keys, barOver: 48, keysOnScreen: true, keysUp: true })).toEqual({
      bottom: 16,
      avoids: true,
    });
  });

  it('leaves a measured step to its cover, with no avoiding view', () => {
    expect(stepFoot({ ...keys, measured: true, barOver: 48 })).toEqual({
      bottom: 34,
      avoids: false,
    });
  });

  it('keeps the safe area with no keys, and the gap in a sheet', () => {
    expect(stepFoot(keys)).toEqual({ bottom: 34, avoids: true });
    expect(stepFoot({ ...keys, inSheet: true })).toEqual({ bottom: 16, avoids: true });
  });
});

describe('offsetShowingList (sc-123666)', () => {
  const sight = { offset: 600, shown: 300, margin: 16 };
  const under = { ...sight, fieldY: 800, boxY: 824, firstY: 900, firstFoot: 956 };

  it('rests the field at the top of the sight as the first suggestions arrive under the bar', () => {
    expect(offsetShowingList(under, true)).toBe(784);
  });

  it('rests the field at the top even when the first suggestion already peeks in', () => {
    expect(offsetShowingList({ ...under, fieldY: 640, firstY: 740, firstFoot: 796 }, true)).toBe(
      624,
    );
  });

  it('gives up the margins before the label, splitting what room is left', () => {
    expect(offsetShowingList({ ...under, firstY: 1020, firstFoot: 1076 }, true)).toBe(788);
    expect(offsetShowingList({ ...under, firstY: 1044, firstFoot: 1100 }, true)).toBe(800);
  });

  it('gives up the label, keeping the box and the first suggestion whole, where the sight is too short for all', () => {
    expect(offsetShowingList({ ...under, firstY: 1050, firstFoot: 1106 }, true)).toBe(822);
    expect(offsetShowingList({ ...under, firstY: 1060, firstFoot: 1116 }, true)).toBe(824);
  });

  it('gives up the box only where the box and the first suggestion cannot both show', () => {
    expect(offsetShowingList({ ...under, firstY: 1100, firstFoot: 1156 }, true)).toBe(872);
  });

  it('leaves a set that replaces one in view in place', () => {
    expect(offsetShowingList({ ...under, offset: 784 }, false)).toBeNull();
  });

  it('brings back a set that arrives while the list sits under the bar', () => {
    expect(offsetShowingList({ ...under, offset: 500 }, false)).toBe(784);
  });

  it('stays put when the field already rests at the top', () => {
    expect(offsetShowingList({ ...under, offset: 784 }, true)).toBeNull();
  });
});

describe('hiddenAtFoot (sc-137714)', () => {
  const scroll = { y: 100, height: 200 };

  it('hides nothing when what sits below starts at the scroll view’s foot or under it', () => {
    expect(hiddenAtFoot(scroll, [300, null])).toBe(0);
    expect(hiddenAtFoot(scroll, [320, 400])).toBe(0);
  });

  it('counts the composer reaching into the scroll view', () => {
    expect(hiddenAtFoot(scroll, [260, null])).toBe(40);
  });

  it('counts the keyboard as well, whichever reaches higher', () => {
    expect(hiddenAtFoot(scroll, [260, 230])).toBe(70);
    expect(hiddenAtFoot(scroll, [230, 260])).toBe(70);
  });

  it('hides the whole view at most', () => {
    expect(hiddenAtFoot(scroll, [50, null])).toBe(200);
  });
});

describe('a step and the keys (sc-82164)', () => {
  it('lifts with the avoiding view only on an iPhone', () => {
    expect(stepAvoidsKeys('ios', true)).toBe(true);
    expect(stepAvoidsKeys('ios', false)).toBe(false);
    expect(stepAvoidsKeys('android', true)).toBe(false);
    expect(stepAvoidsKeys('android', false)).toBe(false);
  });
});

describe('keysOrBarTop (sc-121298)', () => {
  it('reads the keys where iOS reports them', () => {
    expect(keysOrBarTop(900, 44, 1376, 0)).toBe(900);
  });

  it("takes the bar's top while iOS says the keys are down and the bar stays", () => {
    expect(keysOrBarTop(null, 44, 1376, 0)).toBe(1332);
    expect(keysOrBarTop(null, 44, 1376, -20)).toBe(1312);
  });

  // qa8's #151357: refused on the iPad, Send code fell 44 pt under the bar.
  it("keeps the bar's top over keys last heard at the screen's foot", () => {
    expect(keysOrBarTop(1376, 44, 1376, 0)).toBe(1332);
  });

  it('finds nothing with neither keys nor a bar', () => {
    expect(keysOrBarTop(null, 0, 1376, 0)).toBeNull();
  });
});

describe('sheetPinnedBelowTop (sc-155979)', () => {
  it('reads iPadOS 26 as pinning the sheet just under the status bar', () => {
    expect(sheetPinnedBelowTop('ios', '26.5')).toBe(16);
  });

  it('reads iPadOS 27 as pinning it 44pt under, where qa8 measured it', () => {
    expect(sheetPinnedBelowTop('ios', '27.2')).toBe(44);
    expect(sheetPinnedBelowTop('ios', '28')).toBe(44);
  });

  it('never reads an Android API level as an iPadOS version', () => {
    expect(sheetPinnedBelowTop('android', 35)).toBe(16);
  });
});
