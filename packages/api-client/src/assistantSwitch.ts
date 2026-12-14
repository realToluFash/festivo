/** Data and control › Assistant (sc-3991): whether the organisation's data may go to an AI model, on every plan. */
export interface AssistantSwitch {
  /** The owner's saved choice, kept whatever the country. */
  on: boolean;
  /** The caller is an Owner, the only one who changes it. */
  ownerChanges: boolean;
  /** The organisation's country when Anthropic does not serve it (sc-159250): the assistant is off whatever `on` says, and nobody can change it. */
  notOfferedIn: string | null;
}

export function asAssistantSwitch(raw: unknown): AssistantSwitch | null {
  if (typeof raw !== 'object' || raw == null) return null;
  const { on, ownerChanges, notOfferedIn = null } = raw as Record<string, unknown>;
  if (notOfferedIn !== null && typeof notOfferedIn !== 'string') return null;

  return typeof on === 'boolean' && typeof ownerChanges === 'boolean'
    ? { on, ownerChanges, notOfferedIn }
    : null;
}
