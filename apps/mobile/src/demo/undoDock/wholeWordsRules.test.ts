import { describe, expect, it } from 'vitest';

import { fitWidest } from '../../layout/textSize.ts';

import {
  FLAG_SIZE,
  flagIn,
  flagRoom,
  flaggedTitleIn,
  seatLabelIn,
  seatNumberSize,
  seatWordIn,
  seatsTitleIn,
  wholeTitleSize,
} from './wholeWordsRules.ts';

// Instrument Sans Bold's "Service" is 107.2 wide at 30; the iPhone 17 Pro's title line is 378.
const SERVICE_AT_30 = 107.2;
const PHONE_LINE = 378;

describe('the Service title', () => {
  it('draws at 30 at the default size, as on main', () => {
    expect(wholeTitleSize(1, SERVICE_AT_30, PHONE_LINE)).toBe(30);
  });

  it('takes iOS Title 1 at the accessibility sizes, whole on one line', () => {
    expect(wholeTitleSize(1.786, (SERVICE_AT_30 * 38) / 30, PHONE_LINE)).toBe(38);
    expect(wholeTitleSize(3.571, (SERVICE_AT_30 * 43) / 30, PHONE_LINE)).toBe(43);
    expect(wholeTitleSize(2, (SERVICE_AT_30 * 43) / 30, PHONE_LINE)).toBe(43);
  });

  it('steps down until its widest word fits, never under 30', () => {
    expect(wholeTitleSize(3.571, 172, 160)).toBe(40);
    expect(wholeTitleSize(3.571, 900, 160)).toBe(30);
  });

  it('keeps its start until its line is known', () => {
    expect(wholeTitleSize(3.571, 0, PHONE_LINE)).toBe(43);
    expect(wholeTitleSize(3.571, 400, 0)).toBe(43);
  });
});

describe('a seat', () => {
  it('keeps its number inside its disc', () => {
    expect(seatNumberSize(1)).toBe(15);
    expect(seatNumberSize(3.571)).toBe(18);
  });

  it('reads in French with ?lang=fr', () => {
    expect(seatWordIn('To serve', 'fr')).toBe('À servir');
    expect(seatWordIn('Waiting on the kitchen', 'fr')).toBe('En attente de la cuisine');
    expect(seatWordIn('To serve', 'en')).toBe('To serve');
    expect(seatLabelIn(4, 'fr')).toBe('Place 4');
    expect(seatLabelIn(4, 'en')).toBe('Seat 4');
    expect(seatsTitleIn('fr')).toBe('Places');
  });
});

describe('a flagged guest (sc-136118)', () => {
  it('reads in French with ?lang=fr', () => {
    expect(flaggedTitleIn('fr')).toBe('Invités signalés');
    expect(flaggedTitleIn('en')).toBe('Flagged guests');
    expect(flagIn('Peanut allergy', 'fr')).toBe('Allergie à l’arachide');
    expect(flagIn('Peanut allergy', 'en')).toBe('Peanut allergy');
  });
});

describe('a flag line’s room (sc-142320, sc-146172)', () => {
  it('is the line less main’s 13 pt mark and its 4 pt gap, in whole pixels less one', () => {
    expect(flagRoom(222, 'ios', 2)).toBe(204.5);
    expect(flagRoom(892, 'ios', 3)).toBeCloseTo(874.6667, 4);
    expect(flagRoom(10, 'ios', 2)).toBe(0);
  });

  it('is cut to whole pixels on Android too, where the product leaves the cut to useWholeWords', () => {
    expect(flagRoom(241, 'android', 2.625)).toBeCloseTo(223.619, 3);
    expect(flagRoom(241, 'android', 2)).toBe(flagRoom(241, 'ios', 2));
  });

  it('steps Allergie aux mollusques down past 41 on the iPad Pro 13 upright at AX5, where mollusques measured 223.8 in 224', () => {
    expect(fitWidest(FLAG_SIZE, 49.994, 273, 224)).toBe(41);
    expect(fitWidest(FLAG_SIZE, 49.994, 273, flagRoom(241, 'ios', 2))).toBe(40);
  });

  it('leaves a flag whose widest word has a pixel to spare at the size it draws', () => {
    expect(fitWidest(FLAG_SIZE, 49.994, 223, flagRoom(241, 'ios', 2))).toBe(49.994);
  });
});
