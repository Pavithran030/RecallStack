import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Typography from '@mui/material/Typography';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { CodeBlock } from './CodeBlock.js';

function sanitizeUrl(uri: string): string {
  const trimmed = uri.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('#') || trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'mailto:') {
      return trimmed;
    }
    return '';
  } catch {
    return '';
  }
}

/**
 * XSS-safe Markdown viewer disallowing raw HTML injection and dangerous URL schemes.
 */
export function MarkdownView({ content }: { content: string }) {
  return (
    <Box
      sx={{
        '& p': { mt: 0, mb: 1.5, lineHeight: 1.65 },
        '& p:last-child': { mb: 0 },
        '& ul, & ol': { pl: 2.5, my: 1.25 },
        '& li': { mb: 0.5 },
        '& blockquote': {
          m: 0,
          my: 1.5,
          pl: 2,
          borderLeft: '3px solid',
          borderColor: 'primary.main',
          color: 'text.secondary',
        },
        '& table': {
          width: '100%',
          borderCollapse: 'collapse',
          my: 1.5,
          fontSize: '0.875rem',
        },
        '& th, & td': {
          border: '1px solid',
          borderColor: 'divider',
          p: 1,
          textAlign: 'left',
        },
      }}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        urlTransform={sanitizeUrl}
        components={{
          a: ({ href, children }) => {
            const safe = href ? sanitizeUrl(href) : '';
            if (!safe) return <Typography component="span">{children}</Typography>;
            return (
              <Link href={safe} target="_blank" rel="noopener noreferrer">
                {children}
              </Link>
            );
          },
          code: ({ className, children }) => {
            const text = String(children ?? '').replace(/\n$/, '');
            const langMatch = /language-([a-zA-Z0-9_+-]+)/.exec(className ?? '');
            const isBlock = Boolean(langMatch) || text.includes('\n');
            if (!isBlock) {
              return (
                <Box
                  component="code"
                  className="font-mono"
                  sx={{
                    px: 0.75,
                    py: 0.15,
                    borderRadius: 1,
                    bgcolor: 'action.hover',
                    fontSize: '0.85em',
                  }}
                >
                  {text}
                </Box>
              );
            }
            return <CodeBlock code={text} language={langMatch?.[1]} />;
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </Box>
  );
}
