import { uuidv7 } from './id.js';
import type { CreateItemInput, ItemType } from './types.js';

export interface ParsedQuickCapture {
  type: ItemType;
  title: string;
  content: string;
  codeSnippet: string | null;
  language: string | null;
  tags: string[];
}

const MAX_TAGS = 20;
const MAX_TITLE_LEN = 200;

/**
 * Normalize a tag token into lowercase kebab-safe identifier form (max 32 chars).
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

/**
 * Extract ONLY the trailing run of `#tag` tokens outside backticks (fixes P-01).
 * Protects preprocessor directives (`#include`), shebangs (`#!/bin/bash`), and CSS colors (`#f00`).
 */
function extractTrailingTagsOutsideBackticks(input: string): { textWithoutTags: string; tags: string[] } {
  const lastBacktick = input.lastIndexOf('`');
  const trailingMatches: string[] = [];
  let cursor = input.trimEnd();

  while (cursor.length > 0) {
    const match = /\s#([a-zA-Z0-9_-]{1,32})$/.exec(cursor);
    if (!match) break;
    // Never eat anything inside or before a closing backtick span
    if (lastBacktick !== -1 && match.index < lastBacktick) {
      break;
    }
    trailingMatches.unshift(match[1]!);
    cursor = cursor.slice(0, match.index).trimEnd();
  }

  return { textWithoutTags: cursor, tags: trailingMatches };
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

function findFirstSpaceDelimitedArrow(text: string): number {
  let inBackticks = false;
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '`') {
      inBackticks = !inBackticks;
      continue;
    }
    if (!inBackticks && text.startsWith(' -> ', i)) {
      return i;
    }
  }
  return -1;
}

function unwrapBackticks(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('`') && trimmed.endsWith('`')) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function truncateTitle(raw: string): string {
  const singleLine = raw.replace(/\s+/g, ' ').trim();
  if (singleLine.length <= MAX_TITLE_LEN) return singleLine || 'Untitled Entry';
  return `${singleLine.slice(0, MAX_TITLE_LEN - 1).trimEnd()}…`;
}

/**
 * Parse a quick command input (`> [hint|note] [topic:] description -> code #tag #tag`)
 * or multiline Markdown note into structured item fields without corrupting code tokens.
 */
export function parseQuickCapture(rawInput: string): ParsedQuickCapture {
  const trimmed = rawInput.trim();
  const { textWithoutTags, tags: trailingTags } = extractTrailingTagsOutsideBackticks(trimmed);
  const { bodyWithoutFence, codeSnippet: fencedCode, language } = extractFencedCode(textWithoutTags);

  const nonEmptyLines = bodyWithoutFence
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const isMultilineNote = nonEmptyLines.length > 1 || fencedCode !== null;

  let working = bodyWithoutFence;
  let explicitType: ItemType | null = null;
  const rawTags: string[] = [];

  const prefixMatch = /^>?\s*(hint|note)\b\s*(.*)$/is.exec(working);
  if (prefixMatch) {
    explicitType = prefixMatch[1]!.toLowerCase() === 'note' ? 'note' : 'hint';
    working = (prefixMatch[2] ?? '').trim();
  }

  // Optional `topic1, topic2:` prefix before description (only when not a fenced multiline block)
  if (!fencedCode) {
    const firstArrow = findFirstSpaceDelimitedArrow(working);
    const searchSlice = firstArrow !== -1 ? working.slice(0, firstArrow) : working;
    const topicMatch = /^([a-zA-Z0-9_,-]+(?:\s*,\s*[a-zA-Z0-9_-]+)*):\s*(.+)$/s.exec(searchSlice);
    if (topicMatch) {
      rawTags.push(...topicMatch[1]!.split(/[,\s]+/));
      working =
        firstArrow !== -1
          ? `${topicMatch[2]!.trim()}${working.slice(firstArrow)}`
          : topicMatch[2]!.trim();
    }
  }

  let codeSnippet = fencedCode;
  let content = working;

  if (!codeSnippet) {
    const arrowIdx = findFirstSpaceDelimitedArrow(working);
    if (arrowIdx !== -1) {
      const description = working.slice(0, arrowIdx).trim();
      const rightRaw = working.slice(arrowIdx + 4).trim();
      const extracted = unwrapBackticks(rightRaw);
      if (extracted) {
        codeSnippet = extracted;
        content = description || extracted;
      }
    }
  }

  rawTags.push(...trailingTags);

  const firstLine = (content.split(/\r?\n/)[0] ?? content)
    .replace(/^#+\s*/, '')
    .replace(/^[-*+]\s+\[[ xX]\]\s*/, '')
    .trim();
  const hasChecklist = /(?:^|\r?\n)\s*(?:[-*+]|\d+\.)\s+\[[ xX]\]/.test(content);
  const type: ItemType = explicitType ?? (isMultilineNote || hasChecklist || content.length > 240 ? 'note' : 'hint');

  return {
    type,
    title: truncateTitle(firstLine || codeSnippet || 'Untitled Note'),
    content: content || codeSnippet || '',
    codeSnippet,
    language,
    tags: normalizeTags(rawTags),
  };
}

/**
 * Format parsed fields into a valid CreateItemInput payload with a client-generated UUIDv7.
 */
export function buildCreateItemPayload(
  rawInput: string,
  overrides?: Partial<CreateItemInput>,
): CreateItemInput & { id: string } {
  const parsed = parseQuickCapture(rawInput);
  return {
    id: overrides?.id ?? uuidv7(),
    type: overrides?.type ?? parsed.type,
    title: overrides?.title ?? parsed.title,
    content: overrides?.content ?? parsed.content,
    codeSnippet: overrides?.codeSnippet !== undefined ? overrides.codeSnippet : parsed.codeSnippet,
    language: overrides?.language !== undefined ? overrides.language : parsed.language,
    tags: normalizeTags([...(parsed.tags ?? []), ...(overrides?.tags ?? [])]),
    pinned: overrides?.pinned ?? false,
    collection: overrides?.collection !== undefined ? overrides.collection : null,
    template: overrides?.template !== undefined ? overrides.template : null,
    private: overrides?.private ?? false,
    clientId: overrides?.clientId,
  };
}
