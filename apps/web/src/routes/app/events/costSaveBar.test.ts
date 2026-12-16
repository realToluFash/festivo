import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { observeSaveBar } from './costSaveBar.ts';

describe('observeSaveBar', () => {
  let form: HTMLFormElement;
  let bar: HTMLDivElement;
  let field: HTMLDivElement;
  let error: HTMLDivElement;
  let stopObserving: (() => void) | undefined;

  beforeEach(() => {
    form = document.createElement('form');
    bar = document.createElement('div');
    field = document.createElement('div');
    field.className = 'mcost-field';
    error = document.createElement('div');
    error.className = 'mcost-error';
    const input = document.createElement('input');
    field.append(input, error);
    form.append(field, bar);
    document.body.append(form);
    input.focus();
  });

  afterEach(() => {
    stopObserving?.();
    stopObserving = undefined;
    form.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('reveals the refusal when late font layout leaves the focused field crossing the bar', async () => {
    vi.stubGlobal('ResizeObserver', undefined);
    const ready = Promise.resolve(document.fonts);
    vi.spyOn(document.fonts, 'ready', 'get').mockReturnValue(ready);
    vi.spyOn(bar, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 122, 320, 78));
    const fieldBounds = vi
      .spyOn(field, 'getBoundingClientRect')
      .mockReturnValue(new DOMRect(0, 60, 288, 52));
    const scroll = vi.spyOn(error, 'scrollIntoView');

    stopObserving = observeSaveBar(form, bar);
    expect(scroll).not.toHaveBeenCalled();
    fieldBounds.mockReturnValue(new DOMRect(0, 60, 288, 80));
    await ready;

    expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' });
  });

  it('reveals the refusal with the updated inset when the bar shrinks', () => {
    const createObserver = vi
      .fn<(resize: () => void) => Pick<ResizeObserver, 'observe' | 'disconnect'>>()
      .mockImplementation(function () {
        return { observe: vi.fn(), disconnect: vi.fn() };
      });
    vi.stubGlobal('ResizeObserver', createObserver);
    const height = vi.spyOn(bar, 'offsetHeight', 'get').mockReturnValue(118);
    const barBounds = vi
      .spyOn(bar, 'getBoundingClientRect')
      .mockReturnValue(new DOMRect(0, 82, 320, 118));
    vi.spyOn(field, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 100, 288, 50));
    const scroll = vi.spyOn(error, 'scrollIntoView').mockImplementation(() => {
      expect(form.style.getPropertyValue('--mcostBar')).toBe('78px');
    });

    stopObserving = observeSaveBar(form, bar);
    const resize = createObserver.mock.calls[0]?.[0];
    if (resize == null) throw new Error('Expected Save costs to be observed');
    expect(scroll).not.toHaveBeenCalled();
    height.mockReturnValue(78);
    barBounds.mockReturnValue(new DOMRect(0, 122, 320, 78));
    resize();

    expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' });
  });
});
