import { describe, expect, it } from 'vitest';

import { cssRule, mediaBlock, stylesheet } from '../../test-styles.ts';

const DESK = stylesheet(import.meta.dirname, '../../components/SettingsParts.css');
const CONTRACT = stylesheet(import.meta.dirname, 'staffContract.css');
const BILLING = stylesheet(import.meta.dirname, 'supportBilling.css');
const REFUND = stylesheet(import.meta.dirname, 'supportRefund.css');
const CREDITS = stylesheet(import.meta.dirname, 'supportCredits.css');
const OVERRIDES = stylesheet(import.meta.dirname, 'supportOverrides.css');
const CANCELLATION = stylesheet(import.meta.dirname, 'supportCancellation.css');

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

describe('a payment row in a narrow window (sc-208187)', () => {
  it('stacks through 768 px and keeps its columns above that', () => {
    const stacked = mediaBlock('(width <= 48rem)', REFUND);

    expect(cssRule('.sr-payment', stacked)).toContain(
      'grid-template-columns: minmax(0, 1fr) auto;',
    );
    expect(stacked).toContain('.sr-payment > .sr-acts');
    expect(REFUND.match(/@media/gu)).toHaveLength(1);
  });

  it('leaves the other Billing cards stacking at 640 px', () => {
    expect(mediaBlock('(width <= 40rem)', BILLING)).toContain('.sb-card');
    expect(BILLING).not.toContain('48rem');
  });
});

describe('the padding of a Billing row (sc-210983)', () => {
  it('gives way to a row’s own padding, whichever sheet loads last', () => {
    expect(cssRule(':where(.sb-row)', BILLING)).toContain('padding: var(--spaceXs) 0;');
    expect(cssRule('.sb-row', BILLING)).toContain('display: grid;');
    expect(cssRule('.sb-row', BILLING)).not.toContain('padding');
  });

  it.each([
    ['a stacked payment', '.sr-payment', mediaBlock('(width <= 48rem)', REFUND)],
    ['a request awaiting approval', '.sc-asked', CREDITS],
    ['a stacked credit entry', '.sc-ledger', mediaBlock('(width <= 40rem)', CREDITS)],
    ['an override', '.so-row', OVERRIDES],
    ['a cancellation step', '.sx-step', CANCELLATION],
  ])('is 8 px above and below %s', (_row, selector, sheet) => {
    expect(cssRule(selector, sheet)).toContain('padding: var(--spaceSm) 0;');
  });

  it('stays the shared padding on a payment and a credit entry in columns', () => {
    const payment = cssRule('.sr-payment', REFUND);
    expect(payment).toContain('grid-template-columns:');
    expect(payment).not.toContain('padding');

    const entry = cssRule('.sc-entries > .sc-ledger', CREDITS);
    expect(entry).toContain('grid-template-columns: subgrid;');
    expect(entry).not.toContain('padding');

    const unstacked = CREDITS.replace(mediaBlock('(width <= 40rem)', CREDITS), '');
    expect(cssRule('.sc-ledger', unstacked)).toBe('');
  });
});
