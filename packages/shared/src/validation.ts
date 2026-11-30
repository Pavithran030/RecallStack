import { z } from 'zod';
import { normalizeTags } from './hint-parser.js';

export const itemTypeSchema = z.enum(['hint', 'note']);

export const reviewQualitySchema = z.union([z.literal(1), z.literal(3), z.literal(5)]);

const tagsArraySchema = z
  .array(z.string().trim().min(1).max(32))
  .max(20)
  .default([])
  .transform((tags) => normalizeTags(tags));

export const createItemSchema = z.object({
  type: itemTypeSchema.default('hint'),
  title: z.string().trim().min(1, 'Title cannot be empty').max(200),
  content: z.string().trim().min(1, 'Content cannot be empty').max(50_000),
  codeSnippet: z.string().max(20_000).nullable().optional(),
  language: z.string().trim().max(32).nullable().optional(),
  tags: tagsArraySchema,
  clientId: z.string().trim().min(1).max(128).nullable().optional(),
});

export const updateItemSchema = z
  .object({
    type: itemTypeSchema.optional(),
    title: z.string().trim().min(1).max(200).optional(),
    content: z.string().trim().min(1).max(50_000).optional(),
    codeSnippet: z.string().max(20_000).nullable().optional(),
    language: z.string().trim().max(32).nullable().optional(),
    tags: tagsArraySchema.optional(),
    expectedVersion: z.number().int().positive().optional(),
  })
  .refine(
    (val) =>
      val.type !== undefined ||
      val.title !== undefined ||
      val.content !== undefined ||
      val.codeSnippet !== undefined ||
      val.language !== undefined ||
      val.tags !== undefined,
    { message: 'At least one field must be updated' },
  );

export const submitReviewSchema = z.object({
  quality: reviewQualitySchema,
  idempotencyKey: z.string().trim().min(1).max(128),
});

export const searchQuerySchema = z.object({
  q: z.string().trim().max(300).default(''),
  tag: z.string().trim().max(32).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).max(500).default(0),
});

export const exportQuerySchema = z.object({
  format: z.enum(['json', 'markdown']).default('json'),
});
