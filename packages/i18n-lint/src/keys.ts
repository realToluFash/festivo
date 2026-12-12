/** A key missing from all four catalogues passes parity and renders its own path (sc-11036). */
import ts from 'typescript';

import { keysOf, pluralForm, type Catalogue } from './catalogues.ts';

export interface KeyUse {
  line: number;
  key: string;
}

/** Every `t('…')` and `i18n.t('…')` whose key is written as a literal. */
export function findKeys(fileName: string, source: string): KeyUse[] {
  const file = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.ESNext,
    true,
    fileName.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const uses: KeyUse[] = [];

  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && isTranslator(node.expression)) {
      const [first] = node.arguments;

      for (const literal of first == null ? [] : literalsOf(first)) {
        uses.push({
          line: file.getLineAndCharacterOfPosition(literal.getStart(file)).line + 1,
          key: literal.text,
        });
      }
    }

    ts.forEachChild(node, visit);
  };

  ts.forEachChild(file, visit);

  return uses;
}

function literalsOf(node: ts.Expression): ts.StringLiteralLike[] {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [node];
  if (ts.isParenthesizedExpression(node)) return literalsOf(node.expression);
  if (ts.isConditionalExpression(node)) {
    return [...literalsOf(node.whenTrue), ...literalsOf(node.whenFalse)];
  }

  return [];
}

function isTranslator(callee: ts.Expression): boolean {
  if (ts.isIdentifier(callee)) return callee.text === 't';

  return ts.isPropertyAccessExpression(callee) && callee.name.text === 't';
}

/** The test for one catalogue, its keys and plural bases gathered once, not on every use. */
export function resolver(catalogue: Catalogue | readonly string[]): (key: string) => boolean {
  const keys = Array.isArray(catalogue) ? catalogue : keysOf(catalogue);
  const known = new Set<string>();

  for (const each of keys) {
    known.add(each);

    const form = pluralForm(each);
    if (form != null) known.add(form.base);
  }

  return (key) => known.has(key);
}

/** A message or the base of a plural family; a branch renders as an object, not a string. */
export function resolves(catalogue: Catalogue | readonly string[], key: string): boolean {
  return resolver(catalogue)(key);
}
