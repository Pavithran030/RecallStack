import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CheckBoxOutlinedIcon from '@mui/icons-material/CheckBoxOutlined';
import FolderOutlinedIcon from '@mui/icons-material/FolderOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import PushPinIcon from '@mui/icons-material/PushPin';
import {
  countChecklistProgress,
  getTemplateDefinition,
  type RecallItem,
} from '@recallstack/shared';

export const SUGGESTED_COLLECTIONS = [
  'Personal',
  'Reading',
  'Study',
  'Work',
  'Kitchen',
  'Languages',
  'Reference',
] as const;

/**
 * Consistent universal metadata indicators (collection, template, checklist progress, pin, lock, sync).
 */
export function NoteMetaBadges({
  item,
  compact = false,
  showPin = true,
  onSelectCollection,
}: {
  item: RecallItem;
  compact?: boolean;
  showPin?: boolean;
  onSelectCollection?: (collection: string) => void;
}) {
  const checklist = countChecklistProgress(item.content);
  const tpl = getTemplateDefinition(item.template);

  return (
    <Stack
      direction="row"
      sx={{
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 0.75,
      }}
    >
      {showPin && item.pinned ? (
        <Box
          component="span"
          aria-label="Pinned note"
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 0.35,
            color: 'var(--rs-ochre-ink)',
            fontSize: '0.75rem',
            fontWeight: 600,
          }}
        >
          <PushPinIcon sx={{ fontSize: 14 }} />
          {!compact ? 'Pinned' : null}
        </Box>
      ) : null}

      {item.collection ? (
        <Chip
          size="small"
          icon={<FolderOutlinedIcon />}
          label={item.collection}
          variant="outlined"
          onClick={
            onSelectCollection
              ? (e) => {
                  e.stopPropagation();
                  onSelectCollection(item.collection!);
                }
              : undefined
          }
          sx={{
            bgcolor: 'var(--rs-tint-sage)',
            borderColor: 'divider',
          }}
        />
      ) : null}

      {!compact ? (
        <Chip
          size="small"
          variant="outlined"
          label={tpl ? tpl.label : item.type === 'hint' ? 'Study Card' : 'Note'}
        />
      ) : null}

      {checklist.total > 0 ? (
        <Chip
          size="small"
          icon={<CheckBoxOutlinedIcon />}
          className="tabular-nums"
          label={`${checklist.checked}/${checklist.total} done`}
          variant="outlined"
          color={checklist.checked === checklist.total ? 'success' : 'default'}
        />
      ) : null}

      {item.private ? (
        <Box
          component="span"
          aria-label="Private note"
          sx={{ display: 'inline-flex', alignItems: 'center', color: 'text.secondary' }}
        >
          <LockOutlinedIcon sx={{ fontSize: 16 }} />
          {!compact ? (
            <Typography variant="caption" sx={{ ml: 0.4 }}>
              Private (local-only AI)
            </Typography>
          ) : null}
        </Box>
      ) : null}

      {item.syncState === 'pending' ? (
        <Chip size="small" color="warning" variant="outlined" label="Pending sync" />
      ) : null}

      {item.syncState === 'conflict' ? (
        <Chip size="small" color="error" variant="outlined" label="Conflict" />
      ) : null}
    </Stack>
  );
}
