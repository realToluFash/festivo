// @vitest-environment jsdom
import { type ComponentProps, type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { COUNTDOWN_SECONDS } from '@soirely/domain';

import { CheckSheet } from './WriteCheck.tsx';
import type { LayerBody } from './WriteLayer.tsx';
import { CancelQuestion } from './WriteQuestion.tsx';
import { SpeechProvider } from './WriteSpeech.tsx';
import { slow } from './sendAttempt.ts';
import { WhenSheet } from './WriteWhen.tsx';
import { type Act, type Flow, reduce } from './writeFlow.ts';
import type { Language } from './writeWords.ts';
import { GOES_AT, type StateKey, STARTS } from './writeStates.ts';

type Laid = (event: { nativeEvent: { layout: { height: number } } }) => void;

const device = vi.hoisted(() => ({
  layout: 'phone' as 'phone' | 'landscape' | 'portrait',
  foot: 0,
  stacked: false,
  words: (() => {}) as Laid,
  sized: (_room: number, _content: number) => {},
  more: (_more: boolean) => {},
  arrivals: [] as boolean[],
}));
const { Drawn, Pressed } = vi.hoisted(() => {
  interface DrawnProps {
    children?: ReactNode;
    testID?: string;
    label?: string;
    onPress?: () => void;
    disabled?: boolean;
    dim?: number;
  }

  return {
    Drawn: ({ children, testID }: DrawnProps) => <div data-testid={testID}>{children}</div>,
    Pressed: ({ children, testID, label, onPress, disabled, dim }: DrawnProps) => (
      <button data-testid={testID} onClick={onPress} disabled={disabled || dim != null}>
        {label ?? children}
      </button>
    ),
  };
});

vi.mock('react-native', () => ({
  Animated: { View: Drawn },
  Pressable: Pressed,
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
  View: ({ onLayout, ...rest }: ComponentProps<typeof Drawn> & { onLayout?: Laid }) => {
    if (onLayout != null) device.words = onLayout;

    return <Drawn {...rest} />;
  },
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 34 }),
}));
vi.mock('../datePicker/MomentPick.tsx', () => ({
  PickerLayer: () => null,
  pick: () => undefined,
  rememberOpener: () => undefined,
}));
vi.mock('../../components/settingsShell.ts', () => ({
  useShell: () => ({ layout: device.layout, tell: () => undefined }),
  useShellLayout: () => device.layout,
}));
vi.mock('../automaticMessages/AutomaticParts.tsx', () => ({ MoreFade: () => null }));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({
  KitMark: () => null,
  LOOK: {},
  Notice: Drawn,
}));
vi.mock('../layerHooks.ts', () => ({
  useArrival: (covered: boolean) => {
    device.arrivals.push(covered);

    return { current: null };
  },
  useRise: () => 0,
}));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  AtFirstLine: Drawn,
  Hairline: () => <hr />,
  Words: Drawn,
  useMarkSize: (size: number) => size,
  useStacked: () => device.stacked,
}));
vi.mock('./moveFocus.ts', () => ({ moveFocus: () => undefined }));
vi.mock('./useAttemptSaid.ts', () => ({ useAttemptSaid: () => undefined }));
vi.mock('./WriteLayer.tsx', () => ({
  LayerBody: ({ children, foot, onSized, onMore }: ComponentProps<typeof LayerBody>) => {
    Object.assign(device, { foot, sized: onSized, more: onMore });

    return <div data-testid="body">{children}</div>;
  },
  Over: ({ head, children }: { head?: ReactNode; children: ReactNode }) => (
    <>
      {head}
      {children}
    </>
  ),
  useWholeWindow: () => ({ width: 393, height: 852 }),
}));
vi.mock('./WriteParts.tsx', () => ({
  Card: Drawn,
  ErrorLine: () => null,
  HelpLine: () => null,
  LinkButton: Pressed,
  MessageMark: () => null,
  SheetBar: ({ onBack }: { onBack: () => void }) => <button data-testid="back" onClick={onBack} />,
  WideButton: Pressed,
}));
vi.mock('./WriteWords.tsx', () => ({ MessageWords: () => null }));

let host: HTMLElement;
let root: Root;
let done: Act[];

const go = (one: Act) => done.push(one);
const LAYERS = {
  check: (flow: Flow) => (
    <CheckSheet flow={flow} act={go} billing covered={false} sentAt={GOES_AT} />
  ),
  when: (flow: Flow) => <WhenSheet flow={flow} act={go} opensAt={GOES_AT} />,
  cancel: ({ messages: [message] }: Flow) =>
    message != null && <CancelQuestion message={message} act={go} />,
};
const draw = (
  layer: keyof typeof LAYERS,
  state: StateKey,
  layout: typeof device.layout,
  language: Language = 'en',
  part: Partial<Flow> = {},
) => {
  device.layout = layout;
  act(() =>
    root.render(
      <SpeechProvider language={language}>
        {LAYERS[layer]({ ...STARTS[state]().flow, ...part })}
      </SpeechProvider>,
    ),
  );

  return host.textContent.replaceAll('\u00a0', ' ');
};
const press = (testID: string) =>
  act(() => host.querySelector<HTMLElement>(`[data-testid="${testID}"]`)?.click());

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  done = [];
  device.stacked = false;
  device.arrivals = [];
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

const NAMED = 'Adaeze & Tunde’s wedding · Thu 5 Nov';

describe('the event a sheet or a question is about', () => {
  it.each([
    ['check', 'check', 'Shuttle times'],
    ['when', 'later', 'Now'],
    ['check', 'send-now', 'Shuttle times'],
    ['cancel', 'cancel-asked', 'Cancel “Shuttle times”?'],
  ] as const)('is over the %s in %s, and in the menu beside on its side', (layer, state, next) => {
    expect(draw(layer, state, 'phone')).toContain(`${NAMED}${next}`);
    expect(draw(layer, state, 'portrait')).toContain(`${NAMED}${next}`);
    expect(draw(layer, state, 'landscape')).not.toContain(NAMED);
  });
});

it.each([
  ['en', 'Check it before it goes'],
  ['es', 'Revíselo antes de enviarlo'],
  ['fr', 'Vérifiez avant l’envoi'],
  ['pt', 'Reveja antes de enviar'],
] as const)(
  'titles the check of a schedule whose reply was lost in words: %s (sc-219202)',
  (language, title) => {
    expect(draw('check', 'schedule-unsure', 'phone', language)).toContain(title);
  },
);

describe('a schedule that has no answer yet (sc-219202)', () => {
  const find = (part: string) =>
    host.querySelector<HTMLButtonElement>(`[data-testid="demo.write.${part}"]`);
  const off = (...parts: string[]) => parts.map((part) => find(part)?.disabled);

  it('shows its time in the check, with nothing there to press while it waits', () => {
    draw('check', 'schedule-waiting-check', 'phone');

    expect(find('check.chosen')?.textContent).toContain('10:00');
    expect(off('check.send', 'check.later', 'check.change')).toEqual([true, true, true]);
    expect(find('check.status')).toBeNull();
  });

  it('has Check status in place of Send once its reply is lost', () => {
    draw('check', 'schedule-unsure', 'phone');

    expect(find('check.chosen')?.textContent).toContain('10:00');
    expect(off('check.status')).toEqual([false]);
    expect(find('check.send')).toBeNull();
  });

  it.each([
    ['en', 'Back to Messages'],
    ['es', 'Volver a Mensajes'],
    ['fr', 'Retour à Messages'],
    ['pt', 'Voltar a Mensagens'],
  ] as const)('names its way back to Messages: %s', (language, name) => {
    for (const state of ['schedule-unsure', 'schedule-waiting-check'] as const) {
      draw('check', state, 'phone', language);
      expect([find('check.back')?.textContent, off('check.back')]).toEqual([name, [false]]);
    }
  });

  it.each([
    ['waiting', 'schedule-waiting-check', {}],
    ['unsure', 'schedule-unsure', {}],
    ['looking', 'schedule-unsure', reduce(STARTS['schedule-unsure']().flow, { do: 'checkStatus' })],
  ] as const)('goes back to Messages when that is pressed: %s', (attempt, state, part) => {
    expect({ ...STARTS[state]().flow, ...part }.attempt?.state).toBe(attempt);
    draw('check', state, 'phone', 'en', part);
    press('demo.write.check.back');

    expect(done).toEqual([{ do: 'edit' }]);
  });

  it('has no such way back where the check has Change it', () => {
    draw('check', 'later', 'phone');

    expect(find('check.back')).toBeNull();
  });

  it('takes no other day or time while it waits', () => {
    draw('when', 'later', 'phone');
    expect(off('when.date', 'when.time', 'when.schedule')).toEqual([false, false, false]);
    draw('when', 'schedule-waiting', 'phone');

    expect(off('when.date', 'when.time', 'when.schedule')).toEqual([true, true, true]);
  });
});

describe('a Send that has no answer yet (sc-224837)', () => {
  const find = (part: string) =>
    host.querySelector<HTMLButtonElement>(`[data-testid="demo.write.check.${part}"]`);
  const pressed = reduce(STARTS['slow-send']().flow, { do: 'confirm', at: GOES_AT, without: null });

  it('says that it waits, with nothing there to press and no ten seconds promised', () => {
    act(() => root.render(<SpeechProvider language="en">{LAYERS.check(pressed)}</SpeechProvider>));

    expect(find('unsure')?.textContent).toBe('Waiting for confirmation…');
    expect(['send', 'later', 'change'].map((part) => find(part)?.disabled)).toEqual([
      true,
      true,
      true,
    ]);
    expect([find('chosen'), find('status')]).toEqual([null, null]);
    expect(host.textContent).not.toContain('10 seconds');
  });

  it('keeps what the message costs, with its buttons greyed, as it waits', () => {
    const held = { ...STARTS['check-few-credits']().flow, sendAnswers: slow('open') };
    const without = () => [find('waits') != null, find('without')?.disabled];
    const show = (flow: Flow) =>
      act(() => root.render(<SpeechProvider language="en">{LAYERS.check(flow)}</SpeechProvider>));
    show(held);
    expect(without()).toEqual([true, false]);
    show(reduce(held, { do: 'confirm', at: GOES_AT, without: null }));

    expect(without()).toEqual([true, true]);
  });

  it('takes a screen reader to its heading where the check opens again on the wait', () => {
    const arrives = (flow: Flow) => {
      act(() => root.render(null));
      device.arrivals = [];
      act(() => root.render(<SpeechProvider language="en">{LAYERS.check(flow)}</SpeechProvider>));

      return device.arrivals[0] === false;
    };
    const lost = STARTS['slow-check']().flow;

    expect([pressed, reduce(lost, { do: 'checkStatus' }), lost].map(arrives)).toEqual([
      true,
      true,
      false,
    ]);
  });

  it('has Check status in place of Send once its answer is lost', () => {
    draw('check', 'slow-check', 'phone');

    expect([find('status')?.disabled, find('send'), find('chosen')]).toEqual([false, null, null]);
  });
});

it('leaves the focus on Send as it is refused after a Schedule was, and no longer says the first (sc-219202)', () => {
  const missed = reduce(
    { ...STARTS['later']().flow, refusals: 2 },
    { do: 'schedule', goesAt: GOES_AT },
  );
  const says = () =>
    ['missed', 'refused'].map(
      (line) => host.querySelector(`[data-testid="demo.write.check.${line}"]`) != null,
    );
  draw('check', 'later', 'phone', 'en', missed);
  expect(says()).toEqual([true, false]);
  draw(
    'check',
    'later',
    'phone',
    'en',
    reduce(missed, { do: 'confirm', at: GOES_AT, without: null }),
  );

  expect(says()).toEqual([false, true]);
  expect(new Set(device.arrivals)).toEqual(new Set([true]));
});

describe('the check of a message to one guest', () => {
  const { flow } = STARTS['one-guest-check']();
  const ticked = flow.people.filter((one) => one.name === 'Abimbola Lawal');
  const noEmail = flow.people.filter((one) => one.email == null).slice(0, 1);
  const checked = (language: Language, part: Partial<Flow>) =>
    draw('check', 'one-guest-check', 'phone', language, part).replaceAll('\u2060', '');
  const toTicked = (people: Flow['people'], channels: Flow['written']['channels']) => ({
    written: {
      ...flow.written,
      channels,
      to: { kind: 'chosen' as const, ids: people.map((one) => one.id) },
    },
  });
  const toFilter = (people: Flow['people'], channels: Flow['written']['channels']) => ({
    people,
    written: {
      ...flow.written,
      channels,
      to: { kind: 'filter' as const, conditions: [{ type: 'notReplied' as const }] },
    },
  });

  it.each([
    {
      language: 'en',
      page: 'Your message goes on their page.',
      told: 'Soirely tells them it is there by email.',
      untold: 'Soirely sends no notice. They only see the message if they open their page.',
      emailRow: 'Page and email · 1',
      pageRow: 'Page only · 1',
    },
    {
      language: 'es',
      page: 'El mensaje aparece en su página.',
      told: 'Soirely le envía un aviso por correo electrónico.',
      untold: 'Soirely no envía ningún aviso. El mensaje solo se ve al abrir su página.',
      emailRow: 'En su página y por correo electrónico · 1',
      pageRow: 'Solo en su página · 1',
    },
    {
      language: 'fr',
      page: 'Votre message s’affiche sur sa page.',
      told: 'Soirely l’en informe par e-mail.',
      untold:
        'Soirely n’envoie aucune notification. Le message ne s’affiche que si la personne ouvre sa page.',
      emailRow: 'Sur sa page et par e-mail · 1',
      pageRow: 'Uniquement sur sa page · 1',
    },
    {
      language: 'pt',
      page: 'A mensagem aparece na sua página.',
      told: 'A Soirely envia-lhe um aviso por e-mail.',
      untold: 'A Soirely não envia nenhum aviso. A mensagem só fica visível ao abrir a sua página.',
      emailRow: 'Na sua página e por e-mail · 1',
      pageRow: 'Só na sua página · 1',
    },
  ] as const)(
    'speaks of the one page of a guest who was ticked, $language',
    ({ language, page, told, untold, emailRow, pageRow }) => {
      const byEmail = checked(language, toTicked(ticked, ['email']));
      expect(byEmail).toContain('Abimbola Lawal');
      expect(byEmail).toContain(`${page} ${told}`);
      expect(byEmail).toContain(emailRow);

      const byNothing = checked(language, toTicked(ticked, []));
      expect(byNothing).toContain(`${page} ${untold}`);
      expect(byNothing).not.toContain(pageRow);

      const unreached = checked(language, toTicked(noEmail, ['email']));
      expect(unreached).toContain(`${page} ${untold}`);
      expect(unreached).toContain(pageRow);
    },
  );

  it.each([
    {
      language: 'en',
      told: 'Your message goes on their page. Soirely tells them it is there by email.',
      untold: 'Guests see it only if they open their page.',
      emailRow: 'Page and email · 1',
      pageRow: 'Page only · 1',
    },
    {
      language: 'es',
      told: 'en la página de cada invitado. Soirely les avisa por correo electrónico',
      untold: 'Los invitados solo lo ven si abren su página.',
      emailRow: 'En su página y por correo electrónico · 1',
      pageRow: 'Solo en su página · 1',
    },
    {
      language: 'fr',
      told: 'sur la page de chaque invité. Soirely les en informe par e-mail.',
      untold: 'Les invités ne le voient que s’ils ouvrent leur page.',
      emailRow: 'Sur leur page et par e-mail · 1',
      pageRow: 'Uniquement sur leur page · 1',
    },
    {
      language: 'pt',
      told: 'na página de cada convidado. A Soirely avisa-os por e-mail.',
      untold: 'Os convidados só a veem se abrirem a sua página.',
      emailRow: 'Na página de cada um e por e-mail · 1',
      pageRow: 'Só na página de cada um · 1',
    },
  ] as const)(
    'keeps the words of a group for a filter that matches one, $language',
    ({ language, told, untold, emailRow, pageRow }) => {
      const byEmail = checked(language, toFilter(ticked, ['email']));
      expect(byEmail).toContain(told);
      expect(byEmail).toContain(emailRow);

      expect(checked(language, toFilter(ticked, []))).toContain(untold);

      const unreached = checked(
        language,
        toFilter(
          noEmail.map((one) => ({ ...one, ...ticked[0], email: null })),
          ['email'],
        ),
      );
      expect(unreached).toContain(told);
      expect(unreached).toContain(pageRow);
    },
  );

  it('names only the way that reaches a guest who was ticked', () => {
    const [agreed] = flow.people.filter((one) => one.mobile && one.whatsApp && one.email != null);
    if (agreed == null) throw new Error('nobody in the sample agreed to WhatsApp');
    const words = checked('en', {
      ...toTicked([agreed], ['email', 'sms', 'whatsapp']),
      balance: 6,
    });

    expect(words).toContain('Soirely tells them it is there by email and WhatsApp.');
  });
});

describe('the heading of a check (sc-202234)', () => {
  const GUESTS = {
    en: ['1 guest', '64 guests'],
    es: ['1 invitado', '64 invitados'],
    fr: ['1 invité', '64 invités'],
    pt: ['1 convidado', '64 convidados'],
  } as const;
  const TIME = {
    en: `You have ${COUNTDOWN_SECONDS} seconds to cancel. After that, `,
    es: `Tiene ${COUNTDOWN_SECONDS} segundos para cancelar. Pasado ese plazo, `,
    fr: `Vous avez ${COUNTDOWN_SECONDS} secondes pour annuler. Passé ce délai, `,
    pt: `Tem ${COUNTDOWN_SECONDS} segundos para cancelar. Após esse prazo, `,
  } as const;

  it.each(
    (['en', 'es', 'fr', 'pt'] as const).flatMap((language) =>
      (
        [
          ['check-one', 0],
          ['check', 1],
          ['send-now', 1],
        ] as const
      ).map(([state, many]) => [language, state, many] as const),
    ),
  )(
    'says the time there is to cancel, and whom it goes to, in %s for %s',
    (language, state, many) => {
      const [, after, again] = draw('check', state, 'phone', language).split(TIME[language]);
      const guests = GUESTS[language][many];

      expect(again).toBeUndefined();
      expect(after?.split('.')[0]).toContain(guests);
      expect(host.querySelector('[data-testid="demo.write.check.send"]')?.textContent).toContain(
        guests,
      );
    },
  );
});

it('ends a check that scrolls just clear of the phone’s own foot', () => {
  draw('check', 'check-long-name', 'phone');
  const ends = [device.foot];
  for (const [room, content] of [
    [700, 700],
    [780, 860],
    [780, 843],
    [775, 775],
  ] as const) {
    act(() => device.sized(room, content));
    ends.push(device.foot);
  }

  expect(ends).toEqual([51, 51, 34, 34, 51]);
});

describe('a check taller than its sheet (boards 59 to 63)', () => {
  const CANNOT = 'cannot be undone.';
  const parts = () => {
    const body = host.querySelector('[data-testid="body"]')?.textContent ?? '';

    return {
      over: host.textContent.slice(0, -body.length).includes(CANNOT),
      inside: body.includes(CANNOT),
      line: host.querySelector('[data-testid="body"]')?.previousElementSibling?.tagName === 'HR',
    };
  };

  it('holds its heading over what scrolls, with a line under it only then', () => {
    draw('check', 'check-long-name', 'phone');
    expect(parts()).toEqual({ over: true, inside: false, line: false });
    act(() => device.sized(700, 900));

    expect(parts()).toEqual({ over: true, inside: false, line: true });
  });

  it('lets the heading scroll too where it would leave less than 240 under it, and no sooner', () => {
    const [held, scrolls] = [
      { over: true, inside: false, line: true },
      { over: false, inside: true, line: false },
    ];
    device.stacked = true;
    draw('check', 'check-long-name', 'phone');
    expect(parts()).toEqual(scrolls);
    for (const [words, room, then] of [
      [265, 790, held],
      [265, 505, held],
      [932, 0, scrolls],
      [932, 790, scrolls],
    ] as const) {
      act(() => device.words({ nativeEvent: { layout: { height: words } } }));
      act(() => device.sized(room, 1900));
      expect(parts()).toEqual(then);
    }
  });
});

it('shades a check’s lower edge while anything is under it, and not at its end', () => {
  const shaded = () => host.querySelector('[data-testid="demo.write.check.more"]') != null;
  draw('check', 'check-long-name', 'phone');
  expect(shaded()).toBe(false);

  act(() => device.more(true));
  expect(shaded()).toBe(true);

  act(() => device.more(false));
  expect(shaded()).toBe(false);
});

describe('when it goes', () => {
  it('says the whole time on its button but on its side', () => {
    expect(draw('when', 'later', 'phone')).toContain('Schedule for Sat 31 Oct, 10:00');
    expect(draw('when', 'later', 'portrait')).toContain('Schedule for Sat 31 Oct, 10:00');
    expect(draw('when', 'later', 'landscape')).not.toContain('Schedule for');
  });

  it('goes back to the check for a new message, and to the edit for a scheduled one', () => {
    for (const [state, sheet] of [
      ['later', 'check'],
      ['edit', null],
    ] as const) {
      done = [];
      draw('when', state, 'phone');
      press('back');
      press('demo.write.when.now');

      expect(done).toEqual([
        { do: 'sheet', sheet },
        { do: 'sheet', sheet },
      ]);
    }
  });

  it('schedules a new message, and moves one that is scheduled', () => {
    draw('when', 'later', 'phone');
    press('demo.write.when.schedule');
    draw('when', 'edit', 'phone');
    press('demo.write.when.schedule');

    expect(done.map((one) => one.do)).toEqual(['schedule', 'move']);
  });
});
