import {
  NOTE_TEMPLATES,
  getTemplateDefinition,
  type ItemTemplate,
  type ItemType,
  type NoteTemplateDefinition,
} from '@recallstack/shared';

export const EDITOR_TEMPLATES = NOTE_TEMPLATES;

export const EDITOR_COLLECTION_OPTIONS = [
  'Personal',
  'Reading & Books',
  'Reading',
  'Study',
  'Work',
  'Kitchen',
  'Languages',
  'Reference',
] as const;

export function buildTemplateStarterInput(def: NoteTemplateDefinition): string {
  if (!def.starterTitle && !def.starterContent) return '';
  if (!def.starterTitle) return def.starterContent;
  return `${def.starterTitle}\n${def.starterContent}`;
}

/**
 * Determine next composer content when switching templates without wiping user-authored prose.
 */
export function resolveTemplateComposerSwitch(
  nextTemplateId: ItemTemplate,
  currentText: string,
  previousTemplateId: ItemTemplate,
): {
  template: ItemTemplate;
  type: ItemType;
  nextText: string;
  suggestedCollection: string;
  placeholder: string;
} {
  const nextDef = getTemplateDefinition(nextTemplateId);
  const prevDef = getTemplateDefinition(previousTemplateId);
  const prevStarter = buildTemplateStarterInput(prevDef).trim();
  const trimmed = currentText.trim();
  const isUntouchedStarter = trimmed.length === 0 || (prevStarter.length > 0 && trimmed === prevStarter);

  return {
    template: nextDef.id,
    type: nextDef.defaultType,
    nextText: isUntouchedStarter ? buildTemplateStarterInput(nextDef) : currentText,
    suggestedCollection: nextDef.defaultCollection === 'General' ? '' : nextDef.defaultCollection,
    placeholder: nextDef.placeholder,
  };
}

/**
 * Summarize note body text into one clean single line for list previews without markdown or title clutter.
 */
export function summarizeNotePreview(
  content: string,
  codeSnippet?: string | null,
  title?: string,
): string {
  const normalizedTitle = title?.trim().toLowerCase();
  const lines = content
    .split('\n')
    .map((line) => line.replace(/^\s*(?:[-*+]\s+\[[ xX]\]\s*|#+\s+|>\s*|[-*+]\s+)/, '').trim())
    .filter(Boolean);

  if (normalizedTitle && lines.length > 1 && lines[0]?.toLowerCase() === normalizedTitle) {
    lines.shift();
  }

  const plain = lines.join(' · ');

  if (codeSnippet?.trim() && plain) {
    return `${plain} · ${codeSnippet.trim()}`;
  }
  return plain || codeSnippet?.trim() || '';
}
