import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
const card = read('./SeatCard.tsx');
const parts = read('./AssistantParts.tsx');
const state = read('./EventAssistant.tsx');
const seating = read('../seating/EventSeating.tsx');
const tablet = read('../seating/SeatingTablet.tsx');
const list = read('../seating/SeatingTabletList.tsx');
const signedIn = read('../../signedIn.ts');
const block = (source: string, name: string) =>
  new RegExp(`\\n(?:export )?function ${name}\\([\\s\\S]*?\\n\\}\\n`, 'u').exec(source)?.[0] ?? '';

describe('the assistant’s seating proposal around Seating (sc-147449)', () => {
  it('shows the bar only on a phone or an upright tablet, with the sheet closed and someone proposed', () => {
    const bar = block(card, 'useSeatBar');
    expect(bar).toMatch(/assistant\.area === 'seating'/u);
    expect(bar).toMatch(/assistant\.form === 'sheet'/u);
    expect(bar).toMatch(/!assistant\.open/u);
    expect(bar).toMatch(/assistant\.seats\.people > 0/u);
    expect(block(card, 'SeatBar')).toMatch(
      /t\('seatAssist\.bar', \{ count: assistant\.seats\.people \}\)/u,
    );
    expect(block(card, 'SeatBar')).toMatch(/onReview=\{assistant\.seats\.review\}/u);
  });

  it('floats the bar above Seating’s own bar and the tab bar, and leaves the room it measures at the foot', () => {
    expect(seating).toMatch(
      /<SeatBar\s+bottom=\{\s*phoneTabBarClearance\(insets\.bottom\) \+\s*tokens\.spaceSm \+\s*\(bar == null \? 0/u,
    );
    expect(seating).toMatch(
      /\{!barInPage && seatBar\.room > 0 && <View style=\{\{ height: seatBar\.room \}\} \/>\}/u,
    );
    expect(seating).toMatch(/measured=\{seatBar\.measured\}/u);
    expect(tablet).toMatch(
      /pageScrolls \? \([\s\S]*?contentContainerStyle=\{\[styles\.upright, \{ paddingBottom: barRoom \}\]\}/u,
    );
    expect(tablet).toMatch(/paddingBottom: UPRIGHT_PANEL_END \+ barRoom/u);
    expect(tablet).toMatch(/measured=\{seatBar\.measured\}/u);
  });

  it('insets the closed Assistant bar by 20 points on each side on a phone', () => {
    const phoneBar = /<SeatBar\s+bottom=[\s\S]*?\/>/u.exec(seating)?.[0];
    expect(phoneBar).toContain('side={tokens.spaceXxl}');
  });

  it('shows the large-text phone bar in the scroll view after the refresh status and before the seating body', () => {
    expect(seating).toContain("const barInPage = kind === 'phone' && grown;");
    expect(seating).toContain('const grown = useAccessibilitySizes();');
    expect(seating).toMatch(
      /\{event\.name\}[\s\S]*?\{refreshStatus\}\s*\{barInPage && <SeatBar inPage \/>\}\s*\{switched\}\s*\{body\}[\s\S]*?<\/Screen>/u,
    );
    expect(seating).toMatch(/\{!barInPage && \(\s*<SeatBar\s+bottom=/u);
  });

  it('opens the sheet at the latest proposal’s card foot and clears Review after one attempt', () => {
    expect(state).toMatch(/review: \(\) => \{\s*setToCard\(true\);\s*setOpen\(true\);/u);
    const body = block(parts, 'AssistantBody');
    expect(body).toContain('const reviewedCard = toCard ? latestSeatCard(turns) : null;');
    expect(body).toContain('proposalRef={turn.seats === reviewedCard ? proposal : undefined}');
    expect(block(parts, 'TurnView')).toMatch(/<SeatCardView\s+ref=\{proposalRef\}/u);
    expect(block(card, 'SeatCardView')).toMatch(
      /<View\s+ref=\{ref\}\s+collapsable=\{false\}\s+style=\{styles\.card\}[\s\S]*?testID="seat\.card"/u,
    );
    expect(body).toMatch(
      /if \(scroller == null \|\| content == null \|\| card == null \|\| inSight\.current === 0\) \{\s*atCard\(\);\s*return;/u,
    );
    expect(body).toMatch(
      /card\.measureLayout\(\s*content,\s*\(_x, y, _width, height\) => \{\s*if \(scroll\.current === scroller && proposal\.current === card\) \{\s*scroller\.scrollTo\(\{\s*y: bottomScrollOffset\(y \+ height, inSight\.current\),\s*animated: false,?\s*\}\);\s*\}\s*atCard\(\);\s*\},\s*atCard,/u,
    );
    expect(body).not.toContain('scrollToEnd({ animated: false })');
    expect(body).toMatch(
      /if \(!toCard\) return undefined;\s*const later = setTimeout\(\(\) => scrollToProposal\(\), FOCUS_AFTER_MS\);\s*return \(\) => clearTimeout\(later\);\s*\}, \[toCard\]\);/u,
    );
  });

  it('puts the banner over the views and names the header button on a tablet on its side', () => {
    expect(block(card, 'SeatBanner')).toMatch(/assistant\?\.form !== 'panel'/u);
    expect(block(card, 'SeatBanner')).toMatch(/t\('seatAssist\.banner'\)/u);
    expect(tablet).toMatch(
      /\{head\}\s*\{summary != null && <View style=\{styles\.sideSummary\}>\{summary\}<\/View>\}\s*\{!strip && <View[^\n]*\{share\('side'\)\}<\/View>\}\s*<View onLayout=\{seatingKeyboard\.measureBanner\}>\s*<SeatBanner \/>\s*<\/View>/u,
    );
    expect(block(parts, 'AssistantButton')).toMatch(
      /assistant\.form === 'panel' && assistant\.seats\.people > 0/u,
    );
  });

  it('draws the proposed chairs in every tablet view and the phone’s sheet, from one context', () => {
    expect(seating.match(/<ProposedSeatsContext value=\{proposed\}>/gu)).toHaveLength(2);
    expect(seating).toMatch(/proposedSeatsOf\(t, proposalCard, plan\)/u);
  });

  it('draws the tablet List as one column beside the assistant’s open panel, four columns otherwise', () => {
    expect(list).toMatch(/const beside = assistant\?\.form === 'panel' && assistant\.open;/u);
    expect(list).toMatch(
      /\{!beside && \(\s*<View\s+style=\{\[styles\.header, under && styles\.headerUnder\]\}/u,
    );
    expect(list).toMatch(/beside \? styles\.side : !under && cell\(0\)/u);
    expect(list).toMatch(
      /\{beside && \(\s*<Text[^>]*?testID=\{`seating\.list\.line\.\$\{row\.id\}`\}\s*>\s*\{t\('seating\.listLine', \{ of: count, section \}\)\}/u,
    );
    expect(list).toMatch(/\{!beside && \(\s*<ListCells under=\{under\}>\s*<Text/u);
  });

  it('forgets the proposal on sign out with the conversation that holds it', () => {
    expect(signedIn).toMatch(/forgetConversations\(\)/u);
  });
});
