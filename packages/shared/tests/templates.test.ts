import {
  countChecklistProgress,
  createItemSchema,
  getTemplateDefinition,
  NOTE_TEMPLATES,
  normalizeCollection,
  parseQuickCapture,
  toggleChecklistItemAt,
  updateItemSchema,
} from '../src/index.js';
import { describe, expect, it } from 'vitest';

describe('universal note templates & interactive checklists', () => {
  it('provides universal templates spanning general, reading, study, meetings, checklists, and references', () => {
    expect(NOTE_TEMPLATES.length).toBeGreaterThanOrEqual(6);
    expect(getTemplateDefinition('book-highlight').defaultCollection).toBe('Reading & Books');
    expect(getTemplateDefinition('study-card').defaultType).toBe('hint');
    expect(getTemplateDefinition('checklist').defaultType).toBe('note');
  });

  it('normalizes collection names and parses markdown checklists cleanly', () => {
    expect(normalizeCollection('   Home   Kitchen  ')).toBe('Home Kitchen');
    expect(normalizeCollection('   ')).toBeNull();

    const parsed = parseQuickCapture('- [ ] Buy yeast\n- [x] Mix starter #baking');
    expect(parsed.type).toBe('note');
    expect(parsed.title).toBe('Buy yeast');
    expect(parsed.tags).toEqual(['baking']);
  });

  it('counts and toggles interactive markdown task checkboxes by index cleanly', () => {
    const src = '### Shopping\n- [ ] Apples\n- [x] Olive oil\n- [ ] Yeast';
    expect(countChecklistProgress(src)).toEqual({ checked: 1, total: 3 });

    const toggled = toggleChecklistItemAt(src, 0);
    expect(toggled).toContain('- [x] Apples');
    expect(countChecklistProgress(toggled)).toEqual({ checked: 2, total: 3 });

    const unchecked = toggleChecklistItemAt(toggled, 1);
    expect(unchecked).toContain('- [ ] Olive oil');
    expect(countChecklistProgress(unchecked)).toEqual({ checked: 1, total: 3 });
  });

  it('validates pinned, collection, and template fields on create and partial updates', () => {
    const created = createItemSchema.parse({
      type: 'note',
      title: 'Sunday Bread',
      content: '- [ ] Mix dough',
      pinned: true,
      collection: 'Home Kitchen',
      template: 'checklist',
    });
    expect(created.pinned).toBe(true);
    expect(created.collection).toBe('Home Kitchen');
    expect(created.template).toBe('checklist');

    const pinOnlyPatch = updateItemSchema.parse({ pinned: true, expectedVersion: 2 });
    expect(pinOnlyPatch.pinned).toBe(true);

    const collectionPatch = updateItemSchema.parse({ collection: '   Study  ', expectedVersion: 3 });
    expect(collectionPatch.collection).toBe('Study');
  });
});
