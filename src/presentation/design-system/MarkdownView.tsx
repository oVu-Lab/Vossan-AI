import React from 'react';

/**
 * Shared Safe Markdown Renderer for Meridian AI Responses (L3 Design System).
 *
 * Security & Reliability Guarantees:
 * - Zero `dangerouslySetInnerHTML` and zero raw HTML execution.
 * - Strict URL sanitization (`http:`, `https:`, `mailto:`, and safe relative/hash paths only).
 * - Preserves original Markdown source intact (read-only rendering; never mutates stored data).
 * - Streaming-safe: gracefully renders unclosed fences, backticks, emphasis, and partial links
 *   without throwing or corrupting the final completed output.
 */

const SAFE_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

/**
 * Validates and sanitizes a Markdown link URL.
 * Returns the trimmed safe URL or `null` if the URL uses an unsafe or malformed scheme.
 */
export function sanitizeMarkdownUrl(rawUrl: string): string | null {
  if (typeof rawUrl !== 'string') return null;
  // Strip ASCII control characters and surrounding whitespace that could obfuscate schemes
  // eslint-disable-next-line no-control-regex
  const cleaned = rawUrl.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!cleaned) return null;

  // Reject protocol-relative URLs (e.g., //evil.com)
  if (cleaned.startsWith('//')) return null;

  // Allow safe in-app hash or root-relative paths
  if (cleaned.startsWith('#') || cleaned.startsWith('/')) {
    return cleaned;
  }

  // Must parse as a valid absolute URL with an allowlisted protocol
  try {
    const parsed = new URL(cleaned);
    if (!SAFE_PROTOCOLS.has(parsed.protocol)) {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

function isExternalUrl(url: string): boolean {
  return /^https?:/i.test(url);
}

/* -------------------------------------------------------------------------- */
/* Inline Markdown Tokenizer & Renderer                                       */
/* -------------------------------------------------------------------------- */

const MAX_INLINE_DEPTH = 6;

function findClosingDelimiter(text: string, fromIndex: number, delimiter: string): number {
  let idx = fromIndex;
  while (idx < text.length) {
    const found = text.indexOf(delimiter, idx);
    if (found === -1) return -1;
    // Skip escaped delimiters
    let backslashes = 0;
    for (let k = found - 1; k >= 0 && text[k] === '\\'; k -= 1) {
      backslashes += 1;
    }
    if (backslashes % 2 === 1) {
      idx = found + delimiter.length;
      continue;
    }
    return found;
  }
  return -1;
}

function isWordChar(ch: string | undefined): boolean {
  return Boolean(ch && /[A-Za-z0-9]/.test(ch));
}

function parseLinkAt(
  text: string,
  startIndex: number,
): { label: string; url: string; endIndex: number } | null {
  if (text[startIndex] !== '[') return null;

  // Find matching ']' allowing nested brackets and escaped brackets
  let bracketDepth = 0;
  let closeBracket = -1;
  for (let i = startIndex; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '\\') {
      i += 1;
      continue;
    }
    if (ch === '[') bracketDepth += 1;
    else if (ch === ']') {
      bracketDepth -= 1;
      if (bracketDepth === 0) {
        closeBracket = i;
        break;
      }
    }
  }

  if (closeBracket === -1 || text[closeBracket + 1] !== '(') return null;

  // Find matching ')' supporting balanced parentheses inside URLs (e.g. Wikipedia)
  let parenDepth = 0;
  let closeParen = -1;
  for (let i = closeBracket + 1; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '\\') {
      i += 1;
      continue;
    }
    if (ch === '(') parenDepth += 1;
    else if (ch === ')') {
      parenDepth -= 1;
      if (parenDepth === 0) {
        closeParen = i;
        break;
      }
    }
  }

  if (closeParen === -1) return null;

  const label = text.slice(startIndex + 1, closeBracket);
  let url = text.slice(closeBracket + 2, closeParen).trim();
  // Strip optional angle brackets <https://...> or title suffix: url "title"
  if (url.startsWith('<') && url.endsWith('>')) {
    url = url.slice(1, -1).trim();
  } else {
    const titleSpace = url.search(/\s+["']/);
    if (titleSpace > 0) {
      url = url.slice(0, titleSpace).trim();
    }
  }

  return { label, url, endIndex: closeParen + 1 };
}

function renderInlineNodes(text: string, keyPrefix: string, depth = 0): React.ReactNode[] {
  if (!text) return [];
  if (depth >= MAX_INLINE_DEPTH) {
    return [<React.Fragment key={`${keyPrefix}-t`}>{text}</React.Fragment>];
  }

  const nodes: React.ReactNode[] = [];
  let plainBuffer = '';
  let tokenIdx = 0;

  const flushPlain = () => {
    if (plainBuffer.length > 0) {
      nodes.push(<React.Fragment key={`${keyPrefix}-p-${tokenIdx++}`}>{plainBuffer}</React.Fragment>);
      plainBuffer = '';
    }
  };

  let i = 0;
  while (i < text.length) {
    const ch = text[i];

    // 1. Backslash escapes for Markdown punctuation
    if (ch === '\\' && i + 1 < text.length && /[\\`*_{}[\]()#+\-.!~|>]/.test(text[i + 1])) {
      plainBuffer += text[i + 1];
      i += 2;
      continue;
    }

    // 2. Inline code spans (`code` or ``code``)
    if (ch === '`') {
      let tickCount = 1;
      while (i + tickCount < text.length && text[i + tickCount] === '`') {
        tickCount += 1;
      }
      const fence = '`'.repeat(tickCount);
      const closeIdx = text.indexOf(fence, i + tickCount);
      if (closeIdx !== -1) {
        const rawCode = text.slice(i + tickCount, closeIdx);
        const normalizedCode =
          rawCode.length >= 2 && rawCode.startsWith(' ') && rawCode.endsWith(' ') && rawCode.trim().length > 0
            ? rawCode.slice(1, -1)
            : rawCode;
        flushPlain();
        nodes.push(
          <code
            key={`${keyPrefix}-c-${tokenIdx++}`}
            className="font-mono text-[0.85em] px-1.5 py-0.5 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-primary)] break-words"
          >
            {normalizedCode}
          </code>,
        );
        i = closeIdx + tickCount;
        continue;
      }
      // Unclosed backtick (e.g. during streaming): treat literally
      plainBuffer += fence;
      i += tickCount;
      continue;
    }

    // 3. Links: [label](url)
    if (ch === '[') {
      const parsedLink = parseLinkAt(text, i);
      if (parsedLink) {
        flushPlain();
        const safeUrl = sanitizeMarkdownUrl(parsedLink.url);
        const labelNodes = renderInlineNodes(parsedLink.label, `${keyPrefix}-l-${tokenIdx}`, depth + 1);
        if (safeUrl) {
          const external = isExternalUrl(safeUrl);
          nodes.push(
            <a
              key={`${keyPrefix}-a-${tokenIdx++}`}
              href={safeUrl}
              target={external ? '_blank' : undefined}
              rel={external ? 'noopener noreferrer nofollow' : undefined}
              className="text-[var(--accent-strong)] dark:text-[var(--accent-primary)] underline underline-offset-2 decoration-[var(--accent-primary)]/50 hover:decoration-[var(--accent-primary)] break-words"
            >
              {labelNodes.length > 0 ? labelNodes : safeUrl}
            </a>,
          );
        } else {
          // Unsafe URL (e.g. javascript:, data:): render label text only, never an <a> tag
          nodes.push(
            <span key={`${keyPrefix}-unsafe-${tokenIdx++}`}>
              {labelNodes.length > 0 ? labelNodes : parsedLink.label}
            </span>,
          );
        }
        i = parsedLink.endIndex;
        continue;
      }
    }

    // 4. Bold + Italic (***text*** or ___text___)
    if (
      (text.startsWith('***', i) || (text.startsWith('___', i) && !isWordChar(text[i - 1]))) &&
      text[i + 3] &&
      !/\s/.test(text[i + 3])
    ) {
      const delim = text.slice(i, i + 3);
      const closeIdx = findClosingDelimiter(text, i + 3, delim);
      if (
        closeIdx !== -1 &&
        closeIdx > i + 3 &&
        !/\s/.test(text[closeIdx - 1]) &&
        (delim === '***' || !isWordChar(text[closeIdx + 3]))
      ) {
        flushPlain();
        const inner = text.slice(i + 3, closeIdx);
        nodes.push(
          <strong key={`${keyPrefix}-bi-${tokenIdx++}`} className="font-semibold text-[var(--ink-primary)]">
            <em className="italic">{renderInlineNodes(inner, `${keyPrefix}-bi-${tokenIdx}`, depth + 1)}</em>
          </strong>,
        );
        i = closeIdx + 3;
        continue;
      }
    }

    // 5. Bold (**text** or __text__)
    if (
      (text.startsWith('**', i) || (text.startsWith('__', i) && !isWordChar(text[i - 1]))) &&
      text[i + 2] &&
      !/\s/.test(text[i + 2])
    ) {
      const delim = text.slice(i, i + 2);
      const closeIdx = findClosingDelimiter(text, i + 2, delim);
      if (
        closeIdx !== -1 &&
        closeIdx > i + 2 &&
        !/\s/.test(text[closeIdx - 1]) &&
        (delim === '**' || !isWordChar(text[closeIdx + 2]))
      ) {
        flushPlain();
        const inner = text.slice(i + 2, closeIdx);
        nodes.push(
          <strong key={`${keyPrefix}-b-${tokenIdx++}`} className="font-semibold text-[var(--ink-primary)]">
            {renderInlineNodes(inner, `${keyPrefix}-b-${tokenIdx}`, depth + 1)}
          </strong>,
        );
        i = closeIdx + 2;
        continue;
      }
    }

    // 6. Strikethrough (~~text~~)
    if (text.startsWith('~~', i) && text[i + 2] && !/\s/.test(text[i + 2])) {
      const closeIdx = findClosingDelimiter(text, i + 2, '~~');
      if (closeIdx !== -1 && closeIdx > i + 2 && !/\s/.test(text[closeIdx - 1])) {
        flushPlain();
        const inner = text.slice(i + 2, closeIdx);
        nodes.push(
          <del key={`${keyPrefix}-del-${tokenIdx++}`} className="line-through text-[var(--ink-muted)]">
            {renderInlineNodes(inner, `${keyPrefix}-del-${tokenIdx}`, depth + 1)}
          </del>,
        );
        i = closeIdx + 2;
        continue;
      }
    }

    // 7. Italic (*text* or _text_)
    if (
      (ch === '*' || (ch === '_' && !isWordChar(text[i - 1]))) &&
      text[i + 1] !== ch &&
      text[i + 1] &&
      !/\s/.test(text[i + 1])
    ) {
      const closeIdx = findClosingDelimiter(text, i + 1, ch);
      if (
        closeIdx !== -1 &&
        closeIdx > i + 1 &&
        !/\s/.test(text[closeIdx - 1]) &&
        text[closeIdx + 1] !== ch &&
        (ch === '*' || !isWordChar(text[closeIdx + 1]))
      ) {
        flushPlain();
        const inner = text.slice(i + 1, closeIdx);
        nodes.push(
          <em key={`${keyPrefix}-em-${tokenIdx++}`} className="italic">
            {renderInlineNodes(inner, `${keyPrefix}-em-${tokenIdx}`, depth + 1)}
          </em>,
        );
        i = closeIdx + 1;
        continue;
      }
    }

    plainBuffer += ch;
    i += 1;
  }

  flushPlain();
  return nodes;
}

/* -------------------------------------------------------------------------- */
/* Block Markdown Parser & Renderer                                           */
/* -------------------------------------------------------------------------- */

const FENCE_OPEN_RE = /^\s*(`{3,}|~{3,})\s*([^\s`~]*)\s*$/;
const HEADING_RE = /^\s*(#{1,6})\s+(.*?)\s*#*\s*$/;
const HR_RE = /^\s*(?:(?:\*\s*){3,}|(?:-\s*){3,}|(?:_\s*){3,})\s*$/;
const BLOCKQUOTE_RE = /^\s*>\s?(.*)$/;
const UL_ITEM_RE = /^(\s*)[-*+•]\s+(.*)$/;
const OL_ITEM_RE = /^(\s*)(\d+)[.)]\s+(.*)$/;

interface ListItemNode {
  text: string;
  continuationLines: string[];
  children: ListBlockNode[];
}

interface ListBlockNode {
  ordered: boolean;
  start: number;
  items: ListItemNode[];
}

function getIndentWidth(indentStr: string): number {
  let width = 0;
  for (const ch of indentStr) {
    width += ch === '\t' ? 2 : 1;
  }
  return width;
}

function isBlockStarter(line: string): boolean {
  return (
    FENCE_OPEN_RE.test(line) ||
    HEADING_RE.test(line) ||
    HR_RE.test(line) ||
    BLOCKQUOTE_RE.test(line) ||
    UL_ITEM_RE.test(line) ||
    OL_ITEM_RE.test(line)
  );
}

function parseList(lines: string[], startIndex: number, baseIndent: number, ordered: boolean): {
  node: ListBlockNode;
  nextIndex: number;
} {
  const firstMatch = ordered ? OL_ITEM_RE.exec(lines[startIndex]) : UL_ITEM_RE.exec(lines[startIndex]);
  const startNum = ordered && firstMatch ? Math.max(1, Number(firstMatch[2]) || 1) : 1;
  const items: ListItemNode[] = [];
  let i = startIndex;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      // Allow a single blank line between list items if the next non-blank line continues this list
      let lookahead = i + 1;
      while (lookahead < lines.length && !lines[lookahead].trim()) lookahead += 1;
      if (lookahead < lines.length) {
        const nextLine = lines[lookahead];
        const nextUl = UL_ITEM_RE.exec(nextLine);
        const nextOl = OL_ITEM_RE.exec(nextLine);
        if (
          (!ordered && nextUl && getIndentWidth(nextUl[1]) === baseIndent) ||
          (ordered && nextOl && getIndentWidth(nextOl[1]) === baseIndent)
        ) {
          i = lookahead;
          continue;
        }
      }
      break;
    }

    const ulMatch = UL_ITEM_RE.exec(line);
    const olMatch = OL_ITEM_RE.exec(line);

    if (ulMatch || olMatch) {
      const matchIndent = getIndentWidth((ulMatch ? ulMatch[1] : olMatch![1]));
      const isMatchOrdered = Boolean(olMatch);

      if (matchIndent < baseIndent) {
        break;
      }

      if (matchIndent > baseIndent) {
        // Nested sublist attached to previous item
        if (items.length === 0) break;
        const sub = parseList(lines, i, matchIndent, isMatchOrdered);
        items[items.length - 1].children.push(sub.node);
        i = sub.nextIndex;
        continue;
      }

      // Same indent level: if list kind switched (ul <-> ol), end current list
      if (isMatchOrdered !== ordered) {
        break;
      }

      const itemText = isMatchOrdered ? olMatch![3] : ulMatch![2];
      items.push({ text: itemText, continuationLines: [], children: [] });
      i += 1;
      continue;
    }

    // Indented continuation line for the current list item
    const leadingSpaces = getIndentWidth(line.match(/^(\s*)/)?.[1] ?? '');
    if (items.length > 0 && leadingSpaces > baseIndent && !isBlockStarter(line)) {
      items[items.length - 1].continuationLines.push(line.trim());
      i += 1;
      continue;
    }

    break;
  }

  return {
    node: { ordered, start: startNum, items },
    nextIndex: i,
  };
}

function renderListNode(
  list: ListBlockNode,
  key: string,
  compact: boolean,
  depth = 0,
): React.ReactNode {
  const Tag = list.ordered ? 'ol' : 'ul';
  const listStyle = list.ordered ? 'list-decimal' : depth === 0 ? 'list-disc' : 'list-[circle]';
  const spacing = compact ? 'space-y-1 my-1' : 'space-y-1.5 my-2';
  const textSize = compact ? 'text-xs' : 'text-sm';

  return (
    <Tag
      key={key}
      start={list.ordered && list.start !== 1 ? list.start : undefined}
      className={`${listStyle} pl-5 ${spacing} ${depth > 0 ? 'mt-1 mb-0' : ''}`}
    >
      {list.items.map((item, idx) => (
        <li
          key={`${key}-li-${idx}`}
          className={`${textSize} leading-relaxed text-[var(--ink-primary)] break-words`}
        >
          {renderInlineNodes(item.text, `${key}-li-${idx}-t`)}
          {item.continuationLines.map((cont, cIdx) => (
            <React.Fragment key={`${key}-li-${idx}-c-${cIdx}`}>
              <br />
              {renderInlineNodes(cont, `${key}-li-${idx}-ct-${cIdx}`)}
            </React.Fragment>
          ))}
          {item.children.map((child, childIdx) =>
            renderListNode(child, `${key}-li-${idx}-sub-${childIdx}`, compact, depth + 1),
          )}
        </li>
      ))}
    </Tag>
  );
}

function renderBlocks(
  markdown: string,
  keyPrefix: string,
  compact: boolean,
  depth = 0,
): React.ReactNode[] {
  const normalized = markdown.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const blocks: React.ReactNode[] = [];
  const textSize = compact ? 'text-xs' : 'text-sm';

  let i = 0;
  let blockIdx = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Skip blank lines
    if (!line.trim()) {
      i += 1;
      continue;
    }

    // 1. Fenced code block (``` or ~~~) — handles unclosed fences during streaming
    const fenceOpen = FENCE_OPEN_RE.exec(line);
    if (fenceOpen) {
      const fenceChar = fenceOpen[1][0];
      const fenceLen = fenceOpen[1].length;
      const language = fenceOpen[2] || '';
      const closeRe = new RegExp(`^\\s*${fenceChar === '`' ? '`' : '~'}{${fenceLen},}\\s*$`);
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !closeRe.test(lines[i])) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length && closeRe.test(lines[i])) {
        i += 1;
      }
      const codeText = codeLines.join('\n');
      const currentBlock = blockIdx++;
      blocks.push(
        <div
          key={`${keyPrefix}-code-${currentBlock}`}
          className="my-2.5 chamfer-xs border border-[var(--border-subtle)] bg-[var(--surface-elevated)] overflow-hidden"
        >
          {language && (
            <div className="px-3 py-1 border-b border-[var(--border-subtle)] bg-[var(--surface-subtle)]/70 font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
              {language}
            </div>
          )}
          <pre className="p-3 overflow-x-auto text-xs font-mono leading-relaxed text-[var(--ink-primary)]">
            <code>{codeText}</code>
          </pre>
        </div>,
      );
      continue;
    }

    // 2. Horizontal rule (---, ***, ___)
    if (HR_RE.test(line)) {
      blocks.push(
        <hr
          key={`${keyPrefix}-hr-${blockIdx++}`}
          className="my-3 border-0 border-t border-[var(--border-subtle)]"
        />,
      );
      i += 1;
      continue;
    }

    // 3. Headings (# through ######)
    const headingMatch = HEADING_RE.exec(line);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = headingMatch[2];
      const currentBlock = blockIdx++;
      const headingNodes = renderInlineNodes(headingText, `${keyPrefix}-h-${currentBlock}`);
      const headingClasses: Record<number, string> = {
        1: 'font-display text-base sm:text-lg font-bold text-[var(--ink-primary)] mt-3.5 mb-1.5 tracking-tight',
        2: 'font-display text-base font-semibold text-[var(--ink-primary)] mt-3.5 mb-1.5 tracking-tight',
        3: 'font-display text-sm font-semibold text-[var(--ink-primary)] mt-3 mb-1',
        4: 'font-display text-sm font-semibold text-[var(--ink-primary)] mt-2.5 mb-1',
        5: 'font-mono text-xs uppercase tracking-[0.08em] font-semibold text-[var(--ink-secondary)] mt-2.5 mb-1',
        6: 'font-mono text-xs uppercase tracking-[0.08em] text-[var(--ink-muted)] mt-2 mb-1',
      };
      const cls = headingClasses[level] ?? headingClasses[3];
      if (level === 1) blocks.push(<h1 key={`${keyPrefix}-h1-${currentBlock}`} className={cls}>{headingNodes}</h1>);
      else if (level === 2) blocks.push(<h2 key={`${keyPrefix}-h2-${currentBlock}`} className={cls}>{headingNodes}</h2>);
      else if (level === 3) blocks.push(<h3 key={`${keyPrefix}-h3-${currentBlock}`} className={cls}>{headingNodes}</h3>);
      else if (level === 4) blocks.push(<h4 key={`${keyPrefix}-h4-${currentBlock}`} className={cls}>{headingNodes}</h4>);
      else if (level === 5) blocks.push(<h5 key={`${keyPrefix}-h5-${currentBlock}`} className={cls}>{headingNodes}</h5>);
      else blocks.push(<h6 key={`${keyPrefix}-h6-${currentBlock}`} className={cls}>{headingNodes}</h6>);
      i += 1;
      continue;
    }

    // 4. Blockquotes (> ...)
    if (BLOCKQUOTE_RE.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length) {
        const qMatch = BLOCKQUOTE_RE.exec(lines[i]);
        if (!qMatch) break;
        quoteLines.push(qMatch[1]);
        i += 1;
      }
      const currentBlock = blockIdx++;
      const quoteContent = quoteLines.join('\n');
      blocks.push(
        <blockquote
          key={`${keyPrefix}-bq-${currentBlock}`}
          className="my-2.5 pl-3.5 pr-3 py-1.5 border-l-2 border-[var(--accent-primary)]/70 bg-[var(--surface-subtle)]/40 text-[var(--ink-secondary)] space-y-1"
        >
          {depth < 3
            ? renderBlocks(quoteContent, `${keyPrefix}-bq-${currentBlock}`, compact, depth + 1)
            : renderInlineNodes(quoteContent, `${keyPrefix}-bq-${currentBlock}-t`)}
        </blockquote>,
      );
      continue;
    }

    // 5. Unordered or Ordered Lists
    const ulMatch = UL_ITEM_RE.exec(line);
    const olMatch = OL_ITEM_RE.exec(line);
    if (ulMatch || olMatch) {
      const indent = getIndentWidth(ulMatch ? ulMatch[1] : olMatch![1]);
      const parsedList = parseList(lines, i, indent, Boolean(olMatch));
      const currentBlock = blockIdx++;
      blocks.push(renderListNode(parsedList.node, `${keyPrefix}-list-${currentBlock}`, compact));
      i = parsedList.nextIndex;
      continue;
    }

    // 6. Paragraph (collect consecutive non-blank, non-block lines; preserve single line breaks as <br />)
    const paraLines: string[] = [];
    while (i < lines.length && lines[i].trim() && !isBlockStarter(lines[i])) {
      paraLines.push(lines[i].replace(/ {2,}$/, ''));
      i += 1;
    }
    if (paraLines.length > 0) {
      const currentBlock = blockIdx++;
      blocks.push(
        <p
          key={`${keyPrefix}-p-${currentBlock}`}
          className={`${textSize} leading-relaxed text-[var(--ink-primary)] ${compact ? 'my-1' : 'my-1.5'} break-words`}
        >
          {paraLines.map((pLine, pIdx) => (
            <React.Fragment key={`${keyPrefix}-p-${currentBlock}-l-${pIdx}`}>
              {pIdx > 0 && <br />}
              {renderInlineNodes(pLine, `${keyPrefix}-p-${currentBlock}-t-${pIdx}`)}
            </React.Fragment>
          ))}
        </p>,
      );
    } else {
      // Defensive forward progress guarantee on unexpected input
      i += 1;
    }
  }

  return blocks;
}

/* -------------------------------------------------------------------------- */
/* Public Components                                                          */
/* -------------------------------------------------------------------------- */

export interface MarkdownViewProps {
  content: string;
  className?: string;
  /** Tighter typography & margins for compact cards, rationales, and rubric tiles. */
  compact?: boolean;
  /** Renders inline Markdown only (no block `<p>` wrapper) for list items or inline spans. */
  inline?: boolean;
  /** Shows a subtle streaming cursor while incremental tokens arrive. */
  streaming?: boolean;
}

export const MarkdownView: React.FC<MarkdownViewProps> = ({
  content,
  className = '',
  compact = false,
  inline = false,
  streaming = false,
}) => {
  const safeContent = typeof content === 'string' ? content : '';

  if (inline) {
    return (
      <span className={className || undefined}>
        {renderInlineNodes(safeContent, 'md-inline')}
        {streaming && (
          <span
            aria-hidden="true"
            className="inline-block w-[6px] h-[14px] ml-1 align-middle bg-[var(--accent-primary)]/80"
          />
        )}
      </span>
    );
  }

  const blocks = renderBlocks(safeContent, 'md', compact);

  return (
    <div
      className={`min-w-0 break-words [&>*:first-child]:mt-0 [&>*:last-child]:mb-0 ${className}`.trim()}
      data-markdown-view="true"
    >
      {blocks}
      {streaming && (
        <span
          aria-hidden="true"
          className="inline-block w-[6px] h-[14px] ml-1 align-middle bg-[var(--accent-primary)]/80"
        />
      )}
    </div>
  );
};

export const InlineMarkdown: React.FC<{ content: string; className?: string }> = ({
  content,
  className,
}) => <MarkdownView content={content} className={className} inline />;
