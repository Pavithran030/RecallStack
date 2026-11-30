import type { CreateItemInput, ItemType } from './types.js';

export interface ParsedQuickCapture {
  type: ItemType;
  title: string;
  content: string;
  codeSnippet: string | null;
  language: string | null;
  tags: string[];
}

const MAX_TAGS = 10;
const MAX_TITLE_LEN = 96;

/**
 * Normalize a tag token into lowercase kebab-safe identifier form.
 */
export function normalizeTag(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^#/, '')
    .replace(/[_\s]+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
}

/**
 * Deduplicate and normalize an array of tag strings while preserving insertion order.
 */
export function normalizeTags(tags: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];

  for (const tag of tags) {
    const clean = normalizeTag(tag);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= MAX_TAGS) break;
  }

  return out;
}

function extractInlineHashtags(text: string): { strippedText: string; hashtags: string[] } {
  const hashtags: string[] = [];
  const strippedText = text
    .replace(/(^|\s)#([a-zA-Z0-9_-]{1,32})\b/g, (_match, prefix: string, tag: string) => {
      hashtags.push(tag);
      return prefix;
    })
    .replace(/\s{2,}/g, ' ')
    .trim();

  return { strippedText, hashtags };
}

function extractFencedCode(input: string): {
  bodyWithoutFence: string;
  codeSnippet: string | null;
  language: string | null;
} {
  const fenceRegex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/;
  const match = fenceRegex.exec(input);
  if (!match) {
    return { bodyWithoutFence: input, codeSnippet: null, language: null };
  }

  const language = match[1]?.trim().toLowerCase() || null;
  const codeSnippet = match[2]?.trimEnd() || null;
  const bodyWithoutFence = (
    input.slice(0, match.index) + input.slice(match.index + match[0].length)
  ).trim();

  return { bodyWithoutFence, codeSnippet, language };
}

function truncateTitle(raw: string): string {
  const singleLine = raw.replace(/\s+/g, ' ').trim();
  if (singleLine.length <= MAX_TITLE_LEN) return singleLine || 'Untitled Entry';
  return `${singleLine.slice(0, MAX_TITLE_LEN - 1).trimEnd()}…`;
}

/**
 * Parse a quick command input (`> hint tag: text -> cmd`) or multiline Markdown note into
 * structured item fields for instant local persistence and API submission.
 */
export function parseQuickCapture(rawInput: string): ParsedQuickCapture {
  const trimmed = rawInput.trim();
  const { bodyWithoutFence, codeSnippet: fencedCode, language } = extractFencedCode(trimmed);
  const lines = bodyWithoutFence.split(/\r?\n/).map((line) => line.trimEnd());
  const isMultilineNote = lines.filter((line) => line.trim().length > 0).length > 1 || fencedCode !== null;

  let workingText = bodyWithoutFence;
  let explicitHint = false;
  const rawTags: string[] = [];

  const hintPrefixMatch = /^(?:>\s*)?hint\s+([^:]+):(.*)$/i.exec(workingText);
  if (hintPrefixMatch && !isMultilineNote) {
    explicitHint = true;
    rawTags.push(...(hintPrefixMatch[1] ?? '').split(/[\s,]+/));
    workingText = (hintPrefixMatch[2] ?? '').trim();
  } else if (!isMultilineNote) {
    const colonTagMatch = /^([a-zA-Z0-9_,-]{2,40}):\s+(.+)$/.exec(workingText);
    if (colonTagMatch) {
      explicitHint = true;
      rawTags.push(...(colonTagMatch[1] ?? '').split(','));
      workingText = (colonTagMatch[2] ?? '').trim();
    }
  }

  const { strippedText, hashtags } = extractInlineHashtags(workingText);
  rawTags.push(...hashtags);

  let codeSnippet = fencedCode;
  let content = strippedText;

  if (!codeSnippet && !isMultilineNote) {
    const arrowIdx = strippedText.indexOf('->');
    if (arrowIdx !== -1) {
      const left = strippedText.slice(0, arrowIdx).trim();
      const right = strippedText.slice(arrowIdx + 2).trim().replace(/^`+|`+$/g, '');
      if (right) {
        codeSnippet = right;
        content = left || right;
      }
    } else {
      const backtickMatch = /`([^`]{2,200})`/.exec(strippedText);
      if (backtickMatch?.[1]) {
        codeSnippet = backtickMatch[1].trim();
      }
    }
  }

  const nonEmptyLines = content.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const firstLine = (nonEmptyLines[0] ?? content).replace(/^#+\s*/, '');
  const type: ItemType = explicitHint || (!isMultilineNote && content.length <= 240) ? 'hint' : 'note';

  return {
    type,
    title: truncateTitle(firstLine || codeSnippet || 'Quick Hint'),
    content: content || codeSnippet || '',
    codeSnippet,
    language,
    tags: normalizeTags(rawTags),
  };
}

/**
 * Format parsed fields into a valid CreateItemInput payload.
 */
export function buildCreateItemPayload(
  rawInput: string,
  overrides?: Partial<CreateItemInput>,
): CreateItemInput {
  const parsed = parseQuickCapture(rawInput);
  return {
    type: overrides?.type ?? parsed.type,
    title: overrides?.title ?? parsed.title,
    content: overrides?.content ?? parsed.content,
    codeSnippet: overrides?.codeSnippet !== undefined ? overrides.codeSnippet : parsed.codeSnippet,
    language: overrides?.language !== undefined ? overrides.language : parsed.language,
    tags: normalizeTags([...(parsed.tags ?? []), ...(overrides?.tags ?? [])]),
    clientId: overrides?.clientId,
  };
}
