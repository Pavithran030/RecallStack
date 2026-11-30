import { describe, expect, it } from 'vitest';
import { parseQuickCapture } from '../src/hint-parser.js';

describe('parseQuickCapture', () => {
  it('parses > hint <tag>: <description> -> <command> format', () => {
    const parsed = parseQuickCapture(
      '> hint git, cli: Undo last commit keep staged -> `git reset --soft HEAD~1` #workflow',
    );

    expect(parsed.type).toBe('hint');
    expect(parsed.tags).toEqual(['git', 'cli', 'workflow']);
    expect(parsed.title).toContain('Undo last commit keep staged');
    expect(parsed.codeSnippet).toBe('git reset --soft HEAD~1');
  });

  it('parses colon tag without > hint prefix for fast mobile entry', () => {
    const parsed = parseQuickCapture('docker: Remove dangling images with docker image prune -f');

    expect(parsed.type).toBe('hint');
    expect(parsed.tags).toEqual(['docker']);
    expect(parsed.title).toContain('Remove dangling images');
    expect(parsed.content).toContain('docker image prune -f');
  });

  it('detects fenced code block inside multiline deep note input', () => {
    const parsed = parseQuickCapture(
      'Postgres Partial HNSW Index\nUse partial index on active vectors.\n```sql\nCREATE INDEX idx ON items USING hnsw (embedding halfvec_cosine_ops);\n```',
    );

    expect(parsed.type).toBe('note');
    expect(parsed.title).toBe('Postgres Partial HNSW Index');
    expect(parsed.language).toBe('sql');
    expect(parsed.codeSnippet).toBe(
      'CREATE INDEX idx ON items USING hnsw (embedding halfvec_cosine_ops);',
    );
  });

  it('normalizes tags and prevents duplicates', () => {
    const parsed = parseQuickCapture('> hint React, react, REACT_19: Check useGSAP scope #React');
    expect(parsed.tags).toEqual(['react', 'react-19']);
  });
});
