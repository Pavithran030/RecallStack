import { z } from 'zod';
import { normalizeTags } from './hint-parser.js';

export const ITEM_SIZE_CAPS = {
  titleMax: 200,
  contentMax: 50_000,
  codeMax: 20_000,
  languageMax: 32,
  collectionMax: 48,
  tagsMax: 20,
  tagMaxLen: 32,
  maxItemsPerUser: 20_000,
  maxRequestBytes: 256 * 1024,
} as const;

export const itemTypeSchema = z.enum(['hint', 'note']);

export const itemTemplateSchema = z.enum([
  'blank',
  'study-card',
  'book-highlight',
  'meeting-note',
  'checklist',
  'reference',
]);

export const reviewQualitySchema = z.union([z.literal(1), z.literal(3), z.literal(5)]);

const tagsArraySchema = z
  .array(z.string().trim().min(1).max(ITEM_SIZE_CAPS.tagMaxLen))
  .max(ITEM_SIZE_CAPS.tagsMax)
  .default([])
  .transform((tags) => normalizeTags(tags));

const collectionSchema = z
  .string()
  .trim()
  .max(ITEM_SIZE_CAPS.collectionMax)
  .nullable()
  .optional()
  .transform((val) => {
    if (!val) return null;
    const collapsed = val.replace(/\s+/g, ' ').trim();
    return collapsed.length > 0 ? collapsed : null;
  });

export const createItemSchema = z.object({
  id: z.string().uuid().optional(),
  type: itemTypeSchema.default('hint'),
  title: z.string().trim().min(1, 'Title cannot be empty').max(ITEM_SIZE_CAPS.titleMax),
  content: z.string().trim().min(1, 'Content cannot be empty').max(ITEM_SIZE_CAPS.contentMax),
  codeSnippet: z.string().max(ITEM_SIZE_CAPS.codeMax).nullable().optional(),
  language: z.string().trim().max(ITEM_SIZE_CAPS.languageMax).nullable().optional(),
  tags: tagsArraySchema,
  pinned: z.boolean().optional().default(false),
  collection: collectionSchema,
  template: itemTemplateSchema.nullable().optional(),
  private: z.boolean().optional().default(false),
  clientId: z.string().trim().min(1).max(128).nullable().optional(),
});

const itemPatchFields = {
  type: itemTypeSchema.optional(),
  title: z.string().trim().min(1).max(ITEM_SIZE_CAPS.titleMax).optional(),
  content: z.string().trim().min(1).max(ITEM_SIZE_CAPS.contentMax).optional(),
  codeSnippet: z.string().max(ITEM_SIZE_CAPS.codeMax).nullable().optional(),
  language: z.string().trim().max(ITEM_SIZE_CAPS.languageMax).nullable().optional(),
  tags: tagsArraySchema.optional(),
  pinned: z.boolean().optional(),
  collection: collectionSchema,
  template: itemTemplateSchema.nullable().optional(),
  private: z.boolean().optional(),
};

/**
 * Requires expectedVersion on every PATCH so concurrent edits trigger 409 VERSION_CONFLICT (S-03).
 */
export const updateItemSchema = z
  .object({
    ...itemPatchFields,
    expectedVersion: z.number().int().positive(),
  })
  .refine(
    (val) =>
      val.type !== undefined ||
      val.title !== undefined ||
      val.content !== undefined ||
      val.codeSnippet !== undefined ||
      val.language !== undefined ||
      val.tags !== undefined ||
      val.pinned !== undefined ||
      val.collection !== undefined ||
      val.template !== undefined ||
      val.private !== undefined,
    { message: 'At least one field must be updated' },
  );

export const schedulerKindSchema = z.enum(['sm2', 'fsrs']);

export const submitReviewSchema = z.object({
  quality: reviewQualitySchema,
  idempotencyKey: z.string().trim().min(1).max(128),
  reviewedAt: z.string().datetime().optional(),
  scheduler: schedulerKindSchema.optional(),
});

export const searchQuerySchema = z.object({
  q: z.string().trim().max(300).default(''),
  tag: z.string().trim().max(ITEM_SIZE_CAPS.tagMaxLen).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().trim().max(256).optional(),
});

export const exportQuerySchema = z.object({
  format: z.enum(['json', 'markdown']).default('json'),
});

export const syncPushMutationSchema = z.discriminatedUnion('kind', [
  z.object({
    mutationId: z.string().trim().min(1).max(128),
    kind: z.literal('create'),
    item: createItemSchema.extend({
      id: z.string().uuid(),
    }),
  }),
  z.object({
    mutationId: z.string().trim().min(1).max(128),
    kind: z.literal('update'),
    id: z.string().uuid(),
    baseVersion: z.number().int().positive(),
    patch: z.object(itemPatchFields),
  }),
  z.object({
    mutationId: z.string().trim().min(1).max(128),
    kind: z.literal('delete'),
    id: z.string().uuid(),
    baseVersion: z.number().int().positive(),
  }),
  z.object({
    mutationId: z.string().trim().min(1).max(128),
    kind: z.literal('review'),
    id: z.string().uuid(),
    quality: reviewQualitySchema,
    reviewedAt: z.string().datetime(),
  }),
]);

export const syncPushSchema = z.object({
  mutations: z.array(syncPushMutationSchema).min(1).max(50),
});

export const syncPullQuerySchema = z.object({
  cursor: z.string().trim().max(256).optional(),
  overlap: z.coerce.number().int().min(0).max(60).default(0),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

export const clientErrorLogSchema = z.object({
  route: z.string().trim().max(120).default('/'),
  message: z.string().trim().min(1).max(2048),
  stack: z.string().max(2048).optional(),
  clientVersion: z.string().max(32).optional(),
});
