import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { ComponentProps, ReactNode } from 'react';

import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LayersContext } from '../layers.ts';
import { setLanguage } from '../i18n/index.ts';
import { Card, CardStep, Dialog, Menu, type MenuItem, OnCard, Says } from './SettingsParts.tsx';

const NARROW = ' ';
const NO_BREAK = ' ';

function items(count: number): MenuItem[] {
  return [
    { key: 'all', word: 'All', count },
    { key: 'coming', word: 'Coming', count: 0 },
  ];
}

function counts(): string[] {
  return screen
    .getAllByRole('menuitemradio')
    .map((row) => row.querySelector('.desk-menu-count')?.textContent ?? '');
}

function draw(count: number, open = true) {
  return render(
    <Menu
      items={items(count)}
      picked="all"
      open={open}
      onOpen={() => {}}
      onClose={() => {}}
      onPick={() => {}}
    />,
  );
}

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  await setLanguage(null);
});

describe("the filter menu writes its counts in the language's number format (sc-47250)", () => {
  it.each([
    ['en', '1,384', '13,840'],
    ['es', '1384', '13.840'],
    ['fr', `1${NARROW}384`, `13${NARROW}840`],
    ['pt', '1384', `13${NO_BREAK}840`],
  ])('in %s, the button and every row', async (language, four, five) => {
    await setLanguage(language);

    const { rerender } = draw(1384);

    expect(screen.getByRole('button', { name: /All/u }).textContent).toBe(`All · ${four}`);
    expect(counts()).toEqual([four, '0']);

    rerender(
      <Menu
        items={items(13_840)}
        picked="all"
        open
        onOpen={() => {}}
        onClose={() => {}}
        onPick={() => {}}
      />,
    );

    expect(screen.getByRole('button', { name: /All/u }).textContent).toBe(`All · ${five}`);
    expect(counts()).toEqual([five, '0']);
  });

  it('keeps a count below a thousand as it is', async () => {
    await setLanguage('fr');
    draw(384);

    expect(counts()).toEqual(['384', '0']);
  });

  it("writes Portuguese's grouping on a browser whose region is Brazil", async () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('pt-BR');
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['pt-BR']);
    await setLanguage('pt');

    const { rerender } = draw(1384);

    expect(counts()).toEqual(['1384', '0']);

    rerender(
      <Menu
        items={items(13_840)}
        picked="all"
        open
        onOpen={() => {}}
        onClose={() => {}}
        onPick={() => {}}
      />,
    );

    expect(counts()).toEqual([`13${NO_BREAK}840`, '0']);
  });

  it('rewrites the button and the open menu when the language changes', async () => {
    await setLanguage('en');
    draw(1384);

    expect(counts()).toEqual(['1,384', '0']);

    await act(() => setLanguage('fr'));

    expect(screen.getByRole('button', { name: /All/u }).textContent).toBe(`All · 1${NARROW}384`);
    expect(counts()).toEqual([`1${NARROW}384`, '0']);
  });
});

describe('a card step', () => {
  it('wraps a long label inside its card, as the demo’s step-wraps rule draws it', () => {
    const css = readFileSync(join(import.meta.dirname, 'SettingsParts.css'), 'utf8');
    const rule = /^\.desk-step \{([^}]*)\}/mu.exec(css)?.[1] ?? '';

    expect(rule).toContain('min-height: var(--sizeHit);');
    expect(rule).toContain('max-width: 100%;');
    expect(rule).toContain('white-space: normal;');
    expect(rule).toContain('overflow-wrap: anywhere;');
    expect(rule).not.toMatch(/^\s*height:/mu);
    expect(css).toMatch(/^\.desk-step > svg \{\s*flex: none;\s*\}/mu);
  });
});

describe('a dialog’s buttons (sc-136204)', () => {
  it('wrap a long name inside the button, centred, and a fitted pair’s verb only once stacked', () => {
    const css = readFileSync(join(import.meta.dirname, 'SettingsParts.css'), 'utf8');
    const rule =
      /^\.desk-ask-pair:not\(\.is-fit\) > \.desk-text,\n\.desk-ask-pair > \.desk-text\.desk-ask-keep \{([^}]*)\}/mu.exec(
        css,
      )?.[1] ?? '';

    expect(rule).toContain('min-width: 0;');
    expect(rule).toContain('text-align: center;');
    expect(rule).toContain('white-space: normal;');
    expect(rule).toContain('overflow-wrap: anywhere;');
  });

  it('centre a stacked fitted verb’s wrapped lines inside its button', () => {
    const css = readFileSync(join(import.meta.dirname, 'SettingsParts.css'), 'utf8');
    const rule =
      /^\.desk-ask-pair\.is-fit\.is-stacked \.desk-text \{([^}]*)\}/mu.exec(css)?.[1] ?? '';

    expect(rule).toContain('text-align: center;');
    expect(rule).toContain('white-space: normal;');
    expect(rule).toContain('overflow-wrap: anywhere;');
  });

  it('keep the way back’s longest word whole, up to half the row, so neither button breaks letter by letter', () => {
    const css = readFileSync(join(import.meta.dirname, 'SettingsParts.css'), 'utf8');
    const rule =
      /^\.desk-ask-pair:not\(\.is-fit\) > \.desk-text\.desk-ask-keep \{([^}]*)\}/mu.exec(
        css,
      )?.[1] ?? '';

    expect(rule).toContain('flex-direction: column;');
    expect(rule).toContain('min-width: auto;');
    expect(rule).toContain('max-width: 50%;');
    expect(rule).toContain('overflow-wrap: break-word;');
  });
});

describe('p6 on a summary card (sc-77292)', () => {
  type Line = { top: number; bottom: number; right: number };

  /** The card is 600 px wide, so p6's box runs from 381 to 395 px in from its left edge. */
  function place(lines: Record<string, Line[]>) {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      top: 0,
      right: 600,
    } as DOMRect);
    vi.spyOn(Range.prototype, 'getClientRects').mockImplementation(function (this: Range) {
      const word = this.startContainer.parentElement?.className ?? '';
      return (lines[word] ?? []) as unknown as DOMRectList;
    });
  }

  function line(top: number, right: number): Line {
    return { top, bottom: top + 20, right };
  }

  function drawCard() {
    const { container } = render(
      <Card>
        <Says>Regras de entrada</Says>
        <OnCard>Uma linha por baixo</OnCard>
        <CardStep label="Mudar" onClick={() => {}} />
      </Card>,
    );

    return container.querySelector('.desk-summary');
  }

  it('is hidden once a line of the words reaches into its box', () => {
    place({ 'desk-says': [line(100, 420)], 'desk-on-card': [line(126, 300), line(146, 382)] });

    expect(drawCard()?.classList.contains('is-p6-covered')).toBe(true);
  });

  it('measures each line by its line height, not its glyphs, as a tester measures it', () => {
    place({ 'desk-on-card': [{ top: 125, bottom: 144, right: 464 }] });
    const computed = window.getComputedStyle;
    vi.spyOn(window, 'getComputedStyle').mockImplementation((node, pseudo) =>
      (node as Element).className === 'desk-on-card'
        ? ({ lineHeight: '24px' } as CSSStyleDeclaration)
        : computed(node, pseudo),
    );

    expect(drawCard()?.classList.contains('is-p6-covered')).toBe(true);
  });

  it('stays when the low line ends left of its box, as Payment reminders reads in Portuguese', () => {
    place({ 'desk-says': [line(100, 420)], 'desk-on-card': [line(110, 464), line(146, 380)] });

    expect(drawCard()?.classList.contains('is-p6-covered')).toBe(false);
  });

  it('stays when the words end above its box, whatever the step does', () => {
    place({
      'desk-says': [line(80, 420)],
      'desk-on-card': [line(125, 464)],
      'desk-step': [line(150, 500)],
    });

    expect(drawCard()?.classList.contains('is-p6-covered')).toBe(false);
  });

  it('stays when the words start below its box', () => {
    place({ 'desk-says': [line(100, 420)], 'desk-on-card': [line(163, 464)] });

    expect(drawCard()?.classList.contains('is-p6-covered')).toBe(false);
  });

  it('looks past a step held in a wrapper, as General’s read-only card holds it', () => {
    place({ 'desk-on-card': [line(100, 420)], 'desk-step': [line(150, 500)] });
    const { container } = render(
      <Card>
        <Says>Regras de entrada</Says>
        <div className="held">
          <OnCard>Só o organizador muda isto</OnCard>
          <CardStep label="Mudar" onClick={() => {}} />
        </div>
      </Card>,
    );

    expect(container.querySelector('.desk-summary')?.classList.contains('is-p6-covered')).toBe(
      false,
    );
  });

  it('is decided again when the words change height, without reloading', () => {
    const lines = { 'desk-says': [line(100, 420)], 'desk-on-card': [line(120, 464)] };
    place(lines);
    const seen: ResizeObserverCallback[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: ResizeObserverCallback) {
          seen.push(callback);
        }
        observe() {}
        disconnect() {}
      },
    );
    const card = drawCard();
    const resize = () => act(() => seen.forEach((callback) => callback([], {} as ResizeObserver)));

    expect(card?.classList.contains('is-p6-covered')).toBe(false);
    lines['desk-on-card'] = [line(120, 464), line(140, 400)];
    resize();
    expect(card?.classList.contains('is-p6-covered')).toBe(true);
    lines['desk-on-card'] = [line(110, 464)];
    resize();
    expect(card?.classList.contains('is-p6-covered')).toBe(false);
  });

  it('is decided again when a box mounts above the words and moves them without a resize', async () => {
    const lines: Record<string, Line[]> = {
      'desk-says': [line(100, 420)],
      'desk-on-card': [line(120, 464)],
    };
    place(lines);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    const draw = (tags: boolean) => (
      <Card>
        {tags && <div className="desk-glass-tags">Fornecedor</div>}
        <Says>Regras de entrada</Says>
        <OnCard>Uma linha por baixo</OnCard>
      </Card>
    );
    const { container, rerender } = render(draw(false));
    const card = container.querySelector('.desk-summary');
    await act(async () => {});

    expect(card?.classList.contains('is-p6-covered')).toBe(false);
    lines['desk-glass-tags'] = [line(20, 200)];
    lines['desk-on-card'] = [line(150, 464)];
    rerender(draw(true));
    await act(async () => {});
    expect(card?.classList.contains('is-p6-covered')).toBe(true);
  });

  it('is hidden only by its own rule, on a card 560 px or wider', () => {
    const css = readFileSync(join(import.meta.dirname, 'SettingsParts.css'), 'utf8');
    const wide = css.slice(css.indexOf('@container desk-summary (width >= 560px)'));

    expect(wide).toMatch(/\.desk-summary\.is-p6-covered > \.p6 \{\s*display: none;\s*\}/u);
  });
});

describe('Enter in a dialog field runs its verb (sc-76360)', () => {
  function open(
    props: Partial<ComponentProps<typeof Dialog>> = {},
    body: ReactNode = <input aria-label="Name" />,
  ) {
    const onConfirm = vi.fn();
    const host = document.createElement('div');

    document.body.append(host);
    render(
      <LayersContext.Provider value={{ stack: [], push() {}, pop() {}, host }}>
        <Dialog title="Edit" verb="Save" onDismiss={() => {}} onConfirm={onConfirm} {...props}>
          {body}
        </Dialog>
      </LayersContext.Provider>,
    );

    return onConfirm;
  }

  it('presses the verb', () => {
    const onConfirm = open();

    fireEvent.keyDown(screen.getByLabelText('Name'), { key: 'Enter' });

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it.each(['date', 'time'])('presses the verb from a %s field', (type) => {
    const onConfirm = open({}, <input aria-label="Name" type={type} />);

    fireEvent.keyDown(screen.getByLabelText('Name'), { key: 'Enter' });

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('presses nothing for a red verb', () => {
    const onConfirm = open({ red: true });
    const field = screen.getByLabelText('Name');

    field.focus();
    fireEvent.keyDown(field, { key: 'Enter' });

    expect(onConfirm).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(field);
  });

  it('presses nothing while the verb is off', () => {
    const onConfirm = open({ on: false });

    fireEvent.keyDown(screen.getByLabelText('Name'), { key: 'Enter' });

    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('presses nothing while it sends', () => {
    const onConfirm = open({ locked: true });

    fireEvent.keyDown(screen.getByLabelText('Name'), { key: 'Enter' });

    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('leaves Enter to an open suggestion list', () => {
    const onConfirm = open(
      {},
      <input aria-label="Name" role="combobox" aria-controls="list" aria-expanded="true" />,
    );

    fireEvent.keyDown(screen.getByLabelText('Name'), { key: 'Enter' });

    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('leaves Enter to a field that handles it itself', () => {
    const onConfirm = open(
      {},
      <input aria-label="Name" onKeyDown={(event) => event.preventDefault()} />,
    );

    fireEvent.keyDown(screen.getByLabelText('Name'), { key: 'Enter' });

    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('leaves Enter in a multi-line field a new line', () => {
    const onConfirm = open({}, <textarea aria-label="Name" />);

    fireEvent.keyDown(screen.getByLabelText('Name'), { key: 'Enter' });

    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('leaves Enter on a focused button to that button', () => {
    const onConfirm = open({}, <button type="button">Again</button>);

    fireEvent.keyDown(screen.getByRole('button', { name: 'Again' }), { key: 'Enter' });

    expect(onConfirm).not.toHaveBeenCalled();
  });
});
