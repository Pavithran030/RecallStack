import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { CodeBlock } from './CodeBlock.js';

/**
 * Clean Markdown renderer tuned to obsidian contrast rules, disabling unsafe HTML injection.
 */
export function MarkdownView({ content }: { content: string }) {
  return (
    <div className="space-y-3 text-sm leading-6 text-ink">
      <Markdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => <h1 className="text-xl font-semibold tracking-tight text-ink">{children}</h1>,
          h2: ({ children }) => (
            <h2 className="mt-5 border-b border-hairline pb-1.5 text-base font-semibold text-ink">
              {children}
            </h2>
          ),
          h3: ({ children }) => <h3 className="mt-4 text-sm font-semibold text-ink">{children}</h3>,
          p: ({ children }) => <p className="text-sm leading-6 text-ink-secondary">{children}</p>,
          ul: ({ children }) => <ul className="list-disc space-y-1 pl-5 text-sm text-ink-secondary">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal space-y-1 pl-5 text-sm text-ink-secondary">{children}</ol>,
          blockquote: ({ children }) => (
            <blockquote className="border-l-2 border-accent pl-3 text-sm text-ink-secondary">
              {children}
            </blockquote>
          ),
          code: ({ className, children }) => {
            const match = /language-(\w+)/.exec(className || '');
            const text = String(children).replace(/\n$/, '');
            if (match || text.includes('\n')) {
              return <CodeBlock code={text} language={match?.[1] ?? 'text'} />;
            }
            return (
              <code className="rounded border border-hairline bg-elevated px-1.5 py-0.5 font-mono text-xs text-tech">
                {children}
              </code>
            );
          },
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-tech underline decoration-hairline underline-offset-4 hover:decoration-tech"
            >
              {children}
            </a>
          ),
        }}
      >
        {content}
      </Markdown>
    </div>
  );
}
