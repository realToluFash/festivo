import { readdirSync } from 'node:fs';

import { render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { cssRule, mediaBlock, stylesheet } from '../test-styles.ts';
import { resetSample } from './events.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const SHEET = stylesheet(import.meta.dirname, 'deskReflow.css');
const AT_320 = mediaBlock('(width <= 40rem)', SHEET);
const DESK = '.today.desk:not(.dp-fit)';
const MESSAGES = stylesheet(import.meta.dirname, 'messages.css');
const SCHEDULED_EDIT_FOOTER = stylesheet(
  import.meta.dirname,
  '../routes/app/events/scheduledEditFooter.css',
);
const COMPOSER_NARROW = MESSAGES.slice(MESSAGES.indexOf('@container mg-composer (width < 28rem)'));

async function shellOf(path: string): Promise<HTMLElement> {
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);
  const main = await screen.findByRole('main', {}, WAIT);
  const shell = main.parentElement;
  if (shell == null) throw new Error(`no shell around the page on ${path}`);

  return shell;
}

describe('every desk page at 400% zoom, 320 CSS px (sc-32279)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
  });

  it('changes nothing from 641 px up: every rule sits in the one narrow block', () => {
    expect(AT_320).not.toBe('');
    expect(SHEET.match(/@media/gu)).toHaveLength(1);
  });

  it('stacks the sidebar above the page, both the window’s width, the page scrolling with the window', () => {
    expect(cssRule(DESK, AT_320)).toMatch(/flex-direction: column;\s+height: auto;/u);
    expect(cssRule(`${DESK} > .today-side`, AT_320)).toMatch(/width: auto;\s+height: auto;/u);
    expect(cssRule(`${DESK} > .desk-main`, AT_320)).toContain('overflow: visible;');
    expect(cssRule(`${DESK} .desk-page`, AT_320)).toContain('overflow: visible;');
  });

  it('runs the page flat to the window, its column at the product shell’s 16 px phone gutter (sc-91763)', () => {
    expect(cssRule(`${DESK} > .desk-main`, AT_320)).toMatch(/margin: 0;[\s\S]+box-shadow: none;/u);
    expect(cssRule(`${DESK} > .desk-main`, AT_320)).not.toContain('border-top');
    expect(cssRule('.today.desk:not(.dp-fit, .dp-bar) > .desk-main', AT_320)).toContain(
      'border-top: var(--borderCard);',
    );
    expect(cssRule(`${DESK} .desk-page`, AT_320)).toContain(
      'padding: var(--spaceXl) var(--spaceXl) var(--space3xl);',
    );
    expect(cssRule(`${DESK} > .desk-main > .st`, AT_320)).toContain(
      'margin-inline: var(--spaceXl);',
    );
    expect(cssRule(`${DESK} .st-top`, AT_320)).toContain('padding-inline: 0;');
    expect(cssRule(`${DESK} .mg-list`, AT_320)).toContain('padding-inline: var(--spaceXl);');
    expect(cssRule(`${DESK} .mg-in`, AT_320)).toContain('padding-inline: var(--spaceXl);');
    expect(cssRule(`${DESK} .mgc-left-line`, AT_320)).toContain(
      'grid-template-columns: auto minmax(0, 1fr);',
    );
    expect(cssRule(`${DESK} .mgc-left-line > .desk-text`, AT_320)).toContain('grid-column: 2;');
  });

  it(
    'steps the composer’s label down beside send wherever the composer is narrow, Insert and Preview keeping their row, in the language ?locale= names (sc-159620)',
    SLOW,
    async () => {
      expect(cssRule('.mg-composer', MESSAGES)).toContain('container: mg-composer / inline-size;');
      expect(cssRule('.mg-tools:has(> .mg-goes-page)', COMPOSER_NARROW)).toContain(
        'grid-template-columns: auto minmax(0, 1fr) auto;',
      );
      expect(cssRule('.mg-tools > .mg-goes-page', COMPOSER_NARROW)).toContain(
        'grid-column: 1 / 3;',
      );

      const shell = await shellOf('/demo/events/evt-wed-4/messages?state=write&locale=fr');
      const tools = await within(shell).findByText('S’affiche sur leur page', {}, WAIT);

      expect(tools.closest('.mg-tools')?.getAttribute('lang')).toBe('fr');
      expect(within(shell).getByRole('button', { name: 'Prévisualiser' })).toBeDefined();
      expect(within(shell).getByRole('button', { name: /Insérer/u })).toBeDefined();
      expect(within(shell).getByRole('button', { name: 'Envoyer' }).className).toBe('mg-send');
    },
  );

  it.each([
    ['scheduledEdit', 'pt', 'Alterar data e hora', 'Guardar'],
    ['scheduledPausedEdit', 'fr', 'Changer la date et l’heure', 'Enregistrer'],
  ])(
    '%s in %s: the edit footer wraps only between buttons, words whole, Save at the right edge (sc-175598)',
    SLOW,
    async (state, locale, changeWhen, save) => {
      expect(cssRule('.mg-tools.is-editing', SCHEDULED_EDIT_FOOTER)).toContain('flex-wrap: wrap;');
      expect(cssRule('.mg-edit-ends', SCHEDULED_EDIT_FOOTER)).toMatch(
        /flex-wrap: wrap;\s+justify-content: flex-end;[\s\S]*margin-left: auto;/u,
      );
      expect(cssRule('.mg-edit-ends > .desk-text', SCHEDULED_EDIT_FOOTER)).toMatch(
        /max-width: 100%;\s+overflow-wrap: normal;\s+text-align: start;\s+white-space: normal;/u,
      );

      const shell = await shellOf(
        `/demo/events/evt-wed-4/messages?state=${state}&locale=${locale}`,
      );
      const saveButton = await within(shell).findByRole('button', { name: save }, WAIT);
      const ends = saveButton.parentElement;

      expect(ends?.className).toBe('mg-edit-ends');
      expect(ends?.lastElementChild).toBe(saveButton);
      expect(ends?.closest('.mg-tools')?.getAttribute('lang')).toBe(locale);
      expect(within(shell).getByRole('button', { name: changeWhen }).parentElement).toBe(ends);
    },
  );

  it('keeps the Invitation hint’s hyphenated word on one line (sc-159620)', SLOW, async () => {
    const shell = await shellOf('/demo/events/evt-wed-4/messages?state=inviteWrite&locale=fr');
    const whole = await within(shell).findByText(
      'e-mail,',
      { selector: '.mg-goes-page > .mg-whole' },
      WAIT,
    );

    expect(whole.closest('.mg-goes-page')?.textContent).toBe(
      'Affiché sur la page de chaque invité, dans Messages. Jamais envoyé par e-mail, SMS ni WhatsApp.',
    );
    expect(within(shell).getByRole('button', { name: 'Envoyer' }).className).toBe('mg-send');
    expect(cssRule('.mg-whole', MESSAGES)).toContain('white-space: nowrap;');
  });

  it(
    'drops the Invitation note’s Opcional badge under its label whole, never shrinking it, in the language ?locale= names (sc-162682)',
    SLOW,
    async () => {
      const INVITE = stylesheet(import.meta.dirname, 'messagesInvite.css');

      expect(cssRule('.mgi-note-box .mg-tell-label', INVITE)).toMatch(
        /flex-wrap: wrap;\s+gap: var\(--spaceXxs\) var\(--spaceXs\);\s+margin-bottom: 0;\s+overflow-wrap: normal;/u,
      );
      expect(cssRule('.mgi-note-box .mg-optional', INVITE)).toMatch(
        /flex: none;\s+margin-left: 0;\s+white-space: nowrap;/u,
      );
      expect(cssRule('.mg-optional', MESSAGES)).toContain('height: 22px;');

      const shell = await shellOf('/demo/events/evt-wed-4/messages?state=inviteWrite&locale=pt');
      const note = await within(shell).findByRole(
        'textbox',
        { name: 'Nota para os seus convidados Opcional' },
        WAIT,
      );

      expect(note.closest('form')?.querySelector('.mg-tell-label')?.getAttribute('lang')).toBe(
        'pt',
      );
    },
  );

  it(
    'stacks the Preview’s guest page above what Soirely sends wherever the two would squeeze the event’s name, and wraps its footer in whole words, send at the right edge, in the language ?locale= names (sc-166736)',
    SLOW,
    async () => {
      const PREVIEW_NARROW = MESSAGES.slice(
        MESSAGES.indexOf('@container mg-preview (width < 30rem)'),
      );

      expect(cssRule('.mg-preview', MESSAGES)).toContain('container: mg-preview / inline-size;');
      expect(cssRule('.mg-preview-cols', PREVIEW_NARROW)).toContain(
        'grid-template-columns: minmax(0, 1fr);',
      );
      expect(cssRule('.mg-preview-bar', MESSAGES)).toMatch(
        /flex-wrap: wrap;\s+align-items: center;\s+gap: var\(--spaceXs\) var\(--spaceXl\);/u,
      );
      expect(cssRule('.mg-preview-bar > .desk-text', MESSAGES)).toMatch(
        /max-width: 100%;\s+overflow-wrap: normal;\s+text-align: start;\s+white-space: normal;/u,
      );
      expect(cssRule('.mg-preview-bar > .mg-send', MESSAGES)).toContain('margin-left: auto;');

      const shell = await shellOf(
        '/demo/events/evt-wed-4/messages?state=invitePreviewNote&locale=pt',
      );
      const toggle = await within(shell).findByRole(
        'button',
        { name: 'Pré-visualização ativada', pressed: true },
        WAIT,
      );

      expect(toggle.closest('.mg-preview-bar')?.getAttribute('lang')).toBe('pt');
      expect(within(shell).getByRole('button', { name: 'Editar' })).toBeDefined();
      expect(within(shell).getByRole('button', { name: 'Enviar' }).className).toBe('mg-send');
    },
  );

  it.each([
    ['invited', 'pt', 'Palavras da Soirely, no idioma de cada convidado e com a ligação própria'],
    ['invited', 'fr', 'Les mots de Soirely, dans la langue de chaque invité, avec son propre lien'],
    [
      'invited',
      'es',
      'Las palabras de Soirely, en el idioma de cada invitado y con su propio enlace',
    ],
    [
      'inviteSent',
      'pt',
      'Palavras da Soirely, no idioma de cada convidado e com a ligação própria',
    ],
    [
      'changeSent',
      'fr',
      'Les mots de Soirely, dans la langue de chaque invité, avec son propre lien',
    ],
  ])(
    'wraps the line under Soirely’s card between words, at the right edge, in ?state=%s, in %s (sc-171684)',
    async (state, locale, line) => {
      expect(cssRule('.mg-bit', MESSAGES)).toContain('white-space: nowrap;');
      expect(cssRule('.mg-bit.is-prose', MESSAGES)).toMatch(
        /display: block;\s+min-width: 0;\s+overflow-wrap: normal;\s+text-align: end;\s+white-space: normal;/u,
      );

      const shell = await shellOf(
        `/demo/events/evt-wed-4/messages?state=${state}&locale=${locale}`,
      );
      const bit = await within(shell).findByText(line, {}, WAIT);

      expect(bit.className).toBe('mg-bit is-prose');
      expect(bit.getAttribute('lang')).toBe(locale);
    },
    SLOW.timeout,
  );

  it('wraps Seating’s switches inside the room, each word whole on its 44 px option, and steps what floats under the views down a row (sc-91763)', () => {
    expect(cssRule(`${DESK} .st-seg`, AT_320)).toMatch(
      /flex-wrap: wrap;\s+max-width: 100%;\s+height: auto;/u,
    );
    expect(cssRule(`${DESK} .st-views`, AT_320)).toContain(
      'max-width: calc(100% - 2 * var(--spaceLg));',
    );
    expect(cssRule(`${DESK} .st-views > .st-seg-one:last-child`, AT_320)).toContain(
      'flex-basis: 100%;',
    );
    expect(cssRule(`${DESK} .st-print`, AT_320)).toContain(
      '--stPrintTop: calc(var(--stUnderTools) - 2px);',
    );
    expect(cssRule(`${DESK} .st-canvas`, AT_320)).toContain('--stUnderTools: 118px;');
    expect(
      cssRule(
        `${DESK} :is(.st-float.st-bar:not(.is-floor), .st-under-views, .st-view-wrap)`,
        AT_320,
      ),
    ).toContain('top: var(--stUnderTools);');
    expect(cssRule('.st-bar.is-floor', stylesheet(import.meta.dirname, 'seating.css'))).toMatch(
      /top: 50%;\s+left: 50%;\s+align-items: flex-start;\s+width: min\(470px, calc\(100% - 2 \* var\(--spaceLg\)\)\);/u,
    );
    expect(cssRule(`${DESK} .is-row-down .st-top-right`, AT_320)).toContain('top: 118px;');
    expect(cssRule(`${DESK} .st-canvas.is-row-down`, AT_320)).toContain('--stUnderTools: 178px;');
    expect(cssRule('.st-seg-one', SHEET)).toBe('');
    expect(cssRule('.st-seg-one', stylesheet(import.meta.dirname, 'seating.css'))).toMatch(
      /height: var\(--sizeHit\);[\s\S]+white-space: nowrap;/u,
    );
  });

  it('wraps the zoom bar by rule, Fit the room across its second row, and steps what stands above it up that 46 px row (sc-91971)', () => {
    expect(cssRule(`${DESK} .st-zoom`, AT_320)).toMatch(
      /display: grid;\s+grid-template-columns: repeat\(3, auto\);[\s\S]+max-width: calc\(100% - 2 \* var\(--spaceLg\)\);/u,
    );
    expect(cssRule(`${DESK} .st-zoom > .st-tool`, AT_320)).toMatch(
      /grid-column: 1 \/ -1;\s+justify-self: stretch;/u,
    );
    expect(cssRule(`${DESK} :is(.st-minimap, .st-another)`, AT_320)).toContain('bottom: 126px;');
    expect(cssRule(`${DESK} .st-keys`, AT_320)).toContain('bottom: 124px;');
    expect(cssRule(`${DESK} .is-zoom-up :is(.st-minimap, .st-another)`, AT_320)).toContain(
      'bottom: 190px;',
    );
    expect(cssRule(`${DESK} .is-zoom-up .st-keys`, AT_320)).toContain('bottom: 188px;');
    expect(cssRule(`${DESK} .st-main:not(.is-none) .st-canvas.is-plan`, AT_320)).toContain(
      'height: calc(704px + var(--stToolRow, 0px) + var(--stAddStep, 0px));',
    );
    expect(cssRule('.st-tool', stylesheet(import.meta.dirname, 'seating.css'))).toMatch(
      /height: var\(--sizeHit\);[\s\S]+white-space: nowrap;/u,
    );
  });

  it('wraps Print under the save line, the select bar and the room following, and holds the save line’s width through an edit (sc-218861)', () => {
    expect(cssRule(`${DESK} .st-top-right`, AT_320)).toMatch(
      /flex-wrap: wrap;\s+justify-content: flex-end;\s+row-gap: 8px;/u,
    );
    expect(cssRule(`${DESK} .st-canvas.is-row-down.is-tools-wrapped`, AT_320)).toContain(
      '--stUnderTools: 238px;',
    );
    expect(cssRule(`${DESK} .st-canvas.is-tools-wrapped`, AT_320)).toContain('--stToolRow: 60px;');
    expect(cssRule(`${DESK} .st-save[data-other]::after`, AT_320)).toContain(
      'content: attr(data-other);',
    );
  });

  it('stands Add to the room 12 px above the 98 px zoom bar where the two would meet, the map and the keys above both (sc-218861)', () => {
    const up = `${DESK} .st-canvas.is-room-add-up`;

    expect(cssRule(up, AT_320)).toMatch(/--stAddStep: 56px;\s+--stRoomAdd: 122px;/u);
    expect(cssRule(`${up}.is-zoom-up`, AT_320)).toMatch(
      /--stAddStep: 140px;\s+--stRoomAdd: 190px;/u,
    );
    expect(cssRule(`${DESK} .is-room-add-up .rf-add`, AT_320)).toContain(
      'bottom: var(--stRoomAdd);',
    );
    expect(cssRule(`${up} :is(.st-minimap, .st-keys)`, AT_320)).toContain(
      'bottom: calc(var(--stRoomAdd) + 56px);',
    );
  });

  it('keeps Seating’s trail on one line, only the event’s name giving way (sc-218861)', () => {
    const narrow = mediaBlock('(width <= 40rem)', stylesheet(import.meta.dirname, 'seating.css'));

    expect(cssRule('.st-crumb', narrow)).toContain('flex: 1 0 100%;');
    expect(narrow).not.toContain('.st-crumb ol');
  });

  it('gives the trail a line of its own up to 72rem, the chair count and who is here under it (sc-222875)', () => {
    const seating = stylesheet(import.meta.dirname, 'seating.css');
    const middle = mediaBlock('(40rem < width <= 72rem)', seating);

    expect(cssRule('.st-top', middle)).toMatch(/flex-wrap: wrap;[\s\S]+height: auto;/u);
    expect(cssRule('.st-crumb', middle)).toContain('flex: 1 0 100%;');
    expect(cssRule('.st-summary', middle)).toContain('white-space: normal;');
  });

  it('hides the line beside the faces up to 56rem and hangs who is here from the header band’s right edge, inside the card (sc-222875)', () => {
    const seating = stylesheet(import.meta.dirname, 'seating.css');
    const middle = mediaBlock('(40rem < width <= 56rem)', seating);

    expect(cssRule('.st-faces + .st-presence-line', middle)).toContain('display: none;');
    expect(cssRule('.st-top', middle)).toContain('position: relative;');
    expect(cssRule('.st-top .st-presence', middle)).toContain('position: static;');
    expect(cssRule('.st-presence .st-on-plan', middle)).toMatch(
      /top: 100%;\s+right: var\(--spaceLg\);\s+left: auto;/u,
    );
  });

  it('drops Assistant to its icon up to 45rem, its word clipped so it still names the button (sc-222875)', () => {
    const seating = stylesheet(import.meta.dirname, 'seating.css');
    const slim = mediaBlock('(40rem < width <= 45rem)', seating);

    expect(cssRule('.st-top .ap-button', slim)).toContain('width: var(--sizeHit);');
    expect(cssRule('.st-top .ap-button-word', slim)).toContain('clip-path: inset(50%);');
    expect(cssRule('.st-top .ap-button-word', slim)).not.toContain('display: none;');
  });

  it('stops the event’s name and its item at 44 px, after the base rules that let them shrink (sc-218861)', () => {
    const seating = stylesheet(import.meta.dirname, 'seating.css');
    const floor = '.st-crumb .st-crumb-event,\n  .st-crumb-event a';
    const [before, after] = seating.split(`  ${floor} {`);

    expect(cssRule(floor, mediaBlock('(width <= 40rem)', seating))).toContain(
      'min-width: var(--sizeHit);',
    );
    for (const base of ['.st-crumb .st-crumb-event', '.st-crumb-event a']) {
      expect(cssRule(base, before)).toContain('min-width: 0;');
      expect(cssRule(base, after)).toBe('');
    }
  });

  it('lets the open conversation’s header wrap, its name breaking inside its own line (sc-91763)', () => {
    expect(cssRule(`${DESK} .mg-head`, AT_320)).toContain('flex-wrap: wrap;');
    expect(cssRule(`${DESK} .mg-head-words`, AT_320)).toMatch(
      /flex: 1 1 10rem;\s+overflow-wrap: anywhere;/u,
    );
  });

  it('is the only copy: no area stacks the desk itself', () => {
    const copies = readdirSync(import.meta.dirname)
      .filter((file) => file.endsWith('.css') && file !== 'deskReflow.css')
      .filter((file) =>
        /\.today\.desk:has\([^)]+\) \.today-side \{\s+width: auto;/u.test(
          stylesheet(import.meta.dirname, file),
        ),
      );

    expect(copies).toEqual([]);
  });

  it.each([
    ['an event’s shell', '/demo/events/evt-wed-4?area=budget'],
    ['Settings’ shell', '/demo/settings/account'],
  ])('holds %s: the sidebar, then the page, straight inside the desk', SLOW, async (_, path) => {
    const shell = await shellOf(path);
    const parts = [...shell.children].map((part) => part.className);

    expect(shell.className.split(' ')).toEqual(expect.arrayContaining(['today', 'desk']));
    expect(shell.classList.contains('dp-fit')).toBe(false);
    expect(parts.indexOf('desk-main')).toBeGreaterThan(
      parts.findIndex((name) => name.split(' ').includes('today-side')),
    );
    expect(parts.findIndex((name) => name.split(' ').includes('today-side'))).toBe(0);
  });
});
