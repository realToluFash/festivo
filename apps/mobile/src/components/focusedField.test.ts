import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ViewInstance } from 'react-native';

async function freshStore() {
  vi.resetModules();
  return import('./focusedField.ts');
}

const field = (name: string) => ({ name }) as unknown as ViewInstance;

describe('the Field a client check hands over (sc-20721)', () => {
  let store: Awaited<ReturnType<typeof freshStore>>;
  const checked = vi.fn();

  beforeEach(async () => {
    store = await freshStore();
    checked.mockClear();
    store.watchCheckedField(checked);
  });

  it('hands nothing until the check focus lands, then that Field once', () => {
    const email = field('email');
    store.fieldChecked(false);
    expect(checked).not.toHaveBeenCalled();

    store.fieldFocused(email);
    expect(checked).toHaveBeenCalledExactlyOnceWith(email);

    store.fieldFocused(field('name'));
    expect(checked).toHaveBeenCalledOnce();
  });

  it('hands the focused Field at once when focus is already there', () => {
    const email = field('email');
    store.fieldFocused(email);
    store.fieldChecked(true);

    expect(checked).toHaveBeenCalledExactlyOnceWith(email, undefined, false);
  });

  it('hands nothing on a later focus once a landed check has handed its Field', () => {
    store.fieldFocused(field('email'));
    store.fieldChecked(true);
    store.fieldFocused(field('name'));

    expect(checked).toHaveBeenCalledOnce();
  });
});

describe('the Field a client check on a picker hands over (sc-21232)', () => {
  it('hands that Field at once, with no focus event to wait for, and leaves a later focus be', async () => {
    const store = await freshStore();
    const checked = vi.fn();
    store.watchCheckedField(checked);
    const type = field('type');

    store.fieldChecked(true, type);
    store.fieldFocused(field('name'));

    expect(checked).toHaveBeenCalledExactlyOnceWith(type, undefined, false);
  });

  it('hands over what to call once that Field is in view (sc-43907)', async () => {
    const store = await freshStore();
    const checked = vi.fn();
    store.watchCheckedField(checked);
    const type = field('type');
    const inView = vi.fn();

    store.fieldChecked(true, type, inView);

    expect(checked).toHaveBeenCalledExactlyOnceWith(type, inView, false);
  });
});

describe('moving on from the field a screen settled on (sc-37519)', () => {
  let store: Awaited<ReturnType<typeof freshStore>>;
  const moved = vi.fn();
  const name = field('name');

  beforeEach(async () => {
    store = await freshStore();
    moved.mockClear();
  });

  it('stays while focus returns to the field it settled on', () => {
    store.fieldFocused(name);
    store.watchMovedOn(moved).settled();
    store.fieldFocused(name);

    expect(moved).not.toHaveBeenCalled();
  });

  it('moves on as another field takes focus', () => {
    store.fieldFocused(name);
    store.watchMovedOn(moved).settled();
    store.fieldFocused(field('email'));

    expect(moved).toHaveBeenCalledOnce();
  });

  it('moves on as a control other than a field is taken, a picker or a button (sc-41296)', () => {
    store.fieldFocused(name);
    store.watchMovedOn(moved).settled();
    store.controlTaken();

    expect(moved).toHaveBeenCalledOnce();
  });

  it('ignores focus and controls taken before the screen settles', () => {
    const watch = store.watchMovedOn(moved);
    store.fieldFocused(field('email'));
    store.controlTaken();
    store.fieldFocused(name);
    watch.settled();

    expect(moved).not.toHaveBeenCalled();
  });

  it('lands on the field a step focuses itself, however late it comes (sc-80944)', () => {
    const organisation = field('organisation');
    const watch = store.watchMovedOn(moved);
    watch.settled();
    store.focusOwed(organisation);
    store.fieldFocused(organisation);
    store.fieldFocused(organisation);
    expect(moved).not.toHaveBeenCalled();

    store.controlTaken();
    expect(moved).toHaveBeenCalledOnce();
  });

  it('moves on from a late landing as another field takes focus (sc-80944)', () => {
    const organisation = field('organisation');
    store.watchMovedOn(moved).settled();
    store.focusOwed(organisation);
    store.fieldFocused(organisation);
    store.fieldFocused(field('country'));

    expect(moved).toHaveBeenCalledOnce();
  });

  it('moves on as another field is taken before the owed one comes (sc-80944)', () => {
    store.watchMovedOn(moved).settled();
    store.focusOwed(field('organisation'));
    store.fieldFocused(field('country'));

    expect(moved).toHaveBeenCalledOnce();
  });

  it('owes nothing once the field unmounts before its focus came (sc-80944)', () => {
    const organisation = field('organisation');
    store.watchMovedOn(moved).settled();
    store.focusOwed(organisation)();
    store.fieldFocused(organisation);

    expect(moved).toHaveBeenCalledOnce();
  });

  it('hears nothing once stopped', () => {
    store.fieldFocused(name);
    const watch = store.watchMovedOn(moved);
    watch.settled();
    watch.stop();
    store.fieldFocused(field('email'));
    store.controlTaken();

    expect(moved).not.toHaveBeenCalled();
  });
});

describe('typing in the focused field (sc-74540)', () => {
  it('tells each watcher of every character, until it stops watching', async () => {
    const store = await freshStore();
    const typed = vi.fn();
    const stop = store.watchFocusedFieldTyped(typed);

    store.fieldTyped();
    store.fieldTyped();
    expect(typed).toHaveBeenCalledTimes(2);

    stop();
    store.fieldTyped();
    expect(typed).toHaveBeenCalledTimes(2);
  });
});

describe('a kit button that hears its own focus too (sc-146603)', () => {
  it('tells the control was taken, then calls its handler', async () => {
    const store = await freshStore();
    const heard: string[] = [];
    store.watchControlTaken(() => heard.push('taken'));

    store.controlTakenThen(() => heard.push('own'))();
    store.controlTakenThen(undefined)();

    expect(heard).toEqual(['taken', 'own', 'taken']);
  });
});
