export type ShareByRefusal = 'empty' | 'afterEvent' | 'past';

/** Share by is a day from today up to the day before the event, both in the event's zone (pm, #5094, 20 Oct); the API refuses the same. */
export function shareByRefusal(
  typed: string,
  today: string,
  eventDay: string,
): ShareByRefusal | null {
  if (typed === '') return 'empty';
  if (typed >= eventDay) return 'afterEvent';
  if (typed < today) return 'past';

  return null;
}
