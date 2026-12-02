import type { ItemTemplate, ItemType, RecallItem } from './types.js';

export interface NoteTemplateDefinition {
  id: ItemTemplate;
  label: string;
  shortLabel: string;
  defaultType: ItemType;
  defaultCollection: string;
  description: string;
  placeholder: string;
  starterTitle: string;
  starterContent: string;
  defaultTags: string[];
  supportsReferenceBlock?: boolean;
}

export const NOTE_TEMPLATES: readonly NoteTemplateDefinition[] = [
  {
    id: 'blank',
    label: 'Quick Note',
    shortLabel: 'Note',
    defaultType: 'note',
    defaultCollection: 'General',
    description: 'Capture everyday thoughts, ideas, plans, or prose.',
    placeholder: 'Write an idea, reminder, book takeaway, or add #tags at the end...',
    starterTitle: '',
    starterContent: '',
    defaultTags: [],
  },
  {
    id: 'study-card',
    label: 'Study Card',
    shortLabel: 'Flashcard',
    defaultType: 'hint',
    defaultCollection: 'Study',
    description: 'Question or concept prompt paired with an answer to recall later.',
    placeholder: 'e.g. Biology: What powers ATP synthase? -> Proton gradient across the inner membrane #study',
    starterTitle: 'Concept or Question',
    starterContent: 'Key explanation, answer, or definition to recall.',
    defaultTags: ['study'],
  },
  {
    id: 'book-highlight',
    label: 'Book Highlight',
    shortLabel: 'Reading',
    defaultType: 'note',
    defaultCollection: 'Reading & Books',
    description: 'Save a memorable passage, source citation, and personal reflection.',
    placeholder: 'Paste a quote and write why it stood out...',
    starterTitle: 'Book / Article Takeaway',
    starterContent: '> "Highlight or memorable quote goes here."\n\n**Why it matters:** ',
    defaultTags: ['reading'],
  },
  {
    id: 'meeting-note',
    label: 'Meeting Note',
    shortLabel: 'Meeting',
    defaultType: 'note',
    defaultCollection: 'Work',
    description: 'Track attendees, decisions agreed, and follow-up checkboxes.',
    placeholder: 'Topic, key decisions, and - [ ] follow-up tasks...',
    starterTitle: 'Meeting Summary',
    starterContent: '### Decisions\n- \n\n### Action Items\n- [ ] Follow up on ',
    defaultTags: ['meeting'],
  },
  {
    id: 'checklist',
    label: 'Checklist',
    shortLabel: 'Checklist',
    defaultType: 'note',
    defaultCollection: 'Personal',
    description: 'Interactive to-do list for errands, packing, groceries, or project launches.',
    placeholder: '- [ ] First item\n- [ ] Second item #checklist',
    starterTitle: 'Checklist',
    starterContent: '- [ ] First task\n- [ ] Second task\n- [ ] Third task',
    defaultTags: ['checklist'],
  },
  {
    id: 'reference',
    label: 'Reference / Formula',
    shortLabel: 'Reference',
    defaultType: 'hint',
    defaultCollection: 'Reference',
    description: 'Reusable formula, ratio, shortcut, citation format, or optional code block.',
    placeholder: 'e.g. Kitchen: Sourdough 75% hydration -> 450g flour, 338g water #baking',
    starterTitle: 'Reference Note',
    starterContent: 'Context or steps for applying this reference cleanly.',
    defaultTags: ['reference'],
    supportsReferenceBlock: true,
  },
] as const;

export function getTemplateDefinition(template?: ItemTemplate | null): NoteTemplateDefinition {
  return NOTE_TEMPLATES.find((t) => t.id === template) ?? NOTE_TEMPLATES[0]!;
}

/**
 * Normalize a user-provided collection/notebook name cleanly (max 48 chars).
 */
export function normalizeCollection(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, 48);
  return cleaned.length > 0 ? cleaned : null;
}

const TASK_LINE_RE = /^(\s*(?:[-*+]|\d+\.)\s+\[)([ xX])(\]\s*.*)$/;

/**
 * Count checked and total Markdown task items (`- [ ]` / `- [x]`) in note content.
 */
export function countChecklistProgress(content: string): { checked: number; total: number } {
  let checked = 0;
  let total = 0;
  for (const line of content.split(/\r?\n/)) {
    const match = TASK_LINE_RE.exec(line);
    if (!match) continue;
    total += 1;
    if (match[2]!.toLowerCase() === 'x') checked += 1;
  }
  return { checked, total };
}

/**
 * Toggle the Nth (0-indexed) Markdown task checkbox inside note content cleanly.
 */
export function toggleChecklistItemAt(content: string, targetTaskIndex: number): string {
  const lines = content.split('\n');
  let taskIdx = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i]!;
    const hasCr = rawLine.endsWith('\r');
    const cleanLine = hasCr ? rawLine.slice(0, -1) : rawLine;
    const match = TASK_LINE_RE.exec(cleanLine);
    if (!match) continue;

    if (taskIdx === targetTaskIndex) {
      const nextMark = match[2]!.toLowerCase() === 'x' ? ' ' : 'x';
      lines[i] = `${match[1]}${nextMark}${match[3]}${hasCr ? '\r' : ''}`;
      break;
    }
    taskIdx += 1;
  }
  return lines.join('\n');
}

/**
 * Shared Markdown export formatter reused across API server and offline LocalStore exports.
 */
export function formatRecallItemsMarkdown(items: readonly RecallItem[]): string {
  const active = items.filter((i) => !i.deletedAt);
  const header = [
    '# RecallStack Export',
    `Exported: ${new Date().toISOString()}`,
    `Items: ${active.length}`,
    '',
  ].join('\n');

  const sections = active.map((item) => {
    const tagList = item.tags.length > 0 ? item.tags.map((t) => `#${t}`).join(' ') : '_untagged_';
    const typeLabel = item.type === 'hint' ? 'Flashcard' : 'Note';
    const collectionLabel = item.collection ? ` | Collection: ${item.collection}` : '';
    const templateLabel = item.template ? ` | Template: ${item.template}` : '';
    const pinnedLabel = item.pinned ? ' | Pinned' : '';
    const parts = [
      `## ${item.title}`,
      `- Kind: ${typeLabel}${collectionLabel}${templateLabel}${pinnedLabel} | Mastery: ${item.masteryLevel} | Tags: ${tagList}`,
      `- Updated: ${item.updatedAt}`,
      '',
      item.content,
    ];
    if (item.codeSnippet) {
      parts.push('', `\`\`\`${item.language ?? ''}`, item.codeSnippet, '```');
    }
    return parts.join('\n');
  });

  return [header, ...sections].join('\n\n---\n\n');
}
