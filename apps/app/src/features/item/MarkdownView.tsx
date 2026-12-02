import { useMemo } from 'react';
import Box from '@mui/material/Box';
import Checkbox from '@mui/material/Checkbox';
import Link from '@mui/material/Link';
import Typography from '@mui/material/Typography';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { CodeBlock } from './CodeBlock.js';

const CHECKBOX_LINE_RE = /^\s*(?:[-*+]|\d+[.)])\s+\[([ xX])\]/;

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
 * XSS-safe Markdown viewer with clickable GFM checkboxes synced back via onToggleTask.
 */
export function MarkdownView({
  content,
  onToggleTask,
}: {
  content: string;
  onToggleTask?: (taskIndex: number) => void;
}) {
  const taskLineNumbers = useMemo(() => {
    const lines = content.split('\n');
    const result: number[] = [];
    for (let i = 0; i < lines.length; i += 1) {
      if (CHECKBOX_LINE_RE.test(lines[i] ?? '')) {
        result.push(i + 1);
      }
    }
    return result;
  }, [content]);

  let fallbackCounter = 0;

  return (
    <Box
      sx={{
        '& p': { mt: 0, mb: 1.5, lineHeight: 1.68 },
        '& p:last-child': { mb: 0 },
        '& h2': { mt: 2.5, mb: 1, fontSize: '1.15rem' },
        '& ul, & ol': { pl: 2.5, my: 1.25 },
        '& ul.contains-task-list': { listStyle: 'none', pl: 0.25 },
        '& li': { mb: 0.6 },
        '& li.task-list-item': {
          display: 'flex',
          alignItems: 'flex-start',
          gap: 0.75,
          minHeight: 32,
        },
        '& blockquote': {
          m: 0,
          my: 1.75,
          pl: 2,
          borderLeft: '2px solid',
          borderColor: 'divider',
          color: 'text.secondary',
          fontStyle: 'italic',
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
          input: ({ type, checked, node }) => {
            if (type !== 'checkbox') {
              return <input type={type} readOnly />;
            }
            const sourceLine = node?.position?.start?.line;
            const resolvedIdx =
              typeof sourceLine === 'number'
                ? taskLineNumbers.indexOf(sourceLine)
                : fallbackCounter;
            const taskIndex = resolvedIdx >= 0 ? resolvedIdx : fallbackCounter;
            fallbackCounter += 1;

            return (
              <Checkbox
                size="small"
                checked={Boolean(checked)}
                disabled={!onToggleTask}
                onChange={() => onToggleTask?.(taskIndex)}
                slotProps={{
                  input: {
                    'aria-label': `Checklist item ${taskIndex + 1}`,
                  },
                }}
                sx={{ p: 0.25, mt: -0.25 }}
              />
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
                  sx={{
                    px: 0.65,
                    py: 0.15,
                    borderRadius: 0.75,
                    bgcolor: 'var(--rs-tint-sage)',
                    fontSize: '0.88em',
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
