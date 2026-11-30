import { Check, Copy } from 'lucide-react';
import { useState } from 'react';

interface CodeBlockProps {
  code: string;
  language?: string | null;
  compact?: boolean;
}

const TOKEN_REGEX =
  /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b(?:SELECT|FROM|WHERE|CREATE|INDEX|USING|INSERT|INTO|UPDATE|SET|DELETE|WITH|AND|OR|NOT|NULL|AS|ORDER|BY|LIMIT|const|let|var|async|await|function|return|import|export|from|if|else|try|catch|git|docker|kubectl|pnpm|npm|npx)\b|--?[a-zA-Z0-9_-]+|#[^\n]*|\/\/[^\n]*|\b\d+(?:\.\d+)?\b)/g;

function highlightLineTokens(line: string) {
  const parts: Array<{ text: string; cls: string }> = [];
  let lastIndex = 0;
  TOKEN_REGEX.lastIndex = 0;

  let match = TOKEN_REGEX.exec(line);
  while (match !== null) {
    if (match.index > lastIndex) {
      parts.push({ text: line.slice(lastIndex, match.index), cls: 'text-ink' });
    }
    const token = match[0];
    let cls = 'text-ink';
    if (token.startsWith('#') || token.startsWith('//')) {
      cls = 'text-ink-muted';
    } else if (token.startsWith('"') || token.startsWith("'") || token.startsWith('`')) {
      cls = 'text-confident';
    } else if (token.startsWith('-')) {
      cls = 'text-practicing';
    } else if (/^\d/.test(token)) {
      cls = 'text-accent';
    } else {
      cls = 'text-tech';
    }
    parts.push({ text: token, cls });
    lastIndex = match.index + token.length;
    match = TOKEN_REGEX.exec(line);
  }

  if (lastIndex < line.length) {
    parts.push({ text: line.slice(lastIndex), cls: 'text-ink' });
  }
  return parts;
}

/**
 * Crisp high-contrast monospace code block with semantic syntax coloring and 1-click copy.
 */
export function CodeBlock({ code, language, compact = false }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // Clipboard API unavailable in non-secure headless contexts
    }
  };

  const lines = code.split('\n');

  return (
    <div className="group relative rounded-md border border-hairline bg-canvas font-mono text-xs leading-relaxed">
      <div className="flex items-center justify-between border-b border-hairline px-3 py-1.5 text-[11px] text-ink-muted">
        <span className="uppercase tracking-wider">{language || 'snippet'}</span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label="Copy code snippet"
          className="inline-flex min-h-6 items-center gap-1 rounded px-1.5 py-0.5 text-ink-secondary transition-colors hover:bg-elevated hover:text-ink"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-confident" />
              <span className="text-confident">Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className={`overflow-x-auto ${compact ? 'px-3 py-2' : 'p-3.5'}`}>
        <code>
          {lines.map((line, idx) => (
            <div key={idx} className="whitespace-pre">
              {line.length === 0
                ? '\u00A0'
                : highlightLineTokens(line).map((seg, i) => (
                    <span key={i} className={seg.cls}>
                      {seg.text}
                    </span>
                  ))}
            </div>
          ))}
        </code>
      </pre>
    </div>
  );
}
