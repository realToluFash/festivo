import type { KeyboardEvent } from 'react';

const TYPED_INPUTS = new Set([
  'text',
  'email',
  'tel',
  'number',
  'password',
  'search',
  'url',
  'date',
  'time',
  'datetime-local',
  'month',
  'week',
]);

export function entersVerb(event: KeyboardEvent<HTMLElement>): boolean {
  const target = event.target;

  if (event.key !== 'Enter' || event.defaultPrevented || event.nativeEvent.isComposing)
    return false;
  if (event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return false;
  if (!(target instanceof HTMLInputElement) || !TYPED_INPUTS.has(target.type)) return false;

  return target.getAttribute('aria-expanded') !== 'true';
}
