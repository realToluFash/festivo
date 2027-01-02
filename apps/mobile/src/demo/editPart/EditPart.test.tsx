// @vitest-environment jsdom
import {
  type ComponentProps,
  type ReactNode,
  type Ref,
  act,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Picking } from '../datePicker/MomentPick.tsx';
import { shell } from '../addingGuests/drawnForTests.tsx';
import type { StageState } from '../overviewStages/overviewStagesRules.ts';
import { TOLD, type Told } from '../overviewStages/overviewStagesSample.ts';
import type { Language } from '../replyBy/replyByWords.ts';
import { type Change, EditPart } from './EditPart.tsx';
import { EditReplyBy } from './EditReplyBy.tsx';
import { type Answer, type Latest, serverOf } from './partFlow.ts';
import type { Part } from './partRules.ts';
import { type Opens, type StateKey, startOf } from './partStates.ts';

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));
const seen = vi.hoisted(() => ({
  picks: { date: '', time: '' },
  opensOn: [] as string[],
  said: [] as (string | null)[],
  focus: [] as string[],
  keysDown: 0,
  left: null as unknown,
}));

vi.mock('react-native', async () => (await drawn()).REACT_NATIVE);
vi.mock('react-native-safe-area-context', async () => (await drawn()).SAFE_AREA);
vi.mock('react-native-svg', () => ({
  default: () => null,
  Circle: () => null,
  Path: () => null,
  SvgXml: () => null,
}));
vi.mock('expo-router', async () => (await drawn()).ROUTER);
vi.mock('../../components/Field.tsx', async () => {
  const { FIELD } = await drawn();

  return {
    ...FIELD,
    TextField: (props: ComponentProps<typeof FIELD.TextField>) => {
      const field = useRef<HTMLInputElement>(null);
      useImperativeHandle(props.ref, () => {
        const box = field.current as HTMLInputElement;

        return Object.assign(box, { isFocused: () => document.activeElement === box });
      });

      return <FIELD.TextField {...props} ref={field} />;
    },
  };
});
vi.mock('../../components/ListPicker.tsx', () => ({ ListPicker: () => null }));
vi.mock('../../components/MessageMarks.tsx', () => ({ MessageGlyph: () => null }));
vi.mock('../datePicker/MomentPick.tsx', () => ({
  pick: (picking: Picking, hold: (picking: Picking) => void) => {
    seen.opensOn.push(`${picking.mode} ${picking.field.date} ${picking.field.time}`);
    hold(picking);
  },
  PickerLayer: ({ picking, onClose }: { picking: Picking; onClose: () => void }) => (
    <button
      data-testid="done"
      aria-label={picking.title}
      onClick={() => {
        picking.take({ ...picking.field, [picking.mode]: seen.picks[picking.mode] });
        onClose();
      }}
    />
  ),
  rememberOpener: () => undefined,
}));
vi.mock('../../components/ReadOut.tsx', async () => {
  const { useEffect } = await import('react');
  const say = (words: string | null) => {
    if (words != null) seen.said.push(words);
  };

  return {
    ...(await drawn()).READ_OUT,
    readOut: (words: string) => {
      say(words);

      return () => undefined;
    },
    sayThenMove: (words: string, move: () => void) => {
      say(words);
      move();

      return () => undefined;
    },
    useReadOut: (words: string | null) => useEffect(() => say(words), [words]),
  };
});
vi.mock('../../components/Screen.tsx', async () => (await drawn()).SCREEN);
vi.mock('../../components/focusedField.ts', () => ({
  fieldListed: () => undefined,
  fieldUnlisted: () => undefined,
  holdPicks: () => undefined,
  picksHeld: () => false,
}));
vi.mock('../../components/keyboardWatch.ts', () => ({ putKeysAway: () => (seen.keysDown += 1) }));
vi.mock('../../components/screenReaderFocus.ts', () => {
  const move = (view: HTMLElement | null) => seen.focus.push(view?.dataset.testid ?? '');

  return { moveScreenReaderFocus: move, moveKeysBack: move };
});
vi.mock('../../components/settingsShell.ts', async () => (await drawn()).SHELL);
vi.mock('../../components/SummaryRows.tsx', async () => ({
  TextAction: (await drawn()).REACT_NATIVE.View,
}));
vi.mock('../../components/Text.tsx', async () => ({ Text: (await drawn()).REACT_NATIVE.View }));
vi.mock('../../motion.ts', () => ({ glide: () => ({ start: () => undefined }) }));
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => true }));
vi.mock('../addingGuests/AddingGuestsColumn.tsx', () => ({
  useFormColumn: () => ({ column: false, measure: null }),
}));
vi.mock('../automaticMessages/AutomaticParts.tsx', async () => (await drawn()).AUTOMATIC);
vi.mock('../Behind.tsx', async () => await import('../behindForTests.tsx'));
vi.mock('../coverEditor/CoverEditorKit.tsx', async () => ({
  ...(await drawn()).KIT,
  FieldBox: (await drawn()).REACT_NATIVE.View,
}));
vi.mock('../requiredFields/wholeField.tsx', async () => {
  const { View } = (await drawn()).REACT_NATIVE;

  return { Shown: View, TypedBox: View };
});
vi.mock('../FieldHint.tsx', () => ({ FieldHint: () => null }));
vi.mock('../layerHooks.ts', async () => ({
  hiddenBehind: (covered: boolean) => ({ accessibilityElementsHidden: covered }),
  useArrival: () => ({ current: null }),
  useRise: () => 0,
}));
vi.mock('../overviewStages/StageMarks.tsx', async () => (await drawn()).MARKS);
vi.mock('../WholeLine.tsx', async () => (await drawn()).WHOLE_LINE);
vi.mock('../writeToGuests/WriteLayer.tsx', () => ({
  LayerBody: ({ handle, children }: { handle?: Ref<unknown>; children: ReactNode }) => {
    useImperativeHandle(handle, () => ({ show: () => undefined }));

    return <main>{children}</main>;
  },
  Over: ({ head, children }: { head: ReactNode; children: ReactNode }) => (
    <section>
      {head}
      {children}
    </section>
  ),
  useKeysAtFoot: () => 0,
  useWholeWindow: () => ({ width: 393, height: 852 }),
}));

const RENAMED = 'Adaeze & Tunde get married';
const ID = 'demo.editPart.';

let host: HTMLElement;
let root: Root;
const saves = vi.fn();
const closed = vi.fn();
const toEvents = vi.fn();

interface Drawing {
  opens?: Opens | undefined;
  saves?: readonly Answer[];
  reads?: readonly Latest[];
  language?: Language;
  stage?: StageState;
  told?: Change;
}

function Owner({ part, ...from }: Drawing & { part: Part | 'replyBy' }) {
  const [server] = useState(() => serverOf(from.saves, from.reads));
  const [told, setTold] = useState(() =>
    (from.told ?? ((last: Told) => last))(TOLD[from.stage ?? 'planning']),
  );
  useEffect(() => {
    seen.left = told;
  });
  const shared = {
    told,
    server,
    language: from.language ?? 'en',
    opens: from.opens,
    onTold: setTold,
    onSaved: (change: Change) => {
      saves();
      setTold(change);
    },
    onClose: closed,
    onEvents: toEvents,
  };

  return part === 'replyBy' ? <EditReplyBy {...shared} /> : <EditPart part={part} {...shared} />;
}

const draw = (part: Part | 'replyBy', from: Drawing = {}) =>
  act(() => root.render(<Owner part={part} {...from} />));
const drawState = (key: StateKey, language: Language = 'en') => {
  const { part, stage, opens, told, saves: answers, reads } = startOf(key);
  if (part == null) throw new Error(`${key} opens no form.`);
  draw(part, { stage, language, opens, ...(told && { told }), saves: answers, reads } as Drawing);
};
const at = (id: string) =>
  host.querySelector<HTMLInputElement>(`[data-testid="${id.includes('demo') ? id : ID + id}"]`);
const press = (id: string) => act(() => at(id)?.click());
const type = (id: string, words: string) =>
  act(() => {
    const field = at(id);
    if (field == null) throw new Error(`${id} is not on the form.`);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, words);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
const answer = () => act(() => vi.advanceTimersByTime(1000));
const off = (id: string) => at(id)?.dataset.disabled === 'true';
const pick = (id: string, picks: Partial<typeof seen.picks>) => {
  seen.picks = { date: '', time: '', ...picks };
  press(id);
  act(() => host.querySelector<HTMLElement>('[data-testid="done"]')?.click());
};
const says = () => host.textContent ?? '';
const left = () => seen.left as Told;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(seen, { opensOn: [], said: [], focus: [], keysDown: 0 });
  Object.assign(shell, { layout: 'phone', textScale: 1 });
  vi.clearAllMocks();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('one part, changed and saved', () => {
  it('rests Save until something differs, and sends one request for two presses', () => {
    draw('name');
    expect(off('save')).toBe(true);
    type('name.field', RENAMED);
    expect(off('save')).toBe(false);
    act(() => {
      at('save')?.click();
      at('save')?.click();
    });
    answer();

    expect(saves).toHaveBeenCalledTimes(1);
    expect(left().event).toEqual({ ...TOLD.planning.event, name: RENAMED });
  });

  it.each([
    ['type', 'type.party', { type: 'party' }],
    ['currency', 'currency.EUR', { currency: 'EUR' }],
  ] as const)('ticks the choice pressed in %s, and saves it', (part, row, saved) => {
    draw(part);
    press(row);
    expect(at(row)?.dataset.checked).toBe('true');
    press('save');
    answer();

    expect(left().event).toMatchObject(saved);
  });

  it('finds a choice however it is typed, and clears a search that finds none', () => {
    draw('type', { language: 'es' });
    type('type.search', 'cumpleanos');
    expect(at('type.birthday')).not.toBeNull();
    expect(at('type.wedding')).toBeNull();
    type('type.search', 'zzz');
    expect(at('type.none')?.textContent).toContain('zzz');
    press('type.none.clear');

    expect(at('type.wedding')).not.toBeNull();
    expect(off('save')).toBe(true);
  });

  it('asks before it closes on a change, and not without one', () => {
    draw('name');
    press('back');
    expect(closed).toHaveBeenCalledTimes(1);

    type('name.field', RENAMED);
    press('outside');
    press('back');
    expect(closed).toHaveBeenCalledTimes(1);
    expect(seen.keysDown).toBe(1);
    press('discard.keep');
    expect(at('name.field')?.value).toBe(RENAMED);
    act(() => void shell.systemBack.at(-1)?.());
    press('discard.confirm');
    expect(closed).toHaveBeenCalledTimes(2);
  });

  it('answers nothing while its save is on its way', () => {
    draw('name', { opens: { draft: { name: RENAMED } } });
    press('save');
    press('back');
    press('outside');
    act(() => void shell.systemBack.at(-1)?.());

    expect(at('discard')).toBeNull();
    expect(closed).not.toHaveBeenCalled();
  });

  it('refuses at the field, with the focus there and what is wrong said', () => {
    draw('name');
    type('name.field', '');
    expect(at('name.field.error')).toBeNull();
    press('save');

    expect(at('name.field.error')?.textContent).toBe('Give the event a name.');
    expect(document.activeElement).toBe(at('name.field'));
    expect(seen.said).toContain('Give the event a name.');
    answer();
    expect(saves).not.toHaveBeenCalled();
  });
});

describe('a save that does not go through', () => {
  const changed = { draft: { name: RENAMED } };

  it('goes through at the next press after one that failed', () => {
    draw('name', { opens: changed, saves: ['notSaved'] });
    press('save');
    answer();
    expect(at('notice')?.textContent).toContain('Not saved. Your changes are still here.');
    expect(at('name.field')?.value).toBe(RENAMED);
    expect(off('save')).toBe(false);
    press('save');
    answer();

    expect(left().event.name).toBe(RENAMED);
  });

  it.each([
    ['forbidden', 'You no longer have permission to save changes to this event.'],
    ['gone', 'This event is no longer available.'],
  ] as const)('keeps the draft and rests Save for good: %s', (refusal, words) => {
    draw('name', { opens: changed, saves: [refusal] });
    press('save');
    answer();

    expect(at('notice')?.textContent).toContain(words);
    expect(seen.said).toContain(words);
    expect(at('name.field')?.value).toBe(RENAMED);
    expect(off('save')).toBe(true);
  });

  it('asks before Back to Events throws the change away', () => {
    drawState('gone');
    press('notice.events');
    expect(toEvents).not.toHaveBeenCalled();
    press('events.keep');
    press('notice.events');
    press('events.confirm');

    expect(toEvents).toHaveBeenCalledTimes(1);
    expect(closed).not.toHaveBeenCalled();
  });

  it('asks before it shows the latest, says when that did not load, and asks no second time', () => {
    draw('dates', {
      opens: { starts: { date: '2026-11-06', time: '18:00' } },
      saves: ['changed'],
      reads: ['notRead', 'notRead', 'moved'],
    });
    press('save');
    answer();
    expect(off('save')).toBe(true);
    press('notice.latest');
    expect(at('latest')).not.toBeNull();
    press('latest.keep');
    expect(says()).toContain('Fri, 6 Nov 2026');
    press('notice.latest');
    press('latest.confirm');
    seen.said = [];
    answer();
    expect(at('notice')?.textContent).toContain('Could not load the latest version.');
    expect(seen.said).toEqual(['Could not load the latest version.']);
    expect(says()).toContain('Fri, 6 Nov 2026');
    expect(off('save')).toBe(true);
    press('notice.latest');
    expect(at('latest')).toBeNull();
    answer();
    expect(seen.said).toEqual([
      'Could not load the latest version.',
      'Could not load the latest version.',
    ]);
    press('notice.latest');
    answer();

    expect(at('notice')).toBeNull();
    expect(says()).toContain('Thu, 5 Nov 2026');
    expect(at('dates.ends.time')?.textContent).toBe('16:00');
    expect(at('dates.ends.moved')).toBeNull();
    expect(off('save')).toBe(true);
  });

  it('says no refusal again over the latest once it was put right', () => {
    draw('dates', { saves: ['changed'], reads: ['moved'] });
    pick('dates.ends.date', { date: '2026-11-04' });
    const refusal = at('dates.ends.error')?.textContent;
    press('save');
    pick('dates.ends.date', { date: '2026-11-08' });
    press('save');
    answer();
    expect(at('notice')).not.toBeNull();
    press('notice.latest');
    press('latest.confirm');
    Object.assign(seen, { said: [], focus: [] });
    // In steps, so the version is drawn before the reader is moved.
    for (let step = 0; step < 20; step += 1) act(() => vi.advanceTimersByTime(50));

    expect(at('notice')).toBeNull();
    expect(refusal).toBeTruthy();
    expect(seen.said).not.toContain(refusal);
    expect(seen.focus).toEqual([`${ID}dates.starts.date`]);
  });

  it.each([
    ['type', 'type.party'],
    ['currency', 'currency.EUR'],
  ] as const)('sends the reader to the search over the latest %s', (part, row) => {
    draw(part, { saves: ['changed'], reads: ['moved'] });
    press(row);
    press('save');
    answer();
    press('notice.latest');
    press('latest.confirm');
    seen.focus = [];
    answer();

    expect(at('notice')).toBeNull();
    expect(seen.focus).toEqual([`${ID}${part}.search`]);
  });

  it.each(['over', 'calledOff'] as const)(
    'closes Dates to its row where the latest is an event that is %s',
    (latest) => {
      draw('dates', {
        opens: { draft: { endTime: '17:00' } },
        saves: ['changed'],
        reads: [latest],
      });
      press('save');
      answer();
      press('notice.latest');
      press('latest.confirm');
      answer();

      expect(closed).toHaveBeenCalledTimes(1);
      expect(left().event.endsAt).toBe(TOLD.planning.event.endsAt);
    },
  );

  it('reads Dates as it stood when the event ended under it, and opens nothing', () => {
    draw('dates', { opens: { draft: { endTime: '17:00' } }, saves: ['ended'] });
    press('save');
    answer();

    expect(at('notice')?.textContent).toBe(
      'This event has ended or been called off, so its start, end and time zone cannot be changed. The changes shown here were not saved.',
    );
    expect(at('dates.ends.time')?.textContent).toBe('17:00');
    for (const box of ['starts.date', 'starts.time', 'ends.date', 'ends.time', 'zone'])
      expect(off(`dates.${box}`)).toBe(true);
    press('dates.ends.date');
    expect(seen.opensOn).toEqual([]);
    expect(left().event.endsAt).toBe(TOLD.planning.event.endsAt);
    expect(says()).not.toContain('An event can run past midnight');
  });

  it('puts the saved currency back, and locks the list', () => {
    draw('currency', { saves: ['inUse'] });
    type('currency.search', 'eur');
    press('currency.EUR');
    expect(at('currency.GBP')).toBeNull();
    press('save');
    answer();

    expect(at('currency.GBP')?.dataset.checked).toBe('true');
    press('currency.EUR');
    expect(at('currency.EUR')?.dataset.checked).toBe('false');
    expect(off('save')).toBe(true);
  });
});

describe('Dates', () => {
  it('moves the end with the start, and says so until the end is chosen', () => {
    draw('dates');
    pick('dates.starts.date', { date: '2026-11-06' });
    expect(at('dates.ends.date')?.textContent).toBe('Sun, 8 Nov 2026');
    expect(at('dates.ends.moved')?.textContent).toContain('Ends moved with the start');
    expect(seen.said).toContain(at('dates.ends.moved')?.textContent);
    pick('dates.ends.time', { time: '17:00' });
    expect(at('dates.ends.moved')).toBeNull();
    pick('dates.starts.time', { time: '19:00' });

    expect(at('dates.ends.time')?.textContent).toBe('18:00');
  });

  it('says each box with its group and its value', () => {
    draw('dates');

    expect(at('dates.ends.time')?.getAttribute('aria-label')).toBe('Ends, Time, 15:00');
    expect(at('dates.starts.date')?.getAttribute('aria-label')).toBe(
      'Starts, Date, Thu, 5 Nov 2026',
    );
  });

  it('refuses an end before the start at once, and sends the reader to its box', () => {
    draw('dates');
    pick('dates.ends.date', { date: '2026-11-04' });
    const error = at('dates.ends.error')?.textContent;
    expect(error).toBeTruthy();
    expect(seen.said).toContain(error);
    press('save');

    expect(seen.focus).toContain(`${ID}dates.ends.date`);
    answer();
    expect(saves).not.toHaveBeenCalled();
  });

  it('takes the zone chosen in the list, over the readings already there', () => {
    draw('dates');
    press('dates.zone');
    press('zone.of.Europe/Paris');
    act(() => vi.advanceTimersByTime(50));
    expect(seen.focus).toContain(`${ID}dates.zone`);
    press('save');
    answer();

    expect(left().event).toMatchObject({
      timeZone: 'Europe/Paris',
      startsAt: '2026-11-05T17:00:00.000Z',
    });
  });

  it.each<[Language, string, string]>([
    ['en', 'Times in Aden', 'Aden (UTC+03:00)'],
    ['es', 'Horas en Adén', 'Adén (UTC+03:00)'],
    ['fr', 'Heures dans le fuseau Aden', 'Aden (UTC+03:00)'],
    ['pt', 'Horas no fuso horário Adem', 'Adem (UTC+03:00)'],
  ])('opens the start’s clock from its link, titled by the city: %s', (language, title, zone) => {
    drawState('dates-aden-start', language);

    expect(seen.opensOn).toEqual(['time 2026-11-05 18:00']);
    expect(host.querySelector('[data-testid="done"]')?.getAttribute('aria-label')).toBe(title);
    expect(at('dates.zone')?.getAttribute('aria-label')).toContain(zone);
  });

  it('opens the zones on the whole list, with nothing to search it by (DR-190508-02)', () => {
    drawState('zone-lagos');

    expect(at('zone.search')).toBeNull();
    expect(at('zone.of.Africa/Lagos')?.textContent).toContain('Lagos (UTC+01:00)');
    expect(at('zone.of.Africa/Lagos')?.textContent).toContain('Nigeria');
    expect(at('zone.of.Europe/Paris')).not.toBeNull();
  });

  it('keeps the zone where the list is closed without a choice', () => {
    draw('dates');
    press('dates.zone');
    press('zone.back');

    expect(at('zone')).toBeNull();
    expect(off('save')).toBe(true);
  });

  it('asks before a start that closes replies sooner, then moves Reply by with it', () => {
    drawState('replies-sooner');
    expect(at('sooner')?.textContent).toContain('Monday 2 November');
    press('sooner.keep');
    expect(saves).not.toHaveBeenCalled();
    press('save');
    expect(at('sooner')).not.toBeNull();
    press('sooner.confirm');
    answer();

    expect(left().replyBy).toBe('2026-11-02');
    expect(left().event.startsAt).toBe('2026-11-03T18:00:00.000Z');
  });
});

describe('Venue', () => {
  it('fills the address in from a suggestion, and offers its time zone', () => {
    draw('venue');
    type('venue.address', 'ash');
    expect(says()).toContain('suggestions below the address');
    press('venue.suggestion.0');
    expect(at('venue.name')?.value).toBe('Ashcombe House');
    expect(at('venue.zone')?.textContent).toContain('Use Paris time?');
    expect(seen.keysDown).toBeGreaterThan(0);
    press('venue.zone.use');
    expect(at('venue.zone')).toBeNull();
    act(() => vi.advanceTimersByTime(100));
    expect(seen.focus.at(-1)).toBe(`${ID}venue.address`);
    press('save');
    answer();

    expect(left().event).toMatchObject({
      timeZone: 'Europe/Paris',
      venue: { name: 'Ashcombe House' },
      startsAt: '2026-11-05T17:00:00.000Z',
    });
  });

  it('keeps the event’s own zone, and the venue with it', () => {
    drawState('venue-zone');
    press('venue.zone.keep');
    press('save');
    answer();

    expect(left().event).toMatchObject({
      timeZone: 'Europe/London',
      venue: { name: 'Ashcombe House' },
    });
  });

  it('offers no zone for a venue in the event’s own', () => {
    draw('venue');
    type('venue.address', 'ash');
    press('venue.suggestion.1');

    expect(at('venue.name')?.value).toBe('The Ashcombe Rooms');
    expect(at('venue.zone')).toBeNull();
    act(() => vi.advanceTimersByTime(100));
    expect(seen.focus.at(-1)).toBe(`${ID}venue.address`);
  });

  it('takes any address while there is no lookup', () => {
    drawState('venue-down');

    expect(at('venue.down')).not.toBeNull();
    type('venue.address', 'ash');
    expect(at('venue.suggestion.0')).toBeNull();
  });
});

describe('Hosted by', () => {
  it('marks a name Required from two rows up', () => {
    draw('hosts');
    expect(says().match(/Required/gu)).toHaveLength(2);
    press('hosts.row.1.remove');

    expect(says()).not.toContain('Required');
  });

  it('marks nothing on a draft’s one host, which can go', () => {
    draw('hosts', {
      stage: 'setup',
      told: (last) => ({ ...last, event: { ...last.event, hosts: ['Adaeze Obi'] } }),
    });

    expect(at('hosts.row.0.remove')).not.toBeNull();
    expect(says()).not.toContain('Required');
  });

  it('puts a host back by name, with what was typed', () => {
    drawState('hosts-removed');
    expect(at('hosts.undo')?.textContent).toContain('Ngozi Obi removed.');
    press('hosts.undo.action');

    expect(at('hosts.name.3')?.value).toBe('Ngozi Obi');
  });

  it('says who went in the reader’s own language, with a name or without', () => {
    draw('hosts', { language: 'fr' });
    expect(host.textContent).toContain('Nom de l’hôte');
    press('hosts.row.1.remove');
    expect(at('hosts.undo')?.textContent).toContain('Vous avez retiré Tunde Bakare.');
    press('hosts.add');
    press('hosts.row.1.remove');

    expect(at('hosts.undo')?.textContent).toContain('Vous avez retiré un hôte.');
  });

  it('has no more than six', () => {
    drawState('hosts-six');

    expect(at('hosts.add')).toBeNull();
    expect(at('hosts.most')).not.toBeNull();
  });

  it('never removes a live event’s last host, and takes another', () => {
    drawState('hosts-last');
    expect(at('hosts.row.0.remove')).toBeNull();
    expect(says()).toContain('Guests can see this event, so it needs at least one host.');
    press('hosts.add');

    expect(document.activeElement).toBe(at('hosts.name.2'));
    expect(at('hosts.row.0.remove')).not.toBeNull();
  });

  it('sends the reader to the row with no name', () => {
    draw('hosts');
    press('hosts.add');
    press('save');

    expect(document.activeElement).toBe(at('hosts.name.3'));
    expect(at('hosts.name.3.error')?.textContent).toBe('Enter a name or remove this host.');
  });

  it('leaves the reader where Undo is when a refused row comes back', () => {
    draw('hosts');
    press('hosts.add');
    press('save');
    press('hosts.row.2.remove');
    act(() => (document.activeElement as HTMLElement | null)?.blur());
    press('hosts.undo.action');

    expect(at('hosts.name.3')).not.toBeNull();
    expect(document.activeElement).not.toBe(at('hosts.name.3'));
  });

  it('says what a draft with no host needs', () => {
    drawState('hosts-none');

    expect(says()).toContain('No hosts yet.');
    expect(at('hosts.add')).not.toBeNull();
  });
});

describe('Reply by', () => {
  it('is saved with the rest of the event as it was', () => {
    draw('replyBy');
    pick('demo.replyBy.date', { date: '2026-11-01' });
    press('demo.replyBy.save');
    press('demo.replyBy.close.confirm');
    answer();

    expect(left().replyBy).toBe('2026-11-01');
    expect(left().event).toBe(TOLD.planning.event);
  });

  it('shows the latest only once asked, and starts again from it', () => {
    draw('replyBy', { opens: { replyBy: { day: '2026-11-01' } }, saves: ['changed'] });
    press('demo.replyBy.save');
    press('demo.replyBy.close.confirm');
    answer();
    expect(off('demo.replyBy.save')).toBe(true);
    press('notice.latest');
    press('demo.replyBy.latest.confirm');
    answer();

    expect(at('notice')).toBeNull();
    expect(at('demo.replyBy.date')?.textContent).toBe('Wed, 4 Nov 2026');
  });

  it('says each time the latest did not load', () => {
    draw('replyBy', {
      opens: { replyBy: { day: '2026-11-01' } },
      saves: ['changed'],
      reads: ['notRead', 'notRead'],
    });
    press('demo.replyBy.save');
    press('demo.replyBy.close.confirm');
    answer();
    seen.said = [];
    press('notice.latest');
    press('demo.replyBy.latest.confirm');
    answer();
    press('notice.latest');
    answer();

    expect(seen.said).toEqual([
      'Could not load the latest version.',
      'Could not load the latest version.',
    ]);
  });

  it('stops loading the latest when asked to leave, and keeps its question and the date', () => {
    draw('replyBy', { opens: { replyBy: { day: '2026-11-01' } }, saves: ['changed'] });
    press('demo.replyBy.save');
    press('demo.replyBy.close.confirm');
    answer();
    press('notice.latest');
    press('demo.replyBy.latest.confirm');
    press('demo.replyBy.back');
    expect(at('demo.replyBy.discard')).not.toBeNull();
    answer();

    expect(at('demo.replyBy.discard')).not.toBeNull();
    press('demo.replyBy.discard.keep');
    expect(at('demo.replyBy.date')?.textContent).toBe('Sun, 1 Nov 2026');
    expect(at('notice')).not.toBeNull();
  });

  it('reads its date and opens nothing once it may not be changed', () => {
    draw('replyBy', { opens: { replyBy: { day: '2026-11-01' } }, saves: ['forbidden'] });
    press('demo.replyBy.save');
    press('demo.replyBy.close.confirm');
    answer();

    expect(at('demo.replyBy.date')?.textContent).toBe('Sun, 1 Nov 2026');
    press('demo.replyBy.date');
    expect(seen.opensOn).toEqual([]);
  });

  it('asks before Back to Events throws the date away', () => {
    draw('replyBy', { opens: { replyBy: { day: '2026-11-01' } }, saves: ['gone'] });
    press('demo.replyBy.save');
    press('demo.replyBy.close.confirm');
    answer();
    press('notice.events');
    expect(toEvents).not.toHaveBeenCalled();
    press('demo.replyBy.latest.confirm');

    expect(toEvents).toHaveBeenCalledTimes(1);
  });
});

describe('in the reader’s language', () => {
  it.each([
    ['es', 'Tipo'],
    ['fr', 'Type'],
    ['pt', 'Tipo'],
  ] as const)('%s', (language, title) => {
    draw('type', { language });
    expect(at('')?.textContent ?? says()).toContain(title);
    expect(says()).not.toContain('Wedding');
  });
});

it.each(['dates', 'replyBy'] as const)(
  'names the event over %s on an iPad on its side, whose page has no menu',
  (part) => {
    Object.assign(shell, { layout: 'landscape' });
    draw(part);

    expect(host.textContent).toMatch(/Tunde’s\swedding\s·\sThu\s5\sNov/u);
  },
);

it.each([
  ['phone', 1.235, true],
  ['phone', 1.353, false],
  ['landscape', 1.353, true],
] as const)(
  'has a day beside its time while it keeps to one line there: %s, %s',
  (layout, textScale, beside) => {
    Object.assign(shell, { layout, textScale });
    draw('dates');

    expect(at('dates.starts.date')?.parentElement?.dataset.inRow).toBe(String(beside));
  },
);
