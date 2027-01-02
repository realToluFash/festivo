// Runs the page's own script in jsdom against the settings a machine sent, and prints what
// the form held and sent for each case as JSON. Usage: node settings_form.js <page> <settings.json>
import fs from 'node:fs';
import { JSDOM } from 'jsdom';

const [page, plain, codexDefaults] = process.argv.slice(2);
let file = plain;
const data = () => JSON.parse(fs.readFileSync(file, 'utf8'));

function open(where) {
  const dom = new JSDOM(fs.readFileSync(page, 'utf8'), {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url: 'http://127.0.0.1:8765/',
    beforeParse(window) {
      window.fetch = () => new Promise(() => {});
      window.HTMLDialogElement.prototype.showModal = function () {
        this.open = true;
      };
      window.HTMLDialogElement.prototype.close = function () {
        this.open = false;
      };
    },
  });
  const { window } = dom;
  window.eval('controlsOn = true');
  window.eval(
    `settingsOpen = { m: '', where: ${JSON.stringify(where)}, data: ${JSON.stringify(data())}, fresh: true }; drawSettings();`,
  );
  const form = () => window.document.querySelector('#settings-form');
  const field = (key) => form().querySelector(`[data-field="${key}"]`);
  return {
    window,
    field,
    has: (key) => !!field(key) && field(key).type !== 'hidden',
    value: (key) => field(key).value,
    labels: () => [...form().querySelectorAll('select, input')].map((i) => i.dataset.field),
    options: (key) => [...field(key).options].map((o) => o.value),
    set(key, value) {
      const input = field(key);
      input.value = value;
      input.dispatchEvent(new window.Event('change', { bubbles: true }));
    },
    changes: () => window.eval('settingsChanges(settingsOpen)'),
    focused: () =>
      window.document.activeElement.dataset.field || window.document.activeElement.tagName,
    badNumber(key) {
      const input = field(key);
      Object.defineProperty(input, 'validity', { value: { badInput: true }, configurable: true });
      input.value = '';
    },
    shown: () => window.document.querySelector('.control-said.fail')?.textContent || null,
  };
}

const out = {};

let f = open('pm');
f.set('runtime', 'codex');
out.codexHidesBudget = {
  budget: f.has('maxBudgetUsd'),
  models: f.options('model').filter(Boolean),
  changes: f.changes().here,
};
f.set('runtime', 'claude');
out.backOnClaude = {
  budget: f.value('maxBudgetUsd'),
  runtime: f.value('runtime'),
  changes: f.changes().here,
};
f.set('runtime', '');
out.backToDefaults = { budget: f.value('maxBudgetUsd'), changes: f.changes().here };

f = open('pm');
f.set('runtime', 'codex');
out.codexSaveClearsBudget = f.changes().here;

f = open('pm');
f.badNumber('workers');
f.set('model', 'claude-sonnet-5-5');
out.badNumberAfterRedraw = { workers: f.value('workers'), changes: f.changes().here };

f = open('defaults');
f.set('runtime', 'codex');
f.set('runtime', '');
out.defaultsCleared = {
  models: f.options('model'),
  model: f.value('model'),
  budget: f.has('maxBudgetUsd'),
  changes: f.changes().here,
};

f = open('pm');
f.set('runtime', 'codex');
out.pmOnCodex = {
  runtime: f.value('runtime'),
  model: f.value('model'),
  account: f.has('codexHome'),
  claudeAccount: f.has('claudeConfigDir'),
};

f = open('pm');
out.pmOnClaude = { codexHome: f.has('codexHome'), claudeAccount: f.has('claudeConfigDir') };

f = open('pm');
const limit = { onClaude: f.has('compactTokens') };
f.set('runtime', 'codex');
limit.onCodex = f.has('compactTokens');
f.field('compactTokens').value = '120000';
limit.changes = f.changes().here;
file = codexDefaults;
f = open('cd');
limit.held = f.value('compactTokens');
f.set('runtime', 'claude');
limit.leaving = f.changes().here;
file = plain;
out.limit = limit;

f = open('defaults');
out.defaultsAllOnClaude = {
  codexHome: f.has('codexHome'),
  claudeAccount: f.has('claudeConfigDir'),
};

f = open('ux');
out.uxBarred =
  f.window.document.querySelector('[data-field="runtime"] option[disabled]')?.textContent || null;

f = open('qa3');
f.set('runtime', 'codex');
out.boardRole = f.shown();

f = open('pm');
f.set('model', 'claude-sonnet-5-5');
out.focusKept = f.focused();

file = codexDefaults;
f = open('defaults');
out.defaultsOnCodex = {
  model: f.value('model'),
  claudeAccount: f.has('claudeConfigDir'),
  budget: f.has('maxBudgetUsd'),
};
f.set('runtime', '');
out.defaultsRunsOnCleared = {
  model: f.value('model'),
  effort: f.value('effort'),
  claudeAccount: f.has('claudeConfigDir'),
  budget: f.has('maxBudgetUsd'),
  changes: f.changes().here,
};
f = open('pm');
f.set('runtime', 'claude');
out.roleLeavesInheritedCodex = {
  model: f.value('model'),
  effort: f.value('effort'),
  inbox: f.value('inboxEffort'),
};

process.stdout.write(JSON.stringify(out));
process.exit(0);
