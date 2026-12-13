import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'demo', 'assistant', file), 'utf8');
const frame = read('AssistantFrame.tsx');
const sheet = frame.slice(
  frame.indexOf('export function AssistantSheet('),
  frame.indexOf('export function AssistantPanel('),
);
const panel = frame.slice(frame.indexOf('export function AssistantPanel('));
const parts = read('AssistantParts.tsx');
const onLine = parts.slice(parts.indexOf('const onLine = () => {'), parts.indexOf('const toEnd ='));
const draft = read('DraftParts.tsx');
const card = draft.slice(
  draft.indexOf('export function DraftCard('),
  draft.indexOf('export function DraftTurn('),
);

describe("the half sheet ends on the draft card's line (sc-3994)", () => {
  it('settles on the line only in the sheet over New message, not in the landscape panel', () => {
    expect(sheet).toContain('halfSheet={overComposer}');
    expect(panel).not.toContain('halfSheet');
  });

  it("scrolls to the card's line, not to the end where the demo's box sits", () => {
    expect(parts).toContain('at.measureLayout(content,');
    expect(parts).toContain(
      'const after = assistant.turns.length > 0 || assistant.pending != null;',
    );
    expect(parts).toContain('y + height + tokens.spaceLg - inSight.current');
    expect(parts).toContain('if (halfSheet) onLine();');
    expect(parts).toContain('if (halfSheet && onLine()) return;');
    expect(parts).toContain('<DraftTurn draft={draft} line={cardLine} />');
    expect(parts).not.toContain('draft?.overComposer === true) scroll.current?.scrollToEnd');
  });

  it('settles with an animated scroll, which on Android cancels the scroll to the end', () => {
    expect(onLine).toContain('scroll.current?.scrollTo({');
    expect(onLine).toContain('animated: true,');
    expect(onLine).not.toMatch(/animated(?!: true,)/u);
  });

  it('marks the line after Use it, Use this draft, Undo and Keep mine', () => {
    expect(card).toContain('<Gone words={DM.kept} testID="draft.kept" line={line} />');
    expect(card).toContain('<View ref={line} style={styles.undo} testID="draft.replaced">');
    expect(card.match(/ref=\{underAndLine\}/gu)).toHaveLength(2);
  });
});
