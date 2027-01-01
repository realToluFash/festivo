import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  ARROW_STEP,
  CARD_DESCRIBED,
  DESCRIBED,
  FILLED,
  FRAME_RATIO,
  type Flow,
  type Framing,
  MOVED,
  NO_COVER,
  PHOTOS,
  type Photo,
  STATES,
  STATE_ORDER,
  ZOOM_MOST,
  acted,
  adjusting,
  bringsWarning,
  atPosition,
  blurLine,
  coverHref,
  coverRowLine,
  coverStateOf,
  coverToSave,
  cropAcross,
  cropWindow,
  describedAs,
  done,
  drawn,
  editorCancelled,
  editorDiscarded,
  editorKept,
  failsOf,
  fillScale,
  flowOf,
  frameAcross,
  framed,
  guestWarning,
  guestsMayOpen,
  handsOf,
  hasMoved,
  held,
  isDraft,
  keyed,
  lineHeard,
  moved,
  opened,
  opensAtEnd,
  partCancelled,
  partChanged,
  partVerb,
  photoActions,
  picked,
  pinched,
  railShare,
  reach,
  removed,
  reopened,
  room,
  save,
  saveAnswered,
  saveFails,
  saysWebsiteUnderChange,
  saysWhatGuestsLose,
  showsStale,
  showsSwitch,
  shownCover,
  stageLeast,
  startOf,
  stepped,
  uploadAnswer,
  uploadAnswered,
  footOfWords,
  warningKept,
  warningRest,
  zoomAtShare,
  zoomed,
  zoomsIn,
  zoomSpokenOf,
  zoomsOut,
  DONE_LEAST,
  editorBar,
  pillAcross,
  chose,
  coloured,
  missing,
  takesPhoto,
} from './coverEditorRules.ts';

const { wide, tall, square, tiny, card } = PHOTOS;

function filledAtEveryEdge(photo: Photo, framing: Framing) {
  const crop = cropWindow(photo, framing);

  expect(crop.left).toBeGreaterThanOrEqual(-1e-6);
  expect(crop.top).toBeGreaterThanOrEqual(-1e-6);
  expect(crop.left + crop.across).toBeLessThanOrEqual(photo.across + 1e-6);
  expect(crop.top + crop.down).toBeLessThanOrEqual(photo.down + 1e-6);
}

describe('initial fill', () => {
  it('fills the frame’s width with a photo wider than tall enough, and its height with a panorama', () => {
    expect(drawn(wide, 1)).toEqual({ across: 1, down: 0.75 });
    expect(drawn(tall, 1).across).toBe(1);
    expect(drawn({ across: 4000, down: 1000 }, 1).down).toBeCloseTo(FRAME_RATIO);
    expect(drawn({ across: 1920, down: 1080 }, 1)).toEqual({ across: 1, down: FRAME_RATIO });
  });

  it('opens centred with nothing moved', () => {
    expect(hasMoved(FILLED)).toBe(false);
    expect(cropWindow(wide, FILLED)).toEqual({ left: 0, top: 378, across: 4032, down: 2268 });
  });

  it('is never smaller than the frame, whatever the photo', () => {
    for (const photo of [wide, tall, square, tiny, card]) {
      expect(drawn(photo, 1).across).toBeGreaterThanOrEqual(1);
      expect(drawn(photo, 1).down).toBeGreaterThanOrEqual(FRAME_RATIO);
      filledAtEveryEdge(photo, FILLED);
    }
  });
});

describe('the limits of movement', () => {
  it('gives a 4:3 photo room up and down only as it opens', () => {
    expect(reach(wide, 1)).toEqual({ x: 0, y: (0.75 - FRAME_RATIO) / 2 });
    expect(room(wide, FILLED)).toEqual({ left: false, right: false, up: true, down: true });
    expect(room(tall, FILLED)).toEqual({ left: false, right: false, up: true, down: true });
  });

  it('gives an exact 16:9 photo no room until it is zoomed', () => {
    const exact = { across: 1920, down: 1080 };

    expect(room(exact, FILLED)).toEqual({ left: false, right: false, up: false, down: false });
    expect(room(exact, zoomed(exact, FILLED, 2)).left).toBe(true);
  });

  it('stops a drag at each edge with the frame still filled, at both zoom limits', () => {
    for (const photo of [wide, tall, square, tiny, card]) {
      for (const zoom of [1, 2.5, ZOOM_MOST]) {
        for (const [x, y] of [
          [-9, 0],
          [9, 0],
          [0, -9],
          [0, 9],
          [9, 9],
          [-9, -9],
        ] as const) {
          filledAtEveryEdge(photo, held(photo, { zoom, x, y }));
        }
      }
    }
  });

  it('rests the arrow that has no room and wakes it again on moving away', () => {
    const top = held(wide, { zoom: 1, x: 0, y: 9 });

    expect(room(wide, top).down).toBe(false);
    expect(room(wide, top).up).toBe(true);
    expect(room(wide, moved(wide, top, 'up')).down).toBe(true);
  });

  it('keeps the zoom between initial fill and four times it', () => {
    expect(held(wide, { zoom: 0.4, x: 0, y: 0 }).zoom).toBe(1);
    expect(held(wide, { zoom: 9, x: 0, y: 0 }).zoom).toBe(ZOOM_MOST);
    expect(zoomsOut(FILLED)).toBe(false);
    expect(zoomsIn(FILLED)).toBe(true);
    expect(zoomsIn(zoomed(wide, FILLED, ZOOM_MOST))).toBe(false);
  });
});

describe('an arrow, the rail and a pinch', () => {
  it('moves a step for a tap, and less where less room is left', () => {
    expect(moved(wide, zoomed(wide, FILLED, 2), 'left').x).toBeCloseTo(-ARROW_STEP);
    expect(moved(wide, FILLED, 'down').y).toBeCloseTo(ARROW_STEP);
    expect(moved(wide, moved(wide, FILLED, 'down'), 'down').y).toBeCloseTo(reach(wide, 1).y);
  });

  it('makes the boards’ crop with three presses of Zoom in and one of Move down', () => {
    const made = moved(wide, stepped(wide, stepped(wide, stepped(wide, FILLED, 1), 1), 1), 'down');

    expect(made.zoom).toBeCloseTo(MOVED.zoom);
    expect(made.y).toBeCloseTo(MOVED.y);
  });

  it('steps back to initial fill and no further', () => {
    expect(stepped(wide, stepped(wide, FILLED, 1), -1).zoom).toBeCloseTo(1);
    expect(stepped(wide, FILLED, -1).zoom).toBe(1);
    expect(stepped(wide, { zoom: 3.9, x: 0, y: 0 }, 1).zoom).toBe(ZOOM_MOST);
  });

  it('keeps what is at the frame’s middle there as the zoom changes', () => {
    const before = held(wide, { zoom: 2, x: 0.3, y: -0.1 });
    const after = zoomed(wide, before, 3);
    const middle = (framing: Framing) => {
      const crop = cropWindow(wide, framing);

      return [crop.left + crop.across / 2, crop.top + crop.down / 2];
    };

    expect(middle(after)[0]).toBeCloseTo(middle(before)[0] ?? 0);
    expect(middle(after)[1]).toBeCloseTo(middle(before)[1] ?? 0);
  });

  it('pulls the photo back inside the frame when zooming out near an edge', () => {
    const edge = held(wide, { zoom: 4, x: 9, y: 9 });

    filledAtEveryEdge(wide, zoomed(wide, edge, 1));
    expect(zoomed(wide, edge, 1)).toEqual({ zoom: 1, x: 0, y: reach(wide, 1).y });
  });

  it('zooms by the fingers’ spread and moves with their middle, inside the same limits', () => {
    const middle = { x: 0, y: 0 };
    const still = { x: 0, y: 0 };

    expect(pinched(wide, FILLED, 2, middle, still)).toEqual({ zoom: 2, x: 0, y: 0 });
    expect(pinched(wide, FILLED, 2, middle, { x: 0.1, y: 0 }).x).toBeCloseTo(0.1);
    expect(pinched(wide, FILLED, 9, middle, still).zoom).toBe(ZOOM_MOST);
    expect(pinched(wide, { zoom: 2, x: 0, y: 0 }, 0.1, middle, still).zoom).toBe(1);
    filledAtEveryEdge(wide, pinched(wide, FILLED, 3, middle, { x: 5, y: -5 }));
  });

  it('keeps what is under the fingers there when they pinch away from the frame’s middle', () => {
    const middle = { x: -0.25, y: 0.1 };
    const under = (framing: Framing, at: { x: number; y: number }) => {
      const crop = cropWindow(wide, framing);

      return {
        x: crop.left + (at.x + 0.5) * crop.across,
        y: crop.top + (at.y + FRAME_RATIO / 2) * crop.across,
      };
    };
    const start = held(wide, { zoom: 1.5, x: 0.1, y: -0.05 });
    const before = under(start, middle);

    for (const by of [
      { x: 0, y: 0 },
      { x: 0.08, y: -0.04 },
    ]) {
      const after = under(pinched(wide, start, 2, middle, by), {
        x: middle.x + by.x,
        y: middle.y + by.y,
      });

      expect(after.x).toBeCloseTo(before.x);
      expect(after.y).toBeCloseTo(before.y);
    }
    expect(pinched(wide, FILLED, 2, { x: -0.25, y: 0 }, { x: 0, y: 0 }).x).toBeCloseTo(0.25);
  });

  it('puts the rail’s knob at its start for initial fill and at its end for four times', () => {
    expect(railShare(1)).toBe(0);
    expect(railShare(ZOOM_MOST)).toBe(1);
    expect(railShare(1.6)).toBeCloseTo(0.2);
    expect(zoomAtShare(0.5)).toBe(2.5);
    expect(zoomAtShare(4)).toBe(ZOOM_MOST);
  });
});

describe('the crop in the photo’s own pixels, and the blurry lines', () => {
  it('counts the crop’s width in source pixels', () => {
    expect(cropAcross(wide, 1)).toBe(4032);
    expect(cropAcross(wide, 4)).toBe(1008);
    expect(cropAcross(tall, 1)).toBe(3024);
    expect(cropAcross(square, 1)).toBe(1080);
    expect(cropAcross(tiny, 4)).toBe(50);
  });

  it('says a photo is small as it opens when its crop has fewer than 1200 pixels across', () => {
    expect(blurLine(square, 1)).toBe('small');
    expect(blurLine(square, ZOOM_MOST)).toBe('small');
    expect(blurLine(tiny, 1)).toBe('small');
    expect(blurLine({ across: 1200, down: 675 }, 1)).toBeNull();
    expect(blurLine({ across: 1199, down: 675 }, 1)).toBe('small');
  });

  it('warns a photo 4032 across past 3.36 times, clears at it and still stops at four', () => {
    expect(blurLine(wide, 1)).toBeNull();
    expect(blurLine(wide, 3.36)).toBeNull();
    expect(blurLine(wide, 3.37)).toBe('zoom');
    expect(blurLine(wide, 3.6)).toBe('zoom');
    expect(blurLine(wide, ZOOM_MOST)).toBe('zoom');
    expect(blurLine(wide, zoomed(wide, { zoom: 3.6, x: 0, y: 0 }, 3.36).zoom)).toBeNull();
  });

  it('never warns a portrait 3024 across below 2.52 times', () => {
    expect(blurLine(tall, 2.52)).toBeNull();
    expect(blurLine(tall, 2.6)).toBe('zoom');
  });
});

describe('the Photo control', () => {
  it('offers only what can still be done', () => {
    expect(photoActions(wide, FILLED, false)).toEqual(['zoomIn', 'moveUp', 'moveDown']);
    expect(photoActions(wide, MOVED, false)).toEqual([
      'zoomIn',
      'zoomOut',
      'moveLeft',
      'moveUp',
      'moveDown',
      'moveRight',
      'reset',
    ]);
    expect(photoActions(wide, zoomed(wide, FILLED, ZOOM_MOST), false)).not.toContain('zoomIn');
    expect(photoActions(wide, MOVED, true)).toEqual([]);
  });

  it('does each action as its button does', () => {
    expect(acted(wide, MOVED, 'reset')).toEqual(FILLED);
    expect(acted(wide, FILLED, 'zoomIn').zoom).toBeCloseTo(1.2);
    expect(acted(wide, MOVED, 'moveLeft')).toEqual(moved(wide, MOVED, 'left'));
  });

  it('moves with the arrow keys and zooms with plus and minus', () => {
    expect(keyed(wide, MOVED, 'ArrowLeft')).toEqual(moved(wide, MOVED, 'left'));
    expect(keyed(wide, MOVED, 'ArrowDown')).toEqual(moved(wide, MOVED, 'down'));
    expect(keyed(wide, FILLED, '+')?.zoom).toBeCloseTo(1.2);
    expect(keyed(wide, FILLED, '=')?.zoom).toBeCloseTo(1.2);
    expect(keyed(wide, MOVED, '-')?.zoom).toBeCloseTo(1.4);
    expect(keyed(wide, FILLED, '-')).toBeNull();
    expect(keyed(wide, FILLED, 'ArrowLeft')).toBeNull();
    expect(keyed(wide, FILLED, 'a')).toBeNull();
  });
});

describe('a cover saved earlier, and an iPad’s frame', () => {
  it('shows a saved position: 0 the top, 50 the middle, 100 the foot', () => {
    expect(cropWindow(tall, atPosition(tall, 0)).top).toBeCloseTo(0);
    expect(atPosition(tall, 50)).toEqual(FILLED);
    const foot = cropWindow(tall, atPosition(tall, 100));

    expect(foot.top + foot.down).toBeCloseTo(tall.down);
  });

  it('draws the frame 640 across for a wide photo and smaller for a tall one', () => {
    expect(frameAcross(wide, 570)).toBe(640);
    expect(frameAcross(wide, 750)).toBe(640);
    expect(frameAcross(tall, 570)).toBe(408);
    expect(frameAcross(tall, 750)).toBe(544);
    expect(frameAcross({ across: 1000, down: 4000 }, 570)).toBe(400);
  });

  it('never lets the dark surface go under its whole frame with 16 above and under it', () => {
    expect(stageLeast(335)).toBe(221);
    expect(stageLeast(640)).toBe(392);
    for (const across of [320, 335, 353, 400, 408, 544, 640])
      expect(stageLeast(across)).toBeGreaterThanOrEqual(across * FRAME_RATIO + 32);
  });

  it('has a fill scale that makes the frame one wide', () => {
    expect(fillScale(wide) * wide.across).toBe(1);
  });
});

describe('at larger text', () => {
  const source = (name: string) => readFileSync(join(import.meta.dirname, name), 'utf8');
  const styleOf = (text: string, name: string) => {
    const found = new RegExp(`\\n {2,4}${name}: \\{([^}]*)\\}`, 'u').exec(text)?.[1];
    if (found == null) throw new Error(`No style named ${name}.`);

    return found;
  };

  it.each([
    ['CoverEditorKit.tsx', 'pill'],
    ['CoverEditorKit.tsx', 'pillPrimary'],
    ['CoverEditorKit.tsx', 'noticeAction'],
    ['CoverEditorKit.tsx', 'busyLine'],
    ['CoverEditorKit.tsx', 'unsavedPill'],
    ['CropEditor.tsx', 'resetTarget'],
    ['CropEditor.tsx', 'reset'],
    ['CoverBehind.tsx', 'box'],
    ['CoverBehind.tsx', 'backPill'],
    ['CoverBehind.tsx', 'required'],
  ])('gives %s’s %s a least height, never a height', (file, name) => {
    const style = styleOf(source(file), name);

    expect(style).toMatch(/\bminHeight:/u);
    expect(style).not.toMatch(/(?<![A-Za-z])height:/u);
  });

  it('holds no button and no help in the editor to one line', () => {
    expect(source('CoverEditorKit.tsx')).not.toContain('numberOfLines');
    expect(source('CropEditor.tsx')).not.toContain('numberOfLines');
  });

  it('takes the blurry or failure line off the photo and puts the help last', () => {
    const editor = source('CropEditor.tsx');

    expect(editor).toContain('line={large ? null : line}');
    expect(editor.indexOf('{large && line != null &&')).toBeLessThan(
      editor.indexOf('{!large && help}'),
    );
    expect(editor.indexOf('{!large && help}')).toBeLessThan(editor.indexOf('{large && help}'));
  });
});

describe('the keyboard', () => {
  const source = (name: string) => readFileSync(join(import.meta.dirname, name), 'utf8');

  it('goes away as Save is pressed, so what the save answers is in sight', () => {
    const screen = source('CoverEditorScreen.tsx');

    expect(screen).toMatch(/putKeysAway\(\);\s*change\(save\);/u);
  });

  it('goes away as Crop photo opens, or it covers the zoom and the arrows', () => {
    const screen = source('useCropping.ts');

    expect(screen).toMatch(
      /const choose = [^{]*\{\s*putKeysAway\(\);\s*setReplacing\(replaces\);\s*change\(\(now\) => picked\(/u,
    );
    expect(screen).toMatch(
      /onUpload: \(\) => choose\(false\),\s*onReplace: \(\) => choose\(true\),/u,
    );
    expect(screen).toMatch(/onAdjust: \(\) => \{\s*putKeysAway\(\);\s*change\(adjusting\);/u);
  });

  it('keeps the field typed in above it on New event', () => {
    const form = source('CoverBehind.tsx');

    expect(form).toContain('useFocusedFieldInSight(');
    expect(form).toContain('<KeyboardAvoidingView');
  });

  it('comes back to the Cover photo card on New event with each new crop', () => {
    const form = source('CoverBehind.tsx');
    const watched = (effect: RegExp) =>
      effect
        .exec(form)?.[1]
        ?.split(',')
        .map((name) => name.trim());

    expect(
      watched(/went\.current = false;(?:(?!useEffect)[\s\S])*?\}, \[([^\]]*)\]\);/u),
    ).toContain('pending');
    expect(
      watched(/if \(went\.current \|\|(?:(?!useEffect)[\s\S])*?\}, \[([^\]]*)\]\);/u),
    ).toContain('pending');
  });

  it('is told of every field, or Android leaves the one typed in under it', () => {
    for (const name of ['CoverBehind.tsx', 'CoverEditorKit.tsx']) {
      const fields = source(name).match(/<DrawnField\b/gu) ?? [];
      const boxed =
        source(name).match(/<FieldBox>\s*<(Label|Words|Wording)\b[^<]*<\/\1>\s*<DrawnField\b/gu) ??
        [];

      expect(fields.length).toBeGreaterThan(0);
      expect(boxed).toHaveLength(fields.length);
    }
  });
});

describe('the sample', () => {
  it('names the wedding’s first host as the overview’s demo does', () => {
    const form = readFileSync(join(import.meta.dirname, 'CoverBehind.tsx'), 'utf8');

    expect(form).toContain('<Host name="Adaeze Obi"');
    expect(form).not.toContain('Okafor');
  });
});

const crop = STATES.reopened.flow.saved;
const sharedCard = STATES.stale.flow.saved;

function sent(flow: Flow): Flow {
  const out = done(flow);
  const { answer, flow: after } = uploadAnswer(out);

  return uploadAnswered(after, after.attempts, answer);
}

function savedOnce(flow: Flow): Flow {
  const out = save(flow);
  const { fails, flow: after } = saveFails(out);

  return saveAnswered(after, after.saves, !fails);
}

describe('Done, the upload and the part', () => {
  it('opens the picked photo centred and filled, with Done live', () => {
    const flow = picked(flowOf(NO_COVER), 'wide');

    expect(flow.editor).toMatchObject({
      photo: 'wide',
      framing: FILLED,
      sending: null,
      line: null,
    });
  });

  it('rests while a large photo opens', () => {
    const opening = picked(flowOf(NO_COVER), 'wide', true);

    expect(done(opening)).toBe(opening);
    expect(framed(opening, MOVED)).toBe(opening);
    expect(done(opened(opening)).editor?.sending).toBe(1);
  });

  it('uploads with the editor open and returns to the part with a preview that is not saved', () => {
    const out = done(framed(picked(flowOf(NO_COVER), 'wide'), MOVED));

    expect(out.editor?.sending).toBe(1);
    const back = uploadAnswered(out, 1, 'uploaded');

    expect(back.editor).toBeNull();
    expect(back.pending).toEqual({ photo: 'wide', framing: MOVED, upload: 1 });
    expect(isDraft(back)).toBe(true);
    expect(partVerb(back)).toBe('use');
    expect(partChanged(back)).toBe(true);
    expect(back.uploads).toBe(1);
  });

  it('keeps the framing when the crop could not be prepared, and Done tries again', () => {
    const start = framed(picked(flowOf(NO_COVER, { prepare: 1 }), 'wide'), MOVED);
    const failed = sent(start);

    expect(failed.editor).toMatchObject({ framing: MOVED, line: 'notPrepared', sending: null });
    expect(failed.uploads).toBe(0);
    const again = sent(failed);

    expect(again.editor).toBeNull();
    expect(again.pending?.framing).toEqual(MOVED);
    expect(again.uploads).toBe(1);
  });

  it('keeps the framing when the upload fails, and clears the line while Done tries again', () => {
    const failed = sent(framed(picked(flowOf(crop, { upload: 1 }), 'tall'), MOVED));

    expect(failed.editor).toMatchObject({ framing: MOVED, line: 'notUploaded' });
    expect(shownCover(failed)).toEqual(crop.cover);
    expect(done(failed).editor?.line).toBeNull();
  });

  it('says a photo could not be opened in the part and keeps the cover it had', () => {
    const refused = picked(flowOf(crop, { open: 1 }), 'wide');

    expect(refused.editor).toBeNull();
    expect(refused.line).toBe('notOpened');
    expect(shownCover(refused)).toEqual(crop.cover);
    expect(partChanged(refused)).toBe(false);
    expect(picked(refused, 'wide').line).toBeNull();
    expect(picked(refused, 'wide').editor?.photo).toBe('wide');
  });
});

describe('Cancel in the editor', () => {
  const sending = done(framed(picked(flowOf(NO_COVER), 'wide'), MOVED));

  it('abandons an upload and stays at the same framing with Done live', () => {
    const stopped = editorCancelled(sending);

    expect(stopped.editor).toMatchObject({ framing: MOVED, sending: null, asking: false });
    expect(done(stopped).editor?.sending).toBe(2);
  });

  it('ignores a late result from the abandoned attempt', () => {
    const stopped = editorCancelled(sending);

    expect(uploadAnswered(stopped, 1, 'uploaded')).toBe(stopped);
    expect(uploadAnswered(stopped, 1, 'notUploaded')).toBe(stopped);
  });

  it('ignores it after another Done too, and takes the new attempt’s answer', () => {
    const again = done(editorCancelled(sending));

    expect(uploadAnswered(again, 1, 'uploaded')).toBe(again);
    expect(uploadAnswered(again, 1, 'notUploaded')).toBe(again);
    const back = uploadAnswered(again, 2, 'uploaded');

    expect(back.pending?.upload).toBe(2);
    expect(back.uploads).toBe(1);
  });

  describe('and again on the next visit to the part', () => {
    const left = partCancelled(editorDiscarded(editorCancelled(editorCancelled(sending))));
    const next = done(framed(picked(reopened(left), 'tall'), MOVED));

    it('stays busy when the abandoned answer comes first', () => {
      expect(next.editor?.sending).toBe(2);
      expect(uploadAnswered(next, 1, 'uploaded')).toBe(next);
      expect(uploadAnswered(next, 1, 'notUploaded')).toBe(next);
      expect(uploadAnswered(next, 2, 'uploaded').pending).toMatchObject({
        photo: 'tall',
        upload: 2,
      });
    });

    it('keeps its own crop when the abandoned answer comes last', () => {
      const back = uploadAnswered(next, 2, 'uploaded');

      expect(uploadAnswered(back, 1, 'uploaded')).toBe(back);
      expect(uploadAnswered(back, 1, 'notUploaded')).toBe(back);
    });

    it('numbers on after a save too', () => {
      const back = uploadAnswered(next, 2, 'uploaded');
      const later = reopened(saveAnswered(save(back), back.saves + 1, true));

      expect(later.shown).toBe('saved');
      expect(done(framed(picked(later, 'wide'), MOVED)).editor?.sending).toBe(3);
    });
  });

  it('ignores an answer once the editor has closed', () => {
    const left = editorDiscarded(editorCancelled(editorCancelled(sending)));

    expect(left.editor).toBeNull();
    expect(uploadAnswered(left, 1, 'uploaded')).toBe(left);
    expect(left.pending).toBeNull();
  });

  it('asks before discarding a change when idle, and closes at once with nothing moved', () => {
    const asked = editorCancelled(framed(picked(flowOf(crop), 'tall'), MOVED));

    expect(asked.editor?.asking).toBe(true);
    expect(editorKept(asked).editor).toMatchObject({ asking: false, framing: MOVED });
    expect(shownCover(editorDiscarded(asked))).toEqual(crop.cover);
    expect(editorCancelled(picked(flowOf(crop), 'tall')).editor).toBeNull();
  });

  it('asks on the second Cancel after an upload was stopped', () => {
    expect(editorCancelled(editorCancelled(sending)).editor?.asking).toBe(true);
  });
});

describe('Adjust crop', () => {
  const pending = describedAs(sent(framed(picked(flowOf(NO_COVER), 'wide'), MOVED)), DESCRIBED);

  it('reopens the same photo at the same framing', () => {
    expect(adjusting(pending).editor).toMatchObject({
      photo: 'wide',
      framing: MOVED,
      start: MOVED,
      from: 'adjust',
    });
  });

  it('returns to the preview already uploaded, with its description, when cancelled', () => {
    const changed = framed(adjusting(pending), { zoom: 2, x: 0, y: 0 });
    const left = editorDiscarded(editorCancelled(changed));

    expect(editorCancelled(changed).editor?.asking).toBe(true);
    expect(left.pending).toEqual(pending.pending);
    expect(left.described).toBe(DESCRIBED);
    expect(left.uploads).toBe(1);
    expect(editorCancelled(adjusting(pending)).editor).toBeNull();
  });

  it('uploads nothing when Done comes with the same framing', () => {
    const back = done(adjusting(pending));

    expect(back.editor).toBeNull();
    expect(back.attempts).toBe(1);
    expect(back.uploads).toBe(1);
    expect(back.pending).toEqual(pending.pending);
  });

  it('replaces the preview only once the changed crop has uploaded, and keeps the description', () => {
    const closer = { zoom: 2, x: 0, y: 0 };
    const out = done(framed(adjusting(pending), closer));

    expect(out.pending).toEqual(pending.pending);
    const failed = uploadAnswered(out, 2, 'notUploaded');

    expect(failed.pending).toEqual(pending.pending);
    const back = sent(failed);

    expect(back.pending).toEqual({ photo: 'wide', framing: closer, upload: 3 });
    expect(back.described).toBe(DESCRIBED);
    expect(back.uploads).toBe(2);
  });

  it('is not offered on a saved cover', () => {
    expect(adjusting(flowOf(crop))).toEqual(flowOf(crop));
  });
});

describe('Use this photo and Save', () => {
  it('confirms a first cover and replaces a saved one', () => {
    const first = sent(picked(flowOf(NO_COVER), 'wide'));
    const over = sent(picked(flowOf(crop), 'tall'));

    expect(partVerb(first)).toBe('use');
    expect(partVerb(over)).toBe('save');
    expect(savedOnce(first).saved.cover).toEqual({ kind: 'crop', photo: 'wide', framing: FILLED });
    expect(savedOnce(first).closed).toBe('saved');
  });

  it('makes one upload serve two saves when the first save fails', () => {
    const pending = describedAs(sent(picked(flowOf(NO_COVER, { save: 1 }), 'wide')), DESCRIBED);
    const failed = savedOnce(pending);

    expect(failed.line).toBe('notSavedFirst');
    expect(failed.pending).toEqual(pending.pending);
    expect(failed.described).toBe(DESCRIBED);
    expect(failed.noticed).toBe(1);
    expect(isDraft(failed)).toBe(true);
    expect(adjusting(failed).editor?.framing).toEqual(FILLED);
    const went = savedOnce(failed);

    expect(went.uploads).toBe(1);
    expect(went.saves).toBe(2);
    expect(went.saved.described).toBe(DESCRIBED);
    expect(went.line).toBeNull();
  });

  it('answers each failed save once, however often Crop photo opens after it', () => {
    const failed = savedOnce(sent(picked(flowOf(sharedCard, { save: 2 }), 'card')));

    expect(lineHeard(failed)).toBe(false);
    expect(lineHeard(editorCancelled(adjusting(failed)))).toBe(true);
    const again = sent(picked(failed, 'card'));

    expect(again.line).toBe('notSaved');
    expect(lineHeard(again)).toBe(true);
    expect(lineHeard(savedOnce(again))).toBe(false);
    expect(lineHeard(sent(picked(flowOf(sharedCard), 'card')))).toBe(false);
  });

  it('keeps the saved cover’s line for a replacement whose save fails', () => {
    const failed = savedOnce(sent(picked(flowOf(crop, { save: 1 }), 'tall')));

    expect(failed.line).toBe('notSaved');
    expect(failed.saved).toEqual(crop);
    expect(savedOnce(failed).uploads).toBe(1);
  });

  it('takes the part back to its top on each failed save', () => {
    const twice = savedOnce(savedOnce(sent(picked(flowOf(crop, { save: 2 }), 'tall'))));

    expect(twice.noticed).toBe(2);
    expect(twice.saves).toBe(2);
    expect(twice.uploads).toBe(1);
  });

  it('shows a saved crop with no draft labels and no Adjust crop', () => {
    const again = reopened(savedOnce(sent(picked(flowOf(NO_COVER), 'wide'))));

    expect(isDraft(again)).toBe(false);
    expect(again.pending).toBeNull();
    expect(partChanged(again)).toBe(false);
    expect(showsSwitch(again)).toBe(false);
    expect(coverRowLine(again.saved)).toBeNull();
  });

  it('does not send a second save while one is out', () => {
    const out = save(sent(picked(flowOf(NO_COVER), 'wide')));

    expect(save(out)).toBe(out);
    expect(saveAnswered(out, 9, true)).toBe(out);
  });

  it('leaves the event’s cover as it was on Cancel', () => {
    const left = partCancelled(sent(picked(flowOf(crop), 'tall')));

    expect(left.saved).toEqual(crop);
    expect(left.pending).toBeNull();
    expect(left.closed).toBe('cancelled');
  });
});

describe('Remove photo and a cover saved earlier', () => {
  it('brings the default cover in as a preview and saves the event without its photo', () => {
    const gone = removed(flowOf(crop));

    expect(shownCover(gone)).toEqual({ kind: 'default' });
    expect(isDraft(gone)).toBe(true);
    expect(partVerb(gone)).toBe('save');
    expect(savedOnce(gone).saved).toEqual(NO_COVER);
    expect(partCancelled(gone).saved).toEqual(crop);
  });

  it('returns a first cover that was only picked to no photo, with nothing to save', () => {
    const gone = removed(sent(picked(flowOf(NO_COVER), 'wide')));

    expect(isDraft(gone)).toBe(false);
    expect(partChanged(gone)).toBe(false);
  });

  it('keeps an older cover’s position when only its description changes', () => {
    const older = STATES.older.flow;
    const typed = describedAs(older, 'The two of them under the arch');

    expect(partChanged(typed)).toBe(true);
    expect(coverToSave(typed).cover).toEqual({ kind: 'whole', photo: 'tall', position: 30 });
    expect(savedOnce(typed).saved.described).toBe('The two of them under the arch');
    expect(coverRowLine(older.saved)).toBe('showingTop');
    expect(showsSwitch(older)).toBe(true);
  });

  it('stops a description at 250 characters', () => {
    expect([...describedAs(flowOf(crop), 'é'.repeat(300)).described]).toHaveLength(250);
  });
});

describe('a picture guests can open', () => {
  const current = STATES.card.flow;
  const stale = STATES.stale.flow;

  it('says the website’s sentence under Change photo when the details are current', () => {
    expect(saysWebsiteUnderChange(current)).toBe(true);
    expect(showsStale(current)).toBe(false);
  });

  it('says it in the old-details notice when they are not, and once only', () => {
    expect(showsStale(stale)).toBe(true);
    expect(saysWebsiteUnderChange(stale)).toBe(false);
  });

  it('turns the switch off with Stop showing it and changes nothing else', () => {
    const stopped = guestsMayOpen(stale, false);

    expect(shownCover(stopped)).toEqual(stale.saved.cover);
    expect(showsStale(stopped)).toBe(false);
    expect(saysWebsiteUnderChange(stopped)).toBe(true);
    expect(partChanged(stopped)).toBe(true);
    expect(savedOnce(stopped).saved).toEqual({ ...sharedCard, guestsCanOpen: false });
  });

  it('says what guests lose before Save, from Change photo and from Replace alike', () => {
    for (const start of [current, stale]) {
      const pending = sent(picked(start, 'card'));

      expect(saysWhatGuestsLose(pending)).toBe(true);
      expect(showsSwitch(pending)).toBe(false);
      expect(showsStale(pending)).toBe(false);
    }
  });

  it('brings back the card with its switch, its description and its notice on Cancel', () => {
    const left = reopened(partCancelled(sent(picked(stale, 'card'))));

    expect(left.saved).toEqual(sharedCard);
    expect(showsSwitch(left)).toBe(true);
    expect(left.guestsCanOpen).toBe(true);
    expect(showsStale(left)).toBe(true);
  });

  it('keeps the consequence, the crop and its description when the save fails', () => {
    const start = { ...stale, fails: { ...stale.fails, save: 1 } };
    const failed = savedOnce(describedAs(sent(picked(start, 'card')), CARD_DESCRIBED));

    expect(failed.line).toBe('notSaved');
    expect(saysWhatGuestsLose(failed)).toBe(true);
    expect(failed.saved).toEqual(sharedCard);
    expect(failed.described).toBe(CARD_DESCRIBED);
    expect(savedOnce(failed).uploads).toBe(1);
  });

  it('clears the viewer and the warning only once the replacement is saved', () => {
    const went = reopened(savedOnce(sent(picked(stale, 'card'))));

    expect(went.saved.guestsCanOpen).toBe(false);
    expect(went.saved.outOfDate).toBe(false);
    expect(showsSwitch(went)).toBe(false);
    expect(showsStale(went)).toBe(false);
    expect(coverRowLine(went.saved)).toBeNull();
    expect(coverRowLine(sharedCard)).toBe('whole');
  });
});

describe('the blurry line in the column under the photo', () => {
  it('waits for the fingers to lift, so the photo and the slider keep their place under them', () => {
    expect(zoomSpokenOf(2.4, { heldFrom: 1, inColumn: true })).toBe(1);
    expect(zoomSpokenOf(1, { heldFrom: 2.4, inColumn: true })).toBe(2.4);
    expect(zoomSpokenOf(2.4, { heldFrom: null, inColumn: true })).toBe(2.4);
  });

  it('comes as the zoom passes while it floats over the photo', () => {
    expect(zoomSpokenOf(2.4, { heldFrom: 1, inColumn: false })).toBe(2.4);
  });
});

describe('the bar over Crop photo', () => {
  const at = (width: number, scale: number) =>
    editorBar({
      width,
      cancel: 54 * scale,
      pill: pillAcross(37 * scale, DONE_LEAST),
      words: [42 * scale, 51 * scale],
      space: 5 * scale,
    });

  it('keeps Done its least width until its word needs more', () => {
    expect(pillAcross(37, DONE_LEAST)).toBe(72);
    expect(pillAcross(132, DONE_LEAST)).toBe(164);
  });

  it('is one row at the usual size with the title at its middle', () => {
    for (const width of [360, 375, 393, 720])
      expect(at(width, 1)).toEqual({ form: 'row', even: true });
  });

  it('gives the title a row of its own as the words grow, then each of the three', () => {
    expect([1.353, 1.786, 2.143, 2.643, 3.143, 3.571].map((scale) => at(375, scale).form)).toEqual([
      'row',
      'row',
      'under',
      'under',
      'stacked',
      'stacked',
    ]);
  });

  it('stays one row on an iPad at every size', () => {
    for (const scale of [1, 1.786, 2.643, 3.571]) expect(at(720, scale).form).toBe('row');
  });
});

describe('the bar over Cover photo', () => {
  const at = (width: number, scale: number, verb: number) =>
    editorBar({
      width,
      cancel: 54 * scale,
      pill: pillAcross(verb * scale),
      words: [48 * scale, 47 * scale],
      space: 5 * scale,
    });
  const save = 34;
  const useThisPhoto = 104;

  it('makes Save no wider than its word and its sides', () => {
    expect(pillAcross(save)).toBe(66);
  });

  it('keeps the title in the middle beside Save, and between the two beside Use this photo', () => {
    expect(at(393, 1, save)).toEqual({ form: 'row', even: true });
    expect(at(393, 1, useThisPhoto)).toEqual({ form: 'row', even: false });
  });

  it('takes the forms the boards draw at the largest text', () => {
    expect(at(375, 3.571, save).form).toBe('stacked');
    expect(at(540, 3.571, save).form).toBe('under');
  });
});

describe('the sentence about what guests lose, in sight', () => {
  const small = { room: 260, most: 900 };
  const twoRows = {
    preview: { top: 220, foot: 276 },
    mark: { top: 284, foot: 343 },
    lines: { top: 370, foot: 520 },
  };
  const oneRow = {
    preview: { top: 222, foot: 238 },
    mark: { top: 218, foot: 242 },
    lines: { top: 270, foot: 312 },
  };

  it('names each arrival once', () => {
    const card = flowOf(sharedCard);
    const replaced = sent(picked(card, 'card'));

    expect(guestWarning(card)).toBeNull();
    expect(guestWarning(removed(card))).toBe('removed');
    expect(guestWarning(replaced)).toBe('pending 1');
    expect(guestWarning(describedAs(replaced, 'Our names'))).toBe('pending 1');
    expect(guestWarning(sent(framed(adjusting(replaced), MOVED)))).toBe('pending 2');
    expect(guestWarning(removed(flowOf(crop)))).toBeNull();
  });

  it('comes into sight once, and again on a rebuilt page unless a save failed', () => {
    const page = { brought: 'removed', opens: false, failed: false };

    expect(bringsWarning('removed', { ...page, brought: null })).toBe(true);
    expect(bringsWarning('removed', page)).toBe(false);
    expect(bringsWarning('removed', { ...page, opens: true })).toBe(true);
    expect(bringsWarning('removed', { ...page, opens: true, failed: true })).toBe(false);
    expect(bringsWarning('pending 2', { ...page, opens: true, failed: true })).toBe(true);
    expect(bringsWarning(null, { ...page, opens: true })).toBe(false);
  });

  it('brings the page up to Not saved yet when it rests below', () => {
    expect(warningRest(twoRows, { offset: 880, ...small })).toBe(272);
    expect(warningRest(oneRow, { offset: 880, ...small })).toBe(206);
  });

  it('brings it down just far enough from above, and never part-way through Preview', () => {
    expect(warningRest(oneRow, { offset: 0, ...small })).toBe(52);
    expect(warningRest(twoRows, { offset: 0, ...small })).toBe(272);
  });

  it('moves the least it can to keep what was in view through a turn', () => {
    const at = { lines: { top: 420, foot: 720 }, needsTo: 580 };
    expect(warningKept(at, { offset: 0, room: 600 })).toBeNull();
    expect(warningKept(at, { offset: 0, room: 500 })).toBe(80);
    expect(warningKept(at, { offset: 430, room: 500 })).toBe(420);
    expect(warningKept(at, { offset: 0, room: 100 })).toBe(420);
    expect(warningKept(at, { offset: 420, room: 100 })).toBeNull();
    expect(warningKept(at, { offset: 419.5, room: 100 })).toBeNull();
    expect(warningKept(at, { offset: 420.5, room: 100 })).toBeNull();
    expect(warningKept(at, { offset: 417, room: 100 })).toBeNull();
    expect(warningKept(at, { offset: 417, room: 162 })).toBeNull();
    expect(warningKept(at, { offset: 416, room: 100 })).toBe(420);
    expect(warningKept({ lines: at.lines }, { offset: 0, room: 600 })).toBe(120);
  });

  it('stays when both are in sight already', () => {
    expect(warningRest(oneRow, { offset: 52, ...small })).toBeNull();
    expect(warningRest(oneRow, { offset: 120, ...small })).toBeNull();
    expect(warningRest(oneRow, { offset: 0, room: 700, most: 0 })).toBeNull();
    expect(warningRest(twoRows, { offset: 272, ...small })).toBeNull();
  });

  it('keeps the two lines whole where the mark cannot stand with them', () => {
    const tall = { ...twoRows, lines: { top: 370, foot: 570 } };

    expect(warningRest(tall, { offset: 0, ...small })).toBe(310);
    expect(warningRest(tall, { offset: 0, room: 150, most: 900 })).toBe(358);
  });

  it('shows the whole notice, or starts just under the bar where the notice is taller', () => {
    const tablet = {
      preview: { top: 299, foot: 355 },
      mark: { top: 297, foot: 357 },
      lines: { top: 373, foot: 726 },
    };
    const taller = { ...tablet, lines: { top: 373, foot: 986 } };
    const at = { offset: 0, most: 2000, leads: true };

    expect(warningRest(tablet, { ...at, room: 527 })).toBe(199);
    expect(warningRest(taller, { ...at, room: 527 })).toBe(370);
    expect(warningRest(taller, { ...at, room: 707 })).toBe(279);
  });

  it('rests past Not saved yet where only the notice fits, never part-way through it', () => {
    const phone = {
      preview: { top: 370, foot: 426 },
      mark: { top: 434, foot: 494 },
      lines: { top: 510, foot: 928 },
    };

    expect(warningRest(phone, { offset: 0, room: 443, most: 2000, leads: true })).toBe(497);
    expect(warningRest(phone, { offset: 0, room: 520, most: 2000, leads: true })).toBe(431);
  });

  it('stays at the largest text while the words that matter are in view', () => {
    const phone = {
      preview: { top: 370, foot: 426 },
      mark: { top: 434, foot: 494 },
      lines: { top: 510, foot: 928 },
    };
    const replaced = { ...phone, lines: { top: 510, foot: 1400 }, needsTo: 848 };
    const from = (at: typeof phone & { needsTo?: number }, offset: number) =>
      warningRest(at, { offset, room: 443, most: 2000, leads: true });

    for (const offset of [485, 490, 500, 506]) expect(from(phone, offset)).toBeNull();
    for (const offset of [420, 460]) expect(from(replaced, offset)).toBeNull();
    expect(from(phone, 484)).toBe(497);
    expect(from(phone, 540)).toBe(497);
    expect(from(replaced, 400)).toBe(507);
    expect(from(replaced, 540)).toBe(507);
  });

  it('finds the line the words that matter end on, past the mark Android sets as a letter', () => {
    const lines = ['0After you ', 'save, guests ', 'can’t open ', 'it from there.'].map(
      (text, row) => ({ text, y: row * 50, height: 50 }),
    );

    expect(footOfWords(lines, 'After you save, guests can’t open')).toBe(150);
    expect(footOfWords(lines, 'After you save, guests can’t open it')).toBe(200);
    expect(footOfWords(lines.slice(0, 2), 'After you save, guests can’t open')).toBeNull();
  });

  it('never goes past either end', () => {
    expect(warningRest(oneRow, { offset: 0, room: 260, most: 40 })).toBe(40);
    expect(warningRest({ ...oneRow, mark: { top: 4, foot: 30 } }, { offset: 90, ...small })).toBe(
      52,
    );
  });
});

describe('a colour as the cover (sc-190511)', () => {
  const berry = STATES.colourSaved.flow;
  const went = (flow: Flow) => {
    const out = save(flow);

    return saveAnswered(out, out.saving ?? -1, true);
  };

  it('opens on what is saved, with nothing to save', () => {
    for (const [flow, choice] of [
      [flowOf(NO_COVER), 'default'],
      [flowOf(crop), 'photo'],
      [berry, 'colour'],
    ] as const) {
      expect(flow.choice).toBe(choice);
      expect(partChanged(flow)).toBe(false);
      expect(missing(flow)).toBeNull();
    }
    expect(berry.swatch).toBe('berry');
  });

  it('can be saved only once a swatch is chosen, and only when it is another', () => {
    const open = chose(flowOf(NO_COVER), 'colour');
    expect(missing(open)).toBe('swatch');
    expect(partChanged(open)).toBe(false);
    expect(partChanged(coloured(open, 'forest'))).toBe(true);
    expect(partChanged(coloured(berry, 'berry'))).toBe(false);
    expect(partChanged(coloured(berry, 'cobalt'))).toBe(true);
  });

  it('takes the photo, its description and its switch away once it is saved', () => {
    const over = coloured(flowOf(sharedCard), 'violet');
    expect(takesPhoto(over)).toBe('colour');
    expect(guestWarning(over)).toBe('colour');
    expect(went(over).saved).toEqual({
      ...NO_COVER,
      cover: { kind: 'colour', swatch: 'violet' },
    });
  });

  it('goes back to the saved photo when another choice was only looked at', () => {
    const looked = chose(coloured(chose(flowOf(crop), 'default'), 'berry'), 'photo');
    expect(shownCover(looked)).toEqual(crop.cover);
    expect(partChanged(looked)).toBe(false);
  });

  it('keeps the colour in the frame until a photo is in, which the save then needs', () => {
    const photo = chose(berry, 'photo');
    expect(shownCover(photo)).toEqual(berry.saved.cover);
    expect(missing(photo)).toBe('photo');
    expect(partChanged(photo)).toBe(false);
    const sent = done(picked(photo, 'wide'));
    const back = uploadAnswered(sent, sent.attempts, 'uploaded');
    expect(missing(back)).toBeNull();
    expect(partChanged(back)).toBe(true);
  });

  it('keeps the earlier cover when the save is refused or the edit is left', () => {
    const out = save(coloured(flowOf(crop), 'terracotta'));
    const refused = saveAnswered(out, out.saving ?? -1, false);
    expect(refused).toMatchObject({ saved: crop, swatch: 'terracotta', line: 'notSaved' });
    expect(reopened(partCancelled(refused))).toMatchObject({ saved: crop, choice: 'photo' });
  });

  it('brings the event’s own cover back with Default', () => {
    expect(went(chose(berry, 'default')).saved).toEqual(NO_COVER);
  });
});

describe('the states and their links', () => {
  it('starts every state as its board draws it', () => {
    expect(STATE_ORDER).toHaveLength(37);
    expect(STATES.moved.flow.editor?.framing).toEqual(MOVED);
    expect(STATES.sending.flow.editor?.sending).toBe(1);
    expect(STATES.leaving.flow.editor?.asking).toBe(true);
    expect(STATES.unopened.flow.line).toBe('notOpened');
    expect(STATES.unprepared.flow.editor?.line).toBe('notPrepared');
    expect(STATES.notSaved.flow).toMatchObject({ line: 'notSaved', uploads: 1, saves: 1 });
    expect(isDraft(STATES.removed.flow)).toBe(true);
    expect(blurLine(PHOTOS.wide, STATES.far.flow.editor?.framing.zoom ?? 1)).toBe('zoom');
    expect(blurLine(PHOTOS.square, 1)).toBe('small');
    expect(saysWhatGuestsLose(STATES.cardNotSaved.flow)).toBe(true);
  });

  it('says what guests lose when a card they can open is removed, before Save and after one that failed', () => {
    expect(saysWhatGuestsLose(STATES.cardRemoved.flow)).toBe(true);
    expect(STATES.cardRemovedNotSaved.flow.line).toBe('notSaved');
    expect(saysWhatGuestsLose(STATES.cardRemovedNotSaved.flow)).toBe(true);
    expect(saysWhatGuestsLose(STATES.removed.flow)).toBe(false);

    const { flow } = STATES.cardRemoved;
    const unshared = { ...flow, saved: { ...flow.saved, guestsCanOpen: false } };
    expect(saysWhatGuestsLose(unshared)).toBe(false);
    expect(isDraft(unshared)).toBe(true);
  });

  it('retries a state’s failed save with the upload it already has', () => {
    for (const state of ['notSaved', 'firstNotSaved', 'cardNotSaved'] as const) {
      const went = savedOnce(STATES[state].flow);

      expect(went.uploads).toBe(1);
      expect(went.saves).toBe(2);
      expect(went.closed).toBe('saved');
    }
  });

  it('reads a state, its scroll, its photo and its failures from the link', () => {
    expect(coverStateOf('stale')).toBe('stale');
    expect(coverStateOf('nonsense')).toBe('default');
    expect(coverStateOf(undefined)).toBe('default');
    expect(opensAtEnd('end')).toBe(true);
    expect(opensAtEnd(undefined)).toBe(false);
    expect(handsOf('tiny', 'none')).toBe('tiny');
    expect(handsOf(undefined, 'small')).toBe('square');
    expect(failsOf('upload,save')).toEqual({ upload: 1, save: 1 });
    expect(failsOf(undefined)).toEqual({});
    expect(startOf('none', { save: 1 }).fails.save).toBe(1);
    expect(coverHref('cardNotSaved', { atEnd: true })).toBe(
      '/demo/cover-editor?state=cardNotSaved&at=end',
    );
    expect(coverHref('none', { hands: 'tiny', fails: ['upload'] })).toBe(
      '/demo/cover-editor?state=none&photo=tiny&fails=upload',
    );
  });
});
