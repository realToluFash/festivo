/** sc-2016's English: the AC's words, sc-96's settled refusals, and the boards' proposals, placeholder English for [l10n]. */
export const TEMPLATE_LIST_WORDS = {
  title: 'Templates',
  caption: 'Rename or delete saved templates',
  costsIn: (count: number, currency: string) =>
    count === 1 ? `1 cost, in ${currency}` : `${count} costs, in ${currency}`,
  empty: 'No templates yet. Save one from a budget with Save as template.',
  leadLine:
    'You can rename or delete the templates you saved. An Owner or Admin can change the rest.',
  loading: 'Loading templates…',
  failed: 'Templates did not load. Check your connection and try again.',
  tryAgain: 'Try again',
  rename: 'Rename',
  delete: 'Delete',
  renameNamed: (name: string) => `Rename ${name}`,
  deleteNamed: (name: string) => `Delete ${name}`,
  renameTitle: 'Rename template',
  name: 'Name',
  renameLine: 'Only the name changes. Its costs and rates stay as they are.',
  notSaved: 'The template was not saved. Check your connection and try again.',
  deleteTitle: 'Delete template',
  deleteVerb: 'Delete template',
  deleting: 'Deleting…',
  deleteAsk: (name: string) =>
    `Delete the template “${name}”? Budgets already started from it keep their costs. This cannot be undone.`,
  notDeleted: 'The template was not deleted. Check your connection and try again.',
  deleted: (name: string) => `“${name}” was deleted.`,
  alreadyDeleted: 'That template was already deleted.',
  noLonger: 'You can no longer change that template.',
  eventGone: 'Nothing was changed. This event is no longer available.',
  startDeleted: 'That template was deleted, so nothing was brought across.',
} as const;
