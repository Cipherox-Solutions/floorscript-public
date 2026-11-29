/** A word or "quoted label" with its exact place in the source, so the plan can rewrite it. */
export interface Token {
  readonly text: string;
  readonly quoted: boolean;
  /** A label whose closing quote is missing: it swallowed the rest of the line. */
  readonly unclosed?: boolean;
  readonly line: number;
  readonly start: number;
  readonly end: number;
}

/** One line `keyword "label" args…` and the lines indented under it. */
export interface Statement {
  readonly keyword: string;
  readonly keywordToken: Token;
  readonly line: number;
  /** Last line of this statement's block, nested lines included. */
  lastLine: number;
  readonly indentWidth: number;
  readonly label: string | null;
  readonly labelToken: Token | null;
  readonly args: readonly Token[];
  readonly children: Statement[];
}

export interface SourceTree {
  readonly statements: Statement[];
  /** The line of a /* comment that is never closed. */
  readonly unclosedComment: number | null;
}

export interface CommentSpan { readonly start: number; readonly end: number }

/**
 * The comments on a line: // or # to its end, and /* … *\/ which may run over lines (`open` says one is running
 * on from the line before; the result says whether one runs on). A quote opens a label only at token start, so
 * 12'6" stays a length, and nothing inside a label is a comment.
 */
export function commentSpans(line: string, open: boolean): { readonly spans: readonly CommentSpan[]; readonly open: boolean } {
  const spans: CommentSpan[] = [];
  let index = 0, inLabel = false;
  if (open) {
    const close = line.indexOf('*/');
    if (close < 0) return { spans: [{ start: 0, end: line.length }], open: true };
    index = close + 2;
    spans.push({ start: 0, end: index });
  }
  for (; index < line.length; index++) {
    const char = line[index];
    if (char === '"') {
      if (inLabel) inLabel = false;
      else if (index === 0 || /\s/.test(line[index - 1] ?? '')) inLabel = true;
    } else if (inLabel) continue;
    else if (char === '#' || line.startsWith('//', index)) { spans.push({ start: index, end: line.length }); break; }
    else if (line.startsWith('/*', index)) {
      const close = line.indexOf('*/', index + 2);
      if (close < 0) return { spans: [...spans, { start: index, end: line.length }], open: true };
      spans.push({ start: index, end: close + 2 });
      index = close + 1;
    }
  }
  return { spans, open: false };
}

/** The line with its comments turned to spaces, so the words keep their columns. */
export const blankOut = (line: string, spans: readonly CommentSpan[]): string =>
  spans.reduce((text, { start, end }) => text.slice(0, start) + ' '.repeat(end - start) + text.slice(end), line);

const TAB_WIDTH = 2;
const BULLET = /^[*\-•]\s+/;

export function parseSource(source: string): SourceTree {
  const lines = source.split('\n');
  const root: Statement[] = [];
  const stack: Statement[] = [];
  // A block comment begun after a statement belongs to it: lines added under the statement go after the comment.
  let open = false, openedAt = 0, holders: Statement[] = [];
  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const raw = (lines[lineIndex] ?? '').replace(/\r$/, '');
    const found = commentSpans(raw, open), code = blankOut(raw, found.spans), inside = open;
    if (inside && !found.open) { for (const holder of holders) holder.lastLine = Math.max(holder.lastLine, lineIndex); holders = []; }
    if (!inside && found.open) { openedAt = lineIndex; holders = []; }
    open = found.open;
    if (!code.trim()) continue;
    // Indentation is what precedes the line's first character, a comment included.
    const lead = inside ? code : raw;
    let position = 0, indentWidth = 0;
    while (position < lead.length && (lead[position] === ' ' || lead[position] === '\t')) {
      indentWidth += lead[position] === '\t' ? TAB_WIDTH : 1;
      position++;
    }
    while (code[position] === ' ' || code[position] === '\t') position++;
    const bullet = BULLET.exec(code.slice(position));
    if (bullet) { indentWidth += bullet[0].length; position += bullet[0].length; }

    const tokens: Token[] = [];
    const wordOrLabel = /"([^"]*)"?|\S+/g;
    wordOrLabel.lastIndex = position;
    for (let match = wordOrLabel.exec(code); match; match = wordOrLabel.exec(code)) {
      const quoted = match[0].startsWith('"');
      const unclosed = quoted && (match[0].length < 2 || !match[0].endsWith('"'));
      tokens.push({ text: quoted ? (match[1] ?? '') : match[0], quoted, unclosed, line: lineIndex, start: match.index, end: match.index + match[0].length });
    }
    const [keywordToken, ...rest] = tokens;
    if (!keywordToken) continue;
    const labelToken = rest.find(token => token.quoted) ?? null;
    const statement: Statement = {
      keyword: keywordToken.text.toLowerCase(), keywordToken, line: lineIndex, lastLine: lineIndex, indentWidth,
      label: labelToken ? labelToken.text : null, labelToken, args: rest.filter(token => token !== labelToken), children: [],
    };
    while (stack.length && (stack[stack.length - 1]?.indentWidth ?? -1) >= indentWidth) stack.pop();
    const parent = stack[stack.length - 1];
    (parent ? parent.children : root).push(statement);
    stack.push(statement);
    for (const each of stack) each.lastLine = lineIndex;
    if (found.open) holders = [...stack];
  }
  return { statements: root, unclosedComment: open ? openedAt : null };
}
