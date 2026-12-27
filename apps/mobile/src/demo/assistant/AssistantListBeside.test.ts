import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { formOf } from './assistantModel.ts';

const views = readFileSync(join('src', 'demo', 'seating', 'SeatingViews.tsx'), 'utf8');

describe('Seating’s List beside the assistant’s panel is one column (sc-147449)', () => {
  it('is one column only while the assistant is open as a panel, on an iPad on its side', () => {
    expect(views).toMatch(
      /const beside = formOf\(layout\) === 'panel' && assistant\?\.open === true;/u,
    );
    expect(formOf('landscape')).toBe('panel');
    expect(formOf('portrait')).toBe('sheet');
    expect(formOf('phone')).toBe('sheet');
  });

  it('hides the column header beside the panel', () => {
    expect(views).toMatch(
      /\{!beside && \(\s*<View\s+style=\{\[styles\.header, under && styles\.headerUnder\]\}/u,
    );
  });

  it('gives each row the name cell’s full width and its figures as one line beside the panel', () => {
    expect(views).toMatch(
      /style=\{\[styles\.nameCell, beside \? styles\.side : !under && cell\(0\)\]\}/u,
    );
    expect(views).toMatch(/^ {2}side: \{ flex: 1 \},$/mu);
    expect(views).toMatch(
      /\{beside && \(\s*<Text[^>]*?testID=\{`seating\.list\.line\.\$\{it\.id\}`\}\s*>\s*\{say\.listLine\(ofWords\(it\), sectionName\(m, it\)\)\}/u,
    );
    expect(views).toMatch(/\{beside && seatedWords\(it\) !== '' && \(/u);
  });

  it('keeps the Section, Seats and Seated columns everywhere else', () => {
    expect(views).toMatch(/\{!beside && \(\s*<ListCells under=\{under\}>\s*<Text/u);
  });
});
