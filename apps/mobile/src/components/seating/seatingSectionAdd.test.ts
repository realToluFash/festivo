import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const panel = readFileSync(join('src', 'components', 'seating', 'SeatingArrangePanel.tsx'), 'utf8');
const tablet = readFileSync(join('src', 'components', 'seating', 'SeatingTablet.tsx'), 'utf8');
const keysPanel = readFileSync(
  join('src', 'components', 'seating', 'SeatingKeysPanel.tsx'),
  'utf8',
);
const field = readFileSync(join('src', 'components', 'Field.tsx'), 'utf8');
const form = panel.slice(panel.indexOf('function SectionForm('));
const heading = panel.slice(
  panel.indexOf('function CloseHead('),
  panel.indexOf('function SectionForm('),
);

const landscapeAndroidFocus =
  "manageSectionFocus={Platform.OS === 'android' && kind === 'tabletLandscape'}";

describe('Add a section (sc-180559)', () => {
  it('sends Return through the same submission as Add section, only while adding', () => {
    expect(form).toContain('onSubmitEditing={editing == null ? addSection : undefined}');
    expect(form).toContain('onAdd={addSection}');
  });

  it('adds once while an add is under way', () => {
    expect(form).toMatch(
      /if \(off \|\| adding\.current \|\| cancelClose\.current != null\) return;/u,
    );
    expect(form).toMatch(/\.finally\(\(\) => \{\s+adding\.current = false;/u);
  });

  it('adds nothing on leaving the field while adding', () => {
    expect(form).toContain('if (editing != null) arrange.applySectionName();');
  });
});

describe('Edit section beside the demo (sc-209767)', () => {
  it('says what stays under Delete section, before the tap', () => {
    expect(form).toMatch(
      /label=\{t\('seating\.deleteSectionDots'\)\}[^>]*?consequence=\{t\('seating\.sectionStays'\)\}/u,
    );
  });

  it('saves a colour apart from the name, so it never clears or shows a name refusal', () => {
    const colour = form.slice(
      form.indexOf('const changeColour'),
      form.indexOf('const headAndName'),
    );
    expect(colour).toContain('{ colour: to }');
    expect(colour).not.toContain('field');
  });
});

describe('closing Add a section on Android (sc-202772)', () => {
  it('records Close from SectionForm before the Arrange panel returns', () => {
    const sectionForm = panel.match(/<SectionForm\b[\s\S]*?\/>/u)?.[0];
    expect(sectionForm).toMatch(/onClose=\{\(\) => \{\s+sectionClosed\.current = true;\s+\}\}/u);
  });

  it('returns screen reader focus to the opener after the room and keyboard settle', () => {
    expect(tablet).toContain(landscapeAndroidFocus);
    expect(form).toMatch(/const finishClose = \(\) => \{\s+onClose\(\);\s+back\(\);/u);
    expect(form).toMatch(/<CloseHead[\s\S]*?onClose=\{close\}/u);
    expect(panel).toContain("shows.kind !== 'room' || !sectionClosed.current");
    expect(panel).toMatch(
      /moveKeys\(opener\);\s+const stopWaiting = onceKeysDownThen\([\s\S]*?focusScreenReaderWithFallback\(opener, \(\) =>\s*cancelled \? null : addSectionOpener\.current,/u,
    );
    expect(panel).toMatch(/return \(\) => \{\s+cancelled = true;\s+stopWaiting\(\);/u);
    expect(panel).toMatch(/ref=\{addSectionOpener\}\s+label=\{t\('seating.addASection'\)\}/u);
  });

  it('reports the Android Arrange scroll height to the keyboard settle watcher', () => {
    expect(tablet).toMatch(
      /Platform\.OS === 'android' \? \(\s*<SeatingKeysPanel key=\{panelKey\}>/u,
    );
    expect(keysPanel).toContain(
      'scrollLaidOut(scroller.current, event.nativeEvent.layout.height);',
    );
  });

  it('dismisses the keyboard before leaving the form when restoring TalkBack focus', () => {
    expect(form).toMatch(
      /if \(manageAddSectionFocus && screenReaderNow\(\) !== false && Keyboard\.isVisible\(\)\) \{\s*cancelClose\.current = putKeysDownThen\(finishClose, SETTLED_MS, nameField\.current\);\s*return;\s*\}\s*finishClose\(\);/u,
    );
    expect(form).toMatch(/<TextField\s+ref=\{nameField\}/u);
    expect(form).toContain('if (cancelClose.current != null) return;');
    expect(form).toContain('useLayoutEffect(() => () => cancelClose.current?.(), []);');
  });
});

describe('opening Add a section on Android (sc-203088)', () => {
  it('hands focus to the heading only for the Add form on landscape Android', () => {
    expect(tablet).toContain(landscapeAndroidFocus);
    expect(panel).toContain(
      "manageAddSectionFocus={manageSectionFocus && shows.kind === 'sectionAdd'}",
    );
    expect(form).toMatch(
      /<CloseHead\s+title=\{t\('seating.addASection'\)\}\s+focusOnOpen=\{manageAddSectionFocus\}/u,
    );
    expect(heading).toMatch(
      /<Text\s+ref=\{heading\}\s+onLayout=\{focusOnOpen \? focusHeading : undefined\}[^>]*accessibilityRole="header"/u,
    );
  });

  it('keeps the heading out of the hardware keyboard tab order', () => {
    expect(heading).not.toMatch(/<Text\b[^>]*\saccessible(?:\s|=|>)/u);
  });

  it('requests focus once per heading mount, even if showing the keyboard lays it out again', () => {
    expect(heading).toContain('const laidOut = useRef(false)');
    expect(heading).toMatch(
      /if \(laidOut\.current \|\| target == null\) return;\s+laidOut\.current = true;\s+if \(screenReaderNow\(\) === false\) return;\s+void focusScreenReaderWithFallback\(target, \(\) => \(closing\.current \? null : heading\.current\)\)/u,
    );
    expect(heading).toMatch(/onPress=\{\(\) => \{\s+closing\.current = true;\s+onClose\(\);/u);
  });
});

describe('the field labels of Add a section and Edit section (sc-205913)', () => {
  it('draws Colour at the size and weight Field gives Name', () => {
    expect(field).toMatch(
      /<Text size=\{tokens\.typeButton\.size\} weight="medium"[^>]*>\s+\{label\}/u,
    );
    expect(form).toMatch(
      /<Text size=\{tokens\.typeButton\.size\} weight="medium">\s+\{t\('seating\.colour'\)\}/u,
    );
  });
});
