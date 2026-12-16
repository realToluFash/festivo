export function measureSaveBar(form: HTMLFormElement | null, bar: HTMLDivElement | null) {
  if (form == null || bar == null) return 0;
  const height = bar.offsetHeight;
  form.style.setProperty('--mcostBar', `${height}px`);

  return height;
}

export function observeSaveBar(form: HTMLFormElement, bar: HTMLDivElement) {
  let height = measureSaveBar(form, bar);
  if (typeof ResizeObserver === 'undefined') return undefined;

  const observer = new ResizeObserver(() => {
    const previousHeight = height;
    height = measureSaveBar(form, bar);
    const growth = height - previousHeight;
    if (previousHeight === 0 || growth <= 0) return;

    const field = form.ownerDocument.activeElement?.closest('.mcost-field');
    if (field == null || !form.contains(field)) return;
    const barTop = bar.getBoundingClientRect().top;
    const fieldBottom = field.getBoundingClientRect().bottom;
    if (fieldBottom > barTop && fieldBottom <= barTop + growth) {
      field.scrollIntoView?.({ block: 'nearest' });
    }
  });
  observer.observe(bar);

  return () => observer.disconnect();
}
