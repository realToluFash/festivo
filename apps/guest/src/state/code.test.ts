import { describe, expect, it } from 'vitest';

import { readCode } from './code.ts';

describe('readCode', () => {
  it('drops a pasted code’s spaces and dashes', () => {
    expect(readCode('482 713', '')).toEqual({ code: '482713', over: false });
    expect(readCode('482-713', '')).toEqual({ code: '482713', over: false });
  });

  it('puts the field back to six digits when more are typed', () => {
    expect(readCode('4827139', '')).toEqual({ code: '482713', over: true });
  });

  it('starts a new code with the first digit typed after a refused one', () => {
    expect(readCode('3069144', '306914')).toEqual({ code: '4', over: true });
  });

  it('starts a new code wherever the hidden caret put the digit', () => {
    expect(readCode('4306914', '306914')).toEqual({ code: '4', over: true });
    expect(readCode('3067914', '306914')).toEqual({ code: '7', over: true });
  });

  it('keeps digits typed before the field was put back', () => {
    expect(readCode('30691448', '306914')).toEqual({ code: '48', over: true });
    expect(readCode('48306914', '306914')).toEqual({ code: '48', over: true });
  });

  it('takes a whole code pasted after a refused one', () => {
    expect(readCode('306914482 713', '306914')).toEqual({ code: '482713', over: true });
  });

  it('puts the field back when it ends in a space or dash the boxes do not show', () => {
    expect(readCode('306914 ', '')).toEqual({ code: '306914', over: true });
    expect(readCode('482-', '')).toEqual({ code: '482', over: true });
  });

  it('lets a refused code be corrected a digit at a time', () => {
    expect(readCode('30691', '306914')).toEqual({ code: '30691', over: false });
    expect(readCode('306917', '306914')).toEqual({ code: '306917', over: false });
  });
});
