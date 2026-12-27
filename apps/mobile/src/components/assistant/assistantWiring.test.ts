import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { actionsUnder } from '../../layout/titleFit.ts';

const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
const state = read('./EventAssistant.tsx');
const parts = read('./AssistantParts.tsx');
const controls = read('./AssistantControls.tsx');
const demo = read('../../demo/assistant/AssistantParts.tsx');
const draftParts = read('./DraftParts.tsx');
const frame = read('./AssistantFrame.tsx');
const bell = read('../BellButton.tsx');
const appFrame = read('../AppFrame.tsx');
const screen = read('../EventScreen.tsx');
const signedIn = read('../../signedIn.ts');
const block = (source: string, name: string) =>
  new RegExp(`\\n(?:export )?function ${name}\\([\\s\\S]*?\\n\\}\\n`, 'u').exec(source)?.[0] ?? '';

describe('opening the assistant (sc-3983)', () => {
  it('puts Assistant, the sparkle and the word, before the bell in every area’s header', () => {
    expect(block(bell, 'BellButton')).toMatch(/<AssistantBeforeBell>\s*<OpensBell \/>/u);
    expect(block(bell, 'AssistantBeforeBell')).toMatch(/<AssistantButton \/>\s*\{children\}/u);
    expect(block(parts, 'AssistantButton')).toMatch(
      /\? t\('seatAssist\.withProposal'\)\s*: t\('assistant\.title'\);[\s\S]*?label=\{label\}/u,
    );
    expect(block(parts, 'AssistantButton')).toMatch(/glyph="sparkle"/u);
    expect(block(parts, 'AssistantButton')).toMatch(/focusable=\{!measure\}/u);
  });

  it('lets the header pill grow with its label at larger text sizes', () => {
    expect(block(parts, 'AssistantButton')).toMatch(/height=\{tokens\.sizeHit\}\s*grows\s/u);
  });

  it('holds the assistant above the frame for a loaded event’s areas, so moving between them and turning a tablet keep it', () => {
    expect(screen).toMatch(
      /<EventAssistant\s+on=\{event != null && top\.inEvent && account != null\}/u,
    );
    expect(screen).toMatch(/\{frame\}\s*<AssistantSheet \/>\s*<\/EventAssistant>/u);
    expect(screen).toMatch(/shown=\{shownPlaces\(outside\?\.role \?\? null, hiddenAreas\)\}/u);
    expect(state).toMatch(/value=\{on \? shared : null\}/u);
  });

  it('draws the sheet over the dimmed area on a phone and upright, and the panel beside the area on its side', () => {
    expect(block(frame, 'AssistantSheet')).toMatch(/assistant\.form === 'sheet'/u);
    expect(block(frame, 'AssistantBeside')).toMatch(
      /assistant\.form === 'panel' && assistant\.open/u,
    );
    expect(appFrame).toMatch(/<\/View>\s*\{sideCard && <AssistantBeside \/>\}/u);
    expect(block(frame, 'Sheet')).toMatch(/styles\.scrim/u);
  });

  it('closes the sheet by a swipe down, a tap on the dimmed area and Android’s Back, and the panel by its close and Back', () => {
    const sheet = block(frame, 'Sheet');
    expect(sheet).toMatch(/onPanResponderRelease/u);
    expect(sheet).toMatch(/testID="assistant\.scrim"/u);
    expect(sheet).toMatch(/onRequestClose=\{\(\) => close\(\)\}/u);
    expect(block(frame, 'Panel')).toMatch(/hardwareBackPress/u);
  });

  it('fades in place of the slide with Reduce Motion', () => {
    const sheet = block(frame, 'Sheet');
    expect(sheet).toMatch(/shift\.setValue\(reduced \? 0 : windowHeight\)/u);
    expect(sheet).toMatch(/opacity: reduced \? fade : 1/u);
  });

  it('moves the screen reader to the header’s Assistant on opening, without raising the keys, and back to the button on closing', () => {
    expect(block(frame, 'useFocusOnOpen')).toMatch(/moveScreenReaderFocus\(title\.current\)/u);
    expect(block(frame, 'useBackToButton')).toMatch(/backToOpener\(opener\)/u);
    expect(block(state, 'backToOpener')).toMatch(/moveScreenReaderFocus\(opener\?\.current/u);
    expect(parts).not.toMatch(/autoFocus/u);
    expect(block(parts, 'AssistantBody')).toMatch(/<AssistantHeader[\s\S]*?title=\{title\}/u);
    expect(block(controls, 'AssistantHeader')).toMatch(
      /ref=\{title\}[\s\S]*?accessibilityRole="header"/u,
    );
  });

  it('keeps the area behind the sheet out of reach until it closes', () => {
    expect(block(frame, 'Sheet')).toMatch(/accessibilityViewIsModal/u);
  });
});

describe('the sheet and the panel', () => {
  it('names the event and the area as the navigation does', () => {
    expect(block(parts, 'AssistantBody')).toMatch(
      /t\('assistant\.knows', \{\s*event: assistant\.eventName,\s*area: t\(`eventNav\.\$\{assistant\.area\}`\),/u,
    );
  });

  it('shows the AI line and Explains only on every open', () => {
    const body = block(parts, 'AssistantBody');
    expect(body).toMatch(/t\('assistant\.aiLine'\)/u);
    expect(body).toMatch(/t\('assistant\.explainsOnly'\)/u);
  });

  it('opens a kept conversation at the top, and scrolls to the end only once a turn lands', () => {
    const body = block(parts, 'AssistantBody');
    expect(body).toMatch(/const opening = useRef\(true\);/u);
    expect(body).toMatch(
      /useEffect\(\(\) => \{\s*if \(opening\.current\) \{\s*opening\.current = false;\s*return;\s*\}\s*acted\.current = null;\s*bringLatestIntoView\(\)/u,
    );
    expect(body.match(/scrollToEnd\(\{ animated: true \}\)/gu)).toHaveLength(1);
    expect(body).toMatch(/if \(!toCard\) return undefined;/u);
  });

  it('starts a new line on Return and sends only with Ask', () => {
    const body = block(parts, 'AssistantBody');
    expect(body).toMatch(/<AssistantForm[\s\S]*?onChangeText=\{talk\.type\}/u);
    expect(controls).not.toMatch(/onSubmitEditing/u);
    expect(body).toMatch(/onPress=\{talk\.send\}/u);
  });

  it('shares the demo’s header and form and stacks them at 135% text', () => {
    for (const source of [parts, demo]) {
      expect(source).toContain('const large = fontScale >= HEAD_SCROLLS_FROM;');
      expect(source).toMatch(/\{!large && head\}\s*<ScrollView[\s\S]*?>\s*\{large && head\}/u);
      expect(source).toMatch(/<AssistantForm\s+large=\{large\}/u);
    }
    expect(controls).toContain('const stacked = assistantRestartUnder({');
    expect(controls).toMatch(
      /\{knows\}\s*<\/Text>\s*\{stacked && restartable && .*\{startAgain\}/u,
    );
    expect(controls).toContain('const INPUT_LINES_LARGE = 2;');
    expect(controls).toContain(
      "grows={value === '' ? true : large ? INPUT_LINES_LARGE : INPUT_LINES}",
    );
  });

  it('scrolls the large-text notice and chips above the form and brings a new notice into view', () => {
    const body = block(parts, 'AssistantBody');
    expect(body).toMatch(
      /\{large && offering && .*\{offers\}.*\}\s*\{large && \(\s*<View ref=\{composerAt\}[^>]*>\s*\{composer\}/u,
    );
    expect(body).toMatch(/\{!large && offers\}\s*<AssistantForm/u);
    expect(body).toMatch(/<Notice ref=\{large \? noticeRef : undefined\}/u);
    expect(body).toContain('if (noticeWins && onNotice()) return;');
    expect(body).toContain('at.measureLayout(content,');
  });

  it('scrolls the composer from 135% and brings it up when typing above the keyboard', () => {
    const body = block(parts, 'AssistantBody');
    expect(body).toMatch(
      /\{!large && \(\s*<View\s*style=\{styles\.foot\}[^>]*>[\s\S]*?\{composer\}/u,
    );
    expect(body).toContain('if (large && bringUp(talkEnd.current)) return;');
    expect(body).toContain(
      'if (large && keysUp && input.current?.isFocused()) bringUp(composerAt.current);',
    );
    for (const surface of ['Sheet', 'Panel']) {
      expect(block(frame, surface)).toContain('keysUp={keys > 0}');
    }
  });

  it('moves the screen reader to the input on Start again, from the header or Full', () => {
    expect(block(parts, 'AssistantBody')).toMatch(
      /talk\.restart\(\);\s*setTimeout\(\(\) => moveScreenReaderFocus\(input\.current\)/u,
    );
    expect(parts).toMatch(/testID="assistant\.full\.startAgain"/u);
  });

  it('closes the sheet on the way to an area an answer names, and keeps the panel open', () => {
    expect(block(frame, 'Sheet')).toMatch(
      /const onArea = \(area: EventPlace\) => close\(\(\) => assistant\.onArea\(area\)\)/u,
    );
    expect(block(frame, 'Panel')).not.toMatch(/onArea/u);
  });

  it('shows chips, a cost line and a proposal only where the area drafts (sc-3994)', () => {
    expect(parts).not.toMatch(/Accept/u);
    expect(parts).toMatch(
      /empty && assistant\.drafts != null && assistant\.questionsOnly == null\s*\? assistant\.drafts\.chips/u,
    );
    expect(parts).toMatch(/draft != null && assistant\.drafts != null && \(\s*<DraftCard/u);
  });

  it('shows a cost line, chips and a proposal only in Schedule (sc-3995)', () => {
    expect(parts).toMatch(
      /\{schedule != null && <RunChips schedule=\{schedule\} onAsk=\{talk\.ask\} \/>\}/u,
    );
    expect(block(parts, 'TurnView')).toMatch(
      /assistant\.schedule != null \? \(turn\.schedule \?\? null\) : null/u,
    );
    expect(state).toMatch(/on && inSchedule\s*\?/u);
  });
});

describe('Overview’s questions (sc-147479)', () => {
  const chips = block(draftParts, 'OpeningChips');

  it('asks in Overview’s context, reading only what the person may read', () => {
    expect(state).toMatch(/area === 'overview'\s*\? OVERVIEW_CONTEXT/u);
    expect(state).toMatch(
      /asked === OVERVIEW_CONTEXT\s*\? overviewResources\(eventId, permissions\)/u,
    );
    expect(screen).toMatch(/permissions=\{event\?\.permissions \?\? \[\]\}/u);
  });

  it('puts the two questions before the drafting chips, the cost line under them all and read only as a drafting chip’s hint', () => {
    expect(chips.indexOf('questions.map')).toBeLessThan(chips.indexOf('chips.map'));
    expect(chips.indexOf('chips.map')).toBeLessThan(chips.indexOf('testID="draft.cost"'));
    expect(chips).toMatch(/sparkle=\{false\}\s*hint=\{null\}/u);
    expect(chips).toMatch(/sparkle\s*hint=\{cost\}/u);
    expect(chips).toMatch(/accessibilityElementsHidden\s*testID="draft\.cost"/u);
  });

  it('sends a question chip’s words as the question, as typing them and Ask would', () => {
    expect(parts).toMatch(/questions=\{questions\}\s*onQuestion=\{talk\.ask\}/u);
    expect(chips).toMatch(/onPress=\{\(\) => onQuestion\(t\(key\)\)\}/u);
    expect(state).toMatch(
      /ask: \(question\) => \{\s*if \(loaded && online && pending == null && !full\) ask\(question\);/u,
    );
  });

  it('shows the chips only while the conversation is empty, so Start again brings them back', () => {
    expect(parts).toMatch(/const empty = turns\.length === 0 && !going;/u);
    expect(parts).toMatch(/questionChips\(assistant\.area, empty\)/u);
  });

  it('disables every chip offline, as Ask is', () => {
    expect(parts).toMatch(/offline=\{!talk\.online\}/u);
    expect(block(draftParts, 'Chip')).toMatch(/disabled=\{offline\}/u);
    expect(state).toMatch(
      /lastCount\(notRepliedHeld, eventId, notReplied\.match\?\.count \?\? null\)/u,
    );
    expect(state).toMatch(/notReplied: notRepliedNow\?\.count \?\? 0,/u);
    expect(block(draftParts, 'Chip')).toMatch(
      /accessibilityRole="button"\s*accessibilityLabel=\{words\}/u,
    );
  });

  it('keeps both questions in Explains only and in Questions only, where the drafting chip goes', () => {
    expect(parts).not.toMatch(/questionChips\([^)]*questionsOnly/u);
    expect(parts).toMatch(/explains &&\s*assistant\.drafts == null/u);
  });

  it('opens All dates from its action, closing the sheet and the panel on the way and keeping the conversation', () => {
    expect(parts).toMatch(
      /place === 'dates' \? assistant\.onDates\(\) : assistant\.onArea\(place\)/u,
    );
    expect(parts).toMatch(/place === 'dates' \? t\('timeline\.allDates'\)/u);
    expect(block(frame, 'Sheet')).toMatch(/const onDates = \(\) => close\(assistant\.onDates\)/u);
    expect(block(frame, 'Panel')).toMatch(
      /onDates: \(\) => \{\s*putKeysAway\(\);\s*assistant\.onDates\(\);/u,
    );
    expect(state).toMatch(/onDates: \(\) => \{\s*setOpen\(false\);\s*onDates\(\);/u);
    expect(state).toMatch(/areas: \[\.\.\.shown, 'dates'\]/u);
    expect(screen).toMatch(
      /onDates=\{\(\) =>\s*leaveThen\(\(\) => router\.push\(`\/events\/\$\{encodeURIComponent\(eventId\)\}\/dates`\)\)\s*\}/u,
    );
  });
});

describe('Off and Unavailable', () => {
  it('reads sc-3991’s switch again within a minute, and hides the button while it is off', () => {
    expect(state).toMatch(/setInterval\(\(\) => void check\(\), OFF_CHECK_MS\)/u);
    expect(block(parts, 'AssistantButton')).toMatch(/assistant\.off\) return null/u);
  });

  it('shows the button disabled with its line while Unavailable', () => {
    expect(block(parts, 'AssistantButton')).toMatch(
      /assistant\.unavailable \? 'off' : 'secondary'/u,
    );
    expect(appFrame).toMatch(
      /inEvent != null &&\s+inEvent\.bare !== true &&\s+!\(kind === 'tabletPortrait' && framed && !ownTop\) && \([\s\S]{0,200}<AssistantUnavailableLine \/>/u,
    );
    expect(appFrame).toMatch(
      /\{!bare && <AssistantUnavailableLine \/>\}\s*<Pills entries=\{entries\} scrolls \/>/u,
    );
  });

  it('gives the screen reader back to the Assistant button when an answer closes it as Unavailable', () => {
    expect(state).toMatch(
      /refusal\.kind === 'unavailable'\) \{\s*setOpen\(false\);\s*setUnavailable\(true\);\s*backToOpener\(opener\);/u,
    );
  });
});

describe('the conversation on this device', () => {
  it('is forgotten at sign-out', () => {
    expect(block(signedIn, 'forget')).toMatch(/void forgetConversations\(\);/u);
  });

  it('is kept as it changes, and read back when the event opens again', () => {
    expect(state).toMatch(
      /keptConversation\(key\)\.then\(\(kept\) => \{\s*if \(current\) talks\.load\(key, kept\)/u,
    );
    expect(state).toMatch(/const key = conversationKey\(userId, eventId\)/u);
    expect(state).toMatch(/useSyncExternalStore\(/u);
  });

  it('announces a finished answer once, and each notice and Full as it appears', () => {
    expect(state).toMatch(
      /readOut\(\s*turn\.seats != null[\s\S]*?turn\.schedule != null[\s\S]*?: spokenAnswer\(/u,
    );
    expect(state).toMatch(/if \(open && words != null\) readOut\(t\(words\)\)/u);
    expect(state).toMatch(/if \(open && full\) readOut\(t\('assistant\.full'\)\)/u);
  });
});

describe('the answer as it is written (sc-160678)', () => {
  const body = block(parts, 'AssistantBody');

  it('reads the stream, and keeps the turn in the store above the screens', () => {
    expect(state).toMatch(/api\.streamAssistant\(/u);
    expect(state).not.toMatch(/askAssistant/u);
    expect(signedIn).toMatch(/forgetConversations/u);
  });

  it('shows Working only until the first fragment, then writes the answer in, marked busy', () => {
    expect(body).toMatch(/written === '' && showsWorking\(talk\.elapsed\)/u);
    expect(body).toMatch(/accessibilityState=\{\{ busy: true \}\}\s*testID="assistant\.writing"/u);
  });

  it('puts Stop in Ask’s place while a turn is in progress, at Ask’s height', () => {
    expect(body).toMatch(
      /talk\.pending == null \? \([\s\S]*?testID="assistant\.ask"[\s\S]*?<StopPill/u,
    );
    expect(controls).toMatch(/stop: \{[\s\S]*?minHeight: tokens\.sizeHitPhonePrimary/u);
  });

  it('moves the screen reader from Stop to the input when Stop is tapped, and when the turn ends by itself while Stop held it', () => {
    expect(body).toMatch(/talk\.stop\(\);\s*toInput\(\);/u);
    expect(body).toMatch(/screenReaderHolds\(stopRef\.current\)/u);
    expect(body).toMatch(
      /if \(going \|\| !stopHeld\.current\) return;\s*stopHeld\.current = false;\s*toInput\(\);/u,
    );
  });

  it('marks a turn Stopped or Cut off in place of Looked at, and offers Try again only where the rule allows, held offline with its line', () => {
    const turn = block(parts, 'TurnView');
    expect(turn).toMatch(/turn\.end === 'stopped'[\s\S]*?t\('assistant\.stopped'\)/u);
    expect(turn).toMatch(/turn\.end === 'cutOff'[\s\S]*?t\('assistant\.cutOff'\)/u);
    expect(turn).toMatch(/turn\.end == null && \(\s*<View style=\{styles\.looked\}/u);
    expect(turn).toMatch(/`\$\{t\('assistant\.tryAgain'\)\}\. \$\{t\('assistant\.offline'\)\}`/u);
    expect(body).toMatch(/againAt\(turns, at, talk\.pending, talk\.full\)/u);
    expect(body).toMatch(/held: !talk\.online \|\| talk\.held,\s*offline: !talk\.online/u);
    expect(turn).toMatch(/again\.offline\s*\? `/u);
  });

  it('gives a notice raised by a cut-off turn’s Try again none of its own, and holds the turn’s after a 429 (sc-165763)', () => {
    expect(block(parts, 'Notice')).toMatch(
      /talk\.online && noticeOffersTryAgain\(talk\.notice, talk\.again\)/u,
    );
    expect(state).toMatch(/const \{ asking, typed, notice, again, held \} = talkNow;/u);
    expect(state).toMatch(
      /askAgain: \(question\) => \{\s*if \(online && !held && pending == null && !full\) ask\(question, true\);/u,
    );
  });

  it('announces the finished answer, Stopped and Cut off once each, never a fragment', () => {
    expect(state).toMatch(
      /end\.kind === 'answered'\) \{\s*const turn: AssistantTurn = end\.turn;\s*readOut\([\s\S]*?: spokenAnswer\(turn/u,
    );
    expect(state).toMatch(/readOut\(t\('assistant\.stopped'\)\)/u);
    expect(state).toMatch(/readOut\(t\('assistant\.cutOff'\)\)/u);
    expect(parts).not.toMatch(/readOut/u);
  });

  it('shows no cost, credit or token figure', () => {
    expect(parts).not.toMatch(/usage|credit/iu);
  });
});

describe('a title row on its side that counts Assistant (sc-3983, Decided 13 Dec)', () => {
  const guests = read('../GuestsHeading.tsx');
  const messages = read('../messages/EventMessages.tsx');

  it('hands a title row the pane’s Assistant and its bell apart, only on its side with the assistant on', () => {
    const pane = block(bell, 'usePaneAssistant');
    expect(pane).toMatch(
      /if \(!inPane \|\| fromNone != null \|\| assistant == null \|\| assistant\.off\) return null;/u,
    );
    expect(pane).toMatch(/\{ assistant: <AssistantButton \/>, bell: <OpensBell \/> \}/u);
  });

  it('counts Assistant beside the bell in Guests’ fit, and sends it under the title last, the bell staying at the row’s end', () => {
    expect(guests).toMatch(/: tokens\.sizeHit \+ tokens\.spaceSm \+ assistantWidth;/u);
    expect(guests).toMatch(/bell: ends,/u);
    expect(guests).toMatch(
      /\{heading\}\s*\{pane == null \? <PaneBell \/> : pane\.bell\}\s*<\/View>\s*<View[^>]*testID="guests\.actionsRow"\s*>\s*\{actions\}\s*\{assistant\}/u,
    );
  });

  it('counts Assistant in Messages’ fit, sending the + and Assistant under the title, and fits without the bell while Now working in holds it', () => {
    expect(messages).toMatch(
      /bell: bellInRow \? tokens\.sizeHit \+ tokens\.spaceSm \+ assistantWidth : assistantWidth,/u,
    );
    expect(messages).toMatch(/const bellInRow = !besideBell;/u);
    expect(messages).toMatch(
      /\{titleSlot\}\s*\{bellInRow && pane\.bell\}\s*<\/View>\s*<View[^>]*testID="messages\.actionsRow"\s*>\s*\{newAction\}\s*\{assistant\}/u,
    );
    expect(messages).toMatch(/\{pane == null \? <PaneBell \/> : pane\.bell\}/u);
  });
});

describe('Seating’s and Budget’s title rows on their side count Assistant (sc-3983, Decided 13 Dec)', () => {
  const row = read('../PaneTitleRow.tsx');
  const seating = read('../seating/SeatingTablet.tsx');
  const budget = read('../budget/EventBudget.tsx');
  const assistantAndBell = 140 + 8 + 44;
  const fit = (room: number, title: number, extra: number) =>
    actionsUnder({ room, title, extra, plus: 0, bell: assistantAndBell, gap: 14 });

  it('counts the title, what sits beside it, Assistant and the bell, and puts the rest then Assistant under the title, the bell staying', () => {
    expect(row).toMatch(/extra: beside == null \|\| beside === false \? 0 : besideWidth,/u);
    expect(row).toMatch(/bell: tokens\.sizeHit \+ tokens\.spaceSm \+ assistantWidth,/u);
    expect(row).toMatch(
      /\{under \? \(\s*<View style=\{styles\.stack\}>\s*<View style=\{rowStyle\}>\s*\{title\}\s*\{pane\.bell\}\s*<\/View>\s*<View[^>]*>\s*\{drawn\}\s*\{assistant\}/u,
    );
    expect(row.match(/\{beside\}/gu)).toHaveLength(2);
    expect(row).toMatch(
      /if \(pane == null\)\s*return \(\s*<View[^>]*>\s*\{title\}\s*\{beside\}\s*<PaneBell \/>/u,
    );
  });

  it('gives Seating the row with the assistant on, saying its save line once outside it, and Budget the row with its Live mark', () => {
    expect(seating).toMatch(
      /<PaneTitleRow[\s\S]*?beside=\{headBeside\}[\s\S]*?testID="seating\.titleRow"/u,
    );
    expect(seating).toMatch(
      /const savesShown = plan != null && \(editable \|\| arrange\.save !== 'saved'\);/u,
    );
    expect(seating).toMatch(
      /testID="seating\.titleRow"\s*\/>\s*\{savesShown && <ReadOut words=\{saveWords\(t, arrange\.save\)\} \/>\}/u,
    );
    expect(seating).toMatch(
      /paneAssistant == null \? \(\s*<>\s*\{headTitle\}\s*\{headBeside\}\s*<PaneBell \/>/u,
    );
    expect(budget).toMatch(
      /<PaneTitleRow[\s\S]*?beside=\{[\s\S]*?<LiveMark[\s\S]*?testID="budget\.titleRow"/u,
    );
  });

  it('sends Seating’s line under the title on an 11-inch iPad and a mini, in English and French, and with Assistant · proposal', () => {
    const onPlan = 182 + 14 + 61;
    expect(fit(512, 90, onPlan)).toBe(true);
    expect(fit(451, 90, onPlan)).toBe(true);
    expect(fit(512, 148, onPlan)).toBe(true);
    expect(
      actionsUnder({ room: 512, title: 90, extra: onPlan, plus: 0, bell: 230 + 8 + 44, gap: 14 }),
    ).toBe(true);
    expect(fit(512, 90, 0)).toBe(false);
  });

  it('sends Budget’s Live mark under Presupuesto on a mini, and keeps Budget beside it in English', () => {
    expect(
      actionsUnder({
        room: 145 + 12 + 60 + 12 + assistantAndBell,
        title: 176,
        extra: 60,
        plus: 0,
        bell: assistantAndBell,
        gap: 12,
      }),
    ).toBe(true);
    expect(
      actionsUnder({ room: 451, title: 110, extra: 60, plus: 0, bell: assistantAndBell, gap: 12 }),
    ).toBe(false);
  });
});
