import { useState } from 'react';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CheckIcon from '@mui/icons-material/Check';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';

export function CodeBlock({
  code,
  language,
}: {
  code: string;
  language?: string | null;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be blocked in unprivileged frames
    }
  };

  return (
    <Box
      sx={{
        borderRadius: 1.5,
        border: '1px solid',
        borderColor: 'divider',
        bgcolor: 'action.hover',
        overflow: 'hidden',
      }}
    >
      <Stack
        direction="row"
        sx={{
          alignItems: 'center',
          justifyContent: 'space-between',
          px: 1.5,
          py: 0.5,
          borderBottom: '1px solid',
          borderColor: 'divider',
        }}
      >
        <Typography variant="caption" color="text.secondary" className="font-mono">
          {language?.trim() || 'snippet'}
        </Typography>
        <IconButton
          size="small"
          aria-label={copied ? 'Copied snippet' : 'Copy snippet'}
          onClick={() => void handleCopy()}
        >
          {copied ? <CheckIcon fontSize="small" color="primary" /> : <ContentCopyIcon fontSize="small" />}
        </IconButton>
      </Stack>
      <Box
        component="pre"
        className="font-mono"
        sx={{
          m: 0,
          p: 1.5,
          overflowX: 'auto',
          fontSize: '0.84375rem',
          lineHeight: 1.6,
        }}
      >
        <code>{code}</code>
      </Box>
    </Box>
  );
}
