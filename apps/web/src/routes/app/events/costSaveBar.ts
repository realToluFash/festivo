export function measureSaveBar(form: HTMLFormElement | null, bar: HTMLDivElement | null) {
  if (form == null || bar == null) return 0;
  const height = bar.offsetHeight;
  form.style.setProperty('--mcostBar', `${height}px`);

  return height;
}

export function revealCostField(field: Element) {
  field.scrollIntoView?.({ block: 'nearest' });
  const input = field.querySelector('input');
  const error = field.querySelector('.mcost-error');
  if (input == null || error == null) return;

  // At high zoom the caption can scroll away to fit the input and refusal.
  const inputIsClipped = () => input.getBoundingClientRect().top < 0;
  error.scrollIntoView?.({ block: inputIsClipped() ? 'end' : 'nearest' });
  if (inputIsClipped()) input.scrollIntoView?.({ block: 'start' });
}

export function observeSaveBar(form: HTMLFormElement, bar: HTMLDivElement) {
  let height = measureSaveBar(form, bar);
  const activeField = () => {
    const field = form.ownerDocument.activeElement?.closest('.mcost-field');
    return field != null && form.contains(field) ? field : null;
  };

  let observing = true;
  void form.ownerDocument.fonts?.ready.then(() => {
    if (!observing) return;
    const field = activeField();
    if (field?.querySelector('.mcost-error') == null) return;
    const barTop = bar.getBoundingClientRect().top;
    const { top, bottom } = field.getBoundingClientRect();
    if (top < barTop && bottom > barTop) revealCostField(field);
  });

  if (typeof ResizeObserver === 'undefined')
    return () => {
      observing = false;
    };

  const observer = new ResizeObserver(() => {
    const previousHeight = height;
    height = measureSaveBar(form, bar);
    const growth = height - previousHeight;
    if (previousHeight === 0 || growth === 0) return;

    const field = activeField();
    if (field == null) return;
    const barTop = bar.getBoundingClientRect().top;
    const { top, bottom } = field.getBoundingClientRect();
    const needsReveal =
      growth > 0 ? bottom > barTop && bottom <= barTop + growth : bottom > 0 && top < barTop;
    if (needsReveal) revealCostField(field);
  });
  observer.observe(bar);

  return () => {
    observing = false;
    observer.disconnect();
  };
}
