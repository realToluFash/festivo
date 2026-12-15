import { describe, expect, it } from 'vitest';

import { wholeSize } from '../undoDock/undoDockRules.ts';
import {
  REQUESTS_TITLE_SIZE,
  TABLE_2_REQUESTS,
  addRequestIn,
  floorRequestsOf,
  openWordsIn,
  requestKindIn,
  requestsTitleIn,
} from './floorRequests.ts';

// Instrument Sans Bold's "Demandes" is 369.7 wide at AX5 (20 × 3.571) and "Requests" 320.2; the iPhone 17 Pro's Requests line is 344.
const PHONE_LINE = 344;
const AX5 = 3.571;

describe('?requests=', () => {
  it('draws two open, none open, or no Requests part', () => {
    expect(floorRequestsOf('2')).toBe(2);
    expect(floorRequestsOf('0')).toBe(0);
    expect(floorRequestsOf(undefined)).toBeNull();
    expect(floorRequestsOf('7')).toBeNull();
  });
});

describe('the Requests words', () => {
  it('are the product’s own, in English and in French', () => {
    expect(requestsTitleIn('en')).toBe('Requests');
    expect(requestsTitleIn('fr')).toBe('Demandes');
    expect(addRequestIn('fr')).toBe('Ajouter une demande');
    expect(openWordsIn(2, 'en')).toBe('2 open');
    expect(openWordsIn(2, 'fr')).toBe('2 ouvertes');
    expect(openWordsIn(0, 'fr')).toBe('0 ouverte');
  });

  it('name a seat when the request has one', () => {
    expect(requestKindIn(TABLE_2_REQUESTS[0]!, 'en')).toBe('Something for the table');
    expect(requestKindIn(TABLE_2_REQUESTS[1]!, 'fr')).toBe('Autre · place 3');
  });
});

describe('the heading at AX5 on an iPhone', () => {
  it('keeps Requests at the full size, whole', () => {
    expect(wholeSize(REQUESTS_TITLE_SIZE, AX5, 320.2, PHONE_LINE)).toBeCloseTo(71.42, 1);
  });

  it('steps Demandes down to 66 rather than breaking it, never under 20', () => {
    expect(wholeSize(REQUESTS_TITLE_SIZE, AX5, 370, PHONE_LINE)).toBe(66);
    expect(wholeSize(REQUESTS_TITLE_SIZE, AX5, 2000, PHONE_LINE)).toBe(REQUESTS_TITLE_SIZE);
  });
});
