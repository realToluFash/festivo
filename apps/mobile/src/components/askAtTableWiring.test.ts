import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
const ask = read('./AskAtTable.tsx');
const floor = read('./FloorScreen.tsx');
const block = (source: string, name: string) =>
  new RegExp(`\\n(?:export )?function ${name}\\([\\s\\S]*?\\n\\}\\n`, 'u').exec(source)?.[0] ?? '';

describe('a guest’s choices to a screen reader (sc-59426)', () => {
  it('makes the guest’s name above their choices a heading on Next’s open ask', () => {
    expect(block(ask, 'AskOpen')).toMatch(
      /<Text size=\{17\} weight="semibold" accessibilityRole="header">\s*\{guest\.name \?\? t\('service\.floor\.seat'/u,
    );
  });

  it('makes a Floor seat’s name line a heading while the seat shows choices', () => {
    expect(block(floor, 'GuestWords')).toMatch(
      /\{\.\.\.\(heads && \{ accessibilityRole: 'header' as const \}\)\}\s*>\s*\{seatName\(t, guest\)\}/u,
    );
    expect(block(floor, 'Seat')).toMatch(/heads=\{seatShowsChoices\(\s*table\.mayWrite,/u);
  });

  it('keeps the radiogroup, and speaks each choice by its name ending with the guest', () => {
    const choices = block(ask, 'AskChoices');

    expect(choices).toMatch(/accessibilityRole="radiogroup"/u);
    expect(choices).toMatch(
      /accessibilityRole="radio"[\s\S]*?accessibilityLabel=\{option\.said\}/u,
    );
  });
});

describe('a guest’s choices fill their seat (sc-59426)', () => {
  it('stretches the group, whatever the block around it aligns its children to', () => {
    expect(block(ask, 'AskChoices')).toContain('style={styles.choices}');
    expect(ask).toMatch(/\n {2}choices: \{[^}]*alignSelf: 'stretch'/u);
  });
});

describe('an ask’s card on Next (sc-59426)', () => {
  it('draws “Ask at the table” as a filled pill, as the demo does', () => {
    expect(block(ask, 'AskCard')).toContain('<AskKicker />');
    expect(block(ask, 'AskKicker')).toContain('<View style={styles.kicker}>');
    expect(ask).toMatch(/\n {2}kicker: \{[^}]*backgroundColor: tokens\.colorAttentionTint/u);
  });

  it('marks the open one Open beside the pane, and holds the ask inside it when opened in place', () => {
    const card = block(ask, 'AskCard');
    const next = read('./NextScreen.tsx');

    expect(card).toContain('{current && !inPlace && <OpenMark />}');
    expect(card).toContain('<View style={styles.inPlace}>{children}</View>');
    expect(next).toContain("{layout === 'portrait' && open ? askPane : null}");
  });
});

describe('no asks open on Next (sc-59426)', () => {
  const next = read('./NextScreen.tsx');

  it('reads No asks open on the phone’s ask page once its last ask ends', () => {
    expect(next).toMatch(
      /\) : \(\s*<Text size=\{15\} style=\{styles\.secondary\} testID="next\.noAsks">\s*\{t\('service\.ask\.none'\)\}/u,
    );
  });

  it('reads No asks open under the given tray in the list when no ask is open', () => {
    expect(block(next, 'List')).toMatch(
      /\{view\.given != null && withRefusal\(<GivenTray tray=\{view\.given\} \/>, view\.tray == null\)\}\s*\{view\.given != null && view\.asks\.length === 0 && \(\s*<Text[^>]*testID="next\.noAsks">\s*\{t\('service\.ask\.none'\)\}/u,
    );
  });
});

describe('a tap refused offline (sc-59426)', () => {
  it('puts the no-connection mark at the top of the first line, as the demo’s notice does', () => {
    expect(ask).toMatch(/\n {2}offline: \{[^}]*alignItems: 'flex-start'/u);
  });
});
