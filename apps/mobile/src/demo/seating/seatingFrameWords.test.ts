import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { SEATING_LIMITS } from '@soirely/api-client';
import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../../i18n/locales/en.json';
import es from '../../i18n/locales/es.json';
import fr from '../../i18n/locales/fr.json';
import pt from '../../i18n/locales/pt.json';
import { tokens } from '../../theme/tokens.ts';
import { type Action, reduce } from './SeatingActs.ts';
import { sectionIn, seatingFrameWordsOf } from './seatingFrameWords.ts';
import type { Seating, SeatingState } from './SeatingModel.ts';
import { COLOURS, sampleItems } from './SeatingSample.ts';
import { startOf } from './SeatingStart.ts';

const i18n = createInstance();

beforeAll(async () => {
  await i18n.init({
    resources: {
      en: { translation: en },
      es: { translation: es },
      fr: { translation: fr },
      pt: { translation: pt },
    },
    lng: 'en',
    interpolation: { escapeValue: false },
  });
});

describe('Seating’s summary line and Print follow the frame’s locale (sc-3983, qa’s #195768)', () => {
  it('reads the French frame in the app’s fr words', () => {
    const words = seatingFrameWordsOf('fr', i18n.getFixedT('fr'));

    expect(words.summary(13, 84, 96, 36)).toBe('13 tables · 84 sur 96 placés · 36 places libres');
    expect(words.print).toBe('Imprimer');
  });

  it('keeps the demo’s English in the English frame', () => {
    const words = seatingFrameWordsOf('en', i18n.getFixedT('en'));

    expect(words.summary(13, 84, 96, 36)).toBe('13 tables · 84 of 96 seated · 36 seats free');
    expect(words.print).toBe('Print');
  });

  it.each([
    ['en', 'Floor plan', 'Tables', 'List'],
    ['es', 'Plano', 'Mesas', 'Lista'],
    ['fr', 'Plan', 'Tables', 'Liste'],
    ['pt', 'Planta', 'Mesas', 'Lista'],
  ] as const)('names the three views in the %s frame (sc-203089)', (lang, plan, tables, list) => {
    const { views } = seatingFrameWordsOf(lang, i18n.getFixedT(lang));

    expect(views).toEqual({ 'Floor plan': plan, Tables: tables, List: list });
  });

  it.each([
    ['en', ['Blue', 'Purple', 'Plum', 'Wine', 'Rose', 'Brown', 'Olive', 'Teal']],
    [
      'es',
      ['Azul', 'Morado', 'Ciruela', 'Vino', 'Rosa', 'Marrón', 'Verde oliva', 'Verde petróleo'],
    ],
    ['fr', ['Bleu', 'Violet', 'Prune', 'Bordeaux', 'Rose', 'Marron', 'Vert olive', 'Bleu canard']],
    [
      'pt',
      ['Azul', 'Roxo', 'Ameixa', 'Vinho', 'Rosa', 'Castanho', 'Verde-azeitona', 'Verde-petróleo'],
    ],
  ] as const)('names the eight section colours in the %s frame (sc-203932)', (lang, names) => {
    const { colours } = seatingFrameWordsOf(lang, i18n.getFixedT(lang));

    expect(COLOURS.map(([name]) => colours[name])).toEqual(names);
  });
});

describe('the side panel’s headings and the List follow the frame’s locale (sc-204943)', () => {
  const round = sampleItems(false).find((it) => it.id === 't1');

  it.each([
    ['en', 'Room', 'Room settings', 'Sections · 3', 'Add a section'],
    ['es', 'Sala', 'Configuración de la sala', 'Zonas · 3', 'Añadir una zona'],
    ['fr', 'Salle', 'Paramètres de la salle', 'Zones · 3', 'Ajouter une zone'],
    ['pt', 'Sala', 'Definições da sala', 'Zonas · 3', 'Adicionar uma zona'],
  ] as const)('heads the panel in the %s frame', (lang, room, settings, sections, add) => {
    const words = seatingFrameWordsOf(lang, i18n.getFixedT(lang));

    expect([words.room, words.roomSettings, words.sections(3), words.addASection]).toEqual([
      room,
      settings,
      sections,
      add,
    ]);
  });

  it.each([
    ['en', ['Name', 'Section', 'Seats', 'Seated'], 'Round table', '8 of 10'],
    ['es', ['Nombre', 'Zona', 'Asientos', 'Sentados'], 'Mesa redonda', '8 de 10'],
    ['fr', ['Nom', 'Zone', 'Places', 'Placés'], 'Table ronde', '8 sur 10'],
    ['pt', ['Nome', 'Zona', 'Lugares', 'Sentados'], 'Mesa redonda', '8 de 10'],
  ] as const)('names the List’s columns and shapes in the %s frame', (lang, columns, shape, of) => {
    const words = seatingFrameWordsOf(lang, i18n.getFixedT(lang));

    expect(words.columns).toEqual(columns);
    expect(round && words.shape(round)).toBe(shape);
    expect(words.of(8, 10)).toBe(of);
  });
});

describe('an open row’s chairs and the selected table’s pickers follow the frame’s locale (sc-207371)', () => {
  const plan = startOf('sectionChosen', 'landscape');
  const table = (state: SeatingState) => {
    const m = startOf(state, 'landscape');
    const it = m.items.find((one) => one.id === m.chosen);
    if (it == null) throw new Error(state);
    return { m, it };
  };

  it.each([
    ['en', 'Seat 1', 'Seat 1, Empty', 'Move to…', 'Section', 'No section', 'Round'],
    ['es', 'Asiento 1', 'Asiento 1, Libre', 'Trasladar a…', 'Zona', 'Sin zona', 'Mesa redonda'],
    ['fr', 'Place 1', 'Place 1, Libre', 'Déplacer vers…', 'Zone', 'Aucune zone', 'Table ronde'],
    ['pt', 'Lugar 1', 'Lugar 1, Livre', 'Mudar para…', 'Zona', 'Sem zona', 'Mesa redonda'],
  ] as const)('reads them in the %s frame', (lang, seat, said, move, section, none, shape) => {
    const words = seatingFrameWordsOf(lang, i18n.getFixedT(lang));
    const chosen = table('sectionChosen');
    const unassigned = table('sectionNone');

    expect(words.seatNumber(1)).toBe(seat);
    expect(words.chairSaid(1, words.chairStates.empty)).toBe(said);
    expect([words.moveTo, words.section, words.shapeValue('round')]).toEqual([
      move,
      section,
      shape,
    ]);
    expect(sectionIn(chosen.m, chosen.it, words)).toBe('Garden side');
    expect(sectionIn(unassigned.m, unassigned.it, words)).toBe(none);
  });

  it('keeps the long section name within what the product saves', () => {
    const { m, it } = table('sectionLong');
    const name = m.sections.find((one) => one.key === it.sec)?.name ?? '';

    expect(name).toBe('Garden-side conservatory tables');
    expect(name.length).toBeLessThanOrEqual(SEATING_LIMITS.sectionNameMaximum);
  });

  it('changes the table’s section from the picker, and takes it out again', () => {
    const picked = reduce(plan, { type: 'choose', field: 'Section', value: 'By the bar' });
    const cleared = reduce(picked, { type: 'choose', field: 'Section', value: 'No section' });
    const sectionOfChosen = (m: Seating) => m.items.find((one) => one.id === m.chosen)?.sec;

    expect(sectionOfChosen(picked)).toBe('bar');
    expect(sectionOfChosen(cleared)).toBeNull();
  });

  it('opens List on All with a row’s chairs, with a party picked and with a chair chosen', () => {
    const open = startOf('listAllOpen', 'landscape');
    const chair = startOf('listAllChair', 'landscape');

    expect([open.view, open.listTab, open.listOpen, open.picked]).toEqual([
      'List',
      'All',
      't3',
      'kwame',
    ]);
    expect([chair.view, chair.listTab, chair.listOpen, chair.chair, chair.picked]).toEqual([
      'List',
      'All',
      't1',
      0,
      null,
    ]);
  });
});

describe('each section’s row follows the frame’s locale (sc-209767)', () => {
  const five = { tables: 5, rows: 0, singleSeats: 0, seats: 50 };
  const none = { tables: 1, rows: 1, singleSeats: 2, seats: 16 };
  const empty = { tables: 0, rows: 0, singleSeats: 0, seats: 0 };

  it.each([
    [
      'en',
      'Plum · 5 tables · 50 seats',
      'Olive · 0 tables',
      '1 table · 1 row · 2 single seats · 16 seats',
      'Edit',
      'Edit Garden side',
    ],
    [
      'es',
      'Ciruela · 5 mesas · 50 asientos',
      'Verde oliva · 0 mesas',
      '1 mesa · 1 fila · 2 asientos sueltos · 16 asientos',
      'Editar',
      'Editar Garden side',
    ],
    [
      'fr',
      'Prune · 5 tables · 50 places',
      'Vert olive · 0 table',
      '1 table · 1 rangée · 2 places isolées · 16 places',
      'Modifier',
      'Modifier Garden side',
    ],
    [
      'pt',
      'Ameixa · 5 mesas · 50 lugares',
      null,
      '1 mesa · 1 fila · 2 lugares individuais · 16 lugares',
      'Editar',
      'Editar Garden side',
    ],
  ] as const)('in the %s frame', (lang, plum, olive, unassigned, edit, said) => {
    const words = seatingFrameWordsOf(lang, i18n.getFixedT(lang));

    expect(words.sectionLine('Plum', five)).toBe(plum);
    // Node and Hermes disagree on Portuguese's plural for none.
    if (olive != null) expect(words.sectionLine('Olive', empty)).toBe(olive);
    expect(words.noSectionLine(none)).toBe(unassigned);
    expect([words.edit, words.editNamed('Garden side')]).toEqual([edit, said]);
  });

  it.each([
    ['en', 'You can view and print this plan, but not change it.'],
    ['es', 'Puede ver e imprimir este plano, pero no modificarlo.'],
    ['fr', 'Vous pouvez consulter et imprimer ce plan, mais pas le modifier.'],
    ['pt', 'Pode ver e imprimir este plano, mas não alterá-lo.'],
  ] as const)('says view only under the title in the %s frame, not in the panel', (lang, line) => {
    const read = (file: string) => readFileSync(join(__dirname, file), 'utf8');

    expect(seatingFrameWordsOf(lang, i18n.getFixedT(lang)).readOnly).toBe(line);
    expect(read('SeatingTablet.tsx').match(/<ViewOnlyLine m=\{m\}/gu)).toHaveLength(2);
    expect(read('SeatingPanel.tsx')).not.toContain('W.readOnly');
  });

  it('spaces and rules off the view-only line on its side as the app does', () => {
    const lines = (file: string, name: string) =>
      new RegExp(`\\n {2}${name}: \\{([^}]*)\\}`, 'u')
        .exec(readFileSync(join(__dirname, file), 'utf8'))?.[1]
        ?.trim()
        .split(/\n\s*/u) ?? [];
    const app = lines('../../components/seating/SeatingTablet.tsx', 'sideSummary');

    expect(app).toContain('borderBottomWidth: 1,');
    expect(lines('SeatingTablet.tsx', 'viewOnlySide')).toEqual(expect.arrayContaining(app));
  });

  it('opens on the names the story checks, each within what the product saves', () => {
    const { sections, readOnly } = startOf('sectionNames', 'landscape');

    expect(sections.map(({ name }) => name)).toEqual([
      'Garden side',
      'Garden-side conservatory tables',
      'Terrasse côté jardin',
      'Gartenterrassenhochzeitsbereich',
    ]);
    for (const { name } of sections)
      expect(name.length).toBeLessThanOrEqual(SEATING_LIMITS.sectionNameMaximum);
    expect(readOnly).toBe(false);
    expect(startOf('sectionNamesView', 'landscape')).toMatchObject({ sections, readOnly: true });
  });

  describe('closing Edit section from Name', () => {
    const close = { type: 'arrange', shows: 'room' } as const;
    const edit = reduce(startOf('sectionNames', 'landscape'), {
      type: 'arrange',
      shows: 'sectionEdit',
      key: 'stage',
    });
    const type = (m: Seating, name: string) => reduce(m, { type: 'sectionName', name });
    const nameOf = (m: Seating) => m.sections.find((one) => one.key === 'stage')?.name;
    const refusals = [
      ['blank', ' ', 'Enter a name for the section.'],
      ['too long', 'a'.repeat(41), 'Use 40 characters or fewer.'],
      ['already used', 'Garden side', 'This plan already has a section called Garden side.'],
    ] as const;

    it('saves a changed name and returns to its row', () => {
      const saved = reduce(type(edit, 'Garden-side tables'), close);

      expect([saved.arrange, saved.backToSection, nameOf(saved)]).toEqual([
        'room',
        'stage',
        'Garden-side tables',
      ]);
      expect(
        reduce(saved, { type: 'arrange', shows: 'sectionEdit', key: 'stage' }).sectionForm.name,
      ).toBe('Garden-side tables');
    });

    it.each(refusals)('stays once on a %s name, then keeps the saved one', (_, name, error) => {
      const refused = reduce(type(edit, name), close);
      const left = reduce(refused, close);

      expect([refused.arrange, refused.sectionForm.name, refused.sectionForm.error]).toEqual([
        'sectionEdit',
        name,
        error,
      ]);
      expect([left.arrange, left.backToSection, nameOf(left)]).toEqual([
        'room',
        'stage',
        'Garden-side conservatory tables',
      ]);
    });

    it.each(refusals)('saves the correction of a %s name', (_, name) => {
      const corrected = type(reduce(type(edit, name), close), 'Garden-side tables');
      const saved = reduce(corrected, close);

      expect(corrected.sectionForm.error).toBeNull();
      expect([saved.arrange, nameOf(saved)]).toEqual(['room', 'Garden-side tables']);
    });

    const leaving = [
      ['a tap on a table', { type: 'tapItem', id: 't7' }, 'room'],
      ['a tap on a chair', { type: 'tapChair', id: 't7', chair: 0 }, 'room'],
      ['a tap on the floor', { type: 'tapFloor', at: { x: 0, y: 0 } }, 'room'],
      ['a drag of a table', { type: 'moved', id: 't7', at: { x: 600, y: 600 } }, 'room'],
      ['placing a table', { type: 'startPlacing', kind: 'round' }, 'room'],
      ['adding a row', { type: 'addRow' }, 'room'],
      ['adding a seat', { type: 'addSeat' }, 'room'],
      ['Seat', { type: 'tab', tab: 'Seat' }, 'sectionEdit'],
    ] satisfies [string, Action, Seating['arrange']][];

    it.each(leaving)('saves the name on %s as on closing', (_, away, arrange) => {
      const left = reduce(type(edit, 'Garden-side tables'), away);

      expect([left.arrange, nameOf(left)]).toEqual([arrange, 'Garden-side tables']);
    });

    it.each(leaving)('stays once for a refused name on %s, then leaves', (_, away, arrange) => {
      const refused = reduce(type(edit, 'Garden side'), away);
      const left = reduce(refused, away);

      expect([refused.tab, refused.arrange, refused.chosen, refused.placing]).toEqual([
        'Arrange',
        'sectionEdit',
        null,
        null,
      ]);
      expect(refused.sectionForm.error).toBe('This plan already has a section called Garden side.');
      expect([left.arrange, nameOf(left)]).toEqual([arrange, 'Garden-side conservatory tables']);
      expect(left.tab).toBe(away.type === 'tab' ? away.tab : 'Arrange');
    });

    describe('with a table being placed', () => {
      const floor = { type: 'tapFloor', at: { x: 600, y: 600 } } as const;
      const placing = [
        { type: 'startPlacing', kind: 'round' },
        { type: 'arrange', shows: 'sectionEdit', key: 'stage' },
      ] satisfies Action[];
      const another = placing.reduce(reduce, startOf('sectionNames', 'landscape'));
      const once = reduce(another, { type: 'another' });
      const landing = [
        ['at the centre', another, { type: 'placeCentre' }],
        ['on the floor', once, floor],
      ] satisfies [string, Seating, Action][];

      it.each(landing)('saves the name as it lands %s', (_, open, place) => {
        const placed = reduce(type(open, 'Garden-side tables'), place);

        expect([placed.arrange, nameOf(placed)]).toEqual(['room', 'Garden-side tables']);
        expect(placed.items).toHaveLength(open.items.length + 1);
      });

      it.each(landing)('waits once on a refused name before it lands %s', (_, open, place) => {
        const refused = reduce(type(open, 'Garden side'), place);
        const placed = reduce(refused, place);

        expect([refused.arrange, refused.placing, refused.placeAnother]).toEqual([
          'sectionEdit',
          'round',
          open.placeAnother,
        ]);
        expect(refused.sectionForm.error).toBe(
          'This plan already has a section called Garden side.',
        );
        expect(refused.items).toHaveLength(open.items.length);
        expect([placed.arrange, placed.placing, nameOf(placed)]).toEqual([
          'room',
          null,
          'Garden-side conservatory tables',
        ]);
        expect(placed.items).toHaveLength(open.items.length + 1);
      });

      it('lands without closing the form while Place another is ticked', () => {
        const typed = type(another, 'Garden side');
        const placed = reduce(typed, floor);

        expect([placed.arrange, placed.placing, placed.sectionForm]).toEqual([
          'sectionEdit',
          'round',
          typed.sectionForm,
        ]);
        expect(placed.items).toHaveLength(typed.items.length + 1);
      });
    });

    it('keeps a table where it was dropped when the name is refused', () => {
      const at = { x: 600, y: 600 };
      const refused = reduce(type(edit, 'Garden side'), { type: 'moved', id: 't7', at });

      expect(refused.items.find(({ id }) => id === 't7')).toMatchObject(at);
    });

    it.each([
      [
        'a table is chosen and let go',
        [
          { type: 'tapItem', id: 't7' },
          { type: 'tapFloor', at: { x: 0, y: 0 } },
        ],
      ],
      [
        'Seat is opened and left',
        [
          { type: 'tab', tab: 'Seat' },
          { type: 'tab', tab: 'Arrange' },
        ],
      ],
      ['Room settings is opened and closed', [{ type: 'arrange', shows: 'roomSettings' }, close]],
    ] satisfies [string, Action[]][])('brings the row back once, not again after %s', (_, then) => {
      const closed = reduce(edit, close);
      const later = then.reduce(reduce, closed);

      expect(closed.backToSection).toBe('stage');
      expect([later.tab, later.arrange, later.chosen]).toEqual(['Arrange', 'room', null]);
      expect(later.backToSection).toBeNull();
    });
  });
});

describe('the side panel’s headings give their link a row before they split a word (sc-204943)', () => {
  const panel = readFileSync(join(__dirname, 'SeatingPanel.tsx'), 'utf8');
  const product = readFileSync(
    join(__dirname, '..', '..', 'components', 'seating', 'SeatingArrangePanel.tsx'),
    'utf8',
  );
  const head = readFileSync(
    join(__dirname, '..', '..', 'components', 'seating', 'SeatingLinkHead.tsx'),
    'utf8',
  );
  const body = (name: string) =>
    new RegExp(`\\nfunction ${name}\\([\\s\\S]*?\\n\\}\\n`, 'u').exec(panel)?.[0] ?? '';
  const style = (name: string) =>
    new RegExp(`\\n {2}${name}: \\{([^}]*)\\}`, 'u').exec(head)?.[1] ?? '';

  it('wraps the row, and never shrinks the heading below its words', () => {
    expect(head).toContain('style={styles.head}');
    expect(head).toContain('style={styles.title}');
    expect(style('head')).toContain("flexWrap: 'wrap'");
    expect(style('title')).toContain('flexShrink: 0');
    expect(style('title')).toContain("maxWidth: '100%'");
    expect(style('title'), 'flex: 1 starts it from no width').not.toMatch(/\bflex:/u);
  });

  it.each([
    ['seating.room', 'seating.roomSettings'],
    ['seating.sectionsCount', 'seating.addASection'],
  ] as const)('heads the product’s %s with it, its link wrapping between words', (title, label) => {
    const heading = product
      .split('<SeatingLinkHead')
      .slice(1)
      .find((part) => part.trimStart().startsWith(`title={t('${title}'`));
    const link = /<TextAction\b[\s\S]*?\/>/u.exec(heading ?? '')?.[0] ?? '';

    expect(link).toContain(`label={t('${label}')}`);
    expect(link).toMatch(/\n\s+wraps\n/u);
  });

  it.each([
    ['Sections', 'words.addASection'],
    ['NothingChosen', 'words.roomSettings'],
  ] as const)('heads %s with it, its link wrapping between words', (part, label) => {
    const link =
      /<SeatingLinkHead\b[\s\S]*?(<TextAction\b[\s\S]*?\/>)/u.exec(body(part))?.[1] ?? '';

    expect(body(part)).toContain('<SeatingLinkHead');
    expect(body(part)).not.toMatch(/<Head\b/u);
    expect(link).toContain(`label={${label}}`);
    expect(link).toMatch(/\n\s+wraps\n/u);
  });

  it.each([
    ['en', 'Sections · 30'],
    ['es', 'Zonas · 30'],
    ['fr', 'Zones · 30'],
    ['pt', 'Zonas · 30'],
  ] as const)('counts the sections in the %s frame, at the limit too', (lang, heading) => {
    expect(seatingFrameWordsOf(lang, i18n.getFixedT(lang)).sections(30)).toBe(heading);
    expect(body('Sections')).toContain('title={words.sections(m.sections.length)}');
  });
});

describe('Arrange, Snap to grid and Add table follow the frame’s locale (sc-205642)', () => {
  it.each([
    ['en', 'Arrange', 'Seat', 'Snap to grid', 'On', 'Off', 'Add table'],
    [
      'es',
      'Organizar',
      'Asiento',
      'Ajustar a la cuadrícula',
      'Activado',
      'Desactivado',
      'Añadir mesa',
    ],
    ['fr', 'Aménager', 'Place', 'Aligner sur la grille', 'Activé', 'Désactivé', 'Ajouter table'],
    ['pt', 'Organizar', 'Lugar', 'Ajustar à grelha', 'Ativado', 'Desativado', 'Adicionar mesa'],
  ] as const)('names the three controls in the %s frame', (lang, ...names) => {
    const w = seatingFrameWordsOf(lang, i18n.getFixedT(lang));

    expect([w.arrange, w.seat, w.snap, w.on, w.off, w.addTable]).toEqual(names);
  });

  it.each([
    ['en', 'Rectangular table · 180 × 76 cm · 6 seats', 'Cocktail table · 60 cm · 4 places'],
    [
      'es',
      'Mesa rectangular · 180 × 76 cm · 6 asientos',
      'Mesa de cóctel · 60 cm · 4 plazas de pie',
    ],
    [
      'fr',
      'Table rectangulaire · 180 × 76 cm · 6 places',
      'Mange-debout · 60 cm · 4 places debout',
    ],
    [
      'pt',
      'Mesa retangular · 180 × 76 cm · 6 lugares',
      'Mesa de cocktail · 60 cm · 4 lugares em pé',
    ],
  ] as const)('lists the shapes with their size and seats in the %s frame', (lang, rect, tall) => {
    const lines = Object.fromEntries(seatingFrameWordsOf(lang, i18n.getFixedT(lang)).addMenu);

    expect(lines.rect?.replace(/[\u00a0\u202f]/gu, ' ')).toBe(rect);
    expect(lines.cocktail?.replace(/[\u00a0\u202f]/gu, ' ')).toBe(tall);
  });
});

describe('Add a section’s buttons inside Name’s edges (sc-204195)', () => {
  const buttons = readFileSync(
    join(__dirname, '..', '..', 'components', 'seating', 'SeatingSectionActions.tsx'),
    'utf8',
  );
  const panel = readFileSync(join(__dirname, 'SeatingPanel.tsx'), 'utf8');
  const tablet = readFileSync(join(__dirname, 'SeatingTablet.tsx'), 'utf8');
  const PANEL = 300;
  const PANEL_EDGE = 1;
  const CANCEL_RINGS = 3;

  it('draws the pair the widths below are reckoned from', () => {
    expect(panel).toContain('<SeatingSectionActions');
    expect(tablet).toContain(
      `panel: { width: ${PANEL}, flexGrow: 0, borderLeftWidth: ${PANEL_EDGE}`,
    );
    expect(buttons).toContain("pair: { flexDirection: 'row', gap: tokens.spaceMd }");
    expect(buttons.match(/^ +sides=\{tokens\.spaceXl\}$/gm)).toHaveLength(2);
  });

  it.each([
    { lang: 'en', measured: ['Cancel', 'Add section'], width: 134.4 },
    { lang: 'es', measured: ['Cancelar', 'Añadir zona'], width: 148.4 },
    { lang: 'fr', measured: ['Annuler', 'Ajouter une zone'], width: 177.1 },
    { lang: 'pt', measured: ['Cancelar', 'Adicionar zona'], width: 169.6 },
  ] as const)(
    'fits the $lang frame’s labels in one row, at their width in the bundled semibold at 15',
    ({ lang, measured, width }) => {
      const words = seatingFrameWordsOf(lang, i18n.getFixedT(lang));
      const name = PANEL - PANEL_EDGE - 2 * tokens.spaceXl;

      expect([words.cancel, words.addSection], 'a new label needs a new width').toEqual(measured);
      expect(width + 4 * tokens.spaceXl + CANCEL_RINGS + tokens.spaceMd).toBeLessThanOrEqual(name);
    },
  );
});
