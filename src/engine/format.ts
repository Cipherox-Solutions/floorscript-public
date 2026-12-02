/**
 * Beautify: two spaces per level, one space between words, one blank line at most. Comments stay on their
 * lines; a block comment keeps its own shape, moved with its first line.
 */
import { blankOut, commentSpans, parseSource, type Statement } from './parse.ts';
import { DOCUMENT_SPEC, attributeOf, findProp, keywordSpec, valuesSpec, type KeywordSpec } from './schema.ts';

const INDENT = 2;
const BULLET = /^[*\-•](?=\s)/;
const leadingOf = (line: string): number => line.length - line.trimStart().length;

/** What the plan says, regardless of spacing: used to prove beautifying changed only that. */
const meaningOf = (statements: readonly Statement[]): string =>
  JSON.stringify(statements, (key, value: unknown) => (['line', 'lastLine', 'start', 'end', 'indentWidth', 'mark'].includes(key) ? undefined : value));

/** The lines that set attributes, and so start with `.`: an option of the line above, or a value of that option. */
export function attributeLines(statements: readonly Statement[], parent: KeywordSpec = DOCUMENT_SPEC, found = new Set<number>()): Set<number> {
  for (const statement of statements) {
    const prop = parent === DOCUMENT_SPEC ? undefined : attributeOf(parent, statement.keyword, !!statement.mark, statement.args[0]?.text);
    if (prop) {
      found.add(statement.line);
      const inner = valuesSpec(prop);
      for (const value of statement.children) if (findProp(inner, value.keyword)) found.add(value.line);
      continue;
    }
    // A rules block's subjects (stair, door, bed…) share names with plan keywords but take no attributes.
    const spec = statement.keyword === 'rules' ? undefined : keywordSpec(statement.keyword);
    if (spec) attributeLines(statement.children, spec, found);
  }
  return found;
}

/** Adds the `.` to attribute lines written without it, changing nothing else. */
export function markAttributes(source: string): string {
  const tree = parseSource(source), attributes = attributeLines(tree.statements), lines = source.split('\n');
  const walk = (statements: readonly Statement[]): void => {
    for (const statement of statements) {
      if (attributes.has(statement.line) && !statement.mark) {
        const text = lines[statement.line] ?? '', at = statement.keywordToken.start;
        // A comment lined up after the code keeps its column: the two spaces come out of the gap before it.
        const comment = commentSpans(text, false).spans.find(span => span.start > at)?.start ?? -1;
        const gap = comment > 0 && text.slice(comment - 3, comment) === '   ' ? 2 : 0;
        const code = gap ? text.slice(0, comment - gap) + text.slice(comment) : text;
        lines[statement.line] = `${code.slice(0, at)}. ${code.slice(at)}`;
      }
      walk(statement.children);
    }
  };
  walk(tree.statements);
  return lines.join('\n');
}

export function beautify(source: string): string {
  const tree = parseSource(source);
  const depths = new Map<number, number>(), ruleLines = new Set<number>();
  const walk = (statements: readonly Statement[], depth: number, inRules: boolean): void => {
    for (const statement of statements) {
      depths.set(statement.line, depth);
      if (inRules) ruleLines.add(statement.line);
      walk(statement.children, depth + 1, inRules || statement.keyword === 'rules');
    }
  };
  walk(tree.statements, 0, false);
  const attributes = attributeLines(tree.statements);
  const lines = source.replace(/\r/g, '').split('\n');
  const statementLines = [...depths.keys()].sort((a, b) => a - b);

  /** A comment on its own line lines up with the code it was lined up with: below it, else above it. */
  const commentIndent = (index: number): number => {
    const next = statementLines.find(line => line > index), previous = statementLines.findLast(line => line < index);
    const matching = [next, previous].find(line => line !== undefined && leadingOf(lines[line] ?? '') === leadingOf(lines[index] ?? ''));
    return (depths.get(matching ?? next ?? previous ?? -1) ?? 0) * INDENT;
  };

  const out: string[] = [];
  let open = false, shift = 0;
  lines.forEach((raw, index) => {
    const found = commentSpans(raw, open), code = blankOut(raw, found.spans), inside = open;
    open = found.open;
    // Inside a block comment the text is the author's; it only moves as far as its first line did.
    if (inside) { out.push((shift >= 0 ? ' '.repeat(shift) + raw : raw.slice(Math.min(-shift, leadingOf(raw)))).trimEnd()); return; }
    if (!raw.trim()) { if (out.length && out[out.length - 1] !== '') out.push(''); return; }
    if (!code.trim()) {
      const indent = commentIndent(index);
      shift = indent - leadingOf(raw);
      out.push(' '.repeat(indent) + raw.trim());
      return;
    }
    shift = 0;
    const depth = depths.get(index) ?? 0;
    const words = [...code.matchAll(/"[^"]*"?|\S+/g)].map(match => ({ at: match.index, text: match[0], comment: false }));
    const bulleted = BULLET.test(code.trimStart());
    if (bulleted) words.shift();
    // An attribute line always carries its `.`, written once and followed by a space.
    if (attributes.has(index) && words[0]) {
      if (words[0].text === '.') words.shift();
      else if (words[0].text.startsWith('.')) words[0] = { ...words[0], at: words[0].at + 1, text: words[0].text.slice(1) };
      const first = words[0];
      if (first) words.unshift({ at: first.at - 1, text: '.', comment: false });
    }
    const parts = [...words, ...found.spans.map(span => ({ at: span.start, text: raw.slice(span.start, span.end).trimEnd(), comment: true }))].sort((a, b) => a.at - b.at);
    const lastWord = Math.max(...words.map(word => word.at));
    const text = parts.map((part, i) => (i === 0 ? '' : part.comment && part.at > lastWord ? '  ' : ' ') + part.text).join('');
    // A bullet counts as indentation, so it takes its two columns out of the line's own; a rule's bullet is
    // a list mark under its subject, so it sits one level in.
    const bullet = bulleted && depth > 0 ? '- ' : '';
    const indent = depth * INDENT - (ruleLines.has(index) ? 0 : bullet.length);
    out.push(' '.repeat(indent) + bullet + text);
  });
  while (out[out.length - 1] === '') out.pop();
  const result = out.join('\n') + (out.length ? '\n' : '');
  if (meaningOf(parseSource(result).statements) !== meaningOf(tree.statements)) throw new Error('Beautify would change what the plan says, so nothing was changed.');
  return result;
}
