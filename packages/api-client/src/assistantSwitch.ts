/** Data and control › Assistant (sc-3991): whether the organisation's data may go to an AI model, on every plan. */
export interface AssistantSwitch {
  on: boolean;
  /** The caller is an Owner, the only one who changes it. */
  ownerChanges: boolean;
}

export function asAssistantSwitch(raw: unknown): AssistantSwitch | null {
  if (typeof raw !== 'object' || raw == null) return null;
  const { on, ownerChanges } = raw as Record<string, unknown>;

  return typeof on === 'boolean' && typeof ownerChanges === 'boolean' ? { on, ownerChanges } : null;
}
