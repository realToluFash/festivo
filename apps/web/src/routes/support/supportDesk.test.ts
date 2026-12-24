import { describe, expect, it } from 'vitest';

import { cssRule, stylesheet } from '../../test-styles.ts';

const DESK = stylesheet(import.meta.dirname, '../../components/SettingsParts.css');
const CONTRACT = stylesheet(import.meta.dirname, 'staffContract.css');
const BILLING = stylesheet(import.meta.dirname, 'supportBilling.css');

function type(rule: string): (string | undefined)[] {
  return ['font', 'letter-spacing'].map(
    (property) => new RegExp(`(?:^|\\s)${property}: ([^;]+);`, 'u').exec(rule)?.[1],
  );
}

describe('the staff support pages on the desk’s styles (sc-204721)', () => {
  it('draws the page title as the desk’s page title, 30 px', () => {
    const title = type(cssRule('.ct-staff-title', CONTRACT));

    expect(title).toEqual(type(cssRule('.desk-title', DESK)));
    expect(title[0]).toContain('30px');
  });

  it('draws Billing’s section headings as the desk’s card headings, 18 px', () => {
    const desk = /\.desk-head :is\(h2, h3\),[^{]*\{([^}]*)\}/u.exec(DESK)?.[1] ?? '';
    const section = type(cssRule('.sb-title', BILLING));

    expect(section).toEqual(type(desk));
    expect(section[0]).toContain('18px');
  });

  it('draws Billing’s quiet buttons with no box of the browser’s own, under every button class', () => {
    const reset = cssRule(':where(.sb-page) button', BILLING);

    expect(reset).toContain('border: 0;');
    expect(reset).toContain('background: none;');
  });

  it('centres Remove on the row of the field’s box, over the text button’s own alignment', () => {
    expect(cssRule('.desk-text', DESK)).toContain('align-self: flex-start;');
    expect(cssRule('.ct-contact', CONTRACT)).toContain('display: grid;');
    expect(cssRule('.ct-contact > .desk-field', CONTRACT)).toContain('display: contents;');

    const remove = cssRule('.ct-contact > .desk-text', CONTRACT);
    expect(remove).toContain('grid-area: 2 / 2;');
    expect(remove).toContain('align-self: center;');
  });
});
