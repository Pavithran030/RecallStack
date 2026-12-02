import type { RefObject } from 'react';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import CheckBoxOutlinedIcon from '@mui/icons-material/CheckBoxOutlined';
import CodeIcon from '@mui/icons-material/Code';
import FormatBoldIcon from '@mui/icons-material/FormatBold';
import FormatItalicIcon from '@mui/icons-material/FormatItalic';
import FormatListBulletedIcon from '@mui/icons-material/FormatListBulleted';
import FormatQuoteIcon from '@mui/icons-material/FormatQuote';
import TitleIcon from '@mui/icons-material/Title';

interface FormatAction {
  id: string;
  label: string;
  kind: 'wrap' | 'line';
  prefix: string;
  suffix?: string;
  placeholder: string;
  icon: React.ReactNode;
}

const FORMAT_ACTIONS: readonly FormatAction[] = [
  {
    id: 'heading',
    label: 'Insert heading',
    kind: 'line',
    prefix: '## ',
    placeholder: 'Section title',
    icon: <TitleIcon fontSize="small" />,
  },
  {
    id: 'bold',
    label: 'Bold text',
    kind: 'wrap',
    prefix: '**',
    suffix: '**',
    placeholder: 'bold text',
    icon: <FormatBoldIcon fontSize="small" />,
  },
  {
    id: 'italic',
    label: 'Italic text',
    kind: 'wrap',
    prefix: '*',
    suffix: '*',
    placeholder: 'emphasis',
    icon: <FormatItalicIcon fontSize="small" />,
  },
  {
    id: 'checklist',
    label: 'Insert checklist item',
    kind: 'line',
    prefix: '- [ ] ',
    placeholder: 'Task item',
    icon: <CheckBoxOutlinedIcon fontSize="small" />,
  },
  {
    id: 'bullet',
    label: 'Insert bullet item',
    kind: 'line',
    prefix: '- ',
    placeholder: 'List item',
    icon: <FormatListBulletedIcon fontSize="small" />,
  },
  {
    id: 'quote',
    label: 'Insert quote',
    kind: 'line',
    prefix: '> ',
    placeholder: 'Key insight or quote',
    icon: <FormatQuoteIcon fontSize="small" />,
  },
  {
    id: 'code',
    label: 'Insert reference block',
    kind: 'wrap',
    prefix: '\n```\n',
    suffix: '\n```\n',
    placeholder: 'formula or snippet',
    icon: <CodeIcon fontSize="small" />,
  },
];

function applyFormatToValue(
  value: string,
  action: FormatAction,
  start: number,
  end: number,
): { nextValue: string; selStart: number; selEnd: number } {
  const hasSelection = end > start;
  const selected = hasSelection ? value.slice(start, end) : action.placeholder;

  if (action.kind === 'line') {
    const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    const beforeLine = value.slice(0, lineStart);
    const currentLinePrefix = value.slice(lineStart, start);

    if (currentLinePrefix.length === 0 && hasSelection) {
      const lines = selected
        .split('\n')
        .map((line) => (line.startsWith(action.prefix) ? line : `${action.prefix}${line}`))
        .join('\n');
      const nextValue = `${beforeLine}${lines}${value.slice(end)}`;
      return {
        nextValue,
        selStart: lineStart,
        selEnd: lineStart + lines.length,
      };
    }

    const prefixInsertion =
      start > 0 && value[start - 1] !== '\n' && currentLinePrefix.trim().length > 0
        ? `\n${action.prefix}`
        : action.prefix;
    const body = hasSelection ? selected : action.placeholder;
    const nextValue = `${value.slice(0, start)}${prefixInsertion}${body}${value.slice(end)}`;
    const selStart = start + prefixInsertion.length;
    return {
      nextValue,
      selStart,
      selEnd: selStart + body.length,
    };
  }

  const suffix = action.suffix ?? action.prefix;
  const insertion = `${action.prefix}${selected}${suffix}`;
  const nextValue = `${value.slice(0, start)}${insertion}${value.slice(end)}`;
  const selStart = start + action.prefix.length;
  return {
    nextValue,
    selStart,
    selEnd: selStart + selected.length,
  };
}

/**
 * Shared accessible Markdown formatting strip used across composer sheets and item editor.
 */
export function FormattingToolbar({
  value,
  onChange,
  inputRef,
  compact = false,
}: {
  value: string;
  onChange: (nextValue: string) => void;
  inputRef: RefObject<HTMLTextAreaElement | HTMLInputElement | null>;
  compact?: boolean;
}) {
  const handleFormat = (action: FormatAction) => {
    const el = inputRef.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const result = applyFormatToValue(value, action, start, end);
    onChange(result.nextValue);

    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(() => {
        const currentEl = inputRef.current;
        if (!currentEl) return;
        currentEl.focus();
        currentEl.setSelectionRange(result.selStart, result.selEnd);
      });
    }
  };

  return (
    <Box
      role="toolbar"
      aria-label="Note formatting"
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 0.25,
        px: 0.5,
        py: 0.25,
        borderRadius: 1,
        bgcolor: 'var(--rs-tint-sage)',
      }}
    >
      {FORMAT_ACTIONS.filter((a) => !compact || a.id !== 'heading').map((action) => (
        <Tooltip key={action.id} title={action.label}>
          <IconButton
            size="small"
            type="button"
            aria-label={action.label}
            onClick={() => handleFormat(action)}
            sx={{ minWidth: 36, minHeight: 36 }}
          >
            {action.icon}
          </IconButton>
        </Tooltip>
      ))}
    </Box>
  );
}
