/**
 * Beautify: two spaces per level, one space between words, one blank line at most. Comments stay on their
 * lines; a block comment keeps its own shape, moved with its first line.
 */
import { blankOut, commentSpans, parseSource, type Statement } from './parse.ts';

const INDENT = 2;
const BULLET = /^[*\-•](?=\s)/;
const leadingOf = (line: string): number => line.length - line.trimStart().length;

/** What the plan says, regardless of spacing: used to prove beautifying changed only that. */
const meaningOf = (statements: readonly Statement[]): string =>
  JSON.stringify(statements, (key, value: unknown) => (['line', 'lastLine', 'start', 'end', 'indentWidth'].includes(key) ? undefined : value));

export function beautify(source: string): string {
  const tree = parseSource(source);
  const depths = new Map<number, number>();
  const walk = (statements: readonly Statement[], depth: number): void => {
    for (const statement of statements) { depths.set(statement.line, depth); walk(statement.children, depth + 1); }
  };
  walk(tree.statements, 0);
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
    const parts = [...words, ...found.spans.map(span => ({ at: span.start, text: raw.slice(span.start, span.end).trimEnd(), comment: true }))].sort((a, b) => a.at - b.at);
    const lastWord = Math.max(...words.map(word => word.at));
    const text = parts.map((part, i) => (i === 0 ? '' : part.comment && part.at > lastWord ? '  ' : ' ') + part.text).join('');
    // A bullet counts as indentation, so it takes its two columns out of the line's own.
    const bullet = bulleted && depth > 0 ? '- ' : '';
    out.push(' '.repeat(depth * INDENT - bullet.length) + bullet + text);
  });
  while (out[out.length - 1] === '') out.pop();
  const result = out.join('\n') + (out.length ? '\n' : '');
  if (meaningOf(parseSource(result).statements) !== meaningOf(tree.statements)) throw new Error('Beautify would change what the plan says, so nothing was changed.');
  return result;
}
