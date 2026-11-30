import { describe, expect, it } from 'vitest';
import {
  computeStreaksFromHeatmap,
  formatVectorLiteral,
  normalizeTimezone,
  toRecallItem,
} from '../src/index.js';

describe('database mappers and pure analytics helpers', () => {
  it('formats embedding vectors to fixed-precision pgvector literal', () => {
    expect(formatVectorLiteral([0.12345678, -0.5, Number.NaN])).toBe('[0.123457,-0.5,0]');
  });

  it('validates IANA timezones and falls back to UTC on invalid strings', () => {
    expect(normalizeTimezone('Asia/Kolkata')).toBe('Asia/Kolkata');
    expect(normalizeTimezone('America/New_York')).toBe('America/New_York');
    expect(normalizeTimezone('Mars/Olympus; DROP TABLE items;')).toBe('UTC');
    expect(normalizeTimezone(undefined)).toBe('UTC');
  });

  it('computes current and longest streaks accurately across a heatmap', () => {
    const days = [
      { date: '2026-11-24', count: 2 },
      { date: '2026-11-25', count: 3 },
      { date: '2026-11-26', count: 1 },
      { date: '2026-11-27', count: 0 },
      { date: '2026-11-28', count: 4 },
      { date: '2026-11-29', count: 2 },
      { date: '2026-11-30', count: 0 },
    ];

    // Yesterday was active so current streak of 2 days (Nov 28-29) stays alive
    const stats = computeStreaksFromHeatmap(days);
    expect(stats.longestStreak).toBe(3);
    expect(stats.currentStreak).toBe(2);
    expect(stats.totalReviews).toBe(12);
  });

  it('strips private embedding fields and maps snake_case raw SQL rows to RecallItem DTO', () => {
    const mapped = toRecallItem({
      id: '11111111-1111-1111-1111-111111111111',
      user_id: 'user_1',
      client_id: 'cli_abc',
      type: 'hint',
      title: 'Git soft reset',
      content: 'Keep changes staged',
      code_snippet: 'git reset --soft HEAD~1',
      language: 'bash',
      tags: ['git'],
      mastery_level: 'practicing',
      easiness_factor: 2.5,
      interval: 1,
      repetitions: 1,
      next_review_at: '2026-12-01T00:00:00.000Z',
      last_reviewed_at: null,
      embedding: '[0.1,0.2]',
      search_vector: "'git':1A",
      embedding_status: 'ready',
      embedding_error: null,
      version: 2,
      deleted_at: null,
      created_at: '2026-11-30T00:00:00.000Z',
      updated_at: '2026-11-30T00:00:00.000Z',
    });

    expect(mapped).toMatchObject({
      id: '11111111-1111-1111-1111-111111111111',
      userId: 'user_1',
      clientId: 'cli_abc',
      codeSnippet: 'git reset --soft HEAD~1',
      masteryLevel: 'practicing',
      version: 2,
    });
    expect('embedding' in mapped).toBe(false);
    expect('search_vector' in mapped).toBe(false);
  });
});
