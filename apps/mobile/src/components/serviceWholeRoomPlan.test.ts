import { readFileSync } from 'node:fs';
import { URL } from 'node:url';

import { describe, expect, it } from 'vitest';

const source = readFileSync(new URL('./ServiceWholeRoom.tsx', import.meta.url), 'utf8');
const requests = readFileSync(new URL('./FloorRequests.tsx', import.meta.url), 'utf8');
const tab = readFileSync(new URL('./ServiceTab.tsx', import.meta.url), 'utf8');
const sheet = readFileSync(new URL('./Sheet.tsx', import.meta.url), 'utf8');
const tabs = readFileSync(new URL('./ServiceTabs.tsx', import.meta.url), 'utf8');
const androidFocus = readFileSync(
  new URL(
    '../../modules/screen-reader-focus/android/src/main/java/expo/modules/screenreaderfocus/ScreenReaderFocusModule.kt',
    import.meta.url,
  ),
  'utf8',
);

describe("Service's whole room on the tablet (sc-4026)", () => {
  it('lays the plan out in the sorted sections, never in the order the read arrived in', () => {
    expect(source).toMatch(/const sections = roomSections\(read, locale\);/u);
    expect(source).toMatch(
      /sections\.map\(\(section\) =>[\s\S]*section\.tables\.map\(\(table\) =>/u,
    );
  });

  it('gives each table one button, and listens for no key presses: Tab on the iPad goes by the Room’s round (sc-164484)', () => {
    const plan = source.slice(source.indexOf('function Plan('), source.indexOf('function List('));

    expect(plan.match(/<Pressable\b/gu)).toHaveLength(1);
    expect(plan).toMatch(/accessibilityRole="button"/u);
    expect(source).not.toMatch(/onKey(Down|Press|Up)/u);
  });

  it('cycles through Going and its docked panel, keeping both scroll views mounted offscreen', () => {
    expect(tabs).toMatch(
      /TABLET_SERVICE_CYCLE = \[SERVICE_TABLET_PAGE, TAB_BAR, SERVICE_TABLET_PANEL_HEADING\]/u,
    );
    expect(source).toMatch(
      /ref=\{heading\}\s*accessible\s*nativeID=\{inCard \? undefined : SERVICE_TABLET_PANEL_HEADING\}/u,
    );
    expect(tabs).toMatch(/TabCycleView != null && chosen === 'service'/u);
    expect(source).toMatch(
      /<View nativeID=\{tabCycle \? SERVICE_TABLET_PAGE : undefined\}[^>]*>\s*<ScrollView[\s\S]*?<\/ScrollView>\s*\{docked\}\s*<\/View>/u,
    );
    expect(source.match(/removeClippedSubviews=\{tabCycle \? false : undefined\}/gu)).toHaveLength(
      2,
    );
    expect(source).toMatch(/docked=\{dockedPanel\} tabCycle=\{tabCycle\}/u);
  });

  it('chains the views and every table for Tab, and names the plan’s order to VoiceOver and Full Keyboard Access (sc-146603)', () => {
    const plan = source.slice(source.indexOf('function Plan('), source.indexOf('function List('));
    const views = source.slice(
      source.indexOf('function Views('),
      source.indexOf('interface PageProps'),
    );
    const chain = source.slice(
      source.indexOf('function useFocusChain('),
      source.indexOf('function Plan('),
    );

    expect(source).toMatch(
      /planStops\(roomViews\(read\.manage\), run, alertStops, docked \? PANEL_CLOSE : TAB_BAR\)/u,
    );
    expect(source).toMatch(
      /view === 'plan'\s*\? order\s*: listOrder\(rows\.map\(\(table\) => table\.key\)\)/u,
    );
    expect(source).toMatch(/useFocusChain\(\s*\[stops, intoPlan\(pageTop, stops\),/u);
    expect(chain).toMatch(/focusChain\(run, tags\)/u);
    expect(chain).toMatch(/setNativeProps\(\{ nextFocusForward: to \}\)/u);
    expect(plan).toMatch(/experimental_accessibilityOrder=\{order\.map\(tileId\)\}/u);
    expect(plan).toMatch(/ref=\{tileRef\(table\.key\)\}\s*nativeID=\{tileId\(table\.key\)\}/u);
    expect(views).toMatch(/ref=\{stopRef\?\.\(viewStop\(one\)\)\}/u);
  });

  it('chains List’s headings that sort and its rows in the sort shown, as Plan’s tables are (sc-157423)', () => {
    const list = source.slice(
      source.indexOf('function List('),
      source.indexOf('function alertStop('),
    );

    expect(source).toMatch(/const rows = sortedRows\(tables, sort, locale\);/u);
    expect(source).toMatch(/<List[\s\S]*?tables=\{rows\}/u);
    expect(list).toMatch(/ref=\{tileRef\(sortStop\(key\)\)\}/u);
    expect(list).toMatch(
      /ref=\{tileRef\(table\.key\)\}\s*onPress=\{\(\) => onOpen\(table\.key\)\}\s*onFocus=\{\(\) => onFocus\(table\.key\)\}/u,
    );
    expect(list.match(/<Pressable\b/gu)).toHaveLength(2);
  });

  it('installs the reason field’s outgoing Tab link on Android’s EditText (sc-169348)', () => {
    expect(source).toMatch(
      /if \('isFocused' in node\) \{[\s\S]*?nativeFocus\s*\.setInputNextFocusForward\?\.\(tag, to\)/u,
    );
    expect(androidFocus).toMatch(
      /AsyncFunction\("setInputNextFocusForward"\) \{ viewTag: Int, nextTag: Int ->\s*val input = appContext\.findView<View>\(viewTag\) as\? EditText \?: return@AsyncFunction false\s*input\.nextFocusForwardId = nextTag\s*true/u,
    );
    expect(source).toMatch(
      /if \(installed === true\) \{\s*recordLink\(node, to\);\s*unconfirmedInputs\.delete\(node\);\s*\} else if \(retry\) requestAnimationFrame\(\(\) => void installLink\(false\)\);/u,
    );
  });

  it('runs Tab on through Alerts’ buttons to the service tab bar’s first tab, or to the docked panel’s Close, through a stop at the page’s end that hands focus on (sc-146603)', () => {
    const alerts = source.slice(
      source.indexOf('function Alerts('),
      source.indexOf('function Panel('),
    );

    expect(source).toMatch(
      /alerts\.flatMap\(\(alert\) => alertStop\(alert, onTeam != null\) \?\? \[\]\)/u,
    );
    expect(alerts).toMatch(/const stop = alertStop\(alert, onTeam != null\);/u);
    for (const stop of ['give', 'choose', 'team', 'go'])
      expect(alerts).toMatch(new RegExp(`tileRef\\(\`${stop}\\.\\$\\{alert\\.id\\}\`\\)`, 'u'));
    expect(source).toMatch(/closeRef=\{tileRef\(PANEL_CLOSE\)\}/u);
    expect(source).toMatch(
      /const pageTop = stops\.length > 0 \? topStops\(topRefs\.length\) : \[\];/u,
    );
    expect(source).toMatch(/at >= 0 \? \(topRefs\[at\]\?\.current \?\? null\)/u);
    expect(source).toMatch(
      /const tab = tabs\.indexOf\(stop\);\s*if \(tab >= 0\) return barRefs\[tab\]\?\.current \?\? null;/u,
    );
    expect(source).toMatch(/if \(stop === PAGE_TOP\) return topRefs\[0\]\?\.current \?\? null;/u);
    expect(tab).toMatch(/barRefs=\{barRefs\}/u);
    expect(tabs).toMatch(/ref=\{tabRefs\[at\]\}/u);
    // Floor shares the bar, so its tabs are named only while Service is shown (regression, Decided, 14 Dec).
    expect(tabs).toMatch(/barRefs=\{chosen === 'service' \? barRefs : undefined\}/u);
    expect(tab).toMatch(
      /topRefs=\{\[\s*backRef,\s*\.\.\.\(online \? \[startRef, fireRef, nextRef, endRef\] : \[\]\),\s*thresholdsRef,\s*\.\.\.stepRefs\.values\(\),\s*promptLaterRef,\s*promptGoRef,\s*suggestLaterRef,\s*suggestGoRef,\s*\]\}/u,
    );
    expect(tab).toMatch(/ref=\{stepRefs\.get\(`\$\{one\.id\}\.down`\)\}/u);
    expect(tab).toMatch(/ref=\{stepRefs\.get\(`\$\{one\.id\}\.up`\)\}/u);
    expect(tab).toMatch(/ref=\{laterRef\}/u);
    expect(tab).toMatch(/ref=\{goRef\}/u);
    expect(source).toMatch(
      /const to = pastPlanEnd\(drawnStops\(\), from\);\s*if \(to != null\) moveKeysBack\(stopNode\(to\)\);/u,
    );
    expect(source).toMatch(
      /ref=\{tileRef\(PLAN_END\)\}\s*onFocus=\{planEndFocused\}\s*onBlur=\{\(\) => gate\(PLAN_END, false\)\}\s*focusable=\{false\}\s*accessible=\{false\}/u,
    );
    expect(source).toMatch(/node\.setNativeProps\(\{ focusable: open, accessible: open \}\)/u);
    expect(source).toMatch(
      /gate\(PLAN_END, planEndOpen\(drawnStops\(\), key\)\);\s*keysAt\(key\);/u,
    );
    expect(source).toMatch(
      /left\.current = \{ stop: key, at: Date\.now\(\) \};\s*shutSoon\(PLAN_END\);/u,
    );
    expect(source).toMatch(/setTimeout\(\(\) => gate\(stop, false\), STRAY_MS\)/u);
    expect(source).not.toMatch(/focusable=\{endOpen\}|setFocusedStop/u);
    expect(source).toMatch(/planEnd: \{ height: 1, marginTop: -\(tokens\.spaceMd \+ 1\) \}/u);
    expect(source).toMatch(/room: \{ gap: tokens\.spaceMd \}/u);
    expect(source.match(/\{planEnd\}\n {4}<\/View>/gu)).toHaveLength(2);
    for (const stop of ['give', 'team', 'go'])
      expect(alerts).toMatch(
        new RegExp(
          `ref=\\{tileRef\\(\`${stop}\\.\\$\\{alert\\.id\\}\`\\)\\}\\s*\\{\\.\\.\\.heard\\(\`${stop}\\.\\$\\{alert\\.id\\}\`\\)\\}`,
          'u',
        ),
      );
    expect(alerts).toMatch(/heard=\{heard\(`choose\.\$\{alert\.id\}`\)\}/u);
    expect(alerts).toMatch(
      /const heard = \(key: string\) => \(\{ onFocus: \(\) => onFocus\(key\), onBlur: \(\) => onBlur\(key\) \}\);/u,
    );
    expect(source).toMatch(
      /tileRef=\{tileRef\}\s*onFocus=\{tileFocused\}\s*onBlur=\{tileBlurred\}\s*onGo=/u,
    );
    expect(source).toMatch(
      /onOpen=\{\(key\) => openPanel\(key\)\}\s*onFocus=\{tileFocused\}\s*onBlur=\{tileBlurred\}/u,
    );
    expect(source).toMatch(
      /onPress=\{\(\) => onOpen\(table\.key\)\}\s*onFocus=\{\(\) => onFocus\(table\.key\)\}\s*onBlur=\{\(\) => onBlur\(table\.key\)\}/u,
    );
  });

  it('on its side, takes Shift-Tab from the docked panel’s Close back to the plan’s last table, through a stop inside the panel that names Close as its next, and sits between the heading and Close so Tab from Close goes on into the panel (qa, #160561; lead, PR #6520; qa6, #164156)', () => {
    const panel = source.slice(source.indexOf('function Panel('));

    expect(source).toMatch(
      /const panelRun = docked \? panelStops\(panelButtons \?\? \[\], barRefs\.length\) : \[\];\s*useFocusChain\(\[stops, intoPlan\(pageTop, stops\), panelRun\], stopNode\);/u,
    );
    expect(source).toMatch(
      /const panelBack = Platform\.OS === 'android' && docked && \(\s*<Pressable\s*ref=\{tileRef\(PANEL_BACK\)\}\s*onFocus=\{panelBackFocused\}\s*onBlur=\{\(\) => gate\(PANEL_BACK, false\)\}\s*focusable=\{false\}\s*accessible=\{false\}\s*importantForAccessibility="no-hide-descendants"/u,
    );
    expect(source).toMatch(
      /const to = lastPlanStop\(drawnStops\(\)\);\s*if \(to != null\) moveKeysBack\(stopNode\(to\)\);/u,
    );
    const beforeClose = source.indexOf('beforeClose={panelBack}');
    const closeHandlers = source.slice(beforeClose, source.indexOf('}}', beforeClose));
    expect(closeHandlers).toMatch(/onFocus: \(\) => \{[\s\S]*?gate\(PANEL_BACK, true\);/u);
    expect(closeHandlers).toMatch(/onBlur: \(\) => \{[\s\S]*?shutSoon\(PANEL_BACK\);/u);
    expect(panel).toMatch(
      /\{beforeClose\}\s*<SecondaryButton\s*ref=\{closeRef\}[\s\S]*?\{\.\.\.closeHeard\}/u,
    );
    expect(panel).toMatch(/<\/View>\s*\{beforeClose\}\s*<SecondaryButton/u);
    expect(source).toMatch(
      /panelBack: \{ width: 1, height: 1, marginStart: -\(tokens\.spaceMd \+ 1\) \}/u,
    );
    expect(source).not.toMatch(/panelBack: \{ position: 'absolute'/u);
    expect(source).toMatch(/panelHead: \{ flexDirection: 'row', alignItems: 'flex-start',/u);
  });

  it('on its side, names the docked panel’s request buttons in the chain after Close, so Android does not sort them round it (qa7, #169074)', () => {
    expect(source).toMatch(
      /stops=\{\{ ref: tileRef, heard: panelHeard, onRun: setPanelButtons \}\}/u,
    );
    expect(source).toMatch(/onRefused=\{onRefused\}\s*stops=\{stops\}/u);
    expect(requests).toMatch(
      /drawn=\{\(action, node\) => \{\s*drawn\(action, request, node\);\s*stopRef\(request\.id, action\)\?\.\(node\);/u,
    );
    expect(requests).toMatch(
      /came\(request\);\s*stopHeard\(request\.id, action\)\?\.onFocus\(\);/u,
    );
    expect(requests).toMatch(
      /left\(request, action\);\s*stopHeard\(request\.id, action\)\?\.onBlur\(\);/u,
    );
    expect(requests.match(/onFocus=\{\(\) => onCame\(action\)\}/gu)).toHaveLength(2);
    for (const part of ['reason', 'keep', 'declineSend']) {
      expect(requests).toMatch(
        new RegExp(
          `drawn\\('${part}', request, node\\);\\s*stopRef\\(request\\.id, '${part}'\\)\\?\\.\\(node\\);`,
          'u',
        ),
      );
      expect(requests).toMatch(
        new RegExp(
          `came\\(request\\);\\s*stopHeard\\(request\\.id, '${part}'\\)\\?\\.onFocus\\(\\);`,
          'u',
        ),
      );
      expect(requests).toMatch(
        new RegExp(
          `left\\(request, '${part}'\\);\\s*stopHeard\\(request\\.id, '${part}'\\)\\?\\.onBlur\\(\\);`,
          'u',
        ),
      );
    }
  });

  it('on its side, ends the docked panel’s ScrollView on a stop that hands Tab from its last button on to the tab bar, open only beside that button (lead, PR #6810)', () => {
    expect(source).toMatch(
      /onFocus: \(\) => \{\s*focusedPanelStop\.current = key;\s*gate\(PANEL_END, planEndOpen\(drawnPanel\(\), key, PANEL_END\)\);\s*\},\s*onBlur: \(\) => \{\s*focusedPanelStop\.current = null;\s*panelLeft\.current = \{ stop: key, at: Date\.now\(\) \};\s*shutSoon\(PANEL_END\);/u,
    );
    expect(source).toMatch(
      /const to = pastPlanEnd\(drawnPanel\(\), from, PANEL_END\);\s*if \(to != null\) moveKeysBack\(stopNode\(to\)\);/u,
    );
    expect(source).toMatch(
      /<Pressable\s*ref=\{tileRef\(PANEL_END\)\}\s*onFocus=\{panelEndFocused\}\s*onBlur=\{\(\) => gate\(PANEL_END, false\)\}\s*focusable=\{false\}\s*accessible=\{false\}/u,
    );
    expect(source).toMatch(/\{panel\}\s*\{panelEnd\}\s*<\/ScrollView>/u);
    expect(source).toMatch(/gate\(PANEL_BACK, true\);\s*closeAtEnd\.onFocus\(\);/u);
    expect(source).toMatch(/shutSoon\(PANEL_BACK\);\s*closeAtEnd\.onBlur\(\);/u);
  });

  it('opens the docked panel’s end for the button that keeps focus when a request closing under it makes it last (lead, PR #6810)', () => {
    expect(source).toMatch(
      /const panelKey = panelRun\.join\(' '\);\s*useEffect\(\(\) => \{\s*if \(focusedPanelStop\.current != null\)\s*gate\(PANEL_END, planEndOpen\(drawnPanel\(\), focusedPanelStop\.current, PANEL_END\)\);[\s\S]{0,80}?\}, \[panelKey\]\);/u,
    );
  });

  it('ends the docked panel on a stop of its own style, taking back no gap its body does not have, so the panel is as tall as before (lead, PR #6810)', () => {
    expect(source).toMatch(/style=\{styles\.panelEnd\}\s*testID="room\.panel\.end"/u);
    expect(source).toMatch(/panelEnd: \{ height: 1, marginTop: -1 \},/u);
    expect(source).toMatch(
      /dockedBody: \{ padding: tokens\.spaceLg, paddingTop: tokens\.spaceXl \},/u,
    );
  });

  it('opens the plan end for the table that keeps focus when docking its panel takes Alerts out of the run (qa6, #164156)', () => {
    expect(source).toMatch(
      /const runKey = stops\.join\(' '\);\s*useEffect\(\(\) => \{\s*if \(focusedStop\.current != null\)\s*gate\(PLAN_END, planEndOpen\(drawnStops\(\), focusedStop\.current\)\);[\s\S]{0,80}?\}, \[runKey\]\);/u,
    );
    expect(source).toMatch(
      /focusedStop\.current = key;\s*gate\(PLAN_END, planEndOpen\(drawnStops\(\), key\)\);/u,
    );
    expect(source).toMatch(/shutSoon\(PLAN_END\);\s*focusedStop\.current = null;/u);
  });

  it('gives a table the keyboard’s focus back once its panel closes on its side, and the card hands it back upright (sc-146603)', () => {
    const close = source.slice(
      source.indexOf('function closePanel('),
      source.indexOf('function refusedOffline('),
    );

    expect(close).toMatch(/if \(!column\) \{\s*focusTo\.current = closed\.keys;/u);
    expect(source).toMatch(
      /if \(to !== 'panel' && to !== 'panelKeys'\) \{\s*moveKeysBack\(tiles\.current\.get\(to\) \?\? null\);/u,
    );
    expect(sheet).toMatch(/setTimeout\(\(\) => back\(opener\.current\), SETTLED_MS\)/u);
  });

  it('keeps Plan and List while the first read is out', () => {
    const loading = source.slice(
      source.indexOf('function Loading('),
      source.indexOf('function Views('),
    );

    expect(source).toMatch(
      /floor\.seen\.kind === 'loading'\)[\s\S]*?body=\{\s*<Loading shape=\{shape\} \/>/u,
    );
    expect(loading).toMatch(/useChosenView\(true, false\)/u);
    expect(loading).toMatch(
      /<Views view=\{view\} manage=\{false\} shape=\{shape\} onChoose=\{choose\} \/>[\s\S]*testID="room\.loading"/u,
    );
  });

  it('uses the tablet Tab cycle for Going and for either view with zero tables', () => {
    expect(source).toMatch(
      /const tables = sections\.flatMap\(\(section\) => section\.tables\);\s*const hasPlan = tables\.length > 0;/u,
    );
    expect(source).toMatch(
      /const tabCycle = Platform\.OS === 'android' && \(view === 'going' \|\| !hasPlan\);/u,
    );
  });

  it('uses the opening default until a view is chosen and lets empty Plan open List', () => {
    expect(source).toMatch(
      /const opened = openingServiceView\(stored, hasPlan, manage\);\s*const view = chosen \?\? \(opened === 'team' \? 'going' : opened\);\s*return \[view, choose\];/u,
    );
    expect(source).toMatch(
      /testID="room\.noPlan"[\s\S]*?<SecondaryButton\s+label=\{t\('service\.room\.showList'\)\}\s+onPress=\{\(\) => choose\('list'\)\}\s+testID="room\.showList"/u,
    );
  });

  it('lists no tables and no section card with no floor plan, only the one card', () => {
    expect(source).toMatch(/\{hasPlan && sectionCards\}/u);
    expect(source).toMatch(
      /const list = hasPlan \? \(\s*<List[\s\S]*?testID="room\.noPlanList"[\s\S]*?t\('service\.room\.noPlan'\)[\s\S]*?t\('service\.room\.noPlanLine'\)/u,
    );
  });

  it('offers no Alerts and no request action without service.manage', () => {
    expect(source).toMatch(/\(openTable == null \|\| keepAlerts\) && read\.manage && alertsCard/u);
    expect(source).toMatch(/columnOrder\(view, \{[^}]*manage: read\.manage \}\)/u);
    expect(source).toMatch(/const alerts = read\.manage && started \? roomAlerts\(read\) : \[\];/u);
    expect(source).toMatch(/room=\{\{ top, manage: read\.manage, keysToClose \}\}/u);
  });

  it('puts a request somebody closed first under Closed at this table, with why, and keeps why over a close and reopen', () => {
    expect(source).toMatch(/<ClosedRequests read=\{read\} table=\{table\} lines=\{lines\} \/>/u);
    expect(source).not.toMatch(/withoutClosedFirst/u);
    expect(requests).toMatch(/shownOpenOn\(read, table\.key, lines, room != null\)/u);
    expect(requests).toMatch(
      /closedFirstByOther\(request, lines\?\.\[request\.id\]\) && \([\s\S]*?refusalWords\(t, request, lines\?\.\[request\.id\], locale\)/u,
    );
  });

  it('reads out You’re on it, Done and Declined once each lands', () => {
    expect(source).toMatch(/answer === 'taken'\)\s*announce\(t\('service\.room\.said\.taken'/u);
    expect(source).toMatch(/closed\(request, answer, 'service\.room\.said\.done'\)/u);
    expect(source).toMatch(/closed\(request, answer, 'service\.room\.said\.declined'\)/u);
  });

  it('lists a flagged guest with each owed plate that keeps them listed', () => {
    const flagged = source.slice(
      source.indexOf("t('service.floor.flaggedGuests')"),
      source.indexOf('<RequestsPart'),
    );
    expect(flagged).toMatch(/guest\.owed\.map\(\(plate\) =>[\s\S]*owedLine\(plate\)/u);
  });
});
