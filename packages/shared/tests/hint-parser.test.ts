import { describe, expect, it } from 'vitest';
import { parseQuickCapture } from '../src/hint-parser.js';

describe('parseQuickCapture (§10.6 P-01, P-02 rules)', () => {
  it('parses > hint git: undo commit -> git reset --soft HEAD~1 #git #cli', () => {
    const parsed = parseQuickCapture('> hint git: undo commit -> git reset --soft HEAD~1 #git #cli');
    expect(parsed.type).toBe('hint');
    expect(parsed.title).toBe('undo commit');
    expect(parsed.codeSnippet).toBe('git reset --soft HEAD~1');
    expect(parsed.tags).toEqual(['git', 'cli']);
  });

  it('preserves C preprocessor #include directives inside code (P-01)', () => {
    const parsed = parseQuickCapture('> hint c: include header -> #include <stdio.h> #c');
    expect(parsed.codeSnippet).toBe('#include <stdio.h>');
    expect(parsed.tags).toEqual(['c']);
  });

  it('preserves bash shebang #!/bin/bash inside code (P-01)', () => {
    const parsed = parseQuickCapture('> hint sh: shebang -> #!/bin/bash #linux');
    expect(parsed.codeSnippet).toBe('#!/bin/bash');
    expect(parsed.tags).toEqual(['sh', 'linux']);
  });

  it('preserves CSS hex colors like #f00; inside code (P-01)', () => {
    const parsed = parseQuickCapture('> hint css: red -> color: #f00; #css');
    expect(parsed.codeSnippet).toBe('color: #f00;');
    expect(parsed.tags).toEqual(['css']);
  });

  it('keeps backticked code completely unparsed even with internal # tokens (P-01)', () => {
    const parsed = parseQuickCapture('> hint css: red -> `color: #f00 #fff` #css');
    expect(parsed.codeSnippet).toBe('color: #f00 #fff');
    expect(parsed.tags).toEqual(['css']);
  });

  it('splits on first space-delimited -> only so $a->b() stays intact (P-02)', () => {
    const parsed = parseQuickCapture('> hint php: arrow -> $a->b() #php');
    expect(parsed.title).toBe('arrow');
    expect(parsed.codeSnippet).toBe('$a->b()');
    expect(parsed.tags).toEqual(['php']);
  });

  it('handles text with trailing #todo and no code', () => {
    const parsed = parseQuickCapture('> hint no code here #todo');
    expect(parsed.codeSnippet).toBeNull();
    expect(parsed.tags).toEqual(['todo']);
  });

  it('ignores lone # in the middle of prose', () => {
    const parsed = parseQuickCapture('> note long text with # in the middle');
    expect(parsed.type).toBe('note');
    expect(parsed.tags).toEqual([]);
  });

  it('lowercases, deduplicates, and caps tags at 20', () => {
    const tags = Array.from({ length: 24 }, (_, i) => `#Tag_${i}`).join(' ');
    const parsed = parseQuickCapture(`> hint React, react: hooks ${tags}`);
    expect(parsed.tags).toHaveLength(20);
    expect(parsed.tags[0]).toBe('react');
    expect(parsed.tags[1]).toBe('tag-0');
  });

  it('detects fenced code block inside multiline deep note input', () => {
    const parsed = parseQuickCapture(
      'Postgres Partial Index\nUse partial index on active vectors.\n```sql\nCREATE INDEX idx ON items (id);\n```',
    );
    expect(parsed.type).toBe('note');
    expect(parsed.title).toBe('Postgres Partial Index');
    expect(parsed.language).toBe('sql');
    expect(parsed.codeSnippet).toBe('CREATE INDEX idx ON items (id);');
  });
});
